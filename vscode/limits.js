// Panel 360 · conectar los límites de uso de Claude Code (bloque de 5 h y semana) y el contexto de cada sesión.
//
// Claude Code solo entrega esos datos al comando de su status line (por stdin). panel.py los lee de
// ~/.cache/claude-status.d/<sesión>.json, que alguien tiene que escribir. Este módulo instala statusline.py (Python
// estándar, funciona en Windows, macOS y Linux) en ~/.claude/panel360-statusline.py y, tras una confirmación, lo pone
// como status line en ~/.claude/settings.json (con copia de respaldo). Si ya había otra status line, su comando queda en
// texto plano en ~/.claude/panel360-statusline-anterior.txt: el script guarda el JSON y luego la ejecuta, y es la que se
// sigue viendo. «Quitar» la devuelve a settings.json tal cual y borra ese archivo.
const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');

const WIN = process.platform === 'win32';
const CLAUDE = path.join(os.homedir(), '.claude');
const SETTINGS = path.join(CLAUDE, 'settings.json');
const TARGET = path.join(CLAUDE, 'panel360-statusline.py');
const STATUS_DIR = path.join(os.homedir(), '.cache', 'claude-status.d');
const PREV = path.join(CLAUDE, 'panel360-statusline-anterior.txt');
const MARK = 'panel360-statusline.py';
// En Windows Claude Code ejecuta la status line con Git Bash (o PowerShell): rutas con / y sin comillas en el primer término
const fwd = p => p.replace(/\\/g, '/');
const q = p => /\s/.test(p) ? `"${p}"` : p;

function readSettings() {
  try { return JSON.parse(fs.readFileSync(SETTINGS, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return {}; throw new Error(`No pude leer ${SETTINGS}: ${e.message}`); }
}
// Alguna status line ya escribe los datos (la nuestra u otra, como la de quien armó su propio script)
function feeding() {
  try { return fs.readdirSync(STATUS_DIR).some(n => n.endsWith('.json') && Date.now() - fs.statSync(path.join(STATUS_DIR, n)).mtimeMs < 3 * 86400000); }
  catch (_) { return false; }
}
function state() {
  let s;
  try { s = readSettings(); } catch (_) { return { kind: 'error' }; }
  const cmd = (s.statusLine && s.statusLine.command) || '';
  if (cmd.includes(MARK)) return { kind: 'ours', cmd };
  if (feeding()) return { kind: 'feeding', cmd };
  return { kind: cmd ? 'other' : 'none', cmd };
}
// Texto para el diagnóstico
function describe() {
  const st = state();
  return { ours: 'conectados (status line de Panel 360)', feeding: 'llegan por tu status line', other: 'sin datos: tu status line no los guarda', none: 'sin datos: falta la status line', error: 'no pude leer ~/.claude/settings.json' }[st.kind];
}

// Mantiene al día la copia instalada (la ruta del script de la extensión cambia con cada versión; la instalada, no)
function syncScript(ctx) {
  if (state().kind !== 'ours') return;
  try {
    const src = fs.readFileSync(path.join(ctx.extensionPath, 'statusline.py'));
    if (!fs.existsSync(TARGET) || !src.equals(fs.readFileSync(TARGET))) fs.writeFileSync(TARGET, src);
  } catch (_) {}
}

// La status line que había antes de conectar (texto plano, una línea)
function previous() {
  try { return fs.readFileSync(PREV, 'utf8').trim(); } catch (_) { return ''; }
}

function writeSettings(s) {
  if (fs.existsSync(SETTINGS)) fs.copyFileSync(SETTINGS, SETTINGS + '.panel360-antes');
  fs.mkdirSync(CLAUDE, { recursive: true });
  fs.writeFileSync(SETTINGS, JSON.stringify(s, null, 2) + '\n');
}

// python: { exe, pre } del Python que usa el panel (o null)
async function connect(ctx, python) {
  const st = state();
  if (st.kind === 'error') return vscode.window.showErrorMessage(`Panel 360: no pude leer ${SETTINGS}. Revisa que sea JSON válido.`);
  if (st.kind === 'ours') {
    const a = await vscode.window.showInformationMessage('Los límites de Claude Code ya llegan al panel por la status line de Panel 360.', { modal: true },
      'Quitar');
    if (a !== 'Quitar') return;
    const s = readSettings(), prev = previous();
    if (prev) s.statusLine = { ...s.statusLine, command: prev }; else delete s.statusLine;
    writeSettings(s);
    try { fs.unlinkSync(PREV); } catch (_) {}
    return vscode.window.showInformationMessage(prev ? 'Listo: volvió tu status line anterior.' : 'Listo: se quitó la status line de Panel 360.');
  }
  if (st.kind === 'feeding') return vscode.window.showInformationMessage('Los límites ya llegan al panel: tu status line guarda los datos en ~/.cache/claude-status.d.');
  let exe = python && python.exe ? python.exe : (WIN ? 'py' : 'python3'), pre = python && python.exe ? python.pre || [] : (WIN ? ['-3'] : []);
  if (WIN && /\s/.test(exe)) { exe = 'py'; pre = ['-3']; }  // una ruta con espacios no se puede poner primera en PowerShell
  let cmd = [fwd(exe), ...pre, q(fwd(TARGET))].join(' ');
  const a = await vscode.window.showInformationMessage('¿Conectar los límites de Claude Code al panel?', {
    modal: true,
    detail: 'Claude Code solo entrega el uso del bloque de 5 h, de la semana y el contexto de cada sesión a su status line. '
      + `Panel 360 instalará un script en ${TARGET} y lo pondrá como status line en ${SETTINGS} (queda un respaldo en settings.json.panel360-antes). `
      + (st.cmd ? `Tu status line actual se sigue viendo igual: su comando queda en ${PREV} y el script la ejecuta después de guardar los datos. ` : 'Mostrará una línea simple con modelo, carpeta, contexto y uso. ')
      + 'No usa la red. Se aplica a las sesiones de Claude Code que abras o que respondan desde ahora.',
  }, 'Conectar');
  if (a !== 'Conectar') return;
  try {
    fs.mkdirSync(CLAUDE, { recursive: true });
    fs.copyFileSync(path.join(ctx.extensionPath, 'statusline.py'), TARGET);
    if (st.cmd) fs.writeFileSync(PREV, st.cmd + '\n'); else { try { fs.unlinkSync(PREV); } catch (_) {} }
    const s = readSettings();
    s.statusLine = { ...(s.statusLine || {}), type: 'command', command: cmd };
    if (s.statusLine.refreshInterval == null) s.statusLine.refreshInterval = 10;  // sesiones quietas también refrescan
    writeSettings(s);
    vscode.window.showInformationMessage('Listo: los límites aparecerán en cuanto una sesión de Claude Code responda.');
  } catch (e) {
    vscode.window.showErrorMessage(`Panel 360: no pude conectar los límites: ${e.message}`);
  }
}

module.exports = { connect, syncScript, describe, state, previous, PREV };
