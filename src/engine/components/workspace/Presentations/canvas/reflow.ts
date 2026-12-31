/**
 * Adapta uma página deitada para uma mais em pé (cartaz, story, A4): o que estava lado a lado passa para linhas,
 * cartões viram grade, a imagem lateral vira faixa no topo e a letra cresce. Nada é removido nem reescrito.
 */
import { textHeight } from './draw';
import type { Rect } from './geometry';
import type { CanvasNode } from './types';

type Scale = (n: CanvasNode, k: number) => CanvasNode;
interface Leaf { items: CanvasNode[]; box: Rect }
interface Line { leaves: Leaf[]; gap: number; /** Distância entre as colunas. */ space: number }
const boxOf = (items: CanvasNode[]): Rect => { const x = Math.min(...items.map(n => n.x)), y = Math.min(...items.map(n => n.y)); return { x, y, w: Math.max(...items.map(n => n.x + n.w)) - x, h: Math.max(...items.map(n => n.y + n.h)) - y }; };
const plain = (n: CanvasNode) => ['shape', 'image', 'mosaic'].includes(n.kind) && !n.text;
const height = textHeight;
/** Caixas de texto costumam ser maiores que o texto: o corte considera só a altura escrita. */
const written = (n: CanvasNode): CanvasNode => { if (n.kind !== 'text' || n.rot) return n; const h = Math.min(n.h, height(n)), free = n.h - h; return { ...n, h, y: n.y + (n.valign === 'middle' ? free / 2 : n.valign === 'bottom' ? free : 0) }; };
/** Separa os elementos onde há um vão inteiro, em altura (`y`) ou largura (`x`). */
const cut = (items: CanvasNode[], axis: 'x' | 'y', slack: number): CanvasNode[][] => {
    const size = axis === 'x' ? 'w' : 'h', groups: CanvasNode[][] = []; let end = -Infinity;
    [...items].sort((a, b) => a[axis] - b[axis]).forEach(n => { if (!groups.length || n[axis] > end - slack) groups.push([n]); else groups[groups.length - 1].push(n); end = Math.max(end, n[axis] + n[size]); });
    return groups;
};
/** Ícone com o texto ao lado, traço com o número: continuam juntos. */
const joined = (columns: CanvasNode[][], min: number) => { const out: CanvasNode[][] = []; let held: CanvasNode[] = []; columns.forEach(list => { held = [...held, ...list]; if (boxOf(list).w >= min) { out.push(held); held = []; } }); if (held.length) { if (out.length) out[out.length - 1] = [...out[out.length - 1], ...held]; else out.push(held); } return out; };
const covers = (outer: CanvasNode, n: CanvasNode) => { const cx = n.x + n.w / 2, cy = n.y + n.h / 2; return cx > outer.x && cx < outer.x + outer.w && cy > outer.y && cy < outer.y + outer.h; };
/** Fio que liga as etapas de uma linha do tempo. */
const thread = (n: CanvasNode, page: Rect) => plain(n) && n.h < page.h * 0.02 && n.w > page.w * 0.45;
/** Faixas seguidas com as mesmas colunas (foto, nome, função) são um conjunto só: cada coluna anda inteira. */
const paired = (bands: CanvasNode[][], page: Rect): CanvasNode[][] => {
    const out: CanvasNode[][] = []; let last: Rect[] = [];
    bands.forEach(list => {
        const columns = cut(list.filter(n => !thread(n, page)), 'x', 1).map(boxOf), same = columns.length > 2 && columns.length === last.length && columns.every((b, i) => { const a = last[i], shared = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x); return shared > Math.min(a.w, b.w) * 0.5; });
        if (same) out[out.length - 1] = [...out[out.length - 1], ...list]; else out.push(list);
        last = same ? last.map((a, i) => { const b = columns[i], x = Math.min(a.x, b.x); return { ...a, x, w: Math.max(a.x + a.w, b.x + b.w) - x }; }) : columns;
    });
    return out;
};
/** Linha do tempo deitada vira vertical: o fio desce pela esquerda e cada etapa fica ao lado do seu ponto. */
const upright = (items: CanvasNode[], page: Rect): CanvasNode[] | null => {
    const wire = items.find(n => thread(n, page)); if (!wire) return null;
    const columns = cut(items.filter(n => n !== wire), 'x', 1), dots = columns.map(list => list.find(n => plain(n) || n.kind === 'icon' || (n.kind === 'shape' && n.w < page.w * 0.08))); if (columns.length < 3 || dots.some(dot => !dot || dot.w > page.w * 0.1)) return null;
    const start = boxOf(items), side = Math.max(...dots.map(dot => dot!.w)), left = start.x + side * 1.6; let y = start.y; const out: CanvasNode[] = [], centers: number[] = [];
    columns.forEach((list, i) => {
        const dot = dots[i]!, near = list.filter(n => covers(dot, n) || n === dot), others = list.filter(n => !near.includes(n)); near.forEach(n => out.push({ ...n, x: start.x + (side - dot.w) / 2 + n.x - dot.x, y: y + n.y - dot.y })); centers.push(y + dot.h / 2); let high = dot.h;
        if (others.length) { const b = boxOf(others); others.forEach(n => out.push({ ...n, x: left + n.x - b.x, y: y + n.y - b.y, align: n.kind === 'text' ? 'left' : n.align })); high = Math.max(high, b.h); } y += high + page.h * 0.04;
    });
    return [{ ...wire, x: start.x + side / 2 - wire.h / 2, y: centers[0], w: wire.h, h: centers[centers.length - 1] - centers[0] }, ...out];
};
const linesOf = (items: CanvasNode[], page: Rect, depth = 0): Line[] => {
    const leaf = (list: CanvasNode[]): Leaf => ({ items: list, box: boxOf(list) }), whole = (): Line[] => [{ leaves: [leaf(items)], gap: 0, space: 0 }];
    if (items.length < 2 || depth > 5) return whole();
    const columns = joined(cut(items, 'x', 1), page.w * 0.12), bands = paired(cut(items, 'y', 1), page);
    if (bands.length === 1 && items.some(n => thread(n, page))) { const list = upright(items, page) || items; return [{ leaves: [leaf(list)], gap: 0, space: 0 }]; }
    // Colunas que ocupam a página inteira vêm antes das faixas; senão um lado se mistura com o outro.
    if (columns.length > 1 && (bands.length === 1 || columns.some(list => boxOf(list).h > page.h * 0.55))) {
        const boxes = columns.map(boxOf), total = boxOf(items);
        if (total.w < page.w * 0.42) return whole();
        const tidy = columns.length > 2 && boxes.every(b => Math.abs(b.w - boxes[0].w) < boxes[0].w * 0.25);
        if (tidy) return [{ leaves: columns.map(leaf), gap: 0, space: Math.min(...boxes.slice(1).map((b, i) => b.x - boxes[i].x - boxes[i].w)) }];
        return columns.flatMap((list, i) => linesOf(list, page, depth + 1).map((line, j) => (i && !j ? { ...line, gap: page.h * 0.045 } : line)));
    }
    if (bands.length > 1) return bands.flatMap((list, i) => linesOf(list, page, depth + 1).map((line, j) => (j || !i ? line : { ...line, gap: boxOf(list).y - Math.max(...bands[i - 1].map(n => n.y + n.h)) })));
    return whole();
};
const words = (n: CanvasNode) => Math.max(1, ...(n.text || '').split(/\s+/).map(word => word.length));
/** Conteúdo em pé, ou `null` quando a página fica melhor só na proporção. */
export const reflow = (frame: CanvasNode, all: CanvasNode[], to: Rect, scale: Scale): CanvasNode[] | null => {
    if ((to.w / to.h) / (frame.w / frame.h) > 0.72 || !all.length || all.some(n => n.kind === 'draw' || n.kind === 'button')) return null;
    const k = Math.min(to.w / frame.w, to.h / frame.h), out = new Map<string, CanvasNode>(), items = all.map(n => ({ ...written(n), x: written(n).x - frame.x, y: written(n).y - frame.y })), page: Rect = { x: 0, y: 0, w: frame.w, h: frame.h };
    const put = (n: CanvasNode, x: number, y: number) => out.set(n.id, { ...n, x: Math.round((to.x + x) * 100) / 100, y: Math.round((to.y + y) * 100) / 100 });
    let rest = items, top = 0, bottom = to.h;
    const take = (n: CanvasNode) => { rest = rest.filter(item => item.id !== n.id); };
    const wide = (n: CanvasNode) => n.x <= frame.w * 0.02 && n.x + n.w >= frame.w * 0.98, tall = (n: CanvasNode) => n.y <= frame.h * 0.02 && n.y + n.h >= frame.h * 0.98;
    // Fundos: continuam de borda a borda.
    for (const n of items) if (plain(n) && !n.rot && wide(n) && tall(n)) { put({ ...scale(n, k), w: to.w, h: to.h }, 0, 0); take(n); }
    // Enfeites que saem da página ficam no canto em que estavam.
    for (const n of rest) if (plain(n) && !tall(n) && !wide(n) && (n.x < -2 || n.y < -2 || n.x + n.w > frame.w + 2 || n.y + n.h > frame.h + 2)) { const s = Math.min(k * 1.4, to.w / frame.w * 1.4), next = scale(n, s), right = n.x + n.w / 2 > frame.w / 2, low = n.y + n.h / 2 > frame.h / 2; put(next, right ? to.w - (frame.w - n.x) * s : n.x * s, low ? to.h - (frame.h - n.y) * s : n.y * s); take(n); }
    // Tarja de lado a lado, no alto ou no pé.
    for (const n of rest) if (plain(n) && !n.rot && wide(n) && !tall(n) && (n.y <= 2 || n.y + n.h >= frame.h - 2) && n.h < frame.h * 0.4) {
        const over = rest.filter(item => item.id !== n.id && covers(n, item)), s = to.w / frame.w, low = n.y > 2, h = Math.max(n.h * s, over.length ? n.h * s : 0), at = low ? to.h - h : 0;
        put({ ...scale(n, s), w: to.w, h }, 0, at); over.forEach(item => { put(scale(item, s), item.x * s, at + (item.y - n.y) * s); take(item); }); take(n); if (low) bottom = at; else top = h;
    }
    // Imagem ou painel que ocupava um lado inteiro vira faixa no topo, com o que estava sobre ele.
    const side = rest.find(n => plain(n) && !n.rot && tall(n) && !wide(n) && n.w > frame.w * 0.12 && n.w < frame.w * 0.75);
    if (side) {
        const h = to.h * (to.h / to.w > 1.2 ? 0.36 : 0.4), edge = side.x <= 2 ? side.x + side.w : side.x, over = rest.filter(item => item.id !== side.id && (covers(side, item) || (item.kind !== 'text' && item.x < edge - item.w * 0.15 && item.x + item.w > edge + item.w * 0.15))); put({ ...scale(side, k), w: to.w, h }, 0, top); take(side);
        if (over.length) { const b = boxOf(over), s = Math.min((h * 0.78) / b.h, (to.w * 0.8) / b.w, k * 2); over.forEach(item => { put(scale(item, s), to.w / 2 + (item.x - b.x - b.w / 2) * s, top + h / 2 + (item.y - b.y - b.h / 2) * s); take(item); }); }
        top += h;
    }
    if (!rest.length) return [...out.values()];
    const lines = linesOf(rest, page), margin = to.w * 0.075, room = to.w - margin * 2, tallness = bottom - top - Math.min(to.w, to.h) * 0.15, area = boxOf(rest); if (tallness <= 0) return null;
    const middle = (leaf: Leaf) => Math.abs(leaf.box.x + leaf.box.w / 2 - frame.w / 2) < frame.w * 0.03 && leaf.items.every(n => n.kind !== 'text' || n.align === 'center');
    const place = (s: number, picks: number[], write: boolean) => {
        let y = 0; const rows: (() => void)[] = [], base = { y: 0 };
        for (const [i, line] of lines.entries()) {
            const across = picks[i], gap = Math.min(line.space * s, room * 0.05), cell = (room - gap * (across - 1)) / across; if (i) y += Math.min(line.gap, frame.h * 0.09) * s;
            for (let r = 0; r < line.leaves.length; r += across) {
                let high = 0; const part = line.leaves.slice(r, r + across);
                for (const [c, leaf] of part.entries()) {
                    const only = leaf.items.length === 1 ? leaf.items[0] : null, left = margin + (part.length < across ? (room - part.length * (cell + gap) + gap) / 2 : 0) + c * (cell + gap), at = y;
                    if (only?.kind === 'text' && !only.rot && !only.back) {
                        const next = scale(only, s); if ((next.fontSize || 22) * words(only) * 0.6 > cell) return null;
                        next.w = line.leaves.length > 1 || only.align === 'center' || only.align === 'right' ? cell : Math.min(cell, Math.max(next.w, cell)); next.h = height(next); high = Math.max(high, next.h); rows.push(() => put(next, left, base.y + at));
                    } else {
                        // Quadros, tabelas e gráficos de página inteira encolhem até a largura; o resto obedece à escala.
                        const fit = Math.min(s, cell / leaf.box.w), alone = line.leaves.length === 1, grow = alone && leaf.box.w > frame.w * 0.4 ? cell / leaf.box.w : fit; if (fit < k * 0.98 && !alone) return null; const f = Math.min(grow, s * 1.15), w = leaf.box.w * f, x = middle(leaf) || (!alone && w < cell * 0.98) ? left + (cell - w) / 2 : left;
                        high = Math.max(high, leaf.box.h * f); rows.push(() => leaf.items.forEach(n => put(scale(n, f), x + (n.x - leaf.box.x) * f, base.y + at + (n.y - leaf.box.y) * f)));
                    }
                }
                y += high + (r + across < line.leaves.length ? gap : 0);
            }
        }
        if (y > tallness) return null;
        if (write) { const free = bottom - top - y, first = side ? 0.42 : (area.y + area.h / 2) / frame.h > 0.58 ? 0.6 : 0.46; base.y = top + free * first; rows.forEach(run => run()); }
        return y;
    };
    // Uma, duas ou todas as colunas: fica a combinação que deixa a letra maior.
    const options = lines.map(line => { const n = line.leaves.length; return [...new Set(n === 1 ? [1] : n === 3 ? [2, 3, 1] : n % 2 ? [n, 1] : [2, n, 1])]; });
    let combos: number[][] = [[]]; for (const list of options) combos = combos.flatMap(c => list.map(v => [...c, v])).slice(0, 81);
    for (let s = k * 2.1; s > k * 1.1; s *= 0.95) for (const picks of combos) if (place(s, picks, false) !== null) { place(s, picks, true); return all.map(n => ({ ...out.get(n.id)! })); }
    return null;
};
