/** Gravação do editor próprio, no mesmo documento e com as mesmas regras de acesso das demais apresentações. */
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, uploadFile } from '../../../../firebase/config';
import type { Project, TeamMember } from '../../../../types';
import { docsCollectionFor } from '../../Docs/page/privateDocs';
import { deckRef, findDoc, MAX_SCENE_BYTES, newDeckId, type DeckDoc } from '../deckStore';
import { canvasFields, canvasOf, EMPTY_SCENE } from './fields';
import type { BrandAsset, BrandGroup, BrandPalette } from './brand';
import type { PagePreview } from './draw';
import { addCustomFonts } from './fonts';
import type { CanvasData, CanvasNode, Clip, DeckFont, DeckStyle } from './types';

const bytes = (value: string) => new Blob([value]).size;
export const uploadTo = async (file: File, institutionId: string, folder: string) => uploadFile(file, `workspace_docs_media/${institutionId}/apresentacoes/${folder}/${Date.now()}_${file.name.replace(/[^\w.-]+/g, '_').slice(-60)}`);
/** Imagens embutidas vão para o Storage; no documento fica só o endereço. */
export const uploadEmbedded = async (nodes: CanvasNode[], institutionId: string, folder: string): Promise<CanvasNode[]> => {
    const sent = new Map<string, Promise<string>>();
    const send = (src: string) => { if (!sent.has(src)) sent.set(src, (async () => { const blob = await (await fetch(src)).blob(); return uploadTo(new File([blob], `imagem.${(blob.type.split('/')[1] || 'png').replace(/\W.*$/, '')}`, { type: blob.type }), institutionId, folder); })()); return sent.get(src)!; };
    // Poucos envios por vez: arquivos com muitos slides não travam a conexão.
    const out = [...nodes], jobs = nodes.map((n, i) => ({ n, i })).filter(({ n }) => n.src?.startsWith('data:') || n.bgImage?.startsWith('data:'));
    await Promise.all(Array.from({ length: Math.min(5, jobs.length) }, async () => { for (let job = jobs.shift(); job; job = jobs.shift()) { const { n, i } = job; out[i] = { ...n, ...(n.src?.startsWith('data:') ? { src: await send(n.src) } : {}), ...(n.bgImage?.startsWith('data:') ? { bgImage: await send(n.bgImage) } : {}) }; } }));
    return out;
};
export const createCanvasDeck = async (input: { title: string; institutionId: string; user: TeamMember; data: CanvasData; ownerId?: string; project?: Pick<Project, 'id' | 'name'> | null; eventId?: string; eventName?: string; folder?: string }) => {
    const id = newDeckId(), now = new Date().toISOString(), data = { ...input.data, nodes: await uploadEmbedded(input.data.nodes, input.institutionId, id) };
    await setDoc(deckRef(id, input.ownerId), {
        ...canvasFields(data), content: EMPTY_SCENE, institutionId: input.institutionId, title: input.title, type: 'diagram', isDeck: true, folder: input.folder || '',
        projectId: input.project?.id || '', projectName: input.project?.name || '', eventId: input.eventId || '', eventName: input.eventName || '',
        createdAt: now, updatedAt: now, createdBy: input.user.id, lastModifiedBy: input.user.id, ...(input.ownerId ? { ownerId: input.ownerId } : {}),
    });
    return id;
};

export const duplicateDeck = async (deck: DeckDoc, user: TeamMember) => createCanvasDeck({
    title: `${deck.title} (cópia)`, institutionId: deck.institutionId, user, data: { ...canvasOf(deck), recordings: undefined }, ownerId: deck.ownerId,
    project: deck.projectId ? { id: deck.projectId, name: deck.projectName || '' } : null, eventId: deck.eventId, eventName: deck.eventName, folder: deck.folder,
});
/** Textos das páginas incorporadas, só das que a pessoa pode abrir. */
export const pagePreviews = async (ids: string[], userId: string): Promise<Map<string, PagePreview>> => new Map(await Promise.all(ids.map(async id => {
    const page = await findDoc(id, userId).catch(() => null), lines: PagePreview['lines'] = [];
    if (page && page.type !== 'diagram') new DOMParser().parseFromString(page.content || '', 'text/html').querySelectorAll('h1,h2,h3,p,li').forEach(el => { const text = (el.textContent || '').trim(); if (text && lines.length < 40 && !(el.tagName === 'P' && el.closest('li'))) lines.push({ text, kind: /^H/.test(el.tagName) ? 'h' : el.tagName === 'LI' ? 'li' : 'p' }); });
    return [id, { title: page?.title || '', lines: page ? lines : [{ text: 'Página indisponível para você.', kind: 'p' }] }] as [string, PagePreview];
})));

export { brandStyle } from './brand';

// ---------------------------------------------------------------- biblioteca e marcas

export { canvasFields, canvasOf, canvasText, EMPTY_SCENE } from './fields';
export interface LibraryItem { id: string; name: string; nodes: CanvasNode[]; edges: CanvasData['edges']; createdAt: string; by?: string }
export interface BrandKit { id: string; name: string; colors: string[]; head: string; body: string; logos: string[]; /** Fotos e elementos gráficos da marca. */ images?: string[]; voice?: string; rules?: string; style?: DeckStyle; /** Terceira fonte, para destaques. */ extra?: string; /** Nome, fundo ideal e medidas de cada imagem. */ info?: Record<string, Omit<BrandAsset, 'src'>>; palettes?: BrandPalette[]; graphics?: string[]; icons?: string[]; /** Cores dos gráficos, na ordem. */ charts?: string[]; /** Palavras que a marca usa e as que evita. */ words?: { use?: string; avoid?: string }; /** Apresentações que servem de modelo. */ decks?: { id: string; title: string }[]; /** Categorias criadas pela equipe. */ groups?: BrandGroup[] }
export interface Library { items: LibraryItem[]; brands: BrandKit[]; fonts: { family: string; url: string }[]; /** Kit usado nas apresentações novas. */ brandId?: string; /** Músicas e efeitos criados pela equipe. */ sounds?: (Clip & { kind: 'music' | 'effect'; about?: string })[] }
/** Uma biblioteca da equipe e uma da pessoa, cada uma num documento das coleções que já existem. */
const libraryRef = (institutionId: string, ownerId?: string) => doc(db, docsCollectionFor(ownerId), ownerId ? `biblioteca_${institutionId}_${ownerId}` : `biblioteca_${institutionId}`);
export const readLibrary = async (institutionId: string, ownerId?: string): Promise<Library> => {
    // Documento que ainda não existe pode ser recusado pelas regras: equivale a biblioteca vazia.
    const snap = await getDoc(libraryRef(institutionId, ownerId)).catch(error => { if ((error as { code?: string }).code === 'permission-denied') return null; throw error; });
    try { const data = JSON.parse((snap?.data() as DeckDoc | undefined)?.canvas || '{}'); return { items: data.items || [], brands: data.brands || [], fonts: data.fonts || [], brandId: data.brandId, ...(data.sounds?.length ? { sounds: data.sounds } : {}) }; } catch { return { items: [], brands: [], fonts: [] }; }
};
/** Lê de novo antes de gravar, para não apagar o que um colega acabou de guardar. */
export const changeLibrary = async (institutionId: string, user: TeamMember, ownerId: string | undefined, change: (library: Library) => Library): Promise<Library> => {
    const next = change(await readLibrary(institutionId, ownerId)), canvas = JSON.stringify(next), now = new Date().toISOString();
    if (bytes(canvas) > MAX_SCENE_BYTES) throw new Error('BIBLIOTECA_CHEIA');
    await setDoc(libraryRef(institutionId, ownerId), { canvas, content: EMPTY_SCENE, title: 'Biblioteca das Apresentações', type: 'diagram', isDeckLibrary: true, institutionId, updatedAt: now, lastModifiedBy: user.id, createdBy: user.id, createdAt: now, ...(ownerId ? { ownerId } : {}) }, { merge: true });
    return next;
};
/** Fontes trazidas por um arquivo: vão para o Storage e acompanham a apresentação. As completas também entram nas fontes da equipe. Uma falha aqui não impede a importação. */
export const keepFonts = async (fonts: { family: string; file: File; whole: boolean }[], institutionId: string, user: TeamMember): Promise<DeckFont[]> => {
    const sent = (await Promise.all(fonts.map(async font => { try { return { family: font.family, url: await uploadTo(font.file, institutionId, 'fontes'), whole: font.whole }; } catch (error) { console.warn('[Apresentações] fonte do arquivo', font.family, error); return null; } }))).filter((font): font is { family: string; url: string; whole: boolean } => Boolean(font?.url));
    addCustomFonts(sent);
    const whole = sent.filter(font => font.whole).map(({ family, url }) => ({ family, url }));
    if (whole.length) await changeLibrary(institutionId, user, undefined, library => ({ ...library, fonts: [...library.fonts, ...whole.filter(font => !library.fonts.some(other => other.family === font.family))] })).catch(error => console.warn('[Apresentações] fontes da equipe', error));
    return sent.map(({ family, url }) => ({ family, url }));
};
