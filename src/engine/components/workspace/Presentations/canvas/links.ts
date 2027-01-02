/** Links dos elementos: endereços, e-mail, telefone e conteúdos do GCP. Sem React e sem Firebase. */
const LOCAL = /^(localhost|[\w-]+\.(local|lan|home|internal|intranet)|(127|10)(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})(:\d+)?([/?#]|$)/i;
/** Endereço completo a partir do que foi digitado, ou null. Rede local não tem https; o resto tem. */
export const cleanUrl = (text: string): string | null => {
    const raw = text.trim(); if (!raw || /\s/.test(raw)) return null;
    if (/^[a-z][a-z\d+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw) && !/^[\w.-]+:\d+([/?#]|$)/.test(raw)) return null;
    try { const url = new URL(/^https?:\/\//i.test(raw) ? raw : `${LOCAL.test(raw) ? 'http' : 'https'}://${raw}`); return url.hostname === 'localhost' || /[.:]/.test(url.hostname) || /^https?:\/\//i.test(raw) ? url.href : null; } catch { return null; }
};
export const isLocalNet = (url: string) => LOCAL.test(url.replace(/^https?:\/\//i, ''));
export const cleanEmail = (text: string) => (/^[^\s@?]+@[^\s@?]+\.[^\s@?]{2,}$/.test(text.trim()) ? text.trim() : null);
/** Só números, com o código do Brasil quando a pessoa digita DDD e telefone. */
export const cleanPhone = (text: string) => { const n = text.replace(/\D/g, ''); return n.length < 8 || n.length > 15 ? null : text.trim().startsWith('+') || n.length > 11 ? n : n.length >= 10 ? `55${n}` : null; };

/** Endereço de uma apresentação no sistema, o mesmo que o conector entrega. */
const DECK_LINK = 'https://gestaoculturalpro.com.br/app/?view=apresentacoes&deck=';
export const deckHref = (id: string) => DECK_LINK + encodeURIComponent(id);
export const deckIdOf = (href: string) => { if (!href.startsWith(DECK_LINK)) return ''; try { return decodeURIComponent(href.slice(DECK_LINK.length)); } catch { return ''; } };

/** Programas não entram como arquivo de link. */
export const isProgram = (name: string) => /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|js|jse|wsf|hta|jar|app|dmg|pkg|sh|command|apk|lnk|reg|html?|xhtml|svg)$/i.test(name.trim());
