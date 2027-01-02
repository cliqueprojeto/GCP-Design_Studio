/**
 * Arquivos vetoriais para Illustrator, InDesign, Inkscape, GIMP e gráficas.
 * As letras viram curvas a partir das fontes do sistema, na posição exata em que o navegador as desenhou.
 */
import { create, type Font } from 'fontkit';
import { customUrls, fontFile } from './fonts';
import { rasterize } from './draw';

const NS = 'http://www.w3.org/2000/svg', XLINK = 'http://www.w3.org/1999/xlink';
const n2 = (v: number) => String(Math.round(v * 1000) / 1000);
interface Spot { x: number; y: number; onCurve: boolean; endContour: boolean; copy: () => Spot }
interface Raw { points?: Spot[]; components?: { glyphID: number; dx: number; dy: number; scale01: number; scale10: number }[]; numberOfContours: number; varied?: boolean }
/** Partes internas do leitor de fontes. Em WOFF2 ele não aplica o peso das fontes variáveis, então isso é feito aqui. */
interface Inner { variationAxes?: Record<string, { min: number; max: number; default: number }>; variationCoords: number[] | null; _glyphs: object; _transformedGlyphs?: Raw[]; _variationProcessor?: { transformPoints: (id: number, points: Spot[]) => void } }
const spot = (x: number, y: number): Spot => ({ x, y, onCurve: true, endContour: true, copy: () => spot(x, y) });
const setWeight = (font: Font, bold: boolean) => { const inner = font as unknown as Inner; /* Primeiro os desenhos de origem são lidos sem peso; só depois ele é definido. */ Object.defineProperty(inner, '_variationProcessor', { value: null, configurable: true }); font.getGlyph(1); delete inner._variationProcessor; inner.variationCoords = Object.entries(inner.variationAxes!).map(([tag, axis]) => (tag === 'wght' ? Math.min(axis.max, Math.max(axis.min, bold ? 700 : 400)) : axis.default)); inner._glyphs = {}; };
const vary = (font: Font, id: number) => {
    const inner = font as unknown as Inner, glyph = inner._transformedGlyphs?.[id]; if (!glyph || glyph.varied) return; glyph.varied = true;
    // Partes giradas (o "+" de algumas fontes) vêm com os dois termos da rotação trocados.
    glyph.components?.forEach(part => { [part.scale01, part.scale10] = [part.scale10, part.scale01]; });
    const processor = inner.variationCoords && inner._variationProcessor; if (!processor) { glyph.components?.forEach(part => vary(font, part.glyphID)); return; }
    const ends = [0, 1, 2, 3].map(() => spot(0, 0));
    if (glyph.numberOfContours < 0) { const moved = (glyph.components || []).map(part => spot(part.dx, part.dy)); processor.transformPoints(id, [...moved, ...ends]); glyph.components?.forEach((part, i) => { part.dx = moved[i].x; part.dy = moved[i].y; vary(font, part.glyphID); }); }
    else if (glyph.points) processor.transformPoints(id, [...glyph.points, ...ends]);
};
const opened = new Map<string, Promise<{ font: Font; thin: boolean } | null>>();
const openFont = (family: string, bold: boolean, url = '') => {
    const key = `${family}|${bold}|${url}`;
    if (!opened.has(key)) opened.set(key, (async () => {
        try {
            const file = url ? { url, bold: true } : fontFile(family, bold); if (!file) return null;
            const bytes = new Uint8Array(await (await fetch(file.url)).arrayBuffer()), base = create(bytes as never) as Font, axes = (base as unknown as Inner).variationAxes?.wght; if (axes) setWeight(base, bold);
            return { font: base, thin: bold && !axes && !file.bold };
        } catch (error) { console.warn('[Apresentações] fonte em curvas', family, error); opened.delete(key); return null; }
    })());
    return opened.get(key)!;
};
/** Letra que falta: outro arquivo da mesma fonte ou a Noto Sans. */
const spareFor = async (family: string, bold: boolean, code: number) => { for (const url of customUrls(family)) { const other = await openFont(family, bold, url); if (other?.font.hasGlyphForCodePoint(code)) return other; } return openFont('Noto Sans', bold); };
const KEEP = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linejoin', 'paint-order', 'opacity', 'transform', 'vector-effect', 'filter', 'clip-path'];
/** Troca os textos por curvas. O que não existir na fonte continua como texto. */
const outlineTexts = async (root: SVGSVGElement) => {
    const bench = document.createElementNS(NS, 'svg'); bench.setAttribute('style', 'position:absolute;overflow:visible'); root.parentElement!.append(bench); root.parentElement!.style.textRendering = 'geometricPrecision';
    for (const text of [...root.querySelectorAll('text')]) {
        const look = getComputedStyle(text), family = look.fontFamily.split(',')[0].replace(/["']/g, '').trim(), bold = Number(look.fontWeight) >= 600, size = parseFloat(look.fontSize) || 16, italic = look.fontStyle !== 'normal', raw = text.textContent || '';
        // O navegador recolhe espaços seguidos e não os conta entre as letras.
        const content = look.whiteSpace.startsWith('pre') || look.whiteSpace === 'break-spaces' ? raw : raw.replace(/[ \t\r\n]+/g, ' ').replace(/^ | $/g, '');
        if (!content.trim()) { text.remove(); continue; }
        const main = await openFont(family, bold); if (!main) continue;
        // Texto dentro de um recorte não é desenhado: para medir, uma cópia vai para fora dele.
        let gauge = text as SVGTextElement; if (text.closest('clipPath,defs,mask')) { gauge = text.cloneNode(true) as SVGTextElement; gauge.removeAttribute('transform'); gauge.setAttribute('style', `font-family:${look.fontFamily};font-size:${size}px;font-weight:${look.fontWeight};font-style:${look.fontStyle};letter-spacing:${look.letterSpacing};white-space:${look.whiteSpace}`); bench.append(gauge); }
        const total = gauge.getNumberOfChars(); let d = '', lost = false, at = 0;
        for (const letter of content) {
            const i = at; at += letter.length; if (i >= total) break; if (!letter.trim()) continue;
            const code = letter.codePointAt(0)!, spare = main.font.hasGlyphForCodePoint(code) ? main : await spareFor(family, bold, code);
            if (!spare?.font.hasGlyphForCodePoint(code)) { lost = true; break; }
            const p = gauge.getStartPositionOfChar(i), turn = (gauge.getRotationOfChar(i) * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn), k = size / spare.font.unitsPerEm, lean = italic ? 0.2 : 0;
            const glyph = spare.font.glyphForCodePoint(code); vary(spare.font, glyph.id);
            for (const { command, args } of glyph.path.commands as { command: string; args: number[] }[]) {
                const points: string[] = []; for (let j = 0; j < args.length; j += 2) { const x = (args[j] + args[j + 1] * lean) * k, y = -args[j + 1] * k; points.push(`${n2(p.x + x * cos - y * sin)} ${n2(p.y + x * sin + y * cos)}`); }
                d += { moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' }[command] + points.join(' ');
            }
        }
        if (lost) { if (gauge !== text) gauge.remove(); continue; }
        const lines = (text.getAttribute('text-decoration') || '').split(' ').filter(Boolean); if (lines.length && total) { const a = gauge.getStartPositionOfChar(0), b = gauge.getEndPositionOfChar(total - 1), thick = size * 0.06; lines.forEach(line => { const y = a.y + (line === 'underline' ? size * 0.1 : -size * 0.3); d += `M${n2(a.x)} ${n2(y)}H${n2(b.x)}V${n2(y + thick)}H${n2(a.x)}Z`; }); }
        const path = document.createElementNS(NS, 'path'); path.setAttribute('d', d); KEEP.forEach(name => { const value = text.getAttribute(name); if (value) path.setAttribute(name, value); });
        // Fonte sem negrito próprio: o navegador engrossa a letra, e o contorno faz o mesmo.
        if (main.thin && look.stroke === 'none' && look.fill !== 'none') { path.setAttribute('stroke', look.fill); path.setAttribute('stroke-width', n2(size * 0.03)); path.setAttribute('stroke-linejoin', 'round'); }
        if (gauge !== text) gauge.remove(); text.replaceWith(path);
    }
    bench.remove();
};
/** Sombra em passos que todos os programas entendem. */
const plainShadows = (root: SVGSVGElement, only?: boolean) => root.querySelectorAll('feDropShadow').forEach(drop => {
    const filter = drop.parentElement!, value = (name: string) => drop.getAttribute(name) || '0';
    filter.innerHTML = `<feGaussianBlur in="SourceAlpha" stdDeviation="${value('stdDeviation')}" result="b"/><feOffset in="b" dx="${value('dx')}" dy="${value('dy')}" result="o"/><feComponentTransfer in="o" result="s"><feFuncA type="linear" slope="${drop.getAttribute('flood-opacity') || '1'}"/></feComponentTransfer>${only ? '' : '<feMerge><feMergeNode in="s"/><feMergeNode in="SourceGraphic"/></feMerge>'}`;
});
const mount = (svg: string) => { const host = document.createElement('div'); host.setAttribute('aria-hidden', 'true'); host.style.cssText = 'position:fixed;left:-30000px;top:0;visibility:hidden;pointer-events:none'; host.innerHTML = svg; document.body.append(host); return { host, root: host.querySelector('svg') as SVGSVGElement }; };
const box = (root: SVGSVGElement) => root.viewBox.baseVal;
/** Página com origem em zero e medida real, para abrir do tamanho certo. */
const settle = (root: SVGSVGElement, real: boolean) => {
    const { x, y, width: w, height: h } = box(root), group = document.createElementNS(NS, 'g'); group.setAttribute('transform', `translate(${n2(-x)} ${n2(-y)})`);
    group.append(...[...root.childNodes]); root.append(group); root.setAttribute('viewBox', `0 0 ${n2(w)} ${n2(h)}`); const mm = (v: number) => `${n2((v / 96) * 25.4)}mm`; root.setAttribute('width', real ? mm(w) : n2(w)); root.setAttribute('height', real ? mm(h) : n2(h));
};
const write = (root: SVGSVGElement) => {
    root.setAttribute('xmlns:xlink', XLINK);
    root.querySelectorAll('image').forEach(image => { const href = image.getAttribute('href'); if (href) image.setAttributeNS(XLINK, 'xlink:href', href); });
    return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(root)}`;
};
/** SVG de uma página. Com `curves`, abre igual em qualquer programa; sem, os textos continuam editáveis. */
export const vectorSvg = async (svg: string, curves: boolean, real: boolean): Promise<string> => {
    const { host, root } = mount(svg);
    try {
        if (curves) await outlineTexts(root); else root.querySelectorAll('[font-family]').forEach(el => el.setAttribute('font-family', (el.getAttribute('font-family') || '').split(',')[0].replace(/["']/g, '').trim()));
        plainShadows(root); settle(root, real); return write(root);
    } finally { host.remove(); }
};
const MAX = 3000;
/** Desenha só um elemento, com os efeitos dele, e devolve a imagem na posição certa. O PDF não tem desfoque nem filtros. */
const flatten = async (root: SVGSVGElement, target: SVGGraphicsElement, before: boolean) => {
    const view = box(root), b = target.getBBox(), pad = Math.max(b.width, b.height) * 0.3 + 4, up = root.getScreenCTM()!.inverse(), own = up.multiply(target.getScreenCTM()!);
    const corners = [[b.x - pad, b.y - pad], [b.x + b.width + pad, b.y - pad], [b.x - pad, b.y + b.height + pad], [b.x + b.width + pad, b.y + b.height + pad]].map(([x, y]) => new DOMPoint(x, y).matrixTransform(own));
    const x1 = Math.max(view.x, Math.min(...corners.map(p => p.x))), y1 = Math.max(view.y, Math.min(...corners.map(p => p.y))), x2 = Math.min(view.x + view.width, Math.max(...corners.map(p => p.x))), y2 = Math.min(view.y + view.height, Math.max(...corners.map(p => p.y))), w = x2 - x1, h = y2 - y1;
    if (!(w > 1 && h > 1)) { if (!before) target.remove(); return; }
    target.setAttribute('data-alvo', '1'); const copy = root.cloneNode(true) as SVGSVGElement; target.removeAttribute('data-alvo');
    let node: Element = copy.querySelector('[data-alvo]')!; while (node !== copy) { const parent = node.parentElement!; [...parent.children].forEach(el => { if (el !== node && !['defs', 'filter', 'clipPath', 'linearGradient', 'radialGradient'].includes(el.tagName)) el.remove(); }); parent.removeAttribute('opacity'); node = parent; }
    copy.setAttribute('viewBox', `${x1} ${y1} ${w} ${h}`); const k = Math.min(3, MAX / Math.max(w, h)); copy.setAttribute('width', String(w * k)); copy.setAttribute('height', String(h * k));
    const canvas = await rasterize(new XMLSerializer().serializeToString(copy), w * k, h * k), image = document.createElementNS(NS, 'image'), parent = target.parentElement as unknown as SVGGraphicsElement, back = parent.getScreenCTM()!.inverse().multiply(root.getScreenCTM()!);
    image.setAttribute('href', canvas.toDataURL('image/png')); image.setAttribute('x', n2(x1)); image.setAttribute('y', n2(y1)); image.setAttribute('width', n2(w)); image.setAttribute('height', n2(h)); image.setAttribute('transform', `matrix(${[back.a, back.b, back.c, back.d, back.e, back.f].map(n2).join(' ')})`);
    if (before) target.before(image); else target.replaceWith(image);
};
/** Imagens em formato que o PDF não aceita viram PNG. */
const plainImages = async (root: SVGSVGElement) => { for (const image of [...root.querySelectorAll('image')]) { const href = image.getAttribute('href') || ''; if (/^data:image\/(png|jpe?g);/i.test(href)) continue; if (!href.startsWith('data:')) { image.remove(); continue; } const file = new Image(); file.src = href; try { await file.decode(); } catch { image.remove(); continue; } const canvas = document.createElement('canvas'); canvas.width = Math.max(1, file.naturalWidth || 1200); canvas.height = Math.max(1, file.naturalHeight || 1200); canvas.getContext('2d')!.drawImage(file, 0, 0, canvas.width, canvas.height); image.setAttribute('href', canvas.toDataURL('image/png')); } };
/** Desenho pronto para entrar em uma página de PDF, sem nada que o formato não represente. */
export const pdfDrawing = async (svg: string): Promise<{ root: SVGSVGElement; done: () => void }> => {
    const { host, root } = mount(svg); host.style.visibility = 'visible';
    // Estampa repetida: no PDF, cada cópia precisa existir de verdade.
    root.querySelectorAll('use').forEach(use => { const from = root.querySelector(`#${CSS.escape((use.getAttribute('href') || '').slice(1))}`); if (!from) return; const g = from.cloneNode(true) as SVGGElement; g.removeAttribute('id'); g.setAttribute('transform', `translate(${use.getAttribute('x') || 0} ${use.getAttribute('y') || 0})`); use.replaceWith(g); });
    await outlineTexts(root); await plainImages(root);
    const shadows = new Set([...root.querySelectorAll('feDropShadow')].map(el => el.parentElement!.id)); plainShadows(root, true);
    // Degradê que some aos poucos também não tem par no PDF: só esse pedaço vira imagem.
    const faint = new Set([...root.querySelectorAll('linearGradient,radialGradient')].filter(el => [...el.querySelectorAll('stop')].some(stop => Number(stop.getAttribute('stop-opacity') ?? 1) < 1)).map(el => el.id));
    for (const target of [...root.querySelectorAll<SVGGraphicsElement>('[fill^="url("]')]) if (faint.has((target.getAttribute('fill') || '').match(/#([^)"']+)/)?.[1] || '') && !target.closest('defs,clipPath,[filter]')) await flatten(root, target, false);
    for (const target of [...root.querySelectorAll<SVGGraphicsElement>('[filter]')]) {
        const id = (target.getAttribute('filter') || '').match(/#([^)"']+)/)?.[1] || ''; if (!target.isConnected) continue;
        await flatten(root, target, shadows.has(id)); if (target.isConnected) target.removeAttribute('filter');
    }
    settle(root, false); return { root, done: () => host.remove() };
};
