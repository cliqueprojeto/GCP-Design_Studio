/** Mockups, fotos, colagens, decorações, vídeos, sons, fórmulas e gráficos completos como operações. Usado pelo conector, na Web e no computador. */
import { readArt } from './art';
import { brandStyle, logoFor, type BrandCore } from './brand';
import { CHARTS, castChart, isMany, sampleChart } from './chart';
import { COLLAGES, collageNodes, COLLAGE_H, COLLAGE_W } from './collage';
import { DECOR, DECOR_GROUPS, decorNodes, findDecor, TONES, type DecorGroup, type DecorTone } from './decor';
import { formulaText, loops, parseFormula, type FormulaFormat } from './formula';
import { pageSizeOf } from './formats';
import { contentOf, framesOf } from './geometry';
import { youtubeId } from './media';
import { KITS, layersOf, MAX_PRINTS, MOCKUPS, MOCKUP_GROUPS, mockupOf, paperOf, withLayers, type Print, type PrintMode, type Spot } from './mockups';
import { applyStyle, isHex, styleOf } from './palette';
import { FRAMES } from './photo';
import { kitScene, productNode, type ArtSize } from './products';
import { findSound, MOODS, PREFIX, SOUNDS } from './soundBank';
import { chartOfType, MAX_COLS, replaceTable, setFormula, setTotal, TABLE_LOOKS } from './table';
import { uid, type CanvasData, type CanvasNode, type ChartType, type Clip, type DeckAudio, type ImageLook, type NodeChart } from './types';

export interface StudioOp { op: string; id?: string; slide?: number; [key: string]: any }
export type StudioBrand = BrandCore & { id: string; images?: string[]; graphics?: string[] };
export interface StudioTools {
    brands?: StudioBrand[]; brandId?: string;
    /** Sons guardados para a equipe. */
    sounds?: Clip[];
    /** O endereço é de um arquivo do próprio sistema, que esta pessoa pode usar? */
    trusted?: (url: string) => boolean;
}
type Aliases = Map<string, string>;
const NEW_PAGE = ['kit', 'colagem'], ON_NODE = ['moldura', 'alinhar', 'inverter', 'formula', 'total', 'tabela_visual'], OTHER = ['mockup', 'foto', 'decoracao', 'video', 'som', 'falas', 'trilha', 'grafico_completo', 'marca', 'logomarca'];
const ALL = new Set([...NEW_PAGE, ...ON_NODE, ...OTHER]);
export const isStudioOp = (op: { op: string }) => ALL.has(op.op);
export const makesPage = (op: { op: string }) => NEW_PAGE.includes(op.op);

const num = (value: unknown, min: number, max: number) => { if (value === undefined || value === null || value === '') return undefined; const v = Number(value); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined; };
const str = (value: unknown, max: number) => String(value ?? '').slice(0, max), list = (value: unknown, max: number): any[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]).slice(0, max);
const MODES: Record<string, PrintMode> = { estampa: 'area', inteiro: 'full', repetir: 'tile' }, BALANCE: Record<string, NonNullable<DeckAudio['balance']>> = { desligado: 'off', leve: 'soft', medio: 'medium', forte: 'strong' };
const nodeOf = (data: CanvasData, id: unknown, aliases: Aliases) => { const real = aliases.get(String(id ?? '')); return real ? data.nodes.find(n => n.id === real) : undefined; };
const brandOf = (tools: StudioTools, name?: unknown) => { const all = tools.brands || [], term = String(name || '').trim().toLocaleLowerCase('pt-BR'); return term ? all.find(b => b.id === name || b.name.toLocaleLowerCase('pt-BR') === term) : all.find(b => b.id === tools.brandId) || all[0]; };
/** Medidas escritas no nome do arquivo ao enviar pelo conector: mantêm a proporção sem abrir a imagem. */
const sizeInName = (url: string) => { let path = url; try { path = decodeURIComponent(url); } catch { /* fica como veio */ } const m = path.match(/_(\d{1,5})x(\d{1,5})\.\w{3,4}(?:[?#]|$)/); return m ? { nw: Number(m[1]), nh: Number(m[2]) } : {}; };
const picturesIn = (data: CanvasData) => new Map<string, ArtSize>(data.nodes.flatMap(n => [...(n.src && n.kind === 'image' ? [[n.src, { src: n.src, nw: n.img?.nw, nh: n.img?.nh }] as const] : []), ...(n.img?.prints || []).filter(p => p.src).map(p => [p.src!, { src: p.src, nw: p.nw, nh: p.nh }] as const), ...(n.mosaic?.items || []).filter(i => i.src).map(i => [i.src!, { src: i.src, nw: i.img?.nw, nh: i.img?.nh }] as const), ...(n.bgImage ? [[n.bgImage, { src: n.bgImage }] as const] : [])]));
/** "logo", "logo:Nome da marca", "e5" (imagem da apresentação) ou o endereço de uma imagem enviada. */
const pictureOf = (ref: unknown, data: CanvasData, aliases: Aliases, tools: StudioTools, ground = '#ffffff'): ArtSize | null => {
    const text = String(ref || '').trim(); if (!text) return null;
    if (/^logo(:|$)/i.test(text)) { const kit = brandOf(tools, text.slice(5)), src = kit && logoFor(kit, ground), at = src ? kit.info?.[src] : undefined; return src ? { src, nw: at?.w, nh: at?.h } : null; }
    const node = nodeOf(data, text, aliases); if (node) { const src = node.src || node.mosaic?.items.find(i => i.src)?.src; return src ? picturesIn(data).get(src) || { src } : null; }
    const known = picturesIn(data).get(text); if (known) return known;
    const kit = (tools.brands || []).find(b => [...b.logos, ...(b.images || []), ...(b.graphics || [])].includes(text)); if (kit) { const at = kit.info?.[text]; return { src: text, nw: at?.w, nh: at?.h }; }
    return tools.trusted?.(text) ? { src: text, ...sizeInName(text) } : null;
};
const clipOf = (ref: unknown, data: CanvasData, tools: StudioTools): Clip | null => {
    const text = String(ref || '').trim().replace(/^som:/, ''), item = findSound(PREFIX + text); if (item) return { src: PREFIX + item.id, name: item.label, seconds: item.seconds };
    const low = text.toLocaleLowerCase('pt-BR'), own = [...(data.audio?.files || []), ...(tools.sounds || [])].find(c => c.src === ref || c.name.toLocaleLowerCase('pt-BR') === low); return own ? { src: own.src, name: own.name, seconds: own.seconds, ...(own.text ? { text: own.text } : {}) } : null;
};
const decorOf = (ref: unknown) => DECOR.find(d => d.id === ref) || (String(ref || '').trim().length > 2 ? findDecor(String(ref))[0] : undefined);
const arts = new WeakMap<StudioOp, ReturnType<typeof readArt>>();
const artOf = (op: StudioOp) => { if (!op.svg) return null; if (!arts.has(op)) { const art = readArt(String(op.svg)); arts.set(op, art && { ...art, about: str(op.descricao, 160) || undefined }); } return arts.get(op) || null; };
const columnOf = (columns: string[], name: unknown) => { const t = String(name ?? '').trim().toLocaleLowerCase('pt-BR'), at = columns.findIndex(c => c.trim().toLocaleLowerCase('pt-BR') === t); return at >= 0 ? at : /^[a-n]$/.test(t) && t.charCodeAt(0) - 97 < columns.length ? t.charCodeAt(0) - 97 : -1; };
const refsOf = (op: StudioOp) => [...list(op.imagens, MAX_PRINTS), ...(op.imagem ? [op.imagem] : []), ...list(op.estampas, MAX_PRINTS).map(e => e?.imagem).filter(Boolean)];

/** Por que a operação não pode ser feita, ou vazio. */
export const studioProblem = (op: StudioOp, data: CanvasData, aliases: Aliases, tools: StudioTools): string => {
    const node = nodeOf(data, op.id, aliases), frames = framesOf(data.nodes), frame = frames[Number(op.slide) - 1];
    if (op.id && !node) return `Elemento "${op.id}" não encontrado. Use os identificadores da última consulta.`;
    if (node?.locked) return 'O elemento está bloqueado.';
    if (ON_NODE.includes(op.op) && !node) return 'Informe o "id" do elemento.';
    if (op.slide !== undefined && op.slide !== ('todos' as any) && !frame) return `O slide ${op.slide} não existe.`;
    for (const ref of refsOf(op)) if (!pictureOf(ref, data, aliases, tools)) return /^logo/i.test(String(ref)) ? 'Não há logomarca cadastrada no kit de marca.' : `Imagem "${str(ref, 80)}" não encontrada. Use "logo", o identificador de uma imagem da apresentação ou o endereço devolvido por apresentacao_imagem_enviar.`;
    if (op.svg && !artOf(op)) return 'O desenho em "svg" está vazio ou não pôde ser lido.';
    const place = !node && !frame ? 'Informe "slide", ou "id" para mudar um elemento.' : '';
    switch (op.op) {
        case 'mockup': if (node && node.kind !== 'image') return 'O "id" precisa ser de uma imagem ou de um mockup.'; if (!mockupOf(op.produto) && !(node && !op.produto && mockupOf(node.img?.frame))) return `Produto "${op.produto || ''}" não existe. Veja o assunto "mockups" do guia.`; if (op.modo && !MODES[op.modo]) return 'Em "modo", use estampa, inteiro ou repetir.'; return place;
        case 'kit': return KITS.some(k => k.id === op.kit) ? '' : 'Kit não encontrado. Veja o assunto "mockups" do guia.';
        case 'colagem': return COLLAGES.some(c => c.id === op.colagem) ? '' : 'Colagem não encontrada. Veja o assunto "imagens" do guia.';
        case 'foto': if (!op.imagem) return 'Informe "imagem".'; if (node && !['image', 'mosaic'].includes(node.kind)) return 'O "id" precisa ser de uma imagem ou de um mosaico.'; return op.moldura && !FRAMES.some(f => f.id === op.moldura) ? 'Moldura não encontrada. Veja o assunto "imagens" do guia.' : place;
        case 'moldura': return node!.kind !== 'image' ? 'O "id" precisa ser de uma imagem.' : op.moldura === 'nenhuma' || FRAMES.some(f => f.id === op.moldura) ? '' : 'Moldura não encontrada. Veja o assunto "imagens" do guia.';
        case 'decoracao': return !decorOf(op.decoracao) ? 'Decoração não encontrada. Veja o assunto "decoracoes" do guia.' : op.slide === ('todos' as any) || frame ? '' : 'Informe "slide" (número ou "todos").';
        case 'video': return !youtubeId(String(op.endereco || '')) ? 'Informe o endereço de um vídeo do YouTube. Vídeos do computador são enviados no editor.' : node && node.kind !== 'media' ? 'O "id" precisa ser de um vídeo.' : place;
        case 'som': return op.som !== 'nenhum' && !clipOf(op.som, data, tools) ? 'Som não encontrado. Veja o assunto "sons" do guia ou crie um com apresentacao_som_criar.' : place;
        case 'falas': return !frame ? 'Informe o slide.' : Array.isArray(op.ordem) && op.ordem.some((id: string) => id !== 'slide' && !nodeOf(data, id, aliases)?.voice) ? 'Em "ordem", use "slide" e os ids de elementos que já têm narração.' : '';
        case 'trilha': return op.som && !['nenhum', 'nenhuma'].includes(op.som) && !clipOf(op.som, data, tools) ? 'Música não encontrada. Veja o assunto "sons" do guia ou crie uma com apresentacao_som_criar.' : op.equilibrio && !BALANCE[op.equilibrio] ? 'Em "equilibrio", use desligado, leve, medio ou forte.' : '';
        case 'formula': { if (!node!.table) return 'O "id" precisa ser de uma tabela.'; const t = node!.table, at = columnOf(t.columns, op.coluna), { expr, error } = parseFormula(String(op.formula || ''), t.columns); if (error) return error; if (at < 0 && t.columns.length >= MAX_COLS) return `A tabela já tem ${MAX_COLS} colunas.`; return at >= 0 && loops((t.auto || []).filter(f => f.c !== at), at, expr) ? 'A fórmula depende da própria coluna.' : op.formato && !['brl', 'number', 'percent'].includes(op.formato) ? 'Em "formato", use brl, number ou percent.' : ''; }
        case 'total': case 'tabela_visual': return !node!.table ? 'O "id" precisa ser de uma tabela.' : op.op === 'tabela_visual' && !TABLE_LOOKS.some(([id]) => id === op.visual) ? `Em "visual", use ${TABLE_LOOKS.map(([id]) => id).join(', ')}.` : '';
        case 'grafico_completo': {
            if (node && !node.chart) return 'O "id" precisa ser de um gráfico.'; if (op.tipo && !CHARTS.some(c => c.id === op.tipo) || !node && !op.tipo) return `Em "tipo", use ${CHARTS.map(c => c.id).join(', ')}.`;
            if (op.tabela) { const from = nodeOf(data, op.tabela, aliases); if (!from?.table) return 'O "tabela" precisa ser o identificador de uma tabela desta apresentação.'; const { by, values } = tableColumns(op, from); if (by === -2 || values.includes(-1) || !values.length) return 'Informe em "categoria" e "valores" nomes de colunas da tabela.'; const { problem } = chartOfType(from, (op.tipo || node?.chart?.type) as ChartType, by, values); if (problem) return `${problem}.`; return place; }
            if (!node && !list(op.itens, 40).length) return 'Informe "itens" ou "tabela".';
            return op.itens && isMany((op.tipo || node?.chart?.type) as ChartType) && !list(op.itens, 40).every(i => Array.isArray(i?.valores) && i.valores.length > 1) ? 'Este tipo pede "series" com 2 nomes ou mais e, em cada item, "valores" na mesma ordem.' : place;
        }
        case 'marca': case 'logomarca': { const kit = brandOf(tools, op.marca); return !kit ? 'Kit de marca não encontrado. Veja o assunto "marca" do guia.' : op.op === 'logomarca' && !kit.logos.length ? 'O kit não tem logomarca.' : ''; }
        case 'alinhar': return ['esquerda', 'centro', 'direita', undefined].includes(op.horizontal) && ['topo', 'meio', 'base', undefined].includes(op.vertical) && (op.horizontal || op.vertical) ? '' : 'Informe "horizontal" (esquerda, centro, direita) ou "vertical" (topo, meio, base).';
        case 'inverter': return ['x', 'y', 'xy'].includes(op.eixo) ? '' : 'Em "eixo", use x, y ou xy.';
        default: return 'Operação desconhecida.';
    }
};
const tableColumns = (op: StudioOp, from: CanvasNode) => ({ by: op.categoria === undefined ? 0 : ((c: number) => (c < 0 ? -2 : c))(columnOf(from.table!.columns, op.categoria)), values: list(op.valores, 6).map(v => columnOf(from.table!.columns, v)) });
const homeOf = (data: CanvasData, n: CanvasNode) => framesOf(data.nodes).find(f => contentOf(data.nodes, f).some(x => x.id === n.id));
/** Caixa pedida, dentro do slide. Sem posição, fica no centro; sem medida, usa a sugerida. */
const boxIn = (op: StudioOp, f: CanvasNode, w0: number, h0: number) => {
    const ratio = w0 / h0, fit = Math.min(1, (f.w * 0.9) / w0, (f.h * 0.86) / h0), ow = num(op.w, 20, f.w * 2), oh = num(op.h, 20, f.h * 2), w = ow ?? (oh ? oh * ratio : w0 * fit), h = oh ?? (ow ? ow / ratio : h0 * fit);
    return { x: f.x + (num(op.x, -f.w, f.w) ?? (f.w - w) / 2), y: f.y + (num(op.y, -f.h, f.h) ?? (f.h - h) / 2), w, h };
};
const spotOf = (e: any, old: Spot = {}): Spot => { const next: Spot = { ...old, mode: MODES[e?.modo] || old.mode, k: num(e?.tamanho, 0.05, 6) ?? old.k, x: num(e?.x, -2, 2) ?? old.x, y: num(e?.y, -2, 2) ?? old.y, r: num(e?.giro, -360, 360) ?? old.r, gap: num(e?.espaco, 0, 4) ?? old.gap, brick: typeof e?.desencontrado === 'boolean' ? e.desencontrado || undefined : old.brick }; return JSON.parse(JSON.stringify(next)); };
const mockupFrom = (op: StudioOp, data: CanvasData, aliases: Aliases, tools: StudioTools, old?: CanvasNode): CanvasNode => {
    const m = mockupOf(op.produto) || mockupOf(old?.img?.frame)!, tint = isHex(op.cor) ? op.cor : old && mockupOf(old.img?.frame) && old.img?.frameColor ? old.img.frameColor : m.tint, paper = paperOf(m.id, tint), finish = op.acabamento === 'ilustrado' ? 'flat' as const : op.acabamento === 'realista' ? undefined : old?.img?.finish, how = MODES[op.modo] || '', wanted = list(op.estampas, MAX_PRINTS), art = artOf(op);
    const pics = (wanted.length ? wanted.map(e => e?.imagem) : refsOf(op)).map(ref => (ref ? pictureOf(ref, data, aliases, tools, paper) : null)), fresh = pics.filter((p): p is ArtSize => Boolean(p));
    let n: CanvasNode;
    if (art) { const made = productNode(m, tint, [{ nw: art.w, nh: art.h }, ...fresh], how, finish); n = { ...made, src: undefined, img: { ...made.img, art } }; }
    else if (fresh.length) n = productNode(m, tint, fresh, how, finish);
    else { const had = old ? layersOf(old) : []; n = { ...withLayers({ ...productNode(m, tint, [], '', finish), ...(old?.src ? { src: old.src, original: old.original } : {}) }, had) }; if (old?.img?.art && !old.src) n = { ...n, img: { ...n.img, art: old.img.art } }; if (how) n = { ...n, img: { ...n.img, spot: { ...n.img?.spot, mode: how }, fit: how === 'full' ? undefined : 'contain' } }; }
    if (wanted.length) { const layers = layersOf(n), shift = art && fresh.length ? 1 : 0, kept: Print[] = layers.map((p, i) => { const e = wanted[i - shift]; return e ? { ...p, spot: spotOf(e, MODES[e.modo] && !['tamanho', 'x', 'y'].some(k => k in e) ? { mode: p.spot?.mode } : p.spot), flipX: e.espelhar ? true : p.flipX } : p; }), drawing = n.img?.art; n = withLayers(n, kept); if (drawing && !n.src) n = { ...n, img: { ...n.img, art: drawing } }; }
    return n;
};
const mapNode = (data: CanvasData, id: string, change: (n: CanvasNode) => CanvasNode): CanvasData => ({ ...data, nodes: data.nodes.map(n => (n.id === id && !n.locked ? change(n) : n)) });
const level = (op: StudioOp, clip: Clip): Clip => { const volume = num(op.volume, 0, 1), delay = num(op.espera, 0, 60); return { ...clip, ...(volume !== undefined ? { volume } : {}), ...(delay ? { delay } : {}) }; };

/** Aplica uma operação já conferida por `studioProblem`. `frame` é o slide pedido, antes das mudanças. */
export const applyStudio = (data: CanvasData, op: StudioOp, frame: CanvasNode | undefined, aliases: Aliases, tools: StudioTools): CanvasData => {
    const style = styleOf(data), real = op.id ? aliases.get(String(op.id)) : undefined, node = real ? data.nodes.find(n => n.id === real) : undefined, add = (...nodes: CanvasNode[]): CanvasData => ({ ...data, nodes: [...data.nodes, ...nodes] });
    if (op.id && !node) return data;
    switch (op.op) {
        case 'mockup': {
            const made = mockupFrom(op, data, aliases, tools, node), rot = num(op.rotacao, -360, 360);
            if (node) { const w = op.produto && op.produto !== node.img?.frame ? (made.w * node.h) / made.h : node.w; return mapNode(data, node.id, n => ({ ...n, x: n.x + (n.w - w) / 2, w, rot: rot ?? n.rot, src: made.src, original: made.original, comp: undefined, img: made.img })); }
            return frame ? add({ ...made, ...boxIn(op, frame, made.w, made.h), ...(rot ? { rot } : {}) }) : data;
        }
        case 'foto': {
            const pic = pictureOf(op.imagem, data, aliases, tools, frame?.color || '#ffffff'); if (!pic) return data;
            if (node?.mosaic) { const at = (num(op.foto, 1, node.mosaic.items.length) ?? 1) - 1; return mapNode(data, node.id, n => ({ ...n, mosaic: { ...n.mosaic!, items: n.mosaic!.items.map((item, i) => (i === at ? { src: pic.src, img: { nw: pic.nw, nh: pic.nh } } : item)) } })); }
            if (node) return mapNode(data, node.id, n => { const { scene: _s, art: _a, crop: _c, nw: _w, nh: _h, ...keep } = n.img || {}; return { ...n, src: pic.src, original: undefined, comp: undefined, img: { ...keep, nw: pic.nw, nh: pic.nh } }; });
            if (!frame) return data; const shell = FRAMES.find(f => f.id === op.moldura), ratio = pic.nw && pic.nh ? pic.nw / pic.nh : 4 / 3, h0 = shell ? shell.h : Math.min(frame.h * 0.6, (frame.w * 0.6) / ratio), w0 = shell ? shell.w : h0 * ratio, radius = num(op.cantos, 0, 400), clear = num(op.opacidade, 0, 1), logo = /^logo/i.test(String(op.imagem));
            const made: CanvasNode = { id: uid('n'), kind: 'image', ...boxIn(op, frame, w0, h0), color: '#ffffff', src: pic.src, ...(clear !== undefined && clear < 1 ? { opacity: clear } : {}), ...(num(op.rotacao, -360, 360) ? { rot: num(op.rotacao, -360, 360) } : {}), img: JSON.parse(JSON.stringify({ nw: pic.nw, nh: pic.nh, radius, ...(shell ? { frame: shell.id, frameColor: isHex(op.cor) ? op.cor : shell.tint || style.accent } : {}), ...(op.ajuste === 'inteira' || logo ? { fit: 'contain' } : {}) })) };
            return op.atras ? { ...data, nodes: [...framesOf(data.nodes), made, ...data.nodes.filter(n => n.kind !== 'frame')] } : add(made);
        }
        case 'moldura': return mapNode(data, node!.id, n => { const shell = FRAMES.find(f => f.id === op.moldura); return { ...n, img: JSON.parse(JSON.stringify({ ...n.img, frame: shell?.id, frameColor: shell ? (isHex(op.cor) ? op.cor : shell.tint || style.accent) : undefined, spot: undefined, prints: undefined, finish: undefined })) as ImageLook }; });
        case 'decoracao': {
            const item = decorOf(op.decoracao); if (!item) return data; const pages = (op.slide as any) === 'todos' ? framesOf(data.nodes) : frame ? [frame] : [], tone = (TONES.some(([id]) => id === op.tom) ? op.tom : 'ab') as DecorTone, clear = num(op.opacidade, 0, 1);
            const made = pages.flatMap((f, i) => decorNodes(item, { x: f.x, y: f.y, w: f.w, h: f.h }, style, { seed: (num(op.variacao, 1, 999) ?? 1) + i, tone })).map(n => (clear !== undefined && clear < 1 ? { ...n, opacity: clear } : n));
            return op.frente ? add(...made) : { ...data, nodes: [...framesOf(data.nodes), ...made, ...data.nodes.filter(n => n.kind !== 'frame')] };
        }
        case 'video': { const media: NonNullable<CanvasNode['media']> = { type: 'youtube', src: `https://www.youtube.com/watch?v=${youtubeId(String(op.endereco))}`, ...(op.nome ? { name: str(op.nome, 120) } : {}), ...(op.automatico ? { auto: true } : {}) }; return node ? mapNode(data, node.id, n => ({ ...n, media })) : frame ? add({ id: uid('n'), kind: 'media', ...boxIn(op, frame, 640, 360), color: '#ffffff', media }) : data; }
        case 'som': { const clip = op.som === 'nenhum' ? null : clipOf(op.som, data, tools), id = node?.id || frame?.id; return id ? { ...data, nodes: data.nodes.map(n => (n.id === id ? { ...n, sound: clip ? level(op, clip) : undefined } : n)) } : data; }
        case 'falas': {
            if (!frame) return data; const order = (Array.isArray(op.ordem) ? op.ordem as string[] : []).map(id => (id === 'slide' ? frame.id : nodeOf(data, id, aliases)?.id || ''));
            return { ...data, nodes: data.nodes.map(n => (n.id === frame.id || order.includes(n.id) ? { ...n, ...(n.voice && order.includes(n.id) ? { voice: { ...n.voice, turn: order.indexOf(n.id) } } : {}), ...(n.id === frame.id ? { talk: order.length ? { list: true, ...(op.aparecer === false ? {} : { show: true }) } : undefined } : {}) } : n)) };
        }
        case 'trilha': {
            const off = ['nenhum', 'nenhuma'].includes(op.som), clip = op.som && !off ? clipOf(op.som, data, tools) : null, old = data.audio?.music, volume = num(op.volume, 0, 1), music = off ? undefined : clip ? { ...clip, volume: volume ?? old?.volume } : old && volume !== undefined ? { ...old, volume } : old;
            return { ...data, audio: JSON.parse(JSON.stringify({ ...data.audio, music, ...(op.equilibrio ? { balance: BALANCE[op.equilibrio] } : {}), ...(typeof op.automatico === 'boolean' ? { auto: op.automatico } : {}), ...(typeof op.legendas === 'boolean' ? { captions: op.legendas } : {}) })) };
        }
        case 'formula': { const t = node!.table!, at = columnOf(t.columns, op.coluna), { expr } = parseFormula(String(op.formula), t.columns), change = setFormula(t, at < 0 ? t.columns.length : at, expr, op.formato as FormulaFormat | undefined, at < 0 ? str(op.coluna, 60) || 'Total' : undefined), grown = change.table.columns.length > t.columns.length; return { ...data, nodes: replaceTable(data.nodes, { ...node!, table: change.table, ...(grown ? { w: node!.w } : {}) }, change.cols) }; }
        case 'total': { const { table } = setTotal(node!.table!, op.ligado !== false), rows = (x: typeof table) => x.rows.length + 1 + (x.footer ? 1 : 0); return { ...data, nodes: replaceTable(data.nodes, { ...node!, table, h: (node!.h * rows(table)) / rows(node!.table!) }) }; }
        case 'tabela_visual': return mapNode(data, node!.id, n => ({ ...n, table: { ...n.table!, look: op.visual, ...(isHex(op.linha) ? { line: op.linha } : {}) } }));
        case 'grafico_completo': {
            const type = (op.tipo || node?.chart?.type) as ChartType, from = op.tabela ? nodeOf(data, op.tabela, aliases) : undefined; let chart: NodeChart;
            if (from?.table) { const { by, values } = tableColumns(op, from); chart = { ...node?.chart, ...chartOfType(from, type, by, values).chart }; }
            else if (op.itens) { const names = list(op.series, 6).map(s => str(s, 60)), many = isMany(type), items = list(op.itens, 40).map(i => { const values = list(i?.valores, 6).map(v => Number(v) || 0); return { label: str(i?.label ?? i?.nome, 60), value: many ? values[0] || 0 : Number(i?.value ?? i?.valor ?? values[0]) || 0, ...(many ? { values } : {}) }; }); chart = { ...(node?.chart || sampleChart(type)), type, items, series: many ? items[0].values!.map((_, i) => names[i] || `Série ${i + 1}`) : undefined, link: undefined, title: node?.chart?.title || '' }; }
            else chart = castChart(node!.chart!, type);
            const colors = list(op.cores, 12).filter(isHex);
            chart = JSON.parse(JSON.stringify({ ...chart, ...(op.titulo !== undefined ? { title: str(op.titulo, 120) } : {}), ...(['brl', 'number', 'percent'].includes(op.formato) ? { format: op.formato } : {}), ...(colors.length ? { colors } : {}), ...(typeof op.rotulos === 'boolean' ? { labels: op.rotulos } : {}), ...(typeof op.legenda === 'boolean' ? { legend: op.legenda } : {}), ...(typeof op.grade === 'boolean' ? { grid: op.grade } : {}), ...(op.fonte !== undefined ? { source: str(op.fonte, 160) } : {}) }));
            if (node) return mapNode(data, node.id, n => ({ ...n, chart })); if (!frame) return data;
            return add({ id: uid('n'), kind: 'chart', ...boxIn(op, frame, Math.min(720, frame.w * 0.6), Math.min(420, frame.h * 0.6)), color: style.accent, role: 'accent', color2: style.accent2, textColor: style.ink, textRole: 'ink', font: style.body, fontRole: 'body', chart });
        }
        case 'marca': { const kit = brandOf(tools, op.marca)!, next = brandStyle(kit); return { ...data, style: next, nodes: applyStyle(data.nodes, style, next) }; }
        case 'logomarca': {
            const kit = brandOf(tools, op.marca)!, pages = frame ? [frame] : framesOf(data.nodes), right = op.horizontal !== 'esquerda', low = op.vertical !== 'topo';
            return add(...pages.flatMap((f): CanvasNode[] => { if (contentOf(data.nodes, f).some(n => n.src && kit.logos.includes(n.src))) return []; const src = logoFor(kit, f.color)!, { w = 3, h = 1 } = kit.info?.[src] || {}, m = Math.min(f.w, f.h) * 0.045, k = Math.min((f.w * 0.13) / w, (f.h * 0.085) / h); return [{ id: uid('n'), kind: 'image', x: right ? f.x + f.w - m - w * k : f.x + m, y: low ? f.y + f.h - m - h * k : f.y + m, w: w * k, h: h * k, color: '#ffffff', src, img: { fit: 'contain' } }]; }));
        }
        case 'alinhar': { const f = homeOf(data, node!); if (!f) return data; const m = num(op.margem, 0, 400) ?? 0; return mapNode(data, node!.id, n => ({ ...n, x: op.horizontal === 'esquerda' ? f.x + m : op.horizontal === 'centro' ? f.x + (f.w - n.w) / 2 : op.horizontal === 'direita' ? f.x + f.w - n.w - m : n.x, y: op.vertical === 'topo' ? f.y + m : op.vertical === 'meio' ? f.y + (f.h - n.h) / 2 : op.vertical === 'base' ? f.y + f.h - n.h - m : n.y })); }
        case 'inverter': return mapNode(data, node!.id, n => { const x = op.eixo.includes('x'), y = op.eixo.includes('y'); if (n.kind === 'image') return { ...n, img: { ...n.img, ...(x ? { flipX: !n.img?.flipX || undefined } : {}), ...(y ? { flipY: !n.img?.flipY || undefined } : {}) } }; const now = n.flip || '', next = `${now.includes('x') !== x ? 'x' : ''}${now.includes('y') !== y ? 'y' : ''}`; return { ...n, flip: (next || undefined) as CanvasNode['flip'] }; });
        default: return data;
    }
};
/** Slide novo de um kit de produtos ou de uma colagem. */
export const studioPage = (data: CanvasData, op: StudioOp, aliases: Aliases, tools: StudioTools): CanvasNode[] => {
    const { w, h } = pageSizeOf(data.nodes), style = styleOf(data), refs = refsOf(op);
    if (op.op === 'kit') {
        const art = artOf(op), nodes = kitScene(KITS.find(k => k.id === op.kit)!, w, h, style, (surface, i) => (art ? [{ nw: art.w, nh: art.h }] : (refs.length > 1 ? [refs[i % refs.length]] : refs).map(ref => pictureOf(ref, data, aliases, tools, surface)).filter((p): p is ArtSize => Boolean(p))), { name: str(op.titulo, 80) || KITS.find(k => k.id === op.kit)!.label, how: MODES[op.modo] || '', finish: op.acabamento === 'ilustrado' ? 'flat' : undefined });
        return nodes.map(n => (n.kind === 'frame' ? { ...n, ...(isHex(op.fundo) ? { color: op.fundo } : {}) } : art ? { ...n, img: { ...n.img, art } } : n));
    }
    const model = COLLAGES.find(c => c.id === op.colagem)!, ground = isHex(op.fundo) ? op.fundo : style.bg, pics = refs.map(ref => pictureOf(ref, data, aliases, tools)).filter((p): p is ArtSize => Boolean(p)) as { src: string; nw?: number; nh?: number }[], words = list(op.textos, 12).map(t => str(t, 200)), unit = Math.min(w / COLLAGE_W, h / COLLAGE_H), ox = (w - COLLAGE_W * unit) / 2, oy = (h - COLLAGE_H * unit) / 2; let at = 0;
    // Só entram os textos informados: nada de frase de exemplo no resultado.
    const parts = collageNodes(model.id, style, () => uid('n'), pics, ground).flatMap(n => { if (n.kind !== 'text') return [n]; const text = words[at++]; return text ? [{ ...n, text }] : []; });
    return [{ id: uid('f'), kind: 'frame', x: 0, y: 0, w, h, color: ground, ...(ground === style.bg ? { role: 'bg' as const } : {}), text: str(op.titulo, 80) || model.label }, ...parts.map(n => ({ ...n, x: ox + n.x * unit, y: oy + n.y * unit, w: n.w * unit, h: n.h * unit, ...(n.fontSize ? { fontSize: n.fontSize * unit } : {}) }))];
};

/** O que a descrição de um elemento precisa dizer para ele poder ser mudado depois. */
export const studioView = (n: CanvasNode): object => {
    const mock = mockupOf(n.img?.frame), shell = !mock && n.img?.frame ? FRAMES.find(f => f.id === n.img!.frame) : undefined, word = (mode?: PrintMode) => Object.keys(MODES).find(k => MODES[k] === (mode || 'area')), r2 = (v?: number) => (v === undefined ? undefined : Math.round(v * 100) / 100);
    return JSON.parse(JSON.stringify({
        ...(mock ? { mockup: mock.id, produto: mock.label, cor_produto: n.img!.frameColor, acabamento: n.img!.finish === 'flat' ? 'ilustrado' : 'realista', estampas: layersOf(n).map(p => ({ modo: word(p.spot?.mode), tamanho: r2(p.spot?.k), x: r2(p.spot?.x), y: r2(p.spot?.y), giro: p.spot?.r, espaco: p.spot?.gap })) } : {}), ...(shell ? { moldura: shell.id } : {}),
        ...(n.media ? { video: n.media.type === 'youtube' ? n.media.src : n.media.name || 'arquivo enviado', automatico: n.media.auto } : {}), ...(n.sound ? { som: n.sound.name } : {}), ...(n.voice ? { narracao: { texto: n.voice.text, voz: n.voice.by, segundos: n.voice.seconds } } : {}), ...(n.flip ? { invertido: n.flip } : {}),
        ...(n.table?.auto?.length ? { formulas: n.table.auto.map(f => ({ coluna: n.table!.columns[f.c], formula: formulaText(f.expr, n.table!.columns) })) } : {}), ...(n.table?.sum ? { linha_de_total: n.table.footer } : {}), ...(n.chart?.link?.kind === 'table' ? { ligado_a_tabela: true } : {}), ...(n.chart?.series ? { series: n.chart.series } : {}),
    }));
};
export const audioView = (data: CanvasData) => { const a = data.audio, all = framesOf(data.nodes), rows = all.flatMap((f, i) => (f.voice || f.sound ? [{ slide: i + 1, narracao: f.voice ? { texto: f.voice.text, segundos: f.voice.seconds } : undefined, som_de_entrada: f.sound?.name }] : [])); return !a && !rows.length ? undefined : { trilha: a?.music ? { nome: a.music.name, volume: a.music.volume ?? 0.5 } : undefined, equilibrio: Object.keys(BALANCE).find(k => BALANCE[k] === (a?.balance || 'medium')), passa_sozinha: Boolean(a?.auto), legendas: Boolean(a?.captions), sons_guardados: a?.files?.map(f => f.name), slides: rows }; };

export const STUDIO_FORMAT = `RECURSOS DO ESTÚDIO
IMAGEM é "logo" (logomarca da marca principal), "logo:Nome da marca", o identificador de uma imagem desta apresentação ("e5") ou o endereço devolvido por apresentacao_imagem_enviar.
Em "slide", sem "x" e "y" o elemento fica no centro; "w" e "h" são opcionais e mantêm a proporção quando só um é informado.

MOCKUPS (produtos no assunto "mockups")
{"op":"mockup","slide":1,"produto":"tshirt","imagens":["logo"],"cor":"#rrggbb","modo":"estampa|inteiro|repetir","acabamento":"realista|ilustrado","x":0,"y":0,"h":420,"rotacao":0} "estampa" põe a arte na área impressa, "inteiro" cobre o produto todo e "repetir" cria um padrão. Sem "modo", o sistema escolhe o melhor para o produto. Até 12 imagens dividem a estampa
Para arte desenhada por você, troque "imagens" por "svg":"<svg viewBox='0 0 600 600'>...</svg>" e "descricao". Sem text no svg: escreva com "adicionar" tipo "texto" por cima do produto
"estampas":[{"imagem":IMAGEM,"modo":"estampa","tamanho":1,"x":0,"y":0,"giro":0,"espaco":0.25,"desencontrado":true,"espelhar":false}] no lugar de "imagens" controla cada uma. "tamanho" 1 é o encaixe normal (0.5 é metade); "x" e "y" são o deslocamento em frações da área (0.25 é um quarto para a direita ou para baixo); "espaco" e "desencontrado" valem para repetir
Com "id" no lugar de "slide", muda um mockup que já existe (só os campos enviados) ou transforma uma foto em mockup
{"op":"kit","depois":1,"kit":"evento","imagens":["logo"],"modo":"","acabamento":"realista","titulo":"","fundo":"#rrggbb"} slide novo com vários produtos. Várias imagens: uma para cada produto

FOTOS, MOLDURAS E COLAGENS (listas no assunto "imagens")
{"op":"foto","slide":1,"imagem":IMAGEM,"x":0,"y":0,"w":0,"h":0,"moldura":"polaroid","cor":"#rrggbb","cantos":24,"ajuste":"preencher|inteira","opacidade":1,"atras":false} com "id" troca a foto mantendo moldura, estampa e tamanho; em mosaico, some "foto":2
{"op":"moldura","id":"e1","moldura":"phone","cor":"#rrggbb"} "nenhuma" tira
{"op":"colagem","depois":1,"colagem":"polaroids","imagens":[IMAGEM],"textos":["Título"],"titulo":"nome do slide","fundo":"#rrggbb"} slide novo. Só entram os textos que você informar, na ordem

DECORAÇÃO (lista no assunto "decoracoes")
{"op":"decoracao","slide":1,"decoracao":"pg-memphis","tom":"ab|ba|tinta","variacao":1,"opacidade":1,"frente":false} "slide":"todos" decora a apresentação inteira. Fica atrás dos textos, salvo "frente":true. Segue as cores do estilo

VÍDEO E SOM (lista no assunto "sons")
{"op":"video","slide":1,"endereco":"https://www.youtube.com/watch?v=...","automatico":true}
{"op":"trilha","som":"baiao","volume":0.5,"equilibrio":"desligado|leve|medio|forte","automatico":true,"legendas":true} música da apresentação inteira. "equilibrio" abaixa a música durante a narração e sobe no silêncio; "automatico" passa os slides sozinho. "som":"nenhum" tira
{"op":"som","slide":1,"som":"passagem","volume":0.7,"espera":0} som quando o slide chega; com "id", quando o elemento aparece. "nenhum" tira
{"op":"falas","slide":1,"ordem":["slide","ID1","ID2"],"aparecer":true} ordem das narrações do slide e dos elementos, uma depois da outra; "aparecer" faz cada elemento surgir quando a sua fala começa. Sem "ordem", cada fala começa com a entrada do elemento

TABELAS E GRÁFICOS
{"op":"formula","id":"e4","coluna":"Total","formula":"Quantidade × Valor unitário","formato":"brl|number|percent"} coluna calculada, nova ou existente. Aceita + − × ÷ ^ %, parênteses, nomes ou letras das colunas e SOMA, MÉDIA, MIN, MAX, TOTAL(coluna), ACUMULADO(coluna), ABS e ARRED(valor; casas). Separe os argumentos com ponto e vírgula
{"op":"total","id":"e4","ligado":true} linha de total somada pelo sistema
{"op":"tabela_visual","id":"e4","visual":"${TABLE_LOOKS.map(([id]) => id).join('|')}","linha":"#rrggbb"}
{"op":"grafico_completo","slide":1,"tipo":"columnGroup","titulo":"","series":["Previsto","Realizado"],"itens":[{"label":"Jan","valores":[10,8]}],"formato":"brl|number|percent","cores":["#rrggbb"],"rotulos":true,"legenda":true,"grade":true,"fonte":"","x":0,"y":0,"w":0,"h":0} com "id" muda um gráfico. Tipos no assunto "graficos". Com uma série só, use "value" em cada item
{"op":"grafico_completo","slide":1,"tipo":"column","tabela":"e4","categoria":"Mês","valores":["Total"]} gráfico ligado à tabela: acompanha as mudanças dela

MARCA E POSIÇÃO
{"op":"marca","marca":"Nome do kit"} aplica cores e fontes do kit na apresentação. Sem "marca", usa o principal
{"op":"logomarca","slide":1,"horizontal":"esquerda|direita","vertical":"topo|base"} na versão que se lê melhor em cada fundo. Sem "slide", entra em todos os que não têm
{"op":"alinhar","id":"e1","horizontal":"esquerda|centro|direita","vertical":"topo|meio|base","margem":60} em relação ao slide
{"op":"inverter","id":"e1","eixo":"x|y|xy"} espelha
A opacidade é mudada com a operação "estilo" e a ordem com "camada".`;

export const STUDIO_TOPICS = ['mockups', 'imagens', 'decoracoes', 'sons', 'graficos', 'marca'] as const;
export const studioGuide = (topic: string, tools: StudioTools = {}): object | null => {
    switch (topic) {
        case 'mockups': return { produtos: MOCKUP_GROUPS.map(g => ({ grupo: g, produtos: MOCKUPS.filter(m => m.group === g).map(m => ({ id: m.id, nome: m.label, proporcao: `${m.w}x${m.h}`, cobre_tudo: m.full || undefined })) })), kits: KITS.map(k => ({ id: k.id, nome: k.label, produtos: k.pieces.map(p => mockupOf(p.id)!.label) })), como_usar: 'Operações "mockup" e "kit" (assunto "operacoes"). Para tags, banners e windbanners, a arte pode ser um desenho seu em "svg" na proporção do produto.' };
        case 'imagens': return { molduras: FRAMES.map(f => ({ id: f.id, nome: f.label, medida: `${f.w}x${f.h}` })), colagens: COLLAGES.map(c => ({ id: c.id, nome: c.label, fotos: c.photos, textos: collageNodes(c.id, styleOf({}), () => 'x').filter(n => n.kind === 'text').map(n => n.text) })), como_enviar: 'Envie fotos e logomarcas com apresentacao_imagem_enviar e use o endereço devolvido. Imagens que já estão na apresentação são usadas pelo identificador. Em colagens, "textos" mostra exemplos do que cada espaço diz: escreva os seus.' };
        case 'decoracoes': return { grupos: (Object.keys(DECOR_GROUPS) as DecorGroup[]).map(g => ({ grupo: DECOR_GROUPS[g], decoracoes: DECOR.filter(d => d.group === g).map(d => ({ id: d.id, nome: d.label })) })), tons: Object.fromEntries(TONES) };
        case 'sons': return { musicas: MOODS.map(([mood, label]) => ({ clima: label, musicas: SOUNDS.filter(s => s.mood === mood).map(s => ({ id: s.id, nome: s.label, sobre: s.about, segundos: Math.round(s.seconds) })) })), efeitos: SOUNDS.filter(s => s.kind === 'effect').map(s => ({ id: s.id, nome: s.label, sobre: s.about })), da_equipe: tools.sounds?.map(s => s.name), como_usar: 'Operações "trilha" e "som". Para um som próprio, apresentacao_som_criar (receitas no assunto "receitas"); para voz, apresentacao_narrar.' };
        case 'graficos': return { tipos: CHARTS.map(c => ({ id: c.id, nome: c.label, grupo: c.group, varias_series: c.many })), como_usar: 'Operação "grafico_completo". "progress" pede valores de 0 a 100; "people" mostra quantas pessoas a cada grupo.' };
        case 'marca': return { marcas: (tools.brands || []).map(b => ({ nome: b.name, principal: b.id === (tools.brandId || tools.brands![0].id) || undefined, cores: b.colors, fonte_titulo: b.head, fonte_texto: b.body, logomarcas: b.logos.length, imagens: [...(b.images || []), ...(b.graphics || [])].slice(0, 30) })), como_usar: tools.brands?.length ? 'Operações "marca" e "logomarca". As imagens podem ser usadas pelo endereço.' : 'Ainda não há kit de marca. Ele é criado no editor, em Marca.' };
        default: return null;
    }
};
