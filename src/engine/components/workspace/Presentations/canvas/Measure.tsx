/** Régua, guias, linhas áureas e medições, em centímetros ou pixels. Só na edição: nunca saem na apresentação nem nos arquivos. */
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Eye, EyeOff, Ruler, RulerDimensionLine, Trash2 } from 'lucide-react';
import { gapsAround, gapsOf, type Gap, type Guide, type Point, type Rect, type SnapLines } from './geometry';
import { uid, type Camera, type SlideGuide } from './types';

export type Unit = 'px' | 'cm';
type Dash = NonNullable<SlideGuide['dash']>;
export interface MeasurePrefs { unit: Unit; rulers: boolean; /** Mostra guias, proporções e medições. */ lines: boolean; smart: boolean; /** Distâncias aos vizinhos sempre, não só as iguais. */ always: boolean; /** Todas as distâncias do slide. */ all: boolean; golden: boolean; spiral: boolean; thirds: boolean; center: boolean; columns: number; margin: number; color: string; dash: Dash }
const KEY = 'gcp-deck-medidas', DEFAULTS: MeasurePrefs = { unit: 'cm', rulers: true, lines: true, smart: true, always: true, all: false, golden: false, spiral: false, thirds: false, center: false, columns: 0, margin: 0, color: '#d600b9', dash: 'dashed' };
let prefs: MeasurePrefs = (() => { try { const saved = JSON.parse(localStorage.getItem(KEY) || '{}'); return { ...DEFAULTS, ...saved, ...(saved.v ? {} : { rulers: true, smart: true, always: true }) }; } catch { return DEFAULTS; } })();
const watchers = new Set<() => void>();
export const setMeasure = (patch: Partial<MeasurePrefs>) => { prefs = { ...prefs, ...patch }; try { localStorage.setItem(KEY, JSON.stringify({ ...prefs, v: 2 })); } catch { /* vale só nesta sessão */ } watchers.forEach(run => run()); };
export const measureNow = () => prefs;
export const useMeasure = () => useSyncExternalStore(on => { watchers.add(on); return () => watchers.delete(on); }, measureNow);

/** Um slide de 1280 px tem 33,87 cm de largura, como no PowerPoint. */
export const PX_CM = 2.54 / 96;
export const show = (px: number, unit: Unit, label = false) => (unit === 'cm' ? (px * PX_CM).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(Math.round(px))) + (label ? ` ${unit}` : '');
export const toPx = (text: string, unit: Unit) => { const v = Number(text.replace(/[^\d,.-]/g, '').replace(',', '.')); return Number.isFinite(v) ? (unit === 'cm' ? v / PX_CM : v) : null; };
const PHI = 0.6180339887;
/** Posições das linhas ligadas, para o encaixe. */
export const snapLines = (f: Rect | undefined, guides: SlideGuide[] = []): SnapLines => {
    const out: SnapLines = { x: [], y: [] }, p = prefs; if (!f || !p.lines) return out;
    guides.forEach(g => { if (g.axis && g.at !== undefined) out[g.axis].push(f[g.axis] + g.at); });
    const at = (k: number) => { out.x.push(f.x + f.w * k); out.y.push(f.y + f.h * k); };
    if (p.golden) [PHI, 1 - PHI].forEach(at); if (p.thirds) [1 / 3, 2 / 3].forEach(at); if (p.margin) { out.x.push(f.x + p.margin, f.x + f.w - p.margin); out.y.push(f.y + p.margin, f.y + f.h - p.margin); }
    columnsOf(f).forEach(([a, b]) => out.x.push(a, b));
    return out;
};
const columnsOf = (f: Rect): [number, number][] => { const n = prefs.columns; if (!n) return []; const m = prefs.margin || 40, gap = 20, w = (f.w - m * 2 - gap * (n - 1)) / n; return Array.from({ length: n }, (_, i) => [f.x + m + i * (w + gap), f.x + m + i * (w + gap) + w]); };
const dashOf = (dash: Dash) => (dash === 'dashed' ? '6 5' : dash === 'dotted' ? '1.5 4' : undefined);
/** Espiral áurea dentro do slide. */
const spiral = (f: Rect) => {
    let { x, y, w, h } = f, d = ''; const lines: string[] = [];
    for (let i = 0; i < 8; i++) {
        const k = PHI, side = i % 4;
        if (side === 0) { const s = w * k; d += `${i ? '' : `M${x},${y + h}`}A${s},${h} 0 0 1 ${x + s},${y}`; lines.push(`M${x + s},${y}V${y + h}`); x += s; w -= s; }
        else if (side === 1) { const s = h * k; d += `A${w},${s} 0 0 1 ${x + w},${y + s}`; lines.push(`M${x},${y + s}H${x + w}`); y += s; h -= s; }
        else if (side === 2) { const s = w * k; d += `A${s},${h} 0 0 1 ${x + w - s},${y + h}`; lines.push(`M${x + w - s},${y}V${y + h}`); w -= s; }
        else { const s = h * k; d += `A${w},${s} 0 0 1 ${x},${y + h - s}`; lines.push(`M${x},${y + h - s}H${x + w}`); h -= s; }
    }
    return { curve: d, boxes: lines.join('') };
};

interface LayerProps { /** Alinhamentos encontrados durante o arrasto. */ snaps: Guide[]; frame?: Rect & { id: string }; guides: SlideGuide[]; camera: Camera; size: { w: number; h: number }; items: Rect[]; picked: Rect | null; gaps: Gap[] | null; /** Distâncias entre os escolhidos, que dá para digitar. */ between: Gap[]; onGap: (axis: 'x' | 'y', px: number) => void; onGuides: (guides: SlideGuide[]) => void; toWorld: (x: number, y: number) => Point; readOnly?: boolean; busy: boolean }
export const MeasureLayer: React.FC<LayerProps> = ({ snaps, frame, guides, camera, size, items, picked, gaps, between, onGap, onGuides, toWorld, readOnly, busy }) => {
    const p = useMeasure(), z = camera.zoom, sx = (x: number) => x * z + camera.x, sy = (y: number) => y * z + camera.y, [moving, setMoving] = useState<SlideGuide | null>(null), [open, setOpen] = useState<string | null>(null);
    const f = frame, list = useMemo(() => (moving ? [...guides.filter(g => g.id !== moving.id), moving] : guides), [guides, moving]);
    useEffect(() => setOpen(null), [frame?.id]);
    /** Arrasta uma guia; solta sobre a régua ou fora do slide, ela some. */
    const drag = (e: React.PointerEvent, g: SlideGuide, end?: 0 | 1) => {
        if (!f || readOnly || e.button) return; e.preventDefault(); e.stopPropagation();
        const start = toWorld(e.clientX, e.clientY), sx0 = e.clientX, sy0 = e.clientY; let now = g, moved = false;
        const move = (ev: PointerEvent) => {
            if (!moved && Math.hypot(ev.clientX - sx0, ev.clientY - sy0) < 3) return; moved = true; const w = toWorld(ev.clientX, ev.clientY);
            if (g.axis) { const raw = w[g.axis] - f[g.axis], reach = 6 / z, edges = items.flatMap(r => (g.axis === 'x' ? [r.x, r.x + r.w / 2, r.x + r.w] : [r.y, r.y + r.h / 2, r.y + r.h])).map(v => v - f[g.axis!]), near = ev.ctrlKey || ev.metaKey ? undefined : edges.sort((a, b) => Math.abs(a - raw) - Math.abs(b - raw))[0]; now = { ...g, at: near !== undefined && Math.abs(near - raw) < reach ? near : Math.round(raw) }; }
            else if (g.line) { const l = [...g.line] as [number, number, number, number]; if (end === undefined) { const dx = w.x - start.x, dy = w.y - start.y; now = { ...g, line: [l[0] + dx, l[1] + dy, l[2] + dx, l[3] + dy] }; } else { const q = snapPoint({ x: w.x - f.x, y: w.y - f.y }, { x: l[end ? 0 : 2], y: l[end ? 1 : 3] }, items, f, ev.ctrlKey ? 0 : 8 / z); l[end * 2] = q.x; l[end * 2 + 1] = q.y; now = { ...g, line: l }; } }
            setMoving(now);
        };
        const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setMoving(null); if (!moved) { if (guides.some(x => x.id === g.id)) setOpen(open === g.id ? null : g.id); return; } const span = g.axis === 'x' ? f.w : f.h, out = g.axis && (now.at! < -4 || now.at! > span + 4), rest = guides.filter(x => x.id !== g.id); onGuides(out ? rest : [...rest, now]); };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    };
    const fromRuler = (e: React.PointerEvent, axis: 'x' | 'y') => { if (!p.lines) setMeasure({ lines: true }); drag(e, { id: uid('l'), axis, at: 0 }); };
    const line = (key: string, axis: 'x' | 'y', at: number, color = p.color, dash: Dash = p.dash, opacity = 0.75) => (f ? <line key={key} x1={axis === 'x' ? sx(at) : sx(f.x)} x2={axis === 'x' ? sx(at) : sx(f.x + f.w)} y1={axis === 'y' ? sy(at) : sy(f.y)} y2={axis === 'y' ? sy(at) : sy(f.y + f.h)} stroke={color} strokeWidth={1} strokeOpacity={opacity} strokeDasharray={dashOf(dash)} /> : null);
    const chip = (x: number, y: number, text: string, color = p.color, strong = true, key?: string) => { const w = text.length * 6.4 + 12; return <g key={key} transform={`translate(${Math.round(x)},${Math.round(y)})`} opacity={strong ? 1 : 0.85}><rect x={-w / 2} y={-9} width={w} height={18} rx={9} fill={strong ? color : '#fff'} stroke={color} /><text textAnchor="middle" y={4} fontSize={11} fontWeight={700} fill={strong ? '#fff' : color}>{text}</text></g>; };
    const gapView = (g: Gap, i: number, strong: boolean) => { const a = g.axis === 'x' ? { x: sx(g.from), y: sy(g.at) } : { x: sx(g.at), y: sy(g.from) }, b = g.axis === 'x' ? { x: sx(g.to), y: sy(g.at) } : { x: sx(g.at), y: sy(g.to) }, text = show(g.to - g.from, p.unit), long = (g.to - g.from) * z; return <g key={`${g.axis}${i}`}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={p.color} strokeWidth={1.2} strokeDasharray={strong ? undefined : '3 3'} />{[a, b].map((q, k) => <line key={k} x1={q.x - (g.axis === 'y' ? 4 : 0)} x2={q.x + (g.axis === 'y' ? 4 : 0)} y1={q.y - (g.axis === 'x' ? 4 : 0)} y2={q.y + (g.axis === 'x' ? 4 : 0)} stroke={p.color} strokeWidth={1.2} />)}{chip((a.x + b.x) / 2 + (g.axis === 'y' ? text.length * 3.2 + 12 : 0), (a.y + b.y) / 2 - (g.axis === 'x' && long < text.length * 7 + 18 ? 15 : 0), text, p.color, strong)}</g>; };
    const inFrame = f ? items.filter(r => r.w * r.h < f.w * f.h * 0.85) : [], every = p.all && f ? [...gapsOf(inFrame, 'x'), ...gapsOf(inFrame, 'y'), ...(picked ? gapsAround(picked, [], f) : [])] : [], shape = p.spiral && p.lines && f ? spiral(f) : null, chosen = list.find(g => g.id === open);
    return <>
        <svg className="lzm">
            {p.lines && f && <g>
                {p.columns > 0 && columnsOf(f).map(([a, b]) => <rect key={a} x={sx(a)} y={sy(f.y)} width={(b - a) * z} height={f.h * z} fill={p.color} fillOpacity={0.08} />)}
                {p.margin > 0 && <rect x={sx(f.x + p.margin)} y={sy(f.y + p.margin)} width={(f.w - p.margin * 2) * z} height={(f.h - p.margin * 2) * z} fill="none" stroke={p.color} strokeOpacity={0.6} strokeDasharray={dashOf(p.dash)} />}
                {p.center && (['x', 'y'] as const).map(axis => line(`c${axis}`, axis, f[axis] + (axis === 'x' ? f.w : f.h) / 2))}
                {p.golden && (['x', 'y'] as const).flatMap(axis => [1 - PHI, PHI].map(k => { const span = axis === 'x' ? f.w : f.h, at = f[axis] + span * k; return <g key={axis + k}>{line(`g${axis}${k}`, axis, at)}{chip(axis === 'x' ? sx(at) : sx(f.x) + 30, axis === 'x' ? sy(f.y) + 13 : sy(at), show(span * k, p.unit), p.color, false)}</g>; }))}
                {p.thirds && (['x', 'y'] as const).flatMap(axis => [1 / 3, 2 / 3].map(k => line(`t${axis}${k}`, axis, f[axis] + (axis === 'x' ? f.w : f.h) * k)))}
                {shape && <g transform={`translate(${camera.x},${camera.y}) scale(${z})`} fill="none" stroke={p.color}><path d={shape.boxes} strokeWidth={0.8 / z} strokeOpacity={0.5} strokeDasharray={p.dash === 'solid' ? undefined : `${6 / z} ${5 / z}`} /><path d={shape.curve} strokeWidth={1.4 / z} /></g>}
                {list.map(g => { const color = g.color || p.color, dash = g.dash || p.dash; if (g.axis) { const at = f[g.axis] + (g.at || 0); return <g key={g.id}>{line(g.id, g.axis, at, color, dash, 1)}{(moving?.id === g.id || open === g.id) && chip(g.axis === 'x' ? sx(at) : sx(f.x) + 34, g.axis === 'x' ? sy(f.y) + 14 : sy(at), show(g.at || 0, p.unit, true), color)}</g>; }
                    const [x1, y1, x2, y2] = g.line!, a = { x: sx(f.x + x1), y: sy(f.y + y1) }, b = { x: sx(f.x + x2), y: sy(f.y + y2) }, len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = (-(b.y - a.y) / len) * 6, ny = ((b.x - a.x) / len) * 6; return <g key={g.id}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={1.5} strokeDasharray={dashOf(dash)} />{[a, b].map((q, i) => <line key={i} x1={q.x - nx} y1={q.y - ny} x2={q.x + nx} y2={q.y + ny} stroke={color} strokeWidth={1.5} />)}{chip((a.x + b.x) / 2, (a.y + b.y) / 2, show(Math.hypot(x2 - x1, y2 - y1), p.unit, true), color)}</g>; })}
            </g>}
            {snaps.map((g, i) => <line key={`s${i}`} x1={sx(g.axis === 'x' ? g.at : g.from)} x2={sx(g.axis === 'x' ? g.at : g.to)} y1={sy(g.axis === 'x' ? g.from : g.at)} y2={sy(g.axis === 'x' ? g.to : g.at)} stroke={p.color} strokeWidth={1.2} strokeDasharray={dashOf(p.dash)} />)}
            {!gaps && every.map((g, i) => gapView(g, i, false))}
            {gaps?.map((g, i) => gapView(g, i, Boolean(g.same)))}
            {busy && picked && gaps === null && chip(sx(picked.x + picked.w / 2), sy(picked.y + picked.h) + 18, `${show(picked.w, p.unit)} × ${show(picked.h, p.unit, true)}`)}
        </svg>
        {p.lines && f && !readOnly && list.map(g => { if (g.axis) return <i key={g.id} className={`lzm-hit ${g.axis}`} style={g.axis === 'x' ? { left: sx(f.x + (g.at || 0)), top: sy(f.y), height: f.h * z } : { top: sy(f.y + (g.at || 0)), left: sx(f.x), width: f.w * z }} title="Arraste para mover; clique para ajustar" onPointerDown={e => drag(e, g)} />; const [x1, y1, x2, y2] = g.line!; return <React.Fragment key={g.id}><i className="lzm-mid" style={{ left: sx(f.x + (x1 + x2) / 2), top: sy(f.y + (y1 + y2) / 2) }} title="Arraste para mover; clique para ajustar" onPointerDown={e => drag(e, g)} />{([[x1, y1], [x2, y2]] as const).map(([x, y], i) => <i key={i} className="lzm-end" style={{ left: sx(f.x + x), top: sy(f.y + y), borderColor: g.color || p.color }} onPointerDown={e => drag(e, g, i as 0 | 1)} />)}</React.Fragment>; })}
        {!busy && !readOnly && between.map((g, i) => <GapInput key={`${g.axis}${i}`} g={g} unit={p.unit} color={p.color} x={g.axis === 'x' ? sx((g.from + g.to) / 2) : sx(g.at)} y={g.axis === 'y' ? sy((g.from + g.to) / 2) : sy(g.at)} onSet={px => onGap(g.axis, px)} />)}
        {chosen && f && p.lines && !moving && <GuideCard g={chosen} f={f} unit={p.unit} prefs={p} at={chosen.axis ? { x: chosen.axis === 'x' ? sx(f.x + chosen.at!) : sx(f.x + f.w / 2), y: chosen.axis === 'y' ? sy(f.y + chosen.at!) : sy(f.y) + 34 } : { x: sx(f.x + (chosen.line![0] + chosen.line![2]) / 2), y: sy(f.y + (chosen.line![1] + chosen.line![3]) / 2) }} size={size} onChange={next => onGuides(guides.map(x => (x.id === next.id ? next : x)))} onRemove={() => { setOpen(null); onGuides(guides.filter(x => x.id !== chosen.id)); }} onClose={() => setOpen(null)} />}
        {p.rulers && <><RulerBar axis="x" camera={camera} size={size.w} origin={f?.x || 0} unit={p.unit} mark={picked && [picked.x, picked.x + picked.w]} onPointerDown={e => fromRuler(e, 'y')} /><RulerBar axis="y" camera={camera} size={size.h} origin={f?.y || 0} unit={p.unit} mark={picked && [picked.y, picked.y + picked.h]} onPointerDown={e => fromRuler(e, 'x')} />
            <button type="button" className="lzm-corner" title="Trocar entre centímetros e pixels" aria-label={`Unidade: ${p.unit}. Trocar`} onPointerDown={e => e.stopPropagation()} onClick={() => setMeasure({ unit: p.unit === 'cm' ? 'px' : 'cm' })}>{p.unit}</button></>}
    </>;
};
/** Ponta da medição: encaixa em bordas e centros e se alinha com a outra ponta. Coordenadas do slide. */
export const snapPoint = (q: Point, from: Point | null, items: Rect[], f: Rect, reach: number): Point => { const pull = (v: number, list: number[]) => { const near = list.sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0]; return near !== undefined && Math.abs(near - v) < reach ? near : v; }, out = { x: pull(q.x, [0, f.w / 2, f.w, ...items.flatMap(r => [r.x - f.x, r.x - f.x + r.w / 2, r.x - f.x + r.w])]), y: pull(q.y, [0, f.h / 2, f.h, ...items.flatMap(r => [r.y - f.y, r.y - f.y + r.h / 2, r.y - f.y + r.h])]) }; if (from && reach) { if (Math.abs(out.x - from.x) < reach) out.x = from.x; if (Math.abs(out.y - from.y) < reach) out.y = from.y; } return out; };

const RulerBar: React.FC<{ axis: 'x' | 'y'; camera: Camera; size: number; origin: number; unit: Unit; mark: [number, number] | null; onPointerDown: (e: React.PointerEvent) => void }> = ({ axis, camera, size, origin, unit, mark, onPointerDown }) => {
    const per = (unit === 'cm' ? 1 / PX_CM : 1) * camera.zoom, zero = (axis === 'x' ? camera.x : camera.y) + origin * camera.zoom, step = (unit === 'cm' ? [0.5, 1, 2, 5, 10, 20, 50, 100] : [5, 10, 20, 50, 100, 200, 500, 1000, 2000]).find(v => v * per >= 46) || 5000, parts = [10, 5, 2].find(n => (step * per) / n >= 5) || 1, T = 20, ticks: React.ReactNode[] = [];
    for (let i = Math.floor((-zero / per / step) * parts), end = Math.ceil(((size - zero) / per / step) * parts); i <= end && ticks.length < 900; i++) {
        const at = Math.round(zero + (i / parts) * step * per) + 0.5, big = !(i % parts), len = big ? T : parts === 10 && !(i % 5) ? 8 : 5; if (at < T) continue;
        ticks.push(axis === 'x' ? <line key={i} x1={at} x2={at} y1={T - len} y2={T} /> : <line key={i} y1={at} y2={at} x1={T - len} x2={T} />);
        if (big) { const text = ((i / parts) * step).toLocaleString('pt-BR', { useGrouping: false }); ticks.push(axis === 'x' ? <text key={`t${i}`} x={at + 3} y={9}>{text}</text> : <text key={`t${i}`} transform={`translate(9,${at + 3}) rotate(-90)`} textAnchor="end">{text}</text>); }
    }
    const a = mark && (axis === 'x' ? camera.x : camera.y) + mark[0] * camera.zoom, long = mark && (mark[1] - mark[0]) * camera.zoom;
    return <svg className={`lzm-ruler ${axis}`} role="img" aria-label={axis === 'x' ? 'Régua horizontal' : 'Régua vertical'} onPointerDown={onPointerDown}><title>Arraste para criar uma linha guia</title>{mark && <rect className="mark" {...(axis === 'x' ? { x: a!, width: Math.max(0, long!), y: 0, height: T } : { y: a!, height: Math.max(0, long!), x: 0, width: T })} />}{ticks}</svg>;
};
const GapInput: React.FC<{ g: Gap; unit: Unit; color: string; x: number; y: number; onSet: (px: number) => void }> = ({ g, unit, color, x, y, onSet }) => {
    const now = show(g.to - g.from, unit), [text, setText] = useState<string | null>(null), dropped = useRef(false), apply = () => { if (text !== null && !dropped.current) { const v = toPx(text, unit); if (v !== null && text !== now) onSet(v); } dropped.current = false; setText(null); };
    return <input className="lzm-gap" style={{ left: x, top: y, background: color, width: `${(text ?? now).length + 2.2}ch` }} inputMode="decimal" aria-label={`Espaço ${g.axis === 'x' ? 'horizontal' : 'vertical'} em ${unit}`} title="Digite a distância para todos" value={text ?? now} onPointerDown={e => e.stopPropagation()} onFocus={e => { setText(now); e.currentTarget.select(); }} onChange={e => setText(e.target.value)} onBlur={apply} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { dropped.current = true; e.currentTarget.blur(); } }} />;
};
const COLORS = ['#d600b9', '#7c3aed', '#2563eb', '#0891b2', '#16a34a', '#ea580c', '#dc2626', '#111827', '#ffffff'], DASHES: [Dash, string][] = [['solid', 'Contínua'], ['dashed', 'Tracejada'], ['dotted', 'Pontos']];
const Looks: React.FC<{ color: string; dash: Dash; onChange: (patch: { color?: string; dash?: Dash }) => void }> = ({ color, dash, onChange }) => <><div className="color-row">{COLORS.map(c => <button key={c} type="button" className={`color-dot${color === c ? ' on' : ''}`} style={{ background: c }} aria-label={`Cor ${c}`} onClick={() => onChange({ color: c })} />)}<input type="color" className="color-input" aria-label="Outra cor" value={color} onChange={e => onChange({ color: e.target.value })} /></div><div className="seg sm">{DASHES.map(([id, label]) => <button key={id} type="button" className={dash === id ? 'on' : ''} onClick={() => onChange({ dash: id })}>{label}</button>)}</div></>;
const NumberBox: React.FC<{ label: string; px: number; unit: Unit; onSet: (px: number) => void }> = ({ label, px, unit, onSet }) => { const [text, setText] = useState<string | null>(null), save = () => { if (text !== null) { const v = toPx(text, unit); if (v !== null) onSet(v); } setText(null); }; return <label className="lz-field">{label} ({unit})<input className="input" inputMode="decimal" value={text ?? show(px, unit)} onChange={e => setText(e.target.value)} onBlur={save} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>; };
/** Ajustes de uma linha: posição ou comprimento, cor e traço. */
const GuideCard: React.FC<{ g: SlideGuide; f: Rect; unit: Unit; prefs: MeasurePrefs; at: Point; size: { w: number; h: number }; onChange: (g: SlideGuide) => void; onRemove: () => void; onClose: () => void }> = ({ g, f, unit, prefs: p, at, size, onChange, onRemove, onClose }) => {
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => { const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.lzm-hit,.lzm-mid')) onClose(); }; const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('pointerdown', out, true); window.addEventListener('keydown', key, true); return () => { window.removeEventListener('pointerdown', out, true); window.removeEventListener('keydown', key, true); }; }, [onClose]);
    const length = g.line ? Math.hypot(g.line[2] - g.line[0], g.line[3] - g.line[1]) : 0;
    return <div ref={box} className="lzm-card" style={{ left: Math.max(8, Math.min(size.w - 268, at.x + 14)), top: Math.max(8, Math.min(size.h - 210, at.y + 14)) }} onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
        {g.axis ? <div className="lz-two"><NumberBox label={g.axis === 'x' ? 'Da esquerda' : 'Do alto'} px={g.at || 0} unit={unit} onSet={v => onChange({ ...g, at: v })} /><NumberBox label={g.axis === 'x' ? 'Da direita' : 'De baixo'} px={(g.axis === 'x' ? f.w : f.h) - (g.at || 0)} unit={unit} onSet={v => onChange({ ...g, at: (g.axis === 'x' ? f.w : f.h) - v })} /></div>
            : <NumberBox label="Comprimento" px={length} unit={unit} onSet={v => { const [x1, y1, x2, y2] = g.line!, k = length ? v / length : 0; if (v > 0) onChange({ ...g, line: [x1, y1, x1 + (x2 - x1) * k, y1 + (y2 - y1) * k] }); }} />}
        <Looks color={g.color || p.color} dash={g.dash || p.dash} onChange={patch => onChange({ ...g, ...patch })} /><button type="button" className="btn ghost sm danger" onClick={onRemove}><Trash2 size={14} />Remover linha</button></div>;
};
/** Menu de régua e medidas. */
export const MeasureMenu: React.FC<{ guides: SlideGuide[]; hasSlide: boolean; onGuides: (guides: SlideGuide[]) => void; onClearAll: () => void; onMeasure: () => void; frame?: Rect }> = ({ guides, hasSlide, onGuides, onClearAll, onMeasure, frame }) => {
    const p = useMeasure(), check = (key: 'rulers' | 'smart' | 'always' | 'all' | 'golden' | 'spiral' | 'thirds' | 'center', label: string) => <label className="check"><input type="checkbox" checked={p[key]} onChange={e => setMeasure({ [key]: e.target.checked, ...(['golden', 'spiral', 'thirds', 'center'].includes(key) && e.target.checked ? { lines: true } : {}) })} />{label}</label>;
    const add = (axis: 'x' | 'y') => { setMeasure({ lines: true }); if (frame) onGuides([...guides, { id: uid('l'), axis, at: (axis === 'x' ? frame.w : frame.h) / 2 }]); };
    return <div className="pad lzm-menu"><div className="row"><b className="grow">Régua e medidas</b><div className="seg sm" role="group" aria-label="Unidade">{(['cm', 'px'] as const).map(u => <button key={u} type="button" className={p.unit === u ? 'on' : ''} onClick={() => setMeasure({ unit: u })}>{u}</button>)}</div></div>
        {check('rulers', 'Réguas (arraste delas para criar guias)')}{check('smart', 'Guias inteligentes ao mover')}{check('always', 'Mostrar sempre a distância aos vizinhos')}{check('all', 'Mostrar todas as distâncias do slide')}
        <p className="field-label">Linhas de proporção</p><div className="lz-two">{check('golden', 'Linhas áureas')}{check('spiral', 'Espiral áurea')}{check('thirds', 'Terços')}{check('center', 'Centro')}</div>
        <div className="lz-two"><label className="lz-field">Colunas<select className="input" value={p.columns} onChange={e => setMeasure({ columns: Number(e.target.value), lines: true })}>{[0, 2, 3, 4, 6, 12].map(n => <option key={n} value={n}>{n || 'Nenhuma'}</option>)}</select></label><NumberBox label="Margem" px={p.margin} unit={p.unit} onSet={v => setMeasure({ margin: Math.max(0, Math.min(300, v)), lines: true })} /></div>
        <p className="field-label">Criar</p><div className="lz-two"><button type="button" className="menu-item" disabled={!hasSlide} onClick={() => add('x')}><Ruler size={15} style={{ transform: 'rotate(45deg)' }} />Guia vertical</button><button type="button" className="menu-item" disabled={!hasSlide} onClick={() => add('y')}><Ruler size={15} style={{ transform: 'rotate(-45deg)' }} />Guia horizontal</button></div><button type="button" className="menu-item" disabled={!hasSlide} onClick={onMeasure}><RulerDimensionLine size={15} /><span className="grow">Medir entre dois pontos</span><kbd>D</kbd></button>
        <p className="field-label">Cor e traço das linhas</p><Looks color={p.color} dash={p.dash} onChange={setMeasure} />
        <div className="lz-two"><button type="button" className="btn ghost sm" onClick={() => setMeasure({ lines: !p.lines })}>{p.lines ? <EyeOff size={14} /> : <Eye size={14} />}{p.lines ? 'Esconder linhas' : 'Mostrar linhas'}</button><button type="button" className="btn ghost sm danger" onClick={onClearAll}><Trash2 size={14} />Remover todas</button></div></div>;
};
