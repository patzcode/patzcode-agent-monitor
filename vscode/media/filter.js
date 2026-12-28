// Buscador y filtro de la lista de herdr: el mismo código para la vista lateral y la tarjeta del Resumen.
// En reposo hay dos botones en el título (button()): la lupa abre la línea de búsqueda (toggle()) y el embudo, un desplegable
// de estados y sesiones (menuToggle()) que flota sobre la lista. Cada uno se abre solo; la barra se ve mientras alguno esté abierto.
// La lista se redibuja con cada lectura (cada 3 s) y la barra no: hold() la saca antes del innerHTML y apply() la vuelve
// a poner con su foco y su cursor, y oculta las filas que no tocan antes de que se pinten.
//
// units(): [{ box?, head, kids }], una por sesión, con la fila de la sesión y las de sus agentes.
//   data-h  nombre de la sesión     data-st  estados: «ok» trabajando · «warn» esperando
// eslint-disable-next-line no-unused-vars
function herdrFilter({ place, units, counter, saved, save, redraw }) {
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const STATES = [['', 'Todos'], ['ok', 'Trabajando'], ['warn', 'Esperando']];
  let draft = null, q = '', words = [], names = [], cnt = {}, mq = '', first = null, empty = false, focus = null, composing = false;

  const LUPA = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  const bar = document.createElement('div');
  const EMBUDO = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M2 4h12M4.5 8h7M6.5 12h3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  bar.className = 'fbar'; bar.hidden = true;
  bar.innerHTML = `<div class="fline"><label class="fq"><input type="text" spellcheck="false" autocomplete="off" placeholder="Buscar agente o sesión" aria-label="Buscar agente o sesión de herdr" title="Enter abre el primer resultado · Esc limpia y cierra"><button class="fx" hidden title="Limpiar (Esc)" aria-label="Limpiar">×</button></label></div><div class="fmenu" hidden><div class="fseg" role="group" aria-label="Estado"></div><div class="fmh"><span class="fmt">Sesiones</span><span class="fmn dim"></span><span class="fsel"><a class="link" data-sel="all">Todas</a> · <a class="link" data-sel="none">Ninguna</a></span></div><label class="fq fmq"><input type="text" spellcheck="false" autocomplete="off" placeholder="Buscar sesión" aria-label="Buscar sesión en el filtro"></label><div class="fcs" role="group" aria-label="Sesiones"></div><div class="fmf"><button class="fbt" data-ap="0" title="Cerrar sin cambiar el filtro (Esc)">Cancelar</button><button class="fbt fpri" data-ap="1" title="Aplicar el filtro a la lista (Enter)">Aplicar</button></div></div><div class="fnote dim" hidden></div>`;
  const $ = s => bar.querySelector(s), input = $('input'), menu = $('.fmenu'), line = $('.fline'), note = $('.fnote');
  const mseg = $('.fseg'), mlist = $('.fcs'), mfind = $('.fmq'), mqi = $('.fmq input'), mnum = $('.fmn');
  line.hidden = true;
  const show = () => { bar.hidden = line.hidden && menu.hidden && !empty; };  // con todo cerrado, solo si la lista quedó vacía

  const hiddenH = () => (saved().hh || []).filter(n => names.includes(n));  // las que ya no existen no cuentan
  const set = (k, v) => { const s = saved(); if (v && v.length) s[k] = v; else delete s[k]; save(); redraw(); };
  const put = (el, html) => { if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; return true; } return false; };

  // Desplegable: estado arriba; abajo, las sesiones en una lista con casillas que crece con scroll, con su propio buscador
  // cuando son más de 6 y «Todas · Ninguna» para no marcar de a una
  function drawMenu() {
    if (menu.hidden) return;
    const { st, hh } = draft, a = menu.contains(document.activeElement) ? document.activeElement.dataset : null;
    mfind.hidden = names.length <= 6; if (mfind.hidden && mq) { mq = ''; mqi.value = ''; }
    const w = norm(mq).split(/\s+/).filter(Boolean), vis = names.filter(n => w.every(x => norm(n).includes(x)));
    mnum.textContent = `${names.length - hh.length} de ${names.length}`;
    let changed = put(mseg, STATES.map(([v, l]) => `<button data-f="st" data-v="${v}" aria-pressed="${st === v}">${l}</button>`).join(''));
    changed = put(mlist, vis.map(n => `<label class="fc"><input type="checkbox" data-f="hh" data-v="${esc(n)}"${hh.includes(n) ? '' : ' checked'}><span class="fcn" title="${esc(n)}">${esc(n)}</span><span class="dim">${cnt[n] || 0}</span></label>`).join('')
      || `<div class="dim fce">Ninguna sesión con «${esc(mq)}».</div>`) || changed;
    const same = st === (saved().st || '') && hh.length === hiddenH().length && hh.every(n => hiddenH().includes(n));
    $('[data-ap="1"]').disabled = same;
    if (changed && a && a.f) { const el = [...menu.querySelectorAll('[data-f]')].find(x => x.dataset.f === a.f && x.dataset.v === a.v); if (el) el.focus({ preventScroll: true }); }
  }
  mqi.addEventListener('input', () => { mq = mqi.value; drawMenu(); });

  function search() { const v = input.value; q = v.trim(); words = norm(q).split(/\s+/).filter(Boolean); $('.fx').hidden = !v; redraw(); }
  const clear = () => { input.value = ''; search(); };

  input.addEventListener('compositionstart', () => { composing = true; });  // a mitad de una tilde no se redibuja
  input.addEventListener('compositionend', () => { composing = false; search(); });
  input.addEventListener('input', () => { if (!composing) search(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); if (input.value) clear(); else toggle(false); }
    if (e.key === 'Enter' && !composing && q && first && first.isConnected) { first.click(); toggle(false); }
  });
  bar.addEventListener('click', e => {
    e.stopPropagation();  // la barra está dentro de la lista, que tiene sus propios clics
    if (e.target.closest('.fx')) { clear(); input.focus(); return; }
    if (e.target.closest('[data-none]')) { const s = saved(); delete s.st; delete s.hh; save(); redraw(); return; }
    const sel = e.target.closest('[data-sel]');
    if (sel) { draft.hh = sel.dataset.sel === 'all' ? [] : names.slice(); drawMenu(); return; }
    const b = e.target.closest('button[data-f="st"]'); if (b) { draft.st = b.dataset.v; drawMenu(); return; }
    const ap = e.target.closest('[data-ap]'); if (ap) { if (ap.dataset.ap === '1') commit(); else menuToggle(false); }
  });
  document.addEventListener('click', e => {  // desplegable: un clic fuera lo cierra (el embudo ya lo hace solo)
    if (!menu.hidden && !bar.contains(e.target) && !e.target.closest('[data-act="herdrFilter"]')) menuToggle(false);
  });
  menu.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); menuToggle(false); }
    if (e.key === 'Enter' && !e.target.closest('button, a')) { e.preventDefault(); commit(); }
  });
  bar.addEventListener('change', e => {
    const c = e.target; if (c.type !== 'checkbox') return;
    const hh = draft.hh.filter(n => n !== c.dataset.v);
    draft.hh = c.checked ? hh : [...hh, c.dataset.v]; drawMenu();  // borrador: la lista no cambia hasta «Aplicar»
  });

  function filtro() {
    const st = saved().st, hh = hiddenH();
    return [st ? `solo ${st === 'ok' ? 'trabajando' : 'esperando'}` : '', hh.length ? `${hh.length} ${hh.length === 1 ? 'sesión oculta' : 'sesiones ocultas'}` : ''].filter(Boolean).join(' · ');
  }
  // La lupa y el embudo del título; el embudo en azul si hay un filtro puesto, para que se note con el menú cerrado
  function button(d) {
    if (d) { const on = (d.herdr || []).filter(h => h.running); names = on.map(h => h.name); cnt = Object.fromEntries(on.map(h => [h.name, (h.agents || []).length])); }
    const f = filtro();
    return names.length ? `<button class="addbtn fbtn" data-act="herdrFind" aria-expanded="${!line.hidden}" title="Buscar agente o sesión" aria-label="Buscar agente o sesión">${LUPA}</button>`
      + `<button class="addbtn fbtn${f ? ' on' : ''}" data-act="herdrFilter" aria-expanded="${!menu.hidden}" title="Filtrar por estado o sesión${f ? ` · filtro: ${f}` : ''}" aria-label="Filtrar agentes">${EMBUDO}</button>` : '';
  }
  function toggle(on = line.hidden) {
    line.hidden = !on;
    if (!on) input.value = '';
    show(); search();
    if (on) input.focus({ preventScroll: true });
  }
  // Lo que se marca en el desplegable queda en borrador (draft) y la lista no se mueve hasta «Aplicar»; cerrar lo descarta
  function commit() {
    const s = saved();
    if (draft.st) s.st = draft.st; else delete s.st;
    if (draft.hh.length) s.hh = draft.hh; else delete s.hh;
    save(); menuToggle(false);
  }
  function menuToggle(on = menu.hidden) {
    if (on) draft = { st: saved().st || '', hh: hiddenH() };
    menu.hidden = !on; show(); drawMenu(); redraw();
    if (on) { const b = menu.querySelector('[aria-pressed="true"]'); if (b) b.focus({ preventScroll: true }); }
  }

  function hold() {
    const a = document.activeElement;
    focus = a && bar.contains(a) ? { a, s: a.type === 'text' ? [a.selectionStart, a.selectionEnd] : null } : null;
    bar.remove();
  }
  function apply(d) {
    { const on = ((d && d.herdr) || []).filter(h => h.running); names = on.map(h => h.name); cnt = Object.fromEntries(on.map(h => [h.name, (h.agents || []).length])); }
    if (!names.length || !place(bar)) return;
    if (focus && bar.hidden) focus = null;
    if (focus) { focus.a.focus({ preventScroll: true }); if (focus.s) focus.a.setSelectionRange(...focus.s); focus = null; }
    const st = saved().st || '', hh = hiddenH();
    const hit = t => words.every(w => t.includes(w)), is = x => !st || (x.dataset.st || '').split(' ').includes(st);
    let n = 0, act = 0; first = null;
    if (words.length || st || hh.length) for (const u of units()) {
      const ht = norm(u.head.textContent), all = hit(ht), away = hh.includes(u.head.dataset.h);
      let kids = 0;
      for (const k of u.kids) {
        const on = !away && is(k) && (all || hit(`${ht} ${norm(k.textContent)}`));  // «labs2 billing»: sesión y agente
        k.hidden = !on;
        if (on) { kids++; if (words.length && !all && !first) first = k; }
      }
      const on = !away && (kids > 0 || (all && is(u.head)));
      (u.box || u.head).hidden = !on;
      if (on) { n++; if (names.includes(u.head.dataset.h)) act++; if (words.length && all && !first) first = u.head; }
    } else n = -1;  // sin buscar ni filtrar: el título queda como viene
    const el = n >= 0 && counter(), all = d.herdr.length;
    if (el) {  // el número del título sigue contando sesiones activas, pero solo las que quedan a la vista
      el.innerHTML = `<span class="fcount" title="${act} de ${names.length} sesiones activas a la vista (${all} en total)">${el.dataset.fmt.replace('n', act).replace('t', all)}</span>`;
    }
    if (first) first.classList.add('ffirst');
    const f = filtro();
    put(note, [n ? '' : words.length ? `Nada coincide con «${esc(q)}».` : st ? `Ningún agente ${st === 'ok' ? 'trabajando' : 'esperando'}.` : '', f ? `Filtro: ${f} <a class="link" data-none="1">quitar</a>` : ''].filter(Boolean).join(' '));
    note.hidden = !note.innerHTML;
    empty = !n; show();  // la nota se ve aunque la lupa y el menú estén cerrados: si el filtro deja la lista vacía, se dice por qué
    drawMenu();
  }
  return { hold, apply, button, toggle, menuToggle, get q() { return q; }, get busy() { return composing; } };
}

// Colores (panel360.colors): «theme» usa el color de enlace del tema como acento; «brand», el azul acero de Panel 360.
// Si el acento del tema se lee mal sobre el fondo (menos de 3:1), se vuelve al azul acero aunque se haya elegido el tema.
let colorMode = 'theme';
// eslint-disable-next-line no-unused-vars
function themeColors(mode) {
  if (mode) colorMode = mode;
  if (!document.body) return;
  const css = getComputedStyle(document.body);
  const rgb = v => { const m = String(v).trim().match(/^#([0-9a-f]{6})/i) || String(v).trim().match(/^#([0-9a-f])([0-9a-f])([0-9a-f])\b/i);
    if (!m) { const r = String(v).match(/rgba?\(([^)]+)\)/); return r ? r[1].split(',').slice(0, 3).map(Number) : null; }
    const h = m.length === 2 ? m[1] : m.slice(1, 4).map(x => x + x).join('');
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
  const lum = c => { const [r, g, b] = c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (x, y) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
  const a = rgb(css.getPropertyValue('--vscode-textLink-foreground'));
  const fondos = ['--vscode-sideBar-background', '--vscode-editor-background'].map(k => rgb(css.getPropertyValue(k))).filter(Boolean);
  const legible = !!a && fondos.length > 0 && fondos.every(f => ratio(a, f) >= 3);  // vista lateral y pestaña del panel
  document.body.classList.toggle('own', colorMode === 'brand' || !legible);
}
// VS Code pone las variables del tema en el style de <html>: al cambiar de tema se vuelve a mirar si el acento se lee
new MutationObserver(() => themeColors()).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
if (document.body) themeColors(); else document.addEventListener('DOMContentLoaded', () => themeColors());
