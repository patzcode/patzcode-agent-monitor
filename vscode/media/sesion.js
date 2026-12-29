// Detalle de una sesión de Claude Code: contexto, tokens, costo y herramientas. Solo cifras y nombres (los manda
// panel.py en sessions[].detail); nunca el texto de los mensajes.
'use strict';
const vscode = acquireVsCodeApi();
const app = document.getElementById('app');
const bodyState = (() => { try { return JSON.parse(document.body.dataset.state || '{}'); } catch (_) { return {}; } })();
let sid = (vscode.getState() || {}).id || bodyState.id, prefs = { warn: 60, bad: 85 }, last = null, shownName = '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = c => c >= 1000 ? '$' + Math.round(c).toLocaleString('en-US') : c >= 100 ? '$' + Math.round(c) : '$' + (c || 0).toFixed(2);
const human = n => n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'k' : esc(n || 0);
const num = n => Number(n || 0).toLocaleString('es-CL');
const hm = sec => sec >= 3600 ? `${Math.floor(sec / 3600)} h ${Math.round(sec % 3600 / 60)} min` : `${Math.round(sec / 60)} min`;
const level = p => p < prefs.warn ? 'norm' : p < prefs.bad ? 'warn' : 'bad';
const kblk = p => `<span class="kblk" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => { const f = Math.max(0, Math.min(1, p / 10 - i)); return `<i class="${f >= .999 ? level(p) : f > 0 ? level(p) + ' half' : ''}"></i>`; }).join('')}</span>`;
const kpi = (label, value, sub = '', cls = '', aux = '', tip = '') => `<div class="kpi ${cls}"${tip ? ` title="${esc(tip)}"` : ''}><div class="kl">${label}</div><div class="kvr"><div class="kv">${value}</div>${aux}</div><div class="ks">${sub}</div></div>`;
const card = (title, body, note = '') => `<section class="card"><header><h2>${title}</h2>${note ? `<span class="note">${note}</span>` : ''}</header><div class="cbody" style="padding:8px 14px 10px">${body}</div></section>`;
const STATUS = { busy: ['ok', '●', 'trabajando'], shell: ['ok', '●', 'ejecutando comando'], waiting: ['warn', '◉', 'esperando'], idle: ['dim', '○', 'inactiva'] };
const KIND_TIP = { Terminal: 'Bash y su salida: comandos de la terminal', Archivos: 'Read, Edit, Write, Glob, Grep', Conectores: 'Herramientas de servidores MCP',
  Skills: 'Skills invocadas', Subagentes: 'Agentes que lanzó', Web: 'WebFetch y WebSearch', Otras: 'Preguntas, tareas, búsqueda de herramientas…' };
// mcp__claude_ai_Firecrawl__firecrawl_search → «Firecrawl · firecrawl_search»
const toolName = n => { const m = /^mcp__(.+?)__(.+)$/.exec(n); return m ? `${m[1].replace(/^claude_ai_/, '').replace(/^plugin_[^_]+_/, '').replace(/_/g, ' ')} · ${m[2]}` : n; };

function bars(rows, tip = {}) {
  if (!rows || !rows.length) return '<p class="faint" style="margin:4px 0">Sin usos todavía.</p>';
  const mx = Math.max(...rows.map(r => r[1])), tot = rows.reduce((a, r) => a + r[1], 0);
  return rows.map(([n, c]) => `<div class="item" title="${esc(tip[n] || n)}"><span class="nmc ell">${esc(n)}</span><span class="hbar barg"><span style="width:${Math.max(2, c / mx * 100)}%"></span></span><span class="num dim w70">${c * 100 / tot < 1 ? '&lt;1' : Math.round(c * 100 / tot)}%</span><b class="num w70">${num(c)}</b></div>`).join('');
}

// Llega un paquete cada pocos segundos: se redibuja solo si cambió algo de esta sesión, y sin perder el scroll
let drawn = '';
function render() {
  const x = last && last.sessions.find(s => s.id === sid);
  const key = JSON.stringify([!!last, x, prefs]);
  if (key === drawn) return;
  drawn = key;
  const m0 = app.querySelector('main'), top = m0 ? m0.scrollTop : 0;
  draw(x);
  const m1 = app.querySelector('main'); if (m1) m1.scrollTop = top;
}
function draw(x) {
  if (!x) { app.innerHTML = `<main><p class="empty">${last ? 'Esta sesión se cerró. Su historial sigue en Claude Code: retómala con <span class="mono">claude --resume</span>.' : 'Leyendo la sesión…'}</p></main>`; return; }
  if (x.name !== shownName) { shownName = x.name; vscode.postMessage({ type: 'title', name: x.name }); }
  const d = x.detail || {}, t = d.tok || [0, 0, 0, 0, 0, 0], sb = d.sub || [0, 0, 0, 0, 0, 0];
  const [cls, ico, txt0] = STATUS[x.status] || ['dim', '○', x.status];
  const txt = x.status === 'waiting' && x.waiting_for ? `esperando ${x.waiting_for}` : txt0;
  const sum = i => t[i] + sb[i], inTot = sum(0) + sum(2) + sum(3);
  const cachePct = inTot ? Math.round(sum(3) * 100 / inTot) : null;
  const pct = d.pct, model = d.model_name || d.model || '?';
  const ctxTip = d.exact ? `Lo que ocupa la conversación en la ventana de ${human(d.size)} tokens del modelo, según la barra de estado de Claude Code (hace ${d.age || 0} s).`
    : `Estimado con la última respuesta (ventana de ${human(d.size)}). Conecta la barra de estado en Configuración para el valor exacto.`;
  const head = `<header class="top"><div class="brand"><div><h1>${esc(x.name)}</h1>
    <div class="who"><span class="${esc(cls)}">${ico} ${esc(txt)}</span> · ${esc(x.quiet)} · ${esc(model)}${d.effort ? ` · esfuerzo ${esc(d.effort)}` : ''} · <span class="mono">${esc(x.cwd)}</span>${x.version ? ` · v${esc(x.version)}` : ''}</div></div></div>
    <div class="actions"><button data-act="session" title="Abrir su panel en herdr o su terminal">Ir a la sesión</button><button data-act="copy" data-text="${esc(x.resume)}" title="${esc(x.resume)}">⧉ Comando para retomarla</button></div></header>`;
  const kp = `<div class="kpis">
    ${kpi('Contexto', pct != null ? `${esc(pct)}%` : '—', `${human(d.ctx)} de ${human(d.size)}${d.exact ? '' : ' · estimado'}`, pct != null ? (level(pct) === 'norm' ? '' : level(pct)) : '', pct != null ? kblk(pct) : '', ctxTip)}
    ${kpi('Costo de la sesión', money(t[4] + sb[4]), `hoy ${money(x.cost_today)} · subagentes ${money(sb[4])}`, '', '', 'Estimado con los precios de la API, desde que se abrió la sesión')}
    ${kpi('Tokens', human(inTot + sum(1)), `salida ${human(sum(1))}${cachePct != null ? ` · caché ${cachePct}%` : ''}`, '', '', 'Entrada + salida + caché, sesión y subagentes')}
    ${kpi('Respuestas', num(t[5] + sb[5]), `${num(d.n_sub || 0)} subagente${d.n_sub === 1 ? '' : 's'}${d.api_s ? ` · ${hm(d.api_s)}` : ''}`, '', '', d.api_s ? `El modelo estuvo respondiendo ${hm(d.api_s)} en total` : '')}
    ${d.lines ? kpi('Líneas', `<span class="ok">+${num(d.lines[0])}</span> <span class="bad">−${num(d.lines[1])}</span>`, 'agregadas y quitadas', '', '', 'Según la barra de estado de Claude Code') : ''}</div>`;
  const row = (n, v, b = false) => `<tr${b ? ' style="font-weight:600"' : ''}><td>${n}</td>${[0, 1, 2, 3].map(i => `<td class="num">${human(v[i])}</td>`).join('')}<td class="num amt">${money(v[4])}</td></tr>`;
  const tokens = card('Tokens', `<table class="tbl"><thead><tr><th></th><th class="num">Entrada</th><th class="num">Salida</th><th class="num" title="Contexto que se guardó en caché (cuesta un poco más que la entrada)">Caché escrita</th><th class="num" title="Contexto leído de caché (mucho más barato)">Caché leída</th><th class="num">Costo</th></tr></thead>
    <tbody>${row('Sesión principal', t)}${d.n_sub ? row(`Subagentes (${esc(d.n_sub)})`, sb) + row('Total', [0, 1, 2, 3, 4].map(sum), true) : ''}</tbody></table>`,
    cachePct != null ? `<span title="De toda la entrada, cuánto se leyó de caché. Más es más barato.">${cachePct}% de la entrada vino de caché</span>` : '');
  const kinds = card('Herramientas por tipo', bars(d.kinds, KIND_TIP), 'usos');
  const tools = card('Herramientas más usadas', bars((d.tools || []).map(([n, c]) => [toolName(n), c])), 'usos');
  const sh = card('Por terminal', bars(d.sh, { 'leer o buscar texto': 'grep, sed, cat, head, tail, ls, find…: lo que harían Read o Grep' }),
    '<span title="Programas que lanzó por la terminal. Si ves gh, curl o aws seguido, quizá un conector lo haría mejor.">qué hizo por shell ⓘ</span>');
  const mcp = card('Conectores', bars(d.mcp), 'usos');
  const ags = (x.agents || []).length ? card('Subagentes corriendo', x.agents.map(a => `<div class="item"><span class="${a.state === 'esperando shell' ? 'warn' : 'ok'}">${a.state === 'esperando shell' ? '◷' : '▶'}</span><span class="nmc ell"><span class="blue">${esc(a.type)}</span> <span class="dim">${esc(a.desc)}</span></span><span class="num dim">${money(a.cost)}</span></div>`).join('')) : '';
  app.innerHTML = head + `<main>${kp}${tokens}<div class="cols2"><div>${kinds}${sh}</div><div>${tools}${mcp}</div></div>${ags}
    <p class="faint" style="font-size:.85em">Solo cifras y nombres de herramientas, leídos en este equipo del historial de Claude Code. No se muestra ni se envía el contenido de los mensajes.</p></main>`;
}

window.addEventListener('message', e => {
  const m = e.data;
  if (m.type === 'prefs') { prefs = m.p; if (typeof themeColors === 'function') themeColors(prefs.colors); render(); }
  if (m.type === 'data') { last = m.d; render(); }
  if (m.type === 'show') { sid = m.id; vscode.setState({ id: sid }); render(); }
});
app.addEventListener('click', e => {
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.dataset.act === 'session') vscode.postMessage({ type: 'session', id: sid });
  if (a.dataset.act === 'copy') vscode.postMessage({ type: 'copy', text: a.dataset.text });
});
vscode.setState({ id: sid });
vscode.postMessage({ type: 'ready' });
