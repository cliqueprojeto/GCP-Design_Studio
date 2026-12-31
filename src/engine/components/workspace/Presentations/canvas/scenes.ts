/** Ilustrações nas cores do estilo. Ocupam o lugar da foto até a pessoa escolher a dela. */
import { isDark, isHex, mix } from './palette';
import type { Rect } from './geometry';
import type { DeckStyle, PhotoScene, SceneId } from './types';

const f = (v: number) => String(Math.round(v * 10) / 10);
const noise = (i: number) => { const v = Math.sin(i * 91.7 + 4.3) * 43758.5453; return v - Math.floor(v); };
export const SCENES: { id: SceneId; label: string }[] = [
    { id: 'palco', label: 'Palco' }, { id: 'som', label: 'Som' }, { id: 'festa', label: 'Festa' }, { id: 'atelie', label: 'Ateliê' }, { id: 'arcos', label: 'Arcos' }, { id: 'geo', label: 'Geométrica' },
    { id: 'ondas', label: 'Ondas' }, { id: 'serra', label: 'Serra' }, { id: 'folhas', label: 'Folhas' }, { id: 'cidade', label: 'Cidade' }, { id: 'retrato', label: 'Retrato' },
    { id: 'fogos', label: 'Fogos de artifício' }, { id: 'livros', label: 'Livros' }, { id: 'cinema', label: 'Cinema' },
];
export const sceneOf = (id: SceneId, style: DeckStyle): PhotoScene => ({ id, colors: [style.bg, style.accent, style.accent2, style.soft] });

export const sceneArt = (b: Rect, scene: PhotoScene, scope: string): string => {
    const [bg, a, c, soft] = scene.colors.map(v => (isHex(v) ? v : '#4f46e5')), { w, h } = b, m = Math.min(w, h), dark = isDark(bg), deep = dark ? mix(bg, '#000000', 0.25) : mix(a, '#101425', 0.72), pale = dark ? mix(soft, '#ffffff', 0.12) : soft;
    const circle = (x: number, y: number, r: number, fill: string, more = '') => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}" ${more}/>`, rect = (x: number, y: number, rw: number, rh: number, fill: string, more = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(rw)}" height="${f(rh)}" fill="${fill}" ${more}/>`, path = (d: string, fill: string, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
    const fade = (id: string, from: string, to: string, x2 = 0, y2 = 1) => `<linearGradient id="${scope}${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`, use = (id: string) => `url(#${scope}${id})`;
    const wave = (y: number, swell: number, shift: number) => { const step = w / 4; let d = `M0 ${f(y)}`; for (let i = 0; i < 4; i++) { const s = (i + shift) % 2 ? 1 : -1; d += `Q${f(step * (i + 0.5))} ${f(y + swell * s)} ${f(step * (i + 1))} ${f(y)}`; } return `${d}V${f(h)}H0Z`; };
    let defs = '', art = '';
    switch (scene.id) {
        case 'palco': {
            defs = fade('a', mix(deep, a, 0.35), deep) + `<radialGradient id="${scope}b"><stop offset="0" stop-color="${mix(c, '#ffffff', 0.5)}" stop-opacity=".95"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>` + ['c', 'd', 'e'].map((id, i) => `<linearGradient id="${scope}${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix([a, c, a][i], '#ffffff', 0.35)}" stop-opacity=".75"/><stop offset="1" stop-color="${[a, c, a][i]}" stop-opacity=".04"/></linearGradient>`).join('');
            art = rect(0, 0, w, h, use('a')) + [[0.16, 0.42, 'c'], [0.5, 0.5, 'd'], [0.84, 0.58, 'e']].map(([x, to, id]) => path(`M${f(w * (x as number) - m * 0.02)} 0L${f(w * (x as number) + m * 0.02)} 0L${f(w * (to as number) + m * 0.3)} ${f(h * 0.8)}L${f(w * (to as number) - m * 0.3)} ${f(h * 0.8)}Z`, use(id as string))).join('')
                + `<ellipse cx="${f(w / 2)}" cy="${f(h * 0.8)}" rx="${f(w * 0.46)}" ry="${f(h * 0.13)}" fill="${use('b')}"/>`
                + Array.from({ length: 34 }, (_, i) => circle(noise(i) * w, noise(i + 40) * h * 0.62, m * (0.002 + noise(i + 80) * 0.006), '#ffffff', `opacity="${f(0.3 + noise(i + 9) * 0.6)}"`)).join('');
            const n = Math.max(7, Math.round((w / h) * 9)), s = w / n;
            art += [0, 1].map(row => Array.from({ length: n + 1 }, (_, i) => { const x = (i + row * 0.5) * s, y = h * (0.9 + row * 0.055) + noise(i + row * 30) * m * 0.03, r = s * 0.27, up = noise(i + row * 17) > 0.72; return `<g fill="${row ? mix(deep, '#000000', 0.62) : mix(deep, '#000000', 0.42)}">${circle(x, y, r, 'inherit').replace('fill="inherit" ', '')}<path d="M${f(x - s * 0.5)} ${f(h + 2)}C${f(x - s * 0.5)} ${f(y + r)} ${f(x - r)} ${f(y + r)} ${f(x)} ${f(y + r)}S${f(x + s * 0.5)} ${f(y + r)} ${f(x + s * 0.5)} ${f(h + 2)}Z"/>${up ? `<path d="M${f(x + s * 0.32)} ${f(h)}L${f(x + s * 0.42)} ${f(y - r * 2.1)}" stroke="${row ? mix(deep, '#000000', 0.62) : mix(deep, '#000000', 0.42)}" stroke-width="${f(s * 0.14)}" stroke-linecap="round"/>` : ''}</g>`; }).join('')).join('');
            break;
        }
        case 'som': {
            defs = fade('a', a, mix(a, c, 0.75), 1, 1); art = rect(0, 0, w, h, use('a')); const n = Math.max(9, Math.round(w / m * 15)), s = w / n;
            art += circle(w * 0.5, h * 0.5, m * 0.44, '#ffffff', 'opacity=".1"') + Array.from({ length: 4 }, (_, i) => circle(w / 2, h / 2, m * (0.4 - i * 0.075), 'none', `stroke="#ffffff" stroke-opacity=".25" stroke-width="${f(m * 0.004)}"`)).join('');
            art += Array.from({ length: n }, (_, i) => { const t = 1 - Math.abs(i / (n - 1) - 0.5) * 1.55, tall = h * Math.max(0.07, t * (0.3 + noise(i + 3) * 0.5)); return rect(i * s + s * 0.22, h / 2 - tall / 2, s * 0.56, tall, i % 3 === 1 ? mix(c, '#ffffff', 0.55) : '#ffffff', `rx="${f(s * 0.28)}" opacity="${i % 2 ? '.95' : '.78'}"`); }).join('');
            break;
        }
        case 'festa': {
            defs = fade('a', mix(a, deep, 0.15), mix(c, a, 0.25), 1, 1); art = rect(0, 0, w, h, use('a')); const tones = ['#ffffff', mix(c, '#ffffff', 0.45), mix(a, '#ffffff', 0.55), c, mix(a, '#000000', 0.2)];
            for (let row = 0; row < 3; row++) { const y = h * (0.07 + row * 0.15), dip = m * 0.11, n = Math.max(6, Math.round(w / m * 8)), at = (t: number) => y + dip * 4 * t * (1 - t); art += `<path d="M0 ${f(y)}Q${f(w / 2)} ${f(y + dip * 2)} ${f(w)} ${f(y)}" fill="none" stroke="#ffffff" stroke-opacity=".7" stroke-width="${f(m * 0.004)}"/>`; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = w * t, yy = at(t), s = w / n * 0.34; art += path(`M${f(x - s)} ${f(yy)}L${f(x + s)} ${f(yy)}L${f(x + s)} ${f(yy + s * 2.4)}L${f(x)} ${f(yy + s * 1.7)}L${f(x - s)} ${f(yy + s * 2.4)}Z`, tones[(i + row * 2) % 5]); } }
            art += Array.from({ length: 46 }, (_, i) => { const x = noise(i) * w, y = h * (0.5 + noise(i + 60) * 0.5), s = m * (0.008 + noise(i + 5) * 0.014); return i % 3 ? rect(x, y, s * 1.8, s * 0.8, tones[i % 5], `transform="rotate(${f(noise(i + 7) * 180)} ${f(x)} ${f(y)})"`) : circle(x, y, s * 0.6, tones[i % 5]); }).join('');
            break;
        }
        case 'atelie': {
            art = rect(0, 0, w, h, pale); const blot = (x: number, y: number, r: number, fill: string, k: number) => path(`M${Array.from({ length: 9 }, (_, i) => { const t = (i / 9) * Math.PI * 2, q = r * (0.78 + noise(i + k) * 0.4); return [x + q * Math.cos(t) * 1.15, y + q * Math.sin(t)]; }).map((p, i, all) => { const n = all[(i + 1) % 9], mx = (p[0] + n[0]) / 2, my = (p[1] + n[1]) / 2; return i ? `Q${f(p[0])} ${f(p[1])} ${f(mx)} ${f(my)}` : `${f((all[8][0] + p[0]) / 2)} ${f((all[8][1] + p[1]) / 2)}Q${f(p[0])} ${f(p[1])} ${f(mx)} ${f(my)}`; }).join('')}Z`, fill);
            art += blot(w * 0.3, h * 0.36, m * 0.34, a, 1) + blot(w * 0.72, h * 0.62, m * 0.36, c, 20) + blot(w * 0.52, h * 0.5, m * 0.2, mix(a, c, 0.5), 41) + circle(w * 0.8, h * 0.2, m * 0.09, mix(a, '#000000', 0.35)) + `<path d="M${f(w * 0.08)} ${f(h * 0.84)}C${f(w * 0.3)} ${f(h * 0.6)} ${f(w * 0.45)} ${f(h * 1.02)} ${f(w * 0.62)} ${f(h * 0.8)}S${f(w * 0.86)} ${f(h * 0.82)} ${f(w * 0.94)} ${f(h * 0.7)}" fill="none" stroke="${mix(a, '#000000', 0.45)}" stroke-width="${f(m * 0.018)}" stroke-linecap="round"/>`;
            break;
        }
        case 'arcos': {
            art = rect(0, 0, w, h, dark ? mix(bg, a, 0.22) : soft); const arch = (x: number, base: number, r: number, tones: string[]) => tones.map((tone, i) => { const q = r * (1 - i / tones.length); return path(`M${f(x - q)} ${f(base)}V${f(base - r * 0.9)}A${f(q)} ${f(q)} 0 0 1 ${f(x + q)} ${f(base - r * 0.9)}V${f(base)}Z`, tone); }).join('');
            art += circle(w * 0.76, h * 0.24, m * 0.13, c) + arch(w * 0.36, h, Math.min(w * 0.34, h * 0.44), [a, mix(a, '#ffffff', 0.35), c, mix(c, '#ffffff', 0.5), bg]) + arch(w * 0.82, h, Math.min(w * 0.2, h * 0.27), [mix(a, '#000000', 0.35), c, a, mix(a, '#ffffff', 0.6)]);
            break;
        }
        case 'geo': {
            const cols = Math.max(2, Math.round(w / m * 3)), s = w / cols, rows = Math.ceil(h / s), tones = [a, c, pale, mix(a, '#000000', 0.4), mix(c, '#ffffff', 0.55), bg];
            for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const k = Math.floor(noise(x * 7 + y * 13 + 2) * 6), t = Math.floor(noise(x * 3 + y * 5 + 11) * 6), t2 = (t + 1 + Math.floor(noise(x + y * 9) * 4)) % 6, X = x * s, Y = y * s; art += rect(X, Y, s + 0.5, s + 0.5, tones[t]) + (k === 0 ? circle(X + s / 2, Y + s / 2, s * 0.36, tones[t2]) : k === 1 ? path(`M${f(X)} ${f(Y)}A${f(s)} ${f(s)} 0 0 1 ${f(X + s)} ${f(Y + s)}H${f(X)}Z`, tones[t2]) : k === 2 ? path(`M${f(X)} ${f(Y + s)}L${f(X + s)} ${f(Y)}V${f(Y + s)}Z`, tones[t2]) : k === 3 ? path(`M${f(X)} ${f(Y + s / 2)}A${f(s / 2)} ${f(s / 2)} 0 0 1 ${f(X + s)} ${f(Y + s / 2)}Z`, tones[t2]) + path(`M${f(X)} ${f(Y + s)}A${f(s / 2)} ${f(s / 2)} 0 0 1 ${f(X + s)} ${f(Y + s)}Z`, tones[(t2 + 1) % 6]) : k === 4 ? path(`M${f(X + s)} ${f(Y)}A${f(s)} ${f(s)} 0 0 0 ${f(X)} ${f(Y + s)}H${f(X + s)}Z`, tones[t2]) : [0, 1, 2].map(i => rect(X, Y + (i * 2 * s) / 6, s, s / 6, tones[t2])).join('')); }
            break;
        }
        case 'ondas': {
            defs = fade('a', mix(c, '#ffffff', 0.62), mix(a, '#ffffff', 0.4)); art = rect(0, 0, w, h, use('a')) + circle(w * 0.68, h * 0.36, m * 0.17, mix(c, '#ffffff', 0.25)) + circle(w * 0.68, h * 0.36, m * 0.24, '#ffffff', 'opacity=".22"') + [0.5, 0.61, 0.72, 0.84].map((y, i) => path(wave(h * y, m * (0.09 - i * 0.012), i), mix(a, i < 2 ? '#ffffff' : '#0b1020', [0.32, 0.1, 0.18, 0.42][i]))).join('');
            break;
        }
        case 'serra': {
            defs = fade('a', mix(c, '#ffffff', 0.35), mix(c, '#ffffff', 0.82)); art = rect(0, 0, w, h, use('a')) + circle(w * 0.3, h * 0.34, m * 0.14, '#ffffff', 'opacity=".85"');
            [0.42, 0.56, 0.7, 0.84].forEach((y, k) => { const n = 5, step = w / n; let d = `M0 ${f(h * (y + 0.05))}`; for (let i = 0; i < n; i++) { const top = h * (y - 0.13 * noise(i + k * 11) - 0.03); d += `L${f(step * (i + 0.35 + noise(i + k) * 0.3))} ${f(top)}L${f(step * (i + 1))} ${f(h * (y + 0.04 * noise(i + 50 + k)))}`; } art += path(`${d}V${f(h)}H0Z`, mix(a, k < 2 ? '#ffffff' : '#0b1020', [0.55, 0.28, 0.12, 0.5][k])); });
            break;
        }
        case 'folhas': {
            art = rect(0, 0, w, h, dark ? mix(bg, a, 0.2) : soft); const leaf = (x: number, y: number, len: number, turn: number, fill: string) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${turn})"><path d="M0 0C${f(len * 0.38)} ${f(-len * 0.25)} ${f(len * 0.32)} ${f(-len * 0.75)} 0 ${f(-len)}C${f(-len * 0.32)} ${f(-len * 0.75)} ${f(-len * 0.38)} ${f(-len * 0.25)} 0 0Z" fill="${fill}"/><path d="M0 0V${f(-len * 0.9)}${[0.25, 0.42, 0.59, 0.75].map(t => `M0 ${f(-len * t)}L${f(len * 0.17)} ${f(-len * (t + 0.13))}M0 ${f(-len * t)}L${f(-len * 0.17)} ${f(-len * (t + 0.13))}`).join('')}" stroke="${mix(fill, '#ffffff', 0.45)}" stroke-width="${f(len * 0.012)}" fill="none"/></g>`;
            art += circle(w * 0.62, h * 0.4, m * 0.24, c) + [[0.02, 1, 0.95, 24, 0.35], [0.3, 1.08, 1, -14, 0], [0.62, 1.06, 0.8, 16, 0.2], [0.98, 1.02, 0.95, -28, 0.42], [1, 0.1, 0.55, -120, 0.12], [0, 0.12, 0.5, 118, 0.25]].map(([x, y, s, r, k]) => leaf(w * x, h * y, m * s, r, mix(a, '#07130c', k))).join('');
            break;
        }
        case 'cidade': {
            defs = fade('a', deep, mix(c, deep, 0.25)); art = rect(0, 0, w, h, use('a')) + circle(w * 0.74, h * 0.26, m * 0.11, mix(c, '#ffffff', 0.7)); [0, 1].forEach(layer => { let x = -m * 0.03, i = 0; while (x < w) { const bw = m * (0.11 + noise(i + layer * 20) * 0.11), bh = h * (layer ? 0.18 + noise(i + 7) * 0.26 : 0.34 + noise(i + 33) * 0.3), fill = mix(layer ? mix(a, deep, 0.55) : mix(a, c, 0.35), layer ? '#000000' : deep, layer ? 0.35 : 0.45); art += rect(x, h - bh, bw + 1, bh, fill); const cell = bw / 5; for (let r = 1; r * cell * 1.5 < bh - cell; r++) for (let q = 0; q < 2; q++) if (noise(i * 5 + r * 3 + q + layer) > 0.4) art += rect(x + cell * (1 + q * 2), h - bh + r * cell * 1.5, cell, cell * 0.8, mix(c, '#ffffff', 0.6), `opacity="${layer ? '.9' : '.45'}"`); x += bw + m * 0.012; i++; } });
            break;
        }
        case 'retrato': {
            defs = fade('a', mix(a, '#ffffff', 0.35), a, 1, 1); const x = w / 2, r = Math.min(w * 0.2, h * 0.17), y = h * 0.4; art = rect(0, 0, w, h, use('a')) + circle(x, y, r * 2.1, mix(c, '#ffffff', 0.25), 'opacity=".9"') + path(`M${f(x - r * 2.3)} ${f(h)}C${f(x - r * 2.3)} ${f(y + r * 1.7)} ${f(x - r)} ${f(y + r * 1.45)} ${f(x)} ${f(y + r * 1.45)}S${f(x + r * 2.3)} ${f(y + r * 1.7)} ${f(x + r * 2.3)} ${f(h)}Z`, mix(a, '#0b1020', 0.55)) + rect(x - r * 0.36, y + r * 0.6, r * 0.72, r * 1.1, mix(c, '#5b2c17', 0.45), `rx="${f(r * 0.3)}"`) + `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r * 0.82)}" ry="${f(r)}" fill="${mix(c, '#7a3d20', 0.35)}"/>` + path(`M${f(x - r * 0.95)} ${f(y + r * 0.1)}C${f(x - r * 1.25)} ${f(y - r * 1.4)} ${f(x + r * 1.25)} ${f(y - r * 1.4)} ${f(x + r * 0.95)} ${f(y + r * 0.1)}C${f(x + r * 0.7)} ${f(y - r * 0.55)} ${f(x - r * 0.1)} ${f(y - r * 0.35)} ${f(x - r * 0.45)} ${f(y - r * 0.55)}C${f(x - r * 0.75)} ${f(y - r * 0.4)} ${f(x - r * 0.85)} ${f(y - r * 0.2)} ${f(x - r * 0.95)} ${f(y + r * 0.1)}Z`, mix(a, '#0b1020', 0.78));
            break;
        }
        case 'fogos': {
            const night = mix(deep, '#05060f', 0.35), tones = ['#ffffff', mix(c, '#ffffff', 0.35), mix(a, '#ffffff', 0.4), c, a]; defs = fade('a', night, mix(night, a, 0.45)) + tones.map((tone, i) => `<radialGradient id="${scope}g${i}"><stop offset="0" stop-color="${tone}" stop-opacity=".5"/><stop offset="1" stop-color="${tone}" stop-opacity="0"/></radialGradient>`).join('');
            art = rect(0, 0, w, h, use('a')) + Array.from({ length: 60 }, (_, i) => circle(noise(i) * w, noise(i + 40) * h * 0.8, m * (0.0015 + noise(i + 80) * 0.003), '#ffffff', `opacity="${f(0.3 + noise(i + 9) * 0.5)}"`)).join('');
            // Cada explosão: raios que caem um pouco com o peso, pontas acesas e um segundo anel por dentro.
            const burst = (x: number, y: number, r: number, tone: number, k: number) => { const n = 26, main = tones[tone], second = tones[(tone + 2) % 5]; let out = circle(x, y, r * 1.25, use(`g${tone}`)); [[1, main, n, 0.011], [0.56, second, 16, 0.009]].forEach(([size, fill, count, line], ring) => { for (let i = 0; i < (count as number); i++) { const t = (i / (count as number)) * Math.PI * 2 + k + ring * 0.2, q = r * (size as number) * (0.82 + noise(i + k * 13 + ring * 50) * 0.3), sx = x + Math.cos(t) * q * 0.2, sy = y + Math.sin(t) * q * 0.2, ex = x + Math.cos(t) * q, ey = y + Math.sin(t) * q + q * 0.12; out += `<path d="M${f(sx)} ${f(sy)}Q${f(x + Math.cos(t) * q * 0.68)} ${f(y + Math.sin(t) * q * 0.66)} ${f(ex)} ${f(ey)}" fill="none" stroke="${fill}" stroke-width="${f(r * (line as number) * 1.7)}" stroke-linecap="round" stroke-opacity="${ring ? 0.75 : 0.9}"/>${circle(ex, ey, r * (ring ? 0.018 : 0.026), ring ? '#ffffff' : String(fill))}`; if (!ring && i % 2) out += circle(x + Math.cos(t + 0.1) * q * 1.1, y + Math.sin(t + 0.1) * q * 1.1 + q * 0.14, r * 0.012, '#ffffff', 'opacity=".8"'); } }); return out + circle(x, y, r * 0.05, '#ffffff'); };
            const trail = (x: number, y: number, bend: number) => `<path d="M${f(x + bend)} ${f(h * 0.9)}Q${f(x + bend * 0.25)} ${f((y + h * 0.9) / 2)} ${f(x)} ${f(y)}" fill="none" stroke="#ffffff" stroke-opacity=".28" stroke-width="${f(m * 0.005)}" stroke-linecap="round" stroke-dasharray="${f(m * 0.002)} ${f(m * 0.016)}"/>`;
            const wide = w > h * 1.25, spots: [number, number, number, number][] = wide ? [[0.5, 0.33, 0.32, 1], [0.2, 0.4, 0.23, 4], [0.8, 0.28, 0.24, 2], [0.68, 0.62, 0.15, 3], [0.35, 0.68, 0.12, 0], [0.92, 0.6, 0.13, 4]] : [[0.56, 0.24, 0.36, 1], [0.22, 0.48, 0.27, 4], [0.82, 0.52, 0.24, 2], [0.2, 0.13, 0.15, 3], [0.52, 0.68, 0.16, 0], [0.9, 0.1, 0.13, 4]];
            art += spots.map(([x, y], i) => trail(w * x, h * y, (i % 2 ? 1 : -1) * m * 0.06)).join('') + spots.map(([x, y, r, tone], i) => burst(w * x, h * y, m * r, tone, i + 1)).join('');
            const n = Math.max(8, Math.round((w / m) * 11)), s = w / n; art += path(`M0 ${f(h)}V${f(h * 0.93)}${Array.from({ length: n }, (_, i) => { const top = h - m * (0.05 + noise(i + 3) * 0.11); return `H${f(i * s)}V${f(top)}H${f((i + 1) * s)}`; }).join('')}V${f(h)}Z`, mix(night, '#000000', 0.55)) + Array.from({ length: n * 2 }, (_, i) => rect((i + 0.35) * s * 0.5, h - m * (0.015 + noise(i + 70) * 0.03), s * 0.09, s * 0.12, mix(c, '#ffffff', 0.5), 'opacity=".8"')).join('');
            break;
        }
        case 'livros': {
            defs = fade('a', pale, mix(pale, c, 0.35)); const tones = [a, c, mix(a, '#000000', 0.35), mix(c, '#ffffff', 0.45), mix(a, c, 0.5), '#ffffff']; art = rect(0, 0, w, h, use('a')) + circle(w * 0.5, h * 0.42, m * 0.36, mix(c, '#ffffff', 0.55), 'opacity=".55"');
            const rows = h > w * 1.2 ? 3 : 2, tall = h / rows; for (let row = 0; row < rows; row++) { const floor = tall * (row + 1) - m * 0.035; let x = w * 0.04, i = row * 21; while (x < w * 0.95) { const wide = m * (0.045 + noise(i) * 0.05), high = tall * (0.5 + noise(i + 30) * 0.27), tone = tones[i % 6], lean = noise(i + 77) > 0.86 && x < w * 0.8; if (x + wide > w * 0.96) break; const g = rect(x, floor - high, wide, high, tone, `rx="${f(m * 0.006)}"`) + rect(x, floor - high * 0.88, wide, m * 0.009, tones[(i + 2) % 6]) + rect(x, floor - high * 0.16, wide, m * 0.009, tones[(i + 2) % 6]) + rect(x + wide * 0.36, floor - high * 0.7, wide * 0.28, high * 0.36, tones[(i + 3) % 6], `rx="${f(m * 0.004)}"`); art += lean ? `<g transform="rotate(9 ${f(x + wide)} ${f(floor)})">${g}</g>` : g; x += wide + m * (lean ? 0.055 : 0.006) + (noise(i + 11) > 0.88 ? m * 0.07 : 0); i++; } art += rect(0, floor, w, m * 0.035, mix(a, '#1b1410', 0.6)) + rect(0, floor + m * 0.026, w, m * 0.009, '#000000', 'opacity=".25"'); }
            break;
        }
        case 'cinema': {
            const night = mix(deep, '#05060f', 0.3), top = h * 0.3, x = w * 0.1, sw = w * 0.8, sh = Math.min(h * 0.4, sw * 0.6), sy = Math.max(h * 0.09, top - sh * 0.4); defs = fade('a', night, mix(night, a, 0.3)) + fade('b', mix(c, '#ffffff', 0.75), mix(c, '#ffffff', 0.3)) + `<linearGradient id="${scope}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".34"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>`;
            art = rect(0, 0, w, h, use('a')) + path(`M${f(x)} ${f(sy + sh)}L${f(x + sw)} ${f(sy + sh)}L${f(w * 1.12)} ${f(h)}L${f(-w * 0.12)} ${f(h)}Z`, use('c')) + rect(x - m * 0.015, sy - m * 0.015, sw + m * 0.03, sh + m * 0.03, mix(night, '#000000', 0.5), `rx="${f(m * 0.015)}"`) + rect(x, sy, sw, sh, use('b')) + circle(w / 2, sy + sh / 2, sh * 0.24, a) + path(`M${f(w / 2 - sh * 0.07)} ${f(sy + sh * 0.38)}L${f(w / 2 + sh * 0.13)} ${f(sy + sh / 2)}L${f(w / 2 - sh * 0.07)} ${f(sy + sh * 0.62)}Z`, '#ffffff');
            const rows = 4; for (let row = 0; row < rows; row++) { const n = Math.max(4, Math.round((w / m) * (7 - row))), s = w / n, y = sy + sh + (h - sy - sh) * (0.2 + row * 0.23), tone = mix(a, '#000000', 0.62 - row * 0.13); for (let i = -1; i <= n; i++) { const cx = (i + (row % 2 ? 0.5 : 0) + 0.5) * s; if (noise(i + row * 19 + 2) > 0.5) art += circle(cx, y - s * 0.1, s * 0.17, mix(night, '#000000', 0.6)); art += path(`M${f(cx - s * 0.4)} ${f(h + 2)}V${f(y + s * 0.16)}Q${f(cx - s * 0.4)} ${f(y)} ${f(cx - s * 0.22)} ${f(y)}H${f(cx + s * 0.22)}Q${f(cx + s * 0.4)} ${f(y)} ${f(cx + s * 0.4)} ${f(y + s * 0.16)}V${f(h + 2)}Z`, tone); } }
            break;
        }
    }
    return `<defs>${defs}</defs><g transform="translate(${f(b.x)} ${f(b.y)})">${art}</g>`;
};
