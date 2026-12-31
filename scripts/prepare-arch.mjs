/**
 * Escreve packaging/archlinux/PKGBUILD com a versão e o SHA-256 do .deb já testado. O pacote do Arch usa os mesmos binários
 * das outras distribuições. Uso: node scripts/prepare-arch.mjs release/GCP-Design-Studio-x.y.z-linux-amd64.deb
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const deb = process.argv[2], version = /^GCP-Design-Studio-(\d+\.\d+\.\d+)-linux-amd64\.deb$/.exec(basename(deb || ''))?.[1];
if (!version) throw new Error('Informe o .deb da versão.');
const sum = path => createHash('sha256').update(readFileSync(path)).digest('hex');
writeFileSync('packaging/archlinux/PKGBUILD', `# Maintainer: Bruno Albertini <cliqueprojeto@users.noreply.github.com>
pkgname=gcp-design-studio-bin
pkgver=${version}
pkgrel=1
pkgdesc='Apresentações, quadro livre, fotos e peças gráficas no computador'
arch=('x86_64')
url='https://github.com/cliqueprojeto/GCP-Design_Studio'
license=('GPL-3.0-or-later')
depends=('alsa-lib' 'at-spi2-core' 'cairo' 'dbus' 'expat' 'gcc-libs' 'glib2' 'glibc' 'gtk3' 'libcups' 'libdrm' 'libx11' 'libxcb' 'libxcomposite' 'libxdamage' 'libxext' 'libxfixes' 'libxkbcommon' 'libxrandr' 'mesa' 'nspr' 'nss' 'pango' 'systemd-libs' 'xdg-utils')
optdepends=('polkit: atualizar pelo próprio aplicativo')
provides=('gcp-design-studio')
conflicts=('gcp-design-studio')
options=('!strip' '!debug')
install=gcp-design-studio-bin.install
source=("https://github.com/cliqueprojeto/GCP-Design_Studio/releases/download/v\$pkgver/GCP-Design-Studio-\$pkgver-linux-amd64.deb"
        "LICENSE-\$pkgver::https://raw.githubusercontent.com/cliqueprojeto/GCP-Design_Studio/v\$pkgver/LICENSE")
sha256sums=('${sum(deb)}'
            '${sum('LICENSE')}')

prepare() {
  mkdir -p upstream
  bsdtar -xf data.tar.* -C upstream --exclude '*/share/doc' --exclude '*/instalar.sh'
}

package() {
  install -dm755 "\$pkgdir/usr/lib" "\$pkgdir/usr/bin"
  cp -a "upstream/opt/GCP Design Studio" "\$pkgdir/usr/lib/gcp-design-studio"
  cp -a upstream/usr/share "\$pkgdir/usr/"
  ln -s /usr/lib/gcp-design-studio/gcp-design-studio "\$pkgdir/usr/bin/gcp-design-studio"
  sed -i -E 's|^Exec=.*|Exec=/usr/bin/gcp-design-studio %F|' "\$pkgdir/usr/share/applications/gcp-design-studio.desktop"
  chmod 4755 "\$pkgdir/usr/lib/gcp-design-studio/chrome-sandbox"
  install -Dm644 "LICENSE-\$pkgver" "\$pkgdir/usr/share/licenses/\$pkgname/LICENSE"
}
`);
console.log(`PKGBUILD ${version} pronto.`);
