/**
 * Ponte entre o Claude (entrada e saída padrão) e o aplicativo aberto (127.0.0.1).
 * Roda com o próprio executável do aplicativo: não é preciso instalar mais nada.
 * A apresentação do conector e a lista de ferramentas saem daqui, na hora; o aplicativo só abre quando uma ferramenta é usada.
 */
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { hello, type Catalog } from './protocol';

const folder = process.env.GCPDS_FOLDER || __dirname, wait = (ms: number) => new Promise(r => setTimeout(r, ms));
interface Address { port: number; token: string; app: string; args?: string[]; off?: boolean }
const read = <T>(name: string): T => JSON.parse(readFileSync(join(folder, name), 'utf8'));
const address = () => read<Address>('endereco.json');
class Away extends Error {}

/** Um pedido ao aplicativo. Porta fechada, senha recusada ou resposta de outro programa: é como se ele estivesse fechado. */
const post = async (line: string, signal?: AbortSignal) => {
    const { port, token } = address(); let res: Response, text: string;
    try { res = await fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: line, signal }); text = await res.text(); } catch { throw new Away('fechado'); }
    if (res.status === 202) return null;
    let body: any; try { body = JSON.parse(text); } catch { throw new Away('outro programa'); }
    if ([401, 403, 404, 405].includes(res.status) || body?.jsonrpc !== '2.0') throw new Away('outro programa');
    return body;
};
let greeting = '', greeted = '';
/** Confere quem atende na porta antes de entregar o pedido; na primeira vez, conta ao aplicativo quem está chamando. */
const reach = async () => {
    await post('{"jsonrpc":"2.0","id":0,"method":"ping"}', AbortSignal.timeout(4000));
    const { port, token } = address(), who = `${port}${token}`; if (greeting && greeted !== who) { await post(greeting); greeted = who; }
};
let opening: Promise<void> | null = null;
/** Abre o aplicativo uma vez, mesmo com vários pedidos ao mesmo tempo. */
const wake = () => (opening ||= (async () => {
    const { app, args = [], off } = address(); if (off) throw new Error('O conector está desligado. Abra o GCP Design Studio e ligue em Conectar o Claude.');
    const env: NodeJS.ProcessEnv = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; let lost = false;
    const child = spawn(app, args, { detached: true, stdio: 'ignore', env }); child.on('error', e => { lost = true; console.error(e.message); }); child.unref();
    for (let i = 0; i < 80 && !lost; i++) { await wait(500); try { await reach(); return; } catch { /* ainda abrindo */ } }
    throw new Error('O GCP Design Studio não abriu. Abra o aplicativo, confira se o conector está ligado e tente de novo.');
})().finally(() => { opening = null; }));

/** O que dá para responder sem o aplicativo. */
const local = (m: any) => {
    if (m.method === 'ping') return {};
    let known: Catalog; try { known = read<Catalog>('ferramentas.json'); } catch { return null; }
    return m.method === 'initialize' ? hello(m.params, known.version) : m.method === 'tools/list' ? { tools: known.tools } : m.method === 'prompts/list' ? { prompts: known.prompts } : null;
};
const answer = async (line: string): Promise<object | null> => {
    let m: any; try { m = JSON.parse(line); } catch { return null; }
    const { id } = m || {}, fail = (code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });
    if (m?.method === 'initialize') { greeting = line; greeted = ''; }
    if (id === undefined || id === null) return null; // aviso: não espera resposta
    const result = local(m); if (result) return { jsonrpc: '2.0', id, result };
    try {
        await reach().catch(e => { if (e instanceof Away) return wake(); throw e; });
        const out = await post(line); return out ? { ...out, id } : fail(-32603, 'O GCP Design Studio não respondeu a este pedido.');
    } catch (error) {
        console.error((error as Error).message);
        const message = error instanceof Away ? 'O GCP Design Studio foi fechado durante o pedido. Tente de novo.' : (error as Error).message;
        // Erro de ferramenta aparece na conversa, com o que a pessoa deve fazer.
        return m.method === 'tools/call' ? { jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: JSON.stringify({ erro: 'aplicativo_indisponivel', mensagem: message }) }] } } : fail(-32000, message);
    }
};

let busy = 0, ended = false;
const done = () => { if (ended && !busy) process.exit(0); };
createInterface({ input: process.stdin }).on('line', line => {
    if (!line.trim()) return;
    busy++;
    void answer(line).then(out => { if (out) process.stdout.write(`${JSON.stringify(out)}\n`); }).finally(() => { busy--; done(); });
}).on('close', () => { ended = true; done(); });
