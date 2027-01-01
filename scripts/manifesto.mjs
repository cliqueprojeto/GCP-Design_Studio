/**
 * Junta os arquivos de uma versão e escreve atualizacao.json (lido pelo aplicativo instalado), SHA256SUMS.txt e notas.md (texto da release).
 * Para se faltar algum sistema, para nenhuma versão sair incompleta. Uso: node scripts/manifesto.mjs pasta-com-os-arquivos
 */
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const expected = v => [
    `GCP-Design-Studio-${v}-macOS-x64.dmg`, `GCP-Design-Studio-${v}-macOS-x64.zip`, `GCP-Design-Studio-${v}-macOS-arm64.dmg`, `GCP-Design-Studio-${v}-macOS-arm64.zip`,
    `GCP-Design-Studio-Instalador-${v}-x64.exe`, `GCP-Design-Studio-Portatil-${v}-x64.exe`,
    `GCP-Design-Studio-${v}-linux-amd64.deb`, `GCP-Design-Studio-${v}-linux-x86_64.rpm`, `GCP-Design-Studio-${v}-linux-x86_64.AppImage`, `GCP-Design-Studio-${v}-linux-x64.tar.gz`, `gcp-design-studio-bin-${v}-1-x86_64.pkg.tar.zst`,
];
const list = lines => lines.map(l => `- ${l}`).join('\n');
export async function manifest(folder, version, news) {
    const entry = news.find(n => n.version === version);
    if (!entry?.pt?.length || !entry.en?.length || !entry.es?.length) throw new Error(`assets/novidades.json não tem a versão ${version} nos três idiomas.`);
    const there = readdirSync(folder), gone = expected(version).filter(n => !there.includes(n));
    if (gone.length) throw new Error(`Faltam arquivos: ${gone.join(', ')}`);
    const files = [];
    for (const name of expected(version)) {
        const path = join(folder, name), size = statSync(path).size, hash = createHash('sha256');
        if (size < 20_000_000) throw new Error(`${name} está pequeno demais (${size} bytes).`);
        for await (const chunk of createReadStream(path)) hash.update(chunk);
        files.push({ name, size, sha256: hash.digest('hex') });
    }
    return {
        update: { version, notes: list(entry.pt), texts: { pt: list(entry.pt), en: list(entry.en), es: list(entry.es) }, published: new Date().toISOString(), files },
        notes: `## Novidades da versão ${version}\n\n${list(entry.pt)}\n\n## What's new\n\n${list(entry.en)}\n\n## Novedades\n\n${list(entry.es)}\n\n<details>\n<summary>SHA-256</summary>\n\n| Arquivo | SHA-256 |\n|---|---|\n${files.map(f => `| ${f.name} | \`${f.sha256}\` |`).join('\n')}\n</details>\n\nDesenvolvido por **Bruno Albertini | Gestão Cultural Pro**\n`,
    };
}
if (process.argv[1]?.endsWith('manifesto.mjs')) {
    const folder = process.argv[2] || 'release', { version } = JSON.parse(readFileSync('package.json', 'utf8'));
    const out = await manifest(folder, version, JSON.parse(readFileSync('assets/novidades.json', 'utf8')));
    writeFileSync(join(folder, 'atualizacao.json'), JSON.stringify(out.update, null, 1)); writeFileSync(join(folder, 'notas.md'), out.notes);
    writeFileSync(join(folder, 'SHA256SUMS.txt'), out.update.files.map(f => `${f.sha256}  ${f.name}\n`).join(''));
    console.log(`Manifesto da versão ${version}: ${out.update.files.length} arquivos.`);
}
