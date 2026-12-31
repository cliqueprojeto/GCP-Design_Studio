/** Composições de página. Cada uma se arruma para o formato deitado, em pé, quadrado ou em faixa. */
import { mix } from '../palette';
import type { NodeChart, NodeTable, SceneId } from '../types';
import type { ArtIcon } from './icons';
import { cells, halves, inset, type Box, type Draw, type Page } from './kit';

type Words = { kicker?: string; title: string; text?: string };
const DARK = '#0b0d16';
/** Chamada curta e título. Devolve o espaço que sobra embaixo. */
const head = (p: Page, { kicker, title, text }: Words, b = p.inner, size = 46): Box => {
    let y = b.y; const { u } = p;
    if (kicker) { p.line(b.x, y + 9 * u, 34 * u); y += p.text(kicker, { x: b.x + 48 * u, y, w: b.w - 48 * u, h: 26 * u }, 15, { bold: true, role: 'accent', letter: 0.06 }) + 12 * u; }
    y += p.text(title, { x: b.x, y, w: b.w, h: p.tall ? b.h * 0.2 : 116 * u }, size, { head: true }) + 14 * u;
    if (text) y += p.text(text, { x: b.x, y, w: Math.min(b.w, 820 * u), h: 70 * u }, 19) + 10 * u;
    y += 16 * u; return { x: b.x, y, w: b.w, h: b.y + b.h - y };
};
const foot = (p: Page, text: string, role: 'muted' | 'ink' = 'muted') => p.text(text, { x: p.m, y: p.h - p.m * 0.62, w: p.w - p.m * 2, h: 20 * p.u }, 12, { role });
/** Bloco de título com chamada, subtítulo e rodapé, usado nas capas. */
const stack = (p: Page, b: Box, w: Words, size: number, ink: string, tint: string, align: 'left' | 'center' = 'left') => {
    const { u } = p, soft = mix(ink, p.back, 0.22), kick = w.kicker ? 40 * u : 0, sub = w.text ? Math.min(b.h * 0.3, 96 * u) : 0, room = b.h - kick - sub;
    const start = p.nodes.length; let y = b.y;
    if (w.kicker) { p.text(w.kicker, { x: b.x, y, w: b.w, h: 30 * u }, 17, { bold: true, color: tint, letter: 0.08, align }); y += kick; }
    y += p.text(w.title, { x: b.x, y, w: b.w, h: room }, size, { head: true, color: ink, align, anim: 'slide-up' }) + 18 * u;
    if (w.text) y += p.text(w.text, { x: b.x, y, w: b.w, h: sub }, 21, { color: soft, align });
    const spare = (b.h - (y - b.y)) / 2; if (spare > 0) p.nodes.slice(start).forEach(n => { n.y += spare; });
};

// ---------------------------------------------------------------- capas
export const coverSplit = (w: Words, scene: SceneId, o: { mask?: string; foot?: string; flip?: boolean } = {}): Draw => p => {
    const [a, b] = halves(p, { x: 0, y: 0, w: p.w, h: p.h }, p.tall ? 0.52 : 0.52), art = o.flip || p.tall ? a : b, words = o.flip || p.tall ? b : a, M = p.m;
    if (o.mask) { const side = Math.min(art.w - M * 1.2, art.h - M * 1.2), box = { x: art.x + (art.w - side * 0.86) / 2, y: art.y + (art.h - side) / 2 + (p.tall ? M * 0.3 : 0), w: side * 0.86, h: side }; p.box({ x: art.x + art.w * 0.2, y: art.y, w: art.w * 0.8, h: art.h }, 'soft'); p.photo(box, scene, { mask: o.mask }); p.dot(box.x + box.w * 0.06, box.y + box.h * 0.9, side * 0.12, 'accent2'); p.lib('ring', { x: box.x + box.w * 0.84, y: box.y - side * 0.03, w: side * 0.2, h: side * 0.2 }, 'accent'); }
    else { p.photo(art, scene); p.box(p.tall ? { x: 0, y: art.h - 10 * p.u, w: p.w, h: 10 * p.u } : { x: art.x + (o.flip ? art.w - 10 * p.u : 0), y: 0, w: 10 * p.u, h: p.h }, 'accent'); }
    stack(p, inset(words, M, M * 0.9), w, 72, p.s.ink, p.s.accent); if (o.foot) foot(p, o.foot);
};
export const coverFull = (w: Words, scene: SceneId, o: { foot?: string } = {}): Draw => p => {
    p.bg(DARK).photo({ x: 0, y: 0, w: p.w, h: p.h }, scene, {}).box({ x: 0, y: 0, w: p.w, h: p.h }, DARK, { alpha: 0.5 });
    const b = p.inner, area = p.tall ? { ...b, y: b.y + b.h * 0.42, h: b.h * 0.5 } : { ...b, w: b.w * 0.76, y: b.y + b.h * 0.2, h: b.h * 0.72 };
    p.box({ x: b.x, y: b.y, w: 76 * p.u, h: 8 * p.u }, 'accent'); stack(p, area, w, 88, '#ffffff', mix(p.s.accent2, '#ffffff', 0.45)); if (o.foot) p.text(o.foot, { x: b.x, y: p.h - p.m * 0.8, w: b.w, h: 24 * p.u }, 14, { color: '#d9dce8' });
};
export const coverType = (w: Words, o: { word?: string; foot?: string } = {}): Draw => p => {
    p.bg('accent'); const on = p.on(p.s.accent), b = p.inner, r = Math.min(p.w, p.h);
    p.dot(p.w - r * 0.12, r * 0.1, r * 0.42, 'accent2', { alpha: 0.9 }); p.lib('half', { x: p.w - r * 0.78, y: p.h - r * 0.3, w: r * 0.6, h: r * 0.3 }, mix(p.s.accent, on, 0.16)); p.lib('quarter', { x: p.w - r * 0.18, y: p.h - r * 0.18, w: r * 0.18, h: r * 0.18 }, on);
    stack(p, { ...b, w: b.w * (p.tall ? 1 : 0.74), y: b.y + b.h * 0.12, h: b.h * 0.74 }, w, 96, on, on);
    if (o.foot) p.text(o.foot, { x: b.x, y: p.h - p.m * 0.85, w: b.w * 0.6, h: 24 * p.u }, 14, { color: on, bold: true });
};
export const coverMosaic = (w: Words, scenes: SceneId[], o: { foot?: string } = {}): Draw => p => {
    const [a, b] = halves(p, { x: 0, y: 0, w: p.w, h: p.h }, 0.5), art = p.tall ? a : b, words = p.tall ? b : a;
    p.mosaic(inset(art, p.m * 0.4), scenes, { d: 'r', s: [1.15, 1], k: [{ d: 'c', s: [1.5, 1], k: [0, 1] }, { d: 'c', s: [1, 1.7], k: [2, 3] }] }, { gap: 12, radius: 18 }); stack(p, inset(words, p.m, p.m * 0.9), w, 66, p.s.ink, p.s.accent); if (o.foot) foot(p, o.foot);
};

// ---------------------------------------------------------------- miolo
export const statement = (text: string, by = '', scene?: SceneId): Draw => p => {
    p.bg('accent'); const on = p.on(p.s.accent), b = p.inner, r = Math.min(p.w, p.h);
    if (scene) p.photo(p.tall ? { x: b.x, y: b.y, w: b.w, h: b.h * 0.36 } : { x: p.w - b.h * 0.72 - p.m, y: b.y, w: b.h * 0.72, h: b.h }, scene, { mask: 'arch' }); else p.lib('ring', { x: p.w - r * 0.4, y: -r * 0.2, w: r * 0.6, h: r * 0.6 }, 'accent2');
    const area = scene ? (p.tall ? { ...b, y: b.y + b.h * 0.42, h: b.h * 0.58 } : { ...b, w: b.w - b.h * 0.72 - p.m * 0.8 }) : { ...b, w: b.w * (p.tall ? 1 : 0.84), y: b.y + b.h * (p.tall ? 0.2 : 0.1), h: b.h * (p.tall ? 0.7 : 0.8) };
    p.text(text, { ...area, h: area.h - (by ? 60 * p.u : 0) }, 58, { head: true, color: on, valign: 'middle', lh: 1.14, anim: 'fade' }); if (by) p.text(by, { ...area, y: area.y + area.h - 44 * p.u, h: 36 * p.u }, 18, { color: on });
};
export const split = (w: Words, scene: SceneId, points: [ArtIcon, string, string][], o: { flip?: boolean; mask?: string; frame?: 'polaroid' | 'offset' | 'corners' | 'laptop' | 'phone' } = {}): Draw => p => {
    const [a, b] = halves(p, { x: 0, y: 0, w: p.w, h: p.h }, p.tall ? 0.4 : o.flip ? 0.44 : 0.56), art = p.tall || o.flip ? a : b, words = p.tall || o.flip ? b : a;
    const spot = inset(art, p.m * 0.75), flat = o.frame === 'laptop' ? Math.min(spot.h, spot.w * 0.62) : spot.h; if (o.mask || o.frame) p.photo({ ...spot, y: spot.y + (spot.h - flat) / 2, h: flat }, scene, { mask: o.mask, frame: o.frame, frameColor: o.frame === 'polaroid' ? '#ffffff' : o.frame === 'laptop' ? '#20232b' : p.s.accent2 }); else p.photo(art, scene);
    const rest = head(p, w, inset(words, p.m * 0.85, p.m * 0.85), 42), rowH = Math.min(rest.h / Math.max(1, points.length), 150 * p.u), s = 54 * p.u;
    points.forEach(([icon, title, text], i) => { const y = rest.y + i * rowH; p.box({ x: rest.x, y, w: s, h: s }, 'soft', { corner: 'rounded' }).icon(icon, rest.x + s * 0.22, y + s * 0.22, s * 0.56); const x = rest.x + s + 16 * p.u, tw = rest.w - s - 16 * p.u, used = p.text(title, { x, y: y + 1 * p.u, w: tw, h: 34 * p.u }, 22, { bold: true, role: 'ink' }); p.text(text, { x, y: y + used + 3 * p.u, w: tw, h: Math.max(20 * p.u, rowH - used - 14 * p.u) }, 18); });
};
export const stats = (w: Words, items: [string, string][], o: { dark?: boolean } = {}): Draw => p => {
    const rest = head(p, w), n = items.length, cols = p.tall ? (n > 3 ? 2 : 1) : Math.min(n, 4), rows = Math.ceil(n / cols), gap = 18 * p.u;
    cells({ ...rest, h: Math.min(rest.h, (p.tall ? 260 : 400) * p.u * rows) }, cols, rows, gap).slice(0, n).forEach((b, i) => {
        const main = i === 0 || o.dark, fill = main ? p.s.accent : p.s.soft, ink = main ? p.on(p.s.accent) : p.s.ink; p.box(b, main ? 'accent' : 'soft', { corner: 'rounded' }); if (main) p.lib('quarter', { x: b.x + b.w - 64 * p.u, y: b.y + b.h - 64 * p.u, w: 64 * p.u, h: 64 * p.u }, mix(fill, ink, 0.18));
        const c = inset(b, 24 * p.u), big = c.h * 0.52; p.text(items[i][0].replace(/ /g, '\u00a0'), { ...c, h: big }, 92, { head: true, color: ink, valign: 'bottom', anim: 'pop' }); p.text(items[i][1], { ...c, y: c.y + big + 10 * p.u, h: c.h - big - 10 * p.u }, 18, { color: ink });
    });
};
/** Ilustrações que se alternam nos cartões. */
const CYCLE: SceneId[] = ['geo', 'arcos', 'atelie', 'serra', 'folhas', 'ondas'];
export const pillars = (w: Words, items: [ArtIcon, string, string][]): Draw => p => {
    const rest = head(p, w), n = items.length, cols = p.tall ? (n > 3 ? 2 : 1) : n > 4 ? 3 : n, rows = Math.ceil(n / cols), gap = 18 * p.u, row = p.tall && cols === 1;
    if (!p.tall && rows === 1) { cells(rest, cols, 1, gap).forEach((b, i) => { const art = b.h * 0.42, r = 34 * p.u, [icon, title, text] = items[i], tone = i % 2 ? 'accent2' : 'accent'; p.box(b, 'soft', { corner: 'rounded' }).photo({ x: b.x, y: b.y, w: b.w, h: art }, CYCLE[(i + n) % 6], { radius: 16 }).dot(b.x + 24 * p.u + r, b.y + art, r, tone).icon(icon, b.x + 24 * p.u + r * 0.48, b.y + art - r * 0.52, r * 1.04, p.on(p.s[tone])); const x = b.x + 24 * p.u, tw = b.w - 44 * p.u, y = b.y + art + r + 14 * p.u, used = p.text(title, { x, y, w: tw, h: 64 * p.u }, 27, { head: true }); p.text(text, { x, y: y + used + 8 * p.u, w: tw, h: b.y + b.h - y - used - 22 * p.u }, 18); }); return; }
    cells(rest, cols, rows, gap).slice(0, n).forEach((b, i) => {
        p.box(b, 'soft', { corner: 'rounded' }).box({ x: b.x, y: b.y, w: row ? 7 * p.u : b.w, h: row ? b.h : 7 * p.u }, i % 2 ? 'accent2' : 'accent'); const [icon, title, text] = items[i], s = Math.min(48 * p.u, b.h * 0.28), c = inset(b, 24 * p.u, 26 * p.u), low = b.h < 190 * p.u && !row;
        p.icon(icon, c.x, c.y, s, 'accent'); const x = row || low ? c.x + s + 20 * p.u : c.x, y = row || low ? c.y : c.y + s + 18 * p.u, tw = c.x + c.w - x, used = p.text(title, { x, y, w: tw, h: 60 * p.u }, 23, { head: true }); p.text(text, { x, y: y + used + 8 * p.u, w: tw, h: c.y + c.h - y - used - 8 * p.u }, 17);
    });
};
export const timeline = (w: Words, items: [string, string, string][]): Draw => p => {
    const rest = head(p, w), n = items.length, u = p.u;
    if (p.tall) { const step = rest.h / n, x = rest.x + 18 * u; p.box({ x: x - 2 * u, y: rest.y + 16 * u, w: 4 * u, h: rest.h - step + 4 * u }, 'soft'); items.forEach(([when, title, text], i) => { const y = rest.y + i * step; p.dot(x, y + 18 * u, 15 * u, i % 2 ? 'accent2' : 'accent'); const tx = x + 40 * u, tw = rest.x + rest.w - tx; let ty = y + p.text(when, { x: tx, y, w: tw, h: 24 * u }, 15, { bold: true, role: 'accent' }) + 2 * u; ty += p.text(title, { x: tx, y: ty, w: tw, h: 34 * u }, 23, { head: true }) + 4 * u; p.text(text, { x: tx, y: ty, w: tw, h: y + step - ty - 10 * u }, 16); }); return; }
    const gap = 22 * u, y = rest.y + 26 * u, strip = p.h * 0.24; rest.h = p.h - strip - rest.y - 18 * u; p.photo({ x: 0, y: p.h - strip, w: p.w, h: strip }, CYCLE[n + 1] || 'geo'); p.box({ x: 0, y: y - 3 * u, w: p.w, h: 6 * u }, 'soft'); cells(rest, n, 1, gap).forEach((b, i) => { const [when, title, text] = items[i], r = 25 * u; p.dot(b.x + r, y, r, i % 2 ? 'accent2' : 'accent').text(String(i + 1), { x: b.x, y: y - r, w: r * 2, h: r * 2 }, 21, { color: p.on(i % 2 ? p.s.accent2 : p.s.accent), bold: true, align: 'center', valign: 'middle' }); let ty = y + r + 20 * u; ty += p.text(when, { x: b.x, y: ty, w: b.w, h: 24 * u }, 15, { bold: true, role: 'accent' }) + 6 * u; ty += p.text(title, { x: b.x, y: ty, w: b.w, h: 66 * u }, 27, { head: true }) + 8 * u; p.text(text, { x: b.x, y: ty, w: b.w, h: Math.max(20 * u, rest.y + rest.h - ty) }, 16); });
};
export const chartPage = (w: Words, chart: NodeChart, notes: [string, string][]): Draw => p => {
    const rest = head(p, w), [a, b] = halves(p, rest, p.tall ? 0.58 : 0.62, 34 * p.u); p.box(a, 'soft', { corner: 'rounded' }).chart(inset(a, 24 * p.u), chart); const step = b.h / notes.length;
    notes.forEach(([value, text], i) => { const y = b.y + i * step; p.box({ x: b.x, y, w: 5 * p.u, h: step - 18 * p.u }, i % 2 ? 'accent2' : 'accent'); const x = b.x + 22 * p.u, tw = b.w - 22 * p.u, used = p.text(value, { x, y, w: tw, h: Math.min(step * 0.5, 66 * p.u) }, 48, { head: true }); p.text(text, { x, y: y + used + 5 * p.u, w: tw, h: step - used - 24 * p.u }, 18); });
};
export const tablePage = (w: Words, table: NodeTable, note = ''): Draw => p => { const rest = head(p, w), rows = table.rows.length + 1 + (table.footer ? 1 : 0), room = rest.h - (note ? 54 * p.u : 0), h = Math.min(room, rows * 62 * p.u); p.table({ ...rest, h }, table); if (note) p.text(note, { ...rest, y: rest.y + h + 16 * p.u, h: 40 * p.u }, 14); };
export const team = (w: Words, people: [string, string, string][]): Draw => p => {
    const rest = head(p, w), n = people.length, cols = p.tall ? 2 : n, rows = Math.ceil(n / cols), gap = 24 * p.u;
    cells(rest, cols, rows, gap).slice(0, n).forEach((b, i) => { const side = Math.min(b.w, b.h * 0.56), [name, job, bio] = people[i]; p.photo({ x: b.x, y: b.y, w: Math.min(b.w, side * 1.15), h: side }, 'retrato', { mask: i % 2 ? 'arch' : 'squircle' }); let y = b.y + side + 14 * p.u; y += p.text(name, { x: b.x, y, w: b.w, h: 34 * p.u }, 22, { head: true }) + 3 * p.u; y += p.text(job, { x: b.x, y, w: b.w, h: 24 * p.u }, 15, { bold: true, role: 'accent' }) + 5 * p.u; p.text(bio, { x: b.x, y, w: b.w, h: Math.max(18 * p.u, b.y + b.h - y) }, 15); });
};
export const gallery = (w: Words, scenes: SceneId[], caption = ''): Draw => p => { const rest = head(p, w), h = rest.h - (caption ? 34 * p.u : 0); p.mosaic({ ...rest, h }, scenes.slice(0, 5), p.tall ? { d: 'c', s: [1.5, 1, 1], k: [0, { d: 'r', s: [1, 1.5], k: [1, 2] }, { d: 'r', s: [1.5, 1], k: [3, 4] }] } : { d: 'r', s: [1.6, 1, 1.2], k: [0, { d: 'c', s: [1, 1.3], k: [1, 2] }, { d: 'c', s: [1.4, 1], k: [3, 4] }] }, { gap: 12, radius: 14 }); if (caption) p.text(caption, { ...rest, y: rest.y + h + 10 * p.u, h: 24 * p.u }, 14); };
export const fullPhoto = (w: Words, scene: SceneId): Draw => p => { p.bg(DARK).photo({ x: 0, y: 0, w: p.w, h: p.h }, scene); const bw = p.tall ? p.w - p.m * 1.4 : p.w * 0.44, bh = p.h * (p.tall ? 0.3 : 0.46), b = { x: p.m * 0.7, y: p.h - bh - p.m * 0.7, w: bw, h: bh }; p.box(b, 'bg', { corner: 'rounded', shadow: 18 }); const saved = p.ground; p.bg('bg'); stack(p, inset(b, 30 * p.u, 24 * p.u), w, 38, p.s.ink, p.s.accent); p.ground = saved; };
export const quote = (text: string, name: string, job: string): Draw => p => { const b = p.inner, r = Math.min(p.w, p.h) * (p.tall ? 0.17 : 0.2); p.box({ x: 0, y: 0, w: p.tall ? p.w : p.w * 0.3, h: p.tall ? p.h * 0.28 : p.h }, 'accent'); const cx = p.tall ? p.w / 2 : p.w * 0.3, cy = p.tall ? p.h * 0.28 : p.h / 2; p.photo({ x: cx - r, y: cy - r, w: r * 2, h: r * 2 }, 'retrato', { mask: 'ellipse', border: 8 * p.u, borderColor: p.s.bg }); const area = p.tall ? { ...b, y: cy + r + 24 * p.u, h: p.h - p.m - cy - r - 24 * p.u } : { x: cx + r + p.m * 0.7, y: b.y, w: p.w - p.m - cx - r - p.m * 0.7, h: b.h }; p.icon('Quote', area.x, area.y, 58 * p.u, 'accent2'); p.text(text, { ...area, y: area.y + 72 * p.u, h: area.h - 160 * p.u }, 38, { head: true, lh: 1.2, valign: 'middle' }); p.text(name, { ...area, y: area.y + area.h - 70 * p.u, h: 30 * p.u }, 20, { bold: true, role: 'ink' }); p.text(job, { ...area, y: area.y + area.h - 38 * p.u, h: 26 * p.u }, 16); };
export const tiers = (w: Words, items: [string, string, string[]][]): Draw => p => {
    const rest = head(p, w), n = items.length, gap = 18 * p.u;
    (p.tall ? cells(rest, 1, n, gap) : cells(rest, n, 1, gap)).forEach((full, i) => {
        const rise = p.tall ? 0 : Math.min(rest.h * 0.07, 26 * p.u) * i, b = { ...full, y: full.y + rise, h: full.h - rise }, first = i === 0, ink = first ? p.on(p.s.accent) : p.s.ink, [name, value, list] = items[i]; p.box(b, first ? 'accent' : 'soft', { corner: 'rounded', shadow: first ? 14 : undefined }); const c = inset(b, 24 * p.u, 22 * p.u);
        if (p.tall) { p.text(name, { ...c, w: c.w * 0.4, h: 44 * p.u }, 30, { head: true, color: ink }); p.text(value.replace(/ /g, '\u00a0'), { ...c, y: c.y + 46 * p.u, w: c.w * 0.4, h: c.h - 46 * p.u }, 46, { head: true, color: ink }); p.text(list.join('\n'), { ...c, x: c.x + c.w * 0.44, w: c.w * 0.56 }, 22, { color: ink, list: 'check' }); return; }
        let y = c.y; y += p.text(name, { ...c, h: 34 * p.u }, 22, { head: true, color: ink }) + 6 * p.u; y += p.text(value.replace(/ /g, '\u00a0'), { ...c, y, h: 64 * p.u }, 46, { head: true, color: ink }) + 14 * p.u; p.box({ x: c.x, y, w: c.w, h: 2 * p.u }, mix(ink, first ? p.s.accent : p.s.soft, 0.65)); y += 16 * p.u; p.text(list.join('\n'), { ...c, y, h: c.y + c.h - y }, 20, { color: ink, list: 'check', lh: 1.7 });
    });
};
export const agenda = (w: Words, items: string[], scene: SceneId): Draw => p => { const [a, b] = halves(p, { x: 0, y: 0, w: p.w, h: p.h }, p.tall ? 0.3 : 0.38); p.photo(a, scene).box(a, DARK, { alpha: 0.45 }); p.text(w.title, inset(a, p.m * 0.8), 56, { head: true, color: '#ffffff', valign: 'bottom' }); const c = inset(b, p.m * 0.9), step = Math.min(c.h / items.length, 96 * p.u), top = c.y + (c.h - step * items.length) / 2; items.forEach((item, i) => { const y = top + i * step; p.text(String(i + 1).padStart(2, '0'), { x: c.x, y, w: 70 * p.u, h: step - 12 * p.u }, 34, { head: true, role: 'accent', valign: 'middle' }); p.text(item, { x: c.x + 86 * p.u, y, w: c.w - 86 * p.u, h: step - 12 * p.u }, 23, { role: 'ink', valign: 'middle' }); if (i < items.length - 1) p.line(c.x, y + step - 6 * p.u, c.w, 'soft', 2); }); };
export const compare = (w: Words, left: [string, string[]], right: [string, string[]]): Draw => p => { const rest = head(p, w); halves(p, rest, 0.5, 22 * p.u).forEach((b, i) => { const [title, list] = i ? right : left, ink = i ? p.on(p.s.accent) : p.s.ink; p.box(b, i ? 'accent' : 'soft', { corner: 'rounded' }); const c = inset(b, 32 * p.u, 28 * p.u), used = p.text(title, { ...c, h: 60 * p.u }, 36, { head: true, color: ink }); p.text(list.join('\n'), { ...c, y: c.y + used + 18 * p.u, h: c.h - used - 18 * p.u }, 25, { color: ink, list: i ? 'check' : 'bullet', lh: 1.75 }); }); };
export const closing = (w: Words, lines: [ArtIcon, string][], scene: SceneId): Draw => p => { p.bg('accent'); const on = p.on(p.s.accent), [a, b] = halves(p, { x: 0, y: 0, w: p.w, h: p.h }, p.tall ? 0.56 : 0.58), c = inset(a, p.m); p.photo(b, scene).lib('ring', { x: p.tall ? p.w - p.m - 140 * p.u : b.x - 70 * p.u, y: p.tall ? b.y - 70 * p.u : p.h * 0.5 - 70 * p.u, w: 140 * p.u, h: 140 * p.u }, 'accent2'); const rowsH = lines.length * 42 * p.u; stack(p, { ...c, h: c.h - rowsH - 20 * p.u }, w, 64, on, on); lines.forEach(([icon, text], i) => { const y = c.y + c.h - rowsH + i * 42 * p.u; p.icon(icon, c.x, y, 26 * p.u, on); p.text(text, { x: c.x + 40 * p.u, y, w: c.w - 40 * p.u - (p.tall ? 0 : 60 * p.u), h: 30 * p.u }, 19, { color: on, valign: 'middle' }); }); };

// ---------------------------------------------------------------- documentos
const letterhead = (p: Page, title: string, tag: string) => { const b = p.inner, u = p.u; p.box({ x: 0, y: 0, w: p.w, h: 12 * u }, 'accent').lib('quarter', { x: p.w - 90 * u, y: p.h - 90 * u, w: 90 * u, h: 90 * u }, 'soft'); p.box({ x: b.x, y: b.y, w: 46 * u, h: 46 * u }, 'accent', { corner: 'rounded' }).icon('Layers', b.x + 11 * u, b.y + 11 * u, 24 * u, p.on(p.s.accent)); p.text('Nome da organização', { x: b.x + 60 * u, y: b.y, w: b.w * 0.5, h: 26 * u }, 17, { bold: true, role: 'ink' }); p.text('CNPJ 00.000.000/0001-00', { x: b.x + 60 * u, y: b.y + 25 * u, w: b.w * 0.5, h: 20 * u }, 12.5); p.text(tag, { x: b.x + b.w * 0.6, y: b.y, w: b.w * 0.4, h: 48 * u }, 13.5, { align: 'right', role: 'ink' }); let y = b.y + 80 * u; y += p.text(title, { x: b.x, y, w: b.w, h: 100 * u }, 40, { head: true }) + 16 * u; return { x: b.x, y, w: b.w, h: b.y + b.h - y }; };
export const docTable = (title: string, tag: string, facts: [string, string][], table: NodeTable, terms: string[], sign?: string): Draw => p => {
    const u = p.u, rest = letterhead(p, title, tag), cols = p.tall ? 2 : 4, rows = Math.ceil(facts.length / cols), fh = 54 * u; p.box({ ...rest, h: rows * fh + 20 * u }, 'soft', { corner: 'rounded' });
    cells({ x: rest.x + 18 * u, y: rest.y + 14 * u, w: rest.w - 36 * u, h: rows * fh }, cols, rows, 10 * u).slice(0, facts.length).forEach((c, i) => { p.text(facts[i][0], { ...c, h: 17 * u }, 12.5, { bold: true, role: 'accent' }); p.text(facts[i][1], { ...c, y: c.y + 17 * u, h: 26 * u }, 16, { role: 'ink' }); });
    const y = rest.y + rows * fh + 40 * u, signH = sign ? 80 * u : 0, termH = p.tall ? 118 * u : 74 * u, n = table.rows.length + 1 + (table.footer ? 1 : 0), room = rest.y + rest.h - y - signH - termH - 24 * u, h = Math.min(room, n * 46 * u); p.table({ x: rest.x, y, w: rest.w, h }, table, { fontSize: 15 * u });
    p.text('Condições', { x: rest.x, y: y + h + 20 * u, w: rest.w, h: 22 * u }, 15, { bold: true, role: 'accent' }); p.text(terms.join('\n'), { x: rest.x, y: y + h + 42 * u, w: rest.w, h: termH - 26 * u }, 14, { list: 'bullet', role: 'ink' });
    if (sign) { const sy = p.h - p.m - 34 * u; [0, 1].forEach(i => { const x = rest.x + i * rest.w * 0.54, sw = rest.w * 0.42; p.line(x, sy, sw, 'muted', 1.5).text(i ? 'De acordo do cliente' : sign, { x, y: sy + 8 * u, w: sw, h: 20 * u }, 12.5, { align: 'center' }); }); }
};
export const docText = (title: string, tag: string, parts: [string, string][], chart?: NodeChart): Draw => p => { const u = p.u, rest = letterhead(p, title, tag), top = chart ? rest.h * 0.34 : 0; if (chart) p.box({ ...rest, h: top - 20 * u }, 'soft', { corner: 'rounded' }).chart(inset({ ...rest, h: top - 20 * u }, 18 * u), chart); const cols = p.tall ? 1 : 2, rows = Math.ceil(parts.length / cols); cells({ ...rest, y: rest.y + top, h: rest.h - top }, cols, rows, 28 * u).slice(0, parts.length).forEach((c, i) => { const used = p.text(parts[i][0], { ...c, h: 40 * u }, 23, { head: true }); p.text(parts[i][1], { ...c, y: c.y + used + 8 * u, h: c.h - used - 8 * u }, 17, { role: 'ink', lh: 1.5 }); }); };
export const poster2 = (title: string, authors: string, parts: [string, string][], chart: NodeChart, scene: SceneId): Draw => p => {
    const u = p.u, h = p.h * (p.tall ? 0.17 : 0.24), M = p.m * 0.7; p.box({ x: 0, y: 0, w: p.w, h }, 'accent').photo({ x: p.w - h, y: 0, w: h, h }, scene); const on = p.on(p.s.accent); p.text(title, { x: M, y: h * 0.14, w: p.w - h - M * 2, h: h * 0.52 }, 44, { head: true, color: on, valign: 'middle' }); p.text(authors, { x: M, y: h * 0.7, w: p.w - h - M * 2, h: h * 0.2 }, 17, { color: on });
    const cols = p.tall ? 2 : 3, items: ([string, string] | 'chart')[] = [...parts.slice(0, 3), 'chart', ...parts.slice(3)], rows = Math.ceil(items.length / cols); cells({ x: M, y: h + M * 0.8, w: p.w - M * 2, h: p.h - h - M * 1.6 }, cols, rows, 22 * u).slice(0, items.length).forEach((c, i) => { const item = items[i]; p.box(c, 'soft', { corner: 'rounded' }); const q = inset(c, 20 * u); if (item === 'chart') { p.chart(q, chart); return; } p.box({ x: q.x, y: q.y, w: 30 * u, h: 30 * u }, i % 2 ? 'accent2' : 'accent', { shape: 'ellipse' }).text(String(i > 3 ? i : i + 1), { x: q.x, y: q.y, w: 30 * u, h: 30 * u }, 15, { bold: true, align: 'center', valign: 'middle', color: p.on(i % 2 ? p.s.accent2 : p.s.accent) }); p.text(item[0], { x: q.x + 42 * u, y: q.y, w: q.w - 42 * u, h: 32 * u }, 21, { head: true, valign: 'middle' }); p.text(item[1], { ...q, y: q.y + 44 * u, h: q.h - 44 * u }, 16, { role: 'ink' }); });
};
