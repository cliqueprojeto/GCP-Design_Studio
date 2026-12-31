/** Camadas de uma imagem: fotos, textos e cores sobre a imagem de fundo. O arquivo final é um só; as camadas ficam guardadas para editar depois. */
import { fontStack } from './fonts';
import { uid } from './types';
import type { PhotoLayer } from './types';

export type Blend = NonNullable<PhotoLayer['blend']>;
export const BLENDS: [Blend, string][] = [['source-over', 'Normal'], ['multiply', 'Multiplicar'], ['screen', 'Clarear'], ['overlay', 'Sobrepor'], ['soft-light', 'Luz suave'], ['hard-light', 'Luz direta'], ['darken', 'Escurecer'], ['lighten', 'Iluminar'], ['color-dodge', 'Subexposição'], ['color-burn', 'Superexposição'], ['difference', 'Diferença'], ['hue', 'Matiz'], ['saturation', 'Saturação'], ['color', 'Cor'], ['luminosity', 'Luminosidade']];
/** Camada aberta no editor: com o desenho pronto. */
export interface OpenLayer extends PhotoLayer { canvas: HTMLCanvasElement; /** O desenho mudou e precisa ser enviado. */ dirty?: boolean }

export const drawText = (l: Pick<PhotoLayer, 'text' | 'font' | 'size' | 'bold' | 'color' | 'align'>): HTMLCanvasElement => {
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d')!, size = l.size || 80, font = `${l.bold ? 700 : 400} ${size}px ${fontStack(l.font)}`, lines = (l.text || ' ').split('\n'); g.font = font;
    const wide = Math.max(1, ...lines.map(line => g.measureText(line).width)), pad = size * 0.2; canvas.width = Math.ceil(wide + pad * 2); canvas.height = Math.ceil(lines.length * size * 1.22 + pad);
    g.font = font; g.fillStyle = l.color || '#ffffff'; g.textBaseline = 'middle'; g.textAlign = l.align || 'center'; const x = l.align === 'left' ? pad : l.align === 'right' ? canvas.width - pad : canvas.width / 2;
    lines.forEach((line, i) => g.fillText(line, x, pad / 2 + size * 1.22 * (i + 0.5))); return canvas;
};
const clear = (hex: string) => `${hex}00`;
export const drawFill = (l: Pick<PhotoLayer, 'paint' | 'color' | 'color2'>, w: number, h: number): HTMLCanvasElement => {
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(w)); canvas.height = Math.max(1, Math.round(h)); const g = canvas.getContext('2d')!, a = l.color || '#000000', b = l.color2 || clear(a);
    if (l.paint === 'linear') { const f = g.createLinearGradient(0, h, 0, 0); f.addColorStop(0, a); f.addColorStop(1, b); g.fillStyle = f; } else if (l.paint === 'vignette') { const f = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.hypot(w, h) / 2); f.addColorStop(0, clear(a)); f.addColorStop(1, a); g.fillStyle = f; } else g.fillStyle = a;
    g.fillRect(0, 0, w, h); return canvas;
};
export const textLayer = (w: number, h: number, patch: Partial<PhotoLayer> = {}): OpenLayer => { const l = { id: uid('l'), kind: 'text' as const, name: 'Texto', text: 'Seu texto', font: 'Montserrat', bold: true, color: '#ffffff', size: Math.round(w / 10), shadow: true, x: w / 2, y: h / 2, ...patch }, canvas = drawText(l); return { ...l, w: canvas.width, h: canvas.height, canvas, dirty: true }; };
export const fillLayer = (w: number, h: number, paint: PhotoLayer['paint'], name: string, patch: Partial<PhotoLayer> = {}): OpenLayer => { const l = { id: uid('l'), kind: 'fill' as const, name, paint, color: '#111827', x: w / 2, y: h / 2, w, h, ...patch }; return { ...l, canvas: drawFill(l, w, h), dirty: true }; };
export const photoLayer = (canvas: HTMLCanvasElement, w: number, h: number, name: string, patch: Partial<PhotoLayer> = {}): OpenLayer => { const k = Math.min(1, (w * 0.6) / canvas.width, (h * 0.6) / canvas.height); return { id: uid('l'), kind: 'photo', name, x: w / 2, y: h / 2, w: canvas.width * k, h: canvas.height * k, ...patch, canvas, dirty: true }; };
/** Junta tudo sobre o fundo. */
export const compose = (base: HTMLCanvasElement, layers: OpenLayer[], out = document.createElement('canvas')): HTMLCanvasElement => {
    if (out.width !== base.width || out.height !== base.height) { out.width = base.width; out.height = base.height; } const g = out.getContext('2d', { willReadFrequently: true })!; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, out.width, out.height); g.drawImage(base, 0, 0); g.imageSmoothingQuality = 'high';
    for (const l of layers) { if (l.hidden) continue; g.save(); g.globalAlpha = l.opacity ?? 1; g.globalCompositeOperation = l.blend || 'source-over'; g.translate(l.x, l.y); g.rotate(((l.rot || 0) * Math.PI) / 180); g.scale(l.flip ? -1 : 1, 1); if (l.shadow) { const k = base.width / 100; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = k * 1.6; g.shadowOffsetY = k * 0.6; } g.drawImage(l.canvas, -l.w / 2, -l.h / 2, l.w, l.h); g.restore(); }
    return out;
};
/** Ponto da imagem visto de dentro da camada, com o centro em zero. */
export const inside = (l: PhotoLayer, x: number, y: number) => { const a = (-(l.rot || 0) * Math.PI) / 180, dx = x - l.x, dy = y - l.y; return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) }; };
export const layerAt = (layers: OpenLayer[], x: number, y: number) => [...layers].reverse().find(l => { if (l.hidden || l.locked) return false; const p = inside(l, x, y); return Math.abs(p.x) <= l.w / 2 && Math.abs(p.y) <= l.h / 2; });
/** Acompanha a imagem quando ela gira um quarto ou é endireitada. */
export const turnLayers = (layers: OpenLayer[], w: number, h: number, deg: number, k = 1): OpenLayer[] => layers.map(l => { if (deg === 90) return { ...l, x: h - l.y, y: l.x, rot: ((l.rot || 0) + 90) % 360 }; const a = (deg * Math.PI) / 180, dx = (l.x - w / 2) * k, dy = (l.y - h / 2) * k; return { ...l, x: w / 2 + dx * Math.cos(a) - dy * Math.sin(a), y: h / 2 + dx * Math.sin(a) + dy * Math.cos(a), w: l.w * k, h: l.h * k, rot: (l.rot || 0) + deg }; });
export const plain = ({ canvas: _canvas, dirty: _dirty, ...l }: OpenLayer): PhotoLayer => JSON.parse(JSON.stringify(l));
