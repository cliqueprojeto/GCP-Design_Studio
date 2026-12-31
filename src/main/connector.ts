/** Liga e desliga o conector e registra o aplicativo no Claude Desktop. */
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { ConnectorStatus } from '../shared/bridge';
import type { Desk } from './mcp/core';
import { startServer } from './mcp/server';
import type { SettingsFile } from './settings';

const KEY = 'gcp-design-studio', PORT = 47831;
export const claudeConfig = (platform = process.platform, env = process.env, home = homedir()) => (platform === 'darwin' ? join(home, 'Library/Application Support/Claude/claude_desktop_config.json') : platform === 'win32' ? join(env.APPDATA || join(home, 'AppData/Roaming'), 'Claude/claude_desktop_config.json') : join(env.XDG_CONFIG_HOME || join(home, '.config'), 'Claude/claude_desktop_config.json'));
/** Acrescenta só o nosso registro; o que já existe no arquivo fica como está. */
export function register(file: string, entry: object | null) {
    let config: any = {};
    if (existsSync(file)) { const text = readFileSync(file, 'utf8'); if (text.trim()) { try { config = JSON.parse(text); } catch { throw new Error('O arquivo de configuração do Claude está com erro de escrita. Corrija ou apague o arquivo e tente de novo.'); } } copyFileSync(file, `${file}.antes-do-gcp`); }
    if (!config || typeof config !== 'object' || Array.isArray(config)) config = {};
    const servers = { ...(config.mcpServers || {}) }; if (entry) servers[KEY] = entry; else delete servers[KEY];
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.novo`, mode = existsSync(file) ? statSync(file).mode & 0o777 : 0o600; writeFileSync(temp, JSON.stringify({ ...config, mcpServers: servers }, null, 2), { mode }); renameSync(temp, file);
}
export class Connector {
    private running: { port: number; server: Server } | null = null; private error = ''; private folder: string;
    constructor(private settings: SettingsFile, private desk: Desk, private options: { version: string; data: string; script: string; app: string; appArgs: string[]; configFile?: string }) { this.folder = join(options.data, 'conector'); }
    private get config() { return this.options.configFile || claudeConfig(); }
    private entry() { return { command: this.options.app, args: [join(this.folder, 'ponte.cjs')], env: { ELECTRON_RUN_AS_NODE: '1' } }; }
    async start() {
        if (this.running) return;
        this.error = '';
        try {
            const token = this.settings.value.connectorToken || randomBytes(32).toString('hex');
            const run = await startServer(this.desk, { version: this.options.version, token, port: this.settings.value.connectorPort || PORT });
            this.running = run; this.settings.set({ connectorToken: token, connectorPort: run.port });
            mkdirSync(this.folder, { recursive: true });
            // Fora do pacote: o caminho não muda quando o aplicativo se atualiza ou roda como AppImage.
            writeFileSync(join(this.folder, 'ponte.cjs'), readFileSync(this.options.script));
            writeFileSync(join(this.folder, 'endereco.json'), JSON.stringify({ port: run.port, token, app: this.options.app, args: this.options.appArgs }), { mode: 0o600 });
        } catch (error) { this.error = (error as Error).message; }
    }
    stop() { const run = this.running; this.running = null; run?.server.closeAllConnections(); run?.server.close(); }
    async toggle(on: boolean) { this.settings.set({ connector: on }); if (on) await this.start(); else this.stop(); return this.status(); }
    /** Senha nova: quem estava conectado pela senha antiga perde o acesso. */
    async renew() { this.stop(); this.settings.set({ connectorToken: undefined }); if (this.settings.value.connector) await this.start(); return this.status(); }
    async claudeDesktop(on: boolean) { if (on) await this.toggle(true); register(this.config, on ? this.entry() : null); return this.status(); }
    status(): ConnectorStatus {
        const entry = this.entry(), file = this.config, quote = (v: string) => (process.platform === 'win32' ? `"${v}"` : `'${v.replace(/'/g, `'\\''`)}'`);
        let claudeDesktop: ConnectorStatus['claudeDesktop'] = existsSync(dirname(file)) ? 'found' : 'missing';
        try { if (JSON.parse(readFileSync(file, 'utf8')).mcpServers?.[KEY]) claudeDesktop = 'connected'; } catch { /* sem configuração ainda */ }
        const port = this.running?.port || this.settings.value.connectorPort || PORT;
        return { on: this.settings.value.connector, running: Boolean(this.running), port, url: `http://127.0.0.1:${port}/mcp`, command: entry.command, args: entry.args, env: entry.env, configFile: file, claudeDesktop, claudeCode: `claude mcp add ${KEY} -s user -e ELECTRON_RUN_AS_NODE=1 -- ${quote(entry.command)} ${quote(entry.args[0])}`, ...(this.error ? { error: this.error } : {}) };
    }
}
