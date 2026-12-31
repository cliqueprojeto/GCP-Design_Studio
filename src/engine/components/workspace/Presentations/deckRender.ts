/** Peças da Lousa usadas ao trazer conteúdo antigo. A biblioteca é grande: só carrega quando usada. */
import './canvasAssets';
import type { DeckElement } from './deckModel';

/** Imagem da Lousa. `dataURL` guarda o endereço no Storage depois do envio, nunca o arquivo. */
export type DeckFile = { id: string; mimeType: string; created: number; dataURL: string };
export type DeckFiles = Record<string, DeckFile>;

export const loadCanvas = () => import('@excalidraw/excalidraw');
/** Completa os campos dos elementos montados pelo sistema e ajusta a quebra dos textos. */
export const finishElements = async (elements: DeckElement[]): Promise<DeckElement[]> => {
    const { restoreElements } = await loadCanvas();
    return restoreElements(elements as any, null, { refreshDimensions: true, repairBindings: true }) as unknown as DeckElement[];
};

const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); });
export const fetchDataUrl = async (url: string) => {
    if (url.startsWith('data:')) return url;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Imagem indisponível (${response.status})`);
    return toDataUrl(await response.blob());
};
export const safeName = (title: string) => (title || 'Apresentação').replace(/[<>:"/\\|?*]/g, '_').trim() || 'Apresentação';
