/** Área de edição: selecionar, mover, girar, redimensionar, ligar, desenhar e escrever. */
import React, { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Move, RotateCw } from 'lucide-react';
import { bgStyles } from './backgrounds';
import { defaultSize, edgeSvg, inkOf, layoutText, nodeSvg, textHeight, type DrawContext } from './draw';
import { fontStack } from './fonts';
import { autoSides, boundsOf, contentOf, edgeGeom, edgePath, frameAt, framesOf, guidesAt, nearestSide, opposite, resizeBox, sidePoint, SIDES, slideName, smartSnap, strokePath, within, type Gap, type Guide, type Point, type Rect, makeRoom } from './geometry';
import { MeasureLayer, measureNow, setMeasure, snapLines, snapPoint } from './Measure';
import { isDark, isHex } from './palette';
import { cellOf, isLoosePhoto, mosaicLayout, photoBox, slotAt, stretchView, viewOf } from './photo';
import { FramingLayer, MosaicLayer, type Framing } from './PhotoTools';
import { mockupOf } from './mockups';
import { PrintLayer } from './PrintTools';
import { fillEditor, readEditor } from './rich';
import { PeerMarks } from './Presence';
import type { CanvasRoom, Peer } from './room';
import type { CellRange } from './table';
import { cellAt, TableLayer } from './TableTools';
import { uid, type Camera, type CanvasData, type CanvasEdge, type CanvasNode, type Side, type SlideGuide } from './types';
import { followLink, hasLink, useCanvasHost } from './ui';

export type Tool = 'select' | 'hand' | 'connector' | 'frame' | 'pen' | 'marker' | 'eraser' | 'text' | 'note' | 'shape' | 'line' | 'measure';
export interface ToolOptions { color: string; size: number; edge: NonNullable<CanvasEdge['style']>; shape: Partial<CanvasNode>; /** Ponta da linha. */ tip?: CanvasNode['tip'] }
export interface TextTools { exec: (command: 'bold' | 'italic' | 'underline' | 'strikeThrough' | 'foreColor' | 'fontName', value?: string) => void; size: (value: number) => void; state: () => { b: boolean; i: boolean; u: boolean; s: boolean } }
export interface StageApi { fit: (box?: Rect | null, animate?: boolean) => void; zoomBy: (factor: number) => void; zoomTo: (zoom: number) => void; center: () => Point; area: () => Rect; endEdit: () => void; text: TextTools | null; element: () => HTMLDivElement | null }
interface Props {
    room: CanvasRoom; data: CanvasData; ctx: DrawContext; frame?: CanvasNode; sel: Set<string>; setSel: (ids: Iterable<string>) => void; edit: string | null; setEdit: (id: string | null) => void;
    tool: Tool; setTool: (tool: Tool) => void; options: ToolOptions; camera: Camera; setCamera: (camera: Camera) => void; peers: Peer[]; readOnly?: boolean;
    onMenu: (at: Point, ids: string[]) => void; onFiles: (files: File[], at: Point) => void; quick?: React.ReactNode; onFrame: (id: string) => void; /** Slide anterior ou seguinte (só no modo Slides). */ onStep: (by: 1 | -1) => void;
    /** Células escolhidas da tabela. */ cells: CellRange | null; setCells: (range: CellRange | null) => void; /** Slide a que se referem a régua e as linhas de medida. */ ruled?: CanvasNode; /** Foto sendo enquadrada e parte escolhida do mosaico. */ framing: Framing | null; setFraming: (framing: Framing | null) => void; part: number | null; setPart: (part: number | null) => void; onFill: (slot: Framing) => void; between: Gap[]; onGap: (axis: 'x' | 'y', px: number) => void;
}
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
type Handle = (typeof HANDLES)[number];
/** O cursor da alça acompanha o giro do elemento. */
const ANGLE: Record<Handle, number> = { n: 0, ne: 45, e: 90, se: 135, s: 0, sw: 45, w: 90, nw: 135 }, CURSORS = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'];
const rad = (deg = 0) => (deg * Math.PI) / 180;
const spin = (p: Point, deg = 0): Point => { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; };
export const MIN_ZOOM = 0.05, MAX_ZOOM = 6;
const touching = (n: CanvasNode, r: Rect) => n.x < r.x + r.w && n.x + n.w > r.x && n.y < r.y + r.h && n.y + n.h > r.y;
/** Elementos que aparecem ao editar um slide: os dele e os que ficaram na borda, fora de qualquer moldura. */
export const slideNodes = (nodes: CanvasNode[], frame: CanvasNode) => { const margin = 130, near = { x: frame.x - margin, y: frame.y - margin, w: frame.w + margin * 2, h: frame.h + margin * 2 }, inside = new Set(contentOf(nodes, frame)); return nodes.filter(n => inside.has(n) || (n.kind !== 'frame' && within(n, near) && !frameAt(nodes, n))); };

/** Mudou só o lugar? Então o desenho é o mesmo. */
const PLACE = new Set(['x', 'y', 'z', 'rot', 'opacity', 'g', 'locked', 'slides', 'link']);
const sameLook = (a: CanvasNode, b: CanvasNode) => { const keys = new Set([...Object.keys(a), ...Object.keys(b)]); for (const k of keys) if (!PLACE.has(k) && (a as any)[k] !== (b as any)[k]) return false; return true; };
const SVG = 'http://www.w3.org/2000/svg'; let bench: SVGSVGElement | null = null;
/** Leva um desenho ao seguinte mexendo só no que mudou: fotos não são recarregadas e nada pisca ao redimensionar. */
const morph = (from: Element, to: Element) => {
    for (const { name } of [...from.attributes]) if (!to.hasAttribute(name)) from.removeAttribute(name);
    for (const { name, value } of [...to.attributes]) if (from.getAttribute(name) !== value) from.setAttribute(name, value);
    const now = [...from.childNodes], next = [...to.childNodes];
    next.forEach((child, i) => { const old = now[i]; if (!old) from.appendChild(document.importNode(child, true)); else if (old.nodeType === 1 && child.nodeType === 1 && old.nodeName === child.nodeName) morph(old as Element, child as Element); else if (old.nodeType === 3 && child.nodeType === 3) { if (old.nodeValue !== child.nodeValue) old.nodeValue = child.nodeValue; } else from.replaceChild(document.importNode(child, true), old); });
    now.slice(next.length).forEach(child => child.remove());
};
const Drawing = memo(({ markup, w, h }: { markup: string; w: number; h: number }) => {
    const el = useRef<SVGSVGElement>(null);
    useLayoutEffect(() => { const svg = el.current; if (!svg) return; if (!svg.firstChild) { svg.innerHTML = markup; return; } bench ||= document.implementation.createHTMLDocument('').createElementNS(SVG, 'svg'); bench.innerHTML = markup; const size = [svg.getAttribute('width'), svg.getAttribute('height'), svg.getAttribute('style')]; [...bench.attributes].forEach(a => bench!.removeAttribute(a.name)); bench.setAttribute('width', size[0]!); bench.setAttribute('height', size[1]!); if (size[2]) bench.setAttribute('style', size[2]); morph(svg, bench); }, [markup]);
    return <svg ref={el} width={w} height={h} style={{ overflow: 'visible', display: 'block' }} />;
});
const NodeView = memo(({ n, ctx, hideText, live }: { n: CanvasNode; ctx: DrawContext; hideText?: boolean; live?: boolean }) => {
    const drawn = useRef<{ n: CanvasNode; ctx: DrawContext; hideText?: boolean; markup: string } | null>(null), old = drawn.current;
    const markup = old && old.ctx === ctx && old.hideText === hideText && (old.n === n || sameLook(old.n, n)) ? old.markup : nodeSvg(hideText ? { ...n, text: '', rich: undefined } : n, { ...ctx, scope: 'e' });
    drawn.current = { n, ctx, hideText, markup };
    return <div data-node={n.id} className={`lzn k-${n.kind}${n.locked ? ' locked' : ''}`} style={{ transform: `translate(${n.x}px,${n.y}px)${n.rot ? ` rotate(${n.rot}deg)` : ''}`, width: n.w, height: n.h, opacity: n.opacity ?? 1 }}>
        <Drawing markup={markup} w={n.w} h={n.h} />
        {live && n.kind === 'media' && n.media?.type !== 'youtube' && (n.media?.type === 'video' ? <video src={n.media.src} poster={n.media.poster} controls playsInline className="lzn-media" onPointerDown={e => e.stopPropagation()} /> : <audio src={n.media?.src} controls className="lzn-audio" onPointerDown={e => e.stopPropagation()} />)}
    </div>;
});

export const Stage = forwardRef<StageApi, Props>(({ room, data, ctx, frame, sel, setSel, edit, setEdit, tool, setTool, options, camera, setCamera: moveCamera, peers, readOnly, onMenu, onFiles, quick, onFrame, onStep, cells, setCells, ruled, between, onGap, framing, setFraming, part, setPart, onFill }, ref) => {
    const host = useCanvasHost();
    const box = useRef<HTMLDivElement>(null), field = useRef<HTMLDivElement>(null), range = useRef<Range | null>(null), space = useRef(false), motion = useRef(0);
    const [guides, setGuides] = useState<Guide[]>([]), [gaps, setGaps] = useState<Gap[] | null>(null), [area, setArea] = useState({ w: 0, h: 0 }), [marquee, setMarquee] = useState<Rect | null>(null), [sketch, setSketch] = useState<number[] | null>(null), [draftFrame, setDraftFrame] = useState<Rect | null>(null), [busy, setBusy] = useState(false), [grab, setGrab] = useState(false), [dropOn, setDropOn] = useState<Framing | null>(null), [note, setNote] = useState('');
    const [link, setLink] = useState<{ from: string; side?: Side; at: Point; snap?: { id: string; side: Side } | null; edge?: string; end?: 'from' | 'to' } | null>(null);
    const live = useRef({ data, camera, sel, tool, options, frame, edit }); live.current = { data, camera, sel, tool, options, frame, edit };
    const slides = data.view !== 'free' && Boolean(frame), fitted = useRef(true), stepped = useRef(0), lastWheel = useRef(0), step = useRef(onStep); step.current = onStep;
    /** No modo Slides a página nunca sai da tela: fica centralizada ou, com zoom, para nas bordas. */
    const setCamera = useCallback((c: Camera) => {
        const el = box.current, f = live.current.frame;
        if (el && f && live.current.data.view !== 'free') { const hold = (pos: number, at: number, size: number, room: number) => { const s = size * c.zoom, p = pos + at * c.zoom, pad = 24; return (s + pad * 2 <= room ? (room - s) / 2 : Math.min(pad, Math.max(room - s - pad, p))) - at * c.zoom; }; c = { ...c, x: hold(c.x, f.x, f.w, el.clientWidth), y: hold(c.y, f.y, f.h, el.clientHeight) }; }
        moveCamera(c);
    }, [moveCamera]);
    const shown = useMemo(() => (slides && frame ? slideNodes(data.nodes, frame) : data.nodes.filter(n => n.kind !== 'frame')), [data.nodes, slides, frame]);
    const frames = slides && frame ? [frame] : framesOf(data.nodes);
    const by = useMemo(() => new Map(data.nodes.map(n => [n.id, n])), [data.nodes]);
    const visible = useMemo(() => new Set(shown.map(n => n.id)), [shown]);
    const edges = data.edges.filter(e => by.has(e.from) && by.has(e.to) && (!slides || (visible.has(e.from) && visible.has(e.to))));
    const chosen = [...sel].map(id => by.get(id)).filter((n): n is CanvasNode => Boolean(n)), single = chosen.length === 1 ? chosen[0] : null, group = chosen.length > 1 ? boundsOf(chosen) : null;

    const toWorld = (cx: number, cy: number): Point => { const r = box.current!.getBoundingClientRect(), c = live.current.camera; return { x: (cx - r.left - c.x) / c.zoom, y: (cy - r.top - c.y) / c.zoom }; };
    const toScreen = (p: Point): Point => ({ x: p.x * camera.zoom + camera.x, y: p.y * camera.zoom + camera.y });
    const fit = useCallback((target?: Rect | null, animate = true) => {
        const el = box.current, to = target || boundsOf(live.current.data.nodes);
        if (!el || !to || !el.clientWidth) return;
        fitted.current = !target || Boolean(live.current.frame && target.x === live.current.frame.x && target.w === live.current.frame.w);
        const pad = Math.min(56, el.clientWidth * 0.05), zoom = Math.max(MIN_ZOOM, Math.min(2, (el.clientWidth - pad * 2) / to.w, (el.clientHeight - pad * 2) / to.h)), end = { zoom, x: (el.clientWidth - to.w * zoom) / 2 - to.x * zoom, y: (el.clientHeight - to.h * zoom) / 2 - to.y * zoom };
        cancelAnimationFrame(motion.current);
        if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setCamera(end); return; }
        const start = live.current.camera, began = performance.now();
        const step = (now: number) => { const t = Math.min(1, (now - began) / 260), k = 1 - (1 - t) ** 3; setCamera({ zoom: start.zoom + (end.zoom - start.zoom) * k, x: start.x + (end.x - start.x) * k, y: start.y + (end.y - start.y) * k }); if (t < 1) motion.current = requestAnimationFrame(step); };
        motion.current = requestAnimationFrame(step);
    }, [setCamera]);
    const zoomAt = useCallback((zoom: number, cx?: number, cy?: number) => {
        const el = box.current; if (!el) return;
        cancelAnimationFrame(motion.current); fitted.current = false;
        const r = el.getBoundingClientRect(), c = live.current.camera, z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)), mx = (cx ?? r.left + r.width / 2) - r.left, my = (cy ?? r.top + r.height / 2) - r.top;
        setCamera({ zoom: z, x: mx - ((mx - c.x) / c.zoom) * z, y: my - ((my - c.y) / c.zoom) * z });
    }, [setCamera]);

    useEffect(() => { const el = box.current; if (!el) return; const watch = new ResizeObserver(() => { setArea({ w: el.clientWidth, h: el.clientHeight }); const f = live.current.frame; if (fitted.current && f && live.current.data.view !== 'free') fit(f, false); }); watch.observe(el); return () => watch.disconnect(); }, [fit]);

    // ------------------------------------------------ texto
    const endEdit = useCallback(() => {
        const id = live.current.edit, el = field.current, n = id ? live.current.data.nodes.find(item => item.id === id) : null;
        if (!id) return;
        if (el && n) {
            const next = { ...n, ...readEditor(el, n) };
            if (n.kind === 'text' && !next.text?.trim()) { room.change(d => ({ ...d, nodes: d.nodes.filter(item => item.id !== id) })); setSel([]); }
            else if (next.text !== (n.text || '') || JSON.stringify(next.rich) !== JSON.stringify(n.rich)) { const need = textHeight(next); room.change(d => ({ ...d, nodes: makeRoom(d.nodes.map(item => (item.id === id ? { ...item, text: next.text, rich: next.rich, h: n.kind === 'text' ? need : Math.max(n.h, n.shape && n.shape !== 'rect' ? 0 : need) } : item)), n) })); }
        }
        range.current = null; setEdit(null);
    }, [room, setEdit, setSel]);
    useLayoutEffect(() => {
        const n = edit ? by.get(edit) : null, el = field.current;
        if (!n || !el) return;
        fillEditor(el, n); el.focus();
        const all = document.createRange(); all.selectNodeContents(el);
        if (!['Texto', 'Título', 'Subtítulo', 'Escreva aqui'].includes(n.text || '')) all.collapse(false);
        const s = getSelection(); s?.removeAllRanges(); s?.addRange(all);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [edit]);
    useEffect(() => {
        if (!edit) return;
        const remember = () => { const s = getSelection(); if (s?.rangeCount && field.current?.contains(s.anchorNode)) range.current = s.getRangeAt(0).cloneRange(); };
        const outside = (e: PointerEvent) => { const t = e.target as HTMLElement; if (!field.current?.contains(t) && !t.closest?.('[data-text-tools],.popover')) endEdit(); };
        document.addEventListener('selectionchange', remember); document.addEventListener('pointerdown', outside, true);
        return () => { document.removeEventListener('selectionchange', remember); document.removeEventListener('pointerdown', outside, true); };
    }, [edit, endEdit]);
    const textTools: TextTools | null = edit ? {
        exec: (command, value) => {
            const el = field.current, s = getSelection(); if (!el || !s) return;
            el.focus({ preventScroll: true });
            // Sem trecho marcado, vale para o texto inteiro.
            const target = range.current && !range.current.collapsed ? range.current : (() => { const r = document.createRange(); r.selectNodeContents(el); return r; })();
            s.removeAllRanges(); s.addRange(target);
            document.execCommand('styleWithCSS', false, 'true'); document.execCommand(command, false, value);
        },
        size: value => {
            const el = field.current, n = by.get(edit); if (!el || !n) return;
            textTools!.exec('fontName', 'gcp-size');
            el.querySelectorAll<HTMLElement>('[style*="gcp-size"],font[face="gcp-size"]').forEach(item => { const near = item.parentElement!; item.style.fontFamily = ''; item.removeAttribute('face'); item.querySelectorAll<HTMLElement>('[style*="font-size"]').forEach(child => { child.style.fontSize = ''; }); item.style.fontSize = `${value / ((parseFloat(getComputedStyle(near).fontSize) / parseFloat(getComputedStyle(el).fontSize)) * (n.fontSize || defaultSize(n)))}em`; });
        },
        state: () => ({ b: document.queryCommandState('bold'), i: document.queryCommandState('italic'), u: document.queryCommandState('underline'), s: document.queryCommandState('strikeThrough') }),
    } : null;
    useImperativeHandle(ref, () => ({ fit, zoomBy: f => zoomAt(live.current.camera.zoom * f), zoomTo: z => zoomAt(z), center: () => { const r = box.current!.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2); }, area: () => { const r = box.current!.getBoundingClientRect(), a = toWorld(r.left, r.top), b = toWorld(r.right, r.bottom); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; }, endEdit, text: textTools, element: () => box.current }));

    // ------------------------------------------------ gestos
    const track = (move: (e: PointerEvent) => void, done: (e: PointerEvent, cancelled: boolean) => void) => {
        const end = (e: PointerEvent | KeyboardEvent) => {
            if ('key' in e) { if (e.key !== 'Escape') return; e.stopPropagation(); }
            window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); window.removeEventListener('keydown', end, true);
            setBusy(false); setGuides([]); setGaps(null); setNote('');
            done(e as PointerEvent, 'key' in e || e.type === 'pointercancel');
        };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end); window.addEventListener('keydown', end, true);
        setBusy(true);
    };
    const pan = (e: React.PointerEvent) => { const start = live.current.camera, sx = e.clientX, sy = e.clientY; setGrab(true); track(ev => { if (!pinch.current) setCamera({ ...start, zoom: live.current.camera.zoom, x: start.x + ev.clientX - sx, y: start.y + ev.clientY - sy }); }, () => setGrab(false)); };
    /** Pinça com dois dedos. */
    const touches = useRef(new Map<number, Point>()), pinch = useRef<{ d: number; zoom: number; world: Point } | null>(null);
    const touchDown = (e: React.PointerEvent) => { if (e.pointerType !== 'touch') return; touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (touches.current.size === 2) { const [a, b] = [...touches.current.values()]; pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: live.current.camera.zoom, world: toWorld((a.x + b.x) / 2, (a.y + b.y) / 2) }; } };
    useEffect(() => {
        const move = (e: PointerEvent) => { if (!touches.current.has(e.pointerId)) return; touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); const p = pinch.current, r = box.current?.getBoundingClientRect(); if (!p || !r || touches.current.size < 2) return; const [a, b] = [...touches.current.values()], zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (p.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / p.d)); setCamera({ zoom, x: (a.x + b.x) / 2 - r.left - p.world.x * zoom, y: (a.y + b.y) / 2 - r.top - p.world.y * zoom }); };
        const up = (e: PointerEvent) => { touches.current.delete(e.pointerId); if (touches.current.size < 2) pinch.current = null; };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
        return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
    }, [setCamera]);

    const withGroup = (ids: Iterable<string>) => { const groups = new Set([...ids].map(id => by.get(id)?.g).filter(Boolean)); return new Set([...ids, ...data.nodes.filter(n => n.g && groups.has(n.g)).map(n => n.id)]); };
    const dragNodes = (e: React.PointerEvent, n: CanvasNode) => {
        const extra = e.shiftKey || e.ctrlKey || e.metaKey, own = withGroup([n.id]);
        let ids = sel.has(n.id) ? new Set(sel) : extra ? new Set([...sel, ...own]) : own;
        const toggle = extra && sel.has(n.id);
        if (!sel.has(n.id)) setSel(ids);
        if (readOnly) return;
        const start = toWorld(e.clientX, e.clientY), before = live.current.data;
        // Moldura leva junto o que está dentro dela.
        const carried = new Set(ids); before.nodes.filter(f => f.kind === 'frame' && ids.has(f.id)).forEach(f => contentOf(before.nodes, f).forEach(item => carried.add(item.id)));
        const moving = before.nodes.filter(item => carried.has(item.id) && !item.locked);
        let copy = false, moved = false, last = before, slot: Framing | null = null;
        const photo = moving.length === 1 && isLoosePhoto(moving[0]) ? moving[0] : null, ghosts = new Map(moving.map(item => [item.id, uid('n')]));
        const others = shown.filter(item => !carried.has(item.id) && !item.rot), pages = frames.filter(item => !carried.has(item.id)), area = boundsOf(moving), lines = snapLines(ruled, ruled?.guides);
        track(ev => {
            if (pinch.current || !area) return;
            const p = toWorld(ev.clientX, ev.clientY);
            let dx = p.x - start.x, dy = p.y - start.y;
            if (!moved && Math.hypot(dx, dy) * live.current.camera.zoom < 4) return;
            moved = true; copy = ev.altKey;
            if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
            // Solto, anda em medidas inteiras; de perto, em décimos.
            const zoom = live.current.camera.zoom, step = ev.ctrlKey || ev.metaKey || zoom >= 2 ? 0.1 : 1; let fixedX = false, fixedY = false;
            slot = photo && !copy ? slotAt([...frames, ...shown.filter(item => item.kind !== 'frame')], p, true, photo.id) : null; setDropOn(slot);
            if (slot) { setGuides([]); setGaps([]); } else if (!ev.ctrlKey && !ev.metaKey && measureNow().smart) { const snap = smartSnap({ ...area, x: area.x + dx, y: area.y + dy }, others, pages, 5 / live.current.camera.zoom, lines); dx += snap.dx; dy += snap.dy; fixedX = Boolean(snap.dx) || snap.guides.some(g => g.axis === 'x') || snap.gaps.some(g => g.same && g.axis === 'x'); fixedY = Boolean(snap.dy) || snap.guides.some(g => g.axis === 'y') || snap.gaps.some(g => g.same && g.axis === 'y'); setGuides(snap.guides); setGaps(measureNow().always ? snap.gaps : snap.gaps.filter(g => g.same)); } else { setGuides([]); setGaps([]); }
            if (!fixedX && !(ev.shiftKey && !dx)) dx = Math.round((area.x + dx) / step) * step - area.x; if (!fixedY && !(ev.shiftKey && !dy)) dy = Math.round((area.y + dy) / step) * step - area.y;
            const at = new Set(moving.map(item => item.id)), fine = (v: number) => Math.round(v * 1000) / 1000, shift = (item: CanvasNode) => ({ ...item, x: fine(item.x + dx), y: fine(item.y + dy) });
            last = copy ? { ...before, nodes: [...before.nodes, ...moving.map(item => ({ ...shift(item), id: ghosts.get(item.id)!, z: undefined }))] } : { ...before, nodes: before.nodes.map(item => (at.has(item.id) ? shift(item) : item)) };
            room.preview(last);
        }, (_ev, cancelled) => {
            setDropOn(null);
            if (cancelled) { room.cancel(); return; }
            // Foto solta sobre uma moldura vazia entra nela.
            if (moved && slot && photo) { const into = slot as Framing, img = { ...photo.img, mask: undefined, frame: undefined, frameColor: undefined, word: undefined, radius: undefined, border: undefined, fit: undefined }; room.commit({ ...before, nodes: before.nodes.filter(item => item.id !== photo.id).map(item => (item.id !== into.id ? item : into.cell === undefined ? { ...item, src: photo.src, original: photo.original, img: { ...img, ...Object.fromEntries(Object.entries(item.img || {}).filter(([, v]) => v !== undefined)) } } : { ...item, mosaic: { ...item.mosaic!, items: item.mosaic!.items.map((it, i) => (i === into.cell ? { src: photo.src, original: photo.original, img } : it)) } })) }); setSel([into.id]); return; }
            if (moved && !copy) room.commit(last);
            else if (moved) { room.commit(last); setSel([...ids].map(id => ghosts.get(id) || id)); }
            else if (!extra && n.kind === 'mosaic' && !n.locked && sel.size === 1 && sel.has(n.id)) setPart(cellOf(n, start));
            else if (!extra && n.kind === 'table' && n.table && !n.locked && !n.rot && (sel.size < 2 || !sel.has(n.id))) { const cell = cellAt(n, start.x - n.x, start.y - n.y); if (cell) setCells({ r1: cell.r, c1: cell.c, r2: cell.r, c2: cell.c }); }
            else if (toggle) { const rest = new Set(sel); own.forEach(id => rest.delete(id)); setSel(rest); }
            else if (!extra && sel.size > 1 && !n.g) setSel([n.id]);
        });
    };
    const resize = (e: React.PointerEvent, handle: Handle) => {
        e.stopPropagation(); e.preventDefault();
        const before = live.current.data, items = chosen.filter(n => !n.locked), from = single ? { x: single.x, y: single.y, w: single.w, h: single.h } : group;
        if (!from || !items.length) return;
        const start = toWorld(e.clientX, e.clientY), rot = single?.rot || 0, sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0, sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0, corner = Boolean(sx && sy);
        const text = single?.kind === 'text', keep = !single || text || ['image', 'icon', 'draw', 'media', 'qr'].includes(single.kind), others = rot ? [] : [...shown, ...frames].filter(item => !sel.has(item.id) && !item.rot);
        const marks = snapLines(ruled, ruled?.guides), lines = { x: [...marks.x, ...others.flatMap(r => [r.x, r.x + r.w / 2, r.x + r.w])], y: [...marks.y, ...others.flatMap(r => [r.y, r.y + r.h / 2, r.y + r.h])] }, sizes = { w: others.filter(r => r.kind !== 'frame').map(r => r.w), h: others.filter(r => r.kind !== 'frame').map(r => r.h) }; let last = before;
        track(ev => {
            const center = ev.altKey, p = toWorld(ev.clientX, ev.clientY), d = spin({ x: p.x - start.x, y: p.y - start.y }, -rot), z = live.current.camera.zoom;
            const free = ev.ctrlKey || ev.metaKey, { w, h } = resizeBox(from, sx, sy, d, { keep: corner && keep !== ev.shiftKey, center, min: text ? 20 : 8, step: free || z >= 2 ? 0.1 : 1, ...(free || rot || !measureNow().smart ? {} : { reach: 5 / z, lines, sizes }) });
            const kx = w / from.w, ky = h / from.h, left = center ? from.x + (from.w - w) / 2 : sx < 0 ? from.x + from.w - w : from.x, high = center ? from.y + (from.h - h) / 2 : sy < 0 ? from.y + from.h - h : from.y;
            setGuides(free || rot ? [] : [...(sx ? guidesAt({ x: left, y: high, w, h }, others, marks, 'x') : []), ...(sy ? guidesAt({ x: left, y: high, w, h }, others, marks, 'y') : [])]);
            const scaled = (n: CanvasNode): CanvasNode => {
                if (single) {
                    // O lado oposto fica parado, mesmo com o elemento girado.
                    let next: CanvasNode = { ...n, w, h };
                    if (text) { if (corner) next = { ...next, fontSize: Math.max(6, Math.round((n.fontSize || 22) * kx * 10) / 10), rich: n.rich?.map(para => ({ ...para, before: para.before && para.before * kx, runs: para.runs.map(run => (run.z ? { ...run, z: Math.round(run.z * kx * 10) / 10 } : run)) })) }; if (!sy || corner) { next.h = textHeight(next); } }
                    if (text && corner && n.back) next.back = { ...n.back, pad: (n.back.pad || 0) * kx, radius: (n.back.radius || 0) * kx };
                    if (n.points) next.points = n.points.map((v, i) => v * (i % 2 ? ky : kx));
                    if (n.kind === 'image' && n.src && !mockupOf(n.img?.frame) && n.img?.nw && n.img.fit !== 'contain' && !(corner && keep !== ev.shiftKey)) next.img = { ...n.img, crop: stretchView(viewOf(n.img, photoBox(n)), photoBox(n), photoBox(next), center ? 0 : sx, center ? 0 : sy) };
                    const shift = center ? { x: 0, y: 0 } : spin({ x: ((next.w - from.w) * (sx || 0)) / 2, y: ((next.h - from.h) * (sy || (text ? 1 : 0))) / 2 }, rot);
                    return { ...next, x: from.x + from.w / 2 + shift.x - next.w / 2, y: from.y + from.h / 2 + shift.y - next.h / 2 };
                }
                const ox = left, oy = high;
                return { ...n, x: ox + (n.x - from.x) * kx, y: oy + (n.y - from.y) * ky, w: n.w * kx, h: n.h * ky, ...(n.points ? { points: n.points.map((v, i) => v * (i % 2 ? ky : kx)) } : {}), ...(corner && (n.fontSize || n.text) ? { fontSize: Math.max(4, Math.round((n.fontSize || defaultSize(n)) * kx * 10) / 10), rich: n.rich?.map(para => ({ ...para, runs: para.runs.map(run => (run.z ? { ...run, z: run.z * kx } : run)) })) } : {}) };
            };
            const ids = new Set(items.map(n => n.id));
            last = { ...before, nodes: before.nodes.map(n => (ids.has(n.id) ? scaled(n) : n)) };
            room.preview(last);
        }, (_ev, cancelled) => (cancelled ? room.cancel() : room.commit(last)));
    };
    const rotate = (e: React.PointerEvent) => {
        e.stopPropagation(); e.preventDefault();
        if (!single) return;
        const before = live.current.data, c = { x: single.x + single.w / 2, y: single.y + single.h / 2 }, at = (ev: { clientX: number; clientY: number }) => { const p = toWorld(ev.clientX, ev.clientY); return (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI; }, first = at(e), start = single.rot || 0;
        let last = before;
        track(ev => { let deg = start + at(ev) - first; if (ev.shiftKey) deg = Math.round(deg / 15) * 15; else { const near = Math.round(deg / 45) * 45; if (Math.abs(deg - near) < 3) deg = near; } const rot = Math.round((((deg % 360) + 360) % 360) * 10) / 10 || undefined; setNote(`${(rot || 0).toLocaleString('pt-BR')}°`); last = { ...before, nodes: before.nodes.map(n => (n.id === single.id ? { ...n, rot } : n)) }; room.preview(last); }, (_ev, cancelled) => (cancelled ? room.cancel() : room.commit(last)));
    };
    const snapTo = (p: Point, except: string) => {
        const reach = 40 / live.current.camera.zoom, list = [...shown, ...(slides ? [] : frames)].filter(n => n.id !== except && n.kind !== 'draw');
        let best: { id: string; side: Side; d: number } | null = null;
        list.forEach(n => SIDES.forEach(side => { const q = sidePoint(n, side), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < (best?.d ?? reach)) best = { id: n.id, side, d }; }));
        if (best) return best as { id: string; side: Side };
        const inside = [...list].reverse().find(n => n.kind !== 'frame' && p.x >= n.x && p.x <= n.x + n.w && p.y >= n.y && p.y <= n.y + n.h);
        return inside ? { id: inside.id, side: nearestSide(inside, p) } : null;
    };
    const startLink = (e: React.PointerEvent, n: CanvasNode, side?: Side, relink?: { edge: CanvasEdge; end: 'from' | 'to' }) => {
        e.stopPropagation(); e.preventDefault();
        const except = relink ? relink.edge[relink.end === 'from' ? 'to' : 'from'] : n.id;
        let snap: { id: string; side: Side } | null = null, at = toWorld(e.clientX, e.clientY);
        const state = () => setLink({ from: except, side: relink ? relink.edge[relink.end === 'from' ? 'toSide' : 'fromSide'] : side, at, snap, edge: relink?.edge.id, end: relink?.end });
        state();
        track(ev => { at = toWorld(ev.clientX, ev.clientY); snap = snapTo(at, except); if (snap) at = sidePoint(by.get(snap.id)!, snap.side); state(); }, (_ev, cancelled) => {
            setLink(null);
            if (cancelled || !snap) return;
            const to = snap;
            if (relink) { room.change(d => ({ ...d, edges: d.edges.map(item => (item.id === relink.edge.id ? { ...item, [relink.end]: to.id, [relink.end === 'from' ? 'fromSide' : 'toSide']: to.side } : item)) })); return; }
            const edge: CanvasEdge = { id: uid('e'), from: n.id, to: to.id, fromSide: side, toSide: to.side, style: live.current.options.edge, arrow: 'end', color: live.current.options.color };
            room.change(d => ({ ...d, edges: [...d.edges, edge] })); setSel([edge.id]); setTool('select');
        });
    };
    const erase = (cx: number, cy: number, gone: Set<string>) => { const id = (document.elementFromPoint(cx, cy) as HTMLElement | null)?.closest<HTMLElement>('[data-node],[data-edge]'), key = id?.dataset.node || id?.dataset.edge, n = key ? by.get(key) : null; if (!key || n?.locked || n?.kind === 'frame' || gone.has(key)) return; gone.add(key); const now = live.current.data; room.preview({ ...now, nodes: now.nodes.filter(item => !gone.has(item.id)), edges: now.edges.filter(item => !gone.has(item.id) && !gone.has(item.from) && !gone.has(item.to)) }); };

    const [trial, setTrial] = useState<SlideGuide | null>(null), setGuidesOf = (list: SlideGuide[]) => ruled && room.change(d => ({ ...d, nodes: d.nodes.map(n => (n.id === ruled.id ? { ...n, guides: list.length ? list : undefined } : n)) }));
    const create = (node: Partial<CanvasNode>, at: Point, write = true) => {
        const w = node.w || 220, h = node.h || 140, made: CanvasNode = { id: uid('n'), kind: 'note', color: '#fde68a', ...node, x: node.x ?? at.x - w / 2, y: node.y ?? at.y - h / 2, w, h } as CanvasNode;
        room.change(d => ({ ...d, nodes: made.kind === 'frame' ? [made, ...d.nodes] : [...d.nodes, made] }));
        setSel([made.id]); setTool('select'); if (write) setTimeout(() => setEdit(made.id), 0);
    };
    const drawBox = (e: React.PointerEvent, done: (r: Rect | null, at: Point) => void) => { const p = toWorld(e.clientX, e.clientY); let r: Rect | null = null; track(ev => { const q = toWorld(ev.clientX, ev.clientY); r = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(q.x - p.x), h: Math.abs(q.y - p.y) }; setDraftFrame(r); }, (_ev, cancelled) => { setDraftFrame(null); if (!cancelled) done(r && r.w > 12 && r.h > 12 ? r : null, p); }); };
    const down = (e: React.PointerEvent) => {
        touchDown(e);
        if (edit && !field.current?.contains(e.target as Node)) return;
        if (e.button === 1 || space.current || tool === 'hand') { e.preventDefault(); pan(e); return; }
        if (e.button !== 0) return;
        const target = e.target as HTMLElement, id = target.closest<HTMLElement>('[data-node]')?.dataset.node, n = id ? by.get(id) : undefined, edge = target.closest<HTMLElement>('[data-edge]')?.dataset.edge, p = toWorld(e.clientX, e.clientY);
        const style = data.style;
        if (!readOnly) {
            if (tool === 'pen' || tool === 'marker') {
                e.preventDefault();
                const pts = [p.x, p.y], wide = tool === 'marker' ? options.size * 5 : options.size;
                setSketch([...pts]);
                track(ev => { const all = ev.getCoalescedEvents?.() || []; (all.length ? all : [ev]).forEach(item => { const q = toWorld(item.clientX, item.clientY); if (Math.hypot(q.x - pts[pts.length - 2], q.y - pts[pts.length - 1]) * live.current.camera.zoom >= 2) pts.push(q.x, q.y); }); setSketch([...pts]); }, (_ev, cancelled) => {
                    setSketch(null);
                    if (cancelled || pts.length < 6) return;
                    const xs = pts.filter((_, i) => !(i % 2)), ys = pts.filter((_, i) => i % 2), pad = wide / 2 + 2, x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
                    const made: CanvasNode = { id: uid('n'), kind: 'draw', x, y, w: Math.max(...xs) - x + pad, h: Math.max(...ys) - y + pad, color: options.color, stroke: wide, opacity: tool === 'marker' ? 0.4 : undefined, points: pts.map((v, i) => Math.round((v - (i % 2 ? y : x)) * 10) / 10) };
                    room.change(d => ({ ...d, nodes: [...d.nodes, made] }));
                });
                return;
            }
            if (tool === 'line') {
                e.preventDefault();
                let end = p; const wide = options.size, tip = options.tip;
                track(ev => { end = toWorld(ev.clientX, ev.clientY); if (ev.shiftKey) { const a = Math.round(Math.atan2(end.y - p.y, end.x - p.x) / (Math.PI / 12)) * (Math.PI / 12), len = Math.hypot(end.x - p.x, end.y - p.y); end = { x: p.x + Math.cos(a) * len, y: p.y + Math.sin(a) * len }; } setSketch([p.x, p.y, end.x, end.y]); }, (_ev, cancelled) => {
                    setSketch(null);
                    if (cancelled || Math.hypot(end.x - p.x, end.y - p.y) < 6) return;
                    const pad = wide * 3 + 6, x = Math.min(p.x, end.x) - pad, y = Math.min(p.y, end.y) - pad;
                    create({ kind: 'draw', x, y, w: Math.abs(end.x - p.x) + pad * 2, h: Math.abs(end.y - p.y) + pad * 2, color: options.color, stroke: wide, tip, points: [p.x - x, p.y - y, end.x - x, end.y - y] }, p, false);
                });
                return;
            }
            if (tool === 'measure' && ruled) {
                e.preventDefault(); const f = ruled, at = (ev: { clientX: number; clientY: number; ctrlKey: boolean; metaKey: boolean }, from: Point | null) => { const w = toWorld(ev.clientX, ev.clientY); return snapPoint({ x: w.x - f.x, y: w.y - f.y }, from, shown.filter(n => !n.rot), f, ev.ctrlKey || ev.metaKey ? 0 : 8 / live.current.camera.zoom); }, a = at(e, null); let line: SlideGuide | null = null;
                track(ev => { const b = at(ev, a); line = { id: 'medindo', line: [a.x, a.y, b.x, b.y] }; setTrial(line); }, (_ev, cancelled) => { setTrial(null); if (cancelled || !line || Math.hypot(line.line![2] - a.x, line.line![3] - a.y) < 4) return; setMeasure({ lines: true }); setGuidesOf([...(f.guides || []), { ...line, id: uid('l') }]); });
                return;
            }
            if (tool === 'eraser') { const gone = new Set<string>(); erase(e.clientX, e.clientY, gone); track(ev => erase(ev.clientX, ev.clientY, gone), (_ev, cancelled) => (cancelled ? room.cancel() : gone.size && room.commit(live.current.data))); return; }
            if (tool === 'connector' && n && n.kind !== 'draw') { startLink(e, n); return; }
            if (tool === 'frame') { e.preventDefault(); drawBox(e, (r, at) => create({ kind: 'frame', color: style?.bg || '#ffffff', role: 'bg', text: '', ...(r || { w: 1280, h: 720 }) }, at, false)); return; }
            if (tool === 'shape') { e.preventDefault(); drawBox(e, (r, at) => create({ kind: 'shape', w: 200, h: 150, color: style?.accent || options.color, role: 'accent', ...options.shape, ...(r || {}) }, at, false)); return; }
            if (tool === 'text') { e.preventDefault(); drawBox(e, (r, at) => create({ kind: 'text', text: '', w: r?.w || 320, h: 32, x: r?.x ?? at.x, y: r?.y ?? at.y - 14, fontSize: 24, color: style?.ink || '#0f172a', role: 'ink', font: style?.body, fontRole: 'body' }, at)); return; }
            if (tool === 'note') { e.preventDefault(); create({ kind: 'note', w: 220, h: 160, font: style?.body, fontSize: 18 }, p); return; }
        }
        if (edge && !n) { setSel([edge]); return; }
        if (n && !(n.kind === 'frame' && (slides || !target.closest('[data-frame-label]')) && !sel.has(n.id)) && !(n.kind === 'frame' && slides)) { if (n.locked && !sel.has(n.id)) setSel([n.id]); dragNodes(e, n); return; }
        // Fundo: laço de seleção. No toque, move a tela.
        if (e.pointerType === 'touch') { setSel([]); pan(e); return; }
        const add = e.shiftKey || e.ctrlKey || e.metaKey, start = new Set(add ? sel : []);
        let r: Rect | null = null;
        track(ev => { const q = toWorld(ev.clientX, ev.clientY); r = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(q.x - p.x), h: Math.abs(q.y - p.y) }; if (r.w * camera.zoom > 3 || r.h * camera.zoom > 3) { setMarquee(r); setSel(withGroup([...start, ...shown.filter(item => !item.locked && touching(item, r!)).map(item => item.id)])); } }, () => { setMarquee(null); if (!r || (r.w * camera.zoom < 4 && r.h * camera.zoom < 4)) { if (!add) setSel(slides && n?.kind === 'frame' ? [n.id] : []); if (n?.kind === 'frame' && !slides) { onFrame(n.id); setSel([n.id]); } } });
    };
    const double = (e: React.MouseEvent) => {
        if (readOnly || tool !== 'select') return;
        const id = (e.target as HTMLElement).closest<HTMLElement>('[data-node]')?.dataset.node, n = id ? by.get(id) : null, p = toWorld(e.clientX, e.clientY);
        if (n && ['text', 'shape', 'note', 'button'].includes(n.kind) && !n.locked) { setSel([n.id]); setEdit(n.id); }
        else if (n?.kind === 'table') return;
        else if (n?.kind === 'image' && !n.locked) { setSel([n.id]); if (n.src) setFraming({ id: n.id }); else onFill({ id: n.id }); }
        else if (n?.kind === 'mosaic' && !n.locked) { const cell = cellOf(n, p); setSel([n.id]); if (cell === null) return; setPart(cell); if (n.mosaic?.items[cell]?.src) setFraming({ id: n.id, cell }); else onFill({ id: n.id, cell }); }
        else if (n?.kind === 'qr') return;
        else if (n?.kind === 'page' && n.pageId) host.openPage(n.pageId);
        else if (!n || n.kind === 'frame') create(slides ? { kind: 'text', text: '', w: 360, h: 34, x: p.x, y: p.y - 14, fontSize: 24, color: data.style?.ink || '#0f172a', role: 'ink', font: data.style?.body, fontRole: 'body' } : { kind: 'note', w: 220, h: 160, fontSize: 18, font: data.style?.body }, p);
    };
    useEffect(() => {
        const el = box.current; if (!el) return;
        const wheel = (e: WheelEvent) => { e.preventDefault(); const c = live.current.camera; if (e.ctrlKey || e.metaKey) zoomAt(c.zoom * Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.01), e.clientX, e.clientY); else {
            const f = live.current.frame;
            if (f && live.current.data.view !== 'free' && !e.shiftKey && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
                // Página inteira na tela, ou já na borda: a roda passa para o slide seguinte ou anterior, um por gesto.
                const top = c.y + f.y * c.zoom, end = top + f.h * c.zoom, edge = f.h * c.zoom + 48 <= el.clientHeight || (e.deltaY > 0 ? end <= el.clientHeight - 23 : top >= 23), now = performance.now(), quiet = now - stepped.current;
                const gesture = now - lastWheel.current > 130; lastWheel.current = now;
                if (edge) { if ((gesture || quiet > 520) && quiet > 200 && Math.abs(e.deltaY) > 6) { stepped.current = now; step.current(e.deltaY > 0 ? 1 : -1); } return; }
            }
            cancelAnimationFrame(motion.current); setCamera({ ...c, x: c.x - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX), y: c.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) }); } };
        el.addEventListener('wheel', wheel, { passive: false });
        const key = (e: KeyboardEvent) => { if (e.code !== 'Space' || el.closest('[inert]') || (e.target as HTMLElement).closest?.('input,textarea,select,button,[contenteditable="true"]')) return; space.current = e.type === 'keydown'; if (e.type === 'keydown') e.preventDefault(); setGrab(space.current); };
        window.addEventListener('keydown', key); window.addEventListener('keyup', key);
        return () => { el.removeEventListener('wheel', wheel); window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); cancelAnimationFrame(motion.current); };
    }, [zoomAt, setCamera]);

    // ------------------------------------------------ tela
    const bgs = bgStyles(slides ? { pattern: 'none', ...data.bg } : data.bg, camera.x, camera.y, camera.zoom, false), dark = bgs.dark, surround = slides && !bgs.area.backgroundColor ? 'var(--stage)' : undefined;
    const editing = edit ? by.get(edit) : null, view = editing ? layoutText({ ...editing, text: 'x', rich: undefined }) : null;
    const outlineOf = (n: CanvasNode, extra = '') => { const p = toScreen(n); return <div key={n.id} className={`lzs-box ${extra}`} style={{ transform: `translate(${p.x}px,${p.y}px) rotate(${n.rot || 0}deg)`, width: n.w * camera.zoom, height: n.h * camera.zoom, transformOrigin: 'center' }} />; };
    const frameBox = group || (single && { x: single.x, y: single.y, w: single.w, h: single.h }), at = frameBox && toScreen(frameBox), locked = chosen.some(n => n.locked), resizable = !readOnly && !locked && !edit && !framing && Boolean(frameBox) && !(slides && single?.kind === 'frame');
    const grid = single?.kind === 'table' && single.table && !single.rot && !single.locked && !readOnly && !busy && tool === 'select' ? single : null, paper = isHex(frame?.color) ? frame!.color : isHex(ruled?.color) ? ruled!.color : '#ffffff';
    const framed = framing && by.get(framing.id), mosaic = single?.kind === 'mosaic' && single.mosaic && !single.locked && !readOnly && tool === 'select' && !framed ? single : null;
    const corners = single && !framed && single.kind !== 'table' && single.kind !== 'frame' && single.kind !== 'draw' && !busy && !edit && !readOnly;
    return (
        <div ref={box} data-stage="" className={`canvas-area lz-stage tool-${tool}${grab ? ' grabbing' : ''}`} style={surround ? { ...bgs.area, backgroundColor: surround, ['--canvas-bg' as any]: surround } : bgs.area} onPointerDown={down} onDoubleClick={double}
            onPointerMove={e => { if (peers.length) { const p = toWorld(e.clientX, e.clientY); room.pointer({ x: Math.round(p.x), y: Math.round(p.y), slide: frame?.id }); } }}
            onContextMenu={e => { if (edit) return; e.preventDefault(); const t = e.target as HTMLElement, id = t.closest<HTMLElement>('[data-node]')?.dataset.node || t.closest<HTMLElement>('[data-edge]')?.dataset.edge; const ids = id && !sel.has(id) ? [...withGroup([id])] : id ? [...sel] : []; setSel(ids); onMenu({ x: e.clientX, y: e.clientY }, ids); }}
            onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); onFiles([...e.dataTransfer.files], toWorld(e.clientX, e.clientY)); }}>
            {bgs.photo && <div className="canvas-photo" style={bgs.photo} />}
            {bgs.dim > 0 && <div className="canvas-dim" style={{ background: bgs.dark ? `rgba(4,6,18,${bgs.dim})` : `rgba(255,255,255,${bgs.dim})` }} />}
            <div className="canvas-backdrop" style={bgs.backdrop} />
            <div className="canvas-world" style={{ transform: `translate(${camera.x}px,${camera.y}px) scale(${camera.zoom})` }}>
                {frames.map(f => <div key={f.id} className="lz-frame-shadow" style={{ transform: `translate(${f.x}px,${f.y}px)`, width: f.w, height: f.h }}><NodeView n={{ ...f, x: 0, y: 0 }} ctx={ctx} /></div>)}
                <svg className="lz-edges">{edges.map(e => { const a = by.get(e.from)!, b = by.get(e.to)!, g = edgeGeom(e, a, b), on = sel.has(e.id); if (link?.edge === e.id) return null; return <g key={e.id} data-edge={e.id}>{on && <path d={g.d} className="lz-edge-on" strokeWidth={(e.width || 2) + 8} />}<g dangerouslySetInnerHTML={{ __html: edgeSvg(e, a, b, dark ? '#cbd5e1' : '#64748b', slides ? frame!.color : dark ? '#0f172a' : '#ffffff') }} /><path d={g.d} className="lz-edge-hit" />{on && !readOnly && ([['from', g.p1], ['to', g.p2]] as const).map(([end, p]) => <circle key={end} cx={p.x} cy={p.y} r={7 / camera.zoom} strokeWidth={2 / camera.zoom} className="lz-edge-end" onPointerDown={ev => startLink(ev, a, undefined, { edge: e, end })} />)}</g>; })}</svg>
                {shown.map(n => <NodeView key={n.id} n={n} ctx={ctx} hideText={edit === n.id} live={single?.id === n.id && !busy} />)}
                <svg className="lz-edges top">
                    {sketch && <path d={strokePath(sketch)} fill="none" stroke={options.color} strokeWidth={tool === 'marker' ? options.size * 5 : options.size} strokeOpacity={tool === 'marker' ? 0.4 : 1} strokeLinecap="round" strokeLinejoin="round" />}
                    {draftFrame && <rect {...{ x: draftFrame.x, y: draftFrame.y, width: draftFrame.w, height: draftFrame.h }} className="lz-draft" strokeWidth={1.5 / camera.zoom} />}
                    {link && (() => { const a = by.get(link.from); if (!a) return null; const b = link.snap ? by.get(link.snap.id) : null, side = link.side || (b ? autoSides(a, b)[0] : nearestSide(a, link.at)), other = link.snap?.side || opposite[side]; return <path d={edgePath(sidePoint(a, side), side, link.at, other, options.edge)} className="lz-link" strokeWidth={2 / camera.zoom} />; })()}
                </svg>
                {editing && view && <div className="lz-edit" style={{ transform: `translate(${editing.x + view.area.x}px,${editing.y + view.area.y}px)`, width: view.area.w, minHeight: view.area.h, justifyContent: (editing.valign || (editing.kind === 'shape' || editing.kind === 'button' ? 'middle' : 'top')) === 'middle' ? 'center' : editing.valign === 'bottom' ? 'flex-end' : 'flex-start' }}>
                    <div ref={field} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Texto do elemento" spellCheck lang="pt-BR" data-placeholder="Escreva aqui"
                        style={{ fontFamily: fontStack(editing.font), fontSize: editing.fontSize || (editing.kind === 'button' ? 18 : defaultSize(editing)), lineHeight: editing.lh || 1.3, fontWeight: editing.bold ? 700 : 400, fontStyle: editing.italic ? 'italic' : undefined, textDecorationLine: [editing.underline && 'underline', editing.strike && 'line-through'].filter(Boolean).join(' ') || undefined, letterSpacing: editing.letter ? `${editing.letter}em` : undefined, textTransform: editing.upper ? 'uppercase' : undefined, color: inkOf(editing), caretColor: 'var(--accent)', textAlign: editing.align || (['shape', 'button'].includes(editing.kind) ? 'center' : 'left') }}
                        onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} onPaste={e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }}
                        onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); endEdit(); box.current?.focus?.(); } }} />
                </div>}
            </div>
            {slides && frame && (() => { const p = toScreen(frame), w = frame.w * camera.zoom, h = frame.h * camera.zoom; return <><div className="lz-veil" style={{ left: 0, right: 0, top: 0, height: Math.max(0, p.y) }} /><div className="lz-veil" style={{ left: 0, right: 0, top: p.y + h, bottom: 0 }} /><div className="lz-veil" style={{ left: 0, width: Math.max(0, p.x), top: p.y, height: h }} /><div className="lz-veil" style={{ left: p.x + w, right: 0, top: p.y, height: h }} /></>; })()}
            {!slides && frames.map((f, i) => { const p = toScreen(f); return f.hideTitle ? null : <button key={f.id} type="button" data-node={f.id} data-frame-label="" className={`lz-frame-label${sel.has(f.id) ? ' on' : ''}${dark ? ' dark' : ''}`} style={{ transform: `translate(${p.x}px,${p.y - 26}px)`, maxWidth: Math.max(60, f.w * camera.zoom) }}>{i + 1}. {slideName(f, i)}</button>; })}
            <div className="lzs">
                {marquee && (() => { const p = toScreen(marquee); return <div className="lzs-marquee" style={{ left: p.x, top: p.y, width: marquee.w * camera.zoom, height: marquee.h * camera.zoom }} />; })()}
                {chosen.map(n => outlineOf(n, `${chosen.length > 1 ? 'thin' : ''}${n.locked ? ' locked' : ''}`))}
                {link?.snap && (() => { const p = toScreen(sidePoint(by.get(link.snap.id)!, link.snap.side)); return <div className="lzs-snap" style={{ left: p.x, top: p.y }} />; })()}
                <MeasureLayer snaps={guides} frame={ruled} guides={trial ? [...(ruled?.guides || []), trial] : ruled?.guides || []} camera={camera} size={area} items={shown.filter(n => !n.rot && !sel.has(n.id))} picked={frameBox || null} gaps={busy ? gaps : null} between={between} onGap={onGap} onGuides={setGuidesOf} toWorld={toWorld} readOnly={readOnly} busy={busy} />
                {grid && at && <TableLayer key={grid.id} node={grid} zoom={camera.zoom} at={at} room={room} paper={paper} cells={cells} setCells={setCells} onMenu={p => onMenu(p, [grid.id])} onMove={e => dragNodes(e, grid)} />}
                {mosaic && <MosaicLayer node={mosaic} camera={camera} room={room} cell={part} onCell={setPart} toWorld={toWorld} busy={busy} />}
                {framed && !readOnly && framed.kind === 'image' && mockupOf(framed.img?.frame) && <PrintLayer key={framed.id} node={framed} camera={camera} room={room} size={area} onDone={() => setFraming(null)} />}
                {framed && !readOnly && !(framed.kind === 'image' && mockupOf(framed.img?.frame)) && <FramingLayer key={`${framing!.id}-${framing!.cell}`} node={framed} cell={framing!.cell} camera={camera} room={room} size={area} onDone={() => setFraming(null)} />}
                {dropOn && (() => { const n = by.get(dropOn.id); if (!n) return null; const b = dropOn.cell === undefined ? { x: 0, y: 0, w: n.w, h: n.h } : mosaicLayout(n.mosaic!, n.w, n.h).cells[dropOn.cell], p = toScreen(n); return <div className="lzp still" style={{ transform: `translate(${p.x}px,${p.y}px) rotate(${n.rot || 0}deg)`, width: n.w * camera.zoom, height: n.h * camera.zoom }}><div className="lzp-cell over" style={{ left: b.x * camera.zoom, top: b.y * camera.zoom, width: b.w * camera.zoom, height: b.h * camera.zoom }} /></div>; })()}
                {note && frameBox && at && <span className="lzs-note" style={{ left: at.x + (frameBox.w * camera.zoom) / 2, top: at.y - 34 }}>{note}</span>}
                {resizable && frameBox && at && <div className={`lzs-handles${grid ? ' table' : ''}`} style={{ transform: `translate(${at.x}px,${at.y}px) rotate(${single?.rot || 0}deg)`, width: frameBox.w * camera.zoom, height: frameBox.h * camera.zoom }}>
                    {group && <div className="lzs-box" style={{ inset: 0 }} />}
                    {HANDLES.filter(h => h.length === 2 || ((single && !['icon', 'draw', 'table', 'qr'].includes(single.kind)) && (h === 'e' || h === 'w' ? frameBox.h : frameBox.w) * camera.zoom > 34 && !(single.kind === 'text' && (h === 'n' || h === 's')))).map(h => <span key={h} className={`lzs-h h-${h}`} style={single?.rot ? { cursor: CURSORS[Math.round(((single.rot + ANGLE[h]) % 180) / 45) % 4] } : undefined} onPointerDown={e => resize(e, h)} />)}
                    {!busy && <span className="lzs-under">{single && single.kind !== 'frame' && <button type="button" aria-label="Girar" title="Girar (Shift: de 15 em 15 graus)" onPointerDown={rotate}><RotateCw size={14} /></button>}<button type="button" aria-label="Mover" title="Mover" onPointerDown={e => { e.stopPropagation(); if (chosen[0]) dragNodes(e, chosen[0]); }}><Move size={14} /></button></span>}
                </div>}
                {(corners || tool === 'connector') && (tool === 'connector' ? shown.filter(n => n.kind !== 'draw') : [single!]).flatMap(n => SIDES.map(side => { const p = toScreen(sidePoint(n, side)), off = tool === 'connector' ? 0 : 20, shift = { t: [0, -off], r: [off, 0], b: [0, off], l: [-off, 0] }[side]; if (tool !== 'connector' && (side === 't' || side === 'b')) return null; return <button key={n.id + side} type="button" aria-label="Ligar a outro elemento" title="Arraste para ligar a outro elemento" className="lzs-anchor" style={{ left: p.x + shift[0], top: p.y + shift[1] }} onPointerDown={e => startLink(e, n, side)}><ArrowUpRight size={10} /></button>; }))}
                {chosen.filter(n => hasLink(n.link)).map(n => { const p = toScreen({ x: n.x + n.w, y: n.y + n.h }); return <button key={n.id} type="button" className="lzs-link" style={{ left: p.x, top: p.y }} onPointerDown={e => e.stopPropagation()} onClick={() => followLink(host, n.link)} title="Abrir o link">Abrir link</button>; })}
                {!busy && !edit && !framing && sel.size > 0 && quick && (() => { const target = frameBox || (() => { const e = data.edges.find(item => sel.has(item.id)); if (!e || !by.has(e.from) || !by.has(e.to)) return null; const g = edgeGeom(e, by.get(e.from)!, by.get(e.to)!); return { x: Math.min(g.p1.x, g.p2.x), y: Math.min(g.p1.y, g.p2.y), w: Math.abs(g.p2.x - g.p1.x), h: Math.abs(g.p2.y - g.p1.y) }; })(); if (!target || (slides && single?.kind === 'frame')) return null; const p = toScreen(target), width = box.current?.clientWidth || 900, height = box.current?.clientHeight || 600, lift = grid ? 24 : 0, above = p.y > 62 + lift, below = p.y + target.h * camera.zoom + 58 + lift; return <div className="lz-quick" ref={el => { if (el) { const half = Math.min(width / 2, el.offsetWidth / 2 + 8); el.style.left = `${Math.max(half, Math.min(width - half, p.x + (target.w * camera.zoom) / 2))}px`; } }} style={{ top: above ? Math.min(height - 50, p.y - 52 - lift) : Math.min(height - 48, below) }} onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>{quick}</div>; })()}
                <PeerMarks peers={peers} by={by} visible={visible} zoom={camera.zoom} toScreen={toScreen} />
                {peers.filter(p => p.x !== undefined && (!slides || p.slide === frame?.id)).map(p => { const s = toScreen({ x: p.x!, y: p.y! }); return <div key={p.id} className="lzs-peer" style={{ transform: `translate(${s.x}px,${s.y}px)`, color: p.color }}><svg width="16" height="18" viewBox="0 0 16 18"><path d="M1 1l5.500 15 2.500-6.500L15.500 7z" fill="currentColor" stroke="#fff" /></svg><span style={{ background: p.color, color: isDark(p.color) ? '#fff' : '#111' }}>{p.name}</span></div>; })}
            </div>
        </div>
    );
});
