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

function summarize(issues, f, me) {
  const list = issues.filter(i => pass(i, f, me));
  return { started: list.filter(i => i.state.type === 'started'), unstarted: list.filter(i => i.state.type === 'unstarted').length };
}

module.exports = { savedFilters, summarize, label };
