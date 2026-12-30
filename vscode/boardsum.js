// Resumen de un tablero (Linear o ClickUp) para la vista lateral: lo mismo que muestra el tablero, es decir su
// proyecto o lista y los filtros que dejaste puestos (Responsable, Prioridad, Etiqueta, Milestone, Proyecto/Lista).
// Los filtros vienen del estado guardado del tablero (globalState) y se aplican igual que en media/kanban.js.

const F0 = { who: [], prio: [], lab: [], ms: [], pj: [] };
function savedFilters(s) {
  s = s || {};
  const f = { ...F0, ...(s.f || {}) };
  if (s.onlyMine && !s.f) f.who = ['@me'];
  return f;
}
const VALS = {
  who: (i, me) => { const as = i.assignees || (i.assignee ? [i.assignee] : []); return as.length ? as.map(a => a.id === me ? '@me' : a.id) : ['none']; },
  prio: i => [String(i.priority || 0)],
  lab: i => ((i.labels && i.labels.nodes) || []).length ? i.labels.nodes.map(l => l.name) : ['none'],
  ms: i => [i.projectMilestone ? i.projectMilestone.id : 'none'],
  pj: i => [i.project ? i.project.id : 'none'],
};
const pass = (i, f, me) => Object.keys(VALS).every(k => !(f[k] || []).length || VALS[k](i, me).some(v => f[k].includes(v)));

// Qué dice la nota de la sección: «asignados a mí», «todos», «2 responsables»… y si hay más filtros puestos
function label(f, mine) {
  const w = f.who || [];
  let who = mine ? 'asignados a mí' : !w.length ? 'todos' : w.length === 1 && w[0] === '@me' ? 'asignados a mí'
    : w.length === 1 && w[0] === 'none' ? 'sin responsable' : `${w.length} responsable${w.length === 1 ? "" : "s"}`;
  const more = ['prio', 'lab', 'ms', 'pj'].filter(k => (f[k] || []).length).length;
  return more ? `${who} · ${more} filtro${more === 1 ? '' : 's'}` : who;
}

// items: las tareas abiertas (sin terminadas ni canceladas) en forma corta, para listarlas, filtrarlas y agruparlas en la vista lateral
const ORDER = { started: 0, unstarted: 1, backlog: 2, triage: 3 };
const who = i => (i.assignees || (i.assignee ? [i.assignee] : [])).map(a => a.name).filter(Boolean);
const where = i => i.project ? i.project.name : i.repo ? String(i.repo).split('/').pop() : '';
function summarize(issues, f, me) {
  const list = issues.filter(i => pass(i, f, me));
  const items = list.filter(i => !['completed', 'canceled'].includes(i.state.type))
    .map((i, k) => ({ i, k })).sort((a, b) => (ORDER[a.i.state.type] ?? 9) - (ORDER[b.i.state.type] ?? 9) || a.k - b.k).slice(0, 300)
    .map(({ i }) => ({ id: i.id, identifier: i.identifier || '', title: i.title, url: i.url, state: { name: i.state.name, type: i.state.type, color: i.state.color },
      who: who(i), pj: where(i) }));
  return { started: list.filter(i => i.state.type === 'started'), unstarted: list.filter(i => i.state.type === 'unstarted').length, items };
}

module.exports = { savedFilters, summarize, label };
