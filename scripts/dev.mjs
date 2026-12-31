/** Modo de desenvolvimento: Vite com troca imediata + Electron. Uso: npm run dev */
import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import electron from 'electron';
await new Promise((ok, fail) => spawn(process.execPath, ['scripts/build.mjs', '--principal'], { stdio: 'inherit' }).on('exit', c => (c ? fail(new Error('Falha ao compilar')) : ok())));
const server = await createServer(); await server.listen();
spawn(electron, ['.'], { stdio: 'inherit', env: { ...process.env, GCPDS_DEV: 'http://127.0.0.1:5187', GCPDS_DATA: process.env.GCPDS_DATA || '.dados-dev' } }).on('exit', async () => { await server.close(); process.exit(0); });
