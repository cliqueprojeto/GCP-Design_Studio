import React, { Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, FileUp, Loader2, Lock, Plus, Rows3, Search, Users, Waypoints, X } from 'lucide-react';
import type { ProductionTask, Project, TeamMember } from '../../../types';
import { isProducerProfile } from '../../../utils/accessControl';
import { useFeedbackDialogFocus } from '../../context/useFeedbackDialogFocus';
import { createBoardThemePortal } from '../Boards/BoardWorkspaceTheme';
import type { AddedSlides } from './AddContentDialog';
import { sceneToCanvas, specsToNodes, themeOfStyle } from './canvas/convert';
import { matchPages, sizeText, type PageSize } from './canvas/formats';
import { framesOf, slideItems } from './canvas/geometry';
import { STYLES } from './canvas/palette';
import { SizePicker } from './canvas/SizePicker';
import { brandStyle, createCanvasDeck, type Library } from './canvas/store';
import { buildTemplate, findTemplates, readyToBuild, TEMPLATE_GROUPS, templateById, templateSize, templateStyle, TEMPLATES, type Template, type TemplateGroup } from './canvas/templates';
import './canvas/canvas.css';
import { Thumb } from './canvas/Thumb';
import type { CanvasData, CanvasNode, DeckStyle } from './canvas/types';
import { parseDeck } from './deckModel';
import type { DeckDoc } from './deckStore';

const AddContentDialog = React.lazy(() => import('./AddContentDialog').then(module => ({ default: module.AddContentDialog })));
const CTX = {};
const BLANK = '';
const blankPage = (style: DeckStyle, size: PageSize) => matchPages(specsToNodes([{ layout: 'cover', title: 'Título da apresentação', subtitle: 'Subtítulo, data ou nome da equipe' }], style), size);
/** Cada miniatura só é desenhada quando chega perto da tela. */
const Cover: React.FC<{ item: Template }> = ({ item }) => {
    const box = useRef<HTMLSpanElement>(null), [near, setNear] = useState(false), size = templateSize(item);
    useEffect(() => { const watch = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { setNear(true); watch.disconnect(); } }, { rootMargin: '300px' }); watch.observe(box.current!); return () => watch.disconnect(); }, []);
    const nodes = useMemo(() => (near ? buildTemplate(item, undefined, undefined, 1) : []), [near, item]);
    return <span ref={box} className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-lg bg-slate-100 p-2"><span className="block overflow-hidden rounded-[3px] shadow-md" style={size.w / size.h > 4 / 3 ? { width: '100%' } : { height: '100%', aspectRatio: `${size.w} / ${size.h}` }}>{nodes.length > 0 && <Thumb nodes={nodes.slice(1)} edges={[]} frame={nodes[0]} ctx={CTX} scope={`m-${item.id}`} />}</span></span>;
};
const Pages: React.FC<{ nodes: CanvasNode[] }> = ({ nodes }) => {
    const frames = framesOf(nodes), [at, setAt] = useState(0), shown = frames[Math.min(at, frames.length - 1)]; if (!shown) return null; const tall = shown.h > shown.w;
    return <div><div className="flex items-center justify-center overflow-hidden rounded-xl bg-slate-100 p-3" style={{ height: 230 }}><span className="block overflow-hidden rounded shadow-lg" style={shown.w / shown.h > 1.6 ? { width: '100%' } : { height: '100%', aspectRatio: `${shown.w} / ${shown.h}` }}><Thumb nodes={slideItems(nodes, shown)} edges={[]} frame={shown} ctx={CTX} scope="previa" /></span></div>
        {frames.length > 1 && <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" aria-label="Páginas do modelo">{frames.map((frame, i) => <button key={frame.id} type="button" title={frame.text} aria-label={`Página ${i + 1}: ${frame.text}`} aria-pressed={i === at} onClick={() => setAt(i)} className={`shrink-0 overflow-hidden rounded border-2 ${i === Math.min(at, frames.length - 1) ? 'border-indigo-600' : 'border-transparent'}`} style={{ width: tall ? 40 : 72 }}><Thumb nodes={slideItems(nodes, frame)} edges={[]} frame={frame} ctx={CTX} scope={`p${i}`} /></button>)}</div>}</div>;
};

export const CreateDialog: React.FC<{ library: Library | null; currentUser: TeamMember; team: TeamMember[]; projects: Project[]; events: ProductionTask[]; canSeeDoc: (item: DeckDoc) => boolean; folder: string; /** Dentro de uma pasta pessoal só cabem apresentações privadas. */ onlyPrivate?: boolean; onClose: () => void; onCreated: (id: string, ownerId?: string, warning?: string) => void }> = ({ library, currentUser, team, projects, events, canSeeDoc, folder, onlyPrivate, onClose, onCreated }) => {
    const [template, setTemplate] = useState(BLANK), [group, setGroup] = useState<TemplateGroup | ''>(''), [term, setTerm] = useState('');
    const [view, setView] = useState<'slides' | 'free'>('slides'), [styleId, setStyleId] = useState(''), [ownSize, setOwnSize] = useState<PageSize | null>(null), [part, setPart] = useState<'size' | 'style' | ''>('');
    const brands = useMemo(() => (library?.brands || []).map(brandStyle), [library]);
    const styles = useMemo(() => [...brands, ...STYLES], [brands]);
    const item = templateById(template);
    /** Estilo escolhido; sem escolha, o kit padrão da equipe ou o que nasceu com o modelo. */
    const style: DeckStyle = styles.find(entry => entry.id === (styleId || (library?.brandId ? `marca-${library.brandId}` : item ? item.style : ''))) || (item ? templateStyle(item) : STYLES[0]);
    const size = ownSize || (item ? templateSize(item) : { w: 1280, h: 720 });
    const [title, setTitle] = useState(''), [link, setLink] = useState(''), [isPrivate, setPrivate] = useState(Boolean(onlyPrivate)), [content, setContent] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
    const close = () => { if (!busy) onClose(); };
    const focus = useFeedbackDialogFocus(!content, close);
    const mustLink = isProducerProfile(currentUser) && !isPrivate, blocked = mustLink && !link;
    // As letras são medidas com as fontes carregadas; sem rede, os modelos aparecem com medida aproximada.
    const [ready, setReady] = useState(false);
    useEffect(() => { let alive = true; void readyToBuild([...new Set(TEMPLATES.map(entry => entry.style))].map(id => STYLES.find(entry => entry.id === id)!)).catch(cause => console.warn('[Apresentações] fontes dos modelos', cause)).then(() => { if (alive) setReady(true); }); return () => { alive = false; }; }, []);
    const [styleReady, setStyleReady] = useState('');
    useEffect(() => { let alive = true; void readyToBuild([style]).catch(() => undefined).then(() => { if (alive) setStyleReady(style.id); }); return () => { alive = false; }; }, [style]);
    const calm = useDeferredValue(size), nodes = useMemo(() => (item ? buildTemplate(item, style, calm) : blankPage(style, calm)), [item, style, calm.w, calm.h, ready, styleReady]); // eslint-disable-line react-hooks/exhaustive-deps
    const found = useMemo(() => findTemplates(group, term), [group, term]);

    const create = async (name: string, data: CanvasData, linked?: AddedSlides['project']) => {
        const eventId = link.startsWith('event:') ? link.slice(6) : '', project = projects.find(entry => entry.id === link) || (!link && linked ? projects.find(entry => entry.id === linked.id) : undefined);
        const ownerId = isPrivate ? currentUser.id : undefined;
        const id = await createCanvasDeck({ title: title.trim() || name, institutionId: currentUser.institutionId!, user: currentUser, ownerId, folder, project, eventId, eventName: events.find(entry => entry.id === eventId)?.name, data: { ...data, style, view } });
        return { id, ownerId };
    };
    const fromTemplate = async () => {
        setBusy(true); setError('');
        try {
            await readyToBuild([style]).catch(() => undefined);
            const { id, ownerId } = await create(item?.title || 'Nova apresentação', { nodes: item ? buildTemplate(item, style, size) : blankPage(style, size), edges: [] });
            onCreated(id, ownerId);
        } catch (cause) { console.error('[Apresentações] criar', cause); setError('Não foi possível criar a apresentação. Tente novamente.'); setBusy(false); }
    };
    const pick = (id: string) => { setTemplate(id); setOwnSize(null); };

    if (content) return <Suspense fallback={null}><AddContentDialog title="Criar a partir de conteúdo" submitLabel="Criar apresentação" institutionId={currentUser.institutionId!} currentUser={currentUser} team={team} projects={projects} canSeeDoc={canSeeDoc} theme={themeOfStyle(style)} existing={[]} onClose={() => setContent(false)}
        onAdd={async added => { const data = added.canvas || sceneToCanvas(added.elements, added.files, parseDeck({ order: added.order, slides: added.slides }), added.background || style.bg, style), { id, ownerId } = await create(added.title, data, added.project); onCreated(id, ownerId, added.warning); }} /></Suspense>;
    const chip = (id: TemplateGroup | '', label: string) => <button key={id || 'todos'} type="button" aria-pressed={group === id} onClick={() => setGroup(id)} className={`shrink-0 rounded-lg px-3 py-1.5 text-sm ${group === id ? 'bg-indigo-600 font-semibold text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{label}</button>;
    const card = (id: string, name: string, detail: string, art: React.ReactNode) => <button key={id || 'branco'} type="button" aria-pressed={template === id} onClick={() => pick(id)} className={`flex flex-col rounded-xl border-2 p-2 text-left transition-shadow hover:shadow-md ${template === id ? 'border-indigo-600 bg-indigo-50' : 'border-transparent bg-white'}`}>{art}<span className="mt-2 block text-sm font-semibold leading-tight">{name}</span><span className="mt-0.5 block text-xs text-slate-500">{detail}</span></button>;
    const fold = (id: 'size' | 'style', label: string, now: React.ReactNode, body: React.ReactNode) => <div className="rounded-xl border border-slate-200"><button type="button" aria-expanded={part === id} onClick={() => setPart(part === id ? '' : id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm"><span className="shrink-0 text-slate-600">{label}</span><span className="ml-auto flex min-w-0 items-center gap-2 font-medium">{now}</span><ChevronDown size={16} className={`shrink-0 text-slate-500 transition-transform ${part === id ? 'rotate-180' : ''}`} /></button>{part === id && <div className="border-t border-slate-100 p-3">{body}</div>}</div>;
    const swatch = (entry: DeckStyle) => <span className="flex h-8 w-12 shrink-0 items-center justify-center gap-1 rounded-md border border-slate-300" style={{ background: entry.bg }}><span className="text-xs font-bold" style={{ color: entry.ink }}>Ag</span><span className="flex flex-col gap-0.5"><span className="h-1.5 w-1.5 rounded-full" style={{ background: entry.accent }} /><span className="h-1.5 w-1.5 rounded-full" style={{ background: entry.accent2 }} /></span></span>;
    const choice = (active: boolean, onClick: () => void, Icon: React.ElementType, label: string) => <button key={label} type="button" aria-pressed={active} onClick={onClick} className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-2.5 py-2 text-sm ${active ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700' : 'border-slate-200 hover:border-slate-300'}`}><Icon size={15} />{label}</button>;
    return createBoardThemePortal(<div className="fixed inset-0 z-[10100] flex items-center justify-center bg-slate-950/50 p-2 sm:p-4" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
        <div ref={focus} role="dialog" aria-modal="true" aria-label="Nova apresentação" className="flex h-full max-h-[920px] w-full min-w-0 max-w-7xl flex-col overflow-hidden rounded-2xl bg-white text-slate-800 shadow-2xl">
            <form className="flex min-h-0 flex-1 flex-col" onSubmit={event => { event.preventDefault(); if (!blocked && !busy) void fromTemplate(); }}>
                <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3 sm:px-5"><h2 className="font-bold max-sm:flex-1">Nova apresentação ou peça gráfica</h2><label className="relative order-last w-full sm:order-none sm:ml-auto sm:w-72"><Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" /><span className="sr-only">Buscar modelos</span><input value={term} onChange={event => setTerm(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} placeholder="Buscar: cartaz, defesa, orçamento" className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-sm outline-none focus:border-indigo-400" /></label><button type="button" onClick={close} disabled={busy} aria-label="Fechar" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div>
                <div className="min-h-0 flex-1 overflow-y-auto lg:flex lg:overflow-hidden">
                    <div className="min-w-0 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
                        <div className="flex gap-1.5 px-4 py-3 max-sm:overflow-x-auto max-sm:[scrollbar-width:none] sm:flex-wrap sm:px-5">{chip('', 'Todos')}{(Object.entries(TEMPLATE_GROUPS) as [TemplateGroup, string][]).map(([id, label]) => chip(id, label))}</div>
                        <div className="grid grid-cols-2 content-start gap-2 px-3 pb-4 max-lg:max-h-[46dvh] max-lg:overflow-y-auto sm:grid-cols-3 sm:px-4 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                            {!term && !group && card(BLANK, 'Em branco', 'Comece do zero, no tamanho que quiser', <span className="grid aspect-[4/3] w-full place-items-center rounded-lg border-2 border-dashed border-slate-300 text-slate-500"><Plus size={28} /></span>)}
                            {ready ? found.map(entry => card(entry.id, entry.title, `${entry.detail}${entry.pages.length > 1 ? ` · ${entry.pages.length} páginas` : ''}`, <Cover item={entry} />)) : <p className="col-span-full flex items-center justify-center gap-2 py-16 text-sm text-slate-500"><Loader2 size={18} className="animate-spin" />Preparando os modelos</p>}
                            {ready && !found.length && <p className="col-span-full py-16 text-center text-sm text-slate-500">Nenhum modelo com essas palavras. Tente um termo mais simples ou outra categoria.</p>}
                        </div>
                    </div>
                    <div className="space-y-3 border-slate-200 p-4 max-lg:border-t min-w-0 lg:w-[380px] lg:shrink-0 xl:w-[420px] lg:overflow-y-auto lg:border-l">
                        <Pages key={template} nodes={nodes} />
                        <div><p className="font-semibold">{item?.title || 'Em branco'}</p><p className="text-sm text-slate-500">{item ? item.detail : 'Uma página de título para começar'}</p></div>
                        <input value={title} maxLength={120} onChange={event => setTitle(event.target.value)} aria-label="Título" placeholder="Título (opcional)" className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-400" />
                        {fold('size', 'Tamanho', <span className="truncate">{sizeText(size)}</span>, <SizePicker key={template} value={size} onChange={setOwnSize} />)}
                        {fold('style', 'Cores e fontes', <>{swatch(style)}<span className="truncate">{style.label}</span></>, <div className="grid grid-cols-2 gap-1.5">{styles.map(entry => <button key={entry.id} type="button" aria-pressed={style.id === entry.id} onClick={() => setStyleId(entry.id)} className={`flex items-center gap-2 rounded-lg border p-1.5 text-left text-sm ${style.id === entry.id ? 'border-indigo-500 bg-indigo-50 font-semibold' : 'border-slate-200 hover:border-slate-300'}`}>{swatch(entry)}<span className="min-w-0"><span className="block truncate">{entry.label}</span>{entry.id.startsWith('marca-') && <span className="block text-xs font-normal text-slate-500">Kit de marca</span>}</span></button>)}</div>)}
                        <label className="block text-sm"><span className="mb-1 block text-slate-600">Projeto ou evento{mustLink ? '' : ' (opcional)'}</span><select value={link} onChange={event => setLink(event.target.value)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2 outline-none focus:border-indigo-400"><option value="">{mustLink ? 'Selecione' : 'Sem vínculo'}</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}{events.length > 0 && <optgroup label="Eventos avulsos">{events.map(event => <option key={event.id} value={`event:${event.id}`}>{event.name}</option>)}</optgroup>}</select></label>
                        <fieldset hidden><legend className="mb-1 text-sm text-slate-600">Quem pode ver</legend><div className="flex gap-2">{!onlyPrivate && choice(!isPrivate, () => setPrivate(false), Users, 'Equipe')}{choice(isPrivate, () => setPrivate(true), Lock, 'Só eu')}</div></fieldset>
                        <fieldset><legend className="mb-1 text-sm text-slate-600">Modo de trabalho</legend><div className="flex gap-2">{choice(view === 'slides', () => setView('slides'), Rows3, 'Páginas')}{choice(view === 'free', () => setView('free'), Waypoints, 'Quadro livre')}</div></fieldset>
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-4 py-3 sm:px-5">
                    <button type="button" disabled={busy || blocked} onClick={() => setContent(true)} className="mr-auto inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"><FileUp size={16} /><span className="sm:hidden">Usar conteúdo pronto</span><span className="max-sm:hidden">Usar meus conteúdos, PowerPoint ou PDF</span></button>
                    {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : blocked && <p className="text-sm text-slate-600">Escolha o projeto ou evento.</p>}
                    <button type="button" onClick={close} disabled={busy} className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">Cancelar</button>
                    <button type="submit" disabled={busy || blocked} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy && <Loader2 size={15} className="animate-spin" />}Criar</button>
                </div>
            </form>
        </div>
    </div>, document.body);
};
