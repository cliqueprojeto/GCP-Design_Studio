/**
 * Fontes que vêm dentro de um PDF. Cada página traz só as letras que usa: aqui os pedaços viram um arquivo TTF único,
 * com os acentos no lugar certo, para o texto continuar editável e igual ao original.
 */
import type { Font } from 'fontkit';

const UPM = 2048;
/** Marca no arquivo: a fonte tem só parte das letras. */
const PARTIAL = 'GCP parcial';
interface Dot { x: number; y: number; on: boolean }
export interface Letter { /** Avanço em milésimos do tamanho. */ width: number; outline: Dot[][] }
export type Letters = Map<number, Letter>;

const near = (a: Dot, b: Dot) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
/** Desenho da letra → contornos só com curvas quadráticas, as do formato TrueType. */
export const outlineOf = (commands: { command: string; args: number[] }[], k: number): Dot[][] => {
    const out: Dot[][] = []; let now: Dot[] = [], at: Dot = { x: 0, y: 0, on: true };
    const dot = (x: number, y: number, on = true): Dot => ({ x: x * k, y: y * k, on }), close = () => { while (now.length > 1 && now[now.length - 1].on && near(now[0], now[now.length - 1])) now.pop(); if (now.length > 2) out.push(now); now = []; };
    for (const { command, args: a } of commands) {
        if (command === 'moveTo') { close(); at = dot(a[0], a[1]); now = [at]; }
        else if (command === 'lineTo') { const to = dot(a[0], a[1]); if (!near(to, at)) now.push(to); at = to; }
        else if (command === 'quadraticCurveTo') { at = dot(a[2], a[3]); now.push(dot(a[0], a[1], false), at); }
        else if (command === 'bezierCurveTo') {
            const [p0, c1, c2, p3] = [at, dot(a[0], a[1]), dot(a[2], a[3]), dot(a[4], a[5])], point = (t: number) => { const u = 1 - t, f = (key: 'x' | 'y') => u * u * u * p0[key] + 3 * u * u * t * c1[key] + 3 * u * t * t * c2[key] + t * t * t * p3[key]; return { x: f('x'), y: f('y') }; }, slope = (t: number) => { const u = 1 - t, f = (key: 'x' | 'y') => 3 * u * u * (c1[key] - p0[key]) + 6 * u * t * (c2[key] - c1[key]) + 3 * t * t * (p3[key] - c2[key]); return { x: f('x'), y: f('y') }; }, STEPS = 3;
            for (let i = 0; i < STEPS; i++) { const t0 = i / STEPS, t1 = (i + 1) / STEPS, h = (t1 - t0) / 4, a0 = point(t0), a1 = point(t1), d0 = slope(t0), d1 = slope(t1); now.push({ x: (a0.x + a1.x) / 2 + (d0.x - d1.x) * h, y: (a0.y + a1.y) / 2 + (d0.y - d1.y) * h, on: false }, { ...a1, on: true }); }
            at = { ...p3, on: true };
        } else if (command === 'closePath') { const first = now[0]; close(); if (first) { at = first; now = [first]; } }
    }
    close(); return out;
};
/** Lê as letras pedidas de um arquivo de fonte. `codes`: letra do texto → código dela dentro do arquivo. */
export const readLetters = async (data: Uint8Array, codes: Map<number, { code: number; width?: number }>, into: Letters): Promise<void> => {
    const { create } = await import('fontkit'), font = create(data.slice() as never) as Font, k = UPM / font.unitsPerEm;
    codes.forEach(({ code, width }, char) => {
        if (into.has(char)) return;
        try { const glyph = font.glyphForCodePoint(code); if (!glyph.id) return; into.set(char, { width: width ?? (glyph.advanceWidth / font.unitsPerEm) * 1000, outline: outlineOf(glyph.path.commands as { command: string; args: number[] }[], k) }); } catch { /* letra ilegível: usa a reserva */ }
    });
};
/** Se o arquivo tem todas as letras pedidas, com as larguras do original (milésimos do tamanho). Sem larguras, só a presença conta. */
export const fontFits = async (data: Uint8Array, wanted: Map<number, number | undefined>): Promise<boolean> => {
    const { create } = await import('fontkit'), font = create(data.slice() as never) as Font; let off = 0, seen = 0;
    for (const [char, width] of wanted) { if (char < 33 || char === 160) continue; if (!font.hasGlyphForCodePoint(char)) return false; if (width) { off += Math.abs((font.glyphForCodePoint(char).advanceWidth / font.unitsPerEm) * 1000 - width); seen++; } }
    return !seen || off / seen < 14;
};

class Bytes {
    list: number[] = [];
    u8(v: number) { this.list.push(v & 255); return this; }
    u16(...values: number[]) { values.forEach(v => this.list.push((v >> 8) & 255, v & 255)); return this; }
    u32(...values: number[]) { values.forEach(v => this.list.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255)); return this; }
    add(other: number[]) { for (const v of other) this.list.push(v); return this; }
}
/** Monta o arquivo TTF. A linha de base fica onde o editor a desenha, para o texto não pular ao ser editado. */
export const buildFont = (family: string, source: Letters): Uint8Array<ArrayBuffer> => {
    const letters = [...source].filter(([char]) => char > 31 && char < 0x110000).sort((a, b) => a[0] - b[0]), space = source.get(32)?.width ?? 260; if (!source.has(32)) { letters.push([32, { width: space, outline: [] }], [160, { width: space, outline: [] }]); letters.sort((a, b) => a[0] - b[0]); }
    const r = Math.round, glyf = new Bytes(), loca: number[] = [0], hmtx = new Bytes(), all: Letter[] = [{ width: 500, outline: [] }, ...letters.map(([, letter]) => letter)], box = [0, 0, 0, 0]; let points = 0, contours = 0, widest = 0;
    all.forEach(({ width, outline }) => {
        const dots = outline.flat(), advance = Math.max(0, r((width / 1000) * UPM)), xs = dots.map(p => r(p.x)), ys = dots.map(p => r(p.y)), low = (v: number[]) => v.reduce((a, b) => Math.min(a, b), Infinity), high = (v: number[]) => v.reduce((a, b) => Math.max(a, b), -Infinity), bounds = dots.length ? [low(xs), low(ys), high(xs), high(ys)] : [0, 0, 0, 0];
        hmtx.u16(advance, bounds[0]); widest = Math.max(widest, advance);
        if (dots.length) {
            bounds.forEach((v, i) => { box[i] = i < 2 ? Math.min(box[i], v) : Math.max(box[i], v); }); points = Math.max(points, dots.length); contours = Math.max(contours, outline.length);
            glyf.u16(outline.length, ...bounds); let end = -1; outline.forEach(c => glyf.u16((end += c.length))); glyf.u16(0); dots.forEach(p => glyf.u8(p.on ? 1 : 0));
            [xs, ys].forEach(axis => { let last = 0; axis.forEach(v => { glyf.u16(v - last); last = v; }); }); while (glyf.list.length % 4) glyf.u8(0);
        }
        loca.push(glyf.list.length);
    });
    // Mapa de letras: trechos seguidos de códigos.
    const groups: [number, number, number][] = []; letters.forEach(([char], i) => { const last = groups[groups.length - 1]; if (last && last[1] === char - 1) last[1] = char; else groups.push([char, char, i + 1]); });
    const small = groups.filter(g => g[1] < 0xffff), n = small.length + 1, step = 2 ** Math.floor(Math.log2(n)), four = new Bytes().u16(4, 16 + n * 8, 0, n * 2, step * 2, Math.log2(step), (n - step) * 2, ...small.map(g => g[1]), 0xffff, 0, ...small.map(g => g[0]), 0xffff, ...small.map(g => g[2] - g[0]), 1, ...Array(n).fill(0));
    const cmap = new Bytes().u16(0, 2, 3, 1).u32(20).u16(3, 10).u32(20 + four.list.length).add(four.list).u16(12, 0).u32(16 + groups.length * 12, 0, groups.length, ...groups.flat());
    const ascent = r(UPM * 0.95), descent = r(UPM * 0.25), ps = family.replace(/[^A-Za-z0-9-]/g, '') || 'Fonte', names = ([[1, family], [2, 'Regular'], [3, `${ps};${PARTIAL}`], [4, family], [5, `Version 1.0;${PARTIAL}`], [6, ps]] as const).map(([id, text]) => [id, Array.from(text, c => [(c.charCodeAt(0) >> 8) & 255, c.charCodeAt(0) & 255]).flat()] as const), name = new Bytes().u16(0, names.length, 6 + names.length * 12); let at = 0; names.forEach(([id, text]) => { name.u16(3, 1, 0x409, id, text.length, at); at += text.length; }); names.forEach(([, text]) => name.add(text));
    const first = Math.min(0xffff, letters[0][0]), last = Math.min(0xffff, letters[letters.length - 1][0]), tables: Record<string, number[]> = {
        'OS/2': new Bytes().u16(4, r(UPM * 0.5), 400, 5, 0, 1331, 1433, 0, 286, 1331, 1433, 0, 983, 102, 530, 0).add(Array(10).fill(0)).u32(1, 0, 0, 0).add([71, 67, 80, 32]).u16(64, first, last, ascent, -descent, 0, ascent, descent).u32(1, 0).u16(1024, 1434, 0, 32, 2).list,
        cmap: cmap.list, glyf: glyf.list.length ? glyf.list : [0, 0, 0, 0],
        head: new Bytes().u32(0x00010000, 0x00010000, 0, 0x5f0f3cf5).u16(3, UPM).u32(0, 0, 0, 0).u16(...box, 0, 8, 2, 1, 0).list,
        hhea: new Bytes().u32(0x00010000).u16(ascent, -descent, 0, widest, 0, 0, widest, 1, 0, 0, 0, 0, 0, 0, 0, all.length).list,
        hmtx: hmtx.list, loca: new Bytes().u32(...loca).list, maxp: new Bytes().u32(0x00010000).u16(all.length, points, contours, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0).list,
        name: name.list, post: new Bytes().u32(0x00030000, 0).u16(-205, 102).u32(0, 0, 0, 0, 0).list,
    };
    const tags = Object.keys(tables).sort(), count = tags.length, power = 2 ** Math.floor(Math.log2(count)), sum = (list: number[]) => { let total = 0; for (let i = 0; i < list.length; i += 4) total = (total + (((list[i] || 0) << 24) | ((list[i + 1] || 0) << 16) | ((list[i + 2] || 0) << 8) | (list[i + 3] || 0))) >>> 0; return total; };
    const head = new Bytes().u32(0x00010000).u16(count, power * 16, Math.log2(power), (count - power) * 16); let offset = 12 + count * 16, headAt = 0;
    tags.forEach(tag => { const body = tables[tag]; if (tag === 'head') headAt = offset; head.add(Array.from(tag, c => c.charCodeAt(0))).u32(sum(body), offset, body.length); offset += Math.ceil(body.length / 4) * 4; });
    const file = new Uint8Array(offset); file.set(head.list, 0); let place = 12 + count * 16; tags.forEach(tag => { file.set(tables[tag], place); place += Math.ceil(tables[tag].length / 4) * 4; });
    new DataView(file.buffer).setUint32(headAt + 8, (0xb1b0afba - sum(Array.from(file))) >>> 0); return file;
};
