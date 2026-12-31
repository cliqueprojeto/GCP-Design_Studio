/**
 * Banco local com a mesma forma de uso do Firestore: o motor da versão Web roda sem alteração.
 * Os dados ficam em SQLite, no processo principal. As consultas guardam o próprio resultado e aplicam só o que muda.
 */
import { DELETE_MARK, type Change, type Row, type Where, type WriteOp } from '../../shared/bridge';

export interface DocRef { kind: 'doc'; col: string; id: string; path: string }
export interface ColRef { kind: 'col'; col: string }
type Part = { type: 'where'; value: Where } | { type: 'order'; value: [string, 'asc' | 'desc'] } | { type: 'limit'; value: number };
export interface Query { kind: 'query'; col: string; where: Where[]; order: [string, 'asc' | 'desc'][]; limit?: number }

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export const autoId = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), n => LETTERS[n % 62]).join('');
export const collection = (base: any, ...path: string[]): ColRef => ({ kind: 'col', col: [...(base?.kind === 'col' ? [base.col] : base?.kind === 'doc' ? [base.path] : []), ...path].join('/') });
export const doc = (base: any, ...path: string[]): DocRef => {
    const parts = [...(base?.kind === 'col' ? [base.col] : base?.kind === 'doc' ? [base.path] : []), ...path].join('/').split('/');
    if (parts.length % 2) parts.push(autoId());
    return { kind: 'doc', col: parts.slice(0, -1).join('/'), id: parts.at(-1)!, path: parts.join('/') };
};
export const where = (field: string, op: '==', value: any): Part => { if (op !== '==') throw new Error(`Filtro não suportado: ${op}`); return { type: 'where', value: [field, op, value] }; };
export const orderBy = (field: string, dir: 'asc' | 'desc' = 'asc'): Part => ({ type: 'order', value: [field, dir] });
export const limit = (value: number): Part => ({ type: 'limit', value });
export const query = (base: ColRef | Query, ...parts: Part[]): Query => {
    const out: Query = base.kind === 'query' ? { ...base, where: [...base.where], order: [...base.order] } : { kind: 'query', col: base.col, where: [], order: [] };
    parts.forEach(p => { if (p.type === 'where') out.where.push(p.value); else if (p.type === 'order') out.order.push(p.value); else out.limit = p.value; });
    return out;
};
export const deleteField = (): any => DELETE_MARK;

class Snap { constructor(readonly ref: DocRef, private value: Record<string, unknown> | null) {} get id() { return this.ref.id; } exists() { return this.value !== null; } data(): any { return this.value === null ? undefined : structuredClone(this.value); } }
class ListSnap { readonly docs: Snap[]; constructor(col: string, rows: Row[]) { this.docs = rows.map(r => new Snap({ kind: 'doc', col, id: r.id, path: `${col}/${r.id}` }, r.data)); } get size() { return this.docs.length; } get empty() { return !this.docs.length; } forEach(run: (d: Snap) => void) { this.docs.forEach(run); } }

const plain = (value: any) => JSON.parse(JSON.stringify(value));
const pending = new Set<Promise<unknown>>();
const write = (ops: WriteOp[]) => { const job = window.studio.invoke<void>('db:write', plain(ops)), end = () => { pending.delete(job); }; pending.add(job); job.then(end, end); return job; };
/** Espera as gravações em andamento (ao fechar a janela). */
export const settled = async () => { while (pending.size) await Promise.allSettled([...pending]); };
const asQuery = (q: ColRef | Query): Query => (q.kind === 'query' ? q : query(q));
const fetchRows = (q: Query) => window.studio.invoke<Row[]>('db:list', { col: q.col, where: q.where, order: q.order, limit: q.limit });

export const getDoc = async (ref: DocRef) => new Snap(ref, await window.studio.invoke('db:get', ref.col, ref.id));
export const getDocs = async (q: ColRef | Query) => new ListSnap(q.col, await fetchRows(asQuery(q)));
export const setDoc = (ref: DocRef, data: any, options?: { merge?: boolean }) => write([{ type: 'set', col: ref.col, id: ref.id, data, merge: options?.merge }]);
export const updateDoc = (ref: DocRef, data: any) => write([{ type: 'update', col: ref.col, id: ref.id, data }]);
export const deleteDoc = (ref: DocRef) => write([{ type: 'delete', col: ref.col, id: ref.id }]);
export const addDoc = async (col: ColRef, data: any) => { const ref = doc(col); await setDoc(ref, data); return ref; };
export const writeBatch = (_db?: unknown) => {
    const ops: WriteOp[] = [];
    return {
        set(ref: DocRef, data: any, options?: { merge?: boolean }) { ops.push({ type: 'set', col: ref.col, id: ref.id, data, merge: options?.merge }); return this; },
        update(ref: DocRef, data: any) { ops.push({ type: 'update', col: ref.col, id: ref.id, data }); return this; },
        delete(ref: DocRef) { ops.push({ type: 'delete', col: ref.col, id: ref.id }); return this; },
        commit: () => write(ops),
    };
};

const matches = (q: Query, data: Record<string, any>) => q.where.every(([field, , value]) => data[field] === value);
const sorted = (q: Query, rows: Row[]) => {
    const list = q.order.length ? [...rows].sort((a, b) => { for (const [f, dir] of q.order) { const x = a.data[f] as any, y = b.data[f] as any; if (x === y) continue; return (x < y ? -1 : 1) * (dir === 'desc' ? -1 : 1); } return 0; }) : rows;
    return q.limit ? list.slice(0, q.limit) : list;
};
export function onSnapshot(target: DocRef | ColRef | Query, next: (snap: any) => void, error?: (e: any) => void): () => void {
    let alive = true, ready = false; const early: Change[] = [];
    const failed = (e: unknown) => { if (alive) error?.(e); };
    if (target.kind === 'doc') {
        const load = () => getDoc(target).then(s => { if (alive) next(s); }, failed); void load();
        const stops = [window.studio.on('db:changed', (list: Change[]) => { const hit = list.filter(c => c.col === target.col && c.id === target.id).at(-1); if (hit && alive) next(new Snap(target, hit.data)); }), window.studio.on('db:reset', () => void load())];
        return () => { alive = false; stops.forEach(s => s()); };
    }
    const q = asQuery(target); let rows = new Map<string, Row>();
    const emit = () => next(new ListSnap(q.col, sorted(q, [...rows.values()])));
    const apply = (list: Change[]) => { let touched = false; list.forEach(c => { if (c.col !== q.col) return; if (c.data && matches(q, c.data)) { rows.set(c.id, { id: c.id, data: c.data }); touched = true; } else if (rows.delete(c.id)) touched = true; }); return touched; };
    // Com limite, tirar um item traz outro que não está aqui: aí a lista é lida de novo.
    const load = () => fetchRows({ ...q, limit: undefined }).then(list => { if (!alive) return; rows = new Map(list.map(r => [r.id, r])); apply(early); ready = true; emit(); }, failed);
    void load();
    const stops = [window.studio.on('db:changed', (list: Change[]) => { if (!alive) return; if (!ready) { early.push(...list); return; } if (apply(list)) emit(); }), window.studio.on('db:reset', () => void load())];
    return () => { alive = false; stops.forEach(s => s()); };
}
