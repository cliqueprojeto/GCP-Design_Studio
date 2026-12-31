/** Contas do retoque: preencher o fundo de um elemento retirado, trocar cores e trabalhar com marcações. Sem tela: roda também em segundo plano. */
export interface Pixels { w: number; h: number; d: Uint8ClampedArray }
/** Marcação: 0 fora, 255 dentro. Mesmo tamanho da imagem a que se refere. */
export type Mask = Uint8Array;

const random = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

// ------------------------------------------------ marcações
export const boxOf = (mask: Mask, w: number, h: number) => { let x1 = w, y1 = h, x2 = -1, y2 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x] > 127) { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; y2 = y; } return x2 < 0 ? null : { x: x1, y: y1, w: x2 - x1 + 1, h: y2 - y1 + 1 }; };
export const areaOf = (mask: Mask) => { let n = 0; for (let i = 0; i < mask.length; i++) if (mask[i] > 127) n++; return n; };
/** Quanto duas marcações coincidem, de 0 a 1. */
export const overlap = (a: Mask, b: Mask) => { let both = 0, any = 0; for (let i = 0; i < a.length; i++) { const p = a[i] > 127, q = b[i] > 127; if (p && q) both++; if (p || q) any++; } return any ? both / any : 0; };
/** Média móvel nos dois sentidos; serve para suavizar e, com corte, para aumentar a marcação. */
export const soften = (mask: Mask, w: number, h: number, r: number): Mask => {
    if (r < 1) return mask.slice(); r = Math.round(r); const side = new Float32Array(w * h), out = new Uint8Array(w * h), n = r * 2 + 1;
    for (let y = 0; y < h; y++) { let sum = 0; for (let x = -r; x < w; x++) { sum += x + r < w ? mask[y * w + x + r] : 0; if (x - r - 1 >= 0) sum -= mask[y * w + x - r - 1]; if (x >= 0) side[y * w + x] = sum / n; } }
    for (let x = 0; x < w; x++) { let sum = 0; for (let y = -r; y < h; y++) { sum += y + r < h ? side[(y + r) * w + x] : 0; if (y - r - 1 >= 0) sum -= side[(y - r - 1) * w + x]; if (y >= 0) out[y * w + x] = Math.round(sum / n); } }
    return out;
};
/** Aumenta a marcação em `r` pontos (contorno arredondado o bastante para levar junto a sombra da borda). */
export const grow = (mask: Mask, w: number, h: number, r: number): Mask => {
    if (r < 1) return mask.slice(); r = Math.round(r); const pass = (from: Mask, len: number, lines: number, at: (line: number, i: number) => number) => { const out = new Uint8Array(from.length); for (let l = 0; l < lines; l++) { let last = -1e9; for (let i = 0; i < len; i++) { if (from[at(l, i)] > 127) last = i; if (i - last <= r) out[at(l, i)] = 255; } last = 1e9; for (let i = len - 1; i >= 0; i--) { if (from[at(l, i)] > 127) last = i; if (last - i <= r) out[at(l, i)] = 255; } } return out; };
    return pass(pass(mask, w, h, (l, i) => l * w + i), h, w, (l, i) => i * w + l);
};
/** Partes ligadas entre si. */
export const pieces = (mask: Mask, w: number, h: number): { mask: Mask; x: number; y: number; w: number; h: number; area: number }[] => {
    const seen = new Uint8Array(w * h), out: ReturnType<typeof pieces> = [];
    for (let s = 0; s < mask.length; s++) {
        if (mask[s] < 128 || seen[s]) continue; const own = new Uint8Array(w * h), stack = [s]; seen[s] = 1; let area = 0, x1 = w, y1 = h, x2 = 0, y2 = 0;
        while (stack.length) { const p = stack.pop()!, x = p % w, y = (p / w) | 0; own[p] = 255; area++; if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && !seen[q] && mask[q] > 127) { seen[q] = 1; stack.push(q); } }
        out.push({ mask: own, x: x1, y: y1, w: x2 - x1 + 1, h: y2 - y1 + 1, area });
    }
    return out;
};
/** Palavras, legendas e pequenos sinais: traços finos que se destacam do que há em volta, reunidos por linha. */
export const textMarks = ({ w, h, d }: Pixels): Mask[] => {
    const light = new Uint8Array(w * h); for (let i = 0; i < light.length; i++) light[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
    const r = Math.max(4, Math.round(Math.max(w, h) / 70)), around = soften(light, w, h, r), out: Mask[] = [];
    for (const sign of [1, -1]) {
        const marks = new Uint8Array(w * h); for (let i = 0; i < marks.length; i++) if ((light[i] - around[i]) * sign > 26) marks[i] = 255;
        // Une as letras da mesma linha, sem juntar linhas diferentes.
        const joined = new Uint8Array(w * h), gap = Math.round(r * 1.5); for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) if (marks[y * w + x]) { if (x - last <= gap) for (let k = last; k <= x; k++) joined[y * w + k] = 255; else joined[y * w + x] = 255; last = x; } }
        for (const part of pieces(joined, w, h)) {
            if (part.w < w * 0.04 || part.h < 5 || part.w < part.h * 1.6 || part.h > h * 0.16 || part.area < 40) continue;
            // Texto alterna traço e vão muitas vezes na mesma linha; bordas de objetos, não.
            let turns = 0, lines = 0, ink = 0; for (let y = part.y; y < part.y + part.h; y++) { lines++; let on = false; for (let x = part.x; x < part.x + part.w; x++) { const now = part.mask[y * w + x] > 127 && marks[y * w + x] > 0; if (now) ink++; if (now !== on) { turns++; on = now; } } }
            const rate = turns / lines / (part.w / part.h), fill = ink / (part.w * part.h); if (rate < 0.9 || fill < 0.12 || fill > 0.75) continue;
            const own = new Uint8Array(w * h); for (let i = 0; i < own.length; i++) if (part.mask[i] && marks[i]) own[i] = 255; out.push(grow(own, w, h, 1));
        }
    }
    return out.slice(0, 24);
};

// ------------------------------------------------ preencher o fundo
/** Continua as cores da borda para dentro, sem textura: basta em céus, paredes e degradês. */
const membrane = (c: Float32Array, hole: Uint8Array, w: number, h: number) => {
    if (w > 6 && h > 6) {
        const a = (w + 1) >> 1, b = (h + 1) >> 1, small = new Float32Array(a * b * 3), empty = new Uint8Array(a * b); let any = false;
        for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) { let n = 0, r = 0, g = 0, l = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const px = x * 2 + i, py = y * 2 + j; if (px >= w || py >= h || hole[py * w + px]) continue; const p = (py * w + px) * 3; r += c[p]; g += c[p + 1]; l += c[p + 2]; n++; } const q = y * a + x; if (n) { small[q * 3] = r / n; small[q * 3 + 1] = g / n; small[q * 3 + 2] = l / n; } else { empty[q] = 1; any = true; } }
        if (any) membrane(small, empty, a, b);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = y * w + x; if (!hole[p]) continue; const fx = clamp((x - 0.5) / 2, 0, a - 1), fy = clamp((y - 0.5) / 2, 0, b - 1), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(a - 1, x0 + 1), y1 = Math.min(b - 1, y0 + 1), u = fx - x0, v = fy - y0; for (let k = 0; k < 3; k++) c[p * 3 + k] = (small[(y0 * a + x0) * 3 + k] * (1 - u) + small[(y0 * a + x1) * 3 + k] * u) * (1 - v) + (small[(y1 * a + x0) * 3 + k] * (1 - u) + small[(y1 * a + x1) * 3 + k] * u) * v; }
    }
    const list: number[] = []; for (let p = 0; p < hole.length; p++) if (hole[p]) list.push(p);
    for (let it = 0; it < 24; it++) for (const p of list) { const x = p % w, y = (p / w) | 0; for (let k = 0; k < 3; k++) { let s = 0, n = 0; if (x) { s += c[(p - 1) * 3 + k]; n++; } if (x < w - 1) { s += c[(p + 1) * 3 + k]; n++; } if (y) { s += c[(p - w) * 3 + k]; n++; } if (y < h - 1) { s += c[(p + w) * 3 + k]; n++; } if (n) c[p * 3 + k] = s / n; } }
};
interface Level { w: number; h: number; c: Float32Array; hole: Uint8Array }
const halve = ({ w, h, c, hole }: Level): Level => {
    const a = w >> 1, b = h >> 1, out = new Float32Array(a * b * 3), empty = new Uint8Array(a * b);
    for (let y = 0; y < b; y++) for (let x = 0; x < a; x++) { const q = y * a + x; let n = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const p = (y * 2 + j) * w + x * 2 + i; if (hole[p]) { empty[q] = 1; continue; } n++; for (let k = 0; k < 3; k++) out[q * 3 + k] += c[p * 3 + k]; } if (n) for (let k = 0; k < 3; k++) out[q * 3 + k] /= n; }
    return { w: a, h: b, c: out, hole: empty };
};
const R = 3;
/** Procura, para cada ponto do vazio, o trecho da própria imagem que melhor continua a vizinhança (PatchMatch, do menor para o maior tamanho). */
const synthesize = (levels: Level[], tell: (done: number) => void): { level: Level; map: Int32Array } | null => {
    const next = random(7); let map: Int32Array | null = null, prev: Level | null = null;
    for (let li = levels.length - 1; li >= 0; li--) {
        const level = levels[li], { w, h, c, hole } = level, sum = new Int32Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let line = 0; for (let x = 0; x < w; x++) { line += hole[y * w + x] ? 1 : 0; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + line; } }
        const good = (x: number, y: number) => x >= R && y >= R && x < w - R && y < h - R && sum[(y + R + 1) * (w + 1) + x + R + 1] - sum[(y - R) * (w + 1) + x + R + 1] - sum[(y + R + 1) * (w + 1) + x - R] + sum[(y - R) * (w + 1) + x - R] === 0;
        const sources: number[] = [], targets: number[] = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (good(x, y)) sources.push(y * w + x); else { const x1 = Math.max(0, x - R), y1 = Math.max(0, y - R), x2 = Math.min(w, x + R + 1), y2 = Math.min(h, y + R + 1); if (sum[y2 * (w + 1) + x2] - sum[y1 * (w + 1) + x2] - sum[y2 * (w + 1) + x1] + sum[y1 * (w + 1) + x1]) targets.push(y * w + x); } }
        if (sources.length < 60) { if (prev) { /* nível sem amostras: não ocorre depois de um nível bom */ } continue; }
        // Longe da borda conhecida, o palpite vale menos.
        const trust = new Float32Array(w * h).fill(1); { let edge = 1; const depth = new Uint16Array(w * h); let ring: number[] = []; for (let p = 0; p < hole.length; p++) if (hole[p]) { const x = p % w; if ((x && !hole[p - 1]) || (x < w - 1 && !hole[p + 1]) || (p >= w && !hole[p - w]) || (p < w * (h - 1) && !hole[p + w])) { depth[p] = 1; ring.push(p); } } while (ring.length) { const more: number[] = []; edge++; for (const p of ring) { trust[p] = Math.pow(1.25, -Math.min(24, depth[p])); const x = p % w; for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < hole.length && hole[q] && !depth[q]) { depth[q] = edge; more.push(q); } } ring = more; } }
        const mine = new Int32Array(w * h).fill(-1), cost = new Float32Array(w * h);
        if (map && prev) {
            const pw = prev.w, ph = prev.h;
            for (const p of targets) { const x = p % w, y = (p / w) | 0, q = map[Math.min(ph - 1, y >> 1) * pw + Math.min(pw - 1, x >> 1)]; if (q >= 0) { const sx = (q % pw) * 2 + (x & 1), sy = ((q / pw) | 0) * 2 + (y & 1); if (good(sx, sy)) mine[p] = sy * w + sx; } }
            for (const p of targets) { if (mine[p] < 0) mine[p] = sources[(next() * sources.length) | 0]; if (hole[p]) for (let k = 0; k < 3; k++) c[p * 3 + k] = c[mine[p] * 3 + k]; }
        } else { membrane(c, hole, w, h); for (const p of targets) mine[p] = sources[(next() * sources.length) | 0]; }
        const dist = (p: number, q: number, limit: number) => { const x = p % w, y = (p / w) | 0; let s = 0, t = 0; for (let j = -R; j <= R; j++) { const ty = y + j; if (ty < 0 || ty >= h) continue; for (let i = -R; i <= R; i++) { const tx = x + i; if (tx < 0 || tx >= w) continue; const a = (ty * w + tx) * 3, b = (q + j * w + i) * 3, m = trust[ty * w + tx], r = c[a] - c[b], g = c[a + 1] - c[b + 1], l = c[a + 2] - c[b + 2]; s += m * (r * r + g * g + l * l); t += m; } if (s > limit * 49) return Infinity; } return t ? s / t : Infinity; };
        const rounds = li === levels.length - 1 ? 10 : li ? 5 : 3, back = targets.slice().reverse();
        for (let em = 0; em < rounds; em++) {
            for (const p of targets) cost[p] = dist(p, mine[p], Infinity);
            for (let it = 0; it < (em ? 2 : 4); it++) {
                const step = it % 2 ? -1 : 1;
                for (const p of it % 2 ? back : targets) {
                    const x = p % w, y = (p / w) | 0; let best = mine[p], bd = cost[p];
                    const attempt = (q: number) => { if (q === best || q < 0 || q >= w * h || !good(q % w, (q / w) | 0)) return; const v = dist(p, q, bd); if (v < bd) { bd = v; best = q; } };
                    if (x - step >= 0 && x - step < w && mine[p - step] >= 0) attempt(mine[p - step] + step);
                    if (y - step >= 0 && y - step < h && mine[p - step * w] >= 0) attempt(mine[p - step * w] + step * w);
                    for (let r = Math.max(w, h); r >= 1; r >>= 1) { const bx = best % w, by = (best / w) | 0, sx = Math.round(bx + (next() * 2 - 1) * r), sy = Math.round(by + (next() * 2 - 1) * r); if (sx >= 0 && sx < w) attempt(sy * w + sx); }
                    mine[p] = best; cost[p] = bd;
                }
            }
            let mean = 0; for (const p of targets) mean += Number.isFinite(cost[p]) ? cost[p] : 0; const soft = Math.max(20, (mean / targets.length) * (em === rounds - 1 && !li ? 0.35 : 1)), fresh = new Float32Array(c.length), total = new Float32Array(w * h);
            for (const q of targets) { const x = q % w, y = (q / w) | 0, wt = trust[q] * Math.exp(-Math.min(30, cost[q] / soft)) + 1e-9; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const tx = x + i, ty = y + j; if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue; const p = ty * w + tx; if (!hole[p]) continue; const s = (mine[q] + j * w + i) * 3, near = wt / (1 + i * i + j * j); fresh[p * 3] += c[s] * near; fresh[p * 3 + 1] += c[s + 1] * near; fresh[p * 3 + 2] += c[s + 2] * near; total[p] += near; } }
            for (let p = 0; p < hole.length; p++) if (hole[p] && total[p]) for (let k = 0; k < 3; k++) c[p * 3 + k] = fresh[p * 3 + k] / total[p];
        }
        map = mine; prev = level; tell(1 - li / levels.length);
    }
    return map && prev === levels[0] ? { level: prev, map } : null;
};
/** Apaga o que está marcado e completa com o que há em volta. Muda `image` no lugar e devolve o trecho mexido. */
export const fillHole = (image: Pixels, marked: Mask, tell: (done: number) => void = () => undefined, side = 300): { x: number; y: number; w: number; h: number } | null => {
    const { w, h, d } = image, spot = boxOf(marked, w, h); if (!spot) return null;
    const edge = Math.max(3, Math.round(Math.max(w, h) / 260)), hole = grow(marked, w, h, edge), room = Math.round(Math.max(48, Math.max(spot.w, spot.h) * 0.75)), x0 = Math.max(0, spot.x - room), y0 = Math.max(0, spot.y - room), x1 = Math.min(w, spot.x + spot.w + room), y1 = Math.min(h, spot.y + spot.h + room), fw = x1 - x0, fh = y1 - y0;
    const k = Math.max(1, Math.max(fw, fh) / side), lw = Math.max(8, Math.round(fw / k)), lh = Math.max(8, Math.round(fh / k)), c = new Float32Array(lw * lh * 3), empty = new Uint8Array(lw * lh), kx = fw / lw, ky = fh / lh;
    // Pontos transparentes também não servem de amostra.
    for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) { const q = y * lw + x, ax = Math.floor(x * kx), bx = Math.max(ax + 1, Math.floor((x + 1) * kx)), ay = Math.floor(y * ky), by = Math.max(ay + 1, Math.floor((y + 1) * ky)); let n = 0, r = 0, g = 0, b = 0, bad = false; for (let j = ay; j < by; j++) for (let i = ax; i < bx; i++) { const p = (y0 + j) * w + x0 + i; if (hole[p] || d[p * 4 + 3] < 128) { bad = true; continue; } n++; r += d[p * 4]; g += d[p * 4 + 1]; b += d[p * 4 + 2]; } if (n) { c[q * 3] = r / n; c[q * 3 + 1] = g / n; c[q * 3 + 2] = b / n; } if (bad) empty[q] = 1; }
    if (empty.every(Boolean)) return null;
    // Em volta é liso? Compara cada ponto conhecido perto da borda com a média dos vizinhos.
    const near = grow(empty.map(v => (v ? 255 : 0)) as Mask, lw, lh, Math.max(6, Math.round(Math.max(lw, lh) * 0.07))); let rough = 0, seen = 0, sharp = 0; for (let y = 2; y < lh - 2; y++) for (let x = 2; x < lw - 2; x++) { const p = y * lw + x; if (!near[p] || empty[p] || empty[p - 2] || empty[p + 2] || empty[p - 2 * lw] || empty[p + 2 * lw]) continue; let e = 0; for (let m = 0; m < 3; m++) e += Math.abs(c[p * 3 + m] * 4 - c[(p - 2) * 3 + m] - c[(p + 2) * 3 + m] - c[(p - 2 * lw) * 3 + m] - c[(p + 2 * lw) * 3 + m]) / 4; rough += Math.min(60, e / 3); if (e > 24) sharp++; seen++; }
    const smooth = seen > 20 && rough / seen < 1.6 && sharp < Math.max(4, seen * 0.003); let map: Int32Array | null = null, out = c;
    if (smooth) membrane(c, empty, lw, lh);
    else {
        const levels: Level[] = [{ w: lw, h: lh, c, hole: empty }]; while (levels.length < 6 && Math.min(levels[levels.length - 1].w, levels[levels.length - 1].h) >= 44) { const small = halve(levels[levels.length - 1]); let free = 0; for (let y = R; y < small.h - R; y++) for (let x = R; x < small.w - R; x++) { let ok = true; for (let j = -R; j <= R && ok; j++) for (let i = -R; i <= R; i++) if (small.hole[(y + j) * small.w + x + i]) { ok = false; break; } if (ok) free++; } if (free < 80) break; levels.push(small); }
        const made = synthesize(levels, tell); if (made) { map = made.map; out = made.level.c; } else membrane(c, empty, lw, lh);
    }
    const low = (fx: number, fy: number, m: number) => { fx = clamp(fx, 0, lw - 1); fy = clamp(fy, 0, lh - 1); const ax = fx | 0, ay = fy | 0, bx = Math.min(lw - 1, ax + 1), by = Math.min(lh - 1, ay + 1), u = fx - ax, v = fy - ay; return (out[(ay * lw + ax) * 3 + m] * (1 - u) + out[(ay * lw + bx) * 3 + m] * u) * (1 - v) + (out[(by * lw + ax) * 3 + m] * (1 - u) + out[(by * lw + bx) * 3 + m] * u) * v; };
    // O tom vem do preenchimento; o detalhe fino, do trecho copiado, no tamanho original.
    const from = new Uint8ClampedArray(fw * fh * 4); for (let y = 0; y < fh; y++) from.set(d.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x1) * 4), y * fw * 4);
    const local = new Uint8Array(fw * fh); for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) local[y * fw + x] = hole[(y0 + y) * w + x0 + x];
    const veil = soften(local, fw, fh, Math.max(1, Math.round(edge / 2))), grain = random(11);
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
        const p = y * fw + x, own = local[p] ? 1 : veil[p] / 255; if (!own) continue;
        const cx = (x + 0.5) / kx - 0.5, cy = (y + 0.5) / ky - 0.5, t = ((y0 + y) * w + x0 + x) * 4; let sx = -1, sy = -1;
        if (map && k > 1.05) { const q = map[clamp(Math.round(cy), 0, lh - 1) * lw + clamp(Math.round(cx), 0, lw - 1)]; if (q >= 0) { sx = Math.round(x + ((q % lw) - clamp(Math.round(cx), 0, lw - 1)) * kx); sy = Math.round(y + (((q / lw) | 0) - clamp(Math.round(cy), 0, lh - 1)) * ky); if (sx < 0 || sy < 0 || sx >= fw || sy >= fh || local[sy * fw + sx]) sx = -1; } }
        const noise = smooth ? (grain() - 0.5) * 1.6 : 0;
        for (let m = 0; m < 3; m++) { let v = low(cx, cy, m) + noise; if (sx >= 0) v += from[(sy * fw + sx) * 4 + m] - low((sx + 0.5) / kx - 0.5, (sy + 0.5) / ky - 0.5, m); d[t + m] = from[p * 4 + m] * (1 - own) + clamp(v, 0, 255) * own; }
        if (local[p]) d[t + 3] = 255;
    }
    tell(1);
    return { x: x0, y: y0, w: fw, h: fh };
};

// ------------------------------------------------ cores
type Lab = [number, number, number];
const LINE = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
/** Cor em luz e matiz separados (OKLab): permite trocar a cor guardando sombras e brilhos. */
export const toLab = (r: number, g: number, b: number): Lab => { const R1 = LINE[r | 0], G = LINE[g | 0], B = LINE[b | 0], l = Math.cbrt(0.4122214708 * R1 + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R1 + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R1 + 0.2817188376 * G + 0.6299787005 * B); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
const gamma = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);
export const fromLab = ([L, a, b]: Lab): [number, number, number] => { const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3; return [gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)]; };
const parse = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const hexOf = (c: number[]) => `#${c.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;
/** Cores principais do que está marcado, da mais à menos presente. */
export const mainColors = ({ d }: Pixels, mask: Mask, count = 6): { color: string; share: number }[] => {
    const spots: number[] = []; for (let i = 0; i < mask.length; i++) if (mask[i] > 127 && d[i * 4 + 3] > 127) spots.push(i); if (!spots.length) return [];
    const step = Math.max(1, Math.floor(spots.length / 3000)), labs: Lab[] = []; for (let i = 0; i < spots.length; i += step) { const p = spots[i] * 4; labs.push(toLab(d[p], d[p + 1], d[p + 2])); }
    const gap = (a: Lab, b: Lab) => (a[0] - b[0]) ** 2 * 0.45 + (a[1] - b[1]) ** 2 * 2.2 + (a[2] - b[2]) ** 2 * 2.2, seeds: Lab[] = [labs[labs.length >> 1]];
    while (seeds.length < count) { let far = 0, at = labs[0]; for (const v of labs) { const g = Math.min(...seeds.map(s => gap(v, s))); if (g > far) { far = g; at = v; } } if (far < 0.004) break; seeds.push(at); }
    let sizes: number[] = []; for (let it = 0; it < 8; it++) { const sums = seeds.map(() => [0, 0, 0, 0]); for (const v of labs) { let best = 0, bd = Infinity; seeds.forEach((s, i) => { const g = gap(v, s); if (g < bd) { bd = g; best = i; } }); const t = sums[best]; t[0] += v[0]; t[1] += v[1]; t[2] += v[2]; t[3]++; } sums.forEach((t, i) => { if (t[3]) seeds[i] = [t[0] / t[3], t[1] / t[3], t[2] / t[3]]; }); sizes = sums.map(t => t[3]); }
    return seeds.map((s, i) => ({ color: hexOf(fromLab(s)), share: sizes[i] / labs.length })).filter(x => x.share > 0.015).sort((a, b) => b.share - a.share);
};
export interface Recolor { /** Cor nova. */ to: string; /** Só esta cor do elemento; sem ela, o elemento inteiro. */ from?: string; /** Quanto se afastar da cor escolhida, de 0 a 1. */ reach?: number; /** 0 guarda o claro e escuro de antes; 1 leva também a claridade da cor nova. */ tone?: number; /** Força da troca, de 0 a 1. */ power?: number }
/** Troca a cor do que está marcado, guardando textura, sombras e brilhos. */
export const recolor = ({ d }: Pixels, mask: Mask, { to, from, reach = 0.35, tone = 0.5, power = 1 }: Recolor) => {
    const target = toLab(...parse(to)), source = from ? toLab(...parse(from)) : null; let mean: Lab = [0, 0, 0], n = 0;
    if (source) mean = source; else { for (let i = 0; i < mask.length; i += 3) if (mask[i] > 127) { const v = toLab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); mean[0] += v[0]; mean[1] += v[1]; mean[2] += v[2]; n++; } if (!n) return; mean = [mean[0] / n, mean[1] / n, mean[2] / n]; }
    const near = 0.02 + reach * 0.24, end = near * 1.7;
    for (let i = 0; i < mask.length; i++) {
        if (!mask[i]) continue; const p = i * 4, v = toLab(d[p], d[p + 1], d[p + 2]); let w = (mask[i] / 255) * power;
        if (source) { const gap = Math.hypot(v[1] - source[1], v[2] - source[2], (v[0] - source[0]) * 0.38); if (gap >= end) continue; if (gap > near) { const t = (end - gap) / (end - near); w *= t * t * (3 - 2 * t); } }
        const L = clamp(v[0] + (target[0] - mean[0]) * tone, 0, 1), fade = Math.min(1, L / 0.22, (1 - L) / 0.1 + 0.15), made = fromLab([L, target[1] * fade + (v[1] - mean[1]) * 0.3, target[2] * fade + (v[2] - mean[2]) * 0.3]);
        for (let m = 0; m < 3; m++) d[p + m] = d[p + m] * (1 - w) + clamp(made[m], 0, 255) * w;
    }
};
/** Região ligada ao ponto clicado com cor parecida (borracha mágica). */
export const sameColor = ({ w, h, d }: Pixels, x: number, y: number, reach: number, joined = true): Mask => {
    const out = new Uint8Array(w * h), s = (Math.round(clamp(y, 0, h - 1)) * w + Math.round(clamp(x, 0, w - 1))) * 4, r = d[s], g = d[s + 1], b = d[s + 2], fits = (p: number) => d[p * 4 + 3] > 8 && Math.max(Math.abs(d[p * 4] - r), Math.abs(d[p * 4 + 1] - g), Math.abs(d[p * 4 + 2] - b)) <= reach;
    if (!joined) { for (let p = 0; p < out.length; p++) if (fits(p)) out[p] = 255; return out; }
    const stack = [s / 4]; while (stack.length) { const p = stack.pop()!; if (out[p] || !fits(p)) continue; out[p] = 255; const px = p % w; if (px) stack.push(p - 1); if (px < w - 1) stack.push(p + 1); if (p >= w) stack.push(p - w); if (p < w * (h - 1)) stack.push(p + w); } return out;
};
