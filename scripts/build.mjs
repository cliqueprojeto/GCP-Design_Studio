/** Compila a janela (Vite) e o processo principal (esbuild). O pacote final não leva node_modules. */
import { build as bundle } from 'esbuild';
import { build as vite } from 'vite';
import { rm } from 'node:fs/promises';
process.env.NODE_ENV = 'production';
if (!process.argv.includes('--principal')) await rm('dist', { recursive: true, force: true });
const common = { bundle: true, platform: 'node', format: 'cjs', target: 'node24', external: ['electron'], logLevel: 'warning', legalComments: 'none', alias: { 'firebase/firestore': './src/engine/shims/firestore.ts', 'firebase/database': './src/engine/shims/database.ts' }, define: { 'process.env.NODE_ENV': '"production"' } };
await Promise.all([
    bundle({ ...common, entryPoints: ['src/main/index.ts'], outfile: 'dist/main/index.cjs', sourcemap: false }),
    bundle({ ...common, entryPoints: ['src/main/preload.ts'], outfile: 'dist/main/preload.cjs' }),
    bundle({ ...common, entryPoints: ['src/main/mcp/stdio.ts'], outfile: 'dist/main/ponte.cjs' }),
]);
if (!process.argv.includes('--principal')) await vite({ logLevel: 'error' });
console.log('GCP Design Studio compilado.');
