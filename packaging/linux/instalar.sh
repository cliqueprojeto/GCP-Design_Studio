#!/bin/sh
# Instala o GCP Design Studio a partir do pacote tar.gz, em qualquer distribuição.
#   dois cliques (Executar)  instala com as janelas do sistema
#   ./instalar.sh            instala ou atualiza (pede a senha de administrador)
#   ./instalar.sh --remover  remove o aplicativo; as apresentações continuam na sua pasta pessoal
set -eu

RAIZ="${GCPDS_RAIZ:-}"            # só para testes: instala dentro desta pasta, sem administrador
DESTINO="$RAIZ/opt/gcp-design-studio"
NOVO="$RAIZ/opt/gcp-design-studio.novo"
ANTIGO="$RAIZ/opt/gcp-design-studio.anterior"
ATALHO="$RAIZ/usr/bin/gcp-design-studio"
MENU="$RAIZ/usr/share/applications/gcp-design-studio.desktop"
TIPO="$RAIZ/usr/share/mime/packages/gcp-design-studio.xml"
ICONES="$RAIZ/usr/share/icons/hicolor"
TAMANHOS='16 32 48 64 128 256 512'
AQUI=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

avisar() { printf '%s\n' "$*"; }
parar() { printf 'Erro: %s\n' "$*" >&2; exit 1; }

# Aberto com dois cliques, sem terminal: a senha e o resultado aparecem em janelas do sistema.
mostrar() {
  if command -v kdialog >/dev/null 2>&1; then kdialog --title 'GCP Design Studio' "--$1" "$2"
  elif command -v zenity >/dev/null 2>&1; then
    tipo=info; [ "$1" = msgbox ] || tipo=error
    zenity "--$tipo" --no-markup --title='GCP Design Studio' --text="$2"
  elif command -v notify-send >/dev/null 2>&1; then notify-send 'GCP Design Studio' "$2"; fi || true
}
if [ -z "$RAIZ" ] && [ "$(id -u)" -ne 0 ] && [ ! -t 0 ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && command -v pkexec >/dev/null 2>&1; then
  if saida=$(pkexec sh "$AQUI/instalar.sh" "$@" 2>&1); then mostrar msgbox "$(printf '%s\n' "$saida" | tail -n 1)"; exit 0; fi
  mostrar error "$(printf '%s\n' "${saida:-A instalação foi cancelada.}" | tail -n 3)"; exit 1
fi
if [ -z "$RAIZ" ] && [ "$(id -u)" -ne 0 ]; then
  avisar 'A instalação para todo o sistema precisa da senha de administrador.'
  if command -v sudo >/dev/null 2>&1; then exec sudo sh "$AQUI/instalar.sh" "$@"; fi
  if command -v pkexec >/dev/null 2>&1; then exec pkexec sh "$AQUI/instalar.sh" "$@"; fi
  parar 'não encontrei sudo nem pkexec. Entre como administrador e rode de novo.'
fi

atualizar_menus() {
  [ -z "$RAIZ" ] || return 0
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database -q /usr/share/applications || true
  command -v update-mime-database >/dev/null 2>&1 && update-mime-database /usr/share/mime >/dev/null 2>&1 || true
  command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true
}

if [ "${1:-}" = '--remover' ]; then
  [ -f "$DESTINO/gcp-design-studio" ] || parar 'o aplicativo não foi instalado por este pacote.'
  rm -rf "${DESTINO:?}"
  rm -f "${ATALHO:?}" "${MENU:?}" "${TIPO:?}"
  for t in $TAMANHOS; do rm -f "${ICONES:?}/${t:?}x${t:?}/apps/gcp-design-studio.png"; done
  atualizar_menus
  avisar 'GCP Design Studio removido. Suas apresentações continuam guardadas.'
  exit 0
fi

[ -x "$AQUI/gcp-design-studio" ] || parar 'extraia o pacote inteiro antes de instalar.'
[ "$AQUI" != "$DESTINO" ] || parar 'baixe o pacote da versão nova e rode o instalar.sh que vem nele.'
if [ -z "$RAIZ" ]; then
  [ "$(uname -m)" = x86_64 ] || parar 'este pacote é para computadores de 64 bits (x86_64).'
  if [ -d '/usr/lib/gcp-design-studio' ] || [ -d '/opt/GCP Design Studio' ]; then
    parar 'o aplicativo já está instalado por um pacote do sistema. Atualize por ele ou remova-o antes.'
  fi
  # No Arch, BigLinux e Manjaro, traz o que faltar para o aplicativo abrir.
  if command -v pacman >/dev/null 2>&1; then
    pacman -S --needed --noconfirm alsa-lib at-spi2-core gtk3 libcups libdrm mesa nss xdg-utils ||
      avisar 'Aviso: não consegui conferir as dependências. Se o aplicativo não abrir, rode: sudo pacman -Syu gtk3 nss alsa-lib'
  fi
fi

# Copia ao lado e só então troca: uma cópia interrompida não estraga a versão que funciona.
rm -rf "${NOVO:?}" "${ANTIGO:?}"
mkdir -p "$NOVO"
cp -R "$AQUI/." "$NOVO/" || { rm -rf "${NOVO:?}"; parar 'não foi possível copiar os arquivos. Confira o espaço em disco.'; }
if [ -z "$RAIZ" ]; then
  chown -R root:root "$NOVO"
  chmod -R u=rwX,go=rX "$NOVO"
  chmod 4755 "$NOVO/chrome-sandbox"
fi
[ ! -d "$DESTINO" ] || mv "$DESTINO" "$ANTIGO"
if ! mv "$NOVO" "$DESTINO"; then
  [ ! -d "$ANTIGO" ] || mv "$ANTIGO" "$DESTINO"
  parar 'não foi possível concluir a troca. A versão anterior foi mantida.'
fi
rm -rf "${ANTIGO:?}"

mkdir -p "$(dirname "$ATALHO")" "$(dirname "$MENU")" "$(dirname "$TIPO")"
ln -sf /opt/gcp-design-studio/gcp-design-studio "$ATALHO"
for t in $TAMANHOS; do
  mkdir -p "$ICONES/${t}x${t}/apps"
  cp "$DESTINO/icones/${t}x${t}.png" "$ICONES/${t}x${t}/apps/gcp-design-studio.png"
done
cat > "$MENU" <<'FIM'
[Desktop Entry]
Type=Application
Name=GCP Design Studio
GenericName=Apresentações e design
GenericName[en]=Presentations and design
GenericName[es]=Presentaciones y diseño
Comment=Slides, quadro livre, fotos e peças gráficas
Comment[en]=Slides, free canvas, photos and graphic pieces
Comment[es]=Diapositivas, lienzo libre, fotos y piezas gráficas
Exec=/opt/gcp-design-studio/gcp-design-studio %F
Icon=gcp-design-studio
Terminal=false
Categories=Graphics;Office;
MimeType=application/vnd.gcp.design;
StartupWMClass=gcp-design-studio
FIM
cat > "$TIPO" <<'FIM'
<?xml version="1.0" encoding="UTF-8"?>
<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
  <mime-type type="application/vnd.gcp.design">
    <comment>Apresentação do GCP Design Studio</comment>
    <glob pattern="*.gcpdesign"/>
  </mime-type>
</mime-info>
FIM
chmod 644 "$MENU" "$TIPO"
atualizar_menus
avisar 'GCP Design Studio instalado. Abra pelo menu de aplicativos ou digite: gcp-design-studio'
