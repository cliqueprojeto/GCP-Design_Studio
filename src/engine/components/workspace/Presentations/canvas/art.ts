/** Desenho vetorial feito pela IA. Só entram marcas de desenho conhecidas: o resto é descartado ao receber e de novo ao mostrar. */
import type { VectorArt } from './types';

const TAGS = new Set(['g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath']);
const HOLDS = new Set(['g', 'defs', 'linearGradient', 'radialGradient', 'clipPath']);
const NUMBER = /^-?[\d.]+(e-?\d+)?%?$/i, NUMBERS = /^[-\d.,\s e]*$/i, COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d., %]+\)|url\(#[\w-]+\)|[a-z]{3,20})$/i, NAME = /^[\w-]{1,60}$/, REF = /^url\(#[\w-]+\)$/, MOVE = /^((matrix|translate|scale|rotate|skewX|skewY)\([-\d.,\s e]*\)[\s,]*)+$/i;
const ATTRS: Record<string, RegExp> = {
    d: /^[MmLlHhVvCcSsQqTtAaZz\d.,\s+-eE]*$/, points: NUMBERS, transform: MOVE, gradientTransform: MOVE, fill: COLOR, stroke: COLOR, 'stop-color': COLOR, id: NAME, 'clip-path': REF, 'fill-rule': /^(evenodd|nonzero)$/, 'clip-rule': /^(evenodd|nonzero)$/, 'stroke-linecap': /^(round|butt|square)$/, 'stroke-linejoin': /^(round|miter|bevel)$/, 'stroke-dasharray': NUMBERS, gradientUnits: /^(userSpaceOnUse|objectBoundingBox)$/, clipPathUnits: /^(userSpaceOnUse|objectBoundingBox)$/, spreadMethod: /^(pad|reflect|repeat)$/,
    ...Object.fromEntries(['x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'fx', 'fy', 'offset', 'opacity', 'fill-opacity', 'stroke-opacity', 'stop-opacity', 'stroke-width'].map(name => [name, NUMBER])),
};
export const MAX_ART = 70_000, MAX_SHAPES = 1500;
const attrsOf = (raw: string) => {
    const out = new Map<string, string>(), put = (name: string, value: string) => { const v = value.trim(); if (ATTRS[name]?.test(v)) out.set(name, v); };
    for (const [, name, a, b] of raw.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) { const value = a ?? b ?? ''; if (name === 'style') value.split(';').forEach(part => { const at = part.indexOf(':'); if (at > 0) put(part.slice(0, at).trim(), part.slice(at + 1)); }); else put(name, value); }
    return [...out].map(([name, value]) => ` ${name}="${value.replace(/[<>"&]/g, '')}"`).join('');
};
const clean = (raw: string) => {
    const open: string[] = []; let out = '', count = 0;
    for (const [, end, tag, attrs, self] of raw.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g)) {
        if (!TAGS.has(tag)) continue;
        if (end) { const at = open.lastIndexOf(tag); if (at >= 0) while (open.length > at) out += `</${open.pop()}>`; continue; }
        if (++count > MAX_SHAPES) break;
        if (self || !HOLDS.has(tag)) out += `<${tag}${attrsOf(attrs)}/>`; else { out += `<${tag}${attrsOf(attrs)}>`; open.push(tag); }
    }
    while (open.length) out += `</${open.pop()}>`;
    return { body: out, count };
};
/** Resposta da IA → desenho seguro. Sem nada aproveitável, devolve nulo. */
export const readArt = (raw: string): VectorArt | null => {
    const head = raw.match(/<svg\b([^>]*)>/i), body = head ? raw.slice(head.index! + head[0].length) : raw, box = head?.[1].match(/viewBox\s*=\s*["']\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i), side = (name: string) => Number(head?.[1].match(new RegExp(`\\b${name}\\s*=\\s*["']([\\d.]+)`))?.[1]);
    const w = Number(box?.[3]) || side('width') || 0, h = Number(box?.[4]) || side('height') || 0, made = clean(body);
    if (!(w > 0 && h > 0) || w > 20000 || h > 20000 || !made.count || made.body.length > MAX_ART || !/<(path|circle|ellipse|rect|line|poly)/.test(made.body)) return null;
    return { w, h, x: Number(box?.[1]) || 0, y: Number(box?.[2]) || 0, body: made.body };
};
const kept = new Map<string, string>();
const safe = (body: string) => { let out = kept.get(body); if (out === undefined) { out = clean(String(body).slice(0, MAX_ART)).body; if (kept.size > 200) kept.clear(); kept.set(body, out); } return out; };
/** Marcas do desenho dentro da caixa, com identificadores próprios de cada cópia. */
export const artSvg = (b: { x: number; y: number; w: number; h: number }, art: VectorArt, scope: string, whole?: boolean) => {
    const n = (v: unknown, fallback: number) => (Number.isFinite(Number(v)) ? Number(v) : fallback), prefix = scope.replace(/[^\w-]/g, '');
    return `<svg x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" viewBox="${n(art.x, 0)} ${n(art.y, 0)} ${Math.max(1, n(art.w, 100))} ${Math.max(1, n(art.h, 100))}" preserveAspectRatio="xMidYMid ${whole ? 'meet' : 'slice'}">${safe(art.body).replace(/ id="([\w-]+)"/g, ` id="${prefix}$1"`).replace(/url\(#([\w-]+)\)/g, `url(#${prefix}$1)`)}</svg>`;
};
const long = (hex: string) => { const v = hex.toLowerCase(); return v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v; };
/** Cores do desenho, das mais usadas para as menos. */
export const artColors = (art: VectorArt) => { const out = new Map<string, number>(); for (const [hex] of art.body.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi)) out.set(long(hex), (out.get(long(hex)) || 0) + 1); return [...out].sort((a, b) => b[1] - a[1]).map(([hex]) => hex); };
export const recolorArt = (art: VectorArt, swap: Record<string, string>): VectorArt => { const by = new Map(Object.entries(swap).map(([a, b]) => [long(a), b])); return { ...art, body: art.body.replace(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi, hex => by.get(long(hex)) || hex) }; };
