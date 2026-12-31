/** O NeuroLinks é da versão Web. Aqui fica só a apresentação pedida por um arquivo aberto ou pelo conector. */
import { createContext } from 'react';
export const NeuroLinksContext = createContext(false);
export const openNeuroLinks = (_node: { kind: string; id: string; title: string; private?: boolean }) => undefined;
let asked: { id: string; ownerId?: string } | null = null;
export const askDeck = (id: string) => { asked = { id }; };
export const takeDeck = () => { const deck = asked; asked = null; return deck; };
let fresh = false;
export const askNew = () => { fresh = true; };
export const takeNew = () => { const value = fresh; fresh = false; return value; };
/** Salva a apresentação em um arquivo .gcpdesign, com imagens, vídeos e fontes. */
export const exportDeck = async (id: string) => { const out = await window.studio.invoke<{ value?: string; error?: string }>('file:export', id); if (out.error) throw new Error(out.error); if (out.value) window.dispatchEvent(new CustomEvent('gcpds:saved', { detail: out.value })); };
