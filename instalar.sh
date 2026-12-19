#!/usr/bin/env bash
# Instala `panel` (y su alias `agentes`) como enlaces en ~/.local/bin que apuntan a esta carpeta.
# Así, cualquier cambio a panel.py queda activo de inmediato, sin volver a instalar.
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN="$HOME/.local/bin"
mkdir -p "$BIN"

verde=$'\e[38;2;48;209;88m'; amarillo=$'\e[38;2;255;214;10m'; rojo=$'\e[38;2;255;69;58m'; gris=$'\e[38;2;142;142;147m'; r=$'\e[0m'

echo "Revisando dependencias…"
python3 -c 'import psutil' 2>/dev/null && echo "  ${verde}✓${r} python3 + psutil" \
  || { echo "  ${rojo}✗${r} falta psutil — instala con: sudo apt install python3-psutil"; exit 1; }
command -v fastfetch >/dev/null && echo "  ${verde}✓${r} fastfetch" \
  || echo "  ${amarillo}!${r} sin fastfetch: la columna Equipo quedará vacía (sudo apt install fastfetch)"
command -v tailscale >/dev/null && echo "  ${verde}✓${r} tailscale" \
  || echo "  ${amarillo}!${r} sin tailscale: la sección Tailnet dirá «no instalado»"

chmod 755 "$AQUI/panel.py"
for nombre in panel agentes; do
  destino="$BIN/$nombre"
  if [ -e "$destino" ] && [ ! -L "$destino" ]; then   # un archivo real: se respalda antes de reemplazarlo
    mkdir -p "$AQUI/versiones"
    mv "$destino" "$AQUI/versiones/$nombre-reemplazado-$(date +%Y%m%d-%H%M%S).py"
    echo "  ${gris}respaldé el $nombre anterior en versiones/${r}"
  fi
  ln -sfn "$AQUI/panel.py" "$destino"
  echo "  ${verde}✓${r} $destino → $AQUI/panel.py"
done

case ":$PATH:" in *":$BIN:"*) ;; *) echo "  ${amarillo}!${r} $BIN no está en tu PATH" ;; esac
echo "Listo. Escribe ${verde}panel${r} para abrirlo."
