/** Links dos elementos: internet, arquivos deste computador, slides, e-mail e telefone. */
import type { NodeLink } from '../../engine/components/workspace/Presentations/canvas/types';
import { ask } from '../ui';

type Toast = (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
const MEDIA = 'gcpds://app/media/';
export const isCopy = (target: string) => target.startsWith(MEDIA);
export const openFile = async (target: string, toast?: Toast) => { try { await ask('link:open', target); } catch (e) { toast?.('error', 'O link não abriu', (e as Error).message); } };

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

/** Endereço que um PDF ou PowerPoint entende para um arquivo deste computador. */
export const fileUrl = (link?: NodeLink) => { if (link?.type !== 'file' || !link.target || isCopy(link.target)) return ''; const path = link.target.replace(/\\/g, '/'); return `file://${path.startsWith('/') ? '' : '/'}${path.split('/').map((part, i) => (i < 2 && /^[a-z]:$/i.test(part) ? part : encodeURIComponent(part))).join('/')}`; };
