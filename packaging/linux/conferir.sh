#!/bin/sh
# Só para o fluxo de publicação: abre o aplicativo instalado, sem tela, e confere se ele continua aberto e criou o banco.
set -eu
DADOS=$(mktemp -d); chown "$1" "$DADOS"
codigo=0
su "$1" -c "GCPDS_TEST=1 GCPDS_DATA='$DADOS' timeout 25 xvfb-run -a gcp-design-studio --no-sandbox --disable-gpu" || codigo=$?
[ "$codigo" -eq 124 ] || { echo "O aplicativo fechou sozinho (código $codigo)." >&2; exit 1; }
[ -n "$(find "$DADOS" -name estudio.db -size +0)" ] || { echo 'O banco não foi criado.' >&2; exit 1; }
echo 'Aplicativo instalado e aberto.'
