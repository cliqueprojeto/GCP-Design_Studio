/** Janela de link: para onde o elemento leva ao ser clicado. */
import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardPaste, ExternalLink, FileText, FileUp, Globe, Link2Off, Loader2, Mail, MessageCircle, Phone, Presentation, UploadCloud } from 'lucide-react';
import { framesOf, slideItems, slideName } from './geometry';
import { cleanEmail, cleanPhone, cleanUrl, deckHref, deckIdOf, isLocalNet, isProgram } from './links';
import { useEditor } from './Panels';
import { Thumb } from './Thumb';
import type { CanvasData, NodeLink } from './types';
import { followLink, hasLink, Modal, PageList, pickFile, useCanvasHost, type PageInfo } from './ui';

type Kind = 'url' | 'file' | 'slide' | 'email' | 'phone' | 'page';
const KINDS: [Kind, React.ElementType, string, string][] = [['url', Globe, 'Internet', 'Site ou rede local'], ['file', FileUp, 'Arquivo', 'Enviado para o GCP'], ['slide', Presentation, 'Slide', 'Desta apresentação'], ['email', Mail, 'E-mail', 'Mensagem pronta'], ['phone', Phone, 'Telefone', 'Ligação ou WhatsApp'], ['page', FileText, 'Conteúdo', 'Página do GCP']];
const WHATS = 'https://wa.me/';
const read = (link?: NodeLink) => {
    const target = hasLink(link) ? link.target : '', phone = target.startsWith('tel:') || target.startsWith(WHATS), deck = Boolean(deckIdOf(target)), [mail, query] = target.split('?');
    const kind: Kind = !hasLink(link) || link.type === 'none' ? 'url' : link.type === 'url' ? (phone ? 'phone' : deck ? 'page' : 'url') : link.type;
    return { kind, url: kind === 'url' ? target : '', email: kind === 'email' ? mail : '', subject: kind === 'email' ? new URLSearchParams(query).get('subject') || '' : '', phone: phone ? `+${target.replace(/\D/g, '')}` : '', whats: !target.startsWith('tel:'), slide: kind === 'slide' ? target : '', page: kind === 'page' && link ? link : null, decks: deck, file: kind === 'file' ? target : '', name: kind === 'file' ? link?.label || '' : '' };
};

export const LinkDialog: React.FC<{ value?: NodeLink; /** Botão novo: pede também o texto dele. */ text?: string; data: CanvasData; onClose: () => void; onApply: (link: NodeLink | undefined, text?: string) => void }> = ({ value, text, data, onClose, onApply }) => {
    const host = useCanvasHost(), ed = useEditor(), [form, setForm] = useState(() => read(value)), [label, setLabel] = useState(text ?? ''), [busy, setBusy] = useState(false), [touched, setTouched] = useState(false), [secret, setSecret] = useState(false);
    const set = (patch: Partial<typeof form>) => setForm(old => ({ ...old, ...patch })), { kind } = form, alive = React.useRef(true);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    const slides = useMemo(() => framesOf(data.nodes).map(frame => ({ frame, items: slideItems(data.nodes, frame) })), [data.nodes]);
    // A lista de apresentações só é lida quando a pessoa escolhe essa aba.
    const decks = useMemo(() => async (): Promise<PageInfo[]> => (await ed.decks()).map(d => ({ id: d.id, title: d.title || 'Sem título', private: Boolean(d.ownerId) })), []); // eslint-disable-line react-hooks/exhaustive-deps
    const url = cleanUrl(form.url), email = cleanEmail(form.email), phone = cleanPhone(form.phone), slide = slides.some(s => s.frame.id === form.slide) ? form.slide : '';
    const link: NodeLink | null = kind === 'url' ? url && { type: 'url', target: url } : kind === 'email' ? email && { type: 'email', target: email + (form.subject.trim() ? `?subject=${encodeURIComponent(form.subject.trim())}` : '') } : kind === 'phone' ? phone && { type: 'url', target: form.whats ? WHATS + phone : `tel:+${phone}` } : kind === 'slide' ? (slide ? { type: 'slide', target: slide } : null) : kind === 'page' ? form.page : form.file ? { type: 'file', target: form.file, label: form.name } : null;
    const pick = async () => {
        const file = await pickFile(''); if (!file || !alive.current) return;
        if (isProgram(file.name)) { host.toast('warning', 'Este tipo de arquivo não pode ser usado', 'Programas e páginas HTML não entram em links. Use documentos, planilhas, imagens, áudio, vídeo ou ZIP.'); return; }
        setBusy(true); const target = await host.upload(file); if (!alive.current) return;
        setBusy(false); if (target) set({ file: target, name: file.name });
    };
    const paste = async () => { const now = (await navigator.clipboard.readText().catch(() => '')).trim(); if (cleanEmail(now)) set({ kind: 'email', email: now }); else if (now) set({ url: now }); else host.toast('info', 'Nada para colar', 'Copie um endereço ou use Ctrl+V no campo.'); };
    const apply = () => { setTouched(true); if (link && !busy) onApply(link, label.trim() || undefined); };
    const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } };
    const wrong = (bad: boolean, message: string) => touched && bad && <p className="lk-bad" role="alert">{message}</p>;
    const leads = !link ? 'Escolha para onde o clique leva' : link.type === 'file' ? 'O clique abre o arquivo em outra aba' : link.type === 'slide' ? 'O clique vai direto ao slide' : link.type === 'email' ? 'O clique abre uma mensagem nova' : kind === 'page' ? `O clique abre a ${form.decks ? 'apresentação' : 'página'} no GCP` : kind === 'phone' ? form.whats ? 'O clique abre a conversa no WhatsApp' : 'O clique inicia a ligação' : 'O clique abre o endereço em outra aba';
    return <Modal open width={680} className="lk" title={text !== undefined ? 'Botão com link' : hasLink(value) ? 'Editar link' : 'Adicionar link'} onClose={onClose} footer={<>
        {hasLink(value) && <button type="button" className="btn ghost danger" onClick={() => onApply(undefined)}><Link2Off size={16} />Tirar o link</button>}<span className="grow muted small">{leads}</span>
        {link && link.type !== 'slide' && <button type="button" className="btn ghost" onClick={() => followLink(host, link)}><ExternalLink size={16} />Testar</button>}<button type="button" className="btn primary" disabled={busy || (!link && touched)} onClick={apply}>{text !== undefined ? 'Criar botão' : 'Aplicar'}</button></>}>
        {text !== undefined && <label className="lz-field">Texto do botão<input className="input" maxLength={80} value={label} onChange={e => setLabel(e.target.value)} onKeyDown={enter} /></label>}
        <div className="lk-kinds" role="tablist" aria-label="Destino do link">{KINDS.map(([id, Icon, name, hint]) => <button key={id} type="button" role="tab" aria-selected={kind === id} onClick={() => { set({ kind: id }); setTouched(false); }}><Icon size={19} /><b>{name}</b><small>{hint}</small></button>)}</div>
        <div className="lk-body" role="tabpanel" key={kind}>
            {kind === 'url' && <><label className="lz-field">Endereço<span className="lk-row"><input className="input" autoFocus spellCheck={false} placeholder="www.exemplo.com.br" value={form.url} onChange={e => set({ url: e.target.value })} onKeyDown={enter} /><button type="button" className="btn ghost" onClick={() => void paste()}><ClipboardPaste size={16} />Colar</button></span></label>
                {wrong(!url, 'Digite um endereço válido, como www.exemplo.com.br.')}<p className="lz-sub">{url && isLocalNet(url) ? 'Endereço da rede local: abre só em computadores ligados a ela.' : 'Vale para sites e também para sistemas da sua rede, como 192.168.0.10 ou localhost:3000.'}</p></>}
            {kind === 'file' && <>{form.file && <div className="lk-file"><FileText size={24} /><span className="grow"><b className="ellipsis" title={form.name}>{form.name || 'Arquivo enviado'}</b><small>Guardado no GCP</small></span></div>}
                <div className="lk-row"><button type="button" className="btn ghost grow" disabled={busy} onClick={() => void pick()}>{busy ? <Loader2 size={17} className="animate-spin" /> : <UploadCloud size={17} />}{busy ? 'Enviando o arquivo…' : form.file ? 'Trocar por outro arquivo' : 'Escolher arquivo no computador'}</button></div>
                {wrong(!form.file && !busy, 'Escolha um arquivo.')}<p className="lz-sub">O arquivo, de até 100 MB, vai para o GCP e abre em qualquer computador. Quem receber a apresentação, o PDF ou o PowerPoint também consegue abrir.</p></>}
            {kind === 'slide' && <>{slides.length ? <div className="lk-slides">{slides.map(({ frame, items }, i) => <button key={frame.id} type="button" aria-pressed={slide === frame.id} onClick={() => set({ slide: frame.id })}><Thumb nodes={items} edges={data.edges} frame={frame} scope={`lk${i}`} /><span className="ellipsis">{i + 1}. {slideName(frame, i)}</span></button>)}</div> : <p className="lz-sub">Esta apresentação ainda não tem slides.</p>}{wrong(!slide, 'Escolha um slide.')}</>}
            {kind === 'email' && <><label className="lz-field">E-mail<input className="input" type="email" autoFocus placeholder="nome@exemplo.com.br" value={form.email} onChange={e => set({ email: e.target.value })} onKeyDown={enter} /></label>{wrong(!email, 'Digite um e-mail válido.')}<label className="lz-field">Assunto (opcional)<input className="input" maxLength={150} value={form.subject} onChange={e => set({ subject: e.target.value })} onKeyDown={enter} /></label></>}
            {kind === 'phone' && <><div className="seg" role="group" aria-label="Como falar"><button type="button" className={form.whats ? 'on' : ''} aria-pressed={form.whats} onClick={() => set({ whats: true })}><MessageCircle size={15} />WhatsApp</button><button type="button" className={form.whats ? '' : 'on'} aria-pressed={!form.whats} onClick={() => set({ whats: false })}><Phone size={15} />Ligação</button></div>
                <label className="lz-field">Número com DDD<input className="input" type="tel" autoFocus placeholder="(31) 99999-0000" value={form.phone} onChange={e => set({ phone: e.target.value })} onKeyDown={enter} /></label>{wrong(!phone, 'Digite o número com DDD. Para outro país, comece com + e o código.')}</>}
            {kind === 'page' && <><div className="seg" role="group" aria-label="Tipo de conteúdo"><button type="button" className={form.decks ? '' : 'on'} aria-pressed={!form.decks} onClick={() => { if (form.decks) { set({ decks: false, page: null }); setSecret(false); } }}><FileText size={15} />Páginas</button><button type="button" className={form.decks ? 'on' : ''} aria-pressed={form.decks} onClick={() => { if (!form.decks) { set({ decks: true, page: null }); setSecret(false); } }}><Presentation size={15} />Apresentações</button></div>
                <PageList key={form.decks ? 'decks' : 'pages'} load={form.decks ? decks : undefined} what={form.decks ? 'apresentação' : 'página'} selected={form.page ? (form.decks ? deckIdOf(form.page.target) : form.page.target) : undefined} onPick={p => { setSecret(Boolean(p.private)); set({ page: form.decks ? { type: 'url', target: deckHref(p.id), label: p.title } : { type: 'page', target: p.id, label: p.title } }); }} />
                {wrong(!form.page, form.decks ? 'Escolha uma apresentação.' : 'Escolha uma página.')}<p className="lz-sub">{secret ? 'Conteúdo privado: só você consegue abrir este link.' : 'Abre para quem entra no GCP e tem acesso ao conteúdo.'}</p></>}
        </div>
    </Modal>;
};
