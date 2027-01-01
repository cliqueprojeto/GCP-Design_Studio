/** Peças de tela do Quadro livre: janelas, menus, cores, links e a ligação com o GCP. */
import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, FileText, Globe, Mail, Plus, X } from 'lucide-react';
import type { Project } from '../../../../types';
import type { NodeLink } from './types';
import { t } from './strings';
import { openFile } from '../../../../../app/editor/links';
export { youtubeId } from './media';

export interface PageInfo { id: string; title: string; detail?: string; private?: boolean }
export interface LoadedPage { id: string; title: string; html: string; text: string; ownerId?: string; kind: 'page' | 'board' | 'deck' }
/** O que o quadro precisa do sistema. */
export interface CanvasHost {
    institutionId: string; userId: string; projects: Project[]; people: { id: string; name: string }[];
    pages: () => Promise<PageInfo[]>;
    page: (id: string) => Promise<LoadedPage | null>;
    /** Envia ao Storage e devolve o endereço; avisa e devolve vazio se falhar. */
    upload: (file: File) => Promise<string>;
    toast: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
    openPage: (id: string) => void;
    goSlide?: (id: string) => void;
    /** Conta-gotas: colhe a cor de qualquer ponto da tela. */
    pickColor?: () => Promise<string | null>;
}
const HostContext = createContext<CanvasHost | null>(null);
export const CanvasHostProvider = HostContext.Provider;
export const useCanvasHost = () => { const host = useContext(HostContext); if (!host) throw new Error('Quadro livre sem contexto'); return host; };
/** Página incorporada: lida uma vez por tela. */
export const usePage = (id?: string) => {
    const host = useCanvasHost();
    const [page, setPage] = useState<LoadedPage | null | undefined>(undefined);
    useEffect(() => { if (!id) return; let alive = true; setPage(undefined); host.page(id).then(value => { if (alive) setPage(value); }, () => { if (alive) setPage(null); }); return () => { alive = false; }; }, [id, host]);
    return page;
};

export const pickFile = (accept: string) => new Promise<File | null>(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = accept; input.style.display = 'none';
    input.onchange = () => { resolve(input.files?.[0] || null); input.remove(); };
    input.oncancel = () => { resolve(null); input.remove(); };
    document.body.appendChild(input); input.click();
});

/** Os menus saem do quadro mas continuam com o mesmo estilo; em tela cheia ficam dentro dela. */
const layer = (children: ReactNode) => createPortal(<div className="lz lz-layer">{children}</div>, document.fullscreenElement || document.body);

export function Modal({ open, onClose, title, children, footer, width = 520, className = '' }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: number; className?: string }) {
    const box = useRef<HTMLDivElement>(null), closeRef = useRef(onClose);
    closeRef.current = onClose;
    useEffect(() => {
        if (!open) return;
        const before = document.activeElement as HTMLElement | null;
        if (!box.current?.contains(document.activeElement)) box.current?.focus();
        const key = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !POP_STACK.length) { e.stopPropagation(); closeRef.current(); }
            if (e.key !== 'Tab' || !box.current?.contains(e.target as Node)) return;
            const items = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]),input,textarea,select')].filter(el => el.offsetParent);
            const edge = e.shiftKey ? items[0] : items[items.length - 1];
            if (document.activeElement === edge && !e.defaultPrevented) { e.preventDefault(); (e.shiftKey ? items[items.length - 1] : items[0])?.focus(); }
        };
        window.addEventListener('keydown', key);
        return () => { window.removeEventListener('keydown', key); before?.focus?.(); };
    }, [open]);
    if (!open) return null;
    return layer(
        <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
            <div ref={box} tabIndex={-1} className={'modal ' + className} style={{ width }} role="dialog" aria-modal="true">
                <div className="modal-head"><h3>{title}</h3><button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar"><X size={18} /></button></div>
                <div className="modal-body">{children}</div>
                {footer && <div className="modal-foot">{footer}</div>}
            </div>
        </div>);
}

/** Menus abertos, do mais antigo ao mais recente: Esc fecha o de cima. */
const POP_STACK: object[] = [];
export function Popover({ anchor, at, side, open, onClose, children, className = '' }: { anchor: HTMLElement | null; at?: { x: number; y: number }; /** Abre ao lado do item (submenu). */ side?: boolean; open: boolean; onClose: () => void; children: ReactNode; className?: string }) {
    const ref = useRef<HTMLDivElement>(null), closeRef = useRef(onClose);
    const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
    closeRef.current = onClose;
    useLayoutEffect(() => {
        if (!open || (!anchor && !at) || !ref.current) return;
        const place = () => {
            const el = ref.current;
            if (!el) return;
            const r = anchor?.getBoundingClientRect() || new DOMRect(at!.x, at!.y, 0, -4), w = el.offsetWidth, h = el.offsetHeight;
            const left = side ? (r.right + w + 6 > window.innerWidth ? Math.max(8, r.left - w - 2) : r.right + 2) : Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
            const top = side || !anchor ? Math.max(8, Math.min(side ? r.top - 6 : r.top, window.innerHeight - h - 8)) : r.bottom + 6 + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6;
            setPos(prev => (prev?.top === top && prev.left === left ? prev : { top, left }));
        };
        place();
        const watch = new ResizeObserver(place);
        watch.observe(ref.current);
        return () => watch.disconnect();
    }, [open, anchor, at?.x, at?.y, side]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        if (!open) return;
        const me = {};
        POP_STACK.push(me);
        const down = (e: PointerEvent) => {
            const target = e.target as HTMLElement;
            if (ref.current?.contains(target) || anchor?.contains(target)) return;
            const other = target.closest?.('.popover');
            if (other && POP_STACK.indexOf(me) < POP_STACK.length - 1) return;
            closeRef.current();
        };
        const key = (e: KeyboardEvent) => { if (e.key !== 'Escape' || POP_STACK[POP_STACK.length - 1] !== me) return; e.stopImmediatePropagation(); e.preventDefault(); closeRef.current(); anchor?.focus(); };
        const timer = setTimeout(() => window.addEventListener('pointerdown', down, true), 0);
        window.addEventListener('keydown', key, true);
        return () => { clearTimeout(timer); POP_STACK.splice(POP_STACK.indexOf(me), 1); window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); };
    }, [open, anchor]);
    if (!open) return null;
    return layer(<div ref={ref} className={'popover ' + className} onPointerDown={e => e.stopPropagation()} style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? 'visible' : 'hidden' }}>{children}</div>);
}
/** Botão que abre um menu. */
export function PopButton({ label, className = 'tb', children, content, width }: { label: string; className?: string; children: ReactNode; content: (close: () => void) => ReactNode; width?: number }) {
    const ref = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    return <>
        <button ref={ref} type="button" className={className + (open ? ' on' : '')} title={label} aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>{children}</button>
        <Popover anchor={ref.current} open={open} onClose={() => setOpen(false)}><div style={{ width, maxWidth: 'calc(100vw - 16px)' }}>{content(() => setOpen(false))}</div></Popover>
    </>;
}

export function Select<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (value: T) => void; label?: string }) {
    return <PopButton label={label || 'Opções'} className="tb wide" content={close => <div className="menu">{options.map(o => (
        <button key={o.value} type="button" className={'menu-item' + (o.value === value ? ' active' : '')} onClick={() => { onChange(o.value); close(); }}><span className="grow">{o.label}</span>{o.value === value && <Check size={15} />}</button>
    ))}</div>}><span>{options.find(o => o.value === value)?.label}</span><ChevronDown size={13} /></PopButton>;
}

const COLORS_KEY = 'gcp-canvas-colors';
const savedColors = (): string[] => { try { const list = JSON.parse(localStorage.getItem(COLORS_KEY) || '[]'); return Array.isArray(list) ? list.filter(c => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 12) : []; } catch { return []; } };
export function CustomColors({ value, onPick, small }: { value?: string; onPick: (color: string) => void; small?: boolean }) {
    const [colors, setColors] = useState(savedColors);
    const [draft, setDraft] = useState(/^#[0-9a-f]{6}$/i.test(value || '') ? value! : '#7c3aed');
    const valid = /^#[0-9a-f]{6}$/i.test(draft);
    const apply = (close: () => void) => {
        if (!valid) return;
        const next = [draft, ...colors.filter(c => c !== draft)].slice(0, 12);
        setColors(next); try { localStorage.setItem(COLORS_KEY, JSON.stringify(next)); } catch { /* segue só nesta sessão */ }
        onPick(draft); close();
    };
    return <PopButton label="Outra cor" className={'color-dot color-more' + (small ? ' sm' : '')} width={236} content={close => <div className="color-panel">
        <div className="color-panel-row"><input type="color" aria-label="Escolher cor" className="color-input big" value={valid ? draft : '#7c3aed'} onChange={e => setDraft(e.target.value)} /><input className="input" aria-label="Código da cor" value={draft} maxLength={7} onChange={e => setDraft(e.target.value.trim())} onKeyDown={e => e.key === 'Enter' && apply(close)} /></div>
        {colors.length > 0 && <div className="color-row">{colors.map(c => <button key={c} type="button" aria-label={c} className="color-dot" style={{ background: c }} onClick={() => { onPick(c); close(); }} />)}</div>}
        <button type="button" className="btn primary sm" disabled={!valid} onClick={() => apply(close)}>Aplicar</button>
    </div>}><Plus size={small ? 11 : 13} /></PopButton>;
}

export function TextPrompt({ title, value = '', placeholder, onDone }: { title: string; value?: string; placeholder?: string; onDone: (value: string | null) => void }) {
    const [text, setText] = useState(value);
    return <Modal open onClose={() => onDone(null)} title={title} width={440} footer={<><span className="grow" /><button type="button" className="btn ghost" onClick={() => onDone(null)}>Cancelar</button><button type="button" className="btn primary" onClick={() => onDone(text)}>OK</button></>}>
        <input autoFocus className="input" aria-label={title} value={text} placeholder={placeholder} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && onDone(text)} />
    </Modal>;
}

const linkUrl = (link: NodeLink) => (link.type === 'email' ? 'mailto:' + link.target : /^(https?:|mailto:|tel:)/i.test(link.target) ? link.target : 'https://' + link.target.replace(/^[a-z]+:/i, ''));
export const hasLink = (link?: NodeLink): link is NodeLink => Boolean(link && link.type !== 'none' && link.target);
export const externalUrl = (link?: NodeLink) => (hasLink(link) && !['page', 'slide', 'file'].includes(link.type) ? linkUrl(link) : '');
export const followLink = (host: CanvasHost, link?: NodeLink) => {
    if (!hasLink(link)) return false;
    if (link.type === 'file') void openFile(link.target, host.toast); else if (link.type === 'slide') host.goSlide?.(link.target); else if (link.type === 'page') host.openPage(link.target); else window.open(linkUrl(link), '_blank', 'noopener,noreferrer');
    return true;
};
export function PageList({ onPick, selected }: { onPick: (page: PageInfo) => void; selected?: string }) {
    const host = useCanvasHost();
    const [pages, setPages] = useState<PageInfo[] | null>(null), [q, setQ] = useState(''), [failed, setFailed] = useState(false);
    useEffect(() => { let alive = true; host.pages().then(list => { if (alive) setPages(list); }, () => { if (alive) setFailed(true); }); return () => { alive = false; }; }, [host]);
    const term = q.trim().toLocaleLowerCase('pt-BR'), shown = (pages || []).filter(p => !term || p.title.toLocaleLowerCase('pt-BR').includes(term)).slice(0, 40);
    return <>
        <input className="input" autoFocus placeholder={t('common.search')} aria-label="Buscar página" value={q} onChange={e => setQ(e.target.value)} />
        <div className="link-pages">{shown.map(p => <button key={p.id} type="button" className={'menu-item' + (selected === p.id ? ' active' : '')} onClick={() => onPick(p)}><FileText size={15} /><span className="grow ellipsis">{p.title}</span>{p.private && <small className="muted">Privada</small>}</button>)}
            {!shown.length && <p className="muted small pad">{failed ? 'Não foi possível carregar as páginas.' : pages ? 'Nenhuma página encontrada.' : 'Carregando…'}</p>}</div>
    </>;
}
export function LinkPicker({ value, onChange }: { value: NodeLink; onChange: (link: NodeLink) => void }) {
    const [draft, setDraft] = useState(value);
    const types: [NodeLink['type'], React.ElementType][] = [['page', FileText], ['url', Globe], ['email', Mail], ['none', X]];
    return <div className="link-picker">
        <div className="seg sm">{types.map(([type, Icon]) => <button key={type} type="button" className={draft.type === type ? 'on' : ''} onClick={() => { const next = { type, target: type === draft.type ? draft.target : '' }; setDraft(next); if (type === 'none') onChange(next); }}><Icon size={12} /> {t(`comp.link.${type}`)}</button>)}</div>
        {draft.type === 'page' && <PageList selected={draft.target} onPick={p => { const next: NodeLink = { type: 'page', target: p.id, label: p.title }; setDraft(next); onChange(next); }} />}
        {(draft.type === 'url' || draft.type === 'email') && <input className="input" aria-label="Endereço" autoFocus placeholder={draft.type === 'url' ? 'https://…' : 'nome@email.com'} value={draft.target} onChange={e => { const next = { ...draft, target: e.target.value.trim() }; setDraft(next); onChange(next); }} />}
    </div>;
}

/** Capa do vídeo que vira o player oficial ao tocar. */
export function YouTubePlayer({ id, active = true }: { id: string; active?: boolean }) {
    const [playing, setPlaying] = useState(false);
    useEffect(() => { if (!active) setPlaying(false); }, [active]);
    if (playing) return <div className="yt-player playing cv-yt" onPointerDown={e => e.stopPropagation()}><iframe src={`https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1&autoplay=1&origin=${encodeURIComponent(location.origin)}`} title="Vídeo do YouTube" referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen /></div>;
    return <div className="yt-player cv-yt"><img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" draggable={false} /><div className="yt-shade" />
        <button type="button" className="yt-play" aria-label="Tocar vídeo" onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); setPlaying(true); }}><svg viewBox="0 0 68 48" width="68" height="48"><path d="M66.5 7.7c-.8-2.9-3-5.2-5.9-6C55.3.2 34 .2 34 .2S12.7.2 7.4 1.7c-2.9.8-5.1 3.1-5.9 6C0 13 0 24 0 24s0 11 1.5 16.3c.8 2.9 3 5.2 5.9 6C12.7 47.8 34 47.8 34 47.8s21.3 0 26.6-1.5c2.9-.8 5.1-3.1 5.9-6C68 35 68 24 68 24s0-11-1.5-16.3z" fill="#f00" /><path d="M45 24 27 14v20z" fill="#fff" /></svg></button></div>;
}
