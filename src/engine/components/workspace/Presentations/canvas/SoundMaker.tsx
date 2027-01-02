/** Criar músicas e efeitos com a IA: ouvir, ajustar, guardar e aplicar. Usado no painel de áudio e no da GCP IA. */
import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, Check, Loader2, Mic, Music, PartyPopper, RefreshCw } from 'lucide-react';
import { DEFAULT_AI_MODEL } from '../../../../services/aiSettingsService';
import { invokeInstitutionGemini } from '../../../../services/institutionGeminiService';
import { QuotaBar, quotaFromError, useQuota } from './AiQuota';
import { contentOf } from './geometry';
import { useEditor } from './Panels';
import { holdSound, pcmBuffer, toWav } from './sound';
import { PlayButton, preview, stopPreview } from './SoundPlayer';
import { EFFECT_PROMPT, MUSIC_PROMPT, readSound, type MadeKind, type MadeSound, type SoundKind } from './soundAi';
import type { Clip } from './types';
import { useCanvasHost } from './ui';
import { VoiceForm } from './VoicePanel';

const IDEAS: Record<MadeKind, string[]> = { music: ['Abertura alegre com percussão brasileira', 'Fundo calmo para narração', 'Trilha emocionante que cresce no final', 'Moderna e leve, para dados e resultados'], effect: ['Brilho suave quando o título aparece', 'Batida forte de impacto', 'Passagem rápida de vento', 'Toque de acerto, com três notas'] };
type Spot = 'deck' | 'slide' | 'node';
export const SoundMaker: React.FC<{ sel: Set<string>; kind?: SoundKind; /** Com a escolha entre música, efeito e narração. */ pick?: boolean; title?: string }> = ({ sel, kind: first = 'music', pick, title }) => {
    const ed = useEditor(), host = useCanvasHost(), { quota, setQuota } = useQuota(host.institutionId), alive = useRef(true), turn = useRef(0);
    const [choice, setChoice] = useState<SoundKind>(first), kind: MadeKind = choice === 'voice' ? 'music' : choice, [ask, setAsk] = useState(''), [busy, setBusy] = useState(''), [error, setError] = useState(''), [made, setMade] = useState<{ sound: MadeSound; src: string; buffer: AudioBuffer; saved?: Clip } | null>(null), [team, setTeam] = useState(false);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    useEffect(() => { setChoice(first); setMade(null); setError(''); }, [first]);
    const chosen = ed.data.nodes.filter(n => sel.has(n.id) && n.kind !== 'frame' && !n.locked), out = Boolean(quota?.blocked);
    const make = async (request: string, change?: MadeSound) => {
        if (busy || out) return; const run = ++turn.current; setBusy('make'); setError(''); stopPreview();
        try {
            const texts = (ed.frame ? contentOf(ed.data.nodes, ed.frame) : []).filter(n => n.text).map(n => n.text).join(' · ').slice(0, 600), focus = chosen.map(n => n.text || n.kind).join(' · ').slice(0, 200);
            const answer = await invokeInstitutionGemini({ institutionId: host.institutionId, model: DEFAULT_AI_MODEL, systemInstruction: kind === 'music' ? MUSIC_PROMPT : EFFECT_PROMPT, contents: [{ role: 'user', parts: [{ text: `${title ? `Apresentação: "${title}".\n` : ''}${texts ? `Slide aberto: ${texts}\n` : ''}${kind === 'effect' && focus ? `O som toca quando este elemento aparece: ${focus}\n` : ''}${change ? `Receita atual:\n${JSON.stringify(change.recipe).slice(0, 20000)}\n\nMude o que for pedido e mantenha o resto. ` : ''}Pedido: ${request.trim() || 'Crie algo que combine com o tema.'}` }] }], generationConfig: { temperature: 0.8, responseMimeType: 'application/json', maxOutputTokens: 16384 } });
            if (!alive.current || run !== turn.current) return; if (answer.usage) setQuota(answer.usage);
            const sound = readSound(kind, answer.text || ''), buffer = pcmBuffer(await sound.render()); if (!alive.current || run !== turn.current) return;
            const src = holdSound(buffer); setMade({ sound, src, buffer }); setAsk(''); void preview(src).catch(() => undefined);
        } catch (cause) { console.error('[Apresentações] som com IA', cause); if (!alive.current || run !== turn.current) return; const spent = quotaFromError(cause); if (spent) setQuota(spent); const message = (cause as Error).message || ''; setError(spent ? `A cota de IA da instituição renova em ${spent.resetInHuman}.` : cause instanceof SyntaxError || message === 'RECEITA_VAZIA' ? 'O som veio incompleto. Tente de novo ou descreva de outro jeito.' : message.replace(/^FirebaseError:\s*/, '') || 'Não foi possível criar o som agora.'); }
        finally { if (alive.current && run === turn.current) setBusy(''); }
    };
    const use = async (where: Spot | null) => {
        if (!made || busy) return; setBusy('save');
        try {
            let clip = made.saved;
            if (!clip) {
                const src = await host.upload(new File([await toWav(made.buffer, 32000)], `${made.sound.name.normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase() || 'som'}.wav`, { type: 'audio/wav' })); if (!src) return;
                clip = { src, name: made.sound.name, seconds: made.sound.seconds }; const kept = clip, about = made.sound.about; if (alive.current) setMade(now => (now ? { ...now, saved: kept } : now));
                ed.change(d => ({ ...d, audio: { ...d.audio, files: [kept, ...(d.audio?.files || []).filter(f => f.src !== src)].slice(0, 40) } }));
                if (team) await ed.library(false, lib => ({ ...lib, sounds: [{ ...kept, kind: made.sound.kind, about }, ...(lib.sounds || [])].slice(0, 60) })).catch(cause => { console.error('[Apresentações] som da equipe', cause); host.toast('warning', 'O som ficou só nesta apresentação', 'Não foi possível guardar na biblioteca.'); });
            }
            const final = clip; if (where === 'deck') ed.change(d => ({ ...d, audio: { ...d.audio, music: { ...final, volume: d.audio?.music?.volume } } }));
            else if (where) { const ids = new Set(where === 'node' ? chosen.map(n => n.id) : ed.frame ? [ed.frame.id] : []); ed.change(d => ({ ...d, nodes: d.nodes.map(n => (ids.has(n.id) ? { ...n, sound: final } : n)) })); }
            host.toast('success', where === 'deck' ? 'Trilha da apresentação' : where === 'node' ? 'Som no elemento' : where ? 'Som no slide' : 'Som guardado', where === 'node' ? 'Toca quando ele aparece no slide.' : 'Também ficou em Áudio, Seus áudios.');
        } finally { if (alive.current) setBusy(''); }
    };
    const spots: [Spot, string][] = [...(kind === 'music' ? [['deck', 'Usar na apresentação'] as [Spot, string]] : []), ...(chosen.length ? [['node', chosen.length > 1 ? `Nos ${chosen.length} elementos` : 'No elemento'] as [Spot, string]] : []), ...(ed.frame ? [['slide', 'Neste slide'] as [Spot, string]] : [])];
    if (host.aiSetup) return <>{host.aiSetup}</>;
    const choices = pick && <div className="seg sm" role="group" aria-label="O que criar">{([['music', 'Música', Music], ['effect', 'Efeito', PartyPopper], ['voice', 'Narração', Mic]] as const).map(([id, label, Icon]) => <button key={id} type="button" className={choice === id ? 'on' : ''} aria-pressed={choice === id} disabled={Boolean(busy)} onClick={() => { setChoice(id); setMade(null); setError(''); }}><Icon size={14} />{label}</button>)}</div>;
    if (choice === 'voice') return <div className="lza-maker">{choices}<VoiceForm sel={sel} /></div>;
    return <div className="lza-maker">
        {choices}
        {made && <div className="lza-made"><div className="row"><PlayButton src={made.src} name={made.sound.name} seconds={made.sound.seconds} /><span className="grow"><b>{made.sound.name}</b><small className="muted">{made.sound.about} · {made.sound.seconds.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s</small></span></div>
            <div className="lza-spots">{spots.map(([id, label], i) => <button key={id} type="button" className={`btn sm ${i ? 'ghost' : 'primary'}`} disabled={Boolean(busy)} onClick={() => void use(id)}>{!i && busy === 'save' ? <Loader2 size={14} className="animate-spin" /> : !i && <Check size={14} />}{label}</button>)}<button type="button" className="btn ghost sm" disabled={Boolean(busy) || Boolean(made.saved)} onClick={() => void use(null)}>{made.saved ? 'Guardado' : 'Só guardar'}</button></div>
            {!made.saved && <label className="check"><input type="checkbox" checked={team} onChange={e => setTeam(e.target.checked)} />Guardar também para a equipe</label>}</div>}
        <textarea className="input" rows={3} maxLength={1200} value={ask} disabled={busy === 'make'} aria-label={made ? 'O que mudar no som' : kind === 'music' ? 'Como deve ser a música' : 'Como deve ser o efeito'} placeholder={made ? 'O que mudar? Ex.: mais lento, sem percussão' : kind === 'music' ? 'Como deve ser a música? Ex.: baião alegre com sanfona e triângulo' : 'Como deve ser o efeito? Ex.: cortina abrindo com um sino no final'} onChange={e => setAsk(e.target.value)} />
        {!made && !ask && <div className="lza-pills">{IDEAS[kind].map(text => <button key={text} type="button" disabled={Boolean(busy)} onClick={() => setAsk(text)}>{text}</button>)}</div>}
        <div className="row wrap">{made && <button type="button" className="btn ghost sm" disabled={Boolean(busy) || out} onClick={() => void make(ask)}><RefreshCw size={14} />Criar outro</button>}<button type="button" className="btn primary sm grow" disabled={Boolean(busy) || out || (Boolean(made) && !ask.trim())} onClick={() => void make(ask, made?.sound)}>{busy === 'make' ? <Loader2 size={15} className="animate-spin" /> : <AudioLines size={15} />}{busy === 'make' ? 'Criando…' : made ? 'Ajustar este' : ask.trim() ? (kind === 'music' ? 'Criar música' : 'Criar efeito') : 'Criar conforme o tema'}</button></div>
        {error && <p role="alert" className="lz-error">{error}</p>}
        <QuotaBar quota={quota} />
    </div>;
};
