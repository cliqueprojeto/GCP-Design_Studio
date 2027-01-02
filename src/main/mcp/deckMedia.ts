/**
 * Conector de IA: imagens, músicas, efeitos e narração das apresentações.
 * Autoria: Bruno Albertini | Gestão Cultural Pro.
 *
 * Os arquivos entram na pasta de mídias do computador. Músicas e efeitos são tocados aqui, a partir de uma receita.
 * Só a narração usa a internet, com a chave de IA da própria pessoa.
 */
import { randomUUID } from 'node:crypto';
import { lookup } from 'node:dns';
import { open, realpath } from 'node:fs/promises';
import * as https from 'node:https';
import { homedir } from 'node:os';
import { BlockList, isIP } from 'node:net';
import { isAbsolute, join } from 'node:path';
import { badRequest, type Desk } from './core';
import { wavBytes } from '../../engine/components/workspace/Presentations/canvas/sound';
import { RATE } from '../../engine/components/workspace/Presentations/canvas/soundBank';
import { readSound, type MadeKind } from '../../engine/components/workspace/Presentations/canvas/soundAi';
import type { StudioTools } from '../../engine/components/workspace/Presentations/canvas/studioOps';
import type { Clip } from '../../engine/components/workspace/Presentations/canvas/types';

const MB = 1024 * 1024, MEDIA = 'gcpds://app/media/';
const fileName = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'arquivo';
const keep = (a: Desk, kind: string, name: string, buf: Buffer) => a.files.save(`apresentacoes/${kind}/${Date.now()}_${randomUUID().slice(0, 8)}_${name}`, buf);

/** Kits de marca e sons da biblioteca. */
export function toolsOf(a: Desk): StudioTools {
    const read = (col: string, id: string) => { try { return JSON.parse(a.store.get(col, id)?.canvas || '{}'); } catch { return {}; } }, main = read('workspace_docs', 'biblioteca_local'), own = read('workspace_private_docs', 'biblioteca_local_local'), list = (v: unknown) => (Array.isArray(v) ? v : []);
    return { brands: [...list(main.brands), ...list(own.brands)], brandId: main.brandId, sounds: [...list(main.sounds), ...list(own.sounds)], trusted: url => url.startsWith(MEDIA) && !/[?#]|(^|\/)\.\.(\/|$)|%2e/i.test(url.slice(MEDIA.length)) };
}

// ───────────────────────── Imagens ─────────────────────────
type Kind = 'png' | 'jpg' | 'webp' | 'gif';
/** Formato e medida, lidos do próprio arquivo: o nome e o tipo informados não valem. */
export function readImage(b: Buffer): { type: Kind; w: number; h: number } | null {
    try {
        if (b.toString('hex', 0, 8) === '89504e470d0a1a0a') return { type: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
        if (/^GIF8[79]a/.test(b.toString('latin1', 0, 6))) return { type: 'gif', w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
        if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
            const kind = b.toString('latin1', 12, 16); if (kind === 'VP8X') return { type: 'webp', w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1 };
            if (kind === 'VP8L') { const v = b.readUInt32LE(21); return { type: 'webp', w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
            return kind === 'VP8 ' ? { type: 'webp', w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff } : null;
        }
        if (b.toString('hex', 0, 3) !== 'ffd8ff') return null;
        let turned = false;
        for (let i = 2; i + 9 < b.length;) {
            if (b[i] !== 0xff) return null; const mark = b[i + 1]; if (mark === 0xff) { i++; continue; } const size = b.readUInt16BE(i + 2);
            // Foto de celular gravada deitada, com o aviso de girar.
            if (mark === 0xe1 && b.toString('latin1', i + 4, i + 8) === 'Exif') { const at = i + 10, big = b.toString('latin1', at, at + 2) === 'MM', u16 = (p: number) => (big ? b.readUInt16BE(p) : b.readUInt16LE(p)), ifd = at + (big ? b.readUInt32BE(at + 4) : b.readUInt32LE(at + 4)); for (let k = 0; k < u16(ifd) && k < 64; k++) if (u16(ifd + 2 + k * 12) === 0x112) turned = u16(ifd + 10 + k * 12) >= 5; }
            if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) { const h = b.readUInt16BE(i + 5), w = b.readUInt16BE(i + 7); return turned ? { type: 'jpg', w: h, h: w } : { type: 'jpg', w, h }; }
            i += 2 + size;
        }
    } catch { /* arquivo cortado */ }
    return null;
}
const INSIDE = new BlockList(); ([['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as [string, number][]).forEach(([ip, bits]) => INSIDE.addSubnet(ip, bits, 'ipv4')); ([['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as [string, number][]).forEach(([ip, bits]) => INSIDE.addSubnet(ip, bits, 'ipv6'));
const isPrivate = (ip: string): boolean => { const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1]; if (v4) return isPrivate(v4); const kind = isIP(ip); return Boolean(kind) && (INSIDE.check(ip, kind === 4 ? 'ipv4' : 'ipv6') || /^::ffff:/i.test(ip)); };
/** Endereços da rede de casa são recusados no momento da conexão. */
const safeLookup = (host: string, options: any, done: any) => lookup(host, { ...options, all: true }, (error, found: any) => { if (error) return done(error); if (found.some((x: any) => isPrivate(x.address))) return done(new Error('Endereço interno')); return options?.all ? done(null, found) : done(null, found[0].address, found[0].family); });
/** Trocável nos testes. Só https e endereços públicos, também nos redirecionamentos. */
export const web = {
    image(address: string, hops = 3): Promise<Buffer> {
        return new Promise((resolve, reject) => {
            const fail = (text: string) => reject(badRequest('imagem_indisponivel', text)); let url: URL; try { url = new URL(address); } catch { fail('Informe um endereço completo, com https.'); return; }
            const host = url.hostname.replace(/^\[|\]$/g, ''); if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || isPrivate(host) || /^(localhost|.*\.local|.*\.internal)$/i.test(host)) { fail('Só endereços públicos com https são aceitos.'); return; }
            const req = https.get(url, { lookup: safeLookup as any, timeout: 10_000, headers: { Accept: 'image/png,image/jpeg,image/webp,image/gif', 'User-Agent': 'Mozilla/5.0 (compatible; ImageFetcher/1.0)' } }, res => {
                const status = res.statusCode || 0; if (status >= 300 && status < 400 && res.headers.location) { res.resume(); if (!hops) { fail('O endereço redireciona vezes demais.'); return; } let next = ''; try { next = new URL(res.headers.location, url).toString(); } catch { fail('O endereço redireciona para um lugar inválido.'); return; } web.image(next, hops - 1).then(resolve, reject); return; }
                if (status !== 200) { res.resume(); fail(`O endereço respondeu com o código ${status}.`); return; }
                const parts: Buffer[] = []; let size = 0; res.on('data', (part: Buffer) => { size += part.length; if (size > 10 * MB) { fail('A imagem passa de 10 MB.'); req.destroy(); } else parts.push(part); }); res.on('end', () => resolve(Buffer.concat(parts))); res.on('error', () => fail('O envio da imagem foi interrompido.'));
            });
            const late = setTimeout(() => req.destroy(new Error('tempo')), 25_000); req.on('timeout', () => req.destroy(new Error('tempo'))); req.on('close', () => clearTimeout(late)); req.on('error', () => fail('Não foi possível baixar a imagem desse endereço.'));
        });
    },
};
/** Foto que já está no computador: só o que for mesmo uma imagem é copiado. */
async function readLocal(path: string): Promise<Buffer> {
    const full = path.startsWith('~/') ? join(homedir(), path.slice(2)) : path; if (!isAbsolute(full)) throw badRequest('caminho_invalido', 'Informe o caminho completo do arquivo.');
    let file; try { file = await open(await realpath(full)); } catch { throw badRequest('arquivo_nao_encontrado', 'O arquivo não foi encontrado ou o aplicativo não pode ler essa pasta.'); }
    try { const info = await file.stat(); if (!info.isFile()) throw badRequest('arquivo_nao_encontrado', 'O caminho não é de um arquivo.'); if (info.size > 40 * MB) throw badRequest('tamanho_invalido', 'A imagem passa de 40 MB.'); return await file.readFile(); } finally { await file.close(); }
}
export async function saveImage(a: Desk, x: { nome: string; url?: string; base64?: string; arquivo?: string }) {
    if ([x.url, x.base64, x.arquivo].filter(Boolean).length !== 1) throw badRequest('escolha_um', 'Informe arquivo, url ou base64.');
    const buf = x.arquivo ? await readLocal(x.arquivo) : x.url ? await web.image(x.url) : Buffer.from(x.base64!.replace(/^data:[^,]*,/, ''), 'base64');
    const info = readImage(buf); if (!info || info.w < 1 || info.h < 1 || info.w > 20000 || info.h > 20000) throw badRequest('formato_divergente', 'O conteúdo não é uma imagem PNG, JPG, WebP ou GIF.');
    return { endereco: await keep(a, 'imagens', `${fileName(x.nome)}_${info.w}x${info.h}.${info.type}`, buf), largura: info.w, altura: info.h };
}

// ───────────────────────── Sons ─────────────────────────
/** Receita → arquivo de som. */
export async function saveSound(a: Desk, kind: MadeKind, recipe: unknown): Promise<Clip> {
    let made; try { made = readSound(kind, JSON.stringify(recipe)); } catch { throw badRequest('receita_invalida', 'A receita não tem o formato esperado. Veja apresentacao_guia_consultar, assunto "receitas".'); }
    let pcm; try { pcm = await made.render(); } catch { throw badRequest('receita_invalida', 'A receita não produz som. Confira volumes, notas e durações.'); }
    // Um canal e 22 mil amostras na música (metade da original); o efeito fica inteiro.
    const step = kind === 'music' ? 2 : 1, size = Math.floor(pcm.left.length / step), mono = new Float32Array(size);
    for (let i = 0; i < size; i++) { let sum = 0; for (let k = 0; k < step; k++) sum += pcm.left[i * step + k] + pcm.right[i * step + k]; mono[i] = sum / (step * 2); }
    return { src: await keep(a, 'audios', `${fileName(made.name)}.wav`, Buffer.from(wavBytes(mono, RATE / step))), name: made.name, seconds: Math.round((size / (RATE / step)) * 10) / 10 };
}
export const VOICES = ['Kore', 'Aoede', 'Leda', 'Sulafat', 'Zephyr', 'Charon', 'Orus', 'Puck', 'Achird', 'Fenrir'];
export async function saveVoice(a: Desk, text: string, name: string, manner: string): Promise<Clip> {
    const { audio, mimeType } = await a.speak(text, name, manner), content = Buffer.from(audio, 'base64'), ext = /mpeg|mp3/i.test(mimeType) ? 'mp3' : /ogg/i.test(mimeType) ? 'ogg' : 'wav', clean = text.replace(/\s+/g, ' ').trim();
    const length = ext === 'wav' && content.length > 44 ? (content.length - 44) / (content.readUInt32LE(28) || 48000) : clean.length / 14;
    return { src: await keep(a, 'audios', `narracao-${name}.${ext}`, content), name: `${name}: ${clean.slice(0, 32)}${clean.length > 32 ? '…' : ''}`, seconds: Math.round(length * 10) / 10, text: clean, by: name, ...(manner ? { manner } : {}) };
}
