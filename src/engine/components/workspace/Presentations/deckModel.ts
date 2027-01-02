/**
 * Apresentações: cada moldura da Lousa é um slide. Sem React, sem Firebase e sem a biblioteca de desenho,
 * para poder ser testado e reaproveitado no servidor.
 */
export const SLIDE_W = 1280, SLIDE_H = 720;
const GAP = 260, COLUMNS = 5;

export type DeckTransition = 'fly' | 'smooth' | 'fade' | 'slide' | 'up' | 'cover' | 'wipe' | 'dark' | 'zoom' | 'iris' | 'none';
export const TRANSITION_LABEL: Record<DeckTransition, string> = { fly: 'Voo contínuo', smooth: 'Deslocamento suave', fade: 'Esmaecer', slide: 'Deslizar', up: 'Empurrar para cima', cover: 'Cobrir', wipe: 'Revelar', dark: 'Passar pelo escuro', zoom: 'Aproximar', iris: 'Círculo', none: 'Sem transição' };
export type TimerMode = 'off' | 'up' | 'down';

export interface SlideMeta { notes?: string; transition?: DeckTransition; duration?: number; hidden?: boolean }
export interface DeckSettings { order: string[]; slides: Record<string, SlideMeta>; transition: DeckTransition; duration: number; timer: { mode: TimerMode; minutes: number }; theme: string }
/** Elemento da Lousa (formato do Excalidraw). */
export type DeckElement = { id: string; type: string; x: number; y: number; width: number; height: number; frameId?: string | null; isDeleted?: boolean; customData?: Record<string, any>; [key: string]: any };
export interface Box { x: number; y: number; width: number; height: number }

const clamp = (value: unknown, min: number, max: number, fallback: number) => { const n = Number(value); return Number.isFinite(n) && value !== null && value !== '' ? Math.min(max, Math.max(min, n)) : fallback; };
const transitionOf = (value: unknown) => (typeof value === 'string' && value in TRANSITION_LABEL ? value as DeckTransition : undefined);

/** Lê os ajustes gravados, aceitando campos ausentes ou de versões futuras. */
export const parseDeck = (raw: unknown): DeckSettings => {
    const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<DeckSettings>;
    const slides: Record<string, SlideMeta> = {};
    Object.entries(data.slides && typeof data.slides === 'object' ? data.slides : {}).forEach(([id, meta]) => { if (meta && typeof meta === 'object') slides[id] = { ...meta, transition: transitionOf(meta.transition) }; });
    const mode = data.timer?.mode;
    return {
        order: Array.isArray(data.order) ? data.order.filter(id => typeof id === 'string') : [], slides,
        transition: transitionOf(data.transition) || 'fly', duration: clamp(data.duration, 0.2, 5, 1.2),
        timer: { mode: mode === 'up' || mode === 'down' ? mode : 'off', minutes: clamp(data.timer?.minutes, 1, 600, 15) },
        theme: DECK_THEMES.some(theme => theme.id === data.theme) ? data.theme! : DECK_THEMES[0].id,
    };
};

// ---------------------------------------------------------------- slides

export const isFrame = (el: DeckElement) => el.type === 'frame' || el.type === 'magicframe';
/** Molduras na ordem escolhida; as novas entram no fim, da esquerda para a direita e de cima para baixo. */
export const slidesOf = (elements: readonly DeckElement[], order: string[] = []): DeckElement[] => {
    const rank = new Map(order.map((id, i) => [id, i]));
    return elements.filter(el => isFrame(el) && !el.isDeleted).sort((a, b) => {
        const [ra, rb] = [rank.get(a.id) ?? Infinity, rank.get(b.id) ?? Infinity];
        if (ra !== rb) return ra - rb;
        return Math.abs(a.y - b.y) > Math.min(a.height, b.height) / 2 ? a.y - b.y : a.x - b.x;
    });
};
export const slideTitle = (frame: DeckElement, index: number) => String(frame.name || '').trim() || `Slide ${index + 1}`;

const contains = (box: Box, el: Box) => { const cx = el.x + el.width / 2, cy = el.y + el.height / 2; return cx >= box.x && cx <= box.x + box.width && cy >= box.y && cy <= box.y + box.height; };
/** Conteúdo do slide, na ordem de desenho. Elementos soltos por cima da moldura também contam. */
export const slideElements = (elements: readonly DeckElement[], frame: DeckElement) => {
    const inside = elements.filter(el => !el.isDeleted && !isFrame(el) && (el.frameId === frame.id || (!el.frameId && contains(frame, el))));
    const ids = new Set(inside.map(el => el.id));
    return elements.filter(el => ids.has(el.id) || (!el.isDeleted && el.containerId && ids.has(el.containerId)));
};

export const moveInOrder = (ids: string[], id: string, to: number) => {
    const rest = ids.filter(item => item !== id);
    rest.splice(Math.max(0, Math.min(rest.length, to)), 0, id);
    return rest;
};

/** Próximo espaço livre da grade de slides. */
export const nextSlot = (elements: readonly DeckElement[], skip = 0): { x: number; y: number } => {
    const used = elements.filter(el => !el.isDeleted);
    let left = skip;
    for (let i = 0; ; i++) {
        const slot = { x: (i % COLUMNS) * (SLIDE_W + GAP), y: Math.floor(i / COLUMNS) * (SLIDE_H + GAP), width: SLIDE_W, height: SLIDE_H };
        if (used.some(el => el.x < slot.x + slot.width && el.x + el.width > slot.x && el.y < slot.y + slot.height && el.y + el.height > slot.y)) continue;
        if (!left--) return { x: slot.x, y: slot.y };
    }
};

let counter = 0;
export const newElementId = () => `s${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** Copia elementos com identificadores novos, preservando grupos, textos dentro de formas e conectores. */
export const cloneElements = (elements: readonly DeckElement[], dx: number, dy: number): { elements: DeckElement[]; ids: Map<string, string> } => {
    const ids = new Map(elements.map(el => [el.id, newElementId()]));
    const groups = new Map<string, string>();
    const group = (id: string) => { if (!groups.has(id)) groups.set(id, newElementId()); return groups.get(id)!; };
    const binding = (value: any) => (value?.elementId && ids.has(value.elementId) ? { ...value, elementId: ids.get(value.elementId) } : null);
    return {
        ids,
        elements: elements.map(el => {
            const { index: _index, ...copy } = el;
            return {
                ...copy, id: ids.get(el.id)!, x: el.x + dx, y: el.y + dy, version: 1, versionNonce: Math.floor(Math.random() * 2 ** 31),
                groupIds: (el.groupIds || []).map(group),
                frameId: el.frameId ? ids.get(el.frameId) ?? null : null,
                ...(el.containerId !== undefined ? { containerId: el.containerId ? ids.get(el.containerId) ?? null : null } : {}),
                boundElements: (el.boundElements || []).filter((b: any) => ids.has(b.id)).map((b: any) => ({ ...b, id: ids.get(b.id) })),
                ...('startBinding' in el ? { startBinding: binding(el.startBinding), endBinding: binding(el.endBinding) } : {}),
            };
        }),
    };
};

// ---------------------------------------------------------------- câmera

/** Trajeto contínuo entre dois enquadramentos: afasta, percorre e aproxima (van Wijk e Nuij, 2003). */
export const flight = (from: Box, to: Box) => {
    const rho = 1.25, rho2 = rho * rho;
    const [ux0, uy0, w0] = [from.x + from.width / 2, from.y + from.height / 2, from.width];
    const [ux1, uy1, w1] = [to.x + to.width / 2, to.y + to.height / 2, to.width];
    const dx = ux1 - ux0, dy = uy1 - uy0, d2 = dx * dx + dy * dy;
    const at = (cx: number, cy: number, w: number, t: number): Box => { const h = w * (from.height / from.width * (1 - t) + to.height / to.width * t); return { x: cx - w / 2, y: cy - h / 2, width: w, height: h }; };
    if (d2 < 1e-6) return (t: number) => at(ux0 + dx * t, uy0 + dy * t, w0 * (w1 / w0) ** t, t);
    const d1 = Math.sqrt(d2);
    const b0 = (w1 * w1 - w0 * w0 + rho2 * rho2 * d2) / (2 * w0 * rho2 * d1), b1 = (w1 * w1 - w0 * w0 - rho2 * rho2 * d2) / (2 * w1 * rho2 * d1);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1), S = (r1 - r0) / rho;
    return (t: number) => {
        if (t >= 1) return at(ux1, uy1, w1, 1);
        const s = t * S, c = Math.cosh(r0), u = w0 / (rho2 * d1) * (c * Math.tanh(rho * s + r0) - Math.sinh(r0));
        return at(ux0 + u * dx, uy0 + u * dy, w0 * c / Math.cosh(rho * s + r0), t);
    };
};
export const straight = (from: Box, to: Box) => (t: number): Box => { const m = (a: number, b: number) => a + (b - a) * t; return { x: m(from.x, to.x), y: m(from.y, to.y), width: m(from.width, to.width), height: m(from.height, to.height) }; };
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export const clockText = (seconds: number) => {
    const total = Math.floor(Math.abs(seconds)), h = Math.floor(total / 3600), pad = (n: number) => String(n).padStart(2, '0');
    return `${seconds < 0 && total ? '-' : ''}${h ? `${h}:` : ''}${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
};

// ---------------------------------------------------------------- temas

export interface DeckTheme { id: string; label: string; bg: string; ink: string; muted: string; accent: string; soft: string; onAccent: string }
export const DECK_THEMES: DeckTheme[] = [
    { id: 'claro', label: 'Claro', bg: '#ffffff', ink: '#0f172a', muted: '#64748b', accent: '#4f46e5', soft: '#eef2ff', onAccent: '#ffffff' },
    { id: 'violeta', label: 'Violeta', bg: '#1e1b4b', ink: '#f5f3ff', muted: '#c4b5fd', accent: '#a78bfa', soft: '#312e81', onAccent: '#1e1b4b' },
    { id: 'noite', label: 'Noite', bg: '#0f172a', ink: '#f8fafc', muted: '#94a3b8', accent: '#38bdf8', soft: '#1e293b', onAccent: '#0f172a' },
    { id: 'palco', label: 'Palco', bg: '#18181b', ink: '#fafafa', muted: '#a1a1aa', accent: '#f59e0b', soft: '#27272a', onAccent: '#18181b' },
    { id: 'papel', label: 'Papel', bg: '#faf7f0', ink: '#292524', muted: '#78716c', accent: '#b45309', soft: '#f1e9da', onAccent: '#ffffff' },
    { id: 'mata', label: 'Mata', bg: '#f0fdf4', ink: '#14532d', muted: '#4d7c5f', accent: '#15803d', soft: '#dcfce7', onAccent: '#ffffff' },
];
export const themeById = (id?: string) => DECK_THEMES.find(theme => theme.id === id) || DECK_THEMES[0];
type Role = 'bg' | 'ink' | 'muted' | 'accent' | 'soft' | 'onAccent';

/** Troca as cores do que veio de modelos e conteúdo puxado. O que a pessoa coloriu à mão não muda. */
export const applyTheme = (elements: readonly DeckElement[], from: DeckTheme, to: DeckTheme): DeckElement[] => elements.map(el => {
    const role = el.customData?.role as Role | undefined;
    if (!role || el.isDeleted || !(role in to)) return el as DeckElement;
    const key = el.type === 'text' || el.type === 'line' || el.type === 'arrow' ? 'strokeColor' : 'backgroundColor';
    if (el[key] !== from[role] || el[key] === to[role]) return el as DeckElement;
    return { ...el, [key]: to[role], version: (el.version || 1) + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) };
});

// ---------------------------------------------------------------- montagem dos slides

export interface SlideTable { columns: string[]; rows: string[][]; /** Colunas alinhadas à direita. */ right?: number[]; footer?: string[] }
export interface SlideSpec {
    layout: 'cover' | 'section' | 'bullets' | 'columns' | 'cards' | 'table' | 'bars' | 'image' | 'quote' | 'blank';
    title?: string; subtitle?: string; items?: string[]; columns?: { title: string; items: string[] }[]; cards?: { value: string; label: string }[];
    table?: SlideTable; bars?: { label: string; value: number; text: string }[];
    image?: { fileId: string; width: number; height: number }; notes?: string;
    /** Origem do conteúdo: vira a linha de referência no rodapé, com link. */
    source?: { label: string; href?: string };
}

const FONT = 6; // Nunito, na biblioteca de desenho
const shape = (type: string, x: number, y: number, width: number, height: number, extra: Record<string, any> = {}): DeckElement => ({
    id: newElementId(), type, x, y, width, height, strokeColor: 'transparent', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid',
    roughness: 0, opacity: 100, angle: 0, groupIds: [], roundness: null, boundElements: [], link: null, locked: false, ...extra,
});
const paint = (theme: DeckTheme, role: Role, x: number, y: number, w: number, h: number, extra: Record<string, any> = {}) =>
    shape('rectangle', x, y, w, h, { backgroundColor: theme[role], customData: { role }, ...extra });
const text = (theme: DeckTheme, role: Role, value: string, x: number, y: number, width: number, fontSize: number, extra: Record<string, any> = {}) =>
    shape('text', x, y, width, fontSize * 1.35, { text: value, originalText: value, fontSize, fontFamily: FONT, textAlign: 'left', verticalAlign: 'top', lineHeight: 1.35, containerId: null, autoResize: false, strokeColor: theme[role], customData: { role }, ...extra });
const rule = (theme: DeckTheme, role: Role, x: number, y: number, width: number) =>
    shape('line', x, y, width, 0, { strokeColor: theme[role], points: [[0, 0], [width, 0]], customData: { role } });

/** Linhas estimadas de um texto: usado só para escolher tamanho de letra e quebrar em mais slides. */
export const estimateLines = (value: string, width: number, fontSize: number) => value.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length * fontSize * 0.54 / width)), 0);
const shorten = (value: string, max: number) => { const clean = value.replace(/\s+/g, ' ').trim(); return clean.length > max ? `${clean.slice(0, Math.max(1, max - 1)).trimEnd()}…` : clean; };
const fitSize = (value: string, width: number, height: number, sizes: number[]) => sizes.find(size => estimateLines(value, width, size) * size * 1.35 <= height) || sizes[sizes.length - 1];

const list = (theme: DeckTheme, items: string[], x: number, y: number, width: number, height: number) => {
    const size = [30, 26, 23, 20, 18, 16].find(s => items.reduce((sum, item) => sum + estimateLines(item, width - 40, s) * s * 1.35 + s * 0.55, 0) <= height) || 16;
    let top = y;
    return items.flatMap(item => {
        const at = top;
        top += estimateLines(item, width - 40, size) * size * 1.35 + size * 0.55;
        const dot = size * 0.34;
        return [shape('ellipse', x, at + size * 0.52, dot, dot, { backgroundColor: theme.accent, customData: { role: 'accent' } }), text(theme, 'ink', item, x + 32, at, width - 32, size)];
    });
};

const table = (theme: DeckTheme, data: SlideTable, x: number, y: number, width: number, height: number) => {
    const all = [data.columns, ...data.rows, ...(data.footer ? [data.footer] : [])];
    const weight = data.columns.map((_, c) => Math.min(34, Math.max(7, ...all.map(row => (row[c] || '').length))));
    const sum = weight.reduce((a, b) => a + b, 0);
    const rowHeight = Math.min(58, height / all.length), size = Math.min(20, Math.max(12, rowHeight * 0.4));
    const out: DeckElement[] = [paint(theme, 'accent', x, y, width, rowHeight, { roundness: { type: 3 } })];
    all.forEach((row, r) => {
        const top = y + r * rowHeight, header = r === 0, footer = Boolean(data.footer) && r === all.length - 1;
        if (footer) out.push(paint(theme, 'soft', x, top, width, rowHeight));
        else if (r > 1) out.push(rule(theme, 'soft', x, top, width));
        let left = x;
        data.columns.forEach((_, c) => {
            const w = width * weight[c] / sum, value = shorten(row[c] || '', Math.max(3, Math.floor((w - 24) / (size * 0.56))));
            if (value) out.push(text(theme, header ? 'onAccent' : 'ink', value, left + 12, top + (rowHeight - size * 1.35) / 2, w - 24, size, { textAlign: data.right?.includes(c) ? 'right' : 'left' }));
            left += w;
        });
    });
    return out;
};

/** Elementos de um slide na posição indicada. A moldura vai por último, como a Lousa espera. */
export const buildSlide = (spec: SlideSpec, theme: DeckTheme, at: { x: number; y: number }): { frame: DeckElement; elements: DeckElement[]; notes?: string } => {
    const { x, y } = at, M = 88, W = SLIDE_W - M * 2, left = x + M;
    const out: DeckElement[] = [paint(theme, 'bg', x, y, SLIDE_W, SLIDE_H, { locked: true })];
    const heading = () => { if (!spec.title) return y + 72; out.push(paint(theme, 'accent', left, y + 62, 56, 7, { roundness: { type: 3 } })); const size = fitSize(spec.title, W, 110, [44, 38, 32, 28]); out.push(text(theme, 'ink', spec.title, left, y + 82, W, size)); return y + 82 + estimateLines(spec.title, W, size) * size * 1.35 + 26; };
    const bottom = y + SLIDE_H - (spec.source ? 84 : 60);
    if (spec.layout === 'cover' || spec.layout === 'section') {
        const title = spec.title || 'Título', size = fitSize(title, W - 60, 300, spec.layout === 'cover' ? [76, 64, 54, 44, 36] : [60, 50, 42, 34]);
        const height = estimateLines(title, W - 60, size) * size * 1.35, top = y + (SLIDE_H - height) / 2 - (spec.subtitle ? 40 : 0);
        if (spec.layout === 'cover') out.push(shape('ellipse', x + SLIDE_W - 300, y + 40, 220, 220, { backgroundColor: theme.soft, customData: { role: 'soft' } }), shape('ellipse', x + SLIDE_W - 190, y + 190, 110, 110, { backgroundColor: theme.accent, customData: { role: 'accent' } }));
        else out.push(paint(theme, 'soft', x, y, 28, SLIDE_H));
        out.push(paint(theme, 'accent', left, top - 34, 96, 10, { roundness: { type: 3 } }), text(theme, 'ink', title, left, top, W - 60, size));
        if (spec.subtitle) out.push(text(theme, 'muted', spec.subtitle, left, top + height + 20, W - 60, 28));
    } else if (spec.layout === 'quote') {
        const value = spec.title || 'Escreva aqui a frase em destaque', size = fitSize(value, W - 80, 340, [54, 46, 38, 32, 26]);
        const height = estimateLines(value, W - 80, size) * size * 1.35, top = y + (SLIDE_H - height) / 2 - 20;
        out.push(paint(theme, 'accent', left, top, 10, height, { roundness: { type: 3 } }), text(theme, 'ink', value, left + 48, top, W - 80, size));
        if (spec.subtitle) out.push(text(theme, 'muted', spec.subtitle, left + 48, top + height + 22, W - 80, 24));
    } else if (spec.layout !== 'blank') {
        const top = heading(), height = bottom - top;
        if (spec.layout === 'bullets') out.push(...list(theme, spec.items || [], left, top, W, height));
        if (spec.layout === 'columns') {
            const columns = spec.columns || [], gap = 28, w = (W - gap * (columns.length - 1)) / Math.max(1, columns.length);
            columns.forEach((column, i) => { const cx = left + i * (w + gap); out.push(paint(theme, 'soft', cx, top, w, height, { roundness: { type: 3 } }), text(theme, 'accent', column.title, cx + 24, top + 22, w - 48, 26), ...list(theme, column.items, cx + 24, top + 78, w - 48, height - 100)); });
        }
        if (spec.layout === 'cards') {
            const cards = spec.cards || [], per = cards.length > 4 ? 3 : Math.max(1, cards.length), rows = Math.ceil(cards.length / per) || 1, gap = 28;
            const w = (W - gap * (per - 1)) / per, h = Math.min(320, (height - gap * (rows - 1)) / rows);
            cards.forEach((card, i) => {
                const cx = left + (i % per) * (w + gap), cy = top + Math.floor(i / per) * (h + gap), size = fitSize(card.value, w - 48, 72, [50, 42, 36, 30, 24, 20]);
                out.push(paint(theme, 'soft', cx, cy, w, h, { roundness: { type: 3 } }), text(theme, 'accent', card.value, cx + 24, cy + h / 2 - size * 1.1, w - 48, size), text(theme, 'muted', card.label, cx + 24, cy + h / 2 + 18, w - 48, 20));
            });
        }
        if (spec.layout === 'table' && spec.table) out.push(...table(theme, spec.table, left, top, W, height));
        if (spec.layout === 'bars') {
            const bars = spec.bars || [], max = Math.max(1e-9, ...bars.map(bar => Math.abs(bar.value))), h = Math.min(66, height / Math.max(1, bars.length)), size = Math.min(20, h * 0.36);
            bars.forEach((bar, i) => {
                const cy = top + i * h, track = W - 340 - 210;
                out.push(text(theme, 'ink', shorten(bar.label, 34), left, cy + (h - size * 1.35) / 2, 320, size), paint(theme, 'soft', left + 340, cy + h * 0.22, track, h * 0.56, { roundness: { type: 3 } }),
                    paint(theme, 'accent', left + 340, cy + h * 0.22, Math.max(6, track * Math.abs(bar.value) / max), h * 0.56, { roundness: { type: 3 } }), text(theme, 'ink', bar.text, left + W - 200, cy + (h - size * 1.35) / 2, 200, size, { textAlign: 'right' }));
            });
        }
        if (spec.layout === 'image' && spec.image) {
            const scale = Math.min(W / spec.image.width, height / spec.image.height), w = spec.image.width * scale, h = spec.image.height * scale;
            out.push(shape('image', left + (W - w) / 2, top + (height - h) / 2, w, h, { fileId: spec.image.fileId, status: 'saved', scale: [1, 1] }));
        }
    }
    if (spec.source) out.push(text(theme, 'muted', `Fonte: ${shorten(spec.source.label, 90)}`, left, y + SLIDE_H - 50, W, 16, spec.source.href ? { link: spec.source.href } : {}));
    const frame = shape('frame', x, y, SLIDE_W, SLIDE_H, { name: spec.title ? shorten(spec.title, 60) : null, strokeColor: '#bbb', customData: undefined });
    out.forEach(el => { el.frameId = frame.id; });
    return { frame, elements: [...out, frame], notes: spec.notes };
};

/** Vários slides de uma vez, nos próximos espaços livres da grade. */
export const buildSlides = (specs: SlideSpec[], theme: DeckTheme, existing: readonly DeckElement[] = []) => {
    const all: DeckElement[] = [], slides: Record<string, SlideMeta> = {}, order: string[] = [];
    specs.forEach(spec => {
        const built = buildSlide(spec, theme, nextSlot([...existing, ...all.filter(isFrame)]));
        all.push(...built.elements); order.push(built.frame.id);
        if (built.notes) slides[built.frame.id] = { notes: built.notes };
    });
    return { elements: all, order, slides };
};

/** Divide listas e tabelas longas em slides de continuação. */
export const paginate = (spec: SlideSpec): SlideSpec[] => {
    const part = (n: number, total: number) => (total > 1 ? { ...spec, title: `${spec.title || 'Continuação'} (${n + 1}/${total})`, notes: n ? undefined : spec.notes } : spec);
    if (spec.layout === 'table' && spec.table) {
        // Tabelas largas: a primeira coluna se repete como referência.
        const { columns, rows, right = [], footer } = spec.table, groups: number[][] = [];
        if (columns.length <= 7) groups.push(columns.map((_, i) => i));
        else for (let i = 1; i < columns.length; i += 6) groups.push([0, ...columns.map((_, c) => c).slice(i, i + 6)]);
        const chunks: SlideTable[] = [];
        groups.forEach(group => {
            const pick = (row: string[]) => group.map(c => row[c] ?? '');
            for (let i = 0; i === 0 || i < rows.length; i += 10) chunks.push({ columns: pick(columns), rows: rows.slice(i, i + 10).map(pick), right: group.flatMap((c, k) => (right.includes(c) ? [k] : [])), footer: footer && i + 10 >= rows.length ? pick(footer) : undefined });
        });
        return chunks.map((chunk, n) => ({ ...part(n, chunks.length), table: chunk }));
    }
    if (spec.layout === 'bullets' && spec.items) {
        const chunks: string[][] = [[]];
        let used = 0;
        spec.items.flatMap(splitLong).forEach(item => {
            const lines = estimateLines(item, 1060, 24) + 0.5;
            if (used && used + lines > 13) { chunks.push([]); used = 0; }
            chunks[chunks.length - 1].push(item); used += lines;
        });
        return chunks.map((items, n) => ({ ...part(n, chunks.length), items }));
    }
    return [spec];
};
/** Parágrafo longo demais para um slide: quebra em frases. */
const splitLong = (value: string): string[] => {
    if (value.length <= 520) return [value];
    const out: string[] = [];
    (value.match(/[^.!?]+[.!?]*\s*/g) || [value]).forEach(sentence => {
        for (let rest = sentence; rest; rest = rest.slice(520)) {
            const piece = rest.slice(0, 520);
            if (out.length && out[out.length - 1].length + piece.length <= 520) out[out.length - 1] += piece; else out.push(piece);
        }
    });
    return out.map(item => item.trim()).filter(Boolean);
};

/** Texto de todos os slides (busca e prévias). */
export const deckText = (elements: readonly DeckElement[]) => elements.filter(el => el.type === 'text' && !el.isDeleted).map(el => String(el.originalText || el.text || '')).join('\n').slice(0, 20000);

// ---------------------------------------------------------------- modelos

export const SLIDE_LAYOUTS: { id: string; title: string; spec: SlideSpec }[] = [
    { id: 'cover', title: 'Título', spec: { layout: 'cover', title: 'Título', subtitle: 'Subtítulo' } },
    { id: 'bullets', title: 'Tópicos', spec: { layout: 'bullets', title: 'Título', items: ['Primeiro ponto', 'Segundo ponto', 'Terceiro ponto'] } },
    { id: 'columns', title: 'Colunas', spec: { layout: 'columns', title: 'Título', columns: [{ title: 'Coluna 1', items: ['Ponto'] }, { title: 'Coluna 2', items: ['Ponto'] }] } },
    { id: 'cards', title: 'Números', spec: { layout: 'cards', title: 'Título', cards: [{ value: '00', label: 'indicador' }, { value: '00', label: 'indicador' }, { value: '00', label: 'indicador' }] } },
    { id: 'quote', title: 'Destaque', spec: { layout: 'quote', title: 'Frase em destaque', subtitle: 'Autoria' } },
    { id: 'section', title: 'Seção', spec: { layout: 'section', title: 'Nova seção' } },
    { id: 'blank', title: 'Em branco', spec: { layout: 'blank' } },
];
