/** Lousa e modelos → elementos do editor próprio. Os identificadores são mantidos: quem abre junto chega ao mesmo resultado. */
import { buildSlides, parseDeck, slidesOf, type DeckElement, type DeckSettings, type DeckTheme, type SlideSpec } from '../deckModel';
import type { DeckFiles } from '../deckRender';
import { SLIDE } from './geometry';
import { STYLES } from './palette';
import { uid, type CanvasData, type CanvasEdge, type CanvasNode, type DeckStyle, type Role } from './types';

const FONT: Record<number, string> = { 1: 'Kalam', 2: 'Inter', 3: 'JetBrains Mono', 5: 'Kalam', 6: 'Nunito', 7: 'Lilita One', 8: 'JetBrains Mono', 9: 'Inter' };
const hex = (value: unknown, fallback: string) => { const v = String(value || ''); return /^#[0-9a-f]{3}$/i.test(v) ? `#${v.slice(1).replace(/./g, c => c + c)}` : /^#[0-9a-f]{6}/i.test(v) ? v.slice(0, 7) : v === 'transparent' ? 'transparent' : fallback; };
const clean = <T extends object>(value: T): T => JSON.parse(JSON.stringify(value));
const n2 = (v: number) => Math.round(v * 100) / 100;

export const themeOfStyle = (style: DeckStyle): DeckTheme => ({ id: style.id, label: style.label, bg: style.bg, ink: style.ink, muted: style.muted, accent: style.accent, soft: style.soft, onAccent: style.onAccent });
export const sceneToCanvas = (elements: readonly DeckElement[], files: DeckFiles, deck: DeckSettings, background = '#ffffff', style?: DeckStyle): CanvasData => {
    const live = elements.filter(el => !el.isDeleted), frames = slidesOf(live, deck.order), nodes: CanvasNode[] = [], edges: CanvasEdge[] = [], absorbed = new Set<string>();
    const labels = new Map(live.filter(el => el.type === 'text' && el.containerId).map(el => [el.containerId!, el]));
    const known = new Set(live.filter(el => ['rectangle', 'ellipse', 'diamond', 'image', 'text'].includes(el.type) && !el.containerId).map(el => el.id));
    const base = (el: DeckElement) => ({ id: el.id, x: n2(el.x), y: n2(el.y), w: Math.max(2, n2(el.width)), h: Math.max(2, n2(el.height)), rot: el.angle ? n2((el.angle * 180) / Math.PI) : undefined, opacity: (el.opacity ?? 100) < 100 ? el.opacity / 100 : undefined, locked: el.locked || undefined, g: el.groupIds?.[el.groupIds.length - 1], link: el.link ? { type: 'url' as const, target: el.link } : undefined });
    const fontOf = (el: DeckElement) => (style && el.customData?.role ? ((el.fontSize || 0) >= 34 ? style.head : style.body) : FONT[el.fontFamily] || 'Nunito');
    const words = (el: DeckElement) => ({ text: String(el.originalText || el.text || ''), fontSize: Math.round(el.fontSize || 20), font: fontOf(el), align: el.textAlign, lh: el.lineHeight ? n2(el.lineHeight) : undefined });
    frames.forEach(frame => {
        const cover = live.find(el => el.customData?.role === 'bg' && Math.abs(el.x - frame.x) < 2 && Math.abs(el.y - frame.y) < 2 && Math.abs(el.width - frame.width) < 4 && Math.abs(el.height - frame.height) < 4), meta = deck.slides[frame.id] || {};
        if (cover) absorbed.add(cover.id);
        nodes.push({ ...base(frame), locked: undefined, kind: 'frame', color: cover ? hex(cover.backgroundColor, '#ffffff') : hex(background, '#ffffff'), role: 'bg', text: frame.name || '', notes: meta.notes, hidden: meta.hidden, slideTr: meta.transition, slideDur: meta.duration, link: undefined });
    });
    live.forEach(el => {
        if (absorbed.has(el.id) || el.type === 'frame' || el.type === 'magicframe') return;
        const role = el.customData?.role as Role | undefined, edge = { strokeColor: hex(el.strokeColor, '#1f2937'), strokeW: el.strokeWidth || 1, strokeDash: el.strokeStyle === 'solid' ? undefined : el.strokeStyle };
        if (el.type === 'text') { if (el.containerId && known.has(el.containerId)) return; nodes.push({ ...base(el), w: n2(el.width) + (el.autoResize === false ? 0 : 6), kind: 'text', color: hex(el.strokeColor, '#0f172a'), role, fontRole: role ? ((el.fontSize || 0) >= 34 ? 'head' : 'body') : undefined, bold: role && (el.fontSize || 0) >= 34 ? true : undefined, ...words(el) }); return; }
        if (['rectangle', 'ellipse', 'diamond'].includes(el.type)) {
            const label = labels.get(el.id);
            nodes.push({ ...base(el), kind: 'shape', shape: el.type === 'rectangle' ? 'rect' : (el.type as 'ellipse'), corner: el.type === 'rectangle' ? (el.roundness ? (Math.min(el.width, el.height) < 16 ? 'pill' : 'rounded') : 'square') : undefined, color: hex(el.backgroundColor, 'transparent'), role, ...(hex(el.strokeColor, '#1f2937') === 'transparent' ? {} : edge), ...(label ? { ...words(label), textColor: hex(label.strokeColor, '#1f2937') } : {}) });
            return;
        }
        if (el.type === 'image') { const file = files[el.fileId]; if (!file?.dataURL) return; const c = el.crop; nodes.push({ ...base(el), kind: 'image', color: '#ffffff', src: file.dataURL, img: { flipX: el.scale?.[0] < 0 || undefined, flipY: el.scale?.[1] < 0 || undefined, fit: 'cover', ...(c?.naturalWidth ? { nw: c.naturalWidth, nh: c.naturalHeight, crop: { x: c.x / c.naturalWidth, y: c.y / c.naturalHeight, w: c.width / c.naturalWidth, h: c.height / c.naturalHeight } } : {}) } }); return; }
        if (['line', 'arrow', 'freedraw', 'draw'].includes(el.type)) {
            const from = el.startBinding?.elementId, to = el.endBinding?.elementId, arrow = el.endArrowhead ? (el.startArrowhead ? 'both' : 'end') : 'none';
            if (el.type === 'arrow' && known.has(from) && known.has(to)) { const label = labels.get(el.id); edges.push({ id: el.id, from, to, arrow, style: el.elbowed ? 'elbow' : el.roundness ? 'curve' : 'straight', color: hex(el.strokeColor, '#64748b'), width: el.strokeWidth || 2, dash: el.strokeStyle, label: label ? String(label.originalText || label.text) : undefined }); return; }
            const pts = (el.points || []) as [number, number][];
            if (pts.length < 2) return;
            const pad = (el.strokeWidth || 2) + 4, minX = Math.min(...pts.map(p => p[0])) - pad, minY = Math.min(...pts.map(p => p[1])) - pad;
            nodes.push({ ...base(el), x: n2(el.x + minX), y: n2(el.y + minY), w: n2(Math.max(...pts.map(p => p[0])) - minX + pad), h: n2(Math.max(...pts.map(p => p[1])) - minY + pad), kind: 'draw', color: hex(el.strokeColor, '#1f2937'), role, stroke: el.strokeWidth || 2, points: pts.flatMap(p => [n2(p[0] - minX), n2(p[1] - minY)]), tip: el.type === 'arrow' && arrow !== 'none' ? (arrow as 'end') : undefined });
        }
    });
    return clean({ nodes, edges, present: { transition: deck.transition, duration: deck.duration, timer: deck.timer }, ...(style ? { style } : {}) });
};

/** Apresentação do modelo antigo → editor próprio, com o estilo correspondente às cores dela. */
export const convertDeck = (scene: { elements: DeckElement[]; files: DeckFiles; background: string }, raw: unknown): CanvasData => {
    const deck = parseDeck(raw), style = STYLES.find(item => item.id === deck.theme);
    return { ...sceneToCanvas(scene.elements, scene.files, deck, scene.background, style), view: 'slides' };
};
/** Modelos e conteúdo do GCP → slides com o estilo atual, nos próximos espaços livres. */
export const specsToNodes = (specs: SlideSpec[], style: DeckStyle, existing: CanvasNode[] = [], files: DeckFiles = {}): CanvasNode[] => {
    const built = buildSlides(specs, themeOfStyle(style), existing.map(n => ({ id: n.id, type: 'rectangle', x: n.x, y: n.y, width: n.w, height: n.h })));
    return sceneToCanvas(built.elements, files, parseDeck({ order: built.order, slides: built.slides }), style.bg, style).nodes;
};
/** Copia elementos com identificadores novos, preservando grupos, conectores e vínculos com slides. */
export const cloneNodes = (nodes: CanvasNode[], edges: CanvasEdge[], dx = 0, dy = 0): { nodes: CanvasNode[]; edges: CanvasEdge[] } => {
    const ids = new Map(nodes.map(n => [n.id, uid('n')])), groups = new Map<string, string>();
    const group = (g?: string) => { if (!g) return undefined; if (!groups.has(g)) groups.set(g, uid('g')); return groups.get(g); };
    return clean({ nodes: nodes.map(n => ({ ...n, id: ids.get(n.id)!, x: n.x + dx, y: n.y + dy, z: undefined, g: group(n.g), slides: n.slides?.map(id => ids.get(id) || id), ...(n.link?.type === 'slide' ? { link: { ...n.link, target: ids.get(n.link.target) || n.link.target } } : {}), ...(n.chart?.link?.kind === 'table' ? { chart: { ...n.chart, link: { ...n.chart.link, id: ids.get(n.chart.link.id) || n.chart.link.id } } } : {}) })), edges: edges.filter(e => ids.has(e.from) && ids.has(e.to)).map(e => ({ ...e, id: uid('e'), z: undefined, from: ids.get(e.from)!, to: ids.get(e.to)! })) });
};
/** Arquivo do Excalidraw: biblioteca (.excalidrawlib), desenho (.excalidraw) ou o que foi copiado de lá. */
export const readExcalidraw = (text: string): { name?: string; data: CanvasData }[] => {
    const file = JSON.parse(text), deck = parseDeck(null);
    const one = (elements: DeckElement[], files: DeckFiles = {}) => sceneToCanvas(elements, files, deck);
    if (Array.isArray(file.libraryItems)) return file.libraryItems.map((item: any) => ({ name: item.name, data: one(item.elements || []) })).filter((item: any) => item.data.nodes.length);
    if (Array.isArray(file.library)) return file.library.map((elements: DeckElement[]) => ({ data: one(elements) })).filter((item: any) => item.data.nodes.length);
    if (Array.isArray(file.elements)) return [{ data: one(file.elements, file.files) }].filter(item => item.data.nodes.length);
    throw new Error('ARQUIVO_INVALIDO');
};
export const readCanvas = (raw?: string): CanvasData | null => { try { const data = JSON.parse(raw || 'null'); return data && Array.isArray(data.nodes) ? { ...data, edges: Array.isArray(data.edges) ? data.edges : [] } : null; } catch { return null; } };
export { SLIDE };
