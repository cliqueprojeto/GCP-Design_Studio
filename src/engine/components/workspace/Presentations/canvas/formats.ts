/** Tamanhos de página: telas, papel, redes, impressos grandes e medida livre. 96 pontos por polegada, como no resto do editor. */
import { framesOf, slideItems, SLIDE, type Rect } from './geometry';
import { reflow } from './reflow';
import type { CanvasData, CanvasNode } from './types';

export type Unit = 'px' | 'mm' | 'cm';
export interface PageSize { w: number; h: number }
export interface PageFormat extends PageSize { id: string; label: string; group: FormatGroup; /** Medida escrita para a pessoa. */ hint: string }
export const FORMAT_GROUPS = { telas: 'Telas', papel: 'Papel', redes: 'Redes sociais', grandes: 'Cartazes e banners', pequenos: 'Convites, cartões e crachás' } as const;
export type FormatGroup = keyof typeof FORMAT_GROUPS;
export const MAX_SIDE = 14000, MIN_SIDE = 120;
const MM = 96 / 25.4;
export const fromUnit = (value: number, unit: Unit) => Math.round(value * (unit === 'px' ? 1 : unit === 'cm' ? MM * 10 : MM));
export const toUnit = (px: number, unit: Unit) => (unit === 'px' ? Math.round(px) : Math.round((px / (unit === 'cm' ? MM * 10 : MM)) * (unit === 'cm' ? 10 : 1)) / (unit === 'cm' ? 10 : 1));
const paper = (id: string, label: string, group: FormatGroup, w: number, h: number): PageFormat => ({ id, label, group, w: fromUnit(w, 'mm'), h: fromUnit(h, 'mm'), hint: w >= 400 || h >= 700 ? `${w / 10} × ${h / 10} cm`.replace(/\./g, ',') : `${w} × ${h} mm` });
const screen = (id: string, label: string, group: FormatGroup, w: number, h: number, hint = `${w} × ${h} px`): PageFormat => ({ id, label, group, w, h, hint });
export const FORMATS: PageFormat[] = [
    screen('wide', 'Apresentação 16:9', 'telas', SLIDE.w, SLIDE.h, 'Projetor e TV'), screen('classic', 'Apresentação 4:3', 'telas', 960, 720, 'Projetor antigo e tablet'), screen('ultra', 'Telão 21:9', 'telas', 1680, 720, 'Painel de LED largo'), screen('totem', 'Totem 9:16', 'telas', 1080, 1920, 'TV em pé'),
    paper('a4', 'A4', 'papel', 210, 297), paper('a3', 'A3', 'papel', 297, 420), paper('a5', 'A5', 'papel', 148, 210), paper('a6', 'A6', 'papel', 105, 148), paper('carta', 'Carta', 'papel', 216, 279), paper('oficio', 'Ofício', 'papel', 216, 330), paper('dl', 'Filipeta 1/3 de A4', 'papel', 99, 210),
    screen('post', 'Post quadrado', 'redes', 1080, 1080), screen('feed', 'Post vertical 4:5', 'redes', 1080, 1350), screen('story', 'Story e Reels', 'redes', 1080, 1920), screen('capa', 'Capa de evento', 'redes', 1920, 1005), screen('youtube', 'Miniatura de vídeo', 'redes', 1280, 720), screen('email', 'Cabeçalho de e-mail', 'redes', 1200, 400),
    paper('a2', 'Cartaz A2', 'grandes', 420, 594), paper('a1', 'Cartaz A1', 'grandes', 594, 841), paper('cartaz', 'Cartaz 46 × 64', 'grandes', 460, 640), paper('banner', 'Banner 90 × 120', 'grandes', 900, 1200), paper('rollup', 'Roll-up 80 × 200', 'grandes', 800, 2000), paper('faixa', 'Faixa 300 × 100', 'grandes', 3000, 1000), paper('painel', 'Painel de fundo 300 × 200', 'grandes', 3000, 2000),
    paper('convite', 'Convite 10 × 15', 'pequenos', 100, 150), paper('convite20', 'Convite 15 × 21', 'pequenos', 150, 210), paper('visita', 'Cartão de visita', 'pequenos', 90, 50), paper('cracha', 'Crachá', 'pequenos', 100, 140), paper('marcador', 'Marcador de página', 'pequenos', 50, 180), paper('ingresso', 'Ingresso', 'pequenos', 200, 70), paper('adesivo', 'Adesivo redondo', 'pequenos', 80, 80),
];
export const formatById = (id: string) => FORMATS.find(item => item.id === id) || FORMATS[0];
export const turn = ({ w, h }: PageSize): PageSize => ({ w: h, h: w });
export const clampSize = ({ w, h }: PageSize): PageSize => { const fit = (v: number) => Math.round(Math.min(MAX_SIDE, Math.max(MIN_SIDE, Number.isFinite(v) ? v : SLIDE.w))); return { w: fit(w), h: fit(h) }; };
/** Formato conhecido com essas medidas, em qualquer orientação. */
export const formatOf = ({ w, h }: PageSize) => { const same = (a: number, b: number) => Math.abs(a - b) <= 2; return FORMATS.find(item => (same(item.w, w) && same(item.h, h)) || (same(item.w, h) && same(item.h, w))); };
export const sizeText = (size: PageSize) => { const known = formatOf(size), way = Math.abs(size.w - size.h) < 3 ? '' : size.w > size.h ? ', paisagem' : ', retrato'; return known ? `${known.label}${known.group === 'telas' || known.group === 'redes' ? (known.w > known.h) === (size.w > size.h) ? '' : way : way}` : `${toUnit(size.w, 'cm')} × ${toUnit(size.h, 'cm')} cm`.replace(/\./g, ','); };
/** Tamanho das páginas novas: o da primeira que já existe. */
export const pageSizeOf = (nodes: CanvasNode[]): PageSize => { const first = framesOf(nodes)[0]; return first ? { w: first.w, h: first.h } : { w: SLIDE.w, h: SLIDE.h }; };

const r2 = (v: number) => Math.round(v * 100) / 100;
/** Elemento ampliado ou reduzido por igual, com letras, traços e espaços. A posição fica por conta de quem chama. */
export const scaleNode = (n: CanvasNode, k: number): CanvasNode => {
    const z = (v?: number) => (v === undefined ? undefined : r2(v * k));
    return { ...n, w: r2(n.w * k), h: r2(n.h * k), ...(n.fontSize || n.text ? { fontSize: z(n.fontSize || (n.kind === 'text' ? 22 : 15)) } : {}), ...(n.stroke && n.kind !== 'icon' ? { stroke: z(n.stroke) } : {}), ...(n.strokeW ? { strokeW: z(n.strokeW) } : {}), ...(n.shadow ? { shadow: z(n.shadow) } : {}),
        ...(n.points ? { points: n.points.map(v => r2(v * k)) } : {}), ...(n.rich ? { rich: n.rich.map(p => ({ ...p, before: z(p.before), runs: p.runs.map(run => (run.z ? { ...run, z: z(run.z) } : run)) })) } : {}),
        ...(n.back ? { back: { ...n.back, pad: z(n.back.pad), radius: z(n.back.radius), lineW: z(n.back.lineW) } } : {}), ...(n.img ? { img: { ...n.img, radius: z(n.img.radius), border: z(n.img.border) } } : {}),
        ...(n.mosaic ? { mosaic: { ...n.mosaic, gap: r2(n.mosaic.gap * k), edge: z(n.mosaic.edge), radius: z(n.mosaic.radius) } } : {}),
        ...(n.table ? { table: { ...n.table, ...(n.table.gap ? { gap: r2(n.table.gap * k) } : {}), ...(n.table.heights ? { heights: n.table.heights.map(v => r2(v * k)) } : {}), ...(n.table.cells ? { cells: Object.fromEntries(Object.entries(n.table.cells).map(([key, cell]) => [key, cell.size ? { ...cell, size: r2(cell.size * k) } : cell])) } : {}) } } : {}) };
};
/** Leva um slide e o que está nele para outra medida: o conteúdo mantém a proporção, e o que ia de borda a borda continua assim. */
const refit = (frame: CanvasNode, items: CanvasNode[], to: Rect): CanvasNode[] => {
    const upright = reflow(frame, items, to, scaleNode); if (upright) return [{ ...frame, ...to, guides: undefined }, ...upright];
    const k = Math.min(to.w / frame.w, to.h / frame.h), dx = (to.w - frame.w * k) / 2, dy = (to.h - frame.h * k) / 2;
    return [{ ...frame, ...to, guides: undefined }, ...items.map(n => {
        const full = n.w >= frame.w * 0.97 && Math.abs(n.x - frame.x) < frame.w * 0.03, tall = n.h >= frame.h * 0.97 && Math.abs(n.y - frame.y) < frame.h * 0.03, next = { ...scaleNode(n, k), x: r2(to.x + dx + (n.x - frame.x) * k), y: r2(to.y + dy + (n.y - frame.y) * k) };
        if (!['shape', 'image', 'mosaic'].includes(n.kind) || n.text || n.rot) return next;
        return { ...next, ...(full ? { x: to.x, w: to.w } : {}), ...(tall ? { y: to.y, h: to.h } : {}) };
    })];
};
/** Todas as páginas na medida nova, em linhas de cinco. O que está fora das páginas fica como estava. */
export const resizePages = (data: Pick<CanvasData, 'nodes'>, size: PageSize): CanvasNode[] => {
    const { w, h } = clampSize(size), frames = framesOf(data.nodes), moved = new Map<string, CanvasNode>();
    frames.forEach((frame, i) => refit(frame, slideItems(data.nodes, frame).filter(n => !moved.has(n.id)), { x: (i % SLIDE.columns) * (w + SLIDE.gap), y: Math.floor(i / SLIDE.columns) * (h + SLIDE.gap), w, h }).forEach(n => moved.set(n.id, n)));
    return data.nodes.map(n => moved.get(n.id) || n);
};
/** Slides montados em 16:9 passam para a medida da apresentação aberta. */
export const matchPages = (nodes: CanvasNode[], size: PageSize) => { const own = pageSizeOf(nodes); return Math.abs(own.w - size.w) < 1 && Math.abs(own.h - size.h) < 1 ? nodes : resizePages({ nodes }, size); };
