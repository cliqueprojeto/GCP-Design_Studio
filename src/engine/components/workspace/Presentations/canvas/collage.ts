/** Colagens prontas: fotos com molduras, formas e títulos, tudo solto e editável depois de incluir. */
import { contrast, isHex, mix, readable } from './palette';
import type { CanvasNode, DeckStyle, ImageLook } from './types';

type Piece = Partial<CanvasNode> & Pick<CanvasNode, 'kind' | 'x' | 'y' | 'w' | 'h'>;
/** Ferramentas de uma colagem. A cena tem 960 x 540. */
interface Pen { photo: (x: number, y: number, w: number, h: number, img?: ImageLook, rot?: number) => void; box: (x: number, y: number, w: number, h: number, color: string, extra?: Partial<CanvasNode>) => void; text: (x: number, y: number, w: number, value: string, size: number, extra?: Partial<CanvasNode>) => void; s: DeckStyle }
export const COLLAGE_W = 960, COLLAGE_H = 540;
export const COLLAGES: { id: string; label: string; photos: number; draw: (p: Pen) => void }[] = [
    { id: 'polaroids', label: 'Mural de polaroids', photos: 5, draw: p => { ([[40, 40, -7], [250, 20, 4], [470, 46, -3], [690, 24, 6]] as const).forEach(([x, y, r]) => p.photo(x, y, 215, 255, { frame: 'polaroid', frameColor: '#ffffff' }, r)); p.photo(600, 275, 210, 248, { frame: 'polaroid', frameColor: '#ffffff' }, -5); p.text(60, 350, 500, 'Nossos melhores momentos', 44); } },
    { id: 'varal', label: 'Varal de fotos', photos: 4, draw: p => { p.box(20, 92, 920, 3, p.s.muted); ([[50, -3], [276, 2], [502, -2], [728, 3]] as const).forEach(([x, r]) => p.photo(x, 70, 190, 250, { frame: 'clip', frameColor: '#ffffff' }, r)); p.text(80, 380, 800, 'Memórias do projeto', 46, { align: 'center' }); } },
    { id: 'tira', label: 'Tira de filme', photos: 4, draw: p => { [0, 240, 480, 720].forEach(x => p.photo(x, 130, 241, 280, { frame: 'film', frameColor: '#111318' })); p.text(40, 40, 880, 'Por trás das cenas', 44); p.text(40, 440, 880, 'Ensaios, montagem e estreia', 22, { color: p.s.muted, bold: false }); } },
    { id: 'antes', label: 'Antes e depois', photos: 2, draw: p => { p.photo(40, 40, 430, 380, { radius: 18 }); p.photo(490, 40, 430, 380, { radius: 18 }); p.text(40, 440, 430, 'Antes', 32, { align: 'center' }); p.text(490, 440, 430, 'Depois', 32, { align: 'center' }); } },
    { id: 'moodboard', label: 'Painel de referências', photos: 5, draw: p => { p.photo(30, 30, 330, 480, {}); p.photo(376, 30, 250, 232, {}); p.photo(642, 30, 288, 150, {}); p.photo(376, 278, 250, 232, {}); p.photo(642, 196, 288, 190, {}); [p.s.accent, p.s.accent2, p.s.soft, p.s.ink].forEach((c, i) => p.box(642 + i * 72, 402, 72, 108, c)); } },
    { id: 'circulos', label: 'Círculos', photos: 4, draw: p => { p.box(44, 92, 340, 340, mix(p.s.accent, p.s.bg, 0.72), { shape: 'ellipse' }); p.photo(64, 82, 340, 340, { mask: 'ellipse' }); p.photo(430, 40, 200, 200, { mask: 'ellipse' }); p.photo(650, 50, 260, 260, { mask: 'ellipse' }); p.photo(452, 262, 170, 170, { mask: 'ellipse' }); p.text(430, 448, 490, 'Gente que faz', 42); } },
    { id: 'colmeia', label: 'Colmeia', photos: 5, draw: p => { ([[40, 30], [40, 262], [242, 146], [444, 30], [444, 262]] as const).forEach(([x, y]) => p.photo(x, y, 252, 218, { mask: 'hexagon' })); p.text(715, 200, 225, 'Nossa rede', 40); } },
    { id: 'arcos', label: 'Arcos', photos: 3, draw: p => { [0, 1, 2].forEach(i => p.photo(40 + i * 300, i === 1 ? 30 : 80, 280, i === 1 ? 400 : 350, { mask: 'archRound' })); p.text(40, 452, 880, 'Espetáculo, oficina e encontro', 34, { align: 'center' }); } },
    { id: 'album', label: 'Página de álbum', photos: 4, draw: p => { p.box(20, 20, 920, 500, '#f4ecdd'); p.photo(60, 56, 380, 270, { frame: 'album', frameColor: '#8a6b45' }, -2); p.photo(480, 50, 200, 250, { frame: 'album', frameColor: '#8a6b45' }, 3); p.photo(710, 66, 190, 190, { frame: 'album', frameColor: '#8a6b45' }, -3); p.photo(520, 312, 380, 180, { frame: 'album', frameColor: '#8a6b45' }, 1); p.text(70, 380, 420, 'Diário de viagem', 42, { color: '#4b3621' }); } },
    { id: 'revista', label: 'Capa de revista', photos: 3, draw: p => { p.photo(0, 0, 560, 540, {}); p.box(560, 0, 400, 540, p.s.accent); p.text(600, 50, 330, 'Arte em movimento', 50, { color: readable(p.s.accent) }); p.photo(600, 320, 155, 180, {}); p.photo(770, 320, 155, 180, {}); } },
    { id: 'rasgado', label: 'Papel rasgado', photos: 3, draw: p => { p.box(36, 46, 420, 300, mix(p.s.accent, p.s.bg, 0.5), { rot: -3 }); p.photo(50, 40, 420, 310, { mask: 'torn' }, -2); p.photo(500, 60, 400, 220, { mask: 'torn' }, 3); p.photo(470, 290, 300, 220, { mask: 'torn' }, -4); p.text(60, 390, 390, 'Recortes da cidade', 42); } },
    { id: 'linha', label: 'Linha do tempo', photos: 4, draw: p => { p.box(40, 308, 880, 4, p.s.accent); [0, 1, 2, 3].forEach(i => { const x = 50 + i * 222; p.photo(x, 60, 196, 210, { radius: 14 }); p.box(x + 87, 299, 22, 22, p.s.accent, { shape: 'ellipse' }); p.text(x, 340, 196, ['Pesquisa', 'Criação', 'Estreia', 'Circulação'][i], 24, { align: 'center' }); p.text(x, 380, 196, 'Conte o que aconteceu', 16, { align: 'center', color: p.s.muted, bold: false, fontRole: 'body', font: p.s.body }); }); } },
    { id: 'publicacoes', label: 'Publicações', photos: 3, draw: p => { [0, 1, 2].forEach(i => p.photo(60 + i * 290, i === 1 ? 40 : 76, 260, 390, { frame: 'post', frameColor: '#ffffff' })); } },
    { id: 'pilhas', label: 'Pilhas de fotos', photos: 2, draw: p => { p.photo(40, 50, 440, 360, { frame: 'stack', frameColor: '#ffffff' }); p.photo(530, 120, 380, 320, { frame: 'stack', frameColor: '#ffffff' }); p.text(40, 440, 480, 'Edição anterior', 38); } },
];
/** Elementos da colagem, com as fotos escolhidas nos lugares na ordem dada. */
export const collageNodes = (id: string, look: DeckStyle, make: () => string, photos: { src: string; nw?: number; nh?: number }[] = [], ground = look.bg): CanvasNode[] => {
    // O texto precisa ser lido no fundo do slide aberto, que pode não ser o do estilo.
    const on = isHex(ground) ? ground : look.bg, clear = contrast(look.ink, on) >= 4, ink = clear ? look.ink : readable(on), s: DeckStyle = { ...look, bg: on, ink, muted: clear && contrast(look.muted, on) >= 3 ? look.muted : mix(ink, on, 0.3) };
    const nodes: CanvasNode[] = []; let next = 0;
    const add = (n: Piece) => nodes.push({ color: '#ffffff', ...n, id: make() } as CanvasNode);
    COLLAGES.find(c => c.id === id)!.draw({
        s, photo: (x, y, w, h, img = {}, rot) => { const pick = photos[next++]; add({ kind: 'image', x, y, w, h, rot, src: pick?.src, img: { ...img, nw: pick?.nw, nh: pick?.nh } }); },
        box: (x, y, w, h, color, extra = {}) => add({ kind: 'shape', shape: 'rect', strokeW: 0, corner: 'square', x, y, w, h, color, ...extra }),
        text: (x, y, w, text, fontSize, extra = {}) => add({ kind: 'text', x, y, w, h: fontSize * 1.3, text, fontSize, bold: true, color: s.ink, font: s.head, fontRole: 'head', ...extra }),
    });
    return nodes;
};
