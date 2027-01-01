/** Vídeos nos slides: capa de verdade no lugar do quadro preto, e as gravações abertas dentro do aplicativo. */
import React, { useState } from 'react';
import { Download, Loader2, SquarePlus } from 'lucide-react';
import { uid, type CanvasNode, type Recording } from '../../engine/components/workspace/Presentations/canvas/types';
import { Modal } from '../../engine/components/workspace/Presentations/canvas/ui';
import { downloadOrShareFile } from '../../engine/utils/mobileExport';
import './editor.css';

export const MAX_FILE = 1024 ** 3;
type Upload = (file: File) => Promise<string>;
export interface Film { w: number; h: number; poster?: string }
const once = (video: HTMLVideoElement, event: string, ms = 10_000) => new Promise<void>((done, fail) => { const timer = setTimeout(() => fail(new Error('demorou')), ms); video.addEventListener(event, () => { clearTimeout(timer); done(); }, { once: true }); video.addEventListener('error', () => { clearTimeout(timer); fail(video.error || new Error('vídeo')); }, { once: true }); });
/** Tamanho e capa do vídeo. A capa sai do começo, depois da entrada dos elementos. Null: o arquivo não toca aqui. */
export const filmOf = async (src: string, upload: Upload): Promise<Film | null> => {
    const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.preload = 'auto'; video.crossOrigin = 'anonymous';
    try {
        const loaded = once(video, 'loadeddata'); video.src = src; await loaded; const w = video.videoWidth, h = video.videoHeight; if (!w || !h) return null;
        const moved = once(video, 'seeked', 5000); video.currentTime = Number.isFinite(video.duration) ? Math.min(1.5, video.duration / 2) : 0.1; await moved.catch(() => undefined);
        const k = Math.min(1, 1280 / w), canvas = document.createElement('canvas'); canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', 0.86)), poster = blob ? await upload(new File([blob], 'capa-do-video.jpg', { type: 'image/jpeg' })) : ''; return { w, h, ...(poster ? { poster } : {}) };
    } catch (error) { console.warn('[Apresentações] capa do vídeo', error); return null; } finally { video.removeAttribute('src'); video.load(); }
};
/** Vídeo ocupando o slide, sem cortar. */
export const filmNode = (item: Pick<Recording, 'url' | 'name'>, film: Film | null, page: { x: number; y: number; w: number; h: number }): CanvasNode => { const size = film || { w: 16, h: 9 }, k = Math.min(page.w / size.w, page.h / size.h), w = size.w * k, h = size.h * k; return { id: uid('n'), kind: 'media', x: page.x + (page.w - w) / 2, y: page.y + (page.h - h) / 2, w, h, color: '#ffffff', media: { type: 'video', src: item.url, name: item.name.replace(/\.\w+$/, ''), poster: film?.poster } }; };

export const RecordingDialog: React.FC<{ item: Recording; onClose: () => void; onPlace: (item: Recording) => Promise<void> }> = ({ item, onClose, onPlace }) => {
    const [busy, setBusy] = useState(false), [broken, setBroken] = useState(false);
    return <Modal open width={820} title="Gravação guardada" onClose={onClose} footer={<><button type="button" className="btn ghost" disabled={broken} onClick={() => void fetch(item.url).then(r => { if (!r.ok) throw new Error(); return r.blob(); }).then(blob => downloadOrShareFile(blob, item.name)).catch(() => setBroken(true))}><Download size={16} />Baixar</button><span className="grow" /><button type="button" className="btn ghost" onClick={onClose}>Fechar</button><button type="button" className="btn primary" disabled={busy || broken} onClick={() => { setBusy(true); void onPlace(item).finally(() => setBusy(false)); }}>{busy ? <Loader2 size={16} className="animate-spin" /> : <SquarePlus size={16} />}Colocar em um novo slide</button></>}>
        {broken ? <p role="alert">O arquivo desta gravação não foi encontrado neste computador.</p> : <video className="lk-video" src={item.url} controls playsInline autoFocus onError={() => setBroken(true)} />}</Modal>;
};
