/** O que mudou entre duas versões de uma apresentação, em frases, e a recuperação de um slide só. Sem React e sem Firebase. */
import { contentOf, framesOf, placeSlides, slideName } from './geometry';
import { uid, type CanvasData, type CanvasEdge, type CanvasNode } from './types';

/** Igual sem depender da ordem dos campos. A camada (`z`) não conta: ela muda sozinha quando algo entra no meio. */
const steady = (value: unknown): string => JSON.stringify(value, (key, v) => (key === 'z' ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)) ?? '';
/** Posição em relação ao slide: mover o slide na sequência não é mudar o que está nele. */
const inFrame = (n: CanvasNode, f: CanvasNode) => steady({ ...n, x: Math.round((n.x - f.x) * 10) / 10, y: Math.round((n.y - f.y) * 10) / 10 });
const lookOf = (f: CanvasNode) => steady([f.color, f.color2, f.fill, f.bgImage, f.bgDim]);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const quoted = (text: string) => `“${text.replace(/\s+/g, ' ').slice(0, 48)}”`;

export const versionChanges = (before: CanvasData, after: CanvasData, limit = 14): string[] => {
    const out: string[] = [], a = framesOf(before.nodes), b = framesOf(after.nodes), old = new Map(a.map((f, i) => [f.id, { f, i }])), now = new Set(b.map(f => f.id));
    b.forEach((f, i) => { if (!old.has(f.id)) out.push(`Slide novo: ${quoted(slideName(f, i))}`); });
    a.forEach((f, i) => { if (!now.has(f.id)) out.push(`Slide excluído: ${quoted(slideName(f, i))}`); });
    const kept = b.filter(f => old.has(f.id)).map(f => f.id);
    if (kept.join() !== a.filter(f => now.has(f.id)).map(f => f.id).join()) out.push('Ordem dos slides');
    if (steady(before.style) !== steady(after.style)) out.push('Cores e fontes da apresentação');
    b.forEach((f, i) => {
        const was = old.get(f.id)?.f; if (!was) return;
        const x = new Map(contentOf(before.nodes, was).map(n => [n.id, inFrame(n, was)])), y = new Map(contentOf(after.nodes, f).map(n => [n.id, inFrame(n, f)])), parts: string[] = [];
        const added = [...y.keys()].filter(id => !x.has(id)).length, gone = [...x.keys()].filter(id => !y.has(id)).length, changed = [...y].filter(([id, v]) => x.has(id) && x.get(id) !== v).length;
        if (changed) parts.push(plural(changed, 'elemento mudou', 'elementos mudaram')); if (added) parts.push(plural(added, 'novo', 'novos')); if (gone) parts.push(plural(gone, 'excluído', 'excluídos'));
        if (lookOf(was) !== lookOf(f)) parts.push('fundo'); if ((was.notes || '') !== (f.notes || '')) parts.push('notas do orador'); if ((was.text || '') !== (f.text || '')) parts.push('nome'); if (Boolean(was.hidden) !== Boolean(f.hidden)) parts.push(f.hidden ? 'saiu da apresentação' : 'voltou à apresentação');
        if (parts.length) out.push(`Slide ${i + 1}: ${parts.join(', ')}`);
    });
    const loose = (d: CanvasData) => { const inside = new Set(framesOf(d.nodes).flatMap(f => contentOf(d.nodes, f).map(n => n.id))); return new Map(d.nodes.filter(n => n.kind !== 'frame' && !inside.has(n.id)).map(n => [n.id, steady(n)])); };
    const p = loose(before), q = loose(after), free = [...q].filter(([id, v]) => p.get(id) !== v).length + [...p.keys()].filter(id => !q.has(id)).length;
    if (free) out.push(`Fora dos slides: ${plural(free, 'elemento', 'elementos')}`);
    if (steady(before.edges) !== steady(after.edges)) out.push('Conectores');
    if (steady(before.audio) !== steady(after.audio)) out.push('Trilha e áudios');
    return out.length > limit ? [...out.slice(0, limit - 1), `Mais ${plural(out.length - limit + 1, 'mudança', 'mudanças')}`] : out;
};
/** Resumo do conteúdo: evita guardar duas versões iguais. */
export const fingerprint = (data: CanvasData) => { const text = steady([data.nodes, data.edges, data.style, data.bg, ...(data.audio ? [data.audio] : [])]); let h = 5381; for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0; return `${text.length}-${h}`; };

/** Traz um slide de uma versão antiga. O resto da apresentação fica como está. */
export const recoverSlide = (now: CanvasData, version: CanvasData, frameId: string): CanvasData => {
    const from = version.nodes.find(n => n.id === frameId && n.kind === 'frame'); if (!from) return now;
    const current = now.nodes.find(n => n.id === frameId && n.kind === 'frame'), gone = new Set(current ? contentOf(now.nodes, current).map(n => n.id) : []), rest = now.nodes.filter(n => !gone.has(n.id)), taken = new Set(rest.map(n => n.id)), ids = new Map<string, string>();
    const items = contentOf(version.nodes, from).map(n => { const id = taken.has(n.id) ? uid('n') : n.id; ids.set(n.id, id); return { ...n, id, z: undefined }; });
    let nodes: CanvasNode[];
    if (current) nodes = [...rest.map(n => (n.id === frameId ? { ...from, x: current.x, y: current.y, z: current.z } : n)), ...items.map(n => ({ ...n, x: n.x + current.x - from.x, y: n.y + current.y - from.y }))];
    else nodes = [...rest, ...placeSlides(rest, [{ ...from, z: undefined }, ...items])];
    const alive = new Set(nodes.map(n => n.id)), edges = now.edges.filter(e => alive.has(e.from) && alive.has(e.to)), known = new Set(edges.map(e => e.id));
    const back: CanvasEdge[] = version.edges.filter(e => ids.has(e.from) && ids.has(e.to) && !known.has(e.id)).map(e => ({ ...e, from: ids.get(e.from)!, to: ids.get(e.to)!, z: undefined }));
    return JSON.parse(JSON.stringify({ ...now, nodes, edges: [...edges, ...back] }));
};
