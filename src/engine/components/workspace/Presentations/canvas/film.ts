/** Desenha a apresentação num canvas, quadro a quadro: é o que aparece na tela, na gravação e no vídeo. */
import { themeOf } from './backgrounds';
import { bundle, rasterize, sceneSvg, type PagePreview } from './draw';
import { easeInOut, flight, overlaps, slideItems, slidesToPresent, straightTo, type Rect } from './geometry';
import { speechesOf } from './speech';
import type { CanvasData, CanvasEdge, CanvasNode, Transition } from './types';

interface Motion { type: NonNullable<CanvasNode['anim']>; delay: number; dur: number }
interface Layer { img: HTMLCanvasElement; box: Rect; motion?: Motion; node?: CanvasNode }
export interface FilmSlide { frame: CanvasNode; items: CanvasNode[]; edges: CanvasEdge[]; motions: Map<string, Motion>; /** Segundos até a última entrada terminar. */ intro: number; loops: boolean; layers?: Layer[]; loading?: Promise<void>; missing: number }
const LOOPS = new Set(['pulse', 'float', 'wiggle']);
const back = (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
const pose = (m: Motion, t: number) => {
    const k = Math.min(1, Math.max(0, (t - m.delay) / m.dur)), e = 1 - (1 - k) ** 3, wave = Math.sin((t * Math.PI * 2) / Math.max(0.8, m.dur * 3)), p = { a: 1, dx: 0, dy: 0, s: 1, r: 0 };
    switch (m.type) {
        case 'fade': p.a = e; break;
        case 'slide-up': p.a = e; p.dy = (1 - e) * 60; break;
        case 'slide-left': p.a = e; p.dx = (1 - e) * 110; break;
        case 'zoom': p.a = e; p.s = 0.55 + 0.45 * e; break;
        case 'pop': p.a = Math.min(1, k * 2.5); p.s = Math.max(0, back(k)); break;
        case 'spin': p.a = e; p.s = 0.5 + 0.5 * e; p.r = (e - 1) * 180; break;
        case 'pulse': p.s = 1 + wave * 0.05; break;
        case 'float': p.dy = wave * 9; break;
        case 'wiggle': p.r = wave * 3; break;
    }
    return p;
};
/** Entrada de cada elemento do slide. Com a ordem das falas ligada, ele aparece quando a sua fala começa. */
export const motionsOf = (frame: CanvasNode, items: CanvasNode[]) => {
    const out = new Map<string, Motion>();
    items.filter(n => n.anim && n.anim !== 'none').sort((a, b) => a.y - b.y || a.x - b.x).forEach((n, i) => out.set(n.id, { type: n.anim!, delay: LOOPS.has(n.anim!) ? 0 : n.animDelay ?? 0.25 + i * 0.14, dur: n.animDur || 0.7 }));
    if (frame.talk?.list && frame.talk.show) speechesOf(frame, items, () => 0).forEach(({ id, at }) => { const n = items.find(x => x.id === id), now = out.get(id); if (n && !(now && LOOPS.has(now.type))) out.set(id, { type: now?.type || 'fade', delay: at, dur: now?.dur || 0.7 }); });
    return out;
};
/** Área ocupada, contando rotação e sombra. */
const reach = (n: CanvasNode): Rect => { const a = ((n.rot || 0) * Math.PI) / 180, w = Math.abs(n.w * Math.cos(a)) + Math.abs(n.h * Math.sin(a)), h = Math.abs(n.w * Math.sin(a)) + Math.abs(n.h * Math.cos(a)), pad = 14 + (n.shadow || 0) * 2 + (n.strokeW || n.stroke || 0) + (n.kind === 'note' || n.img?.shadow ? 34 : 0) + (n.effect ? (n.fontSize || 22) * 0.6 : 0); return { x: n.x + (n.w - w) / 2 - pad, y: n.y + (n.h - h) / 2 - pad, w: w + pad * 2, h: h + pad * 2 }; };

/** Fundos em CSS (degradês) desenhados no canvas. */
const paintLayers = (g: CanvasRenderingContext2D, css: string, W: number, H: number) => {
    const parts: string[] = []; let depth = 0, at = 0;
    [...css].forEach((c, i) => { if (c === '(') depth++; else if (c === ')') depth--; else if (c === ',' && !depth) { parts.push(css.slice(at, i)); at = i + 1; } });
    parts.push(css.slice(at));
    parts.reverse().forEach(part => {
        const stops = [...part.matchAll(/(#[0-9a-f]{3,8}|rgba?\([^)]*\)|transparent)\s*(-?[\d.]+%)?/gi)].map(m => [m[1] === 'transparent' ? 'rgba(0,0,0,0)' : m[1], m[2] ? parseFloat(m[2]) / 100 : null] as [string, number | null]);
        if (!stops.length) return;
        const where = part.match(/at ([\d.]+)% ([\d.]+)%/), size = part.match(/\(\s*([\d.]+)% ([\d.]+)% at/), last = Math.max(1, ...stops.map(s => s[1] ?? 0));
        g.save();
        let fill: CanvasGradient;
        if (/radial/.test(part)) { const rx = (W * Number(size?.[1] || 100)) / 100, ry = (H * Number(size?.[2] || 100)) / 100; g.translate((W * Number(where?.[1] || 50)) / 100, (H * Number(where?.[2] || 50)) / 100); g.scale(1, ry / rx); fill = g.createRadialGradient(0, 0, 0, 0, 0, rx * last); }
        else { const a = (Number(part.match(/(-?[\d.]+)deg/)?.[1] || 180) * Math.PI) / 180, len = (Math.abs(W * Math.sin(a)) + Math.abs(H * Math.cos(a))) * last, half = (Math.abs(W * Math.sin(a)) + Math.abs(H * Math.cos(a))) / 2, sx = W / 2 - Math.sin(a) * half, sy = H / 2 + Math.cos(a) * half; fill = g.createLinearGradient(sx, sy, sx + Math.sin(a) * len, sy - Math.cos(a) * len); }
        stops.forEach(([color, pos], i) => fill.addColorStop(Math.min(1, Math.max(0, (pos ?? i / Math.max(1, stops.length - 1)) / last)), color));
        g.fillStyle = fill; g.fillRect(-W * 4, -H * 8, W * 9, H * 17); g.restore();
    });
};

export class Film {
    slides: FilmSlide[]; free: boolean; auto: boolean; missing = 0;
    /** Vídeos tocando dentro do slide. */
    videos = new Map<string, HTMLVideoElement>();
    private loose: Layer | null = null; private ground: HTMLCanvasElement | null = null; private spare: HTMLCanvasElement | null = null; private photo: HTMLImageElement | null = null;
    constructor(public data: CanvasData, public pages: Map<string, PagePreview> | undefined, public W: number, public H: number) {
        this.free = data.view === 'free'; this.auto = !data.nodes.some(n => n.kind === 'frame');
        this.slides = slidesToPresent(data).map(frame => {
            const items = this.auto ? data.nodes.filter(n => overlaps(n, this.camera(frame))) : slideItems(data.nodes, frame), ids = new Set(items.map(n => n.id)), motions = this.auto ? new Map<string, Motion>() : motionsOf(frame, items), entries = [...motions.values()].filter(m => !LOOPS.has(m.type));
            return { frame, items, edges: data.edges.filter(e => ids.has(e.from) && ids.has(e.to)), motions, intro: Math.max(0, ...entries.map(m => m.delay + m.dur)), loops: [...motions.values()].some(m => LOOPS.has(m.type)), missing: 0 };
        });
    }
    /** Proporção da tela: a do primeiro slide. */
    static aspect(data: CanvasData) { const f = slidesToPresent(data)[0]; return data.view === 'free' || !f || !data.nodes.some(n => n.kind === 'frame') ? 16 / 9 : Math.min(2.4, Math.max(0.5, f.w / f.h)); }
    camera(f: Rect): Rect { const a = this.W / this.H, w = Math.max(f.w, f.h * a), h = w / a; return { x: f.x + (f.w - w) / 2, y: f.y + (f.h - h) / 2, w, h }; }
    private async raster(nodes: CanvasNode[], edges: CanvasEdge[], box: Rect, k: number, css: string, ctx: Parameters<typeof sceneSvg>[2], motion?: Motion, node?: CanvasNode): Promise<Layer> {
        const size = { w: Math.ceil(box.w * k), h: Math.ceil(box.h * k) };
        return { img: await rasterize(sceneSvg({ nodes, edges }, box, ctx, { css, size }), size.w, size.h), box, motion, node };
    }
    load(i: number): Promise<void> {
        const slide = this.slides[i];
        if (!slide) return Promise.resolve();
        return slide.loading ||= (async () => {
            const cam = this.camera(slide.frame), k = this.W / cam.w, box = this.auto ? cam : slide.frame, { css, ctx, missing } = await bundle([slide.frame, ...slide.items], this.pages), layers: Layer[] = [], moving = slide.motions;
            slide.missing = missing;
            // O que se move fica em camadas próprias, na mesma ordem de sobreposição do slide.
            const still = slide.edges.filter(e => !moving.has(e.from) && !moving.has(e.to));
            layers.push(await this.raster([slide.frame], [], box, k, css, ctx));
            let run: CanvasNode[] = [];
            const flush = async () => { if (run.length) layers.push(await this.raster(run, [], box, k, css, ctx)); run = []; };
            for (const n of slide.items) {
                const motion = moving.get(n.id);
                if (!motion) { run.push(n); continue; }
                await flush(); layers.push(await this.raster([n], [], reach(n), Math.min(k * 1.15, 4096 / Math.max(n.w, n.h, 1)), css, ctx, motion, n));
            }
            await flush();
            if (still.length) { const under = await this.links(slide, still, box, k, css, ctx); layers.splice(1, 0, under); }
            for (const e of slide.edges.filter(x => !still.includes(x))) { const ends = [moving.get(e.from), moving.get(e.to)].filter((m): m is Motion => Boolean(m) && !LOOPS.has(m!.type)); layers.splice(1, 0, await this.links(slide, [e], box, k, css, ctx, ends.length ? { type: 'fade', delay: Math.max(...ends.map(m => m.delay + m.dur * 0.6)), dur: 0.4 } : undefined)); }
            slide.layers = layers;
        })().catch(error => { slide.loading = undefined; throw error; });
    }
    /** Só os conectores, com as pontas invisíveis. */
    private links(slide: FilmSlide, edges: CanvasEdge[], box: Rect, k: number, css: string, ctx: Parameters<typeof sceneSvg>[2], motion?: Motion) {
        const ids = new Set(edges.flatMap(e => [e.from, e.to]));
        return this.raster(slide.items.filter(n => ids.has(n.id)).map(n => ({ ...n, kind: 'text' as const, text: '', rich: undefined, shadow: 0 })), edges, box, k, css, ctx, motion);
    }
    /** Fundo e, no quadro livre, o que está fora das molduras. */
    async prepare() {
        const { bg } = this.data;
        if (bg?.image) { const image = new Image(); image.crossOrigin = 'anonymous'; image.src = bg.image; await image.decode().then(() => { this.photo = image; }, () => { this.missing++; }); }
        if (!this.free && !this.auto) return;
        const inside = new Set(this.auto ? [] : this.slides.flatMap(s => s.items.map(n => n.id))), hidden = new Set(this.data.nodes.filter(n => n.kind === 'frame' && n.hidden).flatMap(f => slideItems(this.data.nodes, f).map(n => n.id))), nodes = this.data.nodes.filter(n => n.kind !== 'frame' && !inside.has(n.id) && !hidden.has(n.id)), own = new Set(this.slides.flatMap(s => s.edges.map(e => e.id))), edges = this.data.edges.filter(e => (this.auto || !own.has(e.id)) && !hidden.has(e.from) && !hidden.has(e.to)), ends = new Set(edges.flatMap(e => [e.from, e.to]));
        if (!nodes.length && !edges.length) return;
        const known = new Set(nodes.map(n => n.id)), ghosts = this.data.nodes.filter(n => ends.has(n.id) && !known.has(n.id)).map(n => ({ ...n, kind: 'text' as const, text: '', rich: undefined, shadow: 0 })), all = [...nodes, ...ghosts], areas = all.map(reach), x = Math.min(...areas.map(r => r.x)), y = Math.min(...areas.map(r => r.y)), box = { x, y, w: Math.max(...areas.map(r => r.x + r.w)) - x, h: Math.max(...areas.map(r => r.y + r.h)) - y };
        const { css, ctx } = await bundle(nodes, this.pages);
        this.loose = await this.raster(all, edges, box, Math.min(this.W / 1280, 4096 / Math.max(box.w, box.h)), css, ctx);
    }
    /** Mantém prontos o slide atual e os vizinhos; libera os demais. */
    async keep(i: number, near = 2) {
        await this.load(i);
        this.slides.forEach((s, k) => { if (Math.abs(k - i) > near + 1 && s.layers) { s.layers = undefined; s.loading = undefined; } });
        for (let d = 1; d <= near; d++) { void this.load(i + d).catch(() => undefined); if (d === 1) void this.load(i - 1).catch(() => undefined); }
    }
    private backdrop(g: CanvasRenderingContext2D) {
        const { W, H } = this;
        if (!this.ground) {
            this.ground = document.createElement('canvas'); this.ground.width = W; this.ground.height = H;
            const c = this.ground.getContext('2d')!, theme = themeOf(this.data.bg), bg = this.data.bg;
            c.fillStyle = theme.base || (this.free || this.auto ? '#f5f6fa' : '#0b0d16'); c.fillRect(0, 0, W, H);
            if (theme.layer) paintLayers(c, theme.layer, W, H);
            if (this.photo) { const k = (bg?.fit === 'contain' ? Math.min : Math.max)(W / this.photo.naturalWidth, H / this.photo.naturalHeight), w = this.photo.naturalWidth * k, h = this.photo.naturalHeight * k; c.drawImage(this.photo, ((W - w) * (bg?.focusX ?? 50)) / 100, ((H - h) * (bg?.focusY ?? 50)) / 100, w, h); c.fillStyle = `rgba(${bg?.imageDark === false ? '255,255,255' : '0,0,0'},${bg?.dim ?? 0.25})`; c.fillRect(0, 0, W, H); }
        }
        g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(this.ground, 0, 0, W, H);
    }
    private slide(g: CanvasRenderingContext2D, s: FilmSlide, cam: Rect, t: number) {
        if (!s.layers) return;
        const k = this.W / cam.w;
        g.save(); g.setTransform(k, 0, 0, k, -cam.x * k, -cam.y * k);
        if (!this.auto) { g.beginPath(); g.rect(s.frame.x, s.frame.y, s.frame.w, s.frame.h); g.clip(); }
        s.layers.forEach(({ img, box, motion, node }) => {
            const p = motion && pose(motion, t);
            if (p && p.a <= 0) return;
            g.save();
            if (p) { const cx = box.x + box.w / 2, cy = box.y + box.h / 2; g.globalAlpha *= p.a; g.translate(cx + p.dx, cy + p.dy); g.rotate((p.r * Math.PI) / 180); g.scale(p.s, p.s); g.translate(-cx, -cy); }
            g.drawImage(img, box.x, box.y, box.w, box.h);
            if (node) this.video(g, node);
            g.restore();
        });
        s.items.forEach(n => { if (!s.motions.has(n.id)) this.video(g, n); });
        g.restore();
    }
    private video(g: CanvasRenderingContext2D, n: CanvasNode) {
        const v = this.videos.get(n.id);
        if (!v || v.readyState < 2 || !v.videoWidth) return;
        const k = Math.min(n.w / v.videoWidth, n.h / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k;
        g.save(); g.beginPath(); g.roundRect(n.x, n.y, n.w, n.h, 14); g.clip(); g.fillStyle = '#000'; g.fillRect(n.x, n.y, n.w, n.h); g.drawImage(v, n.x + (n.w - w) / 2, n.y + (n.h - h) / 2, w, h); g.restore();
    }
    private world(g: CanvasRenderingContext2D, cam: Rect, times: Map<number, number>, parked: boolean) {
        this.backdrop(g);
        const k = this.W / cam.w;
        if (this.loose && !(this.auto && parked)) { g.setTransform(k, 0, 0, k, -cam.x * k, -cam.y * k); g.drawImage(this.loose.img, this.loose.box.x, this.loose.box.y, this.loose.box.w, this.loose.box.h); g.setTransform(1, 0, 0, 1, 0, 0); }
        if (this.auto && !parked) return;
        this.slides.forEach((s, i) => { if (parked && !this.free && !times.has(i)) return; if (parked && this.auto && !times.has(i)) return; if (overlaps(s.frame, cam)) this.slide(g, s, cam, times.get(i) ?? 1e6); });
    }
    /** Slide parado, `t` segundos depois de chegar. */
    park(g: CanvasRenderingContext2D, i: number, t: number) { const s = this.slides[i]; if (s) this.world(g, this.camera(s.frame), new Map([[i, t]]), true); g.setTransform(1, 0, 0, 1, 0, 0); }
    transition(i: number): { type: Transition; dur: number } { const f = this.slides[i]?.frame, type = f?.slideTr || this.data.present?.transition || 'fly'; return { type, dur: type === 'none' ? 0 : f?.slideDur || this.data.present?.duration || 1.2 }; }
    /** Passagem de um slide para outro; `k` vai de 0 a 1. */
    move(g: CanvasRenderingContext2D, a: number, b: number, k: number, type: Transition) {
        const from = this.slides[a], to = this.slides[b], e = easeInOut(Math.min(1, Math.max(0, k)));
        if (!from || !to) return this.park(g, b, 0);
        const ca = this.camera(from.frame), cb = this.camera(to.frame);
        if (type === 'fly' || type === 'smooth') { this.world(g, (type === 'fly' ? flight : straightTo)(ca, cb)(e), new Map([[b, 0]]), false); g.setTransform(1, 0, 0, 1, 0, 0); return; }
        this.spare ||= Object.assign(document.createElement('canvas'), { width: this.W, height: this.H });
        const c = this.spare.getContext('2d')!;
        this.park(c, b, 0); this.park(g, a, 1e6);
        if (type === 'slide') { const x = Math.round(this.W * e) * (b >= a ? 1 : -1), copy = g.canvas; g.drawImage(copy, -x, 0); g.drawImage(this.spare, (b >= a ? this.W : -this.W) - x, 0); }
        else if (type === 'up') { const y = Math.round(this.H * e) * (b >= a ? 1 : -1); g.drawImage(g.canvas, 0, -y); g.drawImage(this.spare, 0, (b >= a ? this.H : -this.H) - y); }
        else if (type === 'cover') { const x = this.W * (1 - e) * (b >= a ? 1 : -1); g.save(); g.fillStyle = `rgba(0,0,0,${0.35 * e})`; g.fillRect(0, 0, this.W, this.H); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = this.W * 0.03; g.drawImage(this.spare, x, 0); g.restore(); }
        else if (type === 'wipe') { g.save(); g.beginPath(); g.rect(b >= a ? 0 : this.W * (1 - e), 0, this.W * e, this.H); g.clip(); g.drawImage(this.spare, 0, 0); g.restore(); }
        else if (type === 'iris') { g.save(); g.beginPath(); g.arc(this.W / 2, this.H / 2, (Math.hypot(this.W, this.H) / 2) * e, 0, Math.PI * 2); g.clip(); g.drawImage(this.spare, 0, 0); g.restore(); }
        else if (type === 'zoom') { const s = 0.6 + 0.4 * e; g.save(); g.globalAlpha = Math.min(1, e * 1.4); g.translate(this.W / 2, this.H / 2); g.scale(s, s); g.drawImage(this.spare, -this.W / 2, -this.H / 2); g.restore(); }
        else if (type === 'dark') { if (e >= 0.5) g.drawImage(this.spare, 0, 0); g.fillStyle = `rgba(0,0,0,${1 - Math.abs(e * 2 - 1)})`; g.fillRect(0, 0, this.W, this.H); }
        else { g.globalAlpha = e; g.drawImage(this.spare, 0, 0); g.globalAlpha = 1; }
    }
    /** Elemento sob um ponto do slide parado (em pixels do canvas). */
    hit(i: number, x: number, y: number) { const s = this.slides[i]; if (!s) return undefined; const cam = this.camera(s.frame), k = this.W / cam.w, wx = cam.x + x / k, wy = cam.y + y / k; return [...s.items].reverse().find(n => (n.kind === 'media' || n.kind === 'page' || (n.link && n.link.type !== 'none' && n.link.target)) && wx >= n.x && wx <= n.x + n.w && wy >= n.y && wy <= n.y + n.h); }
    /** Posição do elemento na tela, em fração do canvas. */
    place(i: number, n: Rect): Rect { const cam = this.camera(this.slides[i].frame); return { x: (n.x - cam.x) / cam.w, y: (n.y - cam.y) / cam.h, w: n.w / cam.w, h: n.h / cam.h }; }
    dispose() { this.videos.forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); }); this.videos.clear(); this.slides.forEach(s => { s.layers = undefined; }); }
}

/** Marca o tempo mesmo com a aba em segundo plano, quando o navegador pausa a animação. */
export const ticker = (fps: number, run: () => void) => {
    const url = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${1000 / fps})`], { type: 'text/javascript' }));
    try { const worker = new Worker(url); worker.onmessage = run; return () => { worker.terminate(); URL.revokeObjectURL(url); }; }
    catch { URL.revokeObjectURL(url); const id = setInterval(run, 1000 / fps); return () => clearInterval(id); }
};
export const videoType = () => ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(type => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) || '';
export const clock = (seconds: number) => { const s = Math.max(0, Math.floor(seconds)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? `${h}:` : ''}${h ? String(m).padStart(2, '0') : m}:${String(s % 60).padStart(2, '0')}`; };
