// Panel 360 en una pestaña del editor: los mismos datos que la vista lateral, ordenados en tarjetas,
// con un encabezado (Linear, terminal, actualizar) y tres secciones: Resumen, Costos (histórico) y Uso.
const vscode = acquireVsCodeApi();
const stored = (() => { try { return JSON.parse(document.body.dataset.state || '{}'); } catch (_) { return {}; } })();
const ui = Object.assign({ tab: 'resumen', range: 30 }, vscode.getState() || stored);
const app = document.getElementById('app');
const save = () => { vscode.setState(ui); vscode.postMessage({ type: 'uiState', s: ui }); };  // también queda guardado en la extensión

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = c => c >= 1000 ? '$' + Math.round(c).toLocaleString('en-US') : c >= 100 ? '$' + Math.round(c) : '$' + (c || 0).toFixed(2);
const human = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : esc(n || 0);
let prefs = { hidden: [], warn: 60, bad: 85, showStopped: true };  // llegan de la configuración
const level = p => p < prefs.warn ? 'norm' : p < prefs.bad ? 'warn' : 'bad';
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const iso = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
const fromIso = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
function dur(s) {
  if (s == null) return '';
  s = Math.max(0, Math.round(s));
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor(s % 86400 / 3600)}h`;
}

const STATUS = { busy: ['ok', '●', 'trabajando'], shell: ['ok', '●', 'ejecutando comando'], waiting: ['warn', '◉', 'esperando'], idle: ['dim', '○', 'inactiva'] };
const HST = { working: ['ok', 'trabajando'], blocked: ['warn', 'esperando'], idle: ['dim', 'inactiva'], done: ['dim', 'terminado'] };

let data = null, linearSum = null, clickupSum = null, githubSum = null, error = '';

// ── piezas ──────────────────────────────────────────────────────────────────────────────
// key: la tarjeta tiene altura fija y scroll interno, que se conserva al actualizar; foot: pie fijo debajo del scroll
const card = (title, body, { note = '', cls = '', act = '', key = '', foot = '' } = {}) =>
  `<section class="card ${esc(cls)}"${key ? ` data-card="${key}"` : ''}><header${key ? ' draggable="true" title="Arrastra para mover la tarjeta"' : ''}>${key ? '<span class="grab" aria-hidden="true">⠿</span>' : ''}<h2>${title}</h2>${note ? `<span class="note">${note}</span>` : ''}${act}${key ? `<span class="cctl"><button data-ch="${key}" title="Ocultar esta tarjeta (se recupera abajo, en «mostrar todas»)" aria-label="Ocultar">×</button></span>` : ''}</header><div class="cbody"${key ? ` data-k="${key}"` : ''}>${body}</div>${foot ? `<div class="cfoot">${foot}</div>` : ''}${key ? `<span class="rsz" data-rsz="${key}" title="Arrastra para cambiar el tamaño · doble clic: tamaño original"></span>` : ''}</section>`;
// Tarjetas del resumen: orden, ancho y ocultas, a gusto del usuario (se guardan con el resto de la vista)
// Grilla de 6 columnas y filas de 48 px: tamaño por defecto [columnas, filas] de cada tarjeta
const ROW = 48, GAP = 16;
const CARD_DEF = { hd: [4, 7], ses: [4, 7], ag: [2, 5], lin: [2, 7], cu: [2, 7], gh: [2, 7], jobs: [2, 5], sys: [2, 5], top: [2, 5], net: [2, 5], eq: [2, 5] };
const CARD_ORDER = ['hd', 'ses', 'lin', 'cu', 'gh', 'ag', 'jobs', 'sys', 'top', 'net', 'eq'];
const cardsUi = () => { ui.cards = ui.cards || {}; ui.cards.order = ui.cards.order || []; ui.cards.hidden = ui.cards.hidden || []; ui.cards.size = ui.cards.size || {}; delete ui.cards.wide; return ui.cards; };
const cardSize = k => cardsUi().size[k] || CARD_DEF[k] || [2, 5];
const sizeStyle = ([w, h]) => `--w:${w};--h:${h}`;
const cardPos = k => { const o = cardsUi().order, i = o.indexOf(k); return i < 0 ? 100 + CARD_ORDER.indexOf(k) : i; };
const meter = (p, label, extra = '') => p == null ? '' :
  `<div class="meter"><span class="ml">${esc(label)}</span><span class="track"><span class="fill ${level(p)}" style="width:${Math.min(100, Math.max(0, p))}%"></span></span><b class="mv ${level(p)}">${Math.round(p)}%</b><span class="mx">${extra}</span></div>`;
// Métrica de la franja: etiqueta, cifra con un gráfico chico a la derecha (aux) y una línea de detalle (entera en el tooltip)
const kpi = (label, value, sub = '', cls = '', aux = '') => `<div class="kpi ${esc(cls)}"><div class="kl">${label}</div><div class="kvr"><div class="kv">${value}</div>${aux}</div><div class="ks" title="${esc(sub.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim())}">${sub}</div></div>`;
const kblk = p => `<span class="kblk" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => { const f = Math.max(0, Math.min(1, p / 10 - i)); return `<i class="${f >= .999 ? level(p) : f > 0 ? level(p) + ' half' : ''}"></i>`; }).join('')}</span>`;
const empty = t => `<p class="empty">${t}</p>`;

// El logo de la extensión (media/icon-color.svg), en línea: el CSP de la pestaña no carga imágenes
const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" aria-hidden="true" viewBox="0 0 128 128"><rect width="128" height="128" rx="26" fill="#1b1f23"/><g transform="translate(19 19)"><rect x="0" y="0" width="26" height="26" rx="5" fill="#1f3442"/><rect x="32" y="0" width="26" height="26" rx="5" fill="#4e9bcd"/><rect x="64" y="0" width="26" height="26" rx="5" fill="#3b7ba3"/><rect x="0" y="32" width="26" height="26" rx="5" fill="#3b7ba3"/><rect x="32" y="32" width="26" height="26" rx="5" fill="#2b546f"/><rect x="64" y="32" width="26" height="26" rx="5" fill="#4e9bcd"/><rect x="0" y="64" width="26" height="26" rx="5" fill="#2b546f"/><rect x="32" y="64" width="26" height="26" rx="5" fill="#4e9bcd"/><rect x="64" y="64" width="26" height="26" rx="5" fill="#1f3442"/></g></svg>`;
function header(d) {
  const tabs = [...(ui.tab === 'inicio' ? [['inicio', 'Bienvenida']] : []), ['resumen', 'Resumen'], ['costos', 'Costos'], ['uso', 'Uso'], ['config', '⚙ Configuración']];
  const t = d ? new Date(d.t * 1000).toLocaleTimeString('es-CL') : '';
  return `<header class="top">
    <div class="brand"><span class="logo">${LOGO}</span><h1>Panel 360</h1></div>
    <nav>${tabs.map(([k, n]) => `<button class="tab${ui.tab === k ? ' on' : ''}" data-tab="${k}">${n}</button>`).join('')}</nav>
    <div class="actions"><button data-act="refresh" title="Actualizar ahora${t ? ` (última: ${t})` : ''}">↻</button><span class="upd">${t ? `actualizado ${t}` : ''}</span></div></header>`;
}

// Franja del entorno, una línea sobre el resumen: equipo · agentes · herdr · tableros. Compacta; el detalle va en los tooltips.
function envbar(d) {
  const eq = Object.fromEntries(d.equipo || []), host = (d.who || '').split('@')[1] || '';
  const os = (eq.os || '').replace(/\s*\(.*\)$/, '');
  const u = d.updates || {}, c = d.claude;
  const ico = k => typeof obIco === 'function' ? obIco(k, 'eico') : '';
  const up = (name, v) => v ? `<a class="eup" data-act="updateNow" title="${name} ${esc(v)} está publicada · clic para instalarla y reiniciar las sesiones en ella">↑ ${esc(v)}</a>` : '';
  const item = (dot, name, ver, tip, extra = '', act = '') => `<span class="eit${act ? ' click' : ''}"${act} title="${esc(tip)}"><i class="edot ${dot}"></i>${esc(name)}${ver ? ` <span class="ev">${esc(ver)}</span>` : ''}${extra}</span>`;
  const sesTip = (w, n) => `${w} de ${n} sesi${n === 1 ? 'ón' : 'ones'} trabajando`;
  const agentTip = g => {
    const t = g.today || {}, L = g.limits || {};
    return [`${g.name}${g.version ? ' ' + g.version : ''}`, sesTip(g.working || 0, g.sessions || 0),
      t.cost != null ? `hoy ${money(t.cost)}` : t.tokens ? `hoy ${human(t.tokens)} tokens` : 'sin uso hoy',
      L.five_hour ? `5 h ${esc(L.five_hour.pct)}%` : '', L.seven_day ? `semana ${esc(L.seven_day.pct)}%` : ''].filter(Boolean).join(' · ');
  };
  const groups = [];
  if (host || os) groups.push(`<span class="egrp" title="${esc([d.who, eq.host, os, eq.kernel && 'kernel ' + eq.kernel, eq.cpu].filter(Boolean).join('\n'))}">${ico('equipo')}<b>${esc(host || os)}</b>${host && os ? `<span class="ev">${esc(os)}</span>` : ''}</span>`);
  groups.push(`<span class="egrp">${ico('agentes')}${[
    item(c.working ? 'ok' : 'idle', 'Claude Code', c.version, `Claude Code ${c.version || ''} · ${sesTip(c.working, d.sessions.length)} · hoy ${money(c.cost_today)}`, up('Claude Code', u.claudeNew)),
    ...(d.agents || []).map(g => item(g.working ? 'ok' : 'idle', g.name, g.version, agentTip(g)))].join('')}</span>`);
  if (d.herdr_version) {
    const hs = d.herdr || [], on = hs.filter(h => h.running).length;
    groups.push(`<span class="egrp">${ico('herdr')}${item(on ? 'ok' : 'idle', 'herdr', d.herdr_version, `herdr ${d.herdr_version} · ${on} de ${hs.length} sesiones activas`, up('herdr', u.herdrNew))}</span>`);
  }
  const brd = [['Linear', linearSum, 'linear'], ['ClickUp', clickupSum, 'clickup'], ['GitHub', githubSum, 'github']].filter(([, x]) => x && x.connected)
    .map(([n, x, act]) => item(x.error ? 'bad' : 'ok', n, '', `${n}${x.scope ? ' · ' + x.scope : ''} · ${(x.started || []).length} en curso · ${esc(x.unstarted || 0)} por hacer${x.error ? ' · ' + x.error : ''} · clic para abrir el tablero`,
      ` <span class="ec">${(x.started || []).length}</span>`, ` data-act="${act}"`));
  groups.push(`<span class="egrp">${ico('tableros')}${brd.length ? brd.join('') : '<a class="eit click" data-tab="config" title="Conectar Linear, ClickUp o GitHub">conectar tableros…</a>'}</span>`);
  return `<div class="envbar">${groups.join('<span class="esep" aria-hidden="true"></span>')}</div>`;
}

// ── Resumen ─────────────────────────────────────────────────────────────────────────────
function resumen(d) {
  const c = d.claude, s = d.sistema, five = c.limits.five_hour, week = c.limits.seven_day;
  const spark = vals => { const mx = Math.max(...vals, 0.0001); return `<span class="spark">${vals.map(v => `<i style="height:${Math.max(6, v / mx * 100)}%"></i>`).join('')}</span>`; };
  const kpis = `<div class="kpis k5">
    ${kpi('Sesiones trabajando', `${esc(c.working)}<small>/${d.sessions.length}</small>`, `${esc(c.running)} subagente${c.running === 1 ? '' : 's'}` + (c.waiting_shell ? ` · <span class="warn">◷ ${esc(c.waiting_shell)} en shell</span>` : ''))}
    ${d.partial ? kpi('Costo hoy', '<div class="sk big"></div>', '<div class="sk"></div>') : kpi('Costo hoy', money(c.cost_today), `7 días ${money(c.cost_7d)}`, '', spark(c.per_day))}
    ${kpi('Bloque 5 h', five ? `${esc(five.pct)}%` : '—', five && five.resets_in != null ? `se reinicia en ${dur(five.resets_in)}` : 'sin datos', five ? level(five.pct) : '', five ? kblk(five.pct) : '')}
    ${kpi('Semana', week ? `${esc(week.pct)}%` : '—', week && week.resets_in != null ? `se reinicia en ${dur(week.resets_in)}` : 'sin datos', week ? level(week.pct) : '', week ? kblk(week.pct) : '')}
    ${d.partial ? kpi('Tokens hoy', '<div class="sk big"></div>', '<div class="sk"></div>') : kpi('Tokens hoy', human(c.tokens_today), `${esc(c.responses_today)} respuestas · salida ${human(c.out_today)}`)}
  </div>`;

  // Sesiones de Claude Code: tabla con estado, agentes y costo
  let rows = '';
  for (const x of d.sessions) {
    const [cls, ico, txt0] = STATUS[x.status] || ['dim', '○', x.status];
    const txt = x.status === 'waiting' && x.waiting_for ? `esperando ${x.waiting_for}` : txt0;
    const tags = [x.copies ? `<span class="tag orange" title="Abierta en ${esc(x.copies + 1)} terminales">×${esc(x.copies + 1)}</span>` : '',
      x.version && x.version !== c.version ? `<span class="tag warn" title="Versión ${esc(x.version)}; la actual es ${esc(c.version)}">v${esc(x.version)}</span>` : '',
      x.herdr ? `<span class="tag blue" title="Corre dentro de herdr">herdr ${esc(x.herdr)}</span>` : ''].join('');
    rows += `<tr class="click" data-act="session" data-id="${esc(x.id)}" data-name="${esc(x.name)}" title="Ir a esta sesión: su panel en herdr o su terminal">
      <td><span class="st ${esc(cls)}">${ico} ${esc(txt)}</span><div class="faint">${esc(x.quiet)}</div></td>
      <td class="nm"><b>${esc(x.name)}</b> ${tags}<div class="faint path">${esc(x.cwd)}</div></td>
      <td>${x.running || x.waiting_shell ? [x.running ? `<span class="ok">▶ ${esc(x.running)} corriendo</span>` : '', x.waiting_shell ? `<span class="warn" title="Terminaron su turno pero un comando suyo sigue vivo">◷ ${esc(x.waiting_shell)} esperando shell</span>` : ''].filter(Boolean).join('<br>') : x.today_n ? `<span class="dim">${esc(x.today_n)} hoy</span>` : '<span class="faint">—</span>'}${x.shells ? `<div class="faint">${esc(x.shells)} shell${x.shells === 1 ? '' : 's'} vivo${x.shells === 1 ? '' : 's'}</div>` : ''}</td>
      <td class="num amt">${d.partial ? '<span class="sk inl"></span>' : money(x.cost_today)}</td>
      <td class="cpc"><span class="cp" data-act="detail" data-id="${esc(x.id)}" title="Detalle: contexto, tokens, costo y herramientas">ⓘ</span><span class="cp" data-act="copy" data-text="${esc(x.resume)}" title="Copiar: ${esc(x.resume)}">⧉</span></td></tr>`;
    for (const a of x.agents) rows += `<tr class="sub click" data-act="agent" data-id="${esc(a.id)}" data-name="${esc(a.type)}" title="${esc(a.desc)}">
      <td></td><td colspan="2">${a.state === 'esperando shell' ? '<span class="warn" title="Esperando un comando suyo en segundo plano">◷</span>' : '<span class="ok">▶</span>'} <span class="blue">${esc(a.type)}</span> <span class="dim">${esc(a.desc)}</span></td><td class="num dim">${money(a.cost)}</td><td></td></tr>`;
  }
  const ses = d.sessions.length ? `<table class="tbl"><thead><tr><th>Estado</th><th>Sesión</th><th>Agentes</th><th class="num">Hoy</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
    : empty('No hay sesiones de Claude Code abiertas.');
  const main = [card(`Sesiones de Claude Code <span class="n">${d.sessions.length}</span>`, ses, { key: 'ses' })];

  if (d.herdr && d.herdr.length) {
    let hh = '';
    for (const h of d.herdr.filter(h => h.running || prefs.showStopped)) {
      const busy = h.agents.some(a => a.status === 'working');
      const ws = h.workspaces.map(w => `${w.label} · ${esc(w.panes)} panel${w.panes === 1 ? '' : 'es'}`).join(' · ');
      hh += `<div class="item${h.running ? ' click' : ' off'}" data-h="${esc(h.name)}" ${h.running ? `data-act="herdr" data-name="${esc(h.name)}" title="Entrar a esta sesión en una terminal de VS Code"` : ''}>
        <span class="${busy ? 'ok' : h.running ? '' : 'faint'}" title="${busy ? 'Algún agente trabajando' : h.running ? 'Activa, sin agentes trabajando' : 'Detenida'}">${busy ? '●' : h.running ? '○' : '·'}</span><b>${esc(h.name)}</b>
        <span class="dim grow">${h.running ? esc(ws) : 'detenida'}</span><span class="cp rm" data-act="herdrRemove" data-name="${esc(h.name)}" title="${h.running ? 'Detener o eliminar esta sesión' : 'Eliminar esta sesión'}">×</span><span class="cp" data-act="copy" data-text="${esc(h.attach)}" title="Copiar: ${esc(h.attach)}">⧉</span></div>`;
      for (const a of h.agents) {
        const [cls, txt] = HST[a.status] || ['dim', a.status];
        hh += `<div class="item sub click" data-st="${esc(cls)}" data-act="herdr" data-name="${esc(h.name)}" data-pane="${esc(a.pane)}" title="Ir a este agente: abre la sesión «${esc(h.name)}» en su tab y panel (${esc(a.pane)})"><span class="${esc(cls)}" title="Agente ${esc(txt)}">${a.status === 'working' ? '▶' : '○'}</span><span class="grow">${esc(a.title)}</span><span class="${esc(cls)}">${esc(txt)}</span><span class="faint" title="Panel ${esc(a.pane)} en herdr">${esc(a.agent)}</span></div>`;
      }
    }
    main.push(card(`herdr <span class="n">${d.herdr.filter(h => h.running).length}/${d.herdr.length}</span>`, hh, { key: 'hd', act: (() => {
      const old = d.sessions.filter(x => x.herdr && x.version && x.version !== d.claude.version).length;
      const hOld = d.herdr.filter(h => h.running && h.server_version && d.herdr_version && h.server_version !== d.herdr_version).length;
      const what = [old ? `${old} Claude` : '', hOld ? `${hOld} herdr` : ''].filter(Boolean).join(' · ');
      const add = flt.button(d) + '<button class="addbtn" data-act="herdrNew" title="Nueva sesión de herdr" aria-label="Nueva sesión de herdr">+</button>';
      return (old || hOld ? `<a class="link" data-act="restart" title="Atrasadas: ${old ? `${old} sesi${old === 1 ? 'ón' : 'ones'} de Claude Code en una versión anterior a ${esc(d.claude.version)}` : ''}${old && hOld ? '; ' : ''}${hOld ? `${hOld} servidor${hOld === 1 ? '' : 'es'} de herdr en una versión anterior a ${esc(d.herdr_version)}` : ''}. Reinicia las sesiones de herdr con su conversación y sus opciones; pide confirmación y espera a las ocupadas.">reiniciar · ${what} atrasad${old + hOld === 1 ? 'a' : 'as'}</a>` : '') + add;
    })() }));
  }
  if (d.jobs.length) {
    let jj = '';
    for (const j of d.jobs) {
      const cls = j.state === 'trabajando' ? 'ok' : j.state === 'esperando' ? 'warn' : j.state === 'terminado' ? 'dim' : 'orange';
      jj += `<div class="item click" data-act="copy" data-text="${esc(j.attach)}" title="Copiar: ${esc(j.attach)}"><span class="${esc(cls)}">●</span><b>${esc(j.name)}</b><span class="${esc(cls)}">${esc(j.state)}</span><span class="dim grow">hace ${esc(j.ago)}${j.detail ? ' · ' + esc(j.detail) : ''}</span><span class="mono blue">${esc(j.attach)}</span></div>`;
    }
    main.push(card(`En segundo plano <span class="n">${d.jobs.length}</span>`, jj, { key: 'jobs' }));
  }

  // Columna lateral: Linear, sistema, red, procesos y equipo
  const side = [];
  // Solo lo que el usuario tiene conectado; conectar se hace en Bienvenida o en Configuración
  if (linearSum && linearSum.connected) {
    let ll = linearSum.error ? `<p class="bad">${esc(linearSum.error)}</p>` : '';
    const st = linearSum.started || [];
    for (const i of st) ll += `<div class="item click" data-act="linearOpen" data-text="${esc(i.url)}" title="${esc(i.title)} · abrir en Linear"><span style="color:${esc(i.state.color)}">◐</span><span class="mono dim">${esc(i.identifier)}</span><span class="grow ell">${esc(i.title)}</span></div>`;
    if (!st.length && !linearSum.error) ll += empty('Nada en curso.');
    side.push(card('Linear · en curso', ll, { key: 'lin', cls: 'linear', note: esc([linearSum.scope, linearSum.note || 'asignados a mí'].filter(Boolean).join(' · ')),
      foot: `<span class="dim">${esc(linearSum.unstarted || 0)} por hacer</span><a class="link" data-act="linear">abrir el tablero →</a>` }));
  }
  if (clickupSum && clickupSum.connected) {
    let cc = clickupSum.error ? `<p class="bad">${esc(clickupSum.error)}</p>` : '';
    const st = clickupSum.started || [];
    for (const i of st) cc += `<div class="item click" data-act="clickupOpen" data-text="${esc(i.url)}" title="${esc(i.title)} · ${esc(i.state.name)} · abrir en ClickUp"><span style="color:${esc(i.state.color)}">◐</span><span class="grow ell">${esc(i.title)}</span><span class="faint">${esc(i.project ? i.project.name : '')}</span></div>`;
    if (!st.length && !clickupSum.error) cc += empty('Nada en curso.');
    side.push(card('ClickUp · en curso', cc, { key: 'cu', cls: 'linear', note: esc([clickupSum.scope, clickupSum.note || 'asignadas a mí'].filter(Boolean).join(' · ')),
      foot: `<span class="dim">${esc(clickupSum.unstarted || 0)} por hacer</span><a class="link" data-act="clickup">abrir el tablero →</a>` }));
  }
  if (githubSum && githubSum.connected) {
    let gc = githubSum.error ? `<p class="bad">${esc(githubSum.error)}</p>` : '';
    const st = githubSum.started || [];
    for (const i of st) gc += `<div class="item click" data-act="githubOpen" data-text="${esc(i.url)}" title="${esc(i.identifier)} · ${esc(i.title)} · ${esc(i.state.name)} · abrir en GitHub"><span style="color:${esc(i.state.color)}">◐</span><span class="mono dim">${esc(i.shortId || i.identifier)}</span><span class="grow ell">${esc(i.title)}</span></div>`;
    if (!st.length && !githubSum.error) gc += empty('Nada en curso.');
    side.push(card('GitHub · en curso', gc, { key: 'gh', cls: 'linear', note: esc([githubSum.scope, githubSum.note].filter(Boolean).join(' · ')),
      foot: `<span class="dim">${esc(githubSum.unstarted || 0)} por hacer</span><a class="link" data-act="github">abrir el tablero →</a>` }));
  }
  // Otros agentes de código (Codex, Gemini CLI, Copilot CLI, Cursor CLI, OpenCode): solo los que hay en este equipo
  if ((d.agents || []).length) {
    let ag = '';
    for (const g of d.agents) {
      const t = g.today || {}, L = g.limits || {};
      const lim = [['five_hour', '5 h'], ['seven_day', 'sem']].filter(([k]) => L[k]).map(([k, l]) => `<span class="${level(L[k].pct)}" title="${l === '5 h' ? 'Bloque de 5 h' : 'Semana'}${L[k].resets_in != null ? ` · se reinicia en ${dur(L[k].resets_in)}` : ''}">${l} ${esc(L[k].pct)}%</span>`).join(' ');
      ag += `<div class="item"><span class="${g.working ? 'ok' : 'faint'}" title="${esc(g.working || 0)} de ${esc(g.sessions || 0)} sesiones trabajando">${g.working ? '●' : '○'}</span><b>${esc(g.name)}</b><span class="faint">${esc(g.version || '')}</span>
        <span class="dim grow">${lim}</span><span class="num" title="Hoy">${t.cost != null ? `<span class="amt">${money(t.cost)}</span>` : t.tokens ? `${human(t.tokens)} tok` : `<span class="faint">${esc(g.empty ? 'sin datos de uso' : 'sin uso hoy')}</span>`}</span></div>`;
    }
    side.push(card(`Otros agentes <span class="n">${d.agents.length}</span>`, ag, { key: 'ag' }));
  }

  let si = meter(s.cpu, 'CPU', s.temp ? `${Math.round(s.temp)}°C` : '') + meter(s.mem, 'Memoria', esc(s.mem_total));
  if (s.swap != null) si += meter(s.swap, 'Swap', esc(s.swap_used));
  si += meter(s.disk, 'Disco /', `${esc(s.disk_free)} libre`);
  if (s.bat != null) si += meter(s.bat, 'Batería');
  si += `<div class="meter"><span class="ml">Red</span>${s.net ? `<span class="ok" title="Bajada">↓ ${esc(s.net[0])}/s</span><span class="blue" title="Subida">↑ ${esc(s.net[1])}/s</span>` : '<span class="dim">midiendo…</span>'}</div>`;
  side.push(card('Sistema', si, { key: 'sys' }));

  let tp = '';
  for (const p of d.top) tp += `<div class="item"><span class="grow ell">${esc(p.name)}</span><span class="num ${level(Math.min(p.cpu, 100))}">${p.cpu.toFixed(1)}%</span><span class="num dim w70">${esc(p.mem)}</span></div>`;
  side.push(card('Más consumo', tp || empty('—'), { key: 'top' }));

  const devs = d.tailnet.devices, on = devs.filter(x => x.online).length;
  let tn = d.tailnet.error ? empty(esc(d.tailnet.error)) : '';
  for (const x of devs) tn += `<div class="item click${x.online ? '' : ' off'}" data-act="copy" data-text="${esc(x.ip)}" title="Copiar ${esc(x.ip)}"><span class="${x.me ? 'blue' : x.online ? 'ok' : 'faint'}" title="${x.online ? 'En línea' : 'Desconectado'}">${x.online ? '●' : '○'}</span><span class="grow ell">${esc(x.name)}${x.me ? ' <span class="blue">← este</span>' : ''}</span><span class="mono dim">${esc(x.ip)}</span><span class="faint w70 num"${x.seen ? ' title="Última vez en línea"' : ''}>${esc(x.seen || '')}</span></div>`;
  if (devs.length) side.push(card(`Tailnet <span class="n">${on}/${devs.length}</span>`, tn, { key: 'net' }));  // sin Tailscale no hay tarjeta

  let eq = '';
  for (const [k, v] of d.equipo) eq += `<div class="item"><span class="dim w70">${esc(k)}</span><span class="grow ell" title="${esc(v)}">${esc(v)}</span></div>`;
  side.push(card('Equipo', eq, { key: 'eq' }));

  // Grilla de tarjetas de altura fija; el orden, el ancho y las ocultas los decide el usuario (arrastrando y con ⇔ ×)
  const cu = cardsUi(), all = [...main, ...side].map(h => [h.match(/data-card="([^"]+)"/)[1], h]);
  const shown = all.filter(([k]) => !cu.hidden.includes(k)).sort((a, b) => cardPos(a[0]) - cardPos(b[0]))
    .map(([k, h]) => h.replace(`data-card="${k}"`, `data-card="${k}" style="${sizeStyle(cardSize(k))}"`));
  const nHid = all.length - shown.length, custom = cu.order.length || Object.keys(cu.size).length || nHid;
  const foot = custom ? `<p class="tfoot dim">${nHid ? `${nHid} tarjeta${nHid === 1 ? '' : 's'} oculta${nHid === 1 ? '' : 's'} · <a class="link" data-cards="show">mostrar todas</a> · ` : ''}<a class="link" data-cards="reset">volver al orden y tamaño originales</a></p>` : '';
  return envbar(d) + kpis + `<div class="tiles">${shown.join('')}</div>` + foot;
}

// Buscador y filtro de herdr (media/filter.js), entre el título de su tarjeta y la lista: no se va al bajar
const flt = herdrFilter({
  place: bar => { const h = app.querySelector('[data-card="hd"] > header'); if (h) h.after(bar); return !!h; },
  units: () => {
    const out = [];
    for (const x of app.querySelectorAll('[data-card="hd"] .item')) if (x.classList.contains('sub') && out.length) out[out.length - 1].kids.push(x); else out.push({ head: x, kids: [] });
    return out;
  },
  counter: () => { const el = app.querySelector('[data-card="hd"] h2 .n'); if (el) el.dataset.fmt = 'n/t'; return el; },
  saved: () => ui.flt = ui.flt || {}, save: () => save(), redraw: () => render(),
});

// ── Costos: histórico día a día, por mes y por modelo ───────────────────────────────────
function costos(d) {
  const u = d.uso || {}, cost = u.cost || {}, tok = ((u.agents || []).find(a => a.id === 'claude') || {}).days || (u.agents ? {} : u.days || {});  // solo Claude Code, como el costo
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const keys = Object.keys(cost).sort();
  if (!keys.length) return card('Costos', empty('Todavía no hay historia guardada.'));
  const first = fromIso(keys[0]);
  const sumRange = (from, to) => keys.filter(k => k >= iso(from) && k <= iso(to)).reduce((a, k) => a + cost[k], 0);
  const daysAgo = n => { const x = new Date(today); x.setDate(x.getDate() - n); return x; };
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const prevStart = new Date(today.getFullYear(), today.getMonth() - 1, 1), prevEnd = new Date(today.getFullYear(), today.getMonth(), 0);
  const thisMonth = sumRange(monthStart, today), prevMonth = sumRange(prevStart, prevEnd);
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  // proyección: promedio de los días completos del mes (sin hoy) por los días del mes
  const full = today.getDate() - 1, proj = full >= 3 ? (sumRange(monthStart, daysAgo(1)) / full) * daysInMonth : null;
  const last30 = sumRange(daysAgo(29), today), span30 = Math.min(30, Math.round((today - first) / 864e5) + 1);
  const prevPartial = first <= prevStart;
  const kpis = `<div class="kpis k5">
    ${kpi('Hoy', money(cost[iso(today)] || 0), 'en curso')}
    ${kpi('Últimos 7 días', money(sumRange(daysAgo(6), today)), `promedio ${money(sumRange(daysAgo(6), today) / 7)} por día`)}
    ${kpi(`${MESES_L[today.getMonth()][0].toUpperCase() + MESES_L[today.getMonth()].slice(1)}`, money(thisMonth), proj != null ? `proyección ≈ ${money(proj)}` : `${today.getDate()} de ${daysInMonth} días`)}
    ${kpi(MESES_L[prevStart.getMonth()][0].toUpperCase() + MESES_L[prevStart.getMonth()].slice(1), prevMonth ? money(prevMonth) : '—', prevMonth && !prevPartial ? `incompleto: desde el ${first.getDate()} ${MESES[first.getMonth()]}` : prevMonth ? 'mes completo' : 'sin historia')}
    ${kpi(`Promedio diario · ${span30} d`, money(last30 / span30), `${money(last30)} en total`)}
  </div>`;

  // Gráfico de barras: un día por barra; hoy va más claro porque sigue sumando
  const n = ui.range === 0 ? Math.max(7, Math.round((today - first) / 864e5) + 1) : ui.range;
  const series = [];
  for (let i = n - 1; i >= 0; i--) { const dt = daysAgo(i); series.push([dt, cost[iso(dt)] || 0]); }
  const mx = Math.max(...series.map(x => x[1]), 1);
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(mx))); return [1, 2, 2.5, 5, 10].map(m => m * p).find(v => v >= mx); })();
  const ticks = [0, nice / 2, nice];
  const W = Math.max(400, app.clientWidth - 44 - 30), H = 220, L = 52, B = 22, T = 8, pw = W - L - 8, ph = H - B - T, bw = pw / n;
  let svg = ticks.map(t => { const y = T + ph - t / nice * ph; return `<line x1="${L}" x2="${W - 8}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 8}" y="${y + 4}" class="ax" text-anchor="end">${t === 0 ? '$0' : money(t)}</text>`; }).join('');
  series.forEach(([dt, v], i) => {
    const h = v / nice * ph, x = L + i * bw, gap = Math.min(2, bw * 0.25), w = Math.max(1, bw - gap);
    const isToday = i === n - 1;
    const label = `${dt.getDate()} ${MESES[dt.getMonth()]}${isToday ? ' (hoy, en curso)' : ''}: ${money(v)}${tok[iso(dt)] ? ' · ' + human(tok[iso(dt)]) + ' tokens' : ''}`;
    svg += `<g class="b" data-tip="${esc(label)}"><rect x="${x}" y="${T}" width="${bw}" height="${ph}" class="hit"/>${v > 0 ? `<path class="bar${isToday ? ' today' : ''}" d="${roundTop(x + gap / 2, T + ph - Math.max(h, 1.5), w, Math.max(h, 1.5), Math.min(4, w / 2))}"/>` : ''}</g>`;
    const showLabel = n <= 31 ? (i % (n <= 14 ? 1 : 5) === 0 || isToday) : dt.getDate() === 1;
    if (showLabel) svg += `<text x="${x + bw / 2}" y="${H - 6}" class="ax" text-anchor="middle">${dt.getDate() === 1 || n <= 31 ? `${dt.getDate()} ${MESES[dt.getMonth()]}` : ''}</text>`;
  });
  const ranges = [[30, '30 días'], [90, '90 días'], [365, '1 año'], [0, 'Todo']];
  const chart = card('Costo por día', `<div class="chart"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Costo por día">${svg}</svg><div class="tip" hidden></div></div>`,
    { act: `<div class="seg">${ranges.map(([v, t]) => `<button class="${ui.range === v ? 'on' : ''}" data-range="${v}">${t}</button>`).join('')}</div>` });

  // Tabla por mes
  const months = new Map();
  for (const k of keys) {
    const m = k.slice(0, 7), e = months.get(m) || { cost: 0, tok: 0, days: 0 };
    e.cost += cost[k]; e.tok += tok[k] || 0; e.days += cost[k] > 0 ? 1 : 0; months.set(m, e);
  }
  const mmax = Math.max(...[...months.values()].map(e => e.cost), 1);
  let mt = '';
  for (const [m, e] of [...months].sort((a, b) => b[0] < a[0] ? -1 : 1)) {
    const [y, mo] = m.split('-').map(Number);
    mt += `<tr><td class="mes">${MESES[mo - 1]} ${y}${m === iso(today).slice(0, 7) ? '<div class="faint small">en curso</div>' : ''}</td>
      <td class="barc"><span class="hbar"><span style="width:${Math.max(1, e.cost / mmax * 100)}%"></span></span></td>
      <td class="num"><b>${money(e.cost)}</b></td><td class="num dim">${human(e.tok)}</td><td class="num dim">${esc(e.days)}</td><td class="num dim">${money(e.cost / Math.max(1, e.days))}</td></tr>`;
  }
  const monthly = card('Por mes', `<table class="tbl mtbl"><thead><tr><th>Mes</th><th></th><th class="num">Costo</th><th class="num">Tokens</th><th class="num" title="Días con uso">Días</th><th class="num" title="Promedio por día con uso">Prom./día</th></tr></thead><tbody>${mt}</tbody></table>`);

  // Por modelo (solo lo que sigue en las transcripciones de Claude Code: unos 30 días)
  const mm = (u.models && u.models['30']) || [], m7 = new Map(((u.models && u.models['7']) || []).map(x => [x[0], x[1]]));
  const tmax = Math.max(...mm.map(x => x[1]), 1);
  let md = '';
  for (const [name, c30] of mm) md += `<div class="item"><span class="nmc ell">${esc(name)}</span><span class="hbar barg"><span style="width:${Math.max(1, c30 / tmax * 100)}%"></span></span><span class="num dim w70">${money(m7.get(name) || 0)}</span><b class="num w70">${money(c30)}</b></div>`;
  const models = card('Por modelo', (md ? `<div class="item hd"><span class="nmc"></span><span class="barg"></span><span class="num w70">7 días</span><span class="num w70">30 días</span></div>` + md : empty('Sin datos.')));

  const note = `<p class="fine">Solo Claude Code: costo estimado con los precios de la API de Anthropic según los tokens que registra. Los demás agentes están en Uso → Por agente. No es la factura de tu plan: sirve para ver cuánto usas. Historia desde el ${first.getDate()} de ${MESES_L[first.getMonth()]} de ${first.getFullYear()}, guardada en ~/.local/share/panel/historia.json.</p>`;
  return kpis + chart + `<div class="grid two">${monthly}${models}</div>` + note;
}

function roundTop(x, y, w, h, r) {
  r = Math.max(0, Math.min(r, h, w / 2));
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

// ── Uso: diagrama de cuadritos y lo más usado ───────────────────────────────────────────
function uso(d) {
  const u0 = d.uso || { days: {}, skills: [], mcp: [] }, ags = u0.agents || [];
  // Filtro por agente: «Todos» suma Claude Code y los demás; uno solo muestra su propia serie
  const agSel = ags.length > 1 && ags.some(a => a.id === ui.ag) ? ags.find(a => a.id === ui.ag) : null;
  const u = { ...u0, days: agSel ? agSel.days : u0.days };
  const split = k => agSel || ags.length < 2 ? '' : ags.filter(a => a.days[k]).map(a => ` · ${a.name} ${human(a.days[k])}`).join('');
  const weeks = 53, today = new Date(); today.setHours(0, 0, 0, 0);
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
  for (let w = 0; w < weeks; w++) {
    const dt = new Date(start); dt.setDate(start.getDate() + 7 * w);
    if ((w === 0 || dt.getDate() <= 7) && w - lastW >= 3) { months += `<span style="grid-column:${w + 2}">${MESES[dt.getMonth()]}</span>`; lastW = w; }
  }
  ['lun', '', 'mié', '', 'vie', '', ''].forEach((t, i) => { grid += `<span class="dl" style="grid-row:${i + 2}">${t}</span>`; });
  for (const [dt, v, w, dd] of cells) if (v !== null) grid += `<i class="h${lvl(v)}" style="grid-column:${w + 2};grid-row:${dd + 2}" data-tip="${esc(`${dt.getDate()} ${MESES[dt.getMonth()]} ${dt.getFullYear()}: ${v ? human(v) + ' tokens' + split(iso(dt)) : 'sin uso'}`)}"></i>`;
  const tot = Object.values(u.days).reduce((a, b) => a + b, 0), act = Object.keys(u.days).length;
  const best = Object.entries(u.days).sort((a, b) => b[1] - a[1])[0];
  const filt = ags.length > 1 ? `<div class="seg"><button class="${agSel ? '' : 'on'}" data-ag="">Todos</button>${ags.map(a => `<button class="${agSel === a ? 'on' : ''}" data-ag="${esc(a.id)}">${esc(a.name)}</button>`).join('')}</div>` : '';
  const heat = card(`Tokens por día · último año${agSel ? ` · ${esc(agSel.name)}` : ''}`, `<div class="heatwrap"><div class="heat">${months}${grid}</div><div class="tip" hidden></div></div>
    <div class="legend"><span class="dim">${human(tot)} tokens en ${act} días${best ? ` · récord ${human(best[1])} el ${fromIso(best[0]).getDate()} ${MESES[fromIso(best[0]).getMonth()]}` : ''}</span><span class="r">menos ${[0, 1, 2, 3, 4].map(l => `<i class="h${l}"></i>`).join('')} más</span></div>`, { act: filt });
  const top = (title, rows, cls, note = '') => {
    if (!rows.length) return card(title, empty('Sin usos registrados.'), { note });
    const mx = Math.max(...rows.map(r => r[1]));
    return card(title, `<div class="item hd"><span class="nmc"></span><span class="barg"></span><span class="num w70">7 días</span><span class="num w70">30 días</span></div>` + rows.map(([n, c30, c7]) =>
      `<div class="item" title="${esc(n)}"><span class="nmc ell">${esc(n)}</span><span class="hbar barg ${esc(cls)}"><span style="width:${Math.max(2, c30 / mx * 100)}%"></span></span><span class="num dim w70">${esc(c7)}</span><b class="num w70">${esc(c30)}</b></div>`).join(''), { note });
  };
  return heat + porAgente(u0) + `<div class="grid two">${top('Skills más usadas', u.skills, 'p')}${top('Conectores más usados', u.mcp, 'b')}${top('Programas por terminal', u.sh || [], 'b',
    '<span title="Lo que el agente lanzó por la terminal en vez de un conector o una skill. «leer o buscar texto» junta grep, sed, cat, head…">qué hizo por shell ⓘ</span>')}</div>`;
}

// Comparación entre agentes: tokens de 7 y 30 días, su parte del total y el costo cuando se conoce
function porAgente(u) {
  const ags = u.agents || [];
  if (ags.length < 2) return '';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const desde = n => { const x = new Date(today); x.setDate(x.getDate() - (n - 1)); return iso(x); };
  const sum = (o, n) => Object.entries(o || {}).filter(([k]) => k >= desde(n)).reduce((a, [, v]) => a + v, 0);
  const rows = ags.map(a => ({ a, t7: sum(a.days, 7), t30: sum(a.days, 30),
    c30: a.id === 'claude' ? sum(u.cost, 30) : a.cost ? sum(a.cost, 30) : null })).sort((x, y) => y.t30 - x.t30);
  const tot = rows.reduce((s, r) => s + r.t30, 0) || 1, mx = Math.max(...rows.map(r => r.t30), 1);
  const costo = r => r.c30 == null ? '<span class="faint" title="Este agente no guarda su costo en el equipo">—</span>'
    : r.a.id === 'claude' ? `<span title="Estimado con los precios de la API de Anthropic">≈ ${money(r.c30)}</span>` : `<span title="Costo que informa ${esc(r.a.name)}">${money(r.c30)}</span>`;
  const body = `<table class="tbl"><thead><tr><th>Agente</th><th></th><th class="num">7 días</th><th class="num">30 días</th><th class="num" title="Parte de los tokens de los últimos 30 días">%</th><th class="num">Costo 30 d</th></tr></thead><tbody>`
    + rows.map(r => `<tr><td>${esc(r.a.name)}</td><td class="barc"><span class="hbar"><span style="width:${r.t30 ? Math.max(1, r.t30 / mx * 100) : 0}%"></span></span></td>
      <td class="num dim">${human(r.t7)}</td><td class="num"><b>${human(r.t30)}</b></td><td class="num dim">${Math.round(r.t30 / tot * 100)}%</td><td class="num">${costo(r)}</td></tr>`).join('')
    + '</tbody></table><p class="fine">Tokens que cada agente guarda en este equipo. Cada uno cuenta a su manera (con o sin caché), así que la comparación es aproximada.</p>';
  return card('Por agente', body);
}

// ── dibujo y eventos ────────────────────────────────────────────────────────────────────
function render() {
  if (dragCard || rsz || flt.busy) return;  // a mitad de un arrastre o de un cambio de tamaño: se dibuja al soltar
  const scroll = document.querySelector('main')?.scrollTop || 0;
  let body;
  if (ui.tab === 'config') body = settingsView();
  else if (ui.tab === 'inicio') body = onboardView();  // no depende de los datos: se ve aunque el panel aún no arranque
  else if (error && !data) body = `<div class="card"><p class="bad">${esc(error)}</p><p class="dim">Reintentando… también puedes usar ↻.</p></div>`;
  else if (!data && ui.tab !== 'config') {  // la primera lectura tarda unos segundos: la estructura con líneas de carga
    const sk = n => Array.from({ length: n }, (_, i) => `<div class="sk" style="width:${[90, 72, 84, 60, 78][i % 5]}%"></div>`).join('');
    body = `<div class="kpis k5">${['Sesiones trabajando', 'Costo hoy', 'Bloque 5 h', 'Semana', 'Tokens hoy'].map(t => kpi(t, '<div class="sk big"></div>', '<div class="sk"></div>')).join('')}</div>
      <div class="grid two">${card('herdr', sk(5))}${card('Sesiones de Claude Code', sk(5))}</div><p class="empty">Leyendo los registros de Claude Code…</p>`;
  }
  else body = (error ? `<p class="bad banner">${esc(error)}</p>` : '') + (data.partial && ui.tab !== 'resumen' ? card(ui.tab === 'costos' ? 'Costos' : 'Uso', '<div class="sk"></div><div class="sk" style="width:80%"></div><div class="sk" style="width:65%"></div><p class="dim">Calculando: leyendo los registros de Claude Code…</p>') : ui.tab === 'costos' ? costos(data) : ui.tab === 'uso' ? uso(data) : resumen(data));
  const inner = {};  // scroll interno de cada tarjeta, para no perderlo al actualizar
  document.querySelectorAll('.cbody[data-k]').forEach(b => { inner[b.dataset.k] = b.scrollTop; });
  flt.hold();
  app.innerHTML = header(data) + `<main>${body}</main>`;
  flt.apply(data);
  document.querySelectorAll('.cbody[data-k]').forEach(b => { if (inner[b.dataset.k]) b.scrollTop = inner[b.dataset.k]; });
  document.querySelector('main').scrollTop = scroll;
}

window.addEventListener('message', e => {
  const m = e.data;
  if (m.type === 'data') { const had = data && (data.agents || []).length; data = m.d; error = ''; if (ui.tab === 'inicio') { if (had !== (data.agents || []).length) render(); else updateTime(); } else if (ui.tab !== 'config') render(); else updateTime(); }
  if (m.type === 'prefs') { prefs = m.p; themeColors(prefs.colors); if (ui.tab !== 'config') render(); }
  if (m.type === 'config') { cfgState = m; if (ui.tab === 'config') renderSettings(); if (ui.tab === 'inicio') render(); }
  if (m.type === 'linear') { linearSum = m.s; if (ui.tab !== 'config') render(); }
  if (m.type === 'clickup') { clickupSum = m.s; if (ui.tab !== 'config') render(); }
  if (m.type === 'github') { githubSum = m.s; if (ui.tab !== 'config') render(); }
  if (m.type === 'error') { error = m.msg; render(); }
  if (m.type === 'tab' && m.tab) { ui.tab = m.tab; save(); render(); if (m.tab === 'config' || m.tab === 'inicio') vscode.postMessage({ type: 'getConfig' }); }
});

app.addEventListener('click', e => {
  const tab = e.target.closest('[data-tab]');
  if (tab) { ui.tab = tab.dataset.tab; save(); render(); document.querySelector('main').scrollTop = 0; if (ui.tab === 'config' || ui.tab === 'inicio') vscode.postMessage({ type: 'getConfig' }); return; }
  const ob = e.target.closest('[data-ob]');
  if (ob) { const v = ob.dataset.ob; ui.ob = v === 'next' ? (ui.ob || 0) + 1 : v === 'prev' ? Math.max(0, (ui.ob || 0) - 1) : Number(v); save(); render(); document.querySelector('main').scrollTop = 0; return; }
  if (e.target.closest('[data-done]')) { vscode.postMessage({ type: 'onboarded' }); ui.tab = 'resumen'; ui.ob = 0; save(); render(); document.querySelector('main').scrollTop = 0; return; }
  if ((ui.tab === 'config' || ui.tab === 'inicio') && settingsClick(e)) return;
  const ch = e.target.closest('[data-ch]'), cs = e.target.closest('[data-cards]');
  if (ch) { cardsUi().hidden.push(ch.dataset.ch); save(); render(); return; }
  if (cs) { if (cs.dataset.cards === 'show') cardsUi().hidden = []; else ui.cards = { order: [], size: {}, hidden: [] }; save(); render(); return; }
  const rg = e.target.closest('[data-range]');
  if (rg) { ui.range = Number(rg.dataset.range); save(); render(); return; }
  const ag = e.target.closest('[data-ag]');
  if (ag) { ui.ag = ag.dataset.ag || ''; save(); render(); return; }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  e.stopPropagation();
  const { act, id, name, text, pane } = a.dataset;
  if (act === 'copy') vscode.postMessage({ type: 'copy', text });
  else if (act === 'detail') vscode.postMessage({ type: 'detail', id });
  else if (act === 'linearOpen') vscode.postMessage({ type: 'linearOpen', url: text });
  else if (act === 'clickupOpen') vscode.postMessage({ type: 'clickupOpen', url: text });
  else if (act === 'githubOpen') vscode.postMessage({ type: 'githubOpen', url: text });
  else if (act === 'session' || act === 'agent') vscode.postMessage({ type: act, id, name });
  else if (act === 'herdr') vscode.postMessage({ type: 'herdr', name, pane });
  else if (act === 'herdrFind') flt.toggle();
  else if (act === 'herdrFilter') flt.menuToggle();
  else if (act === 'herdrRemove') vscode.postMessage({ type: 'herdrRemove', name });
  else vscode.postMessage({ type: act });  // linear, linearKey, terminal, procs, refresh
});

// Mover tarjetas: se arrastran por su encabezado y caen antes o después de la tarjeta destino
let dragCard = null;
app.addEventListener('dragstart', e => {
  const h = e.target.closest && e.target.closest('.card[data-card] > header'); if (!h) return;
  dragCard = h.parentElement.dataset.card; h.parentElement.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragCard);
});
app.addEventListener('dragover', e => {
  if (!dragCard) return;
  const c = e.target.closest('.card[data-card]'); if (!c || c.dataset.card === dragCard) return;
  e.preventDefault();
  const r = c.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
  document.querySelectorAll('.card.drop-b, .card.drop-a').forEach(x => x.classList.remove('drop-b', 'drop-a'));
  c.classList.add(after ? 'drop-a' : 'drop-b');
});
app.addEventListener('drop', e => {
  if (!dragCard) return;
  const c = e.target.closest('.card[data-card]'); e.preventDefault();
  if (c && c.dataset.card !== dragCard) {
    const keys = [...document.querySelectorAll('.tiles > .card[data-card]')].map(x => x.dataset.card).filter(k => k !== dragCard);
    keys.splice(keys.indexOf(c.dataset.card) + (c.classList.contains('drop-a') ? 1 : 0), 0, dragCard);
    const rest = cardsUi().order.filter(k => !keys.includes(k));  // ocultas o ausentes conservan su lugar relativo al final
    cardsUi().order = [...keys, ...rest]; save();
  }
});
app.addEventListener('dragend', () => {
  dragCard = null;
  document.querySelectorAll('.card.dragging, .card.drop-b, .card.drop-a').forEach(x => x.classList.remove('dragging', 'drop-b', 'drop-a'));
  render();
});

// Cambiar el tamaño: se arrastra la esquina inferior derecha; el ancho va en columnas y el alto en filas de la grilla
let rsz = null;
app.addEventListener('pointerdown', e => {
  const h = e.target.closest('[data-rsz]'); if (!h) return;
  e.preventDefault();
  const c = h.closest('.card'), g = c.parentElement, gs = getComputedStyle(g);
  const cols = gs.gridTemplateColumns.split(' ').length, colW = (g.clientWidth - GAP * (cols - 1)) / cols;
  const [w0, h0] = cardSize(h.dataset.rsz);
  rsz = { k: h.dataset.rsz, c, x: e.clientX, y: e.clientY, w0: Math.min(w0, cols), h0, cols, colW, w: w0, h: h0 };
  h.setPointerCapture(e.pointerId); c.classList.add('resizing'); document.body.classList.add('rsz-on');
});
app.addEventListener('pointermove', e => {
  if (!rsz) return;
  const w = Math.max(1, Math.min(rsz.cols, Math.round(rsz.w0 + (e.clientX - rsz.x) / (rsz.colW + GAP))));
  const h = Math.max(3, Math.min(16, Math.round(rsz.h0 + (e.clientY - rsz.y) / (ROW + GAP))));
  if (w !== rsz.w || h !== rsz.h) { rsz.w = w; rsz.h = h; rsz.c.style.setProperty('--w', w); rsz.c.style.setProperty('--h', h); }
});
const endRsz = () => {
  if (!rsz) return;
  const { k, w, h, c } = rsz; rsz = null;
  c.classList.remove('resizing'); document.body.classList.remove('rsz-on');
  const d = CARD_DEF[k] || [];
  if (w === d[0] && h === d[1]) delete cardsUi().size[k]; else cardsUi().size[k] = [w, h];
  save(); render();
};
app.addEventListener('pointerup', endRsz);
app.addEventListener('pointercancel', endRsz);
app.addEventListener('dblclick', e => { const h = e.target.closest('[data-rsz]'); if (h) { delete cardsUi().size[h.dataset.rsz]; save(); render(); } });

// Tooltip de las barras y los cuadritos
app.addEventListener('mousemove', e => {
  const host = e.target.closest('.chart, .heatwrap'); const tip = host && host.querySelector('.tip');
  document.querySelectorAll('.tip').forEach(t => { if (t !== tip) t.hidden = true; });
  if (!tip) return;
  const el = e.target.closest('[data-tip]');
  document.querySelectorAll('.b.hov').forEach(x => x !== el && x.classList.remove('hov'));
  if (!el) { tip.hidden = true; return; }
  el.classList.add('hov');
  tip.textContent = el.dataset.tip; tip.hidden = false;
  const r = host.getBoundingClientRect(), tw = tip.offsetWidth;
  tip.style.left = Math.min(r.width - tw - 4, Math.max(4, e.clientX - r.left - tw / 2)) + 'px';
  tip.style.top = Math.max(0, e.clientY - r.top - 38) + 'px';
});
app.addEventListener('mouseleave', () => document.querySelectorAll('.tip').forEach(t => { t.hidden = true; }), true);

let resizeT;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (data && ui.tab === 'costos') render(); }, 120); });

// Solo la hora del encabezado (en Configuración no se redibuja todo, para no interrumpir lo que se edita)
function updateTime() {
  const u = document.querySelector('.upd');
  if (u && data) u.textContent = `actualizado ${new Date(data.t * 1000).toLocaleTimeString('es-CL')}`;
}

render();
vscode.postMessage({ type: 'ready' });
if (ui.tab === 'config' || ui.tab === 'inicio') vscode.postMessage({ type: 'getConfig' });
