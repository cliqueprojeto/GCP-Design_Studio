/** Imagens, vídeos, áudios e fontes: ficam na pasta de mídias e são servidos em gcpds://app/media/… */
import { createReadStream } from 'node:fs';
import { appendFile, mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { Readable } from 'node:stream';

export const SCHEME = 'gcpds', ORIGIN = `${SCHEME}://app`, MEDIA_URL = `${ORIGIN}/media/`;
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', wasm: 'application/wasm', tflite: 'application/octet-stream', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', pdf: 'application/pdf', txt: 'text/plain; charset=utf-8', map: 'application/json' };

/** Caminho dentro da pasta, ou null quando o endereço tenta sair dela. */
export function inside(root: string, path: string): string | null {
    let decoded: string; try { decoded = decodeURIComponent(path); } catch { return null; }
    if (decoded.includes('\0')) return null;
    const base = normalize(root + sep), full = normalize(join(base, decoded));
    return full.startsWith(base) ? full : null;
}
export const mediaFile = (folder: string, url: string) => (url.startsWith(MEDIA_URL) ? inside(folder, url.slice(MEDIA_URL.length).split(/[?#]/)[0]) : null);
const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');
/** Vídeos longos chegam em partes: a primeira cria o arquivo, as outras continuam (`more`). */
export async function saveMedia(folder: string, path: string, bytes: Uint8Array, more = false): Promise<string> {
    const short = path.replace(/^workspace_docs_media\/[^/]+\//, '').replace(/[^\w./-]+/g, '_'), file = inside(folder, short);
    if (!file || !short || short.endsWith('/')) throw new Error('Nome de arquivo inválido.');
    await mkdir(dirname(file), { recursive: true }); await (more ? appendFile : writeFile)(file, bytes);
    return MEDIA_URL + encodePath(short);
}
/** Responde inteiro ou em partes (vídeos pedem trechos para avançar). */
export async function serveFile(file: string, request: Request, headers: Record<string, string> = {}): Promise<Response> {
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) return new Response('Não encontrado', { status: 404 });
    const base = { 'Content-Type': TYPES[extname(file).slice(1).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', ...headers };
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
    let start = 0, end = info.size - 1, status = 200;
    if (range && (range[1] || range[2])) {
        if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); } else start = Math.max(0, info.size - Number(range[2]));
        if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${info.size}` } });
        status = 206;
    }
    const out = { ...base, 'Content-Length': String(info.size ? end - start + 1 : 0), ...(status === 206 ? { 'Content-Range': `bytes ${start}-${end}/${info.size}` } : {}) };
    if (request.method === 'HEAD' || !info.size) return new Response(null, { status, headers: out });
    return new Response(Readable.toWeb(createReadStream(file, { start, end })) as any, { status, headers: out });
}
