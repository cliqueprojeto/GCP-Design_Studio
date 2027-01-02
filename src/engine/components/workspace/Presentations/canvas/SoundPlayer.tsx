/** Ouvir um som antes de usar: um de cada vez, com o andamento no próprio botão. */
import React, { useEffect, useState } from 'react';
import { Loader2, Pause, Play } from 'lucide-react';
import { loadSound } from './sound';
import { useCanvasHost } from './ui';

const fail = (error: unknown) => console.error('[Apresentações] áudio', error);
// ---------------------------------------------------------------- ouvir antes de usar
let speaker: { audio: AudioContext; source: AudioBufferSourceNode; src: string } | null = null;
const listeners = new Set<(src: string, busy: boolean) => void>();
const tell = (src: string, busy = false) => listeners.forEach(run => run(src, busy));
let asked = 0;
export const stopPreview = () => { asked++; if (speaker) { const { source, audio } = speaker; speaker = null; source.onended = null; try { source.stop(); } catch { /* já tinha acabado */ } void audio.close(); } tell(''); };
export const preview = async (src: string, volume = 0.8) => {
    const same = speaker?.src === src; stopPreview(); if (same) return;
    const turn = ++asked, audio = new AudioContext(); tell(src, true);
    try {
        void audio.resume(); const buffer = await loadSound(src); if (turn !== asked) { void audio.close(); return; }
        const source = audio.createBufferSource(), gain = audio.createGain(); gain.gain.value = volume; source.buffer = buffer; source.connect(gain).connect(audio.destination); source.onended = () => { if (speaker?.source === source) stopPreview(); }; source.start(); speaker = { audio, source, src }; tell(src);
    } catch (error) { void audio.close(); if (turn === asked) tell(''); throw error; }
};
export const usePreview = () => { const [now, setNow] = useState({ src: speaker?.src || '', busy: false }); useEffect(() => { const run = (src: string, busy: boolean) => setNow({ src, busy }); listeners.add(run); return () => { listeners.delete(run); }; }, []); return now; };
const Progress: React.FC<{ seconds?: number }> = ({ seconds }) => <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" pathLength={1} style={{ animationDuration: `${seconds || 4}s` }} /></svg>;
export const PlayButton: React.FC<{ src: string; name: string; volume?: number; seconds?: number; className?: string }> = ({ src, name, volume, seconds, className = '' }) => {
    const host = useCanvasHost(), now = usePreview(), on = now.src === src;
    return <button type="button" className={`lza-play${on ? ' on' : ''} ${className}`} aria-label={on ? `Parar ${name}` : `Ouvir ${name}`} title={on ? 'Parar' : 'Ouvir antes de usar'} onClick={e => { e.stopPropagation(); void preview(src, volume).catch(error => { fail(error); host.toast('error', 'Este áudio não pôde ser aberto', 'Tente de novo.'); }); }}>{on && !now.busy && <Progress seconds={seconds} />}{on ? now.busy ? <Loader2 size={17} className="animate-spin" /> : <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</button>;
};
