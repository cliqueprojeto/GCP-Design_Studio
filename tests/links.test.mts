import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync, lstatSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { cleanEmail, cleanPhone, cleanUrl, fileUrl } from '../src/app/editor/links';
import { Connector, claudeCodeConfig } from '../src/main/connector';
import { keepCopy, openTarget, safePath, type LinkTools } from '../src/main/links';
import { mediaFile, saveMedia } from '../src/main/media';
import { SettingsFile } from '../src/main/settings';

const root = mkdtempSync(join(tmpdir(), 'gcpds-links-')), media = join(root, 'midias'); mkdirSync(media); after(() => rmSync(root, { recursive: true, force: true }));
const tools = (yes = false) => { const list: string[] = [], opened: string[] = [], asked: string[] = []; return { list, opened, asked, media, known: () => list, remember: (t: string) => { list.push(t); }, confirm: async (_n: string, p: string) => { asked.push(p); return yes; }, launch: async (f: string) => { opened.push(f); return ''; } } satisfies LinkTools & Record<string, unknown>; };

test('endereços da internet e da rede local', () => {
    assert.equal(cleanUrl('www.exemplo.com.br'), 'https://www.exemplo.com.br/'); assert.equal(cleanUrl('localhost:3000/a'), 'http://localhost:3000/a'); assert.equal(cleanUrl('192.168.0.10'), 'http://192.168.0.10/'); assert.equal(cleanUrl('http://intranet/x'), 'http://intranet/x');
    assert.equal(cleanUrl('exemplo.com:8080/x'), 'https://exemplo.com:8080/x'); for (const bad of ['', 'oi', 'duas palavras.com', 'javascript:alert(1)', 'file:///etc/passwd']) assert.equal(cleanUrl(bad), null, bad);
    assert.equal(cleanPhone('(31) 99999-0000'), '5531999990000'); assert.equal(cleanPhone('+1 212 555 0100'), '12125550100'); assert.equal(cleanPhone('999'), null); assert.equal(cleanEmail('a@b.com'), 'a@b.com'); assert.equal(cleanEmail('a@b'), null);
    assert.equal(fileUrl({ type: 'file', target: '/Users/ana/Meu arquivo #1.pdf' }), 'file:///Users/ana/Meu%20arquivo%20%231.pdf'); assert.equal(fileUrl({ type: 'file', target: 'C:\\Docs\\a.pdf' }), 'file:///C:/Docs/a.pdf');
});
test('link abre o que a pessoa escolheu e pergunta pelo que veio de fora', async () => {
    const file = join(root, 'Relatório.pdf'); writeFileSync(file, 'x'); const no = tools(), yes = tools(true);
    assert.equal(await openTarget(file, no), false); assert.deepEqual(no.opened, []); assert.equal(await openTarget(file, yes), true); assert.equal(await openTarget(file, yes), true); assert.equal(yes.asked.length, 1); assert.equal(yes.opened.length, 2);
    await assert.rejects(openTarget(join(root, 'sumiu.pdf'), yes), /não está mais/); await assert.rejects(openTarget('gcpds://app/media/%2e%2e/dados.pdf', yes), /não está mais/); await assert.rejects(safePath('relativo.pdf'), /não está mais/); await assert.rejects(safePath('//servidor/x.pdf'), /não está mais/);
});
test('link nunca abre programa, nem disfarçado', async () => {
    for (const name of ['x.command', 'X.EXE', 'a.sh', 'b.webloc']) { writeFileSync(join(root, name), ''); await assert.rejects(safePath(join(root, name)), /programas/, name); }
    mkdirSync(join(root, 'Jogo.app')); await assert.rejects(safePath(join(root, 'Jogo.app')), /programas/); await assert.rejects(safePath(`${join(root, 'Jogo.app')}/`), /programas/);
    if (process.platform !== 'win32') { symlinkSync(join(root, 'x.command'), join(root, 'foto.png')); await assert.rejects(safePath(join(root, 'foto.png')), /programas/); writeFileSync(join(root, 'binario'), ''); chmodSync(join(root, 'binario'), 0o755); await assert.rejects(safePath(join(root, 'binario')), /programas/); }
    assert.equal((await safePath(root)).folder, true);
});
test('cópia que vai junto da apresentação', async () => {
    const file = join(root, 'Plano de ação.docx'), t = tools(); writeFileSync(file, 'conteúdo'); await assert.rejects(keepCopy(file, t), /de novo/); t.list.push(file);
    const url = await keepCopy(file, t); assert.equal(readFileSync(mediaFile(media, url)!, 'utf8'), 'conteúdo'); assert.equal(await openTarget(url, t), true); assert.equal(t.asked.length, 0);
});
test('vídeo longo gravado em partes', async () => { await saveMedia(media, 'v.mp4', new Uint8Array([1, 2])); const url = await saveMedia(media, 'v.mp4', new Uint8Array([3]), true); assert.deepEqual([...readFileSync(mediaFile(media, url)!)], [1, 2, 3]); });
test('Claude Code conecta e desconecta sem terminal, preservando o resto', async () => {
    const data = join(root, 'dados'), real = join(root, 'pontos.json'), file = join(root, '.claude.json'), script = join(root, 'ponte.cjs'); mkdirSync(data); writeFileSync(script, '//');
    writeFileSync(real, JSON.stringify({ outro: { a: 1 }, mcpServers: { existente: { command: 'x' } } }), { mode: 0o600 }); symlinkSync(real, file);
    const settings = new SettingsFile(data); settings.set({ connectorPort: 0 }); const c = new Connector(settings, {} as any, { version: '1', data, script, app: '/Aplicativo', appArgs: [], configFile: join(root, 'nada/x.json'), codeFile: file });
    try {
        assert.equal(c.status().claudeCode, 'found'); assert.equal((await c.claudeCode(true)).claudeCode, 'connected'); let now = JSON.parse(readFileSync(file, 'utf8'));
        assert.deepEqual(now.mcpServers['gcp-design-studio'], { type: 'stdio', command: '/Aplicativo', args: [join(data, 'conector', 'ponte.cjs')], env: { ELECTRON_RUN_AS_NODE: '1' } }); assert.deepEqual(now.outro, { a: 1 }); assert.ok(now.mcpServers.existente); assert.ok(lstatSync(file).isSymbolicLink()); if (process.platform !== 'win32') assert.equal(statSync(real).mode & 0o777, 0o600);
        await c.claudeCode(false); now = JSON.parse(readFileSync(file, 'utf8')); assert.deepEqual(Object.keys(now.mcpServers), ['existente']);
        writeFileSync(real, '{quebrado'); await assert.rejects(c.claudeCode(true), /erro de escrita/); assert.equal(readFileSync(real, 'utf8'), '{quebrado');
    } finally { c.stop(); }
    assert.equal(claudeCodeConfig({} as any, '/casa'), join('/casa', '.claude.json')); assert.ok(!existsSync(join(root, 'nada')));
});
