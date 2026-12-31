/** Cores que combinam: harmonias a partir de uma cor, com contraste de leitura garantido, e pares de fontes. */
import { recolorArt } from './art';
import type { CanvasData, CanvasNode, DeckStyle, Role } from './types';

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const isHex = (value?: string): value is string => /^#[0-9a-f]{6}$/i.test(value || '');
export const rgb = (hex: string) => { const n = parseInt((isHex(hex) ? hex : '#888888').slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const toHex = (values: number[]) => `#${values.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a: string, b: string, k: number) => { const [x, y] = [rgb(a), rgb(b)]; return toHex(x.map((v, i) => v + (y[i] - v) * k)); };
export const hsl = (hex: string): [number, number, number] => {
    const [r, g, b] = rgb(hex).map(v => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    if (!d) return [0, 0, l];
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
};
export const fromHsl = (h: number, s: number, l: number) => {
    const a = clamp(s) * Math.min(clamp(l), 1 - clamp(l)), f = (n: number) => { const k = (n + (((h % 360) + 360) % 360) / 30) % 12; return (clamp(l) - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; };
    return toHex([f(0), f(8), f(4)]);
};
export const luminance = (hex: string) => { const [r, g, b] = rgb(hex).map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const isDark = (hex?: string) => isHex(hex) && luminance(hex) < 0.3;
export const readable = (on: string) => (contrast('#ffffff', on) >= contrast('#111827', on) ? '#ffffff' : '#111827');
/** Escurece ou clareia até a cor ser lida com conforto sobre o fundo. */
export const ensure = (color: string, on: string, min: number) => {
    const target = isDark(on) ? '#ffffff' : '#000000';
    for (let k = 0; k <= 1; k += 0.08) { const next = mix(color, target, k); if (contrast(next, on) >= min) return next; }
    return target;
};

export type Harmony = 'mono' | 'analoga' | 'complementar' | 'dividida' | 'triade' | 'tetrade';
export const HARMONIES: { id: Harmony; label: string; hint: string; turns: number[] }[] = [
    { id: 'mono', label: 'Monocromática', hint: 'Uma cor em vários tons. Sóbria e fácil de acertar.', turns: [0, 0, 0, 0] },
    { id: 'analoga', label: 'Análoga', hint: 'Cores vizinhas. Harmonia suave.', turns: [0, 30, -30, 60] },
    { id: 'complementar', label: 'Complementar', hint: 'Cores opostas. Muito contraste.', turns: [0, 180, 0, 180] },
    { id: 'dividida', label: 'Complementar dividida', hint: 'Contraste com menos tensão.', turns: [0, 150, 210, 0] },
    { id: 'triade', label: 'Tríade', hint: 'Três cores equidistantes. Vibrante.', turns: [0, 120, 240, 0] },
    { id: 'tetrade', label: 'Tétrade', hint: 'Dois pares opostos. Rica em cores.', turns: [0, 90, 180, 270] },
];
export const harmony = (base: string, id: Harmony): string[] => {
    const [h, s, l] = hsl(base), item = HARMONIES.find(x => x.id === id)!;
    if (id === 'mono') return [base, fromHsl(h, s * 0.8, clamp(l + 0.18, 0, 0.9)), fromHsl(h, s, clamp(l - 0.18, 0.1)), fromHsl(h, s * 0.5, 0.88)];
    return item.turns.map((turn, i) => (i ? fromHsl(h + turn, clamp(s, 0.3, 0.85), clamp(l + (turn === 0 ? 0.22 : 0), 0.32, 0.72)) : base));
};

const FONT_PAIRS: [string, string][] = [['Playfair Display', 'Lato'], ['Montserrat', 'Open Sans'], ['Bebas Neue', 'Montserrat'], ['DM Serif Display', 'DM Sans'], ['Poppins', 'Inter'], ['Abril Fatface', 'Raleway'], ['Fraunces', 'Figtree'], ['Oswald', 'Source Sans 3'], ['Noto Serif', 'Noto Sans'], ['Syne', 'Manrope'], ['League Spartan', 'Work Sans'], ['Cormorant Garamond', 'Montserrat'], ['Space Grotesk', 'Inter'], ['Archivo Black', 'Archivo'], ['Lora', 'Hanken Grotesk'], ['Outfit', 'Outfit']];
export const fontPairs = FONT_PAIRS;

export type Tone = 'claro' | 'suave' | 'escuro' | 'intenso';
/** Estilo completo a partir das cores da harmonia. Todo texto passa de 4,5:1 sobre o fundo. */
export const makeStyle = (id: string, label: string, colors: string[], tone: Tone, fonts: [string, string]): DeckStyle => {
    const [base, second = base] = colors, [h, s] = hsl(base);
    const bg = tone === 'claro' ? '#ffffff' : tone === 'suave' ? fromHsl(h, clamp(s, 0.2, 0.55), 0.955) : tone === 'escuro' ? fromHsl(h, clamp(s, 0.2, 0.6), 0.09) : fromHsl(h, clamp(s, 0.35, 0.95), 0.18);
    const dark = isDark(bg), ink = ensure(fromHsl(h, dark ? 0.3 : 0.45, dark ? 0.96 : 0.13), bg, 10), accent = ensure(tone === 'intenso' ? second : base, bg, 3), accent2 = ensure(tone === 'intenso' ? base : second, bg, 3);
    return { id, label, bg, ink, muted: ensure(mix(ink, bg, 0.42), bg, 4.6), accent, accent2, soft: mix(bg, accent, dark ? 0.16 : 0.1), onAccent: readable(accent), head: fonts[0], body: fonts[1] };
};
const style = (id: string, label: string, bg: string, ink: string, muted: string, accent: string, accent2: string, soft: string, head: string, body: string): DeckStyle => ({ id, label, bg, ink, muted, accent, accent2, soft, onAccent: readable(accent), head, body });
export const STYLES: DeckStyle[] = [
    style('claro', 'Claro', '#ffffff', '#0f172a', '#5b6679', '#4f46e5', '#0ea5e9', '#eef2ff', 'Outfit', 'Inter'),
    style('teatro', 'Teatro', '#00523b', '#ffffff', '#b9d3c9', '#f2c14e', '#e9775a', '#0c6349', 'Noto Serif', 'Noto Sans'),
    style('terracota', 'Terracota', '#f6eee6', '#43291f', '#7c5a4b', '#a6482a', '#c98a3a', '#ecdccd', 'DM Serif Display', 'Montserrat'),
    style('violeta', 'Violeta', '#1e1b4b', '#f5f3ff', '#c4b5fd', '#a78bfa', '#f472b6', '#312e81', 'Poppins', 'Inter'),
    style('oceano', 'Oceano', '#f3f8ff', '#0b1f4b', '#4a5f8a', '#1d4ed8', '#38bdf8', '#dbeafe', 'Hanken Grotesk', 'Hanken Grotesk'),
    style('noite', 'Noite', '#0f172a', '#f8fafc', '#94a3b8', '#38bdf8', '#a3e635', '#1e293b', 'Space Grotesk', 'Inter'),
    style('palco', 'Palco', '#18181b', '#fafafa', '#a8a8b3', '#f59e0b', '#ef4444', '#27272a', 'Bebas Neue', 'Montserrat'),
    style('papel', 'Papel', '#faf7f0', '#292524', '#716a64', '#b45309', '#0f766e', '#f1e9da', 'Lora', 'Source Sans 3'),
    style('mata', 'Mata', '#f0fdf4', '#14532d', '#4a7359', '#15803d', '#ca8a04', '#dcfce7', 'Fraunces', 'Figtree'),
    style('editorial', 'Editorial', '#ffffff', '#111111', '#666666', '#111111', '#d92d20', '#f2f2f2', 'Playfair Display', 'Lato'),
    style('carnaval', 'Carnaval', '#fff7ed', '#3b0764', '#7e4a99', '#c026d3', '#ea580c', '#fce7f3', 'Righteous', 'Nunito'),
    style('sertao', 'Sertão', '#2b1a12', '#fff4e6', '#d9b99b', '#f08a4b', '#f2c14e', '#40281c', 'Abril Fatface', 'Raleway'),
];
/** Sugestões a partir das cores do conteúdo (logomarca, fotos) ou de uma cor escolhida. */
export const suggestStyles = (seeds: string[]): DeckStyle[] => {
    const base = seeds.filter(isHex);
    return base.slice(0, 3).flatMap((seed, i) => (['analoga', 'complementar', 'dividida', 'triade', 'mono'] as Harmony[]).slice(0, i ? 2 : 5).map((id, k) => {
        const tone = (['suave', 'escuro', 'claro', 'intenso'] as Tone[])[(i + k) % 4];
        return makeStyle(`${seed}-${id}-${tone}`, HARMONIES.find(x => x.id === id)!.label, [seed, ...(base[i + 1] && k === 0 ? [base[i + 1]] : harmony(seed, id).slice(1))], tone, FONT_PAIRS[(k * 3 + i * 5) % FONT_PAIRS.length]);
    }));
};

export const styleOf = (data: Pick<CanvasData, 'style'>) => data.style || STYLES[0];
const COLOR_ROLES: Role[] = ['ink', 'muted', 'accent', 'accent2', 'soft', 'onAccent', 'bg'];
const roleOf = (color: string | undefined, from: DeckStyle): Role | undefined => (isHex(color) ? COLOR_ROLES.find(role => from[role].toLowerCase() === color.toLowerCase()) : undefined);
/** Troca o estilo: muda o que veio dos modelos e o que tinha as cores do estilo anterior. O resto fica, a não ser que perca a leitura. */
export const applyStyle = (nodes: CanvasNode[], from: DeckStyle, to: DeckStyle, only?: Set<string>): CanvasNode[] => nodes.map(n => {
    if (only && !only.has(n.id)) return n;
    if (n.kind === 'frame') return { ...n, color: to.bg, color2: undefined, role: 'bg' };
    const next = { ...n }, role = n.role || roleOf(n.color, from), textRole = n.textRole || roleOf(n.textColor, from), fontRole = n.fontRole || (n.font === from.head ? 'head' : n.font === from.body || !n.font ? 'body' : undefined);
    if (role) { next.color = to[role]; next.role = role; }
    if (n.img?.scene) next.img = { ...n.img, scene: { ...n.img.scene, colors: [to.bg, to.accent, to.accent2, to.soft] } };
    if (n.img?.art) next.img = { ...n.img, art: recolorArt(n.img.art, Object.fromEntries(COLOR_ROLES.slice().reverse().map(role => [from[role], to[role]]))) };
    if (n.mosaic?.items.some(item => item.img?.scene)) next.mosaic = { ...n.mosaic, items: n.mosaic.items.map(item => (item.img?.scene ? { ...item, img: { ...item.img, scene: { ...item.img.scene, colors: [to.bg, to.accent, to.accent2, to.soft] as [string, string, string, string] } } } : item)) };
    if (n.color2 && (n.fill === 'gradient' || n.kind === 'chart' || n.kind === 'button')) { const second = roleOf(n.color2, from); if (second) next.color2 = to[second]; }
    if (n.strokeColor) { const line = roleOf(n.strokeColor, from); if (line) next.strokeColor = to[line]; }
    if (textRole) { next.textColor = to[textRole]; next.textRole = textRole; }
    if (n.kind === 'text' && !role && isHex(n.color) && contrast(n.color, to.bg) < 3) next.color = to.ink;
    if (fontRole && ['text', 'shape', 'note', 'button', 'table', 'chart'].includes(n.kind)) { next.font = to[fontRole]; next.fontRole = fontRole; }
    return next;
});

/** Cores predominantes de uma imagem já carregada, da mais presente para a menos. */
export const imageColors = (image: CanvasImageSource): string[] => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(image, 0, 0, 48, 48);
    const data = g.getImageData(0, 0, 48, 48).data, bins = new Map<string, { n: number; sum: number[] }>();
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        const key = `${data[i] >> 5},${data[i + 1] >> 5},${data[i + 2] >> 5}`, bin = bins.get(key) || { n: 0, sum: [0, 0, 0] };
        bin.n++; [0, 1, 2].forEach(c => { bin.sum[c] += data[i + c]; }); bins.set(key, bin);
    }
    const colors = [...bins.values()].map(bin => { const color = toHex(bin.sum.map(v => v / bin.n)), [, s, l] = hsl(color); return { color, score: bin.n * (0.15 + s * (1 - Math.abs(l - 0.45))) }; }).sort((a, b) => b.score - a.score), out: string[] = [];
    for (const { color } of colors) { if (out.every(other => rgb(other).reduce((sum, v, i) => sum + Math.abs(v - rgb(color)[i]), 0) > 90)) out.push(color); if (out.length === 6) break; }
    return out;
};
