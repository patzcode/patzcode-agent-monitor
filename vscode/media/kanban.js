// Tablero kanban de Linear, ClickUp o GitHub Projects (según data-prov del <body>): columnas por estado, tarjetas arrastrables, filtros locales.
// ClickUp llega convertido a la misma forma que Linear (clickup.js); sus listas hacen de proyectos y no tiene milestones.
const vscode = acquireVsCodeApi();
let switching = false;  // cambiando de proyecto: se muestra el esqueleto hasta que llegan sus datos
const PROVS = {
  clickup: { name: 'ClickUp', one: 'tarea', many: 'tareas', mine: 'Mis tareas (todos los espacios)', pj: 'Lista', pjNone: 'Sin lista', team: 'Espacio', projects: false,
    manual: 'Manual (orden de la lista en ClickUp)' },
  // GitHub: cada Project es un «proyecto» (lista plana para elegir), sin vista de proyectos ni milestones de Linear
  github: { name: 'GitHub', one: 'ítem', many: 'ítems', mine: 'Mis issues y PR (asignados a mí)', pj: 'Project', pjNone: 'Sin repositorio', team: 'Repositorio', projects: true, overview: false,
    manual: 'Manual (orden del Project en GitHub)' },
  linear: { name: 'Linear', one: 'issue', many: 'issues', mine: 'Mis issues (todos los proyectos)', pj: 'Proyecto', pjNone: 'Sin proyecto', team: 'Equipo', projects: true, overview: true,
    manual: 'Manual (orden del tablero en Linear)' },
};
const P = PROVS[document.body.dataset.prov] || PROVS.linear;
const openIn = `abrir en ${P.name} ↗`;
const app = document.getElementById('app');
// Lo último que dejó el usuario: el de esta pestaña si sigue viva, o el guardado por la extensión (sobrevive a cerrar y recargar)
const stored = (() => { try { return JSON.parse(document.body.dataset.state || '{}'); } catch (_) { return {}; } })();
const saved = vscode.getState() || stored;
const F0 = { who: [], prio: [], lab: [], ms: [], pj: [], typ: [], risk: [], repo: [], prby: [] };
const ui = { q: saved.q || '', showDone: !!saved.showDone, showAll: {},
  f: { ...F0, ...(saved.f || {}), ...(saved.onlyMine && !saved.f ? { who: ['@me'] } : {}) },  // filtros: listas de valores elegidos (vacía = todos)
  pop: null,                                      // menú abierto: 'f:who', 'f:state', 'view'…
  hidden: new Set(saved.hidden || []),            // estados ocultos con el filtro
  fold: saved.fold || {},                         // columnas plegadas o desplegadas a mano (nombre → true/false)
  autoFold: saved.autoFold !== false,             // plegar en vertical las columnas sin tareas
  mode: (saved.mode === 'projects' && !P.overview) || (saved.mode === 'prs' && P.name !== 'GitHub') ? 'board' : saved.mode || 'board',                    // 'board' (tablero) o 'list' (lista)
  lfold: saved.lfold || {},                       // grupos plegados en la lista
  groupBy: saved.groupBy || 'state',              // tablero y lista agrupados por 'state', 'milestone' o 'project'
  openId: null,
  prState: saved.prState === 'closed' ? 'closed' : 'open',  // pull requests: abiertos o cerrados (fusionados o no)
  dw: saved.dw || 480,
  sort: saved.sort || {},                         // orden elegido por columna (nombre del estado → clave de SORTS)
  sortOpen: null,
  recent: Array.isArray(saved.recent) ? saved.recent : [],  // últimos proyectos / listas / espacios abiertos (buscador)
  pq: '', pi: 0, pexp: new Set(),
  // sub-tareas en el tablero: 'cards' (tarjetas aparte), 'fold' (dentro de la principal, plegadas) u 'open' (desplegadas)
  subs: saved.subs === 'nested' ? 'open' : ['cards', 'fold', 'open'].includes(saved.subs) ? saved.subs : 'cards',
  kflip: new Set(saved.kflip || []) };  // principales desplegadas o plegadas a mano (lo contrario de lo que dice subs)  // sub-tareas: 'cards' (tarjetas aparte, con su principal) o 'nested' (dentro de la principal)                         // buscador: texto, opción marcada, espacios desplegados                               // columna con el menú de orden abierto                          // ancho del panel de detalle (px), se cambia arrastrando su borde                                 // tarea abierta en el panel de detalle
let multiPj = true;  // el tablero mezcla varios proyectos o listas («Mis …», un espacio o una carpeta): cada tarjeta dice de cuál es
let data = null, dragId = null, detailHtml = '', gb = 'state', groupKeys = [];  // gb: agrupación vigente (la elegida, si aplica a lo que se ve)

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PRIO = { 1: ['p1', '!!!', 'Urgente'], 2: ['p2', '▮▮▮', 'Alta'], 3: ['p3', '▮▮▯', 'Media'], 4: ['p4', '▮▯▯', 'Baja'] };
// Avatar: iniciales sobre gris (sobrio, igual en Linear y ClickUp)
const avatar = (a, title, cls = 'who') => `<span class="${cls}" title="Responsable: ${esc(title || a.name)}">${esc(initials(a.name || a.displayName))}</span>`;
// ClickUp sin id personalizado: el id interno (#868jz1yua) no dice nada; en la tarjeta no se muestra
const rawId = i => P.name === 'ClickUp' && String(i.identifier || '').startsWith('#');
// Etiqueta con su tooltip
const labChip = l => `<span class="lab" title="Etiqueta: ${esc(l.name)}"><i style="background:${esc(l.color)}"></i><span class="ln">${esc(l.name)}</span></span>`;
// Tipo, riesgo y campos propios (GitHub): mismo chip, con su nombre en el tooltip
const tchip = (txt, color, tip, cls = '') => `<span class="lab ${cls}" title="${esc(tip)}">${color ? `<i style="background:${esc(color)}"></i>` : ''}<span class="ln">${esc(txt)}</span></span>`;
const isCat = f => !/^\d{4}-\d\d-\d\d/.test(f.value) && f.value.length <= 24;  // valores cortos de una lista, no fechas ni textos
const metaChips = i => [
  i.type ? tchip(i.type.name, i.type.color, `Tipo: ${i.type.name}`, 'typ') : '',
  i.risk ? tchip(`riesgo ${i.risk.es}`, i.risk.color, `Riesgo: ${i.risk.name}`) : '',
  ...(i.fields || []).filter(isCat).slice(0, 2).map(f => tchip(f.value, f.color, `${f.name}: ${f.value}`)),
].join('');
// Identificador a mostrar: el corto si lo hay (GitHub quita el prefijo común de los repos); el completo va en el tooltip
// Con un solo repositorio filtrado basta el número (#12): el nombre del repo ya está en el filtro
const sid = i => P.name === 'GitHub' && ui.f.repo.length === 1 && /#\d+$/.test(i.identifier || '') ? i.identifier.slice(i.identifier.lastIndexOf('#')) : i.shortId || i.identifier;
const initials = n => String(n || '?').split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
const save = () => {
  const s = { q: ui.q, f: ui.f, showDone: ui.showDone, hidden: [...ui.hidden], fold: ui.fold, autoFold: ui.autoFold, mode: ui.mode, lfold: ui.lfold, groupBy: ui.groupBy, dw: ui.dw, sort: ui.sort, recent: ui.recent, subs: ui.subs, prState: ui.prState, kflip: [...ui.kflip].slice(-200) };
  vscode.setState(s);
  vscode.postMessage({ type: 'uiState', s });
};
const dot = c => `<span class="dot" style="border-color:${esc(c.color)}${c.type === 'completed' ? `;background:${esc(c.color)}` : ''}"></span>`;

function dueTxt(d) {
  if (!d) return '';
  const days = Math.round((new Date(d + 'T12:00:00') - new Date()) / 86400000);
  const txt = days === 0 ? 'hoy' : days === 1 ? 'mañana' : days === -1 ? 'ayer' : days < 0 ? `hace ${-days} d` : `en ${days} d`;
  return `<span class="due${days < 0 ? ' late' : ''}" title="${days < 0 ? 'Venció' : 'Vence'} el ${esc(new Date(d + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }))}">◷ ${txt}</span>`;
}

// Sub-tareas: Linear da parent { id identifier title }; ClickUp, parentId. Los hijos se cuentan con lo cargado.
const pid = i => i.parentId || (i.parent && i.parent.id) || null;
let byId = new Map(), kidsOf = new Map();
function indexKids() {
  byId = new Map(); kidsOf = new Map();
  for (const c of data.columns) for (const i of c.issues) byId.set(i.id, i);
  for (const i of byId.values()) { const p = pid(i); if (p) { if (!kidsOf.has(p)) kidsOf.set(p, []); kidsOf.get(p).push(i); } }
}
const isDone = i => i.state.type === 'completed' || i.state.type === 'canceled';
function parentLine(i) {
  const p = pid(i); if (!p) return '';
  const par = byId.get(p) || i.parent;
  const txt = par ? `${par.identifier && !(P.name === 'ClickUp' && String(par.identifier).startsWith('#')) ? `<span class="mono">${esc(par.identifier)}</span> ` : ''}${esc(par.title || 'tarea principal')}` : 'tarea principal';
  return `<div class="par" data-open="${esc(p)}" title="Sub-tarea de: ${esc(par?.title || 'otra tarea')} · clic para verla">↳ ${txt}</div>`;
}
// ¿Las sub-tareas van dentro de su principal? En la lista siempre; en el tablero, según Vista → Sub-tareas
const nestOn = () => ui.mode === 'list' || ui.subs !== 'cards';
// ¿Desplegadas? Lo que diga Vista (en la lista, plegadas salvo «desplegadas»), salvo las que el usuario cambió a mano
const kidsOpen = i => (ui.subs === 'open') !== ui.kflip.has(i.id);
const kidsSorted = i => [...(kidsOf.get(i.id) || [])].sort((a, b) => ORDER_T.indexOf(a.state.type) - ORDER_T.indexOf(b.state.type) || a.title.localeCompare(b.title, 'es'));
const ORDER_T = ['triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled'];
// Conteo real de sub-tareas: el tablero solo tiene las cargadas (en ClickUp faltan las cerradas hace más de 30 días
// y las de otras listas). Al abrir el detalle de una tarea llega su lista completa y desde ahí se usa ese número.
const realKids = new Map();   // id → { n, d }
const SUBICON = '<svg class="subi" viewBox="0 0 16 16" width="12" height="12"><path d="M4 2.5v8A1.5 1.5 0 0 0 5.5 12H8M4 6.5h4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><rect x="9" y="4.5" width="4.5" height="4" rx=".8" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="9" y="10" width="4.5" height="4" rx=".8" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
function kidsBadge(i) {
  const ks = kidsOf.get(i.id) || [], r = realKids.get(i.id);
  if (!ks.length && !r) return '';
  const n = r ? r.n : ks.length, d = r ? r.d : ks.filter(isDone).length;
  const can = nestOn() && ks.length > 0, open = can && kidsOpen(i);
  const why = r ? `Sub-tareas: ${d} de ${n} terminadas` : `Sub-tareas a la vista: ${d} de ${n} terminadas (puede haber más; al abrir la tarea se cuentan todas)`;
  return `<span class="kidsb${d === n ? ' all' : ''}${can ? ' tog' : ''}"${can ? ` data-kids="${esc(i.id)}"` : ''} title="${esc(why)}${can ? ` · clic para ${open ? 'plegarlas' : 'verlas'}` : ''}">${can ? arrow(open) : ''}${SUBICON}${d}/${n}</span>`;
}
function kidsList(i) {
  const ks = kidsOf.get(i.id); if (!ks || ui.subs === 'cards' || !kidsOpen(i)) return '';
  const rows = kidsSorted(i).slice(0, 8).map(k => `<div class="kid${isDone(k) ? ' done' : ''}" data-open="${esc(k.id)}" title="${esc(k.state.name)}${k.assignee ? ` · ${esc((k.assignees || [k.assignee]).map(a => a.name).join(', '))}` : ' · sin asignar'} · clic para ver el detalle">${dot(k.state)}<span class="name">${esc(k.title)}</span>${k.assignee ? avatar(k.assignee, (k.assignees || [k.assignee]).map(a => a.name).join(', '), 'who sm') : ''}</div>`).join('');
  const total = Math.max(ks.length, (realKids.get(i.id) || {}).n || 0), shown = Math.min(8, ks.length);
  return `<div class="kids">${rows}${total > shown ? `<div class="kid dim" data-open="${esc(i.id)}">y ${total - shown} más (en el detalle)</div>` : ''}</div>`;
}

function card(i) {
  const [pc, pi, pt] = PRIO[i.priority] || ['', '', ''];
  const labs = metaChips(i) + (i.labels?.nodes || []).slice(0, 3).map(l => labChip(l)).join('');
  const more = (i.assignees || []).length > 1 ? `<span class="whomore">+${i.assignees.length - 1}</span>` : '';
  const who = i.assignee ? `${more}${avatar(i.assignee, (i.assignees || [i.assignee]).map(a => a.name).join(', '))}` : '';
  const byState = gb === 'state';
  return `<div class="card${ui.openId === i.id ? ' sel' : ''}" style="--sc:${esc(i.state.color)}" draggable="${byState}" data-id="${esc(i.id)}" data-open="${esc(i.id)}" title="Clic para ver el detalle${byState ? ' · arrastra para cambiar el estado' : ` · ${esc(i.state.name)}`}">
    ${(() => { const row = `${byState ? '' : `<span title="${esc(i.state.name)}">${dot(i.state)}</span>`}${rawId(i) ? '' : `<span title="Identificador: ${esc(i.identifier)}">${esc(sid(i))}</span>`}${pi ? `<span class="prio ${pc}" title="Prioridad: ${pt}">${pi}</span>` : ''}${i.estimate ? `<span title="Estimación / tamaño">◇ ${esc(i.estimate)}</span>` : ''}
      ${kidsBadge(i)}${multiPj && i.project && gb !== 'project' ? `<span class="r" title="${P.pj}: ${esc(i.project.name)}">${esc(i.project.name)}</span>` : ''}`; return row.trim() ? `<div class="id">${row}</div>` : ''; })()}
    ${ui.subs === 'cards' ? parentLine(i) : ''}<div class="title">${esc(i.title)}</div>${kidsList(i)}
    <div class="foot"><div class="fl">${labs}${i.state.type === 'completed' || i.state.type === 'canceled' ? '' : dueTxt(i.dueDate)}</div>${who ? `<div class="fw">${who}</div>` : ''}</div></div>`;
}

// Markdown simple de Linear → HTML seguro (sin imágenes remotas: la página no carga nada de internet)
function mdBasic(src) {
  const blocks = [];
  let t = String(src || '').replace(/```[^\n]*\n([\s\S]*?)```/g, (_, c) => { blocks.push(`<pre>${esc(c)}</pre>`); return `\u0000${blocks.length - 1}\u0000`; });
  const inline = x => esc(x)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/!\[([^\]]*)\]\((https:[^)\s]+)\)/g, '<span class="lnk" data-url="$2">🖼 $1</span>')
    .replace(/\[([^\]]+)\]\((https:[^)\s]+)\)/g, '<span class="lnk" data-url="$2">$1</span>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])[*_]([^*_\n]+)[*_]/g, '$1<i>$2</i>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>');
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const line of t.split('\n')) {
    let m;
    if ((m = line.match(/^\u0000(\d+)\u0000$/))) { close(); out.push(blocks[+m[1]]); }
    else if ((m = line.match(/^(#{1,4})\s+(.*)/))) { close(); out.push(`<h${m[1].length + 2}>${inline(m[2])}</h${m[1].length + 2}>`); }
    else if ((m = line.match(/^\s*[-*]\s+\[( |x)\]\s+(.*)/i))) { if (list !== 'ul') { close(); out.push('<ul class="todo">'); list = 'ul'; } out.push(`<li>${m[1].trim() ? '☑' : '☐'} ${inline(m[2])}</li>`); }
    else if ((m = line.match(/^\s*[-*]\s+(.*)/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = line.match(/^>\s?(.*)/))) { close(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); }
    else if (!line.trim()) close();
    else { close(); out.push(`<p>${inline(line)}</p>`); }
  }
  close();
  return out.join('');
}

// Markdown completo (GFM: tablas, listas anidadas, tareas, citas, código) con marked, limpiado con DOMPurify.
// Los enlaces se abren en el navegador; las imágenes las descarga la extensión (las de Linear piden la API key).
const imgCache = {}, imgAsked = new Set();

// Diagramas mermaid (```mermaid en la descripción o un comentario): se dibujan aquí, sin red, con mermaid incluido en la
// extensión (media/vendor), que se carga solo la primera vez que aparece uno. Toman los colores del tema; mientras se dibujan
// muestran el mismo recuadro con brillo que las imágenes, y si el diagrama tiene un error queda el código con un aviso.
// Clic en el diagrama: se abre en grande en el visor. «código» alterna entre el dibujo y el texto.
const ME = document.currentScript;
const mmd = { lib: null, svg: {}, queue: [], busy: false, src: new Set(), seq: 0 };
const mmdKey = src => { let h = 5381; const t = mmdTheme().sig + src; for (let i = 0; i < t.length; i++) h = (h * 33 + t.charCodeAt(i)) | 0; return 'mmd:' + (h >>> 0).toString(36); };
// Colores del diagrama: grises mezclados del texto y el fondo del tema, sin su acento (en un tema rojo, todo se veía rojo)
const mmdRgb = c => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = '#000'; x.fillStyle = c; const h = x.fillStyle;
  if (h[0] === '#') return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const m = h.match(/[\d.]+/g) || [0, 0, 0]; return m.slice(0, 3).map(Number); };
const mmdMix = (a, b, t) => { const p = mmdRgb(a), q = mmdRgb(b); return '#' + p.map((v, i) => Math.round(v * t + q[i] * (1 - t)).toString(16).padStart(2, '0')).join(''); };
function mmdTheme() {
  const cs = getComputedStyle(document.body), v = (k, d) => (cs.getPropertyValue(k) || '').trim() || d;
  const bg = v('--vscode-editor-background', '#1f1f1f'), fg = v('--vscode-foreground', '#cccccc');
  const box = mmdMix(fg, bg, .06), line = mmdMix(fg, bg, .55), bd = mmdMix(fg, bg, .38), soft = mmdMix(fg, bg, .2);
  const dark = document.body.classList.contains('vscode-dark') || document.body.classList.contains('vscode-high-contrast') && !document.body.classList.contains('vscode-high-contrast-light');
  return { sig: [bg, fg].join(), dark, vars: { darkMode: dark, background: bg, fontFamily: v('--vscode-font-family', 'sans-serif'), fontSize: '13px',
    primaryColor: box, primaryTextColor: fg, primaryBorderColor: bd, secondaryColor: box, secondaryBorderColor: bd, tertiaryColor: bg, tertiaryBorderColor: soft,
    lineColor: line, textColor: fg, clusterBkg: mmdMix(fg, bg, .03), clusterBorder: soft, edgeLabelBackground: bg, nodeBorder: bd, mainBkg: box, titleColor: fg,
    noteBkgColor: box, noteTextColor: fg, noteBorderColor: bd, actorBorder: bd, actorBkg: box, signalColor: line, labelBoxBorderColor: bd } };
}
function mermaidBlock(pre) {
  const src = pre.textContent.replace(/\n$/, ''), k = mmdKey(src), svg = mmd.svg[k], showSrc = mmd.src.has(k);
  const w = document.createElement('div'); w.className = 'mmd'; pre.removeAttribute('data-mmd');
  const bar = `<span class="iacts"><button data-mmdsrc="${k}" title="${showSrc ? 'Ver el diagrama' : 'Ver el código del diagrama'}">${showSrc ? 'diagrama' : 'código'}</button></span>`;
  if (svg === '' || showSrc) { w.innerHTML = (svg === '' ? '<div class="mmderr">No se pudo dibujar este diagrama; abajo está su código.</div>' : '') + (svg ? bar : ''); w.appendChild(pre.cloneNode(true)); }
  else if (svg) { w.dataset.img = k; w.title = 'Clic para ver el diagrama en grande'; w.innerHTML = svg + bar; }
  else { w.classList.add('ipend'); w.title = 'Dibujando el diagrama…'; if (!mmd.queue.some(x => x.k === k)) mmd.queue.push({ k, src }); setTimeout(mmdPump, 0); }
  pre.replaceWith(w);
}
function mmdLoad() {
  if (mmd.lib) return mmd.lib;
  return mmd.lib = new Promise((ok, ko) => {
    const s = document.createElement('script'); s.src = ME.src.replace(/kanban\.js(\?.*)?$/, 'vendor/mermaid.min.js'); s.nonce = ME.nonce;
    s.onload = () => window.mermaid ? ok(window.mermaid) : ko(new Error('mermaid no cargó')); s.onerror = () => ko(new Error('mermaid no cargó'));
    document.head.appendChild(s);
  });
}
async function mmdPump() {
  if (mmd.busy || !mmd.queue.length) return;
  mmd.busy = true;
  try {
    const m = await mmdLoad(), th = mmdTheme();
    m.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', themeVariables: th.vars, htmlLabels: true, fontFamily: th.vars.fontFamily,
      flowchart: { htmlLabels: true, useMaxWidth: false }, sequence: { useMaxWidth: false }, er: { useMaxWidth: false }, gantt: { useMaxWidth: false }, class: { useMaxWidth: false }, state: { useMaxWidth: false } });
    while (mmd.queue.length) {
      const { k, src } = mmd.queue.shift();
      try {
        const { svg } = await m.render('mmd' + (++mmd.seq), src);
        // mermaid ya limpia las etiquetas (strict); igual pasa por DOMPurify antes de entrar a la página
        mmd.svg[k] = DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true, html: true }, ADD_TAGS: ['foreignObject', 'style'],
          HTML_INTEGRATION_POINTS: { foreignobject: true }, FORBID_TAGS: ['script', 'iframe', 'form', 'input', 'button', 'textarea', 'select'] });
        // Para el visor en grande: el mismo SVG como imagen, serializado como XML (con sus espacios de nombres) y con fondo
        const box = document.createElement('div'); box.innerHTML = mmd.svg[k]; const el = box.querySelector('svg');
        if (el) { el.style.backgroundColor = mmdTheme().vars.background; imgCache[k] = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(new XMLSerializer().serializeToString(el)))); }
      } catch (_) { mmd.svg[k] = ''; document.getElementById('dmmd' + mmd.seq)?.remove(); }
    }
  } catch (_) { for (const { k } of mmd.queue.splice(0)) mmd.svg[k] = ''; }
  mmd.busy = false;
  if (lastDetail && ui.openId === lastDetail.id) {
    const b = document.querySelector('.detail .dbody'), sc = b ? b.scrollTop : 0;
    detailHtml = renderDetail(lastDetail); render();
    const b2 = document.querySelector('.detail .dbody'); if (b2) b2.scrollTop = sc;
  }
}
let lastDetail = null;
// Secciones plegables de Linear: «+++ Título» … «+++» → <details><summary>Título</summary>…</details>
// (se pueden anidar; una sección sin cierre se cierra al final del texto)
function collapsibles(src) {
  const out = []; let depth = 0;
  for (const line of String(src || '').split('\n')) {
    const m = line.match(/^\s*\+\+\+(?:\s+(.*\S))?\s*$/);
    if (m && m[1]) { out.push('', `<details><summary>${esc(m[1])}</summary>`, ''); depth++; }
    else if (m && depth) { out.push('', '</details>', ''); depth--; }
    else out.push(line);
  }
  while (depth-- > 0) out.push('', '</details>', '');
  return out.join('\n');
}

// Estado abierto/cerrado de cada sección plegable, por tarea, para que no se cierren al actualizar
const detOpen = new Set();
let detSeq = 0;

// Ancho de las columnas según su contenido: las de textos cortos (estado, número, criterio) no se parten;
// las de textos largos reciben un mínimo para que no queden angostas y altísimas.
function fitColumns(tb) {
  const rows = [...tb.rows];
  const n = Math.max(0, ...rows.map(r => r.cells.length));
  for (let c = 0; c < n; c++) {
    const cells = rows.map(r => r.cells[c]).filter(Boolean);
    const len = cells.map(x => x.textContent.trim().length);
    const body = len.slice(1), max = Math.max(0, ...body), longest = Math.max(0, ...cells.map(x => Math.max(0, ...x.textContent.split(/\s+/).map(w => w.length))));
    if (max <= 14 && longest <= 14) cells.forEach(x => x.classList.add('nw'));       // corta: en una línea
    else if (max <= 60) cells.forEach(x => x.classList.add('mid'));                   // media: mínimo moderado
    else cells.forEach(x => x.classList.add('wide'));                                 // texto largo: se lleva el resto
  }
}

function md(src) {
  if (!window.marked || !window.DOMPurify) return mdBasic(src);
  const html = DOMPurify.sanitize(marked.parse(collapsibles(src), { gfm: true, breaks: true }).replace(/<pre><code class="language-mermaid">/g, '<pre data-mmd="1"><code>'),
    { FORBID_TAGS: ['style', 'form', 'iframe', 'button', 'textarea', 'select'], FORBID_ATTR: ['style', 'class', 'id'] });
  const t = document.createElement('template');
  t.innerHTML = html;
  t.content.querySelectorAll('details').forEach(d => {
    const k = `${ui.openId}:${detSeq++}`;
    d.dataset.k = k; d.classList.add('fold');
    if (detOpen.has(k)) d.setAttribute('open', ''); else d.removeAttribute('open');
  });
  t.content.querySelectorAll('a').forEach(a => {
    const h = a.getAttribute('href') || '';
    a.removeAttribute('href');
    // Enlace a otro issue de Linear: etiqueta con su título si está en el tablero; clic abre su detalle aquí
    const im = h.match(/^https:\/\/linear\.app\/[^/]+\/issue\/([A-Za-z][A-Za-z0-9]*-\d+)/);
    if (im) {
      const ident = im[1].toUpperCase(), it = findIssue(ident);
      a.className = 'ichip'; a.dataset.ident = ident; a.dataset.url = h; a.title = `${ident} · clic para ver el detalle`;
      a.innerHTML = it ? `${dot(it.state)} <b>${esc(ident)}</b> ${esc(it.title)}` : `◇ <b>${esc(ident)}</b>${a.textContent.trim() && a.textContent.trim().toUpperCase() !== ident ? ' ' + esc(a.textContent.trim()) : ''}`;
      return;
    }
    if (/^https?:\/\//.test(h)) { a.dataset.url = h; a.classList.add('lnk'); a.title = h; }
  });
  const want = [];
  t.content.querySelectorAll('img').forEach(img => {
    const u = img.getAttribute('src') || '';
    img.removeAttribute('src');
    if (!/^https:\/\//.test(u)) { img.remove(); return; }
    img.dataset.url = u; img.dataset.img = u; img.title = 'Clic para ver la imagen en grande';
    const w = document.createElement('span'); w.className = 'imgw'; img.replaceWith(w);
    // Cargada: la imagen con copiar/descargar. Cargando: un recuadro con brillo (como en Adjuntos). Falló: aviso con enlace.
    if (imgCache[u]) { w.appendChild(img); img.setAttribute('src', imgCache[u]); w.insertAdjacentHTML('beforeend', imgActs(u, img.getAttribute('alt') || '')); }
    else if (imgCache[u] === '') { w.className = 'imgw ifail'; w.dataset.url = u; w.title = u; w.textContent = 'No se pudo cargar la imagen · abrir ↗'; }
    else { w.className = 'imgw ipend'; w.title = 'Cargando la imagen…'; if (!imgAsked.has(u)) { imgAsked.add(u); want.push(u); } }
  });
  t.content.querySelectorAll('pre[data-mmd]').forEach(pre => mermaidBlock(pre));
  t.content.querySelectorAll('input').forEach(i => i.setAttribute('disabled', ''));
  t.content.querySelectorAll('table').forEach(tb => {
    const w = document.createElement('div'); w.className = 'tablewrap'; tb.replaceWith(w); w.appendChild(tb);
    fitColumns(tb);
  });
  if (want.length) vscode.postMessage({ type: 'images', urls: want });
  return t.innerHTML;
}

const fdate = d => d ? new Date(d).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const ago = d => { const m = Math.round((Date.now() - Date.parse(d)) / 60000);
  return m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };

const findIssue = ident => { if (!data) return null; for (const c of data.columns) for (const i of c.issues) if (i.identifier === ident) return i; return null; };

// Desarrollo (GitHub): PR que cierran el issue con sus commits, commits sueltos y PR que solo lo mencionan
const DEV_MAX = 5;
// Archivos que tocó un pull request: tipo de cambio, carpeta en gris y nombre, líneas agregadas y quitadas
const CHG = { ADDED: ['A', 'var(--ok)', 'Agregado'], DELETED: ['D', 'var(--bad)', 'Borrado'], RENAMED: ['R', 'var(--warn)', 'Renombrado'], COPIED: ['C', 'var(--warn)', 'Copiado'] };
function filesChanged(f) {
  if (!f || !f.nodes || !f.nodes.length) return '';
  const n = v => Number(v) || 0;
  const add = f.nodes.reduce((t, x) => t + n(x.add), 0), del = f.nodes.reduce((t, x) => t + n(x.del), 0);
  const rows = f.nodes.map(x => {
    const [l, c, tip] = CHG[x.kind] || ['M', 'var(--dim)', 'Modificado'];
    const k = x.path.lastIndexOf('/'), dir = k >= 0 ? x.path.slice(0, k + 1) : '', name = x.path.slice(k + 1);
    return `<div class="frow" title="${esc(tip)}: ${esc(x.path)}"><span class="fk" style="color:${c}">${l}</span><span class="fp"><span class="dim fd">${esc(dir)}</span><span class="fn">${esc(name)}</span></span><span class="mono"><span style="color:var(--ok)">+${n(x.add)}</span> <span style="color:var(--bad)">−${n(x.del)}</span></span></div>`;
  }).join('');
  const more = n(f.total) > f.nodes.length ? `<div class="dim fmore">y ${n(f.total) - f.nodes.length} más · <span class="lnk" data-url="${esc(f.url)}">ver todos en GitHub ↗</span></div>` : '';
  return `<h3>Archivos cambiados (${n(f.total)}) <span class="dim mono fsum"><span style="color:var(--ok)">+${add}</span> <span style="color:var(--bad)">−${del}</span></span><span class="lnk fsall" data-url="${esc(f.url)}" title="Ver los cambios en GitHub">ver cambios ↗</span></h3><div class="files">${rows}${more}</div>`;
}

function devHtml(d) {
  if (!d) return '';
  const commit = c => `<div class="drow cmit" data-url="${esc(c.url)}" title="Commit · clic para abrirlo en GitHub"><span class="dim mono">${esc(c.short)}</span><span class="name">${esc(c.title)}</span><span class="dim small">${esc(ago(c.date))}</span></div>`;
  const commits = (l, total, url) => l.slice(0, DEV_MAX).map(commit).join('') + (total > DEV_MAX && url ? `<div class="drow cmit dim" data-url="${esc(url)}" title="Abrir la lista en GitHub">ver los ${esc(total)} commits ↗</div>` : '');
  const row = (p, what) => `<div class="drow" data-open="${esc(p.id)}" title="${what} · clic para ver el detalle"><span>${dot(p.state)}</span><span class="dim mono">${esc(p.identifier)}</span><span class="name">${esc(p.title)}</span><span class="spill" style="--sc:${esc(p.state.color)}">${esc(p.state.name)}</span></div>`;
  const sub = t => `<div class="devh">${t}</div>`;
  const loose = d.issues.length || d.url ? commits(d.commits, d.total, d.url) : d.commits.map(commit).join('');
  const html = d.prs.map(p => row(p, 'Pull request que cierra este issue') + commits(p.commits, p.total, `${p.url}/commits`)).join('')
    + (d.issues.length ? sub('Issues que cierra') + d.issues.map(i => row(i, 'Issue que cierra este pull request')).join('') : '')
    + (loose ? sub(d.url ? 'Commits' : 'Commits que lo mencionan') + loose : '')
    + (d.mentions.length ? sub('Pull requests que lo mencionan') + d.mentions.map(p => row(p, 'Pull request que menciona este issue')).join('') : '');
  return html && `<h3>Desarrollo</h3>${html}`;
}

const fsize = b => b < 1024 ? `${b} B` : b < 1 << 20 ? `${Math.round(b / 1024)} KB` : `${(b / (1 << 20)).toFixed(1)} MB`;
function renderDetail(i, err) {
  detSeq = 0;
  if (err) return `<div class="dhead"><span class="x" id="dclose" title="Cerrar (Esc)">✕</span></div><p class="err pad">${esc(err)}</p>`;
  if (!i) return `<div class="dhead"><span class="x" id="dclose" title="Cerrar (Esc)">✕</span></div><p class="dim pad">Cargando…</p>`;
  const [pc, pi, pt] = PRIO[i.priority] || ['', '', 'Sin prioridad'];
  // Estado: el mismo menú que los filtros (botón con su punto y lista con los puntos de cada estado), no un <select>
  const stOpen = ui.pop === 'dstate';
  const stMenu = `<span class="fwrap"><span class="fbtn dstb${stOpen ? ' open' : ''}" data-pop="dstate" title="Cambiar el estado en ${P.name}">${dot(i.state)}<span class="fl">${esc(i.state.name)}</span>${chev}</span>
    ${stOpen ? `<div class="pop fpop"><div class="fphead">Mover a</div>${data.columns.map(c => `<div class="fopt${c.name === i.state.name ? ' on' : ''}" data-dst="${esc(c.name)}" data-id="${esc(i.id)}"><span class="ck">${c.name === i.state.name ? '✓' : ''}</span>${dot(c)}<span class="name">${esc(c.name)}</span></div>`).join('')}</div>` : ''}</span>`;
  const kv = (k, v) => v ? `<div class="dk">${k}</div><div>${v}</div>` : '';
  const kids = i.children.nodes.map(c => `<div class="drow" data-open="${esc(c.id)}" title="Clic para ver el detalle"><span title="Estado: ${esc(c.state.name)}">${dot(c.state)}</span>${rawId(c) ? '' : `<span class="dim mono" title="Identificador">${esc(c.identifier)}</span>`}<span class="name">${esc(c.title)}</span>${c.assignee ? avatar(c.assignee, c.assignee.name, 'who sm') : ''}<span class="spill" style="--sc:${esc(c.state.color)}">${esc(c.state.name)}</span></div>`).join('');
  // Comentarios: avatar, nombre y hace cuánto arriba; el texto con su formato; respuestas en hilo debajo
  const cmtHead = c => `<div class="chead">${avatar(c.user || { name: '?' }, c.user?.name || 'alguien', 'who sm')}<b>${esc(c.user?.name || 'alguien')}</b><span class="dim" title="${esc(c.createdAt ? new Date(c.createdAt).toLocaleString('es-CL') : '')}">${ago(c.createdAt)}</span></div>`;
  const cmtOne = c => `<div class="cmt">${cmtHead(c)}<div class="cbody">${md(c.body)}</div>${(c.replies || []).length ? `<div class="replies">${c.replies.map(r => `<div class="cmt reply">${cmtHead(r)}<div class="cbody">${md(r.body)}</div></div>`).join('')}</div>` : c.replyCount ? `<div class="dim small">${esc(c.replyCount)} respuesta${c.replyCount === 1 ? '' : 's'} (ábrelas en ${P.name})</div>` : ''}</div>`;
  const comments = i.comments.nodes.map(cmtOne).join('');
  // Enlaces (Linear) en lista; archivos subidos (ClickUp): imágenes en miniatura con el visor, el resto como tarjeta
  const links = i.attachments.nodes.filter(a => !a.file), files = i.attachments.nodes.filter(a => a.file);
  const att = links.map(a => `<div class="drow lnk" data-url="${esc(a.url)}">🔗 ${esc(a.title || a.url)}</div>`).join('');
  const isImg = a => /^image\//.test(a.mime) || /^(png|jpe?g|gif|webp|avif|bmp)$/.test(a.ext);
  const want = files.filter(a => isImg(a) && !(a.url in imgCache) && !imgAsked.has(a.url)).map(a => (imgAsked.add(a.url), a.url));
  if (want.length) vscode.postMessage({ type: 'images', urls: want });
  const fmeta = a => [a.size ? fsize(a.size) : '', a.by, a.date ? ago(a.date) : ''].filter(Boolean).map(esc).join(' · ');
  const fileCard = a => {
    const src = imgCache[a.url], img = isImg(a) && src !== '';
    const th = img ? (src ? `<img src="${esc(src)}" alt="">` : '<span class="fpend"></span>') : `<span class="fext">${esc((a.ext || 'archivo').toUpperCase())}</span>`;
    return `<div class="fcard" ${img && src ? `data-img="${esc(a.url)}" title="${esc(a.title)} · clic para verla en grande"` : `data-url="${esc(a.url)}" title="${esc(a.title)} · clic para abrirlo en el navegador"`}>`
      + `<div class="fth">${th}${img && !src ? '' : imgActs(a.url, a.title, !!(img && src))}</div><div class="fname">${esc(a.title)}</div><div class="fmeta">${fmeta(a)}</div></div>`;
  };
  const filesHtml = files.length ? `<div class="fgrid">${files.map(fileCard).join('')}</div>` : '';
  return `<div class="dhead"><span class="dim mono lnk" data-copy="${esc(i.identifier)}" title="Identificador · clic para copiarlo">${esc(i.identifier)}</span><span class="lnk" data-url="${esc(i.url)}" title="Abrir esta tarea en ${P.name}, en el navegador">${openIn}</span>
      ${/^https:\/\//.test(i.url || '') ? `<button class="dbtn" data-copy="${esc(i.url)}" data-flash="Copiado" title="Copiar el enlace de esta tarea: ${esc(i.url)}">${IC_LINK}<span>Copiar enlace</span></button>` : ''}
      ${i.branchName ? `<span class="lnk" data-copy="${esc(i.branchName)}" title="Copiar el nombre de la rama de git">⎇ rama</span>` : ''}<span class="x" id="dclose" title="Cerrar (Esc)">✕</span></div>
    <div class="dbody">
    ${i.parent ? `<div class="drow dim" data-open="${esc(i.parent.id)}" title="Tarea principal · clic para verla">↖ ${esc(i.parent.identifier)} ${esc(i.parent.title)}</div>` : ''}
    <h2>${esc(i.title)}</h2>
    <div class="dgrid">
      <div class="dk">Estado</div><div>${stMenu}</div>
      ${kv('Prioridad', `<span class="prio ${pc}">${pi}</span> ${esc(pt)}`)}
      ${kv('Responsable', esc(i.assignee?.name || 'sin asignar'))}
      ${kv('Tipo', i.type ? tchip(i.type.name, i.type.color, `Tipo: ${i.type.name}`) : '')}
      ${kv('Riesgo', i.risk ? tchip(i.risk.es, i.risk.color, `Riesgo: ${i.risk.name}`) : '')}
      ${kv('Etiquetas', i.labels.nodes.map(l => labChip(l)).join(' '))}
      ${(i.fields || []).map(f => kv(esc(f.name), /^\d{4}-\d\d-\d\d$/.test(f.value) ? esc(fdate(f.value + 'T12:00:00')) : isCat(f) ? tchip(f.value, f.color, `${f.name}: ${f.value}`) : esc(f.value))).join('')}
      ${kv('Milestone', P.name === 'GitHub' && i.milestone ? `◆ ${esc(i.milestone)}` : '')}
      ${kv(P.pj, i.project ? `<span class="lnk" data-url="${esc(i.project.url)}">${esc(i.project.name)}</span>` : '')}
      ${kv('Ciclo', i.cycle ? esc(i.cycle.name || `Ciclo ${esc(i.cycle.number)}`) : '')}
      ${kv('Estimación', i.estimate ? `◇ ${esc(i.estimate)}` : '')}
      ${kv('Vence', i.dueDate ? `${esc(fdate(i.dueDate + 'T12:00:00'))} ${dueTxt(i.dueDate)}` : '')}
      ${kv(P.team, i.team?.name ? esc(i.team.key ? `${i.team.key} · ${i.team.name}` : i.team.name) : '')}
      ${kv('Creada', `${esc(fdate(i.createdAt))}${i.creator?.name ? ` · ${esc(i.creator.name)}` : ''}`)}
      ${kv('Inicio', i.startDate ? esc(fdate(i.startDate + 'T12:00:00')) : '')}${kv('Iniciada', esc(fdate(i.startedAt)))}${kv('Terminada', esc(fdate(i.completedAt)))}
      ${kv('Actualizada', esc(ago(i.updatedAt)))}
    </div>
    <div class="desc">${i.description ? md(i.description) : '<p class="dim">Sin descripción.</p>'}</div>
    ${kids ? `<h3>Sub-tareas (${i.children.nodes.length})</h3>${kids}` : ''}
    ${devHtml(i.dev)}
    ${filesChanged(i.prFiles)}
    ${files.length ? `<h3>Adjuntos (${files.length})</h3>${filesHtml}` : ''}
    ${att ? `<h3>Enlaces</h3>${att}` : ''}
    <h3>Comentarios (${i.comments.nodes.length})</h3>${comments || '<p class="dim">Sin comentarios.</p>'}
    </div>`;
}

let wantOpen = null;
function openDetail(id) {
  ui.openId = id; lastDetail = null; detailHtml = renderDetail(null);
  vscode.postMessage({ type: 'detail', id });
  render();
}

function listRow(i, sub) {
  const [pc, pi, pt] = PRIO[i.priority] || ['', '', ''];
  const labs = metaChips(i) + (i.labels?.nodes || []).slice(0, 3).map(l => labChip(l)).join('');
  const done = i.state.type === 'completed' || i.state.type === 'canceled';
  const row = `<div class="lrow${ui.openId === i.id ? ' sel' : ''}${sub ? ' sub' : ''}" data-open="${esc(i.id)}" title="Clic para ver el detalle">
    <span class="prio ${pc}" title="Prioridad: ${esc(pt || 'sin prioridad')}">${pi || '—'}</span><span class="dim mono" title="${P.name === 'ClickUp' ? `Estado: ${esc(i.state.name)}` : 'Identificador'}">${gb !== 'state' || sub ? `<span title="${esc(i.state.name)}">${dot(i.state)}</span> ` : ''}${P.name === 'ClickUp' ? '' : `<span title="Identificador: ${esc(i.identifier)}">${esc(sid(i))}</span>`}</span>
    <span class="name"><span class="ttl">${P.name === 'ClickUp' && !rawId(i) ? `<span class="dim mono cid" title="Identificador">${esc(i.identifier)}</span> ` : ''}${sub ? '<span class="dim">↳ </span>' : pid(i) ? `<span class="dim" title="Sub-tarea (su tarea principal no está en la lista)">↳ </span>` : ''}${esc(i.title)}</span>${sub ? '' : kidsBadge(i)}</span><span class="labs">${labs}</span>
    ${multiPj && i.project && gb !== 'project' ? `<span class="dim proj1" title="${P.pj}: ${esc(i.project.name)}">${esc(i.project.name)}</span>` : '<span></span>'}
    <span>${done ? '' : dueTxt(i.dueDate)}</span>
    ${i.assignee ? avatar(i.assignee, (i.assignees || [i.assignee]).map(a => a.name).join(', ')) : '<span></span>'}</div>`;
  // En la lista, las sub-tareas van debajo de su principal (▸ en «☑ n/m» las despliega)
  return sub || !kidsOf.has(i.id) || !kidsOpen(i) ? row : row + kidsSorted(i).map(k => listRow(k, true)).join('');
}

const pct = x => Math.round((x || 0) * 100);
// Linear da el avance del proyecto como fracción (0,57) y el del milestone ya en porcentaje (57,1)
const mfrac = m => (m.progress || 0) / 100;
const bar = (x, w = 90, what = 'Avance') => `<span class="progress" style="width:${w}px" title="${what}: ${pct(x)}% completado"><span style="width:${pct(x)}%"></span></span> <span class="num">${pct(x)}%</span>`;
const SORD = { started: 0, planned: 1, backlog: 2, paused: 3, completed: 4, canceled: 5 };
const msSorted = pr => [...(pr?.projectMilestones?.nodes || [])].sort((a, b) => a.sortOrder - b.sortOrder);

// Vista Proyectos: cada proyecto con su avance y sus milestones
function projectsView(q) {
  const list = data.projects
    .filter(p => !q || p.name.toLowerCase().includes(q))
    .filter(p => ui.showDone || !['completed', 'canceled'].includes(p.status?.type))
    .sort((a, b) => (SORD[a.status?.type] ?? 9) - (SORD[b.status?.type] ?? 9) || a.name.localeCompare(b.name));
  if (!list.length) return '<p class="dim pad">No hay proyectos.</p>';
  return `<div class="pgrid">${list.map(p => {
    const ms = msSorted(p);
    return `<div class="pcard"><div class="ptitle" data-proj="${esc(p.id)}" title="Ver los issues de este proyecto"><b>${esc(p.name)}</b>
        ${p.status ? `<span class="pst" style="border-color:${esc(p.status.color)};color:${esc(p.status.color)}">${esc(p.status.name)}</span>` : ''}</div>
      <div class="pmeta">${bar(p.progress, 140, 'Avance del proyecto')}${p.targetDate ? `<span>meta ${esc(fdate(p.targetDate + 'T12:00:00'))}</span>` : ''}
        ${p.lead ? `<span>${esc(p.lead.name)}</span>` : ''}<span>${(p.teams?.nodes || []).map(t => esc(t.key)).join(' · ')}</span></div>
      ${ms.length ? `<div class="mslist">${ms.map(m => `<div class="msrow" data-proj="${esc(p.id)}" data-msid="${esc(m.id)}" title="Ver los issues de este milestone">
        <span class="msd" title="Milestone">◆</span><span class="name">${esc(m.name)}</span>${bar(mfrac(m), 60, 'Avance del milestone')}<span class="dim msdate">${m.targetDate ? esc(fdate(m.targetDate + 'T12:00:00')) : ''}</span></div>`).join('')}</div>`
        : '<div class="dim small">sin milestones</div>'}
      <span class="lnk small" data-url="${esc(p.url)}">${openIn}</span></div>`;
  }).join('')}</div>`;
}

// Orden de las tareas dentro de cada columna (y de cada grupo por estado en la lista)
const pr0 = i => i.priority || 5;                 // «sin prioridad» (0) va al final, como en Linear
const tms = x => x ? Date.parse(x) : Infinity;   // fecha → ms; sin fecha va al final
const SORTS = {
  prio:    ['Prioridad', (a, b) => pr0(a) - pr0(b) || (b.updatedAt > a.updatedAt ? 1 : -1)],
  updated: ['Actualizada recientemente', (a, b) => (b.updatedAt > a.updatedAt ? 1 : -1)],
  stale:   ['Sin actualizar hace más tiempo', (a, b) => (a.updatedAt > b.updatedAt ? 1 : -1)],
  created: ['Más nuevas', (a, b) => (b.createdAt > a.createdAt ? 1 : -1)],
  due:     ['Vencimiento más próximo', (a, b) => tms(a.dueDate) - tms(b.dueDate) || pr0(a) - pr0(b)],
  ident:   ['Identificador', (a, b) => (a.team?.key || '').localeCompare(b.team?.key || '') || (a.number || 0) - (b.number || 0) || a.identifier.localeCompare(b.identifier, 'es', { numeric: true })],
  title:   ['Título A–Z', (a, b) => a.title.localeCompare(b.title, 'es')],
  manual:  [P.manual, (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)],
};
const sortKey = name => SORTS[ui.sort[name]] ? ui.sort[name] : 'prio';
const sorted = (list, name) => [...list].sort(SORTS[sortKey(name)][1]);

function sortMenu(name) {
  const cur = sortKey(name);
  return `<div class="pop sortpop">${Object.entries(SORTS).map(([k, [label]]) =>
    `<div class="mopt sopt${k === cur ? ' on' : ''}" data-sort="${k}" data-scol="${esc(name)}"><span>${k === cur ? '✓' : ''}</span><span class="name">${esc(label)}</span></div>`).join('')}
    <div class="sep"></div><div class="mopt sopt" data-sortall="${esc(cur)}"><span></span><span class="name dim">Usar «${esc(SORTS[cur][0])}» en todas las columnas</span></div></div>`;
}

// Grupos por milestone: los del proyecto elegido en su orden, o (en «Mis issues») los que aparecen, por proyecto
function msGroups(pr, all) {
  const msOf = new Map(data.projects.flatMap(p => (p.projectMilestones?.nodes || []).map(m => [m.id, { m, p }])));
  let gs;
  if (pr) gs = msSorted(pr).map(m => ({ key: 'ms:' + m.id, name: m.name, m, list: all.filter(i => i.projectMilestone?.id === m.id) }));
  else {
    const seen = new Map();
    for (const i of all) if (i.projectMilestone && !seen.has(i.projectMilestone.id)) {
      const k = msOf.get(i.projectMilestone.id);
      seen.set(i.projectMilestone.id, { key: 'ms:' + i.projectMilestone.id, name: `${i.project?.name || k?.p.name || ''} · ${i.projectMilestone.name}`,
        m: k?.m, ord: [i.project?.name || '', k?.m.sortOrder ?? 0], list: [] });
    }
    for (const i of all) if (i.projectMilestone) seen.get(i.projectMilestone.id).list.push(i);
    gs = [...seen.values()].sort((a, b) => a.ord[0].localeCompare(b.ord[0], 'es') || a.ord[1] - b.ord[1]);
  }
  gs.push({ key: 'ms:none', name: 'Sin milestone', list: all.filter(i => !i.projectMilestone) });
  for (const g of gs) g.head = '<span class="msd" title="Milestone">◆</span>';
  return gs.filter(g => !ui.f.ms.length || ui.f.ms.includes(g.key.slice(3)));
}
// Grupos por proyecto (solo en «Mis issues»)
function pjGroups(all) {
  const color = new Map(data.projects.map(p => [p.id, p.color]));
  const by = new Map();
  for (const i of all) {
    const k = i.project ? 'pj:' + i.project.id : 'pj:none';
    if (!by.has(k)) by.set(k, { key: k, name: i.project ? i.project.name : P.pjNone, list: [],
      head: i.project ? `<span class="pjd" title="${P.pj}" style="background:${esc(color.get(i.project.id) || 'var(--dim)')}"></span>` : '<span class="pjd"></span>' });
    by.get(k).list.push(i);
  }
  return [...by.values()].sort((a, b) => (a.key === 'pj:none') - (b.key === 'pj:none') || a.name.localeCompare(b.name, 'es'));
}

// Filtros: cada uno dice qué valores tiene una tarea; la tarea pasa si alguno de sus valores está elegido
const PRIO_NAME = { 1: 'Urgente', 2: 'Alta', 3: 'Media', 4: 'Baja', 0: 'Sin prioridad' };
const FILTERS = {
  who:  { label: 'Responsable', vals: i => { const as = i.assignees || (i.assignee ? [i.assignee] : []); return as.length ? as.map(a => a.id === data.me.id ? '@me' : a.id) : ['none']; } },
  prio: { label: 'Prioridad', vals: i => [String(i.priority || 0)] },
  lab:  { label: 'Etiqueta', vals: i => (i.labels?.nodes || []).length ? i.labels.nodes.map(l => l.name) : ['none'] },
  ms:   { label: 'Milestone', vals: i => [i.projectMilestone ? i.projectMilestone.id : 'none'] },
  pj:   { label: P.pj, vals: i => [i.project ? i.project.id : 'none'] },
  typ:  { label: 'Tipo', vals: i => [i.type ? i.type.name : 'none'] },
  risk: { label: 'Riesgo', vals: i => [i.risk ? i.risk.name : 'none'] },
  repo: { label: 'Repositorio', vals: i => [i.repo || 'none'] },  // GitHub: los issues y los PR de un Project vienen de varios repos
};
// Nombre corto del repo: sin el prefijo común de los repos a la vista (miapp-plugin → plugin), como en los identificadores
let repoPre = '';
function setRepoPre(repos) {
  const ns = [...new Set(repos.filter(Boolean).map(r => String(r).split('/')[1] || r))];
  let pre = ns.length > 1 ? ns.reduce((a, b) => { let k = 0; while (k < a.length && a[k] === b[k]) k++; return a.slice(0, k); }) : '';
  repoPre = pre.slice(0, pre.lastIndexOf('-') + 1);
}
const repoName = r => { const n = String(r || '').split('/')[1] || r; return repoPre && n.startsWith(repoPre) && n.length > repoPre.length ? n.slice(repoPre.length) : n; };
// Campos propios con valores de lista (p. ej. «Frente» o «Size» en un Project de GitHub): un filtro por campo, mientras haya tareas con él
function syncFieldFilters(all) {
  const names = new Set();
  for (const i of all) for (const f of i.fields || []) if (isCat(f)) names.add(f.name);
  for (const k of Object.keys(FILTERS)) if (k.startsWith('fld:') && !names.has(k.slice(4))) delete FILTERS[k];
  for (const n of names) {
    FILTERS['fld:' + n] ||= { label: n, vals: i => { const f = (i.fields || []).find(x => x.name === n); return [f ? f.value : 'none']; } };
    ui.f['fld:' + n] ||= [];
  }
  return [...names];
}
const passF = (i, k) => !(ui.f[k] || []).length || FILTERS[k].vals(i).some(v => ui.f[k].includes(v));
const nActive = () => Object.keys(FILTERS).filter(k => (ui.f[k] || []).length).length + (ui.hidden.size ? 1 : 0);

// Opciones de un filtro: los valores que aparecen en las tareas (contando con los demás filtros puestos) y los ya elegidos
function fOptions(k, base, pr) {
  const n = new Map(), meta = new Map();
  for (const i of base) {
    if (!Object.keys(FILTERS).every(o => o === k || passF(i, o))) continue;
    for (const v of FILTERS[k].vals(i)) n.set(v, (n.get(v) || 0) + 1);
    if (k === 'who') for (const a of i.assignees || (i.assignee ? [i.assignee] : [])) meta.set(a.id === data.me.id ? '@me' : a.id, a.name);
    if (k === 'lab') for (const l of i.labels?.nodes || []) meta.set(l.name, l.color);
    if (k === 'typ' && i.type) meta.set(i.type.name, i.type.color);
    if (k === 'risk' && i.risk) meta.set(i.risk.name, i.risk.color);
    if (k.startsWith('fld:')) for (const f of i.fields || []) if ('fld:' + f.name === k) meta.set(f.value, f.color);
    if (k === 'ms' && i.projectMilestone) meta.set(i.projectMilestone.id, (pr ? '' : `${i.project?.name || ''} · `) + i.projectMilestone.name);
    if (k === 'pj' && i.project) meta.set(i.project.id, i.project.name);
  }
  if (k === 'repo') ui.f.repo.forEach(r => n.has(r) || n.set(r, 0));
  // Milestones: con un proyecto elegido se listan todos los suyos, aunque no tengan tareas a la vista (salen con 0)
  const extra = k === 'ms' && pr ? msSorted(pr).map(m => { meta.set(m.id, m.name); return m.id; }).concat('none') : [];
  let ids = [...new Set([...n.keys(), ...ui.f[k], ...extra])];
  const colorOf = id => (data.projects.find(p => p.id === id) || {}).color;
  const opt = id => {
    const c = n.get(id) || 0;
    if (id === 'none') return { id, c, name: { who: 'Sin asignar', lab: 'Sin etiqueta', ms: 'Sin milestone', pj: P.pjNone, repo: 'Sin repositorio', prio: '', typ: 'Sin tipo', risk: 'Sin riesgo' }[k] || 'Sin valor', head: '<span class="fnone">∅</span>' };
    if (k === 'who') return { id, c, name: id === '@me' ? `Yo · ${data.me.name}` : meta.get(id) || '(otra persona)', short: id === '@me' ? 'Yo' : undefined, head: `<span class="who sm">${esc(initials(id === '@me' ? data.me.name : meta.get(id)))}</span>` };
    if (k === 'prio') { const [pc, pi] = PRIO[id] || ['', '—']; return { id, c, name: PRIO_NAME[id], head: `<span class="prio ${pc}">${pi}</span>` }; }
    if (k === 'lab') return { id, c, name: id, head: `<i class="ldot" style="background:${esc(meta.get(id) || 'var(--dim)')}"></i>` };
    if (k === 'ms') return { id, c, name: meta.get(id) || '(milestone)', head: '<span class="msd" title="Milestone">◆</span>' };
    if (k === 'repo') return { id, c, name: repoName(id), tip: id, head: '<span class="dim mono">⌥</span>' };
    if (k === 'typ' || k === 'risk' || k.startsWith('fld:')) return { id, c, name: k === 'risk' ? `${id}` : id, head: `<i class="ldot" style="background:${esc(meta.get(id) || 'var(--dim)')}"></i>` };
    return { id, c, name: meta.get(id) || '(proyecto)', head: `<span class="pjd" style="background:${esc(colorOf(id) || 'var(--dim)')}"></span>` };
  };
  const order = k === 'prio' ? ['1', '2', '3', '4', '0'] : null;
  ids.sort((a, b) => order ? order.indexOf(a) - order.indexOf(b)
    : (a === '@me' ? -1 : b === '@me' ? 1 : 0) || (a === 'none') - (b === 'none') || (n.get(b) || 0) - (n.get(a) || 0));
  if (k === 'ms' && pr) { const pos = new Map(msSorted(pr).map((m, x) => [m.id, x])); ids.sort((a, b) => (pos.get(a) ?? 1e9) - (pos.get(b) ?? 1e9)); }
  return ids.map(opt);
}

// Flecha que gira 90° al abrir (grupos de la lista y sub-tareas): se alinea con el texto, a diferencia de › y ⌄
const arrow = open => `<span class="arw${open ? ' open' : ''}"><svg viewBox="0 0 16 16" width="10" height="10"><path d="M6 3.5l4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
const chev = '<svg class="chev" viewBox="0 0 16 16" width="10" height="10"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
// Botón de filtro con su menú: «Prioridad» si no hay nada elegido, «Prioridad: Alta» o «Prioridad: 3» si hay
function fButton(k, label, opts, sel, isOn) {
  const on = opts.filter(isOn);
  const val = on.length === 1 ? on[0].short || on[0].name : k === 'state' ? `${on.length} de ${opts.length}` : `${on.length}`;
  const active = sel.length > 0;
  return `<span class="fwrap"><span class="fbtn${active ? ' on' : ''}${ui.pop === 'f:' + k ? ' open' : ''}" data-pop="f:${esc(k)}" title="Filtrar por ${esc(label.toLowerCase())}">
      <span class="fl">${esc(label)}</span>${active ? `<span class="fv">${esc(val)}</span><span class="fx" data-fclear="${esc(k)}" title="Quitar este filtro">✕</span>` : chev}</span>
    ${ui.pop === 'f:' + k ? `<div class="pop fpop"><div class="fphead">${esc(label)}${active ? `<span class="lnk" data-fclear="${esc(k)}">limpiar</span>` : ''}</div>
      ${opts.map(o => `<div class="fopt${isOn(o) ? ' on' : ''}${o.c ? '' : ' zero'}" data-fopt="${esc(k)}" data-v="${esc(o.id)}"${o.tip ? ` title="${esc(o.tip)}"` : ''}><span class="ck">${isOn(o) ? '✓' : ''}</span>${o.head}<span class="name">${esc(o.name)}</span><span class="n">${o.c}</span></div>`).join('') || '<div class="dim pad">Sin opciones</div>'}</div>` : ''}</span>`;
}

// Redibujar sin saltos: se conserva el scroll del tablero, de cada columna y de la lista, y con animate=true
// las tarjetas que cambian de lugar se deslizan a su nueva posición (FLIP) y las nuevas aparecen con un fundido
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function render(animate) {
  if (switching) return;  // cambiando de proyecto: queda el esqueleto hasta que llegan sus datos
  if (!data) return;
  if (ui.openId && lastDetail && lastDetail.id === ui.openId) detailHtml = renderDetail(lastDetail);
  const keepScroll = [['.board', 'scrollLeft'], ['.list', 'scrollTop'], ['.ppl', 'scrollTop'], ['.detail .dbody', 'scrollTop']].map(([q, k]) => [q, k, app.querySelector(q)?.[k] || 0]);
  const colScroll = new Map([...app.querySelectorAll('.col[data-col] .cards')].map(el => [el.parentElement.dataset.col, el.scrollTop]));
  const before = new Map();
  if (animate && !calm()) app.querySelectorAll('.card[data-id], .lrow[data-open]').forEach(el => before.set(el.dataset.id || el.dataset.open, el.getBoundingClientRect()));
  paint();
  for (const [q, k, v] of keepScroll) { const el = app.querySelector(q); if (el) el[k] = v; }
  app.querySelectorAll('.col[data-col] .cards').forEach(el => { const v = colScroll.get(el.parentElement.dataset.col); if (v) el.scrollTop = v; });
  if (!before.size) return;
  app.querySelectorAll('.card[data-id], .lrow[data-open]').forEach(el => {
    const b = before.get(el.dataset.id || el.dataset.open), a = el.getBoundingClientRect();
    if (!b) { el.animate([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' }); return; }
    const dx = b.left - a.left, dy = b.top - a.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    const far = Math.abs(dx) > 40;   // la tarjeta que cambia de columna se levanta un poco mientras viaja
    el.animate([{ transform: `translate(${dx}px, ${dy}px)${far ? ' scale(1.02)' : ''}`, boxShadow: far ? '0 8px 20px rgba(0,0,0,.35)' : 'none', zIndex: far ? 5 : 'auto' },
      { transform: 'none', boxShadow: 'none', zIndex: far ? 5 : 'auto' }], { duration: far ? 260 : 200, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  });
}

// ── Buscador de proyectos (Linear) o de espacios y listas (ClickUp) ────────────────────────────────────
// Reemplaza al <select>: con muchos espacios hace falta buscar. Sin texto muestra «Mis …», los recientes y los
// espacios (cada uno se abre completo o se despliega ▸ para ver sus listas); con texto, lo que coincide.
const norm = x => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const PICK_MAX = 250;
function curProject() {
  if (data.current === 'mine') return { id: 'mine', name: P.mine };
  return data.projects.find(p => p.id === data.current) || ui.recent.find(r => r.id === data.current) || { id: data.current, name: '…' };
}
function pickItems() {
  const words = norm(ui.pq).split(/\s+/).filter(Boolean);
  const items = [];
  const opt = (p, extra) => items.push({ p, ...extra });
  if (!words.length) {
    opt({ id: 'mine', name: P.mine });
    const rec = ui.recent.filter(r => r.id !== 'mine').slice(0, 6).map(r => data.projects.find(p => p.id === r.id) || r);
    if (rec.length) { items.push({ head: 'Recientes' }); rec.forEach(p => opt(p, { rec: true, sub: p.kind === 'space' ? 'espacio completo' : p.kind === 'folder' ? `carpeta · ${p.group}` : p.group })); }
    if (P.projects) {   // Linear: todos los proyectos
      if (P.name === 'GitHub') {  // agrupados por dueño (tu cuenta y cada organización)
        let g = null;
        for (const p of data.projects) { if (p.group !== g) { items.push({ head: p.group }); g = p.group; } opt(p); }
      } else { items.push({ head: 'Proyectos' }); data.projects.forEach(p => opt(p)); }
    } else {            // ClickUp: los espacios, y las listas de los desplegados
      items.push({ head: 'Espacios' });
      // Árbol: espacio ▸ carpetas ▸ listas (las listas sueltas del espacio van después de sus carpetas)
      const kids = new Map();
      const add = (k, p) => { if (!kids.has(k)) kids.set(k, []); kids.get(k).push(p); };
      for (const p of data.projects) {
        if (p.kind === 'folder') add(p.space, p);
        else if (p.kind === 'list') add(p.folder || p.space, p);
      }
      for (const p of data.projects) if (p.kind === 'space') {
        opt(p, { space: true });
        if (!ui.pexp.has(p.id)) continue;
        const ch = kids.get(p.id) || [];
        for (const c of ch.filter(c => c.kind === 'folder').concat(ch.filter(c => c.kind === 'list'))) {
          opt(c, { depth: 1, short: true });
          if (c.kind === 'folder' && ui.pexp.has(c.id)) (kids.get(c.id) || []).forEach(l => opt(l, { depth: 2, short: true }));
        }
      }
    }
    return items;
  }
  const hit = p => words.every(w => norm(`${p.name} ${p.group || ''} ${p.path || ''}`).includes(w));
  let last = null;
  for (const p of data.projects) {
    if (!hit(p)) continue;
    if (!P.projects && p.group !== last) { items.push({ head: p.group }); last = p.group; }
    opt(p, { space: p.kind === 'space', depth: p.kind === 'space' ? 0 : 1 });
  }
  return items;
}
function picker() {
  const cur = curProject();
  const btn = `<span class="pick fbtn${ui.pop === 'pick' ? ' open' : ''}" data-pop="pick" title="Elegir ${P.projects ? 'proyecto' : 'espacio o lista'} (buscar)">
    <span class="pname">${esc(cur.name)}</span>${cur.kind === 'space' ? '<span class="ptag" title="Se ven las tareas de todo el espacio">espacio</span>' : cur.kind === 'folder' ? '<span class="ptag" title="Se ven las tareas de todas las listas de la carpeta">carpeta</span>' : ''}${chev}</span>`;
  if (ui.pop !== 'pick') return `<span class="fwrap">${btn}</span>`;
  const items = pickItems();
  let n = 0, html = '';
  for (const it of items) {
    if (!it.p) { html += `<div class="phead">${esc(it.head)}</div>`; continue; }
    if (n >= PICK_MAX) continue;
    const p = it.p, sel = p.id === data.current, on = n === ui.pi, sp = p.kind === 'space', fd = p.kind === 'folder';
    const open = ui.pexp.has(p.id), canExp = !it.rec && !ui.pq && (sp || fd);
    const what = sp ? 'sus carpetas y listas' : 'sus listas';
    const caret = canExp ? `<span class="pexp btn${open ? ' open' : ''}" data-pexp="${esc(p.id)}" title="${open ? 'Ocultar' : 'Ver'} ${what}"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`
      : !P.projects && (it.depth || 0) < 2 && !it.rec ? '<span class="pexp"></span>' : '';
    const count = (k, x) => `${x} ${k}${x === 1 ? '' : 's'}`;
    const right = it.rec ? it.sub || '' : sp ? (p.loaded ? count('lista', p.n) : 'listas sin cargar') : fd ? `carpeta · ${count('lista', p.n)}` : ui.pq ? p.path || '' : '';
    const label = it.short && p.short ? p.short : p.name;
    html += `<div class="popt${sel ? ' sel' : ''}${on ? ' on' : ''} d${it.depth || 0}" data-pick="${esc(p.id)}" data-i="${n}" title="Abrir ${sp ? 'el espacio completo' : fd ? 'la carpeta completa' : 'esta lista'}">${caret}
      ${fd ? '<span class="pico" title="Carpeta">▤</span>' : ''}<span class="name">${sp ? `<b>${esc(label)}</b>` : esc(label)}</span><span class="pr"${canExp ? ` data-pexp="${esc(p.id)}" title="${open ? 'Ocultar' : 'Ver'} ${what}"` : ''}>${esc(right)}</span></div>`;
    if (sp && canExp && open && !p.loaded) html += `<div class="pnote d1"><span class="spin"></span>cargando carpetas y listas…</div>`;
    n++;
  }
  const total = items.filter(x => x.p).length;
  if (total > PICK_MAX) html += `<div class="pnote">y ${total - PICK_MAX} más: sigue escribiendo para acotar</div>`;
  if (!total) html += `<div class="pnote">Nada coincide con «${esc(ui.pq)}».</div>`;
  const pend = data.pending ? `<div class="pfoot"><span class="spin"></span>Cargando las listas de ${esc(data.pending)} espacio${data.pending === 1 ? '' : 's'}… la búsqueda se completa sola.</div>` : '';
  return `<span class="fwrap">${btn}<div class="pop ppop"><div class="psearch"><input type="search" id="pq" placeholder="Buscar ${P.projects ? 'proyecto' : 'espacio, carpeta o lista'}…" value="${esc(ui.pq)}" autocomplete="off"></div>
    <div class="ppl">${html}</div>${pend}</div></span>`;
}
// Copia el nombre del proyecto, lista o carpeta abierto («Mis tareas» no es un nombre que sirva afuera)
function copyName() {
  const cur = curProject();
  return data.current === 'mine' || !cur.name || cur.name === '…' ? '' : `<button class="icon cpname" data-copy="${esc(cur.name)}" data-ok="Nombre copiado" title="Copiar el nombre: ${esc(cur.name)}" aria-label="Copiar el nombre">${IC_COPY}</button>`;
}
function pickSelect(id) {
  const p = id === 'mine' ? { id: 'mine', name: P.mine } : data.projects.find(x => x.id === id) || ui.recent.find(r => r.id === id);
  if (!p) return;
  ui.pop = null; ui.pq = ''; ui.f.ms = [];
  ui.recent = [{ id: p.id, name: p.name, group: p.group || '', kind: p.kind || '' }, ...ui.recent.filter(r => r.id !== p.id)].slice(0, 8);
  save();
  const changed = id !== data.current;
  vscode.postMessage({ type: 'select', which: id }); vscode.postMessage({ type: 'state', which: id });
  if (changed) switchTo(id, p.name); else render();
  data.current = id;
}

// Pull requests abiertos (solo GitHub): de los repos del Project elegido, o los que te involucran en «Mis issues».
// Se piden al entrar a la vista y cada vez que se actualiza el tablero; agrupados por cómo va su revisión.
let prs = null, prsAsked = 0;
const prsHere = () => prs && data && prs.which === data.current && !prs.error;
function askPRs() { prsAsked = Date.now(); vscode.postMessage({ type: 'prs' }); }
const PR_GROUPS = [
  ['changes', 'Cambios pedidos', 'var(--bad)'], ['pending', 'Esperando revisión', 'var(--warn)'], ['none', 'Sin revisión pedida', 'var(--dim)'],
  ['approved', 'Aprobados', 'var(--ok)'], ['draft', 'Borradores', 'var(--dim)'],
];
const PR_CLOSED = [['merged', 'Fusionados', '#a371f7'], ['closed', 'Cerrados sin fusionar', 'var(--bad)']];
const prOpen = x => x.state === 'open' || !x.state;
const prGroup = x => prOpen(x) ? x.review : x.state;
const prPass = (x, skip) => (skip === 'repo' || !ui.f.repo.length || ui.f.repo.includes(x.repo || 'none'))
  && (skip === 'prby' || !ui.f.prby.length || ui.f.prby.includes(x.author || 'none'));
function prsShown() {
  const q = ui.q.trim().toLowerCase();
  return (prsHere() ? prs.prs : []).filter(x => prOpen(x) === (ui.prState === 'open') && prPass(x) && (!q || `${x.repoName}#${x.number} ${x.title} ${x.author} ${x.head} ${x.labels.map(l => l.name).join(' ')}`.toLowerCase().includes(q)));
}
function prFilters() {
  if (!prsHere()) return '';
  const opts = (k, val, name, tip, head) => {
    const n = new Map();
    for (const x of prs.prs) if (prOpen(x) === (ui.prState === 'open') && prPass(x, k)) n.set(val(x), (n.get(val(x)) || 0) + 1);
    for (const v of ui.f[k]) if (!n.has(v)) n.set(v, 0);
    return [...n.keys()].sort((a, b) => n.get(b) - n.get(a) || a.localeCompare(b)).map(id => ({ id, c: n.get(id), name: name(id), tip: tip ? id : '', head: head(id) }));
  };
  const nRepos = new Set(prs.prs.map(x => x.repo)).size;
  const nf = ui.f.repo.length + ui.f.prby.length;
  const cnt = open => prs.prs.filter(x => prOpen(x) === open && prPass(x)).length;
  const seg = `<span class="seg prst"><span class="${ui.prState === 'open' ? 'on' : ''}" data-prst="open" title="Pull requests abiertos">Abiertos <b>${cnt(true)}</b></span><span class="${ui.prState === 'closed' ? 'on' : ''}" data-prst="closed" title="Fusionados o cerrados sin fusionar (los más recientes)">Cerrados <b>${cnt(false)}</b></span></span>`;
  return seg + (nRepos > 1 || ui.f.repo.length ? fButton('repo', 'Repositorio', opts('repo', x => x.repo || 'none', repoName, true, () => '<span class="dim mono">⌥</span>'), ui.f.repo, o => ui.f.repo.includes(o.id)) : '')
    + fButton('prby', 'Autor', opts('prby', x => x.author || 'none', a => a === data.me.id ? `${a} (yo)` : a, false, a => `<span class="who sm">${esc(initials(a))}</span>`), ui.f.prby, o => ui.f.prby.includes(o.id))
    + (nf ? `<span class="lnk fclear" data-fclear="repo" title="Quitar los filtros de pull requests" data-also="prby">Limpiar (${nf})</span>` : '');
}
const CHECKS = { ok: ['✓', 'var(--ok)', 'Checks en verde'], fail: ['✕', 'var(--bad)', 'Algún check falló'], run: ['●', 'var(--warn)', 'Checks corriendo'] };
function prRow(x) {
  const num = v => Number(v) || 0;  // números siempre como número: nada de texto colado
  const ck = CHECKS[x.checks];
  // Mismas columnas que la lista de issues: checks · identificador · título · chips · rama · fecha · autor
  const one = !prsHere() || new Set(prs.prs.map(y => y.repo)).size < 2;
  const id = `${one ? '' : repoName(x.repo)}#${num(x.number)}`;
  const iss = i => { const m = /^(.*)#(\d+)$/.exec(i.id) || []; return (m[1] && m[1] !== x.repoName ? repoName('o/' + m[1]) : '') + '#' + (m[2] || ''); };
  const who = x.reviewers.length ? x.reviewers.map(r => x.approvedBy.includes(r) ? `${r} ✓` : r).join(', ') : '';
  const when = prOpen(x) ? x.updatedAt : x.closedAt || x.updatedAt;
  const whenTip = prOpen(x) ? 'Última actualización' : x.state === 'merged' ? 'Fusionado' : 'Cerrado';
  return `<div class="lrow prrow${ui.openId === x.id ? ' sel' : ''}" data-open="${esc(x.id)}" title="Clic para ver el detalle: descripción, commits e issues que cierra">
    <span class="ck" style="color:${ck ? ck[1] : 'var(--dim)'}" title="${ck ? ck[2] : 'Sin checks'}">${ck ? ck[0] : '–'}</span>
    <span class="dim mono" title="${esc(x.repo)}#${num(x.number)}">${esc(id)}</span>
    <span class="name"><span class="ttl">${esc(x.title)}</span></span>
    <span class="labs">${x.conflict ? tchip('conflicto', 'var(--bad)', 'Tiene conflictos con la rama base') : ''}${x.issues.slice(0, 2).map(i => `<span class="lab lnkc" data-url="${esc(i.url)}" title="Cierra ${esc(i.id)}: ${esc(i.title)} · clic para abrirlo"><span class="ln">↳ ${esc(iss(i))}</span></span>`).join('')}${x.labels.slice(0, 2).map(labChip).join('')}${who ? tchip(who, '', `Revisores: ${who}`) : ''}<span class="lab diff" title="${num(x.files)} archivos cambiados"><span class="ln"><span style="color:var(--ok)">+${num(x.add)}</span> <span style="color:var(--bad)">−${num(x.del)}</span></span></span></span>
    <span class="dim proj1 mono" title="Rama ${esc(x.head)} → ${esc(x.base)}">${esc(x.head)}</span>
    <span class="due" title="${whenTip} ${esc(ago(when))}: ${esc(new Date(when).toLocaleString('es-CL'))}">${esc(ago(when).replace('hace ', ''))}</span>
    ${avatar({ name: x.author }, `Autor: ${x.author}`)}</div>`;
}

function prsView() {
  if (!prs || prs.which !== data.current) return `<p class="dim pad">Leyendo los pull requests…</p>`;
  if (prs.error) return `<p class="pad" style="color:var(--bad)">No pude leer los pull requests: ${esc(prs.error)}</p>`;
  if (prs.repos && !prs.repos.length) return `<p class="dim pad">Este Project no tiene issues de ningún repositorio todavía.</p>`;
  const list = prsShown();
  const open = ui.prState === 'open', some = prs.prs.some(x => prOpen(x) === open);
  if (!list.length) return `<p class="dim pad">${some ? 'Ningún pull request pasa los filtros.' : open ? 'No hay pull requests abiertos.' : 'No hay pull requests cerrados.'}</p>`;
  const scope = prs.repos ? `de ${prs.repos.length} ${prs.repos.length === 1 ? 'repositorio' : 'repositorios'}` : 'en los que participas';
  const loaded = prs.prs.filter(x => !prOpen(x)).length, tot = prs.total ? Number(prs.total.closed) || 0 : 0;
  const note = open ? `Abiertos ${scope}, del más reciente al más antiguo.`
    : `Cerrados ${scope}, del más reciente al más antiguo${tot > loaded ? ` · se muestran los ${loaded} más recientes de ${tot}` : ''}.`;
  if (!open) list.sort((a, b) => String(b.closedAt || '').localeCompare(String(a.closedAt || '')));
  return `<p class="dim prnote">${note}</p>` + (open ? PR_GROUPS : PR_CLOSED).map(([k, name, color]) => {
    const g = list.filter(x => prGroup(x) === k);
    if (!g.length) return '';
    const folded = ui.lfold['pr:' + k] ?? false;
    return `<div class="lgroup"><div class="lhead" data-lfold="pr:${k}" data-folded="${folded ? 1 : 0}">${arrow(!folded)}<span class="dot" style="background:${color};border-radius:50%"></span> <b>${name}</b> <span class="n">${g.length}</span></div>
      ${folded ? '' : g.map(prRow).join('')}</div>`;
  }).join('');
}

function paint() {
  const q = ui.q.trim().toLowerCase();
  const recent = Date.now() - 14 * 86400000;
  const textOk = i => !q || `${i.identifier} ${i.title} ${(i.labels?.nodes || []).map(l => l.name).join(' ')}`.toLowerCase().includes(q);
  const fldKeys = syncFieldFilters(data.columns.flatMap(c => c.issues)).map(n => 'fld:' + n);
  const keep = i => textOk(i) && Object.keys(FILTERS).every(k => passF(i, k));
  const pr = data.projects.find(p => p.id === data.current);
  let total = 0;
  // Universo: lo que se ve sin filtros (los terminados de más de 2 semanas y los cancelados, solo con la opción)
  indexKids();
  const universe = data.columns.filter(c => c.type !== 'canceled' || ui.showDone).map(c => ({ c,
    base: c.issues.filter(i => textOk(i) && (c.type !== 'completed' || ui.showDone || !i.completedAt || Date.parse(i.completedAt) > recent)) }));
  const visible = universe.map(({ c, base }) => ({ c, base, list: sorted(base.filter(keep), c.name) }));
  // Sub-tareas dentro de su principal: no van como tarjeta ni fila propia si su principal está a la vista
  if (nestOn()) {
    const shownIds = new Set(visible.filter(({ c }) => !ui.hidden.has(c.name)).flatMap(v => v.list.map(i => i.id)));
    for (const v of visible) { const before = v.list.length; v.list = v.list.filter(i => !(pid(i) && shownIds.has(pid(i)))); v.nested = before - v.list.length; }
  }
  const baseAll = universe.flatMap(({ base }) => base).filter(i => !ui.hidden.has(i.state.name));
  const shown = visible.filter(({ c }) => !ui.hidden.has(c.name));
  // Avance de lo que se ve: todas las cargadas que pasan la búsqueda y los filtros (también las terminadas antiguas,
  // que el tablero oculta), sin las canceladas. Por cantidad; si todas tienen estimación, también por estimación.
  const prog = progressOf(data.columns.filter(c => c.type !== 'canceled').flatMap(c => c.issues).filter(keep));
  for (const { list } of shown) total += list.length;
  // Agrupación: por estado siempre; por milestone si hay milestones; por proyecto en «Mis issues»
  const all = shown.flatMap(({ list }) => list);
  const canMs = pr ? msSorted(pr).length > 0 : baseAll.some(i => i.projectMilestone);
  multiPj = !pr || pr.kind === 'space' || pr.kind === 'folder';
  const canPj = multiPj;
  gb = ui.groupBy === 'milestone' && canMs ? 'milestone' : ui.groupBy === 'project' && canPj ? 'project' : 'state';
  const groups = gb === 'state' ? shown.map(({ c, list }) => ({ key: c.name, name: c.name, head: dot(c), color: c.color, list, nested: (visible.find(v => v.c === c) || {}).nested || 0, done: c.type === 'completed' || c.type === 'canceled' }))
    : gb === 'milestone' ? msGroups(pr, all) : pjGroups(all);
  groupKeys = groups.map(g => g.key);
  const cols = groups.map(g => {
    const folded = ui.fold[g.key] ?? (ui.autoFold && g.list.length === 0);
    if (folded) return `<div class="col folded" data-col="${esc(g.key)}"${g.color ? ` style="--sc:${esc(g.color)}"` : ''} title="${esc(g.name)} · ${g.list.length} · clic para desplegar${gb === 'state' ? ' (puedes soltar tarjetas aquí)' : ''}">
      <div class="colh" data-fold="${esc(g.key)}">${g.head}<span class="n">${g.list.length}</span><span class="vname">${esc(g.name)}</span></div></div>`;
    const list = gb === 'state' ? g.list : sorted(g.list, g.key);
    const lim = ui.showAll[g.key] ? list.length : 40;
    return `<div class="col${g.done ? ' done' : ''}" data-col="${esc(g.key)}"${g.color ? ` style="--sc:${esc(g.color)}"` : ''}>
      <div class="colh" data-fold="${esc(g.key)}" title="${esc(g.name)} · clic para plegar">${g.head}<span class="cname">${esc(g.name)}</span> <span class="n" title="${g.list.length} ${g.list.length === 1 ? P.one : P.many} en esta columna">${g.list.length}</span><span class="sortw"><span class="sortbtn${sortKey(g.key) !== 'prio' ? ' on' : ''}" data-sortbtn="${esc(g.key)}" title="Orden: ${esc(SORTS[sortKey(g.key)][0])}">⇅</span>${ui.sortOpen === g.key ? sortMenu(g.key) : ''}</span><span class="fold" title="Plegar">⇤</span></div>
      ${g.m ? `<div class="colm">${bar(mfrac(g.m), 70)}${g.m.targetDate ? ` <span class="dim">· ${esc(fdate(g.m.targetDate + 'T12:00:00'))}</span>` : ''}</div>` : ''}
      <div class="cards">${list.slice(0, lim).map(card).join('') || '<div class="empty">—</div>'}
      ${list.length > lim ? `<div class="more" data-more="${esc(g.key)}">ver ${list.length - lim} más</div>` : ''}</div></div>`;
  }).join('');
  const lgroups = groups.map(g => {
    const folded = ui.lfold[g.key] ?? (g.list.length === 0);
    return `<div class="lgroup"><div class="lhead" data-lfold="${esc(g.key)}" data-folded="${folded ? 1 : 0}" title="Clic para ${folded ? 'desplegar' : 'plegar'} este grupo">${arrow(!folded)}${g.head} <b>${esc(g.name)}</b> <span class="n" title="${g.list.length} ${g.list.length === 1 ? P.one : P.many}">${g.list.length}</span>${g.nested ? `<span class="nsub" title="Sub-tareas de este estado que se muestran bajo su tarea principal">· +${g.nested} dentro de su principal</span>` : ''}
      ${g.m ? `<span class="r">${bar(mfrac(g.m), 80)}${g.m.targetDate ? ` <span class="dim">· ${esc(fdate(g.m.targetDate + 'T12:00:00'))}</span>` : ''}</span>` : ''}</div>
      ${folded ? '' : (gb === 'state' ? g.list : sorted(g.list, g.key)).map(i => listRow(i)).join('')}</div>`;
  }).join('');
  // Barra de filtros
  const stOpts = visible.map(({ c, list }) => ({ id: c.name, name: c.name, head: dot(c), c: list.length }));
  const stBtn = fButton('state', 'Estado', stOpts, [...ui.hidden], o => !ui.hidden.has(o.id));
  const has = (k, test) => baseAll.some(test) || (ui.f[k] || []).length;
  const nRepos = new Set(baseAll.map(i => i.repo).filter(Boolean)).size;
  setRepoPre([...baseAll.map(i => i.repo), ...(prsHere() ? prs.prs.map(x => x.repo) : [])]);
  const fbtns = [stBtn, ...['repo', 'who', 'prio', 'typ', 'risk', 'lab', 'ms', 'pj', ...fldKeys].filter(k => (k !== 'repo' || P.name === 'GitHub' && (nRepos > 1 || ui.f.repo.length)) && (k !== 'ms' || canMs || ui.f.ms.length) && (k !== 'pj' || canPj)
      && (k !== 'typ' || has(k, i => i.type)) && (k !== 'risk' || has(k, i => i.risk)) && (k !== 'lab' || P.name !== 'GitHub' || has(k, i => i.labels?.nodes?.length)))
    .map(k => { const o = fOptions(k, baseAll, pr); return fButton(k, FILTERS[k].label, o, ui.f[k], x => ui.f[k].includes(x.id)); })].join('');
  const GBN = { state: 'estado', milestone: 'milestone', project: P.pj.toLowerCase() };
  const vopt = (attr, on, label, hint = '') => `<div class="fopt vopt${on ? ' on' : ''}" ${attr}><span class="ck">${on ? '✓' : ''}</span><span class="name">${label}${hint ? `<span class="hint">${hint}</span>` : ''}</span></div>`;
  const viewMenu = `<span class="fwrap"><span class="fbtn view${ui.pop === 'view' ? ' open' : ''}" data-pop="view" title="Agrupar y opciones de la vista">
      <svg viewBox="0 0 16 16" width="13" height="13"><path d="M2 4h12M4 8h8M6 12h4" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>
      <span class="fl">Vista</span>${ui.mode !== 'projects' ? `<span class="fv">${GBN[gb]}</span>` : ''}${chev}</span>
    ${ui.pop === 'view' ? `<div class="pop fpop vpop">
      ${ui.mode !== 'projects' ? `<div class="fphead">Agrupar por</div>
        ${vopt('data-grp="state"', gb === 'state', 'Estado', ui.mode === 'board' ? 'arrastra para cambiar el estado' : '')}
        ${canMs ? vopt('data-grp="milestone"', gb === 'milestone', 'Milestone') : ''}
        ${canPj ? vopt('data-grp="project"', gb === 'project', P.pj) : ''}<div class="sep"></div>` : ''}
      <div class="fphead">Mostrar</div>
      ${vopt('data-tog="showDone"', ui.showDone, 'Terminados antiguos y cancelados', 'si no, solo terminados de las últimas 2 semanas')}
      ${ui.mode === 'board' ? vopt('data-tog="autoFold"', ui.autoFold, 'Plegar columnas vacías') : ''}
      ${ui.mode !== 'projects' ? `<div class="sep"></div><div class="fphead">Sub-tareas</div>
        ${vopt('data-subs="cards"', ui.subs === 'cards', 'Como tarjetas aparte', ui.mode === 'list' ? 'en la lista van bajo su principal, plegadas' : 'con «↳ tarea principal» arriba del título')}
        ${vopt('data-subs="fold"', ui.subs === 'fold', 'Dentro de la principal, plegadas', 'se ve «☑ 2/5»; clic ahí las despliega')}
        ${vopt('data-subs="open"', ui.subs === 'open', 'Dentro de la principal, desplegadas', 'clic en «☑ 2/5» las pliega')}` : ''}</div>` : ''}</span>`;
  const nf = nActive();
  const at = new Date(data.at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  app.innerHTML = `<div class="top"><h1>${P.name}</h1>${picker()}${copyName()}
    <span class="seg"><span class="${ui.mode === 'board' ? 'on' : ''}" data-mode="board" title="Vista tablero">▦ <span class="sl">Tablero</span></span><span class="${ui.mode === 'list' ? 'on' : ''}" data-mode="list" title="Vista lista">☰ <span class="sl">Lista</span></span>${P.name === 'GitHub' ? `<span class="${ui.mode === 'prs' ? 'on' : ''}" data-mode="prs" title="Pull requests abiertos de los repos de este tablero">⇄ <span class="sl lg">Pull requests</span><span class="ss">PR</span></span>` : ''}${P.overview ? `<span class="${ui.mode === 'projects' ? 'on' : ''}" data-mode="projects" title="Proyectos y sus milestones">◆ <span class="sl">Proyectos</span></span>` : ''}</span>
    <span class="meta" title="${ui.mode === 'projects' ? '' : `${P.many[0].toUpperCase() + P.many.slice(1)} a la vista con los filtros puestos · `}cuenta conectada · última actualización">${ui.mode === 'projects' ? '' : ui.mode === 'prs' ? (prsHere() ? `<b>${prsShown().length}</b> PR ${ui.prState === 'open' ? 'abiertos' : 'cerrados'} · ` : '') : `<b>${total}</b> ${total === 1 ? P.one : P.many} · `}${esc(data.me.name)} · ${at}</span>
    <button id="ref" class="icon" title="Actualizar (también se actualiza solo mientras está a la vista)"><span>↻</span></button></div>
    ${ui.mode !== 'projects' && (pr || prog.total) ? `<div class="proj">${pr && pr.path ? `<span title="Dónde está en ClickUp">${esc(pr.path)}</span>` : ''}${pr && pr.lead ? `<span title="Líder del proyecto">líder: ${esc(pr.lead.name)}</span>` : ''}${pr && pr.teams ? `<span title="Equipos del proyecto">${(pr.teams.nodes || []).map(t => esc(t.key)).join(' · ')}</span>` : ''}
      ${progressHtml(prog, pr, nf)}
      ${pr && pr.targetDate ? `<span title="Fecha meta del proyecto">meta: ${esc(pr.targetDate)}</span>` : ''}
      ${pr ? `<span class="more push" data-url="${esc(pr.url)}" title="Abrir en ${P.name}, en el navegador">${openIn}</span>` : ''}</div>` : ''}
    <div class="fbar"><span class="sbox"><svg viewBox="0 0 16 16" width="13" height="13"><circle cx="7" cy="7" r="4.5" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><input type="search" id="q" placeholder="${ui.mode === 'prs' ? 'Buscar pull requests…' : ui.mode === 'projects' ? 'Buscar proyectos…' : `Buscar ${P.many}…`}" value="${esc(ui.q)}"></span>
      ${ui.mode === 'projects' ? '' : ui.mode === 'prs' ? `<span class="fsep"></span><span class="fgroup">${prFilters()}</span>` : `<span class="fsep"></span><span class="fgroup">${fbtns}${nf ? `<span class="lnk fclear" id="fclearall" title="Quitar todos los filtros">Limpiar (${nf})</span>` : ''}</span>`}
      ${ui.mode === 'prs' ? '' : `<span class="fright">${viewMenu}</span>`}</div>
    <div class="main">${ui.mode === 'prs' ? `<div class="list">${prsView()}</div>` : ui.mode === 'projects' ? `<div class="list">${projectsView(q)}</div>` : ui.mode === 'list' ? `<div class="list">${lgroups || `<p class="dim pad">No hay ${P.many}.</p>`}</div>`
      : `<div class="board">${cols || `<p class="dim pad">No hay ${P.many}.</p>`}</div>`}
    ${ui.openId ? `<aside class="detail" style="flex-basis:${ui.dw}px"><div class="grip" title="Arrastra para cambiar el ancho · doble clic vuelve al ancho normal"></div>${detailHtml}</aside>` : ''}</div>`;
  const pq = document.getElementById('pq');
  if (pq) { pq.focus(); pq.setSelectionRange(pq.value.length, pq.value.length); }
  const qi = document.getElementById('q');
  if (!pq && document.activeElement === document.body && ui.focusQ) { qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); }
}

// Avance: terminadas / total (sin canceladas). En curso aparte, para la barra de dos tramos.
function progressOf(list) {
  const n = { total: list.length, done: 0, doing: 0, pts: 0, ptsDone: 0, withEst: 0 };
  for (const i of list) {
    const t = i.state.type, e = P.name === 'Linear' ? parseFloat(i.estimate) : NaN;  // en ClickUp la estimación mezcla puntos y horas
    if (t === 'completed') n.done++; else if (t === 'started') n.doing++;
    if (Number.isFinite(e) && e > 0) { n.withEst++; n.pts += e; if (t === 'completed') n.ptsDone += e; }
  }
  return n;
}
function progressHtml(n, pr, nf) {
  if (!n.total) return '';
  const pc = x => Math.round(x / n.total * 100), done = pc(n.done), doing = pc(n.doing);
  const fem = P.name === 'ClickUp' ? 'a' : 'o';
  const tip = [`${esc(n.done)} de ${esc(n.total)} ${P.many} terminad${fem}s (${done}%)`, `${esc(n.doing)} en curso`, `${n.total - n.done - n.doing} por hacer`,
    n.withEst === n.total && n.pts ? `Por estimación: ${Math.round(n.ptsDone / n.pts * 100)}%` : '',
    nf ? 'Cuenta solo lo que pasa los filtros puestos' : '',
    P.name === 'ClickUp' && !pr ? 'En «mis tareas» las cerradas cuentan solo las de los últimos 30 días' : '',
    P.name === 'Linear' && pr && pr.progress != null && !nf ? `Linear calcula ${Math.round(pr.progress * 100)}% para el proyecto (pondera por estimación)` : '',
    `L${fem}s cancelad${fem}s no cuentan`].filter(Boolean).join(' · ');
  return `<span class="avance" title="${esc(tip)}"><span class="pbar"><span class="pdone" style="width:${done}%"></span><span class="pdoing" style="width:${doing}%"></span></span> <b>${done}%</b> <span class="dim">${esc(n.done)}/${esc(n.total)}</span></span>`;
}

function setup(msg) {
  const ok = msg.code === 'badkey';
  if (P.name === 'GitHub') {
    app.innerHTML = `<div class="box"><h2>Conectar GitHub</h2>
    ${ok ? '<p class="err">GitHub rechazó el token guardado. Genera uno nuevo y vuelve a conectarte.</p>' : ''}
    <p>El tablero usa un <b>token personal</b> de GitHub. Se guarda en el almacén seguro de VS Code, no en un archivo, y solo se envía a api.github.com.</p>
    <ol><li>En GitHub: <b>Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token</b>.</li>
    <li>Marca <code>repo</code>, <code>read:org</code> y <code>project</code>. Si tu organización usa SSO, después pulsa <b>Configure SSO → Authorize</b>.</li>
    <li>Cópialo (empieza con <code>ghp_</code>) y pégalo aquí:</li></ol>
    <button class="primary" id="key">Pegar el token…</button></div>`;
    return;
  }
  if (P.name === 'ClickUp') {
    app.innerHTML = `<div class="box"><h2>Conectar ClickUp</h2>
    ${ok ? '<p class="err">ClickUp rechazó el token guardado. Genera uno nuevo y vuelve a conectarte.</p>' : ''}
    <p>El tablero usa tu <b>token personal</b> de ClickUp. Se guarda en el almacén seguro de VS Code, no en un archivo, y solo se envía a api.clickup.com.</p>
    <ol><li>En ClickUp: <b>tu avatar → Settings → Apps → API Token → Generate</b>.</li>
    <li>Cópialo (empieza con <code>pk_</code>).</li><li>Pégalo aquí:</li></ol>
    <button class="primary" id="key">Pegar el token…</button></div>`;
    return;
  }
  app.innerHTML = `<div class="box"><h2>Conectar Linear</h2>
    ${ok ? '<p class="err">Linear rechazó la API key guardada. Crea una nueva y vuelve a conectarte.</p>' : ''}
    <p>El tablero usa una <b>API key personal</b> de Linear. Se guarda en el almacén seguro de VS Code, no en un archivo.</p>
    <ol><li>En Linear: <b>Settings → Security &amp; access → Personal API keys → New API key</b>.</li>
    <li>Cópiala (empieza con <code>lin_api_</code>).</li><li>Pégala aquí:</li></ol>
    <button class="primary" id="key">Pegar la API key…</button></div>`;
}

// Cambiar el estado: la tarjeta se mueve al tiro (optimista) y queda así hasta que Linear confirme o falle.
// Si llega una actualización vieja del tablero mientras tanto, se vuelve a aplicar el movimiento.
const localMoves = new Map();  // id → nombre de la columna destino
function moveLocal(id, column) {
  if (!data) return;
  const to = data.columns.find(x => x.name === column);
  if (!to) return;
  for (const c of data.columns) {
    const i = c.issues.findIndex(x => x.id === id);
    if (i < 0) continue;
    if (c === to) return;
    const [it] = c.issues.splice(i, 1);
    it.state = { ...it.state, name: to.name, type: to.type, color: to.color };
    to.issues.unshift(it);
    return;
  }
}
function requestMove(id, column) {
  localMoves.set(id, column);
  moveLocal(id, column);
  if (lastDetail && lastDetail.id === id) {
    const to = data && data.columns.find(x => x.name === column);
    lastDetail.state = { ...lastDetail.state, name: column, ...(to ? { type: to.type, color: to.color } : {}) };
    detailHtml = renderDetail(lastDetail);
  }
  render(true);
  note(`Moviendo a «${column}»…`);
  vscode.postMessage({ type: 'move', id, column });
}
// ── Copiar y descargar imágenes y adjuntos de una tarea ─────────────────────────────────────────────────────
const IC_LINK = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M6.5 9.5l3-3"/><path d="M7 4.5l1.2-1.2a2.6 2.6 0 0 1 3.7 3.7L10.7 8.2"/><path d="M9 11.5l-1.2 1.2a2.6 2.6 0 0 1-3.7-3.7L5.3 7.8"/></svg>';
const IC_COPY = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="5" y="5" width="9" height="9" rx="1.5"/><path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5"/></svg>';
const IC_DOWN = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v8M4.5 6.5L8 10l3.5-3.5M3 13.5h10"/></svg>';
const fileName = (url, fallback = 'imagen') => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop()) || fallback; } catch (_) { return fallback; } };
const imgActs = (url, name, img = true) => `<span class="iacts">${img ? `<button data-icopy="${esc(url)}" title="Copiar la imagen">${IC_COPY}</button>` : ''}<button data-idown="${esc(url)}" data-iname="${esc(name || '')}" data-iimg="${img ? 1 : ''}" title="Descargar${img ? ' la imagen' : ''}">${IC_DOWN}</button></span>`;
function saveBlob(blob, name) {
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
const dataBlob = d => { const [h, b] = d.split(','), bin = atob(b), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: h.slice(5).split(';')[0] }); };
async function copyImage(url) {
  const d = imgCache[url]; if (!d) return toast('La imagen aún no carga', true);
  try {  // el portapapeles acepta PNG: otras se convierten
    let blob = dataBlob(d);
    if (blob.type !== 'image/png') {
      const im = new Image(); im.src = d; await im.decode();
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0);
      blob = await new Promise(r => c.toBlob(r, 'image/png'));
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('✓ Imagen copiada al portapapeles');
  } catch (e) { toast('No se pudo copiar la imagen: ' + (e.message || e), true); }
}
// Aviso flotante sobre todo (también sobre el visor de imágenes, que tapa la barra del tablero)
let toastT;
// ↻ pulsado a mano: el ícono gira hasta que llegan el tablero y la tarea abierta, y entonces se avisa cómo terminó
let ask = null;
function reload() {
  ask = { board: true, detail: !!ui.openId, err: '' };
  document.body.classList.add('asked');
  vscode.postMessage({ type: 'refresh' });
  if (ui.openId) vscode.postMessage({ type: 'detail', id: ui.openId });
}
function settle(part, err) {
  if (!ask) return;
  ask[part] = false; ask.err = ask.err || err || '';
  if (ask.board || ask.detail) return;
  const e = ask.err; ask = null; document.body.classList.remove('asked');
  if (data) toast(e || '✓ Actualizado', !!e);
}
function toast(text, err) {
  let el = document.getElementById('ktoast');
  if (!el) { el = document.createElement('div'); el.id = 'ktoast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = text; el.className = 'show' + (err ? ' err' : '');
  clearTimeout(toastT); toastT = setTimeout(() => { el.className = ''; }, err ? 4000 : 1800);
}
const downs = new Map(); let downN = 0;
function download(url, name, isImg) {
  if (isImg && imgCache[url]) {
    const b = dataBlob(imgCache[url]), ext = (b.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
    let n = name || (url.startsWith('mmd:') ? 'diagrama.svg' : fileName(url)); if (!/\.\w{2,5}$/.test(n)) n += '.' + ext;
    saveBlob(b, n); return toast('✓ Descargada: ' + n);
  }
  const id = 'd' + (++downN); downs.set(id, name || fileName(url, 'adjunto'));
  toast('Descargando…'); vscode.postMessage({ type: 'download', id, url, name: downs.get(id) });
}
function note(text, err) {
  const m = app.querySelector('.meta'); if (!m) return;
  m.innerHTML = err ? `<span class="err">${esc(text)}</span>` : `<span class="ok">${esc(text)}</span>`;
}

window.addEventListener('message', e => {
  const m = e.data;
  if (m.type === 'download') {
    const name = downs.get(m.id) || m.name || 'adjunto'; downs.delete(m.id);
    if (m.error) toast(`No se descargó: ${m.error}`, true);
    else { saveBlob(dataBlob(`data:${m.mime || 'application/octet-stream'};base64,${m.b64}`), name); toast('✓ Descargada: ' + name); }
  }
  if (m.type === 'image') {
    if (m.data) imgCache[m.url] = m.data; else imgCache[m.url] = '';
    if (lastDetail && ui.openId === lastDetail.id) {
      const b = document.querySelector('.detail .dbody'), sc = b ? b.scrollTop : 0;
      detailHtml = renderDetail(lastDetail); render();
      const b2 = document.querySelector('.detail .dbody'); if (b2) b2.scrollTop = sc;
    }
  }
  if (m.type === 'loading') {  // sin bloquear: el tablero sigue a la vista y usable; solo una barra fina y «Actualizando…»
    document.body.classList.add('loading');
    const mt = app.querySelector('.meta');
    if (mt && !mt.querySelector('.upd')) mt.insertAdjacentHTML('afterbegin', '<span class="upd"><span class="spin"></span>Actualizando…</span>');
    else if (!data && !app.querySelector('.skb')) skeleton();
  }
  // Llegaron más listas de ClickUp (carga en segundo plano): solo se redibuja si el buscador está abierto
  if (m.type === 'projects' && data) { data.projects = m.projects; data.pending = m.pending; if (ui.pop === 'pick') render(); }
  if (m.type === 'data') {
    document.body.classList.remove('loading'); data = m; switching = false;
    if (ui.mode === 'prs') askPRs();
    for (const [id, column] of localMoves) moveLocal(id, column);
    render(!!app.querySelector('.card, .lrow'));
    settle('board');
  }
  // Clic en una tarea de la vista lateral: el detalle se abre aquí apenas el tablero tenga sus datos
  if (m.type === 'openIssue' && typeof m.id === 'string') wantOpen = m.id;
  if (wantOpen && data && (m.type === 'openIssue' || m.type === 'data')) {
    const id = wantOpen; wantOpen = null;
    if (ui.mode !== 'board' && ui.mode !== 'list') ui.mode = 'list';
    openDetail(id);
    requestAnimationFrame(() => { const r = document.querySelector(`[data-open="${CSS.escape(id)}"]`); if (r) r.scrollIntoView({ block: 'nearest' }); });
  }
  if (m.type === 'moved') {
    localMoves.delete(m.id);
    if (m.error) { note(m.error, true); if (ui.openId === m.id) vscode.postMessage({ type: 'detail', id: m.id }); }
    else {
      moveLocal(m.id, m.state.name); render(true);
      note(`✓ ${m.identifier} → ${m.state.name}`);
      if (ui.openId === m.id) vscode.postMessage({ type: 'detail', id: m.id });
    }
  }
  if (m.type === 'prs') { prs = m; if (data && ui.mode === 'prs') render(); }
  if (m.type === 'detail') settle('detail', m.error);
  if (m.type === 'detail' && ui.openId && (m.issue ? (m.issue.id === ui.openId || m.issue.identifier === ui.openId) : m.id === ui.openId)) {
    if (m.error && lastDetail) return;  // falló al releer: se conserva lo que ya estaba a la vista
    if (m.issue) ui.openId = m.issue.id;  // si se abrió por identificador (MIN-168), queda con su id
    const ch = m.issue && m.issue.children && m.issue.children.nodes;
    if (ch) { if (ch.length) realKids.set(m.issue.id, { n: ch.length, d: ch.filter(isDone).length }); else realKids.delete(m.issue.id); }
    const sc = document.querySelector('.detail .dbody')?.scrollTop || 0;
    lastDetail = m.issue || null;
    detailHtml = renderDetail(m.issue, m.error); render();
    const b = document.querySelector('.detail .dbody'); if (b) b.scrollTop = sc;
  }
  if (m.type === 'error') {
    document.body.classList.remove('loading'); switching = false;
    settle('board', m.msg);
    if (m.code === 'nokey' || m.code === 'badkey') setup(m);
    else if (data) { render(); app.querySelector('.meta').innerHTML = `<span class="err">${esc(m.msg)}</span>`; }
    else app.innerHTML = `<div class="box"><p class="err">${esc(m.msg)}</p><button id="ref">Reintentar</button></div>`;
  }
});

app.addEventListener('change', e => {
  if (e.target.id === 'dstate') {
    requestMove(e.target.dataset.id, e.target.value);
  }
});
app.addEventListener('input', e => {
  if (e.target.id === 'pq') { ui.pq = e.target.value; ui.pi = 0; render(); const l = app.querySelector('.ppl'); if (l) l.scrollTop = 0; return; }
  if (e.target.id === 'q') { ui.q = e.target.value; save(); ui.focusQ = true; render(); document.getElementById('q').focus(); ui.focusQ = false; }
});
app.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('#ref')) return reload();
  // Filtros y menú Vista
  const fc = t.closest('[data-fclear]');
  if (fc) { const k = fc.dataset.fclear; k === 'state' ? ui.hidden.clear() : ui.f[k] = []; if (fc.dataset.also) ui.f[fc.dataset.also] = []; save(); return render(); }
  if (t.closest('#fclearall')) { ui.f = { ...F0 }; ui.hidden.clear(); ui.pop = null; save(); return render(); }
  const ds = t.closest('[data-dst]');
  if (ds) { ui.pop = null; if (ds.dataset.dst !== (lastDetail && lastDetail.state.name)) return requestMove(ds.dataset.id, ds.dataset.dst); return render(); }
  const fo = t.closest('[data-fopt]');
  if (fo) {
    const k = fo.dataset.fopt, v = fo.dataset.v;
    if (k === 'state') ui.hidden.has(v) ? ui.hidden.delete(v) : ui.hidden.add(v);
    else ui.f[k] = ui.f[k].includes(v) ? ui.f[k].filter(x => x !== v) : [...ui.f[k], v];
    save(); return render();
  }
  const sb2 = t.closest('[data-subs]');
  if (sb2) { ui.subs = sb2.dataset.subs; ui.kflip.clear(); save(); return render(true); }
  const kt = t.closest('[data-kids]');
  if (kt) { const id = kt.dataset.kids; ui.kflip.has(id) ? ui.kflip.delete(id) : ui.kflip.add(id); save(); return render(true); }
  const gp = t.closest('[data-grp]');
  if (gp) { ui.groupBy = gp.dataset.grp; ui.pop = null; save(); return render(); }
  const tg = t.closest('[data-tog]');
  if (tg) { const k = tg.dataset.tog; ui[k] = !ui[k]; if (k === 'autoFold') ui.fold = {}; save(); return render(); }
  const px = t.closest('[data-pexp]');
  if (px) {
    const id = px.dataset.pexp, p = data.projects.find(x => x.id === id);
    ui.pexp.has(id) ? ui.pexp.delete(id) : ui.pexp.add(id);
    if (p && p.kind === 'space' && !p.loaded && ui.pexp.has(id)) vscode.postMessage({ type: 'space', id: id.slice(3) });
    return render();
  }
  const pk = t.closest('[data-pick]');
  if (pk) return pickSelect(pk.dataset.pick);
  if (t.closest('#pq')) return;
  const pb = t.closest('[data-pop]');
  if (pb) { ui.pop = ui.pop === pb.dataset.pop ? null : pb.dataset.pop; if (ui.pop === 'pick') { ui.pq = ''; ui.pi = 0; } return render(); }
  if (ui.pop && !t.closest('.pop')) { ui.pop = null; render(); }
  const pj = t.closest('[data-proj]');
  if (pj && !t.closest('[data-url]')) {
    const id = pj.dataset.proj, msid = pj.dataset.msid;
    ui.f.ms = msid ? [msid] : [];
    if (msid) { ui.mode = 'list'; ui.groupBy = 'milestone'; } else ui.mode = 'board';
    save();
    const p = data.projects.find(x => x.id === id);
    if (p) ui.recent = [{ id, name: p.name, group: '', kind: '' }, ...ui.recent.filter(r => r.id !== id)].slice(0, 8);
    save();
    vscode.postMessage({ type: 'select', which: id }); vscode.postMessage({ type: 'state', which: id });
    if (id !== data.current) { switchTo(id, p ? p.name : ''); return; }
    return render();
  }
  if (t.closest('#dclose')) { ui.openId = null; return render(); }
  const pst = t.closest('[data-prst]');
  if (pst) { ui.prState = pst.dataset.prst; save(); return render(); }
  const mode = t.closest('[data-mode]');
  if (mode) { ui.mode = mode.dataset.mode; save(); if (ui.mode === 'prs') askPRs(); return render(); }
  const lf = t.closest('[data-lfold]');
  if (lf) { const n = lf.dataset.lfold; ui.lfold[n] = lf.dataset.folded !== '1'; save(); return render(); }
  const cp = t.closest('[data-copy]');
  if (cp && cp.dataset.copy) {
    if (cp.dataset.ok) toast('✓ ' + cp.dataset.ok);
    if (cp.dataset.flash && !cp.classList.contains('done')) {  // el propio botón confirma: «✓ Copiado» un momento
      const was = cp.innerHTML; cp.classList.add('done'); cp.innerHTML = `<span>✓ ${esc(cp.dataset.flash)}</span>`;
      setTimeout(() => { if (cp.isConnected) { cp.innerHTML = was; cp.classList.remove('done'); } }, 1600);
    }
    return vscode.postMessage({ type: 'copy', text: cp.dataset.copy });
  }
  if (t.closest('select')) return;
  const ic = t.closest('[data-ident]');
  if (ic) {
    const it = findIssue(ic.dataset.ident);
    if (it) return openDetail(it.id);
    // No está en el tablero: Linear acepta el identificador (MIN-168) como id
    return openDetail(ic.dataset.ident);
  }
  const icp = t.closest('[data-icopy]');
  if (icp) { e.stopPropagation(); return copyImage(icp.dataset.icopy); }
  const idn = t.closest('[data-idown]');
  if (idn) { e.stopPropagation(); return download(idn.dataset.idown, idn.dataset.iname, !!idn.dataset.iimg); }
  const ms = t.closest('[data-mmdsrc]');
  if (ms) { e.stopPropagation(); const k = ms.dataset.mmdsrc; if (mmd.src.has(k)) mmd.src.delete(k); else mmd.src.add(k); detailHtml = renderDetail(lastDetail); render(); return; }
  const im = t.closest('[data-img]');
  if (im) return viewer(im.dataset.img);
  const op = t.closest('[data-open]');
  if (op && !t.closest('[data-url]')) return openDetail(op.dataset.open);
  const sb = t.closest('[data-sortbtn]');
  if (sb) { ui.sortOpen = ui.sortOpen === sb.dataset.sortbtn ? null : sb.dataset.sortbtn; return render(); }
  const so = t.closest('[data-sort]');
  if (so) { ui.sort[so.dataset.scol] = so.dataset.sort; ui.sortOpen = null; save(); return render(); }
  const sa = t.closest('[data-sortall]');
  if (sa) { for (const k of groupKeys) ui.sort[k] = sa.dataset.sortall; ui.sortOpen = null; save(); return render(); }
  if (ui.sortOpen && !t.closest('.sortpop')) { ui.sortOpen = null; render(); }
  const fh = t.closest('[data-fold]');
  if (fh) {
    const n = fh.dataset.fold, col = fh.closest('.col');
    ui.fold[n] = !col.classList.contains('folded'); save(); return render();
  }
  if (t.closest('#key')) return vscode.postMessage({ type: 'key' });
  const more = t.closest('[data-more]');
  if (more) { ui.showAll[more.dataset.more] = true; return render(); }
  const link = t.closest('[data-url]');
  if (link) vscode.postMessage({ type: 'open', url: link.dataset.url });
});

// Arrastrar una tarjeta a otra columna cambia su estado en Linear
app.addEventListener('dragstart', e => {
  const c = e.target.closest('.card'); if (!c) return;
  dragId = c.dataset.id; c.classList.add('drag'); e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', dragId);
});
app.addEventListener('dragend', e => { const c = e.target.closest('.card'); if (c) c.classList.remove('drag'); });
app.addEventListener('dragover', e => {
  const col = e.target.closest('.col'); if (!col || !dragId) return;
  e.preventDefault();
  app.querySelectorAll('.col.over').forEach(x => x !== col && x.classList.remove('over'));
  col.classList.add('over');
});
app.addEventListener('dragleave', e => { const col = e.target.closest('.col'); if (col && !col.contains(e.relatedTarget)) col.classList.remove('over'); });
app.addEventListener('drop', e => {
  const col = e.target.closest('.col'); if (!col || !dragId) return;
  e.preventDefault(); col.classList.remove('over');
  const id = dragId; dragId = null;
  requestMove(id, col.dataset.col);
});

// Visor de imágenes: clic en una imagen la muestra en grande; clic en ella alterna ajustar / tamaño real
function viewer(url) {
  // Todas las imágenes del detalle (descripción, adjuntos, comentarios), en orden: ← → para pasar de una a otra
  const list = [...new Set([...document.querySelectorAll('.detail [data-img]')].map(x => x.dataset.img))].filter(u => imgCache[u]);
  let i = Math.max(0, list.indexOf(url));
  if (!imgCache[url]) return vscode.postMessage({ type: 'open', url });
  if (!list.length) list.push(url);
  const v = document.createElement('div');
  v.className = 'viewer';
  const many = list.length > 1;
  v.innerHTML = `<div class="vbar"><span class="dim">Clic en la imagen: ajustar / tamaño real${many ? ' · ← → otra imagen' : ''} · Esc cierra</span>
    ${many ? '<span class="vcount"></span>' : ''}${lastDetail ? `<span class="lnk" data-vissue>abrir la tarea en ${P.name} ↗</span>` : ''}<span class="lnk" data-vcopy>${IC_COPY} copiar</span><span class="lnk" data-vdown>${IC_DOWN} descargar</span><span class="lnk" data-vopen>abrir la imagen ↗</span><span class="x" data-vclose title="Cerrar (Esc)">✕</span></div>
    <div class="vimg fit"><img alt=""></div>${many ? '<span class="vnav prev" data-vgo="-1" title="Anterior (←)">‹</span><span class="vnav next" data-vgo="1" title="Siguiente (→)">›</span>' : ''}`;
  const show = () => {
    v.querySelector('img').setAttribute('src', imgCache[list[i]]);
    v.querySelector('.vimg').classList.add('fit');
    const c = v.querySelector('.vcount'); if (c) c.textContent = `${i + 1} / ${list.length}`;
    const dia = list[i].startsWith('mmd:');  // un diagrama: solo descargar (SVG); no tiene dirección propia que abrir
    v.querySelector('[data-vopen]').hidden = dia; v.querySelector('[data-vcopy]').hidden = dia;
  };
  v.go = d => { if (many) { i = (i + d + list.length) % list.length; show(); } };
  show();
  v.addEventListener('click', e => {
    const g = e.target.closest('[data-vgo]'); if (g) return v.go(+g.dataset.vgo);
    if (e.target.closest('[data-vissue]')) return vscode.postMessage({ type: 'open', url: lastDetail.url });
    if (e.target.closest('[data-vopen]')) return vscode.postMessage({ type: 'open', url: list[i] });
    if (e.target.closest('[data-vcopy]')) return copyImage(list[i]);
    if (e.target.closest('[data-vdown]')) return download(list[i], '', true);
    if (e.target.tagName === 'IMG') return e.target.parentElement.classList.toggle('fit');
    v.remove();
  });
  document.body.appendChild(v);
}

app.addEventListener('toggle', e => {
  const d = e.target;
  if (d.tagName !== 'DETAILS' || !d.dataset.k) return;
  d.open ? detOpen.add(d.dataset.k) : detOpen.delete(d.dataset.k);
}, true);

// Cambiar el ancho del detalle arrastrando su borde izquierdo
let grip = null;
app.addEventListener('mousedown', e => {
  if (!e.target.classList.contains('grip')) return;
  e.preventDefault();
  grip = { x: e.clientX, w: e.target.parentElement.getBoundingClientRect().width, el: e.target.parentElement };
  document.body.classList.add('resizing');
});
document.addEventListener('mousemove', e => {
  if (!grip) return;
  ui.dw = Math.round(Math.max(320, Math.min(window.innerWidth - 300, grip.w + grip.x - e.clientX)));
  grip.el.style.flexBasis = ui.dw + 'px';
});
document.addEventListener('mouseup', () => { if (grip) { grip = null; document.body.classList.remove('resizing'); save(); } });
app.addEventListener('dblclick', e => { if (e.target.classList.contains('grip')) { ui.dw = 480; save(); render(); } });

document.addEventListener('keydown', e => {
  if (e.target.id === 'pq' && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter')) {
    e.preventDefault();
    const opts = [...app.querySelectorAll('.ppop [data-pick]')];
    if (!opts.length) return;
    if (e.key === 'Enter') return pickSelect(opts[Math.min(ui.pi, opts.length - 1)].dataset.pick);
    ui.pi = Math.max(0, Math.min(opts.length - 1, ui.pi + (e.key === 'ArrowDown' ? 1 : -1)));
    opts.forEach(o => o.classList.toggle('on', +o.dataset.i === ui.pi));
    opts[ui.pi].scrollIntoView({ block: 'nearest' });
    return;
  }
  const vw = document.querySelector('.viewer');
  if (vw && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); return vw.go(e.key === 'ArrowLeft' ? -1 : 1); }
  if (e.key !== 'Escape') return;
  const v = document.querySelector('.viewer'); if (v) { v.remove(); return; }
  if (ui.sortOpen) { ui.sortOpen = null; render(); } else if (ui.pop) { ui.pop = null; render(); } else if (ui.openId) { ui.openId = null; render(); }
});

vscode.postMessage({ type: 'ready' });

// Mover el tablero: arrastrar con el clic izquierdo en el espacio vacío (fuera de tarjetas, títulos y botones),
// como en Trello o Linear, y Shift + rueda para ir de lado. Las tarjetas se siguen arrastrando para cambiar de estado.
let pan = null;
app.addEventListener('mousedown', e => {
  const board = e.target.closest('.board');
  if (!board || e.button !== 0 || e.target.closest('.card, .colh, button, a, input, select, textarea, [data-pop], [draggable="true"], .pop')) return;
  pan = { board, x: e.clientX, left: board.scrollLeft, moved: false };
  e.preventDefault();  // sin seleccionar texto al arrastrar
});
window.addEventListener('mousemove', e => {
  if (!pan) return;
  const dx = e.clientX - pan.x;
  if (!pan.moved && Math.abs(dx) < 4) return;
  if (!pan.moved) { pan.moved = true; pan.board.classList.add('panning'); }
  pan.board.scrollLeft = pan.left - dx;
});
window.addEventListener('mouseup', () => {
  if (!pan) return;
  pan.board.classList.remove('panning');
  if (pan.moved) window.addEventListener('click', ev => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true });
  pan = null;
});
app.addEventListener('wheel', e => {
  const board = e.target.closest('.board');
  if (!board || !e.shiftKey || !e.deltaY || e.deltaX) return;
  board.scrollLeft += e.deltaY;
  e.preventDefault();
}, { passive: false });

// Al cambiar de proyecto: el esqueleto con su nombre, para no confundir el tablero anterior con el nuevo
function switchTo(id, name) {
  if (data && id === data.current) return;
  ui.openId = null; switching = true; skeleton(name);
  setTimeout(() => { if (switching) { switching = false; render(); toast('El proyecto tarda en responder; sigue cargando en segundo plano', true); } }, 20000);
}
// El cuerpo del esqueleto, con la forma de la vista elegida: columnas, filas por grupo o tarjetas de proyecto
function skBody() {
  const i = (w, cls = '') => `<i${cls ? ` class="${cls}"` : ''} style="width:${w}"></i>`, W = [62, 44, 71, 53, 38, 66];
  if (ui.mode === 'list' || ui.mode === 'prs') return `<div class="list">${[5, 4, 6].map((n, g) => `<div class="lgroup"><div class="lhead">${i('110px')}</div>${W.slice(0, n).map((w, k) =>
    `<div class="lrow skr">${i('18px')}${i('60px')}${i(W[(k + g) % 6] + '%')}${i('90px')}${i('80px')}${i('54px')}${i('20px', 'av')}</div>`).join('')}</div>`).join('')}</div>`;
  if (ui.mode === 'projects') return `<div class="list"><div class="pgrid">${[3, 2, 4, 2, 3, 3].map((n, k) => `<div class="pcard skp">${i(W[k] + '%', 'h')}${i('80%', 's')}${W.slice(0, n).map(w => i(w + 20 + '%', 's')).join('')}</div>`).join('')}</div></div>`;
  const card = w => `<div class="skc">${i(w + '%')}${i(w - 25 + '%')}<i class="s"></i></div>`;
  return `<div class="board">${[4, 3, 2, 3].map(n => `<div class="col skcol"><div class="skh"><i></i></div><div class="cards">${[88, 72, 95, 64].slice(0, n).map(card).join('')}</div></div>`).join('')}</div>`;
}
// Primera carga y cambio de proyecto: un esqueleto con la barra, los filtros y la vista elegida en vez de un texto suelto
function skeleton(project) {
  const prov = { linear: 'Linear', clickup: 'ClickUp', github: 'GitHub' }[document.body.dataset.prov || 'linear'] || '';
  const name = esc(prov) + (project ? ` <span class="dim">· ${esc(project)}</span>` : '');
  app.innerHTML = `<div class="skb"><div class="skbar"><b>${name}</b><span class="upd"><span class="spin"></span>Cargando…</span></div><div class="skf">${'<i></i>'.repeat(ui.mode === 'projects' ? 1 : 5)}</div>${skBody()}</div>`;
}
if (!data && /Cargando/.test(app.textContent)) skeleton();
