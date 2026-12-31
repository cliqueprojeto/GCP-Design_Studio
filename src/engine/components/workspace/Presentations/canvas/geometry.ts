/** Geometria do quadro: slides, conectores, encaixe e alinhamento. Sem React nem navegador. */
import type { CanvasData, CanvasEdge, CanvasNode, Side } from './types';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }
export const SLIDE = { w: 1280, h: 720, gap: 260, columns: 5 };
export const SIDES: Side[] = ['t', 'r', 'b', 'l'];
export const DIR: Record<Side, Point> = { t: { x: 0, y: -1 }, r: { x: 1, y: 0 }, b: { x: 0, y: 1 }, l: { x: -1, y: 0 } };

export const boundsOf = (items: Rect[]): Rect | null => {
    if (!items.length) return null;
    const x = Math.min(...items.map(n => n.x)), y = Math.min(...items.map(n => n.y));
    return { x, y, w: Math.max(...items.map(n => n.x + n.w)) - x, h: Math.max(...items.map(n => n.y + n.h)) - y };
};
export const overlaps = (a: Rect, b: Rect, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
/** Conta como dentro quando o centro está dentro. */
export const within = (n: Rect, box: Rect) => { const x = n.x + n.w / 2, y = n.y + n.h / 2; return x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h; };
export const framesOf = (nodes: CanvasNode[]) => nodes.filter(n => n.kind === 'frame');
/** Elementos de um slide. Quando molduras se sobrepõem, vale a menor. */
export const contentOf = (nodes: CanvasNode[], frame: CanvasNode) => {
    const others = nodes.filter(f => f.kind === 'frame' && f.id !== frame.id && f.w * f.h < frame.w * frame.h);
    return nodes.filter(n => n.kind !== 'frame' && within(n, frame) && !others.some(f => within(n, f)));
};
/** O que aparece num slide: o que está dentro e o que foi vinculado a ele. */
export const slideItems = (nodes: CanvasNode[], frame: CanvasNode) => { const inside = new Set(contentOf(nodes, frame)); return nodes.filter(n => n.kind !== 'frame' && (n.slides?.length ? n.slides.includes(frame.id) : inside.has(n))); };
export const frameAt = (nodes: CanvasNode[], n: Rect) => framesOf(nodes).filter(f => within(n, f)).sort((a, b) => a.w * a.h - b.w * b.h)[0];
export const nextSlot = (nodes: CanvasNode[], size: { w: number; h: number } = SLIDE): Point => {
    const { w, h } = size;
    for (let i = 0; ; i++) {
        const slot = { x: (i % SLIDE.columns) * (w + SLIDE.gap), y: Math.floor(i / SLIDE.columns) * (h + SLIDE.gap), w, h };
        if (!nodes.some(n => overlaps(n, slot))) return slot;
    }
};
export const slideName = (frame: CanvasNode, index: number) => frame.text?.trim() || `Slide ${index + 1}`;

/** Põe os slides em linhas de cinco, na ordem da sequência. Cada um leva o que tem dentro. */
export const arrangeSlides = (nodes: CanvasNode[]): CanvasNode[] => {
    const all = framesOf(nodes), frames = all.filter(f => !all.some(o => o.id !== f.id && o.w * o.h > f.w * f.h && within(f, o))), shift = new Map<string, Point>();
    const col = Math.max(1, ...frames.map(f => f.w)) + SLIDE.gap; let y = 0, tall = 0;
    frames.forEach((f, i) => { if (i && !(i % SLIDE.columns)) { y += tall + SLIDE.gap; tall = 0; } tall = Math.max(tall, f.h); const d = { x: (i % SLIDE.columns) * col - f.x, y: y - f.y }; if (!d.x && !d.y) return; shift.set(f.id, d); nodes.forEach(n => { if (n.id !== f.id && within(n, f) && !shift.has(n.id) && !frames.includes(n)) shift.set(n.id, d); }); });
    return shift.size ? nodes.map(n => { const d = shift.get(n.id); return d ? { ...n, x: n.x + d.x, y: n.y + d.y } : n; }) : nodes;
};
/** Sequência pela posição na tela: linha por linha, da esquerda para a direita. */
export const orderByPosition = (nodes: CanvasNode[]): CanvasNode[] => {
    const rows: CanvasNode[][] = [];
    [...framesOf(nodes)].sort((a, b) => a.y - b.y).forEach(f => { const row = rows.find(r => Math.abs(r[0].y + r[0].h / 2 - (f.y + f.h / 2)) < Math.min(r[0].h, f.h) / 2); if (row) row.push(f); else rows.push([f]); });
    return [...rows.flatMap(r => r.sort((a, b) => a.x - b.x)), ...nodes.filter(n => n.kind !== 'frame')];
};
/** Leva slides trazidos de fora para os próximos espaços livres. */
export const placeSlides = (existing: CanvasNode[], incoming: CanvasNode[]): CanvasNode[] => {
    const taken = [...existing], out: CanvasNode[] = [], used = new Set<string>();
    framesOf(incoming).forEach(f => { const slot = nextSlot(taken, f), move = (n: CanvasNode) => ({ ...n, x: n.x + slot.x - f.x, y: n.y + slot.y - f.y }), items = contentOf(incoming, f).filter(n => !used.has(n.id)); items.forEach(n => used.add(n.id)); const frame = move(f); taken.push(frame); out.push(frame, ...items.map(move)); });
    return out;
};

/** Sem molduras: visão geral e um enquadramento para cada grupo de elementos ligados ou próximos. */
export const autoSlides = (nodes: CanvasNode[], edges: CanvasEdge[], overview = 'Visão geral'): CanvasNode[] => {
    const items = nodes.filter(n => n.kind !== 'frame');
    if (!items.length) return [];
    const parent = new Map(items.map(n => [n.id, n.id]));
    const find = (id: string): string => { while (parent.get(id) !== id) id = parent.get(id)!; return id; };
    const join = (a: string, b: string) => { if (parent.has(a) && parent.has(b)) parent.set(find(a), find(b)); };
    edges.forEach(e => join(e.from, e.to));
    items.forEach((a, i) => items.slice(i + 1).forEach(b => { if (overlaps(a, b, 60)) join(a.id, b.id); }));
    const groups = new Map<string, CanvasNode[]>();
    items.forEach(n => { const key = find(n.id); groups.set(key, [...(groups.get(key) || []), n]); });
    const box = (list: CanvasNode[], id: string, text: string): CanvasNode => { const b = boundsOf(list)!; return { id, kind: 'frame', x: b.x - 40, y: b.y - 40, w: b.w + 80, h: b.h + 80, color: 'transparent', text }; };
    const clusters = [...groups.values()].sort((a, b) => boundsOf(a)!.y - boundsOf(b)!.y || boundsOf(a)!.x - boundsOf(b)!.x);
    return [box(items, 'auto-0', overview), ...(clusters.length > 1 ? clusters.map((c, i) => box(c, `auto-${i + 1}`, c.find(n => n.text)?.text?.split('\n')[0].slice(0, 40) || '')) : [])];
};
export const slidesToPresent = (data: CanvasData) => { const frames = framesOf(data.nodes); return frames.length ? frames.filter(f => !f.hidden) : autoSlides(data.nodes, data.edges); };

// ---------------------------------------------------------------- conectores

export const sidePoint = (n: Rect, side: Side): Point => ({ x: side === 'l' ? n.x : side === 'r' ? n.x + n.w : n.x + n.w / 2, y: side === 't' ? n.y : side === 'b' ? n.y + n.h : n.y + n.h / 2 });
export const nearestSide = (n: Rect, p: Point): Side => SIDES.reduce((best, side) => { const d = (s: Side) => Math.hypot(sidePoint(n, s).x - p.x, sidePoint(n, s).y - p.y); return d(side) < d(best) ? side : best; }, 'r' as Side);
export const opposite: Record<Side, Side> = { t: 'b', b: 't', l: 'r', r: 'l' };
export const autoSides = (a: Rect, b: Rect): [Side, Side] => {
    const dx = b.x + b.w / 2 - (a.x + a.w / 2), dy = b.y + b.h / 2 - (a.y + a.h / 2);
    if (Math.abs(dx) * (a.h + b.h) >= Math.abs(dy) * (a.w + b.w)) return dx >= 0 ? ['r', 'l'] : ['l', 'r'];
    return dy >= 0 ? ['b', 't'] : ['t', 'b'];
};
export const edgePath = (p1: Point, s1: Side, p2: Point, s2: Side, style: CanvasEdge['style'] = 'curve') => {
    const d1 = DIR[s1], d2 = DIR[s2];
    if (style === 'curve') { const k = Math.max(40, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.4); return `M${p1.x},${p1.y} C${p1.x + d1.x * k},${p1.y + d1.y * k} ${p2.x + d2.x * k},${p2.y + d2.y * k} ${p2.x},${p2.y}`; }
    if (style === 'elbow') {
        const g = 24, a = { x: p1.x + d1.x * g, y: p1.y + d1.y * g }, b = { x: p2.x + d2.x * g, y: p2.y + d2.y * g }, h1 = d1.x !== 0, h2 = d2.x !== 0;
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const mid = h1 && h2 ? `L${mx},${a.y} L${mx},${b.y}` : !h1 && !h2 ? `L${a.x},${my} L${b.x},${my}` : h1 ? `L${b.x},${a.y}` : `L${a.x},${b.y}`;
        return `M${p1.x},${p1.y} L${a.x},${a.y} ${mid} L${b.x},${b.y} L${p2.x},${p2.y}`;
    }
    return `M${p1.x},${p1.y} L${p2.x},${p2.y}`;
};
export const edgeGeom = (e: CanvasEdge, a: Rect, b: Rect) => {
    const [as, bs] = autoSides(a, b), fs = e.fromSide || as, ts = e.toSide || bs, p1 = sidePoint(a, fs), p2 = sidePoint(b, ts);
    const straight = e.style === 'straight', len = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1, along = { x: (p2.x - p1.x) / len, y: (p2.y - p1.y) / len };
    return { p1, p2, fs, ts, d: edgePath(p1, fs, p2, ts, e.style), /** Direção em que cada ponta aponta. */ head: straight ? along : { x: -DIR[ts].x, y: -DIR[ts].y }, tail: straight ? { x: -along.x, y: -along.y } : { x: -DIR[fs].x, y: -DIR[fs].y } };
};
export const strokePath = (pts: number[]) => {
    if (pts.length < 4) return '';
    let d = `M${pts[0]},${pts[1]}`;
    for (let i = 2; i < pts.length - 2; i += 2) d += ` Q${pts[i]},${pts[i + 1]} ${(pts[i] + pts[i + 2]) / 2},${(pts[i + 1] + pts[i + 3]) / 2}`;
    return `${d} L${pts[pts.length - 2]},${pts[pts.length - 1]}`;
};

// ---------------------------------------------------------------- alinhamento

export interface Guide { axis: 'x' | 'y'; at: number; from: number; to: number }
/** Distância entre dois elementos: vai de `from` a `to` no eixo, desenhada na posição `at` do outro eixo. */
export interface Gap { axis: 'x' | 'y'; from: number; to: number; at: number; /** Igual a outra distância mostrada. */ same?: boolean }
export interface SnapLines { x: number[]; y: number[] }
const SPAN = { x: 'w', y: 'h' } as const, CROSS = { x: 'y', y: 'x' } as const;
const lap = (a: Rect, b: Rect, axis: 'x' | 'y') => { const c = CROSS[axis], s = SPAN[c]; return [Math.max(a[c], b[c]), Math.min(a[c] + a[s], b[c] + b[s])]; };
const facing = (a: Rect, b: Rect, axis: 'x' | 'y') => { const [from, to] = lap(a, b, axis); return to - from > 1; };
/** Espaço livre entre vizinhos que ficam frente a frente. */
export const gapsOf = (items: Rect[], axis: 'x' | 'y'): Gap[] => { const s = SPAN[axis]; return items.flatMap(a => { const next = items.filter(b => b !== a && b[axis] >= a[axis] + a[s] - 0.5 && facing(a, b, axis)).sort((p, q) => p[axis] - q[axis])[0]; if (!next || next[axis] - a[axis] - a[s] < 1) return []; const [from, to] = lap(a, next, axis); return [{ axis, from: a[axis] + a[s], to: next[axis], at: (from + to) / 2 }]; }); };
const neighbours = (box: Rect, items: Rect[], axis: 'x' | 'y', slack = 0) => { const s = SPAN[axis], near = items.filter(b => facing(box, b, axis)); return { before: near.filter(b => b[axis] + b[s] <= box[axis] + slack).sort((p, q) => q[axis] + q[s] - p[axis] - p[s])[0], after: near.filter(b => b[axis] >= box[axis] + box[s] - slack).sort((p, q) => p[axis] - q[axis])[0] }; };
/** Distâncias da caixa aos vizinhos ou, sem eles, às bordas da página. */
export const gapsAround = (box: Rect, items: Rect[], page?: Rect): Gap[] => (['x', 'y'] as const).flatMap(axis => {
    const s = SPAN[axis], c = CROSS[axis], { before, after } = neighbours(box, items, axis, 0.5), middle = box[c] + box[SPAN[c]] / 2, at = (b?: Rect) => { if (!b) return middle; const [from, to] = lap(box, b, axis); return (from + to) / 2; }, out: Gap[] = [];
    const start = before ? before[axis] + before[s] : page?.[axis], end = after ? after[axis] : page && page[axis] + page[s];
    if (start !== undefined && box[axis] - start >= 1) out.push({ axis, from: start, to: box[axis], at: at(before) }); if (end !== undefined && end - box[axis] - box[s] >= 1) out.push({ axis, from: box[axis] + box[s], to: end, at: at(after) });
    return out;
});
/** Linhas da caixa que batem com as dos vizinhos ou com as linhas de medida. */
export const guidesAt = (box: Rect, others: Rect[], lines: SnapLines | undefined, axis: 'x' | 'y'): Guide[] => {
    const s = SPAN[axis], c = CROSS[axis], cs = SPAN[c], mine = [box[axis], box[axis] + box[s] / 2, box[axis] + box[s]], found = new Map<number, Guide>();
    const add = (at: number, r: Rect) => { const key = Math.round(at), old = found.get(key), from = Math.min(box[c], r[c], old?.from ?? Infinity), to = Math.max(box[c] + box[cs], r[c] + r[cs], old?.to ?? -Infinity); found.set(key, { axis, at, from, to }); };
    others.forEach(r => [r[axis], r[axis] + r[s] / 2, r[axis] + r[s]].forEach(at => { if (mine.some(m => Math.abs(m - at) < 0.3)) add(at, r); }));
    lines?.[axis].forEach(at => { if (mine.some(m => Math.abs(m - at) < 0.3)) add(at, box); });
    return [...found.values()];
};
/** Encaixa a caixa nas bordas e nos centros vizinhos; devolve o ajuste e as guias a mostrar. */
export const snapBox = (box: Rect, others: Rect[], reach: number, lines?: SnapLines): { dx: number; dy: number; guides: Guide[] } => {
    const best = (axis: 'x' | 'y') => { const s = SPAN[axis], mine = box[s] ? [box[axis], box[axis] + box[s] / 2, box[axis] + box[s]] : [box[axis]]; let d = Infinity; [...others.flatMap(r => [r[axis], r[axis] + r[s] / 2, r[axis] + r[s]]), ...(lines?.[axis] || [])].forEach(at => mine.forEach(m => { if (Math.abs(at - m) <= reach && Math.abs(at - m) < Math.abs(d)) d = at - m; })); return Number.isFinite(d) ? d : 0; };
    const dx = best('x'), dy = best('y'), moved = { ...box, x: box.x + dx, y: box.y + dy };
    return { dx, dy, guides: [...guidesAt(moved, others, lines, 'x'), ...guidesAt(moved, others, lines, 'y')] };
};
/** Guias inteligentes: alinhamento e distâncias iguais às que já existem na página. */
export const smartSnap = (box: Rect, items: Rect[], page: Rect[], reach: number, lines?: SnapLines): { dx: number; dy: number; guides: Guide[]; gaps: Gap[] } => {
    const all = [...items, ...page], near = items.filter(r => !(r.x <= box.x + 1 && r.y <= box.y + 1 && r.x + r.w >= box.x + box.w - 1 && r.y + r.h >= box.y + box.h - 1)), known = { x: gapsOf(near, 'x'), y: gapsOf(near, 'y') };
    const best = (axis: 'x' | 'y', at: Rect) => {
        const s = SPAN[axis], aligned = snapBox(at, all, reach, lines)[axis === 'x' ? 'dx' : 'dy'], fits = guidesAt({ ...at, [axis]: at[axis] + aligned }, all, lines, axis).length > 0; let d = fits ? aligned : Infinity;
        const { before, after } = neighbours(at, near, axis, reach), start = before && before[axis] + before[s], end = after?.[axis], room = 0.6, attempt = (target: number) => { const v = target - at[axis]; if (Math.abs(v) <= reach && Math.abs(v) + room < Math.abs(d)) d = v; };
        if (start !== undefined && end !== undefined && end - start > at[s]) attempt((start + end - at[s]) / 2);
        known[axis].forEach(g => { const size = g.to - g.from; if (start !== undefined) attempt(start + size); if (end !== undefined) attempt(end - size - at[s]); });
        return Number.isFinite(d) ? d : 0;
    };
    const dx = best('x', box), moved = { ...box, x: box.x + dx }, dy = best('y', moved); moved.y += dy;
    const own = gapsAround(moved, near), gaps: Gap[] = [];
    own.forEach(g => { const size = g.to - g.from, twins = [...known[g.axis], ...own.filter(o => o !== g && o.axis === g.axis)].filter(o => Math.abs(o.to - o.from - size) < 0.6); gaps.push({ ...g, same: twins.length > 0 }); twins.slice(0, 4).forEach(o => { if (!own.includes(o) && !gaps.some(x => x.axis === o.axis && x.from === o.from && x.at === o.at)) gaps.push({ ...o, same: true }); }); });
    return { dx, dy, gaps, guides: [...guidesAt(moved, all, lines, 'x'), ...guidesAt(moved, all, lines, 'y')] };
};
/**
 * Novo tamanho ao arrastar uma alça. `sx` e `sy` dizem o lado (-1, 0 ou 1). Encaixa em linhas vizinhas e em tamanhos iguais;
 * sem encaixe, fica em medidas inteiras. `keep` mantém a proporção seguindo a diagonal, sem saltos.
 */
export const resizeBox = (from: Rect, sx: number, sy: number, d: Point, o: { keep?: boolean; center?: boolean; min?: number; step?: number; reach?: number; lines?: SnapLines; sizes?: { w: number[]; h: number[] } }): { w: number; h: number; snapped: { x: boolean; y: boolean } } => {
    const k2 = o.center ? 2 : 1, min = o.min ?? 8, step = o.step || 1, whole = (v: number) => Math.round(v / step) * step, cx = from.x + from.w / 2, cy = from.y + from.h / 2;
    let w = sx ? from.w + d.x * sx * k2 : from.w, h = sy ? from.h + d.y * sy * k2 : from.h; const snapped = { x: false, y: false };
    /** Tamanho que leva a borda até a linha mais próxima, ou que iguala o de um vizinho. */
    const pull = (axis: 'x' | 'y', size: number): number | null => {
        if (!o.reach) return null; const side = axis === 'x' ? sx : sy, start = from[axis], long = from[SPAN[axis]], mid = axis === 'x' ? cx : cy, edge = o.center ? mid + (side * size) / 2 : side > 0 ? start + size : start + long - size; let best: number | null = null, far = o.reach;
        const attempt = (value: number, gap: number, bias = 0) => { if (value >= min && Math.abs(gap) + bias < far) { best = value; far = Math.abs(gap) + bias; } };
        (o.lines?.[axis] || []).forEach(at => attempt(o.center ? (at - mid) * side * 2 : side > 0 ? at - start : start + long - at, at - edge)); (o.sizes?.[SPAN[axis]] || []).forEach(v => attempt(v, (v - size) / k2, 0.5));
        return best;
    };
    if (o.keep && sx && sy) {
        const free = Math.max((w * from.w + h * from.h) / (from.w * from.w + from.h * from.h), min / Math.min(from.w, from.h)), px = pull('x', from.w * free), py = pull('y', from.h * free), kx = px !== null ? px / from.w : null, ky = py !== null ? py / from.h : null;
        const useX = kx !== null && (ky === null || Math.abs(kx - free) <= Math.abs(ky - free)), k = useX ? kx! : ky ?? whole(from.w * free) / from.w; snapped.x = useX; snapped.y = !useX && ky !== null;
        return { w: from.w * k, h: from.h * k, snapped };
    }
    if (sx) { const p = pull('x', w); snapped.x = p !== null; w = Math.max(min, p ?? whole(w)); } if (sy) { const p = pull('y', h); snapped.y = p !== null; h = Math.max(min, p ?? whole(h)); }
    return { w, h, snapped };
};
export type AlignTo = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
/** Elementos agrupados contam como um só ao alinhar e espaçar. */
export const unitsOf = (nodes: CanvasNode[], ids: Set<string>): { ids: Set<string>; box: Rect }[] => { const groups = new Map<string, CanvasNode[]>(); nodes.forEach(n => { if (!ids.has(n.id) || n.locked) return; const key = n.g || n.id; groups.set(key, [...(groups.get(key) || []), n]); }); return [...groups.values()].map(list => ({ ids: new Set(list.map(n => n.id)), box: boundsOf(list)! })); };
const shiftUnits = (nodes: CanvasNode[], moves: { ids: Set<string>; dx: number; dy: number }[]) => nodes.map(n => { const m = moves.find(item => item.ids.has(n.id)); return m && (m.dx || m.dy) ? { ...n, x: n.x + m.dx, y: n.y + m.dy } : n; });
export const alignNodes = (nodes: CanvasNode[], ids: Set<string>, to: AlignTo, area: Rect): CanvasNode[] => shiftUnits(nodes, unitsOf(nodes, ids).map(u => ({ ids: u.ids, dx: to === 'left' ? area.x - u.box.x : to === 'center' ? area.x + (area.w - u.box.w) / 2 - u.box.x : to === 'right' ? area.x + area.w - u.box.w - u.box.x : 0, dy: to === 'top' ? area.y - u.box.y : to === 'middle' ? area.y + (area.h - u.box.h) / 2 - u.box.y : to === 'bottom' ? area.y + area.h - u.box.h - u.box.y : 0 })));
/** Mesma distância entre todos. Sem valor, divide o espaço que já ocupam. */
export const distribute = (nodes: CanvasNode[], ids: Set<string>, axis: 'x' | 'y', gap?: number): CanvasNode[] => {
    const size = SPAN[axis], list = unitsOf(nodes, ids).sort((a, b) => a.box[axis] - b.box[axis]);
    if (list.length < (gap === undefined ? 3 : 2)) return nodes;
    const first = list[0].box, end = Math.max(...list.map(u => u.box[axis] + u.box[size])), by = gap ?? (end - first[axis] - list.reduce((sum, u) => sum + u.box[size], 0)) / (list.length - 1); let cursor = first[axis];
    return shiftUnits(nodes, list.map(u => { const d = cursor - u.box[axis]; cursor += u.box[size] + by; return { ids: u.ids, dx: axis === 'x' ? d : 0, dy: axis === 'y' ? d : 0 }; }));
};
/** Arruma a seleção numa linha, coluna ou grade, com espaços iguais. */
export const tidy = (nodes: CanvasNode[], ids: Set<string>): CanvasNode[] => {
    const units = unitsOf(nodes, ids), rows: (typeof units)[] = []; if (units.length < 2) return nodes;
    [...units].sort((a, b) => a.box.y + a.box.h / 2 - b.box.y - b.box.h / 2).forEach(u => { const row = rows.find(r => Math.abs(r[0].box.y + r[0].box.h / 2 - u.box.y - u.box.h / 2) < Math.max(r[0].box.h, u.box.h) / 2); if (row) row.push(u); else rows.push([u]); });
    rows.forEach(r => r.sort((a, b) => a.box.x - b.box.x));
    const cols = Math.max(...rows.map(r => r.length)), all = boundsOf(units.map(u => u.box))!, wide = Array.from({ length: cols }, (_, c) => Math.max(...rows.map(r => r[c]?.box.w || 0))), tall = rows.map(r => Math.max(...r.map(u => u.box.h)));
    const free = (total: number, list: number[]) => (list.length > 1 ? (total - list.reduce((a, b) => a + b, 0)) / (list.length - 1) : 0), gx = free(all.w, wide), gy = free(all.h, tall), fallback = Math.max(12, Math.min(...[gx, gy].filter(v => v > 0), 24)), sx = gx > 0 ? gx : fallback, sy = gy > 0 ? gy : fallback; let y = all.y;
    return shiftUnits(nodes, rows.flatMap((r, i) => { let x = all.x; const out = r.map((u, c) => { const move = { ids: u.ids, dx: (cols === 1 ? all.x + (all.w - u.box.w) / 2 : x + (wide[c] - u.box.w) / 2) - u.box.x, dy: y + (tall[i] - u.box.h) / 2 - u.box.y }; x += wide[c] + sx; return move; }); y += tall[i] + sy; return out; }));
};
export const reorder = (nodes: CanvasNode[], ids: Set<string>, where: 'front' | 'back' | 'up' | 'down'): CanvasNode[] => {
    const frames = framesOf(nodes), rest = nodes.filter(n => n.kind !== 'frame'), moving = rest.filter(n => ids.has(n.id)), still = rest.filter(n => !ids.has(n.id));
    if (!moving.length) return nodes;
    if (where === 'front') return [...frames, ...still, ...moving];
    if (where === 'back') return [...frames, ...moving, ...still];
    // Um passo é passar pelo próximo elemento que se sobrepõe; sem nenhum, não muda nada.
    const at = where === 'up' ? rest.lastIndexOf(moving[moving.length - 1]) : rest.indexOf(moving[0]);
    const side = where === 'up' ? rest.slice(at + 1) : rest.slice(0, at).reverse(), next = side.find(n => !ids.has(n.id) && moving.some(m => overlaps(m, n)));
    if (!next) return nodes;
    const index = still.indexOf(next) + (where === 'up' ? 1 : 0);
    return [...frames, ...still.slice(0, index), ...moving, ...still.slice(index)];
};

// ---------------------------------------------------------------- câmera da apresentação

/** Trajeto entre dois enquadramentos: afasta, percorre e aproxima (van Wijk e Nuij, 2003). */
export const flight = (from: Rect, to: Rect) => {
    const rho2 = 1.5625, rho = 1.25, [ux, uy, w0] = [from.x + from.w / 2, from.y + from.h / 2, from.w], w1 = to.w;
    const dx = to.x + to.w / 2 - ux, dy = to.y + to.h / 2 - uy, d2 = dx * dx + dy * dy;
    const at = (cx: number, cy: number, w: number, t: number): Rect => { const h = w * ((from.h / from.w) * (1 - t) + (to.h / to.w) * t); return { x: cx - w / 2, y: cy - h / 2, w, h }; };
    if (d2 < 1e-6) return (t: number) => at(ux + dx * t, uy + dy * t, w0 * (w1 / w0) ** t, t);
    const d1 = Math.sqrt(d2), b0 = (w1 * w1 - w0 * w0 + rho2 * rho2 * d2) / (2 * w0 * rho2 * d1), b1 = (w1 * w1 - w0 * w0 - rho2 * rho2 * d2) / (2 * w1 * rho2 * d1);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1), S = (r1 - r0) / rho;
    return (t: number) => {
        if (t >= 1) return { ...to };
        const s = t * S, c = Math.cosh(r0), u = (w0 / (rho2 * d1)) * (c * Math.tanh(rho * s + r0) - Math.sinh(r0));
        return at(ux + u * dx, uy + u * dy, (w0 * c) / Math.cosh(rho * s + r0), t);
    };
};
export const straightTo = (from: Rect, to: Rect) => (t: number): Rect => { const m = (a: number, b: number) => a + (b - a) * t; return { x: m(from.x, to.x), y: m(from.y, to.y), w: m(from.w, to.w), h: m(from.h, to.h) }; };
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Lugar livre no slide para algo novo, no maior tamanho que couber. */
export const freeSpot = (items: Rect[], page: Rect, want: { w: number; h: number }, least: { w: number; h: number }, margin = 36): Rect | null => {
    const step = 16, solid = items.filter(r => r.w * r.h < page.w * page.h * 0.8);
    for (const k of [1, 0.85, 0.7, 0.55, 0.45]) { const w = want.w * k, h = want.h * k; if (w < least.w || h < least.h) break; let best: { r: Rect; d: number } | null = null; for (let y = page.y + margin; y + h <= page.y + page.h - margin; y += step) for (let x = page.x + margin; x + w <= page.x + page.w - margin; x += step) { const r = { x, y, w, h }; if (solid.some(o => overlaps(r, o, 14))) continue; const d = Math.hypot(x + w / 2 - page.x - page.w / 2, y + h / 2 - page.y - page.h / 2); if (!best || d < best.d) best = { r, d }; } if (best) return best.r; }
    return null;
};
/** Texto que cresceu empurra os textos logo abaixo, se ainda couberem no slide. */
export const makeRoom = (nodes: CanvasNode[], before: CanvasNode): CanvasNode[] => {
    const now = nodes.find(n => n.id === before.id), frame = now && frameAt(nodes, before);
    if (!now || !frame || now.kind !== 'text' || now.rot) return nodes;
    const bottom = before.y + before.h, by = now.y + now.h - bottom;
    if (by < 2) return nodes;
    const below = contentOf(nodes, frame).filter(n => n.kind === 'text' && n.id !== now.id && !n.rot && !n.locked && n.y >= bottom - 6 && n.x < now.x + now.w && n.x + n.w > now.x);
    if (!below.some(n => n.y < now.y + now.h) || below.some(n => n.y + n.h + by > frame.y + frame.h)) return nodes;
    const ids = new Set(below.map(n => n.id));
    return nodes.map(n => (ids.has(n.id) ? { ...n, y: n.y + by } : n));
};
