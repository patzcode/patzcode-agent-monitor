// Avisos de la propia extensión: «está listo» al instalarla (VS Code la arranca sin abrir nada) y «recarga» al actualizarla
// (la ventana sigue con la versión anterior hasta recargar, y VS Code no siempre lo dice). Solo mira la carpeta de extensiones.
const vscode = require('vscode');
const fs = require('fs'), path = require('path');
const { newer } = require('./updates');

const NOMBRE = /^patzcode\.panel-360-(\d+\.\d+\.\d+)(?:-|$)/;
const CLAVE = 'panel360.instalada';

// Identifica una instalación: la misma versión instalada de nuevo da otra huella
function huella(dir) {
  try {
    const f = path.join(dir, 'package.json'), s = fs.statSync(f);
    return `${JSON.parse(fs.readFileSync(f, 'utf8')).version}@${Math.round(s.birthtimeMs || s.mtimeMs)}`;
  } catch { return ''; }  // a medio copiar o borrada
}

// Carpetas de Panel 360 instaladas, sin las que VS Code ya marcó para borrar
function instaladas(base) {
  let quitar = {};
  try { quitar = JSON.parse(fs.readFileSync(path.join(base, '.obsolete'), 'utf8')) || {}; } catch {}
  try { return fs.readdirSync(base).filter(n => NOMBRE.test(n) && !quitar[n]).map(n => ({ n, v: NOMBRE.exec(n)[1] })); } catch { return []; }
}

// La más nueva que apareció después de arrancar. Las que ya estaban no cuentan: recargar no las activaría (otro perfil)
function nueva(base, actual, vistas) {
  return instaladas(base).filter(x => !vistas.has(x.n) && newer(x.v, actual) && huella(path.join(base, x.n)))
    .reduce((m, x) => !m || newer(x.v, m.v) ? x : m, null);
}

function register(ctx, { bienvenida, abierta }) {
  const dir = ctx.extensionPath, base = path.dirname(dir), propia = NOMBRE.exec(path.basename(dir));
  if (!propia) return;  // en desarrollo corre desde el repositorio
  const actual = propia[1], mia = huella(dir);
  if (mia && ctx.globalState.get(CLAVE) !== mia) {
    ctx.globalState.update(CLAVE, mia);
    if (!bienvenida) {  // la bienvenida ya se abre sola
      const t = setTimeout(async () => {
        if (abierta()) return;
        const r = await vscode.window.showInformationMessage(`Panel 360 ${actual} está listo.`, 'Abrir');
        if (r === 'Abrir') vscode.commands.executeCommand('panel360.view.focus');
      }, 1500);
      ctx.subscriptions.push({ dispose: () => clearTimeout(t) });
    }
  }
  const vistas = new Set(instaladas(base).map(x => x.n));
  const t = setInterval(async () => {
    const x = nueva(base, actual, vistas);
    if (!x) return;
    for (const y of instaladas(base)) vistas.add(y.n);
    ctx.globalState.update(CLAVE, huella(path.join(base, x.n)));  // al recargar no hace falta el «está listo»
    const r = await vscode.window.showInformationMessage(`Se instaló Panel 360 ${x.v}. Esta ventana sigue con la ${actual} hasta que la recargues.`, 'Recargar');
    if (r === 'Recargar') vscode.commands.executeCommand('workbench.action.reloadWindow');
  }, 5000);
  ctx.subscriptions.push({ dispose: () => clearInterval(t) });
}

module.exports = { register, huella, instaladas, nueva };
