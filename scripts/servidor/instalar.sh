#!/bin/bash
# Instala o actualiza el sistema de inventario en un servidor Ubuntu (24.04, ARM o x86) — se ejecuta EN el
# servidor, como root. Lo llama scripts/servidor/subir.sh después de copiar el código a /opt/inventario.
#
#   sudo DOMINIO=129-146-10-20.sslip.io DEMO=1 bash /opt/inventario/scripts/servidor/instalar.sh
#
# DOMINIO: dirección pública (con https automático de Caddy). DEMO=1: modo demo (respaldos ocultos) y carga
# la distribuidora farmacéutica de ejemplo si la base está vacía (usuarios de prueba en data/ACCESOS.txt).
set -euo pipefail
APP=/opt/inventario
DOMINIO=${DOMINIO:?Falta DOMINIO}
DEMO=${DEMO:-0}
export DEBIAN_FRONTEND=noninteractive

echo "== Memoria de intercambio (para compilar sin quedarse sin RAM)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "== Paquetes del sistema"
echo iptables-persistent iptables-persistent/autosave_v4 boolean true | debconf-set-selections
echo iptables-persistent iptables-persistent/autosave_v6 boolean true | debconf-set-selections
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg xz-utils build-essential python3 rsync \
  debian-keyring debian-archive-keyring apt-transport-https iptables-persistent >/dev/null

echo "== Node.js 22 (oficial, verificando la suma de control)"
if ! command -v node >/dev/null || ! node -v | grep -q '^v22\.'; then
  case "$(uname -m)" in aarch64) ARQ=linux-arm64 ;; x86_64) ARQ=linux-x64 ;; *) echo "Arquitectura no soportada"; exit 1 ;; esac
  BASE=https://nodejs.org/dist/latest-v22.x
  TMP=$(mktemp -d)
  curl -fsSL "$BASE/SHASUMS256.txt" -o "$TMP/SHASUMS256.txt"
  ARCHIVO=$(awk -v a="$ARQ.tar.xz" '$2 ~ a"$" {print $2}' "$TMP/SHASUMS256.txt")
  curl -fsSL "$BASE/$ARCHIVO" -o "$TMP/$ARCHIVO"
  (cd "$TMP" && grep " $ARCHIVO\$" SHASUMS256.txt | sha256sum -c -)
  tar -xJf "$TMP/$ARCHIVO" -C /usr/local --strip-components=1
  rm -rf "$TMP"
fi
node -v

echo "== Caddy (https automático)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -qq && apt-get install -y -qq caddy >/dev/null
fi

echo "== Usuario del sistema y permisos"
id inventario >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin inventario
mkdir -p "$APP/data"
chown -R inventario:inventario "$APP"

echo "== Configuración del servicio"
cat > /etc/inventario.env <<EOT
NODE_ENV=production
PORT=3000
INVENTARIO_DB=$APP/data/inventario.db
DOMINIO_REMOTO=$DOMINIO
EN_SERVIDOR=1
MODO_DEMO=$DEMO
EOT

echo "== Dependencias y compilación (tarda unos minutos)"
cd "$APP"
sudo -u inventario env $(grep -v '^#' /etc/inventario.env | xargs) npm ci --no-audit --no-fund --loglevel=error
sudo -u inventario env $(grep -v '^#' /etc/inventario.env | xargs) npm run build

if [ "$DEMO" = "1" ]; then
  echo "== Datos de ejemplo (distribuidora farmacéutica, solo si la base está vacía)"
  sudo -u inventario env INVENTARIO_DB="$APP/data/inventario.db" node scripts/seed.mjs
fi

cat > /etc/systemd/system/inventario.service <<EOT
[Unit]
Description=Sistema de inventario
After=network-online.target
Wants=network-online.target

[Service]
User=inventario
WorkingDirectory=$APP
EnvironmentFile=/etc/inventario.env
ExecStart=/usr/local/bin/node $APP/node_modules/next/dist/bin/next start -p 3000 -H 127.0.0.1
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOT
systemctl daemon-reload
systemctl enable inventario >/dev/null 2>&1
systemctl restart inventario

echo "== Puertos 80 y 443 (el firewall interno de Oracle los bloquea)"
for p in 80 443; do
  iptables -C INPUT -p tcp --dport $p -m state --state NEW -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport $p -m state --state NEW -j ACCEPT
done
netfilter-persistent save >/dev/null

echo "== Caddy: https://$DOMINIO → sistema"
cat > /etc/caddy/Caddyfile <<EOT
$DOMINIO {
	encode gzip
	reverse_proxy 127.0.0.1:3000
}
EOT
systemctl reload caddy || systemctl restart caddy

sleep 3
curl -fsS -o /dev/null -w "Sistema local: %{http_code}\n" http://127.0.0.1:3000/login || true
echo
echo "Listo: https://$DOMINIO"
[ "$DEMO" = "1" ] && [ -f "$APP/data/ACCESOS.txt" ] && echo "Usuarios de prueba: $APP/data/ACCESOS.txt (en el servidor)"
