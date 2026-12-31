/** Tabelas do aplicativo (menu Conteúdos), na mesma forma das bases da versão Web. */
import { collection, doc, getDoc, getDocs, query, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from '../../../../firebase/config';
import type { DbField, DbRow, DbSchema } from './databaseSchema';
import { newId } from './databaseSchema';

const DBS = 'workspace_databases', ROWS = 'workspace_database_rows';
export const listDatabases = async (institutionId: string): Promise<DbSchema[]> => (await getDocs(query(collection(db, DBS), where('institutionId', '==', institutionId)))).docs.map(item => ({ ...item.data(), id: item.id }) as DbSchema);
export const readDatabase = async (id: string, _institutionId: string): Promise<{ schema: DbSchema; rows: DbRow[] } | null> => {
    const [schema, rows] = await Promise.all([getDoc(doc(db, DBS, id)), getDocs(query(collection(db, ROWS), where('databaseId', '==', id)))]);
    return schema.exists() ? { schema: { ...schema.data(), id } as DbSchema, rows: rows.docs.map(item => ({ ...item.data(), id: item.id }) as DbRow).sort((a, b) => a.position - b.position) } : null;
};
export async function createDatabaseWithRows(title: string, fields: DbField[], rows: Pick<DbRow, 'position' | 'values'>[], ctx: { institutionId: string; userId: string; docId: string }) {
    const id = newId('db'), now = new Date().toISOString(), batch = writeBatch(db);
    batch.set(doc(db, DBS, id), { institutionId: ctx.institutionId, title, fields, createdAt: now, updatedAt: now, createdBy: ctx.userId, sourceDocId: ctx.docId });
    rows.forEach(row => batch.set(doc(db, ROWS, newId('r')), { institutionId: ctx.institutionId, databaseId: id, ...row, createdAt: now, updatedAt: now, createdBy: ctx.userId }));
    await batch.commit();
    return { id, title, discard: () => deleteDatabase(id) };
}
/** Grava a tabela inteira: campos, linhas novas, alteradas e retiradas. */
export const saveDatabase = async (id: string, title: string, fields: DbField[], rows: DbRow[], removed: string[]) => {
    const now = new Date().toISOString(), batch = writeBatch(db);
    batch.update(doc(db, DBS, id), { title, fields, updatedAt: now });
    rows.forEach((row, position) => batch.set(doc(db, ROWS, row.id), { institutionId: 'local', databaseId: id, position, values: row.values, updatedAt: now }, { merge: false }));
    removed.forEach(row => batch.delete(doc(db, ROWS, row)));
    await batch.commit();
};
export const deleteDatabase = async (id: string) => { const rows = await getDocs(query(collection(db, ROWS), where('databaseId', '==', id))), batch = writeBatch(db); rows.docs.forEach(r => batch.delete(r.ref)); batch.delete(doc(db, DBS, id)); await batch.commit(); };
export const renameDatabase = (id: string, title: string) => updateDoc(doc(db, DBS, id), { title, updatedAt: new Date().toISOString() });
