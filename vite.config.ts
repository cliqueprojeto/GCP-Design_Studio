import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
export default defineConfig({
    plugins: [react(), tailwind()],
    resolve: { alias: { 'firebase/firestore': at('src/engine/shims/firestore.ts'), 'firebase/database': at('src/engine/shims/database.ts') }, dedupe: ['yjs', 'react', 'react-dom'] },
    define: { 'process.env.IS_PREACT': '"false"' },
    server: { host: '127.0.0.1', port: 5187, strictPort: true, hmr: { protocol: 'ws', host: '127.0.0.1', port: 5187, clientPort: 5187 }, watch: { ignored: ['**/release/**', '**/dist/**'] } },
    worker: { format: 'es' },
    build: { outDir: 'dist/renderer', emptyOutDir: true, target: 'chrome140', chunkSizeWarningLimit: 6000, assetsInlineLimit: 0 },
});
