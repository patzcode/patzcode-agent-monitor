// Tablero kanban de Linear en una pestaña del editor.
// Lee y escribe con la API GraphQL de Linear (https://api.linear.app/graphql) usando una API key personal
// guardada en el almacén seguro de VS Code (SecretStorage). Es lo único de la extensión que usa internet.
// Escribe solo cuando arrastras una tarjeta a otra columna (cambia el estado del issue).
const vscode = require('vscode');
const { fileFetch } = require('./filefetch');
const { apiFetch } = require('./apifetch');
const bsum = require('./boardsum');
const crypto = require('crypto');

const API = 'https://api.linear.app/graphql';
const KEY = 'panel360.linearApiKey';
const ORDER = ['triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled'];

let ctx = null, panel = null, timer = null, current = 'mine', teamStates = new Map(), lastIssues = [];

async function gql(query, variables = {}) {
  const key = await ctx.secrets.get(KEY);
  if (!key) throw Object.assign(new Error('Falta la API key de Linear'), { code: 'nokey' });
  const res = await apiFetch('Linear', API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: key },
    body: JSON.stringify({ query, variables }),
  });
  const body = res.body;
  if (res.status === 401 || res.status === 403 || (body && body.errors && body.errors.some(e => /auth/i.test(e.message || '') ||
      (e.extensions && /AUTH/i.test(String(e.extensions.code || e.extensions.type || '')))))) {
    throw Object.assign(new Error('Linear rechazó la API key'), { code: 'badkey' });
  }
  if (!res.ok && !(body && body.data)) {
    const why = body && body.errors ? body.errors.map(e => (e.extensions && e.extensions.userPresentableMessage) || e.message).join(' · ') : '';
    throw new Error(`Linear respondió ${res.status}${why ? ': ' + why : ''}`);
  }
  if (!body) throw new Error('Linear envió una respuesta que no se pudo leer');
  if (body.errors && !body.data) throw new Error(body.errors.map(e => e.message).join(' · '));
  return body.data;
}

const ISSUE = `id identifier number title url priority estimate dueDate createdAt updatedAt completedAt sortOrder
  state { id name type color position }
  assignee { id name displayName }
  labels(first: 6) { nodes { name color } }
  project { id name }
  projectMilestone { id name }
  parent { id identifier title }
  team { id key }`;

// Todos los milestones del espacio de trabajo, de a 250 por página (hasta 2.000)
async function allMilestones() {
  const out = [];
  let after = null;
  for (let page = 0; page < 8; page++) {
    const d = await gql(`query($after: String) { projectMilestones(first: 250, after: $after) {
      nodes { id name targetDate progress sortOrder project { id } } pageInfo { hasNextPage endCursor } } }`, { after });
    out.push(...d.projectMilestones.nodes);
    if (!d.projectMilestones.pageInfo.hasNextPage) break;
    after = d.projectMilestones.pageInfo.endCursor;
  }
  return out;
}

// Filtros y vistas que el usuario deja puestos: se guardan en globalState y vuelven al abrir de nuevo
const attr = v => JSON.stringify(v || {}).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function loadProjects() {
  // Proyectos y milestones en dos consultas: anidar los milestones en cada proyecto supera el límite de complejidad de Linear
  const q = `query { viewer { id name }
    projects(first: 100, orderBy: updatedAt) { nodes { id name color url progress targetDate startDate
      lead { name } teams(first: 5) { nodes { id key } } status { name type color } } } }`;
  const [d, ms] = await Promise.all([gql(q), allMilestones().catch(() => null)]);
  const by = new Map();
  for (const m of ms || []) {
    if (!m.project) continue;
    if (!by.has(m.project.id)) by.set(m.project.id, []);
    by.get(m.project.id).push(m);
  }
  for (const p of d.projects.nodes) p.projectMilestones = { nodes: by.get(p.id) || [] };
  return { me: d.viewer, projects: d.projects.nodes };
}

async function loadIssues(which) {
  const out = [];
  let after = null;
  for (let page = 0; page < 4; page++) {  // hasta 400 issues
    let d, conn;
    if (which === 'mine') {
      d = await gql(`query($after: String) { viewer { assignedIssues(first: 100, after: $after, orderBy: updatedAt) {
        nodes { ${ISSUE} } pageInfo { hasNextPage endCursor } } } }`, { after });
      conn = d.viewer.assignedIssues;
    } else {
      d = await gql(`query($id: String!, $after: String) { project(id: $id) { issues(first: 100, after: $after, orderBy: updatedAt) {
        nodes { ${ISSUE} } pageInfo { hasNextPage endCursor } } } }`, { id: which, after });
      conn = d.project.issues;
    }
    out.push(...conn.nodes);
    if (!conn.pageInfo.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }
  return out;
}

// Estados (columnas) de cada equipo. Se guardan 5 minutos: si agregas o renombras un estado en Linear,
// aparece en la siguiente actualización automática después de ese plazo, o al tiro con ↻.
const STATES_TTL = 5 * 60 * 1000;
async function statesOf(teamId) {
  const c = teamStates.get(teamId);
  if (c && Date.now() - c.t < STATES_TTL) return c.states;
  const d = await gql(`query($id: String!) { team(id: $id) { states { nodes { id name type color position } } } }`, { id: teamId });
  teamStates.set(teamId, { t: Date.now(), states: d.team.states.nodes });
  return d.team.states.nodes;
}

// Columnas: un estado por nombre, ordenadas por tipo (triage → cancelado) y posición
function columns(issues, states = []) {
  const cols = new Map();
  for (const s of states) if (!cols.has(s.name)) cols.set(s.name, { name: s.name, type: s.type, color: s.color, position: s.position, issues: [] });
  for (const i of issues) {
    const s = i.state, k = s.name;
    if (!cols.has(k)) cols.set(k, { name: s.name, type: s.type, color: s.color, position: s.position, issues: [] });
    cols.get(k).issues.push(i);
  }
  for (const c of cols.values()) c.issues.sort((a, b) => (a.priority || 5) - (b.priority || 5) || (b.updatedAt > a.updatedAt ? 1 : -1));
  return [...cols.values()].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || a.position - b.position);
}

// Detalle de una tarea: se pide solo al abrirla
async function detail(id) {
  const d = await gql(`query($id: String!) { issue(id: $id) { id identifier title url description priority priorityLabel estimate dueDate
    createdAt updatedAt startedAt completedAt branchName
    state { id name type color } assignee { name } creator { name } project { name url } cycle { number name }
    team { key name } parent { id identifier title }
    labels(first: 10) { nodes { name color } }
    children(first: 50) { nodes { id identifier title state { name type color } assignee { name } } }
    comments(first: 50, orderBy: createdAt) { nodes { body createdAt user { name } } }
    attachments(first: 20) { nodes { title url } } } }`, { id });
  return applyPending(d.issue);
}

// Imágenes de las descripciones y comentarios: se descargan aquí y se pasan a la vista como data: URI.
// La API key solo se manda a dominios de Linear (las subidas a uploads.linear.app la piden).
const imgs = new Map();
async function image(url) {
  if (imgs.has(url)) return imgs.get(url);
  let data = '';
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') throw new Error('solo https');
    const headers = /(^|\.)linear\.app$/.test(u.hostname) ? { Authorization: await ctx.secrets.get(KEY) || '' } : {};
    const res = await fetch(url, { headers, redirect: 'follow' });
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !/^image\//.test(type)) throw new Error(`${res.status} ${type}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 8 * 1024 * 1024) throw new Error('muy grande');
    data = `data:${type.split(';')[0]};base64,${buf.toString('base64')}`;
  } catch (_) { data = ''; }
  if (imgs.size > 200) imgs.clear();
  imgs.set(url, data);
  return data;
}

function post(msg) { if (panel) panel.webview.postMessage(msg); }

// Cada carga lleva un número: una respuesta de una selección anterior (o de una carga que se cruzó) se descarta
let refreshSeq = 0;
async function refresh(which = current) {
  current = which;
  const seq = ++refreshSeq;
  post({ type: 'loading' });
  try {
    const [{ me, projects }, issues] = await Promise.all([loadProjects(), loadIssues(which)]);
    if (seq !== refreshSeq) return;
    issues.forEach(applyPending);
    lastIssues = issues;
    const pr = projects.find(p => p.id === which);
    // Todas las columnas de los equipos involucrados, aunque estén vacías, para poder arrastrar a ellas
    const teams = new Set(issues.map(i => i.team.id));
    if (pr) for (const t of pr.teams.nodes) teams.add(t.id);
    const states = (await Promise.all([...teams].slice(0, 6).map(t => statesOf(t).catch(() => [])))).flat();
    if (seq !== refreshSeq) return;
    if (panel) panel.title = pr ? `Linear · ${pr.name}` : 'Linear · mis issues';
    lastLoad = Date.now(); lastMe = me && me.id;
    if (pr) ctx.globalState.update('panel360.linearBoardName', pr.name);
    sumCache.t = 0; onSum();  // la barra lateral muestra lo recién cargado (sin otra consulta)
    post({ type: 'data', me, projects, current: which, columns: columns(issues, states), at: Date.now() });
  } catch (e) {
    if (seq !== refreshSeq) return;
    post({ type: 'error', code: e.code || '', msg: e.message });
  }
}

// Cambios de estado recién hechos. Justo después de guardar, Linear a veces todavía devuelve el estado anterior
// al volver a leer; mientras eso pase (hasta 2 min) se muestra el estado que Linear confirmó al guardar.
const pending = new Map();
const PENDING_TTL = 2 * 60 * 1000;
function applyPending(issue) {
  const p = issue && pending.get(issue.id);
  if (!p) return issue;
  if (issue.state.id === p.state.id || Date.now() - p.t > PENDING_TTL) pending.delete(issue.id);
  else issue.state = { ...issue.state, ...p.state };
  return issue;
}

async function move(issueId, columnName) {
  let issue = lastIssues.find(i => i.id === issueId);
  if (!issue) {  // p. ej. una sub-tarea abierta desde el detalle que no está en el tablero
    try { issue = (await gql(`query($id: String!) { issue(id: $id) { id identifier state { id name } team { id key } } }`, { id: issueId })).issue; }
    catch (e) { post({ type: 'moved', id: issueId, error: `No se pudo leer la tarea: ${e.message}` }); return; }
  }
  if (!issue || issue.state.name === columnName) return;
  try {
    const st = (await statesOf(issue.team.id)).find(s => s.name === columnName);
    if (!st) throw new Error(`El equipo ${issue.team.key} no tiene el estado «${columnName}»`);
    const d = await gql(`mutation($id: String!, $s: String!) { issueUpdate(id: $id, input: { stateId: $s }) {
      success issue { id state { id name type color position } } } }`, { id: issueId, s: st.id });
    const r = d && d.issueUpdate;
    if (!r || !r.success) throw new Error('Linear no aceptó el cambio (¿la API key es solo de lectura?)');
    const state = (r.issue && r.issue.state) || st;
    if (state.id !== st.id) throw new Error(`Linear dejó la tarea en «${state.name}»`);
    pending.set(issueId, { state, t: Date.now() });
    issue.state = { ...issue.state, ...state };
    post({ type: 'moved', id: issueId, identifier: issue.identifier, state });
    vscode.window.setStatusBarMessage(`$(check) ${issue.identifier} → ${state.name}`, 4000);
    setTimeout(() => refresh(), 2000);
  } catch (e) {
    const msg = `No se pudo mover ${issue.identifier}: ${e.code === 'badkey' ? 'Linear rechazó la API key para escribir (revisa que tenga permiso de escritura)' : e.message}`;
    post({ type: 'moved', id: issueId, error: msg });
    vscode.window.showErrorMessage(msg);
    refresh();
  }
}

async function askKey() {
  const key = await vscode.window.showInputBox({
    title: 'Conectar Linear',
    prompt: 'API key personal de Linear (Settings → Security & access → Personal API keys). Se guarda en el almacén seguro de VS Code.',
    password: true, ignoreFocusOut: true, placeHolder: 'lin_api_…',
    validateInput: v => v && v.trim().startsWith('lin_api_') ? null : 'Debe empezar con lin_api_',
  });
  if (!key) return false;
  await ctx.secrets.store(KEY, key.trim());
  teamStates.clear();
  if (panel) refresh();
  return true;
}

async function forgetKey() {
  await ctx.secrets.delete(KEY);
  vscode.window.showInformationMessage('Panel 360: se borró la API key de Linear de este equipo.');
  if (panel) refresh();
}

function open() {
  if (panel) { panel.reveal(); refresh(); return; }
  const media = vscode.Uri.joinPath(ctx.extensionUri, 'media');
  panel = vscode.window.createWebviewPanel('panel360.linear', 'Linear', vscode.ViewColumn.Active,
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
  panel.iconPath = { light: vscode.Uri.joinPath(media, 'icon-light.svg'), dark: vscode.Uri.joinPath(media, 'icon-dark.svg') };
  const nonce = crypto.randomBytes(16).toString('base64');
  const css = panel.webview.asWebviewUri(vscode.Uri.joinPath(media, 'kanban.css'));
  const js = panel.webview.asWebviewUri(vscode.Uri.joinPath(media, 'kanban.js'));
  const mk = panel.webview.asWebviewUri(vscode.Uri.joinPath(media, 'vendor', 'marked.js'));
  const pur = panel.webview.asWebviewUri(vscode.Uri.joinPath(media, 'vendor', 'purify.js'));
  panel.webview.html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src ${panel.webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${css}"></head><body data-state="${attr(ctx.globalState.get('panel360.ui.board'))}"><div id="app"><p class="dim pad">Cargando Linear…</p></div>
<script nonce="${nonce}" src="${mk}"></script><script nonce="${nonce}" src="${pur}"></script>
<script nonce="${nonce}" src="${js}"></script></body></html>`;
  panel.webview.onDidReceiveMessage(m => {
    if (m.type === 'refresh') teamStates.clear();  // ↻: vuelve a pedir también los estados de cada equipo
    if (m.type === 'ready' || m.type === 'refresh') refresh(m.which || current);
    if (m.type === 'ready' && wantOpen) { post({ type: 'openIssue', id: wantOpen }); wantOpen = null; }
    if (m.type === 'select') refresh(m.which);
    if (m.type === 'move') move(m.id, m.column);
    if (m.type === 'images') for (const url of (m.urls || []).slice(0, 30)) image(url).then(data => post({ type: 'image', url, data }));
    if (m.type === 'download' && /^https:\/\//.test(m.url)) (async () => post({ type: 'download', id: m.id, name: m.name, ...await fileFetch(m.url, /(^|\.)linear\.app$/.test(new URL(m.url).hostname) ? { Authorization: await ctx.secrets.get(KEY) || '' } : {}) }))();
    if (m.type === 'detail') detail(m.id).then(issue => post({ type: 'detail', issue }), e => post({ type: 'detail', error: e.message, id: m.id }));
    if (m.type === 'open' && /^https:\/\//.test(m.url)) vscode.env.openExternal(vscode.Uri.parse(m.url));
    if (m.type === 'copy' && m.text) vscode.env.clipboard.writeText(m.text).then(() => vscode.window.setStatusBarMessage(`$(copy) Copiado: ${m.text}`, 2500));
    if (m.type === 'key') askKey();
    if (m.type === 'state') ctx.globalState.update('panel360.linearBoard', m.which).then(sumChanged);
    if (m.type === 'uiState' && m.s && typeof m.s === 'object') ctx.globalState.update('panel360.ui.board', m.s).then(sumChanged);
  });
  // Se actualiza solo mientras la pestaña está a la vista, cada panel360.linear.refresh segundos (60 por defecto)
  restartTimer();
  // Al volver a la pestaña: si la última carga es más vieja que el intervalo de actualización, se actualiza ya,
  // sin esperar a la próxima vuelta del reloj (que solo corre con la pestaña a la vista)
  const stale = () => lastLoad && Date.now() - lastLoad > Math.max(15, vscode.workspace.getConfiguration('panel360').get('linear.refresh', 60)) * 1000;
  panel.onDidChangeViewState(e => { if (e.webviewPanel.visible) { if (stale()) refresh(); } });
  // al volver a VS Code desde otra aplicación, lo mismo (mientras estaba en segundo plano no se consultó)
  const win = vscode.window.onDidChangeWindowState(st => { if (st.focused && panel && panel.visible && stale()) refresh(); });
  panel.onDidDispose(() => { panel = null; clearInterval(timer); win.dispose(); });
  current = (ctx.globalState.get('panel360.linearBoard') || 'mine');
}

let lastLoad = 0;  // hora de la última carga que llegó al tablero
function restartTimer() {
  clearInterval(timer);
  if (!panel) return;
  const secs = vscode.workspace.getConfiguration('panel360').get('linear.refresh', 60);
  // solo con la pestaña a la vista y la ventana de VS Code en primer plano: si no, no se consulta nada
  timer = setInterval(() => { if (panel && panel.visible && vscode.window.state.focused) refresh(); }, Math.max(15, secs) * 1000);
}

// Resumen para la barra lateral: lo mismo que el tablero (su proyecto y sus filtros), en curso y por hacer. Si el
// tablero acaba de cargar ese mismo proyecto, se usan esas issues y no se consulta nada.
let sumCache = { t: 0, k: '', data: null }, lastMe = null, onSum = () => {};
const boardKey = () => `${(ctx.globalState.get('panel360.linearBoard') || 'mine')}|${JSON.stringify(bsum.savedFilters(ctx.globalState.get('panel360.ui.board')))}`;
async function summary(maxAge = 120000) {
  if (!(await ctx.secrets.get(KEY))) return { connected: false };
  const which = (ctx.globalState.get('panel360.linearBoard') || 'mine'), f = bsum.savedFilters(ctx.globalState.get('panel360.ui.board'));
  const k = boardKey();
  if (sumCache.data && sumCache.k === k && Date.now() - sumCache.t < maxAge) return sumCache.data;
  try {
    let issues, me = lastMe;
    if (which === 'mine') {
      const d = await gql(`query { viewer { id assignedIssues(first: 100, orderBy: updatedAt,
        filter: { state: { type: { in: ["started", "unstarted"] } } }) { nodes { ${ISSUE} } } } }`);
      issues = d.viewer.assignedIssues.nodes; me = d.viewer.id;
    } else if (current === which && lastIssues.length && Date.now() - lastLoad < maxAge) issues = lastIssues;
    else issues = await loadIssues(which);
    if (!me) me = lastMe = (await gql('query { viewer { id } }')).viewer.id;
    const name = which === 'mine' ? '' : ctx.globalState.get('panel360.linearBoardName', '') || 'proyecto';
    sumCache = { t: Date.now(), k, data: { connected: true, ...bsum.summarize(issues, f, me), scope: name, note: bsum.label(f, which === 'mine') } };
  } catch (e) {
    sumCache = { t: Date.now(), k, data: { connected: e.code !== 'nokey', error: e.message } };
  }
  return sumCache.data;
}
// La vista lateral se entera cuando el tablero cambia de proyecto, de filtros o vuelve a cargar
const onSummary = fn => { onSum = fn; };
function sumChanged() { if (boardKey() !== sumCache.k || !sumCache.data) onSum(); }

function register(context) {
  ctx = context;
  context.subscriptions.push(
    vscode.commands.registerCommand('panel360.linear', open),
    vscode.commands.registerCommand('panel360.linearKey', askKey),
    vscode.commands.registerCommand('panel360.linearForget', forgetKey),
    { dispose: () => { if (panel) panel.dispose(); } },
    vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('panel360.linear.refresh')) restartTimer(); }),
  );
}

// ¿Hay API key guardada? (para el diagnóstico; no consulta Linear)
const hasKey = async () => !!(await ctx.secrets.get(KEY));

// Desde la vista lateral: abre (o trae al frente) el tablero y, en él, el detalle de una tarea. Si el panel recién se crea,
// el pedido espera a que la página avise que está lista.
let wantOpen = null;
function openIssue(id) {
  if (typeof id !== 'string' || !id) return;
  if (panel) { panel.reveal(); post({ type: 'openIssue', id }); return; }
  wantOpen = id; open();
}

module.exports = { register, summary, onSummary, hasKey, openIssue };
