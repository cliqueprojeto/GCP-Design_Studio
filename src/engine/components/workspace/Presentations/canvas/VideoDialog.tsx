/** Exporta a apresentação em vídeo, com animações, transições e trilha opcional. */
import React, { useEffect, useRef, useState } from 'react';
import { Music, Video } from 'lucide-react';
import { downloadOrShareFile } from '../../../../utils/mobileExport';
import { safeName } from '../deckRender';
import type { PagePreview } from './draw';
import { clock, Film, ticker, videoType } from './film';
import type { CanvasData } from './types';
import { Modal, pickFile, useCanvasHost } from './ui';

/** Duração de cada slide: o tempo escolhido, sem cortar as entradas. */
export const timeline = (film: Film, seconds?: number) => film.slides.map((s, i) => ({ move: i ? film.transition(i).dur : 0, hold: Math.max(s.frame.hold || seconds || 5, s.intro + 0.8) }));
export const recordFilm = async (film: Film, options: { seconds: number; music?: File | null; volume: number; signal: AbortSignal; onProgress: (done: number, total: number) => void }): Promise<Blob> => {
    const type = videoType();
    if (!type) throw new Error('SEM_VIDEO');
    await film.prepare(); await film.keep(0);
    const canvas = document.createElement('canvas'); canvas.width = film.W; canvas.height = film.H;
    const g = canvas.getContext('2d')!, plan = timeline(film, options.seconds), total = plan.reduce((sum, p) => sum + p.move + p.hold, 0), stream = canvas.captureStream(30);
    let audio: AudioContext | undefined;
    if (options.music) {
        audio = new AudioContext(); await audio.resume();
        const source = audio.createBufferSource(), gain = audio.createGain(), out = audio.createMediaStreamDestination();
        source.buffer = await audio.decodeAudioData(await options.music.arrayBuffer()).catch(() => { throw new Error('AUDIO_INVALIDO'); });
        source.loop = true; gain.gain.setValueAtTime(options.volume, audio.currentTime); gain.gain.setValueAtTime(options.volume, audio.currentTime + Math.max(0, total - 2)); gain.gain.linearRampToValueAtTime(0, audio.currentTime + total);
        source.connect(gain).connect(out); source.start(); stream.addTrack(out.stream.getAudioTracks()[0]);
    }
    film.park(g, 0, 0);
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 9_000_000 }), chunks: Blob[] = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise<void>((resolve, reject) => { recorder.onstop = () => resolve(); recorder.onerror = () => reject(new Error('GRAVACAO')); });
    recorder.start(1000);
    // O relógio para enquanto o próximo slide é preparado: nada é cortado.
    let i = 0, inside = 0, last = performance.now(), waiting = false, past = 0;
    await new Promise<void>((resolve, reject) => {
        const stop = ticker(30, () => {
            if (options.signal.aborted) { stop(); resolve(); return; }
            const now = performance.now(), step = Math.min(0.2, (now - last) / 1000); last = now;
            if (waiting) return;
            inside += step;
            try {
                const p = plan[i];
                if (inside < p.move) film.move(g, i - 1, i, inside / p.move, film.transition(i).type); else film.park(g, i, inside - p.move);
                options.onProgress(past + Math.min(inside, p.move + p.hold), total);
                if (inside < p.move + p.hold) return;
                past += p.move + p.hold;
                if (i === film.slides.length - 1) { stop(); resolve(); return; }
                waiting = true; recorder.pause(); void audio?.suspend();
                film.keep(i + 1).then(() => { i++; inside = 0; waiting = false; last = performance.now(); recorder.resume(); void audio?.resume(); }, error => { stop(); reject(error); });
            } catch (error) { stop(); reject(error); }
        });
    }).finally(() => { if (recorder.state !== 'inactive') recorder.stop(); });
    await done; stream.getTracks().forEach(track => track.stop()); void audio?.close();
    return new Blob(chunks, { type: type.split(';')[0] });
};

export const VideoDialog: React.FC<{ data: CanvasData; title: string; pages?: Map<string, PagePreview>; onClose: () => void }> = ({ data, title, pages, onClose }) => {
    const host = useCanvasHost(), abort = useRef<AbortController | null>(null);
    const [quality, setQuality] = useState(1080), [seconds, setSeconds] = useState(5), [music, setMusic] = useState<File | null>(null), [volume, setVolume] = useState(0.35), [progress, setProgress] = useState<[number, number] | null>(null);
    const aspect = Film.aspect(data), size = (h: number) => (aspect >= 1 ? { w: Math.round((h * aspect) / 2) * 2, h } : { w: h, h: Math.round(h / aspect / 2) * 2 });
    const [length, setLength] = useState(0);
    useEffect(() => { setLength(timeline(new Film(data, pages, 1280, 720), seconds).reduce((sum, p) => sum + p.move + p.hold, 0)); }, [data, pages, seconds]);
    useEffect(() => () => abort.current?.abort(), []);
    const close = () => { abort.current?.abort(); onClose(); };
    const start = async () => {
        const { w, h } = size(quality), film = new Film(data, pages, w, h), control = new AbortController();
        if (!film.slides.length) { host.toast('info', 'Não há slides para exportar'); return; }
        abort.current = control; setProgress([0, length]);
        try {
            const blob = await recordFilm(film, { seconds, music, volume, signal: control.signal, onProgress: (a, b) => setProgress([a, b]) });
            if (control.signal.aborted) return;
            await downloadOrShareFile(blob, `${safeName(title)}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`); host.toast('success', 'Vídeo pronto'); onClose();
        } catch (error) { console.error('[Apresentações] vídeo', error); const code = (error as Error).message; host.toast('error', 'Não foi possível gerar o vídeo', code === 'SEM_VIDEO' ? 'A gravação de vídeo não está disponível. Atualize o aplicativo.' : code === 'AUDIO_INVALIDO' ? 'A trilha não pôde ser lida. Use MP3, M4A ou WAV.' : 'Tente novamente.'); }
        finally { film.dispose(); setProgress(null); }
    };
    return <Modal open width={460} title="Exportar em vídeo" onClose={close} footer={<><span className="grow muted small">{progress ? '' : `Duração: ${clock(length)}`}</span><button type="button" className="btn ghost" onClick={progress ? () => abort.current?.abort() : close}>{progress ? 'Cancelar' : 'Fechar'}</button>{!progress && <button type="button" className="btn primary" onClick={() => void start()}><Video size={16} />Gerar vídeo</button>}</>}>
        {progress ? <div className="stack"><b>Gerando o vídeo: {clock(progress[0])} de {clock(progress[1])}</b><progress className="lz-progress" max={progress[1]} value={progress[0]} /><p className="lz-sub">O vídeo é gerado em tempo real. Você pode usar outros programas, mas mantenha esta janela aberta.</p></div>
            : <div className="stack"><label className="lz-field">Qualidade<select className="input" value={quality} onChange={e => setQuality(Number(e.target.value))}><option value={720}>720p, arquivo menor</option><option value={1080}>1080p, Full HD</option><option value={1440}>1440p, para telões</option></select></label>
                <label className="lz-range"><span>Tempo por slide<b>{seconds} s</b></span><input type="range" min={2} max={30} value={seconds} onChange={e => setSeconds(Number(e.target.value))} /></label><p className="lz-sub">Slides com tempo próprio, definido em Animar, mantêm o deles.</p>
                <div className="row"><button type="button" className="btn ghost sm" onClick={() => void pickFile('audio/*').then(file => file && setMusic(file))}><Music size={15} />{music ? music.name.slice(0, 30) : 'Incluir trilha sonora'}</button>{music && <button type="button" className="btn ghost sm" onClick={() => setMusic(null)}>Tirar</button>}</div>
                {music && <label className="lz-range"><span>Volume<b>{Math.round(volume * 100)}%</b></span><input type="range" min={0.05} max={1} step={0.05} value={volume} onChange={e => setVolume(Number(e.target.value))} /></label>}
                <p className="lz-sub">Para gravar com a sua voz, use Gravar no alto da tela.</p></div>}
    </Modal>;
};
