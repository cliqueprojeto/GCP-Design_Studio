/**
 * Atualizações pelo GitHub, sem conta e sem chave. Cada versão publica `atualizacao.json`, com as novidades e o SHA-256 de
 * cada arquivo. O aplicativo baixa, confere e troca a si mesmo; apresentações e configurações ficam onde estão.
 */
import { app, shell } from 'electron';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { chmod, copyFile, mkdtemp, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { Settings, UpdateInfo } from '../shared/bridge';
import { appBundle, linuxPackaging, newer, pickFile } from './update-target';

export const REPOSITORY = 'cliqueprojeto/GCP-Design_Studio';
/** Nos testes, um servidor deste computador faz o papel do GitHub. */
const LOCAL = process.env.GCPDS_TEST === '1' && /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.GCPDS_UPDATE_URL || '') ? process.env.GCPDS_UPDATE_URL! : '';
const WEB = LOCAL || `https://github.com/${REPOSITORY}`, DAY = 86_400_000;
const EVERY: Record<Settings['update']['frequency'], number> = { never: Infinity, startup: 0, daily: DAY, weekly: 7 * DAY, monthly: 30 * DAY };
export const due = (u: Settings['update']) => u.frequency !== 'never' && Date.now() - (u.lastCheck || 0) >= EVERY[u.frequency];
interface Manifest { version: string; notes: string; texts?: Record<string, string>; published: string; files: { name: string; size: number; sha256: string }[] }

export async function checkForUpdate(language = 'pt'): Promise<UpdateInfo | null> {
    let response: Response; const options = { headers: { 'User-Agent': `GCP-Design-Studio/${app.getVersion()}` }, signal: AbortSignal.timeout(20_000) };
    try { response = await fetch(`${WEB}/releases/latest/download/atualizacao.json`, options); } catch { throw new Error('Sem conexão com o GitHub para verificar atualizações. Verifique a internet.'); }
    if (response.status === 404) return null; // ainda não há versão publicada
    if (!response.ok) throw new Error('O GitHub não respondeu agora. Tente novamente mais tarde.');
    const m = await response.json() as Manifest;
    if (typeof m?.version !== 'string' || !Array.isArray(m.files)) throw new Error('As informações da nova versão estão incompletas. Tente novamente mais tarde.');
    if (!newer(m.version, app.getVersion())) return null;
    const page = `${WEB}/releases/tag/v${encodeURIComponent(m.version)}`, base = { version: m.version, current: app.getVersion(), notes: String(m.texts?.[language] || m.notes || ''), published: String(m.published || '') };
    const kind = linuxPackaging(process.env, existsSync, process.execPath), file = pickFile(m.files, process.platform, process.arch, kind);
    if (!file || !/^[0-9a-f]{64}$/i.test(file.sha256) || !canReplace(file.name)) return { ...base, size: file?.size || 0, assetName: file?.name || '', assetUrl: page, manual: true };
    return { ...base, size: file.size, assetName: file.name, assetUrl: `${WEB}/releases/download/v${encodeURIComponent(m.version)}/${encodeURIComponent(file.name)}`, sha256: file.sha256.toLowerCase() };
}
/** Esta cópia consegue se trocar sozinha? Senão, abrimos a página de downloads. */
function canReplace(name: string) {
    if (process.platform === 'win32') return !process.env.PORTABLE_EXECUTABLE_FILE;
    if (process.platform === 'darwin') { const bundle = appBundle(process.execPath); return /\.zip$/i.test(name) && Boolean(bundle) && !/^\/Volumes\/GCP|\/AppTranslocation\//.test(bundle!); }
    return /\.AppImage$/i.test(name) ? Boolean(process.env.APPIMAGE) : existsSync('/usr/bin/pkexec');
}
export async function installUpdate(info: UpdateInfo, progress: (done: number, total: number) => void) {
    if (!info.assetUrl.startsWith(`${WEB}/releases/`)) throw new Error('Endereço de atualização inválido.');
    if (info.manual || !info.sha256) { await shell.openExternal(info.assetUrl); return; }
    const folder = await mkdtemp(join(tmpdir(), 'gcp-design-studio-')), file = join(folder, basename(info.assetName));
    try {
        const response = await fetch(info.assetUrl, { headers: { 'User-Agent': `GCP-Design-Studio/${app.getVersion()}` }, signal: AbortSignal.timeout(60 * 60_000) }).catch(() => { throw new Error('Não foi possível baixar a atualização. Verifique a internet.'); });
        if (!response.ok || !response.body) throw new Error('Não foi possível baixar a atualização. Tente novamente mais tarde.');
        const out = createWriteStream(file, { mode: 0o700 }), hash = createHash('sha256'); let done = 0;
        for await (const chunk of response.body as any as AsyncIterable<Uint8Array>) { hash.update(chunk); done += chunk.length; if (!out.write(chunk)) await new Promise<void>(r => out.once('drain', () => r())); progress(done, info.size); }
        await new Promise<void>((resolve, reject) => { out.on('error', reject); out.end(() => resolve()); });
        if (hash.digest('hex') !== info.sha256) throw new Error('O arquivo baixado não confere com a assinatura publicada (SHA-256). A atualização foi cancelada.');
        await apply(file, folder);
    } catch (error) { await rm(folder, { recursive: true, force: true }).catch(() => undefined); throw error; }
}
const run = (command: string, args: string[]) => new Promise<number>((resolve, reject) => { const child = spawn(command, args, { stdio: 'ignore' }); child.on('error', reject); child.on('exit', code => resolve(code ?? 1)); });
const detached = (command: string, args: string[], env = process.env) => spawn(command, args, { detached: true, stdio: 'ignore', env }).unref();
const leave = () => setTimeout(() => app.quit(), 600);
async function apply(file: string, folder: string) {
    if (process.platform === 'win32') { detached(file, ['/S', '--force-run']); leave(); return; }
    if (process.platform === 'darwin') {
        const bundle = appBundle(process.execPath)!;
        if (await run('/usr/bin/ditto', ['-x', '-k', file, join(folder, 'novo')])) throw new Error('Não foi possível abrir o pacote da atualização.');
        const fresh = join(folder, 'novo', 'GCP Design Studio.app');
        if (!existsSync(fresh) || await run('/usr/bin/codesign', ['--verify', '--deep', fresh])) throw new Error('O pacote da atualização está incompleto.');
        // A troca acontece depois que o aplicativo fecha. Se a cópia falhar, a versão atual volta para o lugar.
        const script = `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.3; done; BAK="$OLD.anterior"; rm -rf "$BAK"; if mv "$OLD" "$BAK"; then if /usr/bin/ditto "$NEW" "$OLD"; then rm -rf "$BAK"; else rm -rf "$OLD"; mv "$BAK" "$OLD"; fi; fi; rm -rf "$TMPD"; /usr/bin/open "$OLD"`;
        detached('/bin/sh', ['-c', script], { ...process.env, OLD: bundle, NEW: fresh, TMPD: folder }); leave(); return;
    }
    if (/\.AppImage$/i.test(file)) { const target = process.env.APPIMAGE!, next = join(dirname(target), `.${basename(target)}.novo`); await copyFile(file, next); await chmod(next, 0o755); await rename(next, target); detached(target, []); leave(); return; }
    if (/\.tar\.gz$/i.test(file) && await run('/usr/bin/tar', ['-xzf', file, '-C', folder])) throw new Error('Não foi possível abrir o pacote da atualização.');
    const install = /\.tar\.gz$/i.test(file) ? ['/bin/sh', join(folder, basename(file).replace(/\.tar\.gz$/i, ''), 'instalar.sh')] : /\.deb$/i.test(file) ? ['/usr/bin/apt-get', 'install', '-y', '--allow-downgrades', file] : /\.pkg\.tar\.\w+$/i.test(file) ? ['/usr/bin/pacman', '-U', '--noconfirm', file] : existsSync('/usr/bin/dnf') ? ['/usr/bin/dnf', 'install', '-y', '--nogpgcheck', file] : existsSync('/usr/bin/zypper') ? ['/usr/bin/zypper', '--non-interactive', 'install', '--allow-unsigned-rpm', file] : ['/usr/bin/rpm', '-U', '--replacepkgs', file];
    await chmod(folder, 0o755); await chmod(file, 0o644);
    const code = await run('/usr/bin/pkexec', install);
    if (code === 126 || code === 127) throw new Error('A instalação foi cancelada: a senha de administrador não foi confirmada.');
    if (code) throw new Error('O gerenciador de pacotes não conseguiu instalar a atualização. Baixe o pacote na página do projeto.');
    detached('/usr/bin/gcp-design-studio', []); leave();
}
