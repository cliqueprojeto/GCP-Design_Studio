/** Produtos e kits montados com as imagens escolhidas. Usado pelo painel de Mockups e pelo conector. */
import { KITS, mockupOf, paperOf, sharedSpots, withLayers, type KitTint, type Mockup, type PrintMode, type Spot } from './mockups';
import { mix } from './palette';
import { uid, type CanvasNode, type DeckStyle } from './types';

export type ArtSize = { src?: string; nw?: number; nh?: number };
export const tintOf = (tint: KitTint, m: Mockup, s: DeckStyle) => (tint === 'accent' ? s.accent : tint === 'accent2' ? s.accent2 : tint === 'light' ? '#ffffff' : tint === 'dark' ? '#1b1f29' : m.tint);
/** Um produto com uma ou várias imagens, na altura pedida. */
export const productNode = (m: Mockup, tint: string, arts: ArtSize[], how: PrintMode | '' = '', finish?: 'flat', h = m.h): CanvasNode => {
    const base: CanvasNode = { id: uid('n'), kind: 'image', x: 0, y: 0, w: (m.w * h) / m.h, h, color: '#ffffff', img: { frame: m.id, frameColor: tint, finish, fit: 'contain' } }, many = how === 'area' || !how ? sharedSpots(arts.length, m.w > m.h) : [{ mode: how } as Spot, ...sharedSpots(Math.max(1, arts.length - 1), m.w > m.h)], first = arts[0], thin = first?.nw && first.nh && (first.nw / first.nh > 2.4 || first.nh / first.nw > 2.4);
    return arts.length ? withLayers(base, arts.map((a, i) => ({ ...a, spot: arts.length === 1 && !how && m.full && !thin ? { mode: 'full' } : many[i] }))) : base;
};
/** Slide com os produtos de um kit. `arts` devolve as imagens de cada produto, conforme a cor em que elas ficam. */
export const kitScene = (k: (typeof KITS)[number], w: number, h: number, style: DeckStyle, arts: (surface: string, i: number) => ArtSize[], { name = '', how = '' as PrintMode | '', finish = undefined as 'flat' | undefined } = {}): CanvasNode[] => {
    const ground = k.ground === 'accent' ? style.accent : k.ground === 'dark' ? '#14161c' : k.ground === 'soft' ? mix(style.accent, '#ffffff', 0.86) : '#f3f4f7', unit = Math.min(w / 960, h / 540), ox = (w - 960 * unit) / 2, oy = (h - 540 * unit) / 2;
    return [{ id: uid('f'), kind: 'frame', x: 0, y: 0, w, h, color: ground, text: name } as CanvasNode, ...k.pieces.map((p, i) => { const m = mockupOf(p.id)!, color = tintOf(p.tint, m, style), n = productNode(m, color, arts(paperOf(m.id, color), i), how, finish, p.h * 540 * unit); return { ...n, rot: p.rot, x: ox + p.x * 960 * unit - n.w / 2, y: oy + p.y * 540 * unit - n.h / 2 }; })];
};
