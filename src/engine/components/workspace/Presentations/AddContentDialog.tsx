import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Database, FileText, FileUp, LayoutTemplate, Loader2, Lock, Search, Shapes, Wallet, X } from 'lucide-react';
import type { Project, TeamMember } from '../../../types';
import { useFeedbackDialogFocus } from '../../context/useFeedbackDialogFocus';
import { createBoardThemePortal } from '../Boards/BoardWorkspaceTheme';
import { CONTENT_TEMPLATES } from '../Docs/page/contentTemplates';
import { pageLinkHref } from '../Docs/page/pageLinks';
import { buildSlides, cloneElements, newElementId, parseDeck, slidesOf, type DeckElement, type DeckTheme, type SlideMeta } from './deckModel';
import type { DeckFiles } from './deckRender';
import type { CanvasData } from './canvas/types';
import { listBoards, listPages, readScene, type DeckDoc } from './deckStore';

export type ContentTab = 'pages' | 'databases' | 'budgets' | 'templates' | 'boards' | 'pptx';
/** Slides prontos para entrar numa apresentação, nova ou existente. */
export interface AddedSlides { title: string; elements: DeckElement[]; files: DeckFiles; order: string[]; slides: Record<string, SlideMeta>; warning?: string; background?: string; project?: { id: string; name: string }; /** Slides já no formato do editor próprio. */ canvas?: CanvasData }

const TABS: [ContentTab, React.ElementType, string][] = [['pages', FileText, 'Páginas'], ['databases', Database, 'Bases de dados'], ['budgets', Wallet, 'Orçamentos'], ['templates', LayoutTemplate, 'Modelos'], ['pptx', FileUp, 'PowerPoint ou PDF']];
interface Entry { id: string; label: string; detail?: string; private?: boolean; load: () => Promise<AddedSlides> }

const imageFile = async (url: string) => {
    const { fetchDataUrl } = await import('./deckRender');
    const data = await fetchDataUrl(url).catch(() => null);
    const size = await new Promise<{ width: number; height: number } | null>(resolve => { const img = new Image(); img.onload = () => resolve({ width: img.naturalWidth || 800, height: img.naturalHeight || 450 }); img.onerror = () => resolve(null); img.src = data || url; });
    return size && { ...size, file: { id: newElementId(), mimeType: data?.match(/^data:([^;,]+)/)?.[1] || 'image/png', created: Date.now(), dataURL: /^https?:/.test(url) ? url : data || url } };
};

/** Copia os slides de uma Lousa ou apresentação; sem molduras, o desenho inteiro vira um slide. */
export const slidesFromScene = (source: DeckDoc, existing: readonly DeckElement[]): AddedSlides => {
    const scene = readScene(source.content), deck = parseDeck(source.deck);
    let elements = scene.elements, frames = slidesOf(elements, deck.order);
    if (!elements.length) throw new Error('LOUSA_VAZIA');
    if (!frames.length) {
        const x1 = Math.min(...elements.map(el => el.x)), y1 = Math.min(...elements.map(el => el.y)), x2 = Math.max(...elements.map(el => el.x + el.width)), y2 = Math.max(...elements.map(el => el.y + el.height));
        const height = Math.max(y2 - y1 + 80, (x2 - x1 + 80) * 9 / 16), width = height * 16 / 9;
        const frame: DeckElement = { id: newElementId(), type: 'frame', name: source.title, x: (x1 + x2 - width) / 2, y: (y1 + y2 - height) / 2, width, height, groupIds: [], boundElements: [], opacity: 100, angle: 0 };
        elements = [...elements.map(el => ({ ...el, frameId: frame.id })), frame];
        frames = [frame];
    }
    // O desenho entra inteiro, abaixo do que já existe, para não quebrar conectores entre molduras.
    const top = Math.min(...elements.map(el => el.y)), left = Math.min(...elements.map(el => el.x));
    const used = existing.filter(el => !el.isDeleted), y = used.length ? Math.max(...used.map(el => el.y + el.height)) + 260 : 0;
    const { elements: copied, ids } = cloneElements(elements, -left, y - top);
    const slides = Object.fromEntries(Object.entries(deck.slides).filter(([id]) => ids.has(id)).map(([id, meta]) => [ids.get(id)!, meta]));
    return { title: source.title, elements: copied, files: scene.files, order: frames.map(frame => ids.get(frame.id)!), slides, background: scene.background };
};

export const AddContentDialog: React.FC<{
    title: string; submitLabel: string; institutionId: string; currentUser: TeamMember; team: TeamMember[]; projects: Project[];
    /** Quando a pessoa só acessa alguns projetos e eventos. */
    canSeeDoc?: (item: DeckDoc) => boolean;
    theme: DeckTheme; existing: readonly DeckElement[]; initialTab?: ContentTab; onClose: () => void; onAdd: (added: AddedSlides) => Promise<void> | void;
}> = ({ title, submitLabel, institutionId, currentUser, team, projects, canSeeDoc = () => true, theme, existing, initialTab = 'pages', onClose, onAdd }) => {
    const [tab, setTab] = useState<ContentTab>(initialTab);
    const [lists, setLists] = useState<Partial<Record<ContentTab, Entry[]>>>({});
    const [search, setSearch] = useState('');
    const [selected, setSelected] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [step, setStep] = useState('');
    const input = useRef<HTMLInputElement>(null);
    const close = () => { if (!busy) onClose(); };
    const focus = useFeedbackDialogFocus(true, close);
    const people = useMemo(() => team.map(member => ({ id: member.id, name: member.name })), [team]);

    const fromSpecs = async (name: string, specs: import('./deckContent').DraftSlide[], extra: Partial<AddedSlides> = {}): Promise<AddedSlides> => {
        const files: DeckFiles = {};
        let failed = 0;
        const ready = await Promise.all(specs.map(async ({ imageUrl, ...spec }) => {
            if (!imageUrl) return spec;
            const image = await imageFile(imageUrl);
            if (!image) { failed++; return { ...spec, layout: 'section' as const, subtitle: 'Imagem indisponível' }; }
            files[image.file.id] = image.file;
            return { ...spec, image: { fileId: image.file.id, width: image.width, height: image.height } };
        }));
        const { finishElements } = await import('./deckRender');
        const built = buildSlides(ready, theme, existing);
        return { title: name, ...built, elements: await finishElements(built.elements), files, warning: failed ? `${failed} ${failed === 1 ? 'imagem não pôde ser trazida' : 'imagens não puderam ser trazidas'}.` : undefined, ...extra };
    };

    const loaders: Partial<Record<ContentTab, () => Promise<Entry[]>>> = {
        pages: async () => (await listPages(institutionId, currentUser.id)).filter(item => item.ownerId || canSeeDoc(item)).map(item => ({
            id: item.id, label: item.title || 'Sem título', detail: item.projectName || item.eventName, private: Boolean(item.ownerId),
            load: async () => {
                const [{ htmlSlides }, { readDatabase }] = await Promise.all([import('./deckContent'), import('../Docs/page/databaseStore')]);
                const html = item.content || '', ids = [...new Set([...html.matchAll(/data-database-id="([^"]+)"/g)].map(match => match[1]))];
                const databases = new Map(await Promise.all(ids.map(async id => [id, await readDatabase(id, institutionId)] as const)));
                return fromSpecs(item.title, htmlSlides(html, { title: item.title || 'Sem título', subtitle: item.projectName || item.eventName, source: { label: item.title || 'Página', href: pageLinkHref(item.id) }, people, databases }), item.projectId ? { project: { id: item.projectId, name: item.projectName || '' } } : {});
            },
        })),
        databases: async () => {
            const { listDatabases, readDatabase } = await import('../Docs/page/databaseStore');
            return (await listDatabases(institutionId)).map(base => ({
                id: base.id, label: base.title || 'Base de dados', detail: `${base.fields.length} campos`,
                load: async () => {
                    const data = await readDatabase(base.id, institutionId);
                    if (!data) throw new Error('Base indisponível');
                    const { databaseSlides } = await import('./deckContent');
                    return fromSpecs(base.title, databaseSlides(data, undefined, people, { label: base.title || 'Base de dados', ...(base.sourceDocId ? { href: pageLinkHref(base.sourceDocId) } : {}) }));
                },
            }));
        },
        budgets: async () => {
            const { budgetLines } = await import('../Docs/page/budgetReadjustment');
            return projects.map(project => ({ project, count: budgetLines(project).length })).filter(item => item.count).sort((a, b) => a.project.name.localeCompare(b.project.name, 'pt-BR')).map(({ project, count }) => ({
                id: project.id, label: project.name, detail: `${count} ${count === 1 ? 'rubrica' : 'rubricas'}`,
                load: async () => { const { budgetSlides } = await import('./deckContent'); return fromSpecs(`Orçamento · ${project.name}`, budgetSlides(project), { project: { id: project.id, name: project.name } }); },
            }));
        },
        templates: async () => CONTENT_TEMPLATES.map(item => ({
            id: item.id, label: item.title, detail: item.description,
            load: async () => { const { htmlSlides } = await import('./deckContent'); return fromSpecs(item.title, htmlSlides(item.build({ today: new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }), author: currentUser.name }).replace(/^<h2>[^<]*<\/h2>/, ''), { title: item.title, subtitle: item.description })); },
        })),
        boards: async () => (await listBoards(institutionId)).filter(canSeeDoc).map(item => { const frames = slidesOf(readScene(item.content).elements).length; return { id: item.id, label: item.title || 'Lousa', detail: frames ? `${frames} ${frames === 1 ? 'moldura' : 'molduras'}` : 'Sem molduras: o desenho vira um slide', load: async () => slidesFromScene(item, existing) }; }),
    };

    useEffect(() => {
        setSelected(''); setError('');
        const load = loaders[tab];
        if (!load || lists[tab]) return;
        let alive = true;
        load().then(list => { if (alive) setLists(prev => ({ ...prev, [tab]: list })); }, cause => { console.error('[Apresentações] listar conteúdo', cause); if (alive) { setLists(prev => ({ ...prev, [tab]: [] })); setError('Não foi possível carregar a lista. Abra esta janela de novo.'); } });
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab]);

    const add = async (load: () => Promise<AddedSlides>) => {
        if (busy) return;
        setBusy(true); setError('');
        try {
            const added = await load();
            if (!added.order.length) { setError('Não há conteúdo para transformar em slides.'); return; }
            await onAdd(added);
        } catch (cause) {
            console.error('[Apresentações] trazer conteúdo', cause);
            const known: Record<string, string> = { ARQUIVO_INVALIDO: 'Este arquivo não é uma apresentação .pptx válida. Arquivos .ppt antigos precisam ser salvos como .pptx.', PDF_INVALIDO: 'Este PDF não pôde ser lido.', PDF_COM_SENHA: 'Este PDF tem senha. Salve uma cópia sem senha e tente de novo.', ARQUIVO_GRANDE: 'O arquivo tem mais de 100 MB.', SEM_SLIDES: 'O arquivo não tem slides.', LOUSA_VAZIA: 'Esta Lousa está vazia.', APRESENTACAO_GRANDE: 'O conteúdo é grande demais para uma apresentação. Divida em partes.' };
            setError(known[(cause as Error)?.message] || 'Não foi possível trazer o conteúdo. Tente novamente.');
        } finally { setBusy(false); setStep(''); }
    };
    const importFile = (file?: File) => { if (file) void add(async () => {
        const { importNote, readDeckFile } = await import('./canvas/importers');
        const result = await readDeckFile(file, (done, total, note) => setStep(note || `Lendo o slide ${Math.min(total, done + 1)} de ${total}…`));
        setStep('Guardando as fontes e as imagens…');
        const { keepFonts } = await import('./canvas/store');
        const fonts = await keepFonts(result.fonts || [], institutionId, currentUser);
        return { title: result.title, elements: [], files: {}, order: result.nodes.filter(n => n.kind === 'frame').map(n => n.id), slides: {}, canvas: { nodes: result.nodes, edges: [], view: 'slides', ...(fonts.length ? { fonts } : {}) }, warning: importNote(result) };
    }); };

    const entries = lists[tab], term = search.trim().toLocaleLowerCase('pt-BR');
    const shown = (entries || []).filter(item => !term || `${item.label} ${item.detail || ''}`.toLocaleLowerCase('pt-BR').includes(term));
    const current = entries?.find(item => item.id === selected);

    return createBoardThemePortal(
        <div className="fixed inset-0 z-[10100] grid place-items-center bg-slate-950/50 p-3" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
            <div ref={focus} role="dialog" aria-modal="true" aria-label={title} className="flex h-[min(88dvh,640px)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white text-slate-800 shadow-2xl">
                <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
                    <h2 className="min-w-0 flex-1 font-bold">{title}</h2>
                    <button type="button" aria-label="Fechar" disabled={busy} onClick={close} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
                </div>
                <div className="flex min-h-0 flex-1 max-sm:flex-col">
                    <div role="tablist" aria-label="Tipo de conteúdo" className="flex shrink-0 gap-1 overflow-x-auto border-slate-200 p-3 max-sm:border-b sm:w-48 sm:flex-col sm:border-r">
                        {TABS.map(([id, Icon, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} disabled={busy} onClick={() => setTab(id)} className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium ${tab === id ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50'}`}><Icon size={16} />{label}</button>)}
                    </div>
                    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-4">
                        {tab === 'pptx' ? (
                            <button type="button" disabled={busy} onClick={() => input.current?.click()} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); importFile(event.dataTransfer.files[0]); }}
                                className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-6 text-center hover:border-indigo-400 hover:bg-indigo-50/40">
                                {busy ? <Loader2 size={26} className="animate-spin text-indigo-600" /> : <FileUp size={26} className="text-indigo-600" />}
                                <span className="font-semibold">{busy ? step || 'Enviando as imagens…' : 'Escolher arquivo .pptx ou .pdf'}</span>
                                <span className="max-w-sm text-sm text-slate-500">Do PowerPoint, vêm textos, formas, imagens, gráficos, tabelas, fundos e notas, tudo editável. Do PDF (Canva, Google Slides e outros), vêm textos, fotos, formas e desenhos em peças separadas, com as fontes do arquivo.</span>
                            </button>
                        ) : <>
                            <label className="relative block"><Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" /><span className="sr-only">Buscar</span>
                                <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar" className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-sm outline-none focus:border-indigo-400" /></label>
                            <div role="radiogroup" aria-label="Conteúdo" className="min-h-0 flex-1 space-y-1 overflow-y-auto p-0.5">
                                {shown.map(item => <label key={item.id} className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 focus-within:ring-2 focus-within:ring-indigo-400 ${selected === item.id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                                    <input type="radio" name="gcp-deck-content" className="accent-indigo-600" checked={selected === item.id} disabled={busy} onChange={() => setSelected(item.id)} />
                                    <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{item.label}</span>{item.detail && <span className="block text-xs text-slate-500">{item.detail}</span>}</span>
                                    {item.private && <Lock size={13} className="text-slate-400" aria-label="Privada" />}
                                </label>)}
                                {!entries ? <p className="flex items-center justify-center gap-2 p-4 text-sm text-slate-500"><Loader2 size={15} className="animate-spin" />Carregando…</p>
                                    : !shown.length && !error && <p className="p-4 text-center text-sm text-slate-500">{entries.length ? 'Nada encontrado nesta busca.' : 'Nada por aqui ainda. Crie em Conteúdos.'}</p>}
                            </div>
                            {current?.private && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Página privada: o conteúdo copiado ficará visível para quem abrir a apresentação.</p>}
                        </>}
                        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                    </div>
                </div>
                <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
                    <p className="mr-auto hidden text-xs text-slate-500 sm:block">O conteúdo é copiado. O original não muda.</p>
                    <button type="button" onClick={close} disabled={busy} className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">Cancelar</button>
                    {tab !== 'pptx' && <button type="button" disabled={!current || busy} onClick={() => current && void add(current.load)} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy && <Loader2 size={15} className="animate-spin" />}{busy ? 'Trazendo…' : submitLabel}</button>}
                </div>
                <input ref={input} type="file" accept=".pdf,application/pdf,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" className="hidden" onChange={event => { importFile(event.target.files?.[0]); event.target.value = ''; }} />
            </div>
        </div>, document.body);
};
