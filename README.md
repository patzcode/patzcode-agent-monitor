<p align="center">
  <img src="docs/capturas/icono.png" width="88" alt="Logo de Panel 360">
</p>

<h1 align="center">Panel 360</h1>

<p align="center">
  <b>Tus agentes de código, su costo y tus tableros, a la vista en VS Code y en la terminal.</b><br>
  Para quien trabaja con varias sesiones de Claude Code a la vez.
</p>

<p align="center">
  <a href="vscode/README.md">Extensión de VS Code</a> ·
  <a href="vscode/GUIA.md">Guía completa</a> ·
  <a href="#instalación">Instalación</a> ·
  <a href="#privacidad">Privacidad</a> ·
  <a href="CONTRIBUTING.md">Contribuir</a>
</p>

![Panel 360 en VS Code: la vista lateral con el uso y las sesiones, y el resumen con agentes, tareas en curso y sistema](docs/capturas/resumen.png)

Muestra qué hace cada sesión y cada subagente, cuánto queda del bloque de 5 horas y de la semana, cuánto costaría a
precio de API y cómo está el equipo. Los datos de los agentes se leen de archivos locales, sin hooks ni telemetría.

Son dos piezas con los mismos datos:

| Pieza | Qué es | Dónde |
|---|---|---|
| **Extensión de VS Code** | Vista lateral, panel completo, barra de estado y tableros kanban de Linear, ClickUp y GitHub Projects. | [`vscode/`](vscode/README.md) |
| **`panel`** | El tablero para la terminal: un solo archivo Python que se navega con el teclado. | [`panel.py`](panel.py) |

La extensión no duplica la lógica: lanza `panel.py --serve`, que entrega los datos de la portada como JSON, una
línea por actualización.

## Instalación

### La extensión de VS Code

Una línea baja la última versión publicada y la instala; repítela para actualizar. No pide permisos de administrador.

**Linux y macOS**

```bash
curl -fsSL https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/instalar-extension.sh | sh
```

**Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/instalar-extension.ps1 | iex
```

Con Remote-SSH, WSL o contenedores, ejecútala en la terminal de VS Code conectada al equipo remoto. Después recarga la
ventana (*Developer: Reload Window*).

¿Prefieres verlo antes de ejecutarlo? Son [`instalar-extension.sh`](instalar-extension.sh) e
[`instalar-extension.ps1`](instalar-extension.ps1). También puedes bajar el `.vsix` de
[Releases](https://github.com/patzcode/patzcode-agent-monitor/releases/latest) y usar *Extensions → ⋯ → Install from VSIX…*

### Desde el código, con la terminal `panel`

```bash
git clone https://github.com/patzcode/patzcode-agent-monitor.git ~/patzcode/panel
cd ~/patzcode/panel
./instalar.sh                 # la terminal: crea ~/.local/bin/panel y ~/.local/bin/agentes
./vscode/instalar.sh          # la extensión: la arma e instala en VS Code (y en el servidor de Remote-SSH)
```

`instalar.sh` crea `panel` y `agentes` como enlaces a `panel.py`, así que cualquier cambio en el script queda
activo sin reinstalar. Antes revisa las dependencias:

- `python3` con `psutil` (obligatorio)
- `fastfetch` y `tailscale` (opcionales: sin ellos esas secciones lo dicen y el resto funciona)
- `herdr` (opcional: si está, se muestran sus sesiones)

La extensión se arma sin `vsce` ni dependencias de npm; los detalles están en [`vscode/DESARROLLO.md`](vscode/DESARROLLO.md).

## La terminal: `panel`

### Qué muestra

En una sola pantalla:

- el equipo (lo mismo que fastfetch)
- el uso de Claude Code (límites, tokens y costo)
- el estado del sistema
- la tailnet de Tailscale
- los procesos que más consumen
- las sesiones de Claude Code con sus subagentes

Se actualiza cada 2 segundos y se navega con el teclado, como carpetas.

```
  ● Panel 360  Sun 06 Dec · 20:25:10

  Equipo ──────────────────────     Claude Code ──────────────────────     Tailnet 3/6  t abrir ────────────
    usuario@equipo                    Bloque 5h ◼◼◼◼◼◼◼◼◼◼◼◼  28% ↻3h 24m    ● equipo        100.x.x.1      ←
    os       Ubuntu 26.04.1 LTS       Semana    ◼◼◼◼◼◼◼◼◼◼◼◼  21% ↻6d 16h    ● macbook       100.x.x.2
    host     GEEKOM A9 Max            Tokens    1.3B hoy · 4506 resp         ○ iphone        100.x.x.3      23d
    kernel   7.0.0-44-generic         Costo     $423 hoy · 7d $3,409 ▂█▅▆█   
    uptime   7d 7h                    Agentes   ▶ 2 corriendo · 5 sesiones   Más consumo  p abrir ────────────
    pkgs     2038 dpkg, 17 snap                                              node-MainThread  117.9%  832 MB
    shell    zsh 5.9 · Ptyxis       Sistema ──────────────────────────       ffmpeg            97.1%  3.9 GB
    …                                 CPU       ◼◼◼◼◼◼◼◼◼◼◼◼  38% 81°C
                                      …
  Sesiones de Claude Code (5)  Enter para ver sus agentes ─────────────────────────────────────────────
› ● mi-proyecto                  trabajando · 2m 01s        ▶ 2 corriendo        $412  ~/repos/mi-proyecto
  ○ otra-sesion                  inactiva · 1d 4h           —                   $0.00  ~/repos/otra

  ↑↓ moverse · Enter abrir sesión · t tailnet · p procesos · q salir · se actualiza cada 2 s
```

### Uso

```bash
panel            # abre el tablero (agentes es el mismo comando)
panel --once     # imprime la portada una vez y sale (sirve para scripts o capturas)
panel --uso      # abre directo en la pantalla de uso
panel --session ID / --agent ID   # abre directo en esa sesión o ese agente
panel --serve    # entrega los datos de la portada en JSON, una línea por actualización (lo usa la extensión de VS Code)
```

| Tecla | Qué hace |
|---|---|
| `↑` `↓` / `j` `k` | moverse |
| `Enter` / `→` / `l` | abrir lo seleccionado |
| `←` / `Esc` / `Retroceso` / `h` | volver |
| `t` | abrir la lista de la tailnet |
| `p` | abrir los procesos que más CPU usan |
| `u` | abrir el uso: tokens por día en cuadritos, skills y conectores más usados |
| `Re Pág` `Av Pág` `Espacio`, `Inicio` `Fin` / `g` `G` | saltar |
| `q` | salir |

### Pantallas

```
Inicio ─┬─ Sesión de Claude Code ─┬─ Agente (tarea, modelo, tokens, costo, lo último que hizo)
        │                         └─ Proceso que lanzó (comando completo)
        ├─ Trabajo en segundo plano
        ├─ t  Tailnet ─── Ficha del dispositivo (DNS, IPs, conexión directa o relay, tráfico, clave)
        └─ p  Procesos ── Ficha del proceso (usuario, carpeta, hilos, comando)
```

**Portada.** Se acomoda al ancho de la terminal:

| Ancho | Distribución |
|---|---|
| 116 columnas o más | tres columnas: Equipo · Claude Code + Sistema · Tailnet + Más consumo |
| 76 a 115 | dos columnas, con Tailnet y Más consumo en una segunda franja |
| menos de 76 | una columna |

Debajo, a todo el ancho, van las sesiones, los trabajos en segundo plano y, si herdr está instalado, sus sesiones con los agentes de cada una (`c` copia `herdr session attach`). La portada está pensada para caber sin scroll en unas 30 filas.

**Sesión.** Muestra:

- un resumen: carpeta, desde cuándo está abierta, costo de hoy (de la sesión y de sus agentes), agentes lanzados y recursos
- sus últimas acciones
- sus subagentes: los que están corriendo y los terminados hoy, **agrupados por tarea**; los interrumpidos y los de días anteriores van plegados
- los procesos que lanzó: los 5 que más consumen, y Enter muestra todos

Cada grupo de tarea (el código tipo `MIN-224` en la descripción del agente) tiene una línea con los estados de sus agentes, el tiempo total y el costo. Debajo van sus agentes en el orden en que corrieron, con columnas fijas: tipo, tarea, hora en que terminó, duración y costo. Los agentes sin código quedan en «Sin código de tarea».

**Agente.** Muestra:

- una ficha con estado, horario, duración, costo, tokens, modelo, quién lo lanzó y la copia del repo si trabajó aparte
- **Mismo trabajo:** los otros agentes de la misma tarea, para saltar entre implementación, revisión y verificación
- la instrucción que recibió, sin marcas de markdown
- **Resultado que entregó:** su último mensaje, cuando ya terminó
- sus últimas acciones (herramientas y mensajes)

### De dónde sale cada dato

| Sección | Fuente | Frecuencia |
|---|---|---|
| Equipo | `fastfetch --format json` (shell y terminal se calculan subiendo por los procesos padre) | cada 5 min |
| Tailnet | `tailscale status --json` | cada 5 s |
| Límites 5 h / semana | `~/.cache/claude-status.d/*.json`, escritos por la status line de cada sesión (la extensión puede instalar una portable: «Conectar los límites de Claude Code») | cada 2 s |
| Otros agentes (Codex, Gemini CLI, Copilot CLI, Cursor CLI, OpenCode) | sus registros locales: `~/.codex/sessions`, `~/.gemini/tmp`, `~/.copilot/session-state`, `~/.cursor/chats`, `opencode.db` | cada 20 s |
| Tokens y costo | transcripciones `~/.claude/projects/**/*.jsonl` de los últimos 7 días, leídas de forma incremental | cada 2 s |
| Sesiones y agentes | `~/.claude/sessions/*.json`, `projects/*/<sesión>/subagents/*.meta.json`, `~/.claude/jobs/*/state.json` | cada 2 s |
| Sistema y procesos | `psutil` (`/proc`) | cada 2 s |

fastfetch y Tailscale se consultan en hilos aparte, así el tablero no se traba si alguno tarda.

**Costo.** Es el equivalente a precios de la API en USD, calculado con la tabla `PRICES` de `panel.py`: entrada, salida y lectura de caché. La escritura de caché cuesta 1,25 veces la entrada (5 min) o 2 veces (1 h), y el modo rápido cuesta el doble. Con suscripción no es lo que se cobra: sirve para comparar. **Si cambian los precios, hay que actualizar esa tabla.**

## Privacidad

- **La terminal** solo lee archivos locales (`~/.claude`, `/proc`) y comandos del propio equipo (`fastfetch`,
  `tailscale`, `claude agents`, `herdr`). No envía nada a internet.
- **La extensión** no usa funciones de IA de VS Code: funciona con `chat.disableAIFeatures` activado. Lo único
  que usa internet son los tableros de Linear, ClickUp y GitHub, y solo si conectas su API key personal, que queda en el
  almacén seguro de VS Code. Lo único que escriben es el cambio de estado de una tarea. Si lo activas, también consulta si
  hay versiones nuevas de Claude Code y herdr.

## Estructura

```
.
├── panel.py           el tablero de la terminal (un solo archivo; solo depende de psutil)
├── instalar-extension.sh / .ps1   instalan la extensión con una línea
├── instalar.sh        crea los enlaces en ~/.local/bin y revisa dependencias
├── vscode/            extensión Panel 360 (usa panel --serve) y tableros de Linear, ClickUp y GitHub
│   ├── extension.js   proceso, barra de estado y vista lateral
│   ├── linear.js      API de Linear: tablero, detalle e imágenes
│   ├── clickup.js     API de ClickUp: lo mismo, convertido a la forma del tablero
│   ├── media/         vista lateral, tablero y librerías (marked, DOMPurify)
│   ├── empaquetar.py  arma el .vsix sin herramientas extra
│   └── instalar.sh    empaqueta e instala en local y en el remoto
├── docs/capturas/     capturas del README y el programa que las genera
├── CAMBIOS.md         historial de versiones
├── CONTRIBUTING.md    cómo trabajar en el repo
└── AGENTS.md          guía para agentes de código
```

## Personalizar la terminal

Todo está en `panel.py`:

| Qué | Dónde |
|---|---|
| Colores | `rgb(...)` al inicio; paleta macOS / WhiteSur, la misma de fastfetch |
| Degradé de las etiquetas de Equipo | `KEYCOL` |
| Qué datos de fastfetch se piden | `_fastfetch()`, opción `-s` |
| Nombres de terminal reconocidos | `TERMNAMES` |
| Frecuencia de fastfetch y Tailscale | `start_sources()` |
| Anchos de las columnas | `view_home()` |
| Precios por modelo | `PRICES` |

## Licencia

[MIT](LICENSE). Proyecto independiente de PatzCode, sin relación con Anthropic, Linear, ClickUp ni GitHub; las capturas
usan datos de ejemplo. `vscode/media/vendor/` trae [marked](https://github.com/markedjs/marked) (MIT) y
[DOMPurify](https://github.com/cure53/DOMPurify) (MPL-2.0 o Apache-2.0) con sus licencias.
