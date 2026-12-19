// Panel 360 · buscar versiones nuevas de Claude Code y herdr (apagado por defecto: panel360.updates.check).
//
// Solo lee dos datos públicos, sin cuentas ni claves:
//   - Claude Code: https://downloads.claude.ai/claude-code-releases/<canal>, la misma fuente que usa su instalador
//     nativo. El canal es el de Claude (`autoUpdatesChannel` en ~/.claude/settings.json: latest, o stable).
//   - herdr: https://api.github.com/repos/herdrdev/herdr/releases/latest (canal stable). Con el canal preview
//     (`herdr channel show`) se informa la última preview sin compararla, porque su número no es una versión.
// No envía nada de la persona: solo la petición GET con un User-Agent genérico.
const vscode = require('vscode');
const https = require('https');
const cp = require('child_process');
const { herdrBin } = require('./herdrenv');
const fs = require('fs');
const os = require('os');
const path = require('path');

const STATE = 'panel360.updates';
let ctx = null, deps = null, timer = null, checking = false;

function get(url, json) {
  return new Promise((res, rej) => {
    const r = https.get(url, { headers: { 'User-Agent': 'panel-360', Accept: json ? 'application/vnd.github+json' : 'text/plain' }, timeout: 10000 }, resp => {
      if (resp.statusCode !== 200) { resp.resume(); return rej(new Error(`HTTP ${resp.statusCode}`)); }
      let body = '';
      resp.setEncoding('utf8');
      resp.on('data', c => { body += c; if (body.length > 2e6) r.destroy(new Error('respuesta demasiado grande')); });
      resp.on('end', () => { try { res(json ? JSON.parse(body) : body.trim()); } catch (e) { rej(e); } });
    });
    r.on('timeout', () => r.destroy(new Error('sin respuesta en 10 s')));
    r.on('error', rej);
  });
}
const VER = /^\d+\.\d+\.\d+$/;
const newer = (a, b) => {  // ¿a es más nueva que b?
  if (!VER.test(a || '') || !VER.test(b || '')) return false;
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};

function claudeChannel() {
  try {
    const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
    const c = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).autoUpdatesChannel;
    return c === 'stable' ? 'stable' : 'latest';
  } catch (_) { return 'latest'; }
}
function herdrChannel() {
  return new Promise(res => cp.execFile(herdrBin(), ['channel', 'show'], { timeout: 3000 }, (err, out) =>
    res(err ? null : /preview/i.test(out) ? 'preview' : 'stable')));
}

async function check(manual) {
  if (checking) return state();
  checking = true;
  const d = deps.last() || {};
  const st = { at: Date.now(), claude: null, herdr: null, errors: [] };
  try {
    const channel = claudeChannel();
    try {
      const v = await get(`https://downloads.claude.ai/claude-code-releases/${channel}`);
      if (!VER.test(v)) throw new Error('respuesta inesperada');
      st.claude = { channel, latest: v, installed: (d.claude && d.claude.version) || '' };
    } catch (e) { st.errors.push(`Claude Code: ${e.message}`); }
    const hc = await herdrChannel();
    if (hc) {
      try {
        if (hc === 'stable') {
          const r = await get('https://api.github.com/repos/herdrdev/herdr/releases/latest', true);
          st.herdr = { channel: hc, latest: String(r.tag_name || '').replace(/^v/, ''), url: r.html_url, installed: d.herdr_version || '' };
        } else {
          const r = (await get('https://api.github.com/repos/herdrdev/herdr/releases?per_page=5', true)).find(x => x.prerelease);
          st.herdr = { channel: hc, latest: r ? r.tag_name : '', url: r && r.html_url, installed: d.herdr_version || '', date: r && r.published_at };
        }
      } catch (e) { st.errors.push(`herdr: ${e.message}`); }
    }
  } finally { checking = false; }
  await ctx.globalState.update(STATE, st);
  notify(st, manual);
  return state();
}

// Estado para las vistas: lo guardado más si hay algo por instalar
function state() {
  const st = ctx.globalState.get(STATE);
  if (!st) return null;
  const d = deps.last() || {};
  // lo instalado se toma de los datos actuales: si se actualizó después de buscar, ya no aparece como pendiente
  const ci = (d.claude && d.claude.version) || (st.claude && st.claude.installed);
  const hi = d.herdr_version || (st.herdr && st.herdr.installed);
  return { ...st,
    claudeNew: st.claude && newer(st.claude.latest, ci) ? st.claude.latest : '',
    herdrNew: st.herdr && st.herdr.channel === 'stable' && newer(st.herdr.latest, hi) ? st.herdr.latest : '' };
}

// Avisa una vez por versión nueva (o siempre, si se buscó a mano)
function notify(st, manual) {
  const s = state();
  const found = [s.claudeNew && `Claude Code ${s.claudeNew}`, s.herdrNew && `herdr ${s.herdrNew}`].filter(Boolean);
  if (!found.length) {
    if (manual) vscode.window.showInformationMessage(st.errors.length ? `No se pudo revisar todo: ${st.errors.join('; ')}.`
      : `Todo al día: Claude Code ${s.claude ? s.claude.latest : '?'}${s.herdr ? ` · herdr ${s.herdr.latest}` : ''}.`);
    return;
  }
  const key = found.join(' · ');
  if (!manual && ctx.globalState.get(STATE + '.notified') === key) return;
  ctx.globalState.update(STATE + '.notified', key);
  const herdrLive = ((deps.last() || {}).herdr || []).some(h => h.running);
  const buttons = herdrLive ? ['Actualizar y reiniciar…', 'Solo instalar', 'Más tarde'] : ['Instalar', 'Más tarde'];
  vscode.window.showInformationMessage(`Hay versiones nuevas: ${key}.`, ...buttons).then(a => {
    if (a === 'Actualizar y reiniciar…') vscode.commands.executeCommand('panel360.restartSessions');
    if (a === 'Solo instalar' || a === 'Instalar') vscode.commands.executeCommand('panel360.installUpdates');
  });
}

function schedule() {
  if (timer) clearInterval(timer);
  timer = null;
  const hours = vscode.workspace.getConfiguration('panel360').get('updates.check', 0);
  if (!hours) return;
  const due = () => { const st = ctx.globalState.get(STATE); return !st || Date.now() - st.at >= hours * 3600e3; };
  // la primera, un minuto después de abrir (para no sumar trabajo al arranque); después se mira cada hora
  setTimeout(() => { if (due()) check(false); }, 60e3);
  timer = setInterval(() => { if (due()) check(false); }, 3600e3);
}

function register(c, d) {
  ctx = c; deps = d;
  c.subscriptions.push(
    vscode.commands.registerCommand('panel360.checkUpdates', () =>
      vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'Buscando versiones nuevas…' }, () => check(true))),
    vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('panel360.updates.check')) schedule(); }),
    { dispose: () => timer && clearInterval(timer) });
  schedule();
}

module.exports = { register, state, check, newer };
