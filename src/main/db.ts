/** Banco local em SQLite: documentos em JSON, por coleção, com avisos de mudança para as janelas. */
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DELETE_MARK, type Change, type ListRequest, type Row, type WriteOp } from '../shared/bridge';

type Json = Record<string, any>;
const NAME = /^[\w~.:-]{1,200}(\/[\w~.:-]{1,200}){0,6}$/, FIELD = /^\w{1,60}$/;
const isObject = (v: unknown): v is Json => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Junta como o `merge` do Firestore: objetos se somam, listas e valores são trocados. */
export function mergeData(old: Json, next: Json): Json {
    const out: Json = { ...old };
    for (const [key, value] of Object.entries(next)) { if (value === DELETE_MARK) delete out[key]; else if (isObject(value)) out[key] = mergeData(isObject(out[key]) ? out[key] : {}, value); else out[key] = value; }
    return out;
}
/** Campos como o `update` do Firestore: troca o valor inteiro; "a.b" mexe só em b. */
export function updateData(old: Json, patch: Json): Json {
    const out: Json = structuredClone(old);
    for (const [path, value] of Object.entries(patch)) {
        const keys = path.split('.'), last = keys.pop()!; let at = out;
        for (const key of keys) at = isObject(at[key]) ? at[key] : (at[key] = {});
        if (value === DELETE_MARK) delete at[last]; else at[last] = value;
    }
    return out;
}
const clean = (data: Json): Json => mergeData({}, data);

export class Store {
    private db: DatabaseSync;
    constructor(readonly folder: string, private changed: (list: Change[]) => void = () => undefined) {
        mkdirSync(folder, { recursive: true });
        this.open();
    }
    private open() {
        this.db = new DatabaseSync(join(this.folder, 'estudio.db'));
        this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 4000;
            CREATE TABLE IF NOT EXISTS docs (col TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (col, id)) WITHOUT ROWID;
            CREATE INDEX IF NOT EXISTS docs_docid ON docs (col, json_extract(json, '$.docId')) WHERE col LIKE 'workspace_doc_versions%';`);
    }
    get(col: string, id: string): Json | null {
        const row = this.db.prepare('SELECT json FROM docs WHERE col = ? AND id = ?').get(col, id) as { json: string } | undefined;
        return row ? JSON.parse(row.json) : null;
    }
    list({ col, where = [], order = [], limit }: ListRequest): Row[] {
        const args: (string | number)[] = [col], sql = ['SELECT id, json FROM docs WHERE col = ?'];
        for (const [field, , value] of where) { if (!FIELD.test(field)) throw new Error('Campo inválido.'); sql.push(`AND json_extract(json, '$.${field}') = ?`); args.push(typeof value === 'boolean' ? Number(value) : value); }
        if (order.length) sql.push('ORDER BY ' + order.map(([field, dir]) => { if (!FIELD.test(field)) throw new Error('Campo inválido.'); return `json_extract(json, '$.${field}') ${dir === 'desc' ? 'DESC' : 'ASC'}`; }).join(', '));
        if (limit) sql.push(`LIMIT ${Math.max(1, Math.floor(limit))}`);
        return (this.db.prepare(sql.join(' ')).all(...args) as { id: string; json: string }[]).map(r => ({ id: r.id, data: JSON.parse(r.json) }));
    }
    /** Tudo ou nada. */
    write(ops: WriteOp[]): void {
        const changes: Change[] = [];
        this.db.exec('BEGIN IMMEDIATE');
        try {
            const put = this.db.prepare('INSERT INTO docs (col, id, json) VALUES (?, ?, ?) ON CONFLICT (col, id) DO UPDATE SET json = excluded.json'), del = this.db.prepare('DELETE FROM docs WHERE col = ? AND id = ?');
            for (const op of ops) {
                if (!NAME.test(op.col) || !NAME.test(op.id)) throw new Error(`Endereço inválido: ${op.col}/${op.id}`);
                if (op.type === 'delete') { del.run(op.col, op.id); changes.push({ col: op.col, id: op.id, data: null }); continue; }
                const old = op.type === 'update' || op.merge ? this.get(op.col, op.id) : null;
                if (op.type === 'update' && !old) throw new Error('Este item não existe mais.');
                const data = op.type === 'update' ? updateData(old!, op.data) : op.merge ? mergeData(old || {}, op.data) : clean(op.data);
                put.run(op.col, op.id, JSON.stringify(data)); changes.push({ col: op.col, id: op.id, data });
            }
            this.db.exec('COMMIT');
        } catch (error) { this.db.exec('ROLLBACK'); throw error; }
        this.changed(changes);
    }
    /** Cópia íntegra do banco, mesmo com o aplicativo em uso. */
    copyTo(file: string) { rmSync(file, { force: true }); this.db.prepare('VACUUM INTO ?').run(file); }
    /** Uma cópia por dia, das últimas sete. */
    dailyBackup(now = new Date()) {
        const folder = join(this.folder, 'copias'); mkdirSync(folder, { recursive: true });
        const file = join(folder, `estudio-${now.toISOString().slice(0, 10)}.db`);
        if (!existsSync(file) && statSync(join(this.folder, 'estudio.db')).size) this.copyTo(file);
        readdirSync(folder).filter(n => /^estudio-\d{4}-\d{2}-\d{2}\.db$/.test(n)).sort().slice(0, -7).forEach(n => rmSync(join(folder, n), { force: true }));
    }
    /** Versões automáticas antigas: ficam as 60 mais recentes de cada apresentação e todas as guardadas pela pessoa. */
    trimVersions() {
        const all = this.list({ col: 'workspace_doc_versions', where: [['reason', '==', 'auto']], order: [['createdAt', 'desc']] }), seen = new Map<string, number>(), ops: WriteOp[] = [];
        for (const { id, data } of all) { const n = (seen.get(String(data.docId)) || 0) + 1; seen.set(String(data.docId), n); if (n > 60) ops.push({ type: 'delete', col: 'workspace_doc_versions', id }, { type: 'delete', col: 'workspace_doc_versions', id: `${id}_slides` }); }
        if (ops.length) this.write(ops);
    }
    /** Troca o arquivo do banco (restauração) e abre de novo, mesmo se a troca falhar. */
    async swap(replace: () => Promise<void>) { this.db.close(); try { await replace(); } finally { this.open(); } }
    close() { this.db.close(); }
}
