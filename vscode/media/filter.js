// Buscador y filtro de la lista de herdr: el mismo código para la vista lateral y la tarjeta del Resumen.
// En reposo solo hay una lupa en el título (button()); la línea de búsqueda aparece al tocarla (toggle()).
// La lista se redibuja con cada lectura (cada 3 s) y la barra no: hold() la saca antes del innerHTML y apply() la vuelve
// a poner con su foco y su cursor, y oculta las filas que no tocan antes de que se pinten.
//
// units(): [{ box?, head, kids }], una por sesión, con la fila de la sesión y las de sus agentes.
//   data-h  nombre de la sesión     data-st  estados: «ok» trabajando · «warn» esperando
// eslint-disable-next-line no-unused-vars
function herdrFilter({ place, units, counter, saved, save, redraw }) {
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const STATES = [['', 'Todos'], ['ok', 'Trabajando'], ['warn', 'Esperando']];
  let q = '', words = [], names = [], first = null, focus = null, composing = false;

  const LUPA = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  const bar = document.createElement('div');
  bar.className = 'fbar'; bar.hidden = true;
  bar.innerHTML = `<div class="fline"><label class="fq"><input type="text" spellcheck="false" autocomplete="off" placeholder="Buscar agente o sesión" aria-label="Buscar agente o sesión de herdr" title="Enter abre el primer resultado · Esc limpia y cierra"><button class="fx" hidden title="Limpiar (Esc)" aria-label="Limpiar">×</button></label><button class="fb" aria-expanded="false" title="Elegir qué agentes y sesiones se muestran" aria-label="Filtro"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 4h12M4.5 8h7M6.5 12h3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg></button></div><div class="fmenu" hidden></div><div class="fnote dim" hidden></div>`;
  const $ = s => bar.querySelector(s), input = $('input'), menu = $('.fmenu'), btn = $('.fb'), note = $('.fnote');

  const hiddenH = () => (saved().hh || []).filter(n => names.includes(n));  // las que ya no existen no cuentan
  const set = (k, v) => { const s = saved(); if (v && v.length) s[k] = v; else delete s[k]; save(); redraw(); };
  const put = (el, html) => { if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; return true; } return false; };

  function drawMenu() {
    if (menu.hidden) return;
    const st = saved().st || '', hh = hiddenH(), a = menu.contains(document.activeElement) ? document.activeElement.dataset : null;
    const changed = put(menu, `<div class="fseg" role="group" aria-label="Estado">${STATES.map(([v, l]) => `<button data-f="st" data-v="${v}" aria-pressed="${st === v}">${l}</button>`).join('')}</div>`
      + `<div class="fcs" role="group" aria-label="Sesiones">${names.map(n => `<label class="fc" title="${hh.includes(n) ? 'Mostrar' : 'Ocultar'} ${esc(n)}"><input type="checkbox" data-f="hh" data-v="${esc(n)}"${hh.includes(n) ? '' : ' checked'}><span>${esc(n)}</span></label>`).join('')}</div>`);
    if (changed && a) { const el = [...menu.querySelectorAll('[data-f]')].find(x => x.dataset.f === a.f && x.dataset.v === a.v); if (el) el.focus({ preventScroll: true }); }
  }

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
    if (e.target.closest('.fb')) { menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', !menu.hidden); drawMenu(); return; }
    if (e.target.closest('[data-none]')) { const s = saved(); delete s.st; delete s.hh; save(); redraw(); return; }
    const b = e.target.closest('button[data-f="st"]'); if (b) set('st', b.dataset.v);
  });
  bar.addEventListener('change', e => {
    const c = e.target; if (c.type !== 'checkbox') return;
    const hh = hiddenH().filter(n => n !== c.dataset.v);
    set('hh', c.checked ? hh : [...hh, c.dataset.v]);
  });

  function filtro() {
    const st = saved().st, hh = hiddenH();
    return [st ? `solo ${st === 'ok' ? 'trabajando' : 'esperando'}` : '', hh.length ? `${hh.length} ${hh.length === 1 ? 'sesión oculta' : 'sesiones ocultas'}` : ''].filter(Boolean).join(' · ');
  }
  // La lupa del título; en azul si hay un filtro puesto, para que se note aunque la línea esté cerrada
  function button(d) {
    if (d) names = (d.herdr || []).filter(h => h.running).map(h => h.name);
    const f = filtro();
    return names.length ? `<button class="addbtn fbtn${f ? ' on' : ''}" data-act="herdrFind" aria-expanded="${!bar.hidden}" title="Buscar y filtrar agentes${f ? ` · filtro: ${f}` : ''}" aria-label="Buscar y filtrar agentes">${LUPA}</button>` : '';
  }
  function toggle(on = bar.hidden) {
    bar.hidden = !on;
    if (!on) { menu.hidden = true; btn.setAttribute('aria-expanded', false); input.value = ''; }
    search();
    if (on) input.focus({ preventScroll: true });
  }

  function hold() {
    const a = document.activeElement;
    focus = a && bar.contains(a) ? { a, s: a === input ? [input.selectionStart, input.selectionEnd] : null } : null;
    bar.remove();
  }
  function apply(d) {
    names = ((d && d.herdr) || []).filter(h => h.running).map(h => h.name);
    if (!names.length || !place(bar)) return;
    if (focus && bar.hidden) focus = null;
    if (focus) { focus.a.focus({ preventScroll: true }); if (focus.s) input.setSelectionRange(...focus.s); focus = null; }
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
    btn.classList.toggle('on', !!f);
    if (!n && bar.hidden && f) { bar.hidden = false; const b = document.querySelector('.fbtn'); if (b) b.setAttribute('aria-expanded', true); }  // el filtro dejó la lista vacía: se dice por qué
    drawMenu();
  }
  return { hold, apply, button, toggle, get q() { return q; }, get busy() { return composing; } };
}
