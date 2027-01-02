/** Músicas e efeitos escritos pela IA: ela devolve a partitura ou a receita, e o som é tocado aqui pelos instrumentos do sistema. */
import { hits, instrument, mixdown, n, pad, parseChord, random, RATE, strum, type Bar, type Note, type Pcm, type Voice } from './soundBank';

export type MadeKind = 'music' | 'effect';
/** O que dá para criar no painel de sons. */
export type SoundKind = MadeKind | 'voice';
export interface MadeSound { kind: MadeKind; name: string; about: string; seconds: number; /** A receita, para pedir ajustes depois. */ recipe: Record<string, unknown>; render: () => Promise<Pcm> }
const TONAL: Voice[] = ['piano', 'violao', 'cavaco', 'cordas', 'coral', 'sino', 'caixinha', 'sanfona', 'baixo', 'synth', 'flauta'], DRUMS: Voice[] = ['kick', 'surdo', 'caixa', 'chimbal', 'chocalho', 'triangulo', 'tamborim', 'palma', 'agogo', 'tambor'];
const LOUD: Partial<Record<Voice, number>> = { cordas: 0.11, coral: 0.1, sanfona: 0.12, synth: 0.13, baixo: 0.42, kick: 0.6, surdo: 0.55, tambor: 0.5, caixa: 0.3, chimbal: 0.13, chocalho: 0.15, triangulo: 0.14, tamborim: 0.22, palma: 0.28, agogo: 0.18, sino: 0.24, caixinha: 0.26, flauta: 0.26 };

export const MUSIC_PROMPT = `Você é compositor de trilhas para apresentações de projetos culturais no Brasil. Escreva uma música instrumental original, sem imitar melodias nem artistas conhecidos, e responda só com JSON:
{"nome":"até 4 palavras","sobre":"instrumentos e clima em até 8 palavras","bpm":60 a 160,"compasso":2, 3 ou 4,"tom":"C" ou "Am" etc.,"acordes":["C","Am","F","G7"...] um por compasso, de 8 a 24 compassos, terminando em acorde que volta bem ao primeiro,"ambiente":0 a 0.5,"camadas":[...]}
Cada camada: {"instrumento":"...","tipo":"...","volume":0 a 1,"entra":compasso inicial (0 é o primeiro),"sai":compasso em que para (opcional),"lado":-1 a 1}. De 3 a 7 camadas. Tipos:
- "base": acorde sustentado no compasso inteiro.
- "acordes": acorde tocado no "padrao".
- "arpejo": notas do acorde em sequência, com "ordem":[0,1,2,1...] (0 é a fundamental, 3 em diante sobe uma oitava, -1 é pausa) dividindo o compasso por igual.
- "baixo": fundamental grave no "padrao".
- "melodia": "notas":[[compasso, tempo, duração, grau], ...] com tempo e duração em tempos e grau da escala (0 é a tônica, 7 a oitava, negativos descem). Frases que respiram, com motivo que se repete e varia, apoiadas nas notas do acorde nos tempos fortes.
- "ritmo": percussão no "padrao".
"padrao" é um texto com 4 caracteres por tempo (16 em compasso de 4): X forte, x médio, o fraco, . silêncio.
Instrumentos de altura: ${TONAL.join(', ')}. Percussão: ${DRUMS.join(', ')}.
Faça a música crescer: comece com poucas camadas e acrescente as outras. Ritmos brasileiros quando o pedido ou o tema combinar. A música fica atrás da fala: melodia simples e percussão discreta, salvo pedido diferente.`;
export const EFFECT_PROMPT = `Você é sonoplasta. Crie um efeito sonoro curto com síntese e responda só com JSON:
{"nome":"até 3 palavras","sobre":"até 7 palavras","segundos":0.2 a 8,"camadas":[...]}
De 1 a 10 camadas: {"tipo":"tom"|"ruido"|"instrumento","inicio":segundos,"duracao":segundos,"volume":0 a 1,"ataque":segundos,"queda":segundos,"lado":-1 a 1,"vezes":1 a 24,"intervalo":segundos entre repetições,"passo":semitons somados a cada repetição}
- "tom": "onda":"seno"|"triangular"|"quadrada"|"serra","de":Hz,"ate":Hz (desliza de um para o outro),"vibrato":0 a 1.
- "ruido": "de" e "ate" em Hz, o centro da faixa que varre; "largura":0.1 (assobio) a 1 (vento, mar, chuva).
- "instrumento": "instrumento" e "nota" em MIDI. Com altura: ${TONAL.join(', ')}. Percussão: ${DRUMS.join(', ')}.
"ataque" é o tempo até o volume máximo e "queda" é o tempo em que some. Combine camadas para dar corpo: um ataque curto, o som principal e um final. Sem silêncio no começo.`;

type Raw = Record<string, unknown>;
const num = (v: unknown, low: number, high: number, other: number) => { const x = Number(v); return v === null || v === undefined || v === '' || !Number.isFinite(x) ? other : Math.min(high, Math.max(low, x)); };
const word = (v: unknown, size: number, other: string) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, size) : other);
const list = (v: unknown, max: number): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => Boolean(x) && typeof x === 'object').slice(0, max) : []);
const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "F#m7" → semitom da fundamental e qualidade conhecida. */
export const readChord = (text: unknown): { root: number; kind: string } | null => { const m = String(text ?? '').trim().match(/^([A-G])([#b♯♭]?)([^/]*)/); if (!m) return null; const t = m[3].replace(/\s/g, ''), kind = /^(maj7|M7|7M|Δ)/.test(t) ? 'M7' : /^(m|min|-)(?!aj)/.test(t) ? (/9/.test(t) ? 'm9' : /7/.test(t) ? 'm7' : 'm') : /sus/.test(t) ? 'sus' : /9/.test(t) ? '9' : /7/.test(t) ? '7' : /6/.test(t) ? '6' : ''; return { root: (NAMES[m[1]] + (/[#♯]/.test(m[2]) ? 1 : /[b♭]/.test(m[2]) ? 11 : 0)) % 12, kind }; };
const parse = (text: string): Raw => { const from = text.indexOf('{'), to = text.lastIndexOf('}'); if (from < 0 || to <= from) throw new SyntaxError('JSON'); return JSON.parse(text.slice(from, to + 1)) as Raw; };

const song = (r: Raw): MadeSound => {
    const beats = Math.round(num(r.compasso, 2, 4, 4)), key = readChord(r.tom) || { root: 0, kind: '' }, minor = key.kind.startsWith('m'), scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11], tonic = 48 + (key.root > 7 ? key.root - 12 : key.root);
    const chords = (Array.isArray(r.acordes) ? r.acordes : []).map(readChord).filter((c): c is NonNullable<typeof c> => Boolean(c)).slice(0, 32), layers = list(r.camadas, 10); if (chords.length < 2 || !layers.length) throw new Error('RECEITA_VAZIA');
    while (chords.length < 8) chords.push(...chords.slice(0, 8 - chords.length));
    // Um minuto e meio basta: a trilha se repete sem emenda.
    const bpm = Math.max(num(r.bpm, 50, 180, 96), (chords.length * beats * 60) / 90), bars = chords.length, rnd = random(53), notes: Note[] = [];
    for (const layer of layers) {
        const voice = String(layer.instrumento || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') as Voice, tonal = TONAL.includes(voice); if (!tonal && !DRUMS.includes(voice)) continue;
        const gain = (LOUD[voice] ?? 0.3) * num(layer.volume, 0.05, 1, 0.6) * 1.35, first = Math.round(num(layer.entra, 0, bars - 1, 0)), last = Math.round(num(layer.sai, first + 1, bars, bars)), side = num(layer.lado, -0.8, 0.8, 0), kind = tonal ? String(layer.tipo) : 'ritmo', raw = String(layer.padrao || '').replace(/[^Xxo.]/g, ''), steps = raw || (kind === 'baixo' ? 'X...' : 'X...x...').padEnd(beats * 4, '.'), unit = beats / Math.max(1, steps.length);
        if (kind === 'melodia') {
            for (const item of (Array.isArray(layer.notas) ? layer.notas : []).slice(0, 400)) { if (!Array.isArray(item)) continue; const [b, t, d, g] = item.map(Number); if (![b, t, d, g].every(Number.isFinite) || b < first || b >= last || t < 0 || t >= beats) continue; const degree = Math.round(Math.max(-7, Math.min(16, g))), low = voice === 'baixo' ? 0 : 24; notes.push(n(Math.floor(b) * beats + t, Math.max(0.2, Math.min(8, d)), tonic + low + scale[((degree % 7) + 7) % 7] + 12 * Math.floor(degree / 7), voice, gain, side)); }
            continue;
        }
        for (let i = first; i < last; i++) {
            const c = chords[i], root = 48 + (c.root > 7 ? c.root - 12 : c.root), chord = parseChord(`0${c.kind}`).tones.map(t => root + t), bar: Bar = { i, bars, at: i * beats, chord, root, rnd, tone: step => chord[step % chord.length] + 12 * Math.floor(step / chord.length) }, pan = (note: Note): Note => ({ ...note, pan: Math.max(-0.9, Math.min(0.9, (note.pan || 0) * 0.6 + side)) });
            if (kind === 'ritmo') notes.push(...hits(bar, voice, steps, unit, gain, side, voice === 'surdo' ? 43 : 60));
            else if (kind === 'baixo') [...steps].forEach((ch, k) => { if (ch !== '.') { const rest = [...steps].slice(k + 1).findIndex(x => x !== '.'); notes.push(n(bar.at + k * unit, Math.min(2, (rest < 0 ? steps.length - k : rest + 1) * unit * 0.92), root - 12, voice, gain * (ch === 'X' ? 1 : ch === 'x' ? 0.75 : 0.5), side)); } });
            else if (kind === 'arpejo') { const order = (Array.isArray(layer.ordem) ? layer.ordem : [0, 1, 2, 1, 3, 2, 1, 2]).map(Number).filter(Number.isFinite).slice(0, 24), each = beats / order.length; order.forEach((step, k) => { if (step >= 0) notes.push(n(bar.at + k * each, Math.max(0.5, each * 1.8), bar.tone(Math.min(9, Math.round(step))) + 12, voice, gain * (k % 4 ? 0.8 : 1) * (0.94 + rnd() * 0.1), side)); }); }
            else if (kind === 'acordes') notes.push(...strum(bar, voice, steps.replace(/o/g, 'x'), unit, Math.max(0.5, Math.min(2, unit * 4)), gain * 0.6, side).map(pan));
            else notes.push(...pad(bar, voice, beats, gain * 0.9).map(pan));
        }
    }
    if (!notes.length) throw new Error('RECEITA_VAZIA');
    const beat = 60 / bpm, length = bars * beats;
    return { kind: 'music', name: word(r.nome, 40, 'Música nova'), about: word(r.sobre, 70, 'Criada com a GCP IA'), seconds: Math.round(length * beat * 10) / 10, recipe: r, render: () => mixdown({ notes: notes.slice(0, 4000), beat, length, wet: num(r.ambiente, 0, 0.5, 0.2) }) };
};

const TAU = Math.PI * 2;
const fx = (r: Raw): MadeSound => {
    const layers = list(r.camadas, 12); if (!layers.length) throw new Error('RECEITA_VAZIA');
    const plan = layers.map(l => ({ l, at: num(l.inicio, 0, 8, 0), times: Math.round(num(l.vezes, 1, 24, 1)), gap: num(l.intervalo, 0.02, 3, 0.15), len: num(l.duracao, 0.02, 8, 0.4) })), need = Math.max(...plan.map(p => p.at + (p.times - 1) * p.gap + p.len)), seconds = Math.round(Math.min(10, Math.max(num(r.segundos, 0.1, 8, need), Math.min(need, 9)) + 0.05) * 100) / 100;
    const render = async (): Promise<Pcm> => {
        const size = Math.round(seconds * RATE), out: Pcm = { left: new Float32Array(size), right: new Float32Array(size) }, rnd = random(97);
        for (const { l, at, times, gap, len } of plan) {
            const gain = num(l.volume, 0, 1, 0.6), side = num(l.lado, -1, 1, 0), attack = num(l.ataque, 0, len, 0.005), fall = num(l.queda, 0.005, 8, len * 0.5), step = num(l.passo, -12, 12, 0), kind = String(l.tipo), voice = String(l.instrumento || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') as Voice;
            for (let k = 0; k < times; k++) {
                const start = Math.round((at + k * gap) * RATE); if (start >= size) break; const shift = 2 ** ((step * k) / 12); let wave: Float32Array;
                if (kind === 'instrumento' && (TONAL.includes(voice) || DRUMS.includes(voice))) wave = instrument(voice, Math.round(num(l.nota, 24, 100, 60) + step * k), len, rnd).slice();
                else {
                    wave = new Float32Array(Math.round(len * RATE)); const from = num(l.de, 20, 14000, 440) * shift, to = num(l.ate, 20, 14000, from / shift) * shift, shape = String(l.onda || 'seno'), shake = num(l.vibrato, 0, 1, 0) * 0.03, wide = num(l.largura, 0.05, 1, 0.5); let phase = 0, low = 0, band = 0;
                    for (let i = 0; i < wave.length; i++) {
                        const t = i / RATE, f = Math.min(15000, from * (to / from) ** (t / len) * (1 + Math.sin(TAU * 6 * t) * shake)), env = (attack && t < attack ? t / attack : Math.exp(-Math.max(0, t - attack) / fall)) * Math.min(1, (wave.length - i) / 500);
                        if (kind === 'ruido') { const g = 2 * Math.sin(Math.PI * Math.min(0.24, f / RATE)), white = rnd() * 2 - 1, high = white - low - band * (0.12 + wide * 1.3); band += g * high; low += g * band; wave[i] = band * env * (0.35 + wide * 0.9); }
                        else { phase = (phase + f / RATE) % 1; const s = Math.sin(TAU * phase); wave[i] = (shape === 'quadrada' ? Math.tanh(s * 5) * 0.55 : shape === 'serra' ? [1, 2, 3, 4, 5, 6].reduce((sum, h) => (f * h < 16000 ? sum + Math.sin(TAU * phase * h) / h : sum), 0) * 0.5 : shape === 'triangular' ? (Math.asin(s) * 2) / Math.PI : s) * env; }
                    }
                }
                const a = gain * Math.min(1, 1 - side), b = gain * Math.min(1, 1 + side); for (let i = 0; i < wave.length && start + i < size; i++) { out.left[start + i] += wave[i] * a; out.right[start + i] += wave[i] * b; }
            }
        }
        // Pico parelho com o dos efeitos da biblioteca e final sem estalo.
        let peak = 0; for (let i = 0; i < size; i++) peak = Math.max(peak, Math.abs(out.left[i]), Math.abs(out.right[i])); if (peak < 1e-4) throw new Error('RECEITA_VAZIA'); const k = 0.8 / peak, end = Math.min(size, 900); for (let i = 0; i < size; i++) { const g = k * Math.min(1, (size - i) / end); out.left[i] *= g; out.right[i] *= g; }
        return out;
    };
    return { kind: 'effect', name: word(r.nome, 40, 'Efeito novo'), about: word(r.sobre, 70, 'Criado com a GCP IA'), seconds, recipe: r, render };
};
export const readSound = (kind: MadeKind, text: string): MadeSound => (kind === 'music' ? song : fx)(parse(text));
