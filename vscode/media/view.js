// Dibuja la vista lateral con los datos que manda la extensión (una vez por actualización).
const vscode = acquireVsCodeApi();
const stored = (() => { try { return JSON.parse(document.body.dataset.state || 'null'); } catch (_) { return null; } })();
const state = vscode.getState() || (stored && stored.closed ? stored : { closed: { equipo: true } });
const app = document.getElementById('app');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = c => c >= 100 ? '$' + Math.round(c).toLocaleString('en-US') : '$' + c.toFixed(2);
const human = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : esc(n);
let prefs = { hidden: [], warn: 60, bad: 85, showStopped: true };  // llegan de la configuración
const level = p => p < prefs.warn ? 'norm' : p < prefs.bad ? 'warn' : 'bad';
function dur(s) {
  if (s == null) return '';
  s = Math.max(0, Math.round(s));
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor(s % 86400 / 3600)}h`;
}

const bar = (label, p, extra = '') => p == null ? '' : `
  <div class="kv"><span class="k">${esc(label)}</span>
    <span class="bar"><span class="fill ${level(p)}" style="width:${Math.min(100, Math.max(0, p))}%"></span></span>
    <span class="pct ${level(p)}">${Math.round(p)}%</span><span class="dim">${extra}</span></div>`;
// Esqueleto con la misma forma que lo que llega: tres tarjetas
const skTiles = (labs = ['Costo hoy', 'Tokens', 'Respuestas']) => `<div class="kp">${labs.map(l => `<div class="kpi"><span class="kl">${l}</span><span class="sk kv-sk" style="width:70%"></span><span class="sk kv-sk s" style="width:50%"></span></div>`).join('')}</div>`;
const skTable = () => `<div class="tb">${['Sesiones', 'Versión', 'Modelo'].map((l, i) => `<div class="tr"><span class="k">${l}</span><span class="sk inl" style="width:${[70, 45, 55][i]}%"></span></div>`).join('')}</div>`;
const skRow = (label, w = 70) => `<div class="kv"><span class="k">${label}</span><span class="sk inl" style="width:${w}%"></span></div>`;
// Límites de los agentes: 10 cuadritos que se llenan (uno por cada 10 %; el que está a medias, más tenue)
const blocks = (label, p, extra = '') => p == null ? '' : `
  <div class="kv" title="${Math.round(p)}% usado"><span class="k">${esc(label)}</span>
    <span class="blk">${Array.from({ length: 10 }, (_, i) => { const f = Math.max(0, Math.min(1, p / 10 - i)); return `<i class="${f >= .999 ? level(p) : f > 0 ? level(p) + ' half' : ''}"></i>`; }).join('')}</span>
    <span class="pct ${level(p)}">${Math.round(p)}%</span><span class="dim">${extra}</span></div>`;
const kv = (label, val) => `<div class="kv"><span class="k">${esc(label)}</span><span class="v">${val}</span></div>`;

function section(id, title, body, note = '') {
  if (prefs.hidden.includes(id)) return '';
  const open = !state.closed[id];
  // Las secciones con lista pueden achicarse arrastrando su borde inferior; el resto del contenido se desplaza por dentro
  const rz = RESIZABLE.includes(id), h = rz && (state.h || {})[id];
  return `<details data-id="${id}" ${open ? 'open' : ''}><summary draggable="true" title="Clic para plegar · arrastra para mover la sección"><span class="grab" aria-hidden="true">⠿</span><span class="t t-${id}">${esc(title)}</span>${note ? `<span class="note">${note}</span>` : ''}</summary><div class="body${rz ? ' rz' : ''}${h ? ' rzh' : ''}"${h ? ` style="max-height:${h}px"` : ''}>${body}</div>${rz ? `<div class="rzgrip" data-rz="${id}" title="Arrastra para cambiar la altura · doble clic: altura completa" aria-hidden="true"></div>` : ''}</details>`;
}
const RESIZABLE = ['herdr', 'sesiones', 'jobs', 'adjuntos', 'top', 'linear', 'clickup', 'github'];
// Redibuja conservando el scroll interno de las secciones achicadas
function paint(html) {
  const keep = {}; app.querySelectorAll('details[data-id] > .body.rzh').forEach(b => { keep[b.parentElement.dataset.id] = b.scrollTop; });
  app.innerHTML = html;
  for (const [id, top] of Object.entries(keep)) { const b = app.querySelector(`details[data-id="${id}"] > .body`); if (b) b.scrollTop = top; }
}

// Buscador y filtro de herdr (media/filter.js), al comienzo de su sección
const flt = herdrFilter({
  place: bar => { const b = app.querySelector('details[data-id="herdr"] .body'); if (b) b.prepend(bar); return !!b; },
  units: () => [...app.querySelectorAll('details[data-id="herdr"] .ses')].map(x => ({ box: x, head: x.querySelector('.row'), kids: [...x.querySelectorAll('.agent')] })),
  counter: () => {
    const t = app.querySelector('details[data-id="herdr"] .t'); if (!t) return null;
    t.innerHTML = 'herdr <span data-fmt="(n de t)"></span>'; return t.lastChild;
  },
  saved: () => state.flt = state.flt || {}, save: () => saveState(), redraw: () => { if (lastData) render(lastData); },
});

function spark(vals) {
  const max = Math.max(...vals, 0.0001);
  return `<span class="spark">${vals.map(v => `<i style="height:${Math.max(8, v / max * 100)}%"></i>`).join('')}</span>`;
}

const STATUS = { busy: ['ok', '●', 'trabajando'], shell: ['ok', '●', 'ejecutando comando'], waiting: ['warn', '◉', 'esperando'], idle: ['dim', '○', 'inactiva'] };

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const iso = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
function usage(u) {
  // semanas que caben en el ancho de la vista (12 px por semana), de lunes a domingo, terminando en la actual
  // cuadritos de 8 px: caben tantas semanas como permita el ancho (hasta un año) y el sobrante se reparte entre columnas
  const weeks = Math.max(8, Math.min(53, Math.floor((app.clientWidth + 2) / 10)));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const start = new Date(today); start.setDate(today.getDate() - ((today.getDay() + 6) % 7) - 7 * (weeks - 1));
  const cells = [], vals = [];
  for (let w = 0; w < weeks; w++) for (let dd = 0; dd < 7; dd++) {
    const dt = new Date(start); dt.setDate(start.getDate() + 7 * w + dd);
    const v = dt > today ? null : (u.days[iso(dt)] || 0);
    cells.push([dt, v, w, dd]); if (v) vals.push(v);
  }
  vals.sort((a, b) => a - b);
  const cuts = vals.length ? [1, 2, 3].map(q => vals[Math.min(vals.length - 1, Math.floor(vals.length * q / 4))]) : [1, 2, 3];
  const lvl = v => !v ? 0 : 1 + cuts.filter(c => v > c).length;
  let months = '', grid = '', lastW = -9;
  for (let w = 0; w < weeks; w++) {  // nombre del mes sobre su primera semana, sin encimarse con el anterior
    const dt = new Date(start); dt.setDate(start.getDate() + 7 * w);
    if ((w === 0 || dt.getDate() <= 7) && w - lastW >= 3 && w < weeks - 1) {
      months += `<span style="grid-column:${w + 1}">${MESES[dt.getMonth()]}</span>`; lastW = w;
    }
  }
  for (const [dt, v, w, dd] of cells) {
    if (v === null) continue;
    grid += `<i class="h${lvl(v)}" style="grid-column:${w + 1};grid-row:${dd + 2}" title="${dt.getDate()} ${MESES[dt.getMonth()]}: ${v ? human(v) + ' tokens' : 'sin uso'}"></i>`;
  }
  const tot = Object.values(u.days).reduce((a, b) => a + b, 0), act = Object.keys(u.days).length;
  let html = `<div class="heat" style="grid-template-columns:repeat(${weeks}, 8px)" data-weeks="${weeks}">${months}${grid}</div>
    <div class="legend dim">${human(tot)} tokens en ${act} días<span class="r">menos ${[0, 1, 2, 3, 4].map(l => `<i class="h${l}"></i>`).join('')} más</span></div>`;
  const top = (title, rows, cls) => {
    if (!rows.length) return `<div class="sub-t">${title}</div><p class="faint">sin usos registrados</p>`;
    const mx = Math.max(...rows.map(r => r[1]));
    return `<div class="sub-t">${title} <span class="dim">· 7 d / 30 d</span></div>` + rows.map(([n, c30, c7]) =>
      `<div class="row" title="${esc(n)}"><span class="name">${esc(n)}</span><span class="mini"><span class="${esc(cls)}" style="width:${Math.max(4, c30 / mx * 100)}%"></span></span><span class="dim num">${esc(c7)}</span><b class="num">${esc(c30)}</b></div>`).join('');
  };
  html += top('Skills más usadas', u.skills, 'fill-p') + top('Conectores más usados', u.mcp, 'fill-b') + top('Por terminal', u.sh || [], 'fill-b');
  return html;
}

let lastData = null, linearSum = null, clickupSum = null, githubSum = null;
const DEFAULT_ORDER = ['claude', 'sesiones', 'jobs', 'herdr', 'adjuntos', 'linear', 'clickup', 'github', 'uso', 'sistema', 'tailnet', 'top', 'equipo'];
let dragging = null, pendingRender = false, sizing = null, renaming = null;
const saveState = () => { vscode.setState(state); vscode.postMessage({ type: 'uiState', s: state }); };
function render(d) {
  lastData = d;
  const c = d.claude, s = d.sistema, out = [];

  // Agentes de código: una cabecera por agente (nombre, versión, sesiones y costo de hoy) y debajo
  // solo lo que tenga: límites del plan y uso de hoy. Los detalles van en los títulos (hover).
  const u = d.updates || {};
  const avail = (name, v, ch) => v ? ` <a class="link warn" data-act="updateNow" title="${name} ${esc(v)} está publicada (canal ${esc(ch)}). Clic para instalarla y reiniciar las sesiones en ella.">→ ${esc(v)}</a>` : '';
  const SKI = '<span class="sk inl" title="Calculando: leyendo los registros"></span>';  // pendiente en el paquete rápido
  const resets = r => r.resets_in != null ? ` <span title="Se reinicia en ${dur(r.resets_in)}">↻${dur(r.resets_in)}</span>` : '';
  const head = (name, ver, extra, ses, right, tip) => `<div class="ag-h" title="${esc(tip)}"><b>${esc(name)}</b><span class="dim">${esc(ver || '')}</span>${extra}${ses}<span class="r">${right}</span></div>`;
  const c0 = d.claude, five = c0.limits.five_hour, week = c0.limits.seven_day;
  const old = d.sessions.filter(x => x.version && x.version !== c0.version).length;
  const hOld = (d.herdr || []).filter(h => h.running && h.server_version && d.herdr_version && h.server_version !== d.herdr_version).length;
  const canRestart = (old || hOld) && (d.herdr || []).some(h => h.running);
  const restartLink = canRestart ? ` <a class="link" data-act="restart" title="Reiniciar las sesiones de herdr para que sus agentes pasen a la versión nueva, con su conversación y sus opciones. Pide confirmación y espera a las que estén ocupadas.">reiniciar…</a>` : '';
  const solo = !(d.agents || []).length;  // solo Claude: la sección ya lleva su nombre
  // Tablita Hoy / 7 días: filas [etiqueta, hoy, 7 días, clase, título]
  const modelName = m => m.replace(/-\d{8}$/, '').replace(/^(\w)/, x => x.toUpperCase()).replace(/-(\d+)-(\d+)$/, ' $1.$2').replace(/-/g, ' ');
  const fmtN = n => n == null ? '—' : n >= 1e4 ? human(n) : Number(n).toLocaleString('es');
  let cl = '<div class="ag">' + (solo ? '' : head('Claude Code', c0.version, avail('Claude Code', u.claudeNew, u.claude && u.claude.channel), '', '', ''));
  cl += five ? blocks('5 h', five.pct, resets(five)) : kv('5 h', '<span class="faint">sin datos</span> <a class="link" data-act="limits" title="Claude Code solo entrega el uso a su status line: conéctala para verlo aquí">conectar</a>');
  if (week) cl += blocks('Semana', week.pct, resets(week));
  // Tres cifras grandes (hoy) con su total de 7 días debajo; lo demás, en una línea al pie
  const tiles = ts => `<div class="kp">${ts.map(([lab, val, sub, cls, tip, aux]) => `<div class="kpi"${tip ? ` title="${esc(tip)}"` : ''}><span class="kl">${lab}</span><span class="kvr"><b class="${cls || ''}">${val}</b>${aux || ''}</span><span class="ks">${sub}</span></div>`).join('')}</div>`;
  const table = rows => `<div class="tb">${rows.filter(Boolean).map(([lab, val, right]) => `<div class="tr"><span class="k">${lab}</span><span class="v">${val}</span><span class="x">${right || ''}</span></div>`).join('')}</div>`;
  const working = (n, total) => `<span class="${n ? 'ok' : 'dim'}">●</span> ${esc(n || 0)} <span class="dim">de ${esc(total)} trabajando</span>`;
  if (d.partial) cl += skTiles();
  else cl += tiles([
    ['Costo hoy', money(c0.cost_today), `7 d ${money(c0.cost_7d)}`, 'amt', `Estimado con los precios de la API · últimos 7 días: ${money(c0.cost_7d)}`, spark(c0.per_day)],
    ['Tokens', human(c0.tokens_today), `7 d ${c0.tokens_7d != null ? human(c0.tokens_7d) : '—'}`, '', `Entrada + salida + caché. Salida: ${human(c0.out_today)} hoy · ${c0.out_7d != null ? human(c0.out_7d) : '—'} en 7 días${c0.cache_pct != null ? ` · ${esc(c0.cache_pct)}% de la entrada vino de caché` : ''}`],
    ['Respuestas', fmtN(c0.responses_today), `7 d ${fmtN(c0.responses_7d)}`, '', 'Respuestas del modelo hoy y en los últimos 7 días']]);
  const sub = [c0.running ? `<span class="ok" title="${esc(c0.running)} subagente${c0.running === 1 ? '' : 's'} corriendo">▶ ${esc(c0.running)}</span>` : '', c0.waiting_shell ? `<span class="warn" title="${esc(c0.waiting_shell)} subagente${c0.waiting_shell === 1 ? '' : 's'} esperando un comando suyo en segundo plano">◷ ${esc(c0.waiting_shell)}</span>` : ''].filter(Boolean);
  // Tablita al pie: etiqueta · valor · detalle o acción a la derecha
  const ms0 = c0.models_today || [], tot = ms0.reduce((x, m) => x + m[1], 0), ms = ms0.filter(m => m[1] / (tot || 1) >= 0.05);
  const newer = avail('Claude Code', u.claudeNew, u.claude && u.claude.channel);
  const models = ms.slice(0, 2).map(([m, c]) => `<span title="${esc(m)}: ${money(c)} hoy (${Math.round(c / tot * 100)}%)">${esc(modelName(m))}${ms.length > 1 ? ` <span class="dim">${Math.round(c / tot * 100)}%</span>` : ''}</span>`).join(' <span class="dim">·</span> ');
  const cache = c0.cache_pct != null && c0.tokens_today ? `<span class="dim" title="De la entrada de hoy, cuánto se leyó de caché (más es más barato)">caché ${esc(c0.cache_pct)}%</span>` : '';
  cl += table([
    ['Sesiones', working(c0.working, d.sessions.length), sub.join(' ')],
    solo || old ? ['Versión', `<span title="Claude Code instalado">${esc(c0.version || '?')}</span>${solo ? newer : ''}`, old ? `<span class="warn" title="${old} sesi${old === 1 ? 'ón corre' : 'ones corren'} con una versión anterior a ${esc(c0.version)}">⚠ ${old} sin actualizar</span>${restartLink}` : ''] : null,
    models || cache ? ['Modelo', models || '<span class="faint">—</span>', cache] : null]);
  cl += '</div>';
  // Los demás agentes, solo si están instalados o dejaron registros
  for (const g of d.agents || []) {
    const t = g.today || {}, w = g.week || {}, L = g.limits || {};
    cl += '<div class="ag">' + head(g.name, g.version, '', '', '', '');
    for (const [k, lab] of [['five_hour', '5 h'], ['seven_day', 'Semana'], ['month', 'Mes']]) if (L[k]) cl += blocks(lab, L[k].pct, resets(L[k]));
    if (t.tokens || t.responses || w.tokens || w.responses) {
      const sp = g.per_day && g.per_day.some(Boolean) ? spark(g.per_day) : '';
      cl += tiles([
        t.cost != null ? ['Costo hoy', money(t.cost), `7 d ${money(g.cost_7d || 0)}`, 'amt', '', sp] : null,
        ['Tokens', human(t.tokens || 0), `7 d ${human(w.tokens || 0)}`, '', `Salida: ${human(t.out || 0)} hoy · ${human(w.out || 0)} en 7 días`, t.cost == null ? sp : ''],
        ['Respuestas', fmtN(t.responses || 0), `7 d ${fmtN(w.responses || 0)}`]].filter(Boolean));
      if (g.cost_note) cl += `<div class="ag-w dim">${esc(g.cost_note)}</div>`;
    } else if (!L.five_hour && !L.seven_day) cl += kv('Uso', `<span class="faint">${esc(g.empty || 'sin uso en 7 días')}</span>`);
    if (g.sessions) cl += table([['Sesiones', working(g.working, g.sessions)]]);
    cl += '</div>';
  }
  const age = c0.limits_age != null && c0.limits_age >= 120 ? `hace ${dur(c0.limits_age)}` : '';
  out.push(section('claude', (d.agents || []).length ? 'Agentes' : 'Claude Code', cl, age));

  // Sesiones
  let ss = '';
  for (const x of d.sessions) {
    const [cls, ico, txt0] = STATUS[x.status] || ['dim', '○', x.status];
    const txt = x.status === 'waiting' && x.waiting_for ? `esperando ${x.waiting_for}` : txt0;
    const ag = (x.running ? `<span class="ok" title="${esc(x.running)} subagente${x.running === 1 ? '' : 's'} corriendo">▶ ${esc(x.running)}</span>` : '') + (x.waiting_shell ? ` <span class="warn" title="Agentes esperando un comando en segundo plano">◷ ${esc(x.waiting_shell)}</span>` : '') || (x.today_n ? `<span class="dim">${esc(x.today_n)} hoy</span>` : '');
    ss += `<div class="ses"><div class="row click" data-act="session" data-id="${esc(x.id)}" data-name="${esc(x.name)}" title="Ir a esta sesión: su panel en herdr o su terminal"><span class="${esc(cls)}" title="Estado: ${esc(txt)}">${ico}</span><b class="name">${esc(x.name)}${x.copies ? ` <span class="orange" title="Esta misma sesión está abierta en ${esc(x.copies + 1)} terminales">×${esc(x.copies + 1)}</span>` : ''}</b>${ag}<span class="amt r">${d.partial ? '<span class="sk inl" title="Calculando"></span>' : money(x.cost_today)}</span><span class="cp" data-act="detail" data-id="${esc(x.id)}" title="Detalle: contexto, tokens, costo y herramientas">ⓘ</span><span class="cp" data-act="copy" data-text="${esc(x.resume)}" title="Copiar: ${esc(x.resume)}">⧉</span></div>
      <div class="sub dim">${esc(txt)} · ${esc(x.quiet)}${x.version && x.version !== c.version ? ` · <span class="warn" title="Versión ${esc(x.version)}; la actual es ${esc(c.version)}. Ciérrala y retómala para actualizarla.">v${esc(x.version)}</span>` : ''}${x.herdr ? ` · <span class="blue" title="Corre dentro de la sesión «${esc(x.herdr)}» de herdr">herdr ${esc(x.herdr)}</span>` : ''}${x.cwd ? ` · <span class="faint">${esc(x.cwd)}</span>` : ''}</div>`;
    for (const a of x.agents) ss += `<div class="agent click" data-act="agent" data-id="${esc(a.id)}" data-name="${esc(a.type)}" title="${esc(a.desc)} · clic: ir a su sesión">${a.state === 'esperando shell' ? '<span class="warn" title="Esperando un comando suyo en segundo plano">◷</span>' : '<span class="ok">▶</span>'} <span class="type">${esc(a.type)}</span> <span class="desc">${esc(a.desc)}</span><span class="dim r">${money(a.cost)}</span></div>`;
    ss += '</div>';
  }
  if (!d.sessions.length) ss = '<p class="faint">no hay sesiones de Claude Code abiertas</p>';
  out.push(section('sesiones', `Sesiones (${d.sessions.length})`, ss + '<a class="link" data-act="terminal">abrir el panel completo ↗</a>'));

  if (d.jobs.length) {
    let jj = '';
    for (const j of d.jobs) {
      const cls = j.state === 'trabajando' ? 'ok' : j.state === 'esperando' ? 'warn' : j.state === 'terminado' ? 'dim' : 'orange';
      jj += `<div class="ses"><div class="row click" data-act="copy" data-text="${esc(j.attach)}" title="Copiar: ${esc(j.attach)}"><span class="${esc(cls)}">●</span><b class="name">${esc(j.name)}</b><span class="${esc(cls)}">${esc(j.state)}</span><span class="dim r">hace ${esc(j.ago)}</span><span class="cp">⧉</span></div>
        <div class="sub"><span class="mono blue">${esc(j.attach)}</span>${j.detail ? ` <span class="faint">· ${esc(j.detail)}</span>` : ''}</div></div>`;
    }
    out.push(section('jobs', `En segundo plano (${d.jobs.length})`, jj));
  }

  // herdr: sesiones del multiplexor, con sus espacios y agentes (solo si está instalado)
  if (d.herdr && d.herdr.length) {
    const HST = { working: ['ok', 'trabajando'], blocked: ['warn', 'esperando'], idle: ['dim', 'inactiva'], done: ['dim', 'terminado'] };
    let hh = '';
    // herdr mira la terminal: si el agente espera a sus subagentes («Waiting for N background agents»), la ve quieta y
    // dice «idle». Con la sesión de Claude de ese panel se sabe si tiene subagentes corriendo: entonces sí trabaja.
    const ses = new Map((d.sessions || []).map(x => [x.id, x]));
    // Y si su conversación siguió en segundo plano (un fork de esa sesión, «claude attach …»), manda el de esa copia.
    const bgOf = new Map((d.jobs || []).filter(j => j.parent && j.state === 'trabajando').map(j => [j.parent, j]));
    const stOf = a => {
      const quiet = a.status !== 'working' && a.status !== 'blocked' && a.claude, x = quiet && ses.get(a.claude), j = quiet && bgOf.get(a.claude);
      if (x && x.running) return ['ok', 'trabajando', true, { tip: `Esperando a ${esc(x.running)} subagente${x.running === 1 ? '' : 's'} que trabaja${x.running === 1 ? '' : 'n'}` }];
      if (j) return ['ok', 'trabajando', true, { tip: `Su conversación sigue en segundo plano: ${j.attach}${j.detail ? ` · ${j.detail}` : ''}` }];
      return [...(HST[a.status] || ['dim', a.status]), a.status === 'working'];
    };
    for (const h of d.herdr.filter(h => h.running || prefs.showStopped)) {
      const busy = h.agents.some(a => stOf(a)[2]);
      const ws = h.workspaces.map(w => `${w.label} · ${esc(w.panes)} panel${w.panes === 1 ? '' : 'es'}`).join(' · ');
      // Cada sesión se pliega con su flecha (Alt+clic: todas); plegada, muestra cuántos agentes tiene y cuántos trabajan
      const fold = !flt.q && !!(state.hfold || {})[h.name], nw = h.agents.filter(a => stOf(a)[2]).length;
      const cnt = fold && h.agents.length ? `<span class="${nw ? 'ok' : ''}">${nw ? `▶ ${nw}/` : ''}${h.agents.length} agente${h.agents.length === 1 ? '' : 's'}</span>` : '';
      hh += `<div class="ses${h.running ? '' : ' faint'}${fold ? ' folded' : ''}"><div class="row${h.running ? ' click' : ''}" data-h="${esc(h.name)}" data-st="${fold ? [...new Set(h.agents.map(a => stOf(a)[0]))].join(' ') : ''}" ${h.running ? `data-act="herdr" data-name="${esc(h.name)}" title="Entrar a esta sesión en una terminal de VS Code"` : 'title="Detenida"'}><span class="hf${h.agents.length ? '' : ' none'}" data-act="hfold" data-name="${esc(h.name)}" title="${fold ? 'Mostrar' : 'Ocultar'} sus agentes · Alt+clic: todas las sesiones">›</span><span class="${busy ? 'ok' : h.running ? '' : 'faint'}" title="${busy ? 'Algún agente trabajando' : h.running ? 'Activa, sin agentes trabajando' : 'Detenida'}">${busy ? '●' : h.running ? '○' : '·'}</span><b class="name">${esc(h.name)}</b><span class="dim r" title="${esc(ws)}">${!h.running ? 'detenida' : cnt || esc(ws)}</span><span class="cp rm" data-act="herdrRemove" data-name="${esc(h.name)}" title="${h.running ? 'Detener o eliminar esta sesión' : 'Eliminar esta sesión'}">×</span><span class="cp" data-act="copy" data-text="${esc(h.attach)}" title="Copiar: ${esc(h.attach)}">⧉</span></div>`;
      if (!fold) for (const a of h.agents) {
        const [cls, txt, on, job] = stOf(a);
        hh += `<div class="agent click" data-st="${esc(cls)}" data-act="herdr" data-name="${esc(h.name)}" data-pane="${esc(a.pane)}" title="Ir a este agente: abre la sesión «${esc(h.name)}» en su tab y panel (${esc(a.pane)})"><span class="${esc(cls)}" title="Agente ${esc(txt)}">${on ? '▶' : '○'}</span> <span class="type">${esc(a.title)}</span> <span class="${esc(cls)}${job ? ' via' : ''}"${job ? ` title="${esc(job.tip)}"` : ''}>${esc(txt)}</span><span class="dim r" title="Panel ${esc(a.pane)} en herdr">${esc(a.agent)}</span><span class="cp ren-b" data-act="herdrRen" data-name="${esc(h.name)}" data-pane="${esc(a.pane)}" title="Renombrar este panel${a.label ? '' : ' (hoy usa el título de su terminal)'}">✎</span></div>`;
      }
      hh += '</div>';
    }
    const live = d.herdr.filter(h => h.running).length;
    if (d.herdr_version) hh += `<div class="ag-w dim"><span title="herdr instalado">herdr ${esc(d.herdr_version)}</span>${avail('herdr', u.herdrNew, u.herdr && u.herdr.channel)}${hOld ? ` · <span class="warn" title="${hOld} sesi${hOld === 1 ? 'ón tiene' : 'ones tienen'} el servidor en una versión anterior a ${esc(d.herdr_version)}">${hOld} con servidor anterior</span>${restartLink}` : ''}</div>`;
    out.push(section('herdr', `herdr (${live} de ${d.herdr.length})`, hh, flt.button(d) + '<button class="addbtn" data-act="herdrNew" title="Nueva sesión de herdr" aria-label="Nueva sesión de herdr">+</button>'));
  }

  // Tableros (Linear, ClickUp, GitHub): lo mismo que el tablero (su proyecto y filtros), con filtro por estado y agrupación;
  // clic en una tarea abre el tablero con su detalle
  if (linearSum) {
    if (!linearSum.connected) out.push(section('linear', 'Linear', '<p class="faint">Muestra tus issues y un tablero kanban de tus proyectos.</p><a class="link" data-act="linearKey">conectar Linear…</a>'));
    else out.push(boardTasks('linear', 'Linear', linearSum, 'Proyecto', 'asignados a mí'));
  }
  if (clickupSum && clickupSum.connected) out.push(boardTasks('clickup', 'ClickUp', clickupSum, 'Lista', 'asignadas a mí'));
  if (githubSum && githubSum.connected) out.push(boardTasks('github', 'GitHub', githubSum, 'Repositorio', 'asignados a mí'));

  // Uso: diagrama de cuadritos y lo más usado
  if (d.uso) out.push(section('uso', 'Uso', d.partial ? '<div class="sk"></div><div class="sk" style="width:70%"></div>' : usage(d.uso), 'tokens por día'));

  // Sistema
  let si = bar('CPU', s.cpu, s.temp ? ` ${Math.round(s.temp)}°C` : '');
  si += bar('Memoria', s.mem, ` ${esc(s.mem_total)}`);
  if (s.swap != null) si += bar('Swap', s.swap, ` ${esc(s.swap_used)}`);
  si += bar('Disco /', s.disk, ` ${esc(s.disk_free)} libre`);
  si += kv('Red', s.net ? `<span class="ok" title="Bajada">↓ ${esc(s.net[0])}/s</span>  <span class="blue" title="Subida">↑ ${esc(s.net[1])}/s</span>` : '<span class="dim">midiendo…</span>');
  if (s.bat != null) si += bar('Batería', s.bat);
  out.push(section('sistema', 'Sistema', si));

  // Tailnet
  const devs = d.tailnet.devices, on = devs.filter(x => x.online).length;
  let tn = d.tailnet.error ? `<p class="faint">${esc(d.tailnet.error)}</p>` : '';
  for (const x of devs) {
    const cls = x.me ? 'blue' : x.online ? 'ok' : 'faint';
    tn += `<div class="row click ${x.online ? '' : 'faint'}" data-act="copy" data-text="${esc(x.ip)}" title="Copiar ${esc(x.ip)}"><span class="${esc(cls)}" title="${x.online ? 'En línea' : 'Desconectado'}">${x.online ? '●' : '○'}</span><span class="name">${esc(x.name)}${x.me ? ' <span class="blue" title="Este equipo">←</span>' : ''}</span><span class="dim mono">${esc(x.ip)}</span><span class="r faint">${esc(x.seen || '')}</span></div>`;
  }
  out.push(section('tailnet', devs.length ? `Tailnet ${on}/${devs.length}` : 'Tailnet', tn));

  // Más consumo
  let tp = '';
  for (const p of d.top) tp += `<div class="row"><span class="name" title="${esc(p.name)}">${esc(p.name)}</span><span class="${level(Math.min(p.cpu, 100))} num" title="CPU">${p.cpu.toFixed(1)}%</span><span class="dim num r" title="Memoria">${esc(p.mem)}</span></div>`;
  out.push(section('top', 'Más consumo', tp));

  // Equipo
  let eq = d.who ? `<div class="who">${esc(d.who)}</div>` : '';
  for (const [k, v] of d.equipo) eq += kv(k, esc(v));
  out.push(section('equipo', 'Equipo', eq));
  out.push(traySection());

  const t = new Date(d.t * 1000);
  // Orden elegido por el usuario (arrastrando); las secciones que no estén en la lista quedan en su lugar de siempre
  const pos = id => { const i = (state.order || []).indexOf(id); return i < 0 ? 1000 + DEFAULT_ORDER.indexOf(id) : i; };
  const ordered = out.filter(Boolean).map(h => [h.match(/data-id="([^"]+)"/)[1], h]).sort((a, b) => pos(a[0]) - pos(b[0])).map(x => x[1]);
  ordered.push(`<p class="foot faint">actualizado ${t.toLocaleTimeString('es-CL')}${state.order ? ' · <a class="link" data-act="resetOrder" title="Volver al orden de siempre">orden original</a>' : ''}</p>`);
  if (dragging || sizing || renaming) { pendingRender = true; return; }  // no se redibuja a mitad de un arrastre
  if (flt.busy) return;
  flt.hold();
  paint(ordered.join(''));
  flt.apply(d);
}

// Mientras llega el primer dato (la primera lectura de los registros tarda unos segundos): la estructura de siempre,
// con líneas de carga solo donde faltan datos. Adjuntos funciona desde el principio porque no depende de ellos.
function renderLoading() {
  if (lastData) return;
  const sk = n => Array.from({ length: n }, (_, i) => `<div class="sk" style="width:${[92, 74, 86, 63, 80][i % 5]}%"></div>`).join('');
  const out = [section('claude', 'Claude Code', skRow('5 h', 62) + skRow('Semana', 62) + skTiles() + skTable()), section('sesiones', 'Sesiones', sk(2)), section('herdr', 'herdr', sk(3)), traySection(), section('sistema', 'Sistema', sk(5))];
  const pos = id => { const i = (state.order || []).indexOf(id); return i < 0 ? 1000 + DEFAULT_ORDER.indexOf(id) : i; };
  const ordered = out.filter(Boolean).map(h => [h.match(/data-id="([^"]+)"/)[1], h]).sort((a, b) => pos(a[0]) - pos(b[0])).map(x => x[1]);
  paint(ordered.join('') + '<p class="foot faint">leyendo los registros de Claude Code…</p>');
}

// al cambiar el ancho de la barra lateral se vuelve a dibujar con las semanas que quepan
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (lastData) render(lastData); }, 150); });

// ── Adjuntos: pasar imágenes y archivos al equipo donde corren los agentes ───────────────────────
// La vista corre en el equipo de la ventana (por ejemplo el Mac) y la extensión en el remoto: los archivos viajan en
// trozos de 1 MB, cada uno confirmado, y la ruta en el remoto queda en el portapapeles para pegarla en un chat.
const MODV = /Mac|iPhone|iPad/i.test(navigator.platform || '') ? '⌘V' : 'Ctrl+V';
let tray = { items: [], count: 0, total: 0 }, trayProg = '', trayCancel = false;
const trayCopied = new Map(), trayPrev = new Map();  // ruta → hasta cuándo mostrar «✓ ruta copiada»; nombre → imagen
const trayWaits = new Map();
const trayDown = new Map(), downs = new Map();  // nombre → avance de la descarga; id → { name, parts }
const human2 = b => b >= 1 << 30 ? (b / (1 << 30)).toFixed(1) + ' GB' : b >= 1 << 20 ? (b / (1 << 20)).toFixed(1) + ' MB' : b >= 1024 ? Math.round(b / 1024) + ' KB' : esc(b) + ' B';
const ago2 = t => { const s = (Date.now() - t) / 1000; return s < 60 ? 'recién' : s < 3600 ? `hace ${Math.round(s / 60)} min` : s < 86400 ? `hace ${Math.round(s / 3600)} h` : `hace ${Math.round(s / 86400)} d`; };
// Tareas de un tablero en la vista lateral. Estado: En curso · Por hacer · Todas (abiertas). Agrupar por estado, responsable,
// proyecto (lista o repo) o sin agrupar. Lo elegido se guarda por tablero. Clic en una tarea: el tablero se abre con su detalle.
const TK_ST = [['started', 'En curso', 'en curso'], ['todo', 'Por hacer', 'por hacer'], ['all', 'Todas', 'abiertas']];
let tkMenu = '';  // tablero cuyo menú «Agrupar» está abierto (se mantiene entre redibujos)
const PER_GROUP = 6;
function boardTasks(prov, name, sum, pjName, def) {
  const cfg = (state.tk || {})[prov] || {}, st = cfg.st || 'started', g = cfg.g || 'state';
  const GROUPS = [['state', 'Estado'], ['who', 'Responsable'], ['pj', pjName], ['none', 'Sin agrupar']];
  const all = sum.items || (sum.started || []).map(i => ({ ...i, who: [], pj: '' }));
  const items = st === 'all' ? all : all.filter(i => (i.state.type === 'started') === (st === 'started'));
  const row = i => `<div class="row click tk" data-act="boardIssue" data-id="${esc(i.id)}" data-name="${prov}" title="${esc(i.identifier ? i.identifier + ' · ' : '')}${esc(i.title)} · ${esc(i.state.name)}${i.who.length ? ' · ' + esc(i.who.join(', ')) : ''}\nClic para ver el detalle en el tablero"><span class="tkd" style="color:${esc(i.state.color)}">●</span><span class="name">${esc(i.title)}</span>${i.identifier && !i.identifier.startsWith('#') || prov !== 'clickup' ? `<span class="dim r mono">${esc(i.identifier)}</span>` : ''}</div>`;
  const more = n => n > 0 ? `<a class="link tkm" data-act="${prov}" title="Abrir el tablero">y ${n} más</a>` : '';
  let body = sum.error ? `<p class="bad">${esc(sum.error)}</p>` : '';
  const gl = GROUPS.find(x => x[0] === g) || GROUPS[0];
  body += `<div class="tkbar"><span class="tseg" role="group" aria-label="Estado">${TK_ST.map(([v, l]) => `<button data-act="tkSt" data-name="${prov}" data-text="${v}" aria-pressed="${st === v}">${l}</button>`).join('')}</span>`
    + `<span class="tkg-w"><button class="tkgb${g !== 'state' ? ' on' : ''}" data-act="tkMenu" data-name="${prov}" title="Agrupar las tareas" aria-expanded="${tkMenu === prov}">${gl[0] === 'none' ? 'Sin agrupar' : 'por ' + esc(gl[1].toLowerCase())} ▾</button>`
    + (tkMenu === prov ? `<span class="tkmenu" role="menu">${GROUPS.map(([v, l]) => `<button role="menuitemradio" aria-checked="${g === v}" data-act="tkG" data-name="${prov}" data-text="${v}">${g === v ? '✓ ' : ''}${esc(l)}</button>`).join('')}</span>` : '') + '</span></div>';
  if (!items.length && !sum.error) body += `<p class="faint">nada ${TK_ST.find(x => x[0] === st)[2]}</p>`;
  else if (g === 'none') { body += items.slice(0, 12).map(row).join('') + more(items.length - 12); }
  else {
    const key = i => g === 'state' ? i.state.name : g === 'who' ? (i.who[0] || 'Sin responsable') : (i.pj || `Sin ${pjName.toLowerCase()}`);
    const groups = new Map();
    for (const i of items) { const k = key(i); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); }
    for (const [k, xs] of groups) {
      const dot = g === 'state' ? `<span class="tkd" style="color:${esc(xs[0].state.color)}">●</span>` : '';
      body += `<div class="tkh">${dot}<span>${esc(k)}</span><span class="dim">${xs.length}</span></div>` + xs.slice(0, PER_GROUP).map(row).join('') + more(xs.length - PER_GROUP);
    }
  }
  if (sum.connected) body += `<div class="row tkfoot"><a class="link" data-act="${prov}">abrir el tablero ↗</a><span class="dim r">${esc(all.filter(i => i.state.type !== 'started').length || sum.unstarted || 0)} por hacer</span></div>`;
  return section(prov, `${name} · ${TK_ST.find(x => x[0] === st)[2]} (${items.length})`, body, sumNote(sum, def));
}

// Nota de la sección de un tablero: su proyecto o lista y a quién filtra, como en el tablero
const sumNote = (x, def) => `<span title="Lo mismo que muestra el tablero: ${esc(x.scope || 'mis tareas')} · ${esc(x.note || def)}">${esc([x.scope, x.note || def].filter(Boolean).join(' · '))}</span>`;
// «carpeta/archivo»: la carpeta en tenue, el archivo sin el sello de fecha
// y la hora del sello al lado, para distinguir varios «pegado.png» (o el día, si no es de hoy)
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const trayStamp = b => {
  const m = /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})\d{2}_/.exec(b); if (!m) return '';
  const hoy = new Date().toDateString() === new Date(+m[1], m[2] - 1, +m[3]).toDateString();
  return ` <span class="dim">${hoy ? `${m[4]}:${m[5]}` : `${+m[3]} ${MES[m[2] - 1]}`}</span>`;
};
const trayName = n => { const i = n.lastIndexOf('/'), b0 = n.slice(i + 1), b = b0.replace(/^\d{8}_\d{6}_/, ''); return (i < 0 ? esc(b) : `<span class="dim">${esc(n.slice(0, i + 1))}</span>${esc(b)}`) + trayStamp(b0); };
function traySection() {
  const rows = tray.items.map(f => `<div class="row click tray" data-act="bjCopy" data-text="${esc(f.path)}" title="Clic copia la ruta: ${esc(f.path)}"><span class="name ell">${trayName(f.name)}</span><span class="dim r">${(trayCopied.get(f.path) || 0) > Date.now() ? '<span class="ok">✓ ruta copiada</span>' : `${human2(f.size)} · ${ago2(f.mtime)}`}</span><span class="cp op" data-act="bjOpen" data-name="${esc(f.name)}" title="Abrir en una pestaña">↗</span><span class="cp dl${trayDown.has(f.name) ? ' busy' : ''}" data-act="bjDown" data-name="${esc(f.name)}" title="Descargar a este equipo">${trayDown.get(f.name) || '↓'}</span><span class="cp rm" data-act="bjDel" data-name="${esc(f.name)}" title="Borrar este adjunto">×</span></div>`).join('');
  const body = `<div class="trayzone" tabindex="0" title="Haz clic aquí y pega con ${MODV} una imagen o un archivo copiado. Para arrastrar desde el Finder o el explorador, mantén Shift al soltar (VS Code lo pide). La ruta queda en tu portapapeles."><span class="traytxt">clic y ${MODV} · o arrastra con Shift</span><span class="trayicons"><a class="trayico" data-act="bjPaste" title="Pegar imagen: sube la captura o imagen que tengas copiada (${MODV === '⌘V' ? 'Ctrl+⇧+⌘+4' : 'Win+Shift+S'} la copia). Un archivo copiado se pega con clic en el recuadro y ${MODV}." aria-label="Pegar imagen"><svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><rect x="3" y="2.5" width="10" height="11.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="5.5" y="1.5" width="5" height="2.5" rx=".8" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M5 12l2.3-3 1.7 2 1.2-1.5L12 12z" fill="currentColor"/></svg></a><a class="trayico" data-act="bjPick" title="Subir archivos: elige uno o varios archivos de este equipo" aria-label="Subir archivos"><svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M10.5 6.5l-4.2 4.2a1.6 1.6 0 01-2.3-2.3l5.3-5.3a2.6 2.6 0 013.7 3.7l-5.6 5.6a3.6 3.6 0 01-5.1-5.1L6.5 3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg></a></span></div>`
    + (trayProg ? `<div class="dim trayprog">${esc(trayProg)} <a class="link" data-act="bjCancel">cancelar</a></div>` : trayMsg ? `<div class="dim trayprog">${esc(trayMsg)}</div>` : '')
    + rows + (tray.count > tray.items.length ? `<div class="faint">y ${esc(tray.count - tray.items.length)} más · <a class="link" data-act="bjGallery" title="Abrir todos los adjuntos en un panel, con miniaturas">ver todos</a></div>` : '');
  const note = tray.count ? `<span class="dim" title="${esc(tray.count)} archivo${tray.count === 1 ? '' : 's'} en ${esc(tray.dir || '')}">${human2(tray.total)}</span> <a class="link" data-act="bjGallery" title="Abrir todos los adjuntos en un panel, con miniaturas">galería</a> <a class="link" data-act="bjClear" title="Borrar todos los adjuntos">vaciar</a>` : '';
  return section('adjuntos', `Adjuntos${tray.count ? ` (${esc(tray.count)})` : ''}`, body, note);
}
function b64(buf) { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); }
const trayNext = id => new Promise(r => trayWaits.set(id, r));
function trayRepaint() { if (lastData) render(lastData); else renderLoading(); if (hoverName) showPrev(hoverName); }
async function trayUpload(list) {
  const paths = [];
  for (const file of list) {
    if (file.size > 200 * (1 << 20) && !confirm(`${file.name} pesa ${human2(file.size)}. Para algo así conviene rsync, Taildrop o el explorador de VS Code. ¿Enviarlo igual?`)) continue;
    const id = Math.random().toString(36).slice(2);
    trayCancel = false;
    vscode.postMessage({ type: 'bj-up-start', id, name: file.name || `pegado.${(file.type.split('/')[1] || 'bin')}` });
    await trayNext(id);
    let ok = true;
    for (let off = 0; off < file.size; off += 1 << 20) {
      if (trayCancel) { vscode.postMessage({ type: 'bj-up-cancel', id }); ok = false; break; }
      vscode.postMessage({ type: 'bj-up-chunk', id, b64: b64(await file.slice(off, off + (1 << 20)).arrayBuffer()) });
      const a = await trayNext(id);
      trayProg = `Enviando ${file.name || 'pegado'}: ${human2(a.got)} de ${human2(file.size)}`; trayRepaint();
    }
    if (!ok) break;
    vscode.postMessage({ type: 'bj-up-end', id });
    paths.push((await trayNext(id)).file);
  }
  trayProg = ''; trayRepaint();
  if (paths.length) vscode.postMessage({ type: 'bj-after', paths });
}
// Vista previa al pasar el mouse por una imagen de Adjuntos
let hoverName = null, prevEl = null, prevRow = null;
const isImgName = n => /\.(png|jpe?g|gif|webp)$/i.test(n || '');
function showPrev(name) {
  const url = trayPrev.get(name); if (!url) return;
  // la vista se redibuja seguido: se busca la fila actual de ese archivo
  const del = document.querySelector(`.row.tray [data-act="bjDel"][data-name="${CSS.escape(name)}"]`);
  prevRow = del && del.closest('.row.tray'); if (!prevRow) return hidePrev();
  if (!prevEl) { prevEl = document.createElement('div'); prevEl.className = 'trayprev'; document.body.appendChild(prevEl); }
  prevEl.innerHTML = `<img src="${url}" alt="">`;
  const r = prevRow.getBoundingClientRect(), below = r.bottom + 8 + 220 < window.innerHeight;
  prevEl.style.left = '8px'; prevEl.style.top = below ? `${r.bottom + 4}px` : ''; prevEl.style.bottom = below ? '' : `${window.innerHeight - r.top + 4}px`;
  prevEl.style.display = 'block';
}
function hidePrev() { hoverName = null; prevRow = null; if (prevEl) prevEl.style.display = 'none'; }
document.addEventListener('mouseover', e => {
  const row = e.target.closest && e.target.closest('.row.tray');
  if (!row) { if (hoverName) hidePrev(); return; }
  const name = (row.querySelector('[data-act="bjDel"]') || {}).dataset?.name;
  if (name === hoverName || !isImgName(name)) { if (!isImgName(name)) hidePrev(); return; }
  hoverName = name; prevRow = row;
  if (trayPrev.has(name)) showPrev(name); else vscode.postMessage({ type: 'bj-preview', name });
});
document.addEventListener('scroll', hidePrev, true);

// Botón «Pegar»: lee el portapapeles sin el gesto de pegar. Da imágenes y capturas; un archivo copiado en el
// Finder o el explorador solo llega con el gesto de pegar (⌘V / Ctrl+V en el recuadro), así que se avisa.
// Aviso breve bajo el recuadro (sin «cancelar»: no hay nada en curso)
let trayMsg = '';
function trayNote(text) { trayMsg = text; trayRepaint(); setTimeout(() => { if (trayMsg === text) { trayMsg = ''; trayRepaint(); } }, 7000); }
async function trayPasteButton() {
  try {
    const items = await navigator.clipboard.read(), files = [];
    for (const it of items) {
      const t = it.types.find(x => x.startsWith('image/'));
      if (t) { const b = await it.getType(t); files.push(new File([b], `pegado.${t.split('/')[1].replace('jpeg', 'jpg')}`, { type: t })); }
    }
    if (files.length) return trayUpload(files);
    const types = items.flatMap(it => it.types);
    const seen = ` (se encontró: ${types.length ? [...new Set(types)].join(', ') : 'nada'})`;
    trayNote((types.some(t => t === 'text/uri-list' || t === 'text/plain')
      ? `Lo copiado es un archivo o texto, no una imagen. Los archivos solo llegan con el gesto de pegar: clic en el recuadro y ${MODV}.`
      : `El portapapeles está vacío o no tiene una imagen. Copia una captura (${MODV === '⌘V' ? 'Ctrl+⇧+⌘+4' : 'Win+Shift+S o Impr Pant'}) o usa ${MODV} en el recuadro.`) + seen);
  } catch (e) {
    trayNote(`VS Code no dejó leer el portapapeles desde aquí: haz clic en el recuadro y pega con ${MODV}. (${e && e.name ? e.name : 'error'}: ${e && e.message ? e.message : ''})`);
  }
}

// Subir archivos: el selector nativo del equipo de la ventana (la vista corre ahí, por ejemplo en el Mac). El input
// vive fuera de #app, que se redibuja cada pocos segundos y lo perdería mientras el diálogo está abierto.
let trayInput = null;
function trayPick() {
  if (!trayInput) {
    trayInput = document.createElement('input');
    trayInput.type = 'file'; trayInput.multiple = true; trayInput.style.display = 'none';
    trayInput.addEventListener('change', () => { const list = [...(trayInput.files || [])]; trayInput.value = ''; if (list.length) trayUpload(list); });
    document.body.appendChild(trayInput);
  }
  trayInput.click();
}

document.addEventListener('paste', e => {
  const list = [...((e.clipboardData && e.clipboardData.files) || [])];
  if (!list.length) return;
  e.preventDefault(); trayUpload(list);
});
document.addEventListener('dragover', e => { const z = e.target.closest && e.target.closest('.trayzone'); if (z) { e.preventDefault(); z.classList.add('over'); } });
document.addEventListener('dragleave', e => { const z = e.target.closest && e.target.closest('.trayzone'); if (z) z.classList.remove('over'); });
document.addEventListener('drop', e => {
  const z = e.target.closest && e.target.closest('.trayzone'); if (!z) return;
  e.preventDefault(); z.classList.remove('over');
  const list = [...((e.dataTransfer && e.dataTransfer.files) || [])];
  if (list.length) trayUpload(list);
});

window.addEventListener('message', e => {
  const m = e.data;
  if (m.type === 'bj-list') { tray = m; trayRepaint(); }
  if (m.type === 'bj-copied') {
    // una ruta: se marca su fila; varias: un solo aviso (se copiaron juntas, en un solo texto)
    if (m.paths.length === 1) { trayCopied.set(m.paths[0], Date.now() + 4000); trayRepaint(); setTimeout(trayRepaint, 4100); }
    else trayNote(`✓ ${m.paths.length} rutas ${m.term ? 'escritas en la terminal' : 'copiadas juntas'}, listas para pegar en el chat del agente.`);
  }
  if (m.type === 'bj-down-chunk') {
    const d = downs.get(m.id); if (!d) return;
    const bin = atob(m.b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    d.parts.push(a);
    if (m.size > 2 * (1 << 20)) { trayDown.set(d.name, `${Math.round(m.got / m.size * 100)}%`); trayRepaint(); }
  }
  if (m.type === 'bj-down-end') {
    const d = downs.get(m.id); if (!d) return;
    downs.delete(m.id); trayDown.delete(d.name);
    if (m.error) { trayNote(`No se descargó: ${m.error}.`); return; }
    const url = URL.createObjectURL(new Blob(d.parts)), a = document.createElement('a');
    a.href = url; a.download = m.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    trayRepaint();
  }
  if (m.type === 'bj-preview') { trayPrev.set(m.name, m.url); if (hoverName === m.name) showPrev(m.name); }
  if (m.type === 'bj-error') { trayProg = `Error: ${m.text}`; trayRepaint(); }
  if (m.id && trayWaits.has(m.id)) { const r = trayWaits.get(m.id); trayWaits.delete(m.id); r(m); }
  if (m.type === 'prefs') { prefs = m.p; themeColors(prefs.colors); if (lastData) render(lastData); }
  if (m.type === 'data') render(m.d);
  if (m.type === 'linear') { linearSum = m.s; if (lastData) render(lastData); }
  if (m.type === 'clickup') { clickupSum = m.s; if (lastData) render(lastData); }
  if (m.type === 'github') { githubSum = m.s; if (lastData) render(lastData); }
  if (m.type === 'error') app.innerHTML = `<p class="bad">${esc(m.msg)}</p><p class="faint">Reintentando… También puedes usar el botón ↻ de arriba.</p>`;
});
app.addEventListener('toggle', e => {
  const id = e.target.dataset && e.target.dataset.id;
  if (!id) return;
  if (!!state.closed[id] === !e.target.open) return;  // al redibujar se dispara sin cambios: no se guarda de nuevo
  state.closed[id] = !e.target.open; saveState();
}, true);
// El menú «Agrupar» de las tareas se cierra con un clic fuera o con Esc
document.addEventListener('click', e => { if (tkMenu && !e.target.closest('.tkg-w')) { tkMenu = ''; if (lastData) render(lastData); } }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && tkMenu) { tkMenu = ''; if (lastData) render(lastData); } });
app.addEventListener('click', e => {
  if (e.target.closest('input.ren')) return;  // escribiendo el nombre de un panel
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.closest('summary')) e.preventDefault();  // un botón en el título no pliega la sección
  const { act, id, name, text, pane } = a.dataset;
  if (act === 'terminal') vscode.postMessage({ type: 'terminal' });
  if (act === 'limits') vscode.postMessage({ type: 'limits' });
  if (act === 'linear' || act === 'linearKey') vscode.postMessage({ type: act });
  if (act === 'linearOpen') vscode.postMessage({ type: 'linearOpen', url: text });
  if (act === 'clickup') vscode.postMessage({ type: 'clickup' });
  if (act === 'clickupOpen') vscode.postMessage({ type: 'clickupOpen', url: text });
  if (act === 'github') vscode.postMessage({ type: 'github' });
  if (act === 'githubOpen') vscode.postMessage({ type: 'githubOpen', url: text });
  if (act === 'boardIssue') vscode.postMessage({ type: 'boardIssue', prov: name, id });
  if (act === 'tkSt' || act === 'tkG') { const t = (state.tk ||= {}); t[name] = { ...(t[name] || {}), [act === 'tkSt' ? 'st' : 'g']: text }; tkMenu = ''; saveState(); if (lastData) render(lastData); }
  if (act === 'tkMenu') { tkMenu = tkMenu === name ? '' : name; if (lastData) render(lastData); }
  if (act === 'session' || act === 'agent') vscode.postMessage({ type: act, id, name });
  if (act === 'copy') vscode.postMessage({ type: 'copy', text });
  if (act === 'detail') vscode.postMessage({ type: 'detail', id });
  if (act === 'hfold') {
    const f = state.hfold = state.hfold || {}, to = !f[name];
    if (e.altKey) for (const h of (lastData && lastData.herdr) || []) f[h.name] = to; else f[name] = to;
    for (const k of Object.keys(f)) if (!f[k]) delete f[k];
    saveState(); trayRepaint(); return;
  }
  if (act === 'herdr') vscode.postMessage({ type: 'herdr', name, pane });
  if (act === 'restart' || act === 'updateNow' || act === 'herdrNew') vscode.postMessage({ type: act });
  if (act === 'herdrFind' || act === 'herdrFilter') {  // plegada: se despliega para buscar o filtrar
    const shut = state.closed.herdr; if (shut) { state.closed.herdr = false; saveState(); }
    flt[act === 'herdrFind' ? 'toggle' : 'menuToggle'](shut ? true : undefined);
  }
  if (act === 'herdrRemove') vscode.postMessage({ type: 'herdrRemove', name });
  if (act === 'herdrRen') { e.stopPropagation(); startRename(a.closest('.agent'), name, pane); }
  if (act === 'bjCopy') vscode.postMessage({ type: 'bj-copy', path: text });
  if (act === 'bjDown' && !trayDown.has(name)) { const id = 'd' + Date.now(); downs.set(id, { name, parts: [] }); trayDown.set(name, '…'); trayRepaint(); vscode.postMessage({ type: 'bj-down', id, name }); }
  if (act === 'bjGallery') vscode.postMessage({ type: 'bj-gallery' });
  if (act === 'bjOpen') vscode.postMessage({ type: 'bj-open', name });
  if (act === 'bjDel') vscode.postMessage({ type: 'bj-del', name });
  if (act === 'bjClear') vscode.postMessage({ type: 'bj-clear' });
  if (act === 'bjCancel') trayCancel = true;
  if (act === 'bjPaste') trayPasteButton();
  if (act === 'bjPick') trayPick();
});
renderLoading();
vscode.postMessage({ type: 'ready' });
vscode.postMessage({ type: 'bj-list' });

// ── Mover secciones arrastrando su título ─────────────────────────────────────────────────
const clearMarks = () => app.querySelectorAll('.drop-before, .drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
app.addEventListener('dragstart', e => {
  const sm = e.target.closest && e.target.closest('summary'); if (!sm) return;
  dragging = sm.parentElement.dataset.id;
  sm.parentElement.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', dragging);
});
app.addEventListener('dragover', e => {
  if (!dragging) return;
  const det = e.target.closest('details[data-id]'); if (!det || det.dataset.id === dragging) { clearMarks(); return; }
  e.preventDefault();
  const r = det.querySelector('summary').getBoundingClientRect();
  const before = e.clientY < r.top + (det.open ? r.height : det.getBoundingClientRect().height) / 2;
  clearMarks(); det.classList.add(before ? 'drop-before' : 'drop-after');
});
app.addEventListener('drop', e => {
  if (!dragging) return;
  const det = app.querySelector('.drop-before, .drop-after'); if (!det) return;
  e.preventDefault();
  const ids = [...app.querySelectorAll('details[data-id]')].map(d => d.dataset.id).filter(id => id !== dragging);
  let i = ids.indexOf(det.dataset.id); if (det.classList.contains('drop-after')) i++;
  ids.splice(i, 0, dragging);
  // se guarda el orden completo, incluidas las que hoy no se ven (herdr, segundo plano…) en su posición relativa
  // (cada una que falta va justo después de la que la precede en el orden de siempre)
  DEFAULT_ORDER.forEach((id, k) => {
    if (ids.includes(id)) return;
    const prev = DEFAULT_ORDER.slice(0, k).reverse().find(x => ids.includes(x));
    ids.splice(prev ? ids.indexOf(prev) + 1 : 0, 0, id);
  });
  state.order = ids;
  saveState();
});
app.addEventListener('dragend', () => {
  app.querySelectorAll('.dragging').forEach(x => x.classList.remove('dragging'));
  clearMarks(); dragging = null;
  if (lastData) render(lastData);   // con el orden nuevo (o el que llegó mientras se arrastraba)
  pendingRender = false;
});
app.addEventListener('click', e => {
  if (e.target.closest('[data-act="resetOrder"]')) { e.stopPropagation(); delete state.order; saveState(); if (lastData) render(lastData); }
}, true);

// ── Altura de las secciones con lista: se arrastra el borde inferior; doble clic vuelve a la altura completa ──
app.addEventListener('pointerdown', e => {
  const g = e.target.closest('.rzgrip'); if (!g || e.button !== 0) return;
  const body = g.previousElementSibling; e.preventDefault();
  sizing = { id: g.dataset.rz, body, y: e.clientY, h: body.getBoundingClientRect().height, full: body.scrollHeight };
  g.setPointerCapture(e.pointerId); g.classList.add('on');
});
app.addEventListener('pointermove', e => {
  if (!sizing) return;
  const h = Math.round(Math.max(72, Math.min(sizing.full, sizing.h + e.clientY - sizing.y)));
  sizing.cur = h; sizing.body.style.maxHeight = h + 'px'; sizing.body.classList.add('rzh');
});
const rzEnd = () => {
  if (!sizing) return;
  const { id, cur, full } = sizing; sizing = null;
  app.querySelectorAll('.rzgrip.on').forEach(x => x.classList.remove('on'));
  if (cur != null) { const hs = state.h = state.h || {}; if (cur >= full - 2) delete hs[id]; else hs[id] = cur; saveState(); }
  if (pendingRender && lastData) { pendingRender = false; render(lastData); }
};
app.addEventListener('pointerup', rzEnd);
app.addEventListener('pointercancel', rzEnd);
app.addEventListener('dblclick', e => {
  const g = e.target.closest('.rzgrip'); if (!g) return;
  if (state.h) { delete state.h[g.dataset.rz]; saveState(); }
  trayRepaint();
});

// ── Renombrar un panel de herdr: ✎ abre el nombre para editarlo; Enter o salir del campo guarda, Esc cancela ──
function startRename(row, name, pane) {
  if (!row || renaming) return;
  const span = row.querySelector('.type'), ag = ((lastData && lastData.herdr) || []).find(h => h.name === name)?.agents.find(x => x.pane === pane);
  if (!span || !ag) return;
  renaming = { name, pane };
  const inp = document.createElement('input');
  inp.className = 'ren'; inp.maxLength = 60; inp.value = ag.label || ag.title || ''; inp.spellcheck = false;
  inp.placeholder = 'nombre automático'; inp.title = 'Enter guarda · Esc cancela · vacío vuelve al nombre automático';
  inp.setAttribute('aria-label', `Nombre del panel ${pane} en ${name}`);
  span.replaceWith(inp); row.classList.add('editing'); inp.focus(); inp.select();
  let done = false;
  const finish = save => {
    if (done) return; done = true; renaming = null;
    const v = inp.value.replace(/\s+/g, ' ').trim();
    if (save && v !== (ag.label || ag.title || '').trim()) {
      ag.label = v; if (v) ag.title = v;  // se ve al tiro; la próxima lectura de herdr lo confirma
      vscode.postMessage({ type: 'herdrRename', name, pane, label: v });
    }
    pendingRender = false; if (lastData) render(lastData);
  };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
  inp.addEventListener('blur', () => finish(true));
  for (const ev of ['mousedown', 'dblclick']) inp.addEventListener(ev, e => e.stopPropagation());
}
