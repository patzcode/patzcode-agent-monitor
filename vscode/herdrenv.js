// Panel 360 · entorno con el que se levanta un servidor de herdr (reinicio y «+» de la lista de herdr).
//
// La extensión puede correr dentro del servidor remoto de VS Code (Remote-SSH). Si un servidor de herdr se levanta
// con ese entorno, todos sus paneles y agentes lo heredan: SSH_CLIENT/SSH_CONNECTION (agy y otros creen estar en SSH
// y no usan el llavero del sistema, así que piden iniciar sesión), ELECTRON_RUN_AS_NODE=1 (rompe cualquier programa
// Electron que se abra ahí), variables internas VSCODE_* y la carpeta remote-cli de VS Code al principio del PATH; y
// falta el agente SSH del escritorio. Aquí se quitan esas variables y, en Linux con sesión de escritorio, se toman
// del gestor de la sesión de usuario (`systemctl --user show-environment`) las del escritorio: agente SSH, D-Bus,
// pantalla y llavero. Así las sesiones quedan como si se hubieran abierto desde una terminal del escritorio.
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DROP = /^(SSH_CLIENT|SSH_CONNECTION|SSH_TTY|ELECTRON_RUN_AS_NODE|ELECTRON_NO_ATTACH_CONSOLE|VSCODE_.*|APPLICATION_INSIGHTS_.*|BROWSER|TERM_PROGRAM|TERM_PROGRAM_VERSION|GIT_ASKPASS|COLORTERM)$/;
const DESKTOP = ['SSH_AUTH_SOCK', 'DBUS_SESSION_BUS_ADDRESS', 'XDG_RUNTIME_DIR', 'DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY',
  'XDG_CURRENT_DESKTOP', 'XDG_SESSION_TYPE', 'XDG_SESSION_DESKTOP', 'DESKTOP_SESSION', 'GPG_AGENT_INFO', 'GNOME_KEYRING_CONTROL'];

function desktopEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!DROP.test(k) && !/^VSCODE_/.test(k)) env[k] = v;
  env.PATH = String(env.PATH || '').split(path.delimiter).filter(p => p && !/[\\/]\.vscode-server[\\/]|[\\/]\.vscode-remote[\\/]|remote-cli/.test(p)).join(path.delimiter);
  if (process.platform === 'linux') {
    try {
      const out = cp.execFileSync('systemctl', ['--user', 'show-environment'], { timeout: 2000, encoding: 'utf8' });
      for (const line of out.split('\n')) {
        const i = line.indexOf('=');
        if (i <= 0) continue;
        const k = line.slice(0, i);
        let v = line.slice(i + 1);
        if (v.startsWith("$'") || /^'.*'$/.test(v)) continue;  // valores con comillas especiales: se dejan como están
        if (DESKTOP.includes(k)) env[k] = v;
      }
    } catch (_) { /* sin systemd de usuario (por ejemplo un contenedor): basta con quitar lo de VS Code y SSH */ }
  }
  return env;
}

// Ruta de herdr. En Windows el instalador pone en el PATH del usuario una carpeta con la versión, que cambia en cada
// actualización; un VS Code abierto antes de instalar o actualizar no la ve. Por eso, si no está en el PATH, se prueba
// la carpeta fija que deja el instalador (%LOCALAPPDATA%\Programs\Herdr\bin) y la versión más nueva instalada; en
// macOS y Linux, ~/.local/bin y ~/.herdr/bin (un VS Code abierto desde el Dock o el menú no lee el PATH de la shell).
const WIN = process.platform === 'win32';
const EXE = WIN ? ['herdr.exe'] : ['herdr'];
let binCache = { t: 0, v: 'herdr' };
function isFile(f) { try { return fs.statSync(f).isFile(); } catch (_) { return false; } }
function herdrBin() {
  if (Date.now() - binCache.t < 60000) return binCache.v;
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const home = os.homedir();
  if (WIN) {
    const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    dirs.push(path.join(local, 'Programs', 'Herdr', 'bin'));
    const rel = path.join(home, '.herdr', 'packages', 'standalone', 'releases');
    try {
      const vs = fs.readdirSync(rel).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
      for (const v of vs) dirs.push(path.join(rel, v), path.join(rel, v, 'bin'));
    } catch (_) {}
  } else dirs.push(path.join(home, '.local', 'bin'), path.join(home, '.herdr', 'bin'), '/opt/homebrew/bin', '/usr/local/bin');
  let found = '';
  for (const d of dirs) { for (const e of EXE) if (isFile(path.join(d, e))) { found = path.join(d, e); break; } if (found) break; }
  binCache = { t: Date.now(), v: found || 'herdr' };
  return binCache.v;
}
module.exports = { desktopEnv, herdrBin };
