<p align="center">
  <img src="https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/docs/capturas/icono.png" width="88" alt="Logo de Panel 360">
</p>

<h1 align="center">Panel 360</h1>

<p align="center">
  <b>Tus agentes de código, su costo y tus tableros, a la vista dentro de VS Code.</b>
</p>

![Panel 360 en VS Code: la vista lateral con el uso y las sesiones, y el resumen con agentes, tareas en curso y sistema](https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/docs/capturas/resumen.png)

- **Agentes:** cada sesión y subagente de Claude Code con su estado, y un aviso cuando uno espera tu respuesta. También Codex, Gemini CLI, Copilot CLI, Cursor CLI y OpenCode.
- **Límites:** cuánto queda del bloque de 5 horas y de la semana, y cuándo se reinician.
- **Costo:** estimado por día, mes y modelo, a precio de API. No es la factura de tu plan.
- **Tableros:** Linear, ClickUp y GitHub Projects en kanban o lista, con el detalle de cada tarea.
- **Archivos:** pasa imágenes y archivos a tus agentes, también en remoto.

## Qué hace en tu equipo

Para que no haya sorpresas, esto es todo lo que la extensión hace fuera de su ventana:

| Qué | Cuándo |
|---|---|
| Ejecuta `panel.py`, un script de Python que viene con la extensión, y lee el uso del sistema y las sesiones de tus agentes (`~/.claude`, `~/.codex`, `~/.gemini`, `~/.copilot`, `~/.cursor`, OpenCode) | Siempre, mientras VS Code está abierto. Solo lee y no usa la red |
| Escribe la status line en `~/.claude/settings.json` (con respaldo) e instala `~/.claude/panel360-statusline.py` | Solo si aceptas «Conectar límites». «Quitar» lo deshace |
| Ejecuta `claude update` o `herdr update`, o instala `psutil` en un entorno de Python propio de la extensión | Solo cuando haces clic |
| Crea, reinicia o enfoca sesiones de [herdr](https://github.com/herdrdev/herdr) | Solo cuando haces clic; crear y reiniciar piden confirmación |
| Guarda los archivos que pegas o arrastras en la carpeta de caché de Panel 360 | Cuando usas Adjuntos; se borran solos a los 7 días (ajustable) |
| Muestra notificaciones del sistema (`notify-send`, `osascript`) | Cuando un agente espera tu respuesta, si está activado |

## Empezar

1. **Instala** la extensión donde corre Claude Code (con Remote-SSH, WSL o contenedores, en el lado remoto).
2. **Abre** el ícono de Panel 360 en la barra de actividad. Una guía prepara lo que falte.
3. **Conecta** tus límites y tableros, si los usas.

Funciona en Linux, macOS y Windows, con VS Code 1.90+ y Python 3.9+.

## Capturas

**Tablero:** arrastra una tarjeta para cambiar su estado.

![Tablero de Linear con columnas por estado y el detalle de una tarea abierto a la derecha](https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/docs/capturas/tablero.png)

**Costos:** el historial se guarda en tu equipo.

![Pestaña Costos: hoy, últimos 7 días, mes en curso con proyección, gráfico de costo por día y desglose por mes y modelo](https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/docs/capturas/costos.png)

## Privacidad

**Sin telemetría y sin funciones de IA.** Los datos de tus agentes no salen de tu equipo. Solo hay conexión a internet para lo que actives:

| Si activas… | Se conecta a | Qué modifica |
|---|---|---|
| Linear | `api.linear.app` y las imágenes de tus tareas | El estado de la tarea que muevas |
| ClickUp | `api.clickup.com` y las imágenes de tus tareas | El estado de la tarea que muevas |
| GitHub | `api.github.com` y las imágenes de tus tareas | El estado de la tarjeta que muevas; en «Mis issues y PR», abre o cierra el issue |
| Buscar versiones nuevas | `downloads.claude.ai` y `api.github.com` | Nada |
| Instalar `psutil` o actualizar Claude Code y herdr | Los servidores de cada programa | Solo ese programa, cuando lo pides |

Tus tokens quedan en el almacén seguro de VS Code, y cada uno se envía solo a su propio servicio.

## Más

[Guía completa](https://github.com/patzcode/patzcode-agent-monitor/blob/main/vscode/GUIA.md) con funciones, comandos, atajos y ajustes · [Reportar un problema](https://github.com/patzcode/patzcode-agent-monitor/issues)

## In English

Panel 360 shows your Claude Code sessions and subagents, estimated cost, usage limits, and Linear, ClickUp and GitHub Projects boards inside VS Code. Linux, macOS and Windows; needs Python 3.9+. Agent data stays on your machine, with no telemetry. **The interface is in Spanish.**

What it does on your machine: it runs the bundled Python script `panel.py`, which only reads local agent session files (no network). Only after you confirm, it sets a Claude Code status line in `~/.claude/settings.json` (with a backup, undone by «Quitar»), runs `claude update` or `herdr update`, installs `psutil` in its own Python environment, and creates or restarts herdr sessions. It connects only to the services you enable (Linear, ClickUp, GitHub, optional version checks), sending each token only to its own service.

---

Las capturas usan datos de ejemplo. Proyecto independiente de [PatzCode](https://github.com/patzcode), sin relación con Anthropic, Linear, ClickUp ni GitHub. Licencia MIT.
