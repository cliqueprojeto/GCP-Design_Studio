/**
 * Lista os textos da interface que ainda não têm tradução. Uso: npm run i18n   (sai com erro se faltar algum)
 * Lê o código (AST): textos de tela, atributos e frases em português. Partes variáveis viram {0}, {1}…
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import ts from 'typescript';
const SKIP = /templates\/|scenes\.ts|iconWords|aiOps|studioOps|agent|workspaceAgents|contentTemplates|databaseCore|budgetReadjustment|neuro-motor|shims|projectLinkedCosts|pixQrCode|importPptx|art\.ts|fonts\.ts|draw\.ts|iconArt|pages\.ts|retouch|desk\.ts|canvasAssets|detect\.ts|film\.ts|canvas\/LinkDialog|\/strings\.ts$/;
const files = []; for (const root of ['src/app', 'src/engine']) for (const f of await readdir(root, { recursive: true })) if (/\.tsx?$/.test(f)) { const path = `${root}/${f}`; if (!SKIP.test(path)) files.push(path); }
// Avisos do processo principal que aparecem na tela.
for (const f of ['ai', 'updates', 'backup', 'deckfile', 'connector', 'extension', 'settings', 'local-vault', 'media', 'links', 'db', 'index']) files.push(`src/main/${f}.ts`);
files.push('src/engine/components/workspace/Presentations/canvas/strings.ts');
const found = new Map(), clean = t => t.replace(/\s+/g, ' ').trim();
const add = (raw, file, sure) => { const t = clean(raw); if (/^<|="/.test(t)) return; if (!/\p{L}{2}/u.test(t.replace(/\{\d\}/g, '')) || t.length > 380) return; if (!sure && (!/[ À-ÿ]/.test(t) && !/^[A-ZÀ-Ý][a-zà-ÿ]+$/.test(t))) return; if (/^(https?:|[\w-]+\/|M\d|#|@|\.|var\(|linear-|rgba?\(|url\()|[{};=<>]\S*[:;]|\bpx\b.*,|^[a-z-]+( [a-z0-9:[\]./-]+)+$/.test(t.replace(/\{\d\}/g, '0'))) { if (!sure) return; } if (!found.has(t)) found.set(t, file); };
const template = n => { let i = 0; return n.head.text + n.templateSpans.map(s => `{${i++}}${s.literal.text}`).join(''); };
const NOATTR = /^(className|d|viewBox|style|key|id|type|role|href|src|fill|stroke|transform|points|rel|target|allow|accept|name|value|htmlFor|inputMode|autoComplete|referrerPolicy|transform|kind)$/;
for (const file of files) {
    const src = ts.createSourceFile(file, await readFile(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (n, sure = false) => {
        if (ts.isImportDeclaration(n) || ts.isTypeNode(n) || ts.isExportDeclaration(n)) return;
        if (ts.isJsxAttribute(n)) { const name = n.name.getText(); if (NOATTR.test(name) && !(name === 'value')) return; if (n.initializer && ts.isStringLiteral(n.initializer)) { add(n.initializer.text, file, /^(title|label|aria-label|placeholder|alt|message|detail|submitLabel|confirmText|name)$/.test(name)); return; } }
        if (ts.isCallExpression(n) && /^console\.|\.(getItem|setItem|querySelector|addEventListener|closest|startsWith|createElement|test|getContext)$/.test(n.expression.getText())) return;
        if (ts.isJsxText(n)) { add(n.text, file, true); return; }
        if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) { add(n.text, file, false); return; }
        if (ts.isTemplateExpression(n)) { add(template(n), file, false); n.templateSpans.forEach(s => visit(s.expression)); return; }
        ts.forEachChild(n, c => visit(c));
    };
    visit(src);
}
// Nomes que vêm de listas do motor: modelos, estilos, cenas e tabelas prontas.
const C = '../src/engine/components/workspace', { TEMPLATES, TEMPLATE_GROUPS } = await import(`${C}/Presentations/canvas/templates/index.ts`), { STYLES } = await import(`${C}/Presentations/canvas/palette.ts`), { SCENES } = await import(`${C}/Presentations/canvas/scenes.ts`), { CONTENT_TEMPLATES } = await import(`${C}/Docs/page/contentTemplates.ts`), { DATABASE_TEMPLATES, FIELD_TYPE_LABEL } = await import(`${C}/Docs/page/databaseCore.ts`);
const list = v => (Array.isArray(v) ? v : Object.values(v)); const label = v => (typeof v === 'string' ? [v] : [v?.name, v?.title, v?.label, v?.description, v?.detail].filter(x => typeof x === 'string'));
for (const source of [TEMPLATES, TEMPLATE_GROUPS, STYLES, SCENES, CONTENT_TEMPLATES, DATABASE_TEMPLATES, FIELD_TYPE_LABEL]) for (const item of list(source)) for (const t of Array.isArray(item) ? item.filter(x => typeof x === 'string') : label(item)) add(t, 'listas', true);
const [en, es] = await Promise.all(['en', 'es'].map(async l => JSON.parse(await readFile(`src/app/locales/${l}.json`, 'utf8')))), ignore = new Set(JSON.parse(await readFile('src/app/locales/ignorar.json', 'utf8').catch(() => '[]')));
const missing = [...found].filter(([t]) => !ignore.has(t) && (en[t] === undefined || es[t] === undefined));
if (process.argv.includes('--lista')) await writeFile(process.argv.at(-1), missing.map(([t, f]) => `${f.split('/').pop()}\t${t}`).join('\n'));
console.log(`${found.size} textos, ${missing.length} sem tradução.`); if (missing.length) { console.log(missing.slice(0, 20).map(([t]) => `- ${t}`).join('\n')); process.exitCode = 1; }
