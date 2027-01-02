/** Assistente: cria slides, reescreve, reorganiza e ajusta o visual. As mudanças são mostradas antes de valer. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlignLeft, ArrowUp, Check, FileText, Images, Lightbulb, Loader2, NotebookPen, PaintBucket, Palette, Presentation, RefreshCw, Rows3, Shapes, SpellCheck, Undo2, X, Mic, Music, PartyPopper } from 'lucide-react';
import { DEFAULT_AI_MODEL } from '../../../../services/aiSettingsService';
import { invokeInstitutionGemini } from '../../../../services/institutionGeminiService';
import type { DeckDoc } from '../deckStore';
import { workspacePrompt } from '../../../../services/workspaceAgentService';
import { AiMark } from './AiMark';
import { applyPlan, describe, opLabel, parsePlan, FORMAT, type Aliases, type AiOp } from './aiOps';
import { QuotaBar, quotaFromError, useQuota } from './AiQuota';
import { bundle, prepareText, rasterize } from './draw';
import { framesOf, slideItems } from './geometry';
import { usedFont } from './fonts';
import { findIcons } from './icons';
import { canvasFile, imageCanvas, improve, removeBackground } from './images';
import { styleFrom } from './look';
import { styleOf } from './palette';
import { SoundMaker } from './SoundMaker';
import type { SoundKind } from './soundAi';
import { useEditor } from './Panels';
import { brandStyle, canvasOf, type BrandKit } from './store';
import { slideMarkup } from './Thumb';
import type { CanvasData, CanvasNode, DeckStyle } from './types';
import { PageList, PopButton, useCanvasHost } from './ui';

type Scope = 'selection' | 'slide' | 'deck';
const IDEAS: [React.ElementType, string, string, Scope][] = [
    [Palette, 'Melhorar o visual deste slide', 'Melhore o desenho deste slide: hierarquia, alinhamento, espaços, contraste e cores. Mantenha as informações.', 'slide'],
    [Lightbulb, 'Sugerir conteúdo para este slide', 'Sugira conteúdo para este slide: complete o que falta com textos prontos, dados a informar e um elemento visual que ajude a explicar. Mantenha o que já está bom.', 'slide'],
    [Shapes, 'Criar uma ilustração para o tema', 'Crie uma ilustração que represente o tema deste slide, nas cores da apresentação. Se já houver uma ilustração, troque por ela; se não houver, coloque em um espaço livre.', 'slide'],
    [PaintBucket, 'Experimentar outras cores', 'Troque as cores deste slide por uma combinação nova, com contraste e hierarquia. Recolora também as ilustrações, formas, ícones e gráficos.', 'slide'],
    [AlignLeft, 'Deixar os textos mais curtos', 'Reescreva os textos para ficarem mais curtos e diretos, sem perder informação importante.', 'slide'],
    [SpellCheck, 'Revisar o português', 'Corrija ortografia, acentuação, gramática e pontuação. Só mude o que estiver errado.', 'deck'],
    [NotebookPen, 'Escrever as notas do orador', 'Escreva as notas do orador de cada slide, em tom de fala, com 40 a 80 palavras.', 'deck'],
    [Rows3, 'Sugerir uma ordem melhor', 'Avalie a sequência e proponha uma ordem que conte melhor a história. Sugira slides que faltam e os que sobram.', 'deck'],
    [Presentation, 'Animar a apresentação', 'Escolha animações de entrada discretas e coerentes para cada slide.', 'deck'],
];
const iconMarkup = async (words: string[]) => { const { renderToStaticMarkup } = await import('react-dom/server'), out = new Map<string, string>(); words.forEach(word => { const item = findIcons(word)[0] || word.split(/\s+/).map(w => findIcons(w)[0]).find(Boolean); if (item) out.set(word, renderToStaticMarkup(<item.Icon />).replace(/^<svg[^>]*>|<\/svg>$/g, '')); }); return out; };

/** Busca a lista quando o menu abre. */
const OnOpen: React.FC<{ run: () => void }> = ({ run }) => { useEffect(run, []); return null; }; // eslint-disable-line react-hooks/exhaustive-deps

/** O que aparece na página enquanto a pessoa decide. */
export interface AiPreview { data: CanvasData; changes: number; busy: boolean; apply: () => void; discard: () => void }
interface Item { op: AiOp; label: string; on: boolean }

export const AiPanel: React.FC<{ sel: Set<string>; brand?: BrandKit; title: string; onPreview: (preview: AiPreview | null) => void; /** Abre já na criação de sons. */ start?: SoundKind }> = ({ sel, brand, title, onPreview, start }) => {
    const ed = useEditor(), host = useCanvasHost(), alive = useRef(true), run = useRef(0);
    const [mode, setMode] = useState<'edit' | 'create' | 'sound'>(start ? 'sound' : 'edit'), [sound, setSound] = useState<SoundKind>(start || 'music'), [ask, setAsk] = useState(''), [scope, setScope] = useState<Scope>(sel.size ? 'selection' : 'slide'), [count, setCount] = useState(8), [useBrand, setUseBrand] = useState(Boolean(brand)), [reference, setReference] = useState<{ name: string; style: DeckStyle } | null>(null), [decks, setDecks] = useState<DeckDoc[] | null>(null), [source, setSource] = useState<{ title: string; text: string } | null>(null);
    const [busy, setBusy] = useState(''), [error, setError] = useState(''), [plan, setPlan] = useState<{ summary: string; items: Item[]; aliases: Aliases; icons: Map<string, string>; creating: boolean; look?: DeckStyle } | null>(null), [undo, setUndo] = useState<CanvasData | null>(null), [next, setNext] = useState<string[]>([]), last = useRef<{ request: string; where: Scope } | null>(null);
    const { quota, setQuota } = useQuota(host.institutionId), out = Boolean(quota?.blocked);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    useEffect(() => { setScope(prev => (sel.size ? 'selection' : prev === 'selection' ? 'slide' : prev)); }, [sel.size > 0]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { if (start) { setMode('sound'); setSound(start); setPlan(null); } }, [start]);
    const frames = framesOf(ed.data.nodes), look = reference?.style || (useBrand && brand ? brandStyle(brand) : styleOf(ed.data));

    const send = async (request: string, where: Scope = scope) => {
        const text = request.trim(); if (!text || busy || out) return;
        last.current = { request: text, where };
        const turn = ++run.current; setBusy('Pensando…'); setError(''); setPlan(null); setNext([]);
        try {
            const creating = mode === 'create', shown = where === 'deck' || creating ? frames.slice(0, 60) : ed.frame ? [ed.frame] : [], { text: content, aliases } = describe(ed.data, creating ? [] : shown, sel, where !== 'deck'), parts: Record<string, unknown>[] = [];
            const colors = [look.accent, look.accent2, look.ink, look.bg].join(', '), voice = useBrand && brand ? `\nMarca "${brand.name}". Cores: ${[...new Set([...brand.colors, look.accent])].join(', ')}. Fontes: ${brand.head} e ${brand.body}.${brand.voice ? ` Voz: ${brand.voice}.` : ''}${brand.words?.use ? ` Palavras para usar: ${brand.words.use}.` : ''}${brand.words?.avoid ? ` Palavras para evitar: ${brand.words.avoid}.` : ''}${brand.rules ? ` Diretrizes: ${brand.rules}` : ''}` : '';
            parts.push({ text: `Apresentação: "${title}", com ${frames.length} slides. Cores em uso: ${colors}. Fontes: ${look.head} (títulos) e ${look.body} (textos).${voice}${reference ? `\nSiga o estilo da apresentação de referência "${reference.name}".` : ''}\n${creating ? `Tarefa: crie ${count} slides novos com a operação "slide" (depois: ${frames.length}), com começo, desenvolvimento e fechamento. Varie os leiautes e escreva as notas do orador. Não use outras operações.` : where === 'selection' ? 'Tarefa: mexa só nos elementos marcados como "selecionado".' : where === 'slide' ? 'Tarefa: mexa só no slide mostrado.' : 'Tarefa: considere a apresentação inteira.'}\n\nPedido: ${text}${source ? `\n\nMaterial de apoio, "${source.title}":\n"""${source.text.slice(0, 40000)}"""` : ''}${content ? `\n\nConteúdo atual:\n${content}` : ''}` });
            // A imagem do slide ajuda a avaliar o desenho, não só os textos.
            if (!creating && where !== 'deck' && ed.frame) { const f = ed.frame, pack = await bundle([f, ...slideItems(ed.data.nodes, f)]), size = { w: 960, h: (960 * f.h) / f.w }, canvas = await rasterize(slideMarkup(ed.data.nodes, ed.data.edges, f, pack.ctx, pack.css, size), size.w, size.h); parts.push({ inlineData: { mimeType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.75).split(',')[1] } }); }
            const answer = await invokeInstitutionGemini({ institutionId: host.institutionId, model: DEFAULT_AI_MODEL, systemInstruction: await workspacePrompt('workspace_deck_ai', FORMAT), contents: [{ role: 'user', parts }], generationConfig: { temperature: creating ? 0.7 : 0.4, responseMimeType: 'application/json', maxOutputTokens: 32768 } });
            if (alive.current && answer.usage) setQuota(answer.usage);
            if (!alive.current || run.current !== turn) return;
            const { summary, ops, next: ideas } = parsePlan(answer.text || ''), items = ops.map(op => ({ op, label: opLabel(op, ed.data, aliases), on: true })).filter((item): item is Item => Boolean(item.label));
            setNext(ideas);
            if (!items.length) { setError(summary || 'A IA não sugeriu mudanças. Tente explicar de outro jeito.'); return; }
            setBusy('Montando a prévia…');
            const words = [...new Set(items.filter(({ op }) => op.op === 'icone' || (op.op === 'adicionar' && op.tipo === 'icone')).map(({ op }) => String(op.icone)))], icons = words.length ? await iconMarkup(words) : new Map<string, string>();
            await preparePhotos(items, aliases);
            const restyled = creating && (!frames.length || Boolean(reference) || Boolean(useBrand && brand)), sample = (font: string): CanvasNode => ({ id: '', kind: 'text', x: 0, y: 0, w: 1, h: 1, color: '#000000', font });
            await prepareText([look.head, look.body, ...items.flatMap(({ op }) => [op.fonte, op.fonte_titulo, op.fonte_texto]).filter((v): v is string => typeof v === 'string').slice(0, 12).map(usedFont)].map(sample)).catch(cause => console.warn('[Apresentações] fontes da prévia', cause));
            if (!alive.current || run.current !== turn) return;
            const ready = items.filter(item => item.op.op !== 'imagem' || item.op.patch);
            if (!ready.length) { setError('Não foi possível preparar essa mudança. Tente explicar de outro jeito.'); return; }
            setPlan({ summary, items: ready, aliases, icons, creating, look: restyled ? look : undefined });
        } catch (cause) { console.error('[Apresentações] IA', cause); const spent = quotaFromError(cause); if (spent && alive.current) { setQuota(spent); host.toast('warning', 'Os pedidos de IA de hoje acabaram', `A cota da instituição renova em ${spent.resetInHuman}.`); } else if (alive.current && run.current === turn) setError(cause instanceof SyntaxError ? 'A resposta veio incompleta. Peça menos coisas de cada vez.' : (cause as Error).message?.replace(/^FirebaseError:\s*/, '') || 'Não foi possível usar a IA agora.'); }
        finally { if (alive.current && run.current === turn) setBusy(''); }
    };
    /** Ajustes de foto precisam do arquivo: são calculados antes, para aparecerem na prévia. */
    const preparePhotos = async (items: Item[], aliases: Aliases) => {
        for (const { op } of items.filter(item => item.op.op === 'imagem')) {
            const node = ed.data.nodes.find(n => n.id === aliases.get(String(op.id))); if (!node?.src) continue;
            try {
                if (op.acao === 'preto_e_branco') { op.patch = { img: { ...node.img, gray: 1 } }; continue; }
                const canvas = await imageCanvas(node.src);
                if (op.acao === 'melhorar') op.patch = { img: { ...node.img, ...improve(canvas) } };
                else if (await removeBackground(canvas) === 'none') host.toast('info', 'O fundo de uma imagem não pôde ser separado');
                else { op.file = await canvasFile(canvas, 'sem-fundo.png'); op.patch = { src: canvas.toDataURL('image/png'), original: node.original || node.src }; }
            } catch (cause) { console.error('[Apresentações] imagem da prévia', cause); }
        }
    };
    const apply = (data: CanvasData, ops: AiOp[]) => applyPlan(plan!.look ? { ...data, style: plan!.look } : data, ops, plan!.aliases, plan!.icons);
    const accept = async () => {
        if (!plan || busy) return;
        const ops = plan.items.filter(item => item.on).map(item => item.op); if (!ops.length) return; setBusy('Aplicando…');
        try {
            // A imagem recortada só vai para o armazenamento quando a pessoa aceita.
            for (const op of ops.filter(item => item.file)) { const src = await host.upload(op.file); if (src) op.patch = { ...op.patch, src }; else op.patch = undefined; }
            const before = ed.data; ed.change(data => apply(data, ops)); setUndo(before); setPlan(null); setAsk('');
        } catch (cause) { console.error('[Apresentações] aplicar', cause); setError('As mudanças não puderam ser aplicadas. Tente de novo.'); } finally { if (alive.current) setBusy(''); }
    };
    const on = plan?.items.filter(item => item.on).length || 0;
    const preview = useMemo(() => { if (!plan || !on) return null; try { return apply(ed.data, plan.items.filter(item => item.on).map(item => item.op)); } catch (cause) { console.error('[Apresentações] prévia', cause); return null; } }, [plan, on, ed.data]); // eslint-disable-line react-hooks/exhaustive-deps
    const acts = useRef({ accept, discard: () => setPlan(null) }); acts.current = { accept, discard: () => setPlan(null) };
    useEffect(() => { onPreview(preview ? { data: preview, changes: on, busy: Boolean(busy), apply: () => void acts.current.accept(), discard: () => acts.current.discard() } : null); }, [preview, on, busy]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => () => onPreview(null), []); // eslint-disable-line react-hooks/exhaustive-deps
    if (host.aiSetup) return <>{host.aiSetup}</>;
    return <>
        {!plan && !busy && <div className="lz-aihello"><AiMark size={40} /><p>{mode === 'sound' ? 'Que som você quer criar?' : mode === 'create' ? 'Sobre o que são os slides novos?' : 'O que você quer fazer nesta apresentação?'}</p></div>}
        {!plan && !busy && mode === 'edit' && <div className="lz-ideas">{IDEAS.map(([Icon, label, prompt, where]) => <button key={label} type="button" disabled={out} onClick={() => { setScope(where); void send(prompt, where); }}><Icon size={16} />{label}</button>)}{([['music', Music, 'Criar uma música'], ['effect', PartyPopper, 'Criar um efeito sonoro'], ['voice', Mic, 'Narrar um texto']] as const).map(([id, Icon, label]) => <button key={id} type="button" onClick={() => { setSound(id); setMode('sound'); }}><Icon size={16} />{label}</button>)}</div>}
        {busy && <p className="row muted" role="status"><Loader2 size={15} className="animate-spin" />{busy}{busy === 'Pensando…' && <button type="button" className="btn ghost xs" onClick={() => { run.current++; setBusy(''); }}>Cancelar</button>}</p>}
        {error && <p role="alert" className="lz-error">{error}</p>}
        {plan && <div className="lz-plan"><b>{plan.summary || 'Mudanças sugeridas'}</b><small className="muted">Já está na página como prévia. Nada muda até você aplicar.</small><div className="row"><button type="button" className="btn ghost xs" onClick={() => setPlan({ ...plan, items: plan.items.map(item => ({ ...item, on: on < plan.items.length })) })}>{on < plan.items.length ? 'Marcar todas' : 'Desmarcar todas'}</button></div>
            {plan.items.map((item, i) => <label key={i}><input type="checkbox" checked={item.on} onChange={() => setPlan({ ...plan, items: plan.items.map((x, k) => (k === i ? { ...x, on: !x.on } : x)) })} /><span>{item.label}</span></label>)}
            <div className="row lz-planacts"><button type="button" className="btn ghost sm" onClick={() => setPlan(null)}>Descartar</button><button type="button" className="btn ghost sm" disabled={Boolean(busy) || out} title="Pedir outra versão (usa mais um pedido)" aria-label="Pedir outra versão" onClick={() => last.current && void send(last.current.request, last.current.where)}><RefreshCw size={15} />Outra versão</button><span className="grow" /><button type="button" className="btn primary sm" disabled={!on || Boolean(busy)} onClick={() => void accept()}><Check size={15} />Aplicar {on}</button></div></div>}
        {undo && !plan && <button type="button" className="btn ghost sm" onClick={() => { const back = undo; ed.change(() => back); setUndo(null); }}><Undo2 size={15} />Voltar ao que era antes da IA</button>}
        {next.length > 0 && !busy && !plan && <div className="lz-next"><span className="field-label">Continuar com</span>{next.map(text => <button key={text} type="button" disabled={out} onClick={() => { setMode('edit'); setAsk(text); }}>{text}</button>)}</div>}
        <div className={`lz-composer${mode === 'sound' ? ' sound' : ''}`}>
            <div className="seg sm" role="group" aria-label="O que fazer"><button type="button" className={mode === 'edit' ? 'on' : ''} onClick={() => { setMode('edit'); setPlan(null); }}>Editar</button><button type="button" className={mode === 'create' ? 'on' : ''} onClick={() => { setMode('create'); setPlan(null); }}>Criar slides</button><button type="button" className={mode === 'sound' ? 'on' : ''} onClick={() => { setMode('sound'); setPlan(null); }}>Criar som</button></div>
            {mode === 'sound' ? <SoundMaker sel={sel} kind={sound} title={title} pick /> : <>
            <textarea className="input lz-ask" aria-label="Pedido para a IA" placeholder={mode === 'create' ? 'Sobre o que são os slides? Para quem? O que não pode faltar?' : 'O que você quer mudar ou criar? Ex.: troque as bandeirinhas por fogos de artifício'} value={ask} maxLength={8000} onChange={e => setAsk(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(ask); } }} />
            <div className="row">{mode === 'edit' ? <select className="input grow" aria-label="Onde mexer" value={scope} onChange={e => setScope(e.target.value as Scope)}>{sel.size > 0 && <option value="selection">Só na seleção</option>}<option value="slide">Neste slide</option><option value="deck">Na apresentação inteira</option></select> : <label className="lz-num grow">Quantidade de slides<input className="input" type="number" min={1} max={20} value={count} onChange={e => setCount(Math.min(20, Math.max(1, Number(e.target.value) || 1)))} /></label>}<button type="button" className="btn primary" disabled={!ask.trim() || Boolean(busy) || out} onClick={() => void send(ask)}><ArrowUp size={16} />{mode === 'create' ? 'Criar' : 'Pedir'}</button></div>
            <div className="lz-chips">
                {brand && <button type="button" className={useBrand ? 'on' : ''} aria-pressed={useBrand} onClick={() => setUseBrand(!useBrand)}>{useBrand && <Check size={12} />} Marca {brand.name}</button>}
                <PopButton label="Seguir o estilo de outra apresentação" className="" width={280} content={close => <div className="menu lz-list">{!decks && <OnOpen run={() => void ed.decks().then(setDecks, () => setDecks([]))} />}{reference && <button type="button" className="menu-item" onClick={() => { setReference(null); close(); }}><X size={15} />Não usar referência</button>}{(decks || []).map(deck => <button key={deck.id} type="button" className="menu-item" onClick={() => { setReference({ name: deck.title, style: styleFrom(canvasOf(deck), ed.style, deck.title) }); close(); }}><Presentation size={15} /><span className="grow ellipsis">{deck.title}</span></button>)}{!decks ? <p className="pad muted small">Carregando…</p> : !decks.length && <p className="pad muted small">Nenhuma outra apresentação.</p>}</div>}><Images size={12} /> {reference ? reference.name.slice(0, 22) : 'Estilo de referência'}</PopButton>
                <PopButton label="Usar o texto de uma página" className="" width={300} content={close => <div className="pad stack">{source && <button type="button" className="btn ghost sm" onClick={() => { setSource(null); close(); }}>Tirar {source.title}</button>}<PageList onPick={p => { close(); void host.page(p.id).then(page => { if (page) setSource({ title: page.title, text: page.text }); else host.toast('info', 'Página indisponível para você'); }); }} /></div>}><FileText size={12} /> {source ? source.title.slice(0, 22) : 'Página de apoio'}</PopButton>
            </div>
            <QuotaBar quota={quota} />
            <p className="lz-sub">Confira os dados antes de apresentar.</p></>}
        </div>
    </>;
};
