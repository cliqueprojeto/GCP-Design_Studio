/** Leitura da imagem no próprio aparelho: encontra pessoas, objetos, textos e formas para escolher com um clique. */
import type { Detection, InteractiveSegmenter, ObjectDetector } from '@mediapipe/tasks-vision';
import { hasModels } from './images';
import { areaOf, overlap, sameColor, soften, textMarks, type Mask } from './retouch';

export interface Found { id: string; label: string; mask: Mask; area: number }
export interface Scan { w: number; h: number; small: HTMLCanvasElement; items: Found[] }
const NAMES: Record<string, string> = { person: 'Pessoa', bicycle: 'Bicicleta', car: 'Carro', motorcycle: 'Moto', airplane: 'Avião', bus: 'Ônibus', train: 'Trem', truck: 'Caminhão', boat: 'Barco', 'traffic light': 'Semáforo', 'fire hydrant': 'Hidrante', 'stop sign': 'Placa', bench: 'Banco', bird: 'Pássaro', cat: 'Gato', dog: 'Cachorro', horse: 'Cavalo', sheep: 'Ovelha', cow: 'Vaca', elephant: 'Elefante', bear: 'Urso', zebra: 'Zebra', giraffe: 'Girafa', backpack: 'Mochila', umbrella: 'Guarda-chuva', handbag: 'Bolsa', tie: 'Gravata', suitcase: 'Mala', frisbee: 'Disco', skis: 'Esqui', snowboard: 'Prancha', 'sports ball': 'Bola', kite: 'Pipa', skateboard: 'Skate', surfboard: 'Prancha', bottle: 'Garrafa', 'wine glass': 'Taça', cup: 'Copo', fork: 'Garfo', knife: 'Faca', spoon: 'Colher', bowl: 'Tigela', banana: 'Banana', apple: 'Maçã', sandwich: 'Sanduíche', orange: 'Laranja', broccoli: 'Brócolis', carrot: 'Cenoura', pizza: 'Pizza', donut: 'Rosquinha', cake: 'Bolo', chair: 'Cadeira', couch: 'Sofá', 'potted plant': 'Planta', bed: 'Cama', 'dining table': 'Mesa', toilet: 'Vaso', tv: 'Tela', laptop: 'Notebook', mouse: 'Mouse', remote: 'Controle', keyboard: 'Teclado', 'cell phone': 'Celular', microwave: 'Micro-ondas', oven: 'Forno', sink: 'Pia', refrigerator: 'Geladeira', book: 'Livro', clock: 'Relógio', vase: 'Vaso', scissors: 'Tesoura', 'teddy bear': 'Urso de pelúcia' };
const ROOT = '/models/mediapipe', files = async () => (await import('@mediapipe/tasks-vision')).FilesetResolver.forVisionTasks(`${ROOT}/wasm`);
let touch: Promise<InteractiveSegmenter> | null = null, finder: Promise<ObjectDetector> | null = null;
const toucher = () => (touch ||= (async () => { const { InteractiveSegmenter } = await import('@mediapipe/tasks-vision'), set = await files(), make = (delegate: 'GPU' | 'CPU') => InteractiveSegmenter.createFromOptions(set, { baseOptions: { modelAssetPath: `${ROOT}/magic_touch.tflite`, delegate }, outputCategoryMask: false, outputConfidenceMasks: true }); return make('GPU').catch(() => make('CPU')); })().catch(error => { touch = null; throw error; }));
const detector = () => (finder ||= (async () => { const { ObjectDetector } = await import('@mediapipe/tasks-vision'); return ObjectDetector.createFromOptions(await files(), { baseOptions: { modelAssetPath: `${ROOT}/efficientdet_lite0.tflite`, delegate: 'CPU' }, runningMode: 'IMAGE', scoreThreshold: 0.32, maxResults: 14 }); })().catch(error => { finder = null; throw error; }));
const rest = () => new Promise(done => setTimeout(done, 0));

/** Sem aceleração gráfica o modelo não abre: vale a área de cor parecida em volta do ponto. */
let basic = false;
const colorAt = (small: HTMLCanvasElement, x: number, y: number): Mask => { const w = small.width, h = small.height, d = small.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data; return soften(sameColor({ w, h, d }, x * w, y * h, 38), w, h, 1).map(v => (v > 90 ? 255 : 0)); };
/** Objeto sob um ponto (0 a 1). */
const objectAt = async (small: HTMLCanvasElement, x: number, y: number): Promise<Mask | null> => { if (basic || !hasModels()) return colorAt(small, x, y); try { return await modelAt(small, x, y); } catch (error) { console.warn('[Apresentações] sem modelo de recorte', error); basic = true; return colorAt(small, x, y); } };
const modelAt = async (small: HTMLCanvasElement, x: number, y: number): Promise<Mask | null> => {
    const tool = await toucher(), result = tool.segment(small, { keypoint: { x, y } }), list = result.confidenceMasks, mask = list?.[list.length - 1]; if (!mask) return null;
    const values = mask.getAsFloat32Array(), mw = mask.width, mh = mask.height, w = small.width, h = small.height, out = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = values[Math.min(mh - 1, Math.floor((j * mh) / h)) * mw + Math.min(mw - 1, Math.floor((i * mw) / w))]; out[j * w + i] = Math.round(Math.min(1, Math.max(0, (v - 0.35) / 0.3)) * 255); }
    result.close?.(); return out;
};
const reduce = (canvas: HTMLCanvasElement) => { const k = Math.min(1, 560 / Math.max(canvas.width, canvas.height)), small = document.createElement('canvas'); small.width = Math.max(16, Math.round(canvas.width * k)); small.height = Math.max(16, Math.round(canvas.height * k)); const g = small.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#fff'; g.fillRect(0, 0, small.width, small.height); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, small.width, small.height); return small; };
let count = 0; const found = (label: string, mask: Mask): Found => ({ id: `e${++count}`, label, mask, area: areaOf(mask) });
/** Sem leitura prévia: só a imagem reduzida, para escolher por clique. */
export const blankScan = (canvas: HTMLCanvasElement): Scan => { const small = reduce(canvas); return { w: small.width, h: small.height, small, items: [] }; };
/** Lê a imagem inteira. `tell` acompanha o andamento, de 0 a 1. */
export const scanImage = async (canvas: HTMLCanvasElement, tell: (done: number, items: Found[]) => void, stop: () => boolean = () => false): Promise<Scan> => {
    const scan = blankScan(canvas), { w, h, small } = scan, all = w * h, add = (label: string, mask: Mask | null, min = 0.0012, max = 0.7) => { if (!mask) return; const one = found(label, mask); if (one.area < all * min || one.area > all * max) return; if (scan.items.some(other => overlap(other.mask, mask) > 0.62)) return; scan.items.push(one); };
    const begun = performance.now(); tell(0.02, []); await rest(); if (!hasModels()) basic = true;
    const boxes = basic ? [] : await detector().then(tool => tool.detect(small).detections.filter(d => d.boundingBox)).catch(error => { console.warn('[Apresentações] sem modelo de objetos', error); return [] as Detection[]; }); tell(0.12, []); await rest(); if (!basic) await toucher().catch(() => { basic = true; }); tell(0.2, []);
    const cols = Math.max(3, Math.round(5 * Math.min(1.3, w / h))), rows = Math.max(3, Math.round(5 * Math.min(1.3, h / w))), points: { x: number; y: number; label?: string }[] = [...boxes.map(({ boundingBox: b, categories }) => ({ x: (b!.originX + b!.width / 2) / w, y: (b!.originY + b!.height / 2) / h, label: NAMES[categories[0]?.categoryName || ''] || 'Objeto' })), ...Array.from({ length: cols * rows }, (_, i) => ({ x: ((i % cols) + 0.5) / cols, y: (((i / cols) | 0) + 0.5) / rows }))];
    for (const [i, p] of points.entries()) {
        if (stop()) return scan; if (performance.now() - begun > 15000 && !p.label) break; const at = Math.min(h - 1, Math.floor(p.y * h)) * w + Math.min(w - 1, Math.floor(p.x * w));
        if (p.label || !scan.items.some(item => item.mask[at] > 127 && item.area < all * 0.3)) add(basic ? 'Elemento' : p.label || 'Elemento', await objectAt(small, Math.min(0.995, Math.max(0.005, p.x)), Math.min(0.995, Math.max(0.005, p.y))), 0.0012, p.label ? 0.85 : 0.6);
        tell(0.2 + (0.7 * (i + 1)) / points.length, scan.items); await rest();
    }
    textMarks({ w, h, d: small.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data }).forEach(mask => add('Texto', mask, 0.0002, 0.2)); tell(1, scan.items);
    scan.items.sort((a, b) => a.area - b.area); const same = new Map<string, number>(), many = new Set(scan.items.map(i => i.label).filter((l, i, all) => all.indexOf(l) !== i)); [...scan.items].reverse().forEach(item => { const n = (same.get(item.label) || 0) + 1; same.set(item.label, n); if (many.has(item.label)) item.label += ` ${n}`; }); return scan;
};
/** O menor elemento sob o ponto. */
export const itemAt = (scan: Scan, x: number, y: number): Found | undefined => { const at = Math.min(scan.h - 1, Math.max(0, Math.floor(y * scan.h))) * scan.w + Math.min(scan.w - 1, Math.max(0, Math.floor(x * scan.w))); return scan.items.find(item => item.mask[at] > 127); };
export const pickAt = async (scan: Scan, x: number, y: number): Promise<Found | null> => { const mask = await objectAt(scan.small, x, y); if (!mask) return null; const one = found('Elemento', mask); if (one.area < 12 || one.area > scan.w * scan.h * 0.95) return null; scan.items = [...scan.items, one].sort((a, b) => a.area - b.area); return one; };
/** Marcação como imagem de uma cor só. */
export const maskCanvas = (mask: Mask, w: number, h: number, color: [number, number, number]): HTMLCanvasElement => { const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; const g = canvas.getContext('2d')!, image = g.createImageData(w, h); for (let i = 0; i < mask.length; i++) { image.data[i * 4] = color[0]; image.data[i * 4 + 1] = color[1]; image.data[i * 4 + 2] = color[2]; image.data[i * 4 + 3] = mask[i]; } g.putImageData(image, 0, 0); return canvas; };
/** Preenche o fundo em segundo plano. Devolve falso quando não há de onde copiar. */
export const fillBehind = (canvas: HTMLCanvasElement, mask: Mask, tell: (done: number) => void): Promise<boolean> => new Promise((resolve, reject) => {
    const { width: w, height: h } = canvas, g = canvas.getContext('2d', { willReadFrequently: true })!, image = g.getImageData(0, 0, w, h), worker = new Worker(new URL('./retouch.worker.ts', import.meta.url), { type: 'module' }), end = () => worker.terminate();
    worker.onerror = e => { end(); reject(new Error(e.message || 'Falha ao preencher')); };
    worker.onmessage = (e: MessageEvent<{ done?: number; area?: object | null; d?: Uint8ClampedArray }>) => { if (e.data.done !== undefined) { tell(e.data.done); return; } end(); if (e.data.area && e.data.d) g.putImageData(new ImageData(e.data.d as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0); resolve(Boolean(e.data.area)); };
    worker.postMessage({ w, h, d: image.data, mask }, [image.data.buffer]);
});
