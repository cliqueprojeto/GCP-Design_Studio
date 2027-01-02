/** Letras soltas de um PDF → linhas → caixas de texto com parágrafos, alinhamento, listas e trechos formatados. */
import { layoutText } from './draw';
import { uid, type CanvasNode, type Para, type Run } from './types';
import type { Box, Glyph, PathPiece } from './pdfRead';
import type { FontChoice } from './pdfFonts';

const n2 = (v: number) => Math.round(v * 100) / 100;
interface Look { font: string; color: string; size: number; u?: boolean; s?: boolean }
interface Word { text: string; x: number; right: number; looks: { t: string; look: Look }[] }
export interface Row { words: Word[]; x: number; right: number; y: number; size: number; angle: number; op: number; alpha: number; hollow: boolean; mark?: string; /** Texto sem o marcador da lista. */ tx: number; clip: Box }
const BULLET = /^[•◦▪▫–●○■□‣✓✔➤►\uf0b7\uf0a7\uf0fc\uf0d8\uf0a8]$/;
const PRIVATE: Record<string, string> = { '\uf0b7': '•', '\uf0a7': '▪', '\uf0fc': '✓', '\uf0d8': '➤', '\uf0a8': '▫' };
const sameLook = (a: Look, b: Look) => a.font === b.font && a.color === b.color && Math.abs(a.size - b.size) < 0.4 && a.u === b.u && a.s === b.s;

/** Junta as letras em linhas. O espaço vem escrito no arquivo ou é deduzido da distância entre as letras. */
export const rowsOf = (glyphs: Glyph[]): Row[] => {
    const turned = glyphs.map(g => { const c = Math.cos(-g.angle), s = Math.sin(-g.angle); return { ...g, x: g.x * c - g.y * s, y: g.x * s + g.y * c, text: [...g.text.normalize(/[\ufb00-\ufb06]/.test(g.text) ? 'NFKC' : 'NFC')].filter(ch => ch >= ' ').join('').replace(/\u00a0/g, ' ') }; }), lines: (typeof turned)[] = [];
    let line: typeof turned = [], blank = false;
    const solid = (list: typeof turned) => list.filter(g => !g.space);
    for (const g of turned) {
        const last = line.length ? solid(line)[solid(line).length - 1] || line[line.length - 1] : null;
        if (last) {
            const big = Math.max(last.size, g.size), gap = g.x - last.x - last.w, turn = Math.abs(Math.atan2(Math.sin(g.angle - last.angle), Math.cos(g.angle - last.angle))), base = Math.abs(g.y - last.y), level = base < big * 0.12 || (base < big * 0.5 && Math.min(g.size, last.size) < big * 0.8 && Math.abs(gap) < big * 0.3), ok = turn < 0.01 && level && gap > -big * 0.45 && gap < big * (blank || g.space ? 4.5 : 1.15) && Math.abs(g.alpha - last.alpha) < 0.02 && g.hollow === last.hollow;
            if (!ok) { lines.push(line); line = []; }
        }
        line.push(g); blank = g.space;
    }
    if (line.length) lines.push(line);
    const rows: Row[] = [];
    for (const list of lines) {
        const ink = solid(list); if (!ink.length) continue;
        const spaced = list.some((g, i) => g.space && i > list.indexOf(ink[0]) && i < list.indexOf(ink[ink.length - 1])), gaps = ink.slice(1).map((g, i) => g.x - ink[i].x - ink[i].w).sort((a, b) => a - b), middle = gaps[gaps.length >> 1] || 0, words: Word[] = []; let fresh = true, prev: (typeof turned)[number] | null = null;
        for (const g of list) {
            if (g.space) { if (prev) fresh = true; continue; }
            if (prev && !fresh) { const gap = g.x - prev.x - prev.w, em = Math.max(prev.size, g.size); if (gap > em * (spaced ? 0.6 : Math.max(0.16, middle / em + 0.14))) fresh = true; }
            const look: Look = { font: g.font, color: g.color, size: g.size }; if (fresh || !words.length) words.push({ text: '', x: g.x, right: g.x + g.w, looks: [] });
            const word = words[words.length - 1], piece = word.looks[word.looks.length - 1]; word.text += g.text; word.right = Math.max(word.right, g.x + g.w); if (piece && sameLook(piece.look, look)) piece.t += g.text; else word.looks.push({ t: g.text, look }); prev = g; fresh = false;
        }
        const weight = new Map<number, number>(); ink.forEach(g => weight.set(Math.round(g.size * 4) / 4, (weight.get(Math.round(g.size * 4) / 4) || 0) + 1)); const size = [...weight].sort((a, b) => b[1] - a[1])[0][0], main = ink.find(g => Math.abs(g.size - size) < 0.3) || ink[0];
        rows.push({ words, x: words[0].x, tx: words[0].x, right: Math.max(...words.map(w => w.right)), y: main.y, size: main.size, angle: main.angle, op: ink[ink.length - 1].op, alpha: main.alpha, hollow: main.hollow, clip: main.clip });
    }
    // Marcador de lista: fica à parte e a linha começa no texto.
    const out: Row[] = [];
    rows.forEach(row => {
        const last = out[out.length - 1], alone = last && last.words.length === 1 && BULLET.test(last.words[0].text) && Math.abs(last.y - row.y) < row.size * 0.3 && Math.abs(last.angle - row.angle) < 0.01 && row.x > last.x && row.x - last.right < row.size * 3.5;
        if (alone) { out[out.length - 1] = { ...row, mark: PRIVATE[last.words[0].text] || last.words[0].text, x: last.x }; return; }
        // Marcador colado no texto foi digitado: continua como parte da frase.
        if (row.words.length > 1 && BULLET.test(row.words[0].text) && row.words[1].x - row.x > row.size * 0.72) { out.push({ ...row, mark: PRIVATE[row.words[0].text] || row.words[0].text, words: row.words.slice(1), tx: row.words[1].x }); return; }
        out.push(row);
    });
    // No justificado, uma lacuna grande parece outra coluna: a linha de cima, da mesma largura, mostra que não é.
    for (let i = 1; i < out.length - 1; i++) { const up = out[i - 1], a = out[i], b = out[i + 1], near = (p: number, q: number) => Math.abs(p - q) < a.size * 0.2; if (near(a.y, b.y) && !a.mark && !b.mark && b.x > a.right && near(a.size, b.size) && near(a.angle * 50, b.angle * 50) && up.words.length > 1 && up.y < a.y && a.y - up.y < a.size * 2 && near(up.tx, a.tx) && near(up.right, b.right)) { out.splice(i, 2, { ...a, words: [...a.words, ...b.words], right: b.right, op: b.op }); i--; } }
    return out;
};
/** Fio logo abaixo ou no meio das palavras é sublinhado ou riscado, não uma forma. Devolve os que foram aproveitados. */
export const takeLines = (rows: Row[], pieces: PathPiece[]): Set<PathPiece> => {
    const used = new Set<PathPiece>();
    for (const p of pieces) {
        const h = p.box.y2 - p.box.y1, w = p.box.x2 - p.box.x1; if (h > 6 || w < h * 3) continue;
        for (const row of rows) {
            if (Math.abs(row.angle) > 0.01 || h > row.size * 0.16) continue; const y = (p.box.y1 + p.box.y2) / 2 - row.y, under = y > 0.02 * row.size && y < 0.24 * row.size, through = y < -0.16 * row.size && y > -0.42 * row.size; if (!under && !through) continue;
            const hit = row.words.filter(word => word.x >= p.box.x1 - 3 && word.right <= p.box.x2 + 3); if (!hit.length || Math.abs(hit[0].x - p.box.x1) > row.size * 0.45 || Math.abs(hit[hit.length - 1].right - p.box.x2) > row.size * 0.45) continue;
            hit.forEach(word => word.looks.forEach(piece => { piece.look = { ...piece.look, ...(under ? { u: true } : { s: true }) }; })); used.add(p); break;
        }
    }
    return used;
};

interface Block { rows: Row[]; align: 'left' | 'center' | 'right' }
/** `home`: a forma em que a linha está apoiada. Linhas em cartões diferentes não se juntam. */
export const blocksOf = (rows: Row[], home: (row: Row) => number): Block[] => {
    const blocks: (Block & { home: number })[] = [];
    rows.forEach(row => {
        const place = home(row), near = (a: number, b: number) => Math.abs(a - b) < row.size * 0.28, middle = (r: Row) => (r.tx + r.right) / 2;
        for (let i = blocks.length - 1; i >= Math.max(0, blocks.length - 14); i--) {
            const b = blocks[i], last = b.rows[b.rows.length - 1], gap = row.y - last.y; if (b.home !== place || Math.abs(last.angle - row.angle) > 0.01 || Math.abs(last.size - row.size) > row.size * 0.09 || last.alpha !== row.alpha || last.hollow !== row.hollow || gap <= row.size * 0.62 || gap > row.size * 3.4) continue; const listed = b.rows.some(r => r.mark); if (row.mark && !listed) continue;
            const lead = b.rows.length > 1 ? Math.min(...b.rows.slice(1).map((r, k) => r.y - b.rows[k].y)) : 0; if (lead ? gap > lead * 2.15 || gap < lead * 0.9 : gap > row.size * 2.1) continue;
            const typed = BULLET.test(row.words[0].text) || BULLET.test(b.rows[0].words[0].text), L = near(last.tx, row.tx) && near(b.rows[0].tx, row.tx), C = !listed && !typed && near(middle(last), middle(row)), R = !listed && !typed && near(last.right, row.right); if ((listed || typed) && !L) continue; if (b.rows.length === 1 ? !(L || C || R) : b.align === 'left' ? !L : b.align === 'center' ? !C : !R) { const all = [...b.rows, row], spread = (of: (r: Row) => number) => { const v = all.map(of); return Math.max(...v) - Math.min(...v); }; if (spread(middle) < row.size * 0.3) b.align = 'center'; else if (spread(r => r.right) < row.size * 0.2) b.align = 'right'; else if (spread(r => r.tx) < row.size * 0.3) b.align = 'left'; else continue; b.rows.push(row); return; }
            if (b.rows.length === 1) b.align = L && !(C && !near(last.right, row.right) && Math.abs(last.tx - row.tx) > 1) ? 'left' : C ? 'center' : L ? 'left' : 'right';
            b.rows.push(row); return;
        }
        blocks.push({ rows: [row], align: 'left', home: place });
    });
    return blocks;
};

export type FontOf = (key: string) => FontChoice;
/** Caixa de texto com as mesmas quebras, entrelinha e largura do original. As fontes já precisam estar carregadas. */
export const textNode = ({ rows, align: first }: Block, fontOf: FontOf, area: Box | null): CanvasNode => {
    const weight = new Map<string, { look: Look; n: number }>(); rows.forEach(row => row.words.forEach(word => word.looks.forEach(({ t, look }) => { const key = `${look.font}|${look.color}|${Math.round(look.size * 2)}`, seen = weight.get(key); if (seen) seen.n += t.length; else weight.set(key, { look: { ...look, u: undefined, s: undefined }, n: t.length }); })));
    const main = [...weight.values()].sort((a, b) => b.n - a.n)[0].look, size = n2(main.size), face = fontOf(main.font), gaps = rows.slice(1).map((row, i) => row.y - rows[i].y), low = gaps.length ? Math.min(...gaps) : 0, regular = gaps.filter(g => g < low * 1.12), lead = regular.length ? regular.reduce((a, b) => a + b, 0) / regular.length : size * 1.25;
    const x1 = Math.min(...rows.map(r => r.tx)), x2 = Math.max(...rows.map(r => r.right)), list = rows.some(r => r.mark) ? 'bullet' as const : undefined, middle = (x1 + x2) / 2, spread = (of: (r: Row) => number) => { const v = rows.map(of); return Math.max(...v) - Math.min(...v); }, sides = ([['left', spread(r => r.tx) - 0.6], ['center', spread(r => (r.tx + r.right) / 2)], ['right', spread(r => r.right)]] as const).slice().sort((a, b) => a[1] - b[1]), typed = rows.some(r => BULLET.test(r.words[0].text)), hint = typed ? 'left' : rows.length > 1 && !list ? sides[0][0] : first, turned = Math.abs(rows[0].angle) > 0.002;
    const ends = rows.map((row, i) => { const next = rows[i + 1]; if (!next || next.mark || next.y - row.y > low * 1.12) return true; const first = next.words[0], room = x2 - x1 - (row.right - row.tx); return room > first.right - first.x + size * 0.45; });
    const full = rows.filter((_, i) => !ends[i]), justify = hint !== 'center' && full.length > 0 && full.every(row => Math.abs(row.right - x2) < size * 0.12 && Math.abs(row.tx - x1) < size * 0.2 && row.words.length > 1) && full.some(row => { const g = row.words.slice(1).map((w, i) => w.x - row.words[i].right), mean = g.reduce((a, b) => a + b, 0) / g.length; return mean > size * 0.36; });
    const lone = rows.length === 1 && area && !list && Math.abs(middle - (area.x1 + area.x2) / 2) < Math.max(2.5, size * 0.12) && x1 - area.x1 > size * 0.8 ? 'center' as const : undefined, align = justify ? 'justify' as const : lone || hint;
    const runOf = (t: string, look: Look): Run => { const f = fontOf(look.font); return { t, ...(f.bold !== face.bold ? { b: f.bold } : {}), ...(f.italic !== face.italic ? { i: f.italic } : {}), ...(look.u ? { u: true } : {}), ...(look.s ? { s: true } : {}), ...(look.color !== main.color ? { c: look.color } : {}), ...(Math.abs(look.size - main.size) > 0.5 ? { z: n2(look.size) } : {}), ...(f.family !== face.family ? { f: f.family } : {}) }; };
    const flat = (run: Run) => JSON.stringify({ ...run, t: '' }), add = (runs: Run[], run: Run) => { const last = runs[runs.length - 1]; if (last && flat(last) === flat(run)) last.t += run.t; else if (run.t) runs.push({ ...run }); };
    const runsOf = (row: Row) => { const runs: Run[] = []; row.words.forEach((word, i) => { if (i) { const before = row.words[i - 1].looks, a = before[before.length - 1].look, b = word.looks[0].look; add(runs, runOf(' ', sameLook(a, b) ? a : { ...a, u: undefined, s: undefined })); } word.looks.forEach(piece => add(runs, runOf(piece.t, piece.look))); }); return runs; };
    const lines = rows.map(row => ({ runs: runsOf(row), text: row.words.map(w => w.text).join(' ') }));
    const build = (stops: boolean[], letter: number, slack: number): CanvasNode => {
        const paras: Para[] = []; let open: Para | null = null;
        rows.forEach((row, i) => {
            if (!open) { const gap = i ? row.y - rows[i - 1].y : 0, extra = gap - lead; if (i && Math.abs(gap - lead * 2) < lead * 0.12) paras.push({ runs: [{ t: '' }] }); open = { runs: [], ...(list && !row.mark ? { list: 'none' as const } : {}), ...(i && extra > lead * 0.06 && Math.abs(gap - lead * 2) >= lead * 0.12 ? { before: n2(extra) } : {}) }; paras.push(open); }
            else add(open.runs, { ...open.runs[open.runs.length - 1], t: ' ' });
            lines[i].runs.forEach(run => add(open!.runs, run)); if (stops[i]) { if (justify && !ends[i]) open!.full = true; open = null; }
        });
        const indent = list ? size * 1.35 : 0, w = x2 - x1 + slack + indent, rich = paras.some(p => p.runs.length > 1 || p.before || p.list || p.full || Object.keys(p.runs[0] || {}).length > 1);
        const x = align === 'center' ? x1 - slack / 2 : align === 'right' ? x1 - slack : x1 - indent, node: CanvasNode = { id: uid('n'), kind: 'text', x, y: 0, w, h: 10, color: main.color, text: paras.map(p => p.runs.map(r => r.t).join('')).join('\n'), ...(rich ? { rich: paras } : {}), fontSize: size, font: face.family, ...(face.bold ? { bold: true } : {}), ...(face.italic ? { italic: true } : {}), ...(main.u ? { underline: true } : {}), align, lh: Math.round((lead / size) * 1000) / 1000, ...(list ? { list } : {}), ...(Math.abs(letter) > 0.0015 ? { letter: Math.round(letter * 10000) / 10000 } : {}), ...(rows[0].alpha < 0.99 ? { opacity: rows[0].alpha } : {}), ...(rows[0].hollow ? { effect: { type: 'hollow' as const, amount: 40 } } : {}) };
        let laid = layoutText(node);
        // Cada linha já tem a quebra dela: a caixa cresce até caber, sem quebrar de novo.
        if (stops.every(Boolean) && laid.lines.length > paras.length) { const need = Math.max(...layoutText({ ...node, w: 1e5, align: 'left' }).lines.map(line => line.width)) + indent + 2; if (need > node.w) { node.x -= align === 'center' ? (need - node.w) / 2 : align === 'right' ? need - node.w : 0; node.w = need; laid = layoutText({ ...node }); } }
        const shift = laid.lines.length === rows.length ? rows.map((row, i) => row.tx - node.x - laid.lines[i].x).sort((a, b) => a - b)[rows.length >> 1] : 0; if (Math.abs(shift) < size) node.x += shift;
        node.y = rows[0].y - laid.lines[0].y; node.h = Math.ceil(laid.height); return node;
    };
    // Espaço entre letras: a diferença entre as palavras do original e as mesmas palavras aqui.
    const plain = { kind: 'text', id: '', x: 0, y: 0, w: 1e6, h: 10, color: main.color, fontSize: size, font: face.family, bold: face.bold, italic: face.italic } as CanvasNode; let real = 0, here = 0, slots = 0;
    rows.forEach(row => row.words.forEach(word => { if (word.looks.length > 1 || [...word.text].length < 2) return; real += word.right - word.x; here += layoutText({ ...plain, rich: [{ runs: [runOf(word.text, word.looks[0].look)] }], text: word.text }).lines[0].width; slots += ([...word.text].length - 1) * (word.looks[0].look.size / size); }));
    const letter = slots ? Math.max(-0.16, Math.min(1.5, (real - here) / slots / size)) : 0;
    const broken = (node: CanvasNode) => { const got = layoutText(node).lines.map(line => line.segs.map(seg => seg.text).join('').replace(/\s+/g, ' ').trim()).filter(Boolean); return lines.findIndex((line, i) => line.text !== got[i]); };
    let best: CanvasNode | null = null;
    if (rows.length > 1 && ends.some(end => !end)) {
        for (const tune of [0, -0.0015, -0.003, -0.005, 0.0015]) for (const slack of justify ? [0.01, 0.3, 0.6].map(v => v * size * 0.1) : [0.08, 0.2, 0.02, 0.35, 0.5].map(v => v * size)) { if (best) break; const node = build(ends, letter + tune, slack); if (broken(node) < 0) best = node; }
        // Uma palavra subiria de linha: a quebra é fixada só ali.
        if (!best) { const stops = [...ends]; for (let i = 0; i < rows.length && !best; i++) { const node = build(stops, letter - 0.002, size * 0.1), miss = broken(node); if (miss < 0) best = node; else { const spot = Math.max(0, miss - 1); if (stops[miss] && stops[spot]) break; stops[stops[miss] ? spot : miss] = true; } } }
    }
    if (!best) { const all = rows.map(() => true); for (const tune of [0, -0.003, -0.008]) for (const slack of [0.12, 0.5]) { if (best && broken(best) < 0) break; best = build(all, letter + tune, size * slack); } }
    const node = best!;
    if (turned) { const a = rows[0].angle, cx = node.x + node.w / 2, cy = node.y + node.h / 2, c = Math.cos(a), s = Math.sin(a); node.x = cx * c - cy * s - node.w / 2; node.y = cx * s + cy * c - node.h / 2; node.rot = n2((a * 180) / Math.PI); }
    return { ...node, x: n2(node.x), y: n2(node.y), w: n2(node.w), h: n2(node.h) };
};
