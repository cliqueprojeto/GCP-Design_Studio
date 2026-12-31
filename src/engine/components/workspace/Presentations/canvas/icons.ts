/** Ícones com nome em português. Os desenhos vêm da biblioteca que o sistema já usa. */
import { icons, type LucideIcon } from 'lucide-react';
import { ICON_WORDS } from './iconWords';

export interface IconItem { name: string; words: string; group: string; Icon: LucideIcon }
const known = icons as Record<string, LucideIcon>;
export const ICONS: IconItem[] = Object.entries(ICON_WORDS).flatMap(([group, list]) => list.split(';').map(item => { const [name, words] = item.split(':'); return { name, words, group, Icon: known[name] }; })).filter(item => item.Icon);
export const ICON_GROUPS = Object.keys(ICON_WORDS);
const fold = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Primeiro os nomes em português; depois os demais ícones da biblioteca, pelo nome original. */
export const findIcons = (term: string): IconItem[] => {
    const q = fold(term.trim()), mine = ICONS.filter(item => fold(`${item.words} ${item.group}`).includes(q)), seen = new Set(mine.map(item => item.name));
    return [...mine, ...(q.length > 2 ? Object.keys(known).filter(name => !seen.has(name) && name.toLowerCase().includes(q.replace(/ /g, '')) && !/sparkle|wand/i.test(name)).slice(0, 80).map(name => ({ name, words: name, group: '', Icon: known[name] })) : [])];
};
