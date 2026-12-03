#!/bin/bash
# Quita el arranque automático del sistema de inventario en la Mac (no borra datos).
#   bash scripts/mac/quitar-arranque.sh
ETIQUETA="com.jmsoluciones.inventario"
launchctl bootout "gui/$(id -u)/$ETIQUETA" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$ETIQUETA.plist"
echo "Arranque automático quitado. Los datos siguen en la carpeta data."
