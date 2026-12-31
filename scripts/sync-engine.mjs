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
];
/** Trocas de texto: no computador não há instituição nem equipe com acesso à mesma conta. */
const WORDS = [
    [`${DECKS}/canvas/AiQuota.tsx`, 'IA sem limite diário nesta instituição', 'IA sem limite: usa a sua chave ou o modelo do seu computador'],
    [`${DECKS}/canvas/Ai.tsx`, 'A IA usa a configuração da instituição.', 'A IA usa o provedor escolhido em Configurações.'],
    [`${DECKS}/CreateDialog.tsx`, 'Usar conteúdo do sistema, PowerPoint ou PDF', 'Usar meus conteúdos, PowerPoint ou PDF'],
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
