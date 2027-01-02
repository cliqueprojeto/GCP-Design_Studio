/**
 * Traz o motor de design da versão Web para src/engine, sem reescrever nada à mão.
 * Uso: npm run sync:engine -- "/caminho/do/gestao-cultural-pro"   (ou GCP_WEB_DIR)
 *
 * O repositório da versão Web é só lido. Depois da cópia, os ajustes locais (lista PATCHES) são aplicados; se algum
 * trecho mudou na origem, o comando para e diz qual, para nenhum ajuste se perder em silêncio.
 * Autoria: Bruno Albertini | Gestão Cultural Pro.
 */
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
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
const ASSETS = [['public/fonts/apresentacoes', 'public/fonts/apresentacoes'], ['public/models/mediapipe', 'public/models/mediapipe'], ['public/lousa', 'public/lousa'], ['public/mockups', 'public/mockups'], ['backend/mcp/iconArt.ts', 'src/main/mcp/iconArt.ts']];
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
    [`${DECKS}/canvas/ui.tsx`, "import { t } from './strings';", "import { t } from './strings';\nimport { openFile } from '../../../../../app/editor/links';", 'abrir arquivos do computador'],
    [`${DECKS}/canvas/ui.tsx`, "link.type !== 'page' && link.type !== 'slide' ?", "link.type !== 'page' && link.type !== 'slide' && link.type !== 'file' ?", 'arquivos do computador abrem pelo aplicativo'],
    [`${DECKS}/canvas/ui.tsx`, "if (link.type === 'slide') host.goSlide", "if (link.type === 'file') void openFile(link.target, host.toast); else if (link.type === 'slide') host.goSlide", 'arquivos do computador abrem pelo aplicativo'],
    [`${DECKS}/canvas/Show.tsx`, "if (node.link?.type === 'slide') {", "if (node.link?.type === 'file') void openFile(node.link.target, toast); else if (node.link?.type === 'slide') {", 'arquivos do computador abrem pelo aplicativo'],
    [`${DECKS}/canvas/Show.tsx`, "import { externalUrl } from './ui';", "import { externalUrl } from './ui';\nimport { openFile } from '../../../../../app/editor/links';\nimport { MAX_FILE } from '../../../../../app/editor/video';", 'links e gravações longas'],
    [`${DECKS}/canvas/exporters.ts`, "(n.link.type === 'url' || n.link.type === 'email' || n.link.type === 'file') ?", "(n.link.type === 'url' || n.link.type === 'email') ?", 'arquivos do computador no PDF e no PowerPoint'],
    [`${DECKS}/canvas/exporters.ts`, "const webLink = (n: CanvasNode) => (", "const webLink = (n: CanvasNode) => (n.link?.type === 'file' ? fileUrl(n.link) : ", 'arquivos do computador no PDF e no PowerPoint'],
    [`${DECKS}/canvas/exporters.ts`, "const slideLink =", "import { fileUrl } from '../../../../../app/editor/links';\nconst slideLink =", 'arquivos do computador no PDF e no PowerPoint'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "import { LinkDialog } from './LinkDialog';", "import { LinkDialog } from '../../../../../app/editor/LinkDialog';\nimport { useAiSetup } from '../../../../../app/editor/AiSetup';\nimport { filmNode, filmOf, MAX_FILE, RecordingDialog } from '../../../../../app/editor/video';", 'janela de link com arquivos do computador, vídeos e IA configurada no próprio painel'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "| 'link' | 'newLink' } | null>(null)", "| 'link' | 'newLink' } | { kind: 'recording'; item: Recording } | null>(null)", 'gravações'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "type Clip, type NodeChart } from './types';", "type Clip, type NodeChart, type Recording } from './types';", 'gravações'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "        {dialog?.kind === 'sign' &&", "        {dialog?.kind === 'recording' && <RecordingDialog item={dialog.item} onClose={() => setDialog(null)} onPlace={async item => { await placeFilm(item); setDialog(null); }} />}\n        {dialog?.kind === 'sign' &&", 'gravações'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "    const host = useMemo<CanvasHost>(() => ({\n", "    const aiSetup = useAiSetup();\n    const host = useMemo<CanvasHost>(() => ({\n        aiSetup,\n", 'sem IA ligada, a configuração aparece no próprio painel'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "    }), [go, institutionId,", "    }), [aiSetup, go, institutionId,", 'sem IA ligada, a configuração aparece no próprio painel'],
    [`${DECKS}/canvas/fonts.ts`, "/^https:\\/\\//.test(font.url)", "/^(https|gcpds):\\/\\//.test(font.url)", 'fontes guardadas no computador'],
    [`${DECKS}/canvas/fonts.ts`, "url => url.startsWith('https://')", "url => /^(https|gcpds):/.test(url)", 'fontes guardadas no computador'],
    // Páginas, bases e orçamentos da versão Web não existem no computador: a janela traz arquivos, texto colado e outras apresentações (src/app/editor/ContentDialog.tsx).
    [`${DECKS}/canvas/CanvasEditor.tsx`, "const AddContentDialog = lazy(() => import('../AddContentDialog').then(m => ({ default: m.AddContentDialog })));", "const ContentDialog = lazy(() => import('../../../../../app/editor/ContentDialog').then(m => ({ default: m.ContentDialog })));", 'conteúdo do computador'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "<AddContentDialog title=\"Trazer conteúdo\" submitLabel=\"Incluir na apresentação\" institutionId={institutionId} currentUser={currentUser} team={team} projects={projects} canSeeDoc={canSeeDoc} theme={themeOfStyle(style)} existing={[]} onClose", "<ContentDialog title=\"Trazer conteúdo\" submitLabel=\"Incluir na apresentação\" institutionId={institutionId} currentUser={currentUser} projects={projects} style={style} size={pageSizeOf(data.nodes)} deckId={deckId} onClose", 'conteúdo do computador'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "await addNodes(cloneNodes(await uploadEmbedded(nodes, institutionId, deckId), []).nodes);", "const copy = cloneNodes(await uploadEmbedded(nodes, institutionId, deckId), added.canvas?.edges || []); await addNodes(copy.nodes, copy.edges);", 'conectores dos slides trazidos'],
    [`${DECKS}/CreateDialog.tsx`, "const AddContentDialog = React.lazy(() => import('./AddContentDialog').then(module => ({ default: module.AddContentDialog })));", "const ContentDialog = React.lazy(() => import('../../../../app/editor/ContentDialog').then(module => ({ default: module.ContentDialog })));", 'conteúdo do computador'],
    [`${DECKS}/CreateDialog.tsx`, "<AddContentDialog title=\"Criar a partir de conteúdo\" submitLabel=\"Criar apresentação\" institutionId={currentUser.institutionId!} currentUser={currentUser} team={team} projects={projects} canSeeDoc={canSeeDoc} theme={themeOfStyle(style)} existing={[]} onClose", "<ContentDialog title=\"Criar a partir de conteúdo\" submitLabel=\"Criar apresentação\" institutionId={currentUser.institutionId!} currentUser={currentUser} projects={projects} style={style} size={size} onClose", 'conteúdo do computador'],
    // No computador não há módulo de projetos: o vínculo, o filtro e o agrupamento são por pasta.
    [`${DECKS}/filters.ts`, "(deck.eventId ? `e:${deck.eventId}` : deck.projectId ? `p:${deck.projectId}` : 'none')", "(deck.folder || 'none')", 'vínculo por pasta'],
    [`${DECKS}/filters.ts`, "link: 'Projeto'", "link: 'Pasta'", 'vínculo por pasta'],
    [`${DECKS}/DeckFilters.tsx`, "label=\"Projeto\"", "label=\"Pasta\"", 'vínculo por pasta'],
    [`${DECKS}/DeckFilters.tsx`, "Buscar projeto ou evento", "Buscar pasta", 'vínculo por pasta'],
    [`${DECKS}/PresentationsHome.tsx`, "const linkNames = useMemo(() => { const out = new Map([['none', 'Sem vínculo']]); allowed.forEach(item => { const key = linkOf(item); if (key !== 'none') out.set(key, (item.eventId ? standaloneEvents.find(event => event.id === item.eventId)?.name || item.eventName : projects.find(project => project.id === item.projectId)?.name || item.projectName) || 'Projeto removido'); }); return out; }, [allowed, projects, standaloneEvents]);", "const linkNames = useMemo(() => new Map([['none', 'Sem pasta'], ...folders.map(item => [item.key, pathOf(folders, item.key).map(part => part.name).join(' › ')] as [string, string])]), [folders]);", 'vínculo por pasta'],
    [`${DECKS}/PresentationsHome.tsx`, "linkNames.get(key) || 'Projeto removido'", "linkNames.get(key) || 'Sem pasta'", 'vínculo por pasta'],
    [`${DECKS}/PresentationsHome.tsx`, "link = linkOf(deck) === 'none' ? '' : linkName(linkOf(deck))", "link = ''", 'vínculo por pasta'],
    [`${DECKS}/PresentationsHome.tsx`, "folder={current?.key || ''} onlyPrivate", "folder={current?.key || ''} folders={folders.map(item => ({ key: item.key, label: linkName(item.key) }))} onlyPrivate", 'vínculo por pasta'],
    [`${DECKS}/CreateDialog.tsx`, "folder: string; /** Dentro", "folder: string; folders?: { key: string; label: string }[]; /** Dentro", 'vínculo por pasta'],
    [`${DECKS}/CreateDialog.tsx`, "canSeeDoc, folder, onlyPrivate", "canSeeDoc, folder: inside, folders = [], onlyPrivate", 'vínculo por pasta'],
    [`${DECKS}/CreateDialog.tsx`, "[link, setLink] = useState('')", "[link] = useState(''), [folder, setFolder] = useState(inside)", 'vínculo por pasta'],
    [`${DECKS}/CreateDialog.tsx`, "Projeto ou evento{mustLink ? '' : ' (opcional)'}", "Pasta (opcional)", 'vínculo por pasta'],
    [`${DECKS}/CreateDialog.tsx`, "<select value={link} onChange={event => setLink(event.target.value)}", "<select value={folder} onChange={event => setFolder(event.target.value)}", 'vínculo por pasta'],
    [`${DECKS}/CreateDialog.tsx`, "<option value=\"\">{mustLink ? 'Selecione' : 'Sem vínculo'}</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}{events.length > 0 && <optgroup label=\"Eventos avulsos\">{events.map(event => <option key={event.id} value={`event:${event.id}`}>{event.name}</option>)}</optgroup>}", "<option value=\"\">Sem pasta</option>{folders.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}", 'vínculo por pasta'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "font?.family && /^https:\\/\\//.test(font.url)", "font?.family && /^(https|gcpds):\\/\\//.test(font.url)", 'fontes guardadas no computador'],
    // Diagramas e conteúdos ficavam só no fim do painel Modelos.
    // Vídeos: capa no slide, envio em partes e gravação que vira slide.
    [`${DECKS}/canvas/types.ts`, "src: string; name?: string; /** Toca sozinho", "src: string; name?: string; /** Imagem que aparece com o vídeo parado. */ poster?: string; /** Toca sozinho", 'capa do vídeo'],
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
    [`${DECKS}/canvas/CanvasEditor.tsx`, 'title="Páginas, bases, orçamentos e PowerPoint"', 'title="Word, Excel, PDF, fotos, texto e outras apresentações"'],
    [`${DECKS}/canvas/CanvasEditor.tsx`, 'title="Conteúdo do sistema: páginas, bases, orçamentos e PowerPoint"', 'title="Trazer conteúdo: Word, Excel, PDF, fotos, texto e outras apresentações"'],
    [`${DECKS}/canvas/AiQuota.tsx`, 'IA sem limite diário nesta instituição', 'IA sem limite: usa a sua chave ou o modelo do seu computador'],
    [`${DECKS}/CreateDialog.tsx`, 'Usar conteúdo do sistema, PowerPoint ou PDF', 'Usar Word, Excel, PDF, fotos ou texto'],
    [`${DECKS}/PresentationsHome.tsx`, 'um orçamento, uma Lousa ou um arquivo', 'um orçamento ou um arquivo'],
    [`${DECKS}/PresentationsHome.tsx`, 'Buscar título, pessoa, projeto ou conteúdo', 'Buscar título, pasta ou conteúdo'],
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
    [`${DECKS}/canvas/BrandPanel.tsx`, "A biblioteca da equipe está cheia.", "A biblioteca está cheia."],
    [`${DECKS}/canvas/BrandPanel.tsx`, "'Verifique a conexão e tente novamente.'", "'Verifique se há espaço no computador e tente novamente.'"],
    [`${DECKS}/canvas/BrandPanel.tsx`, "'Toda a equipe já pode usar.'", "'Já pode usar em qualquer apresentação.'"],
    [`${DECKS}/canvas/BrandPanel.tsx`, "Depois, a equipe aplica tudo com um clique", "Depois, aplique tudo com um clique"],
    [`${DECKS}/canvas/BrandPanel.tsx`, "deixa de aparecer para a equipe.", "deixa de aparecer."],
    [`${DECKS}/canvas/BrandPanel.tsx`, "Marque as apresentações da equipe que servem de modelo.", "Marque as apresentações que servem de modelo."],
    [`${DECKS}/canvas/AudioPanel.tsx`, "Sons da equipe", "Sons guardados"],
    [`${DECKS}/canvas/AudioPanel.tsx`, "Criado pela equipe", "Criado por você"],
    [`${DECKS}/canvas/AudioPanel.tsx`, "dos sons da equipe", "dos sons guardados"],
    [`${DECKS}/canvas/AudioPanel.tsx`, " da equipe`} title", " dos guardados`} title"],
    [`${DECKS}/canvas/SoundPlayer.tsx`, "'Verifique a conexão e tente de novo.'", "'Tente de novo.'"],
    [`${DECKS}/canvas/importers.ts`, "Fontes instaladas para a equipe:", "Fontes instaladas:"],
    [`${DECKS}/canvas/SoundMaker.tsx`, "'Não foi possível guardar para a equipe.'", "'Não foi possível guardar na biblioteca.'"],
    [`${DECKS}/canvas/Panels.tsx`, "Gráfico com dados do sistema", "Gráfico com dados do aplicativo"],
    [`${DECKS}/canvas/VideoDialog.tsx`, "Este navegador não grava vídeo. Use o Chrome, o Edge ou o Safari atualizado.", "A gravação de vídeo não está disponível. Atualize o aplicativo."],
    [`${DECKS}/canvas/VideoDialog.tsx`, "Você pode usar outra aba, mas mantenha esta aberta.", "Você pode usar outros programas, mas mantenha esta janela aberta."],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "'Verifique a conexão e tente novamente.'", "'Tente novamente.'"],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "label: 'Para a equipe'", "label: 'Na biblioteca geral'"],
    [`${DECKS}/canvas/CanvasEditor.tsx`, "label: 'Só para mim'", "label: 'Na biblioteca pessoal'"],
    [`${DECKS}/canvas/VersionsDialog.tsx`, "Não foi possível carregar o histórico. Verifique a conexão.", "Não foi possível carregar o histórico."],
    [`${DECKS}/canvas/VersionsDialog.tsx`, "O sistema guarda uma a cada", "O aplicativo guarda uma a cada"],
    [`${DECKS}/canvas/VersionsDialog.tsx`, ", e todos que estão editando recebem a mudança", ""],
    [`${DECKS}/canvas/ImportSlides.tsx`, 'Não foi possível trazer os slides. Verifique a conexão e tente novamente.', 'Não foi possível trazer os slides. Tente novamente.'],
    [`${DECKS}/AddContentDialog.tsx`, "['boards', Shapes, 'Lousa'], ", ''],
];

const engine = join(root, 'src/engine');
await rm(join(engine, DECKS), { recursive: true, force: true });
await mkdir(join(engine, dirname(DECKS)), { recursive: true });
await cp(join(web, DECKS), join(engine, DECKS), { recursive: true });
for (const file of EXTRAS) { await mkdir(dirname(join(engine, file)), { recursive: true }); await cp(join(web, file), join(engine, file)); }
for (const [from, to] of ASSETS) { await mkdir(dirname(join(root, to)), { recursive: true }); await cp(join(web, from), join(root, to), { recursive: true }); }
// Novidades feitas primeiro aqui. Quando a versão Web já tem os arquivos indicados, o pacote deixa de ser aplicado.
const AHEAD = [['narracao-e-transicoes.patch', ['canvas/speech.ts', 'canvas/VoicePanel.tsx', 'canvas/Transitions.tsx']]];
for (const [name, marks] of AHEAD) {
    if (marks.every(f => existsSync(join(web, DECKS, f)))) { console.log(`${name}: a versão Web já tem. O pacote pode sair de scripts/motor.`); continue; }
    if (spawnSync('git', ['apply', '--directory=src/engine', '--whitespace=nowarn', join(root, 'scripts/motor', name)], { cwd: root, stdio: 'inherit' }).status !== 0) { console.error(`${name} não encontrou lugar na versão Web atual. Ajuste o pacote.`); process.exit(1); }
}
let failed = 0;
for (const [file, before, after] of [...PATCHES, ...WORDS]) {
    const path = join(engine, file), text = await readFile(path, 'utf8');
    if (!text.includes(before)) { console.error(`Ajuste sem lugar em ${file}: ${before}`); failed++; continue; }
    await writeFile(path, text.replaceAll(before, after));
}
const count = (await readdir(join(engine, DECKS), { recursive: true })).filter(f => /\.(tsx?|css)$/.test(f)).length;
console.log(`Motor copiado: ${count} arquivos, ${EXTRAS.length} de apoio, ${PATCHES.length + WORDS.length - failed} ajustes.`);
if (failed) process.exit(1);
