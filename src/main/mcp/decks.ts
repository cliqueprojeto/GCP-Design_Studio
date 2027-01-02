/**
 * Conector de IA: modelos, criação e edição de apresentações com os mesmos componentes do editor.
 * Mesmas ferramentas do conector da versão Web, lendo e gravando no banco do computador.
 * Autoria: Bruno Albertini | Gestão Cultural Pro.
 */
import { ICON_ART } from './iconArt';
import { saveImage, saveSound, saveVoice, toolsOf, VOICES } from './deckMedia';
import { ID, LIST, OBJ, S, E, PAGE, ToolError, badRequest, conflict, has, nowIso, tool, type Desk } from './core';
import { FORMAT, applyPlan, cleanSpec, describe, opLabel, type AiOp } from '../../engine/components/workspace/Presentations/canvas/aiOps';
import { EFFECT_PROMPT, MUSIC_PROMPT } from '../../engine/components/workspace/Presentations/canvas/soundAi';
import { audioView, isStudioOp, studioGuide, studioProblem, STUDIO_FORMAT, STUDIO_TOPICS, type StudioTools } from '../../engine/components/workspace/Presentations/canvas/studioOps';
import { canvasFields, EMPTY_SCENE } from '../../engine/components/workspace/Presentations/canvas/fields';
import { FORMATS, clampSize, formatById, fromUnit, matchPages, pageSizeOf, resizePages, sizeText } from '../../engine/components/workspace/Presentations/canvas/formats';
import { arrangeSlides, contentOf, framesOf, slideItems } from '../../engine/components/workspace/Presentations/canvas/geometry';
import { sameSpot } from '../../engine/components/workspace/Presentations/canvas/speech';
import { ICON_WORDS } from '../../engine/components/workspace/Presentations/canvas/iconWords';
import { STYLES, applyStyle, styleOf } from '../../engine/components/workspace/Presentations/canvas/palette';
import { SCENES } from '../../engine/components/workspace/Presentations/canvas/scenes';
import { specsToNodes } from '../../engine/components/workspace/Presentations/canvas/convert';
import { textHeight } from '../../engine/components/workspace/Presentations/canvas/draw';
import { TEMPLATES, TEMPLATE_GROUPS, buildTemplate, templateById, templateSize, templateStyle } from '../../engine/components/workspace/Presentations/canvas/templates';
import type { CanvasData, CanvasNode, Clip, DeckStyle } from '../../engine/components/workspace/Presentations/canvas/types';
import { fingerprint, versionChanges } from '../../engine/components/workspace/Presentations/canvas/versionDiff';
import { canvasOf } from '../../engine/components/workspace/Presentations/canvas/fields';

const DOCS = 'workspace_docs', VERSIONS = 'workspace_doc_versions', USER = 'local';
const newId = () => { const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'; return Array.from(crypto.getRandomValues(new Uint8Array(20)), n => letters[n % 62]).join(''); };
export const deck = (a: Desk, id: string) => { const d = a.store.get(DOCS, id); if (!d || d.isDeckLibrary || !(d.isDeck || d.deckStyle)) throw new ToolError('nao_encontrada', 'Apresentação não encontrada.'); return d; };
/** Nome da pasta em que a apresentação está guardada. */
const folderOf = (a: Desk, key?: string): string | undefined => { if (!key) return undefined; const names = [a.store.get(DOCS, 'pastas_local')?.folders, a.store.get('workspace_private_docs', 'pastas_local_local')?.folders]; return names.map(f => f?.[key]?.name).find(Boolean) || (key.startsWith('pasta-') ? undefined : key); };
/** O que está na tela vale mais que o gravado: a pessoa pode ter mudado algo agora mesmo. */
const openRoom = async (a: Desk, id: string, stored: any): Promise<{ data: CanvasData; commit: (next: CanvasData) => Promise<void> }> => { const live = await a.room.read(id); return { data: live || canvasOf(stored), commit: async next => { if (live) await a.room.commit(id, next); } }; };

// ───────────────────────── Ícones por palavra ─────────────────────────
const fold = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ICONS = Object.values(ICON_WORDS).flatMap(list => list.split(';').map(item => { const [name, words] = item.split(':'); return { name, words: fold(`${words} ${name}`) }; })).filter(i => ICON_ART[i.name]);
const iconFor = (term: string) => { const find = (w: string) => (w.length > 1 ? ICONS.find(i => i.words.split(/[\s-]+/).includes(w)) || ICONS.find(i => i.words.includes(w)) : undefined), q = fold(term.trim()); return find(q) || q.split(/\s+/).map(find).find(Boolean); };
const iconsOf = (ops: AiOp[]) => new Map(ops.filter(op => typeof op.icone === 'string').map(op => [op.icone as string, iconFor(op.icone)] as const).filter(([, i]) => i).map(([word, i]) => [word, ICON_ART[i!.name]]));

// ───────────────────────── Operações ─────────────────────────
const OPS = LIST('Operações, na ordem. O formato de cada uma está em apresentacao_guia_consultar (assunto "operacoes"). Os identificadores (e1, e2...) são os da última consulta.', { type: 'object', description: 'Operação.', free: true }, 200);
function run(data: CanvasData, raw: any[], aliases: Map<string, string>, studio: StudioTools = {}) {
    const ops = raw.filter(op => op && typeof op.op === 'string') as AiOp[], icons = iconsOf(ops), refused: any[] = [], used: AiOp[] = [];
    raw.forEach((op, i) => {
        if (op && typeof op.op === 'string' && isStudioOp(op)) { const reason = studioProblem(op, data, aliases, studio); if (reason) refused.push({ operacao: i + 1, op: op.op, motivo: reason }); else used.push(op); return; }
        const label = op && typeof op.op === 'string' ? opLabel(op, data, aliases) : null;
        const reason = !label ? 'Operação, elemento ou slide não reconhecido, ou bloqueado.' : op.op === 'imagem' ? 'Os ajustes finos de foto são feitos no editor. Para colocar ou trocar fotos, use "foto".' : (op.op === 'icone' || op.tipo === 'icone') && !icons.has(op.icone) ? 'Nenhum ícone com essa palavra.' : '';
        if (reason) refused.push({ operacao: i + 1, op: op?.op, motivo: reason }); else used.push(op);
    });
    return { data: applyPlan(data, used, aliases, icons, studio), done: used.length, refused };
}
/** O que o assistente não consegue ver: texto que não coube, saiu da página ou ficou por cima de outro. */
function warnings(data: CanvasData) {
    const out: string[] = [], name = (n: CanvasNode) => `"${(n.text || '').replace(/\s+/g, ' ').slice(0, 40)}"`;
    framesOf(data.nodes).forEach((f, i) => {
        const texts = contentOf(data.nodes, f).filter(n => n.kind === 'text' && n.text?.trim()).map(n => ({ n, h: textHeight(n) }));
        texts.forEach(({ n, h }, k) => {
            if (n.x < f.x - 2 || n.x + n.w > f.x + f.w + 2 || n.y < f.y - 2 || n.y + h > f.y + f.h + 2) out.push(`Slide ${i + 1}: o texto ${name(n)} passa da borda da página.`);
            const under = texts.slice(k + 1).find(o => Math.min(n.x + n.w, o.n.x + o.n.w) - Math.max(n.x, o.n.x) > 12 && Math.min(n.y + h, o.n.y + o.h) - Math.max(n.y, o.n.y) > Math.min(n.fontSize || 22, o.n.fontSize || 22) * 0.6);
            if (under) out.push(`Slide ${i + 1}: ${name(n)} e ${name(under.n)} estão se sobrepondo.`);
        });
    });
    return out.slice(0, 25);
}
const view = (data: CanvasData, slides?: number[]) => {
    const all = framesOf(data.nodes), wanted = slides?.length ? all.filter((_, i) => slides.includes(i + 1)) : all;
    // Os identificadores valem para a apresentação inteira, mesmo quando só alguns slides são mostrados.
    const { aliases } = describe(data, all, new Set(), true), back = new Map([...aliases].map(([k, v]) => [v, k])), part = describe(data, wanted, new Set(), true);
    return { aliases, text: part.text.replace(/"id":"(e\d+)"/g, (_m, id) => `"id":"${back.get(part.aliases.get(id)!)}"`), total: all.length, cut: part.text.length >= 60000 };
};
const styleView = (s: DeckStyle) => ({ nome: s.label, fundo: s.bg, texto: s.ink, texto_secundario: s.muted, destaque: s.accent, destaque_2: s.accent2, fonte_titulo: s.head, fonte_texto: s.body });
const large = (e: unknown): never => { if ((e as Error).message === 'APRESENTACAO_GRANDE') throw new ToolError('apresentacao_grande', 'A apresentação passou do tamanho máximo. Divida em duas ou use menos desenhos.'); throw e; };
const fieldsOf = (data: CanvasData, old = '') => { try { return JSON.parse(JSON.stringify(canvasFields(data, old))); } catch (e) { return large(e); } };

// ───────────────────────── Montagem ─────────────────────────
const FORMAT_FIELD = { formato: E('Formato das páginas. Padrão: o do modelo ou 16:9.', ...FORMATS.map(f => f.id)), orientacao: E('Vira a página.', 'retrato', 'paisagem'), medida: { ...OBJ({ largura: { type: 'number', description: 'Largura.', minimum: 1, maximum: 14000 }, altura: { type: 'number', description: 'Altura.', minimum: 1, maximum: 14000 }, unidade: E('Unidade.', 'cm', 'mm', 'px') }, ['largura', 'altura', 'unidade']), description: 'Medida livre, no lugar de formato.' } };
const sizeOf = (x: any) => {
    if (!x.formato && !x.medida && !x.orientacao) return undefined;
    let size = x.medida ? { w: fromUnit(x.medida.largura, x.medida.unidade), h: fromUnit(x.medida.altura, x.medida.unidade) } : { w: formatById(x.formato || 'wide').w, h: formatById(x.formato || 'wide').h };
    if (x.orientacao && (x.orientacao === 'paisagem') !== (size.w >= size.h)) size = { w: size.h, h: size.w };
    return clampSize(size);
};
const STYLE_FIELD = E('Conjunto de cores e fontes (lista no guia). Para cores próprias, use a operação "tema".', ...STYLES.map(s => s.id));
const styleById = (id?: string) => STYLES.find(s => s.id === id);
const SPEC = { type: 'object', description: 'Slide pelo conteúdo: {"layout":"cover|section|bullets|columns|cards|table|bars|quote|blank","title","subtitle","items","columns","cards","table","bars","notes"}.', free: true };
function build(x: any): CanvasData {
    const size = sizeOf(x), model = x.modelo ? templateById(x.modelo) : undefined;
    if (x.modelo && !model) throw badRequest('modelo_invalido', 'Modelo não encontrado. Veja os códigos em apresentacao_guia_consultar.');
    const style = styleById(x.estilo) || (model ? templateStyle(model) : STYLES[0]);
    if (model) return { nodes: buildTemplate(model, style, size || templateSize(model)), edges: [], style, view: 'slides' };
    const nodes = specsToNodes((x.slides?.length ? x.slides : [{ layout: 'blank' }]).map(cleanSpec), style);
    return { nodes: arrangeSlides(size ? matchPages(nodes, size) : nodes), edges: [], style, view: 'slides' };
}

const GUIDE = ['modelos', 'operacoes', 'aparencia', ...STUDIO_TOPICS, 'receitas'];
tool({
    name: 'apresentacao_guia_consultar', title: 'Guia de apresentações', kind: 'read',
    description: 'Consulte antes de criar ou editar. Sem argumentos, mostra os modelos prontos (projetos, orçamentos, convites, cartazes, posts...), os formatos e como trabalhar. Com assunto "operacoes", o formato de cada operação; com "aparencia", estilos, ilustrações e ícones; com "mockups", "imagens", "decoracoes", "sons", "graficos" e "marca", o que há em cada biblioteca; com "receitas", como compor músicas e efeitos. Com modelo, mostra as páginas e os textos do modelo, com os identificadores para trocar já na criação.',
    props: { assunto: E('Parte do guia.', ...GUIDE), modelo: S('Código de um modelo.', 60), ...FORMAT_FIELD, estilo: STYLE_FIELD },
    run: async (a, x) => {
        if (x.modelo) { const data = build(x), v = view(data); return { modelo: x.modelo, tamanho: sizeText(pageSizeOf(data.nodes)), estilo: styleView(styleOf(data)), paginas: v.text, como_usar: 'Chame apresentacao_criar com o mesmo modelo, formato, orientacao, medida e estilo, e troque os textos em operacoes usando estes identificadores.' }; }
        if (x.assunto === 'operacoes') return { operacoes: `${FORMAT.slice(FORMAT.indexOf('TEXTO E CONTEÚDO'))}\n\n${STUDIO_FORMAT}`, observacao: 'Envie só a lista de operações. A operação "imagem" (ajuste fino) não está disponível pelo conector: para fotos, use apresentacao_imagem_enviar e a operação "foto".' };
        if (x.assunto === 'receitas') return { musica: MUSIC_PROMPT, efeito: EFFECT_PROMPT, como_usar: 'Escreva você mesmo a receita e envie o objeto em "receita" na ferramenta apresentacao_som_criar. Não usa a chave de IA da pessoa.' };
        const studio = x.assunto ? studioGuide(x.assunto, x.assunto === 'marca' || x.assunto === 'sons' ? toolsOf(a) : {}) : null; if (studio) return studio;
        if (x.assunto === 'aparencia') return { estilos: STYLES.map(s => ({ id: s.id, ...styleView(s) })), ilustracoes: SCENES.map(s => ({ id: s.id, nome: s.label })), icones: Object.fromEntries(Object.entries(ICON_WORDS).map(([g, l]) => [g, l.split(';').map(i => i.split(':')[1]).join(', ')])) };
        return {
            como_trabalhar: ['Escolha o modelo mais próximo do pedido e veja as páginas dele com modelo=<código>.', 'Junte o conteúdo real com a pessoa e em Conteúdos (conteudos_listar, conteudo_consultar) e confirme o que faltar. Não invente números, nomes nem datas.', 'Crie com apresentacao_criar, trocando todos os textos de exemplo em operacoes. Páginas que não servem: "remover_slide". Páginas a mais: "slide" ou "adicionar".', 'Leia os avisos na resposta, confira o resultado com apresentacao_ver e corrija com apresentacao_editar. Ao terminar, use apresentacao_abrir para mostrar na tela.'],
            qualidade: ['Uma ideia por página, título curto que diz a conclusão, pouco texto.', 'Mantenha margens, alinhamentos e as cores do estilo. No máximo duas fontes.', 'Use ilustrações ("cena" ou "desenho" em SVG), ícones, números grandes, gráficos e tabelas no lugar de listas longas.', 'Havendo kit de marca, aplique com a operação "marca" e use as logomarcas dele.', 'Para produtos e brindes, use mockups; para vida ao fundo, decorações discretas.', 'Coloque a fala nas notas do orador.'],
            modelos: Object.entries(TEMPLATE_GROUPS).map(([id, label]) => ({ grupo: label, modelos: TEMPLATES.filter(t => t.group === id).map(t => ({ codigo: t.id, nome: t.title, para: t.detail, formato: t.format, paginas: t.pages.map(p => p.name) })) })),
            formatos: FORMATS.map(f => ({ id: f.id, nome: f.label, medida: f.hint })), mais: Object.fromEntries(GUIDE.slice(1).map(id => [id, `assunto=${id}`])),
        };
    },
});
tool({
    name: 'apresentacoes_listar', title: 'Listar apresentações', kind: 'read', description: 'Lista as apresentações e peças gráficas deste computador, da mais recente para a mais antiga.',
    props: { busca: S('Parte do título ou do conteúdo.', 100), ...PAGE },
    run: async (a, x) => { const all = a.store.list({ col: DOCS, where: [['isDeck', '==', true]] }).filter(({ data: d }) => !d.isDeckLibrary && has(x.busca, d.title, d.contentText)).sort((p, q) => String(q.data.updatedAt).localeCompare(String(p.data.updatedAt))), from = Number(x.cursor) || 0, size = x.limit || 25; return { itens: all.slice(from, from + size).map(({ id, data: d }) => ({ id, titulo: d.title, pasta: folderOf(a, d.folder as string), slides: d.slideCount, tamanho: d.pageSize ? sizeText(d.pageSize as any) : undefined, atualizada_em: d.updatedAt })), total: all.length, next_cursor: from + size < all.length ? String(from + size) : undefined }; },
});
tool({
    name: 'apresentacao_consultar', title: 'Ler apresentação', kind: 'read', description: 'Mostra os slides com todos os elementos (texto, posição, cores), o estilo e a versao, exigida para editar.',
    props: { id: ID('da apresentação'), slides: LIST('Números dos slides. Vazio mostra todos.', { type: 'integer', description: 'Número.', minimum: 1, maximum: 500 }, 60) }, required: ['id'],
    run: async (a, { id, slides }) => { const d = deck(a, id), { data } = await openRoom(a, id, d), v = view(data, slides); return { id, titulo: d.title, pasta: folderOf(a, d.folder as string), versao: fingerprint(data), total_de_slides: v.total, tamanho: framesOf(data.nodes).length ? sizeText(pageSizeOf(data.nodes)) : undefined, estilo: styleView(styleOf(data)), slides: v.text, audio: audioView(data), aviso: v.cut ? 'Conteúdo cortado. Consulte poucos slides por vez.' : undefined }; },
});
tool({
    name: 'apresentacao_ver', title: 'Ver slide', kind: 'read', description: 'Mostra a imagem de um slide, como ele aparece na tela. Use depois de criar ou editar, para conferir alinhamento, sobras e leitura.',
    props: { id: ID('da apresentação'), slide: { type: 'integer', description: 'Número do slide.', minimum: 1, maximum: 500 } }, required: ['id', 'slide'],
    run: async (a, { id, slide }) => { const d = deck(a, id), { data } = await openRoom(a, id, d); if (slide > framesOf(data.nodes).length) throw badRequest('slide_invalido', `A apresentação tem ${framesOf(data.nodes).length} slides.`); return { __image: await a.room.render(data, slide), titulo: d.title, slide }; },
});
tool({
    name: 'apresentacao_abrir', title: 'Abrir na tela', kind: 'read', description: 'Abre a apresentação no editor do GCP Design Studio, na frente da pessoa.',
    props: { id: ID('da apresentação') }, required: ['id'], run: async (a, { id }) => { const d = deck(a, id); a.open(id); return { id, titulo: d.title, aberta: true }; },
});
const BASE = { titulo: S('Título.', 300) };
function create(a: Desk, x: any, data: CanvasData, from: any = {}) {
    const id = newId(), now = nowIso();
    a.store.write([{ type: 'set', col: DOCS, id, data: { ...fieldsOf(data), content: EMPTY_SCENE, institutionId: 'local', title: x.titulo, type: 'diagram', isDeck: true, folder: from.folder || '', projectId: from.projectId || '', projectName: from.projectName || '', eventId: '', eventName: '', createdAt: now, updatedAt: now, createdBy: USER, lastModifiedBy: USER } }]);
    return { id, titulo: x.titulo, versao: fingerprint(data), slides: framesOf(data.nodes).length, tamanho: sizeText(pageSizeOf(data.nodes)) };
}
tool({
    name: 'apresentacao_criar', title: 'Criar apresentação', kind: 'write',
    description: 'Cria uma apresentação ou peça gráfica editável no GCP Design Studio. Prefira partir de um modelo (veja apresentacao_guia_consultar) e trocar todo o conteúdo de exemplo em operacoes. Sem modelo, monta pelos slides informados.',
    props: { ...BASE, modelo: S('Código do modelo.', 60), slides: LIST('Slides pelo conteúdo, quando não houver modelo.', SPEC, 40), ...FORMAT_FIELD, estilo: STYLE_FIELD, operacoes: OPS }, required: ['titulo'],
    run: async (a, x) => {
        if (x.modelo && x.slides) throw badRequest('escolha_um', 'Informe modelo ou slides, não os dois. Com modelo, use a operação "slide" para páginas novas.');
        const start = build(x), out = run(start, x.operacoes || [], view(start).aliases, toolsOf(a));
        const sample = x.modelo ? new Set(contentOfAll(build(x))) : new Set<string>(), left = [...new Set(contentOfAll(out.data).filter(t => sample.has(t)))];
        return { ...create(a, x, out.data), operacoes_aplicadas: out.done, recusadas: out.refused, avisos: warnings(out.data), textos_de_exemplo_que_ficaram: left.slice(0, 40) };
    },
});
const contentOfAll = (data: CanvasData) => data.nodes.filter(n => n.kind !== 'frame' && (n.text || '').trim().length > 3).map(n => n.text!.trim());
tool({
    name: 'apresentacao_editar', title: 'Editar apresentação', kind: 'write',
    description: 'Aplica operações em uma apresentação. Leia antes com apresentacao_consultar e envie a versao recebida: se alguém mudou algo depois, a edição é recusada. Uma cópia do estado anterior fica no histórico de versões. Quem está com ela aberta vê a mudança na hora.',
    props: { id: ID('da apresentação'), versao: S('versao recebida na consulta.', 40), operacoes: OPS, titulo: S('Novo título.', 300), ...FORMAT_FIELD, estilo: STYLE_FIELD }, required: ['id', 'versao'],
    run: async (a, x, app) => {
        const d = deck(a, x.id), room = await openRoom(a, x.id, d), sum = fingerprint(room.data);
        if (sum !== x.versao) throw conflict('versao_desatualizada', 'A apresentação mudou depois da sua leitura. Consulte de novo e refaça as operações.');
        const out = run(room.data, x.operacoes || [], view(room.data).aliases, toolsOf(a)), size = sizeOf(x), style = styleById(x.estilo); let next = out.data;
        if (style) next = { ...next, style, nodes: applyStyle(next.nodes, styleOf(next), style) };
        if (size) next = { ...next, nodes: resizePages(next, size) };
        const changed = fingerprint(next) !== sum, now = nowIso();
        const fields = changed ? fieldsOf(next, d.content || '') : {};
        if (changed) { keepVersion(a, x.id, d.title, room.data, app, now); await room.commit(next); }
        if (changed || x.titulo) a.store.write([{ type: 'update', col: DOCS, id: x.id, data: { ...fields, ...(x.titulo ? { title: x.titulo } : {}), updatedAt: now, lastModifiedBy: USER } }]);
        return { id: x.id, titulo: x.titulo || d.title, versao: fingerprint(next), operacoes_aplicadas: out.done, recusadas: out.refused, mudancas: versionChanges(room.data, next), avisos: warnings(next) };
    },
});
/** Mesmos registros do histórico de versões do editor. */
function keepVersion(a: Desk, id: string, title: string, data: CanvasData, app: string, now: string) {
    const { recordings: _r, ...rest } = data, light = newId(), base = { institutionId: 'local', createdAt: now, createdBy: USER, createdByName: a.name() };
    a.store.write([
        { type: 'set', col: VERSIONS, id: light, data: { ...base, docId: id, kind: 'deck', title: title || '', reason: 'auto', via: `Antes da edição por ${app}`, changes: [], slideCount: framesOf(data.nodes).length } },
        { type: 'set', col: VERSIONS, id: `${light}_slides`, data: { ...base, docId: `slides:${id}`, canvas: JSON.stringify(rest) } },
    ]);
}
tool({
    name: 'apresentacao_duplicar', title: 'Duplicar apresentação', kind: 'write', description: 'Cria uma cópia, se quiser em outro formato (ex.: de 16:9 para story ou A4). O conteúdo é rearrumado para a nova página.',
    props: { id: ID('da apresentação'), ...BASE, ...FORMAT_FIELD }, required: ['id', 'titulo'],
    run: async (a, x) => { const d = deck(a, x.id), { data } = await openRoom(a, x.id, d), size = sizeOf(x), next = { ...data, recordings: undefined, nodes: size ? resizePages(data, size) : data.nodes }; return { ...create(a, x, next, d), avisos: warnings(next) }; },
});
/** Muda uma parte do conteúdo de agora, sem exigir leitura antes: só acrescenta. */
async function touch(a: Desk, id: string, app: string, edit: (data: CanvasData) => CanvasData) {
    const d = deck(a, id), room = await openRoom(a, id, d), next = edit(room.data), now = nowIso(), fields = fieldsOf(next, d.content || '');
    keepVersion(a, id, d.title, room.data, app, now); await room.commit(next);
    a.store.write([{ type: 'update', col: DOCS, id, data: { ...fields, updatedAt: now, lastModifiedBy: USER } }]);
    return { id, versao: fingerprint(next), mudancas: versionChanges(room.data, next) };
}
/** Os sons ficam também na lista da apresentação, para usar de novo. */
const withSounds = (data: CanvasData, clips: Clip[]): CanvasData => ({ ...data, audio: { ...data.audio, files: [...(data.audio?.files || []), ...clips] } });
const SLIDE = { type: 'integer', description: 'Número do slide.', minimum: 1, maximum: 500 };
tool({
    name: 'apresentacao_imagem_enviar', title: 'Enviar imagem para apresentações', kind: 'write',
    description: 'Guarda uma foto, logomarca ou arte (PNG, JPG, WebP ou GIF) e devolve o endereço para usar nas operações "foto", "mockup", "kit" e "colagem". Use arquivo para imagens deste computador (o caminho completo), url para imagens públicas de até 10 MB ou base64. Use só imagens que a pessoa tem direito de usar.',
    props: { nome: S('Nome do arquivo.', 80), arquivo: S('Caminho completo da imagem no computador.', 1000), url: S('Endereço https da imagem.', 2000), base64: S('Conteúdo em base64.', 30_000_000) }, required: ['nome'],
    run: async (a, x) => saveImage(a, x),
});
tool({
    name: 'apresentacao_som_criar', title: 'Criar música ou efeito', kind: 'write',
    description: 'Cria uma música ou um efeito sonoro a partir de uma receita escrita por você (formato em apresentacao_guia_consultar, assunto "receitas") e guarda nos áudios da apresentação. Com "usar", já aplica. Antes de compor, veja em "sons" se há algo pronto. Não usa a chave de IA da pessoa.',
    props: { id: ID('da apresentação'), tipo: E('O que criar.', 'musica', 'efeito'), receita: { type: 'object', description: 'Receita.', free: true }, usar: E('Onde aplicar: "trilha" toca na apresentação inteira; "slide", quando o slide chega. Vazio só guarda.', 'trilha', 'slide'), slide: SLIDE }, required: ['id', 'tipo', 'receita'],
    run: async (a, x, app) => {
        const d = deck(a, x.id), room = await openRoom(a, x.id, d); if (x.usar === 'slide' && !framesOf(room.data.nodes)[(x.slide || 0) - 1]) throw badRequest('slide_invalido', 'Informe um slide que existe.');
        const clip = await saveSound(a, x.tipo === 'musica' ? 'music' : 'effect', x.receita);
        const out = await touch(a, x.id, app, data => { const next = withSounds(data, [clip]); if (x.usar === 'trilha') return { ...next, audio: { ...next.audio, music: { ...clip, volume: data.audio?.music?.volume ?? 0.5 } } }; const frame = x.usar === 'slide' ? framesOf(data.nodes)[x.slide - 1] : undefined; return frame ? { ...next, nodes: next.nodes.map(n => (n.id === frame.id ? { ...n, sound: clip } : n)) } : next; });
        return { ...out, som: clip.name, segundos: clip.seconds, endereco: clip.src };
    },
});
tool({
    name: 'apresentacao_narrar', title: 'Narrar slides e elementos', kind: 'write',
    description: 'Gera narração com voz em português do Brasil e coloca nos slides ou, com "elemento", em um elemento dele, com legenda. Uma fala nova substitui a anterior, o que serve para trocar a voz. A ordem das falas é a operação "falas". Usa a chave do Google Gemini guardada em Configurações, um pedido por fala: confirme os textos com a pessoa antes. Até 10 falas por vez.',
    props: { id: ID('da apresentação'), voz: E('Femininas: Kore (firme), Aoede (leve), Leda (jovem), Sulafat (acolhedora), Zephyr (animada). Masculinas: Charon (informativo), Orus (firme), Puck (animado), Achird (amigável), Fenrir (enérgico). Padrão: Kore.', ...VOICES), jeito: S('Jeito de falar, ex.: com calma e acolhimento.', 200), falas: LIST('Uma fala por slide ou elemento. Cerca de 14 caracteres por segundo.', OBJ({ slide: SLIDE, elemento: S('Id do elemento que fala. Vazio: o slide.', 80), texto: S('O que será dito.', 1500) }, ['slide', 'texto']), 10) }, required: ['id', 'falas'],
    run: async (a, x, app) => {
        const d = deck(a, x.id), room = await openRoom(a, x.id, d), frames = framesOf(room.data.nodes), { aliases } = view(room.data), list = (x.falas as { slide: number; elemento?: string; texto: string }[]).filter(f => f.texto.trim()), goal = (f: { slide: number; elemento?: string }) => (!frames[f.slide - 1] ? undefined : !f.elemento ? frames[f.slide - 1].id : slideItems(room.data.nodes, frames[f.slide - 1]).find(n => n.id === (aliases.get(f.elemento!) || f.elemento))?.id);
        if (!list.length || list.some(f => !goal(f)) || new Set(list.map(goal)).size < list.length) throw badRequest('slide_invalido', 'Informe uma fala para cada slide ou elemento existente, sem repetir.');
        const made: PromiseSettledResult<Clip>[] = []; for (let i = 0; i < list.length; i += 3) made.push(...await Promise.allSettled(list.slice(i, i + 3).map(f => saveVoice(a, f.texto.trim(), x.voz || 'Kore', x.jeito || '')))); const ready = made.flatMap((m, i) => (m.status === 'fulfilled' ? [{ slide: list[i].slide, frame: goal(list[i])!, clip: m.value }] : [])), failed = made.flatMap((m, i) => (m.status === 'rejected' ? [{ slide: list[i].slide, motivo: reasonOf(m.reason) }] : []));
        if (!ready.length) throw badRequest('narracao_indisponivel', failed[0].motivo);
        // A voz demora: a apresentação é lida de novo, para não desfazer o que mudou nesse meio tempo.
        const out = await touch(a, x.id, app, data => { const next = withSounds(data, ready.map(r => r.clip)); return { ...next, nodes: next.nodes.map(n => { const own = ready.find(r => r.frame === n.id); return own ? { ...n, voice: sameSpot(own.clip, n.voice) } : n; }) }; });
        return { ...out, narrados: ready.map(r => ({ slide: r.slide, segundos: r.clip.seconds })), nao_narrados: failed };
    },
});
/** As mensagens da IA do aplicativo chegam prontas; o resto não expõe detalhes. */
const reasonOf = (e: any) => (e?.name === 'AiError' || e instanceof ToolError ? String(e.message) : 'Não foi possível gerar a voz agora. Tente de novo em alguns minutos.');
