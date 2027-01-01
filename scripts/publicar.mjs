/**
 * Confere e, com --enviar, publica uma versão no GitHub.
 *   npm run publicar               confere tudo e mostra o que falta; não envia nada
 *   npm run publicar -- --enviar   envia o código e pede ao GitHub os instaladores e a release
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const REPO = 'cliqueprojeto/GCP-Design_Studio', send = process.argv.includes('--enviar'), out = (cmd, ...a) => execFileSync(cmd, a, { encoding: 'utf8' }).trim(), show = (cmd, ...a) => execFileSync(cmd, a, { stdio: 'inherit' });
const { version } = JSON.parse(readFileSync('package.json', 'utf8')), problems = [], need = (ok, text) => { if (!ok) problems.push(text); };
const entry = JSON.parse(readFileSync('assets/novidades.json', 'utf8')).find(n => n.version === version), readme = readFileSync('README.md', 'utf8');
need(entry?.pt?.length && entry.en?.length && entry.es?.length, `assets/novidades.json precisa da versão ${version} em pt, en e es.`);
need(readFileSync('HISTORICO.md', 'utf8').includes(`## ${version}`), `HISTORICO.md precisa da seção "## ${version}".`);
need(readme.includes(`**${version}**`), `A tabela de novidades do README.md precisa da versão ${version}.`);
need(JSON.parse(readFileSync('package-lock.json', 'utf8')).version === version, 'package-lock.json está com outra versão: rode npm install.');
need(!out('git', 'status', '--porcelain'), 'Há alterações sem commit.');
need(out('git', 'branch', '--show-current') === 'main', 'Publique a partir do ramo main.');
need(/github\.com[:/]cliqueprojeto\/GCP-Design_Studio(\.git)?$/i.test(out('git', 'remote', 'get-url', 'origin')), 'O repositório remoto não é o do GCP Design Studio.');
const people = [...new Set(out('git', 'log', '--format=%an|%cn').split('\n').flatMap(l => l.split('|')))].filter(n => n !== 'Bruno Albertini');
need(!people.length, `Há commits com outra autoria: ${people.join(', ')}.`);
need(!/co-authored-by|generated with/i.test(out('git', 'log', '--format=%B')), 'Há mensagem de commit com coautoria. O único autor é Bruno Albertini.');
if (problems.length) { console.error(`A versão ${version} ainda não pode sair:\n- ${problems.join('\n- ')}`); process.exit(1); }
show('npm', 'run', 'typecheck'); show('npm', 'test'); show('npm', 'run', 'i18n');
if (!send) { console.log(`\nVersão ${version} pronta. Para publicar: npm run publicar -- --enviar`); process.exit(0); }
// Usa a conta conectada no gh: a senha guardada pelo sistema costuma vencer.
show('git', '-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', '-c', 'http.postBuffer=157286400', 'push', 'origin', 'main');
show('gh', 'workflow', 'run', 'release.yml', '--repo', REPO, '-f', 'ref=main');
console.log(`\nVersão ${version} em produção. Acompanhe em https://github.com/${REPO}/actions`);
