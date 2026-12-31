/** Pontas de borracha e pincel: formato, dureza e força. */
export type TipId = 'round' | 'soft' | 'fine' | 'square' | 'chisel' | 'spray' | 'chalk';
export interface Brush { tip: TipId; size: number; hard: number; power: number }
export const TIPS: { id: TipId; label: string; hard: number; size?: number }[] = [{ id: 'round', label: 'Redonda', hard: 1 }, { id: 'soft', label: 'Suave', hard: 0 }, { id: 'fine', label: 'Ponta fina', hard: 1, size: 6 }, { id: 'square', label: 'Quadrada', hard: 1 }, { id: 'chisel', label: 'Chanfrada', hard: 1 }, { id: 'spray', label: 'Spray', hard: 0.5 }, { id: 'chalk', label: 'Giz', hard: 0.8 }];
export const SIZES = [2, 6, 12, 24, 48, 96];
/** Desenho da ponta em um quadro de 100. */
export const tipShape = (tip: TipId) => (tip === 'square' ? 'M8 8H92V92H8Z' : tip === 'chisel' ? 'M8 74L74 8L92 26L26 92Z' : 'M50 4A46 46 0 1 1 49.9 4Z');
const seeded = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
const made = new Map<string, HTMLCanvasElement>();
/** Carimbo da ponta: a transparência diz quanto cada ponto é atingido. */
export const stampOf = ({ tip, hard }: Brush, px: number, color = '#000000'): HTMLCanvasElement => {
    const size = Math.max(1, Math.round(px)), key = `${tip}|${hard}|${size}|${color}`, old = made.get(key); if (old) return old;
    const canvas = document.createElement('canvas'), pad = 1, side = size + pad * 2; canvas.width = canvas.height = side; const g = canvas.getContext('2d')!, c = side / 2, r = size / 2; g.fillStyle = color;
    if (tip === 'spray' || tip === 'chalk') { const n = Math.min(1400, Math.round(size * (tip === 'spray' ? 2.4 : 9))); for (let i = 0; i < n; i++) { const a = seeded(i + 1) * Math.PI * 2, d = Math.sqrt(seeded(i + 501)) * r * (tip === 'spray' ? 0.98 : 0.94), dot = Math.max(0.6, size * (tip === 'spray' ? 0.014 : 0.03)); g.globalAlpha = tip === 'spray' ? 0.35 + hard * 0.6 : 0.4 + seeded(i + 900) * 0.6; g.beginPath(); g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, dot, 0, 7); g.fill(); } }
    else {
        const path = new Path2D(tipShape(tip)), k = size / (tip === 'square' ? 84 : 92), draw = (scale: number) => { g.setTransform(k * scale, 0, 0, k * scale, c - 50 * k * scale, c - 50 * k * scale); g.fill(path); };
        if (hard >= 0.99 || size < 4) draw(1);
        else if (tip === 'square' || tip === 'chisel') { const steps = 14; g.globalAlpha = 1 / steps; for (let i = 0; i < steps; i++) draw(Math.max(0.05, hard + (1 - hard) * ((i + 1) / steps))); }
        else { const fade = g.createRadialGradient(c, c, r * hard * 0.96, c, c, r); for (let i = 0; i <= 8; i++) { const t = i / 8, a = 1 - t * t * (3 - 2 * t); fade.addColorStop(t, color + Math.round(a * 255).toString(16).padStart(2, '0')); } g.fillStyle = color.length === 7 ? fade : color; g.beginPath(); g.arc(c, c, r, 0, 7); g.fill(); }
    }
    if (made.size > 40) made.clear(); made.set(key, canvas); return canvas;
};
/** Risco de um ponto a outro. Sem `source`, apaga; com ela, traz a imagem de volta; com `color`, pinta. Devolve a sobra de distância. */
export const strokeTo = (g: CanvasRenderingContext2D, brush: Brush, px: number, from: [number, number], to: [number, number], how: { erase?: boolean; source?: CanvasImageSource; color?: string }) => {
    const stamp = stampOf(brush, px, how.color || '#000000'), side = stamp.width, len = Math.hypot(to[0] - from[0], to[1] - from[1]), gap = Math.max(0.5, px * (brush.tip === 'spray' ? 0.22 : brush.tip === 'soft' ? 0.14 : 0.08)), n = Math.max(1, Math.ceil(len / gap)); let ink = stamp;
    g.save(); g.globalAlpha = brush.tip === 'soft' || brush.hard < 0.6 ? Math.min(1, brush.power * 0.6 + (brush.power >= 1 ? 0.2 : 0)) : brush.power; g.globalCompositeOperation = how.erase ? 'destination-out' : 'source-over'; const old = g.getTransform();
    for (let i = 1; i <= n; i++) {
        const x = from[0] + ((to[0] - from[0]) * i) / n, y = from[1] + ((to[1] - from[1]) * i) / n;
        if (how.source) { ink = document.createElement('canvas'); ink.width = ink.height = side; const t = ink.getContext('2d')!; t.drawImage(how.source, -(x - side / 2), -(y - side / 2)); t.globalCompositeOperation = 'destination-in'; t.drawImage(stamp, 0, 0); }
        if (brush.tip === 'spray') { g.translate(x, y); g.rotate(seeded(x * 3.1 + y) * 6.28); g.drawImage(ink, -side / 2, -side / 2); g.setTransform(old); } else g.drawImage(ink, x - side / 2, y - side / 2);
    }
    g.restore();
};
