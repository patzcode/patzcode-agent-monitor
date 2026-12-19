// Panel 360 · crear una sesión de herdr desde el botón «+» de la lista de herdr.
//
// Otra excepción acotada a «solo leer herdr», siempre por un clic del usuario: pide el nombre, la carpeta y si
// abrir Claude Code; levanta el servidor de esa sesión (`herdr --session X server`), crea su espacio de trabajo en
// la carpeta elegida, arranca Claude en el panel si se pidió (`herdr agent start`) y la abre en una terminal del
// editor. No envía texto a ningún agente.
const vscode = require('vscode');
const cp = require('child_process');
const os = require('os');
const path = require('path');
const { desktopEnv, herdrBin } = require('./herdrenv');

let deps = null;  // { last(), attachHerdr(name) }
const LAST = 'panel360.newSession.last';

const sleep = ms => new Promise(r => setTimeout(r, ms));
function herdr(args, timeout = 8000) {
  return new Promise(res => cp.execFile(herdrBin(), args, { timeout, cwd: os.homedir() }, (err, stdout, stderr) => {
    let json = null;
    try { json = JSON.parse(stdout || stderr || ''); } catch (_) { /* sin JSON */ }
    res({ ok: !err && !(json && json.error), json, text: String(stdout || stderr || (err && err.message) || '') });
  }));
}

const OPEN = [
  { id: 'claude-bypass', label: '$(sparkle) Claude Code · sin pedir permisos', description: '--dangerously-skip-permissions', args: ['--dangerously-skip-permissions'] },
  { id: 'claude', label: '$(sparkle) Claude Code', description: 'pide permiso según tu configuración', args: [] },
  { id: 'shell', label: '$(terminal) Solo terminal', description: 'sin agente', args: null },
];

async function command(ctx) {
  const d = deps.last() || {};
  const taken = new Set((d.herdr || []).map(h => h.name));
  // 1. nombre
  const name = await vscode.window.showInputBox({
    title: 'Nueva sesión de herdr (1/3)', prompt: 'Nombre de la sesión', placeHolder: 'por ejemplo: billing, labs, video',
    validateInput: v => !v.trim() ? 'Escribe un nombre.' : !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(v.trim())
      ? 'Solo letras, números, - y _ (hasta 40, empezando por letra o número).' : taken.has(v.trim()) ? `Ya existe una sesión «${v.trim()}».` : null,
  });
  if (!name) return;
  const n = name.trim();
  // 2. carpeta: las del espacio de trabajo abierto, la carpeta personal o elegir otra
  const folders = (vscode.workspace.workspaceFolders || []).map(f => ({ label: `$(folder) ${f.name}`, description: f.uri.fsPath, dir: f.uri.fsPath }));
  const home = { label: '$(home) Carpeta personal', description: os.homedir(), dir: os.homedir() };
  const other = { label: '$(folder-opened) Elegir otra carpeta…', dir: null };
  const where = await vscode.window.showQuickPick([...folders, home, other], { title: `Nueva sesión «${n}» (2/3)`, placeHolder: 'Carpeta donde trabaja' });
  if (!where) return;
  let dir = where.dir;
  if (!dir) {
    const pick = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: 'Usar esta carpeta', title: `Carpeta de la sesión «${n}»`,
      defaultUri: vscode.Uri.file(os.homedir()) });
    if (!pick || !pick[0]) return;
    dir = pick[0].fsPath;
  }
  // 3. ¿abrir Claude? (la última elección va primero)
  const last = ctx.globalState.get(LAST, 'claude-bypass');
  const opts = [...OPEN].sort((a, b) => (b.id === last) - (a.id === last));
  const open = await vscode.window.showQuickPick(opts, { title: `Nueva sesión «${n}» (3/3)`, placeHolder: '¿Qué abre en su primer panel?' });
  if (!open) return;
  ctx.globalState.update(LAST, open.id);

  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Creando la sesión «${n}»…` }, async () => {
    cp.spawn(herdrBin(), ['--session', n, 'server'], { cwd: os.homedir(), env: desktopEnv(), detached: true, stdio: 'ignore' }).unref();  // entorno del escritorio, no el de VS Code remoto
    let ready = false;
    for (let i = 0; i < 40 && !ready; i++) { await sleep(250); ready = (await herdr(['--session', n, 'workspace', 'list'], 2000)).ok; }
    if (!ready) return vscode.window.showErrorMessage(`herdr no levantó la sesión «${n}».`);
    const ws = await herdr(['--session', n, 'workspace', 'create', '--cwd', dir, '--label', path.basename(dir) || n, '--focus']);
    const pane = ws.json && ws.json.result && ws.json.result.root_pane && ws.json.result.root_pane.pane_id;
    if (!ws.ok || !pane) return vscode.window.showErrorMessage(`No se pudo crear el espacio de trabajo: ${ws.text.slice(0, 200)}`);
    if (open.args) {
      await sleep(400);  // que el shell del panel llegue a su prompt
      const r = await herdr(['--session', n, 'agent', 'start', 'claude', '--kind', 'claude', '--pane', pane, '--', ...open.args], 40000);
      const code = r.json && r.json.error && r.json.error.code;
      if (code === 'agent_not_ready') vscode.window.showInformationMessage(`Claude pide algo al arrancar en «${n}» (por ejemplo, confiar en la carpeta). Respóndelo en la terminal.`);
      else if (!r.ok) vscode.window.showWarningMessage(`La sesión «${n}» quedó creada, pero Claude no arrancó: ${(r.json && r.json.error && r.json.error.message) || r.text.slice(0, 160)}`);
    }
    deps.attachHerdr(n);
  });
}

// Detener o eliminar una sesión. Detener cierra todo lo que corre dentro y deja la sesión guardada (al volver a
// entrar herdr restaura tabs y paneles y reabre los agentes); eliminar además la borra. Pide confirmación y dice
// qué se cierra. Las conversaciones de Claude Code no se pierden: viven en ~/.claude.
async function remove(name) {
  const d = deps.last() || {};
  if (!name) {
    const pick = await vscode.window.showQuickPick((d.herdr || []).map(h => ({ label: h.name, description: h.running ? `${h.agents.length} agente${h.agents.length === 1 ? '' : 's'}` : 'detenida' })),
      { title: 'Detener o eliminar una sesión de herdr' });
    if (!pick) return;
    name = pick.label;
  }
  const h = (d.herdr || []).find(x => x.name === name);
  if (!h) return vscode.window.showWarningMessage(`No encuentro la sesión «${name}».`);
  const items = [
    ...(h.running ? [{ id: 'stop', label: '$(debug-stop) Detener', description: 'cierra lo que corre dentro; la sesión queda guardada y se puede volver a abrir' }] : []),
    { id: 'delete', label: '$(trash) Eliminar', description: h.running ? 'cierra lo que corre dentro y borra la sesión' : 'borra la sesión guardada' },
  ];
  const what = await vscode.window.showQuickPick(items, { title: `Sesión «${name}»` });
  if (!what) return;
  const lines = [];
  if (h.running) {
    const s = await deps.inspect(h, d);
    if (h.agents.length) lines.push(`Se cierran ${h.agents.length} agente${h.agents.length === 1 ? '' : 's'}: ${h.agents.map(a => `«${a.title}» (${a.agent})`).join(', ')}.`);
    if (s.busy.length) lines.push(`Ojo, hay trabajo en curso: ${s.busy.join('; ')}.`);
    if (s.kills.length) lines.push(`También se cierra: ${s.kills.join(', ')}.`);
    lines.push('Lo escrito sin enviar en un agente se pierde. Las conversaciones de Claude Code quedan guardadas y se retoman con claude --resume.');
  }
  lines.push(what.id === 'stop' ? 'Al volver a entrar, herdr restaura sus pestañas y paneles y reabre los agentes.' : 'La sesión desaparece de la lista: no se puede volver a abrir.');
  const verb = what.id === 'stop' ? 'Detener' : 'Eliminar';
  const ok = await vscode.window.showWarningMessage(`¿${verb} la sesión «${name}»?`, { modal: true, detail: lines.join('\n\n') }, verb);
  if (ok !== verb) return;
  if (h.running) {
    const r = await herdr(['session', 'stop', name, '--json']);
    if (!r.ok) return vscode.window.showErrorMessage(`No se pudo detener «${name}»: ${(r.json && r.json.error && r.json.error.message) || r.text.slice(0, 160)}`);
    await sleep(500);
  }
  if (what.id === 'delete') {
    const r = await herdr(['session', 'delete', name, '--json']);
    if (!r.ok) return vscode.window.showErrorMessage(`No se pudo eliminar «${name}»: ${(r.json && r.json.error && r.json.error.message) || r.text.slice(0, 160)}`);
  }
  for (const t of vscode.window.terminals) if (t.name === `herdr · ${name}`) t.dispose();
  vscode.window.setStatusBarMessage(`$(check) Sesión «${name}» ${what.id === 'stop' ? 'detenida' : 'eliminada'}`, 4000);
}

function register(ctx, d) {
  deps = d;
  ctx.subscriptions.push(vscode.commands.registerCommand('panel360.herdrNew', () => command(ctx)),
    vscode.commands.registerCommand('panel360.herdrRemove', name => remove(typeof name === 'string' ? name : undefined)));
}

module.exports = { register };
