/** PDF → slides editáveis: textos, fotos e formas voltam como elementos, na ordem e na posição do original. */
import { isOpaque, trim } from './images';
import { loadFonts } from './fonts';
import type { ImportedCanvas } from './importPptx';
import { asRect, at, boxOf, empty, invert, joinBox, meet, mul, readOps, type Box, type Cut, type Glyph, type Gradient, type ImagePiece, type M, type PageFont, type PageRead, type Paint, type PaintedPiece, type PathPiece, type Seg } from './pdfRead';
import { settleFonts, type FontFile, type PdfFont } from './pdfFonts';
import { blocksOf, rowsOf, takeLines, textNode } from './pdfText';
import { findTables, splitRects } from './pdfTable';
import { uid, type CanvasNode, type VectorArt } from './types';

const WIDTH = 1280, GAP = 260, MAX_PAGES = 200, MAX_BYTES = 100 * 1024 * 1024;
/** Desenho pequeno fica na própria apresentação, com as cores editáveis; o grande vira arquivo, para caber no limite do banco. */
const INLINE = 9_000, INLINE_TOTAL = 260_000, HUGE = 3_000_000;
const n2 = (v: number) => Math.round(v * 100) / 100;
const wideOf = (b: Box) => b.x2 - b.x1, tallOf = (b: Box) => b.y2 - b.y1, area = (b: Box) => Math.max(0, wideOf(b)) * Math.max(0, tallOf(b));
const covers = (a: Box, b: Box, tol = 1) => a.x1 <= b.x1 + tol && a.y1 <= b.y1 + tol && a.x2 >= b.x2 - tol && a.y2 >= b.y2 - tol;
const middle = (b: Box) => [(b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2] as const;
const makeCanvas = (w: number, h: number) => { const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(w)); canvas.height = Math.max(1, Math.round(h)); return canvas; };
const brush = (canvas: HTMLCanvasElement) => canvas.getContext('2d', { willReadFrequently: true })!;
/** Arte com poucas cores fica nítida e leve em PNG; foto, em JPEG. */
const encode = (canvas: HTMLCanvasElement) => { if (!isOpaque(canvas)) return canvas.toDataURL('image/png'); const jpg = canvas.toDataURL('image/jpeg', 0.92); if (canvas.width * canvas.height > 1_200_000) return jpg; const png = canvas.toDataURL('image/png'); return png.length < jpg.length * 1.3 ? png : jpg; };

/** Imagem do PDF, seja qual for o formato em que o leitor a entrega. */
const bitmapOf = (data: any): HTMLCanvasElement | null => {
    const { width: w, height: h } = data; if (!w || !h) return null; const canvas = makeCanvas(w, h), g = brush(canvas);
    if (data.bitmap) { g.drawImage(data.bitmap, 0, 0); return canvas; } if (typeof data.data !== 'object' || !data.data) return null;
    const image = g.createImageData(w, h), d = image.data, src = data.data as Uint8Array;
    if (data.kind === 1) { const row = (w + 7) >> 3; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = (src[y * row + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0, i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } }
    else if (data.kind === 2) for (let i = 0, j = 0; i < d.length; i += 4) { d[i] = src[j++]; d[i + 1] = src[j++]; d[i + 2] = src[j++]; d[i + 3] = 255; }
    else d.set(src.subarray(0, d.length));
    g.putImageData(image, 0, 0); return canvas;
};

// ---------------------------------------------------------------- formas

const moved = (segs: Seg[], dx: number, dy: number, m?: M): string => {
    let out = '', px = 0, py = 0, sx = 0, sy = 0; const f = (v: number) => { const text = String(Math.round(v * 100) / 100); return text.replace(/^(-?)0\./, '$1.'); }, put = (list: number[]) => list.map((v, i) => (i && !f(v).startsWith('-') ? ' ' : '') + f(v)).join('');
    for (const s of segs) {
        if (s[0] === 'Z') { out += 'z'; px = sx; py = sy; continue; }
        const v = s.slice(1) as number[], rel: number[] = []; let ex = 0, ey = 0; for (let i = 0; i < v.length; i += 2) { const [x, y] = m ? at(m, v[i], v[i + 1]) : [v[i], v[i + 1]], rx = Math.round((x - dx) * 100) / 100, ry = Math.round((y - dy) * 100) / 100; rel.push(rx - px, ry - py); ex = rx; ey = ry; }
        out += (s[0] === 'M' ? 'M' : s[0].toLowerCase()) + (s[0] === 'M' ? put([ex, ey]) : put(rel)); px = ex; py = ey; if (s[0] === 'M') { sx = px; sy = py; }
    }
    return out;
};
const round = (segs: Seg[]) => { const b = boxOf(segs), w = wideOf(b), h = tallOf(b), curves = segs.filter(s => s[0] === 'C'), lines = segs.filter(s => s[0] === 'L'), ends = segs.filter(s => s[0] !== 'Z').map(s => [s[s.length - 2], s[s.length - 1]] as number[]), tol = Math.max(0.4, Math.min(w, h) * 0.012); return { b, w, h, curves, lines, ends, tol }; };
/** Elipse reta de quatro curvas. */
export const asEllipse = (segs: Seg[]): Box | null => { const { b, w, h, curves, lines, ends, tol } = round(segs); if (segs.filter(s => s[0] === 'M').length !== 1 || curves.length < 4 || curves.length > 16 || lines.some((l, i) => i < 9 && !ends.some(e => Math.hypot(e[0] - (l[1] as number), e[1] - (l[2] as number)) < tol)) || lines.length > 1) return null; const [cx, cy] = middle(b); return ends.every(([x, y]) => Math.abs(Math.hypot((x - cx) / (w / 2), (y - cy) / (h / 2)) - 1) < 0.02) && curves.every(c => { const r = Math.hypot(((c[1] as number) - cx) / (w / 2), ((c[2] as number) - cy) / (h / 2)); return r > 0.99 && r < 1.16; }) && ends.filter(([x]) => Math.abs(x - b.x1) < tol || Math.abs(x - b.x2) < tol).length >= 2 ? b : null; };
/** Retângulo de cantos redondos: caixa e raio. */
export const asRounded = (segs: Seg[]): { box: Box; r: number } | null => {
    const { b, w, h, curves, ends, tol } = round(segs); if (segs.filter(s => s[0] === 'M').length !== 1 || curves.length < 4 || curves.length > 8 || !(w > 1 && h > 1)) return null;
    const onEdge = ([x, y]: number[]) => Math.abs(x - b.x1) < tol || Math.abs(x - b.x2) < tol || Math.abs(y - b.y1) < tol || Math.abs(y - b.y2) < tol, flat = ends.filter(onEdge); if (curves.length === 4 && flat.length !== ends.length) return null;
    const radii = flat.flatMap(([x, y]) => { const top = Math.abs(y - b.y1) < tol || Math.abs(y - b.y2) < tol, side = Math.abs(x - b.x1) < tol || Math.abs(x - b.x2) < tol; return top && !side ? [Math.min(x - b.x1, b.x2 - x)] : side && !top ? [Math.min(y - b.y1, b.y2 - y)] : top && side ? [0] : []; }), r = Math.max(...radii, 0); if (!r || radii.length < 4 || radii.filter(v => Math.abs(v - r) < Math.max(tol * 2, r * 0.08)).length < radii.length * 0.8) return null;
    return ends.every(([x, y]) => { const dx = Math.max(b.x1 + r - x, x - b.x2 + r, 0), dy = Math.max(b.y1 + r - y, y - b.y2 + r, 0); return dx <= 0 || dy <= 0 || Math.abs(Math.hypot(dx, dy) - r) < Math.max(tol * 2, r * 0.06); }) ? { box: b, r } : null;
};
const corner = (b: Box, r: number): CanvasNode['corner'] | null => { const w = wideOf(b), h = tallOf(b), ours = Math.min(16, w / 4, h / 4), pill = Math.min(w, h) / 2; return Math.abs(r - pill) < pill * 0.14 ? 'pill' : Math.abs(r - ours) < Math.max(1.5, ours * 0.35) ? 'rounded' : null; };
const dashOf = (p: PathPiece) => { const d = p.dash.filter(v => v > 0); return !d.length ? undefined : d[0] <= p.lw * 1.3 ? 'dotted' as const : 'dashed' as const; };
/** Forma que o editor já tem: continua com cor, contorno e cantos ajustáveis. */
const nativeShape = (p: PathPiece): Omit<CanvasNode, 'id'> | null => {
    if (p.cuts.length || (p.fill && typeof p.fill !== 'string') || (p.stroke && typeof p.stroke !== 'string')) return null;
    const rect = asRect(p.segs), seen = meet(p.box, p.clip), cut = !covers(p.clip, p.box, 1.2); if (cut && !(rect && !p.stroke)) return null;
    const i = p.stroke ? p.lw / 2 : 0, look = { color: (p.fill as string) || 'transparent', ...(p.fa < 0.995 && p.fill ? { alpha: n2(p.fa) } : {}), ...(p.stroke ? { strokeColor: p.stroke as string, strokeW: n2(p.lw), ...(dashOf(p) ? { strokeDash: dashOf(p) } : {}), ...(p.sa < 0.995 ? { strokeAlpha: n2(p.sa) } : {}) } : {}) }, put = (b: Box) => ({ x: n2(b.x1 - i), y: n2(b.y1 - i), w: n2(wideOf(b) + i * 2), h: n2(tallOf(b) + i * 2) });
    if (rect) return { kind: 'shape', shape: 'rect', corner: 'square', ...put(cut ? seen : rect), ...look };
    if (p.segs.filter(s => s[0] === 'M').length !== 1) return null;
    const list = p.segs.filter(s => s[0] !== 'Z'), closed = p.segs.some(s => s[0] === 'Z');
    // Fio ou linha quebrada sem preenchimento: traço com pontos.
    if (!p.fill && p.stroke && !closed && list.length >= 2 && list.length <= 24 && list.every(s => s[0] !== 'C') && !p.dash.some(v => v > 0) && p.sa > 0.99) { const pad = p.lw + 6, b = boxOf(p.segs), x = n2(b.x1 - pad), y = n2(b.y1 - pad); return { kind: 'draw', x, y, w: n2(wideOf(b) + pad * 2), h: n2(tallOf(b) + pad * 2), color: p.stroke as string, stroke: n2(p.lw), points: list.flatMap(s => [n2((s[1] as number) - x), n2((s[2] as number) - y)]) }; }
    if (!p.fill && !closed) return null;
    const oval = asEllipse(p.segs); if (oval) return { kind: 'shape', shape: 'ellipse', ...put(oval), ...look };
    const soft = asRounded(p.segs), kind = soft && corner(soft.box, soft.r); if (soft && kind) return { kind: 'shape', shape: 'rect', corner: kind, ...put(soft.box), ...look };
    if (list.every(s => s[0] !== 'C') && list.length >= 3 && list.length <= 24) { const b = boxOf(p.segs); if (wideOf(b) < 1 || tallOf(b) < 1) return null; return { kind: 'shape', shape: 'poly', poly: list.map(s => `${n2((((s[1] as number) - b.x1) / wideOf(b)) * 100)},${n2((((s[2] as number) - b.y1) / tallOf(b)) * 100)}`).join(' '), ...put(b), ...look }; }
    return null;
};
/** Parte visível; a sobra para fora da página continua, como no original, desde que o centro fique no slide. */
const stretch = (box: Box, clip: Box, page: Box): Box => {
    const see = meet(box, clip), side = (c: number, edge: number) => Math.abs(c - edge) < 1.5, left = side(clip.x1, page.x1), right = side(clip.x2, page.x2), top = side(clip.y1, page.y1), bottom = side(clip.y2, page.y2), w = Math.max(0, wideOf(see) - 2), h = Math.max(0, tallOf(see) - 2);
    return { x1: left ? Math.max(box.x1, page.x1 - Math.min(GAP - 20, w)) : see.x1, x2: right ? Math.min(box.x2, page.x2 + Math.min(GAP - 20, w)) : see.x2, y1: top ? Math.max(box.y1, page.y1 - Math.min(GAP - 20, h)) : see.y1, y2: bottom ? Math.min(box.y2, page.y2 + Math.min(GAP - 20, h)) : see.y2 };
};
/** Traçados juntos em um desenho vetorial só. */
const drawing = (list: PathPiece[], box: Box): string => {
    const defs: string[] = [], body: string[] = [], known = new Map<string, string>(), num = (v: number) => String(Math.round(v * 1000) / 1000);
    const paint = (v: Paint): string => {
        if (!v) return 'none'; if (typeof v === 'string') return v; const g: Gradient = v, id = `d${defs.length}`, m: M = [g.m[0], g.m[1], g.m[2], g.m[3], g.m[4] - box.x1, g.m[5] - box.y1], attrs = `gradientUnits="userSpaceOnUse" gradientTransform="matrix(${m.map(x => num(x)).join(' ')})"`;
        let { p0, p1, r0, r1, stops } = g; if (g.type === 'radial' && r0 > r1) { [p0, p1, r0, r1] = [p1, p0, r1, r0]; stops = stops.map(([o, c]) => [1 - o, c] as [number, string]).reverse(); }
        const few = stops.length > 24 ? stops.filter((_, i) => i % Math.ceil(stops.length / 24) === 0 || i === stops.length - 1) : stops, marks = few.map(([o, c]) => `<stop offset="${num(g.type === 'radial' && r1 ? (r0 + o * (r1 - r0)) / r1 : o)}" stop-color="${c}"/>`).join('');
        defs.push(g.type === 'axial' ? `<linearGradient id="${id}" ${attrs} x1="${num(p0[0])}" y1="${num(p0[1])}" x2="${num(p1[0])}" y2="${num(p1[1])}">${marks}</linearGradient>` : `<radialGradient id="${id}" ${attrs} cx="${num(p1[0])}" cy="${num(p1[1])}" r="${num(r1)}" fx="${num(p0[0])}" fy="${num(p0[1])}">${marks}</radialGradient>`); return `url(#${id})`;
    };
    const clipId = (segs: Seg[], evenodd: boolean) => { const d = moved(segs, box.x1, box.y1), key = `${d}${evenodd}`; if (!known.has(key)) { known.set(key, `c${known.size}`); defs.push(`<clipPath id="${known.get(key)}"><path d="${d}"${evenodd ? ' clip-rule="evenodd"' : ''}/></clipPath>`); } return known.get(key)!; };
    for (const p of list) {
        const cuts: Cut[] = [...p.cuts]; if (!covers(p.clip, meet(p.box, box), 1)) { const c = p.clip; cuts.push({ segs: [['M', c.x1, c.y1], ['L', c.x2, c.y1], ['L', c.x2, c.y2], ['L', c.x1, c.y2], ['Z']], evenodd: false }); }
        const shape = `<path d="${moved(p.segs, box.x1, box.y1)}" fill="${paint(p.fill)}"${p.evenodd ? ' fill-rule="evenodd"' : ''}${p.fill && p.fa < 0.995 ? ` fill-opacity="${n2(p.fa)}"` : ''}${p.stroke ? ` stroke="${paint(p.stroke)}" stroke-width="${n2(p.lw)}"${p.cap ? ` stroke-linecap="${p.cap === 1 ? 'round' : 'square'}"` : ''}${p.join ? ` stroke-linejoin="${p.join === 1 ? 'round' : 'bevel'}"` : ''}${p.dash.some(v => v > 0) ? ` stroke-dasharray="${p.dash.map(n2).join(' ')}"` : ''}${p.sa < 0.995 ? ` stroke-opacity="${n2(p.sa)}"` : ''}` : ''}/>`;
        body.push(cuts.reduce((inner, cut) => `<g clip-path="url(#${clipId(cut.segs, cut.evenodd)})">${inner}</g>`, shape));
    }
    return `${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${body.join('')}`;
};

// ---------------------------------------------------------------- páginas

type Item = { kind: 'paths'; list: PathPiece[]; box: Box; op: number; scope: number } | { kind: 'image'; piece: ImagePiece; box: Box; op: number } | { kind: 'painted'; piece: PaintedPiece; box: Box; op: number };
/** Traçados do mesmo desenho ficam em um elemento só; fotos e cartões continuam separados. */
const itemsOf = (read: PageRead, scoped: boolean): Item[] => {
    const items: Item[] = [], close = (a: Box, b: Box) => { const gap = Math.max(a.x1 - b.x2, b.x1 - a.x2, a.y1 - b.y2, b.y1 - a.y2, 0); return gap <= Math.max(3, 0.25 * Math.min(Math.max(wideOf(a), tallOf(a)), Math.max(wideOf(b), tallOf(b)))); };
    for (const p of read.pieces) {
        const box = meet(p.box, p.clip); if (p.kind !== 'path') { items.push({ kind: p.kind, piece: p, box, op: p.op } as Item); continue; }
        // Texto escrito entre um traçado e outro, na mesma área: juntar os dois cobriria o texto.
        const written = (item: Item) => read.glyphs.some(g => !g.space && g.op > item.op && g.op < p.op && g.x + g.w > item.box.x1 && g.x < item.box.x2 && g.y > item.box.y1 && g.y - g.size * 0.7 < item.box.y2);
        const solo = nativeShape(p); let home: Extract<Item, { kind: 'paths' }> | undefined;
        for (let i = items.length - 1; i >= 0 && i > items.length - 40; i--) {
            const item = items[i]; if (item.kind === 'paths' && item.list.length < 1400 && !written(item)) {
                const same = item.scope === p.scope, first = item.list.length === 1 && nativeShape(item.list[0]), card = first && covers(item.box, box, 2) && area(box) < area(item.box) * 0.5 && area(item.box) > 5000;
                // No Canva e no Chrome, cada elemento tem o próprio escopo. Nos outros, vale a proximidade.
                if (same ? close(item.box, box) || !solo : !scoped && !card && !(solo && (first || area(box) > 400)) && !(first && area(item.box) > 2500) && close(item.box, box)) { if (!(same && card) && !(same && solo && first)) { home = item; break; } }
            }
            if (!empty(meet(item.box, box))) break;
        }
        if (home) { home.list.push(p); home.box = joinBox(home.box, box); home.op = p.op; } else items.push({ kind: 'paths', list: [p], box, op: p.op, scope: p.scope });
    }
    return items;
};

/** Distâncias entre palavras de cada fonte, em proporção ao tamanho da letra. */
const gapsOf = (glyphs: Glyph[]) => { const out = new Map<string, number[]>(); glyphs.forEach((g, i) => { const last = glyphs[i - 1]; if (!last || last.space || g.space || last.font !== g.font || Math.abs(last.y - g.y) > 0.2 || Math.abs(g.angle) > 0.01) return; const gap = (g.x - last.x - last.w) / g.size; if (gap > 0.18 && gap < 0.6) { if (!out.has(g.font)) out.set(g.font, []); out.get(g.font)!.push(gap); } }); return out; };
interface Loaded { page: any; read: PageRead; W: number; H: number; k: number; fonts: Map<string, string> }
export const readPdf = async (data: ArrayBuffer, onProgress?: (done: number, total: number, note?: string) => void): Promise<ImportedCanvas> => {
    if (data.byteLength > MAX_BYTES) throw new Error('ARQUIVO_GRANDE');
    const pdfjs = await import('pdfjs-dist'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(data), fontExtraProperties: true }).promise.catch(error => { throw new Error((error as { name?: string }).name === 'PasswordException' ? 'PDF_COM_SENHA' : 'PDF_INVALIDO'); });
    try {
        const meta = await pdf.getMetadata().catch(() => null), info = (meta?.info || {}) as { Title?: string; Producer?: string; Creator?: string }, scoped = /canva|skia/i.test(`${info.Producer} ${info.Creator}`), total = Math.min(pdf.numPages, MAX_PAGES), layers = await pdf.getOptionalContentConfig().catch(() => null), fonts = new Map<string, PdfFont>();
        const out: ImportedCanvas = { title: String(info.Title || '').trim(), nodes: [], skipped: 0, replaced: [] }, sources = new Map<string, string>(); let first: { w: number; h: number } | null = null, inline = 0;

        const open = async (number: number): Promise<Loaded> => {
            const page: any = await pdf.getPage(number), plain = page.getViewport({ scale: 1 }), k = WIDTH / plain.width, W = WIDTH, H = Math.round(plain.height * k), view = page.getViewport({ scale: k }), used = new Map<string, string>();
            // As imagens precisam continuar disponíveis entre uma pintura e outra da mesma página.
            Object.defineProperty(page, '_maybeCleanupAfterRender', { configurable: true, get: () => false, set: () => undefined });
            // Pintura sem nenhuma instrução: só prepara a lista, na mesma numeração usada depois para pintar partes dela.
            const blank = makeCanvas(1, 1), task = page.render({ canvas: blank, viewport: page.getViewport({ scale: 0.01 }), operationsFilter: () => false }), states = [...((page._intentStates as Map<string, any>)?.values() || [])]; await task.promise;
            const ops = states.find(state => state.operatorList)?.operatorList || await page.getOperatorList(), pool = (id: string) => (id.startsWith('g_') ? page.commonObjs : page.objs), wanted = new Set<string>(), OPS = pdfjs.OPS as unknown as Record<string, number>;
            for (let i = 0; i < ops.fnArray.length; i++) if (ops.fnArray[i] === OPS.dependency) for (const id of ops.argsArray[i]) wanted.add(id);
            await Promise.all([...wanted].map(id => new Promise<void>(done => { const late = setTimeout(done, 20000); pool(id).get(id, () => { clearTimeout(late); done(); }); })));
            const cache = new Map<string, PageFont>(), look = (id: string): any => {
                if (!pool(id).has(id)) return null; const value = pool(id).get(id); if (!value || value.widths === undefined && value.loadedName === undefined) return value;
                if (!cache.has(id)) {
                    const raw = String(value.name || value.fallbackName || '').replace(/^[A-Z]{6}\+/, ''), key = raw || id; used.set(id, key); if (!fonts.has(key)) fonts.set(key, { name: raw, bold: Boolean(value.bold || value.black), italic: Boolean(value.italic), widths: new Map(), files: [] });
                    const font = fonts.get(key)!, data = value.data && !value.missingFile && !value.isType3Font ? { data: value.data as Uint8Array, codes: new Map<number, { code: number; width?: number }>() } : null; if (data) font.files.push(data);
                    cache.set(id, { key, obj: new Proxy(value, { get: (target, prop) => (prop === 'note' ? (g: any) => { const text = [...String(g.unicode || '')], char = text.length === 1 ? text[0].codePointAt(0)! : 0; if (!char || char < 32) return; if (!font.widths.has(char)) font.widths.set(char, g.width || undefined); if (data && g.isInFont !== false && g.fontChar && !data.codes.has(char)) data.codes.set(char, { code: g.fontChar.codePointAt(0)!, width: g.width || undefined }); } : target[prop]) }) });
                }
                return cache.get(id);
            };
            const start = [...view.transform] as M, read = readOps(ops, OPS, start, { x1: 0, y1: 0, x2: W, y2: H }, look, id => { try { return !layers || layers.isVisible(id as any); } catch { return true; } });
            return { page, read, W, H, k, fonts: used };
        };

        // Primeira volta: todas as páginas, para reunir as letras de cada fonte antes de medir os textos.
        const spaces = new Map<string, number[]>(), loaded: Loaded[] = [], light = total <= 40; for (let i = 1; i <= total; i++) { onProgress?.(i - 1, total); const one = await open(i); first ||= { w: one.W, h: one.H }; gapsOf(one.read.glyphs).forEach((list, key) => spaces.set(key, [...(spaces.get(key) || []), ...list].slice(0, 4000))); if (light) loaded[i] = one; else one.page.cleanup(); }
        // Há arquivos que só posicionam as palavras, sem escrever o espaço: a largura dele vem da distância mais comum.
        spaces.forEach((list, key) => { const font = fonts.get(key); if (font && !font.widths.get(32) && list.length > 2) font.widths.set(32, Math.round([...list].sort((a, b) => a - b)[list.length >> 1] * 1000)); });
        const { chosen, files, replaced } = await settleFonts(fonts, name => onProgress?.(0, total, `Buscando a fonte ${name}…`)); out.replaced = replaced; out.fonts = files as FontFile[]; await loadFonts([...chosen.values()].map(f => f.family));
        const fontOf = (key: string) => chosen.get(key) || { family: 'Inter', bold: false, italic: false, exact: false };

        for (let i = 1; i <= total; i++) {
            onProgress?.(i - 1, total, `Montando o slide ${i} de ${total}…`); await new Promise(next => setTimeout(next));
            const { page, read, W, H, k } = loaded[i] || await open(i), sheet: Box = { x1: 0, y1: 0, x2: W, y2: H }, spot = { x: ((i - 1) % 5) * (first!.w + GAP), y: Math.floor((i - 1) / 5) * (first!.h + GAP) }, frame: CanvasNode = { id: uid('n'), kind: 'frame', x: spot.x, y: spot.y, w: W, h: H, color: '#ffffff', text: '' }, made: { op: number; node: CanvasNode }[] = [], put = (op: number, node: Omit<CanvasNode, 'id'>) => { const full = { id: uid('n'), ...node } as CanvasNode; made.push({ op, node: full }); return full; };
            const paintPart = async (piece: PaintedPiece) => {
                const b = piece.box, s = Math.min(2.2, 2200 / Math.max(wideOf(b), tallOf(b))), canvas = makeCanvas(wideOf(b) * s, tallOf(b) * s), allow = new Set(piece.ops), last = piece.ops[piece.ops.length - 1];
                // O leitor abriria a tela sem transparência: com o contexto já criado, ele usa este.
                brush(canvas);
                await page.render({ canvas, viewport: page.getViewport({ scale: k * s, offsetX: -b.x1 * s, offsetY: -b.y1 * s }), background: piece.under ? '#ffffff' : 'rgba(0,0,0,0)', operationsFilter: (op: number) => !(read.paints.has(op) || read.words.has(op)) || allow.has(op) || read.masks.has(op) || (piece.under && read.paints.has(op) && op <= last) }).promise;
                const cut = trim(canvas), x = b.x1 + cut.x * wideOf(b), y = b.y1 + cut.y * tallOf(b); if (cut.w === 1 && cut.h === 1 && isEmpty(canvas)) return;
                put(piece.op, { kind: 'image', x: n2(x), y: n2(y), w: n2(cut.w * wideOf(b)), h: n2(cut.h * tallOf(b)), color: '#ffffff', src: encode(cut.canvas), img: { nw: cut.canvas.width, nh: cut.canvas.height, fit: 'cover' } }); canvas.width = canvas.height = 0;
            };
            const picture = (piece: ImagePiece): Omit<CanvasNode, 'id'> | 'full' | null => {
                const m = piece.m, w = Math.hypot(m[0], m[1]), h = Math.hypot(m[2], m[3]), skew = Math.abs(m[0] * m[2] + m[1] * m[3]) / (w * h || 1); if (w < 0.5 || h < 0.5) return null; const bitmap = bitmapOf(piece.data); if (!bitmap) return null;
                // Sistema próprio da imagem: origem no canto de cima, x para a direita, y para baixo.
                const a = Math.atan2(m[1], m[0]), flipped = m[0] * m[3] - m[1] * m[2] > 0, c = at(m, 0.5, 0.5), local: M = [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), c[0], c[1]], back = invert(local), own: Box = { x1: -w / 2, y1: -h / 2, x2: w / 2, y2: h / 2 }, straight = Math.abs(Math.sin(a * 2)) < 0.002;
                const inside = (segs: Seg[]): Seg[] => segs.map(s => (s[0] === 'Z' ? s : [s[0], ...Array.from({ length: (s.length - 1) / 2 }, (_, j) => at(back, s[1 + j * 2] as number, s[2 + j * 2] as number)).flat()] as Seg)), corners = (b: Box): Seg[] => [['M', b.x1, b.y1], ['L', b.x2, b.y1], ['L', b.x2, b.y2], ['L', b.x1, b.y2], ['Z']];
                let see = { ...own }, radius = 0, oval = false; const hard: Cut[] = [], limit = stretch(piece.box, piece.clip, sheet), page1 = covers(piece.clip, sheet, 1.5);
                if (straight) { const r = boxOf(inside(corners(limit))); see = meet(see, r); } else if (!covers(piece.clip, piece.box, 1.5) && !page1) hard.push({ segs: corners(piece.clip), evenodd: false });
                for (const cut of piece.cuts) { const segs = inside(cut.segs), r = asRect(segs, 1), e = !r && asEllipse(segs), soft = !r && !e && asRounded(segs); if (r) see = meet(see, r); else if (e && !oval && !radius && covers(see, e, 1.5)) { see = e; oval = true; } else if (soft && !oval && !radius && covers(see, soft.box, 1.5)) { see = soft.box; radius = soft.r; } else hard.push(cut); }
                if (empty(see)) return null;
                let source = bitmap, crop = { x: (see.x1 + w / 2) / w, y: (see.y1 + h / 2) / h, w: wideOf(see) / w, h: tallOf(see) / h }; const ratio = (bitmap.width / bitmap.height) / (w / h);
                // Recorte livre, inclinação ou foto esticada: refaz só o necessário.
                if (skew > 0.01) { const b = piece.box, s = Math.min(3, 2200 / Math.max(wideOf(b), tallOf(b))), canvas = makeCanvas(wideOf(b) * s, tallOf(b) * s), g = brush(canvas); g.setTransform(s, 0, 0, s, -b.x1 * s, -b.y1 * s); [...piece.cuts].forEach(cut => g.clip(new Path2D(moved(cut.segs, 0, 0)), cut.evenodd ? 'evenodd' : 'nonzero')); g.transform(m[0] / bitmap.width, m[1] / bitmap.width, -m[2] / bitmap.height, -m[3] / bitmap.height, m[2] + m[4], m[3] + m[5]); g.drawImage(bitmap, 0, 0); return { kind: 'image', x: n2(b.x1), y: n2(b.y1), w: n2(wideOf(b)), h: n2(tallOf(b)), color: '#ffffff', src: encode(canvas), img: { nw: canvas.width, nh: canvas.height, fit: 'cover' } }; }
                const shrink = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height), Math.max(1, (3 * Math.max(w, h)) / Math.max(bitmap.width, bitmap.height))), flipY = flipped;
                if (hard.length || Math.abs(ratio - 1) > 0.012 || shrink < 0.98) {
                    const s = Math.max(bitmap.width / w, bitmap.height / h) * shrink, canvas = makeCanvas(w * s, h * s), g = brush(canvas); g.imageSmoothingQuality = 'high';
                    if (hard.length) { g.save(); hard.forEach(cut => { const d = new Path2D(moved(inside(cut.segs), 0, 0)), move = new Path2D(); move.addPath(d, new DOMMatrix([s, 0, 0, s, (w * s) / 2, (h * s) / 2])); g.clip(move, cut.evenodd ? 'evenodd' : 'nonzero'); }); if (flipY) { g.translate(0, h * s); g.scale(1, -1); } g.drawImage(bitmap, 0, 0, canvas.width, canvas.height); g.restore(); } else g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
                    source = canvas;
                }
                const turn = flipY && !hard.length, key = hard.length ? '' : `${piece.id.startsWith('g_') ? '' : `${i}:`}${piece.id}:${source.width}x${source.height}`; let src = key ? sources.get(key) : undefined; if (!src) { src = encode(source); if (key) sources.set(key, src); }
                if (turn) crop = { ...crop, y: 1 - crop.y - crop.h };
                const cropped = crop.x > 0.002 || crop.y > 0.002 || crop.w < 0.996 || crop.h < 0.996, sc = [(see.x1 + see.x2) / 2, (see.y1 + see.y2) / 2], [cx, cy] = at(local, sc[0], sc[1]), deg = n2((a * 180) / Math.PI), size = { nw: source.width, nh: source.height }, img = { ...size, ...(cropped ? { crop: { x: crop.x, y: crop.y, w: crop.w, h: crop.h } } : {}), fit: 'cover' as const, ...(turn ? { flipY: true } : {}), ...(oval ? { mask: 'ellipse' } : {}), ...(radius ? { radius: n2(radius) } : {}) };
                const node: Omit<CanvasNode, 'id'> = { kind: 'image', x: n2(cx - wideOf(see) / 2), y: n2(cy - tallOf(see) / 2), w: n2(wideOf(see)), h: n2(tallOf(see)), color: '#ffffff', src, img, ...(Math.abs(deg) > 0.05 ? { rot: deg } : {}), ...(piece.alpha < 0.995 ? { opacity: n2(piece.alpha) } : {}) };
                // Foto que toma a página inteira antes de qualquer outra coisa é o fundo do slide.
                if (!made.length && !frame.bgImage && straight && !deg && !oval && !radius && !hard.length && piece.alpha > 0.99 && covers({ x1: node.x, y1: node.y, x2: node.x + node.w, y2: node.y + node.h }, sheet, 2)) { frame.bgImage = src; frame.img = img; return 'full'; }
                return node;
            };

            let rows = rowsOf(read.glyphs.filter(g => g.space || !empty(meet(g.clip, { x1: g.x - 1, y1: g.y - g.size, x2: g.x + g.w + 1, y2: g.y + g.size * 0.3 })))); const rules = takeLines(rows, read.pieces.filter((p): p is PathPiece => p.kind === 'path' && !p.cuts.length)); read.pieces = splitRects(read.pieces.filter(p => !rules.has(p as PathPiece)));
            const tables = findTables(read.pieces, rows, sheet, fontOf); tables.forEach(t => { read.pieces = read.pieces.filter(p => !t.pieces.has(p)); rows = rows.filter(row => !t.rows.has(row)); });
            const items = itemsOf(read, scoped), cards: { box: Box; op: number }[] = [];
            for (const item of items) {
                if (item.kind === 'image') { const done = picture(item.piece); if (done && done !== 'full') { put(item.op, done); if (area(item.box) > 900) cards.push({ box: item.box, op: item.op }); } else if (!done) out.skipped++; continue; }
                if (item.kind === 'painted') { await paintPart(item.piece); continue; }
                const only = item.list.length === 1 ? item.list[0] : null, solid = only && asRect(only.segs);
                if (only && solid && !made.length && !only.stroke && !only.cuts.length && typeof only.fill === 'string' && only.fa > 0.995 && covers(meet(solid, only.clip), sheet, 1.5)) { frame.color = only.fill; frame.bgImage = undefined; frame.img = undefined; continue; }
                const shape = only && nativeShape(only); if (shape) { put(item.op, shape); if (only!.fill && shape.w * shape.h > 900) cards.push({ box: item.box, op: item.op }); continue; }
                const parts = item.list.map(p => stretch(p.box, p.clip, sheet)), box = parts.reduce(joinBox), pad = 0.5; const b = { x1: n2(box.x1 - pad), y1: n2(box.y1 - pad), x2: n2(box.x2 + pad), y2: n2(box.y2 + pad) }, w = n2(wideOf(b)), h = n2(tallOf(b)), body = drawing(item.list.map(p => (covers(p.clip, sheet, 1.5) ? { ...p, clip: joinBox(p.clip, b) } : p)), b), place = { x: b.x1, y: b.y1, w, h, color: '#ffffff' };
                if (body.length > HUGE) { await paintPart({ kind: 'painted', op: item.op, ops: item.list.map(p => p.op), box: meet(item.box, sheet), clip: sheet, cuts: [], scope: 0, key: 'grande', under: false }); continue; }
                if (body.length < INLINE && inline + body.length < INLINE_TOTAL) { inline += body.length; const art: VectorArt = { w, h, body }; put(item.op, { kind: 'image', ...place, img: { art, nw: w, nh: h, fit: 'contain' } }); }
                else { const text = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${n2(w * 2)}" height="${n2(h * 2)}">${body}</svg>`; put(item.op, { kind: 'image', ...place, src: `data:image/svg+xml;base64,${btoa(text)}`, img: { nw: n2(w * 2), nh: n2(h * 2), fit: 'contain' } }); }
                if (area(item.box) > 900 && item.list.some(p => p.fill)) cards.push({ box: item.box, op: item.op });
            }
            tables.forEach(t => put(t.op, t.node));
            const baseOf = (row: (typeof rows)[number]) => { if (Math.abs(row.angle) > 0.01) return -1; const x = (row.tx + row.right) / 2, y = row.y - row.size * 0.3; let best = -1, size = area(sheet) * 0.7; cards.forEach((card, j) => { const s = area(card.box); if (card.op < row.op && x > card.box.x1 && x < card.box.x2 && y > card.box.y1 && y < card.box.y2 && s < size) { best = j; size = s; } }); return best; };
            for (const block of blocksOf(rows, baseOf)) { const home = baseOf(block.rows[0]), node = textNode(block, fontOf, home >= 0 ? cards[home].box : Math.abs(block.rows[0].angle) > 0.01 ? null : sheet); made.push({ op: Math.max(...block.rows.map(r => r.op)), node }); }
            const nodes = made.sort((a, b) => a.op - b.op).map(item => ({ ...item.node, x: n2(item.node.x + spot.x), y: n2(item.node.y + spot.y) })).filter(n => n.x + n.w > spot.x && n.y + n.h > spot.y && n.x < spot.x + W && n.y < spot.y + H);
            frame.text = nodes.filter(n => n.kind === 'text').sort((a, b) => (b.fontSize || 0) - (a.fontSize || 0))[0]?.text?.replace(/\s+/g, ' ').trim().slice(0, 60) || `Página ${i}`;
            // Ligações da página vão para o elemento que está embaixo delas.
            const view = page.getViewport({ scale: k }); for (const mark of await page.getAnnotations().catch(() => [])) { if (mark.subtype !== 'Link' || !/^(https?:|mailto:)/i.test(mark.url || '')) continue; const [x1, y1, x2, y2] = view.convertToViewportRectangle(mark.rect), cx = spot.x + (x1 + x2) / 2, cy = spot.y + (y1 + y2) / 2, node = [...nodes].reverse().find(n => cx >= n.x && cx <= n.x + n.w && cy >= n.y && cy <= n.y + n.h); if (node && !node.link) node.link = { type: 'url', target: mark.url }; }
            out.nodes.push(frame, ...nodes); page.cleanup(); delete loaded[i];
        }
        out.nodes = JSON.parse(JSON.stringify(out.nodes)); return out;
    } finally { void pdf.destroy(); }
};
const isEmpty = (canvas: HTMLCanvasElement) => { const d = brush(canvas).getImageData(0, 0, canvas.width, canvas.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 12) return false; return true; };
