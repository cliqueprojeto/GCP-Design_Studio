/**
 * Apresentações gravadas como documentos da Lousa: na coleção dos Docs da equipe ou na das páginas privadas.
 * Assim valem as mesmas regras de acesso, e versões anteriores do sistema continuam abrindo o desenho.
 */
import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { ref, remove } from 'firebase/database';
import { db, realtimeDb, uploadFile } from '../../../firebase/config';
import type { Project, TeamMember, WorkspaceDoc } from '../../../types';
import { docsCollectionFor, PRIVATE_DOCS, realtimePathFor, TEAM_DOCS } from '../Docs/page/privateDocs';
import { deckText, isFrame, parseDeck, slidesOf, type DeckElement, type DeckSettings } from './deckModel';
import type { DeckFiles } from './deckRender';
import { MAX_SCENE_BYTES, readScene, type DeckScene } from './canvas/fields';
export { MAX_SCENE_BYTES, readScene, type DeckScene };

export type DeckDoc = WorkspaceDoc & { isDeck?: boolean; deck?: unknown; folder?: string; slideCount?: number; /** Conteúdo do editor próprio (JSON). Sem ele, vale o desenho da Lousa em `content`. */ canvas?: string; deckStyle?: 'slides' | 'canvas'; isDeckLibrary?: boolean };

export const deckRef = (id: string, ownerId?: string) => doc(db, docsCollectionFor(ownerId), id);
/** Documento da equipe ou, se não existir lá, a página privada da própria pessoa. */
export const findDoc = async (id: string, userId: string): Promise<DeckDoc | null> => {
    const read = async (ownerId?: string) => { const snap = await getDoc(deckRef(id, ownerId)); return snap.exists() ? { ...(snap.data() as DeckDoc), id, ownerId } : null; };
    return await read().catch(() => null) || await read(userId).catch(() => null);
};

const bytes = (value: string) => new Blob([value]).size;
/** Conteúdo para gravar: sem elementos apagados e sem imagens que ainda não foram enviadas. */
export const sceneFields = (scene: DeckScene, deck: DeckSettings) => {
    const elements = scene.elements.filter(el => !el.isDeleted);
    const used = new Set(elements.filter(el => el.type === 'image').map(el => el.fileId));
    const files = Object.fromEntries(Object.entries(scene.files).filter(([id, file]) => used.has(id) && !file.dataURL.startsWith('data:')));
    const frames = new Set(elements.filter(isFrame).map(el => el.id));
    const clean: DeckSettings = { ...deck, order: slidesOf(elements, deck.order).map(el => el.id), slides: Object.fromEntries(Object.entries(deck.slides).filter(([id]) => frames.has(id))) };
    const content = JSON.stringify({ elements, appState: { viewBackgroundColor: scene.background }, files });
    const contentText = [deckText(elements), ...Object.values(clean.slides).map(meta => meta.notes || '')].filter(Boolean).join('\n').slice(0, 20000);
    if (bytes(content) + bytes(contentText) > MAX_SCENE_BYTES) throw new Error('APRESENTACAO_GRANDE');
    return { content, contentText, deck: JSON.parse(JSON.stringify(clean)), slideCount: frames.size };
};

/** Envia ao Storage as imagens novas e devolve os arquivos já com o endereço. */
export const uploadDeckFiles = async (files: DeckFiles, deckId: string, institutionId: string): Promise<DeckFiles> => Object.fromEntries(await Promise.all(Object.values(files).map(async file => {
    if (!file.dataURL.startsWith('data:')) return [file.id, file] as const;
    const blob = await (await fetch(file.dataURL)).blob();
    const extension = (file.mimeType.split('/')[1] || 'png').replace(/\W.*$/, '');
    const url = await uploadFile(new File([blob], `${file.id}.${extension}`, { type: file.mimeType }), `workspace_docs_media/${institutionId}/apresentacoes/${deckId}/${file.id}.${extension}`);
    return [file.id, { ...file, dataURL: url }] as const;
})));

export const newDeckId = () => doc(collection(db, TEAM_DOCS)).id;
export const createDeck = async (input: { id?: string; title: string; institutionId: string; user: TeamMember; scene: DeckScene; deck: DeckSettings; ownerId?: string; project?: Pick<Project, 'id' | 'name'> | null; eventId?: string; eventName?: string; folder?: string }) => {
    const id = input.id || newDeckId(), now = new Date().toISOString();
    const files = await uploadDeckFiles(input.scene.files, id, input.institutionId);
    await setDoc(deckRef(id, input.ownerId), {
        ...sceneFields({ ...input.scene, files }, input.deck), institutionId: input.institutionId, title: input.title, type: 'diagram', isDeck: true, folder: input.folder || '',
        projectId: input.project?.id || '', projectName: input.project?.name || '', eventId: input.eventId || '', eventName: input.eventName || '',
        createdAt: now, updatedAt: now, createdBy: input.user.id, lastModifiedBy: input.user.id, ...(input.ownerId ? { ownerId: input.ownerId } : {}),
    });
    return id;
};

const toDeck = (item: { id: string; data: () => unknown }) => ({ ...(item.data() as DeckDoc), id: item.id });
/** Apresentações da equipe e as privadas da própria pessoa. Só lê documentos de apresentação. */
export const watchDecks = (institutionId: string, userId: string, onChange: (decks: DeckDoc[]) => void, onError: (error: unknown) => void) => {
    let team: DeckDoc[] | null = null, own: DeckDoc[] = [];
    const emit = () => { if (team) onChange([...own, ...team].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))); };
    const stops = [
        onSnapshot(query(collection(db, TEAM_DOCS), where('institutionId', '==', institutionId), where('isDeck', '==', true)), snap => { team = snap.docs.map(item => ({ ...toDeck(item), ownerId: undefined })); emit(); }, onError),
        onSnapshot(query(collection(db, PRIVATE_DOCS), where('ownerId', '==', userId), where('institutionId', '==', institutionId)), snap => { own = snap.docs.map(toDeck).filter(item => item.isDeck); emit(); }, error => console.warn('[Apresentações] privadas indisponíveis', error)),
    ];
    return () => stops.forEach(stop => stop());
};
/** Lousas da equipe que podem virar apresentação. */
export const listBoards = async (institutionId: string): Promise<DeckDoc[]> =>
    (await getDocs(query(collection(db, TEAM_DOCS), where('institutionId', '==', institutionId), where('type', '==', 'diagram')))).docs.map(toDeck).filter(item => !item.isDeck && !item.isDeckLibrary);
export const listPages = async (institutionId: string, userId: string): Promise<DeckDoc[]> => {
    const [team, own] = await Promise.all([
        getDocs(query(collection(db, TEAM_DOCS), where('institutionId', '==', institutionId))),
        getDocs(query(collection(db, PRIVATE_DOCS), where('ownerId', '==', userId), where('institutionId', '==', institutionId))).catch(() => null),
    ]);
    return [...(own?.docs || []).map(toDeck), ...team.docs.map(item => ({ ...toDeck(item), ownerId: undefined }))].filter(item => item.type !== 'diagram');
};

export const updateDeckInfo = (deck: Pick<DeckDoc, 'id' | 'ownerId'>, patch: { title?: string; folder?: string }, userId: string) =>
    updateDoc(deckRef(deck.id, deck.ownerId), { ...patch, updatedAt: new Date().toISOString(), lastModifiedBy: userId });
export const deleteDeck = async (deck: Pick<DeckDoc, 'id' | 'ownerId'>) => {
    await deleteDoc(deckRef(deck.id, deck.ownerId));
    await remove(ref(realtimeDb, realtimePathFor(deck.id, deck.ownerId))).catch(error => console.warn('[Apresentações] histórico não removido', error));
};
