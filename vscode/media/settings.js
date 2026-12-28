// Pestaña Configuración del panel completo. Lee y escribe los ajustes de VS Code (panel360.*) a través de la
// extensión: cada cambio se guarda al tiro y también se ve en Ajustes de VS Code. Se carga antes que dash.js,
// que la llama desde render() (settingsView), al llegar «config» (renderSettings) y en los clics (settingsClick).
let cfgState = null;           // { values: { clave: { value, def, modified } }, diag: [[nombre, { state, text }]] }
let cfgActive = 'general';     // grupo marcado en el índice
let toastT;

const GROUPS = [
  ['general', 'General', 'Ritmo de actualización y qué se ve en la vista lateral.'],
  ['avisos', 'Avisos', 'Qué te avisa Panel 360 y cómo.'],
  ['herdr', 'herdr', 'Sesiones del multiplexor.'],
  ['adjuntos', 'Adjuntos', 'Pegar o arrastrar imágenes y archivos para que los agentes los lean.'],
  ['actualizaciones', 'Actualizaciones', 'Versiones nuevas de Claude Code y herdr, y reiniciar las sesiones en ellas.'],
  ['tableros', 'Tableros', 'Linear, ClickUp y GitHub: cada cuenta y cada cuánto se actualizan.'],
  ['sistema', 'Sistema', 'Colores de las barras de uso.'],
  ['barra', 'Barra de estado', 'Lo que aparece abajo, en la barra de VS Code.'],
  ['avanzado', 'Avanzado', 'Python, diagnóstico y restablecer.'],
];
const SECTIONS = [['claude', 'Claude Code'], ['sesiones', 'Sesiones'], ['jobs', 'En segundo plano'], ['herdr', 'herdr'], ['adjuntos', 'Adjuntos'], ['linear', 'Linear'], ['clickup', 'ClickUp'], ['github', 'GitHub'],
  ['uso', 'Uso'], ['sistema', 'Sistema'], ['tailnet', 'Tailnet'], ['top', 'Más consumo'], ['equipo', 'Equipo']];
const SYS = [['cpu', 'CPU'], ['temp', 'Temperatura'], ['mem', 'Memoria'], ['swap', 'Swap'], ['disk', 'Disco'], ['net', 'Red']];

const sv = k => cfgState?.values[k] || { value: undefined, def: undefined, modified: false };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const setCfg = (key, value) => {
  if (cfgState) { const v = sv(key); v.value = value === null ? v.def : value; v.modified = value !== null && !same(value, v.def); renderSettings(); }
  vscode.postMessage({ type: 'setConfig', key, value });
  toast('Guardado');
};

// ── controles ───────────────────────────────────────────────────────────────────────────
const fmtDef = (k, labels) => { const d = sv(k).def; return labels ? (labels.find(([v]) => same(v, d)) || [d, String(d)])[1] : Array.isArray(d) ? (d.length ? d.length + ' elegidos' : 'ninguno') : d ? 'sí' : 'no'; };
const resetBtn = (k, labels) => sv(k).modified ? `<button class="rst" data-reset="${k}" title="Volver al valor por defecto (${esc(fmtDef(k, labels))})">↺</button>` : '<span class="rst-sp"></span>';
const seg = (k, opts) => `<div class="sseg" role="radiogroup">${opts.map(([v, l]) => `<button role="radio" aria-checked="${same(sv(k).value, v)}" class="${same(sv(k).value, v) ? 'on' : ''}" data-set="${k}" data-v='${JSON.stringify(v)}'>${l}</button>`).join('')}</div>`;
const tog = k => `<button class="switch${sv(k).value ? ' on' : ''}" role="switch" aria-checked="${!!sv(k).value}" data-set="${k}" data-v='${JSON.stringify(!sv(k).value)}'><i></i></button>`;
// chips de selección múltiple; invert: el ajuste guarda los NO elegidos (secciones ocultas)
const chips = (k, opts, invert) => {
  const arr = sv(k).value || [];
  return `<div class="chips">${opts.map(([v, l]) => {
    const on = invert ? !arr.includes(v) : arr.includes(v);
    const next = invert ? (on ? [...arr, v] : arr.filter(x => x !== v)) : (on ? arr.filter(x => x !== v) : opts.map(o => o[0]).filter(x => x === v || arr.includes(x)));
    return `<button class="chipb${on ? ' on' : ''}" aria-pressed="${on}" data-set="${k}" data-v='${JSON.stringify(next)}'>${on ? '✓ ' : ''}${l}</button>`;
  }).join('')}</div>`;
};
const row = (k, title, desc, control, labels, wide) => `<div class="srow${wide ? ' wide' : ''}${sv(k).modified ? ' mod' : ''}">
  <div class="stext"><div class="stitle">${title}${sv(k).modified ? '<span class="moddot" title="Cambiado"></span>' : ''}</div><div class="sdesc">${desc}</div></div>
  <div class="sctl">${control}${k ? resetBtn(k, labels) : ''}</div></div>`;
// Interruptor para mostrar u ocultar una sección de la vista lateral (escribe en sidebar.hidden)
const showSection = id => {
  const arr = sv('sidebar.hidden').value || [], on = !arr.includes(id);
  return `<button class="switch${on ? ' on' : ''}" role="switch" aria-checked="${on}" data-set="sidebar.hidden" data-v='${JSON.stringify(on ? [...arr, id] : arr.filter(x => x !== id))}'><i></i></button>`;
};
const action = (title, desc, buttons) => row('', title, desc, `<div class="sbtns">${buttons}</div>`);

// Resultado de la última búsqueda de versiones (lo manda la extensión junto con la configuración)
function updStatus() {
  const u = cfgState.updates;
  if (!u) return 'Todavía no se ha buscado. «Buscar ahora» lo hace una vez aunque esté apagado.';
  const ago = Math.round((Date.now() - u.at) / 60000);
  const when = ago < 1 ? 'recién' : ago < 60 ? `hace ${ago} min` : ago < 1440 ? `hace ${Math.round(ago / 60)} h` : `hace ${Math.round(ago / 1440)} d`;
  const line = (name, x, nw) => {
    if (!x) return '';
    if (nw) return `<span class="warn">${name} ${esc(nw)} disponible</span> (tienes ${esc(x.installed || '?')}, canal ${esc(x.channel)})`;
    if (x.channel === 'preview') return `${name}: canal preview, última ${esc(x.latest || '?')}`;
    return `<span class="okc">${name} ${esc(x.latest)} al día</span>`;
  };
  const errs = u.errors && u.errors.length ? ` <span class="warn">· ${esc(u.errors.join('; '))}</span>` : '';
  return [line('Claude Code', u.claude, u.claudeNew), line('herdr', u.herdr, u.herdrNew)].filter(Boolean).join(' · ') + ` <span class="dim">· revisado ${when}</span>` + errs;
}

// ── vista ───────────────────────────────────────────────────────────────────────────────
function settingsBody() {
  if (!cfgState) return '<p class="empty">Leyendo la configuración…</p>';
  const COL = [['theme', 'Del tema'], ['brand', 'Panel 360']];
  const VIS = [[2, '2 s'], [3, '3 s'], [5, '5 s'], [10, '10 s']], HID = [[5, '5 s'], [10, '10 s'], [30, '30 s'], [60, '1 min']];
  const AFT = [['clip', 'Copiar la ruta'], ['term', 'Escribirla en la terminal'], ['none', 'Nada']], DAYS = [[1, '1 día'], [7, '7 días'], [30, '30 días']];
  const UPD = [[0, 'Apagado'], [6, 'Cada 6 h'], [24, 'Cada día']];
  const LIM = [[0, 'Apagada'], [70, '70 %'], [80, '80 %'], [90, '90 %'], [95, '95 %']], LIN = [[30, '30 s'], [60, '1 min'], [120, '2 min'], [300, '5 min']];
  const W = [[50, '50 %'], [60, '60 %'], [70, '70 %'], [80, '80 %']], B = [[80, '80 %'], [85, '85 %'], [90, '90 %'], [95, '95 %']];
  const lin = cfgState.diag.find(([n]) => n === 'Linear')?.[1];
  const cu = cfgState.diag.find(([n]) => n === 'ClickUp')?.[1];
  const gh = cfgState.diag.find(([n]) => n === 'GitHub')?.[1];
  const group = (id, rows) => { const [, name, desc] = GROUPS.find(g => g[0] === id); return `<section class="sgroup" id="g-${id}"><h2>${name}</h2><p class="gdesc">${desc}</p><div class="scard">${rows}</div></section>`; };
  const warn = sv('thresholds.warn').value, bad = sv('thresholds.bad').value;
  return [
    group('general',
      row('refresh.visible', 'Actualizar con el panel a la vista', 'Más rápido se ve más al día; más lento gasta menos CPU.', seg('refresh.visible', VIS), VIS) +
      row('refresh.hidden', 'Actualizar con el panel cerrado', 'Solo la barra de estado sigue actualizándose.', seg('refresh.hidden', HID), HID) +
      row('colors', 'Colores', 'Del tema: el acento sigue al tema de VS Code. Si se lee mal, se usa el azul acero.', seg('colors', COL), COL) +
      row('sidebar.hidden', 'Secciones de la vista lateral', 'Las marcadas se muestran. El panel completo no cambia.', chips('sidebar.hidden', SECTIONS, true), null, true)),
    group('avisos',
      row('alerts.waiting', 'Cuando un agente espera', 'Cuando un agente pide una respuesta o una confirmación. «Ir al agente» lo abre.', tog('alerts.waiting')) +
      row('alerts.limit', 'Al llegar al límite de Claude Code', 'Cuando el bloque de 5 h o la semana pasan este porcentaje. Una vez por periodo.', seg('alerts.limit', LIM), LIM) +
      row('alerts.system', 'También como notificación del sistema', 'Con VS Code en segundo plano, el aviso de un agente que espera llega también al escritorio (no en ventanas remotas).', tog('alerts.system')) +
      action('Versiones nuevas', 'Se avisa una vez por versión, si está activada la búsqueda.', '<button data-go="actualizaciones">Ir a Actualizaciones</button>')),
    group('herdr',
      row('herdr.showStopped', 'Mostrar sesiones detenidas', 'Las que existen pero no están corriendo, como «default».', tog('herdr.showStopped'))),
    group('adjuntos',
      row('', 'Mostrar en la vista lateral', 'Es la misma casilla «Adjuntos» de General → Secciones de la vista lateral.', showSection('adjuntos')) +
      row('adjuntos.after', 'Al pegar o arrastrar', 'Qué hacer con la ruta del archivo en el equipo de los agentes.', seg('adjuntos.after', AFT), AFT) +
      row('adjuntos.days', 'Borrar después de', 'Los adjuntos se borran solos pasado este tiempo.', seg('adjuntos.days', DAYS), DAYS)),
    group('actualizaciones',
      row('updates.check', 'Buscar versiones nuevas', 'Consulta el número de la última versión de Claude Code (downloads.claude.ai, la fuente de su instalador) y de herdr (GitHub). No envía datos tuyos. Avisa una vez por versión nueva.', seg('updates.check', UPD), UPD) +
      action('Estado', updStatus(), '<button data-cmd="checkUpdates">Buscar ahora</button><button data-cmd="installUpdates">Instalar…</button><button data-cmd="restartSessions">Reiniciar sesiones…</button>')),
    group('tableros',
      action('Linear', lin && lin.state === 'ok' ? '<span class="okc">● Conectado</span> con una API key personal guardada en el almacén seguro de VS Code. Solo se envía a linear.app.' : 'Sin conectar. Necesitas una API key personal de Linear (Settings → Security & access → Personal API keys).',
        lin && lin.state === 'ok' ? '<button data-cmd="linear">Abrir el tablero</button><button data-cmd="linearKey">Cambiar API key…</button><button class="danger" data-cmd="linearForget">Desconectar</button>' : '<button class="primary" data-cmd="linearKey">Conectar Linear…</button>') +
      action('ClickUp', cu && cu.state === 'ok' ? '<span class="okc">● Conectado</span> con un token personal guardado en el almacén seguro de VS Code. Solo se envía a api.clickup.com.' : 'Sin conectar. Necesitas tu token personal de ClickUp (avatar → Settings → Apps → API Token).',
        cu && cu.state === 'ok' ? '<button data-cmd="clickup">Abrir el tablero</button><button data-cmd="clickupKey">Cambiar token…</button><button class="danger" data-cmd="clickupForget">Desconectar</button>' : '<button class="primary" data-cmd="clickupKey">Conectar ClickUp…</button>') +
      action('GitHub', gh && gh.state === 'ok' ? '<span class="okc">● Conectado</span> con un token personal guardado en el almacén seguro de VS Code. Solo se envía a api.github.com.' : 'Sin conectar. Necesitas un token personal (classic) de GitHub con permisos repo, read:org y project (Settings → Developer settings → Personal access tokens).',
        gh && gh.state === 'ok' ? '<button data-cmd="github">Abrir el tablero</button><button data-cmd="githubKey">Cambiar token…</button><button class="danger" data-cmd="githubForget">Desconectar</button>' : '<button class="primary" data-cmd="githubKey">Conectar GitHub…</button>') +
      row('linear.refresh', 'Actualizar los tableros cada', 'Vale para todos, y solo mientras la pestaña del tablero está a la vista.', seg('linear.refresh', LIN), LIN)),
    group('sistema',
      row('thresholds.warn', 'Amarillo desde', 'Para CPU, memoria, disco y los límites de Claude Code.', seg('thresholds.warn', W), W) +
      row('thresholds.bad', 'Rojo desde', 'Debe ser mayor que el amarillo.', seg('thresholds.bad', B), B) +
      `<div class="srow prev"><div class="stext"><div class="sdesc">Vista previa</div></div><div class="sctl"><div class="pvbar"><i style="width:${warn}%" class="ok"></i><i style="width:${bad - warn}%" class="warn"></i><i style="width:${100 - bad}%" class="bad"></i></div></div></div>`),
    group('barra',
      row('statusBar.system', 'Datos del sistema', 'Se muestran en este orden. Ninguno marcado lo oculta.', chips('statusBar.system', SYS), null, true) +
      row('statusBar.vscodeMemory', 'Memoria de VS Code', 'El % de memoria y swap que usa VS Code (solo Linux).', tog('statusBar.vscodeMemory')) +
      row('statusBar.terminal', 'Botón de la terminal', 'Muestra u oculta la terminal de VS Code.', tog('statusBar.terminal')) +
      row('statusBar.rightSidebar', 'Botón de la barra derecha', 'Muestra u oculta la barra lateral secundaria.', tog('statusBar.rightSidebar')) +
      row('statusBar.herdr', 'Buscar en herdr', 'Botón «herdr» para buscar una sesión o un agente. Solo si herdr está instalado.', tog('statusBar.herdr'))),
    group('avanzado',
      row('python', 'Intérprete de Python', 'Python 3.9 o más nuevo con psutil. Vacío: lo busca solo.',
        `<div class="pyin"><input type="text" id="pypath" spellcheck="false" placeholder="automático" value="${esc(sv('python').value || '')}"><button data-pick="1">Elegir…</button></div>`, null, true) +
      action('Límites de Claude Code', 'El uso de 5 h y de la semana, y el contexto de cada sesión, solo llegan por la status line de Claude Code. Este botón la conecta (o la quita) y respeta la que ya tengas.', '<button data-cmd="statusline">Conectar o quitar…</button>') +
      action('Entorno de Python', 'Crea un entorno propio e instala psutil, a la vista en una terminal.', '<button data-cmd="setupPython">Preparar entorno</button><button data-cmd="restart">Reiniciar el panel</button>') +
      `<div class="srow wide"><div class="stext"><div class="stitle">Diagnóstico</div><div class="sdesc">Estado de lo que usa Panel 360.</div></div>
        <div class="diag">${cfgState.diag.map(([n, d]) => `<div class="drow"><span class="dst ${esc(d.state)}">${d.state === 'ok' ? '●' : d.state === 'warn' ? '▲' : '○'}</span><span class="dn">${esc(n)}</span><span class="dt" title="${esc(d.text)}">${esc(d.text)}</span></div>`).join('')}</div></div>` +
      action('Vistas guardadas', 'Los filtros, vistas y secciones plegadas de los tableros de Linear, ClickUp y GitHub y del panel se guardan solos. Esto los olvida.', '<button data-forget="1">Olvidar vistas guardadas</button>') +
      action('Restablecer', 'Vuelve todos los ajustes de Panel 360 a sus valores por defecto. No toca las API keys de Linear, ClickUp ni GitHub.', '<button class="danger" data-resetall="1">Restablecer todo…</button><button data-vsset="1">Abrir en Ajustes de VS Code</button>')),
  ].join('');
}

function settingsView() {
  return `<div class="settings"><nav class="snav" aria-label="Secciones">${GROUPS.map(([id, name]) => `<a href="#" class="${cfgActive === id ? 'on' : ''}" data-go="${id}">${name}</a>`).join('')}</nav>
    <div class="sbody">${settingsBody()}</div></div><div class="toast" id="toast" hidden></div>`;
}

// Redibuja solo el contenido, conservando el scroll y el campo con el foco
function renderSettings() {
  const body = document.querySelector('.sbody');
  if (!body) return;
  const main = document.querySelector('main'), sc = main.scrollTop;
  if (document.activeElement && document.activeElement.id === 'pypath') return;  // escribiendo la ruta: no se toca
  body.innerHTML = settingsBody();
  main.scrollTop = sc;
}

function toast(t) {
  const el = document.getElementById('toast'); if (!el) return;
  el.textContent = '✓ ' + t; el.hidden = false; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => { el.classList.remove('show'); setTimeout(() => { el.hidden = true; }, 200); }, 1400);
}

function settingsClick(e) {
  const t = e.target;
  const go = t.closest('[data-go]');
  if (go) { e.preventDefault(); cfgActive = go.dataset.go; document.getElementById('g-' + cfgActive)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); markNav(); return true; }
  const set = t.closest('[data-set]');
  if (set) {
    const k = set.dataset.set, v = JSON.parse(set.dataset.v);
    if (k === 'thresholds.warn' && v >= sv('thresholds.bad').value) { toast('El amarillo debe ser menor que el rojo'); return true; }
    if (k === 'thresholds.bad' && v <= sv('thresholds.warn').value) { toast('El rojo debe ser mayor que el amarillo'); return true; }
    setCfg(k, v); return true;
  }
  const rs = t.closest('[data-reset]');
  if (rs) { setCfg(rs.dataset.reset, null); return true; }
  const cmd = t.closest('[data-cmd]');
  if (cmd) { vscode.postMessage({ type: 'cmd', id: cmd.dataset.cmd }); return true; }
  if (t.closest('[data-pick]')) { vscode.postMessage({ type: 'pickPython' }); return true; }
  if (t.closest('[data-resetall]')) { vscode.postMessage({ type: 'resetAll' }); return true; }
  if (t.closest('[data-forget]')) { vscode.postMessage({ type: 'forgetViews' }); return true; }
  if (t.closest('[data-vsset]')) { vscode.postMessage({ type: 'vscodeSettings' }); return true; }
  return false;
}

// Ruta de Python: se guarda al salir del campo o con Enter
document.addEventListener('change', e => { if (e.target.id === 'pypath') setCfg('python', e.target.value.trim() || null); });
document.addEventListener('keydown', e => { if (e.target.id === 'pypath' && e.key === 'Enter') e.target.blur(); });

// El índice marca el grupo que se está viendo
function markNav() {
  document.querySelectorAll('.snav a').forEach(a => a.classList.toggle('on', a.dataset.go === cfgActive));
}
document.addEventListener('scroll', e => {
  if (!e.target.matches || !e.target.matches('main') || !document.querySelector('.settings')) return;
  const top = e.target.getBoundingClientRect().top + 60;
  let cur = GROUPS[0][0];
  for (const [id] of GROUPS) { const el = document.getElementById('g-' + id); if (el && el.getBoundingClientRect().top <= top) cur = id; }
  if (e.target.scrollTop + e.target.clientHeight >= e.target.scrollHeight - 4) cur = GROUPS[GROUPS.length - 1][0];
  if (cur !== cfgActive) { cfgActive = cur; markNav(); }
}, true);

// ── Bienvenida: asistente de configuración inicial, una pantalla por paso ────────────────────────────────────
// Se abre sola la primera vez (y con «Bienvenida y configuración inicial»). Cada paso guarda al tiro, como Configuración.
const OB_ICON = {  // íconos de línea, 24 px, en el color del texto
  hola: '<path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
  equipo: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/><path d="M7 9l2 2-2 2M11 13h4"/>',
  limites: '<path d="M4 15a8 8 0 1 1 16 0"/><path d="M12 15l4-5"/><circle cx="12" cy="15" r="1.2"/><path d="M4 19h16"/>',
  tableros: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/>',
  lateral: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M9 4v16"/><path d="M5.5 8h1.5M5.5 11h1.5M5.5 14h1.5"/>',
  avisos: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  listo: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16.5 9"/>',
  python: '<path d="M12 3c-4 0-4 1.5-4 3v2h4.5v1H6c-2 0-3 1.5-3 4s1 4 3 4h1.5v-2.5c0-1.5 1-2.5 2.5-2.5h4.5c1.5 0 2.5-1 2.5-2.5V6c0-1.5-1-3-5.5-3z"/><circle cx="10" cy="5.5" r=".8"/>',
  claude: '<path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4"/>',
  agentes: '<rect x="4" y="7" width="16" height="12" rx="2"/><path d="M12 3v4M9 12h.01M15 12h.01M9 16h6"/>',
  herdr: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M12 4v16M12 12h9"/>',
  red: '<circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M7.5 7.5l3.3 8.7M16.5 7.5l-3.3 8.7M8 6h8"/>',
};
const obIco = (k, cls = '') => `<svg class="obi ${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${OB_ICON[k] || ''}</svg>`;
const OB_STEPS = [['hola', 'Bienvenida'], ['equipo', 'Tu equipo'], ['limites', 'Límites'], ['tableros', 'Tableros'], ['lateral', 'Barra lateral'], ['avisos', 'Avisos'], ['listo', 'Listo']];

function onboardView() {
  const st = Math.max(0, Math.min(OB_STEPS.length - 1, ui.ob || 0));
  const dg = n => (cfgState && (cfgState.diag.find(([x]) => x === n) || [])[1]) || { state: 'off', text: cfgState ? '—' : 'revisando…' };
  const pill = d => `<span class="obp st-${d.state}">${d.state === 'ok' ? '✓' : d.state === 'warn' ? '!' : '–'}</span>`;
  const ags = (typeof data !== 'undefined' && data && data.agents) || [];
  const stepper = `<ol class="obs">${OB_STEPS.map(([k, n], i) => `<li class="${i < st ? 'done' : i === st ? 'on' : ''}"><button data-ob="${i}" title="${n}">${i < st ? obIco('listo') : obIco(k)}</button><span>${n}</span></li>`).join('')}</ol>`;
  const nav = (next = 'Siguiente') => `<div class="obnav">${st ? '<button data-ob="prev">← Atrás</button>' : '<span></span>'}<span class="dim">${st} de ${OB_STEPS.length - 1}</span>${st < OB_STEPS.length - 1 ? `<button class="primary" data-ob="next">${next} →</button>` : '<button class="primary" data-done="1">Ir al resumen →</button>'}</div>`;
  const tile = (ico, name, d, btn = '') => `<div class="obt st-${d.state}">${obIco(ico)}<div class="obtx"><b>${esc(name)}</b><span title="${esc(d.text)}">${esc(d.text)}</span></div>${btn || pill(d)}</div>`;
  const head = (k, title, sub) => `<div class="obh">${obIco(k, 'big')}<div><h1>${title}</h1><p class="dim">${sub}</p></div></div>`;
  let body = '';
  if (!cfgState && st > 0) body = '<p class="empty">Revisando este equipo…</p>';
  else if (st === 0) body = `<div class="obhero">${typeof LOGO !== 'undefined' ? LOGO.replace(/width="30" height="30"/, 'width="72" height="72"') : ''}<h1>Bienvenido a Panel 360</h1>
      <p class="dim">Tus agentes de código, su uso y tus tableros, a la vista en VS Code. En un minuto dejamos todo a tu gusto.</p>
      <div class="obfeat"><div>${obIco('agentes')}<b>Tus agentes</b><span>Claude Code, Codex, Gemini y más: sesiones, costo y límites.</span></div>
      <div>${obIco('tableros')}<b>Tus tableros</b><span>Linear, ClickUp y GitHub en un kanban dentro del editor.</span></div>
      <div>${obIco('red')}<b>Solo local</b><span>Lee los registros de tu equipo; tus claves quedan en el almacén seguro.</span></div></div></div>${nav('Empezar')}`;
  else if (st === 1) {
    const py = dg('Python con psutil');
    body = head('equipo', 'Tu equipo', 'Esto es lo que encontré. Solo Python es necesario; lo demás aparece si lo tienes.') + `<div class="obgrid">
      ${tile('python', 'Python con psutil', py, py.state === 'ok' ? '' : '<button class="primary" data-cmd="setupPython">Preparar</button>')}
      ${tile('claude', 'Claude Code', dg('Claude Code'))}
      ${tile('agentes', 'Otros agentes', ags.length ? { state: 'ok', text: ags.map(g => g.name).join(' · ') } : { state: 'off', text: 'Codex, Gemini, Copilot, Cursor y OpenCode aparecen solos' })}
      ${tile('herdr', 'herdr', dg('herdr'))}
      ${tile('red', 'Tailscale', dg('Tailscale'))}</div>` + nav();
  } else if (st === 2) {
    const lim = dg('Límites 5 h / semana');
    body = head('limites', 'Límites de Claude Code', 'El uso del bloque de 5 h, de la semana y el contexto de cada sesión solo llegan por la status line de Claude Code.') +
      `<div class="obbig st-${lim.state}">${pill(lim)}<div class="obtx"><b>${lim.state === 'ok' ? 'Conectados' : 'Sin conectar'}</b><span>${esc(lim.text)}</span></div>${lim.state === 'ok' ? '<button data-cmd="statusline">Ver o quitar…</button>' : '<button class="primary" data-cmd="statusline">Conectar…</button>'}</div>
      <p class="fine">Instala un script pequeño (sin red) como status line y respeta la que ya tengas. Pide confirmación y guarda un respaldo de settings.json.</p>` + nav();
  } else if (st === 3) {
    const b = (name, key, open, how, color) => { const d = dg(name); return `<div class="obt st-${d.state}"><span class="obdot" style="background:${color}"></span><div class="obtx"><b>${name}</b><span>${d.state === 'ok' ? 'Conectado' : how}</span></div>${d.state === 'ok' ? `<button data-cmd="${open}">Abrir</button>` : `<button data-cmd="${key}">Conectar…</button>`}</div>`; };
    body = head('tableros', 'Tableros <span class="dim">· opcional</span>', 'Tus tareas en curso y un kanban. Cada clave se guarda en el almacén seguro de VS Code y solo se envía a su servicio.') + `<div class="obgrid one">
      ${b('Linear', 'linearKey', 'linear', 'API key personal (Settings → Security & access)', '#5e6ad2')}
      ${b('ClickUp', 'clickupKey', 'clickup', 'Token personal (avatar → Settings → Apps)', '#7b68ee')}
      ${b('GitHub', 'githubKey', 'github', 'Token personal (classic): repo, read:org y project', '#8b949e')}</div>` + nav('Siguiente');
  } else if (st === 4) {
    body = head('lateral', 'Barra lateral', 'Elige qué secciones ver. Luego puedes reordenarlas arrastrando su título.') +
      `<div class="scard obcard">${row('sidebar.hidden', 'Secciones', 'Las marcadas se muestran.', chips('sidebar.hidden', SECTIONS, true), null, true)}</div>` + nav();
  } else if (st === 5) {
    const LIM = [[0, 'Apagada'], [80, '80 %'], [90, '90 %']], UPD = [[0, 'Apagado'], [24, 'Cada día']];
    body = head('avisos', 'Avisos', 'Qué te avisa Panel 360.') + `<div class="scard obcard">
      ${row('alerts.waiting', 'Cuando un agente espera', 'Una respuesta o una confirmación; «Ir al agente» lo abre.', tog('alerts.waiting'))}
      ${row('alerts.limit', 'Al acercarse al límite', 'Del bloque de 5 h o de la semana, una vez por periodo.', seg('alerts.limit', LIM), LIM)}
      ${row('updates.check', 'Versiones nuevas', 'De Claude Code y herdr. Solo consulta el número de versión.', seg('updates.check', UPD), UPD)}</div>` + nav();
  } else {
    const n = ['Linear', 'ClickUp', 'GitHub'].filter(x => dg(x).state === 'ok');
    const hid = (sv('sidebar.hidden').value || []).length;
    body = `<div class="obhero">${obIco('listo', 'huge')}<h1>Todo listo</h1><p class="dim">Puedes cambiar cualquier cosa después en ⚙ Configuración, o volver a esta guía con «Panel 360: Bienvenida y configuración inicial».</p>
      <div class="obsum">${tile('limites', 'Límites de Claude Code', dg('Límites 5 h / semana'))}
      ${tile('tableros', 'Tableros', n.length ? { state: 'ok', text: n.join(' · ') } : { state: 'off', text: 'ninguno por ahora' })}
      ${tile('lateral', 'Barra lateral', { state: 'ok', text: hid ? `${SECTIONS.length - hid} de ${SECTIONS.length} secciones` : 'todas las secciones' })}
      ${tile('avisos', 'Avisos', { state: sv('alerts.waiting').value ? 'ok' : 'off', text: sv('alerts.waiting').value ? 'cuando un agente espera' : 'apagados' })}</div></div>` + nav();
  }
  return `<div class="onb">${stepper}<div class="obbody">${body}</div></div><div class="toast" id="toast" hidden></div>`;
}
