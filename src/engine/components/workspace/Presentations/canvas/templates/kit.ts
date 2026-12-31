/** Peças para montar páginas de modelo: medem o espaço, escolhem o tamanho da letra e se rearranjam conforme o formato. */
import { contrast, mix, readable } from '../palette';
import { sceneOf } from '../scenes';
import { uid, type CanvasNode, type DeckStyle, type ImageLook, type MosaicSplit, type NodeChart, type NodeTable, type Role, type SceneId, type TextEffect } from '../types';
import { guessWidth } from '../letters';
import { ART_ICONS, type ArtIcon } from './icons';

export interface Box { x: number; y: number; w: number; h: number }
/** Medida exata, disponível quando as fontes já carregaram; sem ela vale a estimativa. */
let ruler: ((text: string, font: string, bold: boolean) => number) | null = null;
export const setRuler = (measure: typeof ruler) => { ruler = measure; };
const letters = (text: string, font: string, upper?: boolean) => { if (ruler) return ruler(upper ? text.toLocaleUpperCase('pt-BR') : text, font, true) * 1.004; return guessWidth(text, font, upper); };
export const countLines = (text: string, width: number, size: number, font: string, upper?: boolean) => text.split('\n').reduce((sum, para) => {
    let lines = 1, used = 0; const space = letters(' ', font) * size;
    for (const word of para.split(/ +/).filter(Boolean)) { const w = letters(word, font, upper) * size; if (used && used + space + w > width) { lines++; used = w; } else used += (used ? space : 0) + w; }
    return sum + lines;
}, 0);
export interface TextOptions { role?: Role; color?: string; head?: boolean; bold?: boolean; italic?: boolean; upper?: boolean; align?: 'left' | 'center' | 'right'; valign?: 'top' | 'middle' | 'bottom'; letter?: number; lh?: number; min?: number; list?: 'bullet' | 'number' | 'check'; effect?: TextEffect; rot?: number; anim?: CanvasNode['anim'] }

export class Page {
    nodes: CanvasNode[] = [];
    /** Unidade: 1 num slide de 720 de altura. Margens e letras crescem com o formato. */
    u: number; m: number; tall: boolean; wide: boolean; strip: boolean;
    constructor(public w: number, public h: number, public s: DeckStyle, boost = 1) {
        this.u = Math.min(w, h * 1.15, (w + h) / 2.6) / 720 * boost; const r = w / h;
        this.tall = r < 1.15; this.wide = r >= 1.15; this.strip = r > 2.4; this.m = Math.round(Math.min(w, h) * (this.tall ? 0.085 : 0.1));
    }
    get inner(): Box { return { x: this.m, y: this.m, w: this.w - this.m * 2, h: this.h - this.m * 2 }; }
    add(node: Partial<CanvasNode> & Pick<CanvasNode, 'kind' | 'x' | 'y' | 'w' | 'h'>) { const r = (v: number) => Math.round(v * 10) / 10; this.nodes.push({ color: 'transparent', ...node, id: uid('n'), x: r(node.x), y: r(node.y), w: r(Math.max(2, node.w)), h: r(Math.max(2, node.h)) } as CanvasNode); return this; }
    bg(role: Role | string, color2?: string) { const isRole = role in this.s, color = isRole ? (this.s as unknown as Record<string, string>)[role] : role; this.ground = { color, role: isRole ? (role as Role) : undefined, ...(color2 ? { fill: 'gradient', color2 } : {}) }; return this; }
    ground: Partial<CanvasNode> = {};
    get back() { return this.ground.color || this.s.bg; }
    /** Texto que cabe na caixa. Devolve a altura usada, para o próximo elemento encostar nele. */
    text(value: string, box: Box, size: number, o: TextOptions = {}): number {
        const font = o.head ? this.s.head : this.s.body, lh = o.lh ?? (o.head ? 1.08 : 1.4), role = o.color ? undefined : o.role || (o.head ? 'ink' : 'muted'), room = box.w - (o.list ? size * 1.4 : 0); let z = size * this.u * (o.head ? (font === 'Bebas Neue' ? 1.3 : 1) : 1.16);
        const low = (o.min ?? 9) * this.u, longest = value.split(/[ \n]+/).sort((a, b) => b.length - a.length).slice(0, 4), spread = 1 + (o.letter || 0) * 1.6;
        const fits = () => longest.every(word => letters(word, font, o.upper) * z * spread <= room) && countLines(value, room / spread, z, font, o.upper) * z * lh <= box.h + 1;
        while (z > low && !fits()) z *= 0.95;
        z = Math.round(z * 10) / 10; const used = Math.min(box.h, countLines(value, room / spread, z, font, o.upper) * z * lh), top = box.y + (o.valign === 'middle' ? (box.h - used) / 2 : o.valign === 'bottom' ? box.h - used : 0);
        this.add({ kind: 'text', x: box.x, y: o.valign ? box.y : top, w: box.w, h: o.valign ? box.h : used, valign: o.valign, text: value, fontSize: z, font, fontRole: o.head ? 'head' : 'body', bold: o.bold ?? (o.head && !['DM Serif Display', 'Abril Fatface', 'Bebas Neue', 'Righteous'].includes(font)), italic: o.italic, upper: o.upper, align: o.align, letter: o.letter, lh, list: o.list, effect: o.effect, rot: o.rot, anim: o.anim, color: o.color || this.s[role as Role], role });
        return used;
    }
    /** Cor de texto que se lê sobre a cor indicada. */
    on(color: string, soft = false) { const best = contrast(this.s.ink, color) >= 6 ? this.s.ink : contrast(this.s.bg, color) >= 6 ? this.s.bg : readable(color); return soft ? mix(best, color, 0.22) : best; }
    box(b: Box, role: Role | string, o: Partial<CanvasNode> = {}) { const isRole = role in this.s; return this.add({ kind: 'shape', shape: 'rect', corner: 'square', ...b, color: isRole ? (this.s as unknown as Record<string, string>)[role] : role, role: isRole ? (role as Role) : undefined, ...o }); }
    lib(id: string, b: Box, role: Role | string, o: Partial<CanvasNode> = {}) { return this.box(b, role, { shape: 'lib', lib: id, corner: undefined, ...o }); }
    dot(cx: number, cy: number, r: number, role: Role | string, o: Partial<CanvasNode> = {}) { return this.box({ x: cx - r, y: cy - r, w: r * 2, h: r * 2 }, role, { shape: 'ellipse', corner: undefined, ...o }); }
    photo(b: Box, scene: SceneId, img: ImageLook = {}, o: Partial<CanvasNode> = {}) { return this.add({ kind: 'image', ...b, color: '#ffffff', img: { fit: 'cover', ...img, scene: sceneOf(scene, this.s) }, ...o }); }
    icon(name: ArtIcon, x: number, y: number, size: number, role: Role | string = 'accent') { const isRole = role in this.s; return this.add({ kind: 'icon', x, y, w: size, h: size, icon: ART_ICONS[name], stroke: 1.8, color: isRole ? (this.s as unknown as Record<string, string>)[role] : role, role: isRole ? (role as Role) : undefined }); }
    chart(b: Box, chart: NodeChart, o: Partial<CanvasNode> = {}) { return this.add({ kind: 'chart', ...b, color: this.s.accent, role: 'accent', color2: this.s.accent2, textColor: this.s.ink, textRole: 'ink', font: this.s.body, fontRole: 'body', chart, ...o }); }
    table(b: Box, table: NodeTable, o: Partial<CanvasNode> = {}) { return this.add({ kind: 'table', ...b, color: this.s.accent, role: 'accent', textColor: this.s.ink, textRole: 'ink', font: this.s.body, fontRole: 'body', fontSize: 17 * this.u, table: { look: 'lines', ...table }, ...o }); }
    mosaic(b: Box, scenes: SceneId[], tree: MosaicSplit, o: { gap?: number; radius?: number; mask?: string } = {}) { return this.add({ kind: 'mosaic', ...b, color: 'transparent', mosaic: { tree, gap: (o.gap ?? 14) * this.u, radius: (o.radius ?? 0) * this.u, mask: o.mask, items: scenes.map(id => ({ img: { scene: sceneOf(id, this.s) } })) } }); }
    button(text: string, b: Box, o: Partial<CanvasNode> = {}) { return this.add({ kind: 'button', ...b, text, color: this.s.accent, role: 'accent', font: this.s.body, fontRole: 'body', fontSize: Math.min(b.h * 0.38, (b.w * 1.5) / Math.max(8, text.length)), button: { variant: 'solid', shape: 'pill' }, ...o }); }
    line(x: number, y: number, w: number, role: Role | string = 'accent', thick = 4) { return this.box({ x, y, w, h: thick * this.u }, role); }
}
/** Divide a caixa em partes iguais, com espaço entre elas. */
export const cells = (b: Box, cols: number, rows: number, gap: number): Box[] => Array.from({ length: cols * rows }, (_, i) => { const w = (b.w - gap * (cols - 1)) / cols, h = (b.h - gap * (rows - 1)) / rows; return { x: b.x + (i % cols) * (w + gap), y: b.y + Math.floor(i / cols) * (h + gap), w, h }; });
export const inset = (b: Box, x: number, y = x): Box => ({ x: b.x + x, y: b.y + y, w: b.w - x * 2, h: b.h - y * 2 });
/** Duas partes: lado a lado no formato deitado, uma sobre a outra no em pé. */
export const halves = (p: Page, b: Box, k = 0.5, gap = 0): [Box, Box] => (p.tall ? [{ ...b, h: b.h * k - gap / 2 }, { ...b, y: b.y + b.h * k + gap / 2, h: b.h * (1 - k) - gap / 2 }] : [{ ...b, w: b.w * k - gap / 2 }, { ...b, x: b.x + b.w * k + gap / 2, w: b.w * (1 - k) - gap / 2 }]);
export type Draw = (p: Page) => void;
