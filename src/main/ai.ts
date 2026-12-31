/**
 * IA do aplicativo: recebe o pedido na forma usada pelo motor e entrega ao provedor escolhido pela pessoa.
 * A chamada sai do computador direto para o provedor, com a chave da pessoa. Não há servidor no meio nem limite de uso.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { AiModel, AiProvider, AiRequest } from '../shared/bridge';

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
class AiError extends Error {}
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
