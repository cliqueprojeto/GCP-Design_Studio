/** Filtros da lista de apresentações: quem criou ou alterou, período, projeto, formato e acesso. */
import type { DeckDoc } from './deckStore';
import { formatOf, FORMATS, type PageSize } from './canvas/formats';

export type Period = '' | 'today' | '7' | '30' | '90' | 'year' | 'range';
export interface DeckFilter { people: string[]; /** O que a pessoa fez na apresentação. */ role: 'any' | 'created' | 'changed'; period: Period; from: string; to: string; date: 'updatedAt' | 'createdAt'; links: string[]; formats: string[]; access: '' | 'team' | 'own' }
export interface SavedFilter { id: string; name: string; filter: DeckFilter; term: string }
export type Facet = 'people' | 'period' | 'links' | 'formats' | 'access';
export const NO_FILTER: DeckFilter = { people: [], role: 'any', period: '', from: '', to: '', date: 'updatedAt', links: [], formats: [], access: '' };
export const PERIODS: [Period, string][] = [['', 'Qualquer data'], ['today', 'Hoje'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias'], ['90', 'Últimos 90 dias'], ['year', 'Este ano'], ['range', 'Escolher as datas']];
export const GROUPS = { none: 'Sem agrupar', person: 'Quem criou', link: 'Projeto', month: 'Mês', format: 'Formato' } as const;
export type GroupBy = keyof typeof GROUPS;

const days = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
/** Dia em Brasília, no formato AAAA-MM-DD. */
export const dayOf = (iso?: string | number) => { const date = new Date(iso ?? ''); return Number.isNaN(date.getTime()) ? '' : days.format(date); };
export const periodRange = ({ period, from, to }: Pick<DeckFilter, 'period' | 'from' | 'to'>, now = Date.now()): [string, string] => {
    const today = dayOf(now);
    if (period === 'today') return [today, today];
    if (period === 'year') return [`${today.slice(0, 4)}-01-01`, today];
    // Datas trocadas pela pessoa valem do mesmo jeito.
    if (period === 'range') return from && to && from > to ? [to, from] : [from, to];
    return period ? [dayOf(now - (Number(period) - 1) * 86_400_000), today] : ['', ''];
};
export const linkOf = (deck: DeckDoc) => (deck.eventId ? `e:${deck.eventId}` : deck.projectId ? `p:${deck.projectId}` : 'none');
const sizes = new WeakMap<DeckDoc, string>();
/** Formato da primeira página. As apresentações antigas não guardam a medida à parte, então ela vem do conteúdo. */
export const formatIdOf = (deck: DeckDoc & { pageSize?: PageSize }): string => {
    let id = sizes.get(deck);
    if (!id) {
        let size = deck.pageSize;
        if (!size && deck.canvas) { try { const frame = (JSON.parse(deck.canvas).nodes || []).find((n: { kind?: string }) => n?.kind === 'frame'); if (frame) size = { w: frame.w, h: frame.h }; } catch { /* conteúdo ilegível conta como formato comum */ } }
        id = size ? formatOf(size)?.id || 'livre' : FORMATS[0].id; sizes.set(deck, id);
    }
    return id;
};
export const formatName = (id: string) => FORMATS.find(item => item.id === id)?.label || 'Medida livre';
export const isFiltering = (f: DeckFilter) => Boolean(f.people.length || (f.period && (f.period !== 'range' || f.from || f.to)) || f.links.length || f.formats.length || f.access);
/** `skip` deixa uma faceta de fora, para contar quantas cada opção dela traria. */
export const filterDecks = (decks: DeckDoc[], f: DeckFilter, skip?: Facet, now?: number): DeckDoc[] => {
    const [from, to] = skip === 'period' ? ['', ''] : periodRange(f, now);
    return decks.filter(deck => {
        if (skip !== 'people' && f.people.length && !f.people.some(id => (f.role !== 'changed' && deck.createdBy === id) || (f.role !== 'created' && deck.lastModifiedBy === id))) return false;
        if (from || to) { const day = dayOf(deck[f.date]); if (!day || (from && day < from) || (to && day > to)) return false; }
        if (skip !== 'links' && f.links.length && !f.links.includes(linkOf(deck))) return false;
        if (skip !== 'formats' && f.formats.length && !f.formats.includes(formatIdOf(deck))) return false;
        return skip === 'access' || !f.access || (f.access === 'own') === Boolean(deck.ownerId);
    });
};
export const countBy = (decks: DeckDoc[], keys: (deck: DeckDoc) => (string | undefined)[]) => { const out = new Map<string, number>(); decks.forEach(deck => new Set(keys(deck)).forEach(key => { if (key) out.set(key, (out.get(key) || 0) + 1); })); return out; };
export const peopleOf = (role: DeckFilter['role']) => (deck: DeckDoc) => [role === 'changed' ? undefined : deck.createdBy, role === 'created' ? undefined : deck.lastModifiedBy];
/** Separa a lista em blocos, sem mudar a ordem dentro de cada um. */
export const groupDecks = (decks: DeckDoc[], by: GroupBy, names: { person: (id?: string) => string; link: (deck: DeckDoc) => string }, date: DeckFilter['date'] = 'updatedAt'): { key: string; label: string; decks: DeckDoc[] }[] => {
    if (by === 'none') return [{ key: '', label: '', decks }];
    const out = new Map<string, { key: string; label: string; decks: DeckDoc[] }>();
    decks.forEach(deck => {
        const month = dayOf(deck[date]).slice(0, 7), key = by === 'person' ? deck.createdBy || '' : by === 'link' ? linkOf(deck) : by === 'format' ? formatIdOf(deck) : month;
        if (!out.has(key)) out.set(key, { key, decks: [], label: by === 'person' ? names.person(deck.createdBy) : by === 'link' ? names.link(deck) : by === 'format' ? formatName(key) : month ? new Date(`${month}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' }) : 'Sem data' });
        out.get(key)!.decks.push(deck);
    });
    const list = [...out.values()];
    if (by === 'month') return list.sort((a, b) => b.key.localeCompare(a.key));
    return list.sort((a, b) => Number(a.key === 'none' || a.key === 'livre') - Number(b.key === 'none' || b.key === 'livre') || a.label.localeCompare(b.label, 'pt-BR', { numeric: true }));
};
export const readFilter = (value: unknown): DeckFilter => {
    const v = (value && typeof value === 'object' ? value : {}) as Partial<DeckFilter>, texts = (x: unknown) => (Array.isArray(x) ? x.filter((i): i is string => typeof i === 'string').slice(0, 60) : []), day = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : '');
    return { people: texts(v.people), role: v.role === 'created' || v.role === 'changed' ? v.role : 'any', period: PERIODS.some(([id]) => id === v.period) ? v.period! : '', from: day(v.from), to: day(v.to), date: v.date === 'createdAt' ? 'createdAt' : 'updatedAt', links: texts(v.links), formats: texts(v.formats), access: v.access === 'team' || v.access === 'own' ? v.access : '' };
};
