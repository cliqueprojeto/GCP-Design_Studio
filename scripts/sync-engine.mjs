/**
 * Traz o motor de design da versão Web para src/engine, sem reescrever nada à mão.
 * Uso: npm run sync:engine -- "/caminho/do/gestao-cultural-pro"   (ou GCP_WEB_DIR)
 *
 * O repositório da versão Web é só lido. Depois da cópia, os ajustes locais (lista PATCHES) são aplicados; se algum
 * trecho mudou na origem, o comando para e diz qual, para nenhum ajuste se perder em silêncio.
 * Autoria: Bruno Albertini | Gestão Cultural Pro.
 */
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const web = process.argv[2] || process.env.GCP_WEB_DIR || resolve(root, '../gestão-cultural-pro');
if (!existsSync(join(web, 'components/workspace/Presentations'))) { console.error(`Não encontrei a versão Web em ${web}. Informe o caminho.`); process.exit(1); }

const DECKS = 'components/workspace/Presentations';
/** Arquivos fora da pasta do motor que ele usa e que não dependem de servidor. */
const EXTRAS = [
    'components/ConfirmModal.tsx', 'components/collaboration/PresenceUsers.tsx', 'components/context/ToastContext.tsx', 'components/context/useFeedbackDialogFocus.ts',
    'components/workspace/Boards/BoardWorkspaceTheme.tsx',
    ...['budgetReadjustment', 'contentTemplates', 'databaseCore', 'databaseSchema', 'privateDocs'].map(n => `components/workspace/Docs/page/${n}.ts`),
    ...['dates', 'formula', 'ids', 'links', 'locale', 'logic', 'masks', 'types'].map(n => `packages/neuro-motor/src/${n}.ts`),
    'utils/pixQrCode.ts', 'utils/projectLinkedCosts.ts',
];
const ASSETS = [['public/fonts/apresentacoes', 'public/fonts/apresentacoes'], ['public/models/mediapipe', 'public/models/mediapipe'], ['public/lousa', 'public/lousa'], ['backend/mcp/iconArt.ts', 'src/main/mcp/iconArt.ts']];
/** [arquivo, trecho original, trecho local, motivo] */
const PATCHES = [
    [`${DECKS}/canvas/fields.ts`, 'export const MAX_SCENE_BYTES = 940_000;', 'export const MAX_SCENE_BYTES = 256_000_000;', 'o limite de 1 MB é do banco da versão Web'],
    [`${DECKS}/canvas/fields.ts`, '/^https?:/.test(n.bgImage)', '/^(https?|gcpds):/.test(n.bgImage)', 'imagens de fundo guardadas no computador'],
    [`${DECKS}/canvas/versions.ts`, 'const MAX = 950_000;', 'const MAX = 256_000_000;', 'o limite de 1 MB é do banco da versão Web'],
    [`${DECKS}/CreateDialog.tsx`, '<fieldset><legend className="mb-1 text-sm text-slate-600">Quem pode ver', '<fieldset hidden><legend className="mb-1 text-sm text-slate-600">Quem pode ver', 'não há equipe no computador'],
    [`${DECKS}/FolderDialogs.tsx`, '<fieldset className="mt-4"><legend className="mb-2 text-sm text-slate-600">Quem pode ver', '<fieldset hidden className="mt-4"><legend className="mb-2 text-sm text-slate-600">Quem pode ver', 'não há equipe no computador'],
    [`${DECKS}/canvas/QrDialog.tsx`, '<button type="button" className="btn ghost" disabled={busy} onClick={() => void openSaved()}>', '<button type="button" hidden style={{ display: "none" }} disabled={busy} onClick={() => void openSaved()}>', 'Utilitários é da versão Web'],
    [`${DECKS}/canvas/QrDialog.tsx`, "{type === 'link' && <PopButton", "{false && <PopButton", 'um QR Code não abre uma página que só existe neste computador'],
    [`${DECKS}/PresentationsHome.tsx`, "import { NeuroLinksContext, openNeuroLinks, takeDeck } from", "import { exportDeck, NeuroLinksContext, openNeuroLinks, takeDeck, takeNew } from", 'exportar .gcpdesign e criar pelo menu'],
    [`${DECKS}/PresentationsHome.tsx`, "import { Brain, Check,", "import { Brain, Check, FileDown,", 'ícone de exportar'],
    [`${DECKS}/PresentationsHome.tsx`, "const [creating, setCreating] = useState(false);", "const [creating, setCreating] = useState(takeNew);", 'criar pelo menu do aplicativo'],
    [`${DECKS}/PresentationsHome.tsx`, "action: () => void run('duplicar a apresentação', () => duplicateDeck(deck, currentUser)) },", "action: () => void run('duplicar a apresentação', () => duplicateDeck(deck, currentUser)) },\n            { icon: FileDown, label: 'Exportar arquivo .gcpdesign', action: () => void run('exportar o arquivo', () => exportDeck(deck.id)) },", 'levar para outro computador'],
    [`${DECKS}/PresentationsHome.tsx`, " · ${folder.personal ? 'só você vê' : 'equipe'}`", "`", 'não há equipe no computador'],
    [`${DECKS}/canvas/Show.tsx`, "win.document.body.style.margin = '0';", "win.document.body.style.margin = '0'; win.document.documentElement.dataset.palette = 'ametista'; win.document.documentElement.className = 'dark'; window.dispatchEvent(new CustomEvent('gcpds:window', { detail: win }));", 'tema e idioma na janela do apresentador'],
    // Links: internet, arquivos do computador, slides, e-mail e telefone (src/app/editor).
    [`${DECKS}/canvas/types.ts`, "type: 'none' | 'page' | 'url' | 'email'; target", "type: 'none' | 'page' | 'url' | 'email' | 'slide' | 'file'; target", 'links para slides e arquivos'],
    [`${DECKS}/canvas/ui.tsx`, "import { t } from './strings';", "import { t } from './strings';\nimport { openFile } from '../../../../../app/editor/links';", 'abrir arquivos do computador'],
    [`${DECKS}/canvas/ui.tsx`, "    openPage: (id: string) => void;\n", "    openPage: (id: string) => void;\n    goSlide?: (id: string) => void;\n", 'links para slides'],
    [`${DECKS}/canvas/ui.tsx`, "hasLink(link) && link.type !== 'page' ?", "hasLink(link) && !['page', 'slide', 'file'].includes(link.type) ?", 'links para slides e arquivos'],
    [`${DECKS}/canvas/ui.tsx`, "if (link.type === 'page') host.openPage(link.target); else window.open", "if (link.type === 'file') void openFile(link.target, host.toast); else if (link.type === 'slide') host.goSlide?.(link.target); else if (link.type === 'page') host.openPage(link.target); else window.open", 'links para slides e arquivos'],
    [`${DECKS}/canvas/Show.tsx`, "if (node.link?.type === 'page') {", "if (node.link?.type === 'file') void openFile(node.link.target, toast); else if (node.link?.type === 'slide') { const to = film.slides.findIndex(s => s.frame.id === node.link!.target); if (to >= 0) go(to); else toast('info', 'O slide deste link está oculto ou foi excluído'); } else if (node.link?.type === 'page') {", 'links para slides e arquivos'],
    [`${DECKS}/canvas/Show.tsx`, "import { externalUrl } from './ui';", "import { externalUrl } from './ui';\nimport { openFile } from '../../../../../app/editor/links';\nimport { MAX_FILE } from '../../../../../app/editor/video';", 'links e gravações longas'],
    [`${DECKS}/canvas/exporters.ts`, "const webLink = (n: CanvasNode) => (", "const webLink = (n: CanvasNode) => (n.link?.type === 'file' ? fileUrl(n.link) : ", 'arquivos do computador no PDF e no PowerPoint'],
    [`${DECKS}/canvas/exporters.ts`, "const webLink =", "import { fileUrl } from '../../../../../app/editor/links';\n/** Número do slide de destino, a partir de 1. */\nconst slideLink = (n: CanvasNode, slides: CanvasNode[]) => (n.link?.type === 'slide' ? slides.findIndex(f => f.id === n.link!.target) + 1 : 0);\nconst webLink =", 'links entre slides'],
    [`${DECKS}/canvas/exporters.ts`, "...(url ? { hyperlink: { url } } : {})", "...(slideLink(n, slides) ? { hyperlink: { slide: slideLink(n, slides) } } : url ? { hyperlink: { url } } : {})", 'links entre slides'],
    [`${DECKS}/canvas/exporters.ts`, "const base = (n: CanvasNode) => { const url = webLink(n); return { ...at(n), rotate: (((n.rot || 0) % 360) + 360) % 360, ...(slideLink(n, slides) ? { hyperlink: { slide: slideLink(n, slides) } } : url ? { hyperlink: { url } } : {}) }; };", "// A biblioteca só registra links de imagens e de trechos de texto. Sem o registro, a forma sairia com um link quebrado.\n        const tied = (n: CanvasNode) => { const to = slideLink(n, slides), url = webLink(n); if (!to && !url) return {}; const s = slide as any, _rId = s._rels.length + s._relsChart.length + s._relsMedia.length + 1; s._rels.push({ type: 'hyperlink', data: to ? 'slide' : 'dummy', rId: _rId, Target: to ? String(to) : url.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;') }); return { hyperlink: { ...(to ? { slide: to } : { url }), _rId } }; };\n        const base = (n: CanvasNode) => ({ ...at(n), rotate: (((n.rot || 0) % 360) + 360) % 360, ...tied(n) });", 'link em textos, formas e botões do PowerPoint'],
    [`${DECKS}/canvas/exporters.ts`, "if (url) pdf.link(n.x - frame.x, n.y - frame.y, n.w, n.h, { url });", "const to = slideLink(n, slides); if (to || url) pdf.link(n.x - frame.x, n.y - frame.y, n.w, n.h, to ? { pageNumber: to } : { url });", 'links entre slides'],
    [`${DECKS}/canvas/Toolbar.tsx`, "import { CustomColors, LinkPicker, PopButton,", "import { CustomColors, PopButton,", 'janela de link'],
    [`${DECKS}/canvas/Toolbar.tsx`, "editTable: () => void; animate: () => void;", "editTable: () => void; link: () => void; animate: () => void;", 'janela de link'],
    [`${DECKS}/canvas/Toolbar.tsx`, "<PopButton label=\"Link\" className={`tb${first.link && first.link.type !== 'none' ? ' on' : ''}`} width={300} content={() => <div className=\"pad\"><LinkPicker value={first.link || { type: 'none', target: '' }} onChange={link => actions.patch({ link: link.type === 'none' ? undefined : link })} /></div>}><Link2 size={17} /></PopButton>", "<Tb icon={Link2} label=\"Link (Ctrl+K)\" text=\"Link\" on={Boolean(first.link && first.link.type !== 'none')} onClick={actions.link} />", 'janela de link'],
    [`${DECKS}/canvas/Toolbar.tsx`, "{first && <Tb icon={locked ? Lock : LockOpen}", "{first && first.kind !== 'frame' && <Tb icon={Link2} label=\"Link (Ctrl+K)\" on={Boolean(first.link && first.link.type !== 'none')} disabled={locked} onClick={actions.link} />}{first && <Tb icon={locked ? Lock : LockOpen}", 'link junto do elemento'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "import { CanvasHostProvider, Modal,", "import { LinkDialog } from '../../../../../app/editor/LinkDialog';\nimport { filmNode, filmOf, MAX_FILE, RecordingDialog } from '../../../../../app/editor/video';\nimport { CanvasHostProvider, followLink, hasLink, Modal,", 'janela de link e vídeos'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "| 'newTable' | 'newQr' } | null>(null)", "| 'newTable' | 'newQr' | 'link' | 'newLink' } | { kind: 'recording'; item: Recording } | null>(null)", 'janela de link e gravações'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "import { uid, type CanvasData, type CanvasEdge, type CanvasNode } from './types';", "import { uid, type CanvasData, type CanvasEdge, type CanvasNode, type Recording } from './types';", 'gravações'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "'_blank', 'noopener'); }, pickColor,\n    }), [", "'_blank', 'noopener'); }, pickColor, goSlide: id => { if (dataRef.current?.nodes.some(n => n.id === id)) { setPicked(new Set([id])); go(id); } else toast('info', 'O slide deste link foi excluído'); },\n    }), [go, ", 'links para slides'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "animate: () => setPanel('animate'),", "link: () => setDialog({ kind: 'link' }), animate: () => setPanel('animate'),", 'janela de link'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "else if (k === 'enter') act(() => setShow({ start: frame?.id }));", "else if (k === 'k') act(() => { if (!chosen.some(n => n.kind !== 'frame')) setDialog({ kind: 'newLink' }); else if (editIds().size) actions.link(); }); else if (k === 'enter') act(() => setShow({ start: frame?.id }));", 'atalho do link'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "['Ctrl G', 'Agrupar'],", "['Ctrl G', 'Agrupar'], ['Ctrl K', 'Link'],", 'atalho do link'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "            { icon: BotMessageSquare, label: 'Pedir à IA', run: () => setPanel('ai') }, { icon: Rows3, label: 'Camadas'", "            one && hasLink(one.link) ? { icon: Link2, label: 'Link', items: [{ icon: AppWindow, label: 'Abrir o link', run: () => { followLink(host, one.link); } }, { icon: Pencil, label: 'Editar o link', keys: 'Ctrl K', disabled: locked, run: actions.link }, { icon: Trash2, label: 'Tirar o link', danger: true, disabled: locked, run: () => actions.patch({ link: undefined }) }] } : { icon: Link2, label: 'Adicionar link', keys: 'Ctrl K', disabled: locked, run: actions.link },\n            { icon: BotMessageSquare, label: 'Pedir à IA', run: () => setPanel('ai') }, { icon: Rows3, label: 'Camadas'", 'link no botão direito'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "{ icon: LayoutGrid, label: 'Mosaico de fotos', run: () => editor.openMosaics() }, null,", "{ icon: LayoutGrid, label: 'Mosaico de fotos', run: () => editor.openMosaics() }, { icon: Link2, label: 'Botão com link', keys: 'Ctrl K', run: () => setDialog({ kind: 'newLink' }) }, null,", 'link no botão direito'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "onClick={() => void insert([{ id: uid('n'), kind: 'button', x: 0, y: 0, w: 240, h: 60, color: style.accent, role: 'accent', text: 'Saiba mais', font: style.body, fontRole: 'body', fontSize: 20, button: { variant: 'solid', shape: 'pill' } }])}><Link2", "onClick={() => setDialog({ kind: 'newLink' })}><Link2", 'o botão já nasce com o link'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "        {dialog?.kind === 'sign' &&", "        {dialog?.kind === 'link' && chosen.length > 0 && <LinkDialog value={chosen[0].link} data={data} onClose={() => setDialog(null)} onApply={link => { actions.patch({ link }); setDialog(null); }} />}\n        {dialog?.kind === 'newLink' && <LinkDialog text=\"Saiba mais\" data={data} onClose={() => setDialog(null)} onApply={(link, text) => { setDialog(null); void insert([{ id: uid('n'), kind: 'button', x: 0, y: 0, w: Math.max(240, Math.min(620, (text || '').length * 12 + 72)), h: 60, color: style.accent, role: 'accent', text: text || 'Saiba mais', font: style.body, fontRole: 'body', fontSize: 20, button: { variant: 'solid', shape: 'pill' }, link }]); }} />}\n        {dialog?.kind === 'recording' && <RecordingDialog item={dialog.item} onClose={() => setDialog(null)} onPlace={async item => { await placeFilm(item); setDialog(null); }} />}\n        {dialog?.kind === 'sign' &&", 'janela de link e gravações'],
    [`${DECKS}/canvas/Stage.tsx`, "toScreen({ x: n.x + n.w, y: n.y }); return <button key={n.id} type=\"button\" className=\"lzs-link\"", "toScreen({ x: n.x + n.w, y: n.y + n.h }); return <button key={n.id} type=\"button\" className=\"lzs-link\"", 'a barra rápida cobria o botão'],
    // Páginas, bases e orçamentos da versão Web não existem no computador: a janela traz arquivos, texto colado e outras apresentações (src/app/editor/ContentDialog.tsx).
    [`${DECKS}/canvas/CanvasEditor.tsx`, "const AddContentDialog = lazy(() => import('../AddContentDialog').then(m => ({ default: m.AddContentDialog })));", "const ContentDialog = lazy(() => import('../../../../../app/editor/ContentDialog').then(m => ({ default: m.ContentDialog })));", 'conteúdo do computador'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "<AddContentDialog title=\"Trazer conteúdo\" submitLabel=\"Incluir na apresentação\" institutionId={institutionId} currentUser={currentUser} team={team} projects={projects} canSeeDoc={canSeeDoc} theme={themeOfStyle(style)} existing={[]} onClose", "<ContentDialog title=\"Trazer conteúdo\" submitLabel=\"Incluir na apresentação\" institutionId={institutionId} currentUser={currentUser} projects={projects} style={style} size={pageSizeOf(data.nodes)} deckId={deckId} onClose", 'conteúdo do computador'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "await addNodes(cloneNodes(await uploadEmbedded(nodes, institutionId, deckId), []).nodes);", "const copy = cloneNodes(await uploadEmbedded(nodes, institutionId, deckId), added.canvas?.edges || []); await addNodes(copy.nodes, copy.edges);", 'conectores dos slides trazidos'],
    [`${DECKS}/CreateDialog.tsx`, "const AddContentDialog = React.lazy(() => import('./AddContentDialog').then(module => ({ default: module.AddContentDialog })));", "const ContentDialog = React.lazy(() => import('../../../../app/editor/ContentDialog').then(module => ({ default: module.ContentDialog })));", 'conteúdo do computador'],
    [`${DECKS}/CreateDialog.tsx`, "<AddContentDialog title=\"Criar a partir de conteúdo\" submitLabel=\"Criar apresentação\" institutionId={currentUser.institutionId!} currentUser={currentUser} team={team} projects={projects} canSeeDoc={canSeeDoc} theme={themeOfStyle(style)} existing={[]} onClose", "<ContentDialog title=\"Criar a partir de conteúdo\" submitLabel=\"Criar apresentação\" institutionId={currentUser.institutionId!} currentUser={currentUser} projects={projects} style={style} size={size} onClose", 'conteúdo do computador'],
    [`${DECKS}/canvas/Panels.tsx`, "Conteúdo do sistema</p>", "Trazer conteúdo</p>", 'conteúdo do computador'],
    [`${DECKS}/canvas/Panels.tsx`, "Páginas, bases, orçamentos e PowerPoint</button>", "Word, Excel, PDF, fotos e texto</button>", 'conteúdo do computador'],
    // Diagramas e conteúdos ficavam só no fim do painel Modelos.
    [`${DECKS}/canvas/CanvasEditor.tsx`, "<span>{label}</span></button>)}</nav>", "<span>{label}</span></button>)}<button type=\"button\" title=\"Listas, processos, mapas mentais e mais\" onClick={() => setDialog({ kind: 'diagrams' })}><Workflow size={20} /><span>Diagramas</span></button><button type=\"button\" title=\"Word, Excel, PDF, fotos, texto e outras apresentações\" onClick={() => setDialog({ kind: 'content' })}><FolderInput size={20} /><span>Conteúdo</span></button></nav>", 'diagramas e conteúdos à vista'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "aria-label=\"Tabela\" onClick={newTable}><Table2 size={19} /></button>", "aria-label=\"Tabela\" onClick={newTable}><Table2 size={19} /></button>\n                            <button type=\"button\" className=\"lz-tool\" title=\"Diagramas: listas, processos, mapas mentais e mais\" aria-label=\"Diagramas\" onClick={() => setDialog({ kind: 'diagrams' })}><Workflow size={19} /></button>\n                            <button type=\"button\" className=\"lz-tool\" title=\"Trazer conteúdo: Word, Excel, PDF, fotos, texto e outras apresentações\" aria-label=\"Trazer conteúdo\" onClick={() => setDialog({ kind: 'content' })}><FolderInput size={19} /></button>", 'diagramas e conteúdos à vista'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "Eye, EyeOff, FileText, Frame,", "Eye, EyeOff, FileText, FolderInput, Frame,", 'ícones'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "Waypoints, X, type LucideIcon", "Waypoints, Workflow, X, type LucideIcon", 'ícones'],
    // Vídeos: capa no slide, envio em partes e gravação que vira slide.
    [`${DECKS}/canvas/types.ts`, "src: string; name?: string };", "src: string; name?: string; /** Imagem que aparece com o vídeo parado. */ poster?: string };", 'capa do vídeo'],
    [`${DECKS}/canvas/draw.ts`, "}${play(n, id ? '#f00' : '#7c3aed')}`;", "}${n.media?.poster ? imageSvg(n.media.poster, { x: 0, y: 0, w: n.w, h: n.h }, { radius: 14 }, scope, ctx) : ''}${play(n, id ? '#f00' : '#7c3aed')}`;", 'sem capa, o vídeo era um quadro preto'],
    [`${DECKS}/canvas/draw.ts`, "n.qr?.logo, ...(n.mosaic", "n.qr?.logo, n.media?.poster, ...(n.mosaic", 'capa do vídeo ao exportar'],
    [`${DECKS}/canvas/Stage.tsx`, "<video src={n.media.src} controls playsInline", "<video src={n.media.src} poster={n.media.poster} controls playsInline", 'capa do vídeo'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "if (file.size > 100 * 1024 * 1024) { toast('error', 'Arquivo grande demais', 'O limite é de 100 MB.');", "if (file.size > MAX_FILE) { toast('error', 'Arquivo grande demais', 'O limite é de 1 GB.');", 'o limite de 100 MB é do servidor da versão Web'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "const src = await host.upload(file); if (!src) continue;", "const src = await host.upload(file); if (!src) continue; const film = kind === 'video' ? await filmOf(src, host.upload) : null; if (kind === 'video' && !film) toast('warning', 'Este vídeo pode não tocar aqui', 'Prefira arquivos MP4 (H.264) ou WebM.');", 'capa do vídeo'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "h: kind === 'audio' ? 84 : 360, color: '#ffffff', media: { type: kind as 'audio', src,", "h: kind === 'audio' ? 84 : film ? (640 * film.h) / film.w : 360, color: '#ffffff', media: { type: kind as 'audio', src, poster: film?.poster,", 'capa e proporção do vídeo'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "    const library = useCallback(async (own", "    /** A gravação vira um slide novo, depois do atual. */\n    const placeFilm = async (item: Recording) => { setBusy('Colocando o vídeo no slide…'); try { const film = await filmOf(item.url, host.upload), nodes = matchPages(specsToNodes([{ layout: 'blank' }], styleOf(dataRef.current || {})), pageSizeOf(dataRef.current?.nodes || [])), page = framesOf(nodes)[0]; await addNodes([page, filmNode(item, film, page)]); toast('success', 'Vídeo no slide', 'Ele toca no editor e ao apresentar.'); } catch (error) { console.error('[Apresentações] gravação', error); toast('error', 'O vídeo não entrou no slide', 'Ele continua guardado em Exportar.'); } finally { setBusy(''); } };\n    const library = useCallback(async (own", 'gravação no slide'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "<a className=\"grow ellipsis\" href={item.url} target=\"_blank\" rel=\"noopener noreferrer\" title={item.name}>{item.name}</a>", "<button type=\"button\" className=\"menu-item grow ellipsis\" title={item.name} onClick={() => { setExportOpen(null); setDialog({ kind: 'recording', item }); }}>{item.name}</button>", 'a gravação abre no aplicativo'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "onSaved={recording => room.change(d => ({ ...d, recordings: [...(d.recordings || []), recording] }))}", "onSaved={(recording, place) => { room.change(d => ({ ...d, recordings: [...(d.recordings || []), recording] })); if (place) { setShow(null); void placeFilm(recording); } }}", 'gravação no slide'],
    [`${DECKS}/canvas/Show.tsx`, "onSaved?: (recording: Recording) => void;", "onSaved?: (recording: Recording, place?: boolean) => void;", 'gravação no slide'],
    [`${DECKS}/canvas/Show.tsx`, "const store = async () => {", "const store = async (place?: boolean) => {", 'gravação no slide'],
    [`${DECKS}/canvas/Show.tsx`, "by: host.userId || '' }); toast('success', 'Gravação guardada', 'Ela fica em Exportar, junto com a apresentação.'); setResult(null); }", "by: host.userId || '' }, place); if (!place) toast('success', 'Gravação guardada', 'Ela fica em Exportar, junto com a apresentação.'); setResult(null); }", 'gravação no slide'],
    [`${DECKS}/canvas/Show.tsx`, "<button type=\"button\" className=\"btn primary sm\" disabled={sending || result.blob.size > 100 * 1024 * 1024} title={result.blob.size > 100 * 1024 * 1024 ? 'Acima de 100 MB: baixe o arquivo' : undefined} onClick={() => void store()}>{sending ? <Loader2 size={15} className=\"animate-spin\" /> : <CloudUpload size={15} />}Guardar na apresentação</button>", "<><button type=\"button\" className=\"btn ghost sm\" disabled={sending || result.blob.size > MAX_FILE} title=\"Fica em Exportar, sem entrar nos slides\" onClick={() => void store()}><Save size={15} />Só guardar</button><button type=\"button\" className=\"btn primary sm\" disabled={sending || result.blob.size > MAX_FILE} title={result.blob.size > MAX_FILE ? 'Acima de 1 GB: baixe o arquivo' : undefined} onClick={() => void store(true)}>{sending ? <Loader2 size={15} className=\"animate-spin\" /> : <SquarePlus size={15} />}Colocar em um novo slide</button></>", 'gravação no slide'],
    [`${DECKS}/canvas/Show.tsx`, "Circle, CloudUpload, Download,", "Circle, Download,", 'ícones'],
    [`${DECKS}/canvas/Show.tsx`, "Play, Square,", "Play, Save, Square, SquarePlus,", 'ícones'],
];
/** Trocas de texto: no computador não há instituição nem equipe com acesso à mesma conta. */
const WORDS = [
    [`${DECKS}/canvas/AiQuota.tsx`, 'IA sem limite diário nesta instituição', 'IA sem limite: usa a sua chave ou o modelo do seu computador'],
    [`${DECKS}/canvas/Ai.tsx`, 'A IA usa a configuração da instituição.', 'A IA usa o provedor escolhido em Configurações.'],
    [`${DECKS}/CreateDialog.tsx`, 'Usar conteúdo do sistema, PowerPoint ou PDF', 'Usar Word, Excel, PDF, fotos ou texto'],
    [`${DECKS}/PresentationsHome.tsx`, 'um orçamento, uma Lousa ou um arquivo', 'um orçamento ou um arquivo'],
    [`${DECKS}/PresentationsHome.tsx`, 'Buscar título, pessoa, projeto ou conteúdo', 'Buscar título, projeto ou conteúdo'],
    [`${DECKS}/PresentationsHome.tsx`, "'Verifique a conexão e tente novamente.'", "'Tente novamente. Se continuar, abra o aplicativo de novo.'"],
    ['components/ConfirmModal.tsx', 'Gestão Cultural Pro diz:', 'GCP Design Studio diz:'],
    [`${DECKS}/canvas/versions.ts`, "Guardada por você ou pela equipe", "Guardada por você"],
    [`${DECKS}/AddContentDialog.tsx`, "Não foi possível carregar a lista. Verifique a conexão e abra esta janela de novo.", "Não foi possível carregar a lista. Abra esta janela de novo."],
    [`${DECKS}/AddContentDialog.tsx`, "Não foi possível trazer o conteúdo. Verifique a conexão e tente novamente.", "Não foi possível trazer o conteúdo. Tente novamente."],
    [`${DECKS}/AddContentDialog.tsx`, "Nada disponível para você nesta instituição.", "Nada por aqui ainda. Crie em Conteúdos."],
    [`${DECKS}/canvas/Dialogs.tsx`, "use a assinatura de documentos do sistema.", "use um serviço de assinatura digital."],
    [`${DECKS}/canvas/Dialogs.tsx`, "Não foi possível ler estes dados. Verifique se você tem acesso.", "Não foi possível ler estes dados. Verifique se eles ainda existem."],
    [`${DECKS}/canvas/Dialogs.tsx`, "Instalar para a equipe", "Instalar no aplicativo"],
    [`${DECKS}/canvas/Dialogs.tsx`, "A instituição tem licença para usar esta fonte", "Tenho licença para usar esta fonte"],
    [`${DECKS}/canvas/Show.tsx`, "O navegador não tem permissão. Libere o acesso no cadeado ao lado do endereço.", "O aplicativo não tem permissão. Libere o acesso nos ajustes de privacidade do computador."],
    [`${DECKS}/canvas/Show.tsx`, "Não foi possível preparar os slides. Verifique a conexão e tente novamente.", "Não foi possível preparar os slides. Tente novamente."],
    [`${DECKS}/canvas/Show.tsx`, "'Verifique a conexão e tente de novo.'", "'Tente de novo.'"],
    [`${DECKS}/canvas/Show.tsx`, "'Este navegador não grava vídeo', 'Use o Chrome, o Edge ou o Safari atualizado.'", "'A gravação de vídeo não está disponível', 'Atualize o aplicativo e tente de novo.'"],
    [`${DECKS}/CreateDialog.tsx`, "Não foi possível criar a apresentação. Verifique a conexão e tente novamente.", "Não foi possível criar a apresentação. Tente novamente."],
    [`${DECKS}/canvas/Toolbar.tsx`, "Enviadas pela equipe", "Instaladas por você"],
    [`${DECKS}/PresentationsHome.tsx`, "title: 'O filtro vale só nesta visita', message: 'O navegador está sem espaço para guardar.'", "title: 'O filtro vale só nesta sessão', message: 'Não há espaço para guardar.'"],
    [`${DECKS}/PresentationsHome.tsx`, "Verifique a conexão e abra esta tela de novo.", "Abra o aplicativo de novo."],
    [`${DECKS}/PresentationsHome.tsx`, "${removingTeam ? ' para toda a equipe' : ''}", ""],
    [`${DECKS}/PresentationsHome.tsx`, "const removingTeam = removing?.some(item => !item.ownerId);", ""],
    [`${DECKS}/PresentationsHome.tsx`, "${removingFolder?.personal ? '' : ' para toda a equipe'}", ""],
    [`${DECKS}/canvas/Panels.tsx`, "Gráfico com dados do sistema", "Gráfico com dados do aplicativo"],
    [`${DECKS}/canvas/Panels.tsx`, "'Verifique a conexão e tente novamente.'", "'Verifique se há espaço no computador e tente novamente.'"],
    [`${DECKS}/canvas/Panels.tsx`, "A equipe aplica tudo com um clique", "Aplique tudo com um clique"],
    [`${DECKS}/canvas/Panels.tsx`, "deixa de aparecer para a equipe.", "deixa de aparecer."],
    [`${DECKS}/canvas/Panels.tsx`, "Salvar para a equipe", "Salvar kit de marca"],
    [`${DECKS}/canvas/VideoDialog.tsx`, "Este navegador não grava vídeo. Use o Chrome, o Edge ou o Safari atualizado.", "A gravação de vídeo não está disponível. Atualize o aplicativo."],
    [`${DECKS}/canvas/VideoDialog.tsx`, "Você pode usar outra aba, mas mantenha esta aberta.", "Você pode usar outros programas, mas mantenha esta janela aberta."],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "'Verifique a conexão e tente novamente.'", "'Tente novamente.'"],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "label: 'Para a equipe'", "label: 'Na biblioteca geral'"],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "label: 'Só para mim'", "label: 'Na biblioteca pessoal'"],
    [`${DECKS}/canvas/VersionsDialog.tsx`, "Não foi possível carregar o histórico. Verifique a conexão.", "Não foi possível carregar o histórico."],
    [`${DECKS}/canvas/VersionsDialog.tsx`, "O sistema guarda uma a cada", "O aplicativo guarda uma a cada"],
    [`${DECKS}/canvas/VersionsDialog.tsx`, ", e todos que estão editando recebem a mudança", ""],
    [`${DECKS}/AddContentDialog.tsx`, "['boards', Shapes, 'Lousa'], ", ''],
];

const engine = join(root, 'src/engine');
await rm(join(engine, DECKS), { recursive: true, force: true });
await mkdir(join(engine, dirname(DECKS)), { recursive: true });
await cp(join(web, DECKS), join(engine, DECKS), { recursive: true });
for (const file of EXTRAS) { await mkdir(dirname(join(engine, file)), { recursive: true }); await cp(join(web, file), join(engine, file)); }
for (const [from, to] of ASSETS) { await mkdir(dirname(join(root, to)), { recursive: true }); await cp(join(web, from), join(root, to), { recursive: true }); }
let failed = 0;
for (const [file, before, after] of [...PATCHES, ...WORDS]) {
    const path = join(engine, file), text = await readFile(path, 'utf8');
    if (!text.includes(before)) { console.error(`Ajuste sem lugar em ${file}: ${before}`); failed++; continue; }
    await writeFile(path, text.replaceAll(before, after));
}
const count = (await readdir(join(engine, DECKS), { recursive: true })).filter(f => /\.(tsx?|css)$/.test(f)).length;
console.log(`Motor copiado: ${count} arquivos, ${EXTRAS.length} de apoio, ${PATCHES.length + WORDS.length - failed} ajustes.`);
if (failed) process.exit(1);
