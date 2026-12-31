/**
 * Ponte entre o Claude (entrada e saída padrão) e o aplicativo aberto (127.0.0.1).
 * Roda com o próprio executável do aplicativo: não é preciso instalar mais nada. Se ele estiver fechado, a ponte o abre.
 */
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const folder = process.env.GCPDS_FOLDER || __dirname, wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const address = (): { port: number; token: string; app: string; args?: string[] } => JSON.parse(readFileSync(join(folder, 'endereco.json'), 'utf8'));
let opening: Promise<void> | null = null;
const call = async (line: string) => { const { port, token } = address(); const res = await fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: line }); return res.status === 202 ? '' : await res.text(); };
/** Abre o aplicativo uma vez, mesmo com vários pedidos ao mesmo tempo. */
const wake = () => (opening ||= (async () => {
    const { app, args = [] } = address(), env: NodeJS.ProcessEnv = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(app, args, { detached: true, stdio: 'ignore', env }); child.on('error', e => console.error(e.message)); child.unref();
    for (let i = 0; i < 60; i++) { await wait(500); try { await call('{"jsonrpc":"2.0","id":0,"method":"ping"}'); return; } catch { /* ainda abrindo */ } }
    throw new Error('O GCP Design Studio não abriu.');
})().finally(() => { opening = null; }));

let busy = 0, ended = false;
const done = () => { if (ended && !busy) process.exit(0); };
createInterface({ input: process.stdin }).on('line', line => {
    if (!line.trim()) return;
    busy++;
    (async () => {
        try { return await call(line).catch(async () => { await wake(); return call(line); }); } catch (error) {
            console.error((error as Error).message);
            let id: unknown; try { id = JSON.parse(line).id; } catch { /* sem identificador */ }
            return id === undefined ? '' : JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: 'Abra o GCP Design Studio, confira se o conector está ligado e tente de novo.' } });
        }
    })().then(out => { if (out) process.stdout.write(out.replace(/\r?\n/g, ' ') + '\n'); }).finally(() => { busy--; done(); });
}).on('close', () => { ended = true; done(); });
