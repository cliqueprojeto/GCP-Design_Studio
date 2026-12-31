/**
 * Sala local: a mesma forma da sala em tempo real da versão Web, só que na memória da janela.
 * O conector do Claude lê e altera a sala aberta por aqui, e a tela muda na hora.
 */
import * as Y from 'yjs';
import { Awareness } from 'y-protocols/awareness';

export class FirebaseProvider {
    readonly awareness: Awareness;
    connected = true;
    constructor(readonly docId: string, readonly doc: Y.Doc, _path?: string) { this.awareness = new Awareness(doc); rooms.set(docId, this); }
    setAwarenessState(state: any) { this.awareness.setLocalState({ ...(this.awareness.getLocalState() || {}), ...state }); }
    disconnect() { this.connected = false; if (rooms.get(this.docId) === this) rooms.delete(this.docId); this.awareness.destroy(); }
    destroy() { this.disconnect(); }
}
const rooms = new Map<string, FirebaseProvider>();
const META = ['bg', 'present', 'style', 'view', 'recordings'] as const;
const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const byZ = (list: any[]) => list.sort((a, b) => (a.z || 0) - (b.z || 0) || (a.id < b.id ? -1 : 1));

/** Conteúdo de agora da apresentação aberta, inclusive o que ainda não foi gravado. Fechada: null. */
export const readRoom = (id: string) => {
    const doc = rooms.get(id)?.doc, meta = doc?.getMap<any>('canvas-meta');
    if (!doc || !meta?.has('ready')) return null;
    const data: any = { nodes: byZ([...doc.getMap<any>('canvas-nodes').values()]), edges: byZ([...doc.getMap<any>('canvas-edges').values()]) };
    META.forEach(key => { if (meta.has(key)) data[key] = meta.get(key); });
    return plain(data);
};
/** Aplica na apresentação aberta uma mudança feita fora dela. Só o que mudou entra na sala. */
export const commitRoom = (id: string, next: any): boolean => {
    const doc = rooms.get(id)?.doc; if (!doc) return false;
    const nodes = doc.getMap<any>('canvas-nodes'), edges = doc.getMap<any>('canvas-edges'), meta = doc.getMap<any>('canvas-meta');
    const sync = (map: Y.Map<any>, list: any[]) => {
        const keep = new Set(list.map(i => i.id)); let last = -Infinity;
        list.forEach(item => { const z = item.z !== undefined && item.z > last ? item.z : last === -Infinity ? 0 : last + 1; last = z; const value = plain({ ...item, z }); if (JSON.stringify(map.get(item.id)) !== JSON.stringify(value)) map.set(item.id, value); });
        [...map.keys()].forEach(key => { if (!keep.has(key)) map.delete(key); });
    };
    doc.transact(() => { sync(nodes, next.nodes); sync(edges, next.edges || []); META.forEach(key => { const v = next[key]; if (v === undefined) { if (key !== 'recordings') meta.delete(key); } else if (JSON.stringify(meta.get(key)) !== JSON.stringify(v)) meta.set(key, plain(v)); }); }, 'conector');
    return true;
};
