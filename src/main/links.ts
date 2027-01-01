/**
 * Links para arquivos e pastas deste computador.
 * Uma apresentação pode vir de outra pessoa: programas nunca são abertos, e um arquivo que não foi escolhido aqui só abre depois de perguntar.
 */
import { copyFile, mkdir, realpath, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { LocalTarget } from '../shared/bridge';
import { mediaFile, MEDIA_URL } from './media';

/** Tudo o que executa algo ao abrir, em qualquer sistema. */
const RUNS = /\.(app|command|tool|sh|bash|zsh|csh|fish|scpt|scptd|applescript|workflow|action|terminal|pkg|mpkg|dmg|iso|img|jar|jnlp|exe|msi|msix|msp|bat|cmd|com|scr|pif|ps1|psm1|vbs?|vbe|jse?|mjs|cjs|wsf|wsh|hta|cpl|reg|lnk|url|webloc|inetloc|fileloc|desktop|appimage|run|deb|rpm|flatpakref|py[cw]?|rb|pl|php|application|appref-ms|gadget|msc|chm|(settings|library|search)-ms|ade|mde|xll|prefpane|kext|plugin|bundle|mobileconfig|configprofile)$/i;
const KEEP_MAX = 500 * 1024 ** 2;
const GONE = 'O arquivo não está mais neste lugar. Escolha de novo no link.', PROGRAM = 'Por segurança, links não abrem programas. Escolha um documento, uma imagem, um vídeo ou uma pasta.';

/** Caminho de verdade, conferido. Recusa programas e endereços de rede do Windows, que entregariam a senha da pessoa. */
export async function safePath(path: string): Promise<{ file: string; folder: boolean; size: number }> {
    if (!path || path.includes('\0') || !isAbsolute(path) || /^[\\/]{2}/.test(path)) throw new Error(GONE);
    const file = await realpath(path).catch(() => { throw new Error(GONE); }), info = await stat(file).catch(() => { throw new Error(GONE); }), folder = info.isDirectory();
    if (RUNS.test(path.replace(/[\\/. ]+$/, '')) || RUNS.test(file) || (!folder && (!info.isFile() || (process.platform !== 'win32' && !extname(file) && info.mode & 0o111)))) throw new Error(PROGRAM);
    return { file, folder, size: info.size };
}
export interface LinkTools { media: string; known: () => string[]; remember: (target: string) => void; confirm: (name: string, path: string) => Promise<boolean>; launch: (file: string) => Promise<string> }
export const describe = async (path: string): Promise<LocalTarget> => { const { folder, size } = await safePath(path); return { path, name: basename(path), folder, size }; };
export async function openTarget(target: string, tools: LinkTools): Promise<boolean> {
    const path = target.startsWith(MEDIA_URL) ? mediaFile(tools.media, target) : target; if (!path) throw new Error(GONE);
    const { file } = await safePath(path);
    if (!tools.known().includes(target)) { if (!await tools.confirm(basename(path), path)) return false; tools.remember(target); }
    const problem = await tools.launch(file); if (problem) throw new Error('Nenhum programa deste computador abriu o arquivo.');
    return true;
}
/** Copia o arquivo para junto da apresentação: vai no .gcpdesign e na cópia de segurança. */
export async function keepCopy(path: string, tools: Pick<LinkTools, 'media' | 'known' | 'remember'>): Promise<string> {
    if (!tools.known().includes(path)) throw new Error('Escolha o arquivo de novo.');
    const { file, folder, size } = await safePath(path); if (folder) throw new Error('Uma pasta não pode ir junto. Escolha um arquivo.');
    if (size > KEEP_MAX) throw new Error('Para ir junto, o arquivo pode ter até 500 MB.');
    const end = extname(path); if (!/^\.\w{1,10}$/.test(end)) throw new Error('Este tipo de arquivo não pode ir junto. Use o arquivo no lugar onde está.');
    const short = `anexos/${randomUUID()}/${basename(path, end).normalize('NFD').replace(/[^\w-]+/g, '_').slice(0, 60) || 'arquivo'}${end.toLowerCase()}`, to = join(tools.media, short);
    await mkdir(dirname(to), { recursive: true }); await copyFile(file, to);
    const url = MEDIA_URL + short; tools.remember(url); return url;
}
