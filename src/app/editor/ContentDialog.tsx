/** Trazer conteúdo: arquivos do computador, texto colado, outras apresentações e modelos viram slides, com prévia antes de incluir. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ClipboardPaste, Database, FileText, FileUp, LayoutTemplate, Library, Loader2, Presentation, Search, Wallet } from 'lucide-react';
import type { Project, TeamMember } from '../../engine/types';
import type { AddedSlides } from '../../engine/components/workspace/Presentations/AddContentDialog';
import type { DraftSlide } from '../../engine/components/workspace/Presentations/deckContent';
import type { DeckFiles } from '../../engine/components/workspace/Presentations/deckRender';
import { listPages, watchDecks, type DeckDoc } from '../../engine/components/workspace/Presentations/deckStore';
import { CONTENT_TEMPLATES } from '../../engine/components/workspace/Docs/page/contentTemplates';
import { listDatabases } from '../../engine/components/workspace/Docs/page/databaseStore';
import { cloneNodes, specsToNodes } from '../../engine/components/workspace/Presentations/canvas/convert';
import { prepareText } from '../../engine/components/workspace/Presentations/canvas/draw';
import { canvasOf } from '../../engine/components/workspace/Presentations/canvas/fields';
import { matchPages } from '../../engine/components/workspace/Presentations/canvas/formats';
import { contentOf, framesOf, placeSlides, slideItems, slideName } from '../../engine/components/workspace/Presentations/canvas/geometry';
import { styleOf } from '../../engine/components/workspace/Presentations/canvas/palette';
import { Thumb } from '../../engine/components/workspace/Presentations/canvas/Thumb';
import type { CanvasEdge, CanvasNode, DeckStyle } from '../../engine/components/workspace/Presentations/canvas/types';
import { Modal } from '../../engine/components/workspace/Presentations/canvas/ui';
import { baseName, DECK_FILES, extension, IMAGE_FILES, pastedSlides, readHtml, readSheets, SHEET_FILES, tableSlides, TEXT_FILES } from './files';
import './editor.css';

type Tab = 'files' | 'paste' | 'decks' | 'templates' | 'saved';
const TABS: [Tab, React.ElementType, string, string][] = [['files', FileUp, 'Arquivos', 'Word, Excel, PDF, fotos'], ['paste', ClipboardPaste, 'Colar', 'Texto ou tabela'], ['decks', Presentation, 'Apresentações', 'Slides que você já fez'], ['templates', LayoutTemplate, 'Roteiros', 'Estruturas prontas'], ['saved', Library, 'Conteúdos', 'Guardados no aplicativo']];
const ACCEPT = [DECK_FILES, TEXT_FILES, SHEET_FILES, IMAGE_FILES].join(',');
const KNOWN: Record<string, string> = { ARQUIVO_INVALIDO: 'Este arquivo não é uma apresentação .pptx válida. Arquivos .ppt antigos precisam ser salvos como .pptx.', PDF_INVALIDO: 'Este PDF não pôde ser lido.', PDF_COM_SENHA: 'Este PDF tem senha. Salve uma cópia sem senha e tente de novo.', ARQUIVO_GRANDE: 'O arquivo tem mais de 100 MB.', SEM_SLIDES: 'O arquivo não tem slides.', VAZIO: 'Não há conteúdo para transformar em slides.' };
interface Draft { title: string; nodes: CanvasNode[]; edges: CanvasEdge[]; notes: string[]; project?: { id: string; name: string } }
interface Item { id: string; icon: React.ElementType; label: string; detail?: string; load: () => Promise<Draft> }
const dataUrl = (blob: Blob) => new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = () => fail(r.error); r.readAsDataURL(blob); });
const picture = async (src: string, blob?: Blob) => {
    const url = blob ? await dataUrl(blob) : src.startsWith('data:') ? src : await fetch(src).then(r => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then(dataUrl);
    const img = new Image(); img.src = url; await img.decode(); return { url, width: img.naturalWidth || 1280, height: img.naturalHeight || 720 };
};

export const ContentDialog: React.FC<{ title: string; submitLabel: string; institutionId: string; currentUser: TeamMember; projects: Project[]; style: DeckStyle; size: { w: number; h: number }; /** Apresentação aberta: não aparece na lista. */ deckId?: string; onClose: () => void; onAdd: (added: AddedSlides) => Promise<void> | void }> = ({ title, submitLabel, institutionId, currentUser, projects, style, size, deckId, onClose, onAdd }) => {
    const [tab, setTab] = useState<Tab>('files'), [text, setText] = useState(''), [name, setName] = useState(''), [term, setTerm] = useState(''), [decks, setDecks] = useState<DeckDoc[] | null>(null), [saved, setSaved] = useState<Item[] | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null), [off, setOff] = useState<ReadonlySet<string>>(new Set()), [busy, setBusy] = useState(''), [error, setError] = useState(''), [over, setOver] = useState(false), input = useRef<HTMLInputElement>(null), alive = useRef(true);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

    const fromSpecs = async (label: string, specs: DraftSlide[], project?: Draft['project']): Promise<Draft> => {
        const files: DeckFiles = {}; let lost = 0; const { newElementId } = await import('../../engine/components/workspace/Presentations/deckModel');
        const ready = await Promise.all(specs.map(async ({ imageUrl, ...spec }) => { if (!imageUrl) return spec; try { const p = await picture(imageUrl), id = newElementId(); (files as Record<string, unknown>)[id] = { id, mimeType: /^data:([^;,]+)/.exec(p.url)?.[1] || 'image/png', created: Date.now(), dataURL: p.url }; return { ...spec, image: { fileId: id, width: p.width, height: p.height } }; } catch { lost++; return { ...spec, layout: 'section' as const, subtitle: 'Imagem indisponível' }; } }));
        const { readyToBuild } = await import('../../engine/components/workspace/Presentations/canvas/templates'); await readyToBuild([style]).catch(() => undefined);
        return { title: label, nodes: ready.length ? matchPages(specsToNodes(ready, style, [], files), size) : [], edges: [], notes: lost ? [lost === 1 ? 'Uma imagem não pôde ser trazida.' : `${lost} imagens não puderam ser trazidas.`] : [], project };
    };
    const readFile = async (file: File): Promise<Draft> => {
        const kind = `.${extension(file.name)}`, label = baseName(file.name), is = (list: string) => list.split(',').includes(kind);
        if (is(DECK_FILES)) { const { importNote, readDeckFile } = await import('../../engine/components/workspace/Presentations/canvas/importers'), r = await readDeckFile(file, (done, total) => setBusy(`Lendo o slide ${done + 1} de ${total}…`)), note = importNote(r); return { title: r.title, nodes: r.nodes, edges: [], notes: note ? [note] : [] }; }
        if (is(SHEET_FILES)) { const sheets = await readSheets(file), parts = await Promise.all(sheets.map(s => tableSlides(sheets.length > 1 ? s.name : label, s.rows))), made = await fromSpecs(label, parts.flatMap(p => p.slides)), cut = parts.reduce((n, p) => n + p.cut, 0); return { ...made, notes: cut ? [`A planilha é longa: ${cut} linhas ficaram de fora.`] : [] }; }
        if (is(IMAGE_FILES)) { const type = kind === '.svg' ? 'image/svg+xml' : file.type, { url } = await picture('', new Blob([file], { type })); return fromSpecs(label, [{ layout: 'image', title: label.replace(/[_-]+/g, ' '), imageUrl: url }]); }
        if (is(TEXT_FILES)) { const [{ htmlSlides }, html] = await Promise.all([import('../../engine/components/workspace/Presentations/deckContent'), readHtml(file)]); return fromSpecs(label, htmlSlides(html, { title: label })); }
        throw new Error('Este tipo de arquivo não vira slides. Use Word, Excel, CSV, PDF, PowerPoint, texto ou imagem.');
    };
    const run = async (job: () => Promise<Draft>, message = 'Montando os slides…') => {
        if (busy) return; setBusy(message); setError('');
        try { const made = await job(); if (!framesOf(made.nodes).length) throw new Error('VAZIO'); await prepareText(made.nodes); if (alive.current) { setOff(new Set()); setDraft(made); } }
        catch (e) { const code = (e as Error)?.message || ''; if (!KNOWN[code]) console.warn('[Trazer conteúdo]', e); if (alive.current) setError(KNOWN[code] || (/\s/.test(code) && /[à-ü.]/i.test(code) && !/^[A-Z][a-z]+Error|Failed|Cannot/.test(code) ? code : 'Não foi possível ler este conteúdo.')); }
        finally { if (alive.current) setBusy(''); }
    };
    /** Vários arquivos de uma vez, na ordem em que foram escolhidos. */
    const bring = (list: File[]) => { if (list.length) void run(async () => {
        let nodes: CanvasNode[] = []; const edges: CanvasEdge[] = [], notes: string[] = []; let first = '';
        for (const file of list) { try { setBusy(`Lendo ${file.name}…`); const made = await readFile(file); nodes = [...nodes, ...placeSlides(nodes, made.nodes)]; edges.push(...made.edges); notes.push(...made.notes); first ||= made.title; } catch (e) { if (list.length === 1) throw e; notes.push(`${file.name}: ${KNOWN[(e as Error).message] || (e as Error).message}`); } }
        return { title: first || baseName(list[0].name), nodes, edges, notes };
    }); };
    const paste = () => void run(async () => { const label = name.trim(); const made = await fromSpecs(label, await pastedSlides(text, label)); return { ...made, title: label || slideName(framesOf(made.nodes)[0] || ({} as CanvasNode), 0) }; });
    const openDeck = (deck: DeckDoc) => run(async () => { const data = canvasOf(deck), own = styleOf(data), copy = cloneNodes(data.nodes.map(n => (n.kind === 'frame' && !n.color && own.bg !== style.bg ? { ...n, color: own.bg } : n)), data.edges); return { title: deck.title, nodes: copy.nodes, edges: copy.edges, notes: [] }; });

    useEffect(() => watchDecks(institutionId, currentUser.id, list => setDecks(list.filter(d => d.id !== deckId && !d.isDeckLibrary)), e => { console.error('[Trazer conteúdo]', e); setDecks([]); }), [institutionId, currentUser.id, deckId]);
    useEffect(() => { void (async () => {
        const [pages, bases] = await Promise.all([listPages(institutionId, currentUser.id), listDatabases(institutionId)]), content = () => import('../../engine/components/workspace/Presentations/deckContent');
        const read = async (id: string) => (await import('../../engine/components/workspace/Docs/page/databaseStore')).readDatabase(id, institutionId);
        const items: Item[] = [
            ...pages.map(p => ({ id: p.id, icon: FileText, label: p.title || 'Sem título', detail: 'Página', load: async () => fromSpecs(p.title, (await content()).htmlSlides(p.content || '', { title: p.title || 'Sem título' })) })),
            ...bases.map(b => ({ id: b.id, icon: Database, label: b.title || 'Sem título', detail: 'Tabela', load: async () => { const data = await read(b.id); if (!data) throw new Error('VAZIO'); return fromSpecs(b.title, (await content()).databaseSlides(data, undefined, [])); } })),
            ...projects.filter(p => p.budget?.length).map(p => ({ id: p.id, icon: Wallet, label: p.name || 'Sem título', detail: 'Orçamento', load: async () => fromSpecs(p.name, (await content()).budgetSlides(p), { id: p.id, name: p.name }) })),
        ];
        if (alive.current) setSaved(items);
    })().catch(e => { console.error('[Trazer conteúdo]', e); if (alive.current) setSaved([]); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const templates = useMemo<Item[]>(() => CONTENT_TEMPLATES.map(t => ({ id: t.id, icon: LayoutTemplate, label: t.title, detail: t.description, load: async () => fromSpecs(t.title, (await import('../../engine/components/workspace/Presentations/deckContent')).htmlSlides(t.build({ today: new Date().toLocaleDateString('pt-BR'), author: currentUser.name }).replace(/^<h2>[^<]*<\/h2>/, ''), { title: t.title, subtitle: t.description })) })), []); // eslint-disable-line react-hooks/exhaustive-deps
    const fits = (...v: (string | undefined)[]) => v.join(' ').toLocaleLowerCase('pt-BR').includes(term.trim().toLocaleLowerCase('pt-BR'));
    const frames = useMemo(() => (draft ? framesOf(draft.nodes).map(frame => ({ frame, items: slideItems(draft.nodes, frame) })) : []), [draft]), chosen = frames.filter(f => !off.has(f.frame.id));
    const covers = useMemo(() => (decks || []).map(deck => { const data = canvasOf(deck), frame = framesOf(data.nodes)[0]; return { deck, data, frame, items: frame ? slideItems(data.nodes, frame) : [], count: framesOf(data.nodes).length }; }).filter(d => d.frame), [decks]);
    const include = async () => {
        if (!draft || !chosen.length || busy) return; setBusy('Incluindo os slides…'); setError('');
        const drop = new Set(frames.filter(f => off.has(f.frame.id)).flatMap(f => [f.frame.id, ...contentOf(draft.nodes, f.frame).map(n => n.id)])), nodes = draft.nodes.filter(n => !drop.has(n.id)), kept = new Set(nodes.map(n => n.id));
        try { await onAdd({ title: draft.title || 'Sem título', elements: [], files: {}, order: chosen.map(f => f.frame.id), slides: {}, canvas: { nodes, edges: draft.edges.filter(e => kept.has(e.from) && kept.has(e.to)), view: 'slides' }, project: draft.project }); }
        catch (e) { console.error('[Trazer conteúdo]', e); if (alive.current) setError('Não foi possível incluir os slides. Tente novamente.'); } finally { if (alive.current) setBusy(''); }
    };
    const toggle = (id: string) => setOff(old => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
    const list = (items: Item[] | null, none: string) => { const seen = items?.filter(i => fits(i.label, i.detail)); return !items ? <p className="ct-wait"><Loader2 size={16} className="spin" />Carregando…</p> : <div className="ct-items">{seen!.map(({ id, icon: Icon, label, detail, load }) => <button key={id} type="button" disabled={Boolean(busy)} onClick={() => void run(load)}><Icon size={18} /><span><b>{label}</b>{detail && <small>{detail}</small>}</span></button>)}{!seen!.length && <p className="ct-wait">{items.length ? 'Nada encontrado nesta busca.' : none}</p>}</div>; };
    const search = (count: number) => count > 6 && <label className="ct-search"><Search size={15} /><input className="input" aria-label="Buscar" placeholder="Buscar" value={term} onChange={e => setTerm(e.target.value)} /></label>;

    return <Modal open width={880} className="ct" title={title} onClose={() => { if (!busy.startsWith('Incluindo')) onClose(); }} footer={draft ? <>
        <button type="button" className="btn ghost" disabled={Boolean(busy)} onClick={() => { setDraft(null); setError(''); }}><ArrowLeft size={16} />Escolher outro conteúdo</button><span className="grow" />
        {frames.length > 1 && <button type="button" className="btn ghost" disabled={Boolean(busy)} onClick={() => setOff(off.size ? new Set() : new Set(frames.map(f => f.frame.id)))}>{off.size ? 'Marcar todos' : 'Desmarcar todos'}</button>}
        <button type="button" className="btn primary" disabled={!chosen.length || Boolean(busy)} onClick={() => void include()}>{busy ? <Loader2 size={16} className="spin" /> : <Check size={16} />}{submitLabel}</button></>
        : tab === 'paste' ? <><span className="grow muted small">Tabelas copiadas do Excel ou do Google Planilhas também funcionam.</span><button type="button" className="btn primary" disabled={!text.trim() || Boolean(busy)} onClick={paste}>{busy && <Loader2 size={16} className="spin" />}Ver os slides</button></> : <span className="grow muted small">O conteúdo é copiado. O original não muda.</span>}>
        {draft ? <div className="ct-preview"><p className="ct-count"><b data-user>{draft.title}</b><span>{chosen.length === 1 ? '1 slide escolhido' : `${chosen.length} slides escolhidos`}</span></p>
            {draft.notes.map(n => <p key={n} className="ct-note">{n}</p>)}{error && <p role="alert" className="lk-bad">{error}</p>}
            <div className="lk-slides ct-slides">{frames.map(({ frame, items }, i) => <button key={frame.id} type="button" aria-pressed={!off.has(frame.id)} disabled={Boolean(busy)} onClick={() => toggle(frame.id)}><Thumb nodes={items} edges={draft.edges} frame={frame} scope={`ct${i}`} /><span data-user>{i + 1}. {slideName(frame, i)}</span></button>)}</div></div>
            : <><div className="lk-kinds ct-kinds" role="tablist" aria-label="De onde vem o conteúdo">{TABS.map(([id, Icon, label, detail]) => <button key={id} type="button" role="tab" aria-selected={tab === id} disabled={Boolean(busy)} onClick={() => { setTab(id); setError(''); setTerm(''); }}><Icon size={20} /><b>{label}</b><small>{detail}</small></button>)}</div>
                {error && <p role="alert" className="lk-bad">{error}</p>}
                {tab === 'files' && <button type="button" className={`ct-drop ${over ? 'over' : ''}`} disabled={Boolean(busy)} onClick={() => input.current?.click()} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); e.stopPropagation(); setOver(false); bring([...e.dataTransfer.files]); }}>
                    {busy ? <Loader2 size={30} className="spin" /> : <FileUp size={30} />}<b>{busy || 'Escolha os arquivos ou solte aqui'}</b><small>Word e texto: cada título abre um slide. Excel e CSV: cada planilha vira tabela. PowerPoint e PDF: vêm os slides prontos. Fotos: uma por slide.</small></button>}
                {tab === 'paste' && <div className="ct-paste"><input className="input" value={name} maxLength={120} onChange={e => setName(e.target.value)} aria-label="Título" placeholder="Título da capa (opcional)" /><textarea className="input" autoFocus value={text} onChange={e => setText(e.target.value)} aria-label="Texto ou tabela" placeholder={'Cole aqui o texto ou a tabela.\n\nUma linha curta sozinha abre um slide novo.\n- Itens com traço viram tópicos.'} /></div>}
                {tab === 'decks' && <>{search(covers.length)}{!decks ? <p className="ct-wait"><Loader2 size={16} className="spin" />Carregando…</p> : <div className="lk-slides ct-slides">{covers.filter(c => fits(c.deck.title)).map((c, i) => <button key={c.deck.id} type="button" disabled={Boolean(busy)} onClick={() => void openDeck(c.deck)}><Thumb nodes={c.items} edges={c.data.edges} frame={c.frame} scope={`cd${i}`} /><span><b data-user>{c.deck.title}</b><small>{c.count === 1 ? '1 slide' : `${c.count} slides`}</small></span></button>)}{!covers.length && <p className="ct-wait">As suas outras apresentações aparecem aqui, para você aproveitar slides prontos.</p>}</div>}</>}
                {tab === 'templates' && <>{search(templates.length)}{list(templates, '')}</>}
                {tab === 'saved' && <>{search(saved?.length || 0)}{list(saved, 'Páginas, tabelas e orçamentos que você guardar no menu Conteúdos, ou que o Claude criar, aparecem aqui.')}</>}
                <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={e => { bring([...(e.target.files || [])]); e.target.value = ''; }} /></>}
    </Modal>;
};
