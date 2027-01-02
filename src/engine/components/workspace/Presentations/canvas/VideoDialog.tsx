/** Exporta a apresentação em vídeo, com animações, transições, trilha, narração, sons e legendas. */
import React, { useEffect, useRef, useState } from 'react';
import { Music, Video } from 'lucide-react';
import { downloadOrShareFile } from '../../../../utils/mobileExport';
import { safeName } from '../deckRender';
import type { PagePreview } from './draw';
import { clock, Film, ticker, videoType } from './film';
import { framesOf, slideItems } from './geometry';
import { captionAt, decode, drawCaption, hasSound, holdSound, Soundtrack, stayOf } from './sound';
import type { CanvasData, Clip } from './types';
import { Modal, pickFile, useCanvasHost } from './ui';

/** Duração de cada slide: o tempo escolhido, sem cortar as entradas, a narração nem os vídeos que tocam sozinhos. */
export const timeline = (film: Film, seconds?: number, media?: Map<string, number>) => film.slides.map((s, i) => ({ move: i ? film.transition(i).dur : 0, hold: stayOf(s, seconds, Math.max(0, ...s.items.map(n => media?.get(n.id) || 0))) }));
interface VideoOptions { seconds: number; /** Trilha só deste vídeo, no lugar da trilha da apresentação. */ music?: Clip; captions?: boolean; /** Abre e fecha com a tela escurecida. */ curtain?: boolean; signal: AbortSignal; onProgress: (done: number, total: number) => void }
const CURTAIN = 0.9;
/** Vídeos e áudios que tocam sozinhos, prontos para começar. */
const openMedia = async (film: Film) => {
    const list = new Map<string, HTMLVideoElement>();
    await Promise.all(film.slides.flatMap(s => s.items.filter(n => n.media?.auto && n.media.type !== 'youtube')).map(n => new Promise<void>(done => { const el = document.createElement('video'), end = () => { clearTimeout(timer); done(); }, timer = setTimeout(end, 12000); el.crossOrigin = 'anonymous'; el.playsInline = true; el.preload = 'auto'; el.oncanplay = () => { if (Number.isFinite(el.duration)) list.set(n.id, el); end(); }; el.onerror = end; el.src = n.media!.src; })));
    return list;
};
export const recordFilm = async (film: Film, options: VideoOptions): Promise<{ blob: Blob; missing: number }> => {
    const type = videoType();
    if (!type) throw new Error('SEM_VIDEO');
    const deck = { ...film.data.audio, ...(options.music ? { music: options.music } : {}) }, media = await openMedia(film), loud = hasSound(film.slides, deck) || media.size > 0;
    await film.prepare(); await film.keep(0);
    const canvas = document.createElement('canvas'); canvas.width = film.W; canvas.height = film.H;
    const g = canvas.getContext('2d')!, lengths = new Map([...media].map(([id, el]) => [id, el.duration] as const));
    let audio: AudioContext | undefined, track: Soundtrack | undefined, out: MediaStreamAudioDestinationNode | undefined;
    if (loud) {
        audio = new AudioContext(); await audio.resume(); out = audio.createMediaStreamDestination(); track = new Soundtrack(audio, [out], deck);
        await track.prepare([film.slides[0], film.slides[1]]);
        if (options.music && track.missing.has(options.music.src)) { void audio.close(); throw new Error('AUDIO_INVALIDO'); }
        media.forEach(el => audio!.createMediaElementSource(el).connect(out!));
    }
    const plan = timeline(film, options.seconds, lengths), total = plan.reduce((sum, p) => sum + p.move + p.hold, 0), stream = canvas.captureStream(30);
    if (out) stream.addTrack(out.stream.getAudioTracks()[0]);
    /** Um quadro pronto: slide, legenda e abertura. */
    const paint = (i: number, inside: number, past: number) => {
        const p = plan[i]; if (inside < p.move) film.move(g, i - 1, i, inside / p.move, film.transition(i).type); else film.park(g, i, inside - p.move);
        if (options.captions) drawCaption(g, film.W, film.H, captionAt(film.slides[i], inside - p.move));
        if (options.curtain) { const t = past + inside, dark = Math.max(0, 1 - t / CURTAIN, 1 - (total - t) / CURTAIN); if (dark > 0) { g.fillStyle = `rgba(0,0,0,${Math.min(1, dark)})`; g.fillRect(0, 0, film.W, film.H); } }
    };
    const enter = (i: number) => {
        film.videos.forEach(v => v.pause()); film.videos.clear();
        film.slides[i].items.forEach(n => { const el = media.get(n.id); if (el) { el.currentTime = 0; film.videos.set(n.id, el); void el.play().catch(() => undefined); } });
        void track?.enter(film.slides[i], plan[i].move);
    };
    paint(0, 0, 0);
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: film.H > 1100 ? 14_000_000 : 9_000_000, audioBitsPerSecond: 192_000 }), chunks: Blob[] = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise<void>((resolve, reject) => { recorder.onstop = () => resolve(); recorder.onerror = () => reject(new Error('GRAVACAO')); });
    recorder.start(1000); await track?.startMusic(); enter(0);
    // O relógio para enquanto o próximo slide é preparado: nada é cortado.
    let i = 0, inside = 0, last = performance.now(), waiting = false, past = 0, closing = false;
    await new Promise<void>((resolve, reject) => {
        const stop = ticker(30, () => {
            if (options.signal.aborted) { stop(); resolve(); return; }
            const now = performance.now(), step = Math.min(0.2, (now - last) / 1000); last = now;
            if (waiting) return;
            inside += step;
            try {
                const p = plan[i]; paint(i, Math.min(inside, p.move + p.hold), past);
                const at = past + Math.min(inside, p.move + p.hold); options.onProgress(at, total);
                if (!closing && total - at < 2.2) { closing = true; track?.endMusic(Math.max(0.3, total - at - 0.1)); }
                if (inside < p.move + p.hold) return;
                past += p.move + p.hold;
                if (i === film.slides.length - 1) { stop(); resolve(); return; }
                waiting = true; recorder.pause(); film.videos.forEach(v => v.pause()); void audio?.suspend();
                Promise.all([film.keep(i + 1), track?.prepare([film.slides[i + 1], film.slides[i + 2]], false)]).then(async () => { await audio?.resume(); i++; inside = 0; waiting = false; last = performance.now(); recorder.resume(); enter(i); }).catch(error => { stop(); reject(error); });
            } catch (error) { stop(); reject(error); }
        });
    }).finally(() => { if (recorder.state !== 'inactive') recorder.stop(); track?.close(); });
    await done; stream.getTracks().forEach(t => t.stop()); void audio?.close();
    return { blob: new Blob(chunks, { type: type.split(';')[0] }), missing: track?.missing.size || 0 };
};

export const VideoDialog: React.FC<{ data: CanvasData; title: string; pages?: Map<string, PagePreview>; onClose: () => void }> = ({ data, title, pages, onClose }) => {
    const host = useCanvasHost(), abort = useRef<AbortController | null>(null);
    const voices = framesOf(data.nodes).filter(f => !f.hidden && (f.voice || slideItems(data.nodes, f).some(n => n.voice))).length, written = data.nodes.some(n => n.voice?.text);
    const [quality, setQuality] = useState(1080), [seconds, setSeconds] = useState(5), [music, setMusic] = useState<Clip | null>(null), [captions, setCaptions] = useState(Boolean(data.audio?.captions)), [curtain, setCurtain] = useState(true), [progress, setProgress] = useState<[number, number] | null>(null);
    const aspect = Film.aspect(data), size = (h: number) => (aspect >= 1 ? { w: Math.round((h * aspect) / 2) * 2, h } : { w: h, h: Math.round(h / aspect / 2) * 2 });
    const [length, setLength] = useState(0), track = music || data.audio?.music;
    useEffect(() => { setLength(timeline(new Film(data, pages, 1280, 720), seconds).reduce((sum, p) => sum + p.move + p.hold, 0)); }, [data, pages, seconds]);
    useEffect(() => () => abort.current?.abort(), []);
    const close = () => { abort.current?.abort(); onClose(); };
    const pickMusic = async () => { const file = await pickFile('audio/*'); if (!file) return; try { const buffer = await decode(await file.arrayBuffer()); setMusic({ src: holdSound(buffer), name: file.name, seconds: buffer.duration, volume: 0.4 }); } catch { host.toast('error', 'Este áudio não pôde ser lido', 'Use MP3, M4A, OGG ou WAV.'); } };
    const start = async () => {
        const { w, h } = size(quality), film = new Film(data, pages, w, h), control = new AbortController();
        if (!film.slides.length) { host.toast('info', 'Não há slides para exportar'); return; }
        abort.current = control; setProgress([0, length]);
        try {
            const { blob, missing } = await recordFilm(film, { seconds, music: music || undefined, captions: captions && written, curtain, signal: control.signal, onProgress: (a, b) => setProgress([a, b]) });
            if (control.signal.aborted) return;
            await downloadOrShareFile(blob, `${safeName(title)}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`); if (missing) host.toast('warning', 'Vídeo pronto, com som faltando', `${missing === 1 ? 'Um áudio não abriu' : `${missing} áudios não abriram`}. Confira o painel Áudio.`); else host.toast('success', 'Vídeo pronto'); onClose();
        } catch (error) { console.error('[Apresentações] vídeo', error); const code = (error as Error).message; host.toast('error', 'Não foi possível gerar o vídeo', code === 'SEM_VIDEO' ? 'A gravação de vídeo não está disponível. Atualize o aplicativo.' : code === 'AUDIO_INVALIDO' ? 'A trilha não pôde ser lida. Use MP3, M4A ou WAV.' : 'Tente novamente.'); }
        finally { film.dispose(); setProgress(null); }
    };
    return <Modal open width={460} title="Exportar em vídeo" onClose={close} footer={<><span className="grow muted small">{progress ? '' : `Duração: ${clock(length)}`}</span><button type="button" className="btn ghost" onClick={progress ? () => abort.current?.abort() : close}>{progress ? 'Cancelar' : 'Fechar'}</button>{!progress && <button type="button" className="btn primary" onClick={() => void start()}><Video size={16} />Gerar vídeo</button>}</>}>
        {progress ? <div className="stack"><b>Gerando o vídeo: {clock(progress[0])} de {clock(progress[1])}</b><progress className="lz-progress" max={progress[1]} value={progress[0]} /><p className="lz-sub">O vídeo é gerado em tempo real. Você pode usar outros programas, mas mantenha esta janela aberta.</p></div>
            : <div className="stack"><label className="lz-field">Qualidade<select className="input" value={quality} onChange={e => setQuality(Number(e.target.value))}><option value={720}>720p, arquivo menor</option><option value={1080}>1080p, Full HD</option><option value={1440}>1440p, para telões</option></select></label>
                <label className="lz-range"><span>Tempo por slide<b>{seconds} s</b></span><input type="range" min={2} max={30} value={seconds} onChange={e => setSeconds(Number(e.target.value))} /></label><p className="lz-sub">Slides com tempo próprio, definido em Animar, mantêm o deles.</p>
                <div className="lza-used"><Music size={16} /><span className="grow"><b className="ellipsis">{track ? track.name : 'Sem trilha'}</b><small className="muted">{music ? 'Só neste vídeo' : track ? 'Trilha da apresentação' : 'Escolha uma no painel Áudio ou envie um arquivo'}</small></span><button type="button" className="btn ghost xs" onClick={() => void pickMusic()}>{track ? 'Trocar' : 'Enviar'}</button>{music && <button type="button" className="btn ghost xs" onClick={() => setMusic(null)}>Tirar</button>}</div>
                {track && <label className="lz-range"><span>Volume da trilha<b>{Math.round((track.volume ?? 0.5) * 100)}%</b></span><input type="range" min={0.05} max={1} step={0.05} value={track.volume ?? 0.5} onChange={e => setMusic({ ...track, volume: Number(e.target.value) })} /></label>}
                <p className="lz-sub">{voices ? `${voices} ${voices === 1 ? 'slide tem' : 'slides têm'} narração: o tempo deles acompanha a fala.` : 'Para narrar, use o painel Áudio: grave a sua voz ou gere com a IA.'}</p>
                {written && <label className="check"><input type="checkbox" checked={captions} onChange={e => setCaptions(e.target.checked)} />Legendas da narração</label>}<label className="check"><input type="checkbox" checked={curtain} onChange={e => setCurtain(e.target.checked)} />Abrir e fechar com a tela escurecida</label></div>}
    </Modal>;
};
