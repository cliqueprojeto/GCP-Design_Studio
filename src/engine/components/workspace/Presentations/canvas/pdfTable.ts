/** Células desenhadas em um PDF → tabela editável, com as cores, os espaços, as mesclas e as letras do original. */
import { tableLayout } from './draw';
import { asRect, boxOf, meet, type Box, type PathPiece, type Piece, type Seg } from './pdfRead';
import { MAX_COLS, MAX_ROWS } from './table';
import type { FontOf, Row } from './pdfText';
import type { CanvasNode, CellLook, NodeTable } from './types';

const n2 = (v: number) => Math.round(v * 100) / 100;
const wide = (b: Box) => b.x2 - b.x1, tall = (b: Box) => b.y2 - b.y1, near = (a: number, b: number, tol = 2) => Math.abs(a - b) <= tol;
const over = (a: Box, b: Box, tol = 1.5) => Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) > tol && Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1) > tol;
/** Maior distância entre duas células vizinhas da mesma tabela. */
const FAR = 28, MANY = 24;

/** Retângulos da mesma cor costumam vir em um traçado só: cada um volta a ser uma forma. Desenhos feitos de quadradinhos continuam inteiros. */
export const splitRects = (pieces: Piece[]): Piece[] => pieces.flatMap((p): Piece[] => {
    if (p.kind !== 'path' || p.cuts.length || !p.fill || typeof p.fill !== 'string' || p.segs.some(s => s[0] === 'C')) return [p];
    const starts = p.segs.filter(s => s[0] === 'M').length; if (starts < 2 || starts > MANY * 4) return [p];
    const parts: Seg[][] = []; for (const s of p.segs) { if (s[0] === 'M') parts.push([]); parts[parts.length - 1]?.push(s); }
    const solid = parts.filter(part => part.length > 2), boxes = solid.map(part => asRect(part)); if (solid.length < 2 || solid.length > MANY || boxes.some(b => !b || wide(b) < 24 || tall(b) < 10)) return [p];
    if (boxes.some((a, i) => boxes.slice(i + 1).some(b => over(a!, b!, 0.5)))) return [p];
    return solid.map(segs => ({ ...p, segs, box: boxOf(segs) }));
});

interface Cell { box: Box; piece: PathPiece }
/** Posições iguais, com uma folga pequena, viram uma só. */
const marks = (list: number[]) => { const out: number[][] = []; [...list].sort((a, b) => a - b).forEach(v => { const last = out[out.length - 1]; if (last && v - last[0] <= 2) last.push(v); else out.push([v]); }); return out.map(g => g.reduce((a, b) => a + b, 0) / g.length); };
/** Começo e fim de cada coluna (ou linha); null quando as células não formam uma grade. */
const tracks = (from: number[], to: number[]) => { const a = marks(from), b = marks(to); return a.length === b.length && a.every((v, i) => b[i] > v + 6 && (i + 1 === a.length || (a[i + 1] >= b[i] - 2 && a[i + 1] - b[i] <= FAR))) ? a.map((v, i) => [v, b[i]] as const) : null; };
const neighbors = (a: Box, b: Box) => (near(a.y1, b.y1) && near(a.y2, b.y2) && Math.max(a.x1 - b.x2, b.x1 - a.x2) >= -2 && Math.max(a.x1 - b.x2, b.x1 - a.x2) <= FAR) || (near(a.x1, b.x1) && near(a.x2, b.x2) && Math.max(a.y1 - b.y2, b.y1 - a.y2) >= -2 && Math.max(a.y1 - b.y2, b.y1 - a.y2) <= FAR);

export interface FoundTable { node: Omit<CanvasNode, 'id'>; op: number; pieces: Set<Piece>; rows: Set<Row>; box: Box }
/** Tabelas da página. Qualquer coisa que a tabela não consiga mostrar igual faz as células continuarem como formas soltas. */
export const findTables = (pieces: Piece[], rows: Row[], page: Box, fontOf: FontOf): FoundTable[] => {
    const cells: Cell[] = []; pieces.forEach(p => { if (p.kind !== 'path' || p.cuts.length || p.stroke || typeof p.fill !== 'string') return; const own = asRect(p.segs), box = own && meet(own, p.clip); if (box && wide(box) >= 16 && tall(box) >= 10 && wide(box) * tall(box) < wide(page) * tall(page) * 0.5) cells.push({ box, piece: p }); });
    const groups: Cell[][] = [], left = new Set(cells);
    for (const first of cells) {
        if (!left.delete(first)) continue; const group = [first]; for (let i = 0; i < group.length; i++) for (const other of left) if (neighbors(group[i].box, other.box)) { left.delete(other); group.push(other); }
        if (group.length >= 3) groups.push(group);
    }
    return groups.flatMap(group => { const found = tableOf(group, cells, pieces, rows, fontOf); return found ? [found] : []; }).filter((t, i, all) => !all.slice(0, i).some(other => over(other.box, t.box)));
};
const bounds = (list: Box[]): Box => ({ x1: Math.min(...list.map(b => b.x1)), y1: Math.min(...list.map(b => b.y1)), x2: Math.max(...list.map(b => b.x2)), y2: Math.max(...list.map(b => b.y2)) });
const tableOf = (group: Cell[], all: Cell[], pieces: Piece[], rows: Row[], fontOf: FontOf): FoundTable | null => {
    // Células mescladas não têm o tamanho das vizinhas: entram quando encostam na grade sem cobrir ninguém.
    const list = [...group], reach = (b: Box): Box => ({ x1: b.x1 - FAR, y1: b.y1 - FAR, x2: b.x2 + FAR, y2: b.y2 + FAR });
    for (let grew = true; grew;) { grew = false; const area = bounds(list.map(c => c.box)); for (const other of all) { if (list.includes(other) || !over(reach(area), other.box) || list.some(c => over(c.box, other.box))) continue; const next = [...list, other].map(c => c.box); if (tracks(next.map(b => b.x1), next.map(b => b.x2)) && tracks(next.map(b => b.y1), next.map(b => b.y2))) { list.push(other); grew = true; } } }
    if (list.some((a, i) => list.slice(i + 1).some(b => over(a.box, b.box)))) return null;
    const cols = tracks(list.map(c => c.box.x1), list.map(c => c.box.x2)), lines = tracks(list.map(c => c.box.y1), list.map(c => c.box.y2)); if (!cols || !lines || cols.length < 2 || lines.length < 2 || cols.length > MAX_COLS || lines.length > MAX_ROWS) return null;
    const gaps = [...cols.slice(1).map((v, i) => v[0] - cols[i][1]), ...lines.slice(1).map((v, i) => v[0] - lines[i][1])].map(v => Math.max(0, v)), gap = gaps.reduce((a, b) => a + b, 0) / gaps.length; if (gaps.some(v => !near(v, gap, Math.max(1.5, gap * 0.25)))) return null;
    const box: Box = { x1: cols[0][0], y1: lines[0][0], x2: cols[cols.length - 1][1], y2: lines[lines.length - 1][1] }, taken = new Map<string, number>(), look: Record<string, CellLook> = {}, merges: NonNullable<NodeTable['merges']> = [], grid = lines.map(() => cols.map(() => ''));
    list.forEach(({ box: b, piece }, i) => {
        const c = cols.findIndex(v => near(v[0], b.x1, 3)), r = lines.findIndex(v => near(v[0], b.y1, 3)), cs = cols.findIndex(v => near(v[1], b.x2, 3)) - c + 1, rs = lines.findIndex(v => near(v[1], b.y2, 3)) - r + 1;
        for (let y = r; y < r + rs; y++) for (let x = c; x < c + cs; x++) taken.set(`${y}:${x}`, i); if (cs * rs > 1) merges.push({ r, c, rs, cs });
        look[`${r}:${c}`] = { bg: piece.fill as string, ...(piece.fa < 0.995 ? { bgAlpha: n2(piece.fa) } : {}) };
    });
    if (taken.size < cols.length * lines.length * 0.5) return null;
    // Nada além de texto e de fios nas divisórias pode estar por cima.
    const start = Math.min(...list.map(c => c.piece.op)), used = new Set<Piece>(list.map(c => c.piece)); let line: string | undefined;
    for (const p of pieces) {
        if (used.has(p) || p.op < start) continue; const b = meet(p.box, p.clip); if (!over(b, box, 0.2) && !(Math.min(wide(b), tall(b)) <= 3 && over({ x1: b.x1 - 2, y1: b.y1 - 2, x2: b.x2 + 2, y2: b.y2 + 2 }, box, 0.2))) continue;
        const color = p.kind === 'path' ? p.stroke || p.fill : null, flat = tall(b) <= 3 && wide(b) > 8, upright = wide(b) <= 3 && tall(b) > 8, edge = (v: number, tr: readonly (readonly [number, number])[]) => tr.some(([a, z]) => near(v, a, 2.5) || near(v, z, 2.5));
        if (gap > 1.5 || typeof color !== 'string' || !(flat ? edge((b.y1 + b.y2) / 2, lines) : upright && edge((b.x1 + b.x2) / 2, cols))) return null; line = color; used.add(p);
    }
    const inside = rows.filter(row => over({ x1: row.x, y1: row.y - row.size * 0.7, x2: row.right, y2: row.y + row.size * 0.1 }, box, 0.5)), texts = new Map<string, Row[]>();
    for (const row of inside) {
        if (Math.abs(row.angle) > 0.01 || row.mark || row.hollow || row.alpha < 0.99) return null; const cy = row.y - row.size * 0.35, cx = (row.x + row.right) / 2, c0 = cols.findIndex(v => cx >= v[0] - 2 && cx <= v[1] + 2), r0 = lines.findIndex(v => cy >= v[0] - 2 && cy <= v[1] + 2); if (c0 < 0 || r0 < 0) return null;
        const m = merges.find(k => r0 >= k.r && r0 < k.r + k.rs && c0 >= k.c && c0 < k.c + k.cs), r = m?.r ?? r0, c = m?.c ?? c0, x1 = cols[c][0], x2 = cols[c + (m?.cs || 1) - 1][1]; if (row.x < x1 - 2 || row.right > x2 + 2) return null;
        texts.set(`${r}:${c}`, [...(texts.get(`${r}:${c}`) || []), row]);
    }
    if (texts.size < Math.max(2, list.length * 0.5)) return null;
    const weight = new Map<string, number>(), sizes = new Map<number, number>(), hard = new Map<string, string>(), fits: { key: string; r: number; c: number; count: number }[] = [];
    for (const [key, own] of texts) {
        const [r, c] = key.split(':').map(Number), m = merges.find(k => k.r === r && k.c === c), area: Box = { x1: cols[c][0], x2: cols[c + (m?.cs || 1) - 1][1], y1: lines[r][0], y2: lines[r + (m?.rs || 1) - 1][1] };
        own.sort((a, b) => a.y - b.y); const looks = own.flatMap(row => row.words.flatMap(word => word.looks.map(l => l.look))), share = new Map<string, number>(); own.forEach(row => row.words.forEach(word => word.looks.forEach(l => share.set(l.look.font, (share.get(l.look.font) || 0) + l.t.length))));
        // Um sinal que a fonte não tem (º, ª, €) vem de outra: vale a fonte da maior parte do texto.
        const letters = [...share.values()].reduce((a, b) => a + b, 0), main = [...share].sort((a, b) => b[1] - a[1])[0], first = looks.find(l => l.font === main[0])!; if (own.length > 8 || main[1] < letters * 0.75 || looks.some(l => l.color !== first.color || Math.abs(l.size - first.size) > 0.5 || l.u || l.s)) return null;
        const size = first.size, top = own[0].y - size * 0.72, bottom = own[own.length - 1].y; if (Math.abs((top + bottom) / 2 - (area.y1 + area.y2) / 2) > Math.max(4, size * 0.45) || own.some((row, i) => i > 0 && (row.y - own[i - 1].y < size * 0.8 || row.y - own[i - 1].y > size * 1.8))) return null;
        const L = Math.min(...own.map(v => v.x)) - area.x1, R = area.x2 - Math.max(...own.map(v => v.right)), mid = own.every(v => near((v.x + v.right) / 2, (area.x1 + area.x2) / 2, Math.max(3, size * 0.2))), flush = own.every(v => near(v.x, own[0].x, size * 0.2)), align = mid ? 'center' as const : flush && L <= R ? 'left' as const : 'right' as const, face = fontOf(first.font);
        const said = own.map(row => row.words.map(w => w.text).join(' ')); hard.set(key, said.join('\n')); grid[r][c] = said.reduce((text, now, i) => { if (!i) return now; const next = own[i].words[0], room = wide(area) - Math.min(L, R) * 2 - (own[i - 1].right - own[i - 1].x); return `${text}${room < next.right - next.x + size * 0.3 ? ' ' : '\n'}${now}`; }, '');
        look[key] = { ...look[key], color: first.color, align, bold: face.bold, ...(face.italic ? { italic: true } : {}), size: n2(size), font: face.family }; weight.set(face.family, (weight.get(face.family) || 0) + said.join('').length); sizes.set(n2(size), (sizes.get(n2(size)) || 0) + 1); fits.push({ key, r, c, count: own.length });
    }
    const font = [...weight].sort((a, b) => b[1] - a[1])[0][0], fontSize = [...sizes].sort((a, b) => b[1] - a[1])[0][0]; Object.values(look).forEach(cell => { if (cell.font === font) delete cell.font; });
    const grow = (tr: readonly (readonly [number, number])[]) => tr.map(([a, b], i) => n2(b - a + (i ? gap / 2 : 0) + (i < tr.length - 1 ? gap / 2 : 0))), ink = look[fits[0].key].color!, place = { x: n2(box.x1), y: n2(box.y1), w: n2(wide(box)), h: n2(tall(box)) };
    const node: Omit<CanvasNode, 'id'> = { kind: 'table', ...place, color: list[0].piece.fill as string, textColor: ink, font, fontSize, table: { columns: grid[0], rows: grid.slice(1), noHead: true, right: [], widths: grow(cols), heights: grow(lines), cells: look, gap: gap > 0.6 ? n2(gap) : 0, ...(merges.length ? { merges } : {}), look: line ? 'grid' : 'clean', ...(line ? { line } : {}) } };
    // O texto precisa ocupar as mesmas linhas: as letras apertam um pouco ou a tabela fica como estava.
    for (const { key, r, c, count } of fits) { let ok = false; for (const k of [1, 0.98, 0.96, 0.93, 0.9]) { const size = look[key].size!; look[key].size = n2(size * k); const cell = tableLayout({ ...node, id: 't' } as CanvasNode).cells.find(v => v.r === r && v.c === c); if (cell && cell.lines.length === count && !cell.lines.some(text => text.endsWith('…') && !grid[r][c].includes('…'))) { ok = true; break; } look[key].size = size; if (cell && cell.lines.length < count) grid[r][c] = hard.get(key)!; } if (!ok) return null; }
    return { node, op: Math.max(...list.map(c => c.piece.op), ...inside.map(row => row.op)), pieces: used, rows: new Set(inside), box };
};
