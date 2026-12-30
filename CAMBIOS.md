# Cambios

## 2026-12-29 · extensión 0.61.3 — tareas en la vista lateral, diagramas y secciones ajustables

- **Tareas en la vista lateral** (Linear, ClickUp y GitHub): lo mismo que el tablero, con filtro En curso / Por hacer /
  Todas y agrupación por estado, responsable o proyecto. Clic en una tarea abre su detalle en el tablero.
- **Diagramas mermaid** en el detalle de una tarea: se dibujan en grises tomados del tema (sirven con cualquier color de
  acento), a tamaño real con scroll lateral, clic para verlos en grande y «código» para ver el texto. Modo estricto y
  resultado limpiado con DOMPurify; la librería va dentro de la extensión y solo se carga si hay un diagrama.
- **Altura ajustable** en las secciones con lista de la vista lateral (herdr, Sesiones, En segundo plano, Adjuntos,
  tareas y Más consumo): se arrastra su borde inferior y el resto se recorre con scroll interno; doble clic vuelve a la
  altura completa. Cada sección recuerda su altura y el scroll no salta al refrescar.
- **Renombrar un agente de herdr:** ✎ al pasar el mouse. Se guarda como etiqueta del panel en herdr (`pane rename`), sin
  enviarle nada al agente; vacío vuelve al nombre automático.
- **Pantalla dividida:** con el tablero angosto, la barra de filtros baja en filas, los issues de GitHub muestran solo
  `#número` cuando hay un repo filtrado y el detalle de una tarea ocupa toda la vista.
- **herdr:** el ícono de su pestaña de terminal toma el color de acento del tema.
- **Arreglos:** Adjuntos ya no muestra scroll horizontal al achicarla; la vista lateral ya no guarda su estado en cada
  refresco si nada cambió.

## 2026-12-29 · extensión 0.61.2 — imágenes que cargan con preloader

(La 0.61.1 tiene el mismo contenido pero no llegó a publicarse: GitHub no asignó máquina macOS. Desde ahora macOS
no bloquea una versión; se sigue probando en el CI de cada push a main.)

- **Imágenes en el detalle de una tarea** (Linear, ClickUp y GitHub): mientras cargan muestran un recuadro con un brillo
  suave, el mismo que ahora usan las miniaturas de Adjuntos. Si no se pueden traer, aparece «No se pudo cargar la imagen
  · abrir ↗» en vez de un recuadro gris que no terminaba nunca.

## 2026-12-29 · extensión 0.61.0 — detalle de sesión y pull requests en GitHub

- **Detalle de una sesión** (ⓘ en la fila de la sesión, en la vista lateral y en el panel): una pestaña con el contexto
  exacto, el costo, los tokens de la sesión principal y de los subagentes (entrada, salida, caché), las herramientas por
  tipo y las más usadas, los conectores y los programas que lanzó por terminal. Se actualiza sin redibujar ni perder el scroll.
- **Uso:** nueva lista «Programas por terminal» (qué se hace por shell en vez de con un conector o skill). Las utilidades
  de leer y buscar texto (grep, sed, cat…) van juntas; se ignoran los cuerpos de heredoc, el texto entre comillas y los
  envoltorios como `sudo` o `timeout`.
- **GitHub · Pull requests:** pestaña **⇄ Pull requests** en el tablero con los PR de los repos del Project (o, en «Mis
  issues», los que te involucran). **Abiertos**, agrupados por revisión (cambios pedidos, esperando revisión, aprobados,
  borradores), y **Cerrados** (fusionados o no), con las mismas columnas que la lista de issues: checks, número, chips
  del issue que cierra, revisores y líneas, rama, fecha y autor. Filtros por repositorio y autor. Solo lectura.
- **GitHub · detalle de un PR:** archivos cambiados con su tipo (A/M/D/R) y sus líneas. Las imágenes guardadas en un
  repo privado (`blob/…?raw=true` o rutas relativas, también SVG) se piden por la API con el token; antes salían rotas.
- **GitHub · filtro Repositorio** en tablero y lista, cuando el Project mezcla varios repos (nombre corto, sin el prefijo común).
- **Barra de filtros:** los filtros que no caben bajan alineados bajo el primero; «Vista» queda arriba a la derecha.
- **Copiar enlace** en el encabezado del detalle de cualquier tarea (Linear, ClickUp y GitHub); el botón confirma con «✓ Copiado».

## 2026-12-28 · extensión 0.60.1 — botón «herdr» en la barra de estado

- La lupa de la barra de estado pasa a ser el botón **«herdr»** (icono de terminales y el nombre): una lupa sola se
  confundía con la búsqueda de VS Code. Hace lo mismo: abre «Ir a un agente de herdr…».
- CI: macOS pasa a `macos-15`. GitHub ya no acepta `macos-14` («The configuration 'macos-14-arm64-us-default' is not
  supported»), por eso la publicación de la 0.60.0 se canceló.

## 2026-12-28 · extensión 0.60.0 — buscar en herdr desde la barra de estado

- Configuración: el menú de secciones ya no se mueve al elegir «Barra de estado» (heredaba el `margin-left: auto` de las
  pestañas de arriba y su ancho dependía de la opción en negrita).
- Barra de estado: nueva lupa junto al resumen para buscar una sesión o un agente de herdr (abre «Ir a un agente de herdr…»).
  Solo aparece si herdr está instalado; se oculta en Configuración → Barra de estado → «Buscar en herdr».
- Adjuntos: junto al nombre va la hora del archivo (o el día, si no es de hoy), para distinguir varios `pegado.png`.
- CI: los trabajos de macOS usan `macos-14`; con `macos-latest` se quedaban sin máquina y se cancelaban.

## 2026-12-28 · extensión 0.59.0 — colores del tema

- Panel 360 toma el acento del tema de VS Code (su color de enlaces): barras de 5 h y semana, mapa de calor de Uso, barras de
  Por agente, Skills y Sistema, nombres de agentes y enlaces de herdr. Con un tema turquesa, el panel se ve turquesa.
- Nueva opción **Colores** en Configuración → General: «Del tema» (por defecto) o «Panel 360» (azul acero de siempre).
- Si el acento del tema se lee mal sobre el fondo (menos de 3:1), se usa el azul acero. Se vuelve a mirar al cambiar de tema.

## 2026-12-23 · extensión 0.58.4 — filtro de herdr con «Aplicar»

- Lo que se marca en el filtro queda en borrador y la lista no se mueve hasta pulsar **Aplicar** (o Enter). Cancelar, Esc o
  un clic fuera lo descartan.

## 2026-12-23 · extensión 0.58.3 — filtro de herdr para muchas sesiones

- Las sesiones del filtro pasan de etiquetas a una lista con casillas y el número de agentes de cada una, con scroll,
  «Todas · Ninguna» y un buscador propio cuando hay más de 6.

## 2026-12-23 · extensión 0.58.2 — filtro de herdr como desplegable

- El filtro de herdr se abre como un menú desplegable bajo el embudo, encima de la lista (no la empuja). Se cierra con un clic
  fuera o con Esc.

## 2026-12-23 · extensión 0.58.1 — filtro de herdr a la vista

- herdr: el botón de filtro sale de la barra de búsqueda y queda en el título, al lado de la lupa. Cada uno se abre por su
  cuenta; el embudo se pone azul cuando hay un filtro puesto.

## 2026-12-23 · extensión 0.58.0 — uso de todos los agentes

- Uso: los cuadritos de tokens por día suman Claude Code y los demás agentes (Codex, Gemini CLI, Copilot CLI, OpenCode). Botones para
  ver uno solo, y al pasar el mouse por un día se ve cuánto aportó cada uno.
- Nueva tarjeta **Por agente**: tokens de 7 y 30 días, la parte de cada agente y el costo de 30 días cuando se conoce (Claude Code
  estimado, OpenCode el que informa).
- `panel.py` guarda el uso diario de los otros agentes en `historia.json` (campo `ag`), así no se pierde cuando cada agente borra sus
  registros. La primera lectura mira 400 días atrás para llenarlo; después, 8.
- Costos sigue siendo solo de Claude Code, y ahora lo dice.

## 2026-12-23 · extensión 0.57.0 — transparencia para el Marketplace

- «Conectar límites» ya no guarda tu status line anterior codificada en base64 dentro de `~/.claude/settings.json`: queda en texto plano en
  `~/.claude/panel360-statusline-anterior.txt`, y `statusline.py` la lee de ahí. «Quitar» la devuelve y borra ese archivo. Si la conectaste
  con una versión anterior y tenías otra status line, vuelve a conectar (o usa el respaldo `settings.json.panel360-antes`).
- README de la extensión: nueva sección «Qué hace en tu equipo», al inicio, con todo lo que hace fuera de su ventana (procesos, archivos,
  notificaciones), también en inglés. La descripción del paquete lo menciona. Es lo que pide la regla v del Code of Conduct del Marketplace.

## 2026-12-21 · extensión 0.56.9 — PR y commits del issue, y ↻ que avisa

- GitHub: el detalle de un issue trae **Desarrollo**, con los pull requests que lo cierran (estado y últimos commits), los commits que lo
  mencionan y los pull requests que solo lo citan. En un pull request, sus commits y los issues que cierra. Solo lectura.
- ↻ en los tres tableros: el ícono gira mientras carga, avisa «✓ Actualizado» o el error (también en pestañas angostas) y vuelve a leer la
  tarea abierta. Si esa lectura falla, se conserva lo que estaba a la vista.
- Los pedidos a Linear, ClickUp y GitHub se cortan a los 20 segundos y los fallos de red salen en español (`apifetch.js`).
- Detalle: el punto de estado de las sub-tareas se veía como una raya; ahora es un círculo.

## 2026-12-19 · extensión 0.56.8 — atajo del panel lateral

- `Ctrl+Shift+9` (`Cmd+Shift+9` en Mac) abre el panel lateral o lo oculta si está a la vista, y el atajo se ve en el tooltip de su ícono, como en las demás vistas.
  Va sobre el comando propio de la vista (`workbench.view.extension.panel360`), que es el único que mira ese tooltip.
- Los atajos de la extensión funcionan también desde una terminal con un programa que use el teclado extendido (`commandsToSkipShell`).

## 2026-12-19 · extensión 0.56.7 — la carga sigue la vista elegida

- Tableros: el esqueleto de carga (al abrir y al cambiar de proyecto) tiene la forma de la vista que dejaste: Tablero, Lista o Proyectos.
  Antes siempre mostraba columnas.

## 2026-12-19 · extensión 0.56.6 — copiar el nombre del proyecto

- Tableros: botón de copiar al lado del selector, con el nombre del proyecto, lista, carpeta o espacio abierto (Linear, ClickUp y GitHub).

## 2026-12-19 · extensión 0.56.5 — avisos al instalar y al actualizar

- Al instalarla o reinstalarla, avisa «Panel 360 está listo» con el botón **Abrir** (la primera vez se abre la bienvenida, sin aviso).
- Al actualizarla, cada ventana abierta avisa que sigue con la versión anterior, con el botón **Recargar**. Lo hace `version.js`,
  que mira cada 5 s la carpeta de extensiones; funciona desde esta versión en adelante.
- README del repositorio y de la extensión, más cortos: el detalle de la terminal pasó a `docs/TERMINAL.md` y la compatibilidad a la guía.

## 2026-12-19 · instalador de una línea

- `instalar-extension.sh` (Linux, macOS) e `instalar-extension.ps1` (Windows): bajan el `.vsix` de la última versión de GitHub y lo
  instalan en el editor. `tests/instalador.sh` los prueba en los tres sistemas con un `code` de mentira.

## 2026-12-19 · extensión 0.56.4 — pruebas automáticas

- Tablero: el nombre de un campo propio del Project se insertaba sin escapar en el botón de su filtro (`fButton`). Lo encontró la
  prueba de inyección nueva. El buscador ya no falla si un proyecto llega sin dueño.
- `tests/`: pruebas unitarias de costos, tokens, historial, límites, otros agentes, status line, tableros, destino de cada token,
  cambios de estado y reinicio de sesiones; y `inyeccion.py`, que mete HTML en cada dato de las pantallas y hace clic en todo.
- `release.yml` no crea una versión si alguna prueba falla.

## 2026-12-19 · extensión 0.56.3 — cifras sin encimarse

- Vista lateral: el gráfico de 7 días va a la derecha de la cifra, no sobre el total; si la tarjeta es muy angosta, se oculta.
- Los cuadritos vacíos usan un gris propio: con temas de borde claro parecían llenos. Las barras de 5 h y semana miden lo mismo.

## 2026-12-19 · extensión 0.56.2 — cero avisos de CodeQL

- `view.js` y `dash.js`: la clase de color de cada estado también pasa por `esc()` (era un falso positivo: sale de una tabla fija).

## 2026-12-19 · extensión 0.56.1 — los números también se escapan

- Avisos de CodeQL: cantidades, tamaños y totales se insertaban sin `esc()` en `view.js`, `dash.js`, `kanban.js` y `adjuntos.js`. Los textos
  ya se escapaban. Probado metiendo HTML en todos los textos, números y claves de cada pantalla.
- Las versiones 0.56.0 a 0.56.3 quedaron solo en GitHub.

## 2026-12-19 · extensión 0.56.0 — lista para publicarse

- `vscode/README.md`: página del Marketplace nueva, corta y con capturas; el detalle pasa a `vscode/GUIA.md` (no va en el paquete).
- `docs/capturas/generar.py`: dibuja las capturas con las páginas reales de `vscode/media` y datos inventados.
- `vscode/CHANGELOG.md`: parte en la primera versión pública; la historia anterior queda solo en este archivo.
- `package.json`: `repository`, `homepage` y `bugs` apuntan a este repo, que pasa a ser público: de aquí salen las imágenes del README.
- macOS: `panel.py` ya no pide la frecuencia de la CPU (no se usaba y en algunos Mac impedía arrancar).
- `settings.js`: el estado del diagnóstico también se escapa.
- GitHub Actions: pruebas en Linux, macOS y Windows, CodeQL, y `release.yml` (versión en GitHub por etiqueta; Marketplace a mano, con
  aprobación y sin tokens). Acciones fijadas por commit, Dependabot, `SECURITY.md` y formulario de problemas.
- `publicar.sh` ya no publica en el Marketplace con token (Microsoft los retira el 27-01-2027): se sube el `.vsix` a mano.

## 2026-12-19 · extensión 0.55.3 — el número de herdr sigue al filtro

- `filter.js`: con búsqueda o filtro, `counter()` cambia el número del título a sesiones activas a la vista / total (`.fcount`).

## 2026-12-19 · extensión 0.55.2 — buscador de herdr en una lupa

- `media/filter.js`: `button(d)` dibuja la lupa del título (`data-act="herdrFind"`, azul con filtro) y `toggle()` muestra u
  oculta la línea, que arranca cerrada. Las sesiones pasan de casillas en grilla a etiquetas. Si el filtro vacía la lista, se abre.

## 2026-12-19 · extensión 0.55.1 — el buscador y el filtro, solo en herdr

- `media/filter.js`: `herdrFilter({...})`; la barra va dentro de la sección de herdr (`view.js`) y de su tarjeta (`dash.js`).
  `hold()` la saca antes de cada `innerHTML` y `apply()` la repone con foco y cursor; con una tilde a medias no se redibuja.
- Se quitan la barra general, el filtro de secciones y tarjetas y el mensaje `sections`.

## 2026-12-19 · extensión 0.55.0 — buscador y filtro en los dos paneles

- `media/filter.js` + `filter.css` (nuevos): `panelFilter({...})`, usado por `view.js` y `dash.js`. La barra queda fuera de lo
  que se redibuja; `apply()` corre tras cada `innerHTML` y oculta filas por `data-st` (estado) y `data-h` (sesión de herdr).
- `dash.js`: encabezado (`#hd`) y `main` se redibujan por separado, con la barra entre los dos.
- Filtro guardado en `state.flt` / `ui.flt` (`st`, `hh`). Secciones de la vista: mensaje `sections` → `sidebar.hidden`.

## 2026-12-19 · extensión 0.54.0 — agentes de herdr en la paleta

- `agentpick.js` (nuevo): comando `panel360.herdrGo`, lista con buscador de los agentes por sesión activa; elegir uno llama a
  `attachHerdr(name, pane)`, igual que el clic en la vista. El estado repite la regla de `stOf` en `view.js`.
- `herdrFocus`: acepta paneles con letras (`wK:p1`); antes abría la sesión sin enfocar el panel.

## 2026-12-19 · extensión 0.53.1 — tablita de sesiones, versión y modelo

- `view.js`: `table(rows)` (etiqueta · valor · detalle o acción) reemplaza la fila «Sesiones», la línea de versión · modelo ·
  caché y el aviso ⚠. Los demás agentes usan la misma para sus sesiones. `skTable()` en el esqueleto. `view.css`: `.tb`/`.tr`.

## 2026-12-18 · extensión 0.53.0 — un solo logo y métricas en franja

- `icon.svg` (máscara: tonos con `fill-opacity`), `icon-dark/light.svg`, `icon-color.svg`, `icon.png` y `LOGO`: la misma
  cuadrícula 3×3, rampa azul acero sobre carbón. Se retira el ícono del pulso.
- `dash.js`: `kpi(label, value, sub, cls, aux)` con `aux` = sparkline o `kblk()`; `.kpis` es una franja (gap de 1 px sobre
  `--line`), sin `border-top` de color; el detalle va en una línea con tooltip. `view.css`: `.kp` igual, con `border-left`.

## 2026-12-18 · extensión 0.52.2 — la paleta en límites, costos y resumen

- `level()` devuelve `norm` (antes `ok`) bajo el umbral: relleno `--brand`, texto neutro. Montos con `.amt` en vez de
  `.orange`; sparkline, barras de costos y borde de los KPI en `--brand`. `.orange` queda para la etiqueta ×N.

## 2026-12-18 · extensión 0.52.1 — paleta carbón + azul acero

- `--brand` #4e9bcd (claro: #2b76a8), `--brand-t` #e3e6e8 (claro: #1b1f23) y rampa `--u1`…`--u4` para `.h1`…`.h4`, con
  versión para temas claros. Skills y conectores usan `--brand`; `--ac` de la Bienvenida también. Logo sin cambios (rojo).

## 2026-12-18 · extensión 0.52.0 — colores de la marca PatzCode

- `--brand` #d62822 (rellenos) y `--brand-t` (texto: #f0655f en temas oscuros, #b8201b en claros) en `view.css` y `dash.css`;
  sin `--purple` ni un color por sección. Rampa de la cuadrícula y del logo, la del banner: #44282a, #6f2422, #a8231f,
  #d62822 sobre #1b1f23 (`icon-color.svg`, `icon.png`, `LOGO`). Los ✓ de la Bienvenida usan `--ok`.

## 2026-12-18 · extensión 0.51.5 — límites en cuadritos

- `view.js`: `blocks()` (10 `<i>` en `.blk`, `half` para el parcial) reemplaza `bar()` en 5 h / Semana / Mes de los
  agentes. Sistema conserva las barras continuas.

## 2026-12-18 · extensión 0.51.4 — esqueleto al cambiar de proyecto

- `kanban.js`: `switchTo(id, nombre)` (desde el buscador y desde la vista de proyectos) pone `switching` y dibuja
  `skeleton(nombre)`; `render()` no dibuja mientras tanto; `data` o `error` lo terminan; tope de 20 s.

## 2026-12-18 · extensión 0.51.3 — carga de tableros sin bloquear

- `kanban.css`: fuera `.loading .board/.main { opacity: .6 }`. `kanban.js`: `loading` agrega `.upd` (spinner +
  «Actualizando…») en `.meta`; sin datos, `skeleton()` (también al arrancar si el HTML trae «Cargando…»).

## 2026-12-18 · extensión 0.51.2 — franja de entorno compacta

- `envbar()`: grupos con `obIco()` (los íconos de la Bienvenida) y separadores finos; elementos `.eit` sin borde con
  punto de estado (lleno: trabajando o conectado; hueco: inactivo) y tooltips con el detalle; «↑ versión» si hay una nueva.

## 2026-12-18 · extensión 0.51.1 — aviso de copiar/descargar visible sobre el visor

- `kanban.js`: `toast()` (`#ktoast`, fijo abajo al centro, z-index 10000) para copiar y descargar; `note()` escribía en
  `.meta`, que el visor (`.viewer`, z-index 50) tapa.

## 2026-12-18 · extensión 0.51.0 — franja de entorno en el resumen

- `dash.js`: `header()` sin `.who` ni botones de tableros; `envbar(d)` antes de los KPI: Equipo (host de `who`, `os` sin
  el nombre en clave; tooltip con usuario, hardware, kernel y CPU), Agentes (Claude + `d.agents`), Multiplexor (herdr) y
  Tableros conectados (`data-act` abre cada uno). Sin tableros: «conectar…» a Configuración.

## 2026-12-18 · extensión 0.50.0 — copiar y descargar imágenes y adjuntos

- `kanban.js`: `.imgw` envuelve cada imagen del Markdown y `.fth` de cada adjunto lleva `.iacts` (⧉ `data-icopy`, ⤓
  `data-idown`). Copiar: `ClipboardItem` PNG (otras se pasan por canvas). Descargar imagen: desde `imgCache` (data URL)
  con `<a download>`; otro adjunto: mensaje `download` → `filefetch.js` (https, ≤ 25 MB) en linear/clickup/github con las
  mismas cabeceras que sus imágenes (Linear: clave solo a `*.linear.app`). Visor: «copiar» y «descargar».

## 2026-12-18 · extensión 0.49.1 — responsable junto a las etiquetas

- `kanban.js`: el pie de la tarjeta separa `.fl` (etiquetas y fecha, con salto de línea) de `.fw` (avatar); `.foot` sin
  salto y alineado abajo: el avatar no baja solo a otra línea cuando las etiquetas llenan el ancho.

## 2026-12-18 · extensión 0.49.0 — Bienvenida como asistente

- `settings.js`: `onboardView()` reescrita por pasos (`ui.ob`, `OB_STEPS`), íconos SVG de línea propios (`OB_ICON`,
  `stroke=currentColor`), `data-ob` = next/prev/n en `dash.js`. Acento `--ac` = verde del logo solo en íconos, pasos y
  marcas; clases `st-ok/st-off/st-warn` para no heredar el `.ok` global (texto verde).

## 2026-12-18 · extensión 0.48.1 — pestañas a la derecha

- `dash.css`: `.brand` flexible (base 340 px) en vez de 360 px fijos; `nav` y `.actions` con `margin-left: auto`, sin crecer.
  Bajo 980 px el título ocupa su línea.

## 2026-12-18 · extensión 0.48.0 — tarjetas redimensionables en el resumen

- `.tiles`: 6 columnas (`--cols`: 4 bajo 1100 px, 1 bajo 700 px), filas de 48 px; cada tarjeta `--w`/`--h` con
  `span min(var(--w), var(--cols))`. `CARD_DEF` pasa a [columnas, filas]; `ui.cards.size` reemplaza `wide`.
  Esquina `.rsz` con pointer events (captura, redondeo a columna/fila, sin redibujar a mitad); doble clic restablece.

## 2026-12-18 · extensión 0.47.1 — logo y encabezado fijo de la tabla

- `dash.js`: `LOGO` = `icon-color.svg` en línea (el CSP no permite `img`). `dash.css`: sin `padding-top` en `.cbody` con
  tabla (las filas se veían sobre el `thead` pegado) y fondo opaco del `th` (`--card` es semitransparente).

## 2026-12-18 · extensión 0.47.0 — Bienvenida y tarjetas movibles en el resumen

- Bienvenida: pestaña `inicio` del panel completo (`onboardView()` en `settings.js`, reutiliza `row/seg/tog/chips/action`
  y `cfgState.diag`). `activate()` la abre si no está `panel360.onboarded`; quien ya tenía `panel360.ui.view` o
  `panel360.ui.dash` queda marcado sin verla. «Listo» envía `onboarded`. Comando `panel360.welcome`.
- Resumen: `card()` lleva `data-card` y el encabezado es arrastrable; la grilla ya no usa áreas fijas sino 3 columnas,
  filas de 320 px y `grid-auto-flow: dense`; `ui.cards = {order, wide, hidden}` (con `CARD_DEF`/`CARD_ORDER` por defecto),
  guardado con el estado de la vista. No se redibuja a mitad de un arrastre.
- Solo lo conectado: Linear (tarjeta y botón del encabezado), Tailnet con dispositivos, GitHub (`gh`) y Otros agentes (`ag`).

## 2026-12-18 · extensión 0.46.2 — esqueleto de carga con la forma nueva

- `view.js`: `skTiles()` y `skRow()`; `renderLoading()` dibuja 5 h, Semana, tarjetas, Sesiones y pie en vez de `sk(6)`, y el
  paquete rápido (`d.partial`) muestra `skTiles()` donde irán las tarjetas.

## 2026-12-18 · extensión 0.46.1 — tarjetas en vez de tabla

- La tabla Hoy / 7 días más Modelos, Caché, Sesiones y Subagentes sumaban 12 filas del mismo peso. Ahora: barras, `.kp`
  (tarjetas `.kpi`: etiqueta, cifra de hoy, «7 d …» con sparkline), una fila Sesiones con subagentes y shell, y `.ag-w`
  con versión · modelos (≥ 5 %) · caché. Se quitó `.tb`.

## 2026-12-18 · extensión 0.46.0 — tablita Hoy / 7 días en «Agentes»

- `panel.py`: `_days_n` (respuestas y salida por día) y en `claude`: `tokens_7d`, `responses_7d`, `out_7d`, `cache_pct`
  (caché leída / entrada total de hoy) y `models_today` ([modelo, costo]); en cada agente, `week` (tokens, salida y respuestas de 7 días).
- `view.js`: `.tb` (grid de 4 columnas: etiqueta, hoy, 7 días, sparkline) con Costo/Tokens/Respuestas/Salida; filas
  Modelos (≥ 1 %, «Opus 5.5»), Caché, Sesiones y Subagentes (solo si hay); versión y atrasadas al pie (`.ag-w`).

## 2026-12-18 · extensión 0.45.1 — «Agentes» menos apretada

- La cabecera quedaba demasiado compacta: la insignia ● n/m ▶ k vuelve a ser la fila «Sesiones» (también por agente
  cuando tiene sesiones), palabras completas en «Hoy», `.ag .kv` y cabecera a 22 px y 8 px entre agentes.

## 2026-12-18 · extensión 0.45.0 — sección «Agentes»: Claude más ordenado y 5 agentes más

- `view.js`: cada agente es un bloque `.ag` con cabecera (nombre, versión, ● trabajando/total ▶ subagentes, costo de hoy)
  y filas 5 h / Semana / Hoy; lo secundario va en `title`. «Versión» y «Atrasadas» dejaron de ser filas: la versión de
  Claude va en la cabecera y un aviso «⚠ N sesiones en versión anterior · reiniciar…» solo cuando hay; la de herdr, al pie
  de su sección. Con solo Claude, la sección sigue llamándose «Claude Code».
- `panel.py`: `other_agents()` (cada 20 s, cada archivo se relee solo si cambió) lee Codex (`~/.codex/sessions`, tokens
  de `token_count.last_token_usage` sin repetir totales y `rate_limits` primary/secondary → 5 h / semana), Gemini CLI
  (`~/.gemini/tmp/*/chats`, última copia de cada mensaje y `$rewindTo`), Copilot CLI (`~/.copilot/session-state/*/events.jsonl`,
  `session.shutdown` y premium requests), Cursor CLI (solo `store.db` recientes) y OpenCode (`opencode.db` en solo
  lectura, tablas v2 o v1.2). Un agente aparece si dejó registros, si herdr lo ve o si `--version` responde (en segundo
  plano). Formatos tomados del código fuente de cada uno; probados con archivos de muestra, no con instalaciones reales.

## 2026-12-18 · extensión 0.44.0 — conectar los límites de Claude Code (Windows)

- En Windows la vista no mostraba bloque de 5 h, semana ni contexto: esos datos solo llegan por la status line, y aquí
  los guarda `~/.claude/statusline-cache.sh` (bash), que allá no existe. Nuevo `vscode/statusline.py` (stdlib, UTF-8,
  sin red) y `vscode/limits.js`: tras un modal, lo copian a `~/.claude/panel360-statusline.py` y lo ponen como status
  line envolviendo la anterior (`--then <base64>`, que se ejecuta con Git Bash o PowerShell en Windows y bash en
  Unix). Respaldo en `settings.json.panel360-antes`; «Quitar» devuelve la anterior. Rutas con `/` porque Claude Code
  usa Git Bash en Windows.
- Enlace «conectar» junto a «sin datos», botón en Configuración y fila en el diagnóstico.

## 2026-12-18 · extensión 0.43.3 — herdr fuera del PATH (Windows)

- En Windows el instalador de herdr pone en el PATH del usuario una carpeta con la versión; un VS Code abierto antes
  de instalar o actualizar no la ve y el panel decía «herdr no instalado». Ahora panel.py y la extensión buscan
  también en las carpetas del instalador (y en ~/.local/bin, ~/.herdr/bin y Homebrew en macOS/Linux).

## 2026-12-18 · extensión 0.43.2 — GitHub: tipo, riesgo, campos y milestones

- El Project de prueba no tiene etiquetas: la prioridad, el riesgo y las fechas vienen de los «issue fields» de la
  organización, y el tipo del `issueType`. Ahora se leen (también Size, Frente y otros campos del Project) y se ven en
  tarjetas, lista y detalle, con filtros por tipo, riesgo y cada campo de lista.
- Vista «agrupar por milestone» para GitHub (milestones de igual nombre entre repos se juntan, con avance y fecha).
- Identificador corto (sin el prefijo común de los repos) y columna más ancha en la lista: ya no pisa el título.

## 2026-12-17 · extensión 0.43.1 — GitHub aparece en «Abrir tablero» sin conectar

- El botón de tableros solo listaba los conectados: GitHub no aparecía hasta pegar el token. Ahora lista los tres,
  con «conectado» o «sin conectar»; al abrir uno sin conectar, el tablero muestra cómo conectarlo.

## 2026-12-17 · extensión 0.43.0 — tablero de GitHub Projects

- Nuevo `vscode/github.js` (GraphQL de GitHub, Projects v2), con la misma página que Linear y ClickUp (`kanban.js`,
  `data-prov="github"`). Cada Project abierto (tuyo o de tus organizaciones) es un «proyecto»; las columnas son las
  opciones de su campo Status, en su orden, más «Sin estado» si hay ítems sin él. Arrastrar cambia el Status
  (`updateProjectV2ItemFieldValue`, o `clearProjectV2ItemFieldValue` para «Sin estado»).
- «Mis issues y PR»: lo abierto asignado a ti y lo cerrado en 30 días, en Abierto y Cerrado; mover un issue lo cierra o
  lo reabre. Los pull requests no se cierran desde el tablero.
- Detalle: descripción y comentarios en markdown; las imágenes de repos privados se toman del `bodyHTML` (enlaces
  firmados), así que el token nunca sale de api.github.com. Sub-issues y issue principal enlazados.
- Prioridad desde un campo «Priority» del Project, si existe (urgente, alta, media, baja).
- Token personal (classic, `repo`, `read:org`, `project`) en SecretStorage; errores claros para SSO y permisos.
- Vista lateral «GitHub · en curso», botón en el panel completo, Configuración → Tableros y el diagnóstico.

## 2026-12-17 · extensión 0.42.5 — el reinicio reabre agentes en paneles con mayúsculas

- «Reiniciar sesiones de herdr» nombraba a cada agente con el id de su panel. Si ese id lleva mayúsculas (`wE:p1`),
  herdr lo rechazaba (`invalid_agent_name`) y Claude no volvía. Ahora el nombre siempre cumple sus reglas.

## 2026-12-16 · extensión 0.42.4 — los avisos de Ubuntu no se acumulan

- Un agente que espera ya no deja una notificación en Ubuntu si en los últimos 10 minutos usaste una ventana remota de
  VS Code (por ejemplo desde el Mac por SSH): la ventana remota en primer plano deja una marca en
  `~/.cache/panel360/foco-remoto`.
- Cada notificación de Ubuntu reemplaza a la anterior (`notify-send -p/-r`): en la bandeja queda a lo más una.

## 2026-12-14 · extensión 0.42.3 — la lista se adapta con el detalle abierto

- Tableros en modo lista (Linear y ClickUp): las columnas se ajustan al ancho de la lista y no al de la ventana. Con
  el detalle abierto, la lista queda angosta: ahora el título ocupa el espacio (hasta 820 px: una etiqueta y sin
  proyecto; hasta 560 px: sin etiquetas), en vez de cortarse en pocas letras con tres etiquetas apretadas.

## 2026-12-13 · extensión 0.42.2 — herdr: estado corto, en una línea

- El agente que espera a sus subagentes o cuya conversación sigue en segundo plano dice solo «trabajando» (subrayado
  punteado); el detalle va en el tooltip. Cada agente ocupa una sola línea: si no cabe, se acorta su nombre.

## 2026-12-13 · extensión 0.42.1 — herdr: conversación que siguió en segundo plano

- Si la conversación de un panel de herdr se pasó a segundo plano (Claude la copia con «--fork-session» y sigue como
  `claude attach …`), el panel original queda quieto y herdr lo marca «inactiva». Ahora panel.py sabe de qué sesión
  salió cada trabajo en segundo plano (lo lee del proceso) y la sección herdr muestra ese agente como «trabajando en
  segundo plano», con el `claude attach` y lo que está haciendo en el tooltip.

## 2026-12-13 · extensión 0.42.0 — plegar sesiones de herdr

- Barra lateral, sección herdr: cada sesión tiene una flecha › para ocultar o mostrar sus agentes (Alt+clic: todas a la
  vez). Plegada, muestra cuántos agentes tiene y cuántos trabajan («▶ 1/4 agentes»). Se recuerda entre recargas.

## 2026-12-13 · extensión 0.41.0 — pasar de una imagen a otra con ← →

- Tableros (ClickUp y Linear): el visor de imágenes del detalle pasa por todas las imágenes de la tarea (descripción,
  adjuntos y comentarios) con ← → o con las flechas a los lados, y muestra «2 / 5».
- Panel de Adjuntos: clic en una imagen la abre en un visor propio con ← → (en el orden en que se ven, respetando la
  búsqueda y las carpetas plegadas), ajustar / tamaño real, «pestaña ↗» y «descargar ↓». Lo que no es imagen se sigue
  abriendo en una pestaña.

## 2026-12-13 · extensión 0.40.0 — adjuntos en el detalle de ClickUp

- Detalle de una tarea de ClickUp: nueva sección «Adjuntos (N)» en cuadrícula. Las imágenes se ven en miniatura y con
  clic se abren en el visor (ajustar / tamaño real). PDF, Excel y demás se muestran como tarjeta con su tipo, tamaño,
  quién lo subió y cuándo; clic lo abre en el navegador. Los enlaces (Linear) siguen en «Enlaces».
- Las imágenes se reconocen también si ClickUp las sirve como application/octet-stream (por sus primeros bytes). Sin
  token: los adjuntos de ClickUp van con enlace firmado. Tope de 8 MB por imagen; si pesa más, queda como tarjeta.

## 2026-12-13 · extensión 0.39.1 — herdr: agentes que esperan a sus subagentes

- herdr marca «inactiva» a un agente cuyo turno espera a subagentes en segundo plano («Waiting for N background
  agents»), porque su terminal está quieta. Ahora, si la sesión de Claude de ese panel tiene subagentes corriendo, la
  sección herdr lo muestra como «▶ subagente trabajando» y la sesión cuenta como ocupada.

## 2026-12-13 · extensión 0.39.0 — panel central de Adjuntos

- Nuevo panel «Adjuntos» (comando «Panel 360: Abrir adjuntos», o «galería» / «ver todos» en la sección Adjuntos de
  la barra lateral): todos los archivos, agrupados por carpeta, con miniaturas de las imágenes. Buscar por nombre,
  ordenar por recientes o por nombre, plegar carpetas. Clic en una tarjeta la abre en una pestaña; encima de cada una:
  ⧉ copiar ruta, ↓ descargar a este equipo, × borrar.
- Las miniaturas se cargan directo de la carpeta de adjuntos como recursos de la vista (sin base64), también por SSH.
  Se actualiza solo cuando cambia la carpeta.

## 2026-12-13 · extensión 0.38.2 — abrir adjuntos en una pestaña

- Adjuntos: al pasar el mouse por una fila aparece ↗, que abre el archivo en una pestaña de VS Code (las imágenes con
  su visor, con zoom). Se abre como vista previa: el siguiente ↗ reemplaza la pestaña en vez de acumular pestañas.

## 2026-12-13 · extensión 0.38.1 — Adjuntos ve las subcarpetas

- Adjuntos: si un agente deja una carpeta (por ejemplo «KA-06 capturas/»), sus archivos aparecen en la lista con la
  carpeta en tenue delante del nombre (hasta 3 niveles). La lista se actualiza sola también con cambios dentro de las
  subcarpetas. Borrar, descargar y la vista previa funcionan igual; una subcarpeta que queda vacía se quita.
- No sigue enlaces simbólicos y cada ruta se comprueba con su ruta real, para no salir de la carpeta de adjuntos.

## 2026-12-13 · extensión 0.38.0 — barra de avance en los tableros

- Linear y ClickUp: bajo el selector, una barra de avance de lo que se ve: tramo lleno = terminadas, tramo tenue =
  en curso, con «42% · 6/15». Respeta la búsqueda y los filtros puestos; cuenta también las terminadas antiguas que el
  tablero oculta; las canceladas no cuentan. El detalle (por hacer, en curso, por estimación en Linear) va en el
  tooltip, junto al % oficial de Linear para el proyecto si no hay filtros.
- ClickUp: en un espacio, carpeta o lista se piden todas las cerradas (hasta 500), no solo las de 30 días, para que el
  avance sea real. En «mis tareas» sigue el límite de 30 días (lo dice el tooltip).
- Reemplaza el % de Linear que se mostraba antes solo en proyectos.

## 2026-12-13 · extensión 0.37.1 — clic en «N esperando» va al agente

- Barra de estado: con agentes esperando, el clic en «🔔 N esperando…» lleva al agente (pestaña y panel de herdr, o
  su terminal de VS Code). Con varios, una lista para elegir. Sin nadie esperando, abre la vista como antes.
- Comando nuevo «Panel 360: Ir al agente que te espera».

## 2026-12-12 · extensión 0.37.0 — mover el kanban arrastrando

- Tableros (Linear y ClickUp), vista Tablero: arrastrar con el clic izquierdo en el espacio vacío (fuera de tarjetas,
  títulos de columna y botones) mueve el tablero de lado, con cursor de mano. Las tarjetas se siguen arrastrando para
  cambiar de estado. Al soltar tras arrastrar no se dispara un clic.
- Shift + rueda del mouse mueve el tablero de lado. Con el trackpad ya funcionaba deslizando dos dedos.
- Se descartó el clic derecho: choca con el menú contextual de VS Code y en el trackpad es incómodo.
- Probado en Chrome sin ventana: arrastrar el fondo 100 px mueve 100 px; sobre una tarjeta no mueve; Shift + rueda
  mueve 120 px.

## 2026-12-12 · extensión 0.36.1 — la lista de los tableros aprovecha el ancho

- Vista Lista (Linear y ClickUp): el título se lleva el espacio. Las etiquetas tienen un tope (240 px) y se cortan
  con «…» en vez de empujar el título.
- Pestaña angosta (≤ 820 px): se oculta la columna de proyecto/lista y queda una sola etiqueta; anchos fijos para que
  etiquetas y fechas queden alineadas entre filas. Muy angosta (≤ 560 px): sin etiquetas y sin el texto de cuenta y
  hora del encabezado, que se encimaba con Tablero/Lista.
- A 680 px el título pasa de ~155 px a ~290 px visibles.

## 2026-12-12 · extensión 0.36.0 — la barra lateral sigue al tablero

- Linear y ClickUp en la barra lateral (y en el panel completo) muestran lo mismo que su tablero: el proyecto,
  espacio, carpeta o lista elegido y los filtros puestos (Responsable, Prioridad, Etiqueta, Milestone, Proyecto/Lista).
  Antes mostraban siempre «mis tareas» de todo, aunque el tablero estuviera en otro proyecto.
- La nota de la sección dice qué se ve: por ejemplo «Sprint 12 · asignadas a mí» o «SBS · todos · 1 filtro».
- Al cambiar de proyecto o de filtro en el tablero, la barra lateral se actualiza sola; si el tablero acaba de
  cargar ese proyecto, usa esas tareas y no hace otra consulta. Cambiar la vista (lista, agrupar, orden) no la toca.
- Nuevo `boardsum.js`: aplica los filtros guardados igual que `media/kanban.js`.
- Probado con la API de ClickUp simulada: «mis tareas», lista sin filtro y con filtro de responsable, sin
  consultas extra.

## 2026-12-12 · extensión 0.35.2 — sin aviso del agente que ya estás mirando

- «Un agente te está esperando» ya no sale si estás frente a ese agente: la ventana de VS Code en primer plano, su
  terminal activa y, en herdr, ese agente en primer plano (panel.py ahora pasa `focused` de `herdr agent list`).
  Con un Claude en una terminal de VS Code, basta con que esa terminal sea la activa.
- Con varias ventanas de VS Code abiertas, la que está en primer plano tiene prioridad sobre la marca del aviso,
  así una ventana de fondo no avisa de algo que estás viendo en otra.

## 2026-12-12 · extensión 0.35.1

- Adjuntos: sin el aviso «elige dónde guardarlo» al descargar; el diálogo de guardar del sistema ya lo dice.

## 2026-12-12 · extensión 0.35.0 — Adjuntos en las dos direcciones

- Adjuntos: lo que un agente (o cualquiera) deja en la carpeta de adjuntos aparece solo en la lista; antes solo se
  actualizaba al subir algo desde la vista.
- Cada fila tiene ↓ (al pasar el mouse): descarga el archivo al equipo de la ventana (por ejemplo el Mac conectado
  por SSH) con el diálogo de guardar de ese equipo. Viaja en trozos de 1 MB; hasta 200 MB (más grande: el explorador
  de VS Code, clic derecho → Descargar). Los archivos grandes muestran el avance en la fila.

## 2026-12-11 · extensión 0.34.0 — tableros que se actualizan al volver y no consultan sin uso

- Linear y ClickUp: al volver a la pestaña del tablero, o a VS Code desde otra aplicación, si la última carga es
  más vieja que «Actualizar los tableros cada» (1 min por defecto) se actualiza al instante, sin esperar la próxima
  vuelta del reloj. Si es reciente, no se pide nada.
- Consulta inteligente: el reloj solo pide datos con la pestaña a la vista **y** la ventana de VS Code en primer
  plano (antes también con VS Code en segundo plano). La carga de las listas de los espacios de ClickUp, que corre de
  a poco en segundo plano, se pausa con la pestaña oculta y sigue al volver a ella.
- Probado con la API de ClickUp simulada: volver enseguida no pide nada; volver tras 2 min a la pestaña, o tras 4
  min a VS Code, actualiza.

## 2026-12-11 · extensión 0.33.1 — aviso único al subir varios archivos

- Adjuntos: con varios archivos, cada fila mostraba «✓ ruta copiada» y parecía que cada una se había copiado por
  separado (solo habría quedado la última). En realidad se copia una sola vez un texto con todas las rutas. Ahora,
  con varios, aparece un solo aviso bajo el recuadro: «✓ 3 rutas copiadas juntas, listas para pegar en el chat del
  agente». Con un solo archivo se sigue marcando su fila.

## 2026-12-11 · extensión 0.33.0 — subir archivos con el selector

- Adjuntos: el enlace «pegar imagen» pasa a ser un ícono (portapapeles con imagen) y se suma otro (clip) para
  **subir archivos**: abre el selector de archivos nativo del equipo de la ventana (por ejemplo el Finder del Mac,
  aunque la extensión corra en el remoto), permite elegir varios, los sube como siempre y deja sus rutas en el
  portapapeles. Los dos con tooltip, discretos (grises, se resaltan al pasar el mouse).
- El selector vive fuera de la parte de la vista que se redibuja cada pocos segundos, para no perderse mientras el
  diálogo está abierto.

## 2026-12-11 · extensión 0.32.3 — «pegar imagen»

- Probado en el Mac: con un archivo copiado en el Finder, leer el portapapeles con un clic solo entrega su nombre
  como texto (`text/plain`); el archivo solo llega con el gesto de pegar. Es un límite del navegador interno de VS
  Code. El enlace pasa a llamarse «pegar imagen» (sirve para capturas e imágenes copiadas) y el aviso explica que
  los archivos se pegan con clic en el recuadro y ⌘V/Ctrl+V.

## 2026-12-11 · extensión 0.32.2 — diagnóstico de «pegar»

- Adjuntos: cuando «pegar» no encuentra una imagen, el aviso agrega qué tipos de contenido trajo el portapapeles
  (por ejemplo `text/plain, image/png`), y si VS Code no deja leerlo, el error exacto. Sirve para saber por qué no
  pega en un equipo concreto.

## 2026-12-11 · extensión 0.32.1 — aviso de «pegar» más claro

- Adjuntos: el aviso que deja «pegar» cuando no hay una imagen mostraba «cancelar» (que solo corresponde a un envío
  en curso). Ahora es un aviso aparte, sin ese enlace, y dice qué encontró: si lo copiado es texto o un archivo del
  Finder (que solo se entrega con ⌘V/Ctrl+V en el recuadro) o si no hay nada, con el atajo de captura al
  portapapeles de cada sistema (Ctrl+⇧+⌘+4 en el Mac; Win+Shift+S o Impr Pant en Windows y Linux).

## 2026-12-11 · extensión 0.32.0 — comentarios y descripción legibles

- ClickUp: los comentarios se mostraban con `comment_text`, el texto plano en que ClickUp aplana listas, negritas,
  enlaces, menciones y bloques de código. Ahora se arma markdown con el comentario con formato (`comment`, una lista
  de fragmentos al estilo Quill): negrita, cursiva, tachado, código, enlaces, listas con viñetas, numeradas y de
  tareas (☐/☑), citas, títulos, bloques de código, menciones de personas y tareas, emojis, imágenes y adjuntos.
  Si un comentario no trae ese formato se usa el texto plano.
- Respuestas en hilo: los comentarios con respuestas las muestran debajo, con una línea a la izquierda (se piden
  hasta 15 hilos por tarea, por el límite de la API).
- Detalle (Linear y ClickUp): cada comentario con avatar, nombre y hace cuánto (la fecha exacta al pasar el mouse),
  el texto alineado bajo el nombre y más separación entre comentarios. La descripción y los comentarios tienen más
  interlineado y títulos y listas más claros.

## 2026-12-11 · extensión 0.31.1 — «pegar» discreto

- Adjuntos: el botón azul «Pegar» rompía la línea sobria de la vista lateral. Ahora es un enlace «pegar» al final
  del mismo recuadro, que hace lo mismo. Si la barra es angosta, el texto del recuadro se recorta antes que el
  enlace.

## 2026-12-11 · extensión 0.31.0 — botón Pegar en Adjuntos

- Adjuntos tiene un botón **Pegar**: con un clic lee el portapapeles y sube la imagen o captura copiada (sin
  tener que hacer clic en el recuadro y ⌘V). Un archivo copiado en el Finder o el explorador solo lo entrega el
  gesto de pegar, así que en ese caso el botón avisa que hay que hacer clic en el recuadro y pegar con ⌘V/Ctrl+V. Si
  VS Code no deja leer el portapapeles, también lo dice.
- El recuadro dice ahora «clic y ⌘V · o arrastra con Shift»: VS Code intercepta lo que se arrastra desde el Finder
  y solo lo deja caer en una vista si se mantiene Shift al soltar.

## 2026-12-11 · extensión 0.30.5 — sub-tareas visibles con títulos largos

- Vista Lista (Linear y ClickUp): el botón de sub-tareas («☑ n/m» con su flecha) iba dentro del mismo texto que el
  título, así que con un título largo (por ejemplo una épica) el «…» lo cortaba y no había cómo desplegarlas. Ahora
  el título se recorta solo y el botón queda siempre visible a su derecha.

## 2026-12-11 · extensión 0.30.4 — selección de tablero confiable

- Arreglo (Linear y ClickUp): si se elegía otra lista, carpeta o espacio mientras la carga anterior seguía en curso
  (o coincidía con la actualización automática), la respuesta que llegaba última ganaba aunque fuera la vieja: el
  tablero quedaba con la selección anterior y el selector «volvía». Cada carga lleva ahora un número y las
  respuestas de una carga superada se descartan. Reproducido con la API de ClickUp simulada (lista lenta y luego
  una rápida): antes quedaba la lenta, ahora la elegida.
- ClickUp: al elegir una carpeta o lista de un espacio que aún no se había cargado (por ejemplo desde «recientes»),
  no se encontraba: se pedían estados con un identificador inválido y el título quedaba «ClickUp · lista». Ahora se
  pregunta a ClickUp a qué espacio pertenece, se carga ese espacio y el tablero sale con su nombre y sus columnas.

## 2026-12-11 · extensión 0.30.3 — indicadores de carga en los tableros

- Selector de espacio, carpeta o lista (ClickUp, y Linear donde aplique): un pequeño indicador giratorio junto a
  «cargando carpetas y listas…» al desplegar un espacio que aún no se cargó, y en el pie «Cargando las listas de N
  espacios…». Antes era solo texto gris y no se notaba.
- Mientras se carga un tablero o una lista (al cambiar de espacio, carpeta o lista, o al actualizar), una barra fina
  animada arriba y el contenido atenuado, también en la vista Lista (antes solo se atenuaba el Tablero). Sin
  animación si el sistema pide menos movimiento.

## 2026-12-11 · extensión 0.30.2 — sesiones de herdr con el entorno del escritorio

- Arreglo: con VS Code remoto, la extensión corre dentro del servidor de VS Code y las sesiones de herdr que
  reiniciaba o creaba heredaban su entorno: `SSH_CLIENT`/`SSH_CONNECTION`, `ELECTRON_RUN_AS_NODE=1`, variables
  `VSCODE_*`, la carpeta remote-cli de VS Code en el PATH, y sin el agente SSH del escritorio. Efecto visto: agy
  detectaba «SSH session», no usaba el llavero y pedía iniciar sesión; además `git` por SSH desde esos agentes no
  tenía las llaves del escritorio.
- Nuevo `herdrenv.js`: quita esas variables y, en Linux con escritorio, toma de `systemctl --user
  show-environment` el agente SSH, D-Bus, la pantalla y el llavero. Se usa al reiniciar y al crear sesiones.
- Las sesiones reiniciadas antes de esta versión conservan el entorno viejo hasta volver a reiniciarlas.

## 2026-12-11 · extensión 0.30.1 — forzar un reinicio pendiente

- Clic en «Reinicio: esperando …» (barra de estado) ofrece **Reiniciar ya**, **Dejar de esperar** o **Seguir
  esperando**. «Reiniciar ya» dice qué está haciendo cada sesión en ese momento y pide confirmación: corta lo que
  esté en curso, incluida una respuesta a medio escribir. Cada agente vuelve con su conversación y sus opciones.
- Útil para la sesión desde la que se conversa con el agente que hace el cambio: como siempre está trabajando o
  con actividad reciente, nunca quedaba libre.

## 2026-12-11 · extensión 0.30.0 — el reinicio reabre agy

- Reiniciar sesiones de herdr reabre también los agentes de agy (Antigravity CLI), no solo Claude Code. `panel.py`
  entrega de cada agy el id de su conversación (del `presence/<id>.lock` que su proceso mantiene abierto) y las
  opciones con que se abrió; el reinicio lo vuelve a arrancar con `--conversation <id>` y las mismas opciones
  (`--dangerously-skip-permissions`, `--sandbox`, `--agent`, `--effort`, `--mode`, `--model`, `--project`,
  `--settings`, `--add-dir`). No repite un mensaje inicial ni `--continue`.
- Si un agy está trabajando o esperando una respuesta, la sesión espera en cola como con Claude. El aviso final dice
  «N de M agentes de vuelta».
- Probado en una sesión de herdr de prueba: agy volvió con su conversación y con `--dangerously-skip-permissions`.

## 2026-12-11 · extensión 0.29.1 — ícono de Tableros

- El botón «Tableros» de la vista lateral usaba un ícono de ventana y parecía hacer lo mismo que «Panel completo»
  (el velocímetro). Ahora usa la lista con checks, y su tooltip dice «Tableros: Linear y ClickUp».

## 2026-12-11 · extensión 0.29.0 — barra ordenada y vista previa en Adjuntos

- Barra de título de la vista lateral: de seis botones a tres (Tableros, Panel completo, Configuración). «Tableros»
  abre Linear o ClickUp; con los dos conectados pregunta cuál. Lo demás queda en el menú «…», agrupado: Ver uso y
  Ver costos; Linear y ClickUp; Nueva sesión de herdr y Reiniciar sesiones; Buscar versiones nuevas y Reiniciar la
  lectura de datos.
- Adjuntos:
  - al copiarse la ruta (al terminar de subir, si «Copiar la ruta» está activado, o al hacer clic en un archivo) el
    archivo muestra «✓ ruta copiada» por unos segundos, además del aviso de la barra de estado;
  - al pasar el mouse por una imagen (PNG, JPG, GIF o WebP de hasta 8 MB) aparece su vista previa. La imagen se pide
    al pasar el mouse y queda guardada mientras la vista esté abierta.

## 2026-12-11 · extensión 0.28.2 — ajustes vistos en video

- Revisado con un video de la extensión en uso (fotogramas cada 3 s).
- Adjuntos: arrastrar un `.pptx` desde el Finder lo subió (3,6 MB), copió la ruta y se pegó en el chat del agente.
- Arreglo en la migración de la Bandeja a Adjuntos: la extensión corre dos veces en el mismo equipo (la ventana
  remota y la local) y, si se activaban a la vez, una podía borrar la carpeta vieja mientras la otra movía archivos:
  lo recibido antes se perdió. Ahora se mueve la carpeta entera (o archivo por archivo) y solo se borran los
  archivos de prueba y carpetas ya vacías.
- Panel completo:
  - al abrirlo muestra «Abriendo Panel 360…» en vez de la pantalla negra mientras carga;
  - las tarjetas de arriba usan la misma grilla que Costos: 5 en fila, o 3 + 2 en ventanas angostas (antes 4 + 1);
  - en ventanas angostas herdr va primero y, con Sesiones, ocupa todo el ancho (antes Sesiones primero y las dos
    apretadas lado a lado);
  - bajo 1350 px de ancho, «actualizado …» se oculta y su hora queda en el tooltip de ↻, para que el encabezado
    no pase a dos filas por eso.

## 2026-12-11 · extensión 0.28.1 — arreglo

- Al quitar las terminales de la versión de texto quedó una referencia a la variable de esa terminal en el aviso de
  cierre de terminales: daba error al cerrar cualquier terminal e impedía que «Preparar entorno» reiniciara el
  panel al terminar. Se quitó, y se revisaron con eslint (`no-undef`) todos los módulos y vistas.

## 2026-12-11 · extensión 0.28.0 — Adjuntos e ir a la sesión

- La «Bandeja» se llama ahora **Adjuntos** (sección de la vista lateral, Configuración → Adjuntos, ajustes
  `panel360.adjuntos.after` y `panel360.adjuntos.days`). Guarda en `…/panel360/adjuntos`; lo recibido en la carpeta
  anterior se mueve solo y los archivos de prueba del prototipo se borran.
- Clic en una sesión o un subagente (vista lateral y panel completo) lleva a esa sesión: su panel en herdr; si no
  corre en herdr, la terminal de VS Code donde corre (se busca subiendo por los procesos padre hasta el shell de una
  terminal); si tampoco, copia `claude --resume <id>`. «Ir al agente» del aviso de espera hace lo mismo.
- Se quitan las terminales con la versión de texto: el botón Terminal y «procesos →» del panel completo y los
  comandos «Abrir el panel en la terminal» y «Ver procesos que más consumen». El elemento de sistema de la barra de
  estado abre ahora el panel completo. `panel` en la terminal sigue disponible como programa aparte.
- Se quita el prototipo de la bandeja (comando «Probar la bandeja»).

## 2026-12-11 · extensión 0.27.4 — primero lo rápido

- `panel.py --serve` envía primero un paquete rápido (~1,4 s, antes ~6 s) sin leer los registros de Claude Code:
  sistema, procesos, herdr, sesiones (estado, versión, carpeta), límites de 5 h y semana, Tailnet y Equipo. Va
  marcado `partial`. El paquete completo, con costos y tokens, llega al terminar la primera lectura.
- Con el paquete rápido, la vista lateral y el panel completo muestran todo y ponen líneas de carga solo en
  Tokens, Costo, el costo de cada sesión, Uso y las pestañas Costos y Uso; la barra de estado muestra «$…».

## 2026-12-11 · extensión 0.27.3 — carga sin bloquear

- Mientras llega el primer dato, la vista lateral muestra sus secciones en su orden con líneas de carga (sin
  animación si el sistema pide menos movimiento), y la Bandeja funciona desde el primer momento porque no depende
  de esos datos. El panel completo muestra sus tarjetas con líneas de carga. Antes ambos mostraban solo «leyendo
  registros de Claude Code…».
- `panel.py`: la primera lectura de los registros pasa de unos 7 s a unos 4 s (en este equipo: 712 archivos). Las
  líneas sin consumo ni herramientas, que son el 85 % de los bytes (sobre todo resultados de herramientas), ya no se
  decodifican enteras: de ellas solo se usa la hora, que se saca con una búsqueda de texto. Los números son los
  mismos. Lo nota también `panel` en la terminal.

## 2026-12-11 · extensión 0.27.2 — mostrar u ocultar la Bandeja

- Configuración → Bandeja: interruptor «Mostrar en la vista lateral». Es el mismo ajuste que la casilla «Bandeja»
  de General → Secciones de la vista lateral; cambiar uno cambia el otro.

## 2026-12-11 · extensión 0.27.1 — encabezado estable

- Panel completo: las pestañas (Resumen, Costos, Uso, Configuración) iban pegadas al bloque «Panel 360», que cambia
  de ancho con su texto (la versión de herdr, una versión nueva disponible), y se movían. Ese bloque tiene ahora un
  ancho fijo de 360 px; si el texto no cabe se corta con «…» y se lee completo al pasar el mouse. La hora de
  «actualizado» usa cifras de ancho fijo. En ventanas angostas el encabezado se acomoda como antes.

## 2026-12-11 · extensión 0.27.0 — Bandeja en la vista lateral

- Sección «Bandeja» en la vista lateral, sin pestaña aparte. Sirve sobre todo con VS Code remoto (por ejemplo, el
  Mac conectado por SSH al equipo de los agentes): Claude Code y los demás agentes leen el portapapeles y las rutas
  del equipo donde corren, no los del Mac.
  - Haz clic en el recuadro y pega con ⌘V (Mac) o Ctrl+V (Windows y Linux) una captura o archivo copiado, o
    arrastra uno o varios archivos. Viajan en trozos de 1 MB, con progreso y «cancelar»; más de 200 MB pide
    confirmación y sugiere rsync, Taildrop o el explorador de VS Code.
  - Al terminar, la ruta en el equipo de los agentes queda en tu portapapeles (o se escribe en la terminal activa,
    según el ajuste): la pegas en el chat de cualquier agente. Varios archivos: todas las rutas juntas.
  - Lista los últimos 8 recibidos: clic copia su ruta, «×» lo borra; arriba el total y «vaciar».
  - Los nombres quedan sin espacios ni caracteres raros, y se borran solos a los 7 días (ajustable).
- Funciona en Linux, macOS y Windows: guarda en la carpeta de caché de cada sistema (`~/.cache`,
  `~/Library/Caches` o `%LOCALAPPDATA%`), en `panel360/bandeja`.
- Configuración → Bandeja: qué hacer con la ruta (copiarla, escribirla en la terminal o nada) y cuándo borrar (1, 7
  o 30 días). La sección se puede ocultar como las demás.

## 2026-12-11 · extensión 0.26.2 — bandeja: la ruta al portapapeles

- Bandeja (prototipo): al enviar uno o varios archivos, sus rutas en el remoto quedan en el portapapeles del Mac
  (separadas por espacio), listas para pegar con Cmd+V en el chat de cualquier agente. También se puede elegir
  escribirlas en la terminal activa o no hacer nada. Lista de los últimos recibidos con «Copiar ruta».
- Los nombres se guardan solo con letras, números, puntos, guiones y `_` (sin espacios, paréntesis ni emojis), para
  que la ruta no se corte al pegarla.

## 2026-12-11 · extensión 0.26.1 — prototipo de la bandeja

- Comando de prueba «Panel 360: Probar la bandeja (prototipo)», para decidir cómo construir la bandeja que pasa
  imágenes y archivos entre el equipo de la ventana de VS Code (el Mac) y el remoto donde corren los agentes:
  pegar (Cmd+V) y arrastrar hacia el remoto, con la ruta escrita en la terminal activa; y hacia el Mac: copiar una
  imagen al portapapeles, descargar, guardar con el diálogo local y arrastrar al Finder. Los archivos viajan en
  trozos de 1 MB con progreso y cancelar, y el registro mide la velocidad (con archivos de prueba de 5, 50 y 200 MB).
  Guarda en `~/.cache/panel360/bandeja/` (entrada y salida).

## 2026-12-11 · extensión 0.26.0 — detener o eliminar una sesión de herdr

- Cada sesión de la lista de herdr muestra un «×» al pasar el mouse (vista lateral y panel completo), también como
  comando «Detener o eliminar una sesión de herdr». Ofrece:
  - **Detener:** cierra todo lo que corre dentro (agentes, terminales, programas) y deja la sesión guardada; al
    volver a entrar, herdr restaura sus pestañas y paneles y reabre los agentes.
  - **Eliminar:** además borra la sesión; desaparece de la lista. En una sesión detenida es la única opción.
- La confirmación lista los agentes que se cierran, avisa si alguno está trabajando o esperando, nombra los programas
  que corren en paneles sin agente y recuerda que las conversaciones de Claude Code quedan guardadas
  (`claude --resume`). Cierra también la terminal de esa sesión en VS Code.

## 2026-12-11 · extensión 0.25.0 — nueva sesión de herdr

- Botón «+» minimalista en el título de herdr (vista lateral y panel completo), también como comando «Nueva sesión
  de herdr». Pregunta en tres pasos: el nombre (valida que no exista y que solo tenga letras, números, - y _), la
  carpeta (las del espacio de trabajo abierto, la carpeta personal u otra) y qué abre: Claude Code sin pedir
  permisos, Claude Code, o solo una terminal. Recuerda la última elección.
- Levanta la sesión, crea su espacio de trabajo en esa carpeta, arranca Claude en el primer panel si se pidió y la
  abre en una terminal del editor. Si Claude pide algo al arrancar (por ejemplo, confiar en la carpeta), avisa para
  responderlo en la terminal.

## 2026-12-11 · extensión 0.24.1 — nombre de los agentes de agy

- En la lista de herdr, un agente de agy (Antigravity CLI) aparecía como «usuario@equipo: ~/carpeta», el título
  del shell, porque agy no pone su nombre en la terminal. Ahora se lee el nombre de su conversación (el de
  `/rename`, o el primer mensaje): el proceso de agy mantiene abierto `presence/<conversación>.lock` y el nombre
  está en `conversation_summaries.db`, que se abre solo para leer. Se relee cada 30 s por si se renombra.
- Cualquier otro agente cuyo título sea el del shell muestra su tipo («copilot», «codex»…) en vez del prompt.

## 2026-12-11 · extensión 0.24.0 — sección Avisos

- Configuración: los avisos quedan juntos en «Avisos» (antes estaban en Claude Code): cuando un agente espera, al
  llegar al límite de Claude Code, y un acceso a Actualizaciones para el de versiones nuevas.
- Ajuste nuevo `panel360.alerts.system` («También como notificación del sistema», encendido por defecto): permite
  apagar la notificación del escritorio y dejar solo el aviso dentro de VS Code.

## 2026-12-11 · extensión 0.23.2 — Configuración: grupo Tableros

- Linear y ClickUp pasan a un solo grupo, «Tableros»: una fila por cuenta, con los mismos botones en los dos
  (Abrir el tablero, Cambiar…, Desconectar), y al final «Actualizar los tableros cada», que vale para los dos
  (antes estaba dentro de Linear y parecía solo suyo). Linear también dice a qué dominio se envía su key.

## 2026-12-11 · extensión 0.23.1 — sin identificador de panel

- La lista de herdr (vista lateral, panel completo y `panel` en la terminal) ya no muestra `w1:p1` al lado de cada
  agente: es el identificador interno del panel de herdr y no ayudaba a ubicarlo. Queda en el tooltip.

## 2026-12-11 · extensión 0.23.0 — módulo de actualizaciones

- Nueva sección **Actualizaciones** en Configuración:
  - «Buscar versiones nuevas»: apagado (por defecto), cada 6 h o cada día.
  - Estado de la última búsqueda: «Claude Code 2.1.350 disponible (tienes 2.1.346, canal latest) · herdr 0.9.5 al
    día · revisado hace 2 h», con los botones Buscar ahora, Instalar… y Reiniciar sesiones….
- Fuentes, sin cuentas ni claves y sin enviar datos de la persona (GET con un User-Agent genérico):
  - Claude Code: `downloads.claude.ai/claude-code-releases/<canal>`, la misma fuente de su instalador nativo, en
    el canal de Claude (`autoUpdatesChannel`: latest o stable). npm no sirve: va atrasado respecto del instalador.
  - herdr: la API pública de GitHub (`releases/latest`). Con el canal preview solo informa la última preview.
- Avisa una vez por versión nueva con «Actualizar y reiniciar…», «Solo instalar» y «Más tarde». «Buscar ahora»
  siempre responde, aunque esté todo al día.
- La versión publicada aparece como «→ 2.1.350» al lado de la instalada en la vista lateral y en el encabezado del
  panel completo; un clic instala y reinicia.
- Comandos nuevos: «Buscar versiones nuevas de Claude Code y herdr» e «Instalar actualizaciones de Claude Code y
  herdr».

## 2026-12-11 · extensión 0.22.0 — actualizar y reiniciar

- La confirmación de «Reiniciar sesiones de herdr» ofrece dos botones: **Actualizar y reiniciar** corre antes
  `claude update` y `herdr update` en una terminal a la vista (cada programa busca su versión nueva en internet) y
  al terminar sigue con el reinicio; **Solo reiniciar** usa lo que ya está instalado, como antes. `herdr update`
  deja corriendo los servidores; el reinicio es lo que los pasa a la versión nueva. La extensión en sí sigue sin
  conectarse a nada más que Linear y ClickUp.

## 2026-12-11 · extensión 0.21.1 — atrasos con nombre

- Vista lateral: la fila Versión muestra «Claude 2.1.346 · herdr 0.9.5». Si hay algo atrasado, una fila
  «Atrasadas» dice cuántas sesiones de Claude y cuántos servidores de herdr, con «reiniciar…» al lado (antes el
  texto se cortaba y no decía de qué programa era).
- Panel completo: el enlace de la tarjeta herdr dice «reiniciar · 8 Claude · 1 herdr atrasadas». Los tooltips
  explican cada número con la versión actual.

## 2026-12-11 · extensión 0.21.0 — reiniciar sesiones en la versión nueva

- Comando «Reiniciar sesiones de herdr en la versión nueva», también como «reiniciar…» en la fila Versión de la
  vista lateral y en la tarjeta herdr del panel completo (aparece cuando hay algo atrasado).
- Muestra cada sesión de herdr con lo que tiene atrasado (Claude 2.1.340 → 2.1.346, servidor de herdr) y si está
  libre u ocupada: agente trabajando, esperando tu respuesta, con subagentes, con un comando de fondo o con
  actividad en los últimos 5 min. Avisa qué se cierra (programas en paneles sin agente) y qué agentes de otro tipo
  no se reabren solos. Pide confirmación.
- Las libres se reinician de inmediato; las ocupadas quedan en cola («Reinicio: esperando …» en la barra de estado,
  clic para cancelar) y se reinician solas cuando quedan libres, volviendo a comprobar justo antes.
- Cada Claude se reabre con su conversación y las mismas opciones con que lo abriste (por ejemplo
  `--dangerously-skip-permissions` o `--model`): herdr por su cuenta lo reabriría solo con `claude --resume <id>`.
  Para eso se apaga `resume_agents_on_restore` en la configuración de herdr solo mientras arranca el servidor
  nuevo, y el archivo queda exactamente como estaba. Un mensaje inicial que se haya pasado al abrir no se repite.
- Si la terminal de esa sesión estaba abierta en VS Code, se vuelve a abrir. Registro en Salida → «Panel 360 ·
  Reinicio».
- `panel.py` entrega además el pid y las opciones de cada sesión, cuánto lleva inactiva, la versión del servidor de
  cada sesión de herdr y la del herdr instalado.

## 2026-12-11 · extensión 0.20.3 — herdr arriba en el panel completo

- En el Resumen del panel completo herdr va arriba a lo ancho (junto a Linear) y las sesiones de Claude Code debajo,
  también a lo ancho (junto a ClickUp, o a Más consumo si ClickUp no está conectado). Abajo Tailnet, Sistema y Más
  consumo, y Equipo al final. Sin herdr el orden es el de antes. También se corrigió una grilla inválida sin herdr y
  con sesiones en segundo plano.

## 2026-12-11 · extensión 0.20.2 — grilla del panel completo con ClickUp

- Con ClickUp conectado, el Resumen del panel completo se descuadraba: su tarjeta no tenía lugar en la grilla y el
  navegador creaba columnas extra, así que las tarjetas quedaban angostas y la derecha vacía. Ahora ClickUp va bajo
  Linear y la grilla suma una fila (herdr a la izquierda a lo alto, Sistema · ClickUp, Más consumo · Tailnet y
  Equipo abajo). Sin ClickUp queda como antes.

## 2026-12-11 · extensión 0.20.1 — títulos más limpios

- Se quitaron las instrucciones de los títulos de sección (herdr, En segundo plano y, en el panel completo, también
  Sesiones y Tailnet). Lo que hace cada clic ya está en el tooltip de cada fila y de cada ⧉. Se mantienen las notas
  que describen datos, como «asignados a mí» o «tokens por día».

## 2026-12-11 · extensión 0.20.0 — aviso cuando un agente espera

- Cuando un agente queda esperando una respuesta o una confirmación, VS Code muestra un aviso con «Ir al agente»
  (abre la sesión de herdr en el tab y panel de ese agente, o la sesión de Claude Code en el panel). Cuenta los
  agentes de herdr en «esperando» y las sesiones de Claude Code en espera que no corren dentro de herdr.
- Avisa una vez por espera, solo si la espera se ve en dos lecturas seguidas, y una sola ventana avisa aunque haya
  varias abiertas. Con VS Code en segundo plano también manda una notificación del sistema (`notify-send` en Linux,
  `osascript` en el Mac); en una ventana remota solo el aviso de VS Code.
- La barra de estado muestra «🔔 N esperando» resaltada mientras haya agentes esperando.
- Ajuste `panel360.alerts.waiting` (encendido por defecto), también en Ajustes → Claude Code.

## 2026-12-11 · extensión 0.19.0 — ir al agente de herdr

- En la lista de herdr (vista lateral y panel completo) cada agente se puede clicar: la extensión le pide a herdr que
  lo ponga en foco (`herdr --session X agent focus w1:p4`) y abre la sesión en una terminal del editor, ya en el tab
  y el panel de ese agente. Si la terminal de esa sesión ya estaba abierta, salta ahí. Es la única excepción a «solo
  leer herdr»: cambia qué se ve, nunca envía teclas ni texto a un agente. Si la misma sesión está abierta en otra
  pantalla, esa también puede saltar al agente.

## 2026-12-10 · extensión 0.18.9 — tooltips

- Tooltips en los íconos y campos que no se explicaban solos:
  - **Tablero** (Linear y ClickUp): identificador, prioridad, etiquetas, responsable, vencimiento (con la fecha
    completa), proyecto o lista de cada tarjeta, conteo de cada columna y grupo, barras de avance, milestone, línea
    del proyecto (líder, equipos, avance, meta), la línea de arriba (tareas a la vista · cuenta · hora), «espacio» y
    «carpeta» del buscador, y en el detalle el estado de cada sub-tarea y la tarea principal. El identificador del
    detalle se copia con un clic.
  - **Vista lateral y panel:** estado de cada sesión, subagentes corriendo, reinicio de los límites (↻), estado de
    las sesiones y agentes de herdr, bajada y subida de la red, equipos de Tailscale en línea o no, y CPU y memoria
    en «Más consumo».

## 2026-12-10 · extensión 0.18.8 — estado del detalle como los filtros

- En el detalle de una tarea (Linear y ClickUp), el estado se cambia con el mismo menú que los filtros: botón con
  el punto de color y el nombre, y una lista «Mover a» con el punto de cada estado y ✓ en el actual. Reemplaza al
  selector nativo del sistema. Esc lo cierra.

## 2026-12-10 · extensión 0.18.7 — ícono y conteo de sub-tareas

- La insignia de sub-tareas usa un ícono dibujado en vez del carácter ☑ (que en la fuente monoespaciada se veía chico
  y torcido), con los números en la fuente normal.
- El conteo era engañoso: contaba solo las sub-tareas cargadas en el tablero (p. ej. «0/2» cuando la tarea tiene 16,
  14 terminadas, porque en ClickUp no se cargan las cerradas hace más de 30 días ni las de otras listas). Al abrir el
  detalle de una tarea, su insignia pasa a mostrar el número real; antes de eso, el tooltip avisa que es lo que está
  a la vista. Dentro de la tarjeta, «y N más (en el detalle)» también usa el total real.

## 2026-12-10 · extensión 0.18.6 — tablero sobrio y un poco más compacto

- Vuelve el aspecto sobrio: sin encabezados de columna con color, sin borde de color en las tarjetas y avatares en
  gris (deshace lo de 0.18.1 y 0.18.4). El color queda en los puntos de estado, etiquetas y prioridad.
- Menos curvas: esquinas más rectas en tarjetas, columnas, etiquetas, insignias y estados.
- Un poco más compacto: menos relleno en las tarjetas y menos espacio entre ellas; si una tarjeta no tiene nada que
  mostrar en su primera fila (p. ej. ClickUp sin id personalizado ni prioridad), esa fila no ocupa lugar.

## 2026-12-10 · extensión 0.18.5 — responsable de las sub-tareas

- Las sub-tareas dentro de su tarea principal (tablero) y en el detalle muestran el avatar de su responsable, con
  su color en ClickUp; al pasar el mouse dice quién es (o «sin asignar»). En la lista y como tarjetas aparte ya
  se veía.

## 2026-12-10 · extensión 0.18.4 — tarjetas aplastadas y revisión de consistencia

- Arreglo: en columnas con muchas tarjetas (p. ej. Done con 170) las tarjetas se encogían hasta verse como líneas
  cortadas. Venía del cambio de 0.18.1 que evitaba columnas anchas; ahora mantienen su alto y la columna hace scroll.
- Linear y ClickUp se ven igual: encabezado de columna con el color del estado y borde de ese color en cada tarjeta
  en los dos; la insignia «☑ n/m» tiene un solo tamaño; la línea «↳ tarea principal» es gris en los dos.
- Lista: el grupo dice cuántas de sus sub-tareas se muestran bajo su tarea principal («· +2 dentro de su principal»),
  para que el número cuadre con el del tablero.
- El buscador de Linear ya no deja un espacio vacío a la izquierda.

## 2026-12-10 · extensión 0.18.3 — flechas alineadas

- Las flechas de los grupos de la lista y de las sub-tareas son un ícono que queda centrado con el texto y gira al
  abrir (antes eran los caracteres › y ⌄, que quedaban desalineados).
- La insignia de sub-tareas («☑ 2/5») es más grande cuando se puede desplegar.
- Lista de ClickUp: la columna del id ya no deja un hueco vacío (solo lleva el punto de estado; el id personalizado,
  si lo hay, va antes del título).

## 2026-12-10 · extensión 0.18.2 — sub-tareas plegables

- **Lista:** las sub-tareas van debajo de su tarea principal, con sangría; «▸ ☑ 2/5» en la principal las despliega o
  pliega (empiezan plegadas). Las sub-tareas cuya principal no está a la vista siguen como filas propias con «↳».
- **Tablero:** Vista → Sub-tareas tiene tres opciones: como tarjetas aparte, **dentro de la principal plegadas**
  (solo «▸ ☑ 2/5»; clic las despliega en esa tarjeta) o **dentro de la principal desplegadas** (clic las pliega).
  Lo que despliegues o pliegues a mano se recuerda. En la tarjeta se ven hasta 8, ordenadas por estado.

## 2026-12-10 · extensión 0.18.1 — ClickUp con color; columnas de ancho fijo

- Tablero de ClickUp con más vida: el encabezado de cada columna lleva el color de su estado (fondo suave y línea
  abajo) y cada tarjeta un borde de ese color; los avatares usan el color de cada persona en ClickUp; en un espacio
  o carpeta cada tarjeta dice de qué lista es (y se puede agrupar por lista); el id interno (`#868jz1yua`) ya no se
  muestra en la tarjeta ni en las sub-tareas del detalle (sí el id personalizado, si lo hay).
- En el detalle (Linear y ClickUp), el estado de cada sub-tarea es una etiqueta con su color.
- Arreglo: la línea «↳ tarea principal» con un título largo ensanchaba toda la columna; ahora se corta con «…» y las
  columnas mantienen su ancho.

## 2026-12-10 · extensión 0.18.0 — carpetas de ClickUp y sub-tareas

- Buscador de ClickUp en tres niveles: **espacio ▸ carpetas ▸ listas**. Una carpeta también se abre completa como
  tablero (con las columnas de todas sus listas). La flecha para desplegar es más grande (un botón de 22 px que se
  marca al pasar el mouse) y el texto «N listas» también despliega.
- **Sub-tareas** (Linear y ClickUp): la sub-tarea muestra «↳ tarea principal» arriba del título (clic la abre) y la
  principal muestra cuántas de sus sub-tareas a la vista están terminadas («☑ 2/5»). En **Vista → Sub-tareas** se
  elige verlas como tarjetas aparte o **dentro de su tarea principal**, como una lista en su tarjeta. Se recuerda.
- Linear: la consulta de issues pide también `parent { id identifier title }`.

## 2026-12-10 · extensión 0.17.1 — buscador de espacios y listas

- El selector de proyecto del tablero pasa a ser un **buscador** (Linear y ClickUp): escribes y filtra (sin
  importar tildes), ↑ ↓ y Enter eligen, y arriba quedan los **recientes**. En ClickUp muestra los espacios; cada uno
  se abre **completo** como tablero o se despliega ▸ para ver sus listas.
- ClickUp con muchos espacios: al abrir se piden solo los espacios y las listas de cada uno se cargan de a una en
  segundo plano (o al tiro al desplegarlo), sin pasar el límite de consultas por minuto de ClickUp. El índice de
  nombres se recuerda para buscar al instante la próxima vez.
- Arreglo: en «Mis tareas» no aparecían las tareas abiertas que no se tocaban hace más de 90 días (el resumen
  lateral sí las contaba). Ahora van todas las abiertas, y las cerradas de los últimos 30 días.
- Registro en Output → «Panel 360 · ClickUp» con lo que devuelve cada lectura (sin el token).

## 2026-12-10 · extensión 0.17.0 — tablero de ClickUp

- **Tablero de ClickUp**, con la misma página que el de Linear (tablero, lista, filtros, Vista, detalle). Se
  conecta con el token personal (`pk_…`) desde Configuración → ClickUp o con **Panel 360: Conectar ClickUp**.
  Queda en el almacén seguro de VS Code y solo se manda a `api.clickup.com`.
- Ajustes para cómo trabaja ClickUp: en vez de proyectos se elige una **lista** (agrupadas por espacio, «Carpeta /
  Lista») o «Mis tareas»; las columnas son los estados de la lista y arrastrar cambia el estado en ClickUp;
  varias personas responsables (filtro y «+N» en la tarjeta); estados en mayúsculas; sin milestones ni vista
  Proyectos.
- **ClickUp · en curso** en la vista lateral y en el panel completo (botón ClickUp arriba), solo si está
  conectado. Diagnóstico y «Olvidar vistas guardadas» lo incluyen; la vista que dejes en el tablero se recuerda.

## 2026-12-10 · extensión 0.16.3 — herdr ordenado por actividad

- La lista de herdr (vista central, vista lateral y `panel`) pone arriba las sesiones con agentes **trabajando**,
  después las que **esperan** y luego las inactivas; dentro de cada grupo, la de actividad más reciente primero
  (según el historial de su sesión de Claude Code). Las sesiones sin agentes y las detenidas quedan al final.
  Los agentes de cada sesión siguen el mismo orden.

## 2026-12-10 · extensión 0.16.2 — mover las secciones de la vista lateral

- Las secciones de la vista lateral (Claude Code, Sesiones, herdr, Linear, Uso, Sistema, Tailnet…) **se mueven
  arrastrando su título**. Aparece un asa ⠿ al pasar el mouse; la sección arrastrada se atenúa y una línea azul
  marca dónde va a quedar. No se redibuja a mitad del arrastre.
- El orden se guarda con las vistas (sobrevive a cerrar y recargar). Las secciones que a veces no aparecen
  («En segundo plano», Linear sin conectar) conservan su lugar junto a su vecina de siempre. Al pie, «orden
  original» vuelve al de siempre; «Olvidar vistas guardadas» en Configuración también lo borra.

## 2026-12-10 · extensión 0.16.1 — los filtros y vistas se recuerdan

- Los filtros y vistas que dejas puestos ya **no se pierden al cerrar la pestaña o recargar la ventana**: antes
  vivían solo en la pestaña abierta (`setState`); ahora cada cambio también se guarda en el almacenamiento de la
  extensión (`globalState`) y se pone en la página al volver a abrirla.
  - **Tablero de Linear:** búsqueda, filtros (Estado, Responsable, Prioridad, Etiqueta, Milestone, Proyecto), vista
    (Tablero, Lista, Proyectos), agrupación, orden de cada columna, columnas y grupos plegados, «plegar vacías»,
    terminados y cancelados, y el ancho del detalle. El proyecto elegido ya se recordaba.
  - **Panel completo:** la pestaña (Resumen, Costos, Uso, Configuración) y el rango de Costos.
  - **Vista lateral:** las secciones plegadas.
- En Configuración → Avanzado, **«Olvidar vistas guardadas»** las borra.

## 2026-12-10 · extensión 0.16.0 — pestaña Configuración

- **Pestaña ⚙ Configuración** en el panel completo (también con el ⚙ nuevo de la vista lateral y el comando
  *Panel 360: Configuración*). Índice a la izquierda (General, Claude Code, herdr, Linear, Sistema, Barra de
  estado, Avanzado) que marca el grupo a la vista; cada ajuste en una fila con título, explicación corta y su
  control (segmentado, interruptor o chips). Se guarda al tiro, con un aviso «Guardado»; los cambiados muestran
  un punto y ↺ para volver al valor por defecto. En ventanas angostas el índice pasa arriba y las filas se apilan.
- Lee y escribe los ajustes de VS Code (`panel360.*`), así los dos quedan iguales. Ajustes nuevos:
  `refresh.visible` y `refresh.hidden` (ritmo de actualización; `panel.py --serve` acepta `fast N` / `slow N`),
  `sidebar.hidden` (secciones de la vista lateral), `alerts.limit` (notificación al pasar ese % del bloque de 5 h
  o de la semana, una vez por periodo), `herdr.showStopped`, `linear.refresh` y `thresholds.warn` / `thresholds.bad`
  (colores de las barras, con vista previa; el rojo debe ser mayor que el amarillo).
- **Linear:** conectar, cambiar la API key o desconectar desde la pestaña. **Avanzado:** ruta de Python con
  «Elegir…», Preparar entorno, Reiniciar el panel, **diagnóstico** (extensión, equipo, Python con psutil, datos,
  Claude Code, herdr, Tailscale, Linear) y Restablecer todo (pide confirmación; no toca la API key).
- Quedaron fuera por ahora: idioma, moneda, orden de las secciones, sesiones fijadas y filtros por defecto de Linear.

## 2026-12-10 · extensión 0.15.3 — la pestaña de herdr muestra la carpeta de la sesión

- Al entrar a una sesión de herdr, la terminal arranca en la carpeta donde trabaja esa sesión (la del agente
  enfocado; si no hay agentes, la del espacio de trabajo), leída con `--session X agent list` y `workspace list`.
  Así VS Code muestra al lado del título la carpeta de la sesión («mi-proyecto»…) y no la de la
  ventana desde donde se abrió. Si no se puede leer, queda como antes.

## 2026-12-10 · extensión 0.15.2 — movimientos suaves en el tablero de Linear

- **Las tarjetas se deslizan** a su nuevo lugar al moverlas de columna (arrastrando o desde el detalle), y las
  demás se reacomodan con suavidad, en vez de saltar. Se usa la técnica FLIP: medir antes y después de redibujar
  y animar la diferencia (260 ms la tarjeta que viaja, levantada con sombra; 200 ms las vecinas). Las tarjetas que
  aparecen entran con un fundido. Lo mismo al llegar la confirmación de Linear y en la actualización de cada minuto.
- **Ya no se pierde el scroll** del tablero, de cada columna ni de la lista al redibujar (antes volvía al
  principio con cada cambio).
- Arrastre más claro: la tarjeta de origen queda atenuada, la columna de destino se tiñe y se marca, y las
  tarjetas se elevan un poco al pasar el mouse. Si el sistema pide reducir el movimiento, no hay animaciones.

## 2026-12-09 · extensión 0.15.1 — el filtro Milestone lista todos los milestones del proyecto

- El filtro **Milestone** armaba su lista con las tareas a la vista, así que no salían los milestones sin tareas o
  con todas sus tareas terminadas hace más de 2 semanas (ocultas por defecto). Ahora, con un proyecto elegido,
  lista todos sus milestones en su orden; los que no tienen tareas a la vista salen con 0, atenuados.
- Los milestones se piden de a 250 por página, hasta 2.000 (antes, solo los primeros 250 del espacio de trabajo).

## 2026-12-09 · extensión 0.15.0 — barra de filtros en el tablero de Linear

- **Encabezado y barra de filtros nuevos**, al estilo de Linear. Arriba: proyecto, vista (Tablero, Lista,
  Proyectos), conteo y ↻. Debajo: búsqueda y filtros **Estado, Responsable, Prioridad, Etiqueta, Milestone** y
  **Proyecto** (este último solo en «Mis issues»). Cada filtro es un menú de selección múltiple con el conteo de
  tareas de cada opción, calculado con los demás filtros puestos; el botón muestra lo elegido («Prioridad: Alta»,
  «Estado: 4 de 5») y se quita con ✕. «Limpiar (n)» quita todos. Los filtros se guardan por panel.
- **Menú «Vista»** a la derecha: agrupar por estado, milestone o proyecto, mostrar terminados antiguos y
  cancelados, y plegar columnas vacías. Reemplaza las casillas sueltas, el selector «agrupar por», el menú de
  milestone de la barra del proyecto y la fila de chips de estados.
- «solo míos» pasa a ser el filtro Responsable → «Yo»; quien lo tenía activado lo conserva.

## 2026-12-09 · extensión 0.14.1 — agrupar el tablero de Linear por estado, milestone o proyecto

- **«agrupar por» en la barra de arriba**, en el Tablero y en la Lista (antes solo aparecía en la Lista de un
  proyecto con milestones, dentro de la barra del proyecto). Opciones: **estado** (siempre), **milestone** (si el
  proyecto tiene milestones o, en «Mis issues», si alguna tarea tiene uno; ahí cada grupo es «Proyecto ·
  Milestone») y **proyecto** (solo en «Mis issues»). Si la opción elegida no aplica a lo que se ve, agrupa por
  estado sin perder la elección.
- En el Tablero agrupado por milestone o proyecto, cada columna es un grupo (con el avance y la fecha del
  milestone) y cada tarjeta muestra su estado con el punto de color. Ahí las tarjetas no se arrastran: el estado
  se cambia desde el detalle o volviendo a agrupar por estado. El orden ⇅, plegar y «plegar vacías» funcionan
  igual en cada grupo.

## 2026-12-09 · panel v5.7 y extensión 0.14.0 — lista para publicar, en Linux, macOS y Windows

- **La extensión trae `panel.py` adentro** (`vscode/server/`, se copia al empaquetar) y lo lanza con Python: ya
  no depende de `~/.local/bin/panel`. Busca un Python 3.9+ con psutil: el del ajuste nuevo `panel360.python`, un
  entorno propio en el almacenamiento de la extensión o el del sistema (`python3`, `python`, `py -3`). Si falta
  psutil, **Preparar entorno** crea ese entorno e instala psutil a la vista en una terminal; si falta Python,
  ofrece descargarlo o elegir la ruta.
- **`panel.py` funciona en Linux, macOS y Windows:** sin `termios`/`select` al importar (el modo `--serve` lee
  stdin en un hilo y la versión de texto usa `msvcrt` en Windows), archivos leídos en UTF-8, disco del sistema en
  Windows, temperatura solo donde hay sensores, portapapeles de macOS (`pbcopy`) y Windows (`clip`), y rutas con
  `os.path`. fastfetch pasa a ser opcional (sin él, los datos básicos salen de Python) y Tailscale también se
  encuentra donde lo dejan las apps de macOS y Windows.
- **Lista para el Marketplace y Open VSX:** licencia MIT (titular «Patzcode»), README público con requisitos,
  sistemas operativos y privacidad, `CHANGELOG.md` propio, campo `files` en `package.json` y `publicar.sh`, que
  valida con `vsce` y publica. La parte interna (instalar, archivos, publicar) pasó a `vscode/DESARROLLO.md`.
- La vista lateral usaba un nonce con `Math.random`; ahora usa `crypto`, como las otras pestañas.

## 2026-12-09 · extensión 0.13.3 — la pestaña Costos queda alineada

- La tabla «Por mes» se salía de su tarjeta: la columna del promedio quedaba fuera del borde y el mes se partía en
  tres líneas. Ahora el mes va abreviado («dic 2026») con «en curso» debajo, los encabezados son más cortos («Días»,
  «Prom./día», con el nombre completo al pasar el mouse) y ninguna celda se parte. Si la pestaña es muy angosta,
  la tabla se desplaza dentro de la tarjeta en vez de salirse.
- Los cinco indicadores de arriba van en una sola fila. En una pestaña angosta se reparten en 3 + 2 ocupando todo
  el ancho, en vez de dejar el último solo.

## 2026-12-09 · extensión 0.13.2 — la pestaña Uso se ajusta al ancho

- El diagrama de cuadritos se salía de la tarjeta: cada columna se ensanchaba para que cupiera el nombre del mes
  de arriba. Ahora las 53 semanas se reparten el ancho disponible (hasta 20 px por columna) y el mes no las agranda.
- En «Skills más usadas», «Conectores más usados» y «Por modelo», el nombre tenía un ancho fijo y la barra se
  quedaba con lo que sobraba: con letra grande o una pestaña angosta se veía como un punto. Ahora el nombre y la
  barra se reparten la fila.

## 2026-12-08 · panel v5.6 y extensión 0.13.1 — subagentes que esperan un shell y estado real en herdr

- Claude Code marca un subagente como terminado (`finished`) aunque un comando suyo en segundo plano siga vivo; el
  panel lo contaba como terminado y mostraba «▶ 0 subagentes». Ahora, si el agente trabaja en un worktree y un
  shell del Bash de Claude sigue corriendo en esa carpeta, queda como **◷ esperando shell**: aparece en el resumen
  («◷ 1 esperando shell»), en la fila de su sesión y en la pantalla de la sesión, en su propia sección.
- Cada sesión informa cuántos shells del Bash de Claude siguen vivos (`shells`).
- herdr a veces decía «inactiva» de una sesión de Claude que estaba trabajando. Si la sesión de Claude es
  conocida, ahora manda su propio estado (trabajando, esperando o inactiva).

## 2026-12-08 · extensión 0.13.0 — memoria y swap de VS Code en la barra de estado

- Nuevo indicador `$(vscode) 3.9% · swap 1.5%`: cuánto de la memoria y del swap del equipo usa VS Code. Suma los
  procesos de VS Code (ventanas, GPU, extensiones, terminal integrada, servidores de lenguaje) leyendo `/proc`
  con PSS, sin contar lo que corre dentro de las terminales. Al pasar el mouse, el detalle por tipo de proceso;
  clic abre el explorador de procesos de VS Code. Se pone amarillo desde 25 % de memoria o 50 % de swap.
  Solo Linux; en Remote-SSH mide el servidor de VS Code. Se apaga con `panel360.statusBar.vscodeMemory`.

## 2026-12-08 · instalador — borra las versiones viejas de la extensión

- `vscode/instalar.sh` deja solo la versión nueva y la anterior. VS Code no borraba las viejas (había 34) y la
  barra de actividades seguía mostrando el ícono guardado de la 0.1.0.

## 2026-12-08 · extensión 0.12.4 — ícono nuevo en la barra de actividades

- El ícono de la barra lateral pasa de una grilla de cuadritos a un anillo con una línea de pulso (el «360» y
  los agentes trabajando). También es el ícono de las pestañas del panel completo y del tablero de Linear, con una versión clara y una oscura según el tema.

## 2026-12-08 · extensión 0.12.2 — resumen en tarjetas de altura fija

- El Resumen del panel completo es una grilla de tarjetas de altura fija con scroll interno: sesiones y Linear
  arriba; herdr, sistema, más consumo, tailnet y equipo abajo. El scroll de cada tarjeta se conserva al
  actualizar, el encabezado de la tabla de sesiones queda fijo y el pie de Linear («por hacer», «abrir el
  tablero») no se mueve. Linear muestra todos los issues en curso, no solo 8.

## 2026-12-08 · extensión 0.12.1 — tablas proporcionadas en el detalle

- Las tablas de la descripción y los comentarios ajustan el ancho de cada columna a su contenido: las de textos
  cortos (estado, ✓, números) quedan en una línea, las medianas tienen un mínimo y la de texto largo se lleva el
  resto. Antes se partían palabras letra a letra («Es/ta/do»).
- El código largo dentro de una celda (rutas, nombres de archivo) se parte en vez de agregar una barra horizontal.

## 2026-12-08 · extensión 0.12.0 — panel completo en una pestaña y costos

- «Abrir el panel completo en una pestaña» ya no abre la terminal: abre una página ordenada en tarjetas, con un
  encabezado (Linear con el número de issues en curso, Terminal, ↻) y tres pestañas: Resumen, Costos y Uso.
- **Costos:** histórico del costo estimado: hoy, 7 días, mes en curso con proyección, mes anterior, promedio
  diario, gráfico por día (30 / 90 / 365 días o todo), tabla por mes y costo por modelo.
- `panel --serve` manda además el costo por día (`uso.cost`) y por modelo en 7 y 30 días (`uso.models`).
- Comandos nuevos: «Ver costos» y «Abrir el panel en la terminal (versión de texto)». «Ver uso» abre la pestaña Uso.

## 2026-12-08 · extensión 0.11.1 — el cambio de estado se queda

- Al arrastrar una tarjeta o cambiar el estado desde el detalle, la tarea volvía a su columna anterior. Justo
  después de guardar, Linear a veces todavía devuelve el estado viejo, y esa lectura pisaba el cambio. Ahora se
  usa el estado que Linear confirma al guardar (`issueUpdate { issue { state } }`) y se mantiene hasta que las
  lecturas lo reflejen (como máximo 2 minutos).
- El cambio desde el select del detalle también mueve la tarjeta al tiro.
- El resultado aparece en la barra del tablero: «Moviendo a …», «✓ MIN-123 → Done», o el error en rojo (por
  ejemplo, si la API key es de solo lectura).

## 2026-12-07 · extensión 0.11.0 — orden de las tareas por columna

- Botón ⇅ en el encabezado de cada columna del tablero: prioridad (por defecto), actualizada recientemente,
  sin actualizar hace más tiempo, más nuevas, vencimiento más próximo, identificador, título A–Z y manual
  (el orden del tablero en Linear, `sortOrder`). Cada columna recuerda su orden; «Usar … en todas las columnas»
  lo aplica a todas. El ⇅ se pinta cuando la columna no está en el orden por defecto.
- La lista agrupada por estado usa el mismo orden que la columna de ese estado.
- La consulta de issues trae además `number`, `createdAt` y `sortOrder`.

## 2026-12-07 · extensión 0.10.4 — estados nuevos de Linear sin recargar

- Los estados (columnas) de cada equipo quedaban guardados hasta recargar VS Code: un estado agregado o renombrado
  en Linear no aparecía. Ahora se guardan 5 minutos y la actualización automática los vuelve a pedir pasado ese
  plazo; el botón ↻ los pide al tiro.

## 2026-12-07 · extensión 0.10.3 — secciones plegables y enlaces a issues

- Las secciones plegables de Linear (`+++ Título` … `+++`, como «Agent notes») se muestran plegadas, igual que en
  Linear; clic las abre. Se recuerda cuáles abriste, para que no se cierren cuando el tablero se actualiza.
- Los enlaces a otros issues de Linear se ven como una etiqueta (con el estado y el título si el issue está en el
  tablero); clic abre su detalle en la misma pestaña. Si no está en el tablero, se pide a Linear por su identificador.

## 2026-12-07 · extensión 0.10.2 — visor de imágenes y terminal con el estado real

- **Visor de imágenes:** clic en una imagen de la tarea la muestra en grande sobre la pestaña (clic en ella alterna
  ajustar / tamaño real; Esc o clic afuera cierra), con «abrir la tarea en Linear» y «abrir la imagen».
- **Botón de terminal:** ya no lleva un estado propio (se desincronizaba si el panel se abría o cerraba por otro lado).
  Usa `workbench.action.togglePanel`, que mira el estado real del panel de abajo; si no hay terminales, crea una.

## 2026-12-07 · extensión 0.10.1 — terminal a la izquierda y detalle con ancho ajustable

- El botón de terminal pasó al lado izquierdo de la barra de estado (después de Git Graph).
- El panel de detalle de la tarea se ensancha o angosta arrastrando su borde izquierdo (entre 320 px y el ancho
  de la pestaña menos 300 px); el ancho se recuerda. Doble clic en el borde vuelve a 480 px.

## 2026-12-07 · extensión 0.10.0 — markdown completo en el detalle

- La descripción y los comentarios se muestran con **marked** (GFM: tablas, listas anidadas, tareas con casillas,
  citas, código, tachado) y se limpian con **DOMPurify** antes de mostrarse (sin scripts ni atributos de eventos).
  Ambas librerías van dentro de la extensión (`media/vendor/`, con sus licencias); no se descarga nada.
- **Imágenes:** las descarga la extensión y se pasan a la vista como `data:`. La API key solo se manda a dominios
  de Linear (uploads.linear.app la pide); máximo 8 MB por imagen. Clic en una imagen la abre en el navegador.
- Los enlaces de la descripción se abren en el navegador.

## 2026-12-07 · extensión 0.9.3 — milestones en un menú

- La fila de botones de milestones (que con muchos ocupaba dos líneas) se reemplazó por un botón
  «◆ Milestone: todos ▾» en la fila del proyecto. Abre un menú con cada milestone, cuántos issues tiene,
  su avance y su fecha meta; también «Todos» y «Sin milestone». Esc o un clic afuera lo cierra.
- En la lista, «agrupar por» quedó en esa misma fila.

## 2026-12-07 · extensión 0.9.2 — barra derecha y avance de milestones

- Botón `$(layout-sidebar-right)` en la esquina derecha de la barra de estado: muestra u oculta la barra lateral
  secundaria (la derecha), igual que Ctrl+Alt+B. Se quita con `panel360.statusBar.rightSidebar`.
- Los milestones mostraban «8000 %»: Linear da su avance ya en porcentaje (el de los proyectos, en fracción).

## 2026-12-07 · extensión 0.9.1 — «Linear respondió 400»

- La consulta de proyectos con sus milestones anidados (100 × 50) probablemente superaba el límite de complejidad de Linear
  y el tablero no cargaba. Ahora los milestones se piden en una consulta aparte (`projectMilestones`) y se reparten por proyecto;
  si esa consulta falla, el tablero carga igual sin milestones.
- Los errores de Linear muestran su mensaje (`userPresentableMessage`), no solo el código HTTP.

## 2026-12-07 · extensión 0.9.0 — detalle, lista, proyectos y milestones (Linear)

- **Detalle de la tarea** en un panel a la derecha de la misma pestaña (clic en una tarjeta o fila; Esc cierra):
  descripción en markdown, estado editable, prioridad, responsable, etiquetas, proyecto, ciclo, estimación,
  vencimiento, equipo, fechas, tarea padre, sub-tareas (clic abre su detalle), enlaces y comentarios.
  «⎇ rama» copia el nombre de la rama de git; «abrir en Linear» la abre en el navegador.
- **Vista Lista** (selector Tablero | Lista | Proyectos): grupos por estado, plegables; con un proyecto elegido
  se puede agrupar por **milestone**, con el avance y la fecha meta de cada uno.
- **Vista Proyectos:** tarjetas con estado, avance, fecha meta, líder, equipos y sus **milestones** con avance.
  Clic en un proyecto abre su tablero; clic en un milestone abre la lista filtrada por ese milestone.
- **Filtro por milestone** (fila «Milestones») en el tablero y la lista.
- Las 8 consultas GraphQL se validaron contra el esquema de Linear.

## 2026-12-07 · extensión 0.8.1 — filtro por estado y columnas plegadas

- Fila «Estados» bajo la barra del tablero: un botón por estado con su cantidad; clic oculta o muestra esa columna
  (tachado = oculto, «mostrar todos» las vuelve a mostrar).
- Las columnas sin tareas se pliegan en una franja vertical con el nombre de lado (casilla «plegar vacías»).
  Se puede soltar una tarjeta en una franja plegada. Clic en el encabezado de cualquier columna la pliega o despliega a mano.
- Filtros, estados ocultos y columnas plegadas se recuerdan al cerrar y abrir la pestaña.

## 2026-12-07 · extensión 0.8.0 — tablero kanban de Linear

- **Tablero** en una pestaña del editor (`Panel 360: Tablero de Linear (kanban)` o el botón ▦ de la vista):
  columnas por estado (incluidas las vacías), selector de proyecto o «Mis issues», filtro de texto,
  «solo míos», y terminados de las últimas 2 semanas (con opción de ver todos y los cancelados).
  Tarjetas con identificador, prioridad, estimación, etiquetas, vencimiento y responsable.
  Clic abre el issue en Linear; **arrastrar** una tarjeta a otra columna cambia su estado (`issueUpdate`).
  Se actualiza solo cada minuto mientras la pestaña está a la vista.
- **Barra lateral:** sección «Linear · en curso» con mis issues en curso, cuántos hay por hacer y el enlace al tablero.
- Usa una API key personal guardada en SecretStorage (`Panel 360: Conectar Linear` / `Desconectar Linear`).
  Es lo único de la extensión que usa internet, y solo habla con api.linear.app. Sin IA.
- Las 6 consultas GraphQL se validaron contra el esquema publicado de Linear.

## 2026-12-07 · extensión 0.7.3 — el botón de terminal cierra de verdad

- `toggleTerminal` de VS Code solo cierra si la terminal tiene el foco; con el foco en el editor, el clic
  solo la enfocaba y seguía abierta. Ahora el botón usa su propio comando (`panel360.toggleTerminal`):
  un clic abre la vista Terminal del panel inferior y el siguiente cierra el panel.

## 2026-12-07 · extensión 0.7.0 — botón de terminal

- Botón `$(terminal)` (solo el ícono, desde 0.7.1) en la esquina derecha de la barra de estado (desde 0.7.2): muestra u oculta la terminal de VS Code
  (lo mismo que Ctrl+`). Se quita con el ajuste `panel360.statusBar.terminal`.

## 2026-12-07 · extensión 0.6.1 — reiniciar ya no da error

- Al reiniciar o recargar, la extensión cerraba el proceso viejo, arrancaba uno nuevo y, cuando el viejo terminaba,
  lo tomaba como una caída: mostraba «El panel se detuvo (código null)» y lanzaba otro proceso de más.
  Ahora el proceso que cierra la propia extensión queda marcado y su salida no cuenta como error.

## 2026-12-07 · v5.5 y extensión 0.6.0 — sesiones de herdr

- Nueva sección **herdr** (si está instalado): cada sesión con su estado, sus espacios de trabajo
  y los agentes que herdr reconoce en sus paneles (trabajando, esperando, inactiva, terminado).
  Se lee cada 5 s con `herdr session list --json`, `workspace list` y `agent list` (~5 ms cada uno, solo lectura).
- Las sesiones de Claude Code que corren dentro de herdr dicen en cuál (`herdr aibi`).
- Terminal: `c` sobre una sesión de herdr copia `herdr session attach <nombre>`.
- VS Code: un clic en una sesión activa entra a ella en una pestaña de terminal (una por sesión); ⧉ copia el comando.

## 2026-12-07 · v5.4 y extensión 0.5.0 — versión, segundo plano y comandos para copiar

- **Versión de Claude Code** en el resumen (`2.1.337 · 2 sesiones con una anterior`) y en cada sesión
  que corre una versión vieja (`v2.1.333`, en amarillo). Sale de `version` en `~/.claude/sessions/*.json`
  o del ejecutable en `~/.local/share/claude/versions/`. Sin internet.
- **Sesiones en segundo plano** (`claude --bg`): ahora se leen de `claude agents --json --all` (cada 10 s,
  ~0,1 s), que da el estado real (trabajando, esperando, terminado, falló). El `state.json` solo aporta el detalle.
  Si la sesión ya está abierta en una terminal y el trabajo terminó, no se repite.
- **Copiar el comando para entrar** con `c`: en una sesión, `claude --resume <id>`; en una sesión en segundo plano,
  `claude attach <id>`. Usa wl-copy en este equipo y OSC 52 por SSH (lo copia la terminal del Mac).
  En VS Code, el botón ⧉ de cada sesión y un clic en cada sesión en segundo plano.
- Nuevo estado `shell` (la sesión está ejecutando un comando): cuenta como trabajando.

## 2026-12-07 · v5.3 y extensión 0.4.2 — sesiones que trabajan y sesiones repetidas

- El resumen decía "▶ 1 corriendo" contando solo **subagentes**; con dos sesiones trabajando parecía un error.
  Ahora dice `● 3/4 trabajando · ▶ 1 subagente` (sesiones trabajando de las abiertas, y subagentes aparte).
- Una misma sesión abierta en dos terminales (`claude --resume` sin cerrar la anterior) salía dos veces.
  Ahora sale una sola fila con `×2`, mostrando la copia más activa; la vista de la sesión dice en qué
  otra terminal está abierta (tty, pid, estado y hace cuánto).
- Barra de estado: `▶ 3 · 1 sub · $342 · 5h 19%` (sesiones trabajando y subagentes).

## 2026-12-07 · extensión 0.4.1 — atajos de teclado

- `Ctrl+Alt+P` (Mac: `Cmd+Alt+P`) muestra u oculta el panel lateral.
- `Ctrl+Alt+Shift+P` (Mac: `Cmd+Alt+Shift+P`) abre el panel completo en una pestaña.

## 2026-12-07 · extensión 0.4.0 — sistema en la barra de estado
- Segundo indicador en la barra de estado: CPU con temperatura, memoria y red (`$(pulse) 9% 60°  $(server) 40%  ↓76K ↑7K`). Se pone amarillo con CPU ≥ 85 %, memoria ≥ 90 % o temperatura ≥ 90 °C. Al pasar el mouse muestra swap, disco y los 3 procesos que más consumen; al hacer clic abre los procesos en el panel.
- Ajuste `panel360.statusBar.system` para elegir qué datos mostrar (cpu, temp, mem, swap, disk, net) o dejarlo vacío para ocultarlo.
- Con la vista lateral cerrada, `panel --serve` se actualiza cada 5 s en vez de 20 s, para que la CPU y la red de la barra estén al día.
- `panel --procesos` abre directo en la pantalla de procesos.
- `vscode/instalar.sh` instala la extensión en el VS Code de este PC y en el servidor remoto que usa el Mac por Remote-SSH.

## 2026-12-07 · extensión 0.3.3 — diagrama a todo el ancho
- El diagrama de uso muestra tantas semanas como quepan en el ancho de la barra lateral (hasta un año) y se reacomoda al cambiar el ancho.

## 2026-12-07 · extensión 0.3.2 — barras y diagrama arreglados
- La regla de seguridad de la vista bloqueaba los estilos escritos en el HTML. Por eso todas las barras salían llenas y los cuadritos se apilaban en columnas. Ahora los permite; los scripts siguen limitados a los de la extensión.
- El diagrama de uso es más compacto: cuadritos de 8 px, hasta 20 semanas y sin nombres de días.

## 2026-12-07 · extensión 0.3.1 — ícono nuevo
- La barra lateral usa una grilla de cuadritos con tonos distintos, como el diagrama de uso. La lista de extensiones muestra la misma grilla a color, en verdes tipo GitHub sobre fondo oscuro (`media/icon.png`).

## 2026-12-07 · v5.2 — uso: cuadritos, skills y conectores
- Nueva pantalla Uso (tecla `u` o `panel --uso`): tokens por día en un diagrama de cuadritos tipo GitHub (lunes a domingo, hasta 53 semanas, 4 niveles de verde según los cuartiles de los días con uso), y las skills y conectores (servidores MCP) más usados, con sus usos de 7 y 30 días.
- Los usos se cuentan por id de herramienta, porque un mensaje ocupa una línea por cada herramienta que llama.
- Se leen todas las transcripciones, no solo las de la última semana, y cada 5 minutos se guarda un resumen por día en `~/.local/share/panel/historia.json`. Así la historia se conserva aunque Claude Code borre las transcripciones de más de 30 días.
- Extensión 0.3.0: sección Uso en la vista lateral; comandos «Panel 360: Mostrar u ocultar» y «Panel 360: Ver uso» en la paleta; botón de gráfico en la vista.

## 2026-12-07 · v5.1 — clic en sesiones, agentes y dispositivos
- `panel --session ID` y `panel --agent ID` abren directo en esa pantalla; Esc vuelve a la sesión y luego a Inicio.
- Extensión 0.2.0: clic en una sesión o un agente abre el panel ahí, en una pestaña del editor (se reutiliza una sola); clic en un dispositivo de la tailnet copia su IP.

## 2026-12-07 · v5 — extensión para VS Code
- Nuevo modo `panel --serve`: entrega en JSON lo mismo que la portada, una línea cada 3 s (o cada 20 s si se le pide `slow`), y termina solo cuando se cierra quien lo lanzó.
- Nueva carpeta `vscode/` con la extensión Panel 360: vista lateral con las secciones plegables, barra de estado con agentes, costo de hoy y bloque de 5 horas, y un botón que abre el panel completo en una pestaña. No usa funciones de IA de VS Code ni internet. `empaquetar.py` arma el `.vsix` sin herramientas extra.

## 2026-12-07 · v4.2 — memoria estable y menos CPU (`versiones/panel-360-v4.1-20261207.py` es la anterior)
- La memoria ya no crece con las horas. Cada agente guardaba un enlace a su sesión y la sesión a sus agentes; Python 3.14 tarda mucho en liberar esos ciclos, así que cada lectura (una cada 2 s) se quedaba en memoria. Un panel abierto 10 h llegó a 447 MB; ahora se mantiene en unos 40 MB.
- La temperatura se lee directo del sensor del procesador en vez de recorrer todos los sensores en cada ciclo.
- Los procesos hijos de las sesiones salen de un solo recorrido de procesos por ciclo, no de uno por sesión.
- Cada actualización pasa de unos 93 ms a 27 ms, un 1,3 % de un núcleo.

## 2026-12-06 · v4.1 — subir con las flechas
- Al subir, la pantalla vuelve a mostrar los títulos y resúmenes de arriba (no se pueden elegir, por eso quedaban escondidos tras bajar).
- Las teclas se leen completas aunque lleguen partidas (Esc y luego [A, que antes se tomaba como «volver») o varias juntas al mantener una flecha.
- Mover el cursor ya no redibuja la pantalla por cada tecla: responde rápido aunque se mantenga apretada la flecha.

## 2026-12-06 · v4 — sesiones y agentes más fáciles de leer (`versiones/panel-360-v3-20261206.py` es la anterior)
- Sesión: resumen en filas (carpeta, costo, agentes, recursos); los agentes terminados se agrupan por tarea (el código tipo `MIN-224` de su descripción), con una línea por grupo con estados, duración y costo total; columnas con encabezado (terminó, duró, costo) y color por tipo de agente.
- Los procesos se pliegan: se ven los 5 que más consumen y Enter muestra todos.
- Agente: ficha con estado, horario, costo, modelo y quién lo lanzó; nueva sección «Mismo trabajo» con los otros agentes de la misma tarea; la instrucción sin marcas de markdown; nueva sección «Resultado que entregó» (su último mensaje).

## 2026-12-06 · v3 — portada compacta y carpeta propia
- La portada cabe sin scroll en unas 30 filas: tres columnas desde 116 de ancho, con títulos, pie y secciones más cortos.
- Tailnet y Más consumo quedan como resumen en la portada; las listas completas se abren con `t` y `p`.
- El proyecto pasa a `~/patzcode/panel/`, con `instalar.sh`, documentación y versiones anteriores en `versiones/`.

## 2026-12-06 · v2 — Panel 360 (`versiones/panel-360-v1-20261206.py`)
- Une `panel` y `agentes` en un solo comando; `agentes` queda como alias.
- Agrega la columna Equipo con los datos de fastfetch, la tailnet de Tailscale con ficha por dispositivo y los procesos con ficha propia.
- Shell y terminal se detectan subiendo por los procesos padre, porque fastfetch ve al script como padre.

## 2026-12-04 · v1 — dos comandos separados
- `panel` (`versiones/panel-original-20261206.py`): límites, tokens de hoy, sistema y procesos.
- `agentes` (`versiones/agentes-original-20261206.py`): explorador de sesiones, subagentes, procesos y costos.
