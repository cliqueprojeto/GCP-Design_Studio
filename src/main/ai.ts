/**
 * IA do aplicativo: recebe o pedido na forma usada pelo motor e entrega ao provedor escolhido pela pessoa.
 * A chamada sai do computador direto para o provedor, com a chave da pessoa. Não há servidor no meio nem limite de uso.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { AiModel, AiProvider, AiRequest, VoiceRequest } from '../shared/bridge';

export interface Target { provider: AiProvider; model: string; baseUrl: string; key: string }
/** `local`: roda no computador e dispensa chave. */
export const PROVIDERS: Record<AiProvider, { baseUrl: string; model: string; local?: boolean }> = {
    gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-3.5-flash-lite' },
    anthropic: { baseUrl: 'https://api.anthropic.com', model: 'claude-opus-5-6' },
    openai: { baseUrl: 'https://api.openai.com/v1', model: '' },
    openrouter: { baseUrl: 'https://openrouter.ai/api/v1', model: '' },
    groq: { baseUrl: 'https://api.groq.com/openai/v1', model: '' },
    mistral: { baseUrl: 'https://api.mistral.ai/v1', model: '' },
    deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: '' },
    ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: '', local: true },
    lmstudio: { baseUrl: 'http://127.0.0.1:1234/v1', model: '', local: true },
    custom: { baseUrl: '', model: '', local: true },
};
const MINUTES = 60_000, LONG = 10 * MINUTES;
class AiError extends Error { name = 'AiError'; }
const root = (t: Pick<Target, 'baseUrl'>) => t.baseUrl.replace(/\/+$/, '');

export function explain(status: number, body: string, local = false): string {
    if (status === 401 || status === 403 || (status === 400 && /api[_ ]key/i.test(body))) return 'A chave de API não foi aceita ou não tem permissão para este modelo. Confira em Configurações › Inteligência artificial.';
    if (status === 404) return local ? 'O modelo escolhido não está instalado no programa de IA local.' : 'Este modelo não existe ou não está disponível para a sua chave. Escolha outro em Configurações › Inteligência artificial.';
    if (status === 413) return 'O pedido ficou grande demais para este modelo. Selecione menos slides e tente de novo.';
    if (status === 402 || /insufficient_quota|credit balance|billing/i.test(body)) return 'Os créditos da sua conta de IA acabaram. Verifique o saldo no site do provedor.';
    if (status === 429) return 'O provedor de IA pediu uma pausa: muitos pedidos em pouco tempo ou cota diária da sua chave esgotada. Tente de novo em alguns minutos.';
    if (status >= 500) return 'O serviço de IA está indisponível ou sobrecarregado agora. Tente novamente em alguns minutos.';
    return `O provedor de IA recusou o pedido (código ${status}).`;
}
async function post(url: string, headers: Record<string, string>, body: unknown, local: boolean, signal: AbortSignal): Promise<{ status: number; ok: boolean; text: string }> {
    let response: Response;
    try { response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal }); } catch (error) {
        if ((error as Error).name === 'TimeoutError') throw new AiError('A IA demorou demais para responder. Peça menos coisas de cada vez ou use um modelo mais rápido.');
        throw new AiError(local ? 'O programa de IA local não respondeu. Abra o Ollama ou o LM Studio e tente de novo.' : 'Não foi possível alcançar o provedor de IA. Verifique a internet.');
    }
    return { status: response.status, ok: response.ok, text: await response.text() };
}
const JSON_ONLY = 'Responda somente com o JSON pedido, sem texto antes ou depois e sem cercas de código.';
const wantsJson = (r: AiRequest) => r.generationConfig?.responseMimeType === 'application/json';
/** Alguns modelos põem o JSON entre cercas ou escrevem uma frase antes. */
export function onlyJson(text: string): string {
    const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text), body = (fenced ? fenced[1] : text).trim();
    if (/^[[{]/.test(body)) return body;
    const start = body.search(/[[{]/), end = Math.max(body.lastIndexOf('}'), body.lastIndexOf(']'));
    return start >= 0 && end > start ? body.slice(start, end + 1) : body;
}
type Piece = { text: string } | { mime: string; data: string };
const pieces = (parts: Record<string, any>[]): Piece[] => parts.flatMap((p): Piece[] => (typeof p.text === 'string' ? [{ text: p.text }] : p.inlineData?.data ? [{ mime: p.inlineData.mimeType, data: p.inlineData.data }] : []));

async function gemini(t: Target, r: AiRequest, signal: AbortSignal) {
    const out = await post(`${root(t)}/models/${encodeURIComponent(t.model)}:generateContent`, { 'x-goog-api-key': t.key }, { ...(r.systemInstruction ? { systemInstruction: { parts: [{ text: r.systemInstruction }] } } : {}), contents: r.contents, generationConfig: r.generationConfig }, false, signal);
    if (!out.ok) throw new AiError(explain(out.status, out.text));
    const data = JSON.parse(out.text), text = (data.candidates?.[0]?.content?.parts || []).filter((p: any) => !p.thought && typeof p.text === 'string').map((p: any) => p.text).join('');
    if (!text && data.promptFeedback?.blockReason) throw new AiError('O provedor de IA recusou este conteúdo. Mude o pedido e tente de novo.');
    return text;
}
/** Modelos que aceitam a troca automática de modelo quando um pedido é recusado por engano. */
const FALLBACK = /^claude-(fable-5-[12]|opus-5(-[56])?|sonnet-5-[56])$/;
async function claude(t: Target, r: AiRequest, signal: AbortSignal) {
    const client = new Anthropic({ apiKey: t.key, baseURL: root(t), timeout: LONG });
    const messages = r.contents.map(c => ({ role: c.role === 'model' ? 'assistant' as const : 'user' as const, content: pieces(c.parts).map((p): any => ('text' in p ? { type: 'text', text: p.text } : p.mime === 'application/pdf' ? { type: 'document', source: { type: 'base64', media_type: p.mime, data: p.data } } : { type: 'image', source: { type: 'base64', media_type: p.mime, data: p.data } })) }));
    const body = { model: t.model, max_tokens: 64000, system: [r.systemInstruction, wantsJson(r) ? JSON_ONLY : ''].filter(Boolean).join('\n\n'), messages };
    try {
        const message = await (FALLBACK.test(t.model) ? client.beta.messages.stream({ ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as any, { signal }) : client.beta.messages.stream(body as any, { signal })).finalMessage();
        if (message.stop_reason === 'refusal') throw new AiError('A IA recusou este pedido. Mude o texto e tente de novo.');
        if (message.stop_reason === 'max_tokens') throw new AiError('A resposta ficou grande demais. Peça menos slides de cada vez.');
        return message.content.map((b: any) => (b.type === 'text' ? b.text : '')).join('');
    } catch (error) {
        if (error instanceof Anthropic.APIConnectionError) throw new AiError('Não foi possível alcançar o Claude. Verifique a internet.');
        if (error instanceof Anthropic.APIError) throw new AiError(explain(Number(error.status) || 500, error.message));
        throw error;
    }
}
async function compatible(t: Target, r: AiRequest, signal: AbortSignal) {
    const local = Boolean(PROVIDERS[t.provider].local), json = wantsJson(r), max = Number(r.generationConfig?.maxOutputTokens) || 16000;
    const messages = [{ role: 'system', content: [r.systemInstruction, json ? JSON_ONLY : ''].filter(Boolean).join('\n\n') }, ...r.contents.map(c => { const list = pieces(c.parts); return { role: c.role === 'model' ? 'assistant' : 'user', content: list.every(p => 'text' in p) ? list.map(p => (p as { text: string }).text).join('\n') : list.map(p => ('text' in p ? { type: 'text', text: p.text } : { type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data}` } })) }; })];
    let body: Record<string, unknown> = { model: t.model, messages, max_tokens: max, temperature: r.generationConfig?.temperature, ...(json ? { response_format: { type: 'json_object' } } : {}) };
    // Cada serviço aceita um conjunto de opções: o que ele recusar sai do pedido, e tentamos de novo.
    for (let attempt = 0; ; attempt++) {
        const out = await post(`${root(t)}/chat/completions`, t.key ? { Authorization: `Bearer ${t.key}` } : {}, body, local, signal);
        if (out.ok) { const choice = JSON.parse(out.text).choices?.[0], content = choice?.message?.content; return typeof content === 'string' ? content.replace(/<think>[\s\S]*?<\/think>/g, '') : (content || []).map((p: any) => p.text || '').join(''); }
        if ((out.status !== 400 && out.status !== 422) || attempt >= 3) throw new AiError(explain(out.status, out.text, local));
        const { max_tokens, temperature, response_format, ...rest } = body;
        if (max_tokens !== undefined && /max_completion_tokens/.test(out.text)) body = { ...rest, max_completion_tokens: max_tokens, temperature, response_format };
        else if (temperature !== undefined && /temperature/.test(out.text)) body = { ...rest, max_tokens, response_format };
        else if (response_format && /response_format|json/i.test(out.text)) body = { ...rest, max_tokens, temperature };
        else if (max_tokens !== undefined && /token/i.test(out.text)) body = { ...rest, temperature, response_format };
        else throw new AiError(explain(out.status, out.text, local));
    }
}
export function ready(t: Target): string | null {
    if (!t.baseUrl) return 'Informe o endereço do serviço de IA em Configurações › Inteligência artificial.';
    if (!t.key && !PROVIDERS[t.provider].local) return 'Para usar a IA, escolha o provedor e informe a sua chave em Configurações › Inteligência artificial. Também dá para usar um modelo do próprio computador ou o Claude, pelo menu Conectar o Claude.';
    return t.model ? null : 'Escolha o modelo de IA em Configurações › Inteligência artificial.';
}
export async function invoke(t: Target, r: AiRequest): Promise<string> {
    const missing = ready(t); if (missing) throw new AiError(missing);
    const signal = AbortSignal.timeout(LONG), text = await (t.provider === 'gemini' ? gemini : t.provider === 'anthropic' ? claude : compatible)(t, r, signal);
    if (!text.trim()) throw new AiError('A IA respondeu vazio. Tente de novo ou escolha outro modelo.');
    return wantsJson(r) ? onlyJson(text) : text;
}
export async function listModels(t: Omit<Target, 'model'>): Promise<AiModel[]> {
    const local = Boolean(PROVIDERS[t.provider].local);
    if (!t.key && !local) throw new AiError('Informe a chave para ver os modelos.');
    if (t.provider === 'anthropic') {
        try { const out: AiModel[] = []; for await (const m of new Anthropic({ apiKey: t.key, baseURL: root(t) }).models.list()) out.push({ id: m.id, label: m.display_name }); return out; } catch (error) { if (error instanceof Anthropic.APIConnectionError) throw new AiError('Não foi possível alcançar o Claude. Verifique a internet.'); if (error instanceof Anthropic.APIError) throw new AiError(explain(Number(error.status) || 500, error.message)); throw error; }
    }
    const google = t.provider === 'gemini'; let response: Response;
    try { response = await fetch(google ? `${root(t)}/models?pageSize=1000` : `${root(t)}/models`, { headers: google ? { 'x-goog-api-key': t.key } : t.key ? { Authorization: `Bearer ${t.key}` } : {}, signal: AbortSignal.timeout(20_000) }); } catch { throw new AiError(local ? 'O programa de IA local não respondeu. Abra o Ollama ou o LM Studio e tente de novo.' : 'Não foi possível alcançar o provedor de IA. Verifique a internet.'); }
    if (!response.ok) throw new AiError(explain(response.status, await response.text(), local));
    const data: any = await response.json();
    if (google) return (data.models || []).filter((m: any) => m.supportedGenerationMethods?.includes('generateContent') && !/embedding|imagen|veo|tts|audio|live|image|aqa|robotics/i.test(m.name)).map((m: any) => ({ id: String(m.name).replace(/^models\//, ''), label: String(m.displayName || m.name) }));
    return (data.data || []).map((m: any) => ({ id: String(m.id), label: String(m.name || m.id) })).filter((m: AiModel) => !/embed|whisper|tts|dall-e|audio|moderation|realtime|transcribe/i.test(m.id)).sort((a: AiModel, b: AiModel) => a.label.localeCompare(b.label));
}
export const probe = (t: Target) => invoke(t, { contents: [{ role: 'user', parts: [{ text: 'Responda apenas: ok' }] }], generationConfig: { maxOutputTokens: 2000 } });

// ---------------------------------------------------------------- voz
const MAX_VOICE = 1500, SAMPLE = 'Olá! Esta é a minha voz. Posso narrar a sua apresentação com calma e clareza.';
/** O serviço devolve o som puro: sem este começo, nenhum tocador reconhece o arquivo. */
export const pcmToWav = (pcm: Buffer, rate: number): Buffer => {
    const head = Buffer.alloc(44); head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
    head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40); return Buffer.concat([head, pcm]);
};
const trial = (id: string) => /preview|exp/i.test(id) ? 1 : 0, version = (id: string) => Number(/(\d+(?:\.\d+)?)/.exec(id)?.[1] || 0);
/** Lê o texto em voz alta. Só o Google Gemini oferece estas vozes, seja qual for o serviço escolhido para o resto. */
export async function speak(t: Omit<Target, 'model'>, r: VoiceRequest): Promise<{ audio: string; mimeType: string }> {
    const text = r.sample ? SAMPLE : String(r.text || '').trim();
    if (!t.key) throw new AiError('A voz por IA usa o Google Gemini. Em Configurações › Inteligência artificial, escolha Google Gemini e guarde a sua chave; depois pode voltar ao serviço que preferir.');
    if (!text) throw new AiError('Escreva o texto da narração.');
    if (text.length > MAX_VOICE) throw new AiError(`A narração aceita até ${MAX_VOICE} caracteres por vez.`);
    if (!/^[A-Z][a-z]{2,20}$/.test(r.voice)) throw new AiError('Voz desconhecida.');
    const headers = { 'x-goog-api-key': t.key }, listed = await fetch(`${root(t)}/models?pageSize=1000`, { headers, signal: AbortSignal.timeout(20_000) }).then(x => (x.ok ? x.json() : null), () => null) as { models?: { name: string }[] } | null;
    const model = (listed?.models || []).map(m => m.name.replace(/^models\//, '')).filter(id => /^gemini-.*tts/i.test(id)).sort((a, b) => trial(a) - trial(b) || Number(!/flash/i.test(a)) - Number(!/flash/i.test(b)) || version(b) - version(a))[0] || 'gemini-2.5-flash-preview-tts';
    const manner = r.sample ? '' : String(r.manner || '').slice(0, 200), brazil = /[ãõ]|(^|[^\p{L}])(não|você|uma|com|em|do|da|dos|das|ao|pelo|pela|é)(?!\p{L})/iu.test(text), signal = AbortSignal.timeout(3 * MINUTES);
    // Da geração 3.8 em diante, o texto é lido ao pé da letra: o jeito de falar vai em um campo à parte e nunca é pronunciado.
    if (version(model) >= 3.8) {
        const style = [brazil ? 'sotaque brasileiro' : '', manner].filter(Boolean).join(', ');
        const out = await post(`${root(t)}/interactions`, headers, { model, input: [{ type: 'user_input', content: [{ type: 'text', text, ...(style ? { annotations: [{ type: 'speech_metadata', style }] } : {}) }] }], response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: r.voice }] } }, false, signal);
        if (out.ok) { const sound = (JSON.parse(out.text).steps || []).filter((s: any) => s.type === 'model_output').flatMap((s: any) => s.content || []).filter((c: any) => c.type === 'audio' && c.data).at(-1); if (!sound) throw new AiError('A IA não devolveu a narração. Tente de novo ou mude o texto.'); return playable(Buffer.from(sound.data, 'base64'), String(sound.mime_type || '')); }
        // Endereço ou formato recusado: segue pelo caminho antigo, só com o texto. Os outros erros são da conta ou do serviço.
        if (![400, 404, 405, 501].includes(out.status)) throw new AiError(explain(out.status, out.text));
    }
    // Nas gerações anteriores, o jeito de falar só existe como pedido antes do texto. Sem ele, vai o texto puro.
    const out = await post(`${root(t)}/models/${encodeURIComponent(model)}:generateContent`, headers, { contents: [{ role: 'user', parts: [{ text: manner && version(model) < 3.8 ? `Leia ${manner}:\n\n${text}` : text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: r.voice } } } } }, false, signal);
    if (!out.ok) throw new AiError(explain(out.status, out.text));
    const sounds = (JSON.parse(out.text).candidates?.[0]?.content?.parts || []).filter((p: any) => p.inlineData?.data);
    if (!sounds.length) throw new AiError('A IA não devolveu a narração. Tente de novo ou mude o texto.');
    return playable(Buffer.concat(sounds.map((p: any) => Buffer.from(p.inlineData.data, 'base64'))), String(sounds[0].inlineData.mimeType || ''));
}
/** Som puro ganha o cabeçalho de WAV; o que já toca segue como veio. */
const playable = (raw: Buffer, type: string) => (raw.subarray(0, 4).toString('latin1') === 'RIFF' ? { audio: raw.toString('base64'), mimeType: 'audio/wav' } : /mpeg|mp3|ogg/i.test(type) ? { audio: raw.toString('base64'), mimeType: type } : { audio: pcmToWav(raw, Number(/rate=(\d+)/.exec(type)?.[1]) || 24000).toString('base64'), mimeType: 'audio/wav' });
