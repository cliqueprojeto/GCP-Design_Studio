/** Apresentar e gravar: os slides ficam no canvas; os controles ficam por cima e nunca entram na gravação. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, CameraOff, Captions, ChevronLeft, ChevronRight, Circle, Download, Eraser, Loader2, Maximize, Mic, MicOff, Minimize, MonitorSpeaker, MousePointer2, Pause, Pencil, Play, Save, Square, SquarePlus, Target, Trash2, Video, Volume2, VolumeX, X } from 'lucide-react';
import { downloadOrShareFile } from '../../../../utils/mobileExport';
import { safeName } from '../deckRender';
import type { PagePreview } from './draw';
import { clock, Film, ticker, videoType } from './film';
import { installFonts } from './fonts';
import { slideItems, slideName, type Rect } from './geometry';
import { youtubeId } from './media';
import { captionAt, drawCaption, hasSound, Soundtrack, stayOf } from './sound';
import { Thumb } from './Thumb';
import { uid, type CanvasData, type CanvasNode, type Recording } from './types';
import { externalUrl } from './ui';
import { openFile } from '../../../../../app/editor/links';
import { MAX_FILE } from '../../../../../app/editor/video';
import './canvas.css';
import './editor.css';

export interface ShowHost { userId?: string; openPage: (id: string) => void; upload?: (file: File) => Promise<string>; toast?: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void }
type Pen = 'none' | 'laser' | 'pen';
const MIC_KEY = 'gcp-deck-mic';
const saved = () => { try { return localStorage.getItem(MIC_KEY) || ''; } catch { return ''; } };
const problem = (error: unknown) => { const name = (error as DOMException)?.name; return name === 'NotAllowedError' ? 'O aplicativo não tem permissão. Libere o acesso nos ajustes de privacidade do computador.' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'Nenhum aparelho encontrado. Conecte e tente de novo.' : name === 'NotReadableError' ? 'O aparelho está em uso por outro programa.' : 'Não foi possível abrir o aparelho.'; };

/** Janela separada para quem apresenta: notas, próximo slide e tempo. */
const SpeakerWindow: React.FC<{ onClose: () => void; onKey: (e: KeyboardEvent) => void; children: React.ReactNode }> = ({ onClose, onKey, children }) => {
    const [body, setBody] = useState<HTMLElement | null>(null), keys = useRef(onKey), end = useRef(onClose); keys.current = onKey; end.current = onClose;
    useEffect(() => {
        const win = window.open('', 'gcp-apresentador', 'popup,width=1120,height=720');
        if (!win) { end.current(); return; }
        win.document.title = 'Apresentador'; win.document.documentElement.lang = 'pt-BR'; win.document.head.replaceChildren(...[...document.head.querySelectorAll('style,link[rel="stylesheet"]')].map(el => el.cloneNode(true))); win.document.body.replaceChildren(); win.document.body.style.margin = '0'; win.document.documentElement.dataset.palette = 'ametista'; win.document.documentElement.className = 'dark'; window.dispatchEvent(new CustomEvent('gcpds:window', { detail: win }));
        const key = (e: KeyboardEvent) => keys.current(e); win.addEventListener('keydown', key); setBody(win.document.body);
        const check = setInterval(() => { if (win.closed) end.current(); }, 600);
        return () => { clearInterval(check); win.close(); };
    }, []);
    return body && createPortal(children, body);
};

export const Show: React.FC<{ data: CanvasData; title: string; pages?: Map<string, PagePreview>; startId?: string; record?: boolean; host: ShowHost; onSaved?: (recording: Recording, place?: boolean) => void; onClose: () => void }> = ({ data, title, pages, startId, record, host, onSaved, onClose }) => {
    const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), asked = useRef(false);
    // Retrato do momento em que começou: edições de colegas não interrompem quem apresenta.
    const film = useMemo(() => { const a = Film.aspect(data), wide = Math.min(record ? 1920 : 2560, Math.max(1280, Math.round(Math.max(window.innerWidth, window.innerHeight * a) * (window.devicePixelRatio || 1)))), W = Math.round(wide / 2) * 2; return new Film(data, pages, W, Math.round(W / a / 2) * 2); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    const count = film.slides.length, first = Math.max(0, film.slides.findIndex(s => s.frame.id === startId));
    const [index, setIndex] = useState(first), [ready, setReady] = useState(false), [problemText, setProblem] = useState(''), [idle, setIdle] = useState(false), [pen, setPen] = useState<Pen>('none'), [black, setBlack] = useState(false), [speaker, setSpeaker] = useState(false), [full, setFull] = useState(Boolean(document.fullscreenElement)), [embed, setEmbed] = useState<CanvasNode | null>(null), [box, setBox] = useState<Rect>({ x: 0, y: 0, w: 0, h: 0 });
    const [panel, setPanel] = useState(Boolean(record)), [mics, setMics] = useState<MediaDeviceInfo[]>([]), [mic, setMic] = useState(saved), [micOn, setMicOn] = useState(true), [cams, setCams] = useState<MediaDeviceInfo[]>([]), [cam, setCam] = useState(''), [camOn, setCamOn] = useState(false), [level, setLevel] = useState(0), [micError, setMicError] = useState(''), [rec, setRec] = useState<'off' | 'count' | 'on' | 'paused'>('off'), [countdown, setCountdown] = useState(3), [seconds, setSeconds] = useState(0), [result, setResult] = useState<{ blob: Blob; url: string; seconds: number } | null>(null), [sending, setSending] = useState(false);
    const [elapsed, setElapsed] = useState(0);
    // O desenho lê daqui, sem esperar o React.
    const live = useRef({ at: first, from: -1, start: 0, move: 0, dur: 0, type: 'none' as ReturnType<Film['transition']>['type'], dirty: true, ready: false, laser: null as null | { x: number; y: number }, ink: new Map<string, { x: number; y: number }[][]>(), drawing: false, black: false, face: null as HTMLVideoElement | null, recording: false, began: performance.now(), busy: false, captions: Boolean(data.audio?.captions), caption: '', number: '' });
    const score = useRef<Soundtrack | null>(null), muted = useRef(false), [quiet, setQuiet] = useState(false), [auto, setAuto] = useState(Boolean(data.audio?.auto) && !record), [captions, setCaptions] = useState(Boolean(data.audio?.captions));
    const sound = useRef<{ audio: AudioContext; out: MediaStreamAudioDestinationNode; meter: AnalyserNode; mic?: MediaStream; node?: MediaStreamAudioSourceNode; media: WeakSet<HTMLVideoElement> } | null>(null), recorder = useRef<{ media: MediaRecorder; chunks: Blob[]; time: number; tick: number; stop: () => void } | null>(null);
    const toast = (type: 'success' | 'error' | 'info' | 'warning', name: string, text?: string) => host.toast?.(type, name, text);

    const paint = useCallback(() => {
        const g = canvas.current?.getContext('2d'), s = live.current;
        if (!g || !s.ready) return;
        const now = performance.now(), slide = film.slides[s.at], t = (now - s.start) / 1000, playing = [...film.videos.values()].some(v => !v.paused), caption = s.captions && s.from < 0 ? captionAt(slide, t) : '';
        if (s.from < 0 && !s.dirty && caption === s.caption && !s.recording && !s.laser && !playing && !s.face && !slide?.loops && t > (slide?.intro || 0) + 0.1) return;
        s.dirty = false; s.caption = caption;
        if (s.black) { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, film.W, film.H); return; }
        if (s.from >= 0) { const k = (now - s.move) / (s.dur * 1000 || 1); if (k >= 1) { s.from = -1; s.start = now; s.dirty = true; film.park(g, s.at, 0); } else film.move(g, s.from, s.at, k, s.type); }
        else film.park(g, s.at, t);
        drawCaption(g, film.W, film.H, caption);
        const unit = film.W / 1920;
        if (s.from < 0) (s.ink.get(slide?.frame.id || '') || []).forEach(line => { g.strokeStyle = '#ef4444'; g.lineWidth = 6 * unit; g.lineCap = g.lineJoin = 'round'; g.beginPath(); line.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); });
        if (s.face && s.face.readyState >= 2) { const r = Math.min(film.W, film.H) * 0.13, x = film.W - r - 40 * unit, y = film.H - r - 40 * unit, vw = s.face.videoWidth, vh = s.face.videoHeight, k = (r * 2) / Math.min(vw, vh); g.save(); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.clip(); g.translate(x, y); g.scale(-1, 1); g.drawImage(s.face, (-vw * k) / 2, (-vh * k) / 2, vw * k, vh * k); g.restore(); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.lineWidth = 6 * unit; g.strokeStyle = '#fff'; g.stroke(); }
        if (s.laser) { const { x, y } = s.laser, glow = g.createRadialGradient(x, y, 0, x, y, 26 * unit); glow.addColorStop(0, 'rgba(255,255,255,1)'); glow.addColorStop(0.25, 'rgba(255,40,40,.95)'); glow.addColorStop(1, 'rgba(255,40,40,0)'); g.fillStyle = glow; g.fillRect(x - 30 * unit, y - 30 * unit, 60 * unit, 60 * unit); }
    }, [film]);
    const paintNow = () => { live.current.dirty = true; };

    useEffect(() => {
        let id = 0, alive = true;
        installFonts();
        if (!count) { setProblem('Não há slides para apresentar. Crie um slide ou reexiba os ocultos.'); return; }
        void (async () => { await film.prepare(); await film.keep(first); if (!alive) return; live.current.ready = true; live.current.start = live.current.began = performance.now(); setReady(true); void arrive(first, 0); })().catch(error => { console.error('[Apresentações] apresentar', error); if (alive) setProblem('Não foi possível preparar os slides. Tente novamente.'); });
        const loop = () => { paint(); id = requestAnimationFrame(loop); }; id = requestAnimationFrame(loop);
        const timer = setInterval(() => setElapsed((performance.now() - live.current.began) / 1000), 500);
        const before = document.activeElement as HTMLElement | null; root.current?.focus();
        if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().then(() => { asked.current = true; }, () => undefined);
        return () => { alive = false; cancelAnimationFrame(id); clearInterval(timer); recorder.current?.stop(); score.current?.close(); sound.current?.mic?.getTracks().forEach(track => track.stop()); void sound.current?.audio.close().catch(() => undefined); (live.current.face?.srcObject as MediaStream | null)?.getTracks().forEach(track => track.stop()); live.current.face = null; film.dispose(); if (asked.current && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); before?.focus?.(); };
    }, [film]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { const fit = () => { const el = root.current; if (!el) return; const W = el.clientWidth, H = el.clientHeight, k = Math.min(W / film.W, H / film.H), w = film.W * k, h = film.H * k; setBox({ x: (W - w) / 2, y: (H - h) / 2, w, h }); }; fit(); const watch = new ResizeObserver(fit); watch.observe(root.current!); return () => watch.disconnect(); }, [film]);

    /** Som do slide que chegou: narração, entradas e vídeos que tocam sozinhos. */
    const arrive = useCallback(async (i: number, wait: number) => {
        const slide = film.slides[i]; if (!slide) return;
        const loud = hasSound(film.slides, data.audio), auto = slide.items.filter(n => n.media?.auto && n.media.type !== 'youtube');
        if (loud) { const mix = mixer(); if (!score.current) { score.current = new Soundtrack(mix.audio, [mix.audio.destination, mix.out], data.audio); score.current.mute(muted.current); } void score.current.startMusic(); void score.current.enter(slide, wait).then(() => score.current?.prepare([film.slides[i + 1]], false)); }
        if (auto.length) setTimeout(() => { if (live.current.at === i) auto.forEach(n => playMedia(n)); }, wait * 1000 + 60);
    }, [film]); // eslint-disable-line react-hooks/exhaustive-deps
    const toggleMute = () => { muted.current = !muted.current; setQuiet(muted.current); score.current?.mute(muted.current); };
    const go = useCallback((to: number) => {
        const s = live.current;
        if (to < 0 || to >= count || s.busy || !s.ready || (to === s.at && s.from < 0)) return;
        s.busy = true;
        void film.load(to).then(() => { const { type, dur } = film.transition(to); film.videos.forEach(v => v.pause()); film.videos.clear(); setEmbed(null); Object.assign(s, { from: dur ? s.at : -1, at: to, move: performance.now(), start: performance.now(), dur, type, dirty: true }); setIndex(to); void arrive(to, dur); void film.keep(to).catch(() => undefined); }, error => { console.error('[Apresentações] slide', error); toast('error', 'Este slide não pôde ser aberto', 'Tente de novo.'); }).finally(() => { s.busy = false; });
    }, [film, count]); // eslint-disable-line react-hooks/exhaustive-deps
    const move = (by: number) => { const s = live.current; if (s.from >= 0) { s.from = -1; s.start = performance.now(); } go(s.at + by); };

    // ------------------------------------------------ som e câmera
    const mixer = useCallback(() => { if (!sound.current) { const audio = new AudioContext(), out = audio.createMediaStreamDestination(), meter = audio.createAnalyser(); meter.fftSize = 512; sound.current = { audio, out, meter, media: new WeakSet() }; } void sound.current.audio.resume(); return sound.current; }, []);
    const refresh = useCallback(async () => { const list = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) || []; setMics(list.filter(d => d.kind === 'audioinput' && d.deviceId)); setCams(list.filter(d => d.kind === 'videoinput' && d.deviceId)); }, []);
    useEffect(() => { if (!panel) return; void refresh(); navigator.mediaDevices?.addEventListener?.('devicechange', refresh); return () => navigator.mediaDevices?.removeEventListener?.('devicechange', refresh); }, [panel, refresh]);
    useEffect(() => {
        if (!panel || !micOn) return;
        let alive = true, stream: MediaStream | undefined, node: MediaStreamAudioSourceNode | undefined;
        setMicError('');
        const open = async () => {
            if (!navigator.mediaDevices?.getUserMedia) throw new Error('sem suporte');
            const ask = (id?: string) => navigator.mediaDevices.getUserMedia({ audio: { ...(id ? { deviceId: { exact: id } } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
            stream = await ask(mic).catch(error => { if (mic && (error as DOMException).name !== 'NotAllowedError') return ask(); throw error; });
            if (!alive) { stream.getTracks().forEach(track => track.stop()); return; }
            const mix = mixer(); node = mix.audio.createMediaStreamSource(stream); node.connect(mix.meter); node.connect(mix.out); mix.mic = stream; mix.node = node;
            stream.getAudioTracks()[0].onended = () => { if (alive) { setMicError('O microfone foi desconectado. Escolha outro.'); toast('warning', 'O microfone foi desconectado'); void refresh(); } };
            await refresh();
        };
        void open().catch(error => { if (alive) setMicError(problem(error)); });
        const bins = new Uint8Array(256), timer = setInterval(() => { const mix = sound.current; if (!mix) return; mix.meter.getByteTimeDomainData(bins); setLevel(Math.min(1, Math.max(...bins.map(v => Math.abs(v - 128))) / 90)); }, 90);
        return () => { alive = false; clearInterval(timer); node?.disconnect(); stream?.getTracks().forEach(track => { track.onended = null; track.stop(); }); setLevel(0); };
    }, [panel, micOn, mic]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        if (!camOn) return;
        let alive = true, stream: MediaStream | undefined;
        void navigator.mediaDevices?.getUserMedia({ video: { ...(cam ? { deviceId: { exact: cam } } : {}), width: { ideal: 1280 } } }).then(async media => { stream = media; if (!alive) { media.getTracks().forEach(track => track.stop()); return; } const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.srcObject = media; await video.play(); if (alive) { live.current.face = video; void refresh(); } }).catch(error => { if (alive) { setCamOn(false); toast('error', 'Câmera indisponível', problem(error)); } });
        return () => { alive = false; live.current.face = null; paintNow(); stream?.getTracks().forEach(track => track.stop()); };
    }, [camOn, cam]); // eslint-disable-line react-hooks/exhaustive-deps

    const playMedia = (node: CanvasNode, toggle = false) => {
        const known = film.videos.get(node.id);
        if (known) { if (toggle && !known.paused) known.pause(); else void known.play(); paintNow(); return; }
        const video = document.createElement('video'); video.crossOrigin = 'anonymous'; video.playsInline = true; video.src = node.media!.src; film.videos.set(node.id, video);
        const mix = mixer(), source = mix.audio.createMediaElementSource(video); source.connect(mix.audio.destination); source.connect(mix.out);
        void video.play().catch(() => { film.videos.delete(node.id); toast('error', 'Este arquivo não pôde ser tocado'); });
    };
    // Passar sozinha: cada slide fica o mesmo tempo que ficaria no vídeo.
    const autoRef = useRef(() => undefined as void);
    autoRef.current = () => { const s = live.current; if (!auto || !s.ready || s.from >= 0 || s.busy || s.black || s.drawing || embed || rec === 'count' || rec === 'paused' || [...film.videos.values()].some(v => !v.paused)) return; if ((performance.now() - s.start) / 1000 >= stayOf(film.slides[s.at])) { if (s.at < count - 1) go(s.at + 1); else { setAuto(false); score.current?.endMusic(3); } } };
    useEffect(() => { if (!auto) return; const timer = setInterval(() => autoRef.current(), 200); return () => clearInterval(timer); }, [auto]);
    useEffect(() => { live.current.captions = captions; paintNow(); }, [captions]);

    // ------------------------------------------------ gravação
    const begin = () => {
        const type = videoType();
        if (!type || !canvas.current) { toast('error', 'A gravação de vídeo não está disponível', 'Atualize o aplicativo e tente de novo.'); setRec('off'); return; }
        const mix = mixer(), stream = canvas.current.captureStream(30), media = new MediaRecorder(new MediaStream([...stream.getVideoTracks(), ...mix.out.stream.getAudioTracks()]), { mimeType: type, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 160_000 }), chunks: Blob[] = [];
        const session = { media, chunks, time: 0, tick: performance.now(), stop: () => { if (media.state !== 'inactive') media.stop(); } };
        const end = ticker(30, () => { const now = performance.now(); if (media.state === 'recording') session.time += (now - session.tick) / 1000; session.tick = now; setSeconds(Math.floor(session.time)); if (document.hidden) paint(); });
        media.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        media.onerror = () => { toast('error', 'A gravação foi interrompida', 'O que já foi gravado será guardado.'); session.stop(); };
        media.onstop = () => { end(); stream.getTracks().forEach(track => track.stop()); live.current.recording = false; recorder.current = null; setRec('off'); const blob = new Blob(chunks, { type: type.split(';')[0] }); if (blob.size) setResult({ blob, url: URL.createObjectURL(blob), seconds: Math.round(session.time) }); };
        recorder.current = session; live.current.recording = true; live.current.start = performance.now(); media.start(1000); void arrive(live.current.at, 0); setSeconds(0); setRec('on');
    };
    useEffect(() => { if (rec !== 'count') return; if (countdown <= 0) { begin(); return; } const timer = setTimeout(() => setCountdown(countdown - 1), 900); return () => clearTimeout(timer); }, [rec, countdown]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { if (rec !== 'on' && rec !== 'paused' && !result) return; const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [rec, result]);
    useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);
    const pause = () => { const media = recorder.current?.media; if (!media) return; if (media.state === 'recording') { media.pause(); setRec('paused'); } else { media.resume(); setRec('on'); } };
    const extension = result?.blob.type.includes('mp4') ? 'mp4' : 'webm', name = `${safeName(title)} - gravação.${extension}`;
    const store = async (place?: boolean) => { if (!result || !host.upload) return; setSending(true); try { const url = await host.upload(new File([result.blob], name, { type: result.blob.type })); if (url) { onSaved?.({ id: uid('r'), url, name, seconds: result.seconds, createdAt: new Date().toISOString(), by: host.userId || '' }, place); if (!place) toast('success', 'Gravação guardada', 'Ela fica em Exportar, junto com a apresentação.'); setResult(null); } } finally { setSending(false); } };
    const leave = () => { if (rec === 'on' || rec === 'paused') { recorder.current?.stop(); return; } if (result && !window.confirm('A gravação ainda não foi baixada nem guardada. Sair e descartar?')) return; onClose(); };
    const leaveRef = useRef(leave); leaveRef.current = leave;
    // Abrir a outra janela tira o navegador da tela cheia: a apresentação continua, e volta à tela cheia pelo botão.
    const speakerRef = useRef(speaker); speakerRef.current = speaker;
    useEffect(() => { const change = () => { const on = Boolean(document.fullscreenElement); setFull(on); if (!on && asked.current) { asked.current = false; if (!live.current.recording && !speakerRef.current) leaveRef.current(); } }; document.addEventListener('fullscreenchange', change); return () => document.removeEventListener('fullscreenchange', change); }, []);
    const toggleFull = () => { if (document.fullscreenElement) { asked.current = false; void document.exitFullscreen(); } else document.documentElement.requestFullscreen?.().then(() => { asked.current = true; }, () => undefined); };

    // ------------------------------------------------ teclado e ponteiro
    const key = (e: KeyboardEvent) => {
        if ((e.target as HTMLElement)?.closest?.('input,select,textarea,video') || e.ctrlKey || e.metaKey) return;
        const s = live.current, k = e.key.toLowerCase(), act = (run: () => void) => { e.preventDefault(); e.stopPropagation(); run(); };
        if (/^\d$/.test(k)) { s.number += k; return; }
        if (k === 'enter' && s.number) { const to = Number(s.number) - 1; s.number = ''; act(() => go(to)); return; }
        s.number = '';
        if (k === ' ' && (e.target as HTMLElement)?.closest?.('button')) return;
        if (['arrowright', 'arrowdown', 'pagedown', ' ', 'n'].includes(k)) act(() => move(1)); else if (['arrowleft', 'arrowup', 'pageup', 'backspace'].includes(k)) act(() => move(-1)); else if (k === 'home') act(() => go(0)); else if (k === 'end') act(() => go(count - 1));
        else if (k === 'escape') act(() => { if (embed) setEmbed(null); else if (pen !== 'none') setPen('none'); else leave(); }); else if (k === 'b' || k === '.') act(() => setBlack(v => !v)); else if (k === 'l') act(() => setPen(p => (p === 'laser' ? 'none' : 'laser'))); else if (k === 'd') act(() => setPen(p => (p === 'pen' ? 'none' : 'pen'))); else if (k === 'f') act(toggleFull); else if (k === 's') act(() => setSpeaker(v => !v)); else if (k === 'm') act(toggleMute); else if (k === 'c') act(() => setCaptions(v => !v)); else if (k === 'p') act(() => setAuto(v => !v));
    };
    const keyRef = useRef(key); keyRef.current = key;
    useEffect(() => { const run = (e: KeyboardEvent) => keyRef.current(e); window.addEventListener('keydown', run, true); return () => window.removeEventListener('keydown', run, true); }, []);
    useEffect(() => { live.current.black = black; if (pen !== 'laser') live.current.laser = null; paintNow(); }, [black, pen]);
    const rest = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const wake = () => { setIdle(false); clearTimeout(rest.current); rest.current = setTimeout(() => setIdle(true), 2600); };
    useEffect(() => { wake(); return () => clearTimeout(rest.current); }, []);
    const point = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * film.W, y: ((e.clientY - r.top) / r.height) * film.H }; };
    const down = useRef<{ x: number; y: number } | null>(null), [hand, setHand] = useState(false);
    const press = (e: React.PointerEvent) => { if (e.button) return; down.current = { x: e.clientX, y: e.clientY }; if (pen !== 'pen') return; const id = film.slides[live.current.at].frame.id, lines = live.current.ink.get(id) || []; lines.push([point(e)]); live.current.ink.set(id, lines); live.current.drawing = true; e.currentTarget.setPointerCapture(e.pointerId); };
    const hover = (e: React.PointerEvent) => { wake(); const p = point(e); if (pen === 'laser') live.current.laser = p; if (live.current.drawing) { live.current.ink.get(film.slides[live.current.at].frame.id)?.at(-1)?.push(p); paintNow(); } if (pen === 'none') setHand(Boolean(film.hit(live.current.at, p.x, p.y))); };
    const release = (e: React.PointerEvent) => {
        const from = down.current; down.current = null;
        if (live.current.drawing) { live.current.drawing = false; return; }
        if (!from || pen === 'pen') return;
        const dx = e.clientX - from.x;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - from.y)) { move(dx < 0 ? 1 : -1); return; }
        if (Math.abs(dx) > 8) return;
        const p = point(e), node = film.hit(live.current.at, p.x, p.y);
        if (!node) { if (pen === 'none') move(p.x < film.W * 0.2 ? -1 : 1); return; }
        if (node.kind === 'media' && node.media) {
            if (node.media.type === 'youtube') { setEmbed(node); return; }
            playMedia(node, true);
            return;
        }
        if (node.kind === 'page' && node.pageId) { host.openPage(node.pageId); return; }
        if (node.link?.type === 'file') void openFile(node.link.target, toast); else if (node.link?.type === 'slide') { const to = film.slides.findIndex(s => s.frame.id === node.link!.target); if (to >= 0) go(to); else toast('info', 'O slide deste link está oculto ou foi excluído'); } else if (node.link?.type === 'page') { const to = film.slides.findIndex(s => s.frame.id === node.link!.target); if (to >= 0) go(to); else host.openPage(node.link.target); } else { const url = externalUrl(node.link); if (url) window.open(url, '_blank', 'noopener,noreferrer'); }
    };

    const timer = data.present?.timer, limit = (timer?.minutes || 0) * 60, left = limit - elapsed, time = timer?.mode === 'down' && limit ? `${left < 0 ? '−' : ''}${clock(Math.abs(left))}` : clock(elapsed), slide = film.slides[index], after = film.slides[index + 1], place = embed && slide ? film.place(index, embed) : null, showBar = !idle || panel || rec === 'count' || Boolean(problemText);
    const thumb = (i: number) => <Thumb nodes={film.auto ? film.slides[i].items : slideItems(data.nodes, film.slides[i].frame)} edges={data.edges} frame={film.slides[i].frame} ctx={{ pages }} scope={`s${i}`} />;
    const layer = <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Apresentando ${title}`} className={`lz lz-show${idle && !panel ? ' idle' : ''}`} onPointerMove={wake}>
        <canvas ref={canvas} width={film.W} height={film.H} className="lz-screen" style={{ left: box.x, top: box.y, width: box.w, height: box.h, cursor: pen === 'laser' ? 'none' : pen === 'pen' ? 'crosshair' : hand ? 'pointer' : 'default' }} onPointerDown={press} onPointerMove={hover} onPointerUp={release} onPointerLeave={() => { live.current.laser = null; paintNow(); }} />
        <span className="sr-only" aria-live="polite">{slide ? `Slide ${index + 1} de ${count}. ${slideName(slide.frame, index)}` : ''}</span>
        {!ready && !problemText && <div className="lz-showmsg"><Loader2 size={34} className="animate-spin" /><p>Preparando os slides…</p></div>}
        {problemText && <div className="lz-showmsg"><p role="alert">{problemText}</p><button type="button" className="btn primary" onClick={onClose}>Voltar</button></div>}
        {embed && place && <div className="lz-embed" style={{ left: box.x + place.x * box.w, top: box.y + place.y * box.h, width: place.w * box.w, height: place.h * box.h }}><iframe title="Vídeo do YouTube" src={`https://www.youtube-nocookie.com/embed/${youtubeId(embed.media!.src)}?autoplay=1`} allow="autoplay; encrypted-media; fullscreen" /><button type="button" className="icon-btn" aria-label="Fechar vídeo" onClick={() => setEmbed(null)}><X size={16} /></button></div>}
        {rec === 'count' && <div className="lz-count3" aria-live="assertive">{countdown || ''}</div>}
        {panel && !result && <aside className="lz-recpanel" aria-label="Gravação"><div className="row"><b className="grow">Gravar com narração</b>{rec === 'off' && <button type="button" className="icon-btn sm" aria-label="Fechar gravação" onClick={() => { setPanel(false); setCamOn(false); }}><X size={16} /></button>}</div>
            {rec === 'off' ? <>
                <div className="row"><button type="button" className="tb" aria-pressed={micOn} title={micOn ? 'Desligar microfone' : 'Ligar microfone'} aria-label={micOn ? 'Desligar microfone' : 'Ligar microfone'} onClick={() => setMicOn(!micOn)}>{micOn ? <Mic size={17} /> : <MicOff size={17} />}</button><select className="input grow" aria-label="Microfone" disabled={!micOn} value={mics.some(d => d.deviceId === mic) ? mic : ''} onChange={e => { setMic(e.target.value); try { localStorage.setItem(MIC_KEY, e.target.value); } catch { /* vale nesta sessão */ } }}><option value="">Microfone padrão</option>{mics.filter(d => d.label && d.deviceId !== 'default').map(d => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select></div>
                {micOn && <div className="lz-meter" role="meter" aria-label="Nível do microfone" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}><i style={{ width: `${level * 100}%` }} /></div>}{micOn && micError && <p className="lz-warn" role="alert">{micError}</p>}
                <div className="row"><button type="button" className="tb" aria-pressed={camOn} title={camOn ? 'Desligar câmera' : 'Ligar câmera'} aria-label={camOn ? 'Desligar câmera' : 'Ligar câmera'} onClick={() => setCamOn(!camOn)}>{camOn ? <Camera size={17} /> : <CameraOff size={17} />}</button><select className="input grow" aria-label="Câmera" disabled={!camOn} value={cam} onChange={e => setCam(e.target.value)}><option value="">{camOn ? 'Câmera padrão' : 'Sem câmera'}</option>{cams.filter(d => d.label).map(d => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select></div>
                <button type="button" className="btn primary" disabled={!ready} onClick={() => { mixer(); setCountdown(3); setRec('count'); }}><Circle size={15} fill="currentColor" />Começar a gravar</button><p className="lz-sub">Só o slide{camOn ? ' e a sua câmera entram' : ' entra'} no vídeo. Estes controles não aparecem.</p>
            </> : <div className="row"><span className={`lz-recdot${rec === 'on' ? ' on' : ''}`} /><b className="grow" style={{ whiteSpace: "nowrap" }}>{rec === 'paused' ? 'Pausado' : 'Gravando'} {clock(seconds)}</b>{micOn && <div className="lz-meter" style={{ width: 60 }}><i style={{ width: `${level * 100}%` }} /></div>}<button type="button" className="tb" aria-label={rec === 'paused' ? 'Continuar' : 'Pausar'} title={rec === 'paused' ? 'Continuar' : 'Pausar'} disabled={rec === 'count'} onClick={pause}>{rec === 'paused' ? <Play size={16} /> : <Pause size={16} />}</button><button type="button" className="btn primary sm" disabled={rec === 'count'} onClick={() => recorder.current?.stop()}><Square size={13} fill="currentColor" />Terminar</button></div>}
        </aside>}
        {result && <div className="lz-result"><div className="lz-resultbox"><b>Gravação pronta · {clock(result.seconds)}</b><video src={result.url} controls playsInline /><div className="row"><button type="button" className="btn ghost sm danger" disabled={sending} onClick={() => setResult(null)}><Trash2 size={15} />Descartar</button><span className="grow" /><button type="button" className="btn ghost sm" onClick={() => void downloadOrShareFile(result.blob, name)}><Download size={15} />Baixar</button>{host.upload && onSaved && <><button type="button" className="btn ghost sm" disabled={sending || result.blob.size > MAX_FILE} title="Fica em Exportar, sem entrar nos slides" onClick={() => void store()}><Save size={15} />Só guardar</button><button type="button" className="btn primary sm" disabled={sending || result.blob.size > MAX_FILE} title={result.blob.size > MAX_FILE ? 'Acima de 1 GB: baixe o arquivo' : undefined} onClick={() => void store(true)}>{sending ? <Loader2 size={15} className="animate-spin" /> : <SquarePlus size={15} />}Colocar em um novo slide</button></>}</div></div></div>}
        <div className={`lz-showbar${showBar ? '' : ' off'}`} role="toolbar" aria-label="Controles da apresentação">
            <button type="button" className="tb" disabled={index === 0} aria-label="Anterior" title="Anterior" onClick={() => move(-1)}><ChevronLeft size={19} /></button><span className="lz-count">{index + 1} / {count}</span><button type="button" className="tb" disabled={index >= count - 1} aria-label="Próximo" title="Próximo" onClick={() => move(1)}><ChevronRight size={19} /></button><i />
            {timer?.mode !== 'off' && <span className={`lz-time${timer?.mode === 'down' && limit && left < 60 ? ' late' : ''}`}>{time}</span>}
            <button type="button" className={`tb${pen === 'none' ? ' on' : ''}`} aria-label="Ponteiro" title="Ponteiro" onClick={() => setPen('none')}><MousePointer2 size={17} /></button><button type="button" className={`tb${pen === 'laser' ? ' on' : ''}`} aria-label="Laser" title="Laser (L)" onClick={() => setPen('laser')}><Target size={17} /></button><button type="button" className={`tb${pen === 'pen' ? ' on' : ''}`} aria-label="Caneta" title="Caneta (D)" onClick={() => setPen('pen')}><Pencil size={17} /></button><button type="button" className="tb" aria-label="Apagar os riscos deste slide" title="Apagar os riscos deste slide" onClick={() => { live.current.ink.delete(slide?.frame.id || ''); paintNow(); }}><Eraser size={17} /></button><i />
            {hasSound(film.slides, data.audio) && <button type="button" className={`tb${quiet ? ' on' : ''}`} aria-pressed={quiet} aria-label={quiet ? 'Ligar o som' : 'Silenciar'} title={quiet ? 'Ligar o som (M)' : 'Silenciar (M)'} onClick={toggleMute}>{quiet ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>}{film.slides.some(s => s.frame.voice?.text || s.items.some(n => n.voice?.text)) && <button type="button" className={`tb${captions ? ' on' : ''}`} aria-pressed={captions} aria-label="Legendas" title="Legendas da narração (C)" onClick={() => setCaptions(!captions)}><Captions size={18} /></button>}<button type="button" className={`tb${auto ? ' on' : ''}`} aria-pressed={auto} aria-label="Passar sozinha" title="Passar os slides sozinha (P)" onClick={() => setAuto(!auto)}>{auto ? <Pause size={17} /> : <Play size={17} />}</button><button type="button" className={`tb${panel ? ' on' : ''}`} aria-label="Gravar" title="Gravar com narração" onClick={() => rec === 'off' && setPanel(!panel)}><Video size={17} /></button><button type="button" className={`tb${speaker ? ' on' : ''}`} aria-label="Janela do apresentador" title="Janela do apresentador, com notas (S)" onClick={() => setSpeaker(!speaker)}><MonitorSpeaker size={17} /></button><button type="button" className="tb" aria-label={full ? 'Sair da tela cheia' : 'Tela cheia'} title={full ? 'Sair da tela cheia (F)' : 'Tela cheia (F)'} onClick={toggleFull}>{full ? <Minimize size={17} /> : <Maximize size={17} />}</button><button type="button" className="tb" aria-label="Encerrar" title="Encerrar (Esc)" onClick={leave}><X size={18} /></button>
        </div>
        {speaker && slide && <SpeakerWindow onClose={() => setSpeaker(false)} onKey={key}><div className="lz lz-speaker"><div><small>Agora · {index + 1} de {count}</small>{thumb(index)}<div className="row"><button type="button" className="btn ghost" disabled={!index} onClick={() => move(-1)}><ChevronLeft size={18} />Anterior</button><button type="button" className="btn primary grow" disabled={index >= count - 1} onClick={() => move(1)}>Próximo<ChevronRight size={18} /></button></div></div><div><div className="row"><b className={`big${timer?.mode === 'down' && limit && left < 60 ? ' late' : ''}`}>{time}</b><span className="grow" /><span>{new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}</span><button type="button" className="btn ghost sm" onClick={() => { live.current.began = performance.now(); setElapsed(0); }}>Zerar</button></div><small>A seguir</small>{after ? thumb(index + 1) : <p>Fim da apresentação.</p>}<small>Notas</small><div className="notes">{slide.frame.notes || 'Sem notas neste slide.'}</div></div></div></SpeakerWindow>}
    </div>;
    return createPortal(layer, document.body);
};
