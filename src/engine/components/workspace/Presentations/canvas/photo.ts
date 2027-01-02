/** Fotos: enquadramento dentro da moldura, molduras com desenho próprio e mosaicos. Sem React nem navegador. */
import { frameAt, type Point, type Rect } from './geometry';
import { mockupArt, mockupOf, type MockupId } from './mockups';
import type { CanvasNode, ImageLook, MosaicItem, MosaicSplit, NodeMosaic } from './types';

interface Size { w: number; h: number }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const round = (v: number) => Math.round(v * 1e5) / 1e5;
const tidy = (v: Rect): Rect => { const w = clamp(v.w, 0.02, 1), h = clamp(v.h, 0.02, 1); return { x: round(clamp(v.x, 0, 1 - w)), y: round(clamp(v.y, 0, 1 - h)), w: round(w), h: round(h) }; };

// ---------------------------------------------------------------- enquadramento

/** Parte da imagem que aparece ao preencher a caixa, em frações do arquivo. */
export const viewOf = (look: ImageLook, box: Size): Rect => {
    const nw = look.nw || box.w, nh = look.nh || box.h, c = look.crop || { x: 0, y: 0, w: 1, h: 1 }, a = (box.w / box.h) * (nh / nw), wide = c.w / c.h > a, w = wide ? c.h * a : c.w, h = wide ? c.h : c.w / a;
    return tidy({ x: c.x + (c.w - w) / 2, y: c.y + (c.h - h) / 2, w, h });
};
/** Move a imagem dentro da caixa. O deslocamento é o do ponteiro, na escala da caixa. */
export const panView = (v: Rect, d: Point, box: Size): Rect => tidy({ ...v, x: v.x - (d.x / box.w) * v.w, y: v.y - (d.y / box.h) * v.h });
/** Aproxima ou afasta em torno de um ponto da caixa (0 a 1). */
export const zoomView = (v: Rect, factor: number, at: Point = { x: 0.5, y: 0.5 }): Rect => { const k = clamp(1 / factor, Math.max(0.03 / v.w, 0.03 / v.h), Math.min(1 / v.w, 1 / v.h)), w = v.w * k, h = v.h * k; return tidy({ x: v.x + (v.w - w) * at.x, y: v.y + (v.h - h) * at.y, w, h }); };
/** Quanto a imagem está ampliada em relação ao menor tamanho que preenche a caixa. */
export const zoomOf = (v: Rect) => 1 / Math.max(v.w, v.h);
export const centerView = (v: Rect): Rect => tidy({ ...v, x: (1 - v.w) / 2, y: (1 - v.h) / 2 });
export const maxView = (look: ImageLook, box: Size) => viewOf({ ...look, crop: undefined }, box);
/** Esticar um lado mostra mais da imagem, sem deformar nem mudar a escala enquanto houver imagem. */
export const stretchView = (v: Rect, from: Size, to: Size, sx: number, sy: number): Rect => {
    let w = v.w * (to.w / from.w), h = v.h * (to.h / from.h); const k = Math.min(1, 1 / w, 1 / h); w *= k; h *= k;
    const along = (start: number, old: number, now: number, side: number) => (side > 0 ? start : side < 0 ? start + old - now : start + (old - now) / 2);
    return tidy({ x: along(v.x, v.w, w, sx), y: along(v.y, v.h, h, sy), w, h });
};

// ---------------------------------------------------------------- molduras com desenho

export type DrawnFrame = 'clip' | 'stack' | 'album' | 'post' | 'ring' | 'float' | 'polaroid' | 'phone' | 'laptop' | 'screen' | 'browser' | 'film' | 'gallery' | 'mat' | 'tape' | 'offset' | 'double' | 'corners' | 'neon' | 'stamp';
export type FrameId = DrawnFrame | MockupId;
export const FRAMES: { id: DrawnFrame; label: string; group: 'Fotografia' | 'Telas' | 'Destaque'; w: number; h: number; /** Cor inicial; sem ela, a de destaque do estilo. */ tint?: string }[] = [
    { id: 'polaroid', label: 'Polaroid', group: 'Fotografia', w: 340, h: 400, tint: '#ffffff' }, { id: 'tape', label: 'Fita adesiva', group: 'Fotografia', w: 420, h: 320, tint: '#ffffff' }, { id: 'film', label: 'Filme', group: 'Fotografia', w: 480, h: 320, tint: '#111318' }, { id: 'gallery', label: 'Quadro', group: 'Fotografia', w: 460, h: 360, tint: '#b08a3e' }, { id: 'mat', label: 'Exposição', group: 'Fotografia', w: 400, h: 460, tint: '#15171c' }, { id: 'stamp', label: 'Selo postal', group: 'Fotografia', w: 340, h: 420, tint: '#ffffff' },
    { id: 'clip', label: 'Pregador', group: 'Fotografia', w: 320, h: 420, tint: '#ffffff' }, { id: 'stack', label: 'Pilha de fotos', group: 'Fotografia', w: 440, h: 360, tint: '#ffffff' }, { id: 'album', label: 'Álbum', group: 'Fotografia', w: 440, h: 330, tint: '#8a6b45' },
    { id: 'phone', label: 'Celular', group: 'Telas', w: 250, h: 510, tint: '#15171c' }, { id: 'laptop', label: 'Notebook', group: 'Telas', w: 620, h: 370, tint: '#20232b' }, { id: 'screen', label: 'Monitor', group: 'Telas', w: 560, h: 420, tint: '#20232b' }, { id: 'browser', label: 'Navegador', group: 'Telas', w: 600, h: 400, tint: '#e9ecf2' }, { id: 'post', label: 'Publicação', group: 'Telas', w: 360, h: 520, tint: '#ffffff' },
    { id: 'offset', label: 'Fundo deslocado', group: 'Destaque', w: 440, h: 320 }, { id: 'double', label: 'Linha dupla', group: 'Destaque', w: 440, h: 320 }, { id: 'corners', label: 'Cantoneiras', group: 'Destaque', w: 440, h: 320 }, { id: 'neon', label: 'Neon', group: 'Destaque', w: 440, h: 320 }, { id: 'ring', label: 'Anel', group: 'Destaque', w: 340, h: 340 }, { id: 'float', label: 'Cartão flutuante', group: 'Destaque', w: 440, h: 320, tint: '#ffffff' },
];
const n2 = (v: number) => Math.round(v * 100) / 100;
/** Onde a foto fica e o que é desenhado atrás e na frente dela. */
export const frameArt = (id: FrameId, w: number, h: number, tint: string, key: string): { inner: Rect; radius: number; under: string; over: string } => {
    const m = Math.min(w, h), rect = (x: number, y: number, a: number, b: number, r: number, look: string) => `<rect x="${n2(x)}" y="${n2(y)}" width="${n2(Math.max(0, a))}" height="${n2(Math.max(0, b))}" rx="${n2(r)}" ${look}/>`, hair = 'fill="none" stroke="#0f172a" stroke-opacity=".14"';
    const pad = (l: number, t = l, r = l, b = t): Rect => ({ x: l, y: t, w: Math.max(4, w - l - r), h: Math.max(4, h - t - b) }), out = (inner: Rect, radius: number, under: string, over = '') => ({ inner, radius, under, over });
    switch (id) {
        case 'polaroid': return out(pad(m * 0.06, m * 0.06, m * 0.06, m * 0.2), 2, rect(0, 0, w, h, 4, `fill="${tint}"`) + rect(0.5, 0.5, w - 1, h - 1, 4, hair));
        case 'tape': { const s = m * 0.24, strip = (x: number, y: number, deg: number) => `<rect x="${n2(x - s / 2)}" y="${n2(y - s / 6)}" width="${n2(s)}" height="${n2(s / 3)}" fill="#f3e2a0" fill-opacity=".82" transform="rotate(${deg} ${n2(x)} ${n2(y)})"/>`; return out(pad(m * 0.045), 1, rect(0, 0, w, h, 2, `fill="${tint}"`) + rect(0.5, 0.5, w - 1, h - 1, 2, hair), strip(m * 0.05, m * 0.05, -42) + strip(w - m * 0.05, m * 0.05, 42)); }
        case 'film': { const band = h * 0.13, hole = band * 0.42, step = hole * 2.1, count = Math.max(2, Math.floor(w / step)), gap = w / count; return out(pad(band * 0.35, band), 3, rect(0, 0, w, h, 6, `fill="${tint}"`) + Array.from({ length: count }, (_, i) => [band / 2, h - band / 2].map(y => rect(gap * (i + 0.5) - hole / 2, y - hole / 2, hole, hole, hole * 0.25, 'fill="#fff" fill-opacity=".9"')).join('')).join('')); }
        case 'gallery': { const t = m * 0.09; return out(pad(t), 0, `<linearGradient id="${key}q" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></linearGradient>` + rect(0, 0, w, h, 2, `fill="${tint}"`) + rect(0, 0, w, h, 2, `fill="url(#${key}q)"`) + rect(t * 0.42, t * 0.42, w - t * 0.84, h - t * 0.84, 1, 'fill="none" stroke="#000" stroke-opacity=".28" stroke-width="1.5"'), rect(t, t, w - t * 2, h - t * 2, 0, 'fill="none" stroke="#000" stroke-opacity=".35" stroke-width="2"')); }
        case 'mat': { const t = m * 0.035, mat = m * 0.14; return out(pad(mat), 0, rect(0, 0, w, h, 1, `fill="${tint}"`) + rect(t, t, w - t * 2, h - t * 2, 0, 'fill="#faf9f6"'), rect(mat, mat, w - mat * 2, h - mat * 2, 0, 'fill="none" stroke="#000" stroke-opacity=".22"')); }
        case 'stamp': { const r = m * 0.028, bumps = (len: number) => Math.max(3, Math.round(len / (r * 3))), nx = bumps(w), ny = bumps(h), holes = [...Array.from({ length: nx + 1 }, (_, i) => [[(w / nx) * i, 0], [(w / nx) * i, h]]).flat(), ...Array.from({ length: ny - 1 }, (_, i) => [[0, (h / ny) * (i + 1)], [w, (h / ny) * (i + 1)]]).flat()]; return out(pad(m * 0.085), 0, `<mask id="${key}k"><rect width="${w}" height="${h}" fill="#fff"/>${holes.map(([x, y]) => `<circle cx="${n2(x)}" cy="${n2(y)}" r="${n2(r)}" fill="#000"/>`).join('')}</mask>` + rect(0, 0, w, h, 0, `fill="${tint}" mask="url(#${key}k)"`)); }
        case 'phone': { const t = m * 0.05, r = m * 0.17; return out(pad(t), r - t * 0.8, rect(0, 0, w, h, r, `fill="${tint}"`) + rect(1, 1, w - 2, h - 2, r, 'fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.5"'), rect(w * 0.36, t * 1.7, w * 0.28, m * 0.07, m * 0.035, `fill="${tint}"`)); }
        case 'laptop': { const base = h * 0.075, side = w * 0.09, t = m * 0.035, sh = h - base; return out({ x: side + t, y: t, w: w - (side + t) * 2, h: sh - t * 2 }, 3, rect(side, 0, w - side * 2, sh, m * 0.045, `fill="${tint}"`) + `<path d="M0 ${n2(sh)}H${n2(w)}V${n2(sh + base * 0.35)}Q${n2(w)} ${n2(h)} ${n2(w - base * 1.4)} ${n2(h)}H${n2(base * 1.4)}Q0 ${n2(h)} 0 ${n2(sh + base * 0.35)}Z" fill="#c3c8d2"/>` + rect(w * 0.42, sh, w * 0.16, base * 0.34, base * 0.17, 'fill="#9aa1ae"')); }
        case 'screen': { const foot = h * 0.2, t = m * 0.035, sh = h - foot; return out({ x: t, y: t, w: w - t * 2, h: sh - t * 2 }, 3, `<path d="M${n2(w * 0.43)} ${n2(sh)}L${n2(w * 0.41)} ${n2(h - m * 0.03)}H${n2(w * 0.59)}L${n2(w * 0.57)} ${n2(sh)}Z" fill="#a7adb9"/>` + rect(w * 0.32, h - m * 0.035, w * 0.36, m * 0.035, m * 0.017, 'fill="#c3c8d2"') + rect(0, 0, w, sh, m * 0.04, `fill="${tint}"`)); }
        case 'browser': { const bar = clamp(h * 0.09, 14, 44), d = bar * 0.13; return out({ x: 0, y: bar, w, h: h - bar }, 0, rect(0, 0, w, h, bar * 0.3, `fill="${tint}"`) + ['#ff5f57', '#febc2e', '#28c840'].map((c, i) => `<circle cx="${n2(bar * (0.5 + i * 0.42))}" cy="${n2(bar / 2)}" r="${n2(d)}" fill="${c}"/>`).join('') + rect(bar * 2, bar * 0.24, w - bar * 2.6, bar * 0.52, bar * 0.26, 'fill="#fff" fill-opacity=".85"'), rect(0.5, 0.5, w - 1, h - 1, bar * 0.3, hair)); }
        case 'offset': { const d = m * 0.07; return out({ x: 0, y: 0, w: w - d, h: h - d }, 0, rect(d, d, w - d, h - d, 0, `fill="${tint}"`)); }
        case 'double': { const d = m * 0.05; return out(pad(d * 1.5), 0, rect(1.5, 1.5, w - 3, h - 3, 0, `fill="none" stroke="${tint}" stroke-width="3"`) + rect(d * 0.75, d * 0.75, w - d * 1.5, h - d * 1.5, 0, `fill="none" stroke="${tint}" stroke-width="1.5"`)); }
        case 'corners': { const d = m * 0.045, s = m * 0.2, a = 2.5; return out(pad(d * 1.2), 0, '', `<path d="M${a} ${n2(s)}V${a}H${n2(s)}M${n2(w - s)} ${a}H${n2(w - a)}V${n2(s)}M${n2(w - a)} ${n2(h - s)}V${n2(h - a)}H${n2(w - s)}M${n2(s)} ${n2(h - a)}H${a}V${n2(h - s)}" fill="none" stroke="${tint}" stroke-width="5"/>`); }
        case 'neon': { const d = m * 0.03, r = m * 0.05; return out(pad(d * 1.6), r * 0.7, `<filter id="${key}w" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${n2(m * 0.03)}"/></filter>` + rect(d / 2, d / 2, w - d, h - d, r, `fill="none" stroke="${tint}" stroke-width="${n2(d * 1.4)}" filter="url(#${key}w)"`) + rect(d / 2, d / 2, w - d, h - d, r, `fill="none" stroke="${tint}" stroke-width="${n2(d * 0.7)}"`) + rect(d / 2, d / 2, w - d, h - d, r, 'fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.5"')); }
        case 'clip': { const t = m * 0.05, top = m * 0.13, cw = m * 0.07, ch = m * 0.2; return out({ x: t, y: top + t, w: w - t * 2, h: h - top - t * 3.4 }, 1, rect(2, top + 4, w - 2, h - top - 4, 2, 'fill="#0f172a" fill-opacity=".16"') + rect(0, top, w - 2, h - top - 4, 2, `fill="${tint}"`) + rect(0.5, top + 0.5, w - 3, h - top - 5, 2, hair), rect(w / 2 - cw / 2, 0, cw, ch, cw * 0.18, 'fill="#d9a968"') + rect(w / 2 - 1, 0, 2, ch, 0, 'fill="#7a5a2d" fill-opacity=".6"') + rect(w / 2 - cw * 0.6, ch * 0.42, cw * 1.2, cw * 0.3, 1, 'fill="#9aa3b2"')); }
        case 'stack': { const t = m * 0.045, b = { x: m * 0.05, y: m * 0.05, w: w - m * 0.1, h: h - m * 0.1 }, sheet = (deg: number, fill: string) => `<g transform="rotate(${deg} ${n2(w / 2)} ${n2(h / 2)})">${rect(b.x, b.y, b.w, b.h, 2, `fill="${fill}"`)}${rect(b.x, b.y, b.w, b.h, 2, hair)}</g>`; return out({ x: b.x + t, y: b.y + t, w: b.w - t * 2, h: b.h - t * 2 }, 1, sheet(-4, '#e3e7ee') + sheet(3, '#eef1f5') + sheet(0, tint)); }
        case 'album': { const d = m * 0.03, s = m * 0.15, corner = (x: number, y: number, a: number, b: number) => `<path d="M${n2(x)} ${n2(y)}H${n2(x + a * s)}L${n2(x)} ${n2(y + b * s)}Z" fill="${tint}"/><path d="M${n2(x + a * s * 0.16)} ${n2(y + b * s * 0.66)}L${n2(x + a * s * 0.66)} ${n2(y + b * s * 0.16)}" stroke="#fff" stroke-opacity=".3" stroke-width="1.5"/>`; return out(pad(d), 0, rect(d + 2, d + 3, w - d * 2, h - d * 2, 0, 'fill="#0f172a" fill-opacity=".18"'), corner(0, 0, 1, 1) + corner(w, 0, -1, 1) + corner(0, h, 1, -1) + corner(w, h, -1, -1)); }
        case 'post': { const bar = m * 0.17, foot = m * 0.25, r = m * 0.045, y = h - foot, k = m / 360, icon = (x: number, d: string) => `<path transform="translate(${n2(x)} ${n2(y + foot * 0.16)}) scale(${n2(k * 1.15)})" d="${d}" fill="none" stroke="#1f2433" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`; return out({ x: 0, y: bar, w, h: h - bar - foot }, 0, rect(0, 0, w, h, r, `fill="${tint}"`) + `<circle cx="${n2(bar * 0.56)}" cy="${n2(bar / 2)}" r="${n2(bar * 0.3)}" fill="#b9c0cd"/>` + rect(bar, bar * 0.3, w * 0.34, bar * 0.16, bar * 0.08, 'fill="#8a93a3"') + rect(bar, bar * 0.56, w * 0.22, bar * 0.13, bar * 0.06, 'fill="#c8ced8"') + [0, 1, 2].map(i => `<circle cx="${n2(w - bar * (0.35 + i * 0.16))}" cy="${n2(bar / 2)}" r="${n2(bar * 0.04)}" fill="#1f2433"/>`).join(''), icon(m * 0.045, 'M12 21C5 15 2 12 2 8a5 5 0 0 1 10-1.500A5 5 0 0 1 22 8c0 4-3 7-10 13Z') + icon(m * 0.15, 'M21 12a9 9 0 0 1-13.500 7.800L3 21l1.300-4.300A9 9 0 1 1 21 12Z') + icon(m * 0.255, 'M22 3 11 14M22 3l-7 19-4-8-8-4Z') + rect(m * 0.05, y + foot * 0.6, w * 0.56, foot * 0.09, foot * 0.045, 'fill="#8a93a3"') + rect(m * 0.05, y + foot * 0.77, w * 0.38, foot * 0.08, foot * 0.04, 'fill="#c8ced8"') + rect(0.5, 0.5, w - 1, h - 1, r, hair)); }
        case 'ring': { const d = m * 0.03; return out(pad(d * 2.2), m / 2, rect(d / 2, d / 2, w - d, h - d, m / 2, `fill="none" stroke="${tint}" stroke-width="${n2(d)}"`)); }
        case 'float': { const d = m * 0.05; return out(pad(d * 1.7, d * 1.3, d * 1.7, d * 2.1), m * 0.035, [3, 2, 1].map(i => rect(d * (1 - i * 0.28), d * (1 - i * 0.18), w - d * (2 - i * 0.56), h - d * (1.8 - i * 0.5), m * 0.07, 'fill="#0f172a" fill-opacity=".05"')).join('') + rect(d, d * 0.6, w - d * 2, h - d * 2, m * 0.055, `fill="${tint}"`)); }
        default: return mockupOf(id) ? mockupArt(id as MockupId, w, h, tint, key) : out({ x: 0, y: 0, w, h }, 0, '');
    }
};
/** Caixa em que a foto aparece, dentro do elemento. */
export const photoBox = (n: Pick<CanvasNode, 'w' | 'h' | 'img'>): Rect => (n.img?.frame ? frameArt(n.img.frame, n.w, n.h, '#ffffff', '').inner : { x: 0, y: 0, w: n.w, h: n.h });

// ---------------------------------------------------------------- mosaicos

const split = (d: 'r' | 'c', k: (MosaicSplit | number)[], s: number[] = k.map(() => 1)): MosaicSplit => ({ d, s, k });
const join = (d: 'r' | 'c', k: (MosaicSplit | number)[], s?: number[]) => (k.length === 1 ? k[0] : split(d, k, s));
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
/** Divide em faixas o mais iguais possível. */
const chunks = (list: number[], parts: number) => { const out: number[][] = []; let at = 0; for (let i = 0; i < parts; i++) { const size = Math.ceil((list.length - at) / (parts - i)); out.push(list.slice(at, at + size)); at += size; } return out.filter(part => part.length); };
const root = (node: MosaicSplit | number): MosaicSplit => (typeof node === 'number' ? split('r', [node]) : node);
export interface MosaicBar { path: number[]; index: number; axis: 'x' | 'y'; x: number; y: number; w: number; h: number; /** Tamanho somado dos dois lados, em px. */ span: number }
/** Caixas de cada foto e as divisórias que dá para arrastar. */
export const mosaicLayout = (m: NodeMosaic, w: number, h: number): { cells: Rect[]; bars: MosaicBar[] } => {
    const cells: Rect[] = [], bars: MosaicBar[] = [], gap = m.gap, edge = m.edge || 0;
    const walk = (node: MosaicSplit | number, box: Rect, path: number[]) => {
        if (typeof node === 'number') { cells[node] = box; return; }
        const row = node.d === 'r', total = node.s.reduce((a, b) => a + b, 0) || 1, room = Math.max(1, (row ? box.w : box.h) - gap * (node.k.length - 1)); let at = row ? box.x : box.y;
        node.k.forEach((child, i) => {
            const size = (room * node.s[i]) / total; walk(child, row ? { x: at, y: box.y, w: size, h: box.h } : { x: box.x, y: at, w: box.w, h: size }, [...path, i]); at += size;
            if (i < node.k.length - 1) { bars.push({ path, index: i, axis: row ? 'x' : 'y', ...(row ? { x: at, y: box.y, w: gap, h: box.h } : { x: box.x, y: at, w: box.w, h: gap }), span: (room * (node.s[i] + node.s[i + 1])) / total }); at += gap; }
        });
    };
    walk(m.tree, { x: edge, y: edge, w: Math.max(1, w - edge * 2), h: Math.max(1, h - edge * 2) }, []);
    return { cells, bars };
};
const at = (tree: MosaicSplit, path: number[], change: (node: MosaicSplit) => MosaicSplit): MosaicSplit => (path.length ? { ...tree, k: tree.k.map((child, i) => (i === path[0] && typeof child !== 'number' ? at(child, path.slice(1), change) : child)) } : change(tree));
/** Leva a divisória: `px` é o quanto ela andou. */
export const moveBar = (tree: MosaicSplit, bar: MosaicBar, px: number): MosaicSplit => at(tree, bar.path, node => { const a = node.s[bar.index], sum = a + node.s[bar.index + 1], next = clamp(a + (px / bar.span) * sum, sum * 0.08, sum * 0.92); return { ...node, s: node.s.map((v, i) => (i === bar.index ? next : i === bar.index + 1 ? sum - next : v)) }; });
export const evenBar = (tree: MosaicSplit, bar: MosaicBar): MosaicSplit => at(tree, bar.path, node => ({ ...node, s: node.s.map(() => 1) }));

export const MAX_MOSAIC = 16;
/** Composições para a quantidade de fotos. `ratios` são as proporções de cada uma. */
export const mosaicOptions = (n: number, ratios: number[] = []): { id: string; label: string; tree: MosaicSplit; /** Proporção ideal da caixa. */ ratio?: number }[] => {
    const all = range(0, n), rows = (parts: number) => join('c', chunks(all, parts).map(r => join('r', r))), cols = (parts: number) => join('r', chunks(all, parts).map(c => join('c', c))), rest = range(1, n), out: { id: string; label: string; tree: MosaicSplit; ratio?: number }[] = [], seen = new Set<string>();
    const add = (id: string, label: string, node: MosaicSplit | number, ratio?: number) => { const tree = root(node), key = JSON.stringify(tree); if (!seen.has(key)) { seen.add(key); out.push({ id, label, tree, ratio }); } };
    const side = Math.round(Math.sqrt(n)), many = rest.length > 4, block = (d: 'r' | 'c') => { const other = d === 'r' ? 'c' : 'r'; return many ? join(d, chunks(rest, 2).map(part => join(other, part))) : join(other, rest); };
    add('grid', 'Grade', rows(side || 1));
    if (n > 1) {
        add('left', 'Destaque à esquerda', split('r', [0, block('r')], [many ? 1.2 : 1.7, 1])); add('right', 'Destaque à direita', split('r', [block('r'), 0], [1, many ? 1.2 : 1.7])); add('top', 'Destaque no alto', split('c', [0, block('c')], [many ? 1.1 : 1.8, 1])); add('bottom', 'Destaque embaixo', split('c', [block('c'), 0], [1, many ? 1.1 : 1.8]));
        add('columns', 'Colunas', split('r', all)); add('rows', 'Faixas', split('c', all));
    }
    if (n > 2) {
        const third = chunks(rest, 2); add('middle', 'Destaque no centro', split('r', [join('c', third[0]), 0, join('c', third[1])], [1, 1.9, 1]));
        const golden = (list: number[], d: 'r' | 'c', flip: boolean): MosaicSplit | number => { if (list.length === 1) return list[0]; const [first, ...more] = list, next = golden(more, d === 'r' ? 'c' : 'r', d === 'c' ? !flip : flip); return flip ? split(d, [next, first], [1, 1.618]) : split(d, [first, next], [1.618, 1]); }; add('golden', 'Proporção áurea', golden(all.slice(0, n), 'r', false));
    }
    if (n > 3) {
        const pairs = chunks(all, Math.ceil(n / 2)); add('zigzag', 'Alternado', join('c', pairs.map((p, i) => join('r', p, p.length === 2 ? (i % 2 ? [1, 1.8] : [1.8, 1]) : undefined))));
        const lanes = chunks(all, n > 6 ? 4 : n > 4 ? 3 : 2); add('masonry', 'Desencontrado', join('r', lanes.map((c, i) => join('c', c, c.map((_, j) => ((i + j) % 2 ? 1 : 1.6))))));
        add('more', 'Colunas largas', cols(Math.max(2, side))); if (n > 5) add('wide', 'Grade larga', rows(Math.max(2, side - 1)));
    }
    if (n > 1 && ratios.length === n && ratios.every(r => r > 0)) {
        // Cada linha tem a altura que mostra as fotos inteiras.
        const goal = Math.max(1, Math.round(Math.sqrt(ratios.reduce((a, b) => a + b, 0) / 1.6))), lines = chunks(all, Math.min(n, goal)), sums = lines.map(l => l.reduce((a, i) => a + ratios[i], 0)); out.splice(1, 0, { id: 'whole', label: 'Fotos inteiras', tree: root(join('c', lines.map(l => join('r', l, l.map(i => ratios[i]))), sums.map(s => 1 / s))), ratio: 1 / sums.reduce((a, s) => a + 1 / s, 0) });
    }
    return out;
};
export const countOf = (tree: MosaicSplit | number): number => (typeof tree === 'number' ? 1 : tree.k.reduce<number>((sum, child) => sum + countOf(child), 0));
/** Troca a composição mantendo as fotos e o acabamento. */
export const withLayout = (m: NodeMosaic, tree: MosaicSplit): NodeMosaic => { const size = countOf(tree); return { ...m, tree, items: Array.from({ length: size }, (_, i) => m.items[i] || {}) }; };
/** Tira uma foto e fecha o espaço que ela ocupava. */
export const dropCell = (m: NodeMosaic, cell: number): NodeMosaic => {
    const prune = (node: MosaicSplit | number): MosaicSplit | number | null => { if (typeof node === 'number') return node === cell ? null : node > cell ? node - 1 : node; const kept = node.k.map((child, i) => ({ child: prune(child), s: node.s[i] })).filter((x): x is { child: MosaicSplit | number; s: number } => x.child !== null); return !kept.length ? null : kept.length === 1 ? kept[0].child : { d: node.d, s: kept.map(x => x.s), k: kept.map(x => x.child) }; };
    if (m.items.length < 2) return m; return { ...m, tree: root(prune(m.tree)!), items: m.items.filter((_, i) => i !== cell) };
};
export const swapCells = (m: NodeMosaic, a: number, b: number): NodeMosaic => ({ ...m, items: m.items.map((item, i) => (i === a ? m.items[b] : i === b ? m.items[a] : item)) });
/** Ponto da tela em coordenadas do elemento, mesmo girado. */
export const localPoint = (n: CanvasNode, p: Point): Point => { const a = (-(n.rot || 0) * Math.PI) / 180, dx = p.x - n.x - n.w / 2, dy = p.y - n.y - n.h / 2; return { x: dx * Math.cos(a) - dy * Math.sin(a) + n.w / 2, y: dx * Math.sin(a) + dy * Math.cos(a) + n.h / 2 }; };
const holds = (r: Rect, p: Point) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
export const cellOf = (n: CanvasNode, p: Point): number | null => { if (!n.mosaic) return null; const at = mosaicLayout(n.mosaic, n.w, n.h).cells.findIndex(c => holds(c, localPoint(n, p))); return at < 0 ? null : at; };
/** Ocupa quase todo o slide: é fundo, e fundo só muda quando a pessoa pede. */
export const isBackdrop = (nodes: CanvasNode[], n: CanvasNode, size: { w: number; h: number } = n): boolean => { const page = n.kind === 'frame' ? undefined : frameAt(nodes, n); return Boolean(page && size.w * size.h >= page.w * page.h * 0.6); };
/** Elemento que pode entrar numa moldura ao ser arrastado: só a foto comum. Mockups, molduras e recortes continuam como são. */
export const isLoosePhoto = (n?: CanvasNode) => Boolean(n && n.kind === 'image' && n.src && !n.img?.frame && !n.img?.mask && !n.img?.word);
/** Moldura ou parte de mosaico debaixo do ponto. `empty` limita às que ainda não têm foto nem ilustração e não estão cobertas por outro elemento. */
export const slotAt = (nodes: CanvasNode[], p: Point, empty: boolean, except?: string): { id: string; cell?: number } | null => {
    for (const n of [...nodes].reverse()) {
        if (n.id === except || n.locked || !holds({ x: 0, y: 0, w: n.w, h: n.h }, localPoint(n, p))) continue;
        if (n.kind === 'image' && !isBackdrop(nodes, n) && (empty ? !n.src && !n.img?.scene && !n.img?.art : !n.src || n.img?.frame || n.img?.mask)) return { id: n.id };
        if (n.kind === 'mosaic') { const cell = cellOf(n, p); if (cell !== null && (!empty || !n.mosaic!.items[cell]?.src) && !isBackdrop(nodes, n, mosaicLayout(n.mosaic!, n.w, n.h).cells[cell])) return { id: n.id, cell }; }
        if (empty && ['image', 'mosaic', 'table', 'chart', 'media', 'qr'].includes(n.kind)) return null;
    }
    return null;
};
/** Fotos soltas viram um mosaico no lugar delas; e o contrário. */
export const mosaicFrom = (nodes: CanvasNode[]): MosaicItem[] => [...nodes].filter(n => n.kind === 'image' && n.src).sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.h, b.h) / 2 ? a.x - b.x : a.y - b.y)).map(n => { const { mask: _m, radius: _r, border: _b, borderColor: _c, frame: _f, word: _w, ...look } = n.img || {}; return { src: n.src, original: n.original, img: { ...look, fit: undefined } }; });
export const partsOf = (n: CanvasNode, id: () => string): CanvasNode[] => { const m = n.mosaic!; return mosaicLayout(m, n.w, n.h).cells.map((c, i) => ({ c, item: m.items[i] })).filter(({ item }) => item?.src).map(({ c, item }) => { const a = ((n.rot || 0) * Math.PI) / 180, dx = c.x + c.w / 2 - n.w / 2, dy = c.y + c.h / 2 - n.h / 2; return { id: id(), kind: 'image', color: '#ffffff', rot: n.rot, opacity: n.opacity, x: n.x + n.w / 2 + dx * Math.cos(a) - dy * Math.sin(a) - c.w / 2, y: n.y + n.h / 2 + dx * Math.sin(a) + dy * Math.cos(a) - c.h / 2, w: c.w, h: c.h, src: item.src, original: item.original, img: { ...item.img, radius: m.radius || undefined, mask: m.mask } } as CanvasNode; }); };
