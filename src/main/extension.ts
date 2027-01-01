/** Extensão do Claude: um pacote .mcpb com nome, ícone e descrição, gerado neste computador. O Claude mostra o que é e pede um clique para instalar. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import JSZip from 'jszip';
import type { Catalog } from './mcp/protocol';

export const NAME = 'gcp-design-studio';
export interface Entry { command: string; args: string[]; env: Record<string, string> }
export const manifest = (entry: Entry, { version, tools }: Catalog) => ({
    manifest_version: '0.3', name: NAME, display_name: 'GCP Design Studio', version,
    description: 'Cria, confere e ajusta apresentações e peças gráficas no seu computador, direto da conversa.',
    long_description: 'Peça na conversa e o GCP Design Studio monta slides, cartazes, posts, convites e outras peças, editáveis no aplicativo. A conexão é local: nada passa por servidores do Gestão Cultural Pro. Nenhuma ferramenta exclui arquivos.',
    author: { name: 'Bruno Albertini', url: 'https://github.com/cliqueprojeto' }, homepage: 'https://github.com/cliqueprojeto/GCP-Design_Studio', license: 'GPL-3.0-or-later',
    icon: 'icone.png', keywords: ['apresentações', 'slides', 'design', 'cartaz'],
    server: { type: 'binary', entry_point: 'ponte.cjs', mcp_config: entry },
    tools: (tools as { name: string; description: string }[]).map(({ name, description }) => ({ name, description })), prompts_generated: true,
    compatibility: { platforms: [process.platform] },
});
export async function packExtension(file: string, entry: Entry, catalog: Catalog, bridge: string, icon: string) {
    const zip = new JSZip(); zip.file('manifest.json', JSON.stringify(manifest(entry, catalog), null, 2)); zip.file('ponte.cjs', readFileSync(bridge)); zip.file('icone.png', readFileSync(icon));
    await writeFile(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })); return file;
}
/** A extensão já está no Claude? Ele guarda cada uma em uma pasta com o manifesto. */
export const installed = (claude: string) => {
    const root = join(claude, 'Claude Extensions'); if (!existsSync(root)) return false;
    try { return readdirSync(root).some(folder => { try { return JSON.parse(readFileSync(join(root, folder, 'manifest.json'), 'utf8')).name === NAME; } catch { return false; } }); } catch { return false; }
};
