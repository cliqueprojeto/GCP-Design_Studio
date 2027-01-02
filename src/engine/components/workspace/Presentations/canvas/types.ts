/** Quadro livre: tela infinita com notas, formas, molduras, conectores e conteúdo do GCP. */
import type { ColumnFormula } from './formula';
export type Side = 't' | 'r' | 'b' | 'l';
export type EdgeDash = 'solid' | 'dashed' | 'dotted' | 'dashdot' | 'zigzag' | 'wave' | 'double' | 'glow';
export type Transition = 'fly' | 'smooth' | 'fade' | 'slide' | 'up' | 'cover' | 'wipe' | 'dark' | 'zoom' | 'iris' | 'none';
export interface NodeLink { type: 'none' | 'page' | 'url' | 'email' | /** Slide desta apresentação. */ 'slide' | /** Arquivo enviado ao Storage. */ 'file'; target: string; label?: string }
export type ChartType = 'column' | 'bar' | 'columnGroup' | 'columnStack' | 'barStack' | 'line' | 'lines' | 'pie' | 'donut' | 'half' | 'area' | 'areaStack' | 'dots' | 'scatter' | 'radar' | 'funnel' | 'progress' | 'people' | 'kpi';
/** De onde vêm os números, para atualizar depois. */
export interface ChartLink { kind: 'database' | 'budget' | /** Tabela da própria apresentação: acompanha sozinho. */ 'table'; id: string; name: string; /** Campo que agrupa e campo somado; sem o segundo, conta as linhas. */ by: string; value?: string; op?: 'sum' | 'avg' | 'count'; updatedAt?: string }
export interface NodeChart { type: ChartType; title: string; format?: 'brl' | 'number' | 'percent'; /** Nomes das séries, quando há mais de uma. */ series?: string[]; items: { label: string; value: number; values?: number[] }[]; colors?: string[]; vary?: boolean; labels?: boolean; legend?: boolean; grid?: boolean; source?: string; link?: ChartLink }
/** Linha de medida de um slide: guia inteira num eixo ou medição entre dois pontos. Só aparece na edição. */
export interface SlideGuide { id: string; axis?: 'x' | 'y'; at?: number; line?: [number, number, number, number]; color?: string; dash?: 'solid' | 'dashed' | 'dotted' }
/** Aparência própria de uma célula. */
export interface CellLook { bg?: string; bgAlpha?: number; color?: string; align?: 'left' | 'center' | 'right'; bold?: boolean; italic?: boolean; size?: number; /** Fonte só desta célula. */ font?: string }
export interface NodeTable { columns: string[]; rows: string[][]; right?: number[]; footer?: string[]; /** A linha de total é somada pelo sistema. */ sum?: boolean; /** Colunas que não entram na soma. */ noSum?: number[]; /** Colunas calculadas por fórmula. */ auto?: ColumnFormula[]; /** A primeira linha não é cabeçalho. */ noHead?: boolean; look?: 'lines' | 'bands' | 'grid' | 'clean'; line?: string; /** Espaço entre as células. Zero: coladas e de cantos retos. */ gap?: number; /** Proporções; sem elas, a largura segue o texto. */ widths?: number[]; heights?: number[]; merges?: { r: number; c: number; rs: number; cs: number }[]; /** Chave "linha:coluna". */ cells?: Record<string, CellLook> }

/** Divisão do mosaico: linha (r) ou coluna (c), com as proporções e, em cada parte, outra divisão ou o número da foto. */
export interface MosaicSplit { d: 'r' | 'c'; s: number[]; k: (MosaicSplit | number)[] }
export interface MosaicItem { src?: string; original?: string; img?: ImageLook; comp?: PhotoComp }
/** Camada de uma imagem composta. Medidas em pontos da imagem de fundo, a partir do centro da camada. */
export interface PhotoLayer { id: string; kind: 'photo' | 'text' | 'fill'; name: string; src?: string; x: number; y: number; w: number; h: number; rot?: number; opacity?: number; blend?: 'source-over' | 'multiply' | 'screen' | 'overlay' | 'soft-light' | 'hard-light' | 'darken' | 'lighten' | 'color-dodge' | 'color-burn' | 'difference' | 'hue' | 'saturation' | 'color' | 'luminosity'; hidden?: boolean; locked?: boolean; flip?: boolean; shadow?: boolean; text?: string; font?: string; size?: number; bold?: boolean; align?: 'left' | 'center' | 'right'; paint?: 'solid' | 'linear' | 'vignette'; color?: string; color2?: string }
/** Fundo e camadas guardados para reabrir; `flat` é o arquivo final a que correspondem. */
export interface PhotoComp { flat: string; base: string; layers: PhotoLayer[] }
/** Colagem de fotos. A cor do elemento é a das bordas. */
export interface NodeMosaic { tree: MosaicSplit; items: MosaicItem[]; /** Espaço entre as fotos e em volta. */ gap: number; edge?: number; radius?: number; mask?: string }
export interface NodeQr { type: 'link' | 'whatsapp' | 'pix' | 'wifi' | 'place' | 'event' | 'vcard' | 'email' | 'phone' | 'sms' | 'text'; /** O que o leitor recebe. */ data: string; fields: Record<string, string>; dot: 'rounded' | 'dots' | 'square' | 'classy' | 'bars' | 'diamond'; eye: 'rounded' | 'circle' | 'square' | 'leaf'; eyeColor?: string; /** Vazio: transparente. */ bg?: string; logo?: string; frame: 'none' | 'card' | 'bottom' | 'top' | 'bubble' | 'corners'; call?: string; /** Cor da moldura. */ tint?: string }
/** Fundo de uma caixa de texto. */
export interface TextBack { color: string; opacity?: number; pad?: number; radius?: number; line?: string; lineW?: number }

export interface CanvasNode {
    id: string;
    /** Texto com trechos diferentes. `text` guarda sempre a versão simples. */
    rich?: Para[];
    /** Grupo: elementos com o mesmo valor andam juntos. */
    g?: string;
    /** Papel da cor no estilo da apresentação: é o que muda ao trocar de estilo. */
    role?: Role; textRole?: Role; fontRole?: 'head' | 'body';
    underline?: boolean; strike?: boolean; upper?: boolean; list?: 'bullet' | 'number' | 'check'; letter?: number; lh?: number; valign?: 'top' | 'middle' | 'bottom';
    effect?: TextEffect;
    /** Opacidade só do preenchimento e só do contorno. */
    alpha?: number; strokeAlpha?: number;
    strokeColor?: string; strokeW?: number; strokeDash?: 'solid' | 'dashed' | 'dotted';
    /** Segunda cor do degradê e sombra do elemento. */
    color2?: string; shadow?: number;
    /** Forma da biblioteca (shape 'lib'). */
    lib?: string;
    /** Só nas molduras: fora da apresentação, tempo no vídeo (s) e imagem de fundo. */
    hidden?: boolean; hold?: number; bgImage?: string; bgDim?: number;
    kind: 'note' | 'page' | 'image' | 'shape' | 'text' | 'frame' | 'draw' | 'button' | 'chart' | 'media' | 'table' | 'icon' | 'mosaic' | 'qr';
    x: number; y: number; w: number; h: number;
    /** Ordem de desenho; entre as molduras, é a ordem dos slides. */
    z?: number;
    color: string;
    text?: string;
    media?: { type: 'youtube' | 'audio' | 'video'; src: string; name?: string; /** Imagem que aparece com o vídeo parado. */ poster?: string; /** Toca sozinho quando o slide chega. */ auto?: boolean };
    /** Documento do GCP incorporado. O título é o do momento da inclusão e serve de reserva. */
    pageId?: string; pageTitle?: string;
    src?: string;
    shape?: 'rect' | 'ellipse' | 'diamond' | 'triangle' | 'poly' | 'lib';
    /** Pontos do polígono, de 0 a 100. */
    poly?: string;
    corner?: 'square' | 'rounded' | 'pill';
    /** Traço livre: x e y relativos ao elemento. */
    points?: number[]; stroke?: number; tip?: 'end' | 'both';
    fontSize?: number; bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right' | 'justify'; textColor?: string; font?: string;
    link?: NodeLink;
    anim?: 'none' | 'fade' | 'slide-up' | 'slide-left' | 'zoom' | 'pop' | 'spin' | 'pulse' | 'float' | 'wiggle';
    animDur?: number;
    /** Vazio: automático, em ordem de leitura. */
    animDelay?: number;
    /** Som que toca quando o elemento entra (ou, na moldura, quando o slide chega). */
    sound?: Clip;
    /** Narração do elemento ou, na moldura, do slide. */
    voice?: Clip;
    /** Só nas molduras: ordem das falas. */
    talk?: SlideTalk;
    /** Molduras em que o elemento aparece; vazio: pela posição. */
    slides?: string[];
    // Só nas molduras
    slideTr?: Transition; slideDur?: number; hideTitle?: boolean; notes?: string;
    button?: { variant: string; shape: string };
    chart?: NodeChart; table?: NodeTable; guides?: SlideGuide[];
    fill?: 'solid' | 'gradient' | 'glass';
    /** Traços do ícone (só marcas de desenho do SVG). */
    icon?: string;
    /** Rotação em graus e transparência (0 a 1). */
    rot?: number; opacity?: number; locked?: boolean;
    /** Desenho espelhado (formas, ícones e traços). Nas imagens, fica em `img`. */
    flip?: 'x' | 'y' | 'xy';
    /** Ajustes da imagem: não mudam o arquivo. `original` é a imagem antes do recorte de fundo. */
    img?: ImageLook; original?: string; comp?: PhotoComp;
    mosaic?: NodeMosaic; qr?: NodeQr; back?: TextBack;
}
export type Role = 'bg' | 'ink' | 'muted' | 'accent' | 'accent2' | 'soft' | 'onAccent';
/** Trecho com aparência própria. O que falta vem do elemento. */
export interface Run { t: string; b?: boolean; i?: boolean; u?: boolean; s?: boolean; c?: string; z?: number; f?: string }
export interface Para { runs: Run[]; align?: 'left' | 'center' | 'right' | 'justify'; list?: 'bullet' | 'number' | 'check' | 'none'; level?: number; before?: number; /** No justificado, a última linha também ocupa a largura toda. */ full?: boolean }
export interface TextEffect { type: 'shadow' | 'lift' | 'hollow' | 'splice' | 'echo' | 'neon' | 'glitch' | 'background' | 'curve'; color?: string; amount?: number }
/** Cores e fontes da apresentação. */
export interface DeckStyle { id: string; label: string; bg: string; ink: string; muted: string; accent: string; accent2: string; soft: string; onAccent: string; head: string; body: string }
/** Ilustração no lugar da foto que ainda não foi escolhida, nas cores do estilo. */
export type SceneId = 'palco' | 'ondas' | 'arcos' | 'folhas' | 'cidade' | 'geo' | 'retrato' | 'som' | 'serra' | 'festa' | 'atelie' | 'fogos' | 'livros' | 'cinema';
/** Desenho vetorial livre: marcas de SVG já filtradas e a área que ocupam. */
export interface VectorArt { x?: number; y?: number; w: number; h: number; body: string; /** O que foi pedido, para descrever e refazer. */ about?: string }
export interface PhotoScene { id: SceneId; /** Fundo, destaque, segunda cor e tom suave. */ colors: [string, string, string, string] }
export interface ImageLook { scene?: PhotoScene; art?: VectorArt; /** Tamanho original do arquivo. */ nw?: number; nh?: number; warm?: number; duo?: [string, string]; mask?: 'ellipse' | string; /** Foto dentro de uma palavra ou letra. */ word?: string; /** Moldura com desenho (celular, polaroid…) e a cor dela. */ frame?: import('./photo').FrameId; frameColor?: string; /** Lugar e tamanho da estampa no mockup. */ spot?: import('./mockups').Spot; /** Acabamento do mockup: realista, com mapa de luz (padrão), ou ilustrado. */ finish?: 'flat'; /** Outras imagens no mesmo mockup, na frente da primeira. */ prints?: import('./mockups').Print[]; brightness?: number; contrast?: number; saturate?: number; hue?: number; sepia?: number; gray?: number; blur?: number; radius?: number; border?: number; borderColor?: string; shadow?: boolean; flipX?: boolean; flipY?: boolean; fit?: 'cover' | 'contain'; crop?: { x: number; y: number; w: number; h: number } }
export interface CanvasEdge {
    id: string; from: string; to: string; z?: number; fromSide?: Side; toSide?: Side; arrow?: 'end' | 'both' | 'none'; label?: string;
    style?: 'straight' | 'elbow' | 'curve'; color?: string; dash?: EdgeDash; width?: number;
}
export interface CanvasBg { theme?: string; /** Cor própria (theme 'color'); com a segunda, vira degradê. */ color?: string; color2?: string; pattern?: 'dots' | 'grid' | 'lines' | 'none'; image?: string; fit?: 'cover' | 'contain' | 'tile'; dim?: number; imageDark?: boolean; focusX?: number; focusY?: number }
export interface PresentSettings { transition: Transition; duration: number; timer?: { mode: 'off' | 'up' | 'down'; minutes: number } }
export interface CanvasData { nodes: CanvasNode[]; edges: CanvasEdge[]; bg?: CanvasBg; present?: PresentSettings; style?: DeckStyle; /** Slides um a um ou quadro livre. */ view?: 'slides' | 'free'; recordings?: Recording[]; /** Fontes que vieram com um arquivo importado. */ fonts?: DeckFont[]; /** Trilha e opções de som da apresentação. */ audio?: DeckAudio }
/** Som usado na apresentação: endereço do arquivo ou `som:<id>`, da biblioteca do sistema. */
export interface Clip { src: string; name: string; /** Duração em segundos. */ seconds?: number; /** De 0 a 1. */ volume?: number; /** Espera, em segundos, depois da hora de começar. */ delay?: number; /** O que é dito: vira legenda. */ text?: string; /** Narração com IA: a voz e o jeito de falar, para trocar depois. */ by?: string; manner?: string; /** Vez desta fala no slide. */ turn?: number }
/** Ordem das falas de um slide. Sem nada, cada fala começa quando o elemento aparece. */
export interface SlideTalk { /** Uma depois da outra, na ordem da lista. */ list?: boolean; /** Cada elemento aparece quando a sua fala começa. */ show?: boolean }
export interface DeckAudio { music?: Clip; /** Quanto a música e os efeitos abaixam enquanto alguém fala (padrão: medium). */ balance?: 'off' | 'soft' | 'medium' | 'strong'; /** Passa de slide sozinha ao apresentar. */ auto?: boolean; /** Mostra a narração escrita ao apresentar. */ captions?: boolean; /** Áudios enviados, gravados ou gerados, para usar de novo. */ files?: Clip[] }
export interface DeckFont { family: string; url: string }
export interface Recording { id: string; url: string; name: string; seconds: number; createdAt: string; by: string }
export interface Camera { x: number; y: number; zoom: number }

export const uid = (prefix: string) => prefix + (globalThis.crypto?.randomUUID?.().replace(/-/g, '').slice(0, 14) || Math.random().toString(36).slice(2, 16));
