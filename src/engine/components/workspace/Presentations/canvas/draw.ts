/**
 * Desenho dos elementos em SVG. O mesmo desenho aparece no editor, nas miniaturas, na apresentação,
 * no PDF e no vídeo: o que se vê é o que sai.
 */
import { artSvg } from './art';
import { dashArray, wigglePath } from './backgrounds';
import { chartSvg } from './chart';
import { embeddedFonts, fontStack, loadFonts } from './fonts';
import { edgeGeom, strokePath, type Rect } from './geometry';
import { contrast, isHex, mix, readable } from './palette';
import { layersOf, lightOf, mockupArt, mockupOf, paperOf, printPlace, tileSteps, type Mockup } from './mockups';
import { frameArt, mosaicLayout } from './photo';
import { qrPaths } from './qr';
import { sceneArt } from './scenes';
import { shapePath } from './shapes';
import { guessPen, type Pen } from './letters';
import { youtubeId } from './media';
import { gridOf, numericColumn } from './table';
import type { CanvasData, CanvasEdge, CanvasNode, ImageLook, NodeTable, Para, Run } from './types';

export interface PagePreview { title: string; lines: { text: string; kind: 'h' | 'p' | 'li' }[] }
export interface DrawContext { /** Endereço → arquivo embutido, para gerar arquivos. */ images?: Map<string, string>; pages?: Map<string, PagePreview>; /** Diferencia os identificadores internos de cada cópia do desenho. */ scope?: string }

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const num = (value: number) => Math.round(value * 100) / 100;
const color = (value?: string, fallback = 'none') => (!value || value === 'transparent' ? 'none' : /^(#[0-9a-f]{3,8}|rgba?\([\d., %]+\)|[a-z]+)$/i.test(value) ? value : fallback);
export const seen = (value?: string) => Boolean(value) && value !== 'transparent';

// ---------------------------------------------------------------- texto

let pen: Pen | null = null;
const newPen = (): Pen => (typeof document === 'undefined' ? guessPen() : document.createElement('canvas').getContext('2d')!);
const measure = (text: string, font: string, letter: number) => {
    pen ||= newPen();
    if (pen.font !== font) pen.font = font;
    return pen.measureText(text).width + letter * [...text].length;
};
export const defaultSize = (n: Pick<CanvasNode, 'kind'>) => (n.kind === 'text' ? 22 : 15);
export const inkOf = (n: CanvasNode) => (n.kind === 'text' ? (isHex(n.color) ? n.color : '#0f172a') : n.textColor || (isHex(n.color) && n.fill !== 'glass' ? readable(n.color) : '#1f2937'));
/** Área do texto dentro do elemento. */
const textArea = (n: CanvasNode): Rect => {
    if (n.kind === 'text') { const p = n.back?.pad || 0; return { x: p, y: p, w: Math.max(8, n.w - p * 2), h: Math.max(8, n.h - p * 2) }; }
    if (n.kind === 'note') return { x: 16, y: 14, w: n.w - 32, h: n.h - 28 };
    const inset = n.shape === 'ellipse' ? 0.14 : n.shape === 'diamond' || n.shape === 'triangle' ? 0.24 : n.shape === 'poly' || n.shape === 'lib' ? 0.12 : 0;
    const x = inset ? n.w * inset : Math.min(16, n.w * 0.08), y = inset ? n.h * inset : Math.min(12, n.h * 0.08);
    return { x, y: n.shape === 'triangle' ? n.h * 0.42 : y, w: Math.max(8, n.w - x * 2), h: Math.max(8, n.shape === 'triangle' ? n.h * 0.52 : n.h - y * 2) };
};
interface Seg { text: string; x: number; width: number; run: Run }
interface Line { segs: Seg[]; x: number; y: number; width: number; size: number; mark?: { text: string; x: number; run: Run } }
export interface TextLayout { lines: Line[]; size: number; height: number; font: string; area: Rect }
const layouts = new WeakMap<CanvasNode, TextLayout>();
export const forgetLayouts = { version: 0 };
const versions = new WeakMap<TextLayout, number>();
const runFont = (n: CanvasNode, run: Run, size: number) => `${(run.i ?? n.italic) ? 'italic ' : ''}${(run.b ?? n.bold) ? 700 : 400} ${size}px ${fontStack(run.f || n.font)}`;
export const parasOf = (n: Pick<CanvasNode, 'rich' | 'text'>): Para[] => (n.rich?.length ? n.rich : (n.text || '').split('\n').map(t => ({ runs: [{ t }] })));

export const layoutText = (n: CanvasNode): TextLayout => {
    const known = layouts.get(n);
    if (known && versions.get(known) === forgetLayouts.version) return known;
    const area = textArea(n), size = n.fontSize || defaultSize(n), ratio = n.lh || 1.3, letterOf = (run: Run) => (n.letter || 0) * (run.z || size);
    const width = (text: string, run: Run) => measure(text, runFont(n, run, run.z || size), letterOf(run));
    const lines: Line[] = [], counters: number[] = [];
    let y = 0;
    parasOf(n).forEach((para, index) => {
        const list = para.list === 'none' ? undefined : para.list || n.list, level = para.level || 0, filled = para.runs.some(run => run.t.trim()), first = para.runs.find(run => run.t) || para.runs[0] || { t: '' }, biggest = first.z || size;
        if (index && para.before) y += para.before;
        counters.length = level + 1; if (list === 'number' && filled) counters[level] = (counters[level] || 0) + 1; else if (list !== 'number') counters[level] = 0;
        const indent = (list ? biggest * 1.35 : 0) + level * biggest * 1.1, room = Math.max(4, area.w - indent), align = para.align || n.align || (n.kind === 'shape' ? 'center' : 'left');
        const rows: { text: string; run: Run; w: number }[][] = [[]];
        let used = 0;
        para.runs.forEach(run => {
            const text = (n.upper ? run.t.toLocaleUpperCase('pt-BR') : run.t).replace(/\t/g, '    ');
            const put = (piece: string, w: number) => { const row = rows[rows.length - 1], tail = row[row.length - 1]; if (tail?.run === run) { tail.text += piece; tail.w += w; } else row.push({ text: piece, run, w }); used += w; };
            for (const word of text.split(/(?<=[ \n])/)) {
                if (!word) continue;
                const bare = word.replace(/[ \n]+$/, ''), w = width(bare, run);
                if (used && used + w > room + 0.5) { rows.push([]); used = 0; }
                if (w > room) for (const char of bare) { const cw = width(char, run); if (used && used + cw > room) { rows.push([]); used = 0; } put(char, cw); }
                else if (bare) put(bare, w);
                if (word.includes('\n')) { rows.push([]); used = 0; } else if (word !== bare) put(word.slice(bare.length), width(word.slice(bare.length), run));
            }
        });
        rows.forEach((row, r) => {
            const last = row[row.length - 1];
            if (last) { const trimmed = last.text.replace(/ +$/, ''); if (trimmed !== last.text) { last.text = trimmed; last.w = width(trimmed, last.run); } }
            const lineSize = Math.max(0, ...row.map(seg => seg.run.z || size)) || biggest, lead = lineSize * ratio, total = row.reduce((sum, seg) => sum + seg.w, 0), justify = align === 'justify' && (r < rows.length - 1 || Boolean(para.full));
            const start = area.x + indent + (align === 'center' ? (room - total) / 2 : align === 'right' ? room - total : 0), base = y + lead / 2 + lineSize * 0.35;
            let cursor = start;
            let segs: Seg[] = row.map(seg => { const x = cursor; cursor += seg.w; return { text: seg.text, x, width: seg.w, run: seg.run }; });
            if (justify) {
                const words = row.flatMap(seg => seg.text.split(/(?<= )/).map(text => ({ text, run: seg.run }))).filter(word => word.text), gaps = words.filter(word => word.text.endsWith(' ')).length;
                if (gaps) { const extra = (room - total) / gaps; cursor = start; segs = words.map(({ text, run }) => { const w = width(text, run), x = cursor; cursor += w + (text.endsWith(' ') ? extra : 0); return { text, x, width: w, run }; }); }
            }
            const line: Line = { segs, x: start, y: base, width: justify ? room : total, size: lineSize };
            if (list && !r && filled) line.mark = { text: list === 'number' ? `${counters[level]}.` : list === 'check' ? '✓' : level % 2 ? '–' : '•', x: start - biggest * (list === 'number' ? 1.35 : 1.1), run: { ...first, u: false, s: false } };
            lines.push(line); y += lead;
        });
    });
    const valign = n.valign || (n.kind === 'shape' ? 'middle' : 'top'), top = area.y + (valign === 'middle' ? (area.h - y) / 2 : valign === 'bottom' ? area.h - y : 0);
    lines.forEach(line => { line.y += top; });
    const layout = { lines, size, height: y, font: runFont(n, { t: '' }, size), area };
    layouts.set(n, layout); versions.set(layout, forgetLayouts.version);
    return layout;
};
/** Altura necessária para o texto caber na largura atual. */
export const textHeight = (n: CanvasNode) => Math.ceil(layoutText({ ...n }).height + (n.kind === 'text' ? (n.back?.pad || 0) * 2 : 28));

const textSvg = (n: CanvasNode, scope: string) => {
    if (!n.text) return '';
    const { lines, size } = layoutText(n), fill = inkOf(n), fx = n.effect, amount = fx?.amount ?? 50, tint = color(fx?.color, '#7c3aed');
    const style = `font-family="${esc(fontStack(n.font))}" font-size="${size}" font-weight="${n.bold ? 700 : 400}"${n.italic ? ' font-style="italic"' : ''}`;
    if (fx?.type === 'curve') {
        const text = lines.map(l => l.segs.map(seg => seg.text).join('')).join(' '), arc = Math.max(-100, Math.min(100, amount)) || 1, span = Math.min(n.w, Math.max(40, measure(text, layoutText(n).font, (n.letter || 0) * size))), angle = Math.abs(arc) / 100 * Math.PI, r = span / angle;
        const x1 = n.w / 2 - r * Math.sin(angle / 2), x2 = n.w - x1, rise = r * (1 - Math.cos(angle / 2)), y = arc > 0 ? n.h / 2 + rise / 2 + size * 0.3 : n.h / 2 - rise / 2 + size * 0.3;
        return `<path id="${scope}c" d="M${num(x1)} ${num(y)} A${num(r)} ${num(r)} 0 0 ${arc > 0 ? 1 : 0} ${num(x2)} ${num(y)}" fill="none"/><text ${style} fill="${fill}" text-anchor="middle"><textPath href="#${scope}c" startOffset="50%">${esc(text)}</textPath></text>`;
    }
    const span = (raw: string, left: number, y: number, run: Run, tinted: boolean) => {
        // O SVG descarta espaços no começo do trecho: a posição já sai descontada.
        const text = raw.replace(/^ +/, ''), x = text.length === raw.length ? left : left + measure(raw.slice(0, raw.length - text.length), runFont(n, run, run.z || size), (n.letter || 0) * (run.z || size));
        const z = run.z || size, deco = [(run.u ?? n.underline) && 'underline', (run.s ?? n.strike) && 'line-through'].filter(Boolean).join(' ');
        return `<text x="${num(x)}" y="${num(y)}"${run.f && run.f !== n.font ? ` font-family="${esc(fontStack(run.f))}"` : ''}${z !== size ? ` font-size="${num(z)}"` : ''}${run.b !== undefined ? ` font-weight="${run.b ? 700 : 400}"` : ''}${run.i !== undefined ? ` font-style="${run.i ? 'italic' : 'normal'}"` : ''}${n.letter ? ` letter-spacing="${num(n.letter * z)}"` : ''}${deco ? ` text-decoration="${deco}"` : ''}${tinted && run.c ? ` fill="${color(run.c, fill)}"` : ''}>${esc(text)}</text>`;
    };
    const body = (tinted: boolean) => lines.map(l => (l.mark ? span(l.mark.text, l.mark.x, l.y, l.mark.run, tinted) : '') + l.segs.filter(seg => seg.text.trim()).map(seg => span(seg.text, seg.x, l.y, seg.run, tinted)).join('')).join('');
    const copy = (attrs: string, dx = 0, dy = 0, tinted = false) => `<g ${style} style="white-space:pre" ${attrs}${dx || dy ? ` transform="translate(${num(dx)} ${num(dy)})"` : ''}>${body(tinted)}</g>`;
    const d = size * (0.02 + amount / 1000), main = copy(`fill="${fill}"`, 0, 0, true);
    switch (fx?.type) {
        case 'shadow': return copy(`fill="${fx.color ? tint : '#000'}" opacity=".35"`, d, d) + main;
        case 'lift': return `<filter id="${scope}l" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="${num(size * (0.03 + amount / 900))}"/></filter>${copy(`fill="#000" opacity=".45" filter="url(#${scope}l)"`, 0, size * 0.06)}${main}`;
        case 'hollow': return copy(`fill="none" stroke="${fill}" stroke-width="${num(size * (0.01 + amount / 1500))}" stroke-linejoin="round"`);
        case 'splice': return copy(`fill="${tint}"`, d, d) + copy(`fill="none" stroke="${fill}" stroke-width="${num(size * 0.03)}" stroke-linejoin="round"`);
        case 'echo': return copy(`fill="${fill}" opacity=".25"`, d * 2, d * 2) + copy(`fill="${fill}" opacity=".5"`, d, d) + main;
        case 'neon': return `<filter id="${scope}n" x="-30%" y="-40%" width="160%" height="180%"><feGaussianBlur stdDeviation="${num(size * (0.05 + amount / 500))}"/></filter>${copy(`fill="${fx.color ? tint : fill}" filter="url(#${scope}n)"`).repeat(2)}${main}`;
        case 'glitch': return copy('fill="#00e5ff"', -d * 0.8, 0) + copy('fill="#ff2bd6"', d * 0.8, 0) + main;
        case 'background': return lines.filter(l => l.width).map(l => `<rect x="${num(l.x - l.size * 0.28)}" y="${num(l.y - l.size * 0.95)}" width="${num(l.width + l.size * 0.56)}" height="${num(l.size * 1.28)}" rx="${num(size * amount / 160)}" fill="${tint}"/>`).join('') + main;
        default: return main;
    }
};

// ---------------------------------------------------------------- formas, imagens e conteúdo

const paint = (n: CanvasNode, scope: string) => (n.fill === 'gradient' ? { defs: `<linearGradient id="${scope}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color(n.color, '#7c3aed')}"/><stop offset="1" stop-color="${color(n.color2, '#22d3ee')}"/></linearGradient>`, fill: `url(#${scope}g)`, opacity: n.alpha ?? 1 } : { defs: '', fill: color(n.color), opacity: n.alpha ?? (n.fill === 'glass' ? 0.32 : 1) });
const outline = (n: CanvasNode) => { const w = n.strokeW || 0; return w && seen(n.strokeColor) ? ` stroke="${color(n.strokeColor)}" stroke-width="${w}"${n.strokeAlpha !== undefined ? ` stroke-opacity="${n.strokeAlpha}"` : ''}${n.strokeDash === 'dashed' ? ` stroke-dasharray="${w * 4} ${w * 3}"` : n.strokeDash === 'dotted' ? ` stroke-dasharray="0 ${w * 2.2}" stroke-linecap="round"` : ''} stroke-linejoin="round"` : ''; };
export const cornerOf = (n: Pick<CanvasNode, 'corner' | 'w' | 'h'>) => (n.corner === 'pill' ? Math.min(n.w, n.h) / 2 : n.corner === 'square' ? 0 : Math.min(16, n.w / 4, n.h / 4));
const shapeSvg = (n: CanvasNode, scope: string) => {
    const { defs, fill, opacity } = paint(n, scope), i = (n.strokeW || 0) / 2, w = n.w - i * 2, h = n.h - i * 2, look = `fill="${fill}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ''}${outline(n)}`;
    const poly = (points: string) => `<polygon points="${points.trim().split(/[\s,]+/).map(Number).filter(Number.isFinite).map((v, k) => num(i + (v / 100) * (k % 2 ? h : w))).join(' ')}" ${look}/>`;
    const body = n.shape === 'ellipse' ? `<ellipse cx="${n.w / 2}" cy="${n.h / 2}" rx="${Math.max(0, w / 2)}" ry="${Math.max(0, h / 2)}" ${look}/>` : n.shape === 'diamond' ? poly('50,0 100,50 50,100 0,50') : n.shape === 'triangle' ? poly('50,0 100,100 0,100') : n.shape === 'poly' && n.poly ? poly(n.poly)
        : n.shape === 'lib' ? `<path d="${shapePath(n.lib, w, h)}"${i ? ` transform="translate(${i} ${i})"` : ''} ${look}/>` : `<rect x="${i}" y="${i}" width="${Math.max(0, w)}" height="${Math.max(0, h)}" rx="${num(cornerOf(n))}" ${look}/>`;
    return defs + body;
};

const filterOf = (look: ImageLook, id: string) => {
    const steps: string[] = [], linear = (slope: number, intercept: number) => `<feComponentTransfer>${['R', 'G', 'B'].map(c => `<feFunc${c} type="linear" slope="${num(slope)}" intercept="${num(intercept)}"/>`).join('')}</feComponentTransfer>`;
    if (look.brightness !== undefined && look.brightness !== 1) steps.push(linear(look.brightness, 0));
    if (look.contrast !== undefined && look.contrast !== 1) steps.push(linear(look.contrast, (1 - look.contrast) / 2));
    if (look.saturate !== undefined && look.saturate !== 1) steps.push(`<feColorMatrix type="saturate" values="${look.saturate}"/>`);
    if (look.warm) steps.push(`<feComponentTransfer><feFuncR type="linear" slope="${num(1 + look.warm * 0.25)}"/><feFuncB type="linear" slope="${num(1 - look.warm * 0.25)}"/></feComponentTransfer>`);
    if (look.hue) steps.push(`<feColorMatrix type="hueRotate" values="${look.hue}"/>`);
    if (look.gray) steps.push(`<feColorMatrix type="saturate" values="${num(1 - look.gray)}"/>`);
    if (look.sepia) { const k = look.sepia, m = [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131].map((v, i) => num(v * k + (i % 4 === 0 ? 1 - k : 0))); steps.push(`<feColorMatrix type="matrix" values="${m.slice(0, 3).join(' ')} 0 0 ${m.slice(3, 6).join(' ')} 0 0 ${m.slice(6).join(' ')} 0 0 0 0 0 1 0"/>`); }
    if (look.duo) { const channel = (hex: string, k: number) => num(parseInt(hex.slice(1 + k * 2, 3 + k * 2), 16) / 255 || 0); steps.push(`<feColorMatrix type="matrix" values=".3 .6 .1 0 0 .3 .6 .1 0 0 .3 .6 .1 0 0 0 0 0 1 0"/><feComponentTransfer>${['R', 'G', 'B'].map((c, k) => `<feFunc${c} type="table" tableValues="${channel(look.duo![0], k)} ${channel(look.duo![1], k)}"/>`).join('')}</feComponentTransfer>`); }
    if (look.blur) steps.push(`<feGaussianBlur stdDeviation="${look.blur}"/>`);
    return steps.length ? `<filter id="${id}" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">${steps.join('')}</filter>` : '';
};
/** Palavra esticada até ocupar a caixa: a foto aparece dentro das letras. */
const wordShape = (word: string, box: Rect, font: string | undefined, attrs: string) => {
    pen ||= newPen(); pen.font = `700 100px ${fontStack(font)}`;
    const m = pen.measureText(word), wide = Math.max(1, m.actualBoundingBoxLeft + m.actualBoundingBoxRight), tall = Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent), kx = box.w / wide, ky = box.h / tall;
    return `<text transform="translate(${num(box.x + m.actualBoundingBoxLeft * kx)} ${num(box.y + m.actualBoundingBoxAscent * ky)}) scale(${kx.toFixed(4)} ${ky.toFixed(4)})" font-family="${esc(fontStack(font))}" font-weight="700" font-size="100" ${attrs}>${esc(word)}</text>`;
};
/** Largura sobre a altura de uma palavra, para a caixa nascer sem deformar. */
export const wordRatio = (word: string, font?: string) => { pen ||= newPen(); pen.font = `700 100px ${fontStack(font)}`; const m = pen.measureText(word); return Math.max(0.2, (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)); };
/** Paisagem simples no lugar da foto que ainda não foi escolhida. */
const blank = (b: Rect, scope: string) => { const x = (k: number) => num(b.x + b.w * k), y = (k: number) => num(b.y + b.h * k), r = Math.min(b.w, b.h); return `<defs><linearGradient id="${scope}v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd3f5"/><stop offset="1" stop-color="#e6f5fd"/></linearGradient></defs><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="url(#${scope}v)"/><circle cx="${x(0.74)}" cy="${y(0.27)}" r="${num(r * 0.09)}" fill="#fff"/><path d="M${x(0)} ${y(0.72)}Q${x(0.28)} ${y(0.42)} ${x(0.58)} ${y(0.74)}T${x(1)} ${y(0.62)}V${y(1)}H${x(0)}Z" fill="#8ccf9b"/><path d="M${x(0)} ${y(0.88)}Q${x(0.35)} ${y(0.68)} ${x(1)} ${y(0.9)}V${y(1)}H${x(0)}Z" fill="#5fb377"/>`; };
const imageSvg = (src: string | undefined, box: Rect, look: ImageLook, scope: string, ctx: DrawContext, font?: string) => {
    const href = esc(src && (ctx.images?.get(src) || src)), filter = filterOf(look, `${scope}f`), filtered = filter ? ` filter="url(#${scope}f)"` : '';
    const mask = look.word ? wordShape(look.word, box, font, '') : look.mask === 'ellipse' ? `<ellipse cx="${box.x + box.w / 2}" cy="${box.y + box.h / 2}" rx="${box.w / 2}" ry="${box.h / 2}"/>` : look.mask ? `<path transform="translate(${box.x} ${box.y})" d="${shapePath(look.mask, box.w, box.h)}"/>` : `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="${num(Math.min(look.radius || 0, box.w / 2, box.h / 2))}"/>`;
    const crop = look.crop, nw = look.nw || 0, nh = look.nh || 0, slice = look.fit === 'contain' ? 'xMidYMid meet' : 'xMidYMid slice';
    const picture = !src ? (look.art ? (crop && nw && nh ? `<svg x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" viewBox="${num(crop.x * nw)} ${num(crop.y * nh)} ${num(crop.w * nw)} ${num(crop.h * nh)}" preserveAspectRatio="${slice}">${artSvg({ x: 0, y: 0, w: nw, h: nh }, look.art, scope, true)}</svg>` : artSvg(box, look.art, scope, look.fit === 'contain')) : look.scene ? sceneArt(box, look.scene, scope) : blank(box, scope)) : crop && nw && nh ? `<svg x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" viewBox="${num(crop.x * nw)} ${num(crop.y * nh)} ${num(crop.w * nw)} ${num(crop.h * nh)}" preserveAspectRatio="${slice}"><image href="${href}" width="${nw}" height="${nh}"${filtered}/></svg>` : `<image href="${href}" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" preserveAspectRatio="${slice}"${filtered}/>`;
    const flip = look.flipX || look.flipY ? ` transform="translate(${look.flipX ? box.x * 2 + box.w : 0} ${look.flipY ? box.y * 2 + box.h : 0}) scale(${look.flipX ? -1 : 1} ${look.flipY ? -1 : 1})"` : '';
    const border = !look.border ? '' : look.word ? wordShape(look.word, box, font, `fill="none" stroke="${color(look.borderColor, '#ffffff')}" stroke-width="${look.border}" vector-effect="non-scaling-stroke"`) : mask.replace('/>', ` fill="none" stroke="${color(look.borderColor, '#ffffff')}" stroke-width="${look.border}"/>`);
    return `<defs>${filter}<clipPath id="${scope}m">${mask}</clipPath></defs><g clip-path="url(#${scope}m)"><g${flip}>${picture}</g></g>${border}`;
};

const grow = (b: Rect, k: number): Rect => ({ x: b.x - b.w * k, y: b.y - b.h * k, w: b.w * (1 + k * 2), h: b.h * (1 + k * 2) });
/** Lugar da estampa enquanto não há arte. */
const printMark = (b: Rect, tint: string) => { const ink = isHex(tint) ? readable(tint) : '#111827', s = Math.min(b.w, b.h), x = b.x + b.w / 2, y = b.y + b.h / 2; return `<g opacity=".42"><rect x="${num(b.x)}" y="${num(b.y)}" width="${num(b.w)}" height="${num(b.h)}" rx="${num(s * 0.06)}" fill="none" stroke="${ink}" stroke-width="${num(Math.max(0.6, s * 0.012))}" stroke-dasharray="${num(s * 0.05)} ${num(s * 0.04)}"/><circle cx="${num(x - s * 0.1)}" cy="${num(y - s * 0.08)}" r="${num(s * 0.05)}" fill="${ink}"/><path d="M${num(x - s * 0.24)} ${num(y + s * 0.17)}L${num(x - s * 0.08)} ${num(y)}L${num(x + s * 0.02)} ${num(y + s * 0.09)}L${num(x + s * 0.11)} ${num(y - s * 0.04)}L${num(x + s * 0.24)} ${num(y + s * 0.17)}Z" fill="${ink}"/></g>`; };
/** Com a medida do arquivo, a arte mantém a proporção até em SVG sem área definida. */
const WHOLE = { x: 0, y: 0, w: 1, h: 1 };
/** Produto com as imagens aplicadas, recortadas pelo contorno da peça. Luz, dobras e costuras ficam por cima. */
const mockupSvg = (n: CanvasNode, look: ImageLook, mock: Mockup, scope: string, ctx: DrawContext) => {
    const tint = color(look.frameColor, mock.tint), art = mockupArt(mock.id, n.w, n.h, tint, scope, look.finish !== 'flat'), list = layersOf(n), light = ctx.images?.get(lightOf(mock.id)); if (light) art.over = art.over.replace(lightOf(mock.id), () => esc(light)); if (!list.length) return `${art.under}${printMark(mock.full ? grow(art.inner, -0.12) : art.inner, paperOf(mock.id, tint))}${art.over}`;
    const own = `<rect x="${num(art.inner.x)}" y="${num(art.inner.y)}" width="${num(art.inner.w)}" height="${num(art.inner.h)}" rx="${num(Math.min(art.radius, art.inner.w / 2, art.inner.h / 2))}"/>`, clip = (id: string, parts?: string[]) => `<clipPath id="${scope}${id}">${parts?.join('') || own}</clipPath>`;
    const images = list.map((p, i) => {
        const s = p.spot || {}, { box, r } = printPlace(art, p), key = `${scope}p${i}`, base: ImageLook = i ? { nw: p.nw, nh: p.nh, flipX: p.flipX, flipY: p.flipY } : look, tiles = s.mode === 'tile' ? tileSteps(art.whole, box, s) : null, z = tiles?.zoom || 1, at = tiles ? { x: -box.w * z / 2, y: -box.h * z / 2, w: box.w * z, h: box.h * z } : box, cx = num(box.x + box.w / 2), cy = num(box.y + box.h / 2);
        const picture = imageSvg(p.src, at, { ...base, fit: s.mode === 'full' ? undefined : 'contain', crop: p.crop || (p.nw && p.nh ? WHOLE : undefined) }, key, ctx, n.font);
        const body = tiles ? `<defs><g id="${key}u">${picture}</g></defs><g transform="translate(${cx} ${cy})${r ? ` rotate(${num(r)})` : ''}">${tiles.at.map(([x, y]) => `<use href="#${key}u" x="${num(x)}" y="${num(y)}"/>`).join('')}</g>` : r ? `<g transform="rotate(${num(r)} ${cx} ${cy})">${picture}</g>` : picture;
        return `<g clip-path="url(#${scope}${!s.mode || s.mode === 'area' ? 'ka' : 'kb'})">${body}</g>`;
    }).join('');
    return `${art.under}<defs>${clip('ka', art.body?.slice(0, 1))}${clip('kb', art.body)}</defs>${images}${art.over}`;
};
const photoSvg = (n: CanvasNode, scope: string, ctx: DrawContext) => {
    const look = n.img || {}; if (!look.frame) return imageSvg(n.src, { x: 0, y: 0, w: n.w, h: n.h }, look, scope, ctx, n.font);
    const mock = mockupOf(look.frame); if (mock) return mockupSvg(n, look, mock, scope, ctx);
    const art = frameArt(look.frame, n.w, n.h, color(look.frameColor, '#7c3aed'), scope); return `${art.under}${imageSvg(n.src, art.inner, { ...look, radius: look.radius || art.radius }, scope, ctx, n.font)}${art.over}`;
};
const mosaicSvg = (n: CanvasNode, scope: string, ctx: DrawContext) => {
    const m = n.mosaic!, { cells } = mosaicLayout(m, n.w, n.h), edge = m.edge || 0;
    return `${seen(n.color) ? `<rect width="${n.w}" height="${n.h}" rx="${num((m.radius || 0) + (m.radius ? edge : 0))}" fill="${color(n.color, '#ffffff')}" fill-opacity="${n.alpha ?? 1}"/>` : ''}${cells.map((cell, i) => { const item = m.items[i] || {}; return imageSvg(item.src, cell, { ...item.img, radius: m.radius, mask: m.mask, border: undefined }, `${scope}${i}_`, ctx); }).join('')}`;
};
const qrSvg = (n: CanvasNode, scope: string, ctx: DrawContext) => {
    const q = n.qr!, call = ['bottom', 'top', 'bubble'].includes(q.frame), band = call ? Math.min(n.h * 0.17, n.w * 0.21) : 0, tail = q.frame === 'bubble' ? band * 0.42 : 0, tint = color(q.tint || n.color, '#111827'), m = Math.min(n.w, n.h - band - tail), rim = call ? m * 0.03 : 0;
    const x = (n.w - m) / 2, y = q.frame === 'bottom' || q.frame === 'bubble' ? 0 : n.h - m, ground = q.bg && seen(q.bg) ? color(q.bg, '#ffffff') : '', quiet = q.frame === 'corners' ? 0.1 : call ? 0.085 : q.frame === 'card' ? 0.1 : 0.07, side = m * (1 - quiet * 2), qx = x + m * quiet, qy = y + m * quiet; let paths: ReturnType<typeof qrPaths>;
    try { paths = qrPaths(q, qx, qy, side); } catch { return `<rect width="${n.w}" height="${n.h}" rx="12" fill="#fee2e2"/>${label('Conteúdo longo demais', n.w / 2, n.h / 2, Math.min(18, n.w / 14), '#991b1b', 'text-anchor="middle"')}`; }
    const { defs, fill } = paint({ ...n, fill: n.fill === 'gradient' ? 'gradient' : undefined }, scope), round = q.frame === 'none' || q.frame === 'corners' ? m * 0.03 : m * 0.07, body = m + band;
    // Degradê no tamanho do código inteiro, para não recomeçar em cada ponto.
    const shade = defs.replace('x1="0" y1="0" x2="1" y2="1"', `gradientUnits="userSpaceOnUse" x1="${num(qx)}" y1="${num(qy)}" x2="${num(qx + side)}" y2="${num(qy + side)}"`), top = q.frame === 'top' ? y - band : y;
    const shell = call ? `<rect x="${num(x)}" y="${num(top)}" width="${num(m)}" height="${num(body)}" rx="${num(round)}" fill="${tint}"/>${tail ? `<path d="M${num(n.w / 2 - tail)} ${num(top + body - 1)}H${num(n.w / 2 + tail)}L${num(n.w / 2)} ${num(n.h)}Z" fill="${tint}"/>` : ''}<rect x="${num(x + rim)}" y="${num(y + rim)}" width="${num(m - rim * 2)}" height="${num(m - rim * 2)}" rx="${num(round * 0.7)}" fill="${ground || '#ffffff'}"/>` : ground ? `<rect x="${num(x)}" y="${num(y)}" width="${num(m)}" height="${num(m)}" rx="${num(round)}" fill="${ground}"/>${q.frame === 'card' ? `<rect x="${num(x + 1)}" y="${num(y + 1)}" width="${num(m - 2)}" height="${num(m - 2)}" rx="${num(round)}" fill="none" stroke="${tint}" stroke-width="${num(m * 0.012)}"/>` : ''}` : q.frame === 'card' ? `<rect x="${num(x + 1)}" y="${num(y + 1)}" width="${num(m - 2)}" height="${num(m - 2)}" rx="${num(round)}" fill="none" stroke="${tint}" stroke-width="${num(m * 0.012)}"/>` : '';
    const aim = q.frame === 'corners' ? (() => { const a = m * 0.022, l = m * 0.2, w = m * 0.022; return `<path d="M${num(x + a)} ${num(y + l)}V${num(y + a)}H${num(x + l)}M${num(x + m - l)} ${num(y + a)}H${num(x + m - a)}V${num(y + l)}M${num(x + m - a)} ${num(y + m - l)}V${num(y + m - a)}H${num(x + m - l)}M${num(x + l)} ${num(y + m - a)}H${num(x + a)}V${num(y + m - l)}" fill="none" stroke="${tint}" stroke-width="${num(w)}" stroke-linecap="round" stroke-linejoin="round"/>`; })() : '';
    const words = call && q.call?.trim() ? (() => { const text = q.call!.trim(), base = band * 0.5, wide = measure(text, `700 ${base}px ${fontStack(n.font)}`, 0), size = Math.min(base, (base * m * 0.88) / Math.max(1, wide)); return label(text, n.w / 2, (q.frame === 'top' ? top + rim + (band - rim) / 2 : y + m - rim + (band + rim) / 2) + size * 0.34, size, isHex(tint) ? readable(tint) : '#ffffff', 'text-anchor="middle" font-weight="700"', n.font); })() : '';
    const h = paths.hole, logo = q.logo && h ? (() => { const cx = qx + side / 2, cy = qy + side / 2, d = h * 0.86; return `<image href="${esc(ctx.images?.get(q.logo) || q.logo)}" x="${num(cx - d / 2)}" y="${num(cy - d / 2)}" width="${num(d)}" height="${num(d)}" preserveAspectRatio="xMidYMid meet"/>`; })() : '';
    return `<defs>${shade}</defs>${shell}${aim}<path d="${paths.dots}" fill="${fill}"/><path d="${paths.eyes}" fill="${q.eyeColor ? color(q.eyeColor, '#111827') : fill}" fill-rule="evenodd"/>${logo}${words}`;
};
const backSvg = (n: CanvasNode) => { const b = n.back; if (!b) return ''; const i = (b.lineW || 0) / 2; return `<rect x="${i}" y="${i}" width="${num(Math.max(0, n.w - i * 2))}" height="${num(Math.max(0, n.h - i * 2))}" rx="${num(Math.min(b.radius || 0, n.w / 2, n.h / 2))}" fill="${color(b.color)}" fill-opacity="${b.opacity ?? 1}"${b.lineW && seen(b.line) ? ` stroke="${color(b.line)}" stroke-width="${b.lineW}"` : ''}/>`; };

const label = (text: string, x: number, y: number, size: number, fill: string, extra = '', family?: string) => `<text x="${num(x)}" y="${num(y)}" font-family="${esc(fontStack(family))}" font-size="${num(size)}" fill="${fill}" ${extra}>${esc(text)}</text>`;
const clip = (text: string, width: number, size: number, family?: string, bold = false) => { const font = `${bold ? 700 : 400} ${size}px ${fontStack(family)}`; if (measure(text, font, 0) <= width) return text; let out = text; while (out.length > 1 && measure(`${out}…`, font, 0) > width) out = out.slice(0, -1); return `${out.trimEnd()}…`; };
const chartOf = (n: CanvasNode) => chartSvg(n, { num, text: (value, x, y, size, fill, extra = '') => label(value, x, y, size, fill, extra, n.font), clip: (value, width, size, bold) => clip(value, width, size, n.font, bold), width: (value, size, bold) => measure(value, `${bold ? 700 : 400} ${size}px ${fontStack(n.font)}`, 0) });
export interface TableCell { r: number; c: number; rs: number; cs: number; x: number; y: number; w: number; h: number; text: string; lines: string[]; head: boolean; last: boolean; bg?: string; bgAlpha?: number; color: string; align: 'left' | 'center' | 'right'; bold: boolean; italic: boolean; size: number; font?: string }
const wrapCell = (text: string, width: number, size: number, family: string | undefined, bold: boolean) => {
    const font = `${bold ? 700 : 400} ${size}px ${fontStack(family)}`, out: string[] = [];
    text.split('\n').forEach(part => { let line = ''; part.split(/\s+/).filter(Boolean).forEach(word => {
        const next = line ? `${line} ${word}` : word; if (measure(next, font, 0) <= width) { line = next; return; }
        if (line) out.push(line); line = word;
        while (line.length > 1 && measure(line, font, 0) > width) { let cut = line.length - 1; while (cut > 1 && measure(line.slice(0, cut), font, 0) > width) cut--; out.push(line.slice(0, cut)); line = line.slice(cut); }
    }); out.push(line); });
    return out;
};
/** Largura pelo texto mais comprido; o que está em células mescladas não conta. */
const autoWidths = (n: CanvasNode) => {
    const t = n.table!, grid = gridOf(t), joined = new Set((t.merges || []).filter(m => m.cs > 1).map(m => `${m.r}:${m.c}`));
    return t.columns.map((_, c) => { let wide = 50; grid.forEach((row, r) => { if (!joined.has(`${r}:${c}`)) (row[c] || '').split('\n').forEach(line => { if (line) wide = Math.max(wide, measure(line.slice(0, 60), `${(!r && !t.noHead) || t.cells?.[`${r}:${c}`]?.bold || (t.footer && r === grid.length - 1) ? 700 : 400} 18px ${fontStack(t.cells?.[`${r}:${c}`]?.font || n.font)}`, 0)); }); }); return Math.min(380, wide) + 26; });
};
/** Medidas de cada célula: as mesmas no editor, na apresentação e nos arquivos. */
export const tableLayout = (n: CanvasNode): { xs: number[]; ys: number[]; cells: TableCell[]; need: number[] } => {
    const t = n.table!, grid = gridOf(t), R = grid.length, C = t.columns.length, head = isHex(n.color) ? n.color : '#4f46e5', ink = n.textColor || '#1f2433';
    const edges = (list: number[], total: number) => { const sum = list.reduce((a, b) => a + b, 0) || 1; return list.reduce((out, v) => [...out, out[out.length - 1] + (v * total) / sum], [0]); };
    const xs = edges(t.widths?.length === C ? t.widths : autoWidths(n), n.w), ys = edges(t.heights?.length === R ? t.heights : grid.map(() => 1), n.h);
    const base = Math.min(n.fontSize || 18, Math.min(...grid.map((_, r) => ys[r + 1] - ys[r])) * 0.5), covered = new Set<string>(), merges = new Map((t.merges || []).map(m => [`${m.r}:${m.c}`, m]));
    merges.forEach(m => { for (let r = m.r; r < m.r + m.rs; r++) for (let c = m.c; c < m.c + m.cs; c++) if (r !== m.r || c !== m.c) covered.add(`${r}:${c}`); });
    const numeric = t.columns.map((_, c) => (t.right ? t.right.includes(c) : numericColumn(t, c))), half = Math.max(0, t.gap || 0) / 2, cells: TableCell[] = [], need = grid.map(() => 0);
    grid.forEach((row, r) => row.slice(0, C).forEach((text, c) => {
        if (covered.has(`${r}:${c}`)) return;
        const m = merges.get(`${r}:${c}`) || { rs: 1, cs: 1 }, look = t.cells?.[`${r}:${c}`] || {}, isHead = !r && !t.noHead, last = Boolean(t.footer) && r === R - 1, x = xs[c] + (c ? half : 0), y = ys[r] + (r ? half : 0), w = Math.max(4, xs[Math.min(C, c + m.cs)] - (c + m.cs < C ? half : 0) - x), h = Math.max(4, ys[Math.min(R, r + m.rs)] - (r + m.rs < R ? half : 0) - y), font = look.font || n.font, size = look.size ? Math.min(look.size, h * 0.8) : base, bold = look.bold ?? (isHead || last), bg = look.bg || (isHead && t.look !== 'clean' ? head : undefined);
        let lines = text ? wrapCell(text, Math.max(8, w - 20), size, font, bold) : [];
        if (m.rs === 1) need[r] = Math.max(need[r], lines.length * size * 1.25 + size * 0.7 + (ys[r + 1] - ys[r] - h));
        const fit = Math.max(1, Math.floor((h - 2) / (size * 1.25))); if (lines.length > fit) { lines = lines.slice(0, fit); lines[fit - 1] = clip(`${lines[fit - 1]}…`, w - 20, size, font, bold); }
        cells.push({ r, c, rs: m.rs, cs: m.cs, x, y, w, h, text, lines, head: isHead, last, bg, bgAlpha: look.bg ? look.bgAlpha : undefined, color: look.color || (bg && isHex(bg) ? (look.bg ? (contrast(ink, bg) >= 4 ? ink : readable(bg)) : readable(bg)) : ink), align: look.align || (numeric[c] ? 'right' : 'left'), bold, italic: Boolean(look.italic), size, ...(look.font ? { font } : {}) });
    }));
    return { xs, ys, cells, need };
};
/** Aumenta as linhas em que o texto não cabe. */
export const fitTable = (n: CanvasNode): CanvasNode => { if (!n.table) return n; const { ys, need } = tableLayout(n), now = need.map((_, r) => ys[r + 1] - ys[r]), next = now.map((h, r) => Math.max(h, need[r])); return next.some((h, r) => h > now[r] + 1) ? { ...n, h: num(next.reduce((a, b) => a + b, 0)), table: { ...n.table, heights: next.map(num) } } : n; };
/** Troca o conteúdo: linhas novas aumentam a altura, e o texto comprido também. */
export const withTable = (n: CanvasNode, table: NodeTable): CanvasNode => { const tall = (t: NodeTable) => t.heights?.reduce((a, b) => a + b, 0) || gridOf(t).length, same = Boolean(table.heights) === Boolean(n.table!.heights), k = same ? tall(table) / tall(n.table!) : gridOf(table).length / gridOf(n.table!).length; return fitTable({ ...n, h: num(n.h * k), table }); };
const tableSvg = (n: CanvasNode, scope: string) => {
    if (!n.table?.columns.length) return '';
    const t = n.table, { cells, ys } = tableLayout(n), head = isHex(n.color) ? n.color : '#4f46e5', ink = n.textColor || '#1f2433', look = t.look || 'lines', bleed = t.gap ? 0 : 0.4, line = `stroke="${t.line || ink}" stroke-opacity="${t.line ? 1 : look === 'grid' ? 0.28 : 0.15}"`, out: string[] = [`<defs><clipPath id="${scope}t"><rect width="${n.w}" height="${n.h}" rx="${t.gap === undefined ? 6 : 0}"/></clipPath></defs><g clip-path="url(#${scope}t)">`];
    cells.forEach(cell => { const { r, x, y, w, h } = cell, fill = cell.bg || (cell.last || (look === 'bands' && (r - (t.noHead ? 0 : 1)) % 2 === 1) ? head : ''); if (fill) out.push(`<rect x="${num(x)}" y="${num(y)}" width="${num(w + bleed)}" height="${num(h + bleed)}" fill="${fill}"${cell.bg ? (cell.bgAlpha !== undefined ? ` fill-opacity="${cell.bgAlpha}"` : '') : ` fill-opacity="${cell.last ? 0.14 : 0.07}"`}/>`); });
    cells.forEach(({ r, x, y, w, h, bg }) => {
        if (look === 'grid') out.push(`<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" fill="none" ${line}/>`);
        else if (r && look !== 'clean' && look !== 'bands' && !(r === 1 && !t.noHead && !bg)) out.push(`<line x1="${num(x)}" x2="${num(x + w)}" y1="${num(y)}" y2="${num(y)}" ${line}/>`);
    });
    if (look === 'clean' && !t.noHead) out.push(`<line x2="${n.w}" y1="${num(ys[1])}" y2="${num(ys[1])}" stroke="${head}" stroke-width="2"/>`);
    out.push('</g>');
    cells.forEach(cell => cell.lines.forEach((text, i) => { if (text) out.push(label(text, cell.align === 'right' ? cell.x + cell.w - 10 : cell.align === 'center' ? cell.x + cell.w / 2 : cell.x + 10, cell.y + cell.h / 2 + (i - (cell.lines.length - 1) / 2) * cell.size * 1.25 + cell.size * 0.35, cell.size, cell.color, `${cell.align === 'left' ? '' : `text-anchor="${cell.align === 'right' ? 'end' : 'middle'}" `}${cell.bold ? 'font-weight="700" ' : ''}${cell.italic ? 'font-style="italic"' : ''}`, cell.font || n.font)); }));
    return out.join('');
};
const pageSvg = (n: CanvasNode, scope: string, ctx: DrawContext) => {
    const page = ctx.pages?.get(n.pageId || ''), out = [`<defs><clipPath id="${scope}p"><rect width="${n.w}" height="${n.h}" rx="14"/></clipPath></defs><rect x=".5" y=".5" width="${n.w - 1}" height="${n.h - 1}" rx="14" fill="#ffffff" stroke="#d9dce8"/><g clip-path="url(#${scope}p)"><rect width="${n.w}" height="46" fill="#f4f5fa"/>`, label(clip(page?.title || n.pageTitle || 'Página', n.w - 32, 16, 'Inter', true), 16, 29, 16, '#1f2433', 'font-weight="700"', 'Inter')];
    let y = 74;
    for (const line of page?.lines || [{ text: ctx.pages?.has(n.pageId || '') ? 'Página indisponível para você.' : 'Abrir para ver o conteúdo.', kind: 'p' as const }]) {
        const size = line.kind === 'h' ? 17 : 14, fake: CanvasNode = { id: '', kind: 'text', x: 0, y: 0, w: n.w - (line.kind === 'li' ? 52 : 32), h: 10, color: '#334155', text: line.text, fontSize: size, bold: line.kind === 'h', font: 'Inter' };
        for (const [i, l] of layoutText(fake).lines.entries()) { if (y > n.h + size) break; if (line.kind === 'li' && !i) out.push(`<circle cx="22" cy="${num(y - size * 0.32)}" r="2.6" fill="#7c3aed"/>`); out.push(label(l.segs.map(seg => seg.text).join(''), line.kind === 'li' ? 36 : 16, y, size, line.kind === 'h' ? '#0f172a' : '#334155', line.kind === 'h' ? 'font-weight="700"' : '', 'Inter')); y += size * 1.45; }
        y += size * 0.45;
        if (y > n.h + size) break;
    }
    return `${out.join('')}</g>`;
};
const buttonSvg = (n: CanvasNode, scope: string) => {
    const variant = n.button?.variant || 'gradient', base = isHex(n.color) && n.color !== '#ffffff' ? n.color : '#7c3aed', r = n.button?.shape === 'square' ? 4 : n.button?.shape === 'rounded' ? 14 : Math.min(n.w, n.h) / 2, light = ['soft', 'outline', 'ghost', 'glass'].includes(variant), size = n.fontSize || Math.min(20, n.h * 0.36);
    const defs = variant === 'gradient' ? `<linearGradient id="${scope}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${base}"/><stop offset="1" stop-color="${color(n.color2, mix(base, '#38bdf8', 0.55))}"/></linearGradient>` : '';
    return `${defs}<rect x="1" y="1" width="${n.w - 2}" height="${n.h - 2}" rx="${num(r)}" fill="${variant === 'gradient' ? `url(#${scope}b)` : variant === 'solid' ? base : base}" fill-opacity="${num((variant === 'soft' ? 0.16 : variant === 'glass' ? 0.24 : variant === 'outline' || variant === 'ghost' ? 0 : 1) * (n.alpha ?? 1))}"${variant === 'outline' || variant === 'glass' ? ` stroke="${base}" stroke-width="2"` : ''}/>${label(clip(n.text || 'Botão', n.w - 28, size, n.font, true), n.w / 2, n.h / 2 + size * 0.35, size, n.textColor || (light ? base : readable(base)), 'text-anchor="middle" font-weight="700"', n.font)}`;
};
const play = (n: CanvasNode, tint: string) => { const r = Math.min(34, n.h * 0.2); return `<circle cx="${n.w / 2}" cy="${n.h / 2}" r="${num(r)}" fill="${tint}"/><path d="M${num(n.w / 2 - r * 0.32)} ${num(n.h / 2 - r * 0.45)}v${num(r * 0.9)}l${num(r * 0.8)} -${num(r * 0.45)}z" fill="#fff"/>`; };
const mediaSvg = (n: CanvasNode, scope: string, ctx: DrawContext) => {
    if (n.media?.type === 'audio') return `<rect x=".5" y=".5" width="${n.w - 1}" height="${n.h - 1}" rx="16" fill="#ffffff" stroke="#d9dce8"/><circle cx="44" cy="${n.h / 2}" r="22" fill="#7c3aed"/><path d="M38 ${n.h / 2 - 10}v20l16-10z" fill="#fff"/>${label(clip(n.media.name || 'Áudio', n.w - 96, 15, 'Inter', true), 80, n.h / 2 + 5, 15, '#1f2433', 'font-weight="700"', 'Inter')}`;
    const id = n.media?.type === 'youtube' ? youtubeId(n.media.src) : null;
    return `<rect width="${n.w}" height="${n.h}" rx="14" fill="#0b0d16"/>${id ? imageSvg(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`, { x: 0, y: 0, w: n.w, h: n.h }, { radius: 14 }, scope, ctx) : ''}${n.media?.poster ? imageSvg(n.media.poster, { x: 0, y: 0, w: n.w, h: n.h }, { radius: 14 }, scope, ctx) : ''}${play(n, id ? '#f00' : '#7c3aed')}`;
};
const drawTips = (n: CanvasNode) => {
    const p = n.points || [], w = n.stroke || 3, s = 6 + w * 1.9, tip = (x: number, y: number, fx: number, fy: number) => { const len = Math.hypot(x - fx, y - fy) || 1, vx = (x - fx) / len, vy = (y - fy) / len; return `<path d="M${num(x)} ${num(y)}L${num(x - vx * s * 1.6 - vy * s * 0.72)} ${num(y - vy * s * 1.6 + vx * s * 0.72)}L${num(x - vx * s * 1.6 + vy * s * 0.72)} ${num(y - vy * s * 1.6 - vx * s * 0.72)}Z" fill="${color(n.color, '#1f2937')}"/>`; };
    return p.length < 4 ? '' : tip(p[p.length - 2], p[p.length - 1], p[p.length - 4], p[p.length - 3]) + (n.tip === 'both' ? tip(p[0], p[1], p[2], p[3]) : '');
};
/** Só marcas de desenho entram; qualquer outra coisa gravada no campo é descartada. */
export const safeIcon = (markup?: string) => [...String(markup || '').matchAll(/<(path|circle|line|rect|polyline|polygon|ellipse)\b([^<>]*?)\/?>/g)].map(([, tag, attrs]) => `<${tag}${[...attrs.matchAll(/\s(d|cx|cy|r|rx|ry|x|y|x1|x2|y1|y2|width|height|points|transform|fill)="([\w\s.,()#-]*)"/g)].map(([, name, value]) => ` ${name}="${value}"`).join('')}/>`).join('');

/** Conteúdo do elemento, em coordenadas próprias (0 a largura, 0 a altura). */
/** Espelha só o desenho: o texto continua legível. */
const mirrored = (n: CanvasNode, inner: string) => (n.flip ? `<g transform="translate(${n.flip.includes('x') ? num(n.w) : 0} ${n.flip.includes('y') ? num(n.h) : 0}) scale(${n.flip.includes('x') ? -1 : 1} ${n.flip.includes('y') ? -1 : 1})">${inner}</g>` : inner);
export const nodeSvg = (n: CanvasNode, ctx: DrawContext = {}): string => {
    const scope = `${ctx.scope || 'n'}-${n.id.replace(/[^\w-]/g, '')}-`;
    let body = '';
    switch (n.kind) {
        case 'frame': { const { defs, fill, opacity } = paint(n, scope); body = `${defs}${fill === 'none' ? '' : `${opacity < 1 ? `<rect width="${n.w}" height="${n.h}" fill="#ffffff"/>` : ''}<rect width="${n.w}" height="${n.h}" fill="${fill}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ''}/>`}${n.bgImage ? imageSvg(n.bgImage, { x: 0, y: 0, w: n.w, h: n.h }, n.img || {}, scope, ctx) + (n.bgDim ? `<rect width="${n.w}" height="${n.h}" fill="#000" fill-opacity="${n.bgDim}"/>` : '') : ''}`; break; }
        case 'note': { const { defs, fill, opacity } = paint(n, scope); body = `${defs}<path d="M4 0H${n.w - 4}Q${n.w} 0 ${n.w} 4V${n.h - 18}Q${n.w} ${n.h} ${n.w - 18} ${n.h}H4Q0 ${n.h} 0 ${n.h - 4}V4Q0 0 4 0Z" fill="${fill}" fill-opacity="${opacity}"${outline(n)}/>${textSvg(n, scope)}`; break; }
        case 'shape': body = mirrored(n, shapeSvg(n, scope)) + textSvg(n, scope); break;
        case 'text': body = backSvg(n) + textSvg(n, scope); break;
        case 'image': body = photoSvg(n, scope, ctx); break;
        case 'mosaic': body = n.mosaic ? mosaicSvg(n, scope, ctx) : ''; break;
        case 'qr': body = n.qr ? qrSvg(n, scope, ctx) : ''; break;
        case 'draw': body = mirrored(n, `<path d="${strokePath(n.points || [])}" fill="none" stroke="${color(n.color, '#1f2937')}" stroke-width="${n.stroke || 3}" stroke-linecap="round" stroke-linejoin="round"/>${n.tip ? drawTips(n) : ''}`); break;
        case 'icon': body = mirrored(n, `<svg width="${n.w}" height="${n.h}" viewBox="0 0 24 24" fill="none" stroke="${color(n.color, '#1f2937')}" stroke-width="${n.stroke || 2}" stroke-linecap="round" stroke-linejoin="round">${safeIcon(n.icon)}</svg>`); break;
        case 'chart': body = chartOf(n); break;
        case 'table': body = tableSvg(n, scope); break;
        case 'page': body = pageSvg(n, scope, ctx); break;
        case 'button': body = buttonSvg(n, scope); break;
        case 'media': body = mediaSvg(n, scope, ctx); break;
    }
    const shadow = n.shadow ?? (n.kind === 'note' ? 10 : n.img?.shadow ? 20 : 0);
    return shadow && n.kind !== 'frame' ? `<filter id="${scope}s" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="${num(shadow * 0.45)}" stdDeviation="${num(shadow * 0.55)}" flood-color="#000" flood-opacity=".28"/></filter><g filter="url(#${scope}s)">${body}</g>` : body;
};
/** Conector em coordenadas do quadro. `progress` desenha só o começo do traço (animação). */
export const edgeSvg = (e: CanvasEdge, a: Rect, b: Rect, ink = '#64748b', labelBg = '#ffffff') => {
    const g = edgeGeom(e, a, b), w = e.width || 2, stroke = color(e.color, ink), dash = e.dash || 'solid', arrow = e.arrow || 'end', da = dashArray(dash, w), d = dash === 'zigzag' || dash === 'wave' ? wigglePath(g.d, dash, w) : g.d;
    const tip = (p: { x: number; y: number }, v: { x: number; y: number }) => { const s = 6 + w * 1.9, nx = -v.y, ny = v.x; return `<path d="M${num(p.x)} ${num(p.y)}L${num(p.x - v.x * s * 1.6 + nx * s * 0.72)} ${num(p.y - v.y * s * 1.6 + ny * s * 0.72)}L${num(p.x - v.x * s * 1.6 - nx * s * 0.72)} ${num(p.y - v.y * s * 1.6 - ny * s * 0.72)}Z" fill="${stroke}"/>`; };
    const line = (extra: string) => `<path d="${d}" fill="none" stroke-linejoin="round" ${extra}/>`, caps = dash === 'dotted' || dash === 'dashdot' ? ' stroke-linecap="round"' : '';
    const body = dash === 'double' ? line(`stroke="${stroke}" stroke-width="${w * 2 + 3}"`) + line(`stroke="${labelBg}" stroke-width="${w + 1}"`) : `${dash === 'glow' ? line(`stroke="${stroke}" stroke-width="${w * 5}" stroke-opacity=".22" stroke-linecap="round"`) + line(`stroke="${stroke}" stroke-width="${w * 2.6}" stroke-opacity=".35" stroke-linecap="round"`) : ''}${line(`stroke="${stroke}" stroke-width="${w}"${da ? ` stroke-dasharray="${da}"` : ''}${caps}`)}`;
    return `${body}${arrow !== 'none' ? tip(g.p2, g.head) : ''}${arrow === 'both' ? tip(g.p1, g.tail) : ''}${e.label ? label(e.label, (g.p1.x + g.p2.x) / 2, (g.p1.y + g.p2.y) / 2 - 8, 15, ink, `text-anchor="middle" font-weight="600" paint-order="stroke" stroke="${labelBg}" stroke-width="5" stroke-linejoin="round"`, 'Inter') : ''}`;
};

// ---------------------------------------------------------------- cenas e arquivos

export const place = (n: CanvasNode, inner: string) => `<g transform="translate(${num(n.x)} ${num(n.y)})${n.rot ? ` rotate(${num(n.rot)} ${num(n.w / 2)} ${num(n.h / 2)})` : ''}"${n.opacity !== undefined && n.opacity < 1 ? ` opacity="${n.opacity}"` : ''}>${inner}</g>`;
/** Um trecho do quadro. `only` limita aos elementos de um slide. */
export const sceneSvg = (data: Pick<CanvasData, 'nodes' | 'edges'>, box: Rect, ctx: DrawContext = {}, options: { only?: Set<string>; css?: string; size?: { w: number; h: number }; background?: string } = {}) => {
    const { only, css = '', size = box, background } = options, by = new Map(data.nodes.map(n => [n.id, n])), shown = data.nodes.filter(n => !only || only.has(n.id));
    const edges = data.edges.filter(e => by.has(e.from) && by.has(e.to) && (!only || (only.has(e.from) && only.has(e.to))));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(size.w)}" height="${num(size.h)}" viewBox="${num(box.x)} ${num(box.y)} ${num(box.w)} ${num(box.h)}">${css ? `<style>${css}</style>` : ''}${background ? `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${color(background, '#ffffff')}"/>` : ''}${shown.filter(n => n.kind === 'frame').map(n => place(n, nodeSvg(n, ctx))).join('')}${edges.map(e => edgeSvg(e, by.get(e.from)!, by.get(e.to)!, undefined, background)).join('')}${shown.filter(n => n.kind !== 'frame').map(n => place(n, nodeSvg(n, ctx))).join('')}</svg>`;
};
export const familiesOf = (nodes: CanvasNode[]) => [...new Set([...nodes.flatMap(n => [n.font || '', ...(n.rich || []).flatMap(para => para.runs.map(run => run.f || '')), ...Object.values(n.table?.cells || {}).map(cell => cell.font || '')]).filter(Boolean), 'Nunito', ...(nodes.some(n => ['page', 'media'].includes(n.kind)) ? ['Inter'] : [])])];
export const prepareText = async (nodes: CanvasNode[]) => { await loadFonts(familiesOf(nodes)); forgetLayouts.version++; };
export const imagesOf = (nodes: CanvasNode[]) => [...new Set(nodes.flatMap(n => [n.src, ...(n.img?.prints?.map(p => p.src) || []), n.img?.finish !== 'flat' && mockupOf(n.img?.frame) ? lightOf(mockupOf(n.img?.frame)!.id) : undefined, n.bgImage, n.qr?.logo, n.media?.poster, ...(n.mosaic?.items.map(item => item.src) || []), n.media?.type === 'youtube' ? `https://i.ytimg.com/vi/${youtubeId(n.media.src)}/hqdefault.jpg` : undefined]).filter((src): src is string => Boolean(src)))];

const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); });
const CLEAR = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
/** Baixa o que o arquivo precisa ter dentro. Imagem indisponível fica em branco e é contada. */
export const bundle = async (nodes: CanvasNode[], pages?: Map<string, PagePreview>) => {
    await prepareText(nodes);
    let missing = 0;
    const [css, images] = await Promise.all([embeddedFonts(familiesOf(nodes)), Promise.all(imagesOf(nodes).map(async src => {
        if (src.startsWith('data:')) return [src, src] as const;
        try { const response = await fetch(src); if (!response.ok) throw new Error(String(response.status)); return [src, await asDataUrl(await response.blob())] as const; }
        catch (error) { if (!src.includes('ytimg')) missing++; console.warn('[Apresentações] imagem fora do arquivo', error); return [src, CLEAR] as const; }
    }))]);
    return { css, missing, ctx: { images: new Map(images), pages, scope: 'x' } as DrawContext };
};
export type Bundle = Awaited<ReturnType<typeof bundle>>;
export const rasterize = async (svg: string, w: number, h: number): Promise<HTMLCanvasElement> => {
    const image = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
        await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('Desenho inválido')); image.src = url; });
        await image.decode?.().catch(() => undefined);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w)); canvas.height = Math.max(1, Math.round(h));
        canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas;
    } finally { URL.revokeObjectURL(url); }
};
