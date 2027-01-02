/** Depois de empacotar no macOS: a cópia de teste sai da busca do sistema, para não aparecer um segundo ícone ao lado do aplicativo instalado. O Spotlight não lê pastas ".noindex". */
const { execFileSync } = require('node:child_process'), { existsSync, mkdirSync, renameSync, rmSync } = require('node:fs'), { join } = require('node:path');
const REGISTER = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
module.exports = async ({ outDir }) => {
    // No GitHub, os testes abrem o aplicativo na pasta de sempre.
    if (process.platform !== 'darwin' || process.env.CI) return [];
    for (const name of ['mac', 'mac-arm64']) {
        const from = join(outDir, name), home = join(outDir, 'teste.noindex'), to = join(home, name); if (!existsSync(from)) continue;
        try { execFileSync(REGISTER, ['-u', join(from, 'GCP Design Studio.app')], { stdio: 'ignore' }); } catch { /* ainda não registrado */ }
        mkdirSync(home, { recursive: true }); rmSync(to, { recursive: true, force: true }); renameSync(from, to);
    }
    return [];
};
