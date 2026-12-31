/**
 * Gera public/licencas: o texto das licenças que acompanham o aplicativo, os autores de cada fonte e as bibliotecas usadas.
 * Uso: npm run licencas (rode ao trocar fontes ou dependências). Falha se algum componente ficar sem licença.
 */
import * as fontkit from 'fontkit';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const out = 'public/licencas', fonts = 'public/fonts/apresentacoes';
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
for (const f of readdirSync('assets/licencas')) cpSync(join('assets/licencas', f), join(out, f));
cpSync('LICENSE', join(out, 'GPL-3.0.txt'));

/** Conferido no catálogo google/fonts: as demais famílias estão na pasta ofl. */
const OTHER = { 'permanent-marker': 'Apache-2.0', satisfy: 'Apache-2.0', yellowtail: 'Apache-2.0', ubuntu: 'UFL-1.0' };
const seen = new Map();
for (const file of readdirSync(fonts).filter(f => f.endsWith('.woff2')).sort()) {
    const slug = file.replace(/(-\d+)?\.woff2$/, ''); if (seen.has(slug)) continue;
    const font = fontkit.openSync(join(fonts, file)); if (!font.copyright) throw new Error(`Fonte sem autor: ${file}`);
    seen.set(slug, `- ${slug}: ${OTHER[slug] || 'OFL-1.1'}. ${String(font.copyright).replace(/\s+/g, ' ').trim()}`);
}
writeFileSync(join(out, 'fontes.txt'), `Fontes que acompanham o GCP Design Studio\n\nOs textos completos estão em OFL-1.1.txt, Apache-2.0.txt e UFL-1.0.txt. Os arquivos foram convertidos para WOFF2, com o conjunto latino de caracteres.\n\n${[...seen.values()].join('\n')}\n`);

/** Tudo o que entra no pacote, com as dependências das dependências. */
const TOOLS = new Set(['@napi-rs/canvas', '@tailwindcss/vite', '@vitejs/plugin-react', 'electron-builder', 'esbuild', 'fontkit', 'playwright-core', 'tsx', 'typescript', 'vite', 'electron']);
const start = Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).devDependencies).filter(n => !TOOLS.has(n) && !n.startsWith('@types/'));
const found = new Map(), missing = [];
const locate = (name, from) => { for (let d = from; ; d = dirname(d)) { const p = join(d, 'node_modules', name); if (existsSync(join(p, 'package.json'))) return p; if (d === '.' || d === dirname(d)) return null; } };
const visit = (name, from) => {
    const path = locate(name, from); if (!path) return;
    const pkg = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8')), id = `${name}@${pkg.version}`; if (found.has(id) || name.startsWith('@types/')) return;
    const file = readdirSync(path).find(f => /^(licen[cs]e|copying)/i.test(f)), license = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type || pkg.licenses?.[0]?.type || '';
    if (!file && !license) missing.push(id);
    found.set(id, `${'='.repeat(78)}\n${id}\nLicença: ${license || 'no texto abaixo'}\n${'='.repeat(78)}\n${file ? readFileSync(join(path, file), 'utf8').trim() : `Autor: ${typeof pkg.author === 'string' ? pkg.author : pkg.author?.name || 'colaboradores do projeto'}`}\n`);
    for (const dep of Object.keys(pkg.dependencies || {})) visit(dep, path);
};
for (const name of start) visit(name, '.');
writeFileSync(join(out, 'bibliotecas.txt'), `Bibliotecas que acompanham o GCP Design Studio\n\n${[...found.keys()].sort().map(id => found.get(id)).join('\n')}`);
console.log(`${seen.size} fontes e ${found.size} bibliotecas.`);
if (missing.length) { console.error('Sem licença declarada:', missing.join(', ')); process.exit(1); }
