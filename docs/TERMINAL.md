# La terminal: `panel`

El tablero de Panel 360 para la terminal: un solo archivo Python, [`panel.py`](../panel.py). Solo lee archivos y comandos de tu equipo; no envía nada a internet.

## Instalación

```bash
git clone https://github.com/patzcode/patzcode-agent-monitor.git ~/patzcode/panel
cd ~/patzcode/panel && ./instalar.sh
```

Crea `panel` y `agentes` en `~/.local/bin` como enlaces a `panel.py`: un cambio en el script queda activo sin reinstalar.
Necesita `python3` con `psutil`. `fastfetch`, `tailscale` y `herdr` son opcionales: sin ellos, el resto funciona.

## Qué muestra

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

## Uso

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

## Pantallas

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

## De dónde sale cada dato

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

## Personalizar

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
