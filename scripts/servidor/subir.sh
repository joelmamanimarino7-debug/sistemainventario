#!/bin/bash
# Copia el sistema desde esta computadora a un servidor y lo instala (o actualiza) allí.
#   bash scripts/servidor/subir.sh <IP> <archivo .key> [demo]
# Ej.: bash scripts/servidor/subir.sh 129.146.10.20 ~/Downloads/ssh-key-2026-12-19.key demo
# No copia la carpeta data/ (los datos del servidor no se tocan), ni node_modules ni .next (se arman allá).
set -euo pipefail
IP=${1:?Falta la IP del servidor}
LLAVE=${2:?Falta el archivo .key}
DEMO=0; [ "${3:-}" = "demo" ] && DEMO=1
DOMINIO="${IP//./-}.sslip.io"
chmod 600 "$LLAVE"
SSH=(ssh -i "$LLAVE" -o StrictHostKeyChecking=accept-new "ubuntu@$IP")
EXCLUIR=(--exclude node_modules/ --exclude .next/ --exclude data/ --exclude certificados/ --exclude .git/ \
  --exclude video/ --exclude marketing/reel/node_modules/ --exclude marketing/reel/public/ --exclude .env*.local \
  --exclude .npm/ --exclude .cache/)

echo "Copiando el sistema a $IP…"
"${SSH[@]}" "sudo mkdir -p /opt/inventario"
# El rsync del servidor corre con sudo: la carpeta es del usuario «inventario» (instalar.sh la deja así).
rsync -az --delete "${EXCLUIR[@]}" --rsync-path="sudo rsync" -e "ssh -i $LLAVE -o StrictHostKeyChecking=accept-new" ./ "ubuntu@$IP:/opt/inventario/"
echo "Instalando en el servidor…"
"${SSH[@]}" "sudo DOMINIO=$DOMINIO DEMO=$DEMO bash /opt/inventario/scripts/servidor/instalar.sh"
