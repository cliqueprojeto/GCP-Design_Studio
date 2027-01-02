/**
 * Biblioteca de sons da apresentação: músicas e efeitos compostos e tocados no próprio computador.
 * Nada é baixado e nada tem direito autoral de terceiros: cada música é uma partitura com instrumentos calculados.
 */
export type SoundKind = 'music' | 'effect';
export type Mood = 'institucional' | 'alegre' | 'calma' | 'emocionante' | 'brasileira' | 'moderna' | 'infantil' | 'solene';
export interface SoundItem { id: string; label: string; kind: SoundKind; mood?: Mood; about: string; /** Segundos (nas músicas, uma volta completa). */ seconds: number; words: string }
export const MOODS: [Mood, string][] = [['institucional', 'Institucional'], ['alegre', 'Alegre'], ['calma', 'Calma'], ['emocionante', 'Emocionante'], ['brasileira', 'Brasileira'], ['moderna', 'Moderna'], ['infantil', 'Infantil'], ['solene', 'Solene']];

export type Voice = 'piano' | 'violao' | 'cavaco' | 'cordas' | 'coral' | 'sino' | 'caixinha' | 'sanfona' | 'baixo' | 'synth' | 'flauta' | 'kick' | 'surdo' | 'caixa' | 'chimbal' | 'chocalho' | 'triangulo' | 'tamborim' | 'palma' | 'agogo' | 'tambor';
/** Início e duração em tempos; altura em número MIDI; força de 0 a 1. */
export interface Note { at: number; len: number; pitch: number; voice: Voice; gain: number; pan?: number }
interface Song { bpm: number; /** Tempos por compasso. */ beats: number; /** Acordes, um por compasso. */ chords: string; /** Tom: nota da tônica em MIDI. */ key: number; wet: number; play: (bar: Bar) => Note[] }
export interface Bar { i: number; bars: number; at: number; chord: number[]; root: number; /** Nota da escala do acorde, subindo por oitavas. */ tone: (step: number) => number; rnd: () => number }

export const random = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const QUALITY: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], M7: [0, 4, 7, 11], 9: [0, 4, 7, 14], m9: [0, 3, 7, 10, 14], sus: [0, 5, 7], 6: [0, 4, 7, 9] };
/** Acordes escritos pelo grau em semitons: `0 7 9m 5`. */
export const parseChord = (text: string) => { const [, root, kind] = text.match(/^(\d+)(.*)$/)!; return { root: Number(root), tones: QUALITY[kind] || QUALITY[''] }; };
export const n = (at: number, len: number, pitch: number, voice: Voice, gain: number, pan = 0): Note => ({ at, len, pitch, voice, gain, pan });
export const hits = (bar: Bar, voice: Voice, steps: string, unit: number, gain: number, pan = 0, pitch = 60) => [...steps].flatMap((c, i) => (c === '.' ? [] : [n(bar.at + i * unit, unit, pitch, voice, gain * (c === 'X' ? 1 : c === 'x' ? 0.62 : 0.34) * (0.94 + bar.rnd() * 0.12), pan)]));
export const strum = (bar: Bar, voice: Voice, steps: string, unit: number, len: number, gain: number, pan = 0, up = 12) => [...steps].flatMap((c, i) => (c === '.' ? [] : bar.chord.slice(0, 4).map((p, k) => n(bar.at + i * unit + (c === 'u' ? 3 - k : k) * 0.018, len, p + up, voice, gain * (c === 'X' ? 1 : 0.72), pan))));
export const pad = (bar: Bar, voice: Voice, beats: number, gain: number, up = 12) => bar.chord.map((p, k) => n(bar.at, beats, p + up, voice, gain, (k / Math.max(1, bar.chord.length - 1) - 0.5) * 0.9));
const arp = (bar: Bar, voice: Voice, order: number[], unit: number, len: number, gain: number, up = 12, pan = 0) => order.flatMap((step, i) => (step < 0 ? [] : [n(bar.at + i * unit, len, bar.tone(step) + up, voice, gain * (i % 4 ? 0.8 : 1), pan)]));
const late = (bar: Bar, part: number) => bar.i >= bar.bars * part;
/** Melodia: pares de grau da escala maior e duração; grau negativo é pausa. */
const tune = (bar: Bar, voice: Voice, key: number, phrases: string[], gain: number, up = 24, pan = 0.12, minor = false) => {
    const scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11], phrase = phrases[bar.i % phrases.length]; let at = bar.at; const out: Note[] = [];
    phrase.split(' ').filter(Boolean).forEach(item => { const [deg, len] = item.split(':').map(Number); if (deg >= 0) out.push(n(at, len * 0.96, key + up + scale[deg % 7] + 12 * Math.floor(deg / 7), voice, gain, pan)); at += len; });
    return out;
};

const SONGS: Record<string, Song> = {
    horizonte: { bpm: 96, beats: 4, key: 48, wet: 0.24, chords: '0 7 9m 5 0 7 5 5 9m 5 0 7 9m 5 7sus 7', play: b => [...pad(b, 'cordas', 4, 0.1), n(b.at, 2, b.root - 12, 'baixo', 0.34), n(b.at + 2.5, 1.4, b.root - 12, 'baixo', 0.22), ...arp(b, 'piano', [0, 2, 1, 2, 3, 2, 1, 2], 0.5, 1.5, 0.3), ...(late(b, 0.25) ? [...hits(b, 'kick', 'X...x...', 0.5, 0.42), ...hits(b, 'chocalho', 'xoxoxoxo', 0.5, 0.16, 0.3)] : []), ...(late(b, 0.5) ? tune(b, 'piano', 48, ['4:1.5 3:.5 2:2', '1:1.5 2:.5 4:2', '5:1.5 4:.5 2:2', '3:1 2:1 1:2'], 0.34) : [])] },
    conquista: { bpm: 104, beats: 4, key: 50, wet: 0.26, chords: '0 5 9m 7 0 5 7 7 9m 5 0 7 5 7 0 0', play: b => [...strum(b, 'violao', 'X.xuX.xu', 0.5, 0.9, 0.2, -0.25), n(b.at, 1.8, b.root - 12, 'baixo', 0.36), n(b.at + 2, 1.8, b.root - 12, 'baixo', 0.3), ...pad(b, 'cordas', 4, late(b, 0.5) ? 0.13 : 0.07), ...(late(b, 0.25) ? [...hits(b, 'kick', 'X.x.X.x.', 0.5, 0.45), ...hits(b, 'palma', '..X...X.', 0.5, 0.26, 0.15)] : []), ...(late(b, 0.5) ? tune(b, 'sino', 50, ['7:1 8:1 9:2', '9:1 8:.5 7:.5 5:2', '4:1 5:1 7:2', '8:3 7:1'], 0.16) : [])] },
    manha: { bpm: 118, beats: 4, key: 55, wet: 0.16, chords: '0 9m 5 7 0 9m 5 7 5 7 4m 9m 5 7 0 0', play: b => [...strum(b, 'cavaco', 'X.xu.uxu', 0.5, 0.45, 0.21, -0.3), n(b.at, 0.9, b.root - 12, 'baixo', 0.36), n(b.at + 2, 0.9, b.root - 5, 'baixo', 0.3), ...hits(b, 'palma', '..X...X.', 0.5, 0.24, 0.2), ...hits(b, 'chocalho', 'oxoxoxox', 0.5, 0.15, 0.35), ...(late(b, 0.25) ? tune(b, 'caixinha', 55, ['4:.5 4:.5 5:.5 4:.5 2:1 -1:1', '2:.5 2:.5 4:.5 2:.5 0:1 -1:1', '5:.5 5:.5 7:.5 5:.5 4:1 2:1', '1:.5 2:.5 4:1 1:1 -1:1'], 0.2) : [])] },
    praca: { bpm: 126, beats: 4, key: 53, wet: 0.14, chords: '0 5 0 7 0 5 7 0 9m 2m 7 0 5 0 7 0', play: b => [...strum(b, 'violao', '.X.X.X.X', 0.5, 0.3, 0.2, -0.3), n(b.at, 0.8, b.root - 12, 'baixo', 0.38), n(b.at + 1, 0.8, b.root - 5, 'baixo', 0.26), n(b.at + 2, 0.8, b.root - 12, 'baixo', 0.34), n(b.at + 3, 0.8, b.root - 5, 'baixo', 0.26), ...hits(b, 'caixa', '..x...x.', 0.5, 0.2), ...hits(b, 'chimbal', 'x.x.x.x.', 0.5, 0.1, 0.3), ...(late(b, 0.25) ? tune(b, 'flauta', 53, ['4:.5 5:.5 4:.5 2:.5 4:2', '5:.5 7:.5 5:.5 4:.5 5:2', '4:.5 2:.5 0:.5 2:.5 4:1 2:1', '1:1 2:.5 1:.5 0:2'], 0.19, 12 + 12) : [])] },
    brisa: { bpm: 66, beats: 4, key: 52, wet: 0.42, chords: '0M7 5M7 9m7 5M7 0M7 4m7 5M7 7sus', play: b => [...pad(b, 'cordas', 4.2, 0.1), n(b.at, 3.6, b.root - 12, 'baixo', 0.24), ...arp(b, 'violao', [0, 2, 3, 5, 4, 3, 2, 3], 0.5, 2.4, 0.24, 12, -0.2), ...(b.i % 2 ? [n(b.at + 1, 3, b.tone(4) + 24, 'sino', 0.06, 0.4)] : [])] },
    rio: { bpm: 72, beats: 3, key: 50, wet: 0.36, chords: '0 7 9m 5 0 7 5 0 9m 4m 5 0 2m 7 0 0', play: b => [n(b.at, 2.8, b.root, 'piano', 0.3, -0.2), ...arp(b, 'piano', [-1, 1, 2, 3, 2, 1], 0.5, 1.8, 0.2), ...pad(b, 'coral', 3.1, 0.05), ...(late(b, 0.25) ? tune(b, 'piano', 50, ['4:2 2:1', '1:2 4:1', '5:1 4:1 2:1', '3:3'], 0.3) : [])] },
    memoria: { bpm: 74, beats: 4, key: 45, wet: 0.36, chords: '0m 8 3 10 0m 8 3 10 5m 0m 8 10 5m 0m 10 10', play: b => [...arp(b, 'piano', [0, 2, 3, 2, 4, 3, 2, 3], 0.5, 2, late(b, 0.5) ? 0.32 : 0.24, 12), n(b.at, 3.8, b.root, 'piano', 0.26, -0.2), ...(late(b, 0.25) ? pad(b, 'cordas', 4.1, late(b, 0.5) ? 0.17 : 0.1) : []), ...(late(b, 0.5) ? [n(b.at, 3.8, b.root - 12, 'cordas', 0.18), ...tune(b, 'cordas', 45, ['4:3 3:1', '2:2 4:2', '6:3 5:1', '4:4'], 0.15, 24, 0.15, true)] : [])] },
    estreia: { bpm: 84, beats: 4, key: 43, wet: 0.34, chords: '0m 0m 8 10 0m 3 8 10 5m 8 0m 10 8 10 0m 0m', play: b => [...[0, 1, 2, 3, 4, 5, 6, 7].map(i => n(b.at + i * 0.5, 0.42, b.root + (i % 4 === 3 ? 7 : 0), 'cordas', (i % 2 ? 0.13 : 0.2) * (late(b, 0.5) ? 1.2 : 1), -0.2)), ...(late(b, 0.25) ? pad(b, 'cordas', 4, 0.12, 24) : []), ...hits(b, 'tambor', late(b, 0.5) ? 'X..xX.xx' : 'X.......', 0.5, 0.6), ...(late(b, 0.5) ? [...pad(b, 'coral', 4, 0.09, 24), ...tune(b, 'cordas', 43, ['7:2 8:1 9:1', '11:3 9:1', '7:2 9:2', '8:4'], 0.15, 24, 0.2, true)] : [])] },
    baiao: { bpm: 112, beats: 2, key: 50, wet: 0.13, chords: '0 0 10 0 5 0 10 0 0 0 10 0 5 0 7 0 0 0 10 0 5 0 10 0 0 0 10 0 5 0 7 0', play: b => [...hits(b, 'surdo', 'X..X....', 0.25, 0.6, 0, 43), ...hits(b, 'caixa', '......x.', 0.25, 0.14), ...hits(b, 'triangulo', 'oxXxoxXx', 0.25, 0.14, 0.4), n(b.at, 0.7, b.root - 12, 'baixo', 0.34), n(b.at + 0.75, 1, b.root - 5, 'baixo', 0.28), ...strum(b, 'sanfona', '..X...X.', 0.25, 0.2, 0.07, -0.25), ...(late(b, 0.125) ? tune(b, 'sanfona', 50, ['4:.5 4:.25 5:.25 4:.5 2:.5', '4:.5 2:.5 1:.5 0:.5', '6:.5 6:.25 5:.25 4:.5 5:.5', '4:1.5 -1:.5', '5:.5 5:.25 6:.25 7:.5 5:.5', '4:.5 2:.5 4:1', '1:.5 2:.5 1:.5 6:.5', '0:1.5 -1:.5'], 0.13) : [])] },
    ciranda: { bpm: 84, beats: 4, key: 52, wet: 0.24, chords: '0 7 7 0 0 5 7 0 9m 5 7 0 0 7 7 0', play: b => [...hits(b, 'tambor', 'X.......', 0.5, 0.5), ...hits(b, 'surdo', '...xX.x.', 0.5, 0.34, 0, 45), ...hits(b, 'chocalho', 'XoxoXoxo', 0.5, 0.15, 0.35), ...arp(b, 'violao', [0, 2, 3, 2, 1, 2, 3, 2], 0.5, 1.2, 0.26, 12, -0.25), n(b.at, 1.9, b.root - 12, 'baixo', 0.3), n(b.at + 2, 1.9, b.root - 5, 'baixo', 0.24), ...(late(b, 0.25) ? tune(b, 'flauta', 52, ['4:1 4:1 5:.5 4:.5 2:1', '1:1 1:1 2:.5 1:.5 4:1', '1:1 2:1 3:.5 2:.5 1:1', '0:3 -1:1'], 0.17) : [])] },
    samba: { bpm: 96, beats: 2, key: 48, wet: 0.12, chords: '0 9 2m7 7 0 9 2m7 7 5 0 9 2m7 7 7 0 0 0 9 2m7 7 0 9 2m7 7 5 0 9 2m7 7 7 0 0', play: b => [...hits(b, 'surdo', 'o...X...', 0.25, 0.62, 0, 41), ...hits(b, 'tamborim', b.i % 2 ? 'x.x.xx.x' : '.x.xx.x.', 0.25, 0.2, 0.35), ...hits(b, 'chocalho', 'XoxxXoxx', 0.25, 0.13, -0.35), ...strum(b, 'cavaco', b.i % 2 ? 'x.X..X.X' : '.X.X..X.', 0.25, 0.2, 0.15, -0.2), n(b.at, 0.9, b.root - 12, 'baixo', 0.3), n(b.at + 1, 0.9, b.root - 5, 'baixo', 0.34), ...(late(b, 0.25) ? tune(b, 'flauta', 48, ['4:.25 5:.5 4:.25 2:1', '4:.25 5:.5 6:.25 5:1', '3:.25 4:.5 3:.25 1:1', '4:.75 3:.25 2:.5 1:.5'], 0.17) : [])] },
    bossa: { bpm: 68, beats: 4, key: 50, wet: 0.2, chords: '0M7 2m7 7 0M7 9m7 2m7 7 0M7', play: b => [...strum(b, 'violao', '.X..X..X.X..X...', 0.25, 0.5, 0.2, -0.15), n(b.at, 1.4, b.root - 12, 'baixo', 0.34), n(b.at + 1.5, 0.5, b.root - 5, 'baixo', 0.22), n(b.at + 2, 1.4, b.root - 5, 'baixo', 0.3), ...hits(b, 'chocalho', 'xoxoxoxoxoxoxoxo', 0.25, 0.09, 0.35), ...hits(b, 'tamborim', 'x..x..x...x..x..', 0.25, 0.09, 0.2), ...(late(b, 0.25) ? tune(b, 'flauta', 50, ['4:1.5 2:.5 4:1 5:1', '4:.5 3:1 1:2.5', '5:1 4:.5 3:.5 1:2', '2:3 -1:1'], 0.15) : [])] },
    maracatu: { bpm: 88, beats: 4, key: 45, wet: 0.2, chords: '0m 0m 10 0m 0m 0m 10 0m 3 10 0m 0m 3 10 0m 0m', play: b => [...hits(b, 'tambor', 'X..X..x.X...x.x.', 0.25, 0.62), ...hits(b, 'surdo', 'x.....x...X.....', 0.25, 0.4, -0.1, 43), ...hits(b, 'caixa', 'xoxxoxxoxoxxoxxo', 0.25, 0.1, 0.2), ...hits(b, 'agogo', 'X.x.x.Xx.x.x.Xx.', 0.25, 0.13, 0.4), ...hits(b, 'chocalho', 'X.x.X.x.X.x.X.x.', 0.25, 0.14, -0.35), ...(late(b, 0.5) ? [...pad(b, 'coral', 4, 0.08, 24), ...tune(b, 'flauta', 45, ['4:1.5 3:.5 2:1 0:1', '2:1.5 3:.5 4:2', '6:1.5 5:.5 4:1 3:1', '4:1 2:1 0:2'], 0.13, 24, 0.1, true)] : [])] },
    circuito: { bpm: 110, beats: 4, key: 45, wet: 0.22, chords: '0m 8 3 10 0m 8 3 10 5m 8 3 10 0m 8 10 10', play: b => [...arp(b, 'synth', [0, 2, 3, 4, 2, 3, 5, 3, 0, 2, 3, 4, 5, 4, 3, 2], 0.25, 0.3, 0.14, 24, b.i % 2 ? 0.3 : -0.3), ...hits(b, 'kick', 'X...X...X...X...', 0.25, 0.48), ...hits(b, 'chimbal', '..x...x...x...xo', 0.25, 0.13, 0.25), ...[0, 0.75, 1.5, 2, 2.75, 3.5].map(t => n(b.at + t, 0.45, b.root - 12, 'baixo', 0.32)), ...pad(b, 'cordas', 4, 0.06), ...(late(b, 0.5) ? hits(b, 'palma', '....X.......X...', 0.25, 0.25) : [])] },
    estudio: { bpm: 80, beats: 4, key: 50, wet: 0.2, chords: '2m9 7 0M7 9m7 2m9 7 0M7 0M7', play: b => [...b.chord.map((p, k) => n(b.at + k * 0.02, 2.4, p + 12, 'piano', 0.2, k * 0.12 - 0.2)), ...b.chord.slice(1).map(p => n(b.at + 2.5, 1.2, p + 12, 'piano', 0.13, 0.15)), ...hits(b, 'kick', 'X......x..X.....', 0.25, 0.5), ...hits(b, 'caixa', '....X.......X...', 0.25, 0.24), ...hits(b, 'chimbal', 'x.xox.x.x.xox.x.', 0.25, 0.1, 0.25), n(b.at, 1.6, b.root - 12, 'baixo', 0.36), n(b.at + 2.5, 1, b.root - 12, 'baixo', 0.28), ...(late(b, 0.5) ? tune(b, 'sino', 50, ['8:1 7:.5 5:.5 4:2', '5:1 7:1 4:2', '9:.5 8:.5 7:1 4:2', '5:2 -1:2'], 0.1, 12) : [])] },
    brinquedo: { bpm: 108, beats: 4, key: 60, wet: 0.2, chords: '0 5 7 0 0 5 7 0 9m 5 7 0 5 0 7 0', play: b => [...tune(b, 'caixinha', 60, ['2:.5 4:.5 7:.5 4:.5 5:1 4:1', '3:.5 5:.5 7:.5 5:.5 4:1 2:1', '1:.5 4:.5 6:.5 4:.5 3:1 1:1', '2:1 4:1 7:2'], 0.24, 12), n(b.at, 0.8, b.root - 12, 'violao', 0.3), ...strum(b, 'violao', '..X...X.', 0.5, 0.5, 0.15, -0.2, 0), n(b.at + 2, 0.8, b.root - 5, 'violao', 0.26), ...(late(b, 0.5) ? [...hits(b, 'triangulo', 'x...x...', 0.5, 0.08, 0.4), ...hits(b, 'palma', '..x...x.', 0.5, 0.16)] : [])] },
    homenagem: { bpm: 62, beats: 4, key: 48, wet: 0.45, chords: '0 5 0 7 9m 5 7sus 7 0 4m 5 0 2m 7 0 0', play: b => [...pad(b, 'coral', 4.2, 0.1), ...pad(b, 'cordas', 4.2, 0.09, 0), n(b.at, 4, b.root - 12, 'cordas', 0.14), ...(late(b, 0.25) ? tune(b, 'cordas', 48, ['4:2 2:1 4:1', '5:3 4:1', '4:2 2:2', '1:4'], 0.14) : []), ...(b.i % 4 ? [] : [n(b.at, 4, b.root + 24, 'sino', 0.1)])] },
};
const song = (id: string, label: string, mood: Mood, about: string, words: string): SoundItem => { const s = SONGS[id]; return { id, label, kind: 'music', mood, about, words, seconds: Math.round((s.chords.split(' ').length * s.beats * 60) / s.bpm) }; };
const effect = (id: string, label: string, seconds: number, about: string, words: string): SoundItem => ({ id, label, kind: 'effect', about, words, seconds });
export const SOUNDS: SoundItem[] = [
    song('horizonte', 'Horizonte', 'institucional', 'Piano e cordas, crescendo aos poucos', 'corporativo empresa relatório abertura projeto'),
    song('conquista', 'Conquista', 'institucional', 'Violão, palmas e cordas, otimista', 'corporativo resultado patrocínio captação vitória'),
    song('manha', 'Manhã de sol', 'alegre', 'Cavaquinho, palmas e caixinha de música', 'feliz leve divertida verão ukulele'),
    song('praca', 'Coreto na praça', 'alegre', 'Violão marcado e flauta', 'banda feliz cidade marchinha'),
    song('brisa', 'Brisa', 'calma', 'Violão dedilhado com fundo suave', 'relaxante natureza fundo tranquila ambiente'),
    song('rio', 'Rio manso', 'calma', 'Valsa lenta ao piano', 'relaxante delicada suave valsa'),
    song('memoria', 'Memória', 'emocionante', 'Piano e cordas, sensível', 'triste saudade história depoimento patrimônio'),
    song('estreia', 'Noite de estreia', 'emocionante', 'Cordas marcadas, coral e tambores', 'cinema trailer épico suspense grandioso'),
    song('baiao', 'Baião da feira', 'brasileira', 'Sanfona, zabumba e triângulo', 'forró nordeste são joão festa junina xote'),
    song('ciranda', 'Roda de ciranda', 'brasileira', 'Violão, flauta e tambor', 'pernambuco praia dança popular folclore'),
    song('samba', 'Samba de terreiro', 'brasileira', 'Cavaquinho, surdo e tamborim', 'carnaval rio pagode festa roda'),
    song('bossa', 'Fim de tarde', 'brasileira', 'Violão de bossa nova e flauta', 'bossa nova elegante café mpb jazz'),
    song('maracatu', 'Cortejo', 'brasileira', 'Tambores de maracatu, agogô e vozes', 'pernambuco afro percussão alfaia batuque'),
    song('circuito', 'Circuito', 'moderna', 'Sintetizadores e batida eletrônica', 'tecnologia inovação digital eletrônica startup'),
    song('estudio', 'Estúdio aberto', 'moderna', 'Piano elétrico e batida tranquila', 'lofi urbana hip hop jovem'),
    song('brinquedo', 'Caixa de brinquedos', 'infantil', 'Caixinha de música e violão', 'criança escola educação lúdica'),
    song('homenagem', 'Homenagem', 'solene', 'Coral e cordas, com reverência', 'cerimônia abertura memorial patrimônio sacra'),
    effect('passagem', 'Passagem', 0.7, 'Vento rápido, para transições', 'whoosh transição deslizar'), effect('surgir', 'Surgir', 0.28, 'Estalo leve, para itens que aparecem', 'pop bolha aparecer'),
    effect('clique', 'Clique', 0.1, 'Toque seco de botão', 'botão mouse tecla'), effect('sininho', 'Sininho', 1.8, 'Toque claro de aviso', 'sino notificação alerta'),
    effect('campana', 'Sino grande', 4, 'Badalada de igreja', 'sino igreja badalo'), effect('brilho', 'Brilho', 1.7, 'Cascata de notas agudas', 'mágico cintilante estrela'),
    effect('acerto', 'Acerto', 1.1, 'Três notas subindo', 'sucesso vitória pronto correto'), effect('atencao', 'Atenção', 0.7, 'Duas notas descendo', 'erro alerta errado'),
    effect('impacto', 'Impacto', 2.4, 'Batida grave de trailer', 'boom pancada título cinema'), effect('suspense', 'Suspense', 3, 'Som que cresce até o corte', 'riser expectativa subida'),
    effect('tambores', 'Rufar de tambores', 2.8, 'Rufo com batida final', 'revelação anúncio prêmio caixa'), effect('aplausos', 'Aplausos', 4.5, 'Plateia batendo palmas', 'palmas público plateia show'),
    effect('camera', 'Câmera', 0.4, 'Clique de fotografia', 'foto obturador fotografia'), effect('pagina', 'Página virada', 0.6, 'Papel passando', 'livro papel folha'),
    effect('digitar', 'Máquina de escrever', 1.6, 'Teclas em sequência', 'digitar teclado texto escrever'), effect('moedas', 'Moedas', 1.2, 'Moedas caindo', 'dinheiro valor orçamento captação'),
    effect('triangulo', 'Triângulo', 1.5, 'Toque de triângulo', 'forró percussão'), effect('agogo', 'Agogô', 1, 'Dois toques', 'samba percussão afro'),
];
export const PREFIX = 'som:';
export const findSound = (src: string) => (src.startsWith(PREFIX) ? SOUNDS.find(s => s.id === src.slice(PREFIX.length)) : undefined);

/** Partitura completa de uma música, em tempos. */
export const score = (id: string): { notes: Note[]; beat: number; length: number; wet: number } => {
    const s = SONGS[id]; if (!s) throw new Error('SOM_DESCONHECIDO');
    const chords = s.chords.split(' ').map(parseChord), rnd = random([...id].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7));
    const notes = chords.flatMap((c, i) => { const low = s.key + c.root > s.key + 7 ? s.key + c.root - 12 : s.key + c.root, chord = c.tones.map(t => low + t), bar: Bar = { i, bars: chords.length, at: i * s.beats, chord, root: low, rnd, tone: step => chord[step % chord.length] + 12 * Math.floor(step / chord.length) }; return s.play(bar); });
    return { notes, beat: 60 / s.bpm, length: chords.length * s.beats, wet: s.wet };
};

// ---------------------------------------------------------------- instrumentos
export const RATE = 44100;
const hz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12), TAU = Math.PI * 2;
const tone = (seconds: number, draw: (t: number, i: number) => number) => { const out = new Float32Array(Math.max(1, Math.round(seconds * RATE))); for (let i = 0; i < out.length; i++) out[i] = draw(i / RATE, i); const end = Math.min(out.length, 400); for (let i = 0; i < end; i++) out[out.length - 1 - i] *= i / end; return out; };
/** Corda dedilhada: um estalo de ruído que circula num anel do tamanho da nota. */
const pluck = (pitch: number, seconds: number, bright: number, rnd: () => number) => {
    const f = hz(pitch), size = RATE / f, N = Math.ceil(size - 0.5) - 1, frac = N + 1.5 - size, ring = new Float32Array(N + 1); let low = 0;
    for (let i = 0; i <= N; i++) { low += ((rnd() * 2 - 1) - low) * bright; ring[i] = low; }
    const keep = Math.min(0.9985, 0.5 ** (1 / (f * seconds * 0.32))); let last = 0, mean = 0; for (const v of ring) mean += v / ring.length; for (let i = 0; i <= N; i++) ring[i] -= mean;
    let at = 0; const body = tone(seconds, () => { const next = (at + 1) % (N + 1), v = ring[at] * (1 - frac) + ring[next] * frac, out = (v + last) * 0.5 * keep; last = v; ring[at] = out; at = next; return out; });
    let peak = 0; for (const v of body) peak = Math.max(peak, Math.abs(v)); const k = peak ? 0.85 / peak : 1; for (let i = 0; i < body.length; i++) body[i] *= k; return body;
};
/** Sons sustentados ou percutidos, por soma de harmônicos. */
const partials = (pitch: number, seconds: number, list: [number, number, number][], attack: number, shake = 0) => { const f = hz(pitch), use = list.filter(([r]) => f * r < 15000); return tone(seconds, t => { const vib = shake ? (Math.sin(TAU * 5.1 * t) * shake * Math.min(1, t * 2)) / 5.1 : 0; let v = 0; for (const [ratio, gain, decay] of use) v += Math.sin(TAU * f * ratio * (t + vib)) * gain * (decay ? Math.exp(-t / decay) : 1); return v * Math.min(1, t / attack); }); };
const PIANO: [number, number, number][] = [[1, 0.52, 1.5], [2.002, 0.26, 1], [3.006, 0.13, 0.7], [4.014, 0.08, 0.5], [5.02, 0.04, 0.34], [6.035, 0.025, 0.24]];
const BELL: [number, number, number][] = [[1, 0.5, 1.6], [2.76, 0.26, 0.9], [5.4, 0.13, 0.45], [8.93, 0.05, 0.2]];
const BOX: [number, number, number][] = [[1, 0.6, 0.8], [3.98, 0.16, 0.25], [9.9, 0.05, 0.08]];
const METAL: [number, number, number][] = [[1, 0.3, 0.5], [1.504, 0.22, 0.42], [2.36, 0.2, 0.3], [3.27, 0.14, 0.2]];
/** Cordas de arco, coral, sanfona e sintetizador: várias ondas quase afinadas, suavizadas. */
const ensemble = (pitch: number, seconds: number, { detune, attack, release, cut, square = 0, shake = 0 }: { detune: number[]; attack: number; release: number; cut: number; square?: number; shake?: number }, rnd: () => number) => {
    const f = hz(pitch), total = seconds + release, phase = detune.map(() => rnd()), step = detune.map(c => (f * 2 ** (c / 1200)) / RATE); let a = 0, b = 0; const k = 1 - Math.exp((-TAU * Math.min(cut, f * 7)) / RATE);
    return tone(total, t => { const env = Math.min(1, t / attack) * (t > seconds ? Math.max(0, 1 - (t - seconds) / release) : 1), vib = 1 + Math.sin(TAU * 5.3 * t) * shake * Math.min(1, t); let v = 0; for (let i = 0; i < step.length; i++) { phase[i] = (phase[i] + step[i] * vib) % 1; const p = phase[i], d = step[i]; let saw = 2 * p - 1; if (p < d) { const x = p / d; saw -= x + x - x * x - 1; } else if (p > 1 - d) { const x = (p - 1) / d; saw -= x * x + x + x + 1; } v += square && i % 2 ? (p < 0.5 ? square : -square) : saw; } v /= step.length; a += (v - a) * k; b += (a - b) * k; return b * env; });
};
const drop = (seconds: number, from: number, to: number, fall: number, click: number, rnd: () => number) => { let phase = 0; return tone(seconds, t => { phase += (to + (from - to) * Math.exp(-t / fall)) / RATE; return Math.sin(TAU * phase) * Math.exp(-t / (seconds * 0.3)) * 0.95 + (rnd() * 2 - 1) * click * Math.exp(-t / 0.004); }); };
/** Ruído filtrado: caixa, chimbal, chocalho, palmas. */
const hiss = (seconds: number, low: number, high: number, env: (t: number) => number, rnd: () => number) => { let a = 0, b = 0; const k1 = 1 - Math.exp((-TAU * high) / RATE), k2 = 1 - Math.exp((-TAU * low) / RATE); return tone(seconds, t => { const v = rnd() * 2 - 1; a += (v - a) * k1; b += (a - b) * k2; return (a - b) * env(t); }); };
const clap = (rnd: () => number, seconds = 0.22) => hiss(seconds, 700, 3200, t => (t < 0.03 ? Math.exp(-(t % 0.01) / 0.004) : Math.exp(-(t - 0.03) / (seconds * 0.25))) * 1.3, rnd);
/** Uma nota de um instrumento. As batidas ignoram a duração pedida. */
export const instrument = (voice: Voice, pitch: number, seconds: number, rnd: () => number): Float32Array => {
    switch (voice) {
        case 'piano': return partials(pitch, Math.min(4, seconds + 0.5), PIANO.map(([r, g, d]) => [r, g, d * Math.min(1.5, 2 ** ((60 - pitch) / 24))]), 0.004);
        case 'violao': return pluck(pitch, Math.min(3, seconds + 0.5), 0.42, rnd);
        case 'cavaco': return pluck(pitch, Math.min(1.2, seconds + 0.25), 0.75, rnd);
        case 'cordas': return ensemble(pitch, seconds, { detune: [-9, -3, 4, 10], attack: Math.min(0.5, seconds * 0.3), release: Math.min(0.7, seconds * 0.5), cut: 2200, shake: 0.002 }, rnd);
        case 'coral': return ensemble(pitch, seconds, { detune: [-13, -5, 6, 14], attack: Math.min(0.9, seconds * 0.35), release: 0.9, cut: 900, shake: 0.004 }, rnd);
        case 'sanfona': return ensemble(pitch, seconds, { detune: [-8, 0, 8], attack: 0.03, release: 0.06, cut: 3200, square: 0.7 }, rnd);
        case 'synth': return ensemble(pitch, seconds, { detune: [-6, 6], attack: 0.005, release: 0.14, cut: 2600, square: 0.6 }, rnd);
        case 'flauta': { const breath = hiss(seconds + 0.12, 900, 4000, t => 0.05 * Math.min(1, t / 0.05) * (t > seconds ? 0 : 1), rnd), body = partials(pitch, seconds + 0.12, [[1, 0.62, 0], [2, 0.16, 0], [3, 0.06, 0]], 0.06, 0.001); for (let i = 0; i < body.length; i++) { const t = i / RATE; body[i] = (body[i] + breath[i]) * (t > seconds ? Math.max(0, 1 - (t - seconds) / 0.12) : 1); } return body; }
        case 'sino': return partials(pitch, 2.6, BELL, 0.002);
        case 'caixinha': return partials(pitch, 1.6, BOX, 0.002);
        case 'baixo': { const body = partials(pitch, seconds + 0.08, [[1, 0.72, 1.6], [2, 0.26, 0.7], [3, 0.1, 0.35]], 0.008); const end = Math.round(0.08 * RATE); for (let i = 0; i < end && i < body.length; i++) body[body.length - 1 - i] *= i / end; return body; }
        case 'kick': return drop(0.34, 130, 46, 0.035, 0.25, rnd);
        case 'surdo': return drop(0.6, hz(pitch) * 1.6, hz(pitch) * 0.8, 0.05, 0.12, rnd);
        case 'tambor': return drop(0.95, 150, 58, 0.06, 0.35, rnd);
        case 'caixa': { const skin = drop(0.16, 260, 180, 0.03, 0.2, rnd), wire = hiss(0.2, 1200, 7000, t => Math.exp(-t / 0.055), rnd); for (let i = 0; i < skin.length; i++) wire[i] += skin[i] * 0.45; return wire; }
        case 'chimbal': return hiss(0.07, 7000, 14000, t => Math.exp(-t / 0.018) * 1.8, rnd);
        case 'chocalho': return hiss(0.11, 4200, 11000, t => Math.min(1, t / 0.018) * Math.exp(-t / 0.035) * 1.5, rnd);
        case 'tamborim': return drop(0.1, 760, 560, 0.012, 0.6, rnd);
        case 'palma': return clap(rnd);
        case 'triangulo': return partials(99, 0.5, [[1, 0.34, 0.16], [1.62, 0.26, 0.14], [2.3, 0.18, 0.1]], 0.001);
        case 'agogo': return partials(pitch >= 72 ? 84 : 79, 0.4, METAL.map(([r, g, d]) => [r, g, d * 0.3]), 0.001);
    }
};

// ---------------------------------------------------------------- mistura
export interface Pcm { left: Float32Array; right: Float32Array }
/** Ambiente: atrasos com retorno, cruzados entre os lados. */
const room = ({ left, right }: Pcm, wet: number) => {
    const taps = [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0617], lines = taps.map(t => new Float32Array(Math.round(t * RATE))), at = taps.map(() => 0), low = taps.map(() => 0), total = left.length;
    for (let i = 0; i < total; i++) { const input = (left[i] + right[i]) * 0.5; let L = 0, R = 0; for (let k = 0; k < lines.length; k++) { const line = lines[k], v = line[at[k]]; low[k] += (v - low[k]) * 0.35; line[at[k]] = input + low[k] * (0.72 + k * 0.022); if (++at[k] === line.length) at[k] = 0; if (k % 2) R += v; else L += v; } left[i] += L * wet * 0.34; right[i] += R * wet * 0.34; }
};
/** Deixa todos os sons no mesmo volume, sem distorcer. */
const level = ({ left, right }: Pcm, target: number) => { let sum = 0, peak = 0; for (let i = 0; i < left.length; i++) { sum += left[i] ** 2 + right[i] ** 2; peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i])); } const rms = Math.sqrt(sum / (left.length * 2)) || 1, gain = Math.min(target / rms, 2.2 / (peak || 1)); for (const side of [left, right]) for (let i = 0; i < side.length; i++) { const v = side[i] * gain; side[i] = Math.abs(v) < 0.6 ? v : Math.sign(v) * (0.6 + 0.35 * Math.tanh((Math.abs(v) - 0.6) / 0.35)); } };
const pause = () => new Promise<void>(done => setTimeout(done, 0));
/** Uma volta da música. O fim das notas é somado ao começo: repete sem emenda. */
export const renderSong = (id: string): Promise<Pcm> => mixdown(score(id));
/** Toca uma partitura inteira, com a cauda do fim somada ao começo para repetir sem emenda. */
export const mixdown = async ({ notes, beat, length, wet }: { notes: Note[]; beat: number; length: number; wet: number }): Promise<Pcm> => {
    const size = Math.round(length * beat * RATE), tail = RATE * 3, out: Pcm = { left: new Float32Array(size + tail), right: new Float32Array(size + tail) }, known = new Map<string, Float32Array>(), rnd = random(41);
    let clock = Date.now();
    for (const note of notes) {
        const seconds = note.len * beat, key = `${note.voice}|${note.pitch}|${seconds.toFixed(2)}`; let wave = known.get(key); if (!wave) known.set(key, wave = instrument(note.voice, note.pitch, seconds, rnd));
        const from = Math.max(0, Math.round(note.at * beat * RATE)), pan = note.pan || 0, l = note.gain * Math.min(1, 1 - pan), r = note.gain * Math.min(1, 1 + pan), end = Math.min(wave.length, out.left.length - from);
        for (let i = 0; i < end; i++) { out.left[from + i] += wave[i] * l; out.right[from + i] += wave[i] * r; }
        if (Date.now() - clock > 24) { await pause(); clock = Date.now(); }
    }
    room(out, wet);
    const fold = (side: Float32Array) => { for (let i = 0; i < tail; i++) side[i] += side[size + i]; return side.slice(0, size); }, done = { left: fold(out.left), right: fold(out.right) };
    level(done, 0.13); return done;
};
const add = (out: Pcm, wave: Float32Array, at: number, gain: number, pan = 0) => { const from = Math.round(at * RATE); for (let i = 0; i < wave.length && from + i < out.left.length; i++) { out.left[from + i] += wave[i] * gain * Math.min(1, 1 - pan); out.right[from + i] += wave[i] * gain * Math.min(1, 1 + pan); } };
export const renderEffect = (id: string): Pcm => {
    const item = SOUNDS.find(s => s.id === id && s.kind === 'effect'); if (!item) throw new Error('SOM_DESCONHECIDO');
    const rnd = random(97), S = item.seconds, size = Math.round(S * RATE), out: Pcm = { left: new Float32Array(size), right: new Float32Array(size) }, put = (wave: Float32Array, at = 0, gain = 1, pan = 0) => add(out, wave, at, gain, pan);
    /** Ruído que varre do grave ao agudo. */
    const sweep = (seconds: number, from: number, to: number, env: (k: number) => number) => { let a = 0, b = 0; return tone(seconds, t => { const k = t / seconds, f = from * (to / from) ** k, g = 1 - Math.exp((-TAU * f) / RATE), v = rnd() * 2 - 1; a += (v - a) * g; b += (a - b) * g * 0.4; return (a - b) * env(k) * 2; }); };
    switch (id) {
        case 'passagem': { const wind = sweep(S, 500, 6000, k => Math.sin(Math.PI * k) ** 2); for (let i = 0; i < size; i++) { const k = i / size; out.left[i] = (wind[i] || 0) * (1 - k * 0.8); out.right[i] = (wind[i] || 0) * (0.2 + k * 0.8); } break; }
        case 'surgir': { let p = 0; put(tone(0.16, t => { p += (300 + 2600 * t * 3) / RATE; return Math.sin(TAU * p) * Math.exp(-t / 0.04); })); break; }
        case 'clique': put(hiss(0.05, 1500, 7000, t => Math.exp(-t / 0.006) * 2, rnd)); break;
        case 'sininho': put(partials(84, S, BELL, 0.002)); put(partials(88, S - 0.12, BELL, 0.002), 0.12, 0.7); break;
        case 'campana': put(partials(50, S, [[0.5, 0.3, 2.6], [1, 0.5, 2], [1.19, 0.3, 1.7], [1.56, 0.22, 1.3], [2, 0.34, 1.1], [2.66, 0.16, 0.7], [4.1, 0.1, 0.35]], 0.003)); break;
        case 'brilho': [84, 88, 91, 96, 100, 103, 108].forEach((p, i) => put(partials(p, 1, BOX, 0.002), i * 0.075, 0.6, i % 2 ? 0.5 : -0.5)); break;
        case 'acerto': [72, 76, 79].forEach((p, i) => put(partials(p, 0.8, BELL, 0.003), i * 0.11, 0.8)); break;
        case 'atencao': [64, 59].forEach((p, i) => put(ensemble(p, 0.17, { detune: [-5, 5], attack: 0.01, release: 0.1, cut: 1400, square: 0.6 }, rnd), i * 0.24, 0.8)); break;
        case 'impacto': put(drop(2.2, 120, 32, 0.16, 0.5, rnd)); put(hiss(1.6, 60, 900, t => Math.exp(-t / 0.35), rnd), 0, 0.9); break;
        case 'suspense': { put(sweep(S - 0.05, 200, 9000, k => k ** 2.4), 0, 0.9); let p = 0; put(tone(S - 0.05, t => { const k = t / S; p += (110 * 2 ** (k * 2)) / RATE; return Math.sin(TAU * p) * k ** 2 * 0.4; })); break; }
        case 'tambores': for (let t = 0; t < 2; t += 0.045) put(hiss(0.06, 500, 5200, x => Math.exp(-x / 0.02), rnd), t + rnd() * 0.006, 0.28 + (t / 2) * 0.55, rnd() * 0.3 - 0.15); put(drop(0.7, 140, 55, 0.05, 0.4, rnd), 2.06, 1); put(hiss(0.7, 3000, 12000, t => Math.exp(-t / 0.2), rnd), 2.06, 0.8); break;
        case 'aplausos': for (let i = 0; i < 620; i++) { const t = rnd() * (S - 0.3), env = Math.min(1, t / 0.5) * Math.min(1, (S - 0.25 - t) / 1.4); if (env > 0) put(hiss(0.05, 500 + rnd() * 900, 2200 + rnd() * 2600, x => Math.exp(-x / (0.006 + rnd() * 0.002)), rnd), t, env * (0.15 + rnd() * 0.3), rnd() * 1.6 - 0.8); } break;
        case 'camera': put(hiss(0.05, 1200, 8000, t => Math.exp(-t / 0.008) * 2, rnd)); put(hiss(0.1, 800, 5000, t => Math.exp(-t / 0.02) * 1.6, rnd), 0.11, 0.8); break;
        case 'pagina': put(sweep(0.55, 1400, 5200, k => Math.sin(Math.PI * k) * (0.55 + 0.45 * Math.sin(k * 46)) * (k < 0.75 ? 1 : 1.4))); break;
        case 'digitar': for (let t = 0.02; t < S - 0.1; t += 0.085 + rnd() * 0.08) { put(hiss(0.04, 900, 6500, x => Math.exp(-x / 0.006) * 2, rnd), t, 0.6 + rnd() * 0.4, rnd() * 0.3 - 0.15); put(drop(0.05, 320, 190, 0.01, 0, rnd), t, 0.25); } break;
        case 'moedas': for (let i = 0; i < 7; i++) put(partials(96 + Math.floor(rnd() * 9), 0.5, [[1, 0.4, 0.14], [2.41, 0.3, 0.1], [3.9, 0.14, 0.06]], 0.001), i * 0.085 + rnd() * 0.03, 0.5 + rnd() * 0.4, rnd() - 0.5); break;
        case 'triangulo': put(partials(99, S, [[1, 0.34, 0.5], [1.62, 0.26, 0.42], [2.3, 0.18, 0.3]], 0.001)); break;
        case 'agogo': put(instrument('agogo', 60, 0.4, rnd), 0, 1, -0.2); put(instrument('agogo', 72, 0.4, rnd), 0.24, 1, 0.2); break;
    }
    if (['impacto', 'acerto', 'brilho', 'sininho'].includes(id)) room(out, 0.25);
    const ends = Math.min(size, 900); for (let i = 0; i < ends; i++) { out.left[size - 1 - i] *= i / ends; out.right[size - 1 - i] *= i / ends; }
    level(out, 0.2); return out;
};
