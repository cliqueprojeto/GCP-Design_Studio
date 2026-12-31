/** Pastas das apresentações: árvore, contagem e regras de mover. A apresentação guarda só a chave da pasta em `folder`. */
export interface FolderRecord { name: string; color: string; icon: string; /** Chave da pasta de cima; vazio fica na raiz. */ parent?: string; pinned?: boolean; createdBy?: string; createdAt?: string }
export interface Folder extends FolderRecord { key: string; /** Pasta pessoal: só a própria pessoa vê. */ personal: boolean }
export type FolderMap = Record<string, FolderRecord>;
interface Item { id: string; folder?: string; ownerId?: string }

export const FOLDER_COLORS = [
    ['#4f46e5', 'Índigo'], ['#7c3aed', 'Violeta'], ['#c026d3', 'Magenta'], ['#e11d48', 'Carmim'], ['#ea580c', 'Laranja'], ['#ca8a04', 'Ocre'],
    ['#16a34a', 'Verde'], ['#0d9488', 'Turquesa'], ['#0284c7', 'Azul'], ['#64748b', 'Grafite'],
] as const;
/** Chaves criadas aqui têm prefixo; as antigas são o próprio nome escrito na apresentação. */
const PREFIX = 'pasta-';
export const newFolderKey = () => `${PREFIX}${crypto.randomUUID().slice(0, 12)}`;
const byName = (a: Folder, b: Folder) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || a.name.localeCompare(b.name, 'pt-BR', { numeric: true });
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Junta as pastas gravadas com as que só existem como texto em apresentações antigas. */
export const buildFolders = (team: FolderMap, own: FolderMap, items: Item[]): Folder[] => {
    const list = new Map<string, Folder>();
    const add = (map: FolderMap, personal: boolean) => Object.entries(map).forEach(([key, item]) => { if (item?.name) list.set(key, { ...item, key, personal }); });
    add(team, false); add(own, true);
    items.forEach(({ folder }) => { if (folder && !folder.startsWith(PREFIX) && !list.has(folder)) list.set(folder, { key: folder, name: folder, color: FOLDER_COLORS[0][0], icon: 'Folder', personal: false }); });
    // Pasta de cima apagada, de outro tipo ou em círculo: volta para a raiz.
    list.forEach(item => {
        const seen = new Set([item.key]);
        for (let up = item.parent; up; up = list.get(up)!.parent) {
            const parent = list.get(up);
            if (!parent || parent.personal !== item.personal || seen.has(up)) { list.set(item.key, { ...item, parent: '' }); break; }
            seen.add(up);
        }
    });
    return [...list.values()].sort(byName);
};
export const childrenOf = (folders: Folder[], key = '') => folders.filter(item => (item.parent || '') === key);
/** A pasta e tudo o que está dentro dela. */
export const branchOf = (folders: Folder[], key: string): string[] => [key, ...childrenOf(folders, key).flatMap(item => branchOf(folders, item.key))];
/** Da raiz até a pasta. */
export const pathOf = (folders: Folder[], key: string): Folder[] => { const item = folders.find(entry => entry.key === key); return item ? [...(item.parent ? pathOf(folders, item.parent) : []), item] : []; };
/** Chave da pasta, ou vazio quando ela não existe mais. */
export const placeOf = (folders: Folder[], item: Item) => (item.folder && folders.some(entry => entry.key === item.folder) ? item.folder : '');

/** Motivo para não poder guardar as apresentações nesta pasta. */
export const cannotHold = (target: Folder | undefined, items: Item[]) => (target?.personal && items.some(item => !item.ownerId) ? 'Pastas pessoais guardam só apresentações privadas. Uma apresentação da equipe sumiria para os colegas.' : '');
/** Motivo para não poder pôr uma pasta dentro da outra. */
export const cannotNest = (folders: Folder[], key: string, target: string) => {
    if (!target) return '';
    if (branchOf(folders, key).includes(target)) return 'Uma pasta não pode ficar dentro dela mesma.';
    return folders.find(item => item.key === key)?.personal !== folders.find(item => item.key === target)?.personal ? 'Pastas pessoais e pastas da equipe não se misturam.' : '';
};
/** Ícone que combina com o nome da pasta; sem correspondência, a pasta comum. */
export const iconForName = (name: string, icons: { name: string; words: string }[]) => {
    const words = fold(name).split(/[^a-z0-9]+/).filter(word => word.length > 3);
    const stem = (word: string) => (word.length > 5 ? word.slice(0, -2) : word.replace(/s$/, ''));
    for (const word of words) { const found = icons.find(icon => fold(icon.words).split(' ').some(entry => entry.length > 3 && stem(entry) === stem(word))); if (found) return found.name; }
    return 'Folder';
};
