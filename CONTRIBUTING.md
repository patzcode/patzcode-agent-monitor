# Trabajar en patzcode-agent-monitor

Qué es y cómo se instala está en el [README](README.md). Esto es lo otro: cómo correr el código en tu máquina,
cómo probar un cambio y qué convenciones sigue el repo.

## Requisitos

- Python 3.9 o más nuevo, con `psutil` (`sudo apt install python3-psutil`). `panel.py` tiene que seguir andando
  en Linux, macOS y Windows: ver las reglas en `AGENTS.md`.
- Node.js 18 o más nuevo, solo para revisar la sintaxis de la extensión (`node --check`); la extensión no tiene
  dependencias de npm.
- VS Code, para probar la extensión. `fastfetch`, `tailscale` y `herdr` son opcionales.

## Las maneras de correr esto

| Qué | Comando |
|---|---|
| El tablero, interactivo | `python3 panel.py` (o `panel` si corriste `./instalar.sh`) |
| La portada una vez, sin colores de navegación | `python3 panel.py --once` |
| Los datos de la portada como JSON | `python3 panel.py --serve < /dev/null \| head -1` |
| Abrir directo en una pantalla | `python3 panel.py --uso`, `--procesos`, `--session ID`, `--agent ID` |
| Armar el `.vsix` | `python3 vscode/empaquetar.py` |
| Armar e instalar la extensión (local y Remote-SSH) | `./vscode/instalar.sh` |

Después de instalar la extensión, recarga la ventana: *Developer: Reload Window*.

`panel` funciona aunque no haya Claude Code instalado: las secciones sin datos lo dicen. Así corre en el CI.

## Probar un cambio

Lo mismo que corre el CI en Linux, macOS y Windows:

```bash
python3 -W ignore -m unittest discover -s tests   # costos, tokens, límites, otros agentes, status line
node --test tests/*.test.js                       # tableros, destino de los tokens, reinicio de sesiones
python3 tests/inyeccion.py                        # mete HTML en cada dato de las pantallas (necesita Chromium)
HOME=$(mktemp -d) python3 panel.py --once > /dev/null   # arranca sin datos
for f in vscode/*.js vscode/media/*.js; do node --check "$f"; done
bash tests/instalador.sh                          # el instalador de una línea (baja la última versión de GitHub)
./vscode/publicar.sh                              # valida y arma el .vsix
shellcheck -S warning instalar.sh vscode/*.sh
```

- Las pruebas no usan internet ni tus datos: todo es inventado y va en carpetas temporales.
- `tests/inyeccion.py` usa las páginas de `docs/capturas/generar.py`. Si agregas una pantalla, súmala a `paginas()`. Chromium se
  instala con `npx playwright install chromium-headless-shell`, o se indica en la variable `CHROMIUM`.
- `tests/cargar.js` carga un archivo de la extensión sin VS Code y deja a la vista sus funciones internas.
- Arrastrar tarjetas, copiar imágenes y los diálogos se revisan a mano en VS Code.
- Las consultas a Linear se validan contra su esquema público (la introspección de `https://api.linear.app/graphql` no pide API key).

## Convenciones

- **Idioma:** la interfaz, la documentación y los comentarios van en español; `AGENTS.md` va en inglés.
- **Un archivo para la terminal.** `panel.py` no depende de nada más que `psutil`: nada de paquetes extra.
- **Sin IA y sin internet** en la terminal y en la vista lateral. Las excepciones son los tableros de Linear,
  ClickUp y GitHub, con el token del usuario guardado en SecretStorage, y la búsqueda de versiones nuevas si se activa.
- **Mismo dato, tres lugares.** Si cambias lo que muestra la portada, actualiza también `snapshot()` en
  `panel.py`, `vscode/media/view.js` y `vscode/media/dash.js`.
- **Cada ciclo arma datos nuevos sin referencias circulares** (por ejemplo, agente ↔ sesión): Python tarda en
  liberarlas y la memoria crece.
- **Versiones:** cada cambio visible sube la versión de la extensión en `vscode/package.json` y agrega una
  entrada al principio de [`CAMBIOS.md`](CAMBIOS.md) (qué cambió y por qué).
- **Commits:** estilo [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`,
  `chore:`), en español o inglés.
- **Nada personal** en archivos, commits ni capturas: las del README salen de `docs/capturas/generar.py`, con datos inventados.
- `vscode/media/vendor/` son librerías de terceros: se actualizan copiando el archivo de su versión publicada,
  sin editarlas.
