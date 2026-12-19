#!/usr/bin/env bash
# Arma el .vsix y lo instala en el VS Code de este PC y en su servidor remoto
# (el que usa el Mac al conectarse por Remote-SSH: ~/.vscode-server).
set -euo pipefail
cd "$(dirname "$0")"
vsix=$(python3 empaquetar.py)
if command -v code >/dev/null; then
  code --install-extension "$vsix" --force 2>&1 | grep -i -E 'installed|error' || true
fi
server=$(ls -td ~/.vscode-server/cli/servers/Stable-*/server/bin/code-server 2>/dev/null | head -1 || true)
if [ -n "$server" ]; then
  "$server" --install-extension "$vsix" --force 2>&1 | grep -i -E 'installed|error' | sed 's/^/remoto: /' || true
else
  echo "remoto: todavía no hay servidor de VS Code; conéctate una vez desde el Mac y vuelve a correr este script"
fi
# Borra las versiones viejas: VS Code las deja en disco y sigue mostrando en la barra de actividades el ícono
# guardado de la primera que vio. Se conservan la nueva y la anterior (la que siguen usando las ventanas hasta recargar).
for base in ~/.vscode/extensions ~/.vscode-server/extensions; do
  [ -d "$base" ] || continue
  find "$base" -maxdepth 1 -type d -name 'patzcode.panel-360-*' -printf '%f\n' | sort -V | head -n -2 |
    while read -r old; do rm -rf -- "${base:?}/$old"; done
done
echo "Recarga cada ventana de VS Code: Ctrl+Shift+P (Cmd+Shift+P en el Mac) → Developer: Reload Window"
