// Tablero kanban de GitHub Projects en una pestaña del editor, con la misma página que Linear y ClickUp (media/kanban.js).
// Lee y escribe con la API GraphQL de GitHub (https://api.github.com/graphql) usando un token personal guardado en el
// almacén seguro de VS Code (SecretStorage). El token solo se manda a api.github.com.
// Escribe solo cuando cambias el estado de un ítem: en un Project, su campo Status; en «Mis issues», cerrar o reabrir.
//
// Cada Project (del usuario o de sus organizaciones) hace de «proyecto»; sus columnas son las opciones del campo
// Status. «Mis issues» son los issues y pull requests abiertos asignados a ti, en columnas Abierto y Cerrado.
const vscode = require('vscode');
const { fileFetch } = require('./filefetch');
const { apiFetch } = require('./apifetch');
const bsum = require('./boardsum');
const crypto = require('crypto');

const API = 'https://api.github.com/graphql';
const KEY = 'panel360.githubToken';
const ORDER = ['triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled'];

let ctx = null, panel = null, timer = null, current = 'mine', lastIssues = [], lastStatus = null;
let out = null;
const log = msg => { if (!out) out = vscode.window.createOutputChannel('Panel 360 · GitHub'); out.appendLine(`[${new Date().toLocaleTimeString('es-CL')}] ${msg}`); };

async function gql(query, variables = {}) {
  const key = await ctx.secrets.get(KEY);
  if (!key) throw Object.assign(new Error('Falta el token de GitHub'), { code: 'nokey' });
  const res = await apiFetch('GitHub', API, {
    method: 'POST',
    headers: { Authorization: `bearer ${key}`, 'Content-Type': 'application/json', 'User-Agent': 'panel-360' },
    body: JSON.stringify({ query, variables }),
  });
  const body = res.body;
  if (res.status === 401) throw Object.assign(new Error('GitHub rechazó el token'), { code: 'badkey' });
  if (res.status === 403 && /rate limit/i.test((body && body.message) || '')) throw new Error('GitHub limita las consultas por hora; reintenta más tarde');
  if (!res.ok) throw new Error(`GitHub respondió ${res.status}${body && body.message ? ': ' + body.message : ''}`);
  const errs = (body && body.errors) || [];
  if (errs.length && !(body && body.data)) {
    const m = errs.map(e => e.message).join('; ');
    if (/SAML|SSO/i.test(m)) throw new Error('La organización exige autorizar el token con SSO: en GitHub, Settings → Developer settings → Personal access tokens → Configure SSO → Authorize');
    if (/INSUFFICIENT_SCOPES|scope/i.test(m + errs.map(e => e.type).join(' '))) throw new Error(`Al token le faltan permisos (necesita repo, read:org y project): ${m}`);
    throw new Error(`GitHub: ${m}`);
  }
  if (!body) throw new Error('GitHub envió una respuesta que no se pudo leer');
  if (errs.length) log(`avisos de GitHub: ${errs.map(e => e.message).join('; ').slice(0, 300)}`);
  return body.data;
}

const day = s => s ? String(s).slice(0, 10) : null;
const user = u => u ? { id: u.login, name: u.name || u.login, color: '' } : null;
// Nombre de una opción de Status → tipo del tablero (por hacer, en curso, terminado…)
function typeOf(name) {
  const n = String(name || '').toLowerCase();
  if (/cancel|descart|won.?t|wontfix|rechaz/.test(n)) return 'canceled';
  if (/done|hech|termin|complet|closed|cerrad|merged|listo para prod|shipped/.test(n)) return 'completed';
  if (/backlog|icebox|someday|algún día/.test(n)) return 'backlog';
  if (/triage|inbox|nuev|new/.test(n)) return 'triage';
  if (/todo|to do|por hacer|pendiente|ready|planned|next/.test(n)) return 'unstarted';
  return 'started';
}
const COLORS = { GRAY: '#8b949e', BLUE: '#4493f8', GREEN: '#3fb950', YELLOW: '#d29922', ORANGE: '#db6d28', RED: '#f85149', PINK: '#db61a2', PURPLE: '#a371f7' };
const NOSTATUS = { id: '', name: 'Sin estado', type: 'backlog', color: '#8b949e', position: -1 };
const OPEN = { id: 'open', name: 'Abierto', type: 'unstarted', color: '#3fb950', position: 0 };
const CLOSED = { id: 'closed', name: 'Cerrado', type: 'completed', color: '#a371f7', position: 1 };
function prioOf(name) {
  const n = String(name || '').toLowerCase();
  if (!n) return 0;
  if (/urg|crit|p0|🔥/.test(n)) return 1;
  if (/high|alta|p1/.test(n)) return 2;
  if (/med|p2|normal/.test(n)) return 3;
  if (/low|baja|p3|p4/.test(n)) return 4;
  return 0;
}

// Cuenta y Projects (los tuyos y los de tus organizaciones), cada 5 min como máximo
const BASE_TTL = 5 * 60 * 1000;
let base = null;  // { t, me, projects: [{ id, title, url, owner, number }] }
async function loadBase(force) {
  if (base && !force && Date.now() - base.t < BASE_TTL) return base;
  const d = await gql(`query { viewer { login name
    projectsV2(first: 50) { nodes { id number title url closed } }
    organizations(first: 50) { nodes { login projectsV2(first: 50, orderBy: { field: UPDATED_AT, direction: DESC }) { nodes { id number title url closed } } } } } }`);
  const v = d.viewer, projects = [];
  for (const p of (v.projectsV2 && v.projectsV2.nodes) || []) if (p && !p.closed) projects.push({ ...p, owner: v.login });
  for (const o of (v.organizations && v.organizations.nodes) || []) for (const p of (o && o.projectsV2 && o.projectsV2.nodes) || []) if (p && !p.closed) projects.push({ ...p, owner: o.login });
  base = { t: Date.now(), me: { id: v.login, name: v.name || v.login }, projects };
  return base;
}
function projects() {
  return (base ? base.projects : []).slice().sort((a, b) => a.owner.localeCompare(b.owner, 'es') || a.title.localeCompare(b.title, 'es'))
    .map(p => ({ id: p.id, kind: 'list', name: p.title, group: p.owner, path: p.owner, url: p.url }));
}

const ITEM_F = 'id number title url state createdAt updatedAt closedAt repository { name nameWithOwner } assignees(first: 5) { nodes { login name } } labels(first: 10) { nodes { name color } } milestone { id title dueOn }';
// Solo los issues: su tipo (Task, Bug, Feature…) y los campos de la organización (Priority, Risk, Start date, Target date…)
const NAMED = f => `field { ... on ${f} { name } }`;
const ISSUE_X = `issueType { name color } issueFieldValues(first: 20) { nodes { __typename
  ... on IssueFieldSingleSelectValue { name color ${NAMED('IssueFieldSingleSelect')} }
  ... on IssueFieldMultiSelectValue { value ${NAMED('IssueFieldMultiSelect')} }
  ... on IssueFieldDateValue { value ${NAMED('IssueFieldDate')} }
  ... on IssueFieldTextValue { value ${NAMED('IssueFieldText')} }
  ... on IssueFieldNumberValue { value ${NAMED('IssueFieldNumber')} } } }`;
const BOTH = `... on Issue { ${ITEM_F} ${ISSUE_X} parent { id number title } } ... on PullRequest { ${ITEM_F} }`;
const CONTENT = `content { __typename ... on DraftIssue { id title createdAt updatedAt assignees(first: 5) { nodes { login name } } } ${BOTH} }`;
// Campos propios del Project (Size, Frente, Estimate, fechas…); Status y Title ya van aparte
const PCOMMON = 'field { ... on ProjectV2FieldCommon { name } }';
const PFIELDS = `fields: fieldValues(first: 30) { nodes { __typename
  ... on ProjectV2ItemFieldSingleSelectValue { name color ${PCOMMON} }
  ... on ProjectV2ItemFieldNumberValue { number ${PCOMMON} }
  ... on ProjectV2ItemFieldTextValue { text ${PCOMMON} }
  ... on ProjectV2ItemFieldDateValue { date ${PCOMMON} }
  ... on ProjectV2ItemFieldIterationValue { title ${PCOMMON} } } }`;

// Valores de campos (de la organización y del Project) → [{ name, value, color }], sin repetir el nombre
function fieldList(c, pf) {
  const out = new Map();
  const put = (name, value, color) => { if (!name || value == null || value === '' || out.has(name)) return; out.set(name, { name, value: String(value), color: color ? COLORS[color] || '#8b949e' : '' }); };
  for (const v of (c && c.issueFieldValues && c.issueFieldValues.nodes) || []) if (v && v.field) put(v.field.name, v.__typename === 'IssueFieldSingleSelectValue' ? v.name : v.value, v.color);
  for (const v of (pf && pf.nodes) || []) if (v && v.field) put(v.field.name, v.name != null ? v.name : v.number != null ? v.number : v.text != null ? v.text : v.date != null ? v.date : v.title, v.color);
  for (const k of ['Status', 'Title']) out.delete(k);
  return [...out.values()];
}
// Los campos conocidos van a su sitio (prioridad, riesgo, estimación, fechas); el resto se muestra como «Nombre: valor»
const RISK_ES = { high: 'alto', medium: 'medio', low: 'bajo', critical: 'crítico', urgent: 'crítico' };
function placeFields(fields, milestoneDue) {
  const take = re => { const k = fields.findIndex(f => re.test(f.name)); return k < 0 ? null : fields.splice(k, 1)[0]; };
  const prio = take(/^(priority|prioridad)$/i), risk = take(/^(risk|riesgo)$/i);
  const size = take(/^(size|tamaño|estimate|estimación|points|puntos)$/i);
  const start = take(/^(start date|inicio|fecha de inicio)$/i), target = take(/^(target date|due date|vence|fecha límite|fecha objetivo)$/i);
  return {
    priority: prio ? prioOf(prio.value) : 0, prioName: prio ? prio.value : '',
    risk: risk ? { name: risk.value, es: RISK_ES[risk.value.toLowerCase()] || risk.value, color: risk.color || '#8b949e' } : null,
    estimate: size ? size.value : null,
    startDate: start ? day(start.value) : null,
    dueDate: target ? day(target.value) : milestoneDue,
    fields,
  };
}

// Contenido (issue, PR o borrador) → la forma de un issue del tablero
function issueOf(c, extra) {
  const as = ((c.assignees && c.assignees.nodes) || []).map(user);
  const repo = c.repository || null;
  return {
    id: c.id, contentId: c.id, kind: c.__typename,
    identifier: c.__typename === 'DraftIssue' ? 'borrador' : `${repo ? repo.name : ''}#${c.number}`,
    title: c.title || '(sin título)', url: c.url || '',
    ...placeFields(fieldList(c, extra && extra.pfields), c.milestone ? day(c.milestone.dueOn) : null),
    type: c.issueType ? { name: c.issueType.name, color: COLORS[c.issueType.color] || '#8b949e' } : c.__typename === 'PullRequest' ? { name: 'PR', color: '#8b949e' } : null,
    createdAt: c.createdAt, updatedAt: c.updatedAt, completedAt: c.closedAt || null, sortOrder: 0,
    state: c.state === 'OPEN' || c.__typename === 'DraftIssue' ? { ...OPEN } : { ...CLOSED },
    assignee: as[0] || null, assignees: as,
    labels: { nodes: ((c.labels && c.labels.nodes) || []).map(l => ({ name: l.name, color: '#' + (l.color || '8b949e') })) },
    project: repo ? { id: repo.nameWithOwner, name: repo.name } : null,
    team: { id: '', key: '' }, repo: repo ? repo.nameWithOwner : '',
    parentId: c.parent ? c.parent.id : null, parentInfo: c.parent || null,
    milestone: c.milestone ? c.milestone.title : '',
    // Los milestones son de cada repo: los del mismo nombre se juntan en un solo grupo
    projectMilestone: c.milestone ? { id: 'ms:' + c.milestone.title, name: c.milestone.title, dueOn: day(c.milestone.dueOn) } : null,
    ...extra, pfields: undefined,
  };
}

// Ítems de un Project (hasta 500, sin los archivados) con su Status y su prioridad si el Project tiene ese campo
async function loadProject(id) {
  const items = [];
  let after = null, status = null, title = '', url = '';
  for (let page = 0; page < 5; page++) {
    const d = await gql(`query($id: ID!, $after: String) { node(id: $id) { ... on ProjectV2 { title url
      field(name: "Status") { ... on ProjectV2SingleSelectField { id options { id name color } } }
      items(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { id isArchived
        status: fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name optionId } }
        ${PFIELDS}
        ${CONTENT} } } } } }`, { id, after });
    const p = d.node;
    if (!p) throw new Error('Ese Project ya no existe o no tienes acceso');
    title = p.title; url = p.url;
    if (p.field && p.field.options) status = { fieldId: p.field.id, options: p.field.options.map((o, k) => ({ id: o.id, name: o.name, type: typeOf(o.name), color: COLORS[o.color] || '#8b949e', position: k })) };
    for (const it of p.items.nodes) if (it && !it.isArchived && it.content) items.push(it);
    if (!p.items.pageInfo.hasNextPage) break;
    after = p.items.pageInfo.endCursor;
  }
  const byContent = new Map(items.map(it => [it.content.id, it.id]));
  const opts = status ? status.options : [];
  const issues = items.map((it, k) => {
    const st = it.status && opts.find(o => o.id === it.status.optionId);
    const i = issueOf(it.content, { id: it.id, sortOrder: k, pfields: it.fields, state: st ? { ...st } : { ...NOSTATUS },
      project: { id, name: title }, url: it.content.url || url });
    if (i.parentId) i.parentId = byContent.get(i.parentId) || i.parentId;  // la principal, si está en el Project, con su id de ítem
    return i;
  });
  return { issues, status, title, url };
}

// «Mis issues»: abiertos asignados a ti (issues y PR) y los cerrados en los últimos 30 días
async function loadMine() {
  const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const q = `query($a: String!, $b: String!) {
    a: search(query: $a, type: ISSUE, first: 100) { nodes { __typename ${BOTH} } }
    b: search(query: $b, type: ISSUE, first: 50) { nodes { __typename ${BOTH} } } }`;
  const d = await gql(q, { a: 'is:open assignee:@me archived:false sort:updated-desc', b: `is:closed assignee:@me archived:false closed:>=${since} sort:updated-desc` });
  const seen = new Map();
  for (const n of [...d.a.nodes, ...d.b.nodes]) if (n && n.id && !seen.has(n.id)) seen.set(n.id, issueOf(n));
  return [...seen.values()];
}

// Identificador corto: sin el prefijo que comparten todos los repos a la vista (miapp-plugin#24 → plugin#24)
function shortIds(issues) {
  const repoOf = i => String(i.repo || '').split('/')[1] || '';
  const repos = [...new Set(issues.map(repoOf).filter(Boolean))];
  let pre = '';
  if (repos.length > 1) {
    pre = repos.reduce((a, b) => { let k = 0; while (k < a.length && a[k] === b[k]) k++; return a.slice(0, k); });
    pre = pre.slice(0, pre.lastIndexOf('-') + 1);
  }
  for (const i of issues) if (i.kind !== 'DraftIssue' && repoOf(i)) i.shortId = repos.length === 1 ? i.identifier.slice(i.identifier.indexOf('#')) : pre ? i.identifier.slice(pre.length) : '';
}
// Milestones de los ítems a la vista, con su avance (cerrados / total) y su fecha
function milestonesOf(issues) {
  const by = new Map();
  for (const i of issues) if (i.projectMilestone) {
    const m = by.get(i.projectMilestone.id) || { id: i.projectMilestone.id, name: i.projectMilestone.name, targetDate: i.projectMilestone.dueOn, n: 0, done: 0 };
    m.n++; if (i.state.type === 'completed') m.done++;
    by.set(m.id, m);
  }
  return [...by.values()].sort((a, b) => String(a.targetDate || '9').localeCompare(String(b.targetDate || '9')) || a.name.localeCompare(b.name, 'es'))
    .map((m, k) => ({ id: m.id, name: m.name, targetDate: m.targetDate, sortOrder: k, progress: m.n ? 100 * m.done / m.n : 0 }));
}

function columns(issues, states) {
  const cols = new Map();
  for (const s of states) if (!cols.has(s.name)) cols.set(s.name, { ...s, issues: [] });
  for (const i of issues) {
    if (!cols.has(i.state.name)) cols.set(i.state.name, { ...i.state, issues: [] });
    cols.get(i.state.name).issues.push(i);
  }
  for (const c of cols.values()) c.issues.sort((a, b) => (a.priority || 5) - (b.priority || 5) || a.sortOrder - b.sortOrder || (b.updatedAt > a.updatedAt ? 1 : -1));
  // En un Project, las columnas van en el orden del campo Status (el que eligió el equipo); «Sin estado» primero
  return [...cols.values()].sort((a, b) => states.length ? a.position - b.position : ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || a.position - b.position);
}

// Imágenes subidas a GitHub (user-attachments): en repos privados el markdown trae un enlace que exige sesión, pero
// el HTML ya renderizado trae la misma imagen con un enlace firmado. Se cambia una por otra (el token no se usa).
// Imágenes con ruta relativa al repo (![](assets/x.png)): se completan con la rama del PR (o la por defecto) para pedirlas por la API
function relImages(md, repo, ref) {
  if (!md || !repo) return md || '';
  return md.replace(/(!\[[^\]]*\]\()(?![a-z]+:|#|\/\/)\.?\/?([^)\s]+)/gi, (all, pre, path) => `${pre}https://github.com/${repo}/blob/${ref || 'HEAD'}/${path}`);
}
function signImages(md, html) {
  if (!md || !html) return md || '';
  const signed = new Map();
  for (const m of String(html).matchAll(/src="(https:\/\/private-user-images\.githubusercontent\.com\/[^"]+)"/g)) {
    const u = m[1].replace(/&amp;/g, '&'), id = (u.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/) || [])[0];
    if (id) signed.set(id, u);
  }
  return md.replace(/https:\/\/github\.com\/user-attachments\/assets\/([0-9a-f-]{36})/g, (all, id) => signed.get(id) || all);
}

// Desarrollo de un issue: los PR que lo cierran (con sus commits), los commits que lo mencionan y los PR que solo lo citan
const DEV_ISSUE = 'id number title url state repository { nameWithOwner }';
const DEV_PR = `${DEV_ISSUE} isDraft`;
const DEV_C = 'oid abbreviatedOid messageHeadline url committedDate';
const DEV_ON_ISSUE = `closedByPullRequestsReferences(first: 10, includeClosedPrs: true) { nodes { ${DEV_PR} mergeCommit { oid } commits(last: 50) { totalCount nodes { commit { ${DEV_C} } } } } }
      timelineItems(last: 50, itemTypes: [CROSS_REFERENCED_EVENT, REFERENCED_EVENT]) { nodes { __typename
        ... on CrossReferencedEvent { source { __typename ... on PullRequest { ${DEV_PR} } } }
        ... on ReferencedEvent { commit { ${DEV_C} } } } }`;
const DEV_ON_PR = `commits(last: 50) { totalCount nodes { commit { ${DEV_C} } } } closingIssuesReferences(first: 10) { nodes { ${DEV_ISSUE} } }`;
const PR_STATE = { MERGED: { name: 'Fusionado', type: 'completed', color: '#a371f7' }, OPEN: { name: 'Abierto', type: 'started', color: '#3fb950' }, CLOSED: { name: 'Cerrado', type: 'canceled', color: '#f85149' }, DRAFT: { name: 'Borrador', type: 'backlog', color: '#8b949e' } };
function devOf(c, boardId = id => id) {
  const list = x => ((x && x.nodes) || []).filter(Boolean);  // lo que el token no puede ver llega como null
  const here = c.repository && c.repository.nameWithOwner;
  const ref = (p, state) => ({ id: boardId(p.id), identifier: `${p.repository && p.repository.nameWithOwner !== here ? p.repository.nameWithOwner : ''}#${p.number}`, title: p.title, url: p.url, state });
  const pr = p => ref(p, PR_STATE[p.isDraft && p.state === 'OPEN' ? 'DRAFT' : p.state] || PR_STATE.OPEN);
  const commit = x => ({ oid: x.oid, short: x.abbreviatedOid, title: x.messageHeadline, url: x.url, date: x.committedDate });
  const commits = x => list(x).map(n => n.commit).filter(Boolean).map(commit).reverse();  // el más nuevo primero
  if (c.__typename === 'PullRequest') return { prs: [], mentions: [], issues: list(c.closingIssuesReferences).map(i => ref(i, i.state === 'OPEN' ? { ...OPEN } : { ...CLOSED })), commits: commits(c.commits), total: (c.commits && c.commits.totalCount) || 0, url: `${c.url}/commits` };
  const closing = list(c.closedByPullRequestsReferences), prs = closing.map(p => ({ ...pr(p), commits: commits(p.commits), total: (p.commits && p.commits.totalCount) || 0 }));
  const seen = new Set(closing.flatMap(p => [p.id, p.mergeCommit && p.mergeCommit.oid, ...list(p.commits).map(n => n.commit && n.commit.oid)]));
  const once = k => !seen.has(k) && !!seen.add(k);
  const ev = list(c.timelineItems).reverse();
  return { prs, issues: [],
    commits: ev.filter(e => e.commit && once(e.commit.oid)).map(e => commit(e.commit)),
    mentions: ev.filter(e => e.source && e.source.__typename === 'PullRequest' && once(e.source.id)).map(e => pr(e.source)) };
}

async function detail(id) {
  const it0 = lastIssues.find(i => i.id === id || i.contentId === id);
  const cid = it0 ? it0.contentId : id;
  const d = await gql(`query($id: ID!) { node(id: $id) { __typename
    ... on DraftIssue { id title body createdAt updatedAt creator { login } assignees(first: 10) { nodes { login name } } }
    ... on Issue { id number title url state body bodyHTML createdAt updatedAt closedAt author { login } repository { name nameWithOwner url }
      assignees(first: 10) { nodes { login name } } labels(first: 20) { nodes { name color } } milestone { id title dueOn } parent { id number title } ${ISSUE_X}
      ${DEV_ON_ISSUE}
      subIssues(first: 50) { nodes { id number title state assignees(first: 1) { nodes { login name } } } }
      comments(last: 50) { nodes { author { login } body bodyHTML createdAt } } }
    ... on PullRequest { id number title url state body bodyHTML createdAt updatedAt closedAt headRefName author { login } repository { name nameWithOwner url } ${DEV_ON_PR}
      files(first: 100) { totalCount nodes { path additions deletions changeType } }
      assignees(first: 10) { nodes { login name } } labels(first: 20) { nodes { name color } } milestone { id title dueOn }
      comments(last: 50) { nodes { author { login } body bodyHTML createdAt } } } } }`, { id: cid });
  const c = d.node;
  if (!c) throw new Error('No encuentro ese ítem o no tienes acceso');
  const base0 = it0 || issueOf(c);
  const it = applyPending({ ...base0 });
  const byContent = new Map(lastIssues.map(i => [i.contentId, i]));
  const parent = c.parent ? byContent.get(c.parent.id) : null;
  const as = ((c.assignees && c.assignees.nodes) || []).map(user);
  return {
    ...it, description: relImages(signImages(c.body || '', c.bodyHTML), c.repository && c.repository.nameWithOwner, c.headRefName), priorityLabel: ({ 1: 'Urgente', 2: 'Alta', 3: 'Media', 4: 'Baja' })[it.priority] || 'Sin prioridad',
    startedAt: null, branchName: c.headRefName || '', cycle: null,
    prFiles: c.files ? { total: c.files.totalCount || 0, url: `${c.url}/files`, nodes: (c.files.nodes || []).filter(Boolean).map(f => ({ path: f.path, add: f.additions || 0, del: f.deletions || 0, kind: f.changeType })) } : null,
    assignee: as.length ? { name: as.map(a => a.name).join(', ') } : null,
    creator: user(c.author || c.creator),
    project: it.project ? { name: it.project.name, url: (base && (base.projects.find(p => p.id === it.project.id) || {}).url) || (c.repository && c.repository.url) || it.url } : null,
    team: { key: '', name: c.repository ? c.repository.nameWithOwner : '' },
    parent: c.parent ? { id: parent ? parent.id : c.parent.id, identifier: `#${c.parent.number}`, title: c.parent.title } : null,
    children: { nodes: ((c.subIssues && c.subIssues.nodes) || []).map(s => {
      const inBoard = byContent.get(s.id);
      return { id: inBoard ? inBoard.id : s.id, identifier: `#${s.number}`, title: s.title, state: inBoard ? inBoard.state : s.state === 'OPEN' ? { ...OPEN } : { ...CLOSED }, assignee: user(((s.assignees || {}).nodes || [])[0]) };
    }) },
    comments: { nodes: ((c.comments && c.comments.nodes) || []).map(x => ({ body: signImages(x.body || '', x.bodyHTML), createdAt: x.createdAt, user: user(x.author) || { name: 'alguien' }, replies: [] })) },
    attachments: { nodes: [] },
    dev: c.__typename === 'DraftIssue' ? null : devOf(c, x => (byContent.get(x) || { id: x }).id),
  };
}

// Imágenes de descripciones y comentarios: se descargan sin el token (las de GitHub van firmadas o son públicas)
const imgs = new Map();
// Imagen guardada en un repo (github.com/o/r/blob/<rama>/<ruta>?raw=true o raw.githubusercontent.com/o/r/<rama>/<ruta>): en un repo
// privado esa dirección pide sesión. Se pide por la API de contenidos con el token (solo a api.github.com). La rama puede
// tener «/», así que se prueban los cortes posibles; si la rama ya se borró (PR fusionado), la rama por defecto.
const IMG_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
async function repoImage(url) {
  const u = new URL(url);
  const m = u.hostname === 'github.com' ? /^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/.exec(u.pathname)
    : u.hostname === 'raw.githubusercontent.com' ? /^\/([^/]+)\/([^/]+)\/(.+)$/.exec(u.pathname) : null;
  if (!m) return null;
  const [, owner, repo, rest] = m, segs = rest.split('/').map(decodeURIComponent);
  const type = IMG_EXT[(segs[segs.length - 1].split('.').pop() || '').toLowerCase()];
  if (!type || segs.length < 2) return '';
  const key = await ctx.secrets.get(KEY);
  if (!key) return '';
  const get = async (path, ref) => {
    const api = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path.split('/').map(encodeURIComponent).join('/')}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`;
    const res = await fetch(api, { headers: { Authorization: `bearer ${key}`, Accept: 'application/vnd.github.raw', 'User-Agent': 'panel-360' } });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 8 * 1024 * 1024) return '';
    return `data:${type};base64,${buf.toString('base64')}`;
  };
  for (let k = 1; k < segs.length && k <= 4; k++) { const r = await get(segs.slice(k).join('/'), segs.slice(0, k).join('/')); if (r != null) return r; }
  for (let k = 1; k < segs.length && k <= 4; k++) { const r = await get(segs.slice(k).join('/'), ''); if (r != null) return r; }
  return '';
}
async function image(url) {
  if (imgs.has(url)) return imgs.get(url);
  let data = '';
  try {
    const fromRepo = await repoImage(url);
    if (fromRepo != null) { imgs.set(url, fromRepo); return fromRepo; }
    if (new URL(url).protocol !== 'https:') throw new Error('solo https');
    const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'panel-360' } });
    const type0 = (res.headers.get('content-type') || '').split(';')[0].trim();
    if (!res.ok) throw new Error(String(res.status));
    if (Number(res.headers.get('content-length')) > 8 * 1024 * 1024) throw new Error('muy grande');
    const buf = Buffer.from(await res.arrayBuffer());
    const sniff = buf[0] === 0x89 && buf[1] === 0x50 ? 'image/png' : buf[0] === 0xff && buf[1] === 0xd8 ? 'image/jpeg'
      : buf.subarray(0, 4).toString() === 'GIF8' ? 'image/gif' : buf.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : '';
    const type = /^image\/(png|jpeg|gif|webp|avif|bmp)/.test(type0) ? type0 : sniff;
    if (!type) throw new Error(`no es imagen: ${type0}`);
    if (buf.length > 8 * 1024 * 1024) throw new Error('muy grande');
    data = `data:${type};base64,${buf.toString('base64')}`;
  } catch (_) { data = ''; }
  if (imgs.size > 200) imgs.clear();
  imgs.set(url, data);
  return data;
}

// Pull requests abiertos de los repos del tablero (o, en «Mis issues», los que te involucran). Solo lectura.
const PR_F = `id number title url state isDraft createdAt updatedAt closedAt mergedAt author { login } headRefName baseRefName additions deletions changedFiles
  reviewDecision mergeable repository { name nameWithOwner } comments { totalCount }
  assignees(first: 5) { nodes { login name } } labels(first: 10) { nodes { name color } }
  reviewRequests(first: 6) { nodes { requestedReviewer { __typename ... on User { login } ... on Team { name } } } }
  latestReviews(first: 6) { nodes { author { login } state } }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
  closingIssuesReferences(first: 5) { nodes { number title url repository { name } } }`;
const REVIEW = { APPROVED: 'approved', CHANGES_REQUESTED: 'changes', REVIEW_REQUIRED: 'pending' };
function prOf(c) {
  const nodes = x => ((x && x.nodes) || []).filter(Boolean);
  const roll = nodes(c.commits)[0];
  const st = roll && roll.commit && roll.commit.statusCheckRollup ? roll.commit.statusCheckRollup.state : '';
  return {
    id: c.id, number: c.number, title: c.title, url: c.url, repo: c.repository ? c.repository.nameWithOwner : '', repoName: c.repository ? c.repository.name : '',
    state: c.state === 'MERGED' ? 'merged' : c.state === 'CLOSED' ? 'closed' : 'open', closedAt: c.mergedAt || c.closedAt || null,
    draft: !!c.isDraft, createdAt: c.createdAt, updatedAt: c.updatedAt, author: c.author ? c.author.login : '',
    head: c.headRefName, base: c.baseRefName, add: c.additions || 0, del: c.deletions || 0, files: c.changedFiles || 0,
    review: c.isDraft ? 'draft' : REVIEW[c.reviewDecision] || 'none', conflict: c.mergeable === 'CONFLICTING',
    checks: { SUCCESS: 'ok', FAILURE: 'fail', ERROR: 'fail', PENDING: 'run', EXPECTED: 'run' }[st] || '',
    comments: (c.comments && c.comments.totalCount) || 0,
    assignees: nodes(c.assignees).map(user),
    labels: nodes(c.labels).map(l => ({ name: l.name, color: '#' + (l.color || '8b949e') })),
    reviewers: [...new Set([...nodes(c.reviewRequests).map(r => r.requestedReviewer && (r.requestedReviewer.login || r.requestedReviewer.name)),
      ...nodes(c.latestReviews).map(r => r.author && r.author.login)].filter(Boolean))],
    approvedBy: nodes(c.latestReviews).filter(r => r.state === 'APPROVED' && r.author).map(r => r.author.login),
    issues: nodes(c.closingIssuesReferences).map(i => ({ id: `${i.repository ? i.repository.name : ''}#${i.number}`, title: i.title, url: i.url })),
  };
}
// Abiertos (hasta 50 por repo) y los cerrados más recientes (fusionados o no, hasta 30 por repo), con los totales de GitHub
async function loadPRs(which) {
  const ORD = 'orderBy: { field: UPDATED_AT, direction: DESC }';
  if (which === 'mine') {
    const S = q => `search(query: ${JSON.stringify(q)}, type: ISSUE, first: 50) { issueCount nodes { __typename ... on PullRequest { ${PR_F} } } }`;
    const d = await gql(`query { o: ${S('is:pr is:open archived:false involves:@me sort:updated-desc')} c: ${S('is:pr is:closed archived:false involves:@me sort:updated-desc')} }`);
    return { prs: [...d.o.nodes, ...d.c.nodes].filter(n => n && n.id).map(prOf), repos: null, total: { open: d.o.issueCount, closed: d.c.issueCount } };
  }
  const repos = [...new Set(lastIssues.map(i => i.repo).filter(Boolean))].slice(0, 20);
  if (!repos.length) return { prs: [], repos: [], total: { open: 0, closed: 0 } };
  const parts = repos.map((r, k) => { const [o, n] = r.split('/');
    return `r${k}: repository(owner: ${JSON.stringify(o)}, name: ${JSON.stringify(n)}) {
      o: pullRequests(states: OPEN, first: 50, ${ORD}) { totalCount nodes { ${PR_F} } }
      c: pullRequests(states: [MERGED, CLOSED], first: 30, ${ORD}) { totalCount nodes { ${PR_F} } } }`; });
  const d = await gql(`query { ${parts.join('\n')} }`);
  const rs = repos.map((r, k) => d[`r${k}`]).filter(Boolean);
  const nodes = x => ((x && x.nodes) || []).filter(Boolean);
  return { prs: rs.flatMap(x => [...nodes(x.o), ...nodes(x.c)]).map(prOf), repos,
    total: { open: rs.reduce((t, x) => t + x.o.totalCount, 0), closed: rs.reduce((t, x) => t + x.c.totalCount, 0) } };
}

function post(msg) { if (panel) panel.webview.postMessage(msg); }

let refreshSeq = 0, lastLoad = 0;
async function load(which) {
  if (which === 'mine') return { issues: await loadMine(), states: [OPEN, CLOSED], title: 'mis issues', status: null };
  const r = await loadProject(which);
  return { issues: r.issues, states: r.status ? [NOSTATUS, ...r.status.options] : [NOSTATUS], title: r.title, status: r.status };
}
async function refresh(which = current, force) {
  current = which;
  const seq = ++refreshSeq;
  post({ type: 'loading' });
  try {
    const t = await loadBase(force);
    const r = await load(which);
    if (seq !== refreshSeq) return;
    r.issues.forEach(applyPending);
    shortIds(r.issues);
    lastIssues = r.issues; lastStatus = r.status;
    let cols = columns(r.issues, r.states);
    if (which !== 'mine' && !r.issues.some(i => !i.state.id)) cols = cols.filter(c => c.id !== '' || c.issues.length);  // «Sin estado» solo si hay ítems ahí
    if (panel) panel.title = which === 'mine' ? 'GitHub · mis issues' : `GitHub · ${r.title}`;
    log(`${which === 'mine' ? 'mis issues' : r.title}: ${r.issues.length} ítems, ${cols.length} columnas (${cols.map(c => `${c.name} ${c.issues.length}`).join(', ')}) · ${t.projects.length} projects`);
    lastLoad = Date.now();
    if (which !== 'mine') ctx.globalState.update('panel360.githubBoardName', r.title || '');
    sumCache.t = 0; onSum();
    const pjs = projects();
    const cur = pjs.find(p => p.id === which);
    if (cur) cur.projectMilestones = { nodes: milestonesOf(r.issues) };
    post({ type: 'data', me: t.me, projects: pjs, pending: 0, current: which, columns: cols, at: Date.now() });
  } catch (e) {
    log(`error al leer ${which}: ${e.message}`);
    if (seq !== refreshSeq) return;
    post({ type: 'error', code: e.code || '', msg: e.message });
  }
}

// Cambios recién hechos: mientras GitHub todavía devuelva el estado anterior (hasta 2 min) se muestra el nuevo
const pending = new Map();
const PENDING_TTL = 2 * 60 * 1000;
function applyPending(it) {
  const p = it && pending.get(it.id);
  if (!p) return it;
  if (it.state.name === p.state.name || Date.now() - p.t > PENDING_TTL) pending.delete(it.id);
  else it.state = { ...it.state, ...p.state };
  return it;
}

async function move(id, columnName) {
  const it = lastIssues.find(i => i.id === id);
  if (!it) { post({ type: 'moved', id, error: 'Ese ítem no está en el tablero a la vista; muévelo desde su tablero' }); return; }
  if (it.state.name === columnName) return;
  try {
    let state;
    if (current === 'mine') {
      // Sin Project no hay estados propios: mover entre columnas cierra o reabre el issue. Los PR no se tocan desde aquí.
      if (it.kind !== 'Issue') throw new Error('los pull requests no se cierran ni se reabren desde el tablero');
      const close = columnName === CLOSED.name;
      await gql(close ? 'mutation($id: ID!) { closeIssue(input: { issueId: $id }) { issue { state } } }' : 'mutation($id: ID!) { reopenIssue(input: { issueId: $id }) { issue { state } } }', { id: it.contentId });
      state = close ? { ...CLOSED } : { ...OPEN };
    } else {
      if (!lastStatus) throw new Error('este Project no tiene un campo Status');
      const projectId = current;
      if (columnName === NOSTATUS.name) {
        await gql('mutation($p: ID!, $i: ID!, $f: ID!) { clearProjectV2ItemFieldValue(input: { projectId: $p, itemId: $i, fieldId: $f }) { projectV2Item { id } } }', { p: projectId, i: id, f: lastStatus.fieldId });
        state = { ...NOSTATUS };
      } else {
        const opt = lastStatus.options.find(o => o.name === columnName);
        if (!opt) throw new Error(`el Project no tiene el estado «${columnName}»`);
        await gql('mutation($p: ID!, $i: ID!, $f: ID!, $o: String!) { updateProjectV2ItemFieldValue(input: { projectId: $p, itemId: $i, fieldId: $f, value: { singleSelectOptionId: $o } }) { projectV2Item { id } } }',
          { p: projectId, i: id, f: lastStatus.fieldId, o: opt.id });
        state = { ...opt };
      }
    }
    pending.set(id, { state, t: Date.now() });
    it.state = { ...it.state, ...state };
    post({ type: 'moved', id, identifier: it.identifier, state });
    vscode.window.setStatusBarMessage(`$(check) ${it.identifier} → ${state.name}`, 4000);
    setTimeout(() => refresh(), 2000);
  } catch (e) {
    const msg = `No se pudo mover ${it.identifier}: ${e.code === 'badkey' ? 'GitHub rechazó el token' : e.message}`;
    post({ type: 'moved', id, error: msg });
    vscode.window.showErrorMessage(msg);
    refresh();
  }
}

async function setConnected() {
  vscode.commands.executeCommand('setContext', 'panel360.githubConnected', await hasKey());
}

async function askKey() {
  const key = await vscode.window.showInputBox({
    title: 'Conectar GitHub',
    prompt: 'Token personal de GitHub (classic) con permisos repo, read:org y project. Se guarda en el almacén seguro de VS Code.',
    password: true, ignoreFocusOut: true, placeHolder: 'ghp_… o github_pat_…',
    validateInput: v => v && /^(ghp_|github_pat_)/.test(v.trim()) ? null : 'Debe empezar con ghp_ o github_pat_',
  });
  if (!key) return false;
  await ctx.secrets.store(KEY, key.trim());
  base = null; sumCache = { t: 0, k: '', data: null };
  setConnected();
  if (panel) refresh();
  return true;
}

async function forgetKey() {
  await ctx.secrets.delete(KEY);
  base = null; sumCache = { t: 0, k: '', data: null };
  setConnected();
  vscode.window.showInformationMessage('Panel 360: se borró el token de GitHub de este equipo.');
  if (panel) refresh();
}

const attr = v => JSON.stringify(v || {}).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function open() {
  if (panel) { panel.reveal(); refresh(); return; }
  const media = vscode.Uri.joinPath(ctx.extensionUri, 'media');
  panel = vscode.window.createWebviewPanel('panel360.github', 'GitHub', vscode.ViewColumn.Active,
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
  panel.iconPath = { light: vscode.Uri.joinPath(media, 'icon-light.svg'), dark: vscode.Uri.joinPath(media, 'icon-dark.svg') };
  const nonce = crypto.randomBytes(16).toString('base64');
  const u = (...p) => panel.webview.asWebviewUri(vscode.Uri.joinPath(media, ...p));
  panel.webview.html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src ${panel.webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${u('kanban.css')}"></head><body class="github" data-prov="github" data-state="${attr(ctx.globalState.get('panel360.ui.github'))}"><div id="app"><p class="dim pad">Cargando GitHub…</p></div>
<script nonce="${nonce}" src="${u('vendor', 'marked.js')}"></script><script nonce="${nonce}" src="${u('vendor', 'purify.js')}"></script>
<script nonce="${nonce}" src="${u('kanban.js')}"></script></body></html>`;
  panel.webview.onDidReceiveMessage(m => {
    if (m.type === 'ready') refresh(m.which || current);
    if (m.type === 'ready' && wantOpen) { post({ type: 'openIssue', id: wantOpen }); wantOpen = null; }
    if (m.type === 'refresh') refresh(m.which || current, true);
    if (m.type === 'select') refresh(m.which);
    if (m.type === 'move') move(m.id, m.column);
    if (m.type === 'images') for (const url of (m.urls || []).slice(0, 30)) image(url).then(data => post({ type: 'image', url, data }));
    if (m.type === 'download' && /^https:\/\//.test(m.url)) (async () => post({ type: 'download', id: m.id, name: m.name, ...await fileFetch(m.url, { 'User-Agent': 'panel-360' }) }))();
    if (m.type === 'prs') { const w = current; loadPRs(w).then(r => post({ type: 'prs', which: w, ...r, at: Date.now() }), e => post({ type: 'prs', which: w, error: e.message })); }
    if (m.type === 'detail') detail(m.id).then(it => post({ type: 'detail', issue: it }), e => post({ type: 'detail', error: e.message, id: m.id }));
    if (m.type === 'open' && /^https:\/\//.test(m.url)) vscode.env.openExternal(vscode.Uri.parse(m.url));
    if (m.type === 'copy' && m.text) vscode.env.clipboard.writeText(m.text).then(() => vscode.window.setStatusBarMessage(`$(copy) Copiado: ${m.text}`, 2500));
    if (m.type === 'key') askKey();
    if (m.type === 'state') ctx.globalState.update('panel360.githubBoard', m.which).then(sumChanged);
    if (m.type === 'uiState' && m.s && typeof m.s === 'object') ctx.globalState.update('panel360.ui.github', m.s).then(sumChanged);
  });
  restartTimer();
  const stale = () => lastLoad && Date.now() - lastLoad > Math.max(30, vscode.workspace.getConfiguration('panel360').get('linear.refresh', 60)) * 1000;
  panel.onDidChangeViewState(e => { if (e.webviewPanel.visible && stale()) refresh(); });
  const win = vscode.window.onDidChangeWindowState(st => { if (st.focused && panel && panel.visible && stale()) refresh(); });
  panel.onDidDispose(() => { panel = null; clearInterval(timer); win.dispose(); });
  current = ctx.globalState.get('panel360.githubBoard') || 'mine';
}

// Se actualiza solo con la pestaña a la vista y VS Code en primer plano, al ritmo de los otros tableros
function restartTimer() {
  clearInterval(timer);
  if (!panel) return;
  const secs = vscode.workspace.getConfiguration('panel360').get('linear.refresh', 60);
  timer = setInterval(() => { if (panel && panel.visible && vscode.window.state.focused) refresh(); }, Math.max(30, secs) * 1000);
}

// Resumen para la vista lateral y el panel: lo mismo que el tablero (su Project y sus filtros), en curso y por hacer
let sumCache = { t: 0, k: '', data: null }, onSum = () => {};
const boardKey = () => `${ctx.globalState.get('panel360.githubBoard') || 'mine'}|${JSON.stringify(bsum.savedFilters(ctx.globalState.get('panel360.ui.github')))}`;
async function summary(maxAge = 120000) {
  if (!(await ctx.secrets.get(KEY))) return { connected: false };
  const which = ctx.globalState.get('panel360.githubBoard') || 'mine', f = bsum.savedFilters(ctx.globalState.get('panel360.ui.github'));
  const k = boardKey();
  if (sumCache.data && sumCache.k === k && Date.now() - sumCache.t < maxAge) return sumCache.data;
  try {
    const t = await loadBase();
    const issues = current === which && lastIssues.length && Date.now() - lastLoad < maxAge ? lastIssues : (await load(which)).issues;
    // En «mis issues» todo lo abierto es «por hacer» para el tablero; en el resumen, lo abierto cuenta como en curso
    const sumIssues = which === 'mine' ? issues.map(i => i.state.type === 'unstarted' ? { ...i, state: { ...i.state, type: 'started' } } : i) : issues;
    const name = which === 'mine' ? '' : ctx.globalState.get('panel360.githubBoardName', '') || 'project';
    sumCache = { t: Date.now(), k, data: { connected: true, ...bsum.summarize(sumIssues, f, t.me.id), scope: name, note: bsum.label(f, which === 'mine') } };
  } catch (e) {
    sumCache = { t: Date.now(), k, data: { connected: e.code !== 'nokey', error: e.message } };
  }
  return sumCache.data;
}
const onSummary = fn => { onSum = fn; };
function sumChanged() { if (boardKey() !== sumCache.k || !sumCache.data) onSum(); }

function register(context) {
  ctx = context;
  context.subscriptions.push(
    vscode.commands.registerCommand('panel360.github', open),
    vscode.commands.registerCommand('panel360.githubKey', askKey),
    vscode.commands.registerCommand('panel360.githubForget', forgetKey),
    { dispose: () => { if (panel) panel.dispose(); } },
    vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('panel360.linear.refresh')) restartTimer(); }),
  );
  setConnected();
}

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
