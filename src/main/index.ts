/** Processo principal: janela, dados, arquivos, IA, conector e atualizações. Autoria: Bruno Albertini | Gestão Cultural Pro. */
import { app, BrowserWindow, clipboard, desktopCapturer, dialog, ipcMain, Menu, nativeTheme, net, protocol, safeStorage, screen, session, shell, systemPreferences, type MenuItemConstructorOptions } from 'electron';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import type { AiProvider, AiRequest, AiSettings, AppInfo, Channel, ListRequest, Settings, StudioEvent, UpdateInfo, VoiceRequest, WriteOp } from '../shared/bridge';
import { invoke as askAi, listModels, probe, PROVIDERS, ready as aiReady, speak, type Target } from './ai';
import { describe, keepCopy, openTarget, type LinkTools } from './links';
import { readBackup, writeBackup } from './backup';
import { Connector } from './connector';
import { Store } from './db';
import { packDeck, unpackDeck } from './deckfile';
import { sealSecret, unsealSecret } from './local-vault';
import { inside, MEDIA_URL, mediaFile, ORIGIN, saveMedia, SCHEME, serveFile } from './media';
import type { Desk } from './mcp/core';
import { SettingsFile } from './settings';
import { checkForUpdate, due, installUpdate, REPOSITORY } from './updates';

const DEV = !app.isPackaged && process.env.GCPDS_DEV, TEST = process.env.GCPDS_TEST === '1' && Boolean(process.env.GCPDS_DATA); // teste só com pasta de dados própria: nunca toca nos arquivos da pessoa
if (process.env.GCPDS_DATA) app.setPath('userData', resolve(process.env.GCPDS_DATA));
app.setName('GCP Design Studio');
if (process.platform === 'win32') app.setAppUserModelId('br.com.gestaoculturalpro.designstudio');
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } }]);
if (!app.requestSingleInstanceLock()) app.exit(0);

const CSP = ["default-src 'self'", "script-src 'self' 'wasm-unsafe-eval' blob:", "worker-src 'self' blob:", "style-src 'self' 'unsafe-inline'", "img-src 'self' https: data: blob:", "media-src 'self' https: data: blob:", "font-src 'self' https: data: blob:", "connect-src 'self' https: data: blob:", 'frame-src https://www.youtube-nocookie.com https://www.youtube.com blob:', "object-src 'none'", "base-uri 'self'", "form-action 'none'"].join('; ');
const data = join(app.getPath('userData'), 'dados'), media = join(data, 'midias'), renderer = join(__dirname, '../renderer');
mkdirSync(media, { recursive: true });
const settings = new SettingsFile(app.getPath('userData'));
let win: BrowserWindow | null = null, quitting = false, uiReady = false, update: UpdateInfo | null = null, installing = false;
const waiting: string[] = [];
const send = (event: StudioEvent, payload?: unknown) => { if (win && !win.isDestroyed()) win.webContents.send(event, payload); };
const store = new Store(data, list => send('db:changed', list));
const vault = { platform: process.platform, keyFile: join(app.getPath('userData'), 'chave-local.bin'), systemVault: safeStorage };

const language = () => { const chosen = settings.value.language === 'auto' ? app.getLocale() : settings.value.language; return chosen.startsWith('es') ? 'es' : chosen.startsWith('pt') ? 'pt' : 'en'; };
const L = (pt: string, en: string, es: string) => ({ pt, en, es })[language() as 'pt'];

// Perguntas à janela: conteúdo ainda não gravado e desenho dos slides.
const asks = new Map<string, (v: any) => void>();
ipcMain.on('reply', (event, id: string, payload) => { if (trusted(event)) { asks.get(id)?.(payload); asks.delete(id); } });
const ask = async (event: StudioEvent, payload: object, ms = 60_000): Promise<any> => {
    await ensureWindow(false);
    const id = randomUUID();
    const out = await new Promise<any>((done, fail) => { const timer = setTimeout(() => { asks.delete(id); fail(new Error('A janela não respondeu.')); }, ms); asks.set(id, v => { clearTimeout(timer); done(v); }); send(event, { ...payload, reply: id }); });
    if (out?.error) throw new Error(out.error);
    return out?.value ?? null;
};
const desk: Desk = {
    store,
    room: { read: async id => (win && uiReady ? ask('room:read', { id }) : null), commit: async (id, next) => { await ask('room:commit', { id, next }); }, render: (content, slide) => ask('room:render', { content, slide }) },
    files: { save: (path, bytes) => saveMedia(media, path, bytes) },
    speak: async (text, voice, manner) => { const { model: _m, ...t } = await target('gemini'); return speak(t, { text, voice, manner }); },
    open: id => { void ensureWindow(true).then(() => { show(); send('deck:open', id); }); },
    name: () => settings.value.name,
};
const connector = new Connector(settings, desk, { version: app.getVersion(), data: app.getPath('userData'), script: join(__dirname, 'ponte.cjs'), icon: join(__dirname, 'conector.png'), deliver: file => deliver(file), port: TEST ? 0 : undefined, app: process.env.APPIMAGE || process.execPath, appArgs: app.isPackaged ? [] : [app.getAppPath()], configFile: TEST ? join(app.getPath('userData'), 'claude', 'claude_desktop_config.json') : undefined, codeFile: TEST ? join(app.getPath('userData'), 'claude', '.claude.json') : undefined });

/** Abre a extensão no Claude, mesmo que outro programa esteja associado ao arquivo. Nos testes, nada é aberto. */
const deliver = async (file: string) => {
    if (TEST) return !existsSync(join(app.getPath('userData'), 'sem-claude'));
    if (process.platform === 'darwin') return new Promise<boolean>(done => execFile('/usr/bin/open', ['-b', 'com.anthropic.claudefordesktop', file], error => done(!error)));
    return !(await shell.openPath(file));
};
/** Links para arquivos: o que a pessoa escolheu abre direto; o resto pergunta antes. */
const links: LinkTools = {
    media, known: () => settings.value.linkPaths || [], remember: target => settings.set({ linkPaths: [target, ...(settings.value.linkPaths || []).filter(p => p !== target)].slice(0, 2000) }),
    confirm: async (name, path) => !TEST && (await dialog.showMessageBox(win!, { type: 'question', buttons: [L('Abrir', 'Open', 'Abrir'), L('Cancelar', 'Cancel', 'Cancelar')], defaultId: 1, cancelId: 1, message: L(`Abrir “${name}”?`, `Open “${name}”?`, `¿Abrir “${name}”?`), detail: `${path}\n\n${L('Este link veio com a apresentação. Abra só se você confia em quem enviou.', 'This link came with the presentation. Open it only if you trust the sender.', 'Este enlace vino con la presentación. Ábrelo solo si confías en quien la envió.')}` })).response === 0,
    launch: async file => { if (TEST) { await writeFile(join(app.getPath('userData'), 'aberto.txt'), file); return ''; } return shell.openPath(file); },
};
function show() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
let creating: Promise<void> | null = null;
/** Abre a janela se não houver uma e espera a interface ficar pronta. */
async function ensureWindow(visible: boolean) { if (!win) { uiReady = false; creating = new Promise(done => { ready = done; }); createWindow(visible); } if (!uiReady) await creating; }
let ready: () => void = () => undefined;

function createWindow(visible = true) {
    const { bounds } = settings.value, seen = bounds?.x !== undefined && screen.getAllDisplays().some(d => bounds.x! < d.bounds.x + d.bounds.width - 80 && bounds.x! + bounds.width > d.bounds.x + 80 && bounds.y! >= d.bounds.y - 20 && bounds.y! < d.bounds.y + d.bounds.height - 80);
    const area = screen.getPrimaryDisplay().workAreaSize;
    const w = win = new BrowserWindow({
        width: Math.min(bounds?.width || 1440, area.width), height: Math.min(bounds?.height || 900, area.height), ...(seen ? { x: bounds!.x, y: bounds!.y } : {}), minWidth: 980, minHeight: 640, show: false,
        title: 'GCP Design Studio', backgroundColor: nativeTheme.shouldUseDarkColors ? '#14131b' : '#f7f6fa', titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default', trafficLightPosition: { x: 16, y: 18 }, autoHideMenuBar: true,
        ...(process.platform === 'linux' ? { icon: join(__dirname, '../renderer/icone-256.png') } : {}),
        webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, backgroundThrottling: false },
    });
    if (bounds?.maximized) w.maximize();
    w.once('ready-to-show', () => { if (visible) w.show(); });
    const keep = () => { if (!w.isDestroyed() && !w.isMinimized() && !w.isFullScreen()) settings.set({ bounds: { ...w.getNormalBounds(), maximized: w.isMaximized() } }); };
    let timer: NodeJS.Timeout | undefined; const later = () => { clearTimeout(timer); timer = setTimeout(keep, 600); }; w.on('resize', later); w.on('move', later);
    // Antes de fechar, a janela grava o que ainda está na memória.
    w.on('close', event => {
        event.preventDefault(); clearTimeout(timer); keep();
        const flush = uiReady && !w.webContents.isCrashed() ? w.webContents.executeJavaScript('window.__flush && window.__flush()').catch(() => undefined) : Promise.resolve();
        void Promise.race([flush, new Promise(r => setTimeout(r, 8000))]).then(() => { if (w.isDestroyed()) return; w.destroy(); if (win === w) { win = null; uiReady = false; } if (quitting) app.quit(); });
    });
    w.webContents.on('render-process-gone', (_e, details) => { console.error('[janela]', details.reason); uiReady = false; if (!quitting && details.reason !== 'clean-exit') w.webContents.reload(); });
    w.webContents.setWindowOpenHandler(({ url }) => {
        if (!url || url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#0b0d16', title: L('Visão do apresentador', 'Presenter view', 'Vista del presentador'), titleBarStyle: 'default', width: 1120, height: 720 } };
        if (url.startsWith(MEDIA_URL)) { const file = mediaFile(media, url); if (file && /\.(webm|mp4|mov|mp3|wav|ogg|m4a|png|jpe?g|webp|gif|pdf)$/i.test(file)) void shell.openPath(file); } else if (url.startsWith(`${ORIGIN}/`)) { const page = new URL(url).searchParams.get('pagina'); if (page) send('menu', { page }); } else openOutside(url);
        return { action: 'deny' };
    });
    w.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(`${ORIGIN}/`)) { event.preventDefault(); openOutside(url); } });
    w.webContents.on('context-menu', (_e, p) => {
        if (!p.isEditable && !p.selectionText) return;
        const fixes: MenuItemConstructorOptions[] = p.misspelledWord ? [...p.dictionarySuggestions.slice(0, 5).map(word => ({ label: word, click: () => w.webContents.replaceMisspelling(word) })), { type: 'separator' as const }] : [];
        Menu.buildFromTemplate([...fixes, ...(p.isEditable ? [{ role: 'cut' as const, label: L('Recortar', 'Cut', 'Cortar') }] : []), { role: 'copy', label: L('Copiar', 'Copy', 'Copiar') }, ...(p.isEditable ? [{ role: 'paste' as const, label: L('Colar', 'Paste', 'Pegar') }] : []), { role: 'selectAll', label: L('Selecionar tudo', 'Select all', 'Seleccionar todo') }]).popup({ window: w });
    });
    void w.loadURL(`${ORIGIN}/index.html`);
}
const openOutside = (url: string) => { if (/^(https?|mailto|tel):/i.test(url)) void shell.openExternal(url); };
const trusted = (event: { senderFrame: { url: string } | null }) => Boolean(event.senderFrame?.url.startsWith(`${ORIGIN}/`));

function buildMenu() {
    const go = (label: string, action: string, accelerator?: string): MenuItemConstructorOptions => ({ label, accelerator, click: () => { void ensureWindow(true).then(() => { show(); send('menu', { action }); }); } }), line = { type: 'separator' as const }, mac = process.platform === 'darwin';
    const about = go(L('Sobre o GCP Design Studio', 'About GCP Design Studio', 'Acerca de GCP Design Studio'), 'about'), prefs = go(L('Configurações…', 'Settings…', 'Configuración…'), 'settings', 'CmdOrCtrl+,'), news = go(L('Verificar atualizações…', 'Check for updates…', 'Buscar actualizaciones…'), 'updates');
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        ...(mac ? [{ label: 'GCP Design Studio', submenu: [about, news, line, prefs, line, { role: 'services' as const, label: L('Serviços', 'Services', 'Servicios') }, line, { role: 'hide' as const, label: L('Ocultar', 'Hide', 'Ocultar') }, { role: 'hideOthers' as const, label: L('Ocultar outros', 'Hide others', 'Ocultar otros') }, { role: 'unhide' as const, label: L('Mostrar tudo', 'Show all', 'Mostrar todo') }, line, { role: 'quit' as const, label: L('Encerrar', 'Quit', 'Salir') }] }] : []),
        { label: L('Arquivo', 'File', 'Archivo'), submenu: [go(L('Nova apresentação ou design…', 'New presentation or design…', 'Nueva presentación o diseño…'), 'new', 'CmdOrCtrl+Shift+N'), go(L('Abrir arquivo .gcpdesign…', 'Open .gcpdesign file…', 'Abrir archivo .gcpdesign…'), 'open', 'CmdOrCtrl+O'), line, go(L('Cópia de segurança…', 'Backup…', 'Copia de seguridad…'), 'data'), line, { role: 'close', label: L('Fechar janela', 'Close window', 'Cerrar ventana') }, ...(mac ? [] : [prefs, line, { role: 'quit' as const, label: L('Sair', 'Quit', 'Salir') }])] },
        { label: L('Editar', 'Edit', 'Editar'), submenu: [{ role: 'undo', label: L('Desfazer', 'Undo', 'Deshacer') }, { role: 'redo', label: L('Refazer', 'Redo', 'Rehacer') }, line, { role: 'cut', label: L('Recortar', 'Cut', 'Cortar') }, { role: 'copy', label: L('Copiar', 'Copy', 'Copiar') }, { role: 'paste', label: L('Colar', 'Paste', 'Pegar') }, { role: 'selectAll', label: L('Selecionar tudo', 'Select all', 'Seleccionar todo') }] },
        { label: L('Janela', 'Window', 'Ventana'), submenu: [{ role: 'minimize', label: L('Minimizar', 'Minimize', 'Minimizar') }, { role: 'togglefullscreen', label: L('Tela cheia', 'Full screen', 'Pantalla completa') }, ...(app.isPackaged ? [] : [line, { role: 'toggleDevTools' as const }, { role: 'reload' as const }])] },
        { label: L('Ajuda', 'Help', 'Ayuda'), submenu: [go(L('Novidades', "What's new", 'Novedades'), 'news'), { label: L('Página do projeto', 'Project page', 'Página del proyecto'), click: () => openOutside(`https://github.com/${REPOSITORY}`) }, { label: L('Relatar um problema', 'Report a problem', 'Informar de un problema'), click: () => openOutside(`https://github.com/${REPOSITORY}/issues`) }, ...(mac ? [] : [line, news, about])] },
    ]));
}

// IA: a chave nunca vai para a janela.
const baseUrl = (p: AiProvider) => settings.value.ai.baseUrls[p] || PROVIDERS[p].baseUrl, modelOf = (p: AiProvider) => settings.value.ai.models[p] || PROVIDERS[p].model;
const keyOf = async (p: AiProvider) => { const sealed = settings.value.ai.keys[p]; if (!sealed) return ''; try { return await unsealSecret(sealed, vault); } catch { return ''; } };
const target = async (p = settings.value.ai.provider): Promise<Target> => ({ provider: p, model: modelOf(p), baseUrl: baseUrl(p), key: await keyOf(p) });
const aiSettings = async (): Promise<AiSettings> => { const { provider, keys } = settings.value.ai; return { provider, model: modelOf(provider), baseUrl: baseUrl(provider), hasKey: Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, Boolean(v)])), ready: !aiReady(await target()) }; };
const saveAi = async (patch: { provider?: AiProvider; model?: string; baseUrl?: string; key?: string }) => {
    const ai = structuredClone(settings.value.ai), p = patch.provider || ai.provider; if (!Object.hasOwn(PROVIDERS, p)) throw new Error('Provedor desconhecido.');
    ai.provider = p; if (patch.model !== undefined) ai.models[p] = patch.model.trim(); if (patch.baseUrl !== undefined) { const url = patch.baseUrl.trim(); if (url && !/^https?:\/\/[^\s]+$/i.test(url)) throw new Error('O endereço precisa começar com http:// ou https://.'); if (url && url !== PROVIDERS[p].baseUrl) ai.baseUrls[p] = url; else delete ai.baseUrls[p]; }
    if (patch.key !== undefined) { const key = patch.key.trim(); if (key) ai.keys[p] = await sealSecret(key, vault); else delete ai.keys[p]; }
    settings.set({ ai }); return aiSettings();
};
const attempt = async <T,>(run: () => Promise<T>) => { try { return { value: await run() }; } catch (error) { return { error: (error as Error).message }; } };

const publicSettings = (): Settings => { const { language: l, theme, followSystem, name, welcomed, newsSeen, connector: c, update: u } = settings.value; return { language: l, theme, followSystem, name, welcomed, newsSeen, connector: c, update: u }; };
const checkUpdates = async () => { const found = await checkForUpdate(language()); update = found; settings.set({ update: { ...settings.value.update, lastCheck: Date.now() } }); if (found) send('update:found', found); return found; };
const openDeckFile = async (file: string) => { if (!/\.gcpdesign$/i.test(file) || !statSync(file).isFile()) throw new Error('Escolha um arquivo .gcpdesign.'); return unpackDeck(store, media, await readFile(file)); };
/** Arquivos abertos pelo sistema (dois cliques, "Abrir com") ou por outra janela do aplicativo. */
const openFromSystem = (files: string[]) => { waiting.push(...files); if (uiReady) void drain(); };
async function drain() { while (waiting.length) { const file = waiting.shift()!; try { send('file:opened', { id: await openDeckFile(file) }); } catch (error) { send('file:opened', { error: (error as Error).message }); } } }
const cleanName = (title: string) => title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 120) || 'Apresentacao';
const saveTo = async (name: string, filters: Electron.FileFilter[]) => { if (TEST) return join(app.getPath('userData'), name); const out = await dialog.showSaveDialog(win!, { defaultPath: join(app.getPath('documents'), name), filters }); return out.canceled ? null : out.filePath; };

const handlers: Record<Channel, (...args: any[]) => unknown> = {
    'db:get': (col: string, id: string) => store.get(col, id),
    'db:list': (request: ListRequest) => store.list(request),
    'db:write': (ops: WriteOp[]) => store.write(ops),
    'media:save': (path: string, bytes: ArrayBuffer, more?: boolean) => saveMedia(media, path, new Uint8Array(bytes), more === true),
    'ai:invoke': async (request: AiRequest) => { const out = await attempt(async () => askAi(await target(), request)); return 'error' in out ? out : { text: out.value }; },
    // A amostra de cada voz é pedida uma vez e fica guardada no computador. As primeiras, com a instrução falada junto, não são mais usadas.
    'ai:voice': (request: VoiceRequest) => attempt(async () => {
        const kept = request.sample && /^[A-Za-z]+$/.test(request.voice) ? join(app.getPath('userData'), 'vozes', `${request.voice}-2.wav`) : '';
        if (kept && existsSync(kept)) return { audio: (await readFile(kept)).toString('base64'), mimeType: 'audio/wav' };
        const { model: _m, ...t } = await target('gemini'), out = await speak(t, request);
        if (kept && out.mimeType === 'audio/wav') { mkdirSync(join(app.getPath('userData'), 'vozes'), { recursive: true }); await writeFile(kept, Buffer.from(out.audio, 'base64')).catch(() => undefined); }
        return out;
    }),
    'ai:settings': aiSettings,
    'ai:save': (patch: any) => attempt(() => saveAi(patch)),
    'ai:models': (p: AiProvider) => attempt(async () => { const { model: _m, ...t } = await target(p); return listModels(t); }),
    'ai:test': () => attempt(async () => probe(await target())),
    'connector:status': () => connector.status(),
    'connector:toggle': (on: boolean) => connector.toggle(Boolean(on)),
    'connector:claude-desktop': (on: boolean, simple?: boolean) => attempt(() => connector.claudeDesktop(Boolean(on), simple === true)),
    'connector:claude-code': (on: boolean) => attempt(() => connector.claudeCode(Boolean(on))),
    'connector:renew': () => connector.renew(),
    'app:info': (): AppInfo => ({ version: app.getVersion(), platform: process.platform, arch: process.arch, locale: app.getLocale(), systemDark: nativeTheme.shouldUseDarkColors, dataFolder: data, repository: `https://github.com/${REPOSITORY}`, packaged: app.isPackaged }),
    'app:settings': publicSettings,
    'app:save': (patch: Partial<Settings>) => {
        const allowed = ['language', 'theme', 'followSystem', 'name', 'welcomed', 'newsSeen', 'update'], next = Object.fromEntries(Object.entries(patch || {}).filter(([k]) => allowed.includes(k)));
        settings.set(next as any); if ('language' in next) buildMenu(); return publicSettings();
    },
    'app:open-external': (url: string) => openOutside(String(url)),
    'app:copy': (text: string) => clipboard.writeText(String(text)),
    'app:reveal': (file: string) => { if (saved.has(file)) shell.showItemInFolder(file); },
    'app:data-folder': () => shell.openPath(data),
    'app:backup': () => attempt(async () => { const file = await saveTo(`GCP-Design-Studio-copia-${new Date().toISOString().slice(0, 10)}.zip`, [{ name: 'ZIP', extensions: ['zip'] }]); if (!file) return null; await writeBackup(store, media, file); saved.add(file); return file; }),
    'app:restore': (path?: string) => attempt(async () => { let file = TEST ? path : undefined; if (!file) { const out = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'ZIP', extensions: ['zip'] }] }); file = out.filePaths[0]; } if (!file) return false; await readBackup(file, data, media, run => store.swap(run)); send('db:reset'); return true; }),
    'file:open': (paths?: string[]) => attempt(async () => { let files = Array.isArray(paths) ? paths.map(String) : []; if (!files.length) files = (await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'GCP Design Studio', extensions: ['gcpdesign'] }] })).filePaths; const ids: string[] = []; for (const file of files) ids.push(await openDeckFile(file)); return ids; }),
    'file:export': (id: string) => attempt(async () => { const { title, bytes } = await packDeck(store, media, id, app.getVersion()), file = await saveTo(`${cleanName(title)}.gcpdesign`, [{ name: 'GCP Design Studio', extensions: ['gcpdesign'] }]); if (!file) return null; await writeFile(file, bytes); saved.add(file); return file; }),
    'file:pending': () => drain(),
    'link:pick': (folder: boolean, path?: string) => attempt(async () => { const file = TEST ? path : (await dialog.showOpenDialog(win!, { properties: [folder ? 'openDirectory' : 'openFile'] })).filePaths[0]; if (!file) return null; const found = await describe(file); links.remember(file); return found; }),
    'link:check': (target: string) => attempt(async () => { const path = String(target); if (!links.known().includes(path)) return null; return describe(path).catch(() => null); }),
    'link:keep': (path: string) => attempt(() => keepCopy(String(path), links)),
    'link:open': (target: string) => attempt(() => openTarget(String(target), links)),
    'update:status': () => update,
    'update:check': () => attempt(checkUpdates),
    'update:install': () => attempt(async () => { if (!update || installing) return; installing = true; try { await installUpdate(update, (done, total) => send('update:progress', { done, total })); } finally { installing = false; } }),
    ready: () => { uiReady = true; ready(); void drain(); if (update) send('update:found', update); },
};
/** Arquivos que o aplicativo salvou: só eles podem ser mostrados na pasta. */
const saved = new Set<string>();

app.on('second-instance', (_e, argv) => { const files = argv.filter(a => /\.gcpdesign$/i.test(a)); void ensureWindow(true).then(() => { show(); openFromSystem(files); }); });
app.on('open-file', (event, file) => { event.preventDefault(); openFromSystem([file]); if (app.isReady()) void ensureWindow(true).then(show); });
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (process.platform !== 'darwin' || quitting) app.quit(); });
/** Cópia diária, marcada para depois da abertura. Cancelada ao sair, porque o banco já fechou. */
let backup: NodeJS.Timeout | undefined;
app.on('will-quit', () => { clearTimeout(backup); connector.stop(); store.close(); });
app.on('activate', () => { void ensureWindow(true).then(show); });
app.on('web-contents-created', (_e, contents) => contents.on('will-attach-webview', event => event.preventDefault()));

void app.whenReady().then(async () => {
    protocol.handle(SCHEME, async request => {
        const url = new URL(request.url); if (url.host !== 'app') return new Response(null, { status: 404 });
        const same = request.headers.get('origin'); if (same && same !== ORIGIN && same !== 'null') return new Response(null, { status: 403 });
        if (request.url.startsWith(MEDIA_URL)) { const file = inside(media, url.pathname.slice('/media/'.length)); return file ? serveFile(file, request, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:", 'X-Content-Type-Options': 'nosniff' }) : new Response(null, { status: 404 }); }
        if (DEV) return net.fetch(DEV + url.pathname + url.search, { method: request.method, headers: request.headers, bypassCustomProtocolHandlers: true });
        const file = inside(renderer, url.pathname === '/' ? 'index.html' : url.pathname.slice(1)); if (!file) return new Response(null, { status: 404 });
        return serveFile(file, request, { 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*', ...(file.endsWith('.html') ? { 'Content-Security-Policy': CSP } : {}) });
    });
    const s = session.defaultSession;
    // O player do YouTube exige saber de onde foi aberto.
    s.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/*'] }, (details, done) => { const headers = details.requestHeaders; if (!headers.Referer || !/^https:/.test(headers.Referer)) headers.Referer = 'https://www.gestaoculturalpro.com.br/'; done({ requestHeaders: headers }); });
    const allowed = new Set(['media', 'fullscreen', 'clipboard-read', 'clipboard-sanitized-write', 'display-capture', 'keyboardLock', 'pointerLock', 'local-fonts']);
    s.setPermissionCheckHandler((contents, permission, origin) => (origin.replace(/\/$/, '') === ORIGIN || contents === null) && allowed.has(permission));
    s.setPermissionRequestHandler((_contents, permission, done, details) => {
        const own = details.requestingUrl.startsWith(`${ORIGIN}/`) && allowed.has(permission); if (!own && permission !== 'fullscreen') return done(false);
        if (permission !== 'media' || process.platform !== 'darwin') return done(true);
        const types = (details as Electron.MediaAccessPermissionRequest).mediaTypes || []; void Promise.all(types.map(t => systemPreferences.askForMediaAccess(t === 'video' ? 'camera' : 'microphone'))).then(list => done(list.every(Boolean)), () => done(false));
    });
    s.setDisplayMediaRequestHandler((_request, done) => { void desktopCapturer.getSources({ types: ['screen'] }).then(list => done(list[0] ? { video: list[0] } : {}), () => done({})); }, { useSystemPicker: true });
    s.on('will-download', (_e, item) => {
        if (TEST) item.setSavePath(join(app.getPath('userData'), item.getFilename())); else item.setSaveDialogOptions({ defaultPath: join(app.getPath('downloads'), item.getFilename()) });
        item.once('done', (_event, state) => { const file = item.getSavePath(); if (state === 'completed') saved.add(file); if (state !== 'cancelled') send('download:done', { ok: state === 'completed', file, name: basename(file || item.getFilename()) }); });
    });
    for (const [channel, run] of Object.entries(handlers)) ipcMain.handle(channel, (event, ...args) => { if (!trusted(event)) throw new Error('Origem não permitida.'); return run(...args); });
    nativeTheme.on('updated', () => send('theme:system', nativeTheme.shouldUseDarkColors));
    buildMenu();
    if (settings.value.connector) await connector.start();
    openFromSystem(process.argv.slice(1).filter(a => /\.gcpdesign$/i.test(a) && existsSync(a)));
    void ensureWindow(true);
    backup = setTimeout(() => { try { store.dailyBackup(); store.trimVersions(); } catch (error) { console.error('[dados]', error); } }, 15_000); backup.unref();
    const look = () => { if (!TEST && due(settings.value.update)) void checkUpdates().catch(() => undefined); };
    setTimeout(look, 6000).unref(); setInterval(() => { const f = settings.value.update.frequency; if (f !== 'startup') look(); }, 6 * 3600_000).unref();
});
