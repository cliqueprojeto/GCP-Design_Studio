/** PDF, PowerPoint e imagens a partir do mesmo desenho da tela. */
import { downloadOrShareFile } from '../../../../utils/mobileExport';
import { safeName } from '../deckRender';
import { addTransition } from '../pptxExport';
import { chartColors } from './chart';
import { bundle, cornerOf, defaultSize, inkOf, parasOf, rasterize, sceneSvg, seen, type Bundle, type PagePreview, tableLayout } from './draw';
import { formatOf } from './formats';
import { boundsOf, edgeGeom, slideItems, slidesToPresent, type Rect } from './geometry';
import { isHex, mix, readable } from './palette';
import { pageLinkHref } from '../../Docs/page/pageLinks';
import { shapePath } from './shapes';
import { slideMarkup } from './Thumb';
import type { CanvasData, CanvasNode, Run } from './types';

export type Kind = 'pdf' | 'pptx' | 'png' | 'pngs' | 'selection' | 'pdf-vector' | 'svg-curves' | 'svg-text';
interface Options { /** Nos arquivos vetoriais: só o slide de `frame`. */ single?: boolean; pages?: Map<string, PagePreview>; frame?: CanvasNode; only?: Set<string> }
const blobOf = (canvas: HTMLCanvasElement, type = 'image/png', quality?: number) => new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('IMAGEM'))), type, quality));
const hex = (value: string | undefined, fallback = '1F2937') => (isHex(value) ? value.slice(1).toUpperCase() : fallback);
const slideNodesOf = (data: CanvasData, frame: CanvasNode) => (data.nodes.some(n => n.kind === 'frame') ? slideItems(data.nodes, frame) : data.nodes.filter(n => n.x + n.w > frame.x && n.x < frame.x + frame.w && n.y + n.h > frame.y && n.y < frame.y + frame.h));
/** Número do slide de destino, a partir de 1. */
import { fileUrl } from '../../../../../app/editor/links';
const slideLink = (n: CanvasNode, slides: CanvasNode[]) => (n.link?.type === 'slide' ? slides.findIndex(f => f.id === n.link!.target) + 1 : 0);
const webLink = (n: CanvasNode) => (n.link?.type === 'file' ? fileUrl(n.link) : n.link?.type === 'page' && n.link.target ? pageLinkHref(n.link.target) : n.link?.target && (n.link.type === 'url' || n.link.type === 'email') ? (n.link.type === 'email' ? `mailto:${n.link.target}` : /^(https?:|mailto:|tel:)/i.test(n.link.target) ? n.link.target : `https://${n.link.target}`) : n.media?.type === 'youtube' ? n.media.src : '');
/** Medida de papel sai com 300 pontos por polegada; rede social, no tamanho exato; tela, em Full HD ou mais. */
const pngWidth = (f: Rect) => { const group = formatOf(f)?.group, side = Math.max(f.w, f.h); return Math.round(f.w * (group === 'redes' ? 1 : !group || group === 'telas' ? Math.max(1, 1920 / f.w) : Math.min(300 / 96, 7000 / side))); };
const pdfWidth = (f: Rect) => Math.round(Math.min(Math.max(2200, f.w * 1.6), 6000, (7500 * f.w) / f.h));
const markupOf = (data: CanvasData, frame: CanvasNode, pack: Bundle) => (data.nodes.some(n => n.kind === 'frame') ? slideMarkup(data.nodes, data.edges, frame, pack.ctx) : sceneSvg({ nodes: slideNodesOf(data, frame), edges: data.edges }, frame, pack.ctx, { background: '#ffffff' }));
const drawSlide = (data: CanvasData, frame: CanvasNode, pack: Bundle, width: number) => { const size = { w: width, h: (width * frame.h) / frame.w }; return rasterize(data.nodes.some(n => n.kind === 'frame') ? slideMarkup(data.nodes, data.edges, frame, pack.ctx, pack.css, size) : sceneSvg({ nodes: slideNodesOf(data, frame), edges: data.edges }, frame, pack.ctx, { css: pack.css, size, background: '#ffffff' }), size.w, size.h); };

// ---------------------------------------------------------------- PowerPoint

const NATIVE: Record<string, string> = { ellipse: 'ellipse', diamond: 'diamond', triangle: 'triangle' };
const CHARTS: Record<string, { type: string; extra?: object }> = { column: { type: 'bar', extra: { barDir: 'col' } }, bar: { type: 'bar', extra: { barDir: 'bar' } }, columnGroup: { type: 'bar', extra: { barDir: 'col', barGrouping: 'clustered' } }, columnStack: { type: 'bar', extra: { barDir: 'col', barGrouping: 'stacked' } }, barStack: { type: 'bar', extra: { barDir: 'bar', barGrouping: 'stacked' } }, line: { type: 'line' }, lines: { type: 'line' }, pie: { type: 'pie' }, donut: { type: 'doughnut', extra: { holeSize: 60 } }, area: { type: 'area' }, areaStack: { type: 'area', extra: { barGrouping: 'stacked' } }, radar: { type: 'radar' } };
/** Desenho da biblioteca → pontos da forma livre do PowerPoint. */
const pointsOf = (d: string, unit: number) => {
    const tokens = d.match(/[MLCQZ]|-?[\d.]+/g) || [], out: Record<string, unknown>[] = []; let i = 0;
    const read = () => Number(tokens[i++]) * unit;
    let command = '';
    while (i < tokens.length) {
        if (/[A-Z]/.test(tokens[i])) command = tokens[i++];
        if (command === 'Z') { out.push({ close: true }); command = ''; continue; }
        if (command === 'M') { out.push({ x: read(), y: read(), moveTo: true }); command = 'L'; }
        else if (command === 'L') out.push({ x: read(), y: read() });
        else if (command === 'C') { const [x1, y1, x2, y2, x, y] = [read(), read(), read(), read(), read(), read()]; out.push({ x, y, curve: { type: 'cubic', x1, y1, x2, y2 } }); }
        else if (command === 'Q') { const [qx, qy, x, y] = [read(), read(), read(), read()], from = out[out.length - 1] as { x: number; y: number }; out.push({ x, y, curve: { type: 'cubic', x1: from.x + (2 / 3) * (qx - from.x), y1: from.y + (2 / 3) * (qy - from.y), x2: x + (2 / 3) * (qx - x), y2: y + (2 / 3) * (qy - y) } }); }
        else i++;
    }
    return out;
};
const gradient = (a: string, b: string) => `<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="${a}"/></a:gs><a:gs pos="100000"><a:srgbClr val="${b}"/></a:gs></a:gsLst><a:lin ang="2700000" scaled="0"/></a:gradFill>`;
export const buildDeckPptx = async (title: string, data: CanvasData, pages?: Map<string, PagePreview>): Promise<{ data: ArrayBuffer; missing: number }> => {
    const slides = slidesToPresent(data);
    if (!slides.length) throw new Error('SEM_SLIDES');
    const [{ default: Pptx }, { default: JSZip }] = await Promise.all([import('pptxgenjs'), import('jszip')]), deck = new Pptx();
    const WIDTH = 13.333, HEIGHT = Math.max(2, (WIDTH * slides[0].h) / slides[0].w), marks: { slide: number; name: string; from: string; to: string }[] = [], grounds: { slide: number; from: string; to: string }[] = [];
    deck.defineLayout({ name: 'GCP', width: WIDTH, height: HEIGHT }); deck.layout = 'GCP'; deck.title = title; deck.author = 'Gestão Cultural Pro'; deck.company = 'Gestão Cultural Pro';
    let missing = 0, serial = 0;
    for (const [index, frame] of slides.entries()) {
        const slide = deck.addSlide(), items = slideNodesOf(data, frame), pack = await bundle([frame, ...items], pages), k = Math.min(WIDTH / frame.w, HEIGHT / frame.h), ox = (WIDTH - frame.w * k) / 2, oy = (HEIGHT - frame.h * k) / 2, at = (r: Rect) => ({ x: ox + (r.x - frame.x) * k, y: oy + (r.y - frame.y) * k, w: Math.max(0.01, r.w * k), h: Math.max(0.01, r.h * k) }), pt = (px: number) => Math.round(px * k * 720) / 10;
        missing += pack.missing;
        // O que não tem equivalente vai como imagem fiel, em alta resolução.
        const picture = async (nodes: CanvasNode[], box: Rect, edges: CanvasData['edges'] = []) => { const z = Math.min(2.5, 3200 / Math.max(box.w, box.h, 1)), size = { w: Math.max(2, box.w * z), h: Math.max(2, box.h * z) }; return (await rasterize(sceneSvg({ nodes, edges }, box, pack.ctx, { css: pack.css, size }), size.w, size.h)).toDataURL('image/png').replace(/^data:/, ''); };
        if (frame.bgImage) slide.background = { data: (await rasterize(sceneSvg({ nodes: [frame], edges: [] }, frame, pack.ctx, { size: { w: 1920, h: (1920 * frame.h) / frame.w } }), 1920, (1920 * frame.h) / frame.w)).toDataURL('image/jpeg', 0.9).replace(/^data:/, '') };
        else { slide.background = { color: hex(frame.alpha !== undefined && isHex(frame.color) ? mix('#ffffff', frame.color, frame.alpha) : frame.color, 'FFFFFF') }; if (frame.fill === 'gradient' && isHex(frame.color2)) grounds.push({ slide: index, from: hex(frame.color), to: hex(frame.color2) }); }
        const runs = (n: CanvasNode) => parasOf(n).flatMap((para, p, all) => para.runs.map((run: Run, r) => {
            const last = r === para.runs.length - 1, list = para.list === 'none' ? undefined : para.list || n.list, filled = para.runs.some(x => x.t.trim()), size = run.z || n.fontSize || defaultSize(n);
            return { text: n.upper ? run.t.toLocaleUpperCase('pt-BR') : run.t, options: { fontFace: run.f || n.font || 'Nunito', fontSize: Math.max(1, pt(size)), bold: run.b ?? n.bold ?? false, italic: run.i ?? n.italic ?? false, ...((run.u ?? n.underline) ? { underline: { style: 'sng' } } : {}), ...((run.s ?? n.strike) ? { strike: 'sngStrike' } : {}), color: hex(run.c || inkOf(n)), ...(n.letter ? { charSpacing: pt(n.letter * size) } : {}), align: para.align || n.align || (n.kind === 'shape' ? 'center' : 'left'), ...(list && filled ? { bullet: list === 'number' ? { type: 'number' } : list === 'check' ? { characterCode: '2713' } : true, indentLevel: para.level || 0 } : {}), ...(para.before ? { paraSpaceBefore: pt(para.before) } : {}), ...(last && p < all.length - 1 ? { breakLine: true } : {}) } };
        }));
        const words = (n: CanvasNode) => ({ margin: 0, wrap: true, lineSpacingMultiple: Math.round(((n.lh || 1.3) / 1.2) * 100) / 100 });
        // A biblioteca só registra links de imagens e de trechos de texto. Sem o registro, a forma sairia com um link quebrado.
        const tied = (n: CanvasNode) => { const to = slideLink(n, slides), url = webLink(n); if (!to && !url) return {}; const s = slide as any, _rId = s._rels.length + s._relsChart.length + s._relsMedia.length + 1; s._rels.push({ type: 'hyperlink', data: to ? 'slide' : 'dummy', rId: _rId, Target: to ? String(to) : url.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') }); return { hyperlink: { ...(to ? { slide: to } : { url }), _rId } }; };
        const base = (n: CanvasNode) => ({ ...at(n), rotate: (((n.rot || 0) % 360) + 360) % 360, ...tied(n) });
        const soft = (n: CanvasNode) => (n.opacity !== undefined ? Math.round((1 - n.opacity) * 100) : 0);
        const shade = (n: CanvasNode) => (n.shadow ? { shadow: { type: 'outer' as const, blur: Math.min(40, pt(n.shadow)), offset: Math.min(20, pt(n.shadow * 0.45)), angle: 90, color: '000000', opacity: 0.28 } } : {});
        for (const e of data.edges) {
            const a = items.find(n => n.id === e.from), b = items.find(n => n.id === e.to);
            if (!a || !b) continue;
            const g = edgeGeom(e, a, b), box = { x: Math.min(g.p1.x, g.p2.x), y: Math.min(g.p1.y, g.p2.y), w: Math.abs(g.p2.x - g.p1.x), h: Math.abs(g.p2.y - g.p1.y) };
            if (e.style === 'straight' && !e.label && (!e.dash || ['solid', 'dashed', 'dotted'].includes(e.dash))) { slide.addShape(deck.ShapeType.line, { ...at(box), w: box.w * k, h: box.h * k, flipH: g.p2.x < g.p1.x, flipV: g.p2.y < g.p1.y, line: { color: hex(e.color, '64748B'), width: pt(e.width || 2), dashType: e.dash === 'dashed' ? 'dash' : e.dash === 'dotted' ? 'sysDot' : 'solid', ...((e.arrow || 'end') !== 'none' ? { endArrowType: 'triangle' } : {}), ...(e.arrow === 'both' ? { beginArrowType: 'triangle' } : {}) } } as any); continue; }
            const pad = 90, area = { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 }, ghosts = [a, b].map(n => ({ ...n, kind: 'text' as const, text: '', rich: undefined, shadow: 0 }));
            slide.addImage({ data: await picture(ghosts, area, [e]), ...at(area) });
        }
        for (const n of items) {
            const name = `gcp-${serial++}`, place = base(n);
            if (n.kind === 'text' && n.effect?.type !== 'curve') {
                const back = n.back; if (back) slide.addShape((back.radius ? 'roundRect' : 'rect') as any, { ...place, hyperlink: undefined, ...(back.radius ? { rectRadius: Math.min(back.radius * k, place.w / 2, place.h / 2) } : {}), fill: seen(back.color) ? { color: hex(back.color), transparency: Math.round((1 - (back.opacity ?? 1) * (n.opacity ?? 1)) * 100) } : { type: 'none' }, ...(back.lineW && seen(back.line) ? { line: { color: hex(back.line), width: pt(back.lineW) } } : {}) } as any);
                if (!n.text?.trim()) continue;
                const fx = n.effect, tint = hex(fx?.color, '7C3AED'), more = fx?.type === 'hollow' || fx?.type === 'splice' ? { outline: { color: hex(n.color), size: 1 }, ...(fx.type === 'hollow' ? { transparency: 100 } : { color: tint }) } : fx?.type === 'neon' ? { glow: { size: 8, color: fx.color ? tint : hex(n.color), opacity: 0.6 } } : fx?.type === 'background' ? { highlight: tint } : fx ? { shadow: { type: 'outer' as const, blur: 3, offset: 3, angle: 45, color: '000000', opacity: 0.35 } } : {};
                // Folga: as letras do PowerPoint podem ser um pouco mais largas.
                const extra = place.w * 0.02, align = n.align || 'left';
                slide.addText(runs(n) as any, { ...place, x: place.x - (align === 'center' ? extra / 2 : align === 'right' ? extra : 0), w: place.w + extra, ...words(n), margin: pt(back?.pad || 0), valign: n.valign || 'top', transparency: soft(n), ...more, objectName: name } as any); continue;
            }
            if ((n.kind === 'shape' && !(n.flip && n.text?.trim())) || n.kind === 'note' || (n.kind === 'button' && (!n.button || ['solid', 'gradient', 'soft', 'outline'].includes(n.button.variant)))) {
                const w = place.w, h = place.h, lib = n.shape === 'lib', poly = n.shape === 'poly' && n.poly, custom = n.kind === 'shape' && (lib || poly), pill = n.kind === 'button' && !['square', 'rounded'].includes(n.button?.shape || ''), radius = n.kind === 'button' ? (pill ? Math.min(w, h) / 2 : n.button?.shape === 'rounded' ? 14 * k : 4 * k) : n.kind === 'note' ? 0 : cornerOf(n) * k;
                const kind = custom ? 'custGeom' : n.kind === 'shape' && NATIVE[n.shape || ''] ? NATIVE[n.shape!] : radius > 0.005 ? 'roundRect' : 'rect', variant = n.kind === 'button' ? n.button?.variant || 'gradient' : '', graded = n.fill === 'gradient' || variant === 'gradient', color = hex(n.color, '7C3AED');
                const fill = seen(n.color) && variant !== 'outline' ? { fill: { color, transparency: Math.round(100 - (100 - (variant === 'soft' ? 84 : n.alpha !== undefined ? 0 : n.fill === 'glass' ? 68 : 0)) * (n.alpha ?? 1) * (n.opacity ?? 1)) } } : {};
                const line = variant === 'outline' ? { line: { color, width: 1.5 } } : n.strokeW && seen(n.strokeColor) ? { line: { color: hex(n.strokeColor), width: pt(n.strokeW), transparency: Math.round(100 - 100 * (n.strokeAlpha ?? 1) * (n.opacity ?? 1)), dashType: n.strokeDash === 'dashed' ? 'dash' : n.strokeDash === 'dotted' ? 'sysDot' : 'solid' } } : {};
                const points = custom ? (poly ? (() => { const v = n.poly!.trim().split(/[\s,]+/).map(Number), out: Record<string, unknown>[] = []; for (let i = 0; i + 1 < v.length; i += 2) out.push({ x: (v[i] / 100) * w, y: (v[i + 1] / 100) * h, ...(i ? {} : { moveTo: true }) }); return [...out, { close: true }]; })() : pointsOf(shapePath(n.lib, n.w, n.h), k)) : undefined;
                const options = { ...place, ...(n.flip ? { flipH: n.flip.includes('x'), flipV: n.flip.includes('y') } : {}), ...(kind === 'roundRect' ? { rectRadius: Math.min(radius, Math.min(w, h) / 2) } : {}), ...(points ? { points } : {}), ...fill, ...line, ...shade(n), objectName: name };
                const text = n.kind === 'button' ? { ...n, kind: 'shape' as const, text: n.text || 'Botão', bold: true, textColor: n.textColor || (variant === 'soft' || variant === 'outline' ? n.color : readable(n.color)), fontSize: n.fontSize || Math.min(20, n.h * 0.36) } : n;
                if (text.text?.trim()) slide.addText(runs(text) as any, { ...options, ...words(n), shape: kind, margin: n.shape === 'ellipse' || n.shape === 'diamond' ? 0 : pt(10), valign: n.valign || (n.kind === 'note' ? 'top' : 'middle') } as any); else slide.addShape(kind as any, options as any);
                if (graded) marks.push({ slide: index, name, from: color, to: hex(n.color2, '22D3EE') });
                continue;
            }
            const simple = n.kind === 'image' && n.src && !n.shadow && Object.entries(n.img || {}).every(([key, value]) => ['nw', 'nh', 'flipX', 'flipY', 'fit'].includes(key) || !value || (['brightness', 'contrast', 'saturate'].includes(key) && value === 1)), file = simple ? pack.ctx.images?.get(n.src!) : undefined;
            if (file && /^data:image\/(png|jpe?g|gif)/.test(file)) { const { nw, nh, fit } = n.img || {}, cover = nw && nh && fit !== 'contain' && Math.abs(nw / nh - n.w / n.h) > 0.01; if (!cover && !(fit === 'contain')) { slide.addImage({ data: file.replace(/^data:/, ''), ...place, transparency: soft(n), flipH: Boolean(n.img?.flipX), flipV: Boolean(n.img?.flipY) } as any); continue; } }
            const chart = n.kind === 'chart' && n.chart && CHARTS[n.chart.type];
            if (chart && n.chart!.items.length && !n.rot) {
                const c = n.chart!, names = c.series?.length ? c.series : [c.title || 'Valores'], labels = c.items.map(i => i.label), slices = ['pie', 'doughnut'].includes(chart.type), colors = chartColors(n, names.length > 1 ? names.length : slices || c.vary ? labels.length : 1).map(v => hex(v));
                slide.addChart((deck.ChartType as any)[chart.type], names.map((series, s) => ({ name: series, labels, values: c.items.map(i => (names.length > 1 || i.values?.length ? i.values?.[s] ?? (s ? 0 : i.value) : i.value)) })), { ...at(n), ...chart.extra, chartColors: colors, showTitle: Boolean(c.title), title: c.title, titleFontFace: n.font, titleColor: hex(n.textColor), showLegend: names.length > 1 || ['pie', 'doughnut'].includes(chart.type), legendPos: 'b', legendColor: hex(n.textColor), catAxisLabelColor: hex(n.textColor), valAxisLabelColor: hex(n.textColor), showValue: c.labels !== false && names.length === 1 && chart.type === 'bar', dataLabelColor: hex(n.textColor), ...(c.format === 'brl' ? { dataLabelFormatCode: '"R$" #,##0.00', valAxisLabelFormatCode: '"R$" #,##0' } : c.format === 'percent' ? { dataLabelFormatCode: '0"%"', valAxisLabelFormatCode: '0"%"' } : {}) } as any);
                continue;
            }
            if (n.kind === 'table' && n.table?.columns.length && !n.rot) {
                const t = n.table, { xs, ys, cells } = tableLayout(n), rows: unknown[][] = ys.slice(1).map(() => []), lineColor = hex(t.line, 'C9CEDB'), none = { type: 'none' }, space = t.gap ? { type: 'solid', pt: pt(t.gap), color: hex(frame.color, 'FFFFFF') } : null, R = ys.length - 1, C = xs.length - 1, solid = { type: 'solid', pt: 0.5, color: lineColor }, look = t.look || 'lines', head = hex(n.color, '4F46E5');
                cells.forEach(cell => { const band = look === 'bands' && !cell.head && (cell.r - (t.noHead ? 0 : 1)) % 2 === 1, fill = cell.bg ? { color: hex(cell.bg) } : cell.last ? { color: head, transparency: 86 } : band ? { color: head, transparency: 93 } : undefined, line = look === 'grid' ? solid : look === 'lines' ? solid : none; rows[cell.r].push({ text: cell.text, options: { fontFace: cell.font || n.font || 'Nunito', fontSize: pt(cell.size), bold: cell.bold, italic: cell.italic, color: hex(cell.color), align: cell.align, valign: 'middle', ...(cell.cs > 1 ? { colspan: cell.cs } : {}), ...(cell.rs > 1 ? { rowspan: cell.rs } : {}), ...(fill ? { fill } : {}), border: space ? [cell.r ? space : none, cell.c + cell.cs < C ? space : none, cell.r + cell.rs < R ? space : none, cell.c ? space : none] : look === 'grid' ? [solid, solid, solid, solid] : [none, none, cell.head && look === 'clean' ? { type: 'solid', pt: 1.5, color: head } : line, none] } }); });
                slide.addTable(rows as any, { ...at(n), colW: xs.slice(1).map((x, i) => (x - xs[i]) * k), rowH: ys.slice(1).map((y, i) => (y - ys[i]) * k), margin: 0.06 } as any); continue;
            }
            const p = n.points;
            if (n.kind === 'draw' && p?.length === 4 && !n.rot && !n.flip) { const box = { x: n.x + Math.min(p[0], p[2]), y: n.y + Math.min(p[1], p[3]), w: Math.abs(p[2] - p[0]), h: Math.abs(p[3] - p[1]) }; slide.addShape(deck.ShapeType.line, { ...at(box), w: box.w * k, h: box.h * k, flipH: p[2] < p[0], flipV: p[3] < p[1], line: { color: hex(n.color), width: pt(n.stroke || 3), transparency: soft(n), ...(n.tip ? { endArrowType: 'triangle' } : {}), ...(n.tip === 'both' ? { beginArrowType: 'triangle' } : {}) } } as any); continue; }
            const pad = 8 + (n.shadow || 0) * 2 + (n.img?.shadow ? 40 : 0) + (n.stroke || 0) + (n.effect ? n.fontSize || 22 : 0), a = ((n.rot || 0) * Math.PI) / 180, w = Math.abs(n.w * Math.cos(a)) + Math.abs(n.h * Math.sin(a)) + pad * 2, h = Math.abs(n.w * Math.sin(a)) + Math.abs(n.h * Math.cos(a)) + pad * 2, box = { x: n.x + n.w / 2 - w / 2, y: n.y + n.h / 2 - h / 2, w, h }, url = webLink(n);
            slide.addImage({ data: await picture([n], box), ...at(box), altText: n.text || n.media?.name || n.pageTitle || '', ...(slideLink(n, slides) ? { hyperlink: { slide: slideLink(n, slides) } } : url ? { hyperlink: { url } } : {}) } as any);
        }
        if (frame.notes) slide.addNotes(frame.notes);
    }
    const zip = await JSZip.loadAsync(await deck.write({ outputType: 'arraybuffer' }) as ArrayBuffer);
    for (const [i, frame] of slides.entries()) {
        const path = `ppt/slides/slide${i + 1}.xml`; let xml = await zip.file(path)?.async('string');
        if (!xml) continue;
        marks.filter(m => m.slide === i).forEach(m => { xml = xml!.replace(/<p:sp>[\s\S]*?<\/p:sp>/g, sp => (sp.includes(`name="${m.name}"`) ? sp.replace(/(<\/a:(?:prstGeom|custGeom)>)<a:solidFill>[\s\S]*?<\/a:solidFill>/, `$1${gradient(m.from, m.to)}`) : sp)); });
        grounds.filter(g => g.slide === i).forEach(g => { xml = xml!.replace(/(<p:bgPr[^>]*>)<a:solidFill>[\s\S]*?<\/a:solidFill>/, `$1${gradient(g.from, g.to)}`); });
        zip.file(path, addTransition(xml, frame.slideTr || data.present?.transition || 'fly', frame.slideDur || data.present?.duration || 1.2).replace('<p:sld ', frame.hidden ? '<p:sld show="0" ' : '<p:sld '));
    }
    return { data: await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' }), missing };
};

/** O slide como imagem, para virar a arte de um mockup. */
export const slideCanvas = async (data: CanvasData, frame: CanvasNode, width = 1400): Promise<HTMLCanvasElement> => drawSlide(data, frame, await bundle([frame, ...slideNodesOf(data, frame)]), width);
export const exportDeck = async (kind: Kind, title: string, data: CanvasData, options: Options = {}): Promise<{ missing: number }> => {
    const name = safeName(title);
    if (kind === 'pptx') { const out = await buildDeckPptx(title, data, options.pages); await downloadOrShareFile(new Blob([out.data], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }), `${name}.pptx`); return { missing: out.missing }; }
    if (kind === 'selection') {
        const nodes = data.nodes.filter(n => options.only?.has(n.id) && n.kind !== 'frame'), area = boundsOf(nodes); if (!area) throw new Error('SEM_SLIDES');
        const box = { x: area.x - 24, y: area.y - 24, w: area.w + 48, h: area.h + 48 }, pack = await bundle(nodes, options.pages), k = Math.min(3, 4000 / Math.max(box.w, box.h)), size = { w: box.w * k, h: box.h * k };
        await downloadOrShareFile(await blobOf(await rasterize(sceneSvg({ nodes, edges: data.edges }, box, pack.ctx, { css: pack.css, size }), size.w, size.h)), `${name}.png`); return pack;
    }
    const slides = (kind === 'png' || options.single) && options.frame ? [options.frame] : slidesToPresent(data); let missing = 0;
    if (!slides.length) throw new Error('SEM_SLIDES');
    const pack = (frame: CanvasNode) => bundle([frame, ...slideNodesOf(data, frame)], options.pages);
    if (kind === 'png') { const p = await pack(slides[0]); await downloadOrShareFile(await blobOf(await drawSlide(data, slides[0], p, pngWidth(slides[0]))), `${name}.png`); return p; }
    if (kind === 'pngs') {
        const { default: JSZip } = await import('jszip'), zip = new JSZip();
        for (const [i, frame] of slides.entries()) { const p = await pack(frame); missing += p.missing; zip.file(`${String(i + 1).padStart(2, '0')}.png`, await blobOf(await drawSlide(data, frame, p, pngWidth(frame)))); }
        await downloadOrShareFile(await zip.generateAsync({ type: 'blob' }), `${name}.zip`); return { missing };
    }
    if (kind === 'svg-curves' || kind === 'svg-text') {
        const { vectorSvg } = await import('./vector'), made: string[] = [];
        for (const frame of slides) { const p = await pack(frame); missing += p.missing; made.push(await vectorSvg(markupOf(data, frame, p), kind === 'svg-curves', !['telas', 'redes'].includes(formatOf(frame)?.group || 'telas'))); }
        if (made.length === 1) { await downloadOrShareFile(new Blob([made[0]], { type: 'image/svg+xml' }), `${name}.svg`); return { missing }; }
        const { default: JSZip } = await import('jszip'), zip = new JSZip(); made.forEach((svg, i) => zip.file(`${String(i + 1).padStart(2, '0')}.svg`, svg));
        await downloadOrShareFile(await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), `${name} (SVG).zip`); return { missing };
    }
    const { jsPDF } = await import('jspdf'), first = slides[0], way = (f: Rect) => (f.w >= f.h ? 'landscape' : 'portrait') as 'landscape', pdf = new jsPDF({ orientation: way(first), unit: 'px', format: [first.w, first.h], hotfixes: ['px_scaling'], compress: true });
    pdf.setProperties({ title, creator: 'Gestão Cultural Pro' });
    for (const [i, frame] of slides.entries()) {
        if (i) pdf.addPage([frame.w, frame.h], way(frame));
        const p = await pack(frame); missing += p.missing;
        if (kind === 'pdf-vector') { const [{ pdfDrawing }, { svg2pdf }] = await Promise.all([import('./vector'), import('svg2pdf.js')]), art = await pdfDrawing(markupOf(data, frame, p)); try { await svg2pdf(art.root, pdf, { x: 0, y: 0, width: frame.w, height: frame.h }); } finally { art.done(); } }
        else pdf.addImage(await drawSlide(data, frame, p, pdfWidth(frame)), 'JPEG', 0, 0, frame.w, frame.h, undefined, 'FAST');
        slideNodesOf(data, frame).forEach(n => { const url = webLink(n); const to = slideLink(n, slides); if (to || url) pdf.link(n.x - frame.x, n.y - frame.y, n.w, n.h, to ? { pageNumber: to } : { url }); });
    }
    await downloadOrShareFile(pdf.output('blob'), `${name}${kind === 'pdf-vector' ? ' (vetorial)' : ''}.pdf`); return { missing };
};
