import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronRight, Folder as Plain, icons, Lock, MoreVertical, Pin, type LucideIcon } from 'lucide-react';
import { createBoardThemePortal } from '../Boards/BoardWorkspaceTheme';
import { childrenOf, type Folder } from './folders';

/** Pasta desenhada na cor escolhida, com o ícone do assunto. */
export const FolderShape: React.FC<{ color: string; icon: string; size?: number }> = ({ color, icon, size = 44 }) => {
    const Icon = (icons as Record<string, LucideIcon>)[icon] || Plain;
    return <span aria-hidden className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size * 0.8 }}>
        <svg viewBox="0 0 60 48" className="absolute inset-0 h-full w-full"><path d="M3 8a5 5 0 0 1 5-5h13a5 5 0 0 1 4 2l3 4h24a5 5 0 0 1 5 5v26H3z" fill={color} /><path d="M3 8a5 5 0 0 1 5-5h13a5 5 0 0 1 4 2l3 4h24a5 5 0 0 1 5 5v26H3z" fill="#000" opacity=".22" /><rect x="3" y="13" width="54" height="32" rx="5" fill={color} /></svg>
        <Icon size={Math.round(size * 0.4)} color="#fff" strokeWidth={2.1} className="relative" style={{ marginTop: size * 0.16 }} />
    </span>;
};

// ---------------------------------------------------------------- arrastar
export type Dragged = { decks: string[] } | { folder: string };
/** Eventos de um lugar que recebe apresentações ou pastas. `accepts` diz se o que está sendo arrastado cabe ali. */
export const useDrop = (accepts: () => boolean, onDrop: () => void) => {
    const [over, setOver] = useState(false), depth = useRef(0);
    const leave = () => { depth.current = 0; setOver(false); };
    return { over, props: {
        onDragEnter: (event: React.DragEvent) => { if (!accepts()) return; event.preventDefault(); depth.current++; setOver(true); },
        onDragOver: (event: React.DragEvent) => { if (!accepts()) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; },
        onDragLeave: () => { if (depth.current && --depth.current === 0) setOver(false); },
        onDrop: (event: React.DragEvent) => { if (!accepts()) return; event.preventDefault(); event.stopPropagation(); leave(); onDrop(); },
    } };
};

// ---------------------------------------------------------------- menu de opções
export interface MenuItem { icon: React.ElementType; label: string; action: () => void; danger?: boolean; /** Linha antes do item. */ split?: boolean; hint?: string }
export interface MenuState { x: number; y: number; /** Borda direita do botão que abriu: o menu se alinha a ela. */ right?: number; top?: number; title: string; detail?: string; items: MenuItem[] }
/** Fica fora do cartão e se encaixa na janela: nunca é cortado. */
export const OptionsMenu: React.FC<{ menu: MenuState; onClose: () => void }> = ({ menu, onClose }) => {
    const box = useRef<HTMLDivElement>(null), [pos, setPos] = useState<{ left: number; top: number } | null>(null), close = useRef(onClose);
    close.current = onClose;
    useLayoutEffect(() => {
        const { offsetWidth: w, offsetHeight: h } = box.current!;
        const left = Math.max(8, Math.min(menu.right !== undefined ? menu.right - w : menu.x, window.innerWidth - w - 8));
        const top = menu.y + h > window.innerHeight - 8 && (menu.top ?? menu.y) - h > 8 ? (menu.top ?? menu.y) - h : Math.max(8, Math.min(menu.y, window.innerHeight - h - 8));
        setPos({ left, top });
    }, [menu]);
    useEffect(() => { if (pos) box.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus({ preventScroll: true }); }, [Boolean(pos)]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        const before = document.activeElement as HTMLElement | null;
        const down = (event: Event) => { if (!box.current?.contains(event.target as Node)) close.current(); };
        const key = (event: KeyboardEvent) => {
            if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); close.current(); before?.focus?.(); return; }
            const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
            if (!step) return;
            event.preventDefault();
            const items = [...box.current!.querySelectorAll<HTMLElement>('[role=menuitem]')], at = items.indexOf(document.activeElement as HTMLElement);
            items[(at + step + items.length) % items.length]?.focus();
        };
        const away = () => close.current();
        document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', key, true); window.addEventListener('resize', away); document.addEventListener('scroll', away, true);
        return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key, true); window.removeEventListener('resize', away); document.removeEventListener('scroll', away, true); };
    }, []);
    return createBoardThemePortal(<div ref={box} role="menu" aria-label={`Opções de ${menu.title}`} className="fixed z-[10050] max-h-[calc(100dvh-16px)] w-64 max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 text-slate-800 shadow-2xl" style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}>
        <div className="border-b border-slate-100 px-2.5 pb-2 pt-1"><p className="truncate text-sm font-semibold">{menu.title}</p>{menu.detail && <p className="truncate text-xs text-slate-500">{menu.detail}</p>}</div>
        <div className="pt-1">{menu.items.map(({ icon: Icon, label, action, danger, split, hint }) => <React.Fragment key={label}>{split && <div className="my-1 border-t border-slate-100" />}
            <button type="button" role="menuitem" onClick={() => { onClose(); action(); }} className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm outline-none ${danger ? 'text-red-700 hover:bg-red-50 focus-visible:bg-red-50' : 'hover:bg-indigo-50 focus-visible:bg-indigo-50'}`}><Icon size={16} className={danger ? '' : 'text-slate-500'} /><span className="flex-1">{label}</span>{hint && <span className="text-xs text-slate-500">{hint}</span>}</button></React.Fragment>)}</div>
    </div>, document.body);
};
export const menuAt = (event: React.MouseEvent, menu: Omit<MenuState, 'x' | 'y' | 'right' | 'top'>): MenuState => {
    if (event.type === 'contextmenu') { event.preventDefault(); return { ...menu, x: event.clientX, y: event.clientY }; }
    const box = event.currentTarget.getBoundingClientRect();
    return { ...menu, x: box.left, y: box.bottom + 4, right: box.right, top: box.top - 4 };
};

// ---------------------------------------------------------------- pastas na tela
interface Shared { accepts: (key: string) => boolean; onDropIn: (key: string) => void; onDrag: (item: Dragged | null) => void; onOpen: (key: string) => void; onMenu: (event: React.MouseEvent, folder: Folder) => void; count: (key: string) => number }
const HOVER = 'ring-2 ring-indigo-500 bg-indigo-50';
const dragFolder = (folder: Folder, onDrag: Shared['onDrag']) => ({ draggable: true, onDragStart: (event: React.DragEvent) => { event.stopPropagation(); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', folder.name); onDrag({ folder: folder.key }); }, onDragEnd: () => onDrag(null) });

export const FolderCard: React.FC<Shared & { folder: Folder; inside: number }> = ({ folder, inside, accepts, onDropIn, onDrag, onOpen, onMenu, count }) => {
    const drop = useDrop(() => accepts(folder.key), () => onDropIn(folder.key)), total = count(folder.key);
    return <li {...drop.props} {...dragFolder(folder, onDrag)} onContextMenu={event => onMenu(event, folder)} className={`relative rounded-xl border border-slate-200 bg-white transition-shadow hover:shadow-md ${drop.over ? HOVER : ''}`}>
        <div role="button" tabIndex={0} onClick={() => onOpen(folder.key)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(folder.key); } }} className="flex cursor-pointer items-center gap-3 rounded-xl p-3 pr-11">
            <FolderShape color={folder.color} icon={folder.icon} size={48} />
            <span className="min-w-0"><span className="flex items-center gap-1.5"><span className="truncate font-semibold text-slate-900" title={folder.name}>{folder.name}</span>{folder.pinned && <Pin size={12} className="shrink-0 text-indigo-600" aria-label="Fixada" />}{folder.personal && <Lock size={12} className="shrink-0 text-slate-500" aria-label="Pessoal" />}</span>
                <span className="block truncate text-xs text-slate-500">{total} {total === 1 ? 'apresentação' : 'apresentações'}{inside ? ` · ${inside} ${inside === 1 ? 'pasta' : 'pastas'}` : ''}</span></span>
        </div>
        <button type="button" onClick={event => onMenu(event, folder)} aria-haspopup="menu" aria-label={`Opções da pasta ${folder.name}`} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500 hover:bg-slate-100"><MoreVertical size={17} /></button>
    </li>;
};

const Row: React.FC<Shared & { folder: Folder; folders: Folder[]; current: string; depth: number }> = props => {
    const { folder, folders, current, depth, accepts, onDropIn, onDrag, onOpen, onMenu, count } = props;
    const inner = childrenOf(folders, folder.key), [open, setOpen] = useState(true);
    const drop = useDrop(() => accepts(folder.key), () => onDropIn(folder.key));
    return <li>
        <div {...drop.props} {...dragFolder(folder, onDrag)} onContextMenu={event => onMenu(event, folder)} className={`flex items-center rounded-lg ${drop.over ? HOVER : current === folder.key ? 'bg-indigo-50 text-indigo-700' : 'hover:bg-slate-100'}`} style={{ paddingLeft: depth * 14 }}>
            {inner.length ? <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${open ? 'Recolher' : 'Abrir'} ${folder.name}`} className="grid h-8 w-6 shrink-0 place-items-center text-slate-500"><ChevronRight size={14} className={open ? 'rotate-90' : ''} /></button> : <span className="w-6 shrink-0" />}
            <div role="button" tabIndex={0} aria-current={current === folder.key || undefined} onClick={() => onOpen(folder.key)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(folder.key); } }} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1.5 pr-2 text-sm"><FolderShape color={folder.color} icon={folder.icon} size={24} /><span className={`truncate ${current === folder.key ? 'font-semibold' : ''}`} title={folder.name}>{folder.name}</span>{folder.personal && <Lock size={11} className="shrink-0" aria-label="Pessoal" />}<span className="ml-auto pl-1 text-xs text-slate-500">{count(folder.key)}</span></div>
        </div>
        {open && inner.length > 0 && <ul>{inner.map(item => <Row key={item.key} {...props} folder={item} depth={depth + 1} />)}</ul>}
    </li>;
};
export const FolderTree: React.FC<Shared & { folders: Folder[]; current: string }> = props => <ul className="space-y-0.5">{childrenOf(props.folders).map(folder => <Row key={folder.key} {...props} folder={folder} depth={0} />)}</ul>;
