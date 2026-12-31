/** Abre o aplicativo compilado em uma pasta de dados descartável, para os testes automatizados. Sem placa de vídeo, a menos que GCPDS_GPU=1. */
import { _electron } from 'playwright-core';
import electron from 'electron';
export const launch = async (data, { env = {}, args = [], executable } = {}) => {
    const app = await _electron.launch({ executablePath: executable || electron, args: [...(executable ? [] : ['.']), ...(process.env.GCPDS_GPU ? [] : ['--disable-gpu']), ...args], env: { ...process.env, GCPDS_TEST: '1', GCPDS_DATA: data, ELECTRON_RUN_AS_NODE: undefined, ...env }, timeout: 40_000 });
    const page = await app.firstWindow({ timeout: 40_000 }), problems = [];
    page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); }); page.on('pageerror', e => problems.push(`${e.message}\n${e.stack}`));
    app.process().stderr.on('data', d => { const t = String(d); if (/\[(janela|conector|dados)\]|Error:/.test(t)) problems.push(`principal: ${t}`); });
    page.setDefaultTimeout(9000);
    process.once('uncaughtException', async e => { console.error(String(e.message).slice(0, 900), '\n', problems.slice(0, 3).join('\n').slice(0, 1200)); app.process().kill('SIGKILL'); process.exit(1); });
    return { app, page, problems };
};
