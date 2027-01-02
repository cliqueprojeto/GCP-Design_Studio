/** Área de transferência das Apresentações: a mesma cópia vale entre slides, abas e janelas do sistema. */
export const CLIP = 'application/x-gcp-apresentacao';
const KEY = 'gcp-deck-clip', WORDS = 'gcp-deck-clip-texto';
// Cópias grandes não cabem no navegador, mas continuam valendo entre as abas desta janela.
let memory: { json: string; text: string } | null = null;
const sign = (raw: string) => { const text = raw.replace(/\r\n/g, '\n').trim(); let sum = 7; for (let i = 0; i < text.length; i++) sum = (sum * 31 + text.charCodeAt(i)) >>> 0; return `${text.length}:${sum}`; };
/** Devolve false quando a cópia só vale nesta janela. */
export const keepClip = (json: string, text: string): boolean => {
    memory = { json, text: sign(text) };
    try { localStorage.setItem(KEY, json); localStorage.setItem(WORDS, sign(text)); return true; } catch { try { localStorage.removeItem(KEY); localStorage.removeItem(WORDS); } catch { /* sem armazenamento */ } return false; }
};
/** O que foi copiado aqui, quando o texto da área de transferência é o da última cópia. Vazio: outro conteúdo foi copiado depois. */
export const clipOf = (text: string): string => {
    const mark = sign(text); if (memory?.text === mark) return memory.json;
    try { return localStorage.getItem(WORDS) === mark ? localStorage.getItem(KEY) || '' : ''; } catch { return ''; }
};
/** Arquivo que traz slides prontos. */
export const isDeckFile = (file: File) => /\.(pdf|pptx)$/i.test(file.name) || file.type === 'application/pdf' || /presentationml\.presentation$/.test(file.type);
/** Última cópia, para quando o navegador não deixa ler a área de transferência. */
export const lastClip = () => { if (memory) return memory.json; try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
