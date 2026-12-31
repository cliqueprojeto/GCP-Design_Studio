/** Pastas num documento da equipe e noutro da pessoa, nas coleções que já existem. Cada pasta é gravada sozinha. */
import { deleteField, doc, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../../../firebase/config';
import type { TeamMember } from '../../../types';
import { docsCollectionFor } from '../Docs/page/privateDocs';
import { deckRef, type DeckDoc } from './deckStore';
import { branchOf, type Folder, type FolderMap, type FolderRecord } from './folders';

const foldersRef = (institutionId: string, ownerId?: string) => doc(db, docsCollectionFor(ownerId), ownerId ? `pastas_${institutionId}_${ownerId}` : `pastas_${institutionId}`);
export const watchFolders = (institutionId: string, userId: string, onChange: (team: FolderMap, own: FolderMap) => void) => {
    let team: FolderMap = {}, own: FolderMap = {};
    const read = (data: unknown) => (data as { folders?: FolderMap } | undefined)?.folders || {};
    const stops = [
        onSnapshot(foldersRef(institutionId), snap => { team = read(snap.data()); onChange(team, own); }, error => console.warn('[Apresentações] pastas da equipe', error)),
        onSnapshot(foldersRef(institutionId, userId), snap => { own = read(snap.data()); onChange(team, own); }, error => console.warn('[Apresentações] pastas pessoais', error)),
    ];
    return () => stops.forEach(stop => stop());
};
const base = (user: TeamMember, personal: boolean) => ({ title: 'Pastas das Apresentações', content: '', type: 'diagram', isDeckLibrary: true, institutionId: user.institutionId, updatedAt: new Date().toISOString(), lastModifiedBy: user.id, ...(personal ? { ownerId: user.id } : {}) });
const target = (user: TeamMember, personal: boolean) => foldersRef(user.institutionId!, personal ? user.id : undefined);

export const saveFolder = (user: TeamMember, folder: Folder) => {
    const { key, personal, name, color, icon } = folder;
    const record: FolderRecord = { name, color, icon, parent: folder.parent || '', pinned: Boolean(folder.pinned), createdBy: folder.createdBy || user.id, createdAt: folder.createdAt || new Date().toISOString() };
    return setDoc(target(user, personal), { ...base(user, personal), folders: { [key]: record } }, { merge: true });
};
type Movable = Pick<DeckDoc, 'id' | 'ownerId'>;
/** Mover não muda a data de alteração: a ordem da lista continua a mesma. */
export const moveDecks = async (decks: Movable[], folder: string) => {
    for (let i = 0; i < decks.length; i += 400) {
        const batch = writeBatch(db);
        decks.slice(i, i + 400).forEach(deck => batch.update(deckRef(deck.id, deck.ownerId), { folder }));
        await batch.commit();
    }
};
/** Apaga só a pasta: apresentações e subpastas sobem um nível. */
export const deleteFolder = async (user: TeamMember, folder: Folder, folders: Folder[], decks: (Movable & { folder?: string })[]) => {
    const up = folder.parent || '';
    await moveDecks(decks.filter(deck => deck.folder === folder.key), up);
    const children = Object.fromEntries(folders.filter(item => item.parent === folder.key && branchOf(folders, folder.key).includes(item.key)).map(item => [item.key, { parent: up }]));
    await setDoc(target(user, folder.personal), { ...base(user, folder.personal), folders: { ...children, [folder.key]: deleteField() } }, { merge: true });
};
