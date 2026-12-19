# Instala (o actualiza) la extensión Panel 360 en VS Code, en Windows.
#
#   irm https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/instalar-extension.ps1 | iex
#
# Baja el .vsix de la última versión publicada en GitHub y se lo pasa al editor. No pide permisos de administrador ni
# cambia nada más.
& {
  $ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
  $repo = 'patzcode/patzcode-agent-monitor'
  $editor = 'code', 'code-insiders', 'codium', 'cursor' | ForEach-Object { Get-Command $_ -ErrorAction SilentlyContinue } | Select-Object -First 1 -ExpandProperty Source
  if (-not $editor) {
    $editor = "$env:LOCALAPPDATA\Programs\Microsoft VS Code\bin\code.cmd", "$env:ProgramFiles\Microsoft VS Code\bin\code.cmd" | Where-Object { Test-Path $_ } | Select-Object -First 1
  }
  if (-not $editor) { throw 'Panel 360: no encuentro VS Code. Instala VS Code y vuelve a intentarlo.' }
  $version = (Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest").tag_name
  if ($version -notmatch '^v\d+\.\d+\.\d+$') { throw "Panel 360: no reconozco la version '$version'." }
  $vsix = Join-Path ([IO.Path]::GetTempPath()) "panel-360-$($version.Substring(1)).vsix"
  Write-Host "Panel 360 $version -> $editor"
  try {
    Invoke-WebRequest "https://github.com/$repo/releases/download/$version/panel-360-$($version.Substring(1)).vsix" -OutFile $vsix -UseBasicParsing
    & $editor --install-extension $vsix --force
    if ($LASTEXITCODE) { throw 'Panel 360: el editor no pudo instalarla.' }
  } finally { Remove-Item $vsix -ErrorAction SilentlyContinue }
  Write-Host 'Listo. En VS Code: paleta de comandos, "Developer: Reload Window", y abre el icono de Panel 360.'
}
