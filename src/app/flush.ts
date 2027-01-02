/** Grava o que ainda está na memória antes de fechar a janela, atualizar ou exportar. */
import { settled } from '../engine/shims/firestore';
const jobs = new Set<() => void>();
export const onFlush = (job: () => void) => { jobs.add(job); return () => { jobs.delete(job); }; };
export async function flush() {
    // Texto do slide em edição: Esc encerra e guarda, como faria a pessoa.
    document.querySelectorAll('.lz-edit [contenteditable]').forEach(box => box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
    (document.activeElement as HTMLElement | null)?.blur();
    await new Promise(r => setTimeout(r, 30));
    // O editor grava quando a página fica oculta; aqui isso é avisado de propósito. Duas voltas: a segunda pega o que mudou durante a primeira.
    for (let i = 0; i < 2; i++) {
        jobs.forEach(job => job());
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        try { document.dispatchEvent(new Event('visibilitychange')); } finally { delete (document as any).visibilityState; }
        await settled(); await new Promise(r => setTimeout(r, 20));
    }
}
