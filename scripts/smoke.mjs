/**
 * Teste do aplicativo de verdade: abre a janela, clica e confere. Usa dados descartáveis; nada do usuário é tocado.
 * Uso: npm run build && npm run test:app -- [parte] [--app="caminho do executável instalado"]
 * Partes: basico, exportar, conector, midia, ia. Sem parte, roda todas, uma de cada vez. "telas" gera docs/screenshots.
 */
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { launch } from './abrir.mjs';

const claudeConfig = () => (process.platform === 'darwin' ? join(homedir(), 'Library/Application Support/Claude/claude_desktop_config.json') : process.platform === 'win32' ? join(process.env.APPDATA, 'Claude/claude_desktop_config.json') : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'Claude/claude_desktop_config.json'));

const args = process.argv.slice(2), executable = args.find(a => a.startsWith('--app='))?.slice(6), chosen = args.filter(a => !a.startsWith('--')), shots = args.includes('--telas') || chosen.includes('telas');
/** Os testes não podem mudar a configuração verdadeira do Claude nesta máquina. */
const real = claudeConfig(), before = existsSync(real) ? readFileSync(real, 'utf8') : null;
const root = mkdtempSync(join(tmpdir(), 'gcpds-app-')), wait = ms => new Promise(r => setTimeout(r, ms));
let checks = 0; const ok = (label, value, detail = '') => { assert.ok(value, `${label} ${detail}`); checks++; console.log('ok', label, detail); };
const open = async (name, options = {}) => {
    const data = join(root, name), run = await launch(data, { executable: executable && resolve(executable), ...options }), { page } = run;
    page.setDefaultTimeout(12_000); const invoke = (...a) => page.evaluate(x => window.studio.invoke(...x), a);
    await page.waitForFunction(() => document.querySelector('.welcome, .nav'));
    if (await page.locator('.welcome').count()) { if (options.language) await page.selectOption('.welcome select', options.language); await page.locator('.welcome .btn.ghost.lg').click(); }
    await page.waitForSelector('.nav'); return { ...run, data, invoke };
};
const make = async (page, title) => { await page.click('.nav-new'); await page.locator('.fixed button', { hasText: title }).first().click(); await page.locator('.fixed button:text-is("Criar")').click(); await page.waitForSelector('.lz-app .lz-strip'); await wait(900); };
const decks = async invoke => (await invoke('db:list', { col: 'workspace_docs' })).filter(r => r.data.isDeck);
const clean = (problems, label) => ok(`${label}: nenhum erro no console`, !problems.length, problems.join('\n').slice(0, 900));

const PARTS = {
    async basico() {
        let run = await open('a'); await make(run.page, 'Projeto cultural');
        const text = run.page.locator('.lz-stage .lzn').filter({ hasText: 'Nome do' }).first(); await text.dblclick(); await run.page.waitForSelector('.lz-edit [contenteditable]'); await run.page.keyboard.press('ControlOrMeta+A'); await run.page.keyboard.type('Fechado na hora');
        await run.app.close(); clean(run.problems, 'edição'); run = await open('a');
        ok('texto digitado até o último segundo continua guardado', (await decks(run.invoke))[0].data.canvas.includes('Fechado na hora'));
        for (let i = 1; i < 7; i++) { await run.page.locator('.nav .nav-item').nth(i).click(); await wait(250); ok(`tela ${i}`, await run.page.locator('.shell > main h1, .shell > main h2').first().isVisible()); }
        await run.app.close(); clean(run.problems, 'telas');
        run = await open('b', { language: 'en' }); ok('interface em inglês', (await run.page.locator('.nav').innerText()).includes('Presentations')); await run.page.locator('.nav .nav-item').nth(5).click(); await run.page.selectOption('select[aria-label="Language"]', 'es'); await wait(400); ok('interface em espanhol', (await run.page.locator('.nav').innerText()).includes('Presentaciones')); await run.app.close();
    },
    async exportar() {
        const run = await open('e'), { page, data } = run; await make(page, 'Convite de abertura'); const files = () => readdirSync(data).filter(f => /\.(pdf|pptx|png|svg|zip|mp4|webm)$/.test(f));
        await page.click('button[aria-label="Exportar"]'); const items = await page.locator('.popover .menu-item').allInnerTexts(); await page.keyboard.press('Escape'); let made = 0;
        for (const [i, text] of items.entries()) {
            const name = text.split('\n')[0], video = /^Vídeo/.test(name); files().forEach(f => rmSync(join(data, f), { force: true })); const start = Date.now();
            await page.click('button[aria-label="Exportar"]'); await page.locator('.popover .menu-item').nth(i).click();
            if (video) { await page.locator('.modal input[type=range]').first().fill('2'); await page.click('button:has-text("Gerar vídeo")'); }
            while (!files().length && Date.now() - start < 40_000) await wait(150); await wait(200); const file = files()[0]; ok(`exportar ${name}`, file && statSync(join(data, file)).size > 900, `${file} ${file && statSync(join(data, file)).size} B`); made++; await wait(200);
        }
        ok('todos os formatos', made >= 8, String(made)); await run.app.close(); clean(run.problems, 'exportação');
    },
    async conector() {
        let run = await open('c'); await make(run.page, 'Projeto cultural'); await run.page.locator('.lz-head button').first().click(); await run.page.waitForSelector('.nav');
        await run.page.locator('.nav .nav-item').nth(3).click(); if (await run.page.locator('main [role=switch]').first().getAttribute('aria-checked') !== 'true') await run.page.locator('main [role=switch]').first().click(); await wait(500); const { configFile } = await run.invoke('connector:status'); assert.ok(String(configFile).startsWith(run.data), 'o registro sairia da pasta de testes'); await run.page.click('button:has-text("Conectar ao Claude Desktop")'); await run.page.waitForSelector('text=Tudo pronto', { timeout: 8000 }).catch(() => undefined);
        const file = [join(run.data, 'claude/claude_desktop_config.json')].find(existsSync); ok('registro no Claude Desktop', file, file || (await run.page.locator('main').innerText()).slice(0, 700)); const entry = JSON.parse(readFileSync(file, 'utf8')).mcpServers['gcp-design-studio'];
        const talk = env => { const p = spawn(entry.command, entry.args, { env: { ...process.env, ...entry.env, ...env } }), waiting = new Map(); let raw = '', n = 0; p.stdout.on('data', d => { raw += d; for (let i; (i = raw.indexOf('\n')) >= 0;) { const m = JSON.parse(raw.slice(0, i)); raw = raw.slice(i + 1); waiting.get(m.id)?.(m); } }); const rpc = (method, params = {}) => new Promise((done, fail) => { const id = ++n; waiting.set(id, done); setTimeout(() => fail(new Error(`sem resposta: ${method}`)), 25_000).unref(); p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); }); return { rpc, end: () => p.stdin.end(), call: async (name, a = {}) => { const { result } = await rpc('tools/call', { name, arguments: a }), body = JSON.parse(result.content.at(-1).text); assert.ok(!result.isError, JSON.stringify(body)); return { ...body, image: result.content[0].data }; } }; };
        let c = talk({}); await c.rpc('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'teste' } }); const { result: { tools } } = await c.rpc('tools/list'); ok('ferramentas', tools.length >= 10, String(tools.length));
        const id = (await decks(run.invoke))[0].id, seen = await c.call('apresentacao_ver', { id, slide: 1 }); ok('o Claude vê o slide', seen.image?.length > 5000); c.end();
        await run.app.close(); clean(run.problems, 'conector');
        if (executable) { c = talk({ GCPDS_TEST: '1', GCPDS_DATA: run.data }); await c.rpc('initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'teste' } }); const list = await c.call(tools.find(t => /apresentacoes_listar/.test(t.name)).name); ok('a ponte abre o aplicativo fechado', JSON.stringify(list).includes(id)); c.end(); spawn('pkill', ['-f', run.data]); await wait(1500); }
    },
    async midia() {
        const run = await open('m'), { page } = run; const webgl = (await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')))); await make(page, 'Portfólio de artista'); await page.click('.lz-rail button:has-text("Imagens")'); await wait(300); const chooser = page.waitForEvent('filechooser'); await page.locator('.lz-panel button', { hasText: /Enviar/ }).first().click(); await (await chooser).setFiles('assets/icon-256.png'); await wait(1200);
        await page.locator('.lz-stage .lzn:has(img[src*="/media/"]), .lz-stage .lzn:has(image)').last().click({ button: 'right' }); await page.click('text=Remover fundo'); await page.waitForSelector('.lz-image'); await wait(600); let start = Date.now(); const heard = [];
        page.on('console', m => heard.push(m.text())); await page.click('.lz-image button.btn.primary:has-text("Remover fundo")');
        await page.waitForFunction(() => /Confira as bordas|Não encontrei/.test(document.body.innerText), null, { timeout: 30_000 }); ok(webgl ? 'modelo que separa pessoas roda no computador' : 'sem placa de vídeo, a remoção de fundo explica o que fazer', !webgl || heard.some(t => /TensorFlow Lite|TfLite|OpenGL|Graph/i.test(t)), `${Date.now() - start} ms`);
        await page.click('.lz-image >> text=Elementos'); await page.click('.lz-image button:has-text("Detectar elementos")'); start = Date.now(); await page.waitForFunction(() => /Clique para escolher\.|Nada se destacou/.test(document.body.innerText), null, { timeout: 20_000 }); ok('detecção de elementos', true, `${Date.now() - start} ms`); await page.keyboard.press('Escape'); await run.app.close(); clean(run.problems.filter(p => !/INFO: Created TensorFlow|^[IW]\d{4} /.test(p)), 'imagens');
    },
    async ia() {
        const asked = []; const server = createServer((req, res) => { let raw = ''; req.on('data', d => { raw += d; }); req.on('end', () => { res.setHeader('content-type', 'application/json'); if (req.url.endsWith('/models')) return res.end('{"data":[{"id":"modelo-teste"}]}'); const body = JSON.parse(raw); asked.push(body); res.end(JSON.stringify({ choices: [{ message: { content: globalThis.reply?.(body) || 'ok' } }] })); }); }); await new Promise(r => server.listen(0, '127.0.0.1', r));
        const run = await open('i'), { page, invoke } = run; let out = await invoke('ai:save', { provider: 'custom', baseUrl: `http://127.0.0.1:${server.address().port}/v1`, model: 'modelo-teste' }); ok('configuração da IA', !out.error, out.error); out = await invoke('ai:test'); ok('teste da conexão', !out.error, out.error);
        await make(page, 'Projeto cultural'); await page.click('.lz-head button:has-text("IA")'); await page.fill('.lz-ask', 'Troque o título'); await page.keyboard.press('Escape').catch(() => {}); if (!await page.locator('.lz-ask').count()) { await page.click('.lz-head button:has-text("IA")'); await page.fill('.lz-ask', 'Troque o título'); }
        globalThis.reply = body => { const prompt = JSON.stringify(body.messages), id = /\\*"id\\*":\s*\\*"([^"\\]+)\\*"[^}]*Nome do/.exec(prompt)?.[1]; return JSON.stringify({ resumo: 'Título novo', operacoes: [{ op: 'texto', id, texto: 'Título da IA' }], sugestoes: ['Mudar as cores'] }); };
        await page.locator('.lz-ask').locator('xpath=following::button[contains(.,"Pedir")][1]').click(); await page.waitForFunction(() => document.querySelector('.lz-plan, .lz-error'), null, { timeout: 15_000 }); ok('a IA recebe o pedido e o desenho do slide', asked.length > 1 && JSON.stringify(asked.at(-1).messages).includes('Troque o título'));
        if (process.env.VER) console.log(JSON.stringify(asked.at(-1).messages).slice(0, 7000)); ok('prévia da mudança', await page.locator('.lz-plan').count(), await page.locator('.lz-error').allInnerTexts().then(t => t.join())); server.close(); await run.app.close(); clean(run.problems, 'IA');
    },
};
try {
    for (const name of shots ? [] : chosen.length ? chosen : Object.keys(PARTS)) { console.log(`\n${name}`); await PARTS[name](); }
    if (shots) { const { telas } = await import('./telas.mjs'); mkdirSync('docs/screenshots', { recursive: true }); await telas(open, make, wait); }
    if (!shots) console.log(`\n${checks} verificações passaram.`);
    ok('configuração verdadeira do Claude intacta', (existsSync(real) ? readFileSync(real, 'utf8') : null) === before);
} finally { rmSync(root, { recursive: true, force: true }); }
