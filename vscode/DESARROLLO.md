# Desarrollo de la extensión

Cómo armarla, instalarla y publicarla. Lo que hace está en el [README](README.md).

## Instalar en este equipo

```bash
~/patzcode/panel/vscode/instalar.sh
```

Arma el `.vsix` y lo instala en dos lugares: en el VS Code de este PC y en su servidor remoto (`~/.vscode-server`), que es el que usa el Mac al conectarse por Remote-SSH. Después recarga cada ventana: «Developer: Reload Window».

Desde el Mac, la extensión corre en este PC, así que muestra los datos de este PC; en la lista de extensiones aparece bajo «SSH: …», no en «Local». Si alguna vez no aparece, vuelve a correr `instalar.sh` en el PC estando conectado.

Para desinstalar: `code --uninstall-extension patzcode.panel-360` (y lo mismo con el `code-server` de `~/.vscode-server` para el remoto).

## Archivos

- `package.json`: lo que la extensión agrega a VS Code (vista, comandos, ajustes, atajos).
- `extension.js`: busca Python, lanza `server/panel.py --serve`, maneja la barra de estado y le pasa los datos a la vista.
- `linear.js`: API de Linear (GraphQL), tablero, detalle, imágenes y resumen de la barra lateral.
- `media/view.js` y `media/view.css`: la vista lateral.
- `media/kanban.js` y `media/kanban.css`: el tablero, la lista, los proyectos, el detalle y el visor.
- `media/vendor/`: marked, DOMPurify y mermaid (11.x, se carga solo cuando una tarea tiene un diagrama) con sus licencias.
- `server/panel.py`: copia de `../panel.py` que arma `empaquetar.py` (no se edita a mano; no va en git).
- `empaquetar.py`: arma el `.vsix` sin herramientas extra. `instalar.sh`: empaqueta e instala en local y remoto.

Los cambios de cada versión están en `../CAMBIOS.md`.

## Publicar

1. Si cambió la interfaz: `python3 ../docs/capturas/generar.py` (datos inventados; nunca capturas de un equipo real).
2. Se hace push **antes** de publicar: el README del Marketplace carga las imágenes de `docs/capturas/` desde la rama
   `main` de este repo.
3. `./publicar.sh` valida con `vsce` y arma el `.vsix` (Node 22 o más nuevo).
4. `git tag vX.Y.Z && git push origin vX.Y.Z`: GitHub Actions arma el `.vsix` y crea la versión en GitHub, con las notas de `CHANGELOG.md`.
5. **Marketplace, la primera vez:** en https://marketplace.visualstudio.com/manage, publisher `patzcode`, se sube el `.vsix`
   a mano. Luego, en **Trusted Publishing → Create**: owner `patzcode`, repositorio `patzcode-agent-monitor`, workflow
   `release.yml`, entorno `marketplace`.
6. **Marketplace, las siguientes:** Actions → **Publicar** → *Run workflow* con la etiqueta, y aprobar el entorno
   `marketplace`. No hay tokens guardados.
7. **Open VSX** (opcional): cuenta en https://open-vsx.org, aceptar el acuerdo, crear el token y el namespace
   (`npx ovsx create-namespace patzcode -p <token>`), y `OVSX_PAT=… ./publicar.sh --openvsx`.
