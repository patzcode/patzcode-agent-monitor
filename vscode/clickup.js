// Tablero kanban de ClickUp en una pestaña del editor, con la misma página que el de Linear (media/kanban.js).
// Lee y escribe con la API REST v2 de ClickUp (https://api.clickup.com/api/v2) usando un token personal (pk_…)
// guardado en el almacén seguro de VS Code (SecretStorage). El token solo se manda a api.clickup.com.
// Escribe solo cuando cambias el estado de una tarea (arrastrándola o desde el detalle).
//
// ClickUp no tiene proyectos como Linear: Workspace → Space → Folder → List → Task, y cada lista tiene sus
// propios estados. Aquí cada lista hace de «proyecto» y las tareas se convierten a la forma que espera el tablero.
const vscode = require('vscode');
const { fileFetch } = require('./filefetch');
const { apiFetch } = require('./apifetch');
const bsum = require('./boardsum');
const crypto = require('crypto');

const API = 'https://api.clickup.com/api/v2';
const KEY = 'panel360.clickupApiKey';
const ORDER = ['triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled'];
// Tipos de estado de ClickUp → los del tablero: open (por hacer), custom (en curso), done y closed (terminado)
const TYPE = { open: 'unstarted', custom: 'started', done: 'completed', closed: 'completed' };
const PRIO_NAME = { 1: 'Urgente', 2: 'Alta', 3: 'Normal', 4: 'Baja' };

let ctx = null, panel = null, timer = null, current = 'mine', lastIssues = [];

async function req(path, opts = {}) {
  const key = await ctx.secrets.get(KEY);
  if (!key) throw Object.assign(new Error('Falta el token de ClickUp'), { code: 'nokey' });
  const res = await apiFetch('ClickUp', API + path, {
    method: opts.method || 'GET',
    headers: { Authorization: key, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const body = res.body;
  if (res.status === 401 || (body && /^OAUTH_0(19|2[0-9]|77)$/.test(body.ECODE || ''))) {
    throw Object.assign(new Error('ClickUp rechazó el token'), { code: 'badkey' });
  }
  if (res.status === 429) throw new Error('ClickUp limita las consultas por minuto; reintenta en un momento');
  if (!res.ok) throw new Error(`ClickUp respondió ${res.status}${body && body.err ? ': ' + body.err : ''}`);
  return body || {};
}

// Fechas: ClickUp las da en milisegundos (como texto)
const iso = ms => ms ? new Date(Number(ms)).toISOString() : null;
const day = ms => { if (!ms) return null; const d = new Date(Number(ms)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const user = u => u ? { id: String(u.id), name: u.username || u.initials || 'alguien', color: u.color || '' } : null;
const status = s => ({ id: s.id || s.status, name: s.status, type: TYPE[s.type] || 'started', color: s.color || '#87909e', position: Number(s.orderindex) || 0 });
const listUrl = (teamId, listId) => `https://app.clickup.com/${teamId}/v/li/${listId}`;

// Espacios y sus listas. Con muchos espacios no se puede pedir todo de una vez (ClickUp permite ~100 consultas
// por minuto con un token personal): al abrir se piden solo los espacios (una consulta por workspace) y las listas
// de cada espacio se cargan de a una en segundo plano (o al tiro si lo abres en el buscador). El índice de
// nombres e ids se guarda en globalState para buscar al instante la próxima vez.
const BASE_TTL = 5 * 60 * 1000, SPACE_TTL = 60 * 60 * 1000, IDX = 'panel360.clickupIndex';
let base = null;                 // { t, me, teams }
const spaces = new Map();        // id → { id, name, team, statuses, lists: null | [{ id, name, folder, folderStatuses, statuses, order }], t }
let queue = [], pumping = false, pausedUntil = 0;
// Registro en Output → «Panel 360 · ClickUp»: qué se pidió y cuánto llegó (sin el token), para diagnosticar
let out = null;
const log = msg => { if (!out) out = vscode.window.createOutputChannel('Panel 360 · ClickUp'); out.appendLine(`[${new Date().toLocaleTimeString('es-CL')}] ${msg}`); };

function restoreIndex() {
  const saved = ctx.globalState.get(IDX);
  if (!saved || !Array.isArray(saved.spaces)) return;
  for (const sp of saved.spaces) spaces.set(sp.id, { ...sp, t: 0 });  // t: 0 → se vuelve a pedir en segundo plano
}
function saveIndex() {
  ctx.globalState.update(IDX, { spaces: [...spaces.values()].map(({ t, ...sp }) => sp) });
}

async function loadBase(force) {
  if (base && !force && Date.now() - base.t < BASE_TTL) return base;
  const [{ user: me }, { teams }] = await Promise.all([req('/user'), req('/team')]);
  const seen = new Set();
  for (const t of teams || []) {
    const { spaces: sp } = await req(`/team/${t.id}/space?archived=false`);
    for (const s of sp || []) {
      const id = String(s.id), old = spaces.get(id);
      seen.add(id);
      spaces.set(id, { id, name: s.name, team: String(t.id), statuses: (s.statuses || []).map(status), lists: old ? old.lists : null, t: old ? old.t : 0 });
    }
  }
  for (const id of [...spaces.keys()]) if (!seen.has(id)) spaces.delete(id);  // espacios borrados o sin acceso
  base = { t: Date.now(), me: { id: String(me.id), name: me.username || me.initials || '' }, teams: teams || [] };
  saveIndex();
  return base;
}

async function loadSpace(id, force) {
  const sp = spaces.get(id);
  if (!sp) return null;
  if (sp.lists && sp.folders && !force && Date.now() - sp.t < SPACE_TTL) return sp;
  const [{ folders }, { lists: loose }] = await Promise.all([req(`/space/${id}/folder?archived=false`), req(`/space/${id}/list?archived=false`)]);
  const lists = [];
  const add = (l, f) => lists.push({ id: String(l.id), name: l.name, folder: f ? f.name : '', folderId: f ? String(f.id) : '',
    statuses: (l.statuses && l.statuses.length ? l.statuses : f && f.override_statuses && f.statuses && f.statuses.length ? f.statuses : []).map(status),
    order: [f ? f.orderindex : -1, l.orderindex || 0] });
  for (const l of loose || []) add(l, null);
  for (const f of folders || []) for (const l of f.lists || []) add(l, f);
  lists.sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1]);
  sp.folders = (folders || []).map(f => ({ id: String(f.id), name: f.name, order: f.orderindex || 0 })).sort((a, b) => a.order - b.order);
  sp.lists = lists; sp.t = Date.now();
  saveIndex();
  return sp;
}

// Carga en segundo plano las listas de los espacios que faltan, una cada 2 s (≈60 consultas por minuto como máximo)
function pump() {
  if (pumping || !panel) return;
  queue = [...spaces.values()].filter(sp => !sp.lists || !sp.folders || Date.now() - sp.t > SPACE_TTL).map(sp => sp.id);
  if (!queue.length) return;
  pumping = true;
  const step = async () => {
    if (!panel || !queue.length) { pumping = false; postProjects(); return; }
    if (!panel.visible) { pumping = false; return; }  // pestaña oculta: se pausa; al volver a ella sigue
    if (Date.now() < pausedUntil) { setTimeout(step, pausedUntil - Date.now()); return; }
    const id = queue.shift();
    try { await loadSpace(id); } catch (e) { if (/limita/.test(e.message)) { pausedUntil = Date.now() + 30000; queue.unshift(id); } }
    postProjects();
    setTimeout(step, 2000);
  };
  step();
}

// Lo que ve el buscador: los espacios (se pueden abrir completos) y las listas ya conocidas de cada uno
function projects() {
  const multi = base && base.teams.length > 1, tname = new Map((base ? base.teams : []).map(t => [String(t.id), t.name]));
  const out = [];
  for (const sp of [...spaces.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'))) {
    const group = (multi ? `${tname.get(sp.team) || ''} · ` : '') + sp.name;
    out.push({ id: 'sp:' + sp.id, kind: 'space', name: sp.name, group, path: multi ? tname.get(sp.team) || '' : '', url: `https://app.clickup.com/${sp.team}/home`,
      loaded: !!sp.lists, n: sp.lists ? sp.lists.length : null });
    // Carpetas (se abren completas o se despliegan) y listas; short es el nombre sin la carpeta, para el árbol
    for (const f of sp.folders || []) out.push({ id: 'fd:' + f.id, kind: 'folder', space: 'sp:' + sp.id, name: f.name, group, path: sp.name,
      url: `https://app.clickup.com/${sp.team}/home`, n: (sp.lists || []).filter(l => l.folderId === f.id).length });
    for (const l of sp.lists || []) out.push({ id: l.id, kind: 'list', space: 'sp:' + sp.id, folder: l.folderId ? 'fd:' + l.folderId : '',
      name: l.folder ? `${l.folder} / ${l.name}` : l.name, short: l.name, group, path: l.folder ? `${sp.name} / ${l.folder}` : sp.name, url: listUrl(sp.team, l.id) });
  }
  return out;
}
function postProjects() { post({ type: 'projects', projects: projects(), pending: queue.length + (pumping ? 1 : 0) }); }

const findFolder = id => { for (const sp of spaces.values()) for (const f of sp.folders || []) if (f.id === id) return { f, sp }; return null; };
const findList = id => { for (const sp of spaces.values()) for (const l of sp.lists || []) if (l.id === id) return { l, sp }; return null; };

// Estados de una lista: los suyos, los de su carpeta o los de su espacio
async function statesOf(listId, spaceId) {
  const hit = findList(listId);
  if (hit) return hit.l.statuses.length ? hit.l.statuses : hit.sp.statuses;
  try {
    const l = await req(`/list/${listId}`);
    if (l.statuses && l.statuses.length) return l.statuses.map(status);
    if (l.space) spaceId = String(l.space.id);
  } catch (_) {}
  return (spaces.get(spaceId) || {}).statuses || [];
}

// Tarea de ClickUp → la forma de un issue del tablero
function issue(t) {
  const as = (t.assignees || []).map(user);
  const est = t.points != null ? String(t.points) : t.time_estimate ? `${Math.round(t.time_estimate / 360000) / 10} h` : null;
  return {
    id: t.id, identifier: t.custom_id || `#${t.id}`, title: t.name, url: t.url,
    priority: t.priority ? Number(t.priority.id || t.priority.orderindex) || 0 : 0, estimate: est,
    dueDate: day(t.due_date), createdAt: iso(t.date_created), updatedAt: iso(t.date_updated),
    completedAt: iso(t.date_done || t.date_closed), sortOrder: parseFloat(t.orderindex) || 0,
    state: status(t.status || {}), assignee: as[0] || null, assignees: as,
    labels: { nodes: (t.tags || []).map(g => ({ name: g.name, color: g.tag_bg || g.tag_fg || '#87909e' })) },
    project: t.list ? { id: String(t.list.id), name: t.list.name } : null,
    team: { id: t.list ? String(t.list.id) : '', key: '' },
    spaceId: t.space ? String(t.space.id) : '',
    parentId: t.parent || null,
  };
}

// Tareas: las mías (en todos los workspaces), las de un espacio o las de una lista. Las abiertas van todas, sin
// importar cuándo se actualizaron (hasta 500); las cerradas, solo las de los últimos 30 días, para no traer años
// de historia. (Antes se pedían las actualizadas en 90 días y las tareas abiertas viejas no aparecían.)
async function loadIssues(which, t) {
  const seen = new Map();
  const pages = async (path, keep = () => true, max = 5) => {
    for (let page = 0; page < max; page++) {
      const d = await req(`${path}&page=${page}`);
      for (const x of d.tasks || []) if (keep(x) && !seen.has(x.id)) seen.set(x.id, x);
      if (d.last_page || !d.tasks || d.tasks.length < 100) break;
    }
  };
  const closedSince = Date.now() - 30 * 86400000;
  const closed = x => x.status && x.status.type === 'closed';
  // Cerradas: en «mis tareas», las de los últimos 30 días; en un espacio, carpeta o lista, todas (hasta 500) para que
  // el avance (terminadas / total) sea el real. El tablero igual muestra solo las de las últimas 2 semanas.
  const both = async (base, allClosed) => {
    await pages(`${base}&subtasks=true&order_by=updated`);
    await pages(`${base}&subtasks=true&order_by=updated&include_closed=true${allClosed ? '' : `&date_updated_gt=${closedSince}`}`, closed, allClosed ? 5 : 2);
  };
  if (which === 'mine') {
    for (const team of t.teams) await both(`/team/${team.id}/task?assignees[]=${encodeURIComponent(t.me.id)}`);
  } else if (which.startsWith('fd:')) {  // una carpeta completa (en la API de ClickUp las carpetas son «project_ids»)
    const hit = findFolder(which.slice(3));
    if (!hit) throw new Error('Esa carpeta ya no existe o no tienes acceso');
    await both(`/team/${hit.sp.team}/task?project_ids[]=${encodeURIComponent(hit.f.id)}`, true);
  } else if (which.startsWith('sp:')) {  // un espacio completo
    const sp = spaces.get(which.slice(3));
    if (!sp) throw new Error('Ese espacio ya no existe o no tienes acceso');
    await both(`/team/${sp.team}/task?space_ids[]=${encodeURIComponent(sp.id)}`, true);
  } else {
    await both(`/list/${encodeURIComponent(which)}/task?archived=false`, true);
  }
  return [...seen.values()].map(issue);
}

// Columnas: un estado por nombre, ordenadas por tipo (por hacer → terminado) y posición
function columns(issues, states = []) {
  const cols = new Map();
  for (const s of states) if (!cols.has(s.name)) cols.set(s.name, { ...s, issues: [] });
  for (const i of issues) {
    if (!cols.has(i.state.name)) cols.set(i.state.name, { ...i.state, issues: [] });
    cols.get(i.state.name).issues.push(i);
  }
  for (const c of cols.values()) c.issues.sort((a, b) => (a.priority || 5) - (b.priority || 5) || (b.updatedAt > a.updatedAt ? 1 : -1));
  return [...cols.values()].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type) || a.position - b.position);
}

// Detalle de una tarea (con sub-tareas, descripción en markdown y comentarios): se pide solo al abrirla
// Comentario de ClickUp → markdown. ClickUp manda el comentario con formato como una lista de fragmentos al estilo
// Quill: texto con atributos en línea (bold, italic, strike, code, link) y, en el «\n» que cierra cada línea, los
// atributos de bloque (list, code-block, blockquote, header). Además hay fragmentos especiales: menciones de
// personas («tag») y de tareas, emojis, imágenes y adjuntos. `comment_text` (texto plano) queda de respaldo.
function wrapMd(text, a) {
  if (!a || !text.trim()) return text;
  const lead = text.match(/^\s*/)[0], trail = text.match(/\s*$/)[0];  // los espacios quedan fuera de las marcas
  let t = text.trim();
  if (a.code) t = '`' + t.replace(/`/g, 'ˋ') + '`';
  else {
    if (a.bold) t = `**${t}**`;
    if (a.italic) t = `*${t}*`;
    if (a.strike) t = `~~${t}~~`;
  }
  if (a.link) t = `[${t}](${a.link})`;
  return lead + t + trail;
}
function segMd(s) {
  const type = s.type || '';
  if (type === 'tag') return `**@${(s.user && (s.user.username || s.user.email)) || String(s.text || '').replace(/^@/, '')}**`;
  if (type === 'emoticon' && s.emoticon && s.emoticon.code) {
    try { return String.fromCodePoint(...String(s.emoticon.code).split('-').map(h => parseInt(h, 16))); } catch (_) { return s.text || ''; }
  }
  if (type === 'image' && s.image) return `\n![${s.text || 'imagen'}](${s.image.url || s.image.thumbnail_large || ''})\n`;
  if (type === 'attachment' && s.attachment) return `[📎 ${s.text || s.attachment.title || 'adjunto'}](${s.attachment.url || ''})`;
  if (type === 'task_mention' && s.task_mention) return `**#${s.task_mention.task_id || ''}**`;
  if (type === 'link_mention' && s.link_mention) return `[${s.text || s.link_mention.url}](${s.link_mention.url})`;
  return wrapMd(String(s.text || ''), s.attributes);
}
function commentMd(x) {
  const segs = Array.isArray(x.comment) ? x.comment : null;
  if (!segs || !segs.length) return x.comment_text || '';
  const out = [];
  let line = '', inCode = false, num = 0, last = '';
  // al cambiar de tipo de bloque (lista, cita, código, párrafo) va una línea en blanco, o markdown los junta
  const kind = k => { if (last && last !== k && out.length && out[out.length - 1] !== '') out.push(''); last = k; };
  const flush = block => {
    const b = block || {};
    const code = b['code-block'];
    if (code && !inCode) { kind('code'); out.push('```'); inCode = true; }
    if (!code && inCode) { out.push('```'); inCode = false; out.push(''); last = ''; }
    if (code) { out.push(line); line = ''; return; }
    const list = b.list && (b.list.list || b.list);
    const indent = '  '.repeat(Math.max(0, Number(b.indent) || 0));
    if (list === 'ordered') num++; else num = 0;
    const pre = list === 'bullet' ? `${indent}- ` : list === 'ordered' ? `${indent}${num}. ` : list === 'checked' ? `${indent}- [x] `
      : list === 'unchecked' ? `${indent}- [ ] ` : b.blockquote ? '> ' : b.header ? '#'.repeat(Math.min(3, Number(b.header) || 3) + 1) + ' ' : '';
    kind(list ? 'list' : b.blockquote ? 'quote' : b.header ? 'head' : 'para');
    out.push(pre + line); line = '';
    if (!list && !b.blockquote && !b.header) out.push('');  // párrafo: línea en blanco para que markdown lo separe
  };
  for (const s of segs) {
    if (!s.type && typeof s.text === 'string' && s.text.includes('\n')) {
      const parts = s.text.split('\n');
      parts.forEach((p, k) => {
        if (k > 0) flush(k === parts.length - 1 ? s.attributes : null);
        line += wrapMd(p, s.attributes && !s.attributes.list && !s.attributes['code-block'] ? s.attributes : null);
      });
    } else line += segMd(s);
  }
  if (line) flush(null);
  if (inCode) out.push('```');
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
// Respuestas en hilo: se piden solo para los comentarios que las tienen (hasta 15, por el límite de la API)
async function withReplies(list) {
  const nodes = list.map(commentNode);
  const asks = list.map((x, k) => [x, k]).filter(([x]) => Number(x.reply_count) > 0).slice(0, 15);
  await Promise.all(asks.map(async ([x, k]) => {
    try { nodes[k].replies = ((await req(`/comment/${encodeURIComponent(x.id)}/reply`)).comments || []).slice().reverse().map(commentNode); }
    catch (_) { nodes[k].replyCount = Number(x.reply_count); }
  }));
  return nodes;
}
const commentNode = x => ({ body: commentMd(x), createdAt: iso(x.date), user: user(x.user), replies: [] });

async function detail(id) {
  const [t, c] = await Promise.all([
    req(`/task/${encodeURIComponent(id)}?include_subtasks=true&include_markdown_description=true`),
    req(`/task/${encodeURIComponent(id)}/comment`).catch(() => ({ comments: [] })),
  ]);
  const it0 = applyPending(issue(t));
  const parent = t.parent ? lastIssues.find(i => i.id === t.parent) : null;
  const hit = t.list ? findList(String(t.list.id)) : null;
  return {
    ...it0, description: t.markdown_description || t.text_content || '', priorityLabel: PRIO_NAME[it0.priority] || 'Sin prioridad',
    startedAt: null, branchName: '', cycle: null,
    assignee: it0.assignees.length ? { name: it0.assignees.map(a => a.name).join(', ') } : null,
    creator: user(t.creator),
    project: t.list ? { name: hit && hit.l.folder ? `${hit.l.folder} / ${hit.l.name}` : t.list.name, url: hit ? listUrl(hit.sp.team, hit.l.id) : t.url } : null,
    team: { key: '', name: (t.space && spaces.get(String(t.space.id)) || {}).name || '' },
    parent: t.parent ? { id: t.parent, identifier: parent ? parent.identifier : `#${t.parent}`, title: parent ? parent.title : 'tarea principal' } : null,
    children: { nodes: (t.subtasks || []).map(s => ({ id: s.id, identifier: s.custom_id || `#${s.id}`, title: s.name, state: status(s.status || {}), assignee: user((s.assignees || [])[0]) })) },
    comments: { nodes: await withReplies((c.comments || []).slice().reverse()) },
    // Adjuntos de verdad (archivos subidos), con lo necesario para mostrarlos: tipo, tamaño, quién y cuándo
    attachments: { nodes: (t.attachments || []).filter(a => a && a.url && !a.deleted).map(a => ({
      title: a.title || a.url, url: a.url, file: true, ext: String(a.extension || (String(a.title || '').match(/\.([a-z0-9]{1,5})$/i) || [])[1] || '').toLowerCase(),
      mime: a.mimetype || '', size: Number(a.size) || 0, date: a.date ? new Date(Number(a.date)).toISOString() : null,
      by: a.user ? (a.user.username || a.user.email || '') : '' })) },
  };
}

// Imágenes de las descripciones y comentarios: se descargan aquí y se pasan a la vista como data: URI.
// El token de ClickUp no se manda: los adjuntos de ClickUp se sirven con enlaces firmados.
const imgs = new Map();
async function image(url) {
  if (imgs.has(url)) return imgs.get(url);
  let data = '';
  try {
    if (new URL(url).protocol !== 'https:') throw new Error('solo https');
    const res = await fetch(url, { redirect: 'follow' });
    const type0 = (res.headers.get('content-type') || '').split(';')[0].trim();
    if (!res.ok) throw new Error(String(res.status));
    if (Number(res.headers.get('content-length')) > 8 * 1024 * 1024) throw new Error('muy grande');
    const buf = Buffer.from(await res.arrayBuffer());
    // Algunos adjuntos llegan como application/octet-stream: se reconoce la imagen por sus primeros bytes
    const sniff = buf[0] === 0x89 && buf[1] === 0x50 ? 'image/png' : buf[0] === 0xff && buf[1] === 0xd8 ? 'image/jpeg'
      : buf.subarray(0, 4).toString() === 'GIF8' ? 'image/gif' : buf.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : '';
    const type = /^image\/(png|jpeg|gif|webp|avif|bmp)/.test(type0) ? type0 : sniff;
    if (!type) throw new Error(`no es imagen: ${type0}`);
    if (buf.length > 8 * 1024 * 1024) throw new Error('muy grande');
    data = `data:${type.split(';')[0]};base64,${buf.toString('base64')}`;
  } catch (_) { data = ''; }
  if (imgs.size > 200) imgs.clear();
  imgs.set(url, data);
  return data;
}

function post(msg) { if (panel) panel.webview.postMessage(msg); }

// Una carpeta o lista elegida (por ejemplo desde «recientes») puede ser de un espacio que todavía no se cargó:
// se pregunta a ClickUp de qué espacio es y se carga ese espacio antes de armar el tablero.
async function ensureKnown(which) {
  try {
    if (which.startsWith('fd:') && !findFolder(which.slice(3))) {
      const f = await req(`/folder/${encodeURIComponent(which.slice(3))}`);
      if (f && f.space && spaces.has(String(f.space.id))) await loadSpace(String(f.space.id));
    } else if (!which.startsWith('sp:') && which !== 'mine' && !findList(which)) {
      const l = await req(`/list/${encodeURIComponent(which)}`);
      if (l && l.space && spaces.has(String(l.space.id))) await loadSpace(String(l.space.id));
    }
  } catch (_) { /* sin datos del espacio: se arma igual, con los estados que haya */ }
}

// Cada carga lleva un número: si mientras tanto se eligió otra cosa (o empezó otra carga), la respuesta vieja se
// descarta. Si no, la que llegaba última ganaba aunque fuera de la selección anterior.
let refreshSeq = 0;
async function refresh(which = current, force) {
  current = which;
  const seq = ++refreshSeq;
  post({ type: 'loading' });
  try {
    const t = await loadBase(force);
    if (force) for (const sp of spaces.values()) sp.t = 0;  // ↻: las listas también se vuelven a pedir (en segundo plano)
    await ensureKnown(which);
    const issues = await loadIssues(which, t);
    if (seq !== refreshSeq) return;
    issues.forEach(applyPending);
    lastIssues = issues;
    // Columnas: las de las listas involucradas (y las del espacio si es un espacio completo), aunque estén vacías
    const ids = new Map(issues.filter(i => i.project).map(i => [i.project.id, i.spaceId]));
    const fd = which.startsWith('fd:') ? findFolder(which.slice(3)) : null;
    const sp = which.startsWith('sp:') ? spaces.get(which.slice(3)) : fd ? fd.sp : null;
    if (fd) { for (const l of fd.sp.lists || []) if (l.folderId === fd.f.id) ids.set(l.id, fd.sp.id); }  // columnas de todas sus listas
    else if (!sp && which !== 'mine') ids.set(which, '');
    const states = (sp ? sp.statuses : []).concat(...await Promise.all([...ids].slice(0, 12).map(([id, s]) => statesOf(id, s).catch(() => []))));
    const hit = sp ? null : findList(which);
    const name = fd ? fd.f.name : sp ? sp.name : hit ? hit.l.name : null;
    const title = name || (issues[0] && issues[0].project && which === issues[0].project.id ? issues[0].project.name : null);
    if (panel) panel.title = which === 'mine' ? 'ClickUp · mis tareas' : `ClickUp · ${title || 'lista'}`;
    if (seq !== refreshSeq) return;
    const cols = columns(issues, states);
    log(`${which === 'mine' ? 'mis tareas' : name || which}: ${issues.length} tareas, ${cols.length} columnas (${cols.map(c => `${c.name} ${c.issues.length}`).join(', ')}) · ${spaces.size} espacios`);
    pump();
    lastLoad = Date.now();
    if (which !== 'mine') ctx.globalState.update('panel360.clickupBoardName', title || name || '');
    sumCache.t = 0; onSum();  // la barra lateral muestra lo recién cargado (sin otra consulta)
    post({ type: 'data', me: t.me, projects: projects(), pending: queue.length + (pumping ? 1 : 0), current: which, columns: cols, at: Date.now() });
  } catch (e) {
    log(`error al leer ${which}: ${e.message}`);
    if (seq !== refreshSeq) return;
    post({ type: 'error', code: e.code || '', msg: e.message });
  }
}

// Cambios de estado recién hechos: mientras ClickUp todavía devuelva el anterior (hasta 2 min) se muestra el nuevo
const pending = new Map();
const PENDING_TTL = 2 * 60 * 1000;
function applyPending(it) {
  const p = it && pending.get(it.id);
  if (!p) return it;
  if (it.state.name.toLowerCase() === p.state.name.toLowerCase() || Date.now() - p.t > PENDING_TTL) pending.delete(it.id);
  else it.state = { ...it.state, ...p.state };
  return it;
}

async function move(id, columnName) {
  let it = lastIssues.find(i => i.id === id);
  if (!it) {  // p. ej. una sub-tarea abierta desde el detalle que no está en el tablero
    try { it = issue(await req(`/task/${encodeURIComponent(id)}`)); }
    catch (e) { post({ type: 'moved', id, error: `No se pudo leer la tarea: ${e.message}` }); return; }
  }
  if (!it || it.state.name === columnName) return;
  try {
    const listId = it.project && it.project.id;
    const st = (await statesOf(listId, it.spaceId)).find(s => s.name.toLowerCase() === columnName.toLowerCase());
    if (!st) throw new Error(`la lista «${it.project ? it.project.name : '?'}» no tiene el estado «${columnName}»`);
    const r = await req(`/task/${encodeURIComponent(id)}`, { method: 'PUT', body: { status: st.name } });
    const state = r && r.status ? status(r.status) : st;
    if (state.name.toLowerCase() !== st.name.toLowerCase()) throw new Error(`ClickUp dejó la tarea en «${state.name}»`);
    pending.set(id, { state, t: Date.now() });
    it.state = { ...it.state, ...state };
    post({ type: 'moved', id, identifier: it.identifier, state });
    vscode.window.setStatusBarMessage(`$(check) ${it.identifier} → ${state.name}`, 4000);
    setTimeout(() => refresh(), 2000);
  } catch (e) {
    const msg = `No se pudo mover ${it.identifier}: ${e.code === 'badkey' ? 'ClickUp rechazó el token' : e.message}`;
    post({ type: 'moved', id, error: msg });
    vscode.window.showErrorMessage(msg);
    refresh();
  }
}

async function setConnected() {
  vscode.commands.executeCommand('setContext', 'panel360.clickupConnected', await hasKey());
}

async function askKey() {
  const key = await vscode.window.showInputBox({
    title: 'Conectar ClickUp',
    prompt: 'Token personal de ClickUp (avatar → Settings → Apps → API Token). Se guarda en el almacén seguro de VS Code.',
    password: true, ignoreFocusOut: true, placeHolder: 'pk_…',
    validateInput: v => v && v.trim().startsWith('pk_') ? null : 'Debe empezar con pk_',
  });
  if (!key) return false;
  await ctx.secrets.store(KEY, key.trim());
  base = null; spaces.clear(); ctx.globalState.update(IDX, undefined); sumCache = { t: 0, k: '', data: null };
  setConnected();
  if (panel) refresh();
  return true;
}

async function forgetKey() {
  await ctx.secrets.delete(KEY);
  base = null; spaces.clear(); ctx.globalState.update(IDX, undefined); sumCache = { t: 0, k: '', data: null };
  setConnected();
  vscode.window.showInformationMessage('Panel 360: se borró el token de ClickUp de este equipo.');
  if (panel) refresh();
}

const attr = v => JSON.stringify(v || {}).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function open() {
  if (panel) { panel.reveal(); refresh(); return; }
  const media = vscode.Uri.joinPath(ctx.extensionUri, 'media');
  panel = vscode.window.createWebviewPanel('panel360.clickup', 'ClickUp', vscode.ViewColumn.Active,
    { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
  panel.iconPath = { light: vscode.Uri.joinPath(media, 'icon-light.svg'), dark: vscode.Uri.joinPath(media, 'icon-dark.svg') };
  const nonce = crypto.randomBytes(16).toString('base64');
  const u = (...p) => panel.webview.asWebviewUri(vscode.Uri.joinPath(media, ...p));
  panel.webview.html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src ${panel.webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${u('kanban.css')}"></head><body class="clickup" data-prov="clickup" data-state="${attr(ctx.globalState.get('panel360.ui.clickup'))}"><div id="app"><p class="dim pad">Cargando ClickUp…</p></div>
<script nonce="${nonce}" src="${u('vendor', 'marked.js')}"></script><script nonce="${nonce}" src="${u('vendor', 'purify.js')}"></script>
<script nonce="${nonce}" src="${u('kanban.js')}"></script></body></html>`;
  panel.webview.onDidReceiveMessage(m => {
    if (m.type === 'ready') refresh(m.which || current);
    if (m.type === 'ready' && wantOpen) { post({ type: 'openIssue', id: wantOpen }); wantOpen = null; }
    if (m.type === 'refresh') refresh(m.which || current, true);  // ↻: vuelve a pedir también listas y estados
    if (m.type === 'select') refresh(m.which);
    // El buscador abrió un espacio cuyas listas no se conocen todavía: se piden al tiro
    if (m.type === 'space' && spaces.has(m.id)) loadSpace(m.id).then(postProjects, e => post({ type: 'error', code: e.code || '', msg: e.message }));
    if (m.type === 'move') move(m.id, m.column);
    if (m.type === 'images') for (const url of (m.urls || []).slice(0, 30)) image(url).then(data => post({ type: 'image', url, data }));
    if (m.type === 'download' && /^https:\/\//.test(m.url)) (async () => post({ type: 'download', id: m.id, name: m.name, ...await fileFetch(m.url, {}) }))();
    if (m.type === 'detail') detail(m.id).then(it => post({ type: 'detail', issue: it }), e => post({ type: 'detail', error: e.message, id: m.id }));
    if (m.type === 'open' && /^https:\/\//.test(m.url)) vscode.env.openExternal(vscode.Uri.parse(m.url));
    if (m.type === 'copy' && m.text) vscode.env.clipboard.writeText(m.text).then(() => vscode.window.setStatusBarMessage(`$(copy) Copiado: ${m.text}`, 2500));
    if (m.type === 'key') askKey();
    if (m.type === 'state') ctx.globalState.update('panel360.clickupBoard', m.which).then(sumChanged);
    if (m.type === 'uiState' && m.s && typeof m.s === 'object') ctx.globalState.update('panel360.ui.clickup', m.s).then(sumChanged);
  });
  restartTimer();
  // Al volver a la pestaña: si la última carga es más vieja que el intervalo de actualización, se actualiza ya,
  // sin esperar a la próxima vuelta del reloj (que solo corre con la pestaña a la vista)
  const stale = () => lastLoad && Date.now() - lastLoad > Math.max(30, vscode.workspace.getConfiguration('panel360').get('linear.refresh', 60)) * 1000;
  panel.onDidChangeViewState(e => { if (e.webviewPanel.visible) { if (stale()) refresh(); pump(); } });
  // al volver a VS Code desde otra aplicación, lo mismo (mientras estaba en segundo plano no se consultó)
  const win = vscode.window.onDidChangeWindowState(st => { if (st.focused && panel && panel.visible && stale()) refresh(); });
  panel.onDidDispose(() => { panel = null; clearInterval(timer); win.dispose(); });
  current = (ctx.globalState.get('panel360.clickupBoard') || 'mine');
}

// Se actualiza solo mientras la pestaña está a la vista, con el mismo ritmo que el tablero de Linear
let lastLoad = 0;  // hora de la última carga que llegó al tablero
function restartTimer() {
  clearInterval(timer);
  if (!panel) return;
  const secs = vscode.workspace.getConfiguration('panel360').get('linear.refresh', 60);
  // solo con la pestaña a la vista y la ventana de VS Code en primer plano: si no, no se consulta nada
  timer = setInterval(() => { if (panel && panel.visible && vscode.window.state.focused) refresh(); }, Math.max(30, secs) * 1000);
}

// Resumen para la vista lateral y el panel: lo mismo que el tablero (su espacio, carpeta o lista y sus filtros), en
// curso y por hacer. Si el tablero acaba de cargar esa misma selección, se usan esas tareas y no se consulta nada.
let sumCache = { t: 0, k: '', data: null }, onSum = () => {};
const boardKey = () => `${(ctx.globalState.get('panel360.clickupBoard') || 'mine')}|${JSON.stringify(bsum.savedFilters(ctx.globalState.get('panel360.ui.clickup')))}`;
async function summary(maxAge = 120000) {
  if (!(await ctx.secrets.get(KEY))) return { connected: false };
  const which = (ctx.globalState.get('panel360.clickupBoard') || 'mine'), f = bsum.savedFilters(ctx.globalState.get('panel360.ui.clickup'));
  const k = boardKey();
  if (sumCache.data && sumCache.k === k && Date.now() - sumCache.t < maxAge) return sumCache.data;
  try {
    const t = await loadBase();
    let issues;
    if (which === 'mine') {
      issues = [];
      for (const team of t.teams) {
        const d = await req(`/team/${team.id}/task?assignees[]=${encodeURIComponent(t.me.id)}&subtasks=true&order_by=updated`);
        issues.push(...(d.tasks || []).map(issue));
      }
    } else if (current === which && lastIssues.length && Date.now() - lastLoad < maxAge) issues = lastIssues;
    else { await ensureKnown(which); issues = await loadIssues(which, t); }
    const name = which === 'mine' ? '' : ctx.globalState.get('panel360.clickupBoardName', '') || 'lista';
    sumCache = { t: Date.now(), k, data: { connected: true, ...bsum.summarize(issues, f, t.me.id), scope: name, note: bsum.label(f, which === 'mine').replace('asignados', 'asignadas') } };
  } catch (e) {
    sumCache = { t: Date.now(), k, data: { connected: e.code !== 'nokey', error: e.message } };
  }
  return sumCache.data;
}
// La vista lateral se entera cuando el tablero cambia de selección, de filtros o vuelve a cargar
const onSummary = fn => { onSum = fn; };
function sumChanged() { if (boardKey() !== sumCache.k || !sumCache.data) onSum(); }

function register(context) {
  ctx = context;
  context.subscriptions.push(
    vscode.commands.registerCommand('panel360.clickup', open),
    vscode.commands.registerCommand('panel360.clickupKey', askKey),
    vscode.commands.registerCommand('panel360.clickupForget', forgetKey),
    { dispose: () => { if (panel) panel.dispose(); } },
    vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('panel360.linear.refresh')) restartTimer(); }),
  );
  setConnected();
  restoreIndex();
}

// ¿Hay token guardado? (para el diagnóstico; no consulta ClickUp)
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
