/** Escolha do arquivo de atualização para este sistema, processador e tipo de instalação. */
export type LinuxPackaging = 'appimage' | 'deb' | 'rpm' | 'pacman' | 'tar';
export function linuxPackaging(env: NodeJS.ProcessEnv, exists: (path: string) => boolean, execPath = ''): LinuxPackaging {
    if (env.APPIMAGE) return 'appimage';
    if (execPath.startsWith('/opt/gcp-design-studio/')) return 'tar'; // instalado pelo instalar.sh
    if (execPath.startsWith('/usr/lib/gcp-design-studio/') || (exists('/etc/arch-release') && exists('/usr/bin/pacman'))) return 'pacman';
    if (exists('/etc/debian_version')) return 'deb';
    return exists('/etc/redhat-release') || exists('/etc/fedora-release') || exists('/etc/SUSE-brand') ? 'rpm' : 'appimage';
}
export function patternFor(platform: string, arch: string, kind: LinuxPackaging = 'appimage'): RegExp | null {
    if (platform === 'win32') return /^GCP-Design-Studio-Instalador-[\w.-]+-x64\.exe$/i;
    if (platform === 'darwin') return new RegExp(`^GCP-Design-Studio-[\\w.-]+-macOS-${arch === 'arm64' ? 'arm64' : 'x64'}\\.zip$`, 'i');
    if (platform !== 'linux' || arch !== 'x64') return null;
    return { tar: /^GCP-Design-Studio-[\w.-]+-linux-x64\.tar\.gz$/i, deb: /^GCP-Design-Studio-[\w.-]+-linux-amd64\.deb$/i, rpm: /^GCP-Design-Studio-[\w.-]+-linux-x86_64\.rpm$/i, pacman: /^gcp-design-studio-bin-[\w.]+-\d+-x86_64\.pkg\.tar\.zst$/i, appimage: /^GCP-Design-Studio-[\w.-]+-linux-x86_64\.AppImage$/i }[kind];
}
export const pickFile = <T extends { name: string }>(files: T[], platform: string, arch: string, kind?: LinuxPackaging): T | undefined => { const p = patternFor(platform, arch, kind); return p ? files.find(f => p.test(f.name)) : undefined; };
export const appBundle = (execPath: string) => /^(.*?\.app)\//.exec(execPath)?.[1];
const parts = (v: string) => v.replace(/^v/i, '').split(/[.-]/).slice(0, 3).map(n => Number.parseInt(n, 10) || 0);
export const newer = (candidate: string, current: string) => { const a = parts(candidate), b = parts(current); for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); return false; };
