// Panel 360 · reiniciar sesiones de herdr para que sus agentes de Claude Code pasen a la versión nueva.
//
// Excepción acotada a la regla «solo leer herdr»: solo corre cuando el usuario lo pide (comando o botón) y
// después de confirmar. Nunca envía teclas ni texto a un agente. Por cada sesión elegida:
//   1. comprueba que esté libre (ningún agente trabajando, esperando, con subagentes, con un comando de fondo
//      o con actividad en los últimos 5 min); si no, la deja en cola y la reintenta en cada lectura;
//   2. guarda con qué opciones corre cada Claude (las de su proceso) y su id de sesión;
//   3. apaga un momento `resume_agents_on_restore` en la configuración de herdr, detiene la sesión y la vuelve a
//      levantar (herdr restaura tabs, paneles y carpetas), y deja la configuración exactamente como estaba;
//   4. reabre cada Claude en su panel con `herdr agent start … -- <sus opciones> --resume <id>`. herdr por su cuenta
//      lo reabriría con `claude --resume <id>` a secas y se perdería, por ejemplo, --dangerously-skip-permissions;
//   5. comprueba que cada agente volvió con su conversación y, si la terminal de esa sesión estaba abierta en
//      VS Code, la vuelve a abrir.
const vscode = require('vscode');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { desktopEnv, herdrBin } = require('./herdrenv');

// herdr solo acepta nombres en minúsculas, y los paneles pueden llevar mayúsculas (wE:p1). Cada mayúscula pasa a
// «_» + minúscula, para que wE y we no terminen con el mismo nombre.
const agentName = (kind, pane) => `${kind}-${pane.replace(/[A-Z]/g, c => '_' + c.toLowerCase()).replace(/[^a-z0-9_-]/g, '-')}`.slice(0, 32);

const QUIET = 300;  // segundos sin actividad para considerar libre una sesión
const SHELLS = new Set(['zsh', 'bash', 'sh', 'fish', 'dash', 'ksh', 'tcsh', 'nu', 'pwsh', 'login']);

let deps = null;          // { last(), attachHerdr(name) }
const queue = new Map();  // sesiones que esperan quedar libres: nombre → hora en que se pidió
let running = false, statusItem = null, out = null;

const log = s => { out = out || vscode.window.createOutputChannel('Panel 360 · Reinicio'); out.appendLine(`[${new Date().toLocaleTimeString()}] ${s}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
function herdr(args, timeout = 8000) {
  return new Promise(res => cp.execFile(herdrBin(), args, { timeout, cwd: os.homedir() }, (err, stdout, stderr) => {
    let json = null;
    try { json = JSON.parse(stdout || stderr || ''); } catch (_) { /* salida sin JSON */ }
    res({ ok: !err && !(json && json.error), json, text: String(stdout || stderr || (err && err.message) || '') });
  }));
}
const dur = s => s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.round(s / 3600)} h`;

// Opciones de la sesión original que se repiten al reabrirla. Lo que no está en la lista (un prompt inicial,
// --continue, --resume, --print…) no se repite y queda anotado en el registro.
const KEEP_FLAG = new Set(['--dangerously-skip-permissions', '--verbose', '--ide', '--strict-mcp-config', '--chrome', '--no-chrome']);
const KEEP_ONE = new Set(['--model', '--permission-mode', '--settings', '--append-system-prompt', '--system-prompt', '--agent',
  '--fallback-model', '--effort']);
const KEEP_MANY = new Set(['--add-dir', '--mcp-config', '--plugin-dir', '--allowedTools', '--allowed-tools', '--disallowedTools', '--disallowed-tools']);
const DROP_ONE = new Set(['--resume', '-r', '--session-id', '-n', '--name']);  // valor opcional en --resume/-r
const AGY_FLAG = new Set(['--dangerously-skip-permissions', '--sandbox']);
const AGY_ONE = new Set(['--agent', '--effort', '--mode', '--model', '--project', '--settings', '--add-dir']);
function cleanAgyArgs(argv) {
  const args = [], dropped = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], flag = a.split('=')[0], val = argv[i + 1] !== undefined && !argv[i + 1].startsWith('-');
    if (AGY_FLAG.has(a)) args.push(a);
    else if (AGY_ONE.has(flag)) { args.push(a); if (!a.includes('=') && val) args.push(argv[++i]); }
    else if (['-r', '--conversation', '--resume', '-i', '--prompt-interactive'].includes(flag)) { if (!a.includes('=') && val) i++; }
    else if (a !== '-c' && a !== '--continue') dropped.push(a);
  }
  return { args, dropped };
}

function cleanArgs(argv) {
  const args = [], dropped = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], flag = a.split('=')[0], next = () => argv[i + 1] !== undefined && !argv[i + 1].startsWith('-');
    // en las que aceptan varios valores, un texto con espacios es el mensaje inicial, no otro valor
    const nextValue = () => next() && !(/\s/.test(argv[i + 1]) && !argv[i + 1].trim().startsWith('{'));
    if (KEEP_FLAG.has(a)) args.push(a);
    else if (KEEP_ONE.has(flag)) { args.push(a); if (!a.includes('=') && next()) args.push(argv[++i]); }
    else if (KEEP_MANY.has(flag)) { args.push(a); if (!a.includes('=')) while (nextValue()) args.push(argv[++i]); }
    else if (DROP_ONE.has(flag)) { if (!a.includes('=') && next()) i++; }
    else if (a === '--continue' || a === '-c' || a === '--fork-session') { /* el --resume las reemplaza */ }
    else dropped.push(a);
  }
  return { args, dropped };
}

// ── Estado de cada sesión de herdr ───────────────────────────────────────────────────────
async function inspect(h, d) {
  const latest = d.claude.version, bySid = new Map((d.sessions || []).map(x => [x.id, x]));
  const claudes = [], agys = [], others = [], busy = [], kills = [];
  for (const a of h.agents) {
    if (a.agent === 'agy' && a.agy && a.agy.conv) {  // agy: se reabre en su conversación (id leído por panel.py)
      agys.push({ pane: a.pane, conv: a.agy.conv, argv: a.agy.argv || [], title: a.title });
      if (a.status === 'working') busy.push(`«${a.title}» trabajando`);
      else if (a.status === 'blocked') busy.push(`«${a.title}» esperando tu respuesta`);
      continue;
    }
    if (a.agent !== 'claude' || !a.claude) { others.push(`${a.agent} «${a.title}» (${a.pane})`); continue; }
    const x = bySid.get(a.claude);
    claudes.push({ pane: a.pane, sid: a.claude, title: a.title, x, version: x && x.version });
    if (a.status === 'working') busy.push(`«${a.title}» trabajando`);
    else if (a.status === 'blocked') busy.push(`«${a.title}» esperando tu respuesta`);
    if (!x) continue;
    if (['busy', 'shell'].includes(x.status) && a.status !== 'working') busy.push(`«${a.title}» trabajando`);
    if (x.status === 'waiting' && a.status !== 'blocked') busy.push(`«${a.title}» esperando tu respuesta`);
    if ((x.agents || []).length) busy.push(`«${a.title}» con ${x.agents.length} subagente${x.agents.length === 1 ? '' : 's'}`);
    if (x.waiting_shell) busy.push(`«${a.title}» con un comando de fondo`);
    if (x.quiet_s != null && x.quiet_s < QUIET && !busy.some(b => b.startsWith(`«${a.title}»`))) busy.push(`«${a.title}» activa hace ${dur(x.quiet_s)}`);
  }
  // Paneles sin agente que corren algo que no es un shell: se cierran al reiniciar
  const panes = await herdr(['--session', h.name, 'pane', 'list']);
  for (const p of (panes.json && panes.json.result && panes.json.result.panes) || []) {
    if (p.agent) continue;
    const pi = await herdr(['--session', h.name, 'pane', 'process-info', '--pane', p.pane_id]);
    const fg = ((pi.json && pi.json.result && pi.json.result.process_info) || {}).foreground_processes || [];
    const prog = fg.find(f => !SHELLS.has(String(f.name || '').replace(/^-/, '')));
    if (prog) kills.push(`${String(prog.cmdline || prog.name).slice(0, 60)} (${p.pane_id})`);
  }
  const old = claudes.filter(c => latest && c.version && c.version !== latest);
  const serverOld = d.herdr_version && h.server_version && h.server_version !== d.herdr_version;
  return { name: h.name, claudes, agys, others, busy: [...new Set(busy)], kills, old, serverOld, server: h.server_version, latest };
}

function describe(s, d) {
  const parts = [];
  if (s.old.length) parts.push(`${s.old.length} Claude en ${[...new Set(s.old.map(c => c.version))].join(', ')} → ${s.latest}`);
  else if (s.claudes.length) parts.push(`${s.claudes.length} Claude al día`);
  if (s.agys.length) parts.push(`${s.agys.length} agy`);
  if (s.serverOld) parts.push(`herdr ${s.server} → ${d.herdr_version}`);
  if (!parts.length) parts.push('sin agentes de Claude');
  return parts.join(' · ');
}

// ── Reinicio de una sesión ───────────────────────────────────────────────────────────────
function herdrConfig() {
  const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(base, 'herdr', 'config.toml');
}
// Apaga resume_agents_on_restore solo mientras arranca el servidor nuevo y deja el archivo como estaba
async function withoutAutoResume(fn) {
  const file = herdrConfig();
  let orig = null;
  try { orig = fs.readFileSync(file, 'utf8'); } catch (_) { /* sin archivo: se crea y luego se borra */ }
  const text = orig || '';
  let next;
  if (/^\s*resume_agents_on_restore\s*=.*$/m.test(text)) next = text.replace(/^(\s*)resume_agents_on_restore\s*=.*$/m, '$1resume_agents_on_restore = false');
  else if (/^\[session\]\s*$/m.test(text)) next = text.replace(/^\[session\]\s*$/m, '[session]\nresume_agents_on_restore = false');
  else next = text + `${text && !text.endsWith('\n') ? '\n' : ''}\n[session]\nresume_agents_on_restore = false\n`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, next);
  try { return await fn(); }
  finally {
    if (orig === null) { try { fs.unlinkSync(file); } catch (_) {} } else fs.writeFileSync(file, orig);
  }
}

async function restartOne(name, force) {
  const d = deps.last();
  const h = d && (d.herdr || []).find(x => x.name === name && x.running);
  if (!h) return { name, error: 'la sesión ya no está corriendo' };
  const s = await inspect(h, d);
  if (s.busy.length && !force) return { name, busy: s.busy };
  if (s.busy.length) log(`${name}: reinicio forzado aunque estaba ocupada (${s.busy.join('; ')})`);
  const snap = s.claudes.map(c => {
    const { args, dropped } = cleanArgs((c.x && c.x.argv) || []);
    if (dropped.length) log(`${name} ${c.pane}: no se repite ${dropped.join(' ')}`);
    return { ...c, args };
  });
  const agySnap = s.agys.map(g => {
    const { args, dropped } = cleanAgyArgs(g.argv);
    if (dropped.length) log(`${name} ${g.pane}: agy no repite ${dropped.join(' ')}`);
    return { ...g, args };
  });
  log(`${name}: reiniciando (${snap.length} Claude${agySnap.length ? `, ${agySnap.length} agy` : ''}${s.kills.length ? `; se cierra ${s.kills.join(', ')}` : ''})`);
  const title = `herdr · ${name}`;
  const term = vscode.window.terminals.find(t => t.name === title && t.exitStatus === undefined);

  const started = await withoutAutoResume(async () => {
    const st = await herdr(['session', 'stop', name, '--json']);
    if (!st.ok) return `no se pudo detener: ${st.text.slice(0, 200)}`;
    await sleep(700);
    cp.spawn(herdrBin(), ['--session', name, 'server'], { cwd: os.homedir(), env: desktopEnv(), detached: true, stdio: 'ignore' }).unref();  // entorno del escritorio, no el de VS Code remoto
    for (let i = 0; i < 40; i++) {  // hasta 10 s para que el servidor nuevo responda
      await sleep(250);
      if ((await herdr(['--session', name, 'workspace', 'list'], 2000)).ok) return '';
    }
    return 'el servidor no volvió a responder';
  });
  if (term) term.dispose();
  if (started) { log(`${name}: ${started}`); return { name, error: started }; }

  const errors = [];
  for (const c of snap) {
    const r = await herdr(['--session', name, 'agent', 'start', agentName('claude', c.pane), '--kind', 'claude', '--pane', c.pane,
      '--', ...c.args, '--resume', c.sid], 45000);
    log(`${name} ${c.pane}: claude ${[...c.args, '--resume', c.sid].join(' ')} → ${r.ok ? 'ok' : r.text.slice(0, 200)}`);
    if (!r.ok) errors.push(`«${c.title}»: ${(r.json && r.json.error && r.json.error.message) || r.text.slice(0, 120)}`);
  }
  for (const g of agySnap) {
    const r = await herdr(['--session', name, 'agent', 'start', agentName('agy', g.pane), '--kind', 'agy', '--pane', g.pane,
      '--', ...g.args, '--conversation', g.conv], 45000);
    log(`${name} ${g.pane}: agy ${[...g.args, '--conversation', g.conv].join(' ')} → ${r.ok ? 'ok' : r.text.slice(0, 200)}`);
    if (!r.ok) errors.push(`«${g.title}» (agy): ${(r.json && r.json.error && r.json.error.message) || r.text.slice(0, 120)}`);
  }
  await sleep(2500);
  const list = await herdr(['--session', name, 'agent', 'list']);
  const agents = (list.json && list.json.result && list.json.result.agents) || [];
  const back = new Set(agents.map(a => (a.agent_session || {}).value));
  const agyPanes = new Set(agents.filter(a => a.agent === 'agy').map(a => a.pane_id));
  const ok = snap.filter(c => back.has(c.sid)).length + agySnap.filter(g => agyPanes.has(g.pane)).length;
  if (term) deps.attachHerdr(name);
  return { name, ok, total: snap.length + agySnap.length, errors, kills: s.kills, others: s.others };
}

// ── Cola: las ocupadas se reintentan en cada lectura de datos ────────────────────────────
function showQueue() {
  if (!queue.size) { if (statusItem) statusItem.hide(); return; }
  statusItem = statusItem || vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  statusItem.text = `$(clock) Reinicio: esperando ${[...queue.keys()].join(', ')}`;
  statusItem.tooltip = 'Panel 360 reinicia estas sesiones de herdr en cuanto queden libres. Clic: reiniciar ya o dejar de esperar.';
  statusItem.command = 'panel360.restartCancel';
  statusItem.show();
}
function report(r) {
  if (r.error) return vscode.window.showErrorMessage(`herdr ${r.name}: ${r.error}. Revisa «Panel 360 · Reinicio» en Salida.`);
  const v = deps.last() && deps.last().claude.version;
  let msg = `herdr ${r.name} reiniciada: ${r.ok} de ${r.total} agente${r.total === 1 ? '' : 's'} de vuelta${v ? ` (Claude ${v})` : ''}.`;
  if (r.errors.length) msg += ` Con error: ${r.errors.join('; ')}.`;
  if (r.others.length) msg += ` No se reabren solos: ${r.others.join(', ')}.`;
  (r.errors.length || r.ok < r.total ? vscode.window.showWarningMessage : vscode.window.showInformationMessage)(msg, 'Ver el registro')
    .then(a => a && out && out.show());
}
async function drain() {
  if (running || !queue.size) return;
  running = true;
  try {
    for (const name of [...queue.keys()]) {
      const r = await restartOne(name);
      if (r.busy) continue;  // sigue en cola
      queue.delete(name);
      showQueue();
      report(r);
    }
  } finally { running = false; showQueue(); }
}
function onData() { if (queue.size) drain(); }

// ── Comando: elegir sesiones y confirmar ─────────────────────────────────────────────────
async function command() {
  const d = deps.last();
  if (!d) return vscode.window.showWarningMessage('Panel 360 todavía no tiene datos de las sesiones.');
  const live = (d.herdr || []).filter(h => h.running);
  if (!live.length) return vscode.window.showInformationMessage('No hay sesiones de herdr corriendo.');
  const states = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Revisando sesiones de herdr…' },
    () => Promise.all(live.map(h => inspect(h, d))));
  const items = states.map(s => ({
    label: `${s.busy.length ? '$(clock)' : '$(check)'} ${s.name}`, s,
    description: describe(s, d),
    detail: [s.busy.length ? `Ocupada: ${s.busy.join('; ')}. Se reinicia cuando quede libre.` : 'Libre',
      s.kills.length ? `Se cierra: ${s.kills.join(', ')}` : '', s.others.length ? `No se reabre solo: ${s.others.join(', ')}` : ''].filter(Boolean).join(' · '),
    picked: !!(s.old.length || s.serverOld) && !queue.has(s.name),
  }));
  const pick = await vscode.window.showQuickPick(items, {
    canPickMany: true, title: `Reiniciar sesiones de herdr · Claude ${d.claude.version}${d.herdr_version ? ` · herdr ${d.herdr_version}` : ''}`,
    placeHolder: 'Marcadas: las que tienen algo en una versión anterior. Cada Claude vuelve con su conversación y sus opciones.',
  });
  if (!pick || !pick.length) return;
  const kills = pick.flatMap(p => p.s.kills.map(k => `${p.s.name}: ${k}`));
  const busyN = pick.filter(p => p.s.busy.length).length;
  const detail = [
    `Se reinician: ${pick.map(p => p.s.name).join(', ')}.`,
    'Cada Claude se reabre con su conversación y las mismas opciones con que lo abriste. Nada se escribe en los agentes.',
    busyN ? `${busyN} ocupada${busyN === 1 ? '' : 's'}: se reinicia${busyN === 1 ? '' : 'n'} sola${busyN === 1 ? '' : 's'} cuando quede${busyN === 1 ? '' : 'n'} libre${busyN === 1 ? '' : 's'}.` : '',
    kills.length ? `Se cierra lo que corre en estos paneles: ${kills.join('; ')}.` : '',
    'Lo que esté escrito sin enviar en un agente se pierde.',
    '«Actualizar y reiniciar» corre antes `claude update` y `herdr update` en una terminal a la vista (se conectan a internet para buscar la versión nueva). «Solo reiniciar» usa lo que ya está instalado.',
  ].filter(Boolean).join('\n\n');
  const go = await vscode.window.showWarningMessage('¿Reiniciar estas sesiones de herdr?', { modal: true, detail }, 'Actualizar y reiniciar', 'Solo reiniciar');
  if (!go) return;
  if (go === 'Actualizar y reiniciar' && !(await installUpdates())) return;
  for (const p of pick) queue.set(p.s.name, Date.now());
  showQueue();
  vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Reiniciando sesiones de herdr…' }, () => drain());
}

// Corre los actualizadores de cada programa en una terminal a la vista y espera a que termine. Ninguno detiene
// las sesiones: `herdr update` deja corriendo los servidores (por eso después se reinician).
async function installUpdates() {
  const steps = 'echo "== Claude Code"; claude update; echo; echo "== herdr"; herdr update; ' +
    'echo; echo "Listo. Esta terminal se cierra en 10 s y sigue el reinicio."; sleep 10';
  const t = process.platform === 'win32'
    ? vscode.window.createTerminal({ name: 'Panel 360 · Actualizar', shellPath: 'cmd.exe', shellArgs: ['/c', 'claude update & herdr update & timeout /t 10'] })
    : vscode.window.createTerminal({ name: 'Panel 360 · Actualizar', shellPath: '/bin/sh', shellArgs: ['-c', steps], cwd: os.homedir() });
  t.show();
  log('actualizando: claude update; herdr update');
  await new Promise(res => {
    const sub = vscode.window.onDidCloseTerminal(x => { if (x === t) { sub.dispose(); res(); } });
  });
  log(`actualización terminada (código ${t.exitStatus && t.exitStatus.code})`);
  if (t.exitStatus && t.exitStatus.reason === vscode.TerminalExitReason.User) {
    const a = await vscode.window.showWarningMessage('Cerraste la terminal de actualización antes de que terminara. ¿Reiniciar igual con lo que esté instalado?', 'Reiniciar', 'Cancelar');
    return a === 'Reiniciar';
  }
  return true;
}

// Clic en «Reinicio: esperando …»: reiniciar ya (aunque estén ocupadas, con confirmación) o dejar de esperar
async function cancel() {
  if (!queue.size || running) return;
  const names = [...queue.keys()];
  const pick = await vscode.window.showQuickPick([
    { id: 'now', label: '$(debug-restart) Reiniciar ya', description: 'aunque estén ocupadas: corta lo que estén haciendo' },
    { id: 'stop', label: '$(close) Dejar de esperar', description: 'no se reinician' },
    { id: 'wait', label: '$(clock) Seguir esperando', description: 'se reinician solas cuando queden libres' },
  ], { title: `Reinicio pendiente: ${names.join(', ')}` });
  if (!pick || pick.id === 'wait') return;
  if (pick.id === 'stop') { queue.clear(); showQueue(); return; }
  const d = deps.last();
  const states = await Promise.all(names.map(n => { const h = d && (d.herdr || []).find(x => x.name === n && x.running); return h ? inspect(h, d) : null; }));
  const busy = states.filter(Boolean).flatMap(st => st.busy.map(b => `${st.name}: ${b}`));
  const detail = (busy.length ? `Ahora mismo: ${busy.join('; ')}.\n\nSe corta lo que estén haciendo, también una respuesta a medio escribir. ` : '')
    + 'Cada agente vuelve con su conversación y sus opciones. Lo escrito sin enviar se pierde.';
  const ok = await vscode.window.showWarningMessage(`¿Reiniciar ya ${names.join(', ')}?`, { modal: true, detail }, 'Reiniciar ya');
  if (ok !== 'Reiniciar ya') return;
  running = true;
  try {
    for (const n of names) { const r = await restartOne(n, true); queue.delete(n); showQueue(); report(r); }
  } finally { running = false; showQueue(); }
}

function register(ctx, d) {
  deps = d;
  ctx.subscriptions.push(vscode.commands.registerCommand('panel360.restartSessions', command),
    vscode.commands.registerCommand('panel360.restartCancel', cancel),
    vscode.commands.registerCommand('panel360.installUpdates', installUpdates));
}

module.exports = { register, onData, cleanArgs, cleanAgyArgs, inspect };
