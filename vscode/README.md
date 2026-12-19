<p align="center">
  <img src="https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/docs/capturas/icono.png" width="88" alt="Logo de Panel 360">
</p>

<h1 align="center">Panel 360</h1>

<p align="center">
  <b>Tus agentes de código, su costo y tus tableros, a la vista dentro de VS Code.</b><br>
  Para quien trabaja con varias sesiones de Claude Code a la vez.
</p>

<p align="center">
  <a href="#empezar">Empezar</a> ·
  <a href="#qué-puedes-hacer">Qué puedes hacer</a> ·
  <a href="#privacidad">Privacidad</a> ·
  <a href="https://github.com/patzcode/patzcode-agent-monitor/blob/main/vscode/GUIA.md">Guía completa</a> ·
  <a href="#in-english">English</a>
</p>

![Panel 360 en VS Code: la vista lateral con el uso y las sesiones, y el resumen con agentes, tareas en curso y sistema](https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/docs/capturas/resumen.png)

| Te preguntas… | Panel 360 te muestra |
|---|---|
| ¿Quién está trabajando y quién me espera? | Cada sesión y subagente con su estado, y un aviso cuando uno necesita tu respuesta |
| ¿Cuánto me queda? | El bloque de 5 horas y la semana, con la hora en que se reinician |
| ¿Cuánto llevo gastado? | El costo estimado de hoy, por día, por mes y por modelo |
| ¿Qué sigue? | Tus tareas de Linear, ClickUp o GitHub Projects en un kanban, sin salir del editor |

## Empezar

1. **Instala** la extensión en el equipo donde corre Claude Code. Con Remote-SSH, WSL o contenedores, instálala en el lado remoto.
2. **Abre** el ícono de Panel 360 en la barra de actividad. La primera vez, una guía revisa tu equipo y prepara lo que falte.
3. **Conecta** lo que uses: los límites de Claude Code y tus tableros. Todo es opcional y se cambia después en **Configuración**.

![Guía de bienvenida, con siete pasos: bienvenida, tu equipo, límites, tableros, barra lateral, avisos y listo](https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/docs/capturas/bienvenida.png)

**Necesitas** VS Code 1.90 o más nuevo y Python 3.9 o más nuevo. Si falta el paquete `psutil`, la extensión te ofrece instalarlo en un entorno propio, sin tocar tu Python.

## Qué puedes hacer

### Seguir a tus agentes

- Ver sesiones, subagentes, modelo, versión y costo de hoy, con un clic para ir a cada una.
- Recibir un aviso cuando un agente espera tu respuesta, con un botón para ir a él.
- Ver también Codex, Gemini CLI, Copilot CLI, Cursor CLI y OpenCode, con lo que cada uno guarda en tu equipo.
- Pasar imágenes y archivos a tus agentes aunque trabajes en remoto, y descargar los que ellos te dejen.
- Si usas herdr: buscar, filtrar, abrir, crear y reiniciar sus sesiones.

### Entender el costo

![Pestaña Costos: hoy, últimos 7 días, mes en curso con proyección, gráfico de costo por día y desglose por mes y modelo](https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/docs/capturas/costos.png)

El historial se guarda en tu equipo y sigue ahí aunque Claude Code borre sus registros antiguos. Es una estimación con los precios de la API según los tokens: **no es la factura de tu plan**.

### Trabajar con tus tareas

![Tablero de Linear con columnas por estado y el detalle de una tarea abierto a la derecha](https://raw.githubusercontent.com/patzcode/patzcode-agent-monitor/main/docs/capturas/tablero.png)

Arrastra una tarjeta para cambiar su estado, filtra por responsable, prioridad o etiqueta y lee la tarea completa con su formato, imágenes y comentarios.

| | Linear | ClickUp | GitHub Projects |
|---|:-:|:-:|:-:|
| Tablero y lista | ✓ | ✓ | ✓ |
| Cambiar el estado al arrastrar | ✓ | ✓ | ✓ |
| Detalle con comentarios e imágenes | ✓ | ✓ | ✓ |
| Agrupar por milestone | ✓ | — | ✓ |
| Vista de proyectos | ✓ | — | — |

Cada tablero se conecta con tu token personal, y los permisos que necesita están en la [guía](https://github.com/patzcode/patzcode-agent-monitor/blob/main/vscode/GUIA.md).

## Compatibilidad

| | Linux | macOS | Windows |
|---|:-:|:-:|:-:|
| Sesiones, costos, límites y tableros | ✓ | ✓ | ✓ |
| CPU, memoria, disco y red | ✓ | ✓ | ✓ |
| Pasar archivos a los agentes | ✓ | ✓ | ✓ |
| Temperatura del procesador | ✓ | — | — |
| Memoria que usa VS Code | ✓ | — | — |

## Privacidad

**Sin telemetría y sin funciones de IA.** Lo de tus agentes se lee en tu equipo y no sale de ahí. Solo hay conexión a internet para lo que tú actives:

| Si activas… | Se conecta a | Qué modifica |
|---|---|---|
| Linear | `api.linear.app` y las imágenes de tus tareas | El estado de la tarea que muevas |
| ClickUp | `api.clickup.com` y las imágenes de tus tareas | El estado de la tarea que muevas |
| GitHub | `api.github.com` y las imágenes de tus tareas | El estado de la tarjeta que muevas; en «Mis issues y PR», abre o cierra el issue |
| Buscar versiones nuevas | `downloads.claude.ai` y `api.github.com` | Nada |
| Instalar `psutil` o actualizar Claude Code y herdr | Los servidores de cada programa | Solo ese programa, cuando lo pides |

Tus tokens quedan en el almacén seguro de VS Code, nunca en un archivo, y cada uno se envía solo a su propio servicio.

## Atajos

| Acción | Linux y Windows | Mac |
|---|---|---|
| Mostrar u ocultar la vista lateral | `Ctrl+Alt+P` | `Cmd+Alt+P` |
| Abrir el panel completo | `Ctrl+Alt+Shift+P` | `Cmd+Alt+Shift+P` |

Todo lo demás está en la paleta de comandos: escribe «Panel 360».

## Ayuda

¿Algo no funciona o tienes una idea? [Cuéntalo aquí](https://github.com/patzcode/patzcode-agent-monitor/issues). Los ajustes, los comandos y el detalle de cada función están en la [guía completa](https://github.com/patzcode/patzcode-agent-monitor/blob/main/vscode/GUIA.md).

## In English

Panel 360 keeps your coding agents in sight inside VS Code: active Claude Code sessions and subagents, estimated cost by day, month and model, 5-hour and weekly limits, system load, and kanban boards for Linear, ClickUp and GitHub Projects. It runs on Linux, macOS and Windows and needs Python 3.9+. Agent data is read locally and there is no telemetry; it only goes online for the features you turn on. **The interface is in Spanish.**

---

Las capturas usan datos de ejemplo. Proyecto independiente de [PatzCode](https://github.com/patzcode), sin relación con Anthropic, Linear, ClickUp ni GitHub. Licencia MIT.
