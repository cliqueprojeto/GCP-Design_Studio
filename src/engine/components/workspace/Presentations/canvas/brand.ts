/** Inteligência do kit de marca: escolha do logotipo pelo fundo, conferência da apresentação e correções de um clique. */
import { contentOf, framesOf, overlaps, type Rect } from './geometry';
import { contrast, ensure, hsl, isDark, isHex, makeStyle, mix, rgb } from './palette';
import { uid, type CanvasData, type CanvasNode, type DeckStyle } from './types';

export interface BrandAsset { src: string; name?: string; /** Fundo em que o logotipo aparece melhor. */ on?: 'claro' | 'escuro'; w?: number; h?: number }
export interface BrandPalette { id: string; name: string; colors: string[] }
export interface BrandGroup { id: string; name: string; items: BrandAsset[] }
/** O que interessa do kit para as contas daqui. */
export interface BrandCore { name: string; colors: string[]; head: string; body: string; extra?: string; logos: string[]; info?: Record<string, Omit<BrandAsset, 'src'>>; palettes?: BrandPalette[]; charts?: string[]; style?: DeckStyle }

/** Estilo de uma marca: o gravado ou o que as cores e fontes dela sugerem. */
export const brandStyle = (kit: Pick<BrandCore, 'name' | 'colors' | 'head' | 'body' | 'style'> & { id: string }): DeckStyle => kit.style ? { ...kit.style, id: `marca-${kit.id}`, label: kit.name } : makeStyle(`marca-${kit.id}`, kit.name, kit.colors.length ? kit.colors : ['#4f46e5'], 'claro', [kit.head, kit.body]);

const SLOT = ['bg', 'ink', 'muted', 'accent', 'accent2', 'soft', 'onAccent'] as const;
/** Todas as cores da marca, sem repetir, na ordem de importância. */
export const brandColors = (kit: BrandCore): string[] => [...new Set([...kit.colors, ...(kit.palettes || []).flatMap(p => p.colors), ...(kit.charts || []), ...(kit.style ? SLOT.map(role => kit.style![role]) : [])].filter(isHex).map(c => c.toLowerCase()))];
export const brandFonts = (kit: BrandCore) => [...new Set([kit.head, kit.body, kit.extra].filter((f): f is string => Boolean(f)))];
const far = (a: string, b: string) => { const [x, y] = [rgb(a), rgb(b)], r = (x[0] + y[0]) / 2; return Math.sqrt((2 + r / 256) * (x[0] - y[0]) ** 2 + 4 * (x[1] - y[1]) ** 2 + (2 + (255 - r) / 256) * (x[2] - y[2]) ** 2); };
export const nearestColor = (color: string, list: string[]) => [...list].sort((a, b) => far(color, a) - far(color, b))[0];
/** Tons neutros e tons claros ou escuros de uma cor da marca combinam com ela. */
export const fitsBrand = (color: string, list: string[]) => { const [h, s, l] = hsl(color); if (s < 0.13 || l < 0.06 || l > 0.965) return true; return list.some(c => { const [ch, cs] = hsl(c), turn = Math.abs(((h - ch + 540) % 360) - 180); return far(color, c) < 42 || (cs > 0.13 && turn < 9); }); };
/** O logotipo certo para o fundo: a pessoa não precisa lembrar qual é a versão clara. */
export const logoFor = (kit: BrandCore, bg: string): string | undefined => { const want = isDark(bg) ? 'escuro' : 'claro'; return kit.logos.find(src => kit.info?.[src]?.on === want) || kit.logos.find(src => !kit.info?.[src]?.on) || kit.logos[0]; };
/** Fundo em que uma logomarca se lê, pela claridade dos pontos que não são transparentes. Sem transparência, ela já traz o próprio fundo. */
export const bestGround = (pixels: ArrayLike<number>): 'claro' | 'escuro' | undefined => { let light = 0, n = 0, clear = 0; for (let i = 0; i < pixels.length; i += 4) { if (pixels[i + 3] < 40) { clear++; continue; } light += (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255; n++; } return !n || clear < (n + clear) * 0.03 ? undefined : light / n > 0.68 ? 'escuro' : 'claro'; };

// ---------------------------------------------------------------- conferência

export interface BrandFinding { id: 'cores' | 'fontes' | 'leitura' | 'logo'; label: string; detail: string; /** Slide em que está o primeiro caso. */ frame?: string; fix: (data: CanvasData) => CanvasData }
const PAINT = ['color', 'color2', 'textColor', 'strokeColor'] as const, WRITTEN = ['text', 'shape', 'note', 'button', 'table', 'chart'];
const paints = (n: CanvasNode) => PAINT.filter(key => isHex(n[key]) && !(key === 'color' && ['image', 'media', 'mosaic', 'page'].includes(n.kind)) && !(key === 'color' && n.kind === 'frame' && n.bgImage));
const inkOf = (n: CanvasNode) => (n.kind === 'text' ? n.color : n.textColor);
/** Cor que está atrás do centro de um texto, ou nada quando há foto ou degradê. */
const ground = (nodes: CanvasNode[], n: CanvasNode, frame?: CanvasNode): string | null => {
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2, at = nodes.indexOf(n);
    for (let i = at - 1; i >= 0; i--) { const b = nodes[i]; if (b.kind === 'frame' || cx < b.x || cx > b.x + b.w || cy < b.y || cy > b.y + b.h || (b.opacity ?? 1) < 0.9) continue; if (b.kind === 'shape' && isHex(b.color) && b.fill !== 'gradient' && (b.alpha ?? 1) > 0.9) return b.color; if (['image', 'mosaic', 'media', 'shape'].includes(b.kind)) return null; }
    return frame && !frame.bgImage && frame.fill !== 'gradient' && isHex(frame.color) ? frame.color : null;
};
const homeOf = (data: CanvasData) => { const home = new Map<string, CanvasNode>(); framesOf(data.nodes).forEach(f => contentOf(data.nodes, f).forEach(n => home.set(n.id, f))); return home; };
const unread = (data: CanvasData) => { const home = homeOf(data); return data.nodes.flatMap(n => { if (n.kind !== 'text' || !isHex(n.color)) return []; const on = ground(data.nodes, n, home.get(n.id)), need = (n.fontSize || 18) >= 32 || (n.bold && (n.fontSize || 18) >= 25) ? 3 : 4.5; return on && contrast(n.color, on) < need - 0.05 ? [{ id: n.id, on, need }] : []; }); };
const CORNERS = [[1, 0], [1, 1], [0, 0], [0, 1]] as const;
/** Mesmo canto em todos os slides: o que está livre no maior número deles. */
const logoSpots = (data: CanvasData, kit: BrandCore): { frame: CanvasNode; box: Rect; src: string }[] => {
    const known = new Set(kit.logos), bare = framesOf(data.nodes).filter(f => !f.hidden).map(f => ({ f, items: contentOf(data.nodes, f).filter(n => n.w * n.h < f.w * f.h * 0.6) })).filter(({ items }) => !items.some(n => n.src && known.has(n.src))); if (!kit.logos.length) return [];
    const spots = (f: CanvasNode, [right, low]: readonly [number, number]) => { const src = logoFor(kit, f.color)!, { w = 3, h = 1 } = kit.info?.[src] || {}, m = Math.min(f.w, f.h) * 0.045, k = Math.min((f.w * 0.13) / w, (f.h * 0.085) / h), size = { w: w * k, h: h * k }; return { src, box: { x: right ? f.x + f.w - m - size.w : f.x + m, y: low ? f.y + f.h - m - size.h : f.y + m, ...size } }; };
    const tries = CORNERS.map(corner => bare.flatMap(({ f, items }) => { const { src, box } = spots(f, corner); return items.some(n => overlaps(n, box, 6)) ? [] : [{ frame: f, box, src }]; })); return tries.sort((a, b) => b.length - a.length)[0] || [];
};
export const checkBrand = (data: CanvasData, kit: BrandCore): BrandFinding[] => {
    const colors = brandColors(kit), fonts = brandFonts(kit), home = homeOf(data), out: BrandFinding[] = [], where = (n?: CanvasNode) => (n ? (n.kind === 'frame' ? n.id : home.get(n.id)?.id) : undefined), plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    const odd = data.nodes.filter(n => !n.img?.art && paints(n).some(key => !fitsBrand(n[key]!, colors)));
    if (odd.length) { const shades = new Set(odd.flatMap(n => paints(n).map(key => n[key]!.toLowerCase()).filter(c => !fitsBrand(c, colors)))); out.push({ id: 'cores', label: 'Cores fora da marca', detail: `${plural(shades.size, 'cor', 'cores')} em ${plural(odd.length, 'elemento', 'elementos')}`, frame: where(odd[0]), fix: d => ({ ...d, nodes: d.nodes.map(n => { const bad = n.img?.art ? [] : paints(n).filter(key => !fitsBrand(n[key]!, colors)); return bad.length ? { ...n, ...Object.fromEntries(bad.map(key => [key, nearestColor(n[key]!, colors)])) } : n; }) }) }); }
    const strange = (n: CanvasNode) => WRITTEN.includes(n.kind) && ((Boolean(n.font) && !fonts.includes(n.font!)) || Boolean(n.rich?.some(p => p.runs.some(r => r.f && !fonts.includes(r.f))))), typed = data.nodes.filter(strange);
    if (typed.length) { const names = [...new Set(typed.flatMap(n => [n.font, ...(n.rich || []).flatMap(p => p.runs.map(r => r.f))]).filter((f): f is string => Boolean(f) && !fonts.includes(f!)))]; out.push({ id: 'fontes', label: 'Fontes fora da marca', detail: names.slice(0, 3).join(', ') + (names.length > 3 ? ` e mais ${names.length - 3}` : ''), frame: where(typed[0]), fix: d => ({ ...d, nodes: d.nodes.map(n => { if (!strange(n)) return n; const big = (n.fontSize || 18) >= 30; return { ...n, ...(n.font && !fonts.includes(n.font) ? { font: big ? kit.head : kit.body, fontRole: big ? 'head' as const : 'body' as const } : {}), ...(n.rich ? { rich: n.rich.map(p => ({ ...p, runs: p.runs.map(r => (r.f && !fonts.includes(r.f) ? { ...r, f: undefined } : r)) })) } : {}) }; }) }) }); }
    const weak = unread(data);
    if (weak.length) out.push({ id: 'leitura', label: 'Textos difíceis de ler', detail: `${plural(weak.length, 'texto', 'textos')} com pouco contraste com o fundo`, frame: home.get(weak[0].id)?.id, fix: d => { const list = new Map(unread(d).map(item => [item.id, item])); return { ...d, nodes: d.nodes.map(n => { const item = list.get(n.id); if (!item) return n; const own = [...colors].filter(c => contrast(c, item.on) >= item.need).sort((a, b) => far(a, n.color) - far(b, n.color))[0]; return { ...n, color: own && far(own, n.color) < 260 ? own : ensure(n.color, item.on, item.need), role: undefined }; }) }; } });
    const spots = logoSpots(data, kit);
    if (spots.length) out.push({ id: 'logo', label: 'Slides sem a logomarca', detail: `Dá para incluir em ${plural(spots.length, 'slide', 'slides')}, no mesmo canto livre`, frame: spots[0].frame.id, fix: d => ({ ...d, nodes: [...d.nodes, ...logoSpots(d, kit).map(({ box, src }): CanvasNode => ({ id: uid('n'), kind: 'image', ...box, color: '#ffffff', src, img: { fit: 'contain' } }))] }) });
    return out;
};
export { inkOf };
/** Nota de 0 a 100 do quanto a apresentação segue a marca. */
export const brandScore = (data: CanvasData, kit: BrandCore): number => { const colors = brandColors(kit), fonts = brandFonts(kit), painted = data.nodes.flatMap(n => (n.img?.art ? [] : paints(n).map(key => fitsBrand(n[key]!, colors)))), typed = data.nodes.filter(n => WRITTEN.includes(n.kind) && n.font).map(n => fonts.includes(n.font!)), texts = data.nodes.filter(n => n.kind === 'text').length, share = (list: boolean[]) => (list.length ? list.filter(Boolean).length / list.length : 1); return Math.round((share(painted) * 0.4 + share(typed) * 0.35 + (texts ? 1 - unread(data).length / texts : 1) * 0.25) * 100); };

// ---------------------------------------------------------------- cores

/** Série de cores para gráficos: as da marca e, quando faltam, tons delas que se distinguem entre si. */
export const chartSeries = (colors: string[], count = 6, bg = '#ffffff'): string[] => { const base = colors.filter(c => isHex(c) && hsl(c)[1] > 0.12 && contrast(c, bg) >= 1.5), out: string[] = []; const add = (c: string) => { if (out.length < count && out.every(o => far(o, c) > 70)) out.push(c); }; (base.length ? base : ['#4f46e5']).forEach(add); [0.45, -0.35, 0.68, -0.6].forEach(k => (base.length ? base : ['#4f46e5']).forEach(c => add(mix(c, k > 0 ? '#ffffff' : '#111827', Math.abs(k))))); return out; };
/** Nível de leitura de um texto sobre um fundo, no padrão internacional. */
export const readingLevel = (ink: string, on: string): { ratio: number; label: 'Ótima' | 'Boa' | 'Só títulos' | 'Não usar' } => { const ratio = contrast(ink, on); return { ratio, label: ratio >= 7 ? 'Ótima' : ratio >= 4.5 ? 'Boa' : ratio >= 3 ? 'Só títulos' : 'Não usar' }; };
const NAMES: [number, string][] = [[14, 'Vermelho'], [40, 'Laranja'], [66, 'Amarelo'], [90, 'Verde-limão'], [160, 'Verde'], [192, 'Turquesa'], [215, 'Azul-claro'], [250, 'Azul'], [285, 'Violeta'], [325, 'Magenta'], [346, 'Rosa'], [361, 'Vermelho']];
export const colorName = (hex: string) => { const [h, s, l] = hsl(hex); if (l > 0.96) return 'Branco'; if (l < 0.07) return 'Preto'; if (s < 0.1) return l > 0.6 ? 'Cinza-claro' : l > 0.3 ? 'Cinza' : 'Grafite'; const name = h > 14 && h < 46 && l < 0.42 ? 'Marrom' : NAMES.find(([to]) => h <= to)![1]; return `${name}${l > 0.8 ? ' suave' : l < 0.25 ? ' escuro' : ''}`.replace('claro suave', 'suave').replace('claro escuro', 'escuro'); };
