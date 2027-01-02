/** Sala de edição: várias pessoas no mesmo quadro, desfazer só do que é seu e gravação com atraso. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { getDoc, updateDoc } from 'firebase/firestore';
import * as Y from 'yjs';
import { FirebaseProvider } from '../../../../services/YjsFirebaseProvider';
import type { TeamMember } from '../../../../types';
import { syncFromRemote } from '../../Docs/page/docSync';
import { realtimePathFor } from '../../Docs/page/privateDocs';
import { deckRef, type DeckDoc } from '../deckStore';
import { canvasFields, canvasOf } from './store';
import { fingerprint, versionChanges } from './versionDiff';
import { saveDeckVersion, VERSION_EVERY, type DeckVersionReason } from './versions';
import type { CanvasData, CanvasEdge, CanvasNode } from './types';

const LOCAL = 'canvas-local';
const COLORS = ['#f59e0b', '#6366f1', '#10b981', '#ec4899', '#0ea5e9', '#f43f5e'];
const META = ['bg', 'present', 'style', 'view', 'recordings', 'fonts', 'audio'] as const;
export interface Peer { id: number; userId?: string; name: string; avatarUrl?: string; color: string; /** Cursor e o slide em que ele está. */ x?: number; y?: number; slide?: string; /** Slide aberto, elementos selecionados, texto em edição e se está apresentando. */ page?: string; sel?: string[]; edit?: string; showing?: boolean }
export interface Doing { page?: string; sel?: string[]; edit?: string; showing?: boolean }
export type SaveStatus = 'saved' | 'saving' | 'error' | 'full';
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const byZ = <T extends { z?: number; id: string }>(list: T[]) => list.sort((a, b) => (a.z || 0) - (b.z || 0) || (a.id < b.id ? -1 : 1));

/** Diferença entre dois retratos: só o que mudou vai para a sala. */
export const diffItems = <T extends { id: string; z?: number }>(before: T[], after: T[]) => {
    const old = new Map(before.map(item => [item.id, item])), kept = new Set(after.map(item => item.id));
    let last = -Infinity;
    const set: T[] = [];
    after.forEach(item => {
        const z = item.z !== undefined && item.z > last ? item.z : last === -Infinity ? 0 : last + 1;
        last = z;
        if (old.get(item.id) !== item || item.z !== z) set.push({ ...item, z });
    });
    return { set, remove: before.filter(item => !kept.has(item.id)).map(item => item.id) };
};

export const useCanvasRoom = (deckId: string, ownerId: string | undefined, user: TeamMember) => {
    const [info, setInfo] = useState<DeckDoc | null>(null);
    const [data, setData] = useState<CanvasData | null>(null);
    const [problem, setProblem] = useState('');
    const [status, setStatus] = useState<SaveStatus>('saved');
    const [peers, setPeers] = useState<Peer[]>([]);
    const [history, setHistory] = useState({ undo: false, redo: false });
    const room = useRef<{ ydoc: Y.Doc; provider: FirebaseProvider; nodes: Y.Map<CanvasNode>; edges: Y.Map<CanvasEdge>; meta: Y.Map<any>; undo: Y.UndoManager } | null>(null);
    /** Último retrato da sala e o que está na tela (que pode estar à frente, durante um arrasto). */
    const base = useRef<CanvasData | null>(null), screen = useRef<CanvasData | null>(null), held = useRef(false), late = useRef(false);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), dirty = useRef(false), saving = useRef(false), closed = useRef(false), content = useRef(''), saveRef = useRef<(closing?: boolean) => Promise<void>>(async () => undefined);

    // Versões: o último retrato guardado, se algo mudou depois dele e o título em uso.
    const shot = useRef<CanvasData | null>(null), touched = useRef(false), stamping = useRef(false), titleRef = useRef(''), names = useRef<string[]>([]), infoRef = useRef<DeckDoc | null>(null);

    const read = useCallback((): CanvasData => {
        const r = room.current!, nodes = byZ([...r.nodes.values()]), out: CanvasData = { nodes, edges: byZ([...r.edges.values()]) };
        META.forEach(key => { if (r.meta.has(key)) (out as any)[key] = r.meta.get(key); });
        return out;
    }, []);
    const refresh = useCallback(() => {
        if (!room.current) return;
        if (held.current) { late.current = true; return; }
        base.current = read(); screen.current = base.current; setData(base.current);
    }, [read]);

    /** Guarda uma versão. O horário e o resumo da última ficam na sala: quem edita junto não guarda a mesma versão duas vezes. */
    const keepVersion = useCallback(async (reason: DeckVersionReason, name?: string, what?: CanvasData): Promise<boolean> => {
        const r = room.current, deck = infoRef.current; if (!r || !deck) return false;
        const now = what || read(), sum = fingerprint(now), last = r.meta.get('version') as { at: number; sum: string } | undefined;
        if (reason !== 'manual' && last?.sum === sum) { if (!what) touched.current = false; return true; }
        const changes = shot.current && !what ? versionChanges(shot.current, now) : [], before = shot.current;
        shot.current = now; if (!what) touched.current = false;
        r.ydoc.transact(() => { r.meta.set('version', { at: Date.now(), sum }); }, 'canvas-version');
        try {
            const ok = await saveDeckVersion({ deckId, ownerId, institutionId: deck.institutionId, title: titleRef.current || deck.title || '', data: now, reason, name, changes, others: names.current, user });
            if (!ok) shot.current = before;
            return ok;
        } catch (error) { shot.current = before; touched.current = true; if (reason !== 'auto') throw error; console.warn('[Apresentações] versão automática não guardada', error); return false; }
    }, [deckId, ownerId, user, read]);
    const autoVersion = useCallback(async () => {
        const r = room.current; if (!r || !touched.current || stamping.current) return;
        const last = Number((r.meta.get('version') as { at?: number } | undefined)?.at) || 0;
        if (Date.now() - last < VERSION_EVERY) return;
        stamping.current = true;
        // Sem versão recente, primeiro fica guardado como estava antes desta edição.
        try { if (!last && shot.current) await keepVersion('auto', undefined, shot.current); else await keepVersion('auto'); } finally { stamping.current = false; }
    }, [keepVersion]);

    const save = useCallback(async (closing = false) => {
        clearTimeout(timer.current);
        if (!room.current || !dirty.current || (saving.current && !closing)) return;
        saving.current = true; dirty.current = false;
        let failed = false;
        try {
            await updateDoc(deckRef(deckId, ownerId), { ...canvasFields(read(), content.current), updatedAt: new Date().toISOString(), lastModifiedBy: user.id });
            if (!closed.current) { setStatus(dirty.current ? 'saving' : 'saved'); void autoVersion(); }
        } catch (error) {
            dirty.current = true; failed = true;
            console.error('[Apresentações] gravar', error);
            if (!closed.current) setStatus((error as Error).message === 'APRESENTACAO_GRANDE' ? 'full' : 'error');
        } finally { saving.current = false; if (dirty.current && !closed.current && !failed) timer.current = setTimeout(() => void saveRef.current(), 1500); }
    }, [deckId, ownerId, user.id, read, autoVersion]);
    saveRef.current = save;
    const keepRef = useRef(keepVersion); keepRef.current = keepVersion;

    useEffect(() => {
        let alive = true;
        closed.current = false; dirty.current = false; held.current = false; late.current = false; shot.current = null; touched.current = false; infoRef.current = null;
        const ydoc = new Y.Doc(), provider = new FirebaseProvider(deckId, ydoc, realtimePathFor(deckId, ownerId));
        const nodes = ydoc.getMap<CanvasNode>('canvas-nodes'), edges = ydoc.getMap<CanvasEdge>('canvas-edges'), meta = ydoc.getMap<any>('canvas-meta');
        const undo = new Y.UndoManager([nodes, edges, meta], { trackedOrigins: new Set([LOCAL]), captureTimeout: 350 });
        room.current = { ydoc, provider, nodes, edges, meta, undo };
        const presence = () => {
            const list: Peer[] = [];
            provider.awareness.getStates().forEach((state: any, client: number) => { if (client !== ydoc.clientID && state?.user?.name) list.push({ id: client, userId: state.user.id, name: state.user.name, avatarUrl: state.user.avatarUrl, color: state.user.color, ...state.at, ...state.on }); });
            names.current = [...new Set(list.filter(p => p.userId !== user.id).map(p => p.name))];
            setPeers(list);
        };
        provider.awareness.on('change', presence);
        provider.setAwarenessState({ user: { id: user.id, name: user.name, email: user.email, avatarUrl: user.avatarUrl, color: COLORS[ydoc.clientID % COLORS.length] } });
        const marks = () => setHistory({ undo: undo.canUndo(), redo: undo.canRedo() });
        (async () => {
            const snapshot = await getDoc(deckRef(deckId, ownerId));
            if (!alive) return;
            if (!snapshot.exists()) { setProblem('Esta apresentação foi excluída ou você não tem acesso.'); return; }
            const stored = { ...(snapshot.data() as DeckDoc), id: deckId, ownerId };
            content.current = stored.content || '';
            await syncFromRemote(deckId, ydoc, provider, ownerId, true);
            if (!alive) return;
            if (!nodes.size && !meta.has('ready')) {
                // Primeira abertura: a sala começa pelo documento gravado. Só vai para o banco quando alguém editar.
                const first = canvasOf(stored);
                ydoc.transact(() => {
                    first.nodes.forEach((n, z) => nodes.set(n.id, plain({ ...n, z })));
                    first.edges.forEach((e, z) => edges.set(e.id, plain({ ...e, z })));
                    META.forEach(key => { if (first[key] !== undefined) meta.set(key, plain(first[key])); });
                    if (!meta.has('view')) meta.set('view', 'slides');
                    meta.set('ready', true);
                }, 'canvas-seed');
            }
            undo.clear();
            undo.on('stack-item-added', marks); undo.on('stack-item-popped', marks); undo.on('stack-cleared', marks);
            ydoc.on('update', (_update: Uint8Array, origin: unknown) => {
                if (origin === LOCAL || origin === undo) { dirty.current = true; touched.current = true; setStatus('saving'); clearTimeout(timer.current); timer.current = setTimeout(() => void saveRef.current(), 3000); }
                if (origin !== LOCAL) refresh();
            });
            infoRef.current = stored; setInfo(stored); refresh(); shot.current = base.current;
        })().catch(error => { console.error('[Apresentações] abrir', error); if (alive) setProblem('Não foi possível abrir a apresentação. Verifique a conexão e tente novamente.'); });
        const hidden = () => { if (document.visibilityState === 'hidden') void saveRef.current(); };
        document.addEventListener('visibilitychange', hidden);
        return () => {
            alive = false; closed.current = true;
            void saveRef.current(true);
            if (touched.current) void keepRef.current('auto').catch(() => undefined);
            document.removeEventListener('visibilitychange', hidden);
            provider.awareness.off('change', presence);
            undo.destroy(); provider.destroy(); ydoc.destroy(); room.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [deckId, ownerId]);

    /** Mostra na tela sem enviar (arrasto, digitação). `commit` encerra. */
    const preview = useCallback((next: CanvasData) => { held.current = true; screen.current = next; setData(next); }, []);
    const commit = useCallback((next: CanvasData) => {
        const r = room.current, before = base.current;
        if (!r || !before) return;
        const n = diffItems(before.nodes, next.nodes), e = diffItems(before.edges, next.edges), keys = META.filter(key => next[key] !== before[key]);
        held.current = false; late.current = false;
        if (n.set.length + n.remove.length + e.set.length + e.remove.length + keys.length) r.ydoc.transact(() => {
            n.set.forEach(item => r.nodes.set(item.id, plain(item))); n.remove.forEach(id => r.nodes.delete(id));
            e.set.forEach(item => r.edges.set(item.id, plain(item))); e.remove.forEach(id => r.edges.delete(id));
            keys.forEach(key => { if (next[key] === undefined) r.meta.delete(key); else r.meta.set(key, plain(next[key])); });
        }, LOCAL);
        refresh();
    }, [refresh]);
    const cancel = useCallback(() => { held.current = false; late.current = false; refresh(); }, [refresh]);
    const change = useCallback((edit: (data: CanvasData) => CanvasData) => { if (screen.current) commit(edit(screen.current)); }, [commit]);
    const undo = useCallback(() => { room.current?.undo.stopCapturing(); room.current?.undo.undo(); }, []);
    const redo = useCallback(() => room.current?.undo.redo(), []);
    const split = useCallback(() => room.current?.undo.stopCapturing(), []);
    const sentAt = useRef(0);
    const pointer = useCallback((at: { x: number; y: number; slide?: string } | null) => {
        const awareness = room.current?.provider.awareness, now = Date.now();
        if (!awareness || awareness.getStates().size < 2 || (at && now - sentAt.current < 90)) return;
        sentAt.current = now; awareness.setLocalStateField('at', at);
    }, []);
    const doingNow = useRef(''), doingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    /** Conta à equipe o que a pessoa está fazendo, no máximo três vezes por segundo. */
    const tell = useCallback((on: Doing) => {
        clearTimeout(doingTimer.current);
        doingTimer.current = setTimeout(() => { const awareness = room.current?.provider.awareness, next = JSON.stringify(on); if (!awareness || next === doingNow.current) return; doingNow.current = next; awareness.setLocalStateField('on', JSON.parse(next)); }, 300);
    }, []);
    useEffect(() => { doingNow.current = ''; return () => clearTimeout(doingTimer.current); }, [deckId, ownerId]);
    return { tell, keepVersion, titleRef, /** Há um gesto em andamento: a tela está à frente do que foi gravado. */ moving: held, info, setInfo, data, problem, status, setStatus, peers, history, preview, commit, cancel, change, undo, redo, split, pointer, save, latest: screen };
};
export type CanvasRoom = ReturnType<typeof useCanvasRoom>;
