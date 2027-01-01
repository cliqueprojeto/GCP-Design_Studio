/** Arquivo .gcpdesign: a apresentação com as imagens, os vídeos e as fontes, para levar a outro computador. */
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import JSZip from 'jszip';
import { mediaFile, saveMedia, MEDIA_URL } from './media';
import type { Store } from './db';

const FORMAT = 'gcpdesign', VERSION = 1, INNER = 'gcpdesign:', MAX = 2 * 1024 ** 3;
const FIELDS = ['title', 'content', 'contentText', 'canvas', 'deck', 'deckStyle', 'slideCount', 'pageSize', 'cover'];
export async function packDeck(store: Store, media: string, id: string, version: string): Promise<{ title: string; bytes: Buffer }> {
    const deck = store.get('workspace_docs', id); if (!deck) throw new Error('Apresentação não encontrada.');
    const zip = new JSZip(), names = new Map<string, string>();
    const pack = async (json: string) => {
        for (const url of new Set(json.match(new RegExp(`${MEDIA_URL}[^"\\\\\\s)'?#]+`, 'g')) || [])) {
            if (names.has(url)) continue;
            const file = mediaFile(media, url), bytes = file ? await readFile(file).catch(() => null) : null; if (!bytes) continue;
            const name = `midias/${names.size + 1}${extname(file!)}`; zip.file(name, bytes, { compression: 'STORE' }); names.set(url, INNER + name);
        }
        return json.replace(new RegExp(`${MEDIA_URL}[^"\\\\\\s)'?#]+`, 'g'), url => names.get(url) || url);
    };
    const data = Object.fromEntries(Object.entries(deck).filter(([key]) => FIELDS.includes(key))), body = await pack(JSON.stringify(data));
    let library: any = {}; try { library = JSON.parse(store.get('workspace_docs', 'biblioteca_local')?.canvas || '{}'); } catch { /* biblioteca vazia */ }
    const fonts = await pack(JSON.stringify((library.fonts || []).filter((f: any) => body.includes(f.family))));
    zip.file('manifesto.json', JSON.stringify({ formato: FORMAT, versao: VERSION, aplicativo: version, criado_em: new Date().toISOString() }, null, 2));
    zip.file('apresentacao.json', body); zip.file('fontes.json', fonts);
    return { title: String(deck.title || 'Apresentação'), bytes: await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 }, mimeType: 'application/vnd.gcp.design' }) };
}
export async function unpackDeck(store: Store, media: string, bytes: Uint8Array): Promise<string> {
    const zip = await JSZip.loadAsync(bytes).catch(() => { throw new Error('Este arquivo não é uma apresentação do GCP Design Studio.'); });
    const text = async (name: string) => zip.file(name)?.async('string'), info = JSON.parse(await text('manifesto.json') || '{}'), body = await text('apresentacao.json');
    if (info.formato !== FORMAT || !body) throw new Error('Este arquivo não é uma apresentação do GCP Design Studio.');
    if (info.versao > VERSION) throw new Error('Este arquivo foi feito em uma versão mais nova. Atualize o GCP Design Studio para abrir.');
    const id = Array.from(crypto.getRandomValues(new Uint8Array(20)), n => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[n % 62]).join(''), places = new Map<string, string>(); let total = 0;
    for (const entry of zip.file(/^midias\/\d+\.\w{1,10}$/)) { const data = await entry.async('uint8array'); total += data.length; if (total > MAX) throw new Error('O arquivo é grande demais.'); places.set(entry.name, await saveMedia(media, `importados/${id}/${entry.name.slice(7)}`, data)); }
    const place = (json: string) => json.replace(/gcpdesign:(midias\/\d+\.\w{1,10})/g, (all, name) => places.get(name) || all);
    const data = JSON.parse(place(body)), now = new Date().toISOString(), clean = Object.fromEntries(Object.entries(data).filter(([key]) => FIELDS.includes(key)));
    store.write([{ type: 'set', col: 'workspace_docs', id, data: { ...clean, institutionId: 'local', type: 'diagram', isDeck: true, folder: '', projectId: '', projectName: '', eventId: '', eventName: '', createdAt: now, updatedAt: now, createdBy: 'local', lastModifiedBy: 'local' } }]);
    const fonts = JSON.parse(place(await text('fontes.json') || '[]')) as { family: string; url: string }[];
    if (fonts.length) {
        const old = store.get('workspace_docs', 'biblioteca_local'); let library: any = {}; try { library = JSON.parse(old?.canvas || '{}'); } catch { /* biblioteca vazia */ }
        const extra = fonts.filter(f => f.url.startsWith(MEDIA_URL) && !(library.fonts || []).some((g: any) => g.family === f.family));
        if (extra.length) store.write([{ type: 'set', col: 'workspace_docs', id: 'biblioteca_local', merge: true, data: { canvas: JSON.stringify({ items: [], brands: [], ...library, fonts: [...(library.fonts || []), ...extra] }), title: 'Biblioteca das Apresentações', type: 'diagram', isDeckLibrary: true, institutionId: 'local', updatedAt: now } }]);
    }
    return id;
}
