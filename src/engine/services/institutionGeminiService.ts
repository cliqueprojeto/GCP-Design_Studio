/** IA do aplicativo: provedor e modelo escolhidos pela pessoa, com a chave guardada no cofre do sistema. Sem cota. */
import type { AiRequest, VoiceRequest } from '../../shared/bridge';

export interface InstitutionGeminiUsageStatus { scope: string; limit: number | null; used: number; remaining: number | null; unlimited: boolean; blocked: boolean; windowKey: string; resetAt: string; serverNow: string; resetInMs: number; resetInHuman: string }
const FREE: InstitutionGeminiUsageStatus = { scope: 'global_ai', limit: null, used: 0, remaining: null, unlimited: true, blocked: false, windowKey: '', resetAt: '', serverNow: '', resetInMs: 0, resetInHuman: '' };
export const getInstitutionGeminiUsageStatus = async (_institutionId: string, _scope?: string) => FREE;
export const invokeInstitutionGemini = async (request: AiRequest & { institutionId?: string; model?: string; usageScope?: string }): Promise<{ text: string; source: string; usage?: InstitutionGeminiUsageStatus }> => {
    const { systemInstruction, contents, generationConfig } = request;
    const out = await window.studio.invoke<{ text?: string; error?: string }>('ai:invoke', { systemInstruction, contents, generationConfig });
    if (out.error) throw new Error(out.error);
    return { text: out.text || '', source: 'local', usage: FREE };
};
/** Narração com a chave do Google Gemini da pessoa. O código faz a tela mostrar o motivo escrito pelo aplicativo. */
export const generateNarration = async ({ text, voice, manner, sample }: VoiceRequest & { institutionId?: string }): Promise<{ audio: string; mimeType: string; usage?: InstitutionGeminiUsageStatus }> => {
    const out = await window.studio.invoke<{ value?: { audio: string; mimeType: string }; error?: string }>('ai:voice', { text, voice, manner, sample });
    if (!out.value) throw Object.assign(new Error(out.error || 'Não foi possível gerar a voz.'), { code: 'failed-precondition' });
    return out.value;
};
