/** Liga e desliga o conector e registra o aplicativo no Claude Desktop e no Claude Code. */
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { ConnectorStatus } from '../shared/bridge';
import type { Desk } from './mcp/core';
import { installed, NAME, packExtension } from './extension';
import { catalog, startServer } from './mcp/server';
import type { SettingsFile } from './settings';

const KEY = NAME, PORT = 47831;
export const claudeConfig = (platform = process.platform, env = process.env, home = homedir()) => (platform === 'darwin' ? join(home, 'Library/Application Support/Claude/claude_desktop_config.json') : platform === 'win32' ? join(env.APPDATA || join(home, 'AppData/Roaming'), 'Claude/claude_desktop_config.json') : join(env.XDG_CONFIG_HOME || join(home, '.config'), 'Claude/claude_desktop_config.json'));
/** Arquivo do Claude Code com os conectores da pessoa: vale para o terminal e para as extensões dos editores. */
export const claudeCodeConfig = (env = process.env, home = homedir()) => join(env.CLAUDE_CONFIG_DIR || home, '.claude.json');
const registered = (file: string) => { try { return Boolean(JSON.parse(readFileSync(file, 'utf8')).mcpServers?.[KEY]); } catch { return false; } };
/** Acrescenta só o nosso registro; o que já existe no arquivo fica como está. */
export function register(path: string, entry: object | null) {
    const file = existsSync(path) ? realpathSync(path) : path; if (!entry && !existsSync(file)) return;
    let config: any = {};
    if (existsSync(file)) { const text = readFileSync(file, 'utf8'); if (text.trim()) { try { config = JSON.parse(text); } catch { throw new Error('O arquivo de configuração do Claude está com erro de escrita. Corrija ou apague o arquivo e tente de novo.'); } } copyFileSync(file, `${file}.antes-do-gcp`); }
    if (!config || typeof config !== 'object' || Array.isArray(config)) config = {};
    const servers = { ...(config.mcpServers || {}) }; if (entry) servers[KEY] = entry; else delete servers[KEY];
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.novo`, mode = existsSync(file) ? statSync(file).mode & 0o777 : 0o600; writeFileSync(temp, JSON.stringify({ ...config, mcpServers: servers }, null, 2), { mode }); renameSync(temp, file);
}
export class Connector {
    private running: { port: number; server: Server } | null = null; private error = ''; private folder: string;
    constructor(private settings: SettingsFile, private desk: Desk, private options: { version: string; data: string; script: string; icon: string; app: string; appArgs: string[]; /** Entrega a extensão ao Claude; falso quando não há quem abra. */ deliver: (file: string) => Promise<boolean>; port?: number; configFile?: string; codeFile?: string }) { this.folder = join(options.data, 'conector'); }
    private get config() { return this.options.configFile || claudeConfig(); }
    private get codeConfig() { return this.options.codeFile || claudeCodeConfig(); }
    private entry() { return { command: this.options.app, args: [join(this.folder, 'ponte.cjs')], env: { ELECTRON_RUN_AS_NODE: '1' } }; }
    async start() {
        if (this.running) return;
        this.error = '';
        try {
            const token = this.settings.value.connectorToken || randomBytes(32).toString('hex');
            const run = await startServer(this.desk, { version: this.options.version, token, port: this.options.port ?? this.settings.value.connectorPort ?? PORT });
            this.running = run; this.settings.set({ connectorToken: token, connectorPort: run.port });
            mkdirSync(this.folder, { recursive: true });
            // Fora do pacote: o caminho não muda quando o aplicativo se atualiza ou roda como AppImage.
            writeFileSync(join(this.folder, 'ponte.cjs'), readFileSync(this.options.script));
            writeFileSync(join(this.folder, 'ferramentas.json'), JSON.stringify(catalog(this.options.version)));
            this.address({ port: run.port, token });
        } catch (error) { this.error = (error as Error).message; }
    }
    /** Onde a ponte encontra o aplicativo. Desligado, ela explica em vez de esperar. */
    private address(now: { port: number; token: string } | { off: true }) { mkdirSync(this.folder, { recursive: true }); writeFileSync(join(this.folder, 'endereco.json'), JSON.stringify({ ...now, app: this.options.app, args: this.options.appArgs, pid: process.pid }), { mode: 0o600 }); }
    stop() { const run = this.running; this.running = null; run?.server.closeAllConnections(); run?.server.close(); }
    async toggle(on: boolean) { this.settings.set({ connector: on }); if (on) await this.start(); else { this.stop(); this.address({ off: true }); } return this.status(); }
    /** Senha nova: quem estava conectado pela senha antiga perde o acesso. */
    async renew() { this.stop(); this.settings.set({ connectorToken: undefined }); if (this.settings.value.connector) await this.start(); return this.status(); }
    /**
     * Com ícone: gera a extensão e o Claude pede um clique para instalar. Sem quem abra (ou a pedido), grava o registro simples.
     * A extensão instalada só sai pelo próprio Claude; aqui, desconectar tira o registro simples.
     */
    async claudeDesktop(on: boolean, simple = false) {
        if (!on) { register(this.config, null); return this.status(); }
        await this.toggle(true); if (this.error) throw new Error(this.error);
        const file = join(this.folder, 'GCP Design Studio.mcpb');
        if (!simple) await packExtension(file, { ...this.entry(), env: { ...this.entry().env, GCPDS_FOLDER: this.folder } }, catalog(this.options.version), this.options.script, this.options.icon);
        if (simple || !await this.options.deliver(file)) register(this.config, this.entry());
        return this.status();
    }
    /** O mesmo registro que o comando "claude mcp add" faria, sem terminal. */
    async claudeCode(on: boolean) { if (on) await this.toggle(true); register(this.codeConfig, on ? { type: 'stdio', ...this.entry() } : null); if (registered(this.codeConfig) !== on) throw new Error('O Claude Code estava gravando a configuração dele. Tente de novo.'); return this.status(); }
    status(): ConnectorStatus {
        const entry = this.entry(), file = this.config, code = this.codeConfig;
        let claudeDesktop: ConnectorStatus['claudeDesktop'] = existsSync(dirname(file)) ? 'found' : 'missing';
        if (installed(dirname(file))) {
            claudeDesktop = 'connected';
            // O registro simples, de antes, viraria um conector repetido.
            if (registered(file)) try { register(file, null); } catch (error) { console.error('[conector]', error); }
        } else if (registered(file)) claudeDesktop = 'simple';
        const claudeCode: ConnectorStatus['claudeCode'] = registered(code) ? 'connected' : existsSync(code) || existsSync(join(dirname(code), '.claude')) ? 'found' : 'missing';
        const port = this.running?.port || this.settings.value.connectorPort || PORT;
        return { on: this.settings.value.connector, running: Boolean(this.running), port, url: `http://127.0.0.1:${port}/mcp`, command: entry.command, args: entry.args, env: entry.env, configFile: file, claudeDesktop, claudeCode, ...(this.error ? { error: this.error } : {}) };
    }
}
