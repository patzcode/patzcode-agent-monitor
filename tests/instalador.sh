#!/usr/bin/env bash
# El instalador de una línea, con un «code» de mentira que solo anota lo que recibe. Baja la última versión real de GitHub.
set -euo pipefail
cd "$(dirname "$0")/.."
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT; export ANOTA="$t/anota"
bien() { echo "✔ $1"; }; mal() { echo "✖ $1"; exit 1; }

if [[ "${OS:-}" == Windows_NT ]]; then
  ANOTA=$(cygpath -w "$ANOTA"); export ANOTA
  printf '@echo off\r\nif not exist %%2 exit /b 9\r\necho %%* > "%%ANOTA%%"\r\n' > "$t/code.cmd"
  for ps in powershell pwsh; do
    rm -f "$t/anota"; PATH="$t:$PATH" $ps -NoProfile -Command 'Get-Content -Raw instalar-extension.ps1 | iex'
    grep -qE -- '--install-extension .*panel-360-[0-9.]+\.vsix"? --force' "$t/anota" && bien "instala con $ps" || mal "instala con $ps"
  done
  exit
fi

# El doble comprueba que el archivo exista y sea un .vsix (un zip) de verdad
printf '#!/bin/sh\n[ "$(head -c 2 "$2")" = PK ] || exit 9\necho "$@" > "$ANOTA"\n' > "$t/code"; chmod +x "$t/code"; cp "$t/code" "$t/otro"
PATH="$t:$PATH" sh < instalar-extension.sh && grep -qE -- '^--install-extension .*/panel-360-[0-9.]+\.vsix --force$' "$t/anota" && bien "última versión" || mal "última versión"
PATH="$t:$PATH" sh -s -- otro v0.56.3 < instalar-extension.sh && grep -q 'panel-360-0.56.3.vsix' "$t/anota" && bien "otro editor y otra versión" || mal "otro editor y otra versión"
rm "$t/anota"
! PATH="$t:$PATH" sh -s -- code v0.0.1 < instalar-extension.sh 2>/dev/null && [ ! -e "$t/anota" ] && bien "una versión que no existe no instala nada" || mal "versión inexistente"
! PATH="$t:$PATH" sh -s -- no-existe < instalar-extension.sh 2>/dev/null && bien "un editor que no existe se avisa" || mal "editor inexistente"
! PATH="$t:$PATH" sh -s -- code '../../x' < instalar-extension.sh 2>/dev/null && [ ! -e "$t/anota" ] && bien "una versión con forma rara se rechaza" || mal "versión rara"
