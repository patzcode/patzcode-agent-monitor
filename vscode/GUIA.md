# Guía de Panel 360

Todo lo que hace la extensión, en detalle. Para empezar, basta el [README](README.md).

- [Qué trae](#qué-trae)
- [Comandos](#comandos)
- [Atajos](#atajos)
- [Ajustes](#ajustes)
- [Compatibilidad](#compatibilidad)
- [Cómo funciona](#cómo-funciona)

## Qué trae

### Vista lateral

Ícono de Panel 360 en la barra de actividad. Muestra lo mismo que la portada de la terminal, en secciones que se pliegan con un clic (VS Code recuerda cuáles dejaste cerradas):

- **Bienvenida:** al instalar, una guía de configuración inicial revisa lo que hay en el equipo y deja conectar los límites de Claude Code, tus tableros y elegir avisos (comando «Bienvenida y configuración inicial»).
- **Resumen a tu gusto:** en el panel completo, arrastra las tarjetas por su título para moverlas, su esquina inferior derecha para cambiar el tamaño, y × las oculta. Solo aparecen las de lo que tienes conectado.
- **Claude Code:** bloque de 5 h y semana; una tablita de hoy y 7 días con costo, tokens, respuestas y salida; modelos usados hoy, caché, sesiones, subagentes y versión. El uso de 5 h y de la semana, y el contexto de cada sesión, solo los entrega Claude Code a su *status line*: si dice «sin datos», el enlace **conectar** (o el comando **Conectar los límites de Claude Code**) instala una que los guarda en `~/.cache/claude-status.d` y respeta la que ya tengas (funciona en Windows, macOS y Linux).
- **Otros agentes de código:** Codex, Gemini CLI, Copilot CLI, Cursor CLI y OpenCode, si están instalados, con lo que cada uno guarda en el equipo (Codex: tokens y uso de 5 h y semana; Gemini: tokens; Copilot: tokens y premium requests; OpenCode: tokens y costo; Cursor: solo sesiones).
- **Sesiones:** cada sesión con su estado, costo de hoy, versión, carpeta y, si corre dentro de herdr, en qué sesión de herdr está. Debajo van los agentes que están corriendo. Clic lleva a esa sesión: su panel en herdr o, si no corre en herdr, la terminal de VS Code donde corre (si no, copia el comando para retomarla); ⧉ copia `claude --resume <id>`.
- **Detalle de una sesión:** ⓘ en la fila abre una pestaña con su contexto (exacto si la *status line* está conectada; si no, estimado), costo, tokens de la sesión y de sus subagentes (entrada, salida, caché escrita y leída), herramientas por tipo y las más usadas, conectores y qué lanzó por la terminal («leer o buscar texto» junta grep, sed, cat…). Solo cifras y nombres de herramientas: nunca el texto de los mensajes.
- **En segundo plano:** sesiones `claude --bg`; clic copia `claude attach <id>`.
- **herdr:** sesiones del multiplexor con sus espacios y agentes. Clic en la sesión la abre en una pestaña de terminal; clic en un agente la abre ya en el tab y el panel de ese agente (pone el agente en foco en herdr, sin enviarle nada); ⧉ copia `herdr session attach <nombre>`.
- **Actualizaciones** (Configuración): si lo activas, busca cada 6 h o cada día si hay una versión nueva de Claude Code o de herdr y te avisa una vez por versión, con «Actualizar y reiniciar». La versión publicada aparece como «→ 2.1.350» al lado de la instalada.
- **Adjuntos:** con VS Code remoto, los agentes no ven el portapapeles ni los archivos de tu equipo. Pega (⌘V / Ctrl+V), arrastra con Shift o elige con el ícono del clip una imagen o archivo en Adjuntos: queda en el equipo de los agentes y su ruta en tu portapapeles, lista para pegar en el chat. Al pasar el mouse por una imagen se ve su vista previa. Al revés también: pide al agente que deje un archivo en esa carpeta y descárgalo a tu equipo con ↓. «galería» abre un panel con todos los adjuntos y miniaturas, agrupados por carpeta. Se borran solos a los 7 días.
- **Buscar y filtrar en herdr:** la lupa del título de herdr, en la vista lateral y en el Resumen, abre un buscador de agentes y sesiones; el embudo de al lado abre un desplegable de filtro: ver solo los que trabajan o esperan y marcar qué sesiones se muestran (lista con casillas, «Todas · Ninguna» y buscador desde 7 sesiones). Lo marcado se aplica con **Aplicar** (o Enter); cerrar o Cancelar lo descarta. El embudo se ve en azul si hay un filtro puesto.
- **Renombrar un agente de herdr:** el ✎ que aparece al pasar el mouse por un agente abre su nombre para editarlo; Enter guarda y Esc cancela. Lo guarda como etiqueta del panel en herdr (también se ve en el borde del panel) y no le envía nada al agente. Vacío, vuelve al nombre automático (el título de su terminal).
- **Ir a un agente desde el teclado:** en la paleta de comandos, «Panel 360: Ir a un agente de herdr…» lista los agentes de cada sesión activa; escribe su nombre, sesión o carpeta y Enter.
- **Nueva sesión de herdr:** el «+» del título de herdr pide el nombre, la carpeta y si abrir Claude Code o solo una terminal, y la abre en una pestaña.
- **Detener o eliminar una sesión de herdr:** el «×» que aparece al pasar el mouse por una sesión. Detener cierra lo que corre dentro y la deja guardada; eliminar además la borra. Siempre pide confirmación.
- **Reiniciar en la versión nueva:** cuando Claude Code o herdr se actualizan, las sesiones siguen en la versión vieja. El comando «Reiniciar sesiones de herdr en la versión nueva» (o «reiniciar…» en la fila Versión) reinicia las sesiones de herdr que elijas: cada Claude vuelve en su panel con su conversación y las mismas opciones con que lo abriste. Solo reinicia las que están libres; las ocupadas esperan en cola. Siempre pide confirmación. Con «Actualizar y reiniciar» corre antes `claude update` y `herdr update` en una terminal a la vista.
- **Linear · en curso:** tus issues en curso, cuántos tienes por hacer y el enlace al tablero.
- **ClickUp · en curso:** lo mismo con tus tareas de ClickUp (aparece al conectar ClickUp).
- **GitHub · en curso:** lo mismo con el Project de GitHub elegido en su tablero (aparece al conectar GitHub).
- **Uso:** tokens por día en cuadritos tipo GitHub, de Claude Code y los demás agentes juntos, las skills y conectores más usados y los programas que los agentes lanzan por la terminal (para ver qué se hace por shell en vez de con un conector).
- **Sistema, Tailnet, Más consumo y Equipo.** Clic en un dispositivo de la tailnet copia su IP.

Botones arriba de la vista: tablero de Linear, uso, panel completo y reiniciar.

### Panel completo en una pestaña

**Panel 360: Abrir el panel completo en una pestaña** (`Ctrl+Alt+Shift+P`) abre una página propia en el editor, con un
encabezado fijo: nombre del equipo y versión de Claude Code, tres pestañas, un botón **Linear** que abre el tablero
(con el número de issues en curso) y ↻. Pestañas:

- **Resumen:** cifras arriba (sesiones trabajando, costo de hoy, bloque de 5 h, semana, tokens de hoy); a la izquierda
  la tabla de sesiones con sus agentes, herdr y las sesiones en segundo plano; a la derecha Linear en curso,
  sistema, más consumo, tailnet y equipo. Clic en una sesión o agente abre su detalle en la terminal.
- **Costos:** el histórico. Hoy, últimos 7 días, mes en curso con proyección, mes anterior y promedio diario; un
  gráfico de costo por día (30 días, 90 días, 1 año o todo, con el valor al pasar el mouse); una tabla por mes
  (costo, tokens, días con uso, promedio) y el costo por modelo en 7 y 30 días. Es el costo estimado con los
  precios de la API según los tokens: no es la factura del plan.
- **Uso:** los cuadritos del último año, de todos los agentes o de uno solo (botones arriba a la derecha); al pasar el mouse por un día
  se ve cuánto aportó cada agente. **Por agente** compara tokens de 7 y 30 días, la parte de cada uno y el costo de 30 días cuando se
  conoce (Claude Code estimado, OpenCode el que informa; los demás no lo guardan). Debajo, las skills y conectores más usados.
  Costos sigue siendo solo de Claude Code.

### Barra de estado

| Dónde | Qué muestra | Clic |
|---|---|---|
| Izquierda | `$(terminal)` | Muestra u oculta el panel de abajo (usa su estado real); si no hay terminales, crea una |
| Derecha | Claude: sesiones trabajando, subagentes, costo de hoy, bloque de 5 h | Abre la vista |
| Derecha | Sistema: CPU y temperatura, memoria, red | Abre los procesos en el panel |
| Derecha | `$(vscode)` % de memoria y de swap que usa VS Code (detalle por tipo de proceso al pasar el mouse) | Abre el explorador de procesos de VS Code |
| Esquina derecha | `$(layout-sidebar-right)` | Muestra u oculta la barra lateral derecha (Ctrl+Alt+B) |

Claude se pone amarillo desde el 85 % del bloque; sistema, con CPU ≥ 85 %, memoria ≥ 90 % o temperatura ≥ 90 °C.

### Tablero de Linear

Se abre en una pestaña con **Panel 360: Tablero de Linear (kanban)** o con el botón de la vista. Arriba eliges con el buscador un proyecto o «Mis issues» (todos los proyectos; los recientes quedan al inicio) y una de tres vistas:

- **Tablero:** una columna por estado. Arrastrar una tarjeta a otra columna cambia su estado en Linear. Las columnas vacías se pliegan en una franja vertical (casilla «plegar vacías») y aceptan tarjetas; clic en el encabezado de una columna la pliega o despliega. El botón **⇅** de cada columna elige el orden de sus tareas: prioridad, actualización, creación, vencimiento, identificador, título o el orden manual de Linear (se recuerda por columna; la lista por estado usa el mismo).
- **Lista:** grupos por estado, plegables. Con un proyecto elegido se puede **agrupar por milestone**, con el avance y la fecha meta de cada uno.
- **Proyectos:** una tarjeta por proyecto con estado, avance, fecha meta, líder, equipos y sus milestones. Clic en un proyecto abre su tablero; clic en un milestone abre la lista filtrada por ese milestone.

Filtros: texto, «solo míos», terminados y cancelados (por defecto, solo los terminados de las últimas 2 semanas), **Estados** (un botón por estado; clic lo oculta o muestra) y **◆ Milestone** (menú con el avance, la fecha y cuántos issues tiene cada uno). Los filtros, la vista y el ancho del detalle se recuerdan.

**Detalle de la tarea:** clic en una tarjeta o fila abre un panel a la derecha (Esc cierra; arrastrar su borde cambia el ancho, doble clic lo devuelve a 480 px). Trae:

- la descripción y los comentarios en **markdown completo** (tablas, listas anidadas, tareas, citas, código, imágenes), con las secciones plegables de Linear (`+++ Título … +++`) y los enlaces a otros issues como etiquetas (clic abre su detalle);
- el estado (se cambia desde ahí), la prioridad, el responsable, las etiquetas, el proyecto, el ciclo, la estimación, el vencimiento y las fechas;
- la tarea padre y las sub-tareas (clic abre su detalle) y los enlaces;
- «abrir en Linear» y «⎇ rama» (copia el nombre de la rama de git).

Clic en una imagen la abre en un **visor** sobre la pestaña: clic en ella alterna ajustar / tamaño real; desde ahí se abre la tarea o la imagen en el navegador.

**Sub-tareas:** cada sub-tarea muestra «↳ tarea principal» y la principal su avance («☑ 2/5»). En la lista van debajo de su tarea principal y «▸ ☑ 2/5» las despliega. En el tablero, **Vista → Sub-tareas** elige: tarjetas aparte, dentro de la principal plegadas, o desplegadas.

Se actualiza solo cada minuto mientras la pestaña está a la vista; ↻ actualiza al tiro, también la tarea abierta, y avisa al terminar. Si el servicio no responde en 20 segundos o no hay conexión, lo dice y deja a la vista lo que había. Las columnas salen de los estados de cada equipo en Linear: si agregas o renombras uno, aparece con ↻ o, solo, en menos de 5 minutos.

### Tablero de ClickUp

El mismo tablero, con tus tareas de ClickUp. Se abre con **Panel 360: Tablero de ClickUp (kanban)**, con el botón **ClickUp** del panel completo o con el ícono de la vista (cuando está conectado). Como ClickUp se organiza distinto que Linear:

- en vez de proyectos eliges con el **buscador** (espacio ▸ carpeta ▸ lista) un **espacio completo**, una **carpeta completa** o una **lista** (las de una carpeta salen como «Carpeta / Lista»), o «Mis tareas» (las tuyas en todos los espacios). Se ven las tareas abiertas y las cerradas de los últimos 30 días. Con muchos espacios, las listas se cargan de a poco en segundo plano y se recuerdan;
- las columnas son los **estados de la lista** (por hacer, en curso, terminado), y arrastrar una tarjeta cambia su estado en ClickUp; en «Mis tareas» solo se puede mover a un estado que exista en la lista de esa tarea;
- una tarea puede tener **varios responsables**: el filtro Responsable los considera a todos y la tarjeta muestra «+N»;
- se agrupa por estado o por lista; no hay milestones ni vista Proyectos;
- el detalle muestra descripción en markdown, sub-tareas, adjuntos y comentarios.

Necesita tu token personal de ClickUp (tu avatar → Settings → Apps → API Token, empieza con `pk_`).

### Tablero de GitHub Projects

El mismo tablero, con tus [Projects de GitHub](https://docs.github.com/issues/planning-and-tracking-with-projects). Se abre con **Panel 360: Tablero de GitHub Projects (kanban)**, con el botón **GitHub** del panel completo o con el ícono de la vista (cuando está conectado):

- el buscador lista los Projects abiertos de tu cuenta y de tus organizaciones;
- las columnas son las opciones del campo **Status** del Project, en su orden; arrastrar una tarjeta cambia ese campo en GitHub;
- **Mis issues y PR** muestra lo abierto asignado a ti (y lo cerrado en los últimos 30 días); ahí, mover un issue a «Cerrado» lo cierra y moverlo a «Abierto» lo reabre (los pull requests no se tocan);
- el detalle muestra la descripción y los comentarios en markdown, con sus imágenes, y los sub-issues;
- **Desarrollo**, en el detalle de un issue: los pull requests que lo cierran con su estado y sus commits, los commits que lo mencionan y los pull requests que solo lo citan. En un pull request, sus commits, los issues que cierra y los **archivos cambiados** (agregado, modificado, borrado o renombrado, con sus líneas). Las imágenes guardadas en un repo privado (por ejemplo `assets/diagrama.svg` en la descripción) se piden por la API con tu token. Clic en un pull request o issue abre su detalle; en un commit, GitHub. Aparece lo que GitHub tiene vinculado: el pull request con `Closes #12` o enlazado a mano, y los commits con `#12` en el mensaje.
- **Pull requests:** la pestaña **⇄ Pull requests** lista los de todos los repos del Project (en «Mis issues», los que te involucran). **Abiertos**, agrupados por cómo va su revisión: cambios pedidos, esperando revisión, aprobados y borradores; **Cerrados**, los más recientes, fusionados o cerrados sin fusionar. Cada fila dice repo y número, rama, checks (✓ ✕ ●), revisores, líneas cambiadas, el issue que cierra y si tiene conflictos; clic abre su detalle. Solo lectura;
- **Repositorio:** filtro para ver los issues (y los pull requests) de uno o varios repos, cuando el Project mezcla varios;
- **Copiar enlace**, en el encabezado del detalle de cualquier tarea (también en Linear y ClickUp): copia su link y el botón confirma con «✓ Copiado»;

Necesita un token personal (classic) de GitHub con los permisos `repo`, `read:org` y `project` (Settings → Developer settings → Personal access tokens). Si tu organización usa SSO, autoriza el token para ella (**Configure SSO → Authorize**).

## Comandos

En la paleta (`Ctrl+Shift+P`, o `Cmd+Shift+P` en Mac) escribe «Panel 360»:

- Abrir adjuntos
- Abrir el panel completo en una pestaña
- Bienvenida y configuración inicial
- Buscar versiones nuevas de Claude Code y herdr
- Conectar ClickUp (token personal)
- Conectar GitHub (token personal)
- Conectar Linear (API key)
- Conectar los límites de Claude Code (status line)
- Configuración
- Desconectar ClickUp (borrar el token)
- Desconectar GitHub (borrar el token)
- Desconectar Linear (borrar la API key)
- Detener o eliminar una sesión de herdr
- Instalar actualizaciones de Claude Code y herdr
- Ir a un agente de herdr…
- Ir al agente que te espera
- Mostrar u ocultar
- Mostrar u ocultar la terminal
- Nueva sesión de herdr
- Preparar Python (instalar psutil en un entorno propio)
- Reiniciar la lectura de datos
- Reiniciar sesiones de herdr en la versión nueva
- Reinicio pendiente: reiniciar ya o dejar de esperar
- Tablero de ClickUp (kanban)
- Tablero de GitHub Projects (kanban)
- Tablero de Linear (kanban)
- Tableros: Linear, ClickUp y GitHub
- Ver costos: histórico por día, mes y modelo
- Ver uso: tokens por día, skills y conectores

## Atajos

| Atajo | Mac | Acción |
|---|---|---|
| `Ctrl+Shift+9` | `Cmd+Shift+9` | Abrir el panel lateral; si ya está a la vista, ocultarlo |
| `Ctrl+Alt+P` | `Cmd+Alt+P` | Mostrar u ocultar el panel lateral |
| `Ctrl+Alt+Shift+P` | `Cmd+Alt+Shift+P` | Abrir el panel completo en una pestaña |

Se cambian en *Preferences: Open Keyboard Shortcuts* buscando "Panel 360".

Funcionan también con el foco en la terminal. Si ya tienes tu propia lista en `terminal.integrated.commandsToSkipShell`, agrégale
`workbench.view.extension.panel360` y `panel360.toggle`: tu lista reemplaza la de la extensión.

## Ajustes

Todos se cambian en la pestaña **⚙ Configuración** del panel completo (o con el ⚙ de la vista lateral), que además
muestra un diagnóstico de Python, herdr, Tailscale, Linear, ClickUp y GitHub. También están en los Ajustes de VS Code, buscando
"Panel 360".

- `panel360.refresh.visible` / `panel360.refresh.hidden`: cada cuántos segundos se actualiza con la vista abierta
  (3 por defecto) y cerrada (5).
- `panel360.colors`: `theme` (por defecto) toma el acento del tema de VS Code (su color de enlaces) para barras, mapa de calor,
  nombres de agentes y enlaces; `brand` usa siempre el azul acero de Panel 360. Si el acento del tema se lee mal sobre el
  fondo (menos de 3:1), se usa el azul acero.
- `panel360.sidebar.hidden`: secciones ocultas en la vista lateral.
- `panel360.alerts.limit`: aviso al pasar ese % del bloque de 5 h o de la semana (apagado por defecto).
- `panel360.alerts.system`: el aviso de un agente que espera también como notificación del sistema cuando VS Code está en segundo plano (sí por defecto).
- `panel360.alerts.waiting`: avisar cuando un agente espera una respuesta o una confirmación, con «Ir al agente» (sí por defecto). Con VS Code en segundo plano también llega una notificación del sistema.
- `panel360.herdr.showStopped`: mostrar las sesiones de herdr detenidas (sí por defecto).
- `panel360.linear.refresh`: cada cuántos segundos se actualizan los tableros de Linear, ClickUp y GitHub (60).
- `panel360.thresholds.warn` / `panel360.thresholds.bad`: desde qué % las barras se ponen amarillas (60) y rojas (85).
- `panel360.statusBar.system`: qué datos del sistema mostrar (`cpu`, `temp`, `mem`, `swap`, `disk`, `net`). Vacío lo oculta.
- `panel360.statusBar.terminal`: botón de terminal (sí por defecto).
- `panel360.statusBar.rightSidebar`: botón de la barra lateral derecha (sí por defecto).
- `panel360.statusBar.herdr`: botón «herdr» para buscar una sesión o un agente de herdr; solo aparece si herdr está instalado (sí por defecto).
- `panel360.statusBar.vscodeMemory`: % de memoria y swap de VS Code (sí por defecto; solo Linux).
- `panel360.python`: intérprete de Python 3.9+ con psutil. Vacío: el entorno propio de la extensión, si lo
  preparaste, o `python3`, `python` o `py` del sistema.
- `panel360.command` (avanzado): otro `panel.py` u otro comando que entienda `--serve`.

## Compatibilidad

| | Linux | macOS | Windows |
|---|:-:|:-:|:-:|
| Sesiones, costos, límites y tableros | ✓ | ✓ | ✓ |
| CPU, memoria, disco y red | ✓ | ✓ | ✓ |
| Pasar archivos a los agentes | ✓ | ✓ | ✓ |
| Temperatura del procesador | ✓ | — | — |
| Memoria que usa VS Code | ✓ | — | — |

### Qué trae cada tablero

| | Linear | ClickUp | GitHub Projects |
|---|:-:|:-:|:-:|
| Tablero y lista | ✓ | ✓ | ✓ |
| Cambiar el estado al arrastrar | ✓ | ✓ | ✓ |
| Detalle con comentarios e imágenes | ✓ | ✓ | ✓ |
| Agrupar por milestone | ✓ | — | ✓ |
| Pull requests y commits del issue | — | — | ✓ |
| Vista de proyectos | ✓ | — | — |

## Cómo funciona

La extensión trae `panel.py` (el mismo programa que la versión de texto) y lo lanza con Python en modo `--serve`. Junta los datos con el mismo código que la terminal y entrega una línea JSON por actualización: cada 3 s con la vista abierta y cada 5 s cerrada (solo la barra de estado); los dos se configuran. Al cerrar VS Code el proceso termina solo. Si se cae, se reinicia esperando cada vez más (hasta 1 minuto); al reiniciar a propósito no se cuenta como caída.

**Privacidad:** todo se lee en tu equipo (los registros de Claude Code en `~/.claude`, los procesos y, si están
instalados, `fastfetch`, `tailscale status` y herdr en modo lectura; lo único que se le pide a herdr es poner en foco el agente en el que haces clic, cambiar la etiqueta de un panel cuando lo renombras y, si tú lo confirmas, reiniciar sus sesiones). No hay telemetría ni se manda nada tuyo a
ningún servidor. El historial de costos queda en `~/.local/share/panel/historia.json`.

**Sin IA:** no usa funciones de IA de VS Code; funciona con `chat.disableAIFeatures` activado.

**Internet:** solo los tableros de Linear, ClickUp y GitHub, la búsqueda de versiones nuevas si la activas en Configuración → Actualizaciones (consulta el número de la última versión en `downloads.claude.ai` y en la API pública de GitHub, sin enviar datos tuyos) y, si lo pides, los actualizadores de cada programa (`claude update`, `herdr update`) y pip con **Preparar entorno** (descarga psutil de PyPI). Los tableros, y solo si conectas una API key personal (Linear → Settings → Security & access → Personal API keys). La key queda en el almacén seguro de VS Code (SecretStorage), no en un archivo. Habla con `api.linear.app`; además descarga las imágenes de las tareas, y la key solo se manda a dominios de Linear (máximo 8 MB por imagen). Lo único que escribe en Linear es el cambio de estado al arrastrar una tarjeta o elegir otro estado en el detalle. ClickUp funciona igual con tu token personal: queda en el almacén seguro, solo se manda a `api.clickup.com` (las imágenes de las tareas se descargan sin él) y lo único que escribe es el cambio de estado. GitHub, igual: el token queda en el almacén seguro y solo se manda a `api.github.com`; las imágenes se descargan sin él (GitHub las entrega con enlaces firmados), y lo único que escribe es el campo Status de un ítem del Project, o cerrar y reabrir un issue en «Mis issues y PR».

El markdown se convierte con [marked](https://github.com/markedjs/marked) y se limpia con [DOMPurify](https://github.com/cure53/DOMPurify) antes de mostrarse. Los bloques ```` ```mermaid ```` se dibujan como diagrama con [mermaid](https://github.com/mermaid-js/mermaid) (modo estricto, con los colores del tema; clic para verlo en grande, «código» para ver el texto). Las tres van dentro de la extensión (`media/vendor/`, con sus licencias); no se descarga nada.
