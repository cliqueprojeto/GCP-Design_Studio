import { addDoc, collection, deleteDoc, doc, getDocs, query, where, writeBatch } from 'firebase/firestore';
import { ref, remove } from 'firebase/database';
import { db, realtimeDb } from '../../../../firebase/config';
import type { WorkspaceDoc } from '../../../../types';

/**
 * Páginas privadas: só o dono lê e edita, garantido pelas regras do banco (nem administradores da instituição abrem).
 * Ficam em coleção própria porque a dos docs da equipe é aberta a toda a instituição.
 */
export const TEAM_DOCS = 'workspace_docs';
export const PRIVATE_DOCS = 'workspace_private_docs';

export const docsCollectionFor = (ownerId?: string) => (ownerId ? PRIVATE_DOCS : TEAM_DOCS);
/** Caminho da edição em tempo real. O das privadas só o dono acessa. */
export const realtimePathFor = (docId: string, ownerId?: string) => (ownerId ? `yjs-private/${ownerId}/${docId}` : `yjs-docs/${docId}`);

/**
 * Blocos que gravam dados visíveis para a equipe: não aparecem em página privada.
 * No Quadro Pessoal (`ownBases`) as bases, as subpáginas e os desenhos também são só do dono.
 */
export const isTeamOnlySlashItem = (id: string, ownBases = false) => id.startsWith('interactive-') || (!ownBases && (/^(db-|view-|chart-)/.test(id) || ['subpage', 'mindmap', 'flow', 'diagram'].includes(id)));

/** Bases do Quadro Pessoal: o identificador diz de quem são, e elas ficam dentro do quadro do dono. */
export const privateBaseId = (ownerId: string, id: string) => `priv~${ownerId}~${id}`;
export const privateBaseOwner = (id: string) => (id.startsWith('priv~') ? id.split('~')[1] : undefined);

const deleteVersions = async (docId: string, ownerId: string) => {
    const snap = await getDocs(query(collection(db, PRIVATE_DOCS, docId, 'versions'), where('ownerId', '==', ownerId)));
    for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = writeBatch(db);
        snap.docs.slice(i, i + 400).forEach(item => batch.delete(item.ref));
        await batch.commit();
    }
};

export const deletePrivateDoc = async (docId: string, ownerId: string) => {
    await deleteVersions(docId, ownerId);
    await deleteDoc(doc(db, PRIVATE_DOCS, docId));
    await remove(ref(realtimeDb, realtimePathFor(docId, ownerId)));
};

/** Passa a página para a equipe: cria o doc comum com o conteúdo atual e só depois apaga a privada. */
export const sharePrivateDoc = async (page: WorkspaceDoc, content: Pick<WorkspaceDoc, 'title' | 'content' | 'contentJson' | 'contentText'>) => {
    const { id, ownerId, updatedAt: _ignored, ...data } = page;
    if (!ownerId) throw new Error('Esta página já é da equipe.');
    const clean = Object.fromEntries(Object.entries({ ...data, ...content, updatedAt: new Date().toISOString() }).filter(([, value]) => value !== undefined));
    const created = await addDoc(collection(db, TEAM_DOCS), clean);
    await deletePrivateDoc(id, ownerId).catch(error => console.error('[Docs] cópia privada não removida', error));
    return created.id;
};
