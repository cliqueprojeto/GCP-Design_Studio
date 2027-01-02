import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { Store } from '../src/main/db';
import type { Desk } from '../src/main/mcp/core';
import '../src/main/mcp/contents';
import '../src/main/mcp/decks';
import { buildSync } from 'esbuild';
import { catalog, startServer } from '../src/main/mcp/server';
import { saveMedia } from '../src/main/media';
import { linuxPackaging, newer, pickFile } from '../src/main/update-target';
// @ts-ignore: script em JavaScript
import { expected, manifest } from '../scripts/manifesto.mjs';

const root = mkdtempSync(join(tmpdir(), 'gcpds-mcp-')), store = new Store(root), opened: string[] = [], saved = new Map<string, Uint8Array>(), spoken: string[] = [];
const desk: Desk = { store, room: { read: async () => null, commit: async () => { throw new Error('fechada'); }, render: async () => '' }, files: { save: async (path, bytes) => { saved.set(path, bytes); return saveMedia(join(root, 'midias'), path, bytes); } }, speak: async (text, voice) => { spoken.push(`${voice}: ${text}`); if (/falhe/.test(text)) throw Object.assign(new Error('Cota do Gemini esgotada.'), { name: 'AiError' }); const wav = Buffer.alloc(44 + 48000); wav.write('RIFF'); wav.writeUInt32LE(48000, 28); return { audio: wav.toString('base64'), mimeType: 'audio/wav' }; }, open: id => { opened.push(id); }, name: () => 'Pessoa' };
const { port, server } = await startServer(desk, { version: '1.0.0', token: 'segredo', port: 0 }); after(() => { server.close(); store.close(); rmSync(root, { recursive: true, force: true }); });
const send = (body: object, headers: Record<string, string> = {}) => new Promise<{ status: number; body: any }>((resolve, reject) => { const r = request({ host: '127.0.0.1', port, method: 'POST', headers: { authorization: 'Bearer segredo', ...headers } }, res => { let raw = ''; res.on('data', d => { raw += d; }); res.on('end', () => resolve({ status: res.statusCode!, body: raw ? JSON.parse(raw) : null })); }); r.on('error', reject); r.end(JSON.stringify(body)); });
let n = 0; const rpc = async (method: string, params: object = {}) => (await send({ jsonrpc: '2.0', id: ++n, method, params })).body.result; const call = async (name: string, args: object = {}) => { const r = await rpc('tools/call', { name, arguments: args }); return { error: Boolean(r.isError), data: JSON.parse(r.content.at(-1).text) }; };

test('só entra quem tem a senha, e nunca uma página da internet', async () => {
    const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
    assert.equal((await send(ping)).status, 200); assert.equal((await send(ping, { authorization: 'Bearer outra' })).status, 401); assert.equal((await send(ping, { origin: 'https://exemplo.com' })).status, 403); assert.equal((await send(ping, { host: 'exemplo.com' })).status, 403);
});
test('nenhuma ferramenta apaga', async () => { const { tools } = await rpc('tools/list'); assert.ok(tools.length >= 10); assert.ok(tools.every((t: any) => t.annotations.destructiveHint === false && !/excluir|apagar|remover/.test(t.name))); });
test('argumento desconhecido e apresentação inexistente viram erro claro', async () => {
    const { tools } = await rpc('tools/list'), read = tools.find((t: any) => /apresentacao_consultar/.test(t.name)); assert.ok(read, tools.map((t: any) => t.name).join(' '));
    const key = read.inputSchema.required[0]; assert.equal((await call(read.name, { [key]: 'nao-existe' })).data.erro, 'nao_encontrada'); assert.equal((await call(read.name, { [key]: 'x', inventado: 1 })).error, true);
});
const TOKEN = 'segredo';
/** A ponte de verdade, compilada, conversando pela entrada e saída padrão. */
const talk = (lines: object[], address: object, catalogo = true) => new Promise<any[]>((resolve, reject) => {
    const folder = mkdtempSync(join(tmpdir(), 'gcpds-ponte-')), script = join(folder, 'ponte.cjs'); buildSync({ entryPoints: ['src/main/mcp/stdio.ts'], outfile: script, bundle: true, platform: 'node', format: 'cjs', logLevel: 'error' });
    writeFileSync(join(folder, 'endereco.json'), JSON.stringify(address)); if (catalogo) writeFileSync(join(folder, 'ferramentas.json'), JSON.stringify(catalog('1.0.0')));
    const p = spawn(process.execPath, [script], { stdio: ['pipe', 'pipe', 'ignore'] }); let out = ''; p.stdout.on('data', d => { out += d; }); p.on('error', reject); p.on('close', () => { rmSync(folder, { recursive: true, force: true }); resolve(out.trim().split('\n').filter(Boolean).map(l => JSON.parse(l))); }); p.stdin.end(lines.map(l => JSON.stringify(l)).join('\n') + '\n');
});
const START = [{ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'Claude' } } }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 1, method: 'tools/list' }], LIST = { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'apresentacoes_listar', arguments: {} } }, byId = (list: any[], id: number) => list.find(m => m.id === id);
test('ponte: conecta na hora com o aplicativo fechado e só o abre para usar uma ferramenta', async () => {
    const out = await talk(START, { port: 1, token: TOKEN, app: '/nao/existe' }); assert.equal(out.length, 2); assert.equal(byId(out, 0).result.serverInfo.title, 'GCP Design Studio'); assert.ok(byId(out, 1).result.tools.length >= 10);
});
test('ponte: conversa com o aplicativo aberto', async () => { const out = await talk([...START, LIST], { port, token: TOKEN, app: '/nao/existe' }); assert.ok(!byId(out, 2).result.isError, JSON.stringify(out)); });
test('ponte: porta ocupada por outro programa nunca deixa um pedido sem resposta', async () => {
    // O caso que travou o Claude por dois minutos: quem atendia na porta recusava a senha, com uma resposta sem identificador.
    const out = await talk([...START, LIST], { port, token: 'senha-de-outro', app: '/nao/existe' }); assert.deepEqual(out.map(m => m.id).sort(), [0, 1, 2]); assert.equal(byId(out, 2).result.isError, true); assert.match(byId(out, 2).result.content[0].text, /não abriu/);
});
test('ponte: conector desligado explica o que fazer', async () => { const out = await talk([LIST], { off: true, app: '/nao/existe' }); assert.match(byId(out, 2).result.content[0].text, /desligado/); });
test('atualização: escolhe o arquivo certo para cada sistema', () => {
    const v = '1.2.0', files = [`GCP-Design-Studio-${v}-macOS-x64.dmg`, `GCP-Design-Studio-${v}-macOS-x64.zip`, `GCP-Design-Studio-${v}-macOS-arm64.zip`, `GCP-Design-Studio-Instalador-${v}-x64.exe`, `GCP-Design-Studio-Portatil-${v}-x64.exe`, `GCP-Design-Studio-${v}-linux-amd64.deb`, `GCP-Design-Studio-${v}-linux-x86_64.rpm`, `GCP-Design-Studio-${v}-linux-x86_64.AppImage`, `GCP-Design-Studio-${v}-linux-x64.tar.gz`, `gcp-design-studio-bin-${v}-1-x86_64.pkg.tar.zst`].map(name => ({ name }));
    assert.equal(pickFile(files, 'darwin', 'x64')!.name, files[1].name); assert.equal(pickFile(files, 'darwin', 'arm64')!.name, files[2].name); assert.equal(pickFile(files, 'win32', 'x64')!.name, files[3].name);
    assert.equal(pickFile(files, 'linux', 'x64', 'deb')!.name, files[5].name); assert.equal(pickFile(files, 'linux', 'x64', 'rpm')!.name, files[6].name); assert.equal(pickFile(files, 'linux', 'x64', 'appimage')!.name, files[7].name); assert.equal(pickFile(files, 'linux', 'x64', 'pacman')!.name, files[9].name);
    assert.equal(pickFile(files, 'linux', 'x64', 'tar')!.name, files[8].name); assert.equal(linuxPackaging({}, () => true, '/opt/gcp-design-studio/gcp-design-studio'), 'tar'); assert.equal(linuxPackaging({}, () => true, '/usr/lib/gcp-design-studio/gcp-design-studio'), 'pacman');
    assert.equal(linuxPackaging({}, p => p === '/etc/debian_version'), 'deb'); assert.ok(newer('1.10.0', '1.9.9')); assert.ok(!newer('v1.0.0', '1.0.0'));
});
test('dicionários completos e com as mesmas partes variáveis', () => {
    const read = (l: string) => JSON.parse(readFileSync(new URL(`../src/app/locales/${l}.json`, import.meta.url), 'utf8')) as Record<string, string>, en = read('en'), es = read('es'), holes = (s: string) => [...new Set(s.match(/\{\d\}/g) || [])].sort().join();
    assert.deepEqual(Object.keys(en).sort(), Object.keys(es).sort()); for (const k of Object.keys(en)) { assert.equal(holes(en[k]), holes(k), k); assert.equal(holes(es[k]), holes(k), k); }
});
test('versão publicada: manifesto completo e recusa quando falta um sistema', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'gcpds-man-')), news = [{ version: '9.9.9', pt: ['Novo'], en: ['New'], es: ['Nuevo'] }], names: string[] = expected('9.9.9');
    for (const n of names.slice(1)) { writeFileSync(join(folder, n), ''); truncateSync(join(folder, n), 20_000_001); }
    await assert.rejects(manifest(folder, '9.9.9', news), /Faltam arquivos/); writeFileSync(join(folder, names[0]), '');
    await assert.rejects(manifest(folder, '9.9.9', news), /pequeno demais/); truncateSync(join(folder, names[0]), 20_000_001);
    const { update } = await manifest(folder, '9.9.9', news); assert.equal(update.files.length, 11); assert.equal(update.texts.en, '- New');
    for (const [p, a, k] of [['darwin', 'x64'], ['darwin', 'arm64'], ['win32', 'x64'], ['linux', 'x64', 'deb'], ['linux', 'x64', 'rpm'], ['linux', 'x64', 'appimage'], ['linux', 'x64', 'pacman'], ['linux', 'x64', 'tar']]) assert.ok(pickFile(update.files, p, a, k as any), `${p} ${a} ${k}`);
    await assert.rejects(manifest(folder, '9.9.8', news), /três idiomas/); rmSync(folder, { recursive: true, force: true });
});
test('instalar.sh: instala, atualiza e remove', { skip: process.platform === 'win32' }, () => {
    const root = mkdtempSync(join(tmpdir(), 'gcpds-tar-')), pack = join(root, 'pacote com espaço'), raiz = join(root, 'raiz'), app = join(raiz, 'opt/gcp-design-studio');
    const run = (...a: string[]) => spawnSync('sh', [join(pack, 'instalar.sh'), ...a], { env: { ...process.env, GCPDS_RAIZ: raiz }, encoding: 'utf8' });
    mkdirSync(pack); cpSync('packaging/linux/instalar.sh', join(pack, 'instalar.sh')); assert.equal(run().status, 1);
    cpSync('assets/icons', join(pack, 'icones'), { recursive: true }); writeFileSync(join(pack, 'gcp-design-studio'), 'v1', { mode: 0o755 }); assert.equal(run().status, 0);
    writeFileSync(join(app, 'velho'), ''); writeFileSync(join(pack, 'gcp-design-studio'), 'v2', { mode: 0o755 }); const again = run(); assert.equal(again.status, 0, again.stderr);
    assert.equal(readFileSync(join(app, 'gcp-design-studio'), 'utf8'), 'v2'); assert.ok(!existsSync(join(app, 'velho')));
    assert.match(readFileSync(join(raiz, 'usr/share/applications/gcp-design-studio.desktop'), 'utf8'), /MimeType=application\/vnd\.gcp\.design;/);
    assert.equal(run('--remover').status, 0); assert.ok(!existsSync(app)); assert.ok(!existsSync(join(raiz, 'usr/share/applications/gcp-design-studio.desktop'))); rmSync(root, { recursive: true, force: true });
});
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
test('conector: imagem do computador, mockup e foto na apresentação', async () => {
    const file = join(root, 'Minha foto.png'), fake = join(root, 'segredo.png'); writeFileSync(file, PNG); writeFileSync(fake, 'senha=123');
    const sent = await call('apresentacao_imagem_enviar', { nome: 'Logo azul', arquivo: file }); assert.ok(!sent.error, JSON.stringify(sent.data)); assert.match(sent.data.endereco, /^gcpds:\/\/app\/media\/apresentacoes\/imagens\/.*_1x1\.png$/);
    assert.equal((await call('apresentacao_imagem_enviar', { nome: 'x', arquivo: fake })).data.erro, 'formato_divergente'); assert.equal((await call('apresentacao_imagem_enviar', { nome: 'x', arquivo: 'foto.png' })).data.erro, 'caminho_invalido'); assert.equal((await call('apresentacao_imagem_enviar', { nome: 'x' })).data.erro, 'escolha_um');
    for (const url of ['http://exemplo.com/a.png', 'https://127.0.0.1/a.png', 'https://192.168.0.1/a.png', 'https://[::1]/a.png', 'https://[::ffff:10.0.0.1]/a.png', 'https://localhost/a.png']) assert.equal((await call('apresentacao_imagem_enviar', { nome: 'x', url })).data.erro, 'imagem_indisponivel', url);
    const guide = (await call('apresentacao_guia_consultar', { assunto: 'mockups' })).data; assert.match(JSON.stringify(guide), /camiseta/i); assert.match((await call('apresentacao_guia_consultar', { assunto: 'operacoes' })).data.operacoes, /"op":"mockup"/);
    const made = await call('apresentacao_criar', { titulo: 'Loja', slides: [{ layout: 'cover', title: 'Loja' }], operacoes: [{ op: 'mockup', slide: 1, produto: 'tshirt', imagens: [sent.data.endereco] }, { op: 'foto', slide: 1, imagem: 'https://exemplo.com/fora.png' }] });
    assert.ok(!made.error, JSON.stringify(made.data)); assert.equal(made.data.operacoes_aplicadas, 1, JSON.stringify(made.data)); assert.equal(made.data.recusadas.length, 1); assert.ok(store.get('workspace_docs', made.data.id)!.canvas.includes(sent.data.endereco));
});
test('conector: música, efeito e narração ficam na apresentação', async () => {
    const { data: made } = await call('apresentacao_criar', { titulo: 'Com som', slides: [{ layout: 'cover', title: 'A' }, { layout: 'bullets', title: 'B', items: ['x'] }] }), now = () => JSON.parse(store.get('workspace_docs', made.id)!.canvas);
    const fx = await call('apresentacao_som_criar', { id: made.id, tipo: 'efeito', usar: 'slide', slide: 2, receita: { nome: 'Sino', sobre: 'Sino curto', segundos: 1, camadas: [{ tipo: 'tom', onda: 'seno', inicio: 0, duracao: 0.8, de: 600, ate: 900, volume: 0.5 }] } }); assert.ok(!fx.error, JSON.stringify(fx.data)); assert.equal(now().nodes.filter((n: any) => n.kind === 'frame')[1].sound.src, fx.data.endereco); assert.ok(saved.size > 0);
    assert.equal((await call('apresentacao_som_criar', { id: made.id, tipo: 'efeito', receita: { nada: 1 } })).data.erro, 'receita_invalida');
    const talk = await call('apresentacao_narrar', { id: made.id, falas: [{ slide: 1, texto: 'Olá a todos.' }, { slide: 2, texto: 'falhe agora' }] }); assert.ok(!talk.error, JSON.stringify(talk.data)); assert.deepEqual(talk.data.narrados, [{ slide: 1, segundos: 1 }]); assert.match(talk.data.nao_narrados[0].motivo, /Cota do Gemini/); assert.equal(now().nodes.find((n: any) => n.kind === 'frame').voice.text, 'Olá a todos.'); assert.deepEqual(spoken, ['Kore: Olá a todos.', 'Kore: falhe agora']);
    // Fala em um elemento, com outra voz, e ordem das falas.
    const one = JSON.stringify((await call('apresentacao_consultar', { id: made.id })).data).match(/\\*"id\\*":\\*"(e\d+)\\*"/)![1], said = await call('apresentacao_narrar', { id: made.id, voz: 'Charon', jeito: 'com calma', falas: [{ slide: 1, elemento: one, texto: 'Título falado.' }] }); assert.ok(!said.error, JSON.stringify(said.data));
    const own = now().nodes.find((n: any) => n.kind !== 'frame' && n.voice); assert.deepEqual([own.voice.by, own.voice.manner, own.voice.text], ['Charon', 'com calma', 'Título falado.']);
    const order = await call('apresentacao_editar', { id: made.id, versao: (await call('apresentacao_consultar', { id: made.id })).data.versao, operacoes: [{ op: 'falas', slide: 1, ordem: [one, 'slide'] }] }); assert.ok(!order.error && !order.data.recusadas?.length, JSON.stringify(order.data)); const first = now().nodes.find((n: any) => n.kind === 'frame'); assert.deepEqual(first.talk, { list: true, show: true }); assert.equal(first.voice.turn, 1); assert.equal(now().nodes.find((n: any) => n.id === own.id).voice.turn, 0);
    assert.equal((await call('apresentacao_narrar', { id: made.id, falas: [{ slide: 2, elemento: one, texto: 'x' }] })).data.erro, 'slide_invalido');
    assert.equal((await call('apresentacao_narrar', { id: made.id, falas: [{ slide: 9, texto: 'x' }] })).data.erro, 'slide_invalido'); assert.ok(JSON.stringify((await call('apresentacao_consultar', { id: made.id })).data.audio).includes('Sino'));
});
test('conector: mostra a pasta pelo nome', async () => {
    store.write([{ type: 'set', col: 'workspace_docs', id: 'pastas_local', data: { isDeckLibrary: true, folders: { 'pasta-abc': { name: 'Clientes', color: '#fff', icon: 'Folder' } } } }]); const { data: made } = await call('apresentacao_criar', { titulo: 'Na pasta', slides: [{ layout: 'cover', title: 'A' }] }); store.write([{ type: 'update', col: 'workspace_docs', id: made.id, data: { folder: 'pasta-abc' } }]);
    assert.equal((await call('apresentacao_consultar', { id: made.id })).data.pasta, 'Clientes');
});
