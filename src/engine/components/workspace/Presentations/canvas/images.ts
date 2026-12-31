/** Edição de imagem no próprio aparelho: melhorar, nitidez, remover o fundo e retocar o recorte. */
import type { ImageLook } from './types';

export const MAX_SIDE = 2200;
/** Lê a imagem de um jeito que permita editá-la. */
export const imageCanvas = async (src: string, max = MAX_SIDE): Promise<HTMLCanvasElement> => {
    const response = await fetch(src);
    if (!response.ok) throw new Error('Imagem indisponível');
    const url = URL.createObjectURL(await response.blob());
    try {
        const image = new Image();
        await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('Imagem inválida')); image.src = url; });
        const w = image.naturalWidth || 800, h = image.naturalHeight || 600, k = Math.min(1, max / Math.max(w, h)), canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
        canvas.getContext('2d', { willReadFrequently: true })!.drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas;
    } finally { URL.revokeObjectURL(url); }
};
export const copyCanvas = (source: HTMLCanvasElement) => { const canvas = document.createElement('canvas'); canvas.width = source.width; canvas.height = source.height; canvas.getContext('2d', { willReadFrequently: true })!.drawImage(source, 0, 0); return canvas; };
export const canvasFile = (canvas: HTMLCanvasElement, name: string, type = 'image/png') => new Promise<File>((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(new File([blob], name, { type })) : reject(new Error('Imagem inválida'))), type, 0.92));

/** Sem nenhuma transparência: pode ser guardada em um arquivo bem menor. */
export const isOpaque = (canvas: HTMLCanvasElement) => { const d = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return false; return true; };

/** Ajustes sugeridos pela própria imagem: luz, contraste e cor. */
export const improve = (canvas: HTMLCanvasElement): Partial<ImageLook> => {
    const small = document.createElement('canvas'); small.width = small.height = 96;
    const g = small.getContext('2d', { willReadFrequently: true })!; g.drawImage(canvas, 0, 0, 96, 96);
    const data = g.getImageData(0, 0, 96, 96).data, lights: number[] = []; let sat = 0;
    for (let i = 0; i < data.length; i += 4) { if (data[i + 3] < 128) continue; const max = Math.max(data[i], data[i + 1], data[i + 2]), min = Math.min(data[i], data[i + 1], data[i + 2]); lights.push(data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11); sat += max ? (max - min) / max : 0; }
    if (!lights.length) return {};
    lights.sort((a, b) => a - b); sat /= lights.length;
    const low = lights[Math.floor(lights.length * 0.02)], high = lights[Math.floor(lights.length * 0.98)], mid = lights[lights.length >> 1], round = (v: number) => Math.round(v * 100) / 100;
    return { brightness: round(Math.min(1.35, Math.max(0.85, 1 + (122 - mid) / 420))), contrast: round(Math.min(1.35, Math.max(1, 1 + (225 - (high - low)) / 520))), saturate: round(sat < 0.12 ? 1.05 : sat < 0.4 ? 1.22 : 1.08) };
};
/** Realça contornos sem mexer nas áreas lisas. */
export const sharpen = (canvas: HTMLCanvasElement, amount = 0.6) => {
    const g = canvas.getContext('2d', { willReadFrequently: true })!, { width: w, height: h } = canvas, image = g.getImageData(0, 0, w, h), from = new Uint8ClampedArray(image.data), out = image.data;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = (y * w + x) * 4; for (let c = 0; c < 3; c++) { const v = from[i + c], diff = v * 4 - from[i + c - 4] - from[i + c + 4] - from[i + c - w * 4] - from[i + c + w * 4]; if (Math.abs(diff) > 6) out[i + c] = v + diff * amount * 0.5; } }
    g.putImageData(image, 0, 0);
};

/** Os modelos de recorte dependem da aceleração gráfica do navegador. */
let models: boolean | null = null;
export const hasModels = () => { if (models !== null) return models; try { return (models = Boolean(document.createElement('canvas').getContext('webgl2'))); } catch { return (models = false); } };

/** Fundo liso (logomarca, produto, assinatura): apaga a partir das bordas o que tem a cor delas. */
const plainBackground = (canvas: HTMLCanvasElement) => {
    const g = canvas.getContext('2d', { willReadFrequently: true })!, { width: w, height: h } = canvas, image = g.getImageData(0, 0, w, h), d = image.data, edge: number[] = [];
    for (let x = 0; x < w; x += 3) edge.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y += 3) edge.push(y * w, y * w + w - 1);
    const median = [0, 1, 2].map(c => { const list = edge.map(p => d[p * 4 + c]).sort((a, b) => a - b); return list[list.length >> 1]; }), far = (p: number) => Math.max(Math.abs(d[p * 4] - median[0]), Math.abs(d[p * 4 + 1] - median[1]), Math.abs(d[p * 4 + 2] - median[2]));
    const even = edge.filter(p => far(p) < 26).length / edge.length;
    if (even < 0.86) return false;
    const seen = new Uint8Array(w * h), stack = edge.filter(p => far(p) < 34);
    while (stack.length) { const p = stack.pop()!; if (seen[p]) continue; const f = far(p); if (f > 46) continue; seen[p] = 1; const x = p % w; if (x) stack.push(p - 1); if (x < w - 1) stack.push(p + 1); if (p >= w) stack.push(p - w); if (p < w * (h - 1)) stack.push(p + w); }
    for (let p = 0; p < w * h; p++) if (seen[p]) { const f = far(p); d[p * 4 + 3] = f < 18 ? 0 : Math.min(d[p * 4 + 3], (f - 18) * 9); }
    g.putImageData(image, 0, 0);
    return true;
};
/** Remove o fundo: cor lisa pelas bordas; nas demais, separa as pessoas da cena. Nada sai do aparelho. */
export const removeBackground = async (canvas: HTMLCanvasElement): Promise<'plain' | 'person' | 'none'> => {
    if (plainBackground(canvas)) return 'plain';
    if (!hasModels()) return 'none';
    const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks('/models/mediapipe/wasm'), options = (delegate: 'GPU' | 'CPU') => ({ baseOptions: { modelAssetPath: '/models/mediapipe/selfie_segmenter.tflite', delegate }, runningMode: 'IMAGE' as const, outputCategoryMask: false, outputConfidenceMasks: true });
    const segmenter = await ImageSegmenter.createFromOptions(files, options('GPU')).catch(() => ImageSegmenter.createFromOptions(files, options('CPU')));
    try {
        const result = segmenter.segment(canvas), masks = result.confidenceMasks, mask = masks?.[masks.length - 1];
        if (!mask) return 'none';
        const values = mask.getAsFloat32Array(), mw = mask.width, mh = mask.height, tiny = document.createElement('canvas');
        tiny.width = mw; tiny.height = mh;
        const tg = tiny.getContext('2d')!, alpha = tg.createImageData(mw, mh); let kept = 0;
        values.forEach((v, i) => { const a = Math.min(1, Math.max(0, (v - 0.35) / 0.35)); if (a > 0.5) kept++; alpha.data[i * 4 + 3] = a * 255; });
        result.close?.();
        if (kept < values.length * 0.01) return 'none';
        tg.putImageData(alpha, 0, 0);
        const g = canvas.getContext('2d', { willReadFrequently: true })!;
        g.globalCompositeOperation = 'destination-in'; g.imageSmoothingQuality = 'high'; g.drawImage(tiny, 0, 0, canvas.width, canvas.height); g.globalCompositeOperation = 'source-over';
        return 'person';
    } finally { segmenter.close(); }
};
/** Tira a sobra transparente; devolve a parte aproveitada, de 0 a 1. */
export const trim = (canvas: HTMLCanvasElement): { canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number } => {
    const { width: w, height: h } = canvas, d = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data; let x1 = w, y1 = h, x2 = 0, y2 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 12) { x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y); }
    if (x2 <= x1 || y2 <= y1) return { canvas, x: 0, y: 0, w: 1, h: 1 };
    const out = document.createElement('canvas'); out.width = x2 - x1 + 1; out.height = y2 - y1 + 1; out.getContext('2d')!.drawImage(canvas, -x1, -y1);
    return { canvas: out, x: x1 / w, y: y1 / h, w: out.width / w, h: out.height / h };
};

/** Quanto ampliar para a imagem girada continuar preenchendo a própria caixa, sem cantos vazios. */
export const coverTurn = (w: number, h: number, deg: number) => { const a = Math.abs((deg * Math.PI) / 180), c = Math.cos(a), s = Math.sin(a); return Math.max(c + (h / w) * s, c + (w / h) * s); };
/** Endireita: gira poucos graus mantendo o tamanho. */
export const straighten = (canvas: HTMLCanvasElement, deg: number): HTMLCanvasElement => { const out = document.createElement('canvas'), { width: w, height: h } = canvas, k = coverTurn(w, h, deg), g = (out.width = w, out.height = h, out.getContext('2d', { willReadFrequently: true })!); g.imageSmoothingQuality = 'high'; g.translate(w / 2, h / 2); g.rotate((deg * Math.PI) / 180); g.scale(k, k); g.drawImage(canvas, -w / 2, -h / 2); return out; };
/** Gira um quarto de volta para a direita. */
export const quarter = (canvas: HTMLCanvasElement): HTMLCanvasElement => { const out = document.createElement('canvas'); out.width = canvas.height; out.height = canvas.width; const g = out.getContext('2d', { willReadFrequently: true })!; g.translate(out.width, 0); g.rotate(Math.PI / 2); g.drawImage(canvas, 0, 0); return out; };
const shrink = (canvas: HTMLCanvasElement, side: number) => { const k = side / Math.max(canvas.width, canvas.height), small = document.createElement('canvas'); small.width = Math.max(8, Math.round(canvas.width * k)); small.height = Math.max(8, Math.round(canvas.height * k)); const g = small.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, small.width, small.height); return { w: small.width, h: small.height, d: g.getImageData(0, 0, small.width, small.height).data }; };
const grays = (d: Uint8ClampedArray) => { const out = new Float32Array(d.length / 4); for (let i = 0; i < out.length; i++) out[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11; return out; };
/** Giro que deixa horizonte e colunas retos; zero quando não há uma direção clara. */
export const tiltOf = (canvas: HTMLCanvasElement): number => {
    const { w, h, d } = shrink(canvas, 420), g = grays(d), bins = new Float32Array(161);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, gx = g[i + 1 - w] + 2 * g[i + 1] + g[i + 1 + w] - g[i - 1 - w] - 2 * g[i - 1] - g[i - 1 + w], gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1], m = Math.hypot(gx, gy); if (m < 60) continue; let a = ((Math.atan2(gy, gx) * 180) / Math.PI) % 90; if (a > 45) a -= 90; if (a < -45) a += 90; if (Math.abs(a) <= 20) bins[Math.round(a * 4) + 80] += Math.min(m, 400); }
    const soft = Array.from(bins, (_, i) => { let sum = 0; for (let k = -3; k <= 3; k++) sum += (bins[i + k] || 0) * (4 - Math.abs(k)); return sum; }), best = soft.indexOf(Math.max(...soft)), mean = soft.reduce((a, b) => a + b, 0) / soft.length, deg = (best - 80) / 4;
    return mean > 0 && soft[best] > mean * 2.2 && Math.abs(deg) >= 0.5 ? -deg : 0;
};
/** Corte que guarda o que chama a atenção: contornos, cores vivas e tons de pele. `aspect` é largura sobre altura. */
export const smartCrop = (canvas: HTMLCanvasElement, aspect: number, closer = true): { x: number; y: number; w: number; h: number } => {
    const { w, h, d } = shrink(canvas, 120), g = grays(d), sum = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let line = 0; for (let x = 0; x < w; x++) {
        const i = y * w + x, r = d[i * 4], gr = d[i * 4 + 1], b = d[i * 4 + 2], max = Math.max(r, gr, b), min = Math.min(r, gr, b), edge = x && y && x < w - 1 && y < h - 1 ? Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]) / 255 : 0, vivid = max > 40 ? (max - min) / max : 0, skin = r > 90 && gr > 40 && b > 20 && r > gr && gr > b * 0.9 && r - b > 18 && r - gr < 95 ? 0.9 : 0, off = Math.hypot(x / w - 0.5, y / h - 0.48);
        line += (Math.min(1, edge * 2.2) + (vivid > 0.45 ? vivid * 0.35 : 0) + skin * 0.8) * (d[i * 4 + 3] / 255) * (1.15 - off * 0.7) + 0.004; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + line;
    } }
    const total = sum[sum.length - 1], area = (x: number, y: number, a: number, b: number) => sum[(y + b) * (w + 1) + x + a] - sum[y * (w + 1) + x + a] - sum[(y + b) * (w + 1) + x] + sum[y * (w + 1) + x], pick = (k: number) => { const fw = Math.min(w, h * aspect) * k, a = Math.max(4, Math.round(fw)), b = Math.max(4, Math.min(h, Math.round(fw / aspect))); let best = { x: 0, y: 0, a, b, got: -1 }; for (let y = 0; y + b <= h; y++) for (let x = 0; x + a <= w; x++) { const got = area(x, y, a, b); if (got > best.got) best = { x, y, a, b, got }; } return best; };
    const wide = pick(1); let chosen = wide; if (closer) for (const k of [0.9, 0.8, 0.7, 0.6, 0.5]) { const next = pick(k); if (next.got < Math.min(wide.got, total) * 0.86) break; chosen = next; }
    const fw = chosen.a / w, fh = Math.min(1, (fw * canvas.width) / aspect / canvas.height), fx = Math.min(1 - fw, chosen.x / w), fy = Math.min(1 - fh, Math.max(0, chosen.y / h)); return { x: fx, y: fy, w: fw, h: fh };
};
