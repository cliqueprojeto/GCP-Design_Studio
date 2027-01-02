/**
 * Leitura de uma página de PDF: as instruções de desenho viram peças na ordem em que aparecem (traçados, imagens e letras),
 * em pontos do slide. O que o editor não representa (máscaras, texturas, mesclagens) vira uma peça pintada à parte.
 */
export type M = [number, number, number, number, number, number];
export const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
export const at = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const invert = (m: M): M => { const d = m[0] * m[3] - m[1] * m[2] || 1e-9; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; };
export interface Box { x1: number; y1: number; x2: number; y2: number }
export const meet = (a: Box, b: Box): Box => ({ x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), x2: Math.min(a.x2, b.x2), y2: Math.min(a.y2, b.y2) });
export const empty = (b: Box) => !(b.x2 - b.x1 > 0.05 && b.y2 - b.y1 > 0.05);
export const joinBox = (a: Box, b: Box): Box => ({ x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1), x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2) });
/** Comando (M, L, C ou Z) e as coordenadas dele. */
export type Seg = ['M' | 'L' | 'C' | 'Z', ...number[]];
export interface Gradient { type: 'axial' | 'radial'; stops: [number, string][]; p0: number[]; p1: number[]; r0: number; r1: number; m: M }
export type Paint = string | Gradient | null;
export interface Cut { segs: Seg[]; evenodd: boolean }
interface Base { /** Posição nas instruções da página. */ op: number; box: Box; clip: Box; cuts: Cut[]; /** Elemento de origem, pelo escopo em que foi desenhado. */ scope: number }
export interface PathPiece extends Base { kind: 'path'; segs: Seg[]; evenodd: boolean; fill: Paint; stroke: Paint; lw: number; cap: number; join: number; dash: number[]; fa: number; sa: number }
export interface ImagePiece extends Base { kind: 'image'; id: string; data: any; m: M; alpha: number }
export interface PaintedPiece extends Base { kind: 'painted'; ops: number[]; key: unknown; /** Mescla com o que está embaixo: leva o fundo junto. */ under: boolean }
export type Piece = PathPiece | ImagePiece | PaintedPiece;
export interface Glyph { op: number; text: string; x: number; y: number; w: number; size: number; angle: number; font: string; color: string; alpha: number; hollow: boolean; space: boolean; clip: Box }
export interface PageFont { key: string; obj: any }
export interface PageRead { pieces: Piece[]; glyphs: Glyph[]; /** Instruções que pintam, menos as de máscara. */ paints: Set<number>; words: Set<number>; /** Instruções que formam máscaras: entram em qualquer pintura. */ masks: Set<number> }

const wide = (segs: Seg[]): Box => { const b = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity }; for (const s of segs) for (let i = 1; i < s.length; i += 2) { const x = s[i] as number, y = s[i + 1] as number; if (x < b.x1) b.x1 = x; if (x > b.x2) b.x2 = x; if (y < b.y1) b.y1 = y; if (y > b.y2) b.y2 = y; } return b; };
export const boxOf = wide;
const points = (segs: Seg[]) => segs.flatMap(s => (s[0] === 'Z' ? [] : [[s[s.length - 2], s[s.length - 1]] as [number, number]]));
/** Retângulo reto: devolve a caixa. */
export const asRect = (segs: Seg[], tol = 0.35): Box | null => {
    if (segs.some(s => s[0] === 'C') || segs.filter(s => s[0] === 'M').length !== 1) return null; const p = points(segs), b = wide(segs); if (p.length > 4 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < tol) p.pop();
    return p.length === 4 && p.every(([x, y]) => (Math.abs(x - b.x1) < tol || Math.abs(x - b.x2) < tol) && (Math.abs(y - b.y1) < tol || Math.abs(y - b.y2) < tol)) && p.every(([x, y], i) => { const q = p[(i + 1) % 4]; return (Math.abs(x - q[0]) < tol) !== (Math.abs(y - q[1]) < tol) || b.x2 - b.x1 < tol * 2 || b.y2 - b.y1 < tol * 2; }) ? b : null;
};
/** O leitor de PDF mudou a numeração: nas versões antigas, 3 fecha o traçado; nas novas, 3 é outra curva e 4 fecha. Vale a que lê a lista até o fim. */
export const closeCode = (data: ArrayLike<number>): 3 | 4 => {
    for (let i = 0; i < data.length;) { const op = data[i++]; if (op === 0 || op === 1) i += 2; else if (op === 2) i += 6; else if (op !== 3 || (i < data.length && ![0, 1, 2, 3].includes(data[i]))) return 4; if (i > data.length) return 4; }
    return 3;
};
/** Se todos os pontos ficam dentro de um recorte de lados retos. */
const holds = (cut: Seg[], list: [number, number][], tol = 1.5) => {
    if (cut.some(s => s[0] === 'C') || cut.filter(s => s[0] === 'M').length !== 1) return false; const p = points(cut); let turn = 0;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.01) continue; const side = list.map(([x, y]) => ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / len), low = Math.min(...side), high = Math.max(...side), now = low >= -tol ? 1 : high <= tol ? -1 : 0; if (!now || (turn && now !== turn && !(low >= -tol && high <= tol))) return false; turn = now; }
    return true;
};

interface State { m: M; clip: Box; cuts: Cut[]; fill: Paint | 'other'; stroke: Paint | 'other'; fa: number; sa: number; ga: number; lw: number; cap: number; join: number; dash: number[]; blend: string; mask: unknown; /** Mescla e máscara do grupo em volta. */ outer: string; veil: unknown; font: PageFont | null; size: number; tc: number; tw: number; th: number; lead: number; rise: number; mode: number; scope: number; base: M }

export const readOps = (ops: { fnArray: ArrayLike<number>; argsArray: any[] }, OPS: Record<string, number>, start: M, page: Box, get: (id: string) => any, visible: (id: unknown) => boolean = () => true): PageRead => {
    const names = Object.fromEntries(Object.entries(OPS).map(([name, id]) => [id, name])) as Record<number, string>, out: PageRead = { pieces: [], glyphs: [], paints: new Set(), words: new Set(), masks: new Set() };
    let s: State = { m: start, clip: page, cuts: [], fill: '#000000', stroke: '#000000', fa: 1, sa: 1, ga: 1, lw: 1, cap: 0, join: 0, dash: [], blend: 'source-over', mask: null, outer: '', veil: null, font: null, size: 0, tc: 0, tw: 0, th: 1, lead: 0, rise: 0, mode: 0, scope: 0, base: start };
    const stack: State[] = [], marks: boolean[] = []; let waiting: 'clip' | 'eoClip' | null = null, tm: M = [1, 0, 0, 1, 0, 0], x = 0, y = 0, lx = 0, ly = 0, masking = 0, scopes = 0, maskId = 0;
    const save = () => { stack.push(s); s = { ...s, scope: ++scopes }; }, restore = () => { const old = stack.pop(); if (old) s = old; }, hidden = () => marks.includes(false);
    const cutWith = (segs: Seg[], evenodd: boolean) => { const box = meet(s.clip, wide(segs)); s = { ...s, clip: box, cuts: asRect(segs) ? s.cuts : [...s.cuts, { segs, evenodd }] }; };
    const trace = (data: ArrayLike<number>, m = s.m): Seg[] => {
        const segs: Seg[] = [], close = closeCode(data); let px = 0, py = 0;
        for (let i = 0; i < data.length;) { const op = data[i++]; if (op === 0 || op === 1) { px = data[i++]; py = data[i++]; segs.push([op ? 'L' : 'M', ...at(m, px, py)]); } else if (op === 2) { segs.push(['C', ...at(m, data[i], data[i + 1]), ...at(m, data[i + 2], data[i + 3]), ...at(m, data[i + 4], data[i + 5])]); px = data[i + 4]; py = data[i + 5]; i += 6; } else if (op === close) segs.push(['Z']); else if (op === 3) { const [cx, cy, ex, ey] = [data[i], data[i + 1], data[i + 2], data[i + 3]]; segs.push(['C', ...at(m, px + ((cx - px) * 2) / 3, py + ((cy - py) * 2) / 3), ...at(m, ex + ((cx - ex) * 2) / 3, ey + ((cy - ey) * 2) / 3), ...at(m, ex, ey)]); px = ex; py = ey; i += 4; } else break; }
        // Movimento sem desenho no fim não conta para a caixa.
        while (segs.length && segs[segs.length - 1][0] === 'M') segs.pop(); return segs;
    };
    const gradient = (id: string, m: M): Paint | 'other' => { const ir = get(id); if (ir?.[0] !== 'RadialAxial' || !ir[3]?.length) return 'other'; return { type: ir[1], stops: ir[3], p0: [...ir[4]], p1: [...ir[5]], r0: ir[6] || 0, r1: ir[7] || 0, m }; };
    const pattern = (args: any[]): Paint | 'other' => (args[0] === 'Shading' ? gradient(args[1], args[2] ? mul(s.base, args[2]) : s.base) : 'other');
    const masked = () => s.mask || s.veil, blended = () => s.outer || (s.blend !== 'source-over' ? s.blend : ''), rigid = () => Boolean(masked() || blended());
    const painted = (op: number, box: Box) => {
        const see = meet(box, s.clip); if (empty(see) || masking || hidden()) return; const under = !masked() && Boolean(blended()), key = masked() || (under ? blended() : 'other'), last = out.pieces[out.pieces.length - 1];
        if (last?.kind === 'painted' && last.key === key && (masked() || last.scope === s.scope)) { last.ops.push(op); last.box = joinBox(last.box, see); last.op = op; return; }
        out.pieces.push({ kind: 'painted', op, ops: [op], box: see, clip: s.clip, cuts: [], scope: s.scope, key, under });
    };
    const path = (op: number, segs: Seg[], how: { fill?: boolean; stroke?: boolean; evenodd?: boolean }) => {
        out.paints.add(op); if (masking || hidden() || !segs.length) return;
        const fill = how.fill && s.fa * s.ga > 0.004 ? s.fill : null, scale = Math.sqrt(Math.abs(s.m[0] * s.m[3] - s.m[1] * s.m[2])), lw = Math.max(0.6, s.lw * scale), stroke = how.stroke && s.sa * s.ga > 0.004 ? s.stroke : null, bounds = wide(segs), pad = stroke ? lw / 2 : 0, box = { x1: bounds.x1 - pad, y1: bounds.y1 - pad, x2: bounds.x2 + pad, y2: bounds.y2 + pad };
        // Área sem espessura ainda é vista como um fio.
        if (fill && !stroke) { if (box.x2 - box.x1 < 0.3) { box.x2 += 0.3; box.x1 -= 0.3; } if (box.y2 - box.y1 < 0.3) { box.y2 += 0.3; box.y1 -= 0.3; } }
        if ((!fill && !stroke) || empty(meet(box, s.clip))) return;
        if (rigid() || fill === 'other' || stroke === 'other') { painted(op, box); return; }
        const list = points(segs), cuts = s.cuts.filter(cut => !holds(cut.segs, list));
        out.pieces.push({ kind: 'path', op, segs, evenodd: Boolean(how.evenodd), fill, stroke, lw, cap: s.cap, join: s.join, dash: s.dash.map(v => v * scale), fa: s.fa * s.ga, sa: s.sa * s.ga, box, clip: s.clip, cuts, scope: s.scope });
    };
    const square = (m: M): Seg[] => [['M', ...at(m, 0, 0)], ['L', ...at(m, 1, 0)], ['L', ...at(m, 1, 1)], ['L', ...at(m, 0, 1)], ['Z']];
    const show = (op: number, list: any[]) => {
        const font = s.font, obj = font?.obj; out.words.add(op); if (!font || !s.size) return; const k = s.size * (obj.fontMatrix?.[0] || 0.001), seen = !masking && !hidden() && s.mode !== 3 && s.mode !== 7, hollow = (s.mode & 3) === 1, alpha = (hollow ? s.sa : s.fa) * s.ga;
        const type3 = obj.isType3Font, drawn: Box = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
        for (const g of list) {
            if (typeof g === 'number') { x -= (g * s.size * s.th) / 1000; continue; }
            const adv = (g.width * k + (g.isSpace ? s.tw : 0) + s.tc) * s.th, full = mul(s.m, tm), [px, py] = at(full, x, y + s.rise), [ex, ey] = at(full, x + g.width * k * s.th, y + s.rise), up = Math.hypot(full[2], full[3]) * Math.abs(s.size) * (type3 ? 1 : Math.abs(k / s.size) * 1000);
            if (type3) { const box = { x1: Math.min(px, ex) - up, y1: py - up * 1.3, x2: Math.max(px, ex) + up, y2: py + up * 0.5 }; if (g.unicode?.trim() || g.width) Object.assign(drawn, joinBox(drawn, box)); }
            else if (seen && alpha > 0.02) {
                const paint = hollow ? s.stroke : s.fill, color = typeof paint === 'string' && paint !== 'other' ? paint : paint && typeof paint === 'object' ? paint.stops[Math.floor(paint.stops.length / 2)][1] : '#111827';
                out.glyphs.push({ op, text: g.unicode || '', x: px, y: py, w: Math.hypot(ex - px, ey - py), size: up, angle: Math.atan2(full[1] * Math.sign(s.size * s.th || 1), full[0] * Math.sign(s.size * s.th || 1)), font: font.key, color, alpha: Math.round(alpha * 100) / 100, hollow, space: Boolean(g.isSpace) || !g.unicode?.trim(), clip: s.clip });
                font.obj.note?.(g);
            }
            if (obj.vertical) y -= (g.vmetric ? Math.abs(g.vmetric[0]) : 1000) * k + s.tc; else x += adv;
        }
        if (type3 && seen && drawn.x2 > drawn.x1) { out.words.delete(op); out.paints.add(op); painted(op, drawn); }
    };
    const SET: Record<string, (v: any) => void> = { LW: v => { s.lw = v; }, LC: v => { s.cap = v; }, LJ: v => { s.join = v; }, D: v => { s.dash = [...(v[0] || [])]; }, CA: v => { s.sa = v; }, ca: v => { s.fa = v; }, BM: v => { s.blend = !v || v === 'normal' ? 'source-over' : v; }, SMask: v => { s.mask = v ? { id: ++maskId } : null; } };
    for (let i = 0; i < ops.fnArray.length; i++) {
        const name = names[ops.fnArray[i]], a = ops.argsArray[i] || []; if (masking) out.masks.add(i);
        switch (name) {
            case 'save': save(); break;
            case 'restore': restore(); break;
            case 'transform': s.m = mul(s.m, (a.length === 1 ? Array.from(a[0]) : Array.from(a)) as M); break;
            case 'setLineWidth': s.lw = a[0]; break; case 'setLineCap': s.cap = a[0]; break; case 'setLineJoin': s.join = a[0]; break; case 'setDash': s.dash = [...(a[0] || [])]; break;
            case 'setGState': for (const [key, value] of a[0]) { if (key === 'Font') { s.font = get(value[0]); s.size = value[1]; } else SET[key]?.(value); } break;
            case 'setFillRGBColor': s.fill = a[0]; break; case 'setStrokeRGBColor': s.stroke = a[0]; break;
            case 'setFillTransparent': s.fill = null; break; case 'setStrokeTransparent': s.stroke = null; break;
            case 'setFillColorN': s.fill = pattern(a); break; case 'setStrokeColorN': s.stroke = pattern(a); break;
            case 'clip': case 'eoClip': waiting = name; break;
            case 'constructPath': {
                const how = names[a[0]], data = a[1]?.[0], segs = data?.length !== undefined ? trace(data) : [];
                if (how !== 'endPath') path(i, /close/i.test(how) ? [...segs, ['Z']] : segs, { fill: /fill/i.test(how), stroke: /stroke/i.test(how), evenodd: /eo/i.test(how) });
                if (waiting) { if (segs.length) cutWith(segs, waiting === 'eoClip'); else s = { ...s, clip: { x1: 0, y1: 0, x2: 0, y2: 0 } }; waiting = null; }
                break;
            }
            case 'shadingFill': { out.paints.add(i); const fill = gradient(a[0], s.m), cut = s.cuts[s.cuts.length - 1], b = s.clip; if (masking || hidden() || empty(b)) break; if (rigid() || fill === 'other') painted(i, b); else out.pieces.push({ kind: 'path', op: i, segs: cut?.segs || [['M', b.x1, b.y1], ['L', b.x2, b.y1], ['L', b.x2, b.y2], ['L', b.x1, b.y2], ['Z']], evenodd: Boolean(cut?.evenodd), fill, stroke: null, lw: 0, cap: 0, join: 0, dash: [], fa: s.fa * s.ga, sa: 1, box: cut ? wide(cut.segs) : b, clip: b, cuts: s.cuts.slice(0, -1), scope: s.scope }); break; }
            case 'paintSolidColorImageMask': path(i, square(s.m), { fill: true }); break;
            case 'paintImageXObject': case 'paintInlineImageXObject': {
                out.paints.add(i); if (masking || hidden() || s.fa * s.ga < 0.004) break; const shape = square(s.m), box = wide(shape); if (empty(meet(box, s.clip))) break; const data = name === 'paintImageXObject' ? get(a[0]) : a[0]; if (!data) break;
                if (rigid()) { painted(i, box); break; }
                const list = points(shape); out.pieces.push({ kind: 'image', op: i, id: name === 'paintImageXObject' ? a[0] : `linha-${i}`, data, m: s.m, alpha: s.fa * s.ga, box, clip: s.clip, cuts: s.cuts.filter(cut => !holds(cut.segs, list)), scope: s.scope }); break;
            }
            case 'paintImageMaskXObject': case 'paintImageMaskXObjectGroup': case 'paintImageMaskXObjectRepeat': case 'paintImageXObjectRepeat': case 'paintInlineImageXObjectGroup': out.paints.add(i); painted(i, name === 'paintImageMaskXObject' ? wide(square(s.m)) : s.clip); break;
            case 'paintFormXObjectBegin': save(); if (a[0]) s.m = mul(s.m, Array.from(a[0]) as M); s.base = s.m; if (a[1]) { const [x0, y0, x1, y1] = a[1]; cutWith([['M', ...at(s.m, x0, y0)], ['L', ...at(s.m, x1, y0)], ['L', ...at(s.m, x1, y1)], ['L', ...at(s.m, x0, y1)], ['Z']], false); } break;
            case 'paintFormXObjectEnd': restore(); break;
            case 'beginGroup': { save(); const g = a[0] || {}; if (g.matrix) s.m = mul(s.m, Array.from(g.matrix) as M); if (g.smask || masking) { masking++; break; } if (g.bbox) { const [x0, y0, x1, y1] = g.bbox; cutWith([['M', ...at(s.m, x0, y0)], ['L', ...at(s.m, x1, y0)], ['L', ...at(s.m, x1, y1)], ['L', ...at(s.m, x0, y1)], ['Z']], false); } s.ga *= s.fa; s.fa = s.sa = 1; s.outer = blended(); s.veil = masked(); s.mask = null; s.blend = 'source-over'; break; }
            case 'endGroup': if (masking) masking--; restore(); break;
            case 'beginAnnotation': save(); s.m = start; if (a[2]) s.m = mul(s.m, Array.from(a[2]) as M); if (a[3]) s.m = mul(s.m, Array.from(a[3]) as M); s.base = s.m; break;
            case 'endAnnotation': restore(); break;
            case 'beginMarkedContent': marks.push(true); break; case 'beginMarkedContentProps': marks.push(a[0] !== 'OC' || visible(a[1])); break; case 'endMarkedContent': marks.pop(); break;
            case 'beginText': tm = [1, 0, 0, 1, 0, 0]; x = y = lx = ly = 0; break;
            case 'setCharSpacing': s.tc = a[0]; break; case 'setWordSpacing': s.tw = a[0]; break; case 'setHScale': s.th = a[0] / 100; break; case 'setLeading': s.lead = -a[0]; break; case 'setTextRise': s.rise = a[0]; break; case 'setTextRenderingMode': s.mode = a[0]; break;
            case 'setFont': s.font = get(a[0]); s.size = a[1]; break;
            case 'setTextMatrix': { const t = a.length >= 6 ? a : a[0]; tm = [t[0], t[1], t[2], t[3], t[4], t[5]]; x = y = lx = ly = 0; break; }
            case 'setLeadingMoveText': s.lead = a[1]; x = lx += a[0]; y = ly += a[1]; break; case 'moveText': x = lx += a[0]; y = ly += a[1]; break; case 'nextLine': x = lx; y = ly += s.lead; break;
            case 'showText': show(i, a[0]); break; case 'showSpacedText': show(i, a[0]); break; case 'nextLineShowText': x = lx; y = ly += s.lead; show(i, a[0]); break; case 'nextLineSetSpacingShowText': s.tw = a[0]; s.tc = a[1]; x = lx; y = ly += s.lead; show(i, a[2]); break;
        }
    }
    return out;
};
