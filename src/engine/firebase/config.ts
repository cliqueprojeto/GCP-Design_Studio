/** Lugar dos dados e dos arquivos no computador. Nenhuma chave, nenhum servidor. */
import { doc, getDoc } from 'firebase/firestore';

export const db = { local: true };
export const realtimeDb = { local: true };
export const auth = { currentUser: { uid: 'local' } };
/** Guarda o arquivo na pasta de mídias do aplicativo e devolve o endereço interno dele. */
const PART = 16 * 1024 ** 2;
export const uploadFile = async (file: File, path: string): Promise<string> => {
    let url = ''; for (let at = 0; !at || at < file.size; at += PART) url = await window.studio.invoke<string>('media:save', path, await file.slice(at, at + PART).arrayBuffer(), at > 0);
    return url;
};
export const getDocument = async <T,>(collectionName: string, id: string): Promise<T | null> => { const snap = await getDoc(doc(db, collectionName, id)); return snap.exists() ? snap.data() as T : null; };
