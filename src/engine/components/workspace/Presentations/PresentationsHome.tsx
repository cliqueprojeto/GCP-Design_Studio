import React, { Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Brain, Check, FileDown, ChevronRight, Copy, FolderInput, FolderMinus, FolderOpen, FolderPlus, LayoutGrid, PanelTop, Layers, List, Loader2, Lock, MoreVertical, Pencil, Pin, PinOff, Plus, Presentation, Search, SquareCheckBig, Trash2, X } from 'lucide-react';
import type { ProductionTask, Project, TeamMember } from '../../../types';
import { getAllowedProjectIdsForProducer, getScopedEventIdsForUser } from '../../../utils/accessControl';
import { ConfirmModal } from '../../ConfirmModal';
import { useToast } from '../../context/ToastContext';
import { exportDeck, NeuroLinksContext, openNeuroLinks, takeDeck, takeNew } from '../NeuroLinks/neuroOpen';
import { addCustomFonts } from './canvas/fonts';
import { duplicateDeck, readLibrary, type Library } from './canvas/store';
import { CreateDialog } from './CreateDialog';
import { DeckCover } from './DeckCover';
import { DeckFilters, type Person } from './DeckFilters';
import { filterDecks, groupDecks, GROUPS, isFiltering, linkOf, NO_FILTER, readFilter, type GroupBy, type SavedFilter } from './filters';
import { UserAvatar } from '../../collaboration/PresenceUsers';
import { DeckTabs, MAX_TABS, useDeckTabs, type DeckTab } from './DeckTabs';
import { deleteDeck, updateDeckInfo, watchDecks, type DeckDoc } from './deckStore';
import { FolderDialog, MoveDialog, TextDialog } from './FolderDialogs';
import { branchOf, buildFolders, cannotHold, cannotNest, childrenOf, pathOf, placeOf, type Folder, type FolderMap } from './folders';
import { deleteFolder, moveDecks, saveFolder, watchFolders } from './folderStore';
import { FolderCard, FolderShape, FolderTree, menuAt, OptionsMenu, useDrop, type Dragged, type MenuItem, type MenuState } from './FolderViews';

const CanvasEditor = React.lazy(() => import('./canvas/CanvasEditor').then(module => ({ default: module.CanvasEditor })));
const PresentationView = React.lazy(() => import('./DeckPresentation'));
const when = (iso?: string) => { const date = new Date(iso || ''); return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }); };
const Busy = () => <div className="flex h-full min-h-[50vh] items-center justify-center"><Loader2 className="animate-spin text-indigo-600" size={28} aria-label="Carregando" /></div>;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const SORTS = { recent: 'Mais recentes', name: 'Nome (A a Z)', created: 'Criadas há menos tempo', size: 'Mais slides' };
type Sort = keyof typeof SORTS;
const PREFS = 'gcp_deck_list';
interface Prefs { sort: Sort; list: boolean; group: GroupBy }
const readPrefs = (): Prefs => { try { const saved = JSON.parse(localStorage.getItem(PREFS) || '{}'); return { sort: saved.sort in SORTS ? saved.sort : 'recent', list: Boolean(saved.list), group: saved.group in GROUPS ? saved.group : 'none' }; } catch { return { sort: 'recent', list: false, group: 'none' }; } };
const savedKey = (institutionId?: string, userId?: string) => `gcp_deck_filtros_${institutionId}_${userId}`;
const readSaved = (key: string): SavedFilter[] => { try { const list = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(list) ? list.filter(item => item?.id && item?.name).map(item => ({ id: String(item.id), name: String(item.name), term: String(item.term || ''), filter: readFilter(item.filter) })) : []; } catch { return []; } };
/** Cor das iniciais de cada pessoa, sempre a mesma. */
const TINTS = ['#4f46e5', '#0f766e', '#be185d', '#b45309', '#1d4ed8', '#7e22ce', '#15803d', '#b91c1c', '#0e7490', '#a21caf'];
/** Lugares que não são pasta. */
const ALL = '*', LOOSE = '*sem', OWN = '*minhas';

type PaneProps = { tab: DeckTab; on: boolean; currentUser: TeamMember; team: TeamMember[]; projects: Project[]; canSeeDoc: (item: DeckDoc) => boolean; others: { id: string; title: string }[]; incoming?: string; onBack: () => void; onSend: (id: string, clip: string) => void; onIncoming: () => void };
/** Editor de uma aba. Em segundo plano ele continua montado, sem receber clique nem teclado. */
const Pane = React.memo<PaneProps>(({ tab, on, others, ...rest }) => { const near = useMemo(() => others.filter(item => item.id !== tab.id), [others, tab.id]); return <div className="absolute inset-0" inert={!on} style={on ? undefined : { visibility: 'hidden' }}><Suspense fallback={<Busy />}><CanvasEditor {...rest} deckId={tab.id} ownerId={tab.ownerId} others={near} /></Suspense></div>; });

interface Props { currentUser: TeamMember; team: TeamMember[]; projects: Project[]; standaloneEvents: ProductionTask[] }

const Place: React.FC<{ label: string; icon?: React.ElementType; count?: number; active: boolean; onClick: () => void; accepts?: () => boolean; onDropIn?: () => void; crumb?: boolean }> = ({ label, icon: Icon, count, active, onClick, accepts, onDropIn, crumb }) => {
    const drop = useDrop(accepts || (() => false), onDropIn || (() => undefined));
    return <button type="button" {...drop.props} aria-current={active || undefined} onClick={onClick} className={`flex min-w-0 items-center gap-2 rounded-lg text-sm ${crumb ? 'px-1.5 py-1' : 'w-full px-2 py-2'} ${drop.over ? 'bg-indigo-50 ring-2 ring-indigo-500' : active ? crumb ? 'font-semibold text-slate-900' : 'bg-indigo-50 font-semibold text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`}>{Icon && <Icon size={16} className="shrink-0" />}<span className="truncate">{label}</span>{count !== undefined && <span className="ml-auto pl-1 text-xs font-normal text-slate-500">{count}</span>}</button>;
};

export const PresentationsHome: React.FC<Props> = ({ currentUser, team, projects, standaloneEvents }) => {
    const { addToast } = useToast();
    const institutionId = currentUser.institutionId;
    const [decks, setDecks] = useState<DeckDoc[] | null>(null);
    const [failed, setFailed] = useState(false);
    const [saved, setSaved] = useState<{ team: FolderMap; own: FolderMap }>({ team: {}, own: {} });
    const tabs = useDeckTabs(`gcp_deck_abas_${institutionId}_${currentUser.id}`, takeDeck), openDeck = tabs.active, [mail, setMail] = useState<{ id: string; clip: string } | null>(null);
    const neuroLinks = useContext(NeuroLinksContext);
    const [presenting, setPresenting] = useState<string | null>(null);
    const [place, setPlace] = useState(ALL);
    const [search, setSearch] = useState('');
    const [prefs, setPrefs] = useState(readPrefs);
    const [filter, setFilter] = useState(NO_FILTER);
    const filterKey = savedKey(institutionId, currentUser.id), [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
    useEffect(() => { setFilter(NO_FILTER); setSavedFilters(readSaved(filterKey)); }, [filterKey]);
    const keepFilters = (list: SavedFilter[]) => { setSavedFilters(list); try { localStorage.setItem(filterKey, JSON.stringify(list)); } catch { addToast({ type: 'warning', title: 'O filtro vale só nesta sessão', message: 'Não há espaço para guardar.' }); } };
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const [creating, setCreating] = useState(takeNew);
    const [renaming, setRenaming] = useState<DeckDoc | null>(null);
    const [removing, setRemoving] = useState<DeckDoc[] | null>(null);
    const [folderForm, setFolderForm] = useState<{ folder?: Folder; parent?: Folder; /** Apresentações que vão para a pasta assim que ela for criada. */ decks?: DeckDoc[] } | null>(null);
    const [moving, setMoving] = useState<{ decks?: DeckDoc[]; folder?: Folder } | null>(null);
    const [removingFolder, setRemovingFolder] = useState<Folder | null>(null);
    const [menu, setMenu] = useState<MenuState | null>(null);
    const allowedProjects = useMemo(() => getAllowedProjectIdsForProducer(currentUser), [currentUser]);
    const allowedEvents = useMemo(() => getScopedEventIdsForUser(currentUser), [currentUser]);
    const scoped = Boolean(allowedProjects || allowedEvents);
    // Mesmo recorte dos Docs Colaborativos para quem só acessa alguns projetos.
    const canSeeDoc = useMemo(() => (item: DeckDoc) => (!allowedProjects && !allowedEvents) || (item.eventId ? Boolean(allowedEvents?.has(item.eventId)) : Boolean(item.projectId && allowedProjects?.has(item.projectId))), [allowedProjects, allowedEvents]);
    const visibleProjects = useMemo(() => (allowedProjects ? projects.filter(project => allowedProjects.has(project.id)) : projects), [projects, allowedProjects]);
    const visibleEvents = useMemo(() => (allowedEvents ? standaloneEvents.filter(event => allowedEvents.has(event.id)) : standaloneEvents), [standaloneEvents, allowedEvents]);

    useEffect(() => { if (!institutionId) return; setDecks(null); setFailed(false); setPlace(ALL); setPicked(new Set()); return watchDecks(institutionId, currentUser.id, setDecks, error => { console.error('[Apresentações] lista', error); setFailed(true); }); }, [institutionId, currentUser.id]);
    useEffect(() => { if (!institutionId) return; setSaved({ team: {}, own: {} }); return watchFolders(institutionId, currentUser.id, (teamMap, own) => setSaved({ team: teamMap, own })); }, [institutionId, currentUser.id]);
    const [library, setLibrary] = useState<Library | null>(null);
    // Marcas e fontes da equipe, para a escolha do estilo e para as capas.
    useEffect(() => { if (!institutionId || openDeck) return; let alive = true; readLibrary(institutionId).then(found => { if (!alive) return; addCustomFonts(found.fonts); setLibrary(found); }, error => console.warn('[Apresentações] biblioteca', error)); return () => { alive = false; }; }, [institutionId, openDeck]);
    useEffect(() => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* sem espaço: a preferência vale só nesta visita */ } }, [prefs]);

    const allowed = useMemo(() => (decks || []).filter(item => item.ownerId || canSeeDoc(item)), [decks, canSeeDoc]);
    // ------------------------------------------------ abas
    const titles = useMemo(() => new Map(allowed.map(item => [item.id, item.title || 'Sem título'])), [allowed]), titleOf = (tab: DeckTab) => titles.get(tab.id) || tab.title || 'Apresentação';
    const tabNames = JSON.stringify(tabs.tabs.map(tab => ({ id: tab.id, title: titleOf(tab) }))), others = useMemo<{ id: string; title: string }[]>(() => JSON.parse(tabNames), [tabNames]);
    const openTabs = (items: DeckDoc[], show: boolean) => { const { opened, dropped } = tabs.open(items.map(item => ({ id: item.id, ownerId: item.ownerId, title: item.title })), show); if (dropped || opened < items.length) addToast({ type: 'info', title: `Até ${MAX_TABS} abas ao mesmo tempo`, message: opened < items.length ? `Foram abertas ${opened} das ${items.length} apresentações.` : 'A aba mais antiga foi fechada. Nada foi perdido.' }); else if (!show) addToast({ type: 'success', title: items.length === 1 ? 'Aberta em nova aba' : `${items.length} abertas em abas` }); };
    const seenDecks = useRef(new Set<string>());
    // Apresentação excluída, ou que a pessoa deixou de poder ver, sai das abas.
    useEffect(() => { if (!decks) return; const now = new Set(allowed.map(item => item.id)), gone = tabs.tabs.filter(tab => tab.id !== tabs.active && seenDecks.current.has(tab.id) && !now.has(tab.id)).map(tab => tab.id); now.forEach(id => seenDecks.current.add(id)); if (gone.length) tabs.close(gone); }, [decks, allowed, tabs.tabs, tabs.active]); // eslint-disable-line react-hooks/exhaustive-deps
    const goHome = useCallback(() => tabs.show(null), [tabs.show]), noMail = useCallback(() => setMail(null), []), send = useCallback((id: string, clip: string) => { setMail({ id, clip }); tabs.show(id); }, [tabs.show]);
    const everyFolder = useMemo(() => buildFolders(saved.team, saved.own, allowed), [saved, allowed]);
    /** Apresentações da pasta e do que está dentro dela. */
    const counts = useMemo(() => { const own = new Map<string, number>(); allowed.forEach(item => { const key = placeOf(everyFolder, item); if (key) own.set(key, (own.get(key) || 0) + 1); }); return new Map(everyFolder.map(item => [item.key, branchOf(everyFolder, item.key).reduce((sum, key) => sum + (own.get(key) || 0), 0)])); }, [everyFolder, allowed]);
    // Quem só acessa alguns projetos não vê o nome de pastas sem nada que possa abrir.
    const folders = useMemo(() => (scoped ? everyFolder.filter(item => item.personal || item.createdBy === currentUser.id || counts.get(item.key)) : everyFolder), [everyFolder, counts, scoped, currentUser.id]);
    const current = folders.find(item => item.key === place);
    useEffect(() => { if (decks && !place.startsWith('*') && !folders.some(item => item.key === place)) setPlace(ALL); }, [decks, folders, place]);
    const go = (key: string) => { setPlace(key); setPicked(new Set()); };

    const term = search.trim().toLocaleLowerCase('pt-BR');
    const filtering = isFiltering(filter), seeking = Boolean(term) || filtering;
    const person = useCallback((id: string): Person => { const found = team.find(item => item.id === id) || (id === currentUser.id ? currentUser : undefined); return { id, name: found?.name || 'Fora da equipe', avatarUrl: found?.avatarUrl, color: found ? TINTS[[...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 7) % TINTS.length] : '#64748b', gone: !found }; }, [team, currentUser]);
    /** Nome atual do projeto; o que ficou gravado na apresentação vale quando ele não está mais na lista. */
    const linkNames = useMemo(() => new Map([['none', 'Sem pasta'], ...folders.map(item => [item.key, pathOf(folders, item.key).map(part => part.name).join(' › ')] as [string, string])]), [folders]);
    const linkName = useCallback((key: string) => linkNames.get(key) || 'Sem pasta', [linkNames]);
    /** O que está no lugar aberto e bate com a busca. Procurar dentro de uma pasta inclui as pastas dela. */
    const here = useMemo(() => {
        const branch = current ? new Set(seeking ? branchOf(folders, current.key) : [current.key]) : null;
        return allowed.filter(item => (branch ? branch.has(placeOf(folders, item)) : place === LOOSE ? !placeOf(folders, item) : place === OWN ? item.ownerId : true) && (!term || `${item.title} ${linkName(linkOf(item))} ${person(item.createdBy).name} ${item.contentText || ''}`.toLocaleLowerCase('pt-BR').includes(term)));
    }, [allowed, folders, current, place, term, seeking, linkName, person]);
    /** Opções dos filtros: tudo o que há neste lugar, mesmo quando a pasta aberta só tem outras pastas. */
    const scope = useMemo(() => { if (!current || seeking) return here; const branch = new Set(branchOf(folders, current.key)); return allowed.filter(item => branch.has(placeOf(folders, item))); }, [current, seeking, here, folders, allowed]);
    const groups = useMemo(() => {
        const list = filterDecks(here, filter);
        if (prefs.sort === 'name') list.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'pt-BR', { numeric: true }));
        if (prefs.sort === 'created') list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        if (prefs.sort === 'size') list.sort((a, b) => (b.slideCount || 0) - (a.slideCount || 0));
        return groupDecks(list, prefs.group, { person: id => person(id || '').name, link: deck => linkName(linkOf(deck)) }, prefs.sort === 'created' ? 'createdAt' : filter.date);
    }, [here, filter, prefs.sort, prefs.group, person, linkName]);
    const shown = useMemo(() => groups.flatMap(item => item.decks), [groups]);
    const cards = !filtering && (place === ALL || current) ? childrenOf(folders, current?.key).filter(item => !term || item.name.toLocaleLowerCase('pt-BR').includes(term)) : [];
    const chosen = shown.filter(item => picked.has(item.id));

    const run = async (label: string, action: () => Promise<unknown>) => { try { await action(); return true; } catch (error) { console.error(`[Apresentações] ${label}`, error); addToast({ type: 'error', title: `Não foi possível ${label}`, message: 'Tente novamente. Se continuar, abra o aplicativo de novo.' }); return false; } };
    const move = async (items: DeckDoc[], key: string) => {
        const target = folders.find(item => item.key === key), reason = cannotHold(target, items);
        if (reason) { addToast({ type: 'warning', title: 'Não dá para mover', message: reason, duration: 6000 }); return; }
        const moved = items.filter(item => placeOf(folders, item) !== key);
        if (moved.length && await run('mover', () => moveDecks(moved, key))) { setPicked(new Set()); addToast({ type: 'success', title: target ? `${plural(moved.length, 'apresentação movida', 'apresentações movidas')} para ${target.name}` : `${plural(moved.length, 'apresentação ficou', 'apresentações ficaram')} sem pasta` }); }
    };
    const keep = async (folder: Folder) => {
        const parent = folders.find(item => item.key === folder.parent);
        // Pasta antiga, que só existia como texto nas apresentações, passa a ter registro próprio.
        if (parent && !parent.createdAt) await saveFolder(currentUser, parent);
        await saveFolder(currentUser, folder);
    };
    const nest = (folder: Folder, key: string) => { const reason = cannotNest(folders, folder.key, key); if (reason) addToast({ type: 'warning', title: 'Não dá para mover', message: reason, duration: 6000 }); else if ((folder.parent || '') !== key) void run('mover a pasta', () => keep({ ...folder, parent: key })); };

    const dragging = useRef<Dragged | null>(null);
    const onDrag = useCallback((item: Dragged | null) => { dragging.current = item; }, []);
    const accepts = (key: string) => { const item = dragging.current; return Boolean(item && ('folder' in item ? item.folder !== key && !cannotNest(folders, item.folder, key) : true)); };
    const dropIn = (key: string) => { const item = dragging.current; dragging.current = null; if (!item) return; if ('folder' in item) { const folder = folders.find(entry => entry.key === item.folder); if (folder) nest(folder, key); } else void move(allowed.filter(deck => item.decks.includes(deck.id)), key); };

    /** As abas ficam no alto e os editores abertos continuam montados por baixo da lista. */
    const shell = (home: React.ReactNode) => <div className="flex h-full min-h-0 flex-col"><DeckTabs state={tabs} titleOf={titleOf} onSlides={send} /><div className="relative min-h-0 flex-1">{tabs.tabs.filter(tab => tabs.live.includes(tab.id)).sort((a, b) => a.id.localeCompare(b.id)).map(tab => <Pane key={tab.id} tab={tab} on={tab.id === openDeck} currentUser={currentUser} team={team} projects={visibleProjects} canSeeDoc={canSeeDoc} others={others} incoming={mail?.id === tab.id ? mail.clip : undefined} onBack={goHome} onSend={send} onIncoming={noMail} />)}{home}</div></div>;
    if (openDeck) return shell(null);

    const deckMenu = (event: React.MouseEvent, deck: DeckDoc) => {
        const group = picked.has(deck.id) && chosen.length > 1 ? chosen : null, folder = folders.find(item => item.key === placeOf(folders, deck));
        const items: MenuItem[] = group ? [
            { icon: PanelTop, label: `Abrir ${group.length} em abas`, action: () => { openTabs(group, false); setPicked(new Set()); } },
            { icon: FolderInput, label: 'Mover para pasta', action: () => setMoving({ decks: group }) },
            { icon: Trash2, label: 'Excluir', action: () => setRemoving(group), danger: true, split: true },
        ] : [
            { icon: FolderOpen, label: 'Abrir', action: () => openTabs([deck], true) },
            { icon: PanelTop, label: 'Abrir em nova aba', action: () => openTabs([deck], false) },
            { icon: Presentation, label: 'Apresentar', action: () => setPresenting(deck.id) },
            ...(neuroLinks ? [{ icon: Brain, label: 'Ver no NeuroLinks', action: () => openNeuroLinks({ kind: 'deck', id: deck.id, title: deck.title, private: Boolean(deck.ownerId) }) }] : []),
            { icon: Pencil, label: 'Renomear', action: () => setRenaming(deck), split: true },
            { icon: FolderInput, label: 'Mover para pasta', action: () => setMoving({ decks: [deck] }) },
            ...(folder ? [{ icon: FolderMinus, label: 'Tirar da pasta', action: () => void move([deck], '') }] : []),
            { icon: Copy, label: 'Duplicar', action: () => void run('duplicar a apresentação', () => duplicateDeck(deck, currentUser)) },
            { icon: FileDown, label: 'Exportar arquivo .gcpdesign', action: () => void run('exportar o arquivo', () => exportDeck(deck.id)) },
            { icon: SquareCheckBig, label: picked.has(deck.id) ? 'Tirar da seleção' : 'Selecionar', action: () => toggle(deck.id) },
            { icon: Trash2, label: 'Excluir', action: () => setRemoving([deck]), danger: true, split: true },
        ];
        setMenu(menuAt(event, { title: group ? `${group.length} apresentações` : deck.title || 'Sem título', detail: group ? undefined : `${plural(deck.slideCount || 0, 'slide', 'slides')}${folder ? ` · ${folder.name}` : ''}`, items }));
    };
    const folderMenu = (event: React.MouseEvent, folder: Folder) => setMenu(menuAt(event, { title: folder.name, detail: `${plural(counts.get(folder.key) || 0, 'apresentação', 'apresentações')}`, items: [
        { icon: FolderOpen, label: 'Abrir', action: () => go(folder.key) },
        { icon: Pencil, label: 'Editar nome, cor e ícone', action: () => setFolderForm({ folder }), split: true },
        { icon: folder.pinned ? PinOff : Pin, label: folder.pinned ? 'Desafixar' : 'Fixar no início', action: () => void run('fixar a pasta', () => keep({ ...folder, pinned: !folder.pinned })) },
        { icon: FolderPlus, label: 'Nova pasta dentro dela', action: () => setFolderForm({ parent: folder }) },
        { icon: FolderInput, label: 'Mover pasta', action: () => setMoving({ folder }) },
        { icon: Trash2, label: 'Excluir pasta', action: () => setRemovingFolder(folder), danger: true, split: true },
    ] }));
    const toggle = (id: string) => setPicked(before => { const next = new Set(before); if (!next.delete(id)) next.add(id); return next; });
    const select = (event: React.MouseEvent | React.KeyboardEvent, deck: DeckDoc) => {
        if (event.shiftKey && picked.size) { const ids = shown.map(item => item.id), from = ids.findIndex(id => picked.has(id)), to = ids.indexOf(deck.id); setPicked(new Set([...picked, ...ids.slice(Math.min(from, to), Math.max(from, to) + 1)])); return; }
        if (event.metaKey || event.ctrlKey || event.shiftKey || picked.size) toggle(deck.id); else openTabs([deck], true);
    };
    const shared = { accepts, onDropIn: dropIn, onDrag, onOpen: go, onMenu: folderMenu, count: (key: string) => counts.get(key) || 0 };
    const loose = allowed.filter(item => !placeOf(folders, item)).length, own = allowed.filter(item => item.ownerId).length;
    

    return shell(
        <div className="relative h-full overflow-y-auto bg-slate-50 text-slate-800">
            <div className="mx-auto max-w-[1500px] p-4 sm:p-6">
                <div className="flex flex-wrap items-center gap-3">
                    <h1 className="mr-auto text-2xl font-bold text-slate-900">Apresentações</h1>
                    <label className="relative max-sm:w-full"><Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" /><span className="sr-only">Buscar apresentações</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder={current ? `Buscar em ${current.name}` : 'Buscar título, pasta ou conteúdo'} className="h-10 w-80 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-sm outline-none focus:border-indigo-400 max-sm:w-full" /></label>
                    <button type="button" onClick={() => setFolderForm({ parent: current })} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium hover:bg-slate-50"><FolderPlus size={17} />Nova pasta</button>
                    <button type="button" onClick={() => setCreating(true)} className="inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"><Plus size={17} />Nova apresentação</button>
                </div>
                {failed ? <p role="alert" className="mt-16 text-center text-slate-600">Não foi possível carregar as apresentações. Abra o aplicativo de novo.</p> : !decks ? <Busy /> : <div className="mt-5 flex items-start gap-6">
                    <nav aria-label="Pastas" className="sticky top-0 hidden max-h-[calc(100dvh-9rem)] w-60 shrink-0 overflow-y-auto p-0.5 lg:block">
                        <Place label="Todas" icon={Layers} count={allowed.length} active={place === ALL} onClick={() => go(ALL)} />
                        {own > 0 && <Place label="Só minhas" icon={Lock} count={own} active={place === OWN} onClick={() => go(OWN)} />}
                        {folders.length > 0 && <Place label="Sem pasta" icon={FolderMinus} count={loose} active={place === LOOSE} onClick={() => go(LOOSE)} accepts={() => accepts('')} onDropIn={() => dropIn('')} />}
                        <div className="mb-1 mt-4 flex items-center px-2"><h2 className="text-sm font-semibold text-slate-700">Pastas</h2><button type="button" onClick={() => setFolderForm({})} aria-label="Nova pasta na raiz" title="Nova pasta" className="ml-auto rounded-md p-1 text-slate-500 hover:bg-slate-100"><Plus size={16} /></button></div>
                        {folders.length ? <FolderTree {...shared} folders={folders} current={place} /> : <p className="px-2 text-xs text-slate-500">Crie pastas com cor e ícone e arraste as apresentações para elas.</p>}
                    </nav>
                    <div className="min-w-0 flex-1">
                        <div className="flex min-h-10 flex-wrap items-center gap-x-2 gap-y-2">
                            <div className="mr-auto flex min-w-0 flex-wrap items-center">
                                {current ? <><Place crumb label="Todas" active={false} onClick={() => go(ALL)} accepts={() => accepts('')} onDropIn={() => dropIn('')} />{pathOf(folders, current.key).map(item => <React.Fragment key={item.key}><ChevronRight size={14} className="shrink-0 text-slate-400" />{item.key === current.key ? <span className="flex min-w-0 items-center gap-2 px-1.5"><FolderShape color={item.color} icon={item.icon} size={28} /><h2 className="truncate font-semibold text-slate-900">{item.name}</h2></span> : <Place crumb label={item.name} active={false} onClick={() => go(item.key)} accepts={() => accepts(item.key)} onDropIn={() => dropIn(item.key)} />}</React.Fragment>)}
                                    <button type="button" onClick={event => folderMenu(event, current)} aria-haspopup="menu" aria-label={`Opções da pasta ${current.name}`} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><MoreVertical size={16} /></button></>
                                    : <><h2 className="hidden font-semibold text-slate-900 lg:block">{place === LOOSE ? 'Sem pasta' : place === OWN ? 'Só minhas' : 'Todas'}</h2>
                                        <div className="flex flex-wrap gap-1 lg:hidden">{([[ALL, 'Todas', Layers], ...(own ? [[OWN, 'Só minhas', Lock]] : []), ...(folders.length ? [[LOOSE, 'Sem pasta', FolderMinus]] : [])] as [string, string, React.ElementType][]).map(([key, label, icon]) => <div key={key}><Place label={label} icon={icon} active={place === key} onClick={() => go(key)} /></div>)}</div></>}
                            </div>
                            <select value={prefs.sort} onChange={event => setPrefs({ ...prefs, sort: event.target.value as Sort })} aria-label="Ordenar" className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-indigo-400">{Object.entries(SORTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
                            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">{([[false, LayoutGrid, 'Ver em cartões'], [true, List, 'Ver em lista']] as [boolean, React.ElementType, string][]).map(([value, Icon, label]) => <button key={label} type="button" aria-label={label} title={label} aria-pressed={prefs.list === value} onClick={() => setPrefs({ ...prefs, list: value })} className={`rounded-md p-1.5 ${prefs.list === value ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-100'}`}><Icon size={17} /></button>)}</div>
                        </div>
                        {allowed.length > 0 && <DeckFilters decks={scope} filter={filter} onChange={next => { setFilter(next); setPicked(new Set()); }} person={person} linkName={linkName} me={currentUser.id} group={prefs.group} onGroup={group => setPrefs({ ...prefs, group })} saved={savedFilters} onSaved={keepFilters} term={search} onTerm={setSearch} found={shown.length} />}
                        {cards.length > 0 && <ul aria-label="Pastas" className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{cards.map(folder => <FolderCard key={folder.key} {...shared} folder={folder} inside={childrenOf(folders, folder.key).length} />)}</ul>}
                        {chosen.length > 0 && <div role="toolbar" aria-label="Apresentações selecionadas" className="sticky top-2 z-20 mt-4 flex flex-wrap items-center gap-1.5 rounded-xl border border-indigo-200 bg-white p-2 shadow-lg"><span className="px-2 text-sm font-semibold">{plural(chosen.length, 'selecionada', 'selecionadas')}</span>
                            <button type="button" onClick={() => setPicked(new Set(shown.map(item => item.id)))} className="rounded-lg px-2.5 py-1.5 text-sm hover:bg-slate-100">Selecionar todas</button>
                            <button type="button" onClick={() => setMoving({ decks: chosen })} className="ml-auto inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700"><FolderInput size={16} />Mover para pasta</button>
                            <button type="button" onClick={() => setRemoving(chosen)} className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-red-700 hover:bg-red-50"><Trash2 size={16} />Excluir</button>
                            <button type="button" onClick={() => setPicked(new Set())} aria-label="Limpar seleção" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X size={17} /></button></div>}
                        {shown.length ? groups.map(block => <section key={block.key || 'todas'}>
                            {prefs.group !== 'none' && <h3 className="mt-6 flex items-center gap-2 text-sm font-semibold text-slate-800">{prefs.group === 'person' && <UserAvatar user={person(block.key)} sizeClassName="h-7 w-7" textClassName="text-[10px]" />}<span className="first-letter:uppercase">{block.label}</span><span className="font-normal text-slate-500">{block.decks.length}</span></h3>}
                            <ul aria-label={block.label || 'Apresentações'} className={prefs.list ? 'mt-4 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white' : 'mt-4 grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4'}>
                                {block.decks.map(deck => {
                                    const on = picked.has(deck.id), folder = current && !seeking ? undefined : folders.find(item => item.key === placeOf(folders, deck)), link = '', author = person(deck.createdBy), editor = person(deck.lastModifiedBy);
                                    return <li key={deck.id} draggable onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', deck.title || ''); onDrag({ decks: on ? chosen.map(item => item.id) : [deck.id] }); }} onDragEnd={() => onDrag(null)} onContextMenu={event => deckMenu(event, deck)}
                                        className={`group relative ${prefs.list ? `flex items-center ${on ? 'bg-indigo-50' : 'hover:bg-slate-50'}` : `rounded-xl border bg-white shadow-sm transition-shadow hover:shadow-md ${on ? 'border-indigo-500 ring-2 ring-indigo-500' : 'border-slate-200'}`}`}>
                                        <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(deck.id)} aria-label={`Selecionar ${deck.title}`} className={`grid h-6 w-6 shrink-0 place-items-center rounded-md border transition-opacity ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-400 bg-white text-transparent hover:border-indigo-600'} ${prefs.list ? 'ml-3' : `absolute left-2.5 top-2.5 z-10 focus-visible:opacity-100 ${on || picked.size ? '' : 'opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100'}`}`}><Check size={15} strokeWidth={3} /></button>
                                        <div role="button" tabIndex={0} aria-label={`Abrir ${deck.title || 'Sem título'}`} onClick={event => select(event, deck)} onAuxClick={event => { if (event.button === 1) { event.preventDefault(); openTabs([deck], false); } }} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); select(event, deck); } }} className={`min-w-0 cursor-pointer ${prefs.list ? 'flex flex-1 items-center gap-3 p-2.5' : 'block w-full rounded-xl'}`}>
                                            <span className={`pointer-events-none block overflow-hidden ${prefs.list ? 'w-24 shrink-0 rounded-md border border-slate-200' : 'w-full rounded-t-xl border-b border-slate-100'}`}><DeckCover deck={deck} framed /></span>
                                            <span className={prefs.list ? 'block min-w-0 flex-1' : 'block p-3 pr-20'}><span className="block truncate font-semibold text-slate-900" title={deck.title}>{deck.title || 'Sem título'}</span>
                                                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500"><span title={`Criada por ${author.name}${editor.id !== author.id ? `. Última mudança: ${editor.name}` : ''}`}><UserAvatar user={author} sizeClassName="h-5 w-5" textClassName="text-[8px]" /></span>{deck.ownerId && <Lock size={11} className="shrink-0" aria-label="Privada" />}<span className="truncate">{plural(deck.slideCount || 0, 'slide', 'slides')} · {when(deck.updatedAt)}{link ? ` · ${link}` : ''}</span></span>
                                                {folder && <span className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600"><FolderShape color={folder.color} icon={folder.icon} size={18} /><span className="truncate">{folder.name}</span></span>}</span>
                                        </div>
                                        <div className={prefs.list ? 'flex shrink-0 pr-2' : 'absolute bottom-3 right-2 flex'}>
                                            <button type="button" onClick={() => setPresenting(deck.id)} aria-label={`Apresentar ${deck.title}`} title="Apresentar" className="rounded-lg p-2 text-indigo-600 hover:bg-indigo-50"><Presentation size={17} /></button>
                                            <button type="button" onClick={event => deckMenu(event, deck)} aria-haspopup="menu" aria-label={`Opções de ${deck.title}`} title="Opções" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><MoreVertical size={17} /></button>
                                        </div>
                                    </li>;
                                })}
                            </ul>
                        </section>) : filtering ? <div className="mt-16 text-center"><p className="text-slate-600">Nenhuma apresentação com esses filtros{current ? ` em ${current.name}` : ''}.</p><button type="button" onClick={() => setFilter(NO_FILTER)} className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50">Limpar filtros</button></div> : term ? <p className="mt-16 text-center text-slate-500">Nenhuma apresentação encontrada nesta busca.</p>
                            : current ? <div className="mt-12 text-center"><span className="inline-block"><FolderShape color={current.color} icon={current.icon} size={72} /></span><h2 className="mt-3 font-semibold">Nenhuma apresentação solta aqui</h2><p className="mx-auto mt-1 max-w-md text-sm text-slate-500">Arraste apresentações para esta pasta, use “Mover para pasta” no menu de cada uma ou crie uma nova aqui dentro.</p></div>
                                : allowed.length ? <p className="mt-16 text-center text-slate-500">Todas as apresentações estão em pastas.</p> : (
                                    <div className="mt-16 text-center"><Presentation size={36} className="mx-auto text-indigo-500" /><h2 className="mt-3 text-lg font-semibold">Crie a primeira apresentação</h2><p className="mx-auto mt-1 max-w-md text-sm text-slate-500">Comece por um modelo ou transforme em slides uma página, uma base de dados, um orçamento ou um arquivo do PowerPoint ou em PDF.</p></div>
                                )}
                    </div>
                </div>}
            </div>
            {menu && <OptionsMenu menu={menu} onClose={() => setMenu(null)} />}
            {creating && <CreateDialog library={library} currentUser={currentUser} team={team} projects={visibleProjects} events={visibleEvents} canSeeDoc={canSeeDoc} folder={current?.key || ''} folders={folders.map(item => ({ key: item.key, label: linkName(item.key) }))} onlyPrivate={current?.personal} onClose={() => setCreating(false)} onCreated={(id, ownerId, warning) => { setCreating(false); tabs.open([{ id, ownerId }]); if (warning) addToast({ type: 'warning', title: 'Apresentação criada', message: warning }); }} />}
            {renaming && <TextDialog title="Renomear apresentação" label="Título" value={renaming.title || ''} required onClose={() => setRenaming(null)} onSubmit={title => { const deck = renaming; setRenaming(null); void run('salvar a alteração', () => updateDeckInfo(deck, { title }, currentUser.id)); }} />}
            {folderForm && <FolderDialog folder={folderForm.folder} parent={folderForm.parent} userId={currentUser.id} onClose={() => setFolderForm(null)} onSave={folder => { const items = folderForm.decks || []; setFolderForm(null); void run('salvar a pasta', async () => { const reason = cannotHold(folder, items); await keep(folder); if (reason) addToast({ type: 'warning', title: 'Pasta criada, mas nada foi movido', message: reason, duration: 6000 }); else if (items.length) { await moveDecks(items, folder.key); setPicked(new Set()); } }); }} />}
            {moving && <MoveDialog title={moving.folder ? `Mover a pasta ${moving.folder.name}` : moving.decks!.length === 1 ? 'Mover para pasta' : `Mover ${moving.decks!.length} apresentações`} folders={folders} folder={moving.folder} decks={moving.decks} current={moving.folder ? moving.folder.parent || '' : new Set(moving.decks!.map(item => placeOf(folders, item))).size === 1 ? placeOf(folders, moving.decks![0]) : undefined} onClose={() => setMoving(null)} onMove={key => { const { folder, decks: items } = moving; setMoving(null); if (folder) nest(folder, key); else void move(items!, key); }} onCreate={moving.decks ? () => { setFolderForm({ decks: moving.decks }); setMoving(null); } : undefined} />}
            <ConfirmModal isOpen={Boolean(removing)} title={removing && removing.length > 1 ? `Excluir ${removing.length} apresentações` : 'Excluir apresentação'} message={removing && removing.length > 1 ? `As ${removing.length} apresentações selecionadas serão excluídas. Esta ação não pode ser desfeita.` : `“${removing?.[0]?.title || ''}” será excluída. Esta ação não pode ser desfeita.`} onClose={() => setRemoving(null)} onConfirm={() => { const items = removing!; setRemoving(null); void run('excluir', async () => { for (const deck of items) await deleteDeck(deck); setPicked(new Set()); }); }} />
            <ConfirmModal isOpen={Boolean(removingFolder)} title="Excluir pasta" message={`A pasta “${removingFolder?.name || ''}” será excluída. As apresentações e as pastas dentro dela não são apagadas: ficam ${removingFolder?.parent ? `em ${folders.find(item => item.key === removingFolder.parent)?.name}` : 'fora dela, em Todas'}.`} onClose={() => setRemovingFolder(null)} onConfirm={() => { const folder = removingFolder!; setRemovingFolder(null); if (place === folder.key) go(folder.parent || ALL); void run('excluir a pasta', () => deleteFolder(currentUser, folder, everyFolder, decks || [])); }} />
            {presenting && allowed.some(item => item.id === presenting) && <Suspense fallback={null}><PresentationView deck={allowed.find(item => item.id === presenting)!} userId={currentUser.id} onClose={() => setPresenting(null)} /></Suspense>}
        </div>
    );
};
