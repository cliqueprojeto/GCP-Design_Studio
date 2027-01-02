/** Falas de um slide: a narração dele e a de cada elemento, sempre uma de cada vez. */
import type { CanvasNode, Clip } from './types';

export interface Speech { id: string; clip: Clip; /** Segundos depois de o slide chegar. */ at: number; seconds: number }
/** Silêncio antes da primeira fala e entre uma e outra. */
export const VOICE_WAIT = 0.4, BETWEEN = 0.45;
const lengthOf = (clip: Clip) => clip.seconds || (clip.text ? clip.text.length / 14 : 3);
const byPlace = (a: CanvasNode, b: CanvasNode) => a.y - b.y || a.x - b.x;
/**
 * Quando cada fala começa. Com as animações: junto com a entrada do elemento ou, se alguém ainda estiver falando, logo depois.
 * Na ordem da lista: uma depois da outra, sem depender das entradas.
 */
export const speechesOf = (frame: CanvasNode, items: CanvasNode[], entryOf: (n: CanvasNode) => number): Speech[] => {
    const all = [...(frame.voice ? [frame] : []), ...items.filter(n => n.voice && n.kind !== 'frame').sort(byPlace)], list = Boolean(frame.talk?.list), turn = (n: CanvasNode, i: number) => n.voice!.turn ?? 1000 + i;
    const wanted = all.map((n, i) => ({ n, rank: list ? turn(n, i) : n === frame ? VOICE_WAIT + (n.voice!.delay || 0) : Math.max(VOICE_WAIT, entryOf(n)) + (n.voice!.delay || 0), i })).sort((a, b) => a.rank - b.rank || a.i - b.i);
    let free = VOICE_WAIT;
    return wanted.map(({ n, rank }) => { const clip = n.voice!, at = list ? free + (clip.delay || 0) : Math.max(rank, free), seconds = lengthOf(clip); free = at + seconds + BETWEEN; return { id: n.id, clip, at, seconds }; });
};
/** O que há para ler em um elemento. */
export const wordsOf = (n: CanvasNode): string => (n.kind === 'frame' ? '' : n.table ? [n.table.noHead ? [] : n.table.columns, ...n.table.rows].map(row => row.filter(Boolean).join(', ')).filter(Boolean).join('.\n') : n.text || n.chart?.title || '').replace(/[ \t]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim();
/** Textos do slide, na ordem de leitura. */
export const pageWords = (items: CanvasNode[]) => items.filter(n => n.kind !== 'frame').sort(byPlace).map(wordsOf).filter(Boolean).join('\n');
/** Troca a fala e mantém volume, espera e vez. */
export const sameSpot = (clip: Clip, old?: Clip): Clip => ({ ...clip, ...(old?.volume !== undefined ? { volume: old.volume } : {}), ...(old?.delay ? { delay: old.delay } : {}), ...(old?.turn !== undefined ? { turn: old.turn } : {}) });
