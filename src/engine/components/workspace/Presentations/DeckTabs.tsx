/** Apresentações abertas ao mesmo tempo, em abas como as do navegador. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, LayoutGrid, Lock, Plus, Presentation, X } from 'lucide-react';
import { CLIP } from './canvas/slideClip';
import { afterClose, moveTab, type DeckTab } from './tabOrder';
import { menuAt, OptionsMenu, type MenuState } from './FolderViews';

export type { DeckTab };
export const MAX_TABS = 12;
/** Editores que continuam montados: a troca é na hora e o desfazer de cada um é preservado. */
const LIVE = 3;
const readTabs = (key: string): DeckTab[] => { try { const list = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(list) ? list.filter(t => typeof t?.id === 'string').slice(0, MAX_TABS).map(t => ({ id: t.id, ownerId: t.ownerId || undefined, title: String(t.title || '') })) : []; } catch { return []; } };
export const useDeckTabs = (key: string, first: () => DeckTab | null) => {
    const [start] = useState(() => { const asked = first(), saved = readTabs(key); return { tabs: asked && !saved.some(t => t.id === asked.id) ? [...saved.slice(-(MAX_TABS - 1)), asked] : saved, active: asked?.id || null }; });
    const [tabs, setTabs] = useState<DeckTab[]>(start.tabs), [active, setActive] = useState<string | null>(start.active), [recent, setRecent] = useState<string[]>(start.active ? [start.active] : []), owner = useRef(key), now = useRef({ tabs, active }); now.current = { tabs, active };
    useEffect(() => { if (owner.current === key) { try { localStorage.setItem(key, JSON.stringify(tabs)); } catch { /* vale só nesta visita */ } return; } owner.current = key; setTabs(readTabs(key)); setActive(null); setRecent([]); }, [key, tabs]);
    const show = useCallback((id: string | null) => { setActive(id); if (id) setRecent(list => [id, ...list.filter(x => x !== id)].slice(0, LIVE)); }, []);
    /** Com todas as abas ocupadas, a mais antiga que não está em uso dá o lugar. */
    const open = useCallback((items: DeckTab[], go = true): { opened: number; dropped: number } => {
        const { tabs: before, active: on } = now.current, fresh = items.filter(t => !before.some(x => x.id === t.id)), over = Math.max(0, before.length + fresh.length - MAX_TABS), wanted = new Set(items.map(t => t.id));
        const gone = new Set(before.filter(t => t.id !== on && !wanted.has(t.id)).slice(0, over).map(t => t.id)), kept = before.filter(t => !gone.has(t.id)), enter = fresh.slice(0, MAX_TABS - kept.length), next = [...kept, ...enter];
        now.current = { tabs: next, active: on }; setTabs(next); setRecent(list => list.filter(id => !gone.has(id))); if (go && items[0] && next.some(t => t.id === items[0].id)) show(items[0].id); return { opened: items.length - fresh.length + enter.length, dropped: gone.size };
    }, [show]);
    const close = useCallback((ids: string[]) => { const gone = new Set(ids), next = afterClose(now.current.tabs, gone, now.current.active); setTabs(list => list.filter(t => !gone.has(t.id))); setRecent(list => list.filter(id => !gone.has(id))); if (next !== now.current.active) show(next); }, [show]);
    const move = useCallback((id: string, to: number) => setTabs(list => moveTab(list, id, to)), []);
    return { tabs, active, live: recent, show, open, close, move };
};
export type DeckTabsState = ReturnType<typeof useDeckTabs>;

export const DeckTabs: React.FC<{ state: DeckTabsState; titleOf: (tab: DeckTab) => string; /** Slides arrastados das miniaturas para uma aba. */ onSlides?: (id: string, clip: string) => void }> = ({ state: { tabs, active, show, close, move }, titleOf, onSlides }) => {
    const row = useRef<HTMLDivElement>(null), [menu, setMenu] = useState<MenuState | null>(null), [drop, setDrop] = useState<number | null>(null), [into, setInto] = useState(''), dragged = useRef<string | null>(null);
    useEffect(() => { row.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [active, tabs.length]);
    // Ctrl+Alt com as setas passa pelas abas, como no navegador.
    useEffect(() => { const key = (e: KeyboardEvent) => { if (!e.ctrlKey || !e.altKey || e.shiftKey || !/^Arrow(Left|Right)$/.test(e.key) || !tabs.length || document.querySelector('[aria-modal="true"], .lz-show')) return; e.preventDefault(); e.stopPropagation(); const order = [null, ...tabs.map(t => t.id)], at = order.indexOf(active); show(order[(at + (e.key === 'ArrowRight' ? 1 : -1) + order.length) % order.length]); }; window.addEventListener('keydown', key, true); return () => window.removeEventListener('keydown', key, true); }, [tabs, active, show]);
    if (!tabs.length) return null;
    const options = (e: React.MouseEvent, tab: DeckTab, i: number) => setMenu(menuAt(e, { title: titleOf(tab), items: [
        { icon: X, label: 'Fechar aba', action: () => close([tab.id]) },
        ...(tabs.length > 1 ? [{ icon: X, label: 'Fechar as outras', action: () => close(tabs.filter(t => t.id !== tab.id).map(t => t.id)) }] : []),
        ...(i < tabs.length - 1 ? [{ icon: X, label: 'Fechar as da direita', action: () => close(tabs.slice(i + 1).map(t => t.id)) }] : []),
        ...(i > 0 ? [{ icon: ArrowLeft, label: 'Mover para a esquerda', action: () => move(tab.id, i - 1), split: true }] : []),
        ...(i < tabs.length - 1 ? [{ icon: ArrowRight, label: 'Mover para a direita', action: () => move(tab.id, i + 2), split: !i }] : []),
    ] }));
    const keys = (e: React.KeyboardEvent, id: string) => { if (e.target !== e.currentTarget) return; const at = tabs.findIndex(t => t.id === id), by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(id); } else if (e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); close([id]); } else if (by) { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) move(id, by > 0 ? at + 2 : at - 1); else (row.current?.querySelectorAll<HTMLElement>('[role="tab"]')[at + by])?.focus(); } };
    return <div className="deck-tabs flex h-10 shrink-0 items-end gap-1 border-b border-slate-200 bg-slate-100 px-2 text-slate-700">
        <button type="button" onClick={() => show(null)} aria-pressed={!active} title="Todas as apresentações" aria-label="Todas as apresentações" className={`mb-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${active ? 'text-slate-500 hover:bg-slate-200' : 'bg-white text-indigo-700 shadow-sm'}`}><LayoutGrid size={17} /></button>
        <div ref={row} role="tablist" aria-label="Apresentações abertas" className="flex min-w-0 items-end gap-1 overflow-x-auto [scrollbar-width:none]" onDragOver={e => { if (!dragged.current) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const boxes = [...row.current!.querySelectorAll<HTMLElement>('[role="tab"]')].map(el => el.getBoundingClientRect()), at = boxes.findIndex(b => e.clientX < b.left + b.width / 2); setDrop(at < 0 ? tabs.length : at); }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null); }} onDrop={e => { if (!dragged.current) return; e.preventDefault(); if (drop !== null) move(dragged.current, drop); dragged.current = null; setDrop(null); }}>
            {tabs.map((tab, i) => { const on = tab.id === active, title = titleOf(tab); return <div key={tab.id} role="tab" tabIndex={on || (!active && !i) ? 0 : -1} aria-selected={on} title={title} draggable onDragStart={e => { dragged.current = tab.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('gcp/tab', tab.id); }} onDragEnd={() => { dragged.current = null; setDrop(null); }}
                onDragOver={e => { if (!onSlides || on || !e.dataTransfer.types.includes(CLIP)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setInto(tab.id); }} onDragLeave={() => setInto('')} onDrop={e => { setInto(''); const clip = e.dataTransfer.getData(CLIP); if (!onSlides || on || !clip) return; e.preventDefault(); onSlides(tab.id, clip); }}
                onClick={() => show(tab.id)} onAuxClick={e => { if (e.button === 1) { e.preventDefault(); close([tab.id]); } }} onContextMenu={e => options(e, tab, i)} onKeyDown={e => keys(e, tab.id)}
                className={`group relative flex h-9 w-48 min-w-[7rem] shrink cursor-pointer select-none items-center gap-2 rounded-t-lg pl-3 pr-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset ${on ? 'bg-indigo-600 font-semibold text-white focus-visible:ring-white' : 'text-slate-700 after:absolute after:inset-x-1 after:bottom-0 after:h-[3px] after:rounded-full after:bg-indigo-300 hover:bg-indigo-50 hover:after:bg-indigo-500 focus-visible:ring-indigo-500'} ${into === tab.id ? 'bg-indigo-100 ring-2 ring-inset ring-indigo-500' : ''} ${drop === i ? 'shadow-[inset_3px_0_0_#f59e0b]' : drop === tabs.length && i === tabs.length - 1 ? 'shadow-[inset_-3px_0_0_#f59e0b]' : ''}`}>
                {tab.ownerId ? <Lock size={13} className={`shrink-0 ${on ? 'text-white' : 'text-slate-500'}`} aria-label="Privada" /> : <Presentation size={14} className={`shrink-0 ${on ? 'text-white' : 'text-slate-500'}`} />}<span className="min-w-0 flex-1 truncate">{title}</span>
                <button type="button" tabIndex={-1} aria-label={`Fechar ${title}`} title="Fechar aba" onClick={e => { e.stopPropagation(); close([tab.id]); }} className={`grid h-6 w-6 shrink-0 place-items-center rounded-md ${on ? 'text-white hover:bg-white/20' : 'text-slate-500 hover:bg-slate-300/60 hover:text-slate-900 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100'}`}><X size={14} /></button></div>; })}
        </div>
        <button type="button" onClick={() => show(null)} title="Abrir outra apresentação" aria-label="Abrir outra apresentação" className="mb-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-200"><Plus size={17} /></button>
        {menu && <OptionsMenu menu={menu} onClose={() => setMenu(null)} />}
    </div>;
};
