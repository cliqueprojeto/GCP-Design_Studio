/** Fundo dos slides: cores e degradês prontos e ajuste do texto para continuar legível. */
import { boundsOf, contentOf, within } from './geometry';
import { contrast, ensure, fromHsl, hsl, isHex, mix, readable, styleOf } from './palette';
import type { CanvasData, CanvasNode, DeckStyle, TextBack } from './types';

const HUES: [string, number, number][] = [['Cinza', 220, 0.1], ['Azul', 217, 0.8], ['Índigo', 243, 0.7], ['Roxo', 272, 0.68], ['Rosa', 330, 0.72], ['Vermelho', 2, 0.72], ['Laranja', 24, 0.85], ['Amarelo', 45, 0.88], ['Lima', 82, 0.6], ['Verde', 150, 0.6], ['Turquesa', 176, 0.65], ['Ciano', 198, 0.78]];
const TONES: [string, number][] = [['muito claro', 0.96], ['claro', 0.88], ['suave', 0.74], ['vivo', 0.52], ['forte', 0.36], ['escuro', 0.2], ['muito escuro', 0.1]];
/** Cada linha é um tom, do mais claro ao mais escuro. */
export const SOLIDS = TONES.map(([tone, l]) => HUES.map(([name, h, s]) => ({ color: fromHsl(h, s, l), label: `${name} ${tone}` })));
export const GRADIENTS: [string, string, string][] = [
    ['Aurora', '#7c3aed', '#22d3ee'], ['Pôr do sol', '#f97316', '#db2777'], ['Oceano', '#0ea5e9', '#1e3a8a'], ['Mata', '#15803d', '#a3e635'], ['Palco', '#1e1b4b', '#7e22ce'], ['Noite', '#0f172a', '#334155'],
    ['Vinho', '#4a0f24', '#be123c'], ['Ouro', '#f59e0b', '#fde68a'], ['Pêssego', '#ffe4d1', '#ffc2d1'], ['Céu', '#e0f2fe', '#c7d2fe'], ['Menta', '#d1fae5', '#a5f3fc'], ['Lavanda', '#ede9fe', '#fbcfe8'],
    ['Petróleo', '#083344', '#0f766e'], ['Brasa', '#1c0b08', '#c2410c'], ['Grafite', '#18181b', '#52525b'], ['Marinho', '#0a1f44', '#2563eb'], ['Uva', '#3b0f53', '#c026d3'], ['Areia', '#f6eee6', '#e2c9a6'], ['Neblina', '#ffffff', '#dfe5ee'], ['Floresta', '#052e1a', '#166534'],
];
/** Muda o fundo dos slides indicados e, se pedido, o texto que perderia a leitura. */
export const paintSlides = (data: CanvasData, ids: Set<string>, patch: Partial<CanvasNode>, adjust = true): CanvasData => {
    const frames = data.nodes.filter(n => n.kind === 'frame' && ids.has(n.id)).map(n => ({ ...n, ...patch })), done = new Map<string, CanvasNode>(frames.map(n => [n.id, n]));
    if (adjust) frames.forEach(frame => {
        if (!isHex(frame.color) || frame.bgImage) return;
        const bg = frame.fill === 'gradient' && isHex(frame.color2) ? mix(frame.color, frame.color2!, 0.5) : frame.color, items = contentOf(data.nodes, frame);
        // Cartões e enfeites suaves do estilo acompanham o fundo novo.
        const soft = mix(bg, styleOf(data).accent, 0.16), seen: CanvasNode[] = [];
        items.forEach(n => {
            if (n.kind === 'shape' && n.role === 'soft' && isHex(n.color) && patch.color) { const next = { ...n, color: soft }; done.set(n.id, next); seen.push(next); return; }
            // O texto é conferido contra o que está atrás dele: forma, imagem ou o próprio fundo.
            const behind = [...seen].reverse().find(o => (o.kind === 'image' || (o.kind === 'shape' && isHex(o.color) && (o.opacity ?? 1) > 0.5)) && within(n, o) && o.w * o.h > n.w * n.h * 0.7);
            seen.push(n);
            if (n.kind !== 'text' || !isHex(n.color) || behind?.kind === 'image' || behind?.fill) return;
            const on = behind ? behind.color : bg, faded = n.role === 'muted';
            if (contrast(n.color, on) >= 4.5) return;
            const [, s, l] = hsl(n.color), neutral = s < 0.3 || l < 0.2 || l > 0.9;
            done.set(n.id, { ...n, color: neutral ? ensure(mix(readable(on), on, faded ? 0.28 : 0.03), on, 4.6) : ensure(n.color, on, 4.6) });
        });
    });
    return { ...data, nodes: data.nodes.map(n => done.get(n.id) || n) };
};
/** Estilo de uma apresentação que serve de referência, mesmo quando ela não tem um gravado. */
export const styleFrom = (data: CanvasData, fallback: DeckStyle, name: string): DeckStyle => {
    if (data.style) return { ...data.style, label: name };
    const count = (list: (string | undefined)[]) => { const map = new Map<string, number>(); list.forEach(v => { if (v) map.set(v, (map.get(v) || 0) + 1); }); return [...map].sort((a, b) => b[1] - a[1]).map(([v]) => v); };
    const texts = data.nodes.filter(n => n.kind === 'text'), big = texts.filter(n => (n.fontSize || 0) >= 34), bg = count(data.nodes.filter(n => n.kind === 'frame').map(n => n.color)).find(isHex) || fallback.bg, inks = count(texts.map(n => n.color)).filter(isHex), fills = count(data.nodes.filter(n => ['shape', 'icon', 'button'].includes(n.kind)).map(n => n.color)).filter(c => isHex(c) && c !== bg);
    const ink = ensure(inks[0] || fallback.ink, bg, 7), accent = fills[0] || inks[1] || fallback.accent;
    return { ...fallback, id: `ref-${name}`, label: name, bg, ink, muted: ensure(inks.find(c => c !== inks[0]) || mix(ink, bg, 0.4), bg, 4.5), accent, accent2: fills[1] || fallback.accent2, soft: mix(bg, accent, 0.12), onAccent: contrast('#ffffff', accent) >= 4 ? '#ffffff' : '#111827', head: count(big.map(n => n.font))[0] || fallback.head, body: count(texts.filter(n => (n.fontSize || 0) < 34).map(n => n.font))[0] || fallback.body };
};

// ---------------------------------------------------------------- copiar e colar estilo

const FILL = ['color', 'color2', 'role', 'fill', 'alpha', 'strokeColor', 'strokeW', 'strokeDash', 'strokeAlpha', 'corner'] as const, WORDS = ['font', 'fontRole', 'fontSize', 'bold', 'italic', 'underline', 'strike', 'upper', 'align', 'valign', 'letter', 'lh', 'effect'] as const, BOTH = ['shadow', 'opacity'] as const, PHOTO = ['brightness', 'contrast', 'saturate', 'hue', 'sepia', 'gray', 'blur', 'warm', 'duo', 'radius', 'border', 'borderColor', 'mask', 'frame', 'frameColor'] as const;
/** Só a aparência do elemento, para colar em outros. */
export const takeLook = (n: CanvasNode): CanvasNode => JSON.parse(JSON.stringify({ ...n, id: '', x: 0, y: 0, text: undefined, rich: undefined, src: undefined, notes: undefined, link: undefined, g: undefined, table: n.table && { ...n.table, columns: [], rows: [], cells: undefined }, chart: n.chart && { ...n.chart, items: [] }, mosaic: n.mosaic && { ...n.mosaic, items: [] }, qr: n.qr && { ...n.qr, data: '', fields: {} } }));
const TEXTS = ['text', 'shape', 'note', 'button'];
export const giveLook = (from: CanvasNode, n: CanvasNode): CanvasNode => {
    const next: any = { ...n }, same = from.kind === n.kind, copy = (keys: readonly string[], reset = true) => keys.forEach(k => { const v = (from as any)[k]; if (v !== undefined || reset) next[k] = v; }), written = TEXTS.includes(from.kind) && TEXTS.includes(n.kind);
    if (n.kind === 'frame' || from.kind === 'frame') { if (same) copy(['color', 'color2', 'role', 'fill', 'alpha', 'bgImage', 'bgDim']); return next; }
    copy(BOTH); if (written) { copy(WORDS, same); next.rich = undefined; }
    if (same) { copy(FILL); if (n.kind === 'text') { const d = (from.back?.pad || 0) - (n.back?.pad || 0); Object.assign(next, { back: from.back, x: n.x - d, y: n.y - d, w: n.w + d * 2, h: n.h + d * 2 }); } else copy(['textColor', 'textRole']); copy(['stroke', 'button'], false); }
    else if (from.kind === 'text' && written) Object.assign(next, { textColor: from.color, textRole: from.role });
    else if (n.kind === 'text' && written) Object.assign(next, from.textColor ? { color: from.textColor, role: from.textRole } : {});
    else if (!TEXTS.includes(n.kind) || !TEXTS.includes(from.kind)) { if (!['image', 'text', 'table', 'mosaic'].includes(n.kind) && !['image', 'text', 'mosaic'].includes(from.kind)) copy(['color', 'role'], false); } else copy(FILL);
    if (same && n.kind === 'image') { next.img = { ...n.img }; PHOTO.forEach(k => { next.img[k] = (from.img as any)?.[k]; }); }
    if (same && n.table && from.table) next.table = { ...n.table, look: from.table.look, line: from.table.line, gap: from.table.gap }; if (same && n.chart && from.chart) next.chart = { ...n.chart, colors: from.chart.colors, vary: from.chart.vary, grid: from.chart.grid, legend: from.chart.legend, labels: from.chart.labels };
    if (same && n.mosaic && from.mosaic) next.mosaic = { ...n.mosaic, gap: from.mosaic.gap, edge: from.mosaic.edge, radius: from.mosaic.radius, mask: from.mosaic.mask }; if (same && n.qr && from.qr) next.qr = { ...n.qr, dot: from.qr.dot, eye: from.qr.eye, eyeColor: from.qr.eyeColor, bg: from.qr.bg, tint: from.qr.tint };
    return next;
};
/** Cor colhida com o conta-gotas, no lugar que faz sentido em cada elemento. */
export const giveColor = (n: CanvasNode, color: string): CanvasNode => (n.kind === 'image' ? { ...n, img: { ...n.img, ...(n.img?.frame ? { frameColor: color } : { borderColor: color, border: n.img?.border || 6 }) } } : { ...n, color, role: undefined, ...(n.kind === 'text' ? { rich: n.rich?.map(p => ({ ...p, runs: p.runs.map(r => ({ ...r, c: undefined })) })) } : { fill: n.fill === 'gradient' ? undefined : n.fill }) });
/** Fundo da caixa de texto. A folga cresce para fora: o texto não sai do lugar. */
export const giveBack = (n: CanvasNode, patch: Partial<TextBack> | null): CanvasNode => { const back = patch ? { color: 'transparent', pad: 14, radius: 8, ...n.back, ...patch } : undefined, empty = !back || (back.color === 'transparent' && !(back.lineW && back.line)), d = (empty ? 0 : back!.pad || 0) - (n.back?.pad || 0); return { ...n, back: empty ? undefined : back, x: n.x - d, y: n.y - d, w: n.w + d * 2, h: n.h + d * 2 }; };

// ---------------------------------------------------------------- inverter e cores do desenho
/** Espelha os elementos. Vários de uma vez são espelhados como um conjunto: cada um troca de lado. */
export const flipNodes = (nodes: CanvasNode[], axis: 'x' | 'y'): CanvasNode[] => {
    const box = nodes.length > 1 ? boundsOf(nodes) : null, other = axis === 'x' ? 'y' : 'x';
    return nodes.map(n => {
        const at = box ? { [axis]: axis === 'x' ? box.x * 2 + box.w - n.x - n.w : box.y * 2 + box.h - n.y - n.h, ...(n.rot ? { rot: -n.rot } : {}) } : {}, next = { ...n, ...at } as CanvasNode;
        if (n.kind === 'image') { const key = axis === 'x' ? 'flipX' : 'flipY'; return { ...next, img: { ...n.img, [key]: n.img?.[key] ? undefined : true } }; }
        if (!['shape', 'icon', 'draw'].includes(n.kind)) return next;
        const has = Boolean(n.flip?.includes(axis)), keep = Boolean(n.flip?.includes(other)), x = axis === 'x' ? !has : keep, y = axis === 'y' ? !has : keep;
        return { ...next, flip: x && y ? 'xy' : x ? 'x' : y ? 'y' : undefined };
    });
};
