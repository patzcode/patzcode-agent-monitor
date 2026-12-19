// Panel 360 · Adjuntos: pasar imágenes y archivos al equipo donde corren los agentes.
//
// Con VS Code remoto (por ejemplo un Mac conectado por SSH), los agentes leen el portapapeles y las rutas del equipo
// remoto, no los del Mac. La sección «Adjuntos» de la vista lateral corre en el equipo de la ventana: lo que se pega
// o arrastra ahí viaja a la extensión (que corre en el remoto) en trozos de 1 MB, cada uno confirmado, y se guarda en
// la carpeta de caché del sistema. Después, según panel360.adjuntos.after, la ruta queda en el portapapeles del
// equipo de la ventana, se escribe en la terminal activa o nada. Se borran solos a los panel360.adjuntos.days días.
// Al revés también: lo que un agente deja en la carpeta (o en una subcarpeta) aparece en la lista y se descarga al equipo de la ventana con ↓.
const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');

function baseDir(name) {
  if (process.platform === 'win32') return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'panel360', name);
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Caches', 'panel360', name);
  return path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'panel360', name);
}
const DIR = baseDir('adjuntos');
const cfg = () => vscode.workspace.getConfiguration('panel360');

// Nombre seguro y fácil de pegar: solo letras, números, puntos, guiones y «_» (una ruta con espacios se corta al
// pegarla en el chat de algunos agentes)
const safeName = n => String(n || 'archivo').normalize('NFC').replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/_+/g, '_')
  .replace(/^[._]+/, '').slice(0, 120) || 'archivo';
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
// La ruta dentro de DIR, sin salirse de la carpeta (los nombres llegan desde la vista). Puede ser «carpeta/archivo»:
// los agentes a veces dejan una carpeta entera. Se comprueba con la ruta real, para que un enlace no lleve afuera.
const inside = name => {
  try {
    const p = path.resolve(DIR, String(name || '')), real = fs.realpathSync(p), root = fs.realpathSync(DIR);
    return real.startsWith(root + path.sep) ? p : null;
  } catch (_) { return null; }
};
// Todos los archivos, también los de subcarpetas (hasta 3 niveles, sin seguir enlaces); el nombre es la ruta relativa con «/»
function walk(dir = DIR, rel = '', depth = 0, out = []) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return out; }
  for (const f of names) {
    try {
      const p = path.join(dir, f), st = fs.lstatSync(p), r = rel ? `${rel}/${f}` : f;
      if (st.isFile()) out.push({ name: r, path: p, size: st.size, mtime: st.mtimeMs });
      else if (st.isDirectory() && depth < 3) walk(p, r, depth + 1, out);
    } catch (_) {}
  }
  return out;
}
// Quita las subcarpetas que quedaron vacías (nunca DIR)
function pruneDirs(dir = DIR) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return; }
  for (const f of names) {
    const p = path.join(dir, f);
    try { if (fs.lstatSync(p).isDirectory()) { pruneDirs(p); fs.rmdirSync(p); } } catch (_) {}
  }
}

function list(n = 8) {
  fs.mkdirSync(DIR, { recursive: true });
  const all = walk().sort((a, b) => b.mtime - a.mtime);
  return { type: 'bj-list', items: all.slice(0, n), count: all.length, total: all.reduce((a, x) => a + x.size, 0), dir: DIR };
}
const IMG = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
function purge() {
  const limit = Date.now() - cfg().get('adjuntos.days', 7) * 864e5;
  for (const f of walk()) { try { if (f.mtime < limit) fs.rmSync(f.path, { force: true }); } catch (_) {} }
  pruneDirs();
}

const ups = new Map();
let lastPost = null;  // la vista lateral: a ella se le avisa cuando cambia la carpeta (un agente deja un archivo)
const DOWN_MAX = 200 * (1 << 20), CHUNK = 1 << 20;
async function handle(m, post, fromGallery) {
  if (!fromGallery) lastPost = post;
  try {
    if (m.type === 'bj-list') post(fromGallery ? galList() : list());
    if (m.type === 'bj-down') {  // descargar al equipo de la ventana: viaja en trozos de 1 MB y la vista lo guarda
      const p = inside(m.name); if (!p) return;
      const size = fs.statSync(p).size;
      if (size > DOWN_MAX) return post({ type: 'bj-down-end', id: m.id, error: `pesa ${(size / (1 << 20)).toFixed(0)} MB; para algo así usa el explorador de VS Code (clic derecho → Descargar)` });
      const fd = fs.openSync(p, 'r'), buf = Buffer.alloc(CHUNK);
      try {
        for (let off = 0; off < size; off += CHUNK) {
          const n = fs.readSync(fd, buf, 0, CHUNK, off);
          post({ type: 'bj-down-chunk', id: m.id, b64: buf.subarray(0, n).toString('base64'), got: off + n, size });
        }
      } finally { fs.closeSync(fd); }
      post({ type: 'bj-down-end', id: m.id, name: path.basename(p).replace(/^\d{8}_\d{6}_/, ''), size });
    }
    if (m.type === 'bj-up-start') {
      fs.mkdirSync(DIR, { recursive: true });
      const file = path.join(DIR, `${stamp()}_${safeName(m.name)}`);
      ups.set(m.id, { fd: fs.openSync(file, 'w'), file, got: 0 });
      post({ type: 'bj-ack', id: m.id, got: 0 });
    }
    if (m.type === 'bj-up-chunk') {
      const u = ups.get(m.id); if (!u) return;
      const b = Buffer.from(m.b64, 'base64'); fs.writeSync(u.fd, b); u.got += b.length;
      post({ type: 'bj-ack', id: m.id, got: u.got });
    }
    if (m.type === 'bj-up-end' || m.type === 'bj-up-cancel') {
      const u = ups.get(m.id); if (!u) return;
      fs.closeSync(u.fd); ups.delete(m.id);
      if (m.type === 'bj-up-cancel') { fs.rmSync(u.file, { force: true }); post(list()); return; }
      post({ type: 'bj-done', id: m.id, file: u.file });
      post(list());
    }
    if (m.type === 'bj-after') {  // al terminar un lote: todas las rutas juntas
      const text = (m.paths || []).join(' '), how = cfg().get('adjuntos.after', 'clip');
      if (!text) return;
      if (how === 'clip') {
        await vscode.env.clipboard.writeText(text);
        vscode.window.setStatusBarMessage(`$(clippy) Ruta copiada: ${m.paths.length === 1 ? path.basename(text) : `${m.paths.length} archivos`}`, 4000);
        post({ type: 'bj-copied', paths: m.paths });
      }
      if (how === 'term' && vscode.window.activeTerminal) post({ type: 'bj-copied', paths: m.paths, term: true });
      if (how === 'term' && vscode.window.activeTerminal) vscode.window.activeTerminal.sendText(`${text} `, false);
    }
    if (m.type === 'bj-copy') { await vscode.env.clipboard.writeText(m.path); vscode.window.setStatusBarMessage(`$(clippy) Ruta copiada: ${path.basename(m.path)}`, 3000); post({ type: 'bj-copied', paths: [m.path] }); }
    if (m.type === 'bj-preview') {  // vista previa: solo imágenes de hasta 8 MB
      const p = inside(m.name), ext = path.extname(String(m.name)).toLowerCase();
      const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' }[ext];
      if (!p || !mime || fs.statSync(p).size > 8 * (1 << 20)) return;
      post({ type: 'bj-preview', name: m.name, url: `data:${mime};base64,${fs.readFileSync(p).toString('base64')}` });
    }
    if (m.type === 'bj-open') {  // en una pestaña de VS Code: imágenes con su visor, el resto con el editor que toque
      const p = inside(m.name); if (!p) return;
      await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(p), { preview: true });
    }
    if (m.type === 'bj-gallery') vscode.commands.executeCommand('panel360.adjuntos');
    if (m.type === 'bj-del') { const p = inside(m.name); if (p && fs.statSync(p).isFile()) { fs.rmSync(p, { force: true }); pruneDirs(); } notify(); }
    if (m.type === 'bj-clear') {
      const a = await vscode.window.showWarningMessage('¿Borrar todos los adjuntos?', { modal: true }, 'Borrar');
      if (a) { for (const f of fs.readdirSync(DIR)) fs.rmSync(path.join(DIR, f), { force: true, recursive: true }); notify(); }
    }
  } catch (e) { post({ type: 'bj-error', text: e.message }); }
}

// Panel central «Adjuntos»: todos los archivos, agrupados por carpeta, con miniaturas de las imágenes. Las miniaturas
// se cargan como recursos de la vista (la carpeta de adjuntos está en localResourceRoots), sin pasar por base64.
let gal = null, extUri = null;
const GAL_MAX = 1000;
function galList() {
  const l = list(GAL_MAX);
  for (const f of l.items) if (IMG.test(f.name) && f.size <= 25 * (1 << 20)) f.src = gal.webview.asWebviewUri(vscode.Uri.file(f.path)).toString();
  l.type = 'bj-gal'; l.max = GAL_MAX;
  return l;
}
function notify() {
  try { if (lastPost) lastPost(list()); } catch (_) {}
  try { if (gal) gal.webview.postMessage(galList()); } catch (_) {}
}
function openGallery() {
  if (gal) return gal.reveal();
  const media = vscode.Uri.joinPath(extUri, 'media');
  fs.mkdirSync(DIR, { recursive: true });
  gal = vscode.window.createWebviewPanel('panel360.adjuntos', 'Adjuntos', vscode.ViewColumn.Active,
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media, vscode.Uri.file(DIR)] });
  gal.iconPath = new vscode.ThemeIcon('file-media');
  const w = gal.webview, nonce = require('crypto').randomBytes(16).toString('base64');
  const u = f => w.asWebviewUri(vscode.Uri.joinPath(media, f));
  w.html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${w.cspSource} data:; style-src ${w.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="${u('adjuntos.css')}"></head>
<body><div id="app"><p class="dim">Leyendo adjuntos…</p></div><script nonce="${nonce}" src="${u('adjuntos.js')}"></script></body></html>`;
  const g = gal, post = x => g.webview.postMessage(x);
  g.webview.onDidReceiveMessage(m => { if (m && typeof m.type === 'string' && m.type.startsWith('bj-')) handle(m, post, true); });
  g.onDidDispose(() => { if (gal === g) gal = null; });
}

function register(ctx) {
  extUri = ctx.extensionUri;
  ctx.subscriptions.push(vscode.commands.registerCommand('panel360.adjuntos', openGallery));
  // Antes se llamaba «Bandeja» y guardaba en …/panel360/bandeja/entrada: lo recibido pasa a la carpeta nueva. Puede
  // haber dos extensiones activándose a la vez (por ejemplo la ventana remota y la local del mismo equipo), así que
  // nunca se borra algo que pueda tener archivos: solo los de prueba («salida») y carpetas ya vacías (rmdir).
  try {
    const old = baseDir('bandeja'), inbox = path.join(old, 'entrada');
    if (fs.existsSync(inbox)) {
      if (!fs.existsSync(DIR)) { fs.mkdirSync(path.dirname(DIR), { recursive: true }); try { fs.renameSync(inbox, DIR); } catch (_) {} }
      if (fs.existsSync(inbox)) for (const f of fs.readdirSync(inbox)) { try { fs.renameSync(path.join(inbox, f), path.join(DIR, f)); } catch (_) {} }
      try { fs.rmdirSync(inbox); } catch (_) {}
    }
    fs.rmSync(path.join(old, 'salida'), { recursive: true, force: true });
    try { fs.rmdirSync(old); } catch (_) {}
  } catch (_) {}
  try { purge(); } catch (_) {}
  // Lo que dejan los agentes (o cualquiera) en la carpeta aparece solo en la vista
  let w = null, tm = null;
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const on = () => { clearTimeout(tm); tm = setTimeout(notify, 400); };
    try { w = fs.watch(DIR, { recursive: true }, on); } catch (_) { w = fs.watch(DIR, on); }  // también las subcarpetas
  } catch (_) {}
  ctx.subscriptions.push({ dispose: () => { clearTimeout(tm); if (w) w.close(); } });
  const t = setInterval(() => { try { purge(); } catch (_) {} }, 6 * 3600e3);
  ctx.subscriptions.push({ dispose: () => clearInterval(t) });
}

module.exports = { register, handle };
