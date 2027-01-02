/** Passagens entre os slides: galeria com miniaturas animadas, prévia com os próprios slides e lista para gerenciar todas. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, CopyCheck, Loader2, Play, RotateCcw, Trash2 } from 'lucide-react';
import type { PagePreview } from './draw';
import { Film } from './film';
import { framesOf } from './geometry';
import type { CanvasData, CanvasNode, Transition } from './types';
import { PopButton } from './ui';

export const TRANSITIONS: [Transition, string][] = [['fly', 'Voo contínuo'], ['smooth', 'Deslizar pela tela'], ['slide', 'Empurrar'], ['up', 'Empurrar para cima'], ['cover', 'Cobrir'], ['wipe', 'Revelar'], ['fade', 'Esmaecer'], ['dark', 'Passar pelo escuro'], ['zoom', 'Aproximar'], ['iris', 'Círculo'], ['none', 'Sem transição']];
export const transitionName = (id: Transition) => TRANSITIONS.find(t => t[0] === id)?.[1] || TRANSITIONS[0][1];
const standard = (data: CanvasData): Transition => data.present?.transition || 'fly';
/** Dois quadrinhos que repetem o movimento da transição. */
export const TransitionDemo: React.FC<{ type: Transition }> = ({ type }) => <span className={`lz-trdemo t-${type}`} aria-hidden="true"><i /><i /></span>;

export const TransitionGallery: React.FC<{ value?: Transition; /** Mostra a opção de seguir a apresentação. */ inherit?: Transition; onPick: (type: Transition | undefined) => void }> = ({ value, inherit, onPick }) => <div className="lz-trgrid" role="group" aria-label="Transições">
    {inherit && <button type="button" className={value ? '' : 'on'} aria-pressed={!value} title={`Igual à apresentação: ${transitionName(inherit)}`} onClick={() => onPick(undefined)}><TransitionDemo type={inherit} /><small>Padrão</small></button>}
    {TRANSITIONS.map(([id, label]) => <button key={id} type="button" className={value === id ? 'on' : ''} aria-pressed={value === id} onClick={() => onPick(id)}><TransitionDemo type={id} /><small>{label}</small></button>)}</div>;
/** Campo que abre a galeria. */
export const TransitionPick: React.FC<{ label: string; value?: Transition; inherit?: Transition; onPick: (type: Transition | undefined) => void }> = ({ label, value, inherit, onPick }) => <div className="lz-field"><span>{label}</span><PopButton label={label} className="input lz-trpick" width={320} content={close => <div className="pad"><TransitionGallery value={value} inherit={inherit} onPick={type => { onPick(type); close(); }} /></div>}><TransitionDemo type={value || inherit || 'fly'} /><span className="grow ellipsis">{value ? transitionName(value) : 'Igual à apresentação'}</span><ChevronDown size={15} /></PopButton></div>;

/** A passagem de verdade, com os slides da pessoa. */
const Preview: React.FC<{ data: CanvasData; pages?: Map<string, PagePreview>; to: string; type: Transition; seconds: number }> = ({ data, pages, to, type, seconds }) => {
    const canvas = useRef<HTMLCanvasElement>(null), film = useRef<{ film: Film; at: number } | null>(null), [state, setState] = useState<'loading' | 'ready' | 'none'>('loading'), [turn, setTurn] = useState(0), source = useRef({ data, pages }); source.current = { data, pages };
    const size = useMemo(() => { const k = Film.aspect(data), w = Math.round(Math.min(560, 320 * k)); return { w, h: Math.round(w / k) }; }, [to]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        let alive = true; setState('loading'); const made = new Film(source.current.data, source.current.pages, size.w, size.h), at = made.slides.findIndex(s => s.frame.id === to);
        if (at < 1) { made.dispose(); setState('none'); return; }
        void (async () => { await made.prepare(); await Promise.all([made.load(at - 1), made.load(at)]); if (!alive) return; film.current = { film: made, at }; setState('ready'); })().catch(error => { console.error('[Apresentações] prévia da transição', error); if (alive) setState('none'); });
        return () => { alive = false; film.current = null; made.dispose(); };
    }, [to, size]);
    useEffect(() => {
        const g = canvas.current?.getContext('2d'), now = film.current; if (state !== 'ready' || !g || !now) return;
        let id = 0; const from = performance.now(), wait = 0.35, dur = type === 'none' ? 0 : seconds;
        const draw = () => { const t = (performance.now() - from) / 1000 - wait; if (t < 0) now.film.park(g, now.at - 1, 1e6); else if (t < dur) now.film.move(g, now.at - 1, now.at, t / dur, type); else { now.film.park(g, now.at, t - dur); if (t - dur > now.film.slides[now.at].intro + 0.1) return; } id = requestAnimationFrame(draw); };
        id = requestAnimationFrame(draw); return () => cancelAnimationFrame(id);
    }, [state, type, seconds, turn]);
    if (state === 'none') return <p className="muted small">A prévia aparece quando os dois slides estão visíveis na apresentação.</p>;
    return <div className="lz-trview"><canvas ref={canvas} width={size.w} height={size.h} aria-label="Prévia da transição" />{state === 'loading' ? <Loader2 size={20} className="animate-spin" /> : <button type="button" aria-label="Ver a transição de novo" title="Ver de novo" onClick={() => setTurn(turn + 1)}><Play size={14} fill="currentColor" /></button>}</div>;
};

interface Change { data: CanvasData; onChange: (edit: (d: CanvasData) => CanvasData) => void }
const clear = (n: CanvasNode): CanvasNode => (n.kind === 'frame' && (n.slideTr || n.slideDur) ? { ...n, slideTr: undefined, slideDur: undefined } : n);
/** Janela da passagem para um slide. */
export const TransitionCard: React.FC<Change & { to: string; pages?: Map<string, PagePreview>; onClose: () => void }> = ({ data, onChange, to, pages, onClose }) => {
    const frames = framesOf(data.nodes), at = frames.findIndex(f => f.id === to), frame = frames[at]; if (!frame) return null;
    const before = frames.slice(0, at).map((f, i) => ({ f, i })).filter(x => !x.f.hidden).at(-1)?.i ?? at - 1, base = standard(data), type = frame.slideTr || base, seconds = frame.slideDur || data.present?.duration || 1.2, patch = (next: Partial<CanvasNode>) => onChange(d => ({ ...d, nodes: d.nodes.map(n => (n.id === to ? { ...n, ...next } : n)) }));
    return <div className="lz-trcard"><b>{`Do slide ${before + 1} para o ${at + 1}`}</b><Preview data={data} pages={pages} to={to} type={type} seconds={seconds} />
        <TransitionGallery value={frame.slideTr} inherit={base} onPick={next => patch({ slideTr: next })} />
        {type !== 'none' && <label className="lz-range"><span>Duração da transição<b>{seconds.toLocaleString('pt-BR')} s</b></span><input type="range" min={0.2} max={4} step={0.1} value={seconds} onChange={e => patch({ slideDur: Number(e.target.value) })} /></label>}
        <div className="row wrap">{type !== 'none' && <button type="button" className="btn ghost sm" onClick={() => { patch({ slideTr: 'none', slideDur: undefined }); onClose(); }}><Trash2 size={14} />Excluir</button>}{(frame.slideTr || frame.slideDur) && <button type="button" className="btn ghost sm" title="Seguir a transição da apresentação" onClick={() => patch({ slideTr: undefined, slideDur: undefined })}><RotateCcw size={14} />Padrão</button>}<button type="button" className="btn ghost sm" title="Usar esta transição em toda a apresentação" onClick={() => onChange(d => ({ ...d, present: { ...d.present, transition: type, duration: seconds }, nodes: d.nodes.map(clear) }))}><CopyCheck size={14} />Usar em todas</button></div></div>;
};
/** Todas as passagens, para ver, trocar e excluir em um só lugar. */
export const TransitionList: React.FC<Change & { onOpen: (id: string, anchor: HTMLElement) => void }> = ({ data, onChange, onOpen }) => {
    const frames = framesOf(data.nodes), base = standard(data); if (frames.length < 2) return null;
    const alive = base !== 'none' || frames.some(f => f.slideTr && f.slideTr !== 'none');
    return <section className="lz-trlist"><p className="section-label">Entre os slides</p>{frames.slice(1).map((f, i) => { const type = f.slideTr || base; return <div key={f.id}><button type="button" className="grow" title="Ver e trocar" aria-label={`Transição do slide ${i + 1} para o ${i + 2}: ${transitionName(type)}`} onClick={e => onOpen(f.id, e.currentTarget)}><TransitionDemo type={type} /><b>{i + 1}<ArrowRight size={12} />{i + 2}</b><span className="grow ellipsis">{transitionName(type)}</span>{!f.slideTr && type !== 'none' && <small className="muted">padrão</small>}</button>{type !== 'none' && <button type="button" className="icon-btn sm" aria-label={`Excluir a transição do slide ${i + 1} para o ${i + 2}`} title="Excluir" onClick={() => onChange(d => ({ ...d, nodes: d.nodes.map(n => (n.id === f.id ? { ...n, slideTr: 'none', slideDur: undefined } : n)) }))}><Trash2 size={14} /></button>}</div>; })}
        {alive && <button type="button" className="btn ghost xs" onClick={() => onChange(d => ({ ...d, present: { duration: 1.2, ...d.present, transition: 'none' }, nodes: d.nodes.map(clear) }))}><Trash2 size={13} />Excluir todas as transições</button>}</section>;
};
