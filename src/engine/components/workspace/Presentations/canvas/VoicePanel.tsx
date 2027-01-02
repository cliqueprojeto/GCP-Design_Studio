/** Voz por IA: narrar o slide ou os elementos, trocar a voz e escolher a ordem das falas. */
import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, AudioLines, Check, FileText, Loader2, Pause, Play, RefreshCw, Rows3, X } from 'lucide-react';
import { generateNarration } from '../../../../services/institutionGeminiService';
import { QuotaBar, quotaFromError, useQuota } from './AiQuota';
import { clock, motionsOf } from './film';
import { contentOf, slideItems } from './geometry';
import { useEditor } from './Panels';
import { decode, holdSound } from './sound';
import { PlayButton, preview, stopPreview, usePreview } from './SoundPlayer';
import { pageWords, sameSpot, speechesOf, wordsOf } from './speech';
import type { CanvasNode, Clip, SlideTalk } from './types';
import { useCanvasHost } from './ui';

const fail = (error: unknown) => console.error('[Apresentações] voz', error);
export const secondsText = (s: number) => (s < 10 ? `${s.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s` : clock(s));
const short = (text: string) => (text.length > 24 ? `${text.slice(0, 24).trim()}…` : text);
export const nameOf = (n: CanvasNode) => short((n.text || n.chart?.title || n.media?.name || n.pageTitle || '').replace(/\s+/g, ' ').trim()) || ({ image: 'Imagem', shape: 'Forma', icon: 'Ícone', table: 'Tabela', chart: 'Gráfico', media: 'Mídia', mosaic: 'Mosaico', draw: 'Traço', qr: 'QR Code', button: 'Botão' } as Record<string, string>)[n.kind] || 'Elemento';

const VOICES: { id: string; name: string; who: 'f' | 'm'; about: string }[] = [
    { id: 'Kore', name: 'Clara', who: 'f', about: 'Firme' }, { id: 'Aoede', name: 'Helena', who: 'f', about: 'Leve' }, { id: 'Sulafat', name: 'Lúcia', who: 'f', about: 'Calorosa' }, { id: 'Leda', name: 'Bia', who: 'f', about: 'Jovem' }, { id: 'Zephyr', name: 'Nina', who: 'f', about: 'Alegre' },
    { id: 'Charon', name: 'Paulo', who: 'm', about: 'Documentário' }, { id: 'Orus', name: 'Caetano', who: 'm', about: 'Grave' }, { id: 'Achird', name: 'Davi', who: 'm', about: 'Amigável' }, { id: 'Puck', name: 'Téo', who: 'm', about: 'Animada' }, { id: 'Fenrir', name: 'Raul', who: 'm', about: 'Intensa' },
];
const MANNERS: [string, string][] = [['', 'Natural'], ['em tom institucional, claro e pausado', 'Institucional'], ['com energia, como numa chamada de evento', 'Animada'], ['com calma e delicadeza', 'Calma'], ['com emoção contida, como quem conta uma história', 'Emocionada'], ['como locução de rádio', 'Locução de rádio']];
const EXAMPLES = ['Há lugares em que a cultura não é espetáculo: é modo de vida. Este projeto nasce para que ela continue sendo.', 'Três dias de música, teatro e cinema, com entrada gratuita. A cidade inteira é o palco, e você é nosso convidado.', 'Com o apoio de quem acredita em cultura, levamos oficinas a escolas públicas e formamos novos artistas.'];
export const MAX_SPEECH = 1500;
/** Última voz usada: a próxima fala começa com ela. */
let lastVoice = 'Kore', lastManner = '';
/** Voz de uma narração. Nas antigas, ela é reconhecida pelo nome. */
const voiceOf = (clip: Clip) => VOICES.find(v => v.id === clip.by) || VOICES.find(v => clip.name.startsWith(`${v.name}: `) || clip.name.startsWith(`${v.id}: `));

/** Amostra de cada voz: o servidor guarda uma só vez para todos e ela não gasta a cota. */
const samples = new Map<string, Promise<string>>();
const bytesOf = (base64: string) => Uint8Array.from(atob(base64), c => c.charCodeAt(0));
const sampleOf = (institutionId: string, voice: string) => { let made = samples.get(voice); if (!made) { made = generateNarration({ institutionId, voice, text: '', sample: true }).then(async r => holdSound(await decode(bytesOf(r.audio).slice().buffer))); samples.set(voice, made); made.catch(() => samples.delete(voice)); } return made; };
const missing = (cause: unknown) => { const code = (cause as { code?: string })?.code; return code === 'functions/not-found' || (code === 'functions/internal' && /^internal$/i.test((cause as Error).message)); };
const SampleButton: React.FC<{ voice: string; name: string }> = ({ voice, name }) => {
    const host = useCanvasHost(), now = usePreview(), [src, setSrc] = useState(''), [busy, setBusy] = useState(false), on = Boolean(src) && now.src === src;
    const play = async () => { if (on) { stopPreview(); return; } setBusy(true); try { const made = await sampleOf(host.institutionId, voice); setSrc(made); await preview(made); } catch (cause) { fail(cause); host.toast('info', 'Amostra indisponível agora', missing(cause) ? 'A voz por IA ainda não foi ligada neste servidor.' : 'Tente de novo em instantes.'); } finally { setBusy(false); } };
    return <button type="button" className={`lza-play small${on ? ' on' : ''}`} aria-label={on ? `Parar a voz ${name}` : `Ouvir a voz ${name}`} title={on ? 'Parar' : 'Ouvir esta voz'} disabled={busy} onClick={() => void play()}>{busy ? <Loader2 size={14} className="animate-spin" /> : on ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}</button>;
};

/** Gera falas e explica o que deu errado. */
const useNarrator = () => {
    const host = useCanvasHost(), { quota, setQuota } = useQuota(host.aiSetup ? '' : host.institutionId), [error, setError] = useState(''), [busy, setBusy] = useState(''), alive = useRef(true);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    const make = async (text: string, voice: string, manner: string): Promise<Clip | null> => {
        const answer = await generateNarration({ institutionId: host.institutionId, text, voice, manner: manner || undefined }), bytes = bytesOf(answer.audio), person = VOICES.find(v => v.id === voice)!;
        if (answer.usage && alive.current) setQuota(answer.usage);
        const buffer = await decode(bytes.slice().buffer), src = await host.upload(new File([bytes], `narracao-${person.name}.wav`, { type: answer.mimeType })), line = text.replace(/\s+/g, ' ');
        return src ? { src, name: `${person.name}: ${line.slice(0, 32)}${line.length > 32 ? '…' : ''}`, seconds: buffer.duration, text, by: voice, ...(manner ? { manner } : {}) } : null;
    };
    /** Uma fala por pedido, na ordem. Para no primeiro erro e devolve as que ficaram prontas. */
    const run = async (jobs: { id: string; text: string; voice: string; manner: string }[]): Promise<Map<string, Clip>> => {
        const done = new Map<string, Clip>(); setError(''); stopPreview();
        try { for (const [i, job] of jobs.entries()) { if (alive.current) setBusy(jobs.length > 1 ? `Gerando ${i + 1} de ${jobs.length}…` : 'Gerando a voz…'); else if (i) break; const clip = await make(job.text, job.voice, job.manner); if (!clip) break; done.set(job.id, clip); } }
        catch (cause) { fail(cause); const spent = quotaFromError(cause), code = (cause as { code?: string })?.code; if (alive.current) { if (spent) setQuota(spent); setError(spent ? `A cota de IA da instituição renova em ${spent.resetInHuman}.` : missing(cause) ? 'A voz por IA ainda não está disponível neste servidor. Enquanto isso, grave a sua voz ou envie um áudio.' : /invalid-argument|failed-precondition/.test(code || '') ? (cause as Error).message : 'Não foi possível gerar a voz agora. Tente de novo.'); } }
        finally { if (alive.current) setBusy(''); }
        return done;
    };
    return { run, busy, error, quota, blocked: Boolean(quota?.blocked), setup: host.aiSetup };
};
/** Coloca falas nos slides e nos elementos e guarda nos áudios da apresentação. */
const usePlace = () => { const ed = useEditor(); return (clips: Map<string, Clip>, /** Só troca se a fala ainda for esta. */ from?: Map<string, string>) => { if (!clips.size) return; ed.change(d => { const fresh = [...new Map([...clips.values()].map(c => [c.src, c])).values()]; return { ...d, audio: { ...d.audio, files: [...fresh, ...(d.audio?.files || []).filter(f => !fresh.some(c => c.src === f.src))].slice(0, 40) }, nodes: d.nodes.map(n => { const clip = clips.get(n.id); return clip && (!from || n.voice?.src === from.get(n.id)) ? { ...n, voice: sameSpot(clip, n.voice) } : n; }) }; }); }; };

// ---------------------------------------------------------------- narrar
export const VoiceForm: React.FC<{ sel: Set<string>; /** Substitui a fala escolhida em vez de pôr uma nova. */ onSwap?: (clip: Clip) => void }> = ({ sel, onSwap }) => {
    const ed = useEditor(), host = useCanvasHost(), place = usePlace(), { run, busy, error, quota, blocked, setup } = useNarrator(), { data, frame } = ed;
    const [text, setText] = useState(''), [typed, setTyped] = useState(false), [voice, setVoice] = useState(lastVoice), [who, setWho] = useState<'' | 'f' | 'm'>(''), [manner, setManner] = useState(lastManner), [want, setWant] = useState<'node' | 'slide' | null>(null), [made, setMade] = useState<{ clip: Clip; id: string; node: boolean } | null>(null);
    const chosen = data.nodes.filter(n => sel.has(n.id) && n.kind !== 'frame' && !n.locked), worded = chosen.filter(wordsOf), where = onSwap ? 'slide' : chosen.length ? want || 'node' : 'slide', each = where === 'node' && worded.length > 1, goal = where === 'node' ? worded[0] || chosen[0] : frame;
    // O texto do elemento selecionado entra sozinho, até a pessoa escrever outro.
    const found = where === 'node' && !each && goal ? goal.voice?.text || wordsOf(goal) : '', key = where === 'node' ? goal?.id || '' : '';
    useEffect(() => { if (!typed) setText(found.slice(0, MAX_SPEECH)); }, [key, found, typed]);
    useEffect(() => setWant(null), [sel]);
    if (setup) return <>{setup}</>;
    const write = (value: string) => { setText(value.slice(0, MAX_SPEECH)); setTyped(Boolean(value)); }, script = text.trim(), page = frame ? pageWords(contentOf(data.nodes, frame)) : '';
    const ask = async () => {
        lastVoice = voice; lastManner = manner; setMade(null);
        if (each) { const done = await run(worded.map(n => ({ id: n.id, text: wordsOf(n).slice(0, MAX_SPEECH), voice, manner }))); place(done); if (done.size) host.toast('success', done.size > 1 ? `Narração em ${done.size} elementos` : 'Narração no elemento', 'Em Áudio, você ajusta a ordem das falas e troca as vozes.'); return; }
        if (!goal) return; const clip = (await run([{ id: goal.id, text: script, voice, manner }])).get(goal.id); if (!clip) return;
        ed.change(d => ({ ...d, audio: { ...d.audio, files: [clip, ...(d.audio?.files || []).filter(f => f.src !== clip.src)].slice(0, 40) } })); setMade({ clip, id: goal.id, node: goal.kind !== 'frame' }); void preview(clip.src).catch(fail);
    };
    const use = () => { if (!made) return; stopPreview(); if (onSwap) onSwap(made.clip); else { place(new Map([[made.id, made.clip]])); host.toast('success', made.node ? 'Narração no elemento' : 'Narração no slide', made.node ? 'A fala começa quando ele aparece.' : 'O slide fica na tela até a fala terminar.'); } setMade(null); setTyped(false); };
    return <div className="lza-voice">
        {chosen.length > 0 && !onSwap && <div className="lza-where"><p className="section-label">O que narrar</p><div className="seg sm" role="group" aria-label="O que narrar">{([['node', chosen.length > 1 ? `${chosen.length} elementos` : 'Elemento'], ['slide', 'Slide']] as const).map(([id, label]) => <button key={id} type="button" className={where === id ? 'on' : ''} aria-pressed={where === id} disabled={Boolean(busy)} onClick={() => { setWant(id); setMade(null); setTyped(false); }}>{label}</button>)}</div></div>}
        {each ? <div className="lza-lines"><small className="muted">{`Cada elemento recebe a própria fala, com o texto dele. São ${worded.length} pedidos à IA.`}</small>{worded.map((n, i) => <p key={n.id}><b>{i + 1}</b><span>{wordsOf(n).slice(0, 140)}</span></p>)}</div>
            : <div className="lza-script"><textarea rows={5} maxLength={MAX_SPEECH} value={text} aria-label="Texto da narração" placeholder={where === 'node' ? 'Escreva o que será dito quando o elemento aparecer' : 'Escreva o que será dito neste slide'} onChange={e => write(e.target.value)} />
                <div>{where === 'node' ? <button type="button" disabled={!goal || !wordsOf(goal)} title="Trazer o texto escrito no elemento" onClick={() => write(goal ? wordsOf(goal) : '')}><FileText size={13} />Texto do elemento</button> : <><button type="button" disabled={!page} title="Trazer os textos deste slide, na ordem de leitura" onClick={() => write(page)}><Rows3 size={13} />Textos</button><button type="button" disabled={!frame?.notes?.trim()} title={frame?.notes?.trim() ? 'Trazer as notas deste slide' : 'Este slide não tem notas'} onClick={() => write((frame?.notes || '').trim())}><FileText size={13} />Notas</button><button type="button" onClick={() => write(EXAMPLES[(EXAMPLES.indexOf(text) + 1) % EXAMPLES.length])}>Exemplo</button></>}<small>{text.length}/{MAX_SPEECH}</small></div></div>}
        <div className="lza-head"><p className="section-label">Voz</p><div className="lza-pills" role="group" aria-label="Tipo de voz">{([['', 'Todas'], ['f', 'Femininas'], ['m', 'Masculinas']] as const).map(([id, label]) => <button key={id} type="button" className={who === id ? 'on' : ''} aria-pressed={who === id} onClick={() => setWho(id)}>{label}</button>)}</div></div>
        <div className="lza-voices" role="radiogroup" aria-label="Voz, em português do Brasil">{VOICES.filter(v => !who || v.who === who).map(v => <div key={v.id} className={voice === v.id ? 'on' : ''}><SampleButton voice={v.id} name={v.name} /><button type="button" role="radio" aria-checked={voice === v.id} title={`Usar a voz ${v.name}`} onClick={() => setVoice(v.id)}><b>{v.name}</b><small>{v.about}</small></button></div>)}</div>
        <div className="lza-head"><p className="section-label">Jeito de falar</p></div>
        <div className="lza-pills" role="group" aria-label="Jeito de falar">{MANNERS.map(([id, label]) => <button key={label} type="button" className={manner === id ? 'on' : ''} aria-pressed={manner === id} onClick={() => setManner(id)}>{label}</button>)}</div>
        {made && <div className="lza-made"><PlayButton src={made.clip.src} name="a narração" seconds={made.clip.seconds} /><span><b>Narração pronta</b><small>{secondsText(made.clip.seconds || 0)} · ouça antes de usar</small></span><button type="button" className="icon-btn sm" aria-label="Não usar agora" title="Não usar agora: fica em Seus áudios" onClick={() => { stopPreview(); setMade(null); }}><X size={15} /></button><button type="button" className="btn primary sm" onClick={use}><Check size={14} />{onSwap ? 'Substituir' : made.node ? 'Usar no elemento' : 'Usar neste slide'}</button></div>}
        <div className="lza-go"><button type="button" className={`btn block ${made ? 'ghost' : 'primary'}`} disabled={Boolean(busy) || !goal || (!each && !script) || blocked} onClick={() => void ask()}>{busy ? <Loader2 size={16} className="animate-spin" /> : <AudioLines size={16} />}{busy || (each ? `Narrar ${worded.length} elementos` : made ? 'Gerar outra versão' : 'Gerar narração')}</button>{error && <p role="alert" className="lz-error">{error}</p>}<QuotaBar quota={quota} /></div></div>;
};

// ---------------------------------------------------------------- trocar a voz
const KEEP = '-';
const VoiceSelects: React.FC<{ voice: string; manner: string; keep?: boolean; disabled?: boolean; onVoice: (id: string) => void; onManner: (id: string) => void }> = ({ voice, manner, keep, disabled, onVoice, onManner }) => <div className="lza-selects"><label className="lz-field">Voz<select className="input" value={voice} disabled={disabled} onChange={e => onVoice(e.target.value)}><optgroup label="Femininas">{VOICES.filter(v => v.who === 'f').map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup><optgroup label="Masculinas">{VOICES.filter(v => v.who === 'm').map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup></select></label><label className="lz-field">Jeito de falar<select className="input" value={manner} disabled={disabled} onChange={e => onManner(e.target.value)}>{keep && <option value={KEEP}>Manter o de cada fala</option>}{MANNERS.map(([id, label]) => <option key={label} value={id}>{label}</option>)}{manner !== KEEP && !MANNERS.some(([id]) => id === manner) && <option value={manner}>Personalizado</option>}</select></label></div>;
/** Uma fala já colocada, com outra voz, outro jeito ou outro texto. */
export const VoiceChange: React.FC<{ id: string; clip: Clip }> = ({ id, clip }) => {
    const place = usePlace(), { run, busy, error, blocked, setup } = useNarrator(), now = voiceOf(clip), [voice, setVoice] = useState(now?.id || lastVoice), [manner, setManner] = useState(clip.manner || ''), text = clip.text?.trim() || '', spot = useRef(clip.src);
    useEffect(() => { if (spot.current === clip.src) return; spot.current = clip.src; setVoice(voiceOf(clip)?.id || lastVoice); setManner(clip.manner || ''); }, [clip]);
    if (setup) return <p className="muted small">Ligue a IA em Voz por IA para trocar a voz desta fala.</p>;
    const go = async () => { const done = await run([{ id, text: text.slice(0, MAX_SPEECH), voice, manner }]), next = done.get(id); if (!next) return; place(done, new Map([[id, clip.src]])); void preview(next.src).catch(fail); };
    return <div className="lza-change"><VoiceSelects voice={voice} manner={manner} disabled={Boolean(busy)} onVoice={setVoice} onManner={setManner} /><button type="button" className="btn ghost sm" disabled={Boolean(busy) || blocked || !text} title={text ? 'Gera a fala de novo, com o texto acima' : 'Escreva acima o que é dito'} onClick={() => void go()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}{busy || (voice === now?.id ? 'Narrar de novo' : 'Trocar a voz')}</button>{error && <p role="alert" className="lz-error">{error}</p>}</div>;
};
/** A mesma voz em todas as falas da apresentação. */
export const VoiceAll: React.FC = () => {
    const ed = useEditor(), host = useCanvasHost(), place = usePlace(), { run, busy, error, blocked, setup } = useNarrator(), [voice, setVoice] = useState(lastVoice), [manner, setManner] = useState(KEEP), list = ed.data.nodes.filter(n => n.voice?.text?.trim()), todo = list.filter(n => voiceOf(n.voice!)?.id !== voice || (manner !== KEEP && (n.voice!.manner || '') !== manner));
    if (setup || list.length < 2) return null;
    const go = async () => { const from = new Map(todo.map(n => [n.id, n.voice!.src])), done = await run(todo.map(n => ({ id: n.id, text: n.voice!.text!.trim().slice(0, MAX_SPEECH), voice, manner: manner === KEEP ? n.voice!.manner || '' : manner }))); place(done, from); if (done.size) host.toast('success', 'Vozes trocadas', `${done.size} de ${todo.length} falas. Dá para voltar com Desfazer.`); };
    return <div className="lza-box"><p className="section-label">Trocar a voz de todas as falas</p><VoiceSelects voice={voice} manner={manner} keep disabled={Boolean(busy)} onVoice={setVoice} onManner={setManner} /><button type="button" className="btn ghost sm" disabled={Boolean(busy) || blocked || !todo.length} onClick={() => void go()}>{busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}{busy || (todo.length ? (todo.length === 1 ? 'Trocar em 1 fala' : `Trocar em ${todo.length} falas`) : 'Todas já usam esta voz')}</button><small className="muted">Cada fala é um pedido à IA. Falas gravadas por você só entram se tiverem o texto escrito.</small>{error && <p role="alert" className="lz-error">{error}</p>}</div>;
};

// ---------------------------------------------------------------- ordem das falas
export const SpeechOrder: React.FC = () => {
    const ed = useEditor(), { data, frame } = ed; if (!frame) return null;
    const items = slideItems(data.nodes, frame), moves = motionsOf(frame, items), list = speechesOf(frame, items, n => moves.get(n.id)?.delay ?? n.animDelay ?? 0.25); if (!list.some(s => s.id !== frame.id)) return null;
    const talk = frame.talk || {}, setTalk = (next: SlideTalk | undefined) => ed.change(d => ({ ...d, nodes: d.nodes.map(n => (n.id === frame.id ? { ...n, talk: next } : n)) }));
    const shift = (at: number, by: number) => { const ids = list.map(s => s.id); [ids[at], ids[at + by]] = [ids[at + by], ids[at]]; ed.change(d => ({ ...d, nodes: d.nodes.map(n => (n.voice && ids.includes(n.id) ? { ...n, voice: { ...n.voice, turn: ids.indexOf(n.id) } } : n)) })); };
    return <section className="lza-order" aria-label="Ordem das falas"><p className="section-label">Ordem das falas</p>
        <div className="seg sm" role="group" aria-label="Quando cada fala começa">{([[false, 'Com as animações'], [true, 'Na ordem da lista']] as const).map(([id, label]) => <button key={label} type="button" className={Boolean(talk.list) === id ? 'on' : ''} aria-pressed={Boolean(talk.list) === id} onClick={() => setTalk(id ? { list: true, show: true } : undefined)}>{label}</button>)}</div>
        <ol>{list.map((s, i) => { const node = items.find(n => n.id === s.id), name = node ? nameOf(node) : 'Narração do slide'; return <li key={s.id}><b>{i + 1}</b><span className="grow"><span className="ellipsis">{name}</span><small className="muted">{`aos ${secondsText(s.at)} · dura ${secondsText(s.seconds)}`}</small></span>{talk.list && <><button type="button" className="icon-btn sm" aria-label={`Falar antes: ${name}`} title="Falar antes" disabled={!i} onClick={() => shift(i, -1)}><ArrowUp size={14} /></button><button type="button" className="icon-btn sm" aria-label={`Falar depois: ${name}`} title="Falar depois" disabled={i === list.length - 1} onClick={() => shift(i, 1)}><ArrowDown size={14} /></button></>}</li>; })}</ol>
        {talk.list ? <label className="check"><input type="checkbox" checked={Boolean(talk.show)} onChange={e => setTalk({ list: true, ...(e.target.checked ? { show: true } : {}) })} />Cada elemento aparece quando a sua fala começa</label> : <p className="muted small">Cada fala começa quando o elemento aparece. Se outra ainda estiver tocando, ela espera a vez.</p>}</section>;
};
