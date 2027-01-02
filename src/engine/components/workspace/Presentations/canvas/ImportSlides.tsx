/** Trazer slides de um arquivo ou de outra apresentação para a que está aberta, escolhendo quais. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, FileUp, Loader2, Lock, Search } from 'lucide-react';
import { DeckCover } from '../DeckCover';
import type { DeckDoc } from '../deckStore';
import { prepareText } from './draw';
import { addCustomFonts } from './fonts';
import { contentOf, framesOf, slideItems } from './geometry';
import { applyStyle, styleOf } from './palette';
import type { FontFile } from './pdfFonts';
import { isDeckFile } from './slideClip';
import { canvasOf } from './store';
import { Thumb } from './Thumb';
import type { CanvasData, CanvasEdge, CanvasNode, DeckStyle } from './types';
import { Modal } from './ui';

export interface PickedSlides { nodes: CanvasNode[]; edges: CanvasEdge[]; fonts?: CanvasData['fonts']; /** Fontes de um arquivo, ainda não guardadas. */ files?: FontFile[]; warning?: string; count: number }
interface Source { title: string; data: CanvasData; files?: FontFile[]; warning?: string; deck?: boolean }
const PROBLEMS: Record<string, string> = { ARQUIVO_INVALIDO: 'Este arquivo não é uma apresentação .pptx válida. Arquivos .ppt antigos precisam ser salvos como .pptx.', PDF_INVALIDO: 'Este PDF não pôde ser lido.', PDF_COM_SENHA: 'Este PDF tem senha. Salve uma cópia sem senha e tente de novo.', ARQUIVO_GRANDE: 'O arquivo tem mais de 100 MB.', SEM_SLIDES: 'Não há slides para importar.' };

export const ImportSlides: React.FC<{ file?: File; style: DeckStyle; decks: () => Promise<DeckDoc[]>; onClose: () => void; onAdd: (picked: PickedSlides) => Promise<void> }> = ({ file, style, decks, onClose, onAdd }) => {
    const input = useRef<HTMLInputElement>(null), alive = useRef(true), [list, setList] = useState<DeckDoc[] | null>(null), [term, setTerm] = useState(''), [source, setSource] = useState<Source | null>(null), [picked, setPicked] = useState<Set<string>>(new Set()), [busy, setBusy] = useState(''), [error, setError] = useState(''), [over, setOver] = useState(false), [ours, setOurs] = useState(false), last = useRef('');
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    const open = async (read: () => Promise<Source>) => {
        setError(''); setBusy('Abrindo…');
        try { const next = await read(); if (!alive.current) return; const all = framesOf(next.data.nodes); if (!all.length) throw new Error('SEM_SLIDES'); await prepareText(next.data.nodes); if (!alive.current) return; setSource(next); setPicked(new Set(all.map(f => f.id))); setOurs(false); last.current = ''; }
        catch (cause) { console.error('[Apresentações] importar slides', cause); if (alive.current) setError(PROBLEMS[(cause as Error)?.message] || 'Não foi possível abrir. Verifique o arquivo e tente novamente.'); } finally { if (alive.current) setBusy(''); }
    };
    const fromFile = (next?: File) => { if (!next || busy) return; if (!isDeckFile(next)) { setError('Use um arquivo .pdf ou .pptx.'); return; } void open(async () => { const { importNote, readDeckFile } = await import('./importers'), result = await readDeckFile(next, (done, total, note) => { if (alive.current) setBusy(note || `Lendo o slide ${Math.min(total, done + 1)} de ${total}…`); }); return { title: result.title || next.name, data: { nodes: result.nodes, edges: [], view: 'slides' }, files: result.fonts, warning: importNote(result) }; }); };
    const fromDeck = (deck: DeckDoc) => void open(async () => { const data = canvasOf(deck); addCustomFonts(data.fonts || []); return { title: deck.title || 'Sem título', data, deck: true }; });
    useEffect(() => { if (file) fromFile(file); let on = true; void decks().then(found => { if (on) setList(found); }, () => { if (on) setList([]); }); return () => { on = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
    /** Com o estilo desta apresentação, mudam as cores e as fontes ligadas ao estilo; fotos e cores próprias ficam. */
    const shown = useMemo(() => (!source ? null : ours ? { ...source.data, nodes: applyStyle(source.data.nodes, styleOf(source.data), style) } : source.data), [source, ours, style]);
    useEffect(() => { if (shown && ours) void prepareText(shown.nodes); }, [shown, ours]);
    const pages = useMemo(() => (shown ? framesOf(shown.nodes).map(frame => ({ frame, items: slideItems(shown.nodes, frame) })) : []), [shown]);
    const toggle = (id: string, range: boolean) => { const ids = pages.map(p => p.frame.id), from = ids.indexOf(last.current), to = ids.indexOf(id), group = range && from >= 0 ? ids.slice(Math.min(from, to), Math.max(from, to) + 1) : [id], on = !picked.has(id); setPicked(before => { const next = new Set(before); group.forEach(item => (on ? next.add(item) : next.delete(item))); return next; }); last.current = id; };
    const add = async () => {
        if (!shown || !source || !picked.size) return; setBusy('Trazendo os slides…'); setError('');
        try { const keep = new Set(pages.filter(p => picked.has(p.frame.id)).flatMap(p => [p.frame.id, ...contentOf(shown.nodes, p.frame).map(n => n.id)])); await onAdd({ nodes: shown.nodes.filter(n => keep.has(n.id)), edges: shown.edges.filter(e => keep.has(e.from) && keep.has(e.to)), fonts: source.data.fonts, files: source.files, warning: source.warning, count: picked.size }); }
        catch (cause) { console.error('[Apresentações] importar slides', cause); if (alive.current) { setError('Não foi possível trazer os slides. Tente novamente.'); setBusy(''); } }
    };
    const found = (list || []).filter(d => !term.trim() || (d.title || '').toLocaleLowerCase('pt-BR').includes(term.trim().toLocaleLowerCase('pt-BR')));
    return <Modal open width={900} title={source ? source.title : 'Importar slides'} onClose={() => { if (!busy || !source) onClose(); }} footer={<>{error && <span role="alert" className="small" style={{ color: '#b91c1c' }}>{error}</span>}<span className="grow" />{source ? <button type="button" className="btn primary" disabled={!picked.size || Boolean(busy)} onClick={() => void add()}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}{busy || (picked.size === 1 ? 'Importar 1 slide' : `Importar ${picked.size} slides`)}</button> : <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>}</>}>
        {!source ? <div className="lzi-from">
            <button type="button" className={`lzi-drop${over ? ' over' : ''}`} disabled={Boolean(busy)} onClick={() => input.current?.click()} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); e.stopPropagation(); setOver(false); fromFile(e.dataTransfer.files[0]); }}>{busy ? <Loader2 size={24} className="animate-spin" /> : <FileUp size={24} />}<b>{busy || 'Escolher arquivo'}</b><small>{busy ? 'Arquivos grandes levam alguns segundos.' : 'PDF do Canva, Google Slides e outros, ou PowerPoint (.pptx). Você também pode soltar o arquivo aqui.'}</small></button>
            <input ref={input} type="file" hidden accept=".pdf,application/pdf,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" onChange={e => { fromFile(e.target.files?.[0]); e.target.value = ''; }} />
            <div className="lzi-head"><p className="section-label">De outra apresentação</p>{(list?.length || 0) > 8 && <label className="lzi-find"><Search size={14} /><input className="input" value={term} placeholder="Buscar pelo título" aria-label="Buscar apresentação" onChange={e => setTerm(e.target.value)} /></label>}</div>
            {!list ? <p className="muted small"><Loader2 size={14} className="animate-spin" /> Carregando…</p> : !found.length ? <p className="muted small">{list.length ? 'Nenhuma apresentação com esse título.' : 'Ainda não há outra apresentação.'}</p> : <div className="lzi-decks">{found.slice(0, 48).map(deck => <button key={deck.id} type="button" disabled={Boolean(busy)} title={deck.title} onClick={() => fromDeck(deck)}><span><DeckCover deck={deck} framed /></span><b className="ellipsis">{deck.title || 'Sem título'}</b><small>{deck.ownerId && <Lock size={11} aria-label="Privada" />}{deck.slideCount || 0} {deck.slideCount === 1 ? 'slide' : 'slides'}</small></button>)}</div>}
            {found.length > 48 && <p className="muted small">Mostrando as 48 mais recentes. Use a busca para achar as outras.</p>}
        </div> : <div className="lzi-pick">
            <div className="lzi-head">{!file && <button type="button" className="btn ghost xs" disabled={Boolean(busy)} onClick={() => setSource(null)}><ChevronLeft size={14} />Outra origem</button>}<span className="muted small">{`${picked.size} de ${pages.length} slides escolhidos`}</span><span className="grow" />{source.deck && <label className="check"><input type="checkbox" checked={ours} onChange={e => setOurs(e.target.checked)} />Usar as cores e fontes desta apresentação</label>}<button type="button" className="btn ghost xs" onClick={() => setPicked(picked.size === pages.length ? new Set() : new Set(pages.map(p => p.frame.id)))}>{picked.size === pages.length ? 'Desmarcar todos' : 'Marcar todos'}</button></div>
            <div className="lzi-pages">{pages.map(({ frame, items }, i) => <button key={frame.id} type="button" role="checkbox" aria-checked={picked.has(frame.id)} aria-label={`Slide ${i + 1}${frame.text ? `: ${frame.text}` : ''}`} className={picked.has(frame.id) ? 'on' : ''} onClick={e => toggle(frame.id, e.shiftKey)}><Thumb nodes={items} edges={shown!.edges} frame={frame} scope={`im${i}`} /><i>{picked.has(frame.id) && <Check size={13} strokeWidth={3} />}</i><small>{i + 1}</small></button>)}</div></div>}
    </Modal>;
};
export default ImportSlides;
