/** Toca trilha, narração e sons dos elementos: ao apresentar, ao gravar e no vídeo exportado, com o mesmo relógio. */
import type { FilmSlide } from './film';
import { findSound, PREFIX, RATE, renderEffect, renderSong, type Pcm } from './soundBank';
import { speechesOf, type Speech } from './speech';
import type { Clip, DeckAudio } from './types';

const ready = new Map<string, Promise<AudioBuffer>>();
const order: string[] = [];
export const pcmBuffer = ({ left, right }: Pcm) => { const buffer = new AudioBuffer({ length: left.length, numberOfChannels: 2, sampleRate: RATE }); buffer.copyToChannel(left as Float32Array<ArrayBuffer>, 0); buffer.copyToChannel(right as Float32Array<ArrayBuffer>, 1); return buffer; };
export const decode = (data: ArrayBuffer) => new OfflineAudioContext(2, 1, RATE).decodeAudioData(data);
const KEEP = 24;
/** O som pronto para tocar. Cada um é preparado uma vez; os menos usados saem da memória. */
export const loadSound = (src: string): Promise<AudioBuffer> => {
    const known = ready.get(src);
    if (known) { order.splice(order.indexOf(src), 1); order.push(src); return known; }
    const item = findSound(src);
    const made = src.startsWith(PREFIX) ? (item ? item.kind === 'music' ? renderSong(item.id).then(pcmBuffer) : Promise.resolve().then(() => pcmBuffer(renderEffect(item.id))) : Promise.reject(new Error('SOM_DESCONHECIDO')))
        : fetch(src).then(r => { if (!r.ok) throw new Error(`SOM_${r.status}`); return r.arrayBuffer(); }).then(decode);
    ready.set(src, made); order.push(src);
    while (order.length > KEEP) ready.delete(order.shift()!);
    made.catch(() => { ready.delete(src); const at = order.indexOf(src); if (at >= 0) order.splice(at, 1); });
    return made;
};
/** Guarda na memória um som que não tem endereço, como a trilha escolhida só para um vídeo. */
export const holdSound = (buffer: AudioBuffer) => { const src = `local:${Math.random().toString(36).slice(2)}`; ready.set(src, Promise.resolve(buffer)); order.push(src); return src; };

/** Arquivo WAV de um som, em mono: toca em qualquer navegador e programa. */
export const toWav = async (buffer: AudioBuffer, rate = 24000): Promise<Blob> => {
    const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(buffer.duration * rate)), rate), source = offline.createBufferSource(); source.buffer = buffer; source.connect(offline.destination); source.start();
    return wavOf((await offline.startRendering()).getChannelData(0), rate);
};
/** Arquivo WAV de um canal, em bytes. */
export const wavBytes = (samples: Float32Array, rate: number) => {
    const view = new DataView(new ArrayBuffer(44 + samples.length * 2)), text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, samples.length * 2, true);
    samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
    return view.buffer as ArrayBuffer;
};
export const wavOf = (samples: Float32Array, rate: number) => new Blob([wavBytes(samples, rate)], { type: 'audio/wav' });

// ---------------------------------------------------------------- o que toca em cada slide
export interface Cue { clip: Clip; /** Segundos depois de o slide chegar; negativo: junto com a transição. */ at: number; kind: 'voice' | 'effect' }
type Page = Pick<FilmSlide, 'frame' | 'items' | 'motions'>;
const talks = new WeakMap<Page, Speech[]>();
/** Falas do slide, com a hora de cada uma. */
export const talkOf = (slide: Page): Speech[] => { let list = talks.get(slide); if (!list) { list = speechesOf(slide.frame, slide.items, n => slide.motions.get(n.id)?.delay ?? n.animDelay ?? 0.25); talks.set(slide, list); } return list; };
export const cuesOf = (slide: Page): Cue[] => [
    ...(slide.frame.sound ? [{ clip: slide.frame.sound, at: slide.frame.sound.delay || -1, kind: 'effect' as const }] : []),
    ...talkOf(slide).map(({ clip, at }) => ({ clip, at, kind: 'voice' as const })),
    ...slide.items.flatMap(n => (n.sound && n.kind !== 'frame' ? [{ clip: n.sound, at: (slide.motions.get(n.id)?.delay ?? n.animDelay ?? 0.25) + (n.sound.delay || 0), kind: 'effect' as const }] : [])),
];
/** Quanto o slide fica na tela: o tempo escolhido, sem cortar entradas, narração nem vídeos. */
export const stayOf = (slide: FilmSlide, seconds = 5, media = 0) => { const last = talkOf(slide).at(-1); return Math.max(slide.frame.hold || seconds, slide.intro + 0.8, last ? last.at + last.seconds + 0.7 : 0, media ? media + 0.5 : 0); };
export const hasSound = (slides: FilmSlide[], audio?: DeckAudio) => Boolean(audio?.music) || slides.some(s => cuesOf(s).length);

// ---------------------------------------------------------------- legendas
/** Divide a fala em trechos curtos, cada um com a sua vez. */
export const captionParts = (text: string, size = 84): { text: string; from: number; to: number }[] => {
    const parts: string[] = [];
    text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?…;:])\s+/).filter(Boolean).forEach(sentence => { const count = Math.ceil(sentence.length / size), goal = sentence.length / count; let line = ''; sentence.split(' ').forEach(word => { if (line && `${line} ${word}`.length > Math.min(size, goal + 8)) { parts.push(line); line = word; } else line = line ? `${line} ${word}` : word; }); if (line) parts.push(line); });
    const weight = parts.map(p => p.length + 6), total = weight.reduce((a, b) => a + b, 0) || 1; let at = 0;
    return parts.map((p, i) => { const from = at / total; at += weight[i]; return { text: p, from, to: at / total }; });
};
/** Legenda da fala que está tocando `t` segundos depois de o slide chegar. */
export const captionAt = (slide: Page | undefined, t: number) => { const now = slide && talkOf(slide).find(s => t >= s.at && t < s.at + s.seconds); if (!now?.clip.text) return ''; const k = (t - now.at) / now.seconds; return captionParts(now.clip.text).find(p => k >= p.from && k < p.to)?.text || ''; };
export const drawCaption = (g: CanvasRenderingContext2D, W: number, H: number, text: string) => {
    if (!text) return;
    const size = Math.round(Math.min(W, H) * 0.042); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.font = `600 ${size}px Inter, "Helvetica Neue", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const lines: string[] = []; let line = ''; text.split(' ').forEach(word => { if (line && g.measureText(`${line} ${word}`).width > W * 0.78) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word; }); if (line) lines.push(line);
    const gap = size * 1.34, pad = size * 0.5, w = Math.max(...lines.map(l => g.measureText(l).width)) + pad * 2.4, h = lines.length * gap + pad * 1.2, y = H - h - H * 0.05;
    g.fillStyle = 'rgba(8,10,20,.78)'; g.beginPath(); g.roundRect((W - w) / 2, y, w, h, size * 0.4); g.fill(); g.fillStyle = '#fff'; lines.forEach((l, i) => g.fillText(l, W / 2, y + pad * 0.6 + gap * (i + 0.5))); g.restore();
};

// ---------------------------------------------------------------- mesa de som
const FADE = 0.18;
/** Volume que sobra para a música e para os efeitos durante a fala. */
const BALANCE = { off: [1, 1], soft: [0.5, 0.72], medium: [0.28, 0.5], strong: [0.13, 0.3] } as const;
const PAUSE = 1.1;
/** Trechos em que há fala, em segundos. Pausas curtas contam como fala; nas longas, a música volta a subir. */
export const speechSpans = (samples: Float32Array, rate: number): [number, number][] => {
    const step = Math.round(rate * 0.05), levels: number[] = [];
    for (let i = 0; i < samples.length; i += step) { let sum = 0; const end = Math.min(samples.length, i + step); for (let k = i; k < end; k++) sum += samples[k] ** 2; levels.push(Math.sqrt(sum / (end - i))); }
    const loud = [...levels].sort((a, b) => b - a)[Math.floor(levels.length * 0.1)] || 0, limit = Math.max(0.004, loud * 0.16), spans: [number, number][] = [];
    levels.forEach((level, i) => { if (level < limit) return; const from = i * 0.05, last = spans[spans.length - 1]; if (last && from - last[1] < PAUSE) last[1] = from + 0.05; else spans.push([from, from + 0.05]); });
    return spans.filter(([a, b]) => b - a >= 0.15);
};
export class Soundtrack {
    private music?: { source: AudioBufferSourceNode; fade: GainNode; duck: GainNode }; private playing: { source: AudioBufferSourceNode; gain: GainNode }[] = []; private master: GainNode; private effects: GainNode; private turn = 0;
    /** Sons que não abriram: o resto continua. */
    missing = new Set<string>();
    constructor(private audio: AudioContext, outs: AudioNode[], private deck: DeckAudio | undefined) { this.master = audio.createGain(); outs.forEach(out => this.master.connect(out)); this.effects = audio.createGain(); this.effects.connect(this.master); }
    private load(clip: Clip) { return loadSound(clip.src).catch(error => { if (!this.missing.has(clip.src)) console.error('[Apresentações] som', error); this.missing.add(clip.src); return null; }); }
    /** Deixa prontos os sons dos slides dados. */
    async prepare(slides: (FilmSlide | undefined)[], music = true) { await Promise.all([...(music && this.deck?.music ? [this.load(this.deck.music)] : []), ...slides.flatMap(s => (s ? cuesOf(s).map(c => this.load(c.clip)) : []))]); }
    mute(off: boolean) { this.master.gain.setTargetAtTime(off ? 0 : 1, this.audio.currentTime, 0.03); }
    async startMusic() {
        const clip = this.deck?.music; if (!clip || this.music) return;
        const buffer = await this.load(clip); if (!buffer || this.music || this.audio.state === 'closed') return;
        const { audio } = this, source = audio.createBufferSource(), fade = audio.createGain(), duck = audio.createGain(), now = audio.currentTime;
        source.buffer = buffer; source.loop = true; fade.gain.setValueAtTime(0, now); fade.gain.linearRampToValueAtTime(clip.volume ?? 0.5, now + 1.2); source.connect(fade).connect(duck).connect(this.master); source.start(now + 0.02); this.music = { source, fade, duck };
    }
    /** Abaixa a trilha até sumir, no tempo dado. */
    endMusic(seconds = 2, wait = 0) { const m = this.music; if (!m) return; const { audio } = this, at = audio.currentTime + wait, value = this.deck?.music?.volume ?? 0.5; m.fade.gain.cancelScheduledValues(audio.currentTime); m.fade.gain.setValueAtTime(value, at); m.fade.gain.linearRampToValueAtTime(0, at + seconds); m.source.stop(at + seconds + 0.05); this.music = undefined; }
    /** Encerra com suavidade o que ainda toca do slide anterior. */
    leave() { this.turn++; const now = this.audio.currentTime; this.playing.forEach(({ source, gain }) => { gain.gain.cancelScheduledValues(now); gain.gain.setValueAtTime(gain.gain.value, now); gain.gain.linearRampToValueAtTime(0, now + FADE); try { source.stop(now + FADE + 0.02); } catch { /* ainda não tinha começado */ } }); this.playing = []; [this.music?.duck.gain, this.effects.gain].forEach(level => { if (!level) return; level.cancelScheduledValues(now); level.setValueAtTime(level.value, now); level.setTargetAtTime(1, now, 0.25); }); }
    /** Abaixa música e efeitos nos trechos de fala, no relógio do som, e sobe nas pausas. */
    private balance(spans: [number, number][]) {
        const [music, effects] = BALANCE[this.deck?.balance || 'medium'], now = this.audio.currentTime;
        ([[this.music?.duck.gain, music], [this.effects.gain, effects]] as const).forEach(([level, low]) => { if (!level || low === 1) return; level.cancelScheduledValues(now); level.setValueAtTime(level.value, now); spans.forEach(([from, to]) => { if (to < now) return; level.setTargetAtTime(low, Math.max(now, from - 0.3), 0.12); level.setTargetAtTime(1, Math.max(now, to + 0.15), 0.35); }); });
    }
    /** Chegada a um slide. `wait` é o tempo da transição até ele parar na tela. */
    async enter(slide: FilmSlide, wait: number) {
        this.leave(); const turn = this.turn, start = this.audio.currentTime + 0.02, cues = cuesOf(slide); if (!cues.length) return;
        const buffers = await Promise.all(cues.map(c => this.load(c.clip))); if (turn !== this.turn || this.audio.state === 'closed') return;
        const now = this.audio.currentTime, spoken: [number, number][] = [];
        cues.forEach(({ clip, at, kind }, i) => {
            const buffer = buffers[i]; if (!buffer) return;
            const source = this.audio.createBufferSource(), gain = this.audio.createGain(), when = at < 0 ? start : start + wait + at, late = Math.max(0, now - when);
            if (late >= buffer.duration) return;
            source.buffer = buffer; gain.gain.value = clip.volume ?? (kind === 'voice' ? 1 : 0.7); source.connect(gain).connect(kind === 'voice' ? this.master : this.effects); source.start(Math.max(now, when), late); this.playing.push({ source, gain });
            if (kind === 'voice') spoken.push(...speechSpans(buffer.getChannelData(0), buffer.sampleRate).map(([from, to]): [number, number] => [when + from, when + to]));
        });
        // Falas seguidas contam como uma só: a música não sobe e desce no intervalo curto entre elas.
        if (spoken.length) this.balance(spoken.sort((a, b) => a[0] - b[0]).reduce<[number, number][]>((all, [from, to]) => { const last = all[all.length - 1]; if (last && from - last[1] < PAUSE) last[1] = Math.max(last[1], to); else all.push([from, to]); return all; }, []));
    }
    close() { this.leave(); this.endMusic(0.1); setTimeout(() => this.master.disconnect(), 400); }
}
