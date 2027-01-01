/** Janela de link: para onde o elemento leva ao ser clicado. */
import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardPaste, ExternalLink, FileText, FolderOpen, Globe, HardDrive, Link2Off, Loader2, Mail, MessageCircle, Phone, Presentation } from 'lucide-react';
import type { LocalTarget } from '../../shared/bridge';
import { framesOf, slideItems, slideName } from '../../engine/components/workspace/Presentations/canvas/geometry';
import { Thumb } from '../../engine/components/workspace/Presentations/canvas/Thumb';
import type { CanvasData, NodeLink } from '../../engine/components/workspace/Presentations/canvas/types';
import { hasLink, Modal, PageList, useCanvasHost } from '../../engine/components/workspace/Presentations/canvas/ui';
import { ask, Switch } from '../ui';
import { cleanEmail, cleanPhone, cleanUrl, isCopy, isLocalNet, openFile } from './links';
import './editor.css';

type Kind = 'url' | 'file' | 'slide' | 'email' | 'phone' | 'page';
const KINDS: [Kind, React.ElementType, string, string][] = [['url', Globe, 'Internet', 'Site ou rede local'], ['file', HardDrive, 'Computador', 'Arquivo ou pasta'], ['slide', Presentation, 'Slide', 'Desta apresentação'], ['email', Mail, 'E-mail', 'Mensagem pronta'], ['phone', Phone, 'Telefone', 'Ligação ou WhatsApp'], ['page', FileText, 'Conteúdo', 'Página do aplicativo']];
const WHATS = 'https://wa.me/';
const read = (link?: NodeLink) => {
    const target = hasLink(link) ? link.target : '', phone = target.startsWith('tel:') || target.startsWith(WHATS), [mail, query] = target.split('?');
    const kind: Kind = !hasLink(link) || link.type === 'none' ? 'url' : link.type === 'url' && phone ? 'phone' : link.type;
    return { kind, url: kind === 'url' ? target : '', email: kind === 'email' ? mail : '', subject: kind === 'email' ? new URLSearchParams(query).get('subject') || '' : '', phone: phone ? `+${target.replace(/\D/g, '')}` : '', whats: !target.startsWith('tel:'), slide: kind === 'slide' ? target : '', page: kind === 'page' && link ? link : null, file: kind === 'file' ? target : '', name: kind === 'file' ? link?.label || '' : '' };
};
const weight = (bytes: number) => (bytes > 1048576 ? `${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('pt-BR')} KB`);

export const LinkDialog: React.FC<{ value?: NodeLink; /** Botão novo: pede também o texto dele. */ text?: string; data: CanvasData; onClose: () => void; onApply: (link: NodeLink | undefined, text?: string) => void }> = ({ value, text, data, onClose, onApply }) => {
    const host = useCanvasHost(), [form, setForm] = useState(() => read(value)), [label, setLabel] = useState(text ?? ''), [file, setFile] = useState<LocalTarget | null>(null), [busy, setBusy] = useState(false), [touched, setTouched] = useState(false);
    const set = (patch: Partial<typeof form>) => setForm(old => ({ ...old, ...patch })), { kind } = form, copy = isCopy(form.file);
    useEffect(() => { if (!form.file || copy || file) return; let alive = true; void ask<LocalTarget | null>('link:check', form.file).then(found => { if (alive && found) setFile(found); }, () => undefined); return () => { alive = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
    const slides = useMemo(() => framesOf(data.nodes).map(frame => ({ frame, items: slideItems(data.nodes, frame) })), [data.nodes]);
    const url = cleanUrl(form.url), email = cleanEmail(form.email), phone = cleanPhone(form.phone);
    const link: NodeLink | null = kind === 'url' ? url && { type: 'url', target: url } : kind === 'email' ? email && { type: 'email', target: email + (form.subject.trim() ? `?subject=${encodeURIComponent(form.subject.trim())}` : '') } : kind === 'phone' ? phone && { type: 'url', target: form.whats ? WHATS + phone : `tel:+${phone}` } : kind === 'slide' ? (form.slide ? { type: 'slide', target: form.slide } : null) : kind === 'page' ? form.page : form.file ? { type: 'file', target: form.file, label: form.name } : null;
    const fail = (e: unknown) => host.toast('error', 'Não foi possível usar este arquivo', (e as Error).message);
    const pick = async (folder: boolean) => { setBusy(true); try { const found = await ask<LocalTarget | null>('link:pick', folder); if (found) { setFile(found); set({ file: found.path, name: found.name }); } } catch (e) { fail(e); } finally { setBusy(false); } };
    const keep = async (on: boolean) => { if (!file) return; if (!on) { set({ file: file.path }); return; } setBusy(true); try { set({ file: await ask<string>('link:keep', file.path) }); } catch (e) { fail(e); } finally { setBusy(false); } };
    const paste = async () => { const now = (await navigator.clipboard.readText().catch(() => '')).trim(); if (cleanEmail(now)) set({ kind: 'email', email: now }); else if (now) set({ url: now }); };
    const test = () => { if (!link) return; if (link.type === 'file') void openFile(link.target, host.toast); else if (link.type === 'page') host.openPage(link.target); else void window.studio.invoke('app:open-external', link.type === 'email' ? `mailto:${link.target}` : link.target); };
    const apply = () => { setTouched(true); if (link && !busy) onApply(link, label.trim() || undefined); };
    const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } };
    const wrong = (bad: boolean, message: string) => touched && bad && <p className="lk-bad" role="alert">{message}</p>;
    const leads = !link ? 'Escolha para onde o clique leva' : link.type === 'file' ? 'O clique abre o arquivo ou a pasta' : link.type === 'slide' ? 'O clique vai direto ao slide' : link.type === 'email' ? 'O clique abre uma mensagem nova' : link.type === 'page' ? 'O clique abre a página em Conteúdos' : kind === 'phone' ? form.whats ? 'O clique abre a conversa no WhatsApp' : 'O clique inicia a ligação' : 'O clique abre o endereço no navegador';
    return <Modal open width={680} className="lk" title={text !== undefined ? 'Botão com link' : hasLink(value) ? 'Editar link' : 'Adicionar link'} onClose={onClose} footer={<>
        {hasLink(value) && <button type="button" className="btn ghost danger" onClick={() => onApply(undefined)}><Link2Off size={16} />Tirar o link</button>}<span className="grow muted small">{leads}</span>
        {link && link.type !== 'slide' && <button type="button" className="btn ghost" onClick={test}><ExternalLink size={16} />Testar</button>}<button type="button" className="btn primary" disabled={busy || (!link && touched)} onClick={apply}>{text !== undefined ? 'Criar botão' : 'Aplicar'}</button></>}>
        {text !== undefined && <label className="lz-field">Texto do botão<input className="input" maxLength={80} value={label} onChange={e => setLabel(e.target.value)} onKeyDown={enter} /></label>}
        <div className="lk-kinds" role="tablist" aria-label="Destino do link">{KINDS.map(([id, Icon, name, hint]) => <button key={id} type="button" role="tab" aria-selected={kind === id} onClick={() => { set({ kind: id }); setTouched(false); }}><Icon size={19} /><b>{name}</b><small>{hint}</small></button>)}</div>
        <div className="lk-body" role="tabpanel" key={kind}>
            {kind === 'url' && <><label className="lz-field">Endereço<span className="lk-row"><input className="input" autoFocus spellCheck={false} placeholder="www.exemplo.com.br" value={form.url} onChange={e => set({ url: e.target.value })} onKeyDown={enter} /><button type="button" className="btn ghost" onClick={() => void paste()}><ClipboardPaste size={16} />Colar</button></span></label>
                {wrong(!url, 'Digite um endereço válido, como www.exemplo.com.br.')}<p className="lz-sub">{url && isLocalNet(url) ? 'Endereço da rede local: abre só em computadores ligados a ela.' : 'Vale para sites e também para sistemas da sua rede, como 192.168.0.10 ou localhost:3000.'}</p></>}
            {kind === 'file' && <>{form.file ? <div className="lk-file">{file?.folder ? <FolderOpen size={24} /> : <FileText size={24} />}<span className="grow"><b className="ellipsis" data-user>{form.name || file?.name}</b>{!copy && <small className="ellipsis" title={form.file} data-user>{form.file}</small>}{file && !file.folder && <small>{weight(file.size)}</small>}</span>{busy && <Loader2 size={18} className="animate-spin" />}</div> : null}
                <div className="lk-row"><button type="button" className="btn ghost grow" disabled={busy} onClick={() => void pick(false)}><FileText size={17} />{form.file ? 'Trocar por outro arquivo' : 'Escolher arquivo'}</button><button type="button" className="btn ghost grow" disabled={busy} onClick={() => void pick(true)}><FolderOpen size={17} />Escolher pasta</button></div>
                {wrong(!form.file, 'Escolha um arquivo ou uma pasta.')}{file && !file.folder && <div className="lk-keep"><span className="grow"><b>Levar uma cópia junto</b><small>O arquivo vai com a apresentação e abre em outro computador</small></span><Switch on={copy} label="Levar uma cópia junto" disabled={busy} onChange={on => void keep(on)} /></div>}
                {form.file && !copy && <p className="lz-sub">Abre neste computador, enquanto continuar no mesmo lugar.</p>}</>}
            {kind === 'slide' && <>{slides.length ? <div className="lk-slides">{slides.map(({ frame, items }, i) => <button key={frame.id} type="button" aria-pressed={form.slide === frame.id} onClick={() => set({ slide: frame.id })}><Thumb nodes={items} edges={data.edges} frame={frame} scope={`lk${i}`} /><span className="ellipsis">{i + 1}. {slideName(frame, i)}</span></button>)}</div> : <p className="lz-sub">Esta apresentação ainda não tem slides.</p>}{wrong(!form.slide, 'Escolha um slide.')}</>}
            {kind === 'email' && <><label className="lz-field">E-mail<input className="input" type="email" autoFocus placeholder="nome@exemplo.com.br" value={form.email} onChange={e => set({ email: e.target.value })} onKeyDown={enter} /></label>{wrong(!email, 'Digite um e-mail válido.')}<label className="lz-field">Assunto (opcional)<input className="input" maxLength={150} value={form.subject} onChange={e => set({ subject: e.target.value })} onKeyDown={enter} /></label></>}
            {kind === 'phone' && <><div className="seg" role="group" aria-label="Como falar"><button type="button" className={form.whats ? 'on' : ''} aria-pressed={form.whats} onClick={() => set({ whats: true })}><MessageCircle size={15} />WhatsApp</button><button type="button" className={form.whats ? '' : 'on'} aria-pressed={!form.whats} onClick={() => set({ whats: false })}><Phone size={15} />Ligação</button></div>
                <label className="lz-field">Número com DDD<input className="input" type="tel" autoFocus placeholder="(31) 99999-0000" value={form.phone} onChange={e => set({ phone: e.target.value })} onKeyDown={enter} /></label>{wrong(!phone, 'Digite o número com DDD. Para outro país, comece com + e o código.')}</>}
            {kind === 'page' && <><PageList selected={form.page?.target} onPick={p => set({ page: { type: 'page', target: p.id, label: p.title } })} />{wrong(!form.page, 'Escolha uma página.')}</>}
        </div>
    </Modal>;
};
