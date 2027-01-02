/** PowerPoint → slides editáveis: textos com formatação por trecho, formas, imagens, gráficos, tabelas, SmartArt, fundos e notas. */
import { uid, type CanvasNode, type ChartType, type NodeTable, type Para, type Run, type Transition } from './types';
import { matchFont } from './fonts';

const FRAME_W = 1280, A = 'http://schemas.openxmlformats.org/drawingml/2006/main', P = 'http://schemas.openxmlformats.org/presentationml/2006/main', DSP = 'http://schemas.microsoft.com/office/drawing/2008/diagram', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
/** Limites contra arquivos corrompidos ou maliciosos. */
const MAX_FILE = 100 * 1024 * 1024, MAX_ENTRY = 60 * 1024 * 1024, MAX_SLIDES = 200;
type El = Element | null | undefined;
type Zip = { file(path: string): { async(type: 'string'): Promise<string>; async(type: 'base64'): Promise<string> } | null };
interface Rels { at: string; list: Map<string, { target: string; type: string; external: boolean }> }
interface Xf { x: number; y: number; w: number; h: number; rot: number; flipH: boolean; flipV: boolean }
interface Paint { color?: string; color2?: string; alpha?: number }
interface Theme { colors: Record<string, string>; major: string; minor: string }
interface Slot { xf?: Xf; body: El; list: El }

const kids = (el: El, name: string) => (el ? Array.from(el.children).filter(child => child.localName === name) : []);
const kid = (el: El, ...path: string[]): Element | null => path.reduce<El>((at, name) => kids(at, name)[0], el) || null;
const inner = (el: Element | Document | null | undefined, ns: string, name: string) => (el?.getElementsByTagNameNS(ns, name)[0] as Element | undefined) || null;
const num = (el: El, name: string) => Number(el?.getAttribute(name) || 0);
const has = (el: El, name: string) => Boolean(el?.hasAttribute(name));
const n2 = (v: number) => Math.round(v * 100) / 100;
const resolve = (base: string, target: string) => { if (target.startsWith('/')) return target.slice(1); const parts = base.split('/').slice(0, -1); target.split('/').forEach(part => { if (part === '..') parts.pop(); else if (part !== '.') parts.push(part); }); return parts.join('/'); };
const readXml = async (zip: Zip, path?: string): Promise<Document | null> => { const file = path ? zip.file(path) : null; if (!file) return null; const doc = new DOMParser().parseFromString(await file.async('string'), 'application/xml'); return doc.getElementsByTagName('parsererror').length ? null : doc; };
const readRels = async (zip: Zip, path?: string): Promise<Rels> => {
    const list: Rels['list'] = new Map(); if (!path) return { at: '', list };
    const cut = path.lastIndexOf('/') + 1, doc = await readXml(zip, `${path.slice(0, cut)}_rels/${path.slice(cut)}.rels`);
    Array.from(doc?.getElementsByTagName('Relationship') || []).forEach(rel => { const external = rel.getAttribute('TargetMode') === 'External', target = rel.getAttribute('Target') || ''; list.set(rel.getAttribute('Id') || '', { target: external ? target : resolve(path, target), type: rel.getAttribute('Type') || '', external }); });
    return { at: path, list };
};
const relOf = (rels: Rels, kind: string) => [...rels.list.values()].find(rel => rel.type.endsWith(`/${kind}`) && !rel.external)?.target;
const NAMED: Record<string, string> = { black: '000000', white: 'FFFFFF', red: 'FF0000', blue: '0000FF', green: '008000', yellow: 'FFFF00', gray: '808080', orange: 'FFA500', purple: '800080' };

// ---------------------------------------------------------------- cores

const shift = (rgb: number[], change: (hsl: number[]) => number[]) => {
    const [r, g, b] = rgb.map(v => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0, h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const [H, S, L] = change([h * 60, s, l]).map((v, i) => (i ? Math.min(1, Math.max(0, v)) : v)), a = S * Math.min(L, 1 - L), f = (n: number) => { const k = (n + (((H % 360) + 360) % 360) / 30) % 12; return (L - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; };
    return [f(0), f(8), f(4)];
};
const colorOf = (el: El, theme: Theme, base?: string): Paint => {
    const item = el && Array.from(el.children).find(child => /^(srgb|scheme|sys|prst|hsl)Clr$/.test(child.localName));
    if (!item) return {};
    const name = item.getAttribute('val') || '', value = item.localName === 'srgbClr' ? name : item.localName === 'schemeClr' ? (name === 'phClr' ? base?.slice(1) : theme.colors[name]) : item.localName === 'sysClr' ? item.getAttribute('lastClr') : NAMED[name];
    if (!value || !/^[0-9a-f]{6}$/i.test(value)) return {};
    let rgb = [0, 2, 4].map(i => parseInt(value.slice(i, i + 2), 16)), alpha: number | undefined;
    Array.from(item.children).forEach(mod => {
        const v = num(mod, 'val') / 100000;
        switch (mod.localName) {
            case 'lumMod': rgb = shift(rgb, ([h, s, l]) => [h, s, l * v]); break;
            case 'lumOff': rgb = shift(rgb, ([h, s, l]) => [h, s, l + v]); break;
            case 'satMod': rgb = shift(rgb, ([h, s, l]) => [h, s * v, l]); break;
            case 'shade': rgb = rgb.map(c => c * v); break;
            case 'tint': rgb = rgb.map(c => c + (255 - c) * (1 - v)); break;
            case 'alpha': alpha = v; break;
        }
    });
    return { color: `#${rgb.map(c => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`, alpha };
};
const fillOf = (el: El, theme: Theme, group?: Paint): Paint | null => {
    if (kid(el, 'noFill')) return {};
    const solid = kid(el, 'solidFill'), grad = kid(el, 'gradFill'), pattern = kid(el, 'pattFill');
    if (solid) return colorOf(solid, theme);
    if (grad) { const stops = kids(kid(grad, 'gsLst'), 'gs').sort((a, b) => num(a, 'pos') - num(b, 'pos')).map(gs => colorOf(gs, theme)).filter(c => c.color); return stops.length ? { color: stops[0].color, color2: stops.length > 1 ? stops[stops.length - 1].color : undefined, alpha: stops[0].alpha } : {}; }
    if (pattern) return colorOf(kid(pattern, 'fgClr'), theme);
    return kid(el, 'grpFill') && group ? group : null;
};
const readTheme = async (zip: Zip, path: string | undefined, master: Document | null): Promise<Theme> => {
    const doc = await readXml(zip, path), colors: Record<string, string> = {};
    Array.from(inner(doc, A, 'clrScheme')?.children || []).forEach(item => { const value = kid(item, 'srgbClr')?.getAttribute('val') || kid(item, 'sysClr')?.getAttribute('lastClr'); if (value) colors[item.localName] = value; });
    const map = inner(master, P, 'clrMap');
    [['bg1', 'lt1'], ['tx1', 'dk1'], ['bg2', 'lt2'], ['tx2', 'dk2']].forEach(([key, fallback]) => { colors[key] = colors[map?.getAttribute(key) || fallback]; });
    const font = (name: string) => kid(inner(doc, A, name), 'latin')?.getAttribute('typeface') || 'Calibri';
    return { colors, major: font('majorFont'), minor: font('minorFont') };
};

// ---------------------------------------------------------------- texto

interface Flow { sources: El[]; theme: Theme; k: number; ink: string; rels: Rels; fonts: Set<string> }
const textOf = (body: El, { sources, theme, k, ink, rels, fonts }: Flow) => {
    if (!body) return null;
    const box = kid(body, 'bodyPr'), fit = kid(box, 'normAutofit'), scale = has(fit, 'fontScale') ? num(fit, 'fontScale') / 100000 : 1, tight = has(fit, 'lnSpcReduction') ? num(fit, 'lnSpcReduction') / 100000 : 0, styles = [kid(body, 'lstStyle'), ...sources], px = (pt: number) => n2(pt * 12700 * k * scale);
    let link = '', lh = 0;
    const paras: Para[] = kids(body, 'p').map((p, index) => {
        const props = kid(p, 'pPr'), level = num(props, 'lvl'), chain = [props, ...styles.map(style => kid(style, `lvl${level + 1}pPr`) || kid(style, 'defPPr'))].filter((el): el is Element => Boolean(el)), first = <T,>(read: (el: Element) => T | undefined | null) => { for (const el of chain) { const v = read(el); if (v !== undefined && v !== null) return v; } return undefined; };
        const algn = first(el => el.getAttribute('algn')), defs = chain.map(el => kid(el, 'defRPr'));
        const bullet = first(el => (kid(el, 'buNone') ? 'none' : kid(el, 'buAutoNum') ? 'number' : kid(el, 'buChar') || kid(el, 'buBlip') ? 'bullet' : null)), space = first(el => kid(el, 'lnSpc')), before = first(el => kid(el, 'spcBef')), after = index ? undefined : null; void after;
        const runs: Run[] = []; let biggest = 0;
        Array.from(p.children).forEach(run => {
            if (run.localName === 'br') { if (runs.length) runs[runs.length - 1].t += '\n'; else runs.push({ t: '\n' }); return; }
            if (run.localName !== 'r' && run.localName !== 'fld') return;
            const own = kid(run, 'rPr'), set = [own, ...defs].filter((el): el is Element => Boolean(el)), look = (name: string) => set.find(el => el.hasAttribute(name))?.getAttribute(name), child = (name: string) => set.map(el => kid(el, name)).find(Boolean);
            const size = px(Number(look('sz') || 1800) / 100), face = child('latin')?.getAttribute('typeface') || theme.minor, font = face === '+mj-lt' ? theme.major : face === '+mn-lt' ? theme.minor : face, painted = set.map(el => fillOf(el, theme)).find(v => v?.color), caps = look('cap');
            const hit = kid(own, 'hlinkClick'), rel = hit && rels.list.get(hit.getAttributeNS(R, 'id') || ''); if (rel?.external && /^(https?:|mailto:)/i.test(rel.target)) link ||= rel.target;
            biggest = Math.max(biggest, size); fonts.add(font);
            const raw = kid(run, 't')?.textContent || '', on = (v: string | null | undefined) => v === '1' || v === 'true';
            runs.push({ t: (caps === 'all' ? raw.toLocaleUpperCase('pt-BR') : raw).replace(/\u000b/g, '\n'), b: on(look('b')), i: on(look('i')), u: Boolean(look('u') && look('u') !== 'none') || Boolean(hit), s: /Strike$/.test(look('strike') || ''), c: painted?.color || (hit ? `#${theme.colors.hlink || '2563EB'}` : ink), z: size, f: font });
        });
        if (!runs.length) { const end = kid(p, 'endParaRPr'); runs.push({ t: '', z: px((num(end, 'sz') || Number(defs.find(d => has(d, 'sz'))?.getAttribute('sz') || 1800)) / 100) }); biggest = runs[0].z!; }
        const pct = kid(space, 'spcPct'), pts = kid(space, 'spcPts'); if (!lh && biggest) lh = pts ? (num(pts, 'val') / 100 * 12700 * k) / biggest : 1.2 * Math.max(0.5, (pct ? num(pct, 'val') / 100000 : 1) - tight);
        const gap = kid(before, 'spcPts') ? num(kid(before, 'spcPts'), 'val') / 100 * 12700 * k * scale : kid(before, 'spcPct') ? (num(kid(before, 'spcPct'), 'val') / 100000) * biggest * 1.2 : 0, align = ({ ctr: 'center', r: 'right', just: 'justify', dist: 'justify', l: 'left' } as Record<string, Para['align']>)[algn || 'l'];
        return { runs, align, ...(bullet && bullet !== 'none' ? { list: bullet } : {}), ...(level ? { level } : {}), ...(gap && index ? { before: n2(gap) } : {}) } as Para;
    });
    while (paras.length > 1 && !paras[paras.length - 1].runs.some(run => run.t.trim())) paras.pop();
    const inset = (name: string, value: number) => (has(box, name) ? num(box, name) : value) * k;
    return { paras, link, lh: n2(lh || 1.2), text: paras.map(para => para.runs.map(run => run.t).join('')).join('\n'), anchor: box?.getAttribute('anchor') || '', wrap: box?.getAttribute('wrap') !== 'none', vert: box?.getAttribute('vert') || '', inset: { l: inset('lIns', 91440), t: inset('tIns', 45720), r: inset('rIns', 91440), b: inset('bIns', 45720) } };
};
type Words = NonNullable<ReturnType<typeof textOf>>;
/** A aparência mais comum vira a do elemento; o que difere fica por trecho. */
const wordsNode = (info: Words): Partial<CanvasNode> => {
    const runs = info.paras.flatMap(p => p.runs).filter(run => run.t.trim()), count = new Map<string, number>();
    runs.forEach(run => { const key = JSON.stringify([run.z, run.f, run.c, run.b, run.i, run.u, run.s]); count.set(key, (count.get(key) || 0) + run.t.length); });
    const [z, f, c, b, i, u, s] = JSON.parse([...count].sort((x, y) => y[1] - x[1])[0]?.[0] || '[18]'), base: Record<string, unknown> = { z, f, c, b, i, u, s }, align = info.paras.find(p => p.runs.some(run => run.t.trim()))?.align || 'left';
    const paras = info.paras.map(p => ({ ...p, align: p.align === align ? undefined : p.align, runs: p.runs.map(run => Object.fromEntries(Object.entries(run).filter(([key, value]) => key === 't' || (value !== undefined && value !== base[key]))) as unknown as Run) })), plain = paras.every(p => !p.align && !p.list && !p.level && !p.before && p.runs.length === 1 && Object.keys(p.runs[0]).length === 1);
    return { text: info.text, rich: plain ? undefined : JSON.parse(JSON.stringify(paras)), fontSize: z, font: f, color: c, bold: b || undefined, italic: i || undefined, underline: u || undefined, strike: s || undefined, align, lh: info.lh, ...(info.link ? { link: { type: 'url', target: info.link } } : {}) };
};

// ---------------------------------------------------------------- formas

const LIBS: Record<string, string> = { hexagon: 'hexagon', star5: 'star', heart: 'heart', rightArrow: 'arrow', chevron: 'chevron', wedgeRoundRectCallout: 'bubble', wedgeRectCallout: 'bubble', wedgeEllipseCallout: 'bubble', cloud: 'cloud', cloudCallout: 'cloud', irregularSeal1: 'burst', irregularSeal2: 'burst', ribbon2: 'ribbon', ribbon: 'ribbon' };
const POLYS: Record<string, string> = { rtTriangle: '0,0 100,100 0,100', parallelogram: '25,0 100,0 75,100 0,100', trapezoid: '20,0 80,0 100,100 0,100', pentagon: '50,0 100,38 81,100 19,100 0,38', homePlate: '0,0 75,0 100,50 75,100 0,100', octagon: '29,0 71,0 100,29 100,71 71,100 29,100 0,71 0,29', plus: '33,0 67,0 67,33 100,33 100,67 67,67 67,100 33,100 33,67 0,67 0,33 33,33', mathPlus: '40,10 60,10 60,40 90,40 90,60 60,60 60,90 40,90 40,60 10,60 10,40 40,40', leftArrow: '0,50 40,0 40,25 100,25 100,75 40,75 40,100', upArrow: '50,0 100,40 75,40 75,100 25,100 25,40 0,40', downArrow: '25,0 75,0 75,60 100,60 50,100 0,60 25,60', leftRightArrow: '0,50 25,0 25,25 75,25 75,0 100,50 75,100 75,75 25,75 25,100', flowChartInputOutput: '20,0 100,0 80,100 0,100', flowChartManualOperation: '0,0 100,0 80,100 20,100', snip1Rect: '0,0 83,0 100,17 100,100 0,100', star4: '50,0 62,38 100,50 62,62 50,100 38,62 0,50 38,38', star8: '50,0 60,26 85,15 74,40 100,50 74,60 85,85 60,74 50,100 40,74 15,85 26,60 0,50 26,40 15,15 40,26', star12: '50,0 58,20 75,7 73,28 93,25 80,42 100,50 80,58 93,75 73,72 75,93 58,80 50,100 42,80 25,93 27,72 7,75 20,58 0,50 20,42 7,25 27,28 25,7 42,20' };
const freeform = (geom: Element): { poly?: string; svg?: { d: string; w: number; h: number } } => {
    const paths = kids(kid(geom, 'pathLst'), 'path').filter(path => path.getAttribute('fill') !== 'none' || path.children.length), pts: number[] = []; let d = '', W = 0, H = 0, starts = 0;
    paths.forEach(path => {
        const w = num(path, 'w') || W || 1, h = num(path, 'h') || H || 1; if (!W) { W = w; H = h; } let x = 0, y = 0; const at = (pt: Element) => [(num(pt, 'x') / w) * 100, (num(pt, 'y') / h) * 100];
        Array.from(path.children).forEach(step => {
            const p = kids(step, 'pt').map(at);
            if (step.localName === 'moveTo' || step.localName === 'lnTo') { [x, y] = p[0] || [x, y]; if (step.localName === 'moveTo') starts++; pts.push(x, y); d += `${step.localName === 'moveTo' ? 'M' : 'L'}${n2(x)} ${n2(y)}`; }
            else if (step.localName === 'cubicBezTo' && p.length === 3) { for (let i = 1; i <= 8; i++) { const t = i / 8, q = 1 - t; pts.push(q ** 3 * x + 3 * q * q * t * p[0][0] + 3 * q * t * t * p[1][0] + t ** 3 * p[2][0], q ** 3 * y + 3 * q * q * t * p[0][1] + 3 * q * t * t * p[1][1] + t ** 3 * p[2][1]); } d += `C${p.flat().map(n2).join(' ')}`; [x, y] = p[2]; }
            else if (step.localName === 'quadBezTo' && p.length === 2) { for (let i = 1; i <= 6; i++) { const t = i / 6, q = 1 - t; pts.push(q * q * x + 2 * q * t * p[0][0] + t * t * p[1][0], q * q * y + 2 * q * t * p[0][1] + t * t * p[1][1]); } d += `Q${p.flat().map(n2).join(' ')}`; [x, y] = p[1]; }
            else if (step.localName === 'arcTo') { const rx = (num(step, 'wR') / w) * 100, ry = (num(step, 'hR') / h) * 100, a = (num(step, 'stAng') / 60000 / 180) * Math.PI, sweep = (num(step, 'swAng') / 60000 / 180) * Math.PI, cx = x - rx * Math.cos(a), cy = y - ry * Math.sin(a), n = Math.max(4, Math.ceil(Math.abs(sweep) * 5)); for (let i = 1; i <= n; i++) { const t = a + (sweep * i) / n; x = cx + rx * Math.cos(t); y = cy + ry * Math.sin(t); pts.push(x, y); d += `L${n2(x)} ${n2(y)}`; } }
            else if (step.localName === 'close') d += 'Z';
        });
    });
    if (pts.length < 6) return {};
    return starts > 1 ? { svg: { d, w: W, h: H } } : { poly: pts.map(n2).join(' ') };
};
const isBox = (poly?: string) => { const v = poly?.split(' ').map(Number) || []; return v.length >= 8 && v.length <= 10 && v.every(p => p < 0.6 || p > 99.4); };
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' };
const sizeOf = (src: string) => new Promise<{ nw?: number; nh?: number }>(done => { if (typeof Image === 'undefined') { done({}); return; } const img = new Image(); img.onload = () => done({ nw: img.naturalWidth || undefined, nh: img.naturalHeight || undefined }); img.onerror = () => done({}); img.src = src; });

// ---------------------------------------------------------------- gráficos

const chartNode = (doc: Document | null, theme: Theme): Partial<CanvasNode> | null => {
    const plot = inner(doc, C, 'plotArea'), group = plot && Array.from(plot.children).find(el => /Chart$/.test(el.localName)); if (!group) return null;
    const read = (el: El) => { const cache = el && (inner(el, C, 'strCache') || inner(el, C, 'numCache') || inner(el, C, 'strLit') || inner(el, C, 'numLit')), out: string[] = []; kids(cache, 'pt').forEach(pt => { out[num(pt, 'idx')] = kid(pt, 'v')?.textContent || ''; }); return out; };
    const series = kids(group, 'ser').map((ser, i) => ({ name: read(kid(ser, 'tx'))[0] || `Série ${i + 1}`, labels: read(kid(ser, 'cat') || kid(ser, 'xVal')), values: Array.from(read(kid(ser, 'val') || kid(ser, 'yVal')), v => Number(v) || 0), color: fillOf(kid(ser, 'spPr'), theme)?.color || colorOf(kid(ser, 'spPr', 'ln', 'solidFill'), theme).color, points: kids(ser, 'dPt').map(p => fillOf(kid(p, 'spPr'), theme)?.color) })).filter(s => s.values.length);
    if (!series.length) return null;
    const kind = group.localName, many = series.length > 1, sideways = kid(group, 'barDir')?.getAttribute('val') === 'bar', stacked = /tacked/.test(kid(group, 'grouping')?.getAttribute('val') || ''), accents = [1, 2, 3, 4, 5, 6].map(i => `#${theme.colors[`accent${i}`] || '4F46E5'}`);
    const type: ChartType = /^bar/.test(kind) ? (many ? (stacked ? (sideways ? 'barStack' : 'columnStack') : 'columnGroup') : sideways ? 'bar' : 'column') : /^line/.test(kind) ? (many ? 'lines' : 'line') : /^pie|ofPie/.test(kind) ? 'pie' : /^doughnut/.test(kind) ? 'donut' : /^area/.test(kind) ? (many ? 'areaStack' : 'area') : /^radar/.test(kind) ? 'radar' : 'columnGroup', slices = type === 'pie' || type === 'donut';
    const labels = series[0].labels.length ? series[0].labels : series[0].values.map((_, i) => String(i + 1)), title = inner(kid(inner(doc, C, 'chart'), 'title'), A, 'p')?.textContent || '';
    return { kind: 'chart', color: series[0].color || accents[0], chart: { type, title, ...(many || ['radar', 'columnGroup'].includes(type) ? { series: series.map(s => s.name) } : {}), items: series[0].values.map((value, i) => ({ label: labels[i] || '', value, ...(many || ['radar', 'columnGroup'].includes(type) ? { values: series.map(s => s.values[i] || 0) } : {}) })), colors: slices ? series[0].values.map((_, i) => series[0].points[i] || accents[i % 6]) : series.map((s, i) => s.color || accents[i % 6]), labels: true, legend: many || slices } };
};

export interface ImportedCanvas { title: string; nodes: CanvasNode[]; /** Itens sem equivalente. */ skipped: number; /** Fontes trocadas por parecidas. */ replaced: { from: string; to: string }[]; /** Fontes trazidas com o arquivo, ainda por enviar. */ fonts?: { family: string; file: File; whole: boolean }[] }

export const readPptx = async (data: ArrayBuffer, onProgress?: (done: number, total: number) => void): Promise<ImportedCanvas> => {
    if (data.byteLength > MAX_FILE) throw new Error('ARQUIVO_GRANDE');
    const { default: JSZip } = await import('jszip'), raw = await JSZip.loadAsync(data).catch(() => { throw new Error('ARQUIVO_INVALIDO'); });
    const zip: Zip = { file: path => { const file = raw.file(path) as any; return file && Number(file._data?.uncompressedSize) > MAX_ENTRY ? null : file; } }, presentation = await readXml(zip, 'ppt/presentation.xml');
    if (!presentation) throw new Error('ARQUIVO_INVALIDO');
    const size = inner(presentation, P, 'sldSz'), cx = num(size, 'cx') || 12192000, cy = num(size, 'cy') || 6858000, rels = await readRels(zip, 'ppt/presentation.xml'), k = FRAME_W / cx, height = Math.round(cy * k), GAP = 260, defaults = inner(presentation, P, 'defaultTextStyle');
    const paths = Array.from(presentation.getElementsByTagNameNS(P, 'sldId')).map(item => rels.list.get(item.getAttributeNS(R, 'id') || '')?.target).filter((path): path is string => Boolean(path)).slice(0, MAX_SLIDES);
    if (!paths.length) throw new Error('SEM_SLIDES');
    const out: ImportedCanvas = { title: (await readXml(zip, 'docProps/core.xml'))?.getElementsByTagName('dc:title')[0]?.textContent?.trim() || '', nodes: [], skipped: 0, replaced: [] }, media = new Map<string, Promise<string | null>>(), fonts = new Set<string>();
    const load = (path: string) => { if (!media.has(path)) media.set(path, (async () => { const mime = MIME[(path.split('.').pop() || '').toLowerCase()], file = mime ? zip.file(path) : null; return file ? `data:${mime};base64,${await file.async('base64')}` : null; })()); return media.get(path)!; };
    const pictureOf = (blip: El, from: Rels) => { const path = from.list.get(blip?.getAttributeNS(R, 'embed') || '')?.target; return path ? load(path) : Promise.resolve(null); };
    const parts = new Map<string, Promise<{ doc: Document | null; rels: Rels }>>(), part = (path?: string) => { const key = path || ''; if (!parts.has(key)) parts.set(key, Promise.all([readXml(zip, path), readRels(zip, path)]).then(([doc, r]) => ({ doc, rels: r }))); return parts.get(key)!; };
    const xfOf = (box: El): Xf | undefined => { const off = kid(box, 'off'), ext = kid(box, 'ext'); return off && ext ? { x: num(off, 'x'), y: num(off, 'y'), w: num(ext, 'cx'), h: num(ext, 'cy'), rot: num(box, 'rot') / 60000, flipH: box?.getAttribute('flipH') === '1', flipV: box?.getAttribute('flipV') === '1' } : undefined; };
    const phOf = (sp: Element) => { const ph = kid(kid(sp, 'nvSpPr') || kid(sp, 'nvPicPr') || kid(sp, 'nvGraphicFramePr'), 'nvPr', 'ph'); return ph ? { type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx') || '' } : null; };
    const slotsOf = (doc: Document | null) => { const map = new Map<string, Slot>(); Array.from(doc?.getElementsByTagNameNS(P, 'sp') || []).forEach(sp => { const ph = phOf(sp); if (!ph) return; const body = kid(sp, 'txBody'), slot = { xf: xfOf(kid(sp, 'spPr', 'xfrm')), body: kid(body, 'bodyPr'), list: kid(body, 'lstStyle') }; [`${ph.type}|${ph.idx}`, `${ph.type}|`, ...(ph.idx ? [`*|${ph.idx}`] : [])].forEach(key => { if (!map.has(key)) map.set(key, slot); }); }); return map; };
    const MASTER: Record<string, string> = { ctrTitle: 'title', subTitle: 'body', obj: 'body', pic: 'body', tbl: 'body', chart: 'body' };

    for (const [index, path] of paths.entries()) {
        onProgress?.(index, paths.length);
        const { doc, rels: slideRels } = await part(path); if (!doc) continue;
        const layout = await part(relOf(slideRels, 'slideLayout')), master = await part(relOf(layout.rels, 'slideMaster')), theme = await readTheme(zip, relOf(master.rels, 'theme') || relOf(rels, 'theme'), master.doc), layoutSlots = slotsOf(layout.doc), masterSlots = slotsOf(master.doc), styles = inner(master.doc, P, 'txStyles'), ink = `#${theme.colors.tx1 || '1f2937'}`;
        const at = { x: (index % 5) * (FRAME_W + GAP), y: Math.floor(index / 5) * (height + GAP) }, frame: CanvasNode = { id: uid('n'), kind: 'frame', x: at.x, y: at.y, w: FRAME_W, h: height, color: '#ffffff', text: '' }, nodes: CanvasNode[] = [];
        // Fundo: do slide, do leiaute ou do mestre, nesta ordem.
        for (const source of [{ doc, rels: slideRels }, layout, master]) {
            const bg = kid(source.doc?.documentElement, 'cSld', 'bg'); if (!bg) continue;
            const props = kid(bg, 'bgPr'), image = await pictureOf(kid(props, 'blipFill', 'blip'), source.rels), fill = props ? fillOf(props, theme) : colorOf(kid(bg, 'bgRef'), theme);
            if (fill?.color) { frame.color = fill.color; if (fill.color2) { frame.color2 = fill.color2; frame.fill = 'gradient'; } } if (image) frame.bgImage = image;
            if (fill?.color || image) break;
        }
        type Space = { x: number; y: number; sx: number; sy: number; cx: number; cy: number; g?: string; fill?: Paint };
        const walk = async (parent: Element, space: Space, from: Rels, decoration: boolean): Promise<void> => {
            const map = (xf: Xf) => ({ x: n2(at.x + ((xf.x - space.cx) * space.sx + space.x) * k), y: n2(at.y + ((xf.y - space.cy) * space.sy + space.y) * k), w: Math.max(1, n2(xf.w * space.sx * k)), h: Math.max(1, n2(xf.h * space.sy * k)) });
            const push = (n: Omit<CanvasNode, 'id'>) => { nodes.push({ id: uid('n'), g: space.g, ...n } as CanvasNode); };
            for (const el of Array.from(parent.children)) {
                if (el.localName === 'AlternateContent') { const choice = kid(el, 'Fallback') || el.children[0]; if (choice) await walk(choice, space, from, decoration); continue; }
                if (el.namespaceURI !== P && el.namespaceURI !== DSP) continue;
                if (kid(kid(el, 'nvSpPr') || kid(el, 'nvPicPr') || kid(el, 'nvGrpSpPr') || kid(el, 'nvCxnSpPr') || kid(el, 'nvGraphicFramePr'), 'cNvPr')?.getAttribute('hidden') === '1') continue;
                const ph = phOf(el); if (decoration && ph) continue;
                if (el.localName === 'grpSp') { const props = kid(el, 'grpSpPr'), box = kid(props, 'xfrm'), xf = xfOf(box), off = kid(box, 'chOff'), ext = kid(box, 'chExt'); await walk(el, xf && off && ext ? { x: (xf.x - space.cx) * space.sx + space.x, y: (xf.y - space.cy) * space.sy + space.y, sx: (xf.w / (num(ext, 'cx') || xf.w || 1)) * space.sx, sy: (xf.h / (num(ext, 'cy') || xf.h || 1)) * space.sy, cx: num(off, 'x'), cy: num(off, 'y'), g: space.g || uid('g'), fill: fillOf(props, theme) || space.fill } : { ...space, g: space.g || uid('g') }, from, decoration); continue; }
                const props = kid(el, 'spPr'), slot = ph ? layoutSlots.get(`${ph.type}|${ph.idx}`) || (ph.idx ? layoutSlots.get(`*|${ph.idx}`) : undefined) || layoutSlots.get(`${ph.type}|`) : undefined, top = ph ? masterSlots.get(`${ph.type}|`) || masterSlots.get(`${MASTER[ph.type] || ph.type}|`) : undefined;
                const flow = (extra: El[] = [], color = ink): Flow => ({ theme, k, ink: color, rels: from, fonts, sources: [...extra, slot?.list, top?.list, ph ? kid(styles, /title/i.test(ph.type) && ph.type !== 'subTitle' ? 'titleStyle' : 'bodyStyle') : kid(styles, 'otherStyle'), defaults] });
                if (el.localName === 'graphicFrame') {
                    const xf = xfOf(kid(el, 'xfrm')) || slot?.xf || top?.xf; if (!xf) { out.skipped++; continue; }
                    const box = map(xf), graphic = kid(el, 'graphic', 'graphicData'), table = kid(graphic, 'tbl'), chart = kid(graphic, 'chart'), smart = kid(graphic, 'relIds');
                    if (chart) { const target = from.list.get(chart.getAttributeNS(R, 'id') || '')?.target, node = chartNode(await readXml(zip, target), theme); if (node) push({ ...box, textColor: ink, font: theme.minor, fontSize: 16, ...node } as CanvasNode); else out.skipped++; continue; }
                    if (smart) { const drawing = relOf(from, 'diagramDrawing'), all = [...from.list.values()].filter(rel => rel.type.endsWith('/diagramDrawing')), order = Array.from(doc.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/diagram', 'relIds')).indexOf(smart), tree = inner(await readXml(zip, all[order]?.target || drawing), DSP, 'spTree'); if (tree) await walk(tree, { x: (xf.x - space.cx) * space.sx + space.x, y: (xf.y - space.cy) * space.sy + space.y, sx: space.sx, sy: space.sy, cx: 0, cy: 0, g: uid('g') }, from, false); else out.skipped++; continue; }
                    if (!table) { out.skipped++; continue; }
                    const widths = kids(kid(table, 'tblGrid'), 'gridCol').map(col => num(col, 'w')), total = widths.reduce((a, b) => a + b, 0) || 1, rows = kids(table, 'tr'), heights = rows.map(row => num(row, 'h')), tall = heights.reduce((a, b) => a + b, 0) || 1, g = uid('g'), look = kid(table, 'tblPr'), accent = `#${theme.colors.accent1 || '4F46E5'}`, styled = Boolean(kid(look, 'tableStyleId')), native = nativeTable(rows); let y = box.y;
                    if (native) { push({ kind: 'table', ...box, ...native } as CanvasNode); continue; }
                    function nativeTable(list: El[]): Partial<CanvasNode> | null {
                        // Só vira tabela quando cada célula tem um formato só; com formatos misturados, as células entram como formas e nada se perde.
                        const cells: NonNullable<NodeTable['cells']> = {}, merges: NonNullable<NodeTable['merges']> = [], grid = list.map(() => widths.map(() => '')), families = new Map<string, number>(), lines: string[] = []; let plain = widths.length > 0 && widths.length <= 14 && list.length <= 60;
                        list.forEach((row, r) => kids(row, 'tc').forEach((cell, c) => {
                            if (cell.getAttribute('hMerge') === '1' || cell.getAttribute('vMerge') === '1' || c >= widths.length) return;
                            const cp = kid(cell, 'tcPr'), own = fillOf(cp, theme), head = !r && styled && look?.getAttribute('firstRow') === '1', fill = own || (head ? { color: accent } : styled && look?.getAttribute('bandRow') === '1' && r % 2 ? { color: '#eef1f7' } : {}), info = textOf(kid(cell, 'txBody'), flow([], head && !own ? '#ffffff' : ink)), words: Partial<CanvasNode> = info?.text.trim() ? wordsNode(info) : {}, cs = Math.max(1, num(cell, 'gridSpan')), rs = Math.max(1, num(cell, 'rowSpan')), line = colorOf(kid(cp, 'lnB', 'solidFill'), theme).color || colorOf(kid(cp, 'lnT', 'solidFill'), theme).color;
                            if (words.rich || words.link || words.underline || words.strike || (fill as { fill?: string }).fill === 'gradient') plain = false; if (line) lines.push(line); if (words.font && words.text) families.set(words.font, (families.get(words.font) || 0) + words.text.length);
                            grid[r][c] = (words.text || '').trim(); if (cs > 1 || rs > 1) merges.push({ r, c, rs, cs });
                            cells[`${r}:${c}`] = { bg: fill.color && fill.color !== 'transparent' ? fill.color : undefined, color: words.color || ink, align: words.align === 'center' || words.align === 'right' ? words.align : 'left', bold: Boolean(words.bold), italic: words.italic, size: words.fontSize, font: words.text ? words.font : undefined };
                        }));
                        if (!plain) return null; const main = [...families].sort((a, b) => b[1] - a[1])[0]?.[0];
                        Object.values(cells).forEach(cell => { if (cell.font === main) cell.font = undefined; });
                        const table: NodeTable = { columns: grid[0], rows: grid.slice(1), widths, heights: heights.map(v => v || tall / list.length), noHead: true, cells, merges: merges.length ? merges : undefined, look: 'grid', line: lines[0] || '#d5d9e4' };
                        return { color: accent, textColor: ink, font: main || theme.minor, fontSize: 18, table: JSON.parse(JSON.stringify(table)) };
                    }
                    rows.forEach((row, r) => {
                        const h = box.h * (heights[r] / tall || 1 / rows.length); let x = box.x;
                        kids(row, 'tc').forEach((cell, c) => {
                            const w = (box.w * (widths[c] || 0)) / total, span = Math.max(1, num(cell, 'gridSpan')), down = Math.max(1, num(cell, 'rowSpan')), left = x; x += w;
                            if (cell.getAttribute('hMerge') === '1' || cell.getAttribute('vMerge') === '1' || w < 0.5) return;
                            const cp = kid(cell, 'tcPr'), own = fillOf(cp, theme), head = !r && styled && look?.getAttribute('firstRow') === '1', fill = own || (head ? { color: accent } : styled && look?.getAttribute('bandRow') === '1' && r % 2 ? { color: '#eef1f7' } : {}), info = textOf(kid(cell, 'txBody'), flow([], head && !own ? '#ffffff' : ink)), line = colorOf(kid(cp, 'lnB', 'solidFill'), theme).color || colorOf(kid(cp, 'lnT', 'solidFill'), theme).color;
                            const words = info?.text.trim() ? wordsNode(info) : {}; push({ kind: 'shape', shape: 'rect', corner: 'square', g, x: n2(left), y: n2(y), w: n2((box.w * widths.slice(c, c + span).reduce((a, b) => a + b, 0)) / total), h: n2(h * (down > 1 ? heights.slice(r, r + down).reduce((a, b) => a + b, 0) / (heights[r] || 1) : 1)), ...words, color: fill.color || 'transparent', textColor: words.color || ink, opacity: undefined, strokeColor: line || '#d5d9e4', strokeW: 1, valign: ({ ctr: 'middle', b: 'bottom' } as const)[cp?.getAttribute('anchor') as 'b'] || 'top' });
                        });
                        y += h;
                    });
                    continue;
                }
                if (!['sp', 'pic', 'cxnSp'].includes(el.localName)) continue;
                const xf = xfOf(kid(props, 'xfrm')) || slot?.xf || top?.xf; if (!xf) continue;
                const box = map(xf), rot = xf.rot ? n2(xf.rot) : undefined, ref = kid(el, 'style'), ln = kid(props, 'ln'), lnRef = kid(ref, 'lnRef'), stroke = kid(ln, 'noFill') ? undefined : colorOf(kid(ln, 'solidFill'), theme).color || fillOf(ln, theme)?.color || (num(lnRef, 'idx') ? colorOf(lnRef, theme).color : undefined), lineAlpha = colorOf(kid(ln, 'solidFill'), theme).alpha, strokeW = Math.max(0.75, n2((num(ln, 'w') || 9525 * Math.max(1, num(lnRef, 'idx'))) * k)), dash = kid(ln, 'prstDash')?.getAttribute('val') || '', strokeDash = /dot/i.test(dash) && !/dash/i.test(dash) ? 'dotted' as const : /dash/i.test(dash) ? 'dashed' as const : undefined;
                const geom = kid(props, 'custGeom'), preset = kid(props, 'prstGeom')?.getAttribute('prst') || '', shadow = kid(props, 'effectLst', 'outerShdw') ? 14 : undefined, line = stroke ? { strokeColor: stroke, strokeW, strokeDash } : {}, custom = geom ? freeform(geom) : {}, click = kid(kid(el, 'nvSpPr') || kid(el, 'nvPicPr'), 'cNvPr', 'hlinkClick'), jump = click && from.list.get(click.getAttributeNS(R, 'id') || ''), link = jump?.external && /^(https?:|mailto:)/i.test(jump.target) ? { link: { type: 'url' as const, target: jump.target } } : {};
                const pic = kid(el, 'blipFill') || kid(props, 'blipFill');
                if (pic) {
                    const blip = kid(pic, 'blip'), src = await pictureOf(blip, from);
                    if (src) {
                        const cut = kid(pic, 'srcRect'), stretch = kid(pic, 'stretch', 'fillRect'), p = (e: El, name: string) => num(e, name) / 100000, [l, t, r, b] = ['l', 't', 'r', 'b'].map(name => p(cut, name)), [fl, ft, fr, fb] = ['l', 't', 'r', 'b'].map(name => p(stretch, name)), wide = 1 - fl - fr || 1, high = 1 - ft - fb || 1;
                        const crop = { x: l + ((1 - l - r) * Math.max(0, -fl)) / wide, y: t + ((1 - t - b) * Math.max(0, -ft)) / high, w: (1 - l - r) / Math.max(1, wide), h: (1 - t - b) / Math.max(1, high) }, natural = await sizeOf(src), cropped = crop.x > 0.001 || crop.y > 0.001 || crop.w < 0.999 || crop.h < 0.999, faded = kid(blip, 'alphaModFix');
                        push({ kind: 'image', ...box, rot, color: '#ffffff', src, shadow, ...link, opacity: faded ? num(faded, 'amt') / 100000 : undefined, img: { ...natural, ...(cropped && natural.nw ? { crop } : {}), fit: 'cover', flipX: xf.flipH || undefined, flipY: xf.flipV || undefined, ...(/ellipse/i.test(preset) ? { mask: 'ellipse' } : LIBS[preset] ? { mask: LIBS[preset] } : /^round/i.test(preset) ? { radius: Math.round(Math.min(box.w, box.h) * 0.1667) } : {}), ...(stroke && ln ? { border: strokeW, borderColor: stroke } : {}) } });
                    } else if (!ph || el.localName === 'pic') out.skipped++;
                    if (el.localName === 'pic') continue;
                }
                if (el.localName === 'cxnSp' || preset === 'line' || /Connector/.test(preset)) {
                    const pad = strokeW + 6, X = [xf.flipH ? box.w : 0, xf.flipH ? 0 : box.w].map(v => v + pad), Y = [xf.flipV ? box.h : 0, xf.flipV ? 0 : box.h].map(v => v + pad), arrow = (name: string) => { const kind = kid(ln, name)?.getAttribute('type'); return Boolean(kind && kind !== 'none'); }, [head, tail] = [arrow('headEnd'), arrow('tailEnd')], bent = /bentConnector/.test(preset) ? [(X[0] + X[1]) / 2, Y[0], (X[0] + X[1]) / 2, Y[1]] : [], points = head && !tail ? [X[1], Y[1], ...(bent.length ? [bent[2], bent[3], bent[0], bent[1]] : []), X[0], Y[0]] : [X[0], Y[0], ...bent, X[1], Y[1]];
                    push({ kind: 'draw', x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2, rot, color: stroke || '#64748b', stroke: strokeW, points: points.map(n2), tip: head && tail ? 'both' : head || tail ? 'end' : undefined }); continue;
                }
                const fillRef = kid(ref, 'fillRef'), direct = pic ? {} : fillOf(props, theme, space.fill), fill = direct || (num(fillRef, 'idx') ? colorOf(fillRef, theme) : {}), painted = Boolean(fill.color || stroke) && !pic, tone = colorOf(kid(ref, 'fontRef'), theme).color, info = textOf(kid(el, 'txBody'), flow([], tone || ink)), words = info?.text.trim() ? wordsNode(info) : null;
                const anchor = info?.anchor || slot?.body?.getAttribute('anchor') || top?.body?.getAttribute('anchor') || 't', valign = anchor === 'ctr' ? 'middle' as const : anchor === 'b' ? 'bottom' as const : 'top' as const, simple = !preset || /^(rect|roundRect|ellipse|flowChartProcess|flowChartTerminator|flowChartConnector|flowChartAlternateProcess|round\dSameRect|round2DiagRect|round1Rect)$/.test(preset);
                if (words && ph && /title/i.test(ph.type) && ph.type !== 'subTitle' && !frame.text) frame.text = words.text!.replace(/\s+/g, ' ').trim().slice(0, 60);
                if (painted) {
                    const kind: Partial<CanvasNode> = custom.poly && !isBox(custom.poly) ? { shape: 'poly', poly: xf.flipH || xf.flipV ? custom.poly.split(' ').map((v, i) => (i % 2 ? xf.flipV : xf.flipH) ? String(n2(100 - Number(v))) : v).join(' ') : custom.poly } : /ellipse|flowChartConnector/i.test(preset) ? { shape: 'ellipse' } : /^(diamond|flowChartDecision)$/.test(preset) ? { shape: 'diamond' } : preset === 'triangle' ? (xf.flipV ? { shape: 'poly', poly: '0,0 100,0 50,100' } : { shape: 'triangle' }) : LIBS[preset] && !xf.flipH && !xf.flipV ? { shape: 'lib', lib: LIBS[preset] } : POLYS[preset] ? { shape: 'poly', poly: xf.flipH || xf.flipV ? POLYS[preset].split(/[ ,]/).map((v, i) => String((i % 2 ? xf.flipV : xf.flipH) ? 100 - Number(v) : Number(v))).join(' ') : POLYS[preset] } : { shape: 'rect', corner: /Terminator/.test(preset) ? 'pill' : /^round|Alternate/i.test(preset) ? 'rounded' : 'square' };
                    const adj = /^roundRect$/.test(preset) ? kid(props, 'prstGeom', 'avLst', 'gd')?.getAttribute('fmla') : ''; if (adj && Number(adj.replace(/\D/g, '')) >= 40000) kind.corner = 'pill'; else if (adj && Number(adj.replace(/\D/g, '')) < 2500) kind.corner = 'square';
                    // Transparência só do preenchimento: o texto vira elemento próprio e continua opaco.
                    const alone = Boolean(words) && ((fill.alpha !== undefined && fill.alpha < 0.98) || !simple || !info!.wrap || Boolean(custom.poly) || Boolean(custom.svg)), g = space.g || (alone ? uid('g') : undefined), base = { ...box, rot, shadow, ...link, g };
                    if (custom.svg) push({ ...base, kind: 'image', color: '#ffffff', opacity: fill.alpha, src: `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none" width="${Math.round(box.w * 2)}" height="${Math.round(box.h * 2)}"><path fill-rule="evenodd" d="${custom.svg.d}" fill="${fill.color || 'none'}"${stroke ? ` stroke="${stroke}" stroke-width="${strokeW}" vector-effect="non-scaling-stroke"` : ''}/></svg>`)}`, img: { fit: 'cover', flipX: xf.flipH || undefined, flipY: xf.flipV || undefined } });
                    else push({ ...base, kind: 'shape', ...(!alone && words ? { ...words, textColor: words.color, valign } : {}), ...kind, color: fill.color || 'transparent', ...(fill.color2 ? { fill: 'gradient' as const, color2: fill.color2 } : {}), alpha: fill.alpha !== undefined && fill.alpha < 1 ? n2(fill.alpha) : undefined, ...(stroke && lineAlpha !== undefined && lineAlpha < 1 ? { strokeAlpha: n2(lineAlpha) } : {}), ...line });
                    if (!alone || !words) continue;
                    nodes.push({ id: uid('n'), g, kind: 'text', ...inside(box, info!), rot, ...words, valign, color: words.color! } as CanvasNode); continue;
                }
                if (words) push({ kind: 'text', ...inside(box, info!), rot: info!.vert === 'vert' ? 90 : info!.vert === 'vert270' ? 270 : rot, ...words, ...link, valign, color: words.color!, ...(info!.wrap ? {} : { hold: -1 }) });
            }
        };
        const inside = (box: { x: number; y: number; w: number; h: number }, info: Words) => { const { l, t, r, b } = info.inset, w = Math.max(8, box.w - l - r), h = Math.max(8, box.h - t - b); return /^vert/.test(info.vert) ? { x: n2(box.x + box.w / 2 - box.h / 2 + t), y: n2(box.y + box.h / 2 - box.w / 2 + l), w: n2(Math.max(8, box.h - t - b)), h: n2(Math.max(8, box.w - l - r)) } : { x: n2(box.x + l), y: n2(box.y + t), w: n2(w), h: n2(h) }; };
        const space: Space = { x: 0, y: 0, sx: 1, sy: 1, cx: 0, cy: 0 }, tree = (d: Document | null) => kid(d?.documentElement, 'cSld', 'spTree');
        const own = doc.documentElement.getAttribute('showMasterSp') !== '0';
        if (own && layout.doc?.documentElement.getAttribute('showMasterSp') !== '0' && tree(master.doc)) await walk(tree(master.doc)!, space, master.rels, true);
        if (own && tree(layout.doc)) await walk(tree(layout.doc)!, space, layout.rels, true);
        if (tree(doc)) await walk(tree(doc)!, space, slideRels, false);
        if (!frame.text) frame.text = nodes.find(n => n.kind === 'text' && n.text?.trim())?.text?.replace(/\s+/g, ' ').trim().slice(0, 60) || '';
        const notes = await readXml(zip, relOf(slideRels, 'notesSlide')), body = Array.from(notes?.getElementsByTagNameNS(P, 'sp') || []).find(sp => phOf(sp)?.type === 'body'), said = kids(kid(body, 'txBody'), 'p').map(p => p.textContent || '').join('\n').trim();
        if (said) frame.notes = said;
        const change = inner(doc, P, 'transition'); if (change) { const kind = change.children[0]?.localName; frame.slideTr = (!kind ? undefined : kind === 'fade' ? (/^(1|true)$/.test(change.children[0].getAttribute('thruBlk') || '') ? 'dark' : 'fade') : kind === 'wipe' ? 'wipe' : kind === 'cover' ? 'cover' : kind === 'circle' ? 'iris' : kind === 'zoom' ? 'zoom' : kind === 'push' && change.children[0].getAttribute('dir') === 'u' ? 'up' : /push|pull/.test(kind) ? 'slide' : undefined) as Transition | undefined; }
        if (doc.documentElement.getAttribute('show') === '0') frame.hidden = true;
        out.nodes.push(frame, ...nodes);
    }
    out.replaced = [...fonts].map(from => ({ from, match: matchFont(from) })).filter(item => !item.match.exact).map(item => ({ from: item.from, to: item.match.family }));
    out.nodes = JSON.parse(JSON.stringify(out.nodes));
    return out;
};
