import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { invoke, listModels, onlyJson, ready, speak, type Target } from '../src/main/ai';

/** Provedor de mentira: cada teste diz o que ele responde. */
let answer: (path: string, body: any, headers: any) => [number, any] = () => [500, {}]; const calls: { path: string; body: any; headers: any }[] = [];
const server = createServer((req, res) => { let raw = ''; req.on('data', d => { raw += d; }); req.on('end', () => { const body = raw ? JSON.parse(raw) : null; calls.push({ path: req.url!, body, headers: req.headers }); const [status, out] = answer(req.url!, body, req.headers); if (typeof out === 'string') { res.writeHead(status, { 'content-type': 'text/event-stream' }); res.end(out); } else { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(out)); } }); });
await new Promise<void>(r => server.listen(0, '127.0.0.1', r)); after(() => server.close());
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, ask = { systemInstruction: 'Seja breve.', contents: [{ role: 'user', parts: [{ text: 'Oi' }, { inlineData: { mimeType: 'image/png', data: 'AAAA' } }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 900, temperature: 0.4 } } as any;
const target = (provider: Target['provider'], model = 'm', key = 'chave'): Target => ({ provider, model, key, baseUrl: base });
const chat = (content: string) => ({ choices: [{ message: { content } }] });

test('Gemini: chave no cabeçalho, sem pensamento na resposta', async () => {
    answer = () => [200, { candidates: [{ content: { parts: [{ text: 'pensando', thought: true }, { text: '{"a":1}' }] } }] }];
    assert.equal(await invoke(target('gemini'), ask), '{"a":1}'); const c = calls.at(-1)!; assert.equal(c.headers['x-goog-api-key'], 'chave'); assert.ok(!c.path.includes('chave'));
});
test('serviço compatível com OpenAI: manda a imagem e retira o que o serviço recusa', async () => {
    const before = calls.length; answer = (_p, b) => (b.max_tokens ? [400, { error: 'use max_completion_tokens' }] : b.temperature !== undefined ? [400, { error: 'temperature not supported' }] : [200, chat('<think>hm</think>Claro:\n```json\n{"b":2}\n```')]);
    assert.equal(await invoke(target('openai'), ask), '{"b":2}'); assert.equal(calls.length - before, 3); const last = calls.at(-1)!;
    assert.equal(last.body.max_completion_tokens ?? last.body.max_tokens ?? 900, 900); assert.equal(last.body.messages[1].content[1].image_url.url, 'data:image/png;base64,AAAA'); assert.equal(last.headers.authorization, 'Bearer chave');
});
test('Claude: recebe em partes, com imagem e chave da pessoa', async () => {
    const ev = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
    answer = () => [200, ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }) + ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }) + ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: '{"c":' } }) + ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: '3}' } }) + ev('content_block_stop', { index: 0 }) + ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }) + ev('message_stop', {})];
    assert.equal(await invoke(target('anthropic', 'claude-opus-5-6'), ask), '{"c":3}'); const c = calls.at(-1)!; assert.equal(c.headers.authorization, 'Bearer chave'); assert.equal(c.body.messages[0].content[1].source.data, 'AAAA');
});
test('erros viram explicação, sem mostrar a chave', async () => {
    for (const [status, word] of [[401, /chave/], [404, /modelo/], [402, /créditos/]] as const) { answer = () => [status, { error: 'chave' }]; await assert.rejects(invoke(target('groq'), ask), (e: Error) => word.test(e.message)); }
    await assert.rejects(invoke({ ...target('ollama'), baseUrl: 'http://127.0.0.1:9' }, ask), /Ollama/); answer = () => [200, chat('  ')]; await assert.rejects(invoke(target('groq'), ask), /vazio/);
});
test('modelo local dispensa chave; os outros não', () => { assert.equal(ready(target('ollama', 'llama', '')), null); assert.match(ready(target('gemini', 'x', ''))!, /chave/); assert.match(ready(target('openai', ''))!, /modelo/); });
test('lista de modelos deixa só os de conversa', async () => { answer = () => [200, { data: [{ id: 'b-chat' }, { id: 'text-embedding-3' }, { id: 'a-chat' }, { id: 'whisper-1' }] }]; assert.deepEqual((await listModels(target('openai'))).map(m => m.id), ['a-chat', 'b-chat']); });
test('JSON é achado no meio do texto', () => { assert.equal(onlyJson('Aqui: {"a":[1]} pronto'), '{"a":[1]}'); assert.equal(onlyJson('[1,2]'), '[1,2]'); });
test('voz: escolhe o modelo de fala, devolve WAV e explica o que falta', async () => {
    const t = { provider: 'gemini' as const, key: 'chave', baseUrl: base }; answer = path => (path.includes('/models?') ? [200, { models: [{ name: 'models/gemini-3-flash' }, { name: 'models/gemini-2.5-pro-preview-tts' }, { name: 'models/gemini-2.5-flash-preview-tts' }] }] : [200, { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: Buffer.alloc(480).toString('base64') } }] } }] }]);
    const out = await speak(t, { text: 'Olá', voice: 'Kore', manner: 'com calma' }), wav = Buffer.from(out.audio, 'base64'), c = calls.at(-1)!; assert.equal(out.mimeType, 'audio/wav'); assert.equal(wav.subarray(0, 4).toString(), 'RIFF'); assert.equal(wav.readUInt32LE(24), 24000); assert.equal(wav.length, 524);
    assert.match(c.path, /gemini-2\.5-flash-preview-tts:generateContent/); assert.ok(!c.path.includes('chave')); assert.match(c.body.contents[0].parts[0].text, /com calma/); assert.equal(c.body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
    await assert.rejects(speak({ ...t, key: '' }, { text: 'Olá', voice: 'Kore' }), /Google Gemini/); await assert.rejects(speak(t, { text: ' ', voice: 'Kore' }), /texto/); await assert.rejects(speak(t, { text: 'a', voice: '../x' }), /Voz/); answer = () => [200, {}]; await assert.rejects(speak(t, { text: 'Olá', voice: 'Kore' }), /não devolveu/);
});
