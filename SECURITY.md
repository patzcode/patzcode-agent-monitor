# Seguridad

## Avisar de un problema

Cuéntalo **en privado** desde [Security → Report a vulnerability](https://github.com/patzcode/patzcode-agent-monitor/security/advisories/new),
no en un issue público. Incluye la versión, tu sistema y los pasos para repetirlo. No envíes tokens reales.

Se corrige sobre la última versión publicada.

## Qué protege el diseño

- Los tokens de Linear, ClickUp y GitHub quedan en el almacén seguro de VS Code y cada uno se envía solo a su servicio.
- Los registros de tus agentes se leen en tu equipo. No hay telemetría.
- El contenido de las tareas se limpia con DOMPurify y las vistas usan una política de contenido estricta. Los diagramas mermaid se dibujan en modo estricto y su resultado también pasa por DOMPurify.
- La extensión no tiene dependencias de npm en ejecución; las tres librerías que incluye están en `vscode/media/vendor/`.
- Se publica sin tokens guardados y con aprobación manual.
