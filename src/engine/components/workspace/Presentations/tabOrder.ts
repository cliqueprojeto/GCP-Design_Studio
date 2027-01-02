/** Ordem das abas de apresentações abertas. */
export interface DeckTab { id: string; ownerId?: string; title?: string }
export const moveTab = (tabs: DeckTab[], id: string, to: number): DeckTab[] => { const from = tabs.findIndex(t => t.id === id); if (from < 0) return tabs; const next = tabs.filter(t => t.id !== id); next.splice(Math.max(0, Math.min(next.length, to > from ? to - 1 : to)), 0, tabs[from]); return next; };
/** Aba que assume quando a atual fecha: a da direita ou, na ponta, a da esquerda. */
export const afterClose = (tabs: DeckTab[], closing: Set<string>, active: string | null): string | null => { if (!active || !closing.has(active)) return active; const at = tabs.findIndex(t => t.id === active), free = (t: DeckTab) => !closing.has(t.id); return (tabs.slice(at + 1).find(free) || tabs.slice(0, at).reverse().find(free))?.id || null; };
