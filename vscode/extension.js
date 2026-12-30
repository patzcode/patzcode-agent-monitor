// Panel 360 para VS Code: lanza «panel --serve» (los mismos datos que el comando de terminal)
// y los muestra en una vista lateral y en la barra de estado. No usa funciones de IA. Lo único que usa
// internet son los tableros de Linear (linear.js), ClickUp (clickup.js) y GitHub (github.js), y solo si conectas su API key.
const vscode = require('vscode');
const cp = require('child_process');
const { herdrBin } = require('./herdrenv');
const limits = require('./limits');
const fs = require('fs');
const os = require('os');
const path = require('path');
const linear = require('./linear');
const clickup = require('./clickup');
const github = require('./github');
const restart = require('./restart');
const updates = require('./updates');
const version = require('./version');
const newsession = require('./newsession');
const agentpick = require('./agentpick');
const adjuntos = require('./adjuntos');
const vscodemem = require('./vscodemem');

let proc = null, buf = '', last = null, view = null, status = null, sysStatus = null;
let dash = null, sesPanel = null;
let restartTimer = null, backoff = 2000, stopping = false, lastError = '';

// ── Cómo se lanza panel.py ────────────────────────────────────────────────────────────────
// Viene dentro de la extensión (server/panel.py) y se ejecuta con un Python 3.9+ que tenga psutil:
// el de panel360.python, el entorno propio de la extensión (si se preparó) o el del sistema.
const ENV = { PYTHONUNBUFFERED: '1', PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
const WIN = process.platform === 'win32';
const expand = p => p.replace(/^~(?=[\\/]|$)/, os.homedir());
const venvDir = () => path.join(extCtx.globalStorageUri.fsPath, 'python');
const venvPython = () => path.join(venvDir(), WIN ? 'Scripts' : 'bin', WIN ? 'python.exe' : 'python');
let runner = null;  // { exe, pre: [...] } : el comando que lanza panel.py (o el que configuró el usuario)
let setupTerm = null;

function probe(exe, pre) {
  return new Promise(res => cp.execFile(exe, [...pre, '-c', 'import sys\ntry:\n import psutil; p=1\nexcept Exception: p=0\nprint(int(sys.version_info[:2]>=(3,9)), p)'],
    { timeout: 8000, windowsHide: true }, (err, out) => {
      if (err) return res(null);
      const [ok, ps] = String(out).trim().split(' ');
      res({ exe, pre, ok: ok === '1', psutil: ps === '1' });
    }));
}

// Devuelve { exe, pre, script } listo para lanzar, o { problem } si falta Python o psutil.
async function resolveRunner() {
  const conf = vscode.workspace.getConfiguration('panel360');
  const custom = (conf.get('command') || '').trim();
  const script = path.join(extCtx.extensionPath, 'server', 'panel.py');
  const py = (conf.get('python') || '').trim();
  if (custom && !/\.py$/i.test(custom)) return { exe: expand(custom), pre: [], script: null };
  const target = custom ? expand(custom) : script;
  const cands = [];
  if (py) cands.push([expand(py), []]);
  if (fs.existsSync(venvPython())) cands.push([venvPython(), []]);
  if (WIN) cands.push(['py', ['-3']], ['python', []], ['python3', []]);
  else cands.push(['python3', []], ['python', []]);
  let firstOk = null;
  for (const [exe, pre] of cands) {
    const r = await probe(exe, pre);
    if (!r || !r.ok) continue;
    if (r.psutil) return { exe, pre, script: target };
    firstOk = firstOk || r;
  }
  return { problem: firstOk ? 'psutil' : 'python', python: firstOk };
}

async function needsSetup(r) {
  const msg = r.problem === 'python'
    ? 'Panel 360 necesita Python 3.9 o más nuevo y no lo encontró. Instálalo o indica su ruta en el ajuste panel360.python.'
    : 'Panel 360 necesita el paquete psutil de Python. Puede prepararle un entorno propio (descarga psutil de PyPI con pip, en una terminal que verás).';
  failed(msg);
  if (status) status.command = 'panel360.setupPython';
  const acts = r.problem === 'python' ? ['Descargar Python', 'Elegir ruta'] : ['Preparar entorno', 'Elegir ruta'];
  const a = await vscode.window.showWarningMessage(msg, ...acts);
  if (a === 'Preparar entorno') setupPython(r.python);
  if (a === 'Descargar Python') vscode.env.openExternal(vscode.Uri.parse('https://www.python.org/downloads/'));
  if (a === 'Elegir ruta') vscode.commands.executeCommand('workbench.action.openSettings', 'panel360.python');
}

// Crea un entorno virtual en el almacenamiento de la extensión e instala psutil, a la vista, en una terminal.
async function setupPython(found) {
  if (!found) { const r = await resolveRunner(); if (!r.problem) return start(); found = r.python; }
  if (!found) return needsSetup({ problem: 'python' });
  fs.mkdirSync(extCtx.globalStorageUri.fsPath, { recursive: true });
  // Lo hace Python mismo (sin sintaxis de shell): igual en bash, zsh, PowerShell o cmd.
  const code = [
    'import os, subprocess, sys, venv',
    'd, py = sys.argv[1], sys.argv[2]',
    'print("Panel 360: preparando un entorno de Python en", d)',
    'try:',
    '    venv.create(d, with_pip=True, clear=True)',
    '    subprocess.check_call([py, "-m", "pip", "install", "--disable-pip-version-check", "psutil"])',
    '    print("\\nListo. Puedes cerrar esta terminal: Panel 360 se reinicia solo.")',
    'except Exception as e:',
    '    print("\\nNo se pudo:", e)',
    '    if sys.platform.startswith("linux"):',
    '        print("En Debian/Ubuntu instala python3-venv (o directamente python3-psutil) con apt y vuelve a intentarlo.")',
    'input("\\nEnter para cerrar ")',
  ].join('\n');
  if (setupTerm) try { setupTerm.dispose(); } catch (_) {}
  setupTerm = vscode.window.createTerminal({ name: 'Panel 360 · preparar Python', iconPath: new vscode.ThemeIcon('tools'),
    shellPath: found.exe, shellArgs: [...found.pre, '-c', code, venvDir(), venvPython()] });
  setupTerm.show();
}

async function start() {
  stopping = false; buf = ''; clearTimeout(restartTimer);
  const r = await resolveRunner();
  if (stopping) return;
  if (r.problem) { runner = null; return needsSetup(r); }
  runner = r;
  if (status) status.command = 'workbench.view.extension.panel360';
  const cmd = r.exe, args = [...r.pre, ...(r.script ? [r.script] : []), '--serve'];
  let p, stderr = '', done = false;
  try {
    p = cp.spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, ...ENV } });
  } catch (e) { return failed(`No se pudo iniciar ${cmd}: ${e.message}`); }
  proc = p;
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', chunk => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      try { onData(JSON.parse(line)); } catch (_) { /* línea incompleta o ajena */ }
    }
  });
  p.stderr.on('data', c => { stderr = (stderr + c).slice(-2000); });
  p.stdin.on('error', () => {});
  const ended = (why) => {
    if (done) return; done = true;
    if (proc === p) proc = null;
    if (stopping || p.stoppedOnPurpose) return;  // lo cerramos nosotros (reiniciar, recargar): no es una caída
    const tail = stderr.trim().split('\n').pop() || '';
    failed(`${why}${tail ? ' — ' + tail : ''}`);
    restartTimer = setTimeout(start, backoff);
    backoff = Math.min(backoff * 2, 60000);
  };
  p.on('error', e => ended(`No se pudo iniciar ${cmd}: ${e.message}`));
  p.on('exit', code => ended(`El panel se detuvo (código ${code})`));
  pace();
}

function stop() {
  stopping = true;
  clearTimeout(restartTimer);
  if (proc) { proc.stoppedOnPurpose = true; try { proc.kill(); } catch (_) {} proc = null; }
}

function send(cmd) { if (proc && proc.stdin.writable) proc.stdin.write(cmd + '\n'); }
// Con la vista abierta se actualiza cada 3 s; cerrada, solo la barra de estado cada 5 s (los dos se configuran).
const cfg = () => vscode.workspace.getConfiguration('panel360');
function pace() {
  const on = (view && view.visible) || (dash && dash.visible) || (sesPanel && sesPanel.visible);
  send(on ? `fast ${cfg().get('refresh.visible', 3)}` : `slow ${cfg().get('refresh.hidden', 5)}`);
}

// Preferencias que usan las vistas: secciones ocultas, umbrales de color y sesiones detenidas de herdr
function prefs() {
  const c = cfg();
  return { hidden: c.get('sidebar.hidden', []), warn: c.get('thresholds.warn', 60), bad: c.get('thresholds.bad', 85),
           showStopped: c.get('herdr.showStopped', true), colors: c.get('colors', 'theme') };
}

// Aviso al pasar el % elegido del bloque de 5 h o de la semana: una vez por periodo (se reconoce por su hora de reinicio)
const alerted = new Set();

// ── Aviso cuando un agente espera una respuesta o una confirmación ────────────────────────
// Se mira cada lectura: agentes de herdr en «blocked» (panel.py ya lo alinea con el estado de Claude Code) y
// sesiones de Claude Code en «waiting» que no corren dentro de herdr. Se avisa al entrar en espera, una vez por
// espera, y solo si se ve en dos lecturas seguidas (evita parpadeos). Con varias ventanas abiertas avisa una sola:
// la primera que crea el archivo de marca del agente (creación exclusiva, vale 20 s).
let waitSeen = new Set(), waitNotified = new Set();
function waiting(d) {
  const out = [];
  for (const h of d.herdr || []) if (h.running) for (const a of h.agents) if (a.status === 'blocked')
    out.push({ key: `h:${h.name}:${a.pane}`, who: a.title, where: `herdr ${h.name}`, go: () => attachHerdr(h.name, a.pane),
      // ya lo estás mirando: la terminal de esa sesión está activa y herdr tiene ese agente en primer plano
      here: async () => a.focused && (vscode.window.activeTerminal || {}).name === `herdr · ${h.name}` });
  for (const x of d.sessions || []) if (x.status === 'waiting' && !x.herdr)
    out.push({ key: `c:${x.id}`, who: x.name, where: x.cwd || 'Claude Code', what: x.waiting_for, go: () => goSession(x.id),
      here: async () => { const t = vscode.window.activeTerminal; return !!t && (await terminalOf(x.pid)) === t; } });
  return out;
}
function firstWindow(key) {
  try {
    const dir = path.join(extCtx.globalStorageUri.fsPath, 'avisos');
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, require('crypto').createHash('sha1').update(key).digest('hex').slice(0, 16));
    try { if (Date.now() - fs.statSync(f).mtimeMs < 20000) return false; fs.unlinkSync(f); } catch (_) { /* no existe */ }
    fs.closeSync(fs.openSync(f, 'wx'));
    return true;
  } catch (_) { return false; }  // otra ventana lo creó en el mismo instante
}
// Una ventana remota (p. ej. desde el Mac por SSH) en primer plano deja una marca en este equipo: mientras sea
// reciente estás trabajando desde otro lado y las notificaciones de escritorio de aquí no las verías: se omiten.
const REMOTE_MARK = path.join(os.homedir(), '.cache', 'panel360', 'foco-remoto');
const REMOTE_FRESH = 10 * 60 * 1000;
function markRemoteFocus() {
  if (!vscode.env.remoteName || !vscode.window.state.focused) return;
  try { fs.mkdirSync(path.dirname(REMOTE_MARK), { recursive: true }); fs.writeFileSync(REMOTE_MARK, String(Date.now())); } catch (_) {}
}
function remoteInUse() {
  try { return Date.now() - fs.statSync(REMOTE_MARK).mtimeMs < REMOTE_FRESH; } catch (_) { return false; }
}
let sysNotifId = '';  // se reemplaza la anterior: en la bandeja de Ubuntu queda a lo más una
function systemNotify(title, body) {
  if (!cfg().get('alerts.system', true) || vscode.window.state.focused || vscode.env.remoteName) return;  // con VS Code a la vista basta su aviso
  if (process.platform === 'linux') {
    if (remoteInUse()) return;
    const args = ['-a', 'Panel 360', '-u', 'critical', '-i', 'dialog-question', '-p'];
    if (sysNotifId) args.push('-r', sysNotifId);
    cp.execFile('notify-send', [...args, title, body], (e, out) => { if (!e) sysNotifId = String(out).trim(); });
  }
  if (process.platform === 'darwin') cp.execFile('osascript', ['-e', `display notification ${JSON.stringify(body)} with title ${JSON.stringify(title)}`], () => {});
}
// Sin aviso si ya estás frente a ese agente: esta ventana de VS Code en primer plano y su terminal activa. Esa
// ventana se queda con la marca del aviso; las demás esperan un poco para darle prioridad y así no avisan ellas.
async function notifyWaiting(w) {
  const focused = vscode.window.state.focused;
  let here = false;
  try { here = focused && await w.here(); } catch (_) {}
  if (!focused) await new Promise(r => setTimeout(r, 1500));
  if (!firstWindow(w.key) || here) return;
  const msg = `«${w.who}» te está esperando${w.what ? ` (${w.what})` : ''} · ${w.where}`;
  systemNotify('Un agente te está esperando', msg);
  vscode.window.showWarningMessage(msg, 'Ir al agente').then(a => a && w.go());
}
let waitList = [];
// Clic en «N esperando» (barra de estado) o comando: ir al agente que espera; si son varios, se elige
async function goWaiting() {
  if (!waitList.length) return vscode.commands.executeCommand('workbench.view.extension.panel360');
  if (waitList.length === 1) return waitList[0].go();
  const pick = await vscode.window.showQuickPick(waitList.map(w => ({ label: `$(bell-dot) ${w.who}`, description: w.where, detail: w.what || undefined, w })),
    { title: 'Agentes que te esperan', placeHolder: 'Elige a cuál ir' });
  if (pick) pick.w.go();
}
function checkWaiting(d) {
  const now = waiting(d), keys = new Set(now.map(w => w.key));
  waitList = now;
  waitNotified = new Set([...waitNotified].filter(k => keys.has(k)));  // al salir de la espera se puede volver a avisar
  if (cfg().get('alerts.waiting', true)) for (const w of now) {
    if (!waitSeen.has(w.key) || waitNotified.has(w.key)) continue;
    waitNotified.add(w.key);
    notifyWaiting(w);
  }
  waitSeen = keys;
  return now.length;
}
function checkAlerts(d) {
  const limit = cfg().get('alerts.limit', 0);
  if (!limit) return;
  for (const [k, name] of [['five_hour', 'del bloque de 5 h'], ['seven_day', 'de la semana']]) {
    const l = d.claude.limits[k];
    if (!l || l.pct < limit || l.resets_in == null) continue;
    const id = `${k}:${Math.round((Date.now() / 1000 + l.resets_in) / 900)}`;
    if (alerted.has(id)) continue;
    alerted.add(id);
    vscode.window.showWarningMessage(`Claude Code: vas en ${l.pct}% ${name} (se reinicia en ${dur(l.resets_in)}).`, 'Ver el panel')
      .then(a => a && openDash());
  }
}

function failed(msg) {
  lastError = msg;
  if (status) {
    status.text = '$(warning) Panel 360';
    status.tooltip = msg;
    status.backgroundColor = undefined;
  }
  post({ type: 'error', msg });
}

function onData(d) {
  if (d.error) return failed(`Error leyendo datos: ${d.error}`);
  backoff = 2000; lastError = ''; last = d;
  checkAlerts(d);
  d._waiting = checkWaiting(d);
  updateStatus(d);
  restart.onData();
  d.updates = updates.state();
  post({ type: 'data', d });
}

function post(msg) {
  if (view && view.visible) view.webview.postMessage(msg);
  if (dash && dash.visible) dash.webview.postMessage(msg);
  if (sesPanel && sesPanel.visible && msg.type === 'data') sesPanel.webview.postMessage(msg);
}

const money = c => c >= 100 ? '$' + Math.round(c).toLocaleString('en-US') : '$' + c.toFixed(2);
function dur(s) {
  if (s == null) return '';
  s = Math.max(0, Math.round(s));
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor(s % 86400 / 3600)}h`;
}

// «2.2 MB/s» → «2.2M»: más corto para la barra de estado
const rate = s => String(s).replace(/\s+/g, '').replace(/B(\/s)?$/, '').replace(/^(\d+(\.\d+)?)$/, '$1B');

function updateSysStatus(d) {
  if (!sysStatus) return;
  const conf = vscode.workspace.getConfiguration('panel360');
  const items = conf.get('statusBar.system', ['cpu', 'temp', 'mem', 'net']);
  if (!items.length) { sysStatus.hide(); return; }
  const s = d.sistema, parts = [];
  if (items.includes('cpu')) parts.push(`$(pulse) ${Math.round(s.cpu)}%` + (items.includes('temp') && s.temp ? ` ${Math.round(s.temp)}°` : ''));
  else if (items.includes('temp') && s.temp) parts.push(`$(flame) ${Math.round(s.temp)}°`);
  if (items.includes('mem')) parts.push(`$(server) ${Math.round(s.mem)}%`);
  if (items.includes('swap') && s.swap != null) parts.push(`swap ${Math.round(s.swap)}%`);
  if (items.includes('disk')) parts.push(`$(database) ${Math.round(s.disk)}%`);
  if (items.includes('net') && s.net) parts.push(`$(arrow-down)${rate(s.net[0])} $(arrow-up)${rate(s.net[1])}`);
  sysStatus.text = parts.join('  ');
  const hot = s.cpu >= 85 || s.mem >= 90 || (s.temp && s.temp >= 90);
  sysStatus.backgroundColor = hot ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
  const md = new vscode.MarkdownString(undefined, true);
  md.appendMarkdown(`**Sistema**\n\n| | |\n|---|---|\n`);
  md.appendMarkdown(`| CPU | ${Math.round(s.cpu)}%${s.temp ? ` · ${Math.round(s.temp)}°C` : ''} |\n`);
  md.appendMarkdown(`| Memoria | ${Math.round(s.mem)}% de ${s.mem_total} |\n`);
  if (s.swap != null) md.appendMarkdown(`| Swap | ${Math.round(s.swap)}% · ${s.swap_used} |\n`);
  md.appendMarkdown(`| Disco / | ${Math.round(s.disk)}% · ${s.disk_free} libre |\n`);
  if (s.net) md.appendMarkdown(`| Red | ↓ ${s.net[0]}/s · ↑ ${s.net[1]}/s |\n`);
  if (d.top && d.top.length) md.appendMarkdown(`\nMás consumo: ${d.top.slice(0, 3).map(p => `${p.name} ${p.cpu.toFixed(0)}%`).join(' · ')}\n`);
  md.appendMarkdown('\nClic para ver los procesos.');
  sysStatus.tooltip = md;
  sysStatus.show();
}

function updateStatus(d) {
  updateSysStatus(d);
  hasHerdr = !!d.herdr_version; if (showHerdrBtn) showHerdrBtn();
  if (!status) return;
  const c = d.claude, five = c.limits.five_hour, week = c.limits.seven_day;
  const parts = [];
  parts.push((c.working ? `$(play) ${c.working}` : '$(circle-outline) 0') + (c.running ? ` · ${c.running} sub` : ''));
  parts.push(d.partial ? '$…' : money(c.cost_today));  // «partial»: el primer paquete, sin costos todavía
  if (five) parts.push(`5h ${five.pct}%`);
  if (d._waiting) parts.unshift(`$(bell-dot) ${d._waiting} esperando`);
  status.text = parts.join(' · ');
  status.command = d._waiting ? 'panel360.goWaiting' : 'workbench.view.extension.panel360';
  status.backgroundColor = d._waiting || (five && five.pct >= 85) ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
  const md = new vscode.MarkdownString(undefined, true);
  md.appendMarkdown('**Panel 360**\n\n');
  md.appendMarkdown(`| | |\n|---|---|\n`);
  md.appendMarkdown(`| Sesiones trabajando | ${c.working || 0} de ${d.sessions.length} abiertas |\n| Subagentes corriendo | ${c.running} |\n`);
  md.appendMarkdown(`| Costo | ${d.partial ? 'calculando…' : `${money(c.cost_today)} hoy · ${money(c.cost_7d)} en 7 días`} |\n`);
  if (five) md.appendMarkdown(`| Bloque 5h | ${five.pct}% · se reinicia en ${dur(five.resets_in)} |\n`);
  if (week) md.appendMarkdown(`| Semana | ${week.pct}% · se reinicia en ${dur(week.resets_in)} |\n`);
  const s = d.sistema;
  md.appendMarkdown(`| Sistema | CPU ${Math.round(s.cpu)}%${s.temp ? ` ${Math.round(s.temp)}°C` : ''} · memoria ${Math.round(s.mem)}% |\n`);
  md.appendMarkdown(d._waiting ? `\nClic: ir ${d._waiting === 1 ? 'al agente que te espera' : 'a uno de los agentes que te esperan'}.` : '\nClic para abrir la vista.');
  status.tooltip = md;
}

class Provider {
  constructor(ctx) { this.ctx = ctx; }
  resolveWebviewView(v) {
    view = v;
    const media = vscode.Uri.joinPath(this.ctx.extensionUri, 'media');
    v.webview.options = { enableScripts: true, localResourceRoots: [media] };
    const nonce = require('crypto').randomBytes(16).toString('base64');
    const css = v.webview.asWebviewUri(vscode.Uri.joinPath(media, 'view.css')), fcss = v.webview.asWebviewUri(vscode.Uri.joinPath(media, 'filter.css'));
    const fjs = v.webview.asWebviewUri(vscode.Uri.joinPath(media, 'filter.js'));
    const js = v.webview.asWebviewUri(vscode.Uri.joinPath(media, 'view.js'));
    v.webview.html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${v.webview.cspSource} 'unsafe-inline'; img-src data:; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="${fcss}"><link rel="stylesheet" href="${css}"></head>
<body data-state="${attr(extCtx.globalState.get('panel360.ui.view'))}"><div id="app"><p class="faint">leyendo registros de Claude Code…</p></div><script nonce="${nonce}" src="${fjs}"></script><script nonce="${nonce}" src="${js}"></script></body></html>`;
    v.webview.onDidReceiveMessage(m => {
      if (m.type === 'ready') { v.webview.postMessage({ type: 'prefs', p: prefs() }); if (last) post({ type: 'data', d: last }); else if (lastError) post({ type: 'error', msg: lastError }); }
      if (m.type === 'terminal') openDash();
      if (m.type === 'uiState' && m.s && typeof m.s === 'object') extCtx.globalState.update('panel360.ui.view', m.s);
      if (m.type === 'session') goSession(m.id);
      if (m.type === 'detail') openSession(m.id);
      if (m.type === 'agent') goSession(sessionOfAgent(m.id));
      if (m.type === 'herdr') attachHerdr(m.name, m.pane);
      if (m.type === 'restart') vscode.commands.executeCommand('panel360.restartSessions');
      if (m.type === 'herdrNew') vscode.commands.executeCommand('panel360.herdrNew');
      if (m.type === 'herdrRemove') vscode.commands.executeCommand('panel360.herdrRemove', m.name);
      if (m.type === 'herdrRename') renamePane(m.name, m.pane, m.label);
      if (typeof m.type === 'string' && m.type.startsWith('bj-')) adjuntos.handle(m, x => v.webview.postMessage(x));
      if (m.type === 'updateNow') vscode.commands.executeCommand((last && (last.herdr || []).some(h => h.running)) ? 'panel360.restartSessions' : 'panel360.installUpdates');
      if (m.type === 'linear') vscode.commands.executeCommand('panel360.linear');
      if (m.type === 'limits') vscode.commands.executeCommand('panel360.connectLimits');
      if (m.type === 'linearKey') vscode.commands.executeCommand('panel360.linearKey').then(() => sendLinear(0));
      if (m.type === 'linearOpen' && /^https:\/\/linear\.app\//.test(m.url)) vscode.env.openExternal(vscode.Uri.parse(m.url));
      clickupMessage(m);
      if (m.type === 'ready') sendLinear();
      if (m.type === 'copy') vscode.env.clipboard.writeText(m.text).then(() => vscode.window.setStatusBarMessage(`$(copy) ${m.text} copiada`, 2500));
    });
    v.onDidChangeVisibility(() => { pace(); if (v.visible) { send('now'); sendLinear(); } });
    v.onDidDispose(() => { if (view === v) view = null; pace(); });
    pace(); send('now');
  }
}

// Resumen de Linear para la vista lateral: cada 2 min mientras se ve (no consulta nada si no hay API key)
async function sendLinear(maxAge) {
  if (!view && !dash) return;
  try { post({ type: 'linear', s: await linear.summary(maxAge) }); } catch (_) {}
  try { post({ type: 'clickup', s: await clickup.summary(maxAge) }); } catch (_) {}
  try { post({ type: 'github', s: await github.summary(maxAge) }); } catch (_) {}
}
// Mensajes de ClickUp desde la vista lateral y el panel completo
function clickupMessage(m) {
  if (m.type === 'clickup') vscode.commands.executeCommand('panel360.clickup');
  if (m.type === 'clickupKey') vscode.commands.executeCommand('panel360.clickupKey').then(() => sendLinear(0));
  if (m.type === 'clickupOpen' && /^https:\/\/app\.clickup\.com\//.test(m.url)) vscode.env.openExternal(vscode.Uri.parse(m.url));
  if (m.type === 'github') vscode.commands.executeCommand('panel360.github');
  if (m.type === 'githubKey') vscode.commands.executeCommand('panel360.githubKey').then(() => sendLinear(0));
  if (m.type === 'githubOpen' && /^https:\/\/github\.com\//.test(m.url)) vscode.env.openExternal(vscode.Uri.parse(m.url));
  if (m.type === 'boardIssue') ({ linear, clickup, github })[m.prov]?.openIssue(m.id);
}
setInterval(() => { if ((view && view.visible) || (dash && dash.visible)) sendLinear(); }, 120000);

// Estado de la interfaz guardado (filtros, vistas, secciones plegadas) para pasarlo a la página al crearla
const attr = v => JSON.stringify(v || {}).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── Configuración: la pestaña lee y escribe los ajustes de VS Code (panel360.*), así los dos quedan iguales ──
const SETTINGS = ['colors', 'refresh.visible', 'refresh.hidden', 'sidebar.hidden', 'alerts.limit', 'alerts.waiting', 'alerts.system', 'updates.check', 'adjuntos.after', 'adjuntos.days', 'herdr.showStopped', 'linear.refresh',
  'thresholds.warn', 'thresholds.bad', 'statusBar.system', 'statusBar.terminal', 'statusBar.rightSidebar', 'statusBar.herdr', 'statusBar.vscodeMemory', 'python'];
function configValues() {
  const c = cfg(), out = {};
  for (const k of SETTINGS) {
    const i = c.inspect(k);
    out[k] = { value: c.get(k), def: i.defaultValue, modified: i.globalValue !== undefined || i.workspaceValue !== undefined };
  }
  return out;
}
async function diagnostics() {
  const ok = (state, text) => ({ state, text });  // state: ok, warn, off
  const herdr = last && last.herdr;
  const tn = last && last.tailnet;
  let lin;
  try { lin = await linear.hasKey() ? ok('ok', 'conectado') : ok('off', 'sin conectar'); } catch (_) { lin = ok('off', 'sin conectar'); }
  let cu;
  try { cu = await clickup.hasKey() ? ok('ok', 'conectado') : ok('off', 'sin conectar'); } catch (_) { cu = ok('off', 'sin conectar'); }
  let gh;
  try { gh = await github.hasKey() ? ok('ok', 'conectado') : ok('off', 'sin conectar'); } catch (_) { gh = ok('off', 'sin conectar'); }
  return [
    ['Extensión', ok('ok', `Panel 360 ${extCtx.extension.packageJSON.version}`)],
    ['Equipo', ok('ok', `${({ linux: 'Linux', darwin: 'macOS', win32: 'Windows' })[process.platform] || process.platform}${vscode.env.remoteName ? ` · remoto (${vscode.env.remoteName})` : ''}`)],
    ['Python con psutil', runner ? ok('ok', runner.exe) : ok('warn', lastError ? 'no encontrado' : 'buscando…')],
    ['Datos del panel', last ? ok('ok', `al día · ${new Date(last.t * 1000).toLocaleTimeString('es-CL')}`) : lastError ? ok('warn', lastError) : ok('warn', 'esperando…')],
    ['Límites 5 h / semana', last && last.claude.limits && last.claude.limits.five_hour ? ok('ok', limits.describe()) : ok('off', limits.describe())],
    ['Claude Code', last && last.claude.version ? ok('ok', `versión ${last.claude.version}`) : ok('off', 'sin datos')],
    ['herdr', herdr && herdr.length ? ok('ok', `${herdr.filter(h => h.running).length} de ${herdr.length} sesiones activas`) : ok('off', 'no instalado o sin sesiones')],
    ['Tailscale', tn && !tn.error ? ok('ok', `${tn.devices.filter(x => x.online).length} de ${tn.devices.length} equipos en línea`) : ok('off', (tn && tn.error) || 'sin datos')],
    ['Linear', lin],
    ['ClickUp', cu],
    ['GitHub', gh],
    ['Otros agentes', last && (last.agents || []).length ? ok('ok', last.agents.map(g => `${g.name}${g.version ? ' ' + g.version : ''}`).join(' · ')) : ok('off', 'ninguno (Codex, Gemini CLI, Copilot CLI, Cursor CLI, OpenCode)')],
  ];
}
async function sendConfig(target) {
  if (!target) return;
  target.webview.postMessage({ type: 'config', values: configValues(), diag: await diagnostics(), updates: updates.state() });
}
function settingsMessage(target, m) {
  if (m.type === 'getConfig') sendConfig(target);
  if (m.type === 'setConfig' && SETTINGS.includes(m.key)) cfg().update(m.key, m.value === null ? undefined : m.value, vscode.ConfigurationTarget.Global);
  if (m.type === 'resetAll') {
    vscode.window.showWarningMessage('¿Volver todos los ajustes de Panel 360 a sus valores por defecto?', { modal: true }, 'Restablecer').then(async a => {
      if (!a) return;
      for (const k of SETTINGS) await cfg().update(k, undefined, vscode.ConfigurationTarget.Global);
      sendConfig(target);
    });
  }
  if (m.type === 'pickPython') {
    vscode.window.showOpenDialog({ canSelectMany: false, openLabel: 'Usar este Python', title: 'Intérprete de Python 3.9+ con psutil' })
      .then(f => f && f[0] && cfg().update('python', f[0].fsPath, vscode.ConfigurationTarget.Global));
  }
  const CMDS = { linear: 'panel360.linear', linearKey: 'panel360.linearKey', linearForget: 'panel360.linearForget', clickup: 'panel360.clickup', clickupKey: 'panel360.clickupKey', clickupForget: 'panel360.clickupForget', github: 'panel360.github', githubKey: 'panel360.githubKey', githubForget: 'panel360.githubForget', setupPython: 'panel360.setupPython', statusline: 'panel360.connectLimits', restart: 'panel360.restart',
    checkUpdates: 'panel360.checkUpdates', installUpdates: 'panel360.installUpdates', restartSessions: 'panel360.restartSessions' };
  if (m.type === 'cmd' && CMDS[m.id]) vscode.commands.executeCommand(CMDS[m.id]).then(() => { sendLinear(0); setTimeout(() => sendConfig(target), 800); });
  if (m.type === 'forgetViews') {
    for (const k of ['panel360.ui.board', 'panel360.ui.clickup', 'panel360.ui.github', 'panel360.ui.dash', 'panel360.ui.view']) extCtx.globalState.update(k, undefined);
    vscode.window.showInformationMessage('Listo: los filtros y vistas guardados se olvidaron. Se nota al volver a abrir cada pestaña.');
  }
  if (m.type === 'vscodeSettings') vscode.commands.executeCommand('workbench.action.openSettings', '@ext:patzcode.panel-360');
}

// El panel completo en una pestaña del editor: resumen, costos (histórico) y uso, con acceso a Linear.
function openDash(tab) {
  if (dash) { dash.reveal(); if (tab) dash.webview.postMessage({ type: 'tab', tab }); return; }
  const media = vscode.Uri.joinPath(extCtx.extensionUri, 'media');
  dash = vscode.window.createWebviewPanel('panel360.dash', 'Panel 360', vscode.ViewColumn.Active,
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
  dash.iconPath = { light: vscode.Uri.joinPath(media, 'icon-light.svg'), dark: vscode.Uri.joinPath(media, 'icon-dark.svg') };
  const nonce = require('crypto').randomBytes(16).toString('base64');
  const css = dash.webview.asWebviewUri(vscode.Uri.joinPath(media, 'dash.css')), fcss = dash.webview.asWebviewUri(vscode.Uri.joinPath(media, 'filter.css'));
  const fjs = dash.webview.asWebviewUri(vscode.Uri.joinPath(media, 'filter.js'));
  const js = dash.webview.asWebviewUri(vscode.Uri.joinPath(media, 'dash.js'));
  const sjs = dash.webview.asWebviewUri(vscode.Uri.joinPath(media, 'settings.js'));
  dash.webview.html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${dash.webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="${fcss}"><link rel="stylesheet" href="${css}"></head><body data-state="${attr(extCtx.globalState.get('panel360.ui.dash'))}"><div id="app"><p style="padding:28px 24px;opacity:.6">Abriendo Panel 360…</p></div><script nonce="${nonce}" src="${fjs}"></script><script nonce="${nonce}" src="${sjs}"></script><script nonce="${nonce}" src="${js}"></script></body></html>`;
  const d = dash;
  d.webview.onDidReceiveMessage(m => {
    if (m.type === 'ready') {
      d.webview.postMessage({ type: 'prefs', p: prefs() });
      if (tab) d.webview.postMessage({ type: 'tab', tab });
      if (last) d.webview.postMessage({ type: 'data', d: last }); else if (lastError) d.webview.postMessage({ type: 'error', msg: lastError });
      sendLinear();
    }
    if (m.type === 'refresh') { send('now'); sendLinear(0); }
    if (m.type === 'session') goSession(m.id);
    if (m.type === 'detail') openSession(m.id);
    if (m.type === 'agent') goSession(sessionOfAgent(m.id));
    if (m.type === 'herdr') attachHerdr(m.name, m.pane);
      if (m.type === 'restart') vscode.commands.executeCommand('panel360.restartSessions');
      if (m.type === 'herdrNew') vscode.commands.executeCommand('panel360.herdrNew');
      if (m.type === 'herdrRemove') vscode.commands.executeCommand('panel360.herdrRemove', m.name);
      if (m.type === 'herdrRename') renamePane(m.name, m.pane, m.label);
      if (m.type === 'updateNow') vscode.commands.executeCommand((last && (last.herdr || []).some(h => h.running)) ? 'panel360.restartSessions' : 'panel360.installUpdates');
    if (m.type === 'linear') vscode.commands.executeCommand('panel360.linear');
    if (m.type === 'linearKey') vscode.commands.executeCommand('panel360.linearKey').then(() => sendLinear(0));
    if (m.type === 'linearOpen' && /^https:\/\/linear\.app\//.test(m.url)) vscode.env.openExternal(vscode.Uri.parse(m.url));
    clickupMessage(m);
    if (m.type === 'copy' && m.text) vscode.env.clipboard.writeText(m.text).then(() => vscode.window.setStatusBarMessage(`$(copy) ${m.text} copiada`, 2500));
    if (m.type === 'uiState' && m.s && typeof m.s === 'object') extCtx.globalState.update('panel360.ui.dash', m.s);
    if (m.type === 'onboarded') extCtx.globalState.update('panel360.onboarded', true);
    settingsMessage(d, m);
  });
  d.onDidChangeViewState(() => { pace(); if (d.visible) { send('now'); sendLinear(); } });
  d.onDidDispose(() => { if (dash === d) dash = null; pace(); });
  pace(); send('now');
}

// Detalle de una sesión de Claude Code en una pestaña (una sola: otra sesión reemplaza a la anterior):
// contexto, tokens, costo y herramientas. Solo cifras y nombres que manda panel.py; nunca el texto de los mensajes.
function openSession(id) {
  const x = last && id && last.sessions.find(s => s.id === id);
  if (!x) return;
  const title = `Sesión · ${x.name}`;
  if (sesPanel) { sesPanel.title = title; sesPanel.webview.postMessage({ type: 'show', id }); sesPanel.reveal(); return; }
  const media = vscode.Uri.joinPath(extCtx.extensionUri, 'media');
  const p = sesPanel = vscode.window.createWebviewPanel('panel360.session', title, vscode.ViewColumn.Active,
    { enableScripts: true, retainContextWhenHidden: false, localResourceRoots: [media] });
  p.iconPath = { light: vscode.Uri.joinPath(media, 'icon-light.svg'), dark: vscode.Uri.joinPath(media, 'icon-dark.svg') };
  const nonce = require('crypto').randomBytes(16).toString('base64');
  const css = p.webview.asWebviewUri(vscode.Uri.joinPath(media, 'dash.css')), js = p.webview.asWebviewUri(vscode.Uri.joinPath(media, 'sesion.js'));
  const fjs = p.webview.asWebviewUri(vscode.Uri.joinPath(media, 'filter.js'));
  p.webview.html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${p.webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="${css}"></head><body data-state="${attr({ id })}"><div id="app"><p style="padding:28px 24px;opacity:.6">Leyendo la sesión…</p></div><script nonce="${nonce}" src="${fjs}"></script><script nonce="${nonce}" src="${js}"></script></body></html>`;
  p.webview.onDidReceiveMessage(m => {
    if (m.type === 'ready') { p.webview.postMessage({ type: 'prefs', p: prefs() }); if (last) p.webview.postMessage({ type: 'data', d: last }); }
    if (m.type === 'session') goSession(m.id);
    if (m.type === 'copy' && m.text) vscode.env.clipboard.writeText(m.text).then(() => vscode.window.setStatusBarMessage(`$(copy) ${m.text} copiada`, 2500));
    if (m.type === 'title' && m.name) p.title = `Sesión · ${m.name}`;
  });
  p.onDidChangeViewState(() => { pace(); if (p.visible && last) p.webview.postMessage({ type: 'data', d: last }); });
  p.onDidDispose(() => { if (sesPanel === p) sesPanel = null; pace(); });
  pace();
}

// Ir a una sesión de Claude Code: su panel en herdr; si no, la terminal de VS Code donde corre (subiendo por sus
// procesos padre hasta el shell de una terminal); si tampoco, copiar el comando para retomarla.
const ppid = pid => new Promise(r => cp.execFile('ps', ['-o', 'ppid=', '-p', String(pid)], { timeout: 2000 }, (e, o) => r(e ? 0 : parseInt(String(o).trim(), 10) || 0)));
async function terminalOf(pid) {
  if (!pid || process.platform === 'win32') return null;
  const shells = new Map();
  for (const t of vscode.window.terminals) { try { const p = await t.processId; if (p) shells.set(p, t); } catch (_) {} }
  for (let p = pid, i = 0; p > 1 && i < 15; i++) { if (shells.has(p)) return shells.get(p); p = await ppid(p); }
  return null;
}
const sessionOfAgent = id => { const x = last && last.sessions.find(s => (s.agents || []).some(a => a.id === id)); return x && x.id; };
async function goSession(id) {
  const x = last && id && last.sessions.find(s => s.id === id);
  if (!x) return;
  if (x.herdr) {
    const h = (last.herdr || []).find(h => h.name === x.herdr), a = h && h.agents.find(a => a.claude === id);
    return attachHerdr(x.herdr, a && a.pane);
  }
  const t = await terminalOf(x.pid);
  if (t) return t.show();
  await vscode.env.clipboard.writeText(x.resume);
  vscode.window.showInformationMessage(`«${x.name}» no corre en herdr ni en una terminal de VS Code. Copié el comando para retomarla: ${x.resume}`);
}

// Mostrar u ocultar: si la vista está a la vista se cierra la barra lateral; si no, se abre en la vista.
// Entra a una sesión de herdr en una terminal del editor (una por sesión; si ya está abierta, la muestra)
// La terminal arranca en la carpeta donde trabaja la sesión (la del agente enfocado), así VS Code muestra esa
// carpeta al lado del título y no la de la ventana. Solo se lee herdr: `--session X agent list`.
function herdrCwd(name) {
  return new Promise(res => cp.execFile(herdrBin(), ['--session', name, 'agent', 'list'], { timeout: 3000 }, (err, out) => {
    try {
      const agents = JSON.parse(out).result.agents || [];
      const a = agents.find(x => x.focused) || agents[0];
      const dir = a && (a.foreground_cwd || a.cwd);
      if (!err && dir && fs.existsSync(dir)) return res(dir);
    } catch (_) { /* sin agentes: se mira el espacio de trabajo */ }
    cp.execFile(herdrBin(), ['--session', name, 'workspace', 'list'], { timeout: 3000 }, (err2, out2) => {
      try {
        const w = JSON.parse(out2).result.workspaces || [];
        const label = String((w.find(x => x.focused) || w[0] || {}).label || '');
        const dir = label.startsWith('~') ? path.join(os.homedir(), label.slice(1)) : label;
        res(!err2 && dir && path.isAbsolute(dir) && fs.existsSync(dir) ? dir : undefined);
      } catch (_) { res(undefined); }
    });
  }));
}

// Única excepción a "solo leer herdr": al hacer clic en un agente se le pide a herdr que lo ponga en foco
// (`--session X agent focus w1:p4`), así la sesión se abre o salta a su tab y panel. Solo cambia qué se ve;
// nunca se envían teclas ni texto a un agente.
function herdrFocus(name, pane) {
  if (!/^w[0-9A-Za-z]+:p[0-9A-Za-z]+$/.test(String(pane || ''))) return Promise.resolve();
  return new Promise(res => cp.execFile(herdrBin(), ['--session', name, 'agent', 'focus', pane], { timeout: 3000 }, () => res()));
}

// Etiqueta de un panel de herdr (`pane rename`): solo cuando el usuario la edita en la lista. Cambia el nombre que se
// muestra (también en el borde del panel en herdr); no envía nada al agente. Vacía, vuelve al nombre automático.
function renamePane(name, pane, label) {
  const ses = ((last && last.herdr) || []).find(h => h.running && h.name === name);
  if (!ses || typeof pane !== 'string' || !/^w\d+:p\d+$/.test(pane) || !ses.agents.some(a => a.pane === pane)) return;
  const text = String(label ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^-+\s*/, '').slice(0, 60);  // sin «-» inicial: herdr lo leería como opción
  const args = ['--session', name, 'pane', 'rename', pane, ...(text ? [text] : ['--clear'])];
  cp.execFile(herdrBin(), args, { timeout: 3000 }, (err, out) => {
    let bad = err && (err.message || 'error');
    try { const j = JSON.parse(out || '{}'); if (j.error) bad = j.error.message || j.error.code; } catch (_) { /* salida no JSON */ }
    if (bad) vscode.window.showWarningMessage(`No se pudo renombrar el panel ${pane} de «${name}»: ${bad}`);
    send('now');
  });
}

async function attachHerdr(name, pane) {
  await herdrFocus(name, pane);
  const title = `herdr · ${name}`;
  const t = vscode.window.terminals.find(x => x.name === title && x.exitStatus === undefined);
  if (t) { t.show(); return; }
  const cwd = await herdrCwd(name);
  vscode.window.createTerminal({ name: title, shellPath: herdrBin(), shellArgs: ['session', 'attach', name], cwd,
    location: vscode.TerminalLocation.Editor, iconPath: new vscode.ThemeIcon('layout'),
    color: new vscode.ThemeColor('terminal.ansiCyan') }).show();  // el ícono de la pestaña toma el color de acento del tema (en PatzCode, su azul o su rojo)
}

async function toggle() {
  if (view && view.visible) await vscode.commands.executeCommand('workbench.action.closeSidebar');
  else await vscode.commands.executeCommand('workbench.view.extension.panel360');
}

let extCtx = null;
// Memoria y swap de VS Code en la barra de estado (cada 5 s; solo Linux)
let memItem = null, memTimer = null;
let hasHerdr = false, showHerdrBtn = null;  // botón de búsqueda de herdr: solo si herdr está instalado
function updateMem() {
  if (!memItem) return;
  if (!vscode.workspace.getConfiguration('panel360').get('statusBar.vscodeMemory', true)) { memItem.hide(); return; }
  let m = null;
  try { m = vscodemem.measure(); } catch (_) {}
  if (!m) { memItem.hide(); return; }
  const gb = b => b >= 2 ** 30 ? (b / 2 ** 30).toFixed(1) + ' GB' : Math.round(b / 2 ** 20) + ' MB';
  const pct = x => x < 10 ? x.toFixed(1) + '%' : Math.round(x) + '%';
  memItem.text = `$(vscode) ${pct(m.memPct)}` + (m.swapTotal ? ` · swap ${pct(m.swapPct)}` : '');
  memItem.backgroundColor = m.memPct >= 25 || m.swapPct >= 50 ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
  const where = vscode.env.remoteName ? `servidor de VS Code en este equipo (${vscode.env.remoteName})` : 'VS Code';
  const md = new vscode.MarkdownString(undefined, true);
  md.appendMarkdown(`**Memoria de ${where}**\n\n| | Memoria | Swap |\n|---|---:|---:|\n`);
  md.appendMarkdown(`| **Total** | **${gb(m.pss)}** · ${pct(m.memPct)} | **${gb(m.swap)}** · ${m.swapTotal ? pct(m.swapPct) : '—'} |\n`);
  for (const [k, g] of m.groups) md.appendMarkdown(`| ${k} (${g.n}) | ${gb(g.pss)} | ${gb(g.swap)} |\n`);
  md.appendMarkdown(`\n${m.n} procesos · % sobre ${gb(m.memTotal)} de memoria y ${gb(m.swapTotal)} de swap. Cuenta lo de VS Code, no lo que corre dentro de las terminales.\n\nClic: explorador de procesos de VS Code.`);
  memItem.tooltip = md;
  memItem.show();
}

function activate(ctx) {
  extCtx = ctx;
  // Bienvenida: se abre sola la primera vez. Quien ya usaba el panel (tiene vistas guardadas) no la ve de nuevo.
  let bienvenida = false;
  if (!ctx.globalState.get('panel360.onboarded')) {
    if (ctx.globalState.get('panel360.ui.view') || ctx.globalState.get('panel360.ui.dash')) ctx.globalState.update('panel360.onboarded', true);
    else { bienvenida = true; setTimeout(() => openDash('inicio'), 1500); }
  }
  if (vscode.env.remoteName) {
    markRemoteFocus();
    const t = setInterval(markRemoteFocus, 60000);
    ctx.subscriptions.push(vscode.window.onDidChangeWindowState(markRemoteFocus), { dispose: () => clearInterval(t) });
  }
  memItem = vscode.window.createStatusBarItem('panel360.vscodeMemory', vscode.StatusBarAlignment.Right, 98);
  memItem.name = 'Panel 360 · memoria de VS Code';
  memItem.command = 'workbench.action.openProcessExplorer';
  updateMem();
  memTimer = setInterval(updateMem, 5000);
  ctx.subscriptions.push(memItem, { dispose: () => clearInterval(memTimer) });
  status = vscode.window.createStatusBarItem('panel360.status', vscode.StatusBarAlignment.Right, 100);
  status.name = 'Panel 360';
  status.text = '$(sync~spin) Panel 360';
  status.command = 'workbench.view.extension.panel360';
  status.show();
  ctx.subscriptions.push(vscode.commands.registerCommand('panel360.goWaiting', goWaiting));
  ctx.subscriptions.push(vscode.commands.registerCommand('panel360.connectLimits', async () => {
    const r = await resolveRunner();
    return limits.connect(ctx, !r.problem && r.script ? { exe: r.exe, pre: r.pre } : null);
  }));
  limits.syncScript(ctx);
  sysStatus = vscode.window.createStatusBarItem('panel360.system', vscode.StatusBarAlignment.Right, 99);
  sysStatus.name = 'Panel 360 · sistema';
  sysStatus.command = 'panel360.openTerminal';
  // Acceso directo a la terminal de VS Code (muestra u oculta el panel de terminales)
  const termBtn = vscode.window.createStatusBarItem('panel360.terminal', vscode.StatusBarAlignment.Left, -1000);
  termBtn.name = 'Panel 360 · terminal';
  termBtn.text = '$(terminal)';
  termBtn.tooltip = 'Mostrar u ocultar la terminal (Ctrl+`)';
  // toggleTerminal de VS Code solo cierra si la terminal tiene el foco; por eso el botón usa togglePanel.
  termBtn.command = 'panel360.toggleTerminal';
  const showTermBtn = () => vscode.workspace.getConfiguration('panel360').get('statusBar.terminal', true) ? termBtn.show() : termBtn.hide();
  showTermBtn();
  linear.register(ctx);
  clickup.register(ctx);
  github.register(ctx);
  linear.onSummary(() => sendLinear());  // el tablero cambió de proyecto o filtros: la barra lateral lo sigue
  clickup.onSummary(() => sendLinear());
  github.onSummary(() => sendLinear());
  restart.register(ctx, { last: () => last, attachHerdr: name => attachHerdr(name) });
  updates.register(ctx, { last: () => last });
  adjuntos.register(ctx);
  // Un solo botón para los tableros: pregunta cuál (Linear, ClickUp o GitHub), conectado o no
  ctx.subscriptions.push(vscode.commands.registerCommand('panel360.boards', async () => {
    const all = [['$(project) Linear', 'panel360.linear', linear], ['$(checklist) ClickUp', 'panel360.clickup', clickup], ['$(github) GitHub', 'panel360.github', github]];
    // Todos en la lista, también los que faltan por conectar (al abrirlos, el tablero muestra cómo conectarlos)
    const keys = await Promise.all(all.map(([, , m]) => m.hasKey().catch(() => false)));
    const pick = await vscode.window.showQuickPick(all.map(([label, id], k) => ({ label, id, description: keys[k] ? 'conectado' : 'sin conectar · ábrelo para conectarlo' })),
      { title: 'Abrir tablero' });
    if (pick) vscode.commands.executeCommand(pick.id);
  }));

  agentpick.register(ctx, { last: () => last, attachHerdr });
  newsession.register(ctx, { last: () => last, attachHerdr: name => attachHerdr(name), inspect: restart.inspect });
  // Mostrar u ocultar la barra lateral derecha (secundaria), donde está el explorador en esta ventana
  const auxBtn = vscode.window.createStatusBarItem('panel360.auxbar', vscode.StatusBarAlignment.Right, -10001);
  auxBtn.name = 'Panel 360 · barra derecha';
  auxBtn.text = '$(layout-sidebar-right)';
  auxBtn.tooltip = 'Mostrar u ocultar la barra lateral derecha (Ctrl+Alt+B)';
  auxBtn.command = 'workbench.action.toggleAuxiliaryBar';
  // Buscar una sesión o un agente de herdr (el mismo buscador que «Ir a un agente de herdr…»), al lado del resumen
  const herdrBtn = vscode.window.createStatusBarItem('panel360.herdrSearch', vscode.StatusBarAlignment.Right, 101);
  herdrBtn.name = 'Panel 360 · buscar en herdr';
  herdrBtn.text = '$(terminal-tmux) herdr';  // con el nombre: una lupa sola se confunde con la búsqueda de VS Code
  herdrBtn.tooltip = 'Buscar una sesión o un agente de herdr';
  herdrBtn.command = 'panel360.herdrGo';
  showHerdrBtn = () => hasHerdr && vscode.workspace.getConfiguration('panel360').get('statusBar.herdr', true) ? herdrBtn.show() : herdrBtn.hide();
  showHerdrBtn();
  ctx.subscriptions.push(herdrBtn);
  const showAuxBtn = () => vscode.workspace.getConfiguration('panel360').get('statusBar.rightSidebar', true) ? auxBtn.show() : auxBtn.hide();
  showAuxBtn();
  ctx.subscriptions.push(
    status, sysStatus, termBtn, auxBtn,
    vscode.commands.registerCommand('panel360.toggleTerminal', async () => {
      // togglePanel usa el estado real del panel de abajo (abierto → lo cierra, cerrado → lo abre),
      // aunque se haya abierto o cerrado por otro lado. Si no hay ninguna terminal, crea una.
      if (!vscode.window.terminals.some(t => t.exitStatus === undefined)) return vscode.commands.executeCommand('workbench.action.terminal.focus');
      await vscode.commands.executeCommand('workbench.action.togglePanel');
    }),
    vscode.window.registerWebviewViewProvider('panel360.view', new Provider(ctx)),
    vscode.commands.registerCommand('panel360.openTerminal', () => openDash()),
    vscode.commands.registerCommand('panel360.openCosts', () => openDash('costos')),
    vscode.commands.registerCommand('panel360.toggle', toggle),
    vscode.commands.registerCommand('panel360.openUsage', () => openDash('uso')),
    vscode.commands.registerCommand('panel360.openSettings', () => openDash('config')),
    vscode.commands.registerCommand('panel360.welcome', () => openDash('inicio')),
    vscode.commands.registerCommand('panel360.restart', () => { stop(); backoff = 2000; start(); }),
    vscode.commands.registerCommand('panel360.setupPython', () => setupPython()),
    vscode.window.onDidCloseTerminal(t => {
      if (t === setupTerm) { setupTerm = null; stop(); backoff = 2000; start(); }  // terminó de preparar Python
    }),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('panel360.command') || e.affectsConfiguration('panel360.python')) { stop(); start(); }
      if (e.affectsConfiguration('panel360.statusBar.terminal')) showTermBtn();
      if (e.affectsConfiguration('panel360.statusBar.rightSidebar')) showAuxBtn();
      if (e.affectsConfiguration('panel360.statusBar.herdr')) showHerdrBtn();
      if (e.affectsConfiguration('panel360.statusBar.vscodeMemory')) updateMem();
      if (e.affectsConfiguration('panel360.statusBar') && last) updateSysStatus(last);
      if (e.affectsConfiguration('panel360.refresh')) pace();
      if (['sidebar.hidden', 'thresholds', 'herdr.showStopped', 'colors'].some(k => e.affectsConfiguration('panel360.' + k))) {
        if (view) view.webview.postMessage({ type: 'prefs', p: prefs() });
        if (dash) dash.webview.postMessage({ type: 'prefs', p: prefs() });
      }
      if (e.affectsConfiguration('panel360') && dash) sendConfig(dash);
    }),
    { dispose: stop },
  );
  start();
  version.register(ctx, { bienvenida, abierta: () => !!view });
}

function deactivate() { stop(); }

module.exports = { activate, deactivate };
