<p align="center">
  <img src="docs/capturas/icono.png" width="88" alt="Logo de Panel 360">
</p>

<h1 align="center">Panel 360</h1>

<p align="center">
  <b>Tus agentes de código, su costo y tus tableros, a la vista en VS Code y en la terminal.</b>
</p>

![Panel 360 en VS Code: la vista lateral con el uso y las sesiones, y el resumen con agentes, tareas en curso y sistema](docs/capturas/resumen.png)

- **Agentes:** qué hace cada sesión de Claude Code y quién espera tu respuesta. También Codex, Gemini, Copilot, Cursor y OpenCode.
- **Límites y costo:** cuánto queda del bloque de 5 horas y de la semana, y cuánto costaría a precio de API.
- **Tableros:** Linear, ClickUp y GitHub Projects en kanban, sin salir del editor.

## Instalación

**Linux y macOS**

```bash
curl -fsSL https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/instalar-extension.sh | sh
```

**Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/instalar-extension.ps1 | iex
```

Repite la línea para actualizar. Con Remote-SSH, WSL o contenedores, ejecútala en la terminal de VS Code del equipo remoto.
Necesitas VS Code 1.90+ y Python 3.9+. Si prefieres hacerlo a mano, baja el `.vsix` de
[Releases](https://github.com/patzcode/patzcode-agent-monitor/releases/latest) y usa *Install from VSIX…*

**¿Solo la terminal?** El comando `panel` muestra sesiones, límites y costo sin VS Code: [cómo instalarlo y usarlo](docs/TERMINAL.md).

## Privacidad

Sin telemetría ni funciones de IA: los datos de tus agentes se leen en tu equipo y no salen de ahí. Solo se conecta a internet
para lo que actives, como los tableros, y tus tokens quedan en el almacén seguro de VS Code.
[Detalle de cada conexión](vscode/README.md#privacidad).

## Más

- [Guía completa](vscode/GUIA.md): cada función, comando y ajuste de la extensión
- [La terminal](docs/TERMINAL.md): teclas, pantallas y de dónde sale cada dato
- [Contribuir](CONTRIBUTING.md): cómo probar un cambio, y el [desarrollo de la extensión](vscode/DESARROLLO.md)
- [Cambios](CAMBIOS.md): historial de versiones
- [Seguridad](SECURITY.md): cómo avisar de un problema en privado

## Licencia

[MIT](LICENSE). Proyecto independiente de PatzCode, sin relación con Anthropic, Linear, ClickUp ni GitHub; las capturas usan datos
de ejemplo. Incluye [marked](https://github.com/markedjs/marked), [DOMPurify](https://github.com/cure53/DOMPurify) y [mermaid](https://github.com/mermaid-js/mermaid), con sus licencias.
