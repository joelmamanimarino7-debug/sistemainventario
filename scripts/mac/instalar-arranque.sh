#!/bin/bash
# Deja el sistema de inventario funcionando solo en una Mac:
#   - compila la versión optimizada (npm run build),
#   - crea un servicio (LaunchAgent) que lo arranca al iniciar sesión y lo vuelve a levantar si se cae.
#
# Uso, en la carpeta del sistema:
#   bash scripts/mac/instalar-arranque.sh              → instala y arranca
#   bash scripts/mac/instalar-arranque.sh --mostrar    → solo muestra la configuración, no instala nada
#   bash scripts/mac/quitar-arranque.sh                → lo quita (no borra datos)
#
# La Mac debe iniciar sesión sola al encender (Ajustes > Usuarios y grupos > Inicio de sesión automático)
# y no dormirse (Ajustes > Batería/Energía > Evitar el reposo automático).
# Registro del servidor: data/registros/servidor.log

set -euo pipefail
ETIQUETA="com.jmsoluciones.inventario"
CARPETA="$(cd "$(dirname "$0")/../.." && pwd)"
NODE="$(command -v node || true)"
PLIST="$HOME/Library/LaunchAgents/$ETIQUETA.plist"
LOG="$CARPETA/data/registros/servidor.log"

if [ -z "$NODE" ]; then
  echo "No se encontró Node.js. Instálalo desde https://nodejs.org (versión LTS) y vuelve a intentar." >&2
  exit 1
fi

# Escapa & < > para el XML (la carpeta puede tener cualquier nombre).
xml() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }

configuracion() {
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$ETIQUETA</string>
  <key>ProgramArguments</key>
  <array>
    <string>$(xml "$NODE")</string>
    <string>scripts/movil.mjs</string>
    <string>produccion</string>
  </array>
  <key>WorkingDirectory</key><string>$(xml "$CARPETA")</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$(xml "$(dirname "$NODE")"):/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>$(xml "$LOG")</string>
  <key>StandardErrorPath</key><string>$(xml "$LOG")</string>
</dict>
</plist>
EOF
}

if [ "${1:-}" = "--mostrar" ]; then
  configuracion
  exit 0
fi

echo "Carpeta del sistema: $CARPETA"
echo "Node.js: $NODE"

# Si ya estaba instalado, se detiene antes de compilar.
launchctl bootout "gui/$(id -u)/$ETIQUETA" 2>/dev/null || true

echo
echo "Compilando la versión optimizada (tarda 1 o 2 minutos)..."
(cd "$CARPETA" && npm run build)

mkdir -p "$CARPETA/data/registros" "$HOME/Library/LaunchAgents"
configuracion > "$PLIST"
plutil -lint "$PLIST" >/dev/null
launchctl bootstrap "gui/$(id -u)" "$PLIST"

echo
echo "Listo. El sistema arranca solo al iniciar sesión en esta Mac."
echo "En unos segundos abre: http://localhost:3000"
echo "Registro del servidor: $LOG"
