#!/usr/bin/env bash
# Valida y arma la extensión con vsce (la herramienta oficial). El .vsix se sube a mano al Visual Studio Marketplace;
# con --openvsx se publica además en Open VSX (variable OVSX_PAT). Ver DESARROLLO.md.
set -euo pipefail
cd "$(dirname "$0")"

python3 empaquetar.py >/dev/null  # copia ../panel.py a server/
v=$(python3 -c 'import json; print(json.load(open("package.json"))["version"])')
vsix="panel-360-$v.vsix"
npx -y @vscode/vsce@4.1.1 package --out "$vsix"
echo "Armado: $vsix"

if [[ "${1:-}" == "--openvsx" ]]; then
  : "${OVSX_PAT:?Falta OVSX_PAT (ver DESARROLLO.md)}"
  npx -y ovsx publish "$vsix" -p "$OVSX_PAT"
fi
