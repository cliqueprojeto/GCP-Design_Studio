/** Campos de uma apresentação no documento do banco. Sem Firebase: o editor e o conector gravam do mesmo jeito. */
import type { DeckElement } from '../deckModel';
import type { DeckFiles } from '../deckRender';
import { convertDeck, readCanvas } from './convert';
import { pageSizeOf } from './formats';
import { framesOf } from './geometry';
import type { CanvasData, CanvasNode } from './types';

export interface DeckScene { elements: DeckElement[]; files: DeckFiles; background: string }
export const readScene = (content?: string): DeckScene => {
    try { const data = JSON.parse(content || '{}'); return { elements: (data.elements || []).filter((el: DeckElement) => !el.isDeleted), files: data.files || {}, background: data.appState?.viewBackgroundColor || '#ffffff' }; }
    catch { return { elements: [], files: {}, background: '#ffffff' }; }
};

/** Limite do banco é 1 MB por documento; a folga cobre os demais campos. */
export const MAX_SCENE_BYTES = 256_000_000;
export const EMPTY_SCENE = '{"elements":[]}';
const bytes = (value: string) => new Blob([value]).size;
/** Conteúdo de qualquer apresentação ou Lousa no formato do editor próprio. */
export const canvasOf = (deck: { canvas?: string; content?: string; deck?: unknown }): CanvasData => readCanvas(deck.canvas) || convertDeck(readScene(deck.content), deck.deck);
export const canvasText = (nodes: CanvasNode[]) => nodes.flatMap(n => [n.kind === 'frame' ? n.notes : n.text, n.chart?.title, ...(n.table ? [n.table.columns.join(' '), ...n.table.rows.map(r => r.join(' '))] : []), n.pageTitle]).filter(Boolean).join('\n').slice(0, 20000);
export const canvasFields = (data: CanvasData, oldContent = '') => {
    // Imagem ainda não enviada ao Storage não entra no documento.
    const canvas = JSON.stringify({ ...data, nodes: data.nodes.filter(n => !n.src?.startsWith('data:') && !n.src?.startsWith('blob:')).map(n => (n.bgImage && !/^(https?|gcpds):/.test(n.bgImage) ? { ...n, bgImage: undefined } : n)) }), contentText = canvasText(data.nodes), size = bytes(canvas) + bytes(contentText);
    if (size > MAX_SCENE_BYTES) throw new Error('APRESENTACAO_GRANDE');
    return { canvas, contentText, deckStyle: data.view === 'free' ? 'canvas' : 'slides', slideCount: framesOf(data.nodes).length, pageSize: pageSizeOf(data.nodes), ...(size + bytes(oldContent) > MAX_SCENE_BYTES ? { content: EMPTY_SCENE } : {}) };
};
