// Panel 360 · panel central de Adjuntos: todos los archivos de la carpeta, agrupados por subcarpeta, con miniaturas.
// Clic en una tarjeta la abre en una pestaña de VS Code; ↓ la descarga al equipo de la ventana; ⧉ copia la ruta.
const vscode = acquireVsCodeApi();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const human = b => b < 1024 ? `${esc(b)} B` : b < 1 << 20 ? `${(b / 1024).toFixed(0)} KB` : b < 1 << 30 ? `${(b / (1 << 20)).toFixed(1)} MB` : `${(b / (1 << 30)).toFixed(1)} GB`;
const ago = t => { const m = (Date.now() - t) / 60000; return m < 1 ? 'ahora' : m < 60 ? `hace ${Math.floor(m)} min` : m < 1440 ? `hace ${Math.floor(m / 60)} h` : `hace ${Math.floor(m / 1440)} d`; };
const clean = n => n.replace(/^\d{8}_\d{6}_/, '');
let data = null, msg = '';
const st = Object.assign({ q: '', sort: 'recent', closed: [] }, vscode.getState() || {});
const save = () => vscode.setState(st);
const downs = new Map(), busy = new Map(), copied = new Map();

function groups() {
  const q = st.q.trim().toLowerCase(), by = new Map();
  for (const f of data.items) {
    if (q && !f.name.toLowerCase().includes(q)) continue;
    const i = f.name.lastIndexOf('/'), dir = i < 0 ? '' : f.name.slice(0, i);
    if (!by.has(dir)) by.set(dir, []);
    by.get(dir).push(f);
  }
  const cmp = st.sort === 'name' ? (a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }) : (a, b) => b.mtime - a.mtime;
  for (const l of by.values()) l.sort(cmp);
  // Carpetas: la de lo más reciente primero (o por nombre); los sueltos de la raíz al principio
  const newest = l => Math.max(...l.map(f => f.mtime));
  return [...by.entries()].sort((a, b) => {
    if ((a[0] === '') !== (b[0] === '')) return a[0] === '' ? -1 : 1;
    return st.sort === 'name' ? a[0].localeCompare(b[0], 'es', { numeric: true }) : newest(b[1]) - newest(a[1]);
  });
}

function card(f) {
  const base = clean(f.name.slice(f.name.lastIndexOf('/') + 1)), ext = (base.match(/\.([a-z0-9]{1,5})$/i) || [, 'archivo'])[1];
  const th = f.src ? `<img src="${esc(f.src)}" alt="" loading="lazy">` : `<span class="ext">${esc(ext)}</span>`;
  const b = busy.get(f.name), cp = (copied.get(f.name) || 0) > Date.now();
  return `<div class="card" data-act="open" data-name="${esc(f.name)}" title="${esc(f.path)}">`
    + `<div class="acts${b ? ' busy' : ''}"><span data-act="copy" data-name="${esc(f.name)}" title="Copiar la ruta">${cp ? '<b class="ok">✓</b>' : '⧉'}</span>`
    + `<span data-act="down" data-name="${esc(f.name)}" title="Descargar a este equipo">${b || '↓'}</span>`
    + `<span data-act="del" data-name="${esc(f.name)}" title="Borrar">×</span></div>`
    + `<div class="th">${th}</div><div class="info"><div class="nm">${esc(base)}</div><div class="sz">${human(f.size)} · ${ago(f.mtime)}</div></div></div>`;
}

function render() {
  const app = document.getElementById('app');
  if (!data) return;
  const keep = document.activeElement && document.activeElement.id === 'q' ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const gs = groups(), shown = gs.reduce((a, g) => a + g[1].length, 0);
  const top = `<div class="top"><h1>Adjuntos</h1><span class="meta">${esc(data.count)} archivo${data.count === 1 ? '' : 's'} · ${human(data.total)}</span><span class="sp"></span>`
    + `<input id="q" type="search" placeholder="Buscar…" value="${esc(st.q)}">`
    + `<select id="sort"><option value="recent"${st.sort === 'recent' ? ' selected' : ''}>Más recientes</option><option value="name"${st.sort === 'name' ? ' selected' : ''}>Nombre</option></select>`
    + (data.count ? `<a class="link" data-act="clear" title="Borrar todos los adjuntos">vaciar</a>` : '') + `</div>`
    + (msg ? `<div class="msg">${esc(msg)}</div>` : '')
    + (data.count > data.items.length ? `<div class="msg">Se muestran los ${data.items.length} más recientes de ${esc(data.count)}.</div>` : '');
  const body = !data.count ? `<div class="empty">No hay adjuntos. Pega o arrastra archivos en la sección Adjuntos de la barra lateral, o deja que un agente los guarde en ${esc(data.dir)}.</div>`
    : !shown ? `<div class="empty">Nada coincide con «${esc(st.q)}».</div>`
    : gs.map(([dir, l]) => { const c = st.closed.includes(dir);
      return `<div class="grp${c ? ' closed' : ''}" data-act="fold" data-dir="${esc(dir)}"><span class="t">${esc(dir || 'Sueltos')}</span><span class="c">${l.length} · ${human(l.reduce((a, f) => a + f.size, 0))}</span></div>`
        + (c ? '' : `<div class="grid">${l.map(card).join('')}</div>`); }).join('');
  app.innerHTML = top + body;
  if (keep) { const q = document.getElementById('q'); q.focus(); q.setSelectionRange(keep[0], keep[1]); }
}
function note(t) { msg = t; render(); setTimeout(() => { if (msg === t) { msg = ''; render(); } }, 7000); }

document.addEventListener('input', e => { if (e.target.id === 'q') { st.q = e.target.value; save(); render(); } });
document.addEventListener('change', e => { if (e.target.id === 'sort') { st.sort = e.target.value; save(); render(); } });
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, name = el.dataset.name;
  e.stopPropagation();
  if (act === 'open') { const f = data.items.find(x => x.name === name); return f && f.src ? lightbox(name) : vscode.postMessage({ type: 'bj-open', name }); }
  if (act === 'copy') { const f = data.items.find(x => x.name === name); if (f) { vscode.postMessage({ type: 'bj-copy', path: f.path }); copied.set(name, Date.now() + 2500); render(); setTimeout(render, 2600); } }
  if (act === 'down' && !busy.has(name)) { const id = 'g' + Date.now(); downs.set(id, { name, parts: [] }); busy.set(name, '…'); render(); vscode.postMessage({ type: 'bj-down', id, name }); }
  if (act === 'del') vscode.postMessage({ type: 'bj-del', name });
  if (act === 'clear') vscode.postMessage({ type: 'bj-clear' });
  if (act === 'fold') { const d = el.dataset.dir, i = st.closed.indexOf(d); if (i < 0) st.closed.push(d); else st.closed.splice(i, 1); save(); render(); }
});
// Visor: las imágenes en el orden en que se ven (con la búsqueda y las carpetas abiertas); ← → pasa, Esc cierra
let lb = null;
function lightbox(name) {
  const list = groups().filter(([dir]) => !st.closed.includes(dir)).flatMap(([, l]) => l).filter(f => f.src);
  let i = Math.max(0, list.findIndex(f => f.name === name));
  if (!list.length) return;
  if (lb) lb.remove();
  lb = document.createElement('div'); lb.className = 'lb';
  const many = list.length > 1;
  lb.innerHTML = `<div class="lbbar"><span class="lbname"></span><span class="dim lbcount"></span><span class="sp"></span>
    <span class="dim">${many ? '← → otra imagen · ' : ''}clic: ajustar / tamaño real · Esc cierra</span>
    <a class="link" data-lb="tab" title="Abrir en una pestaña de VS Code">pestaña ↗</a><a class="link" data-lb="down" title="Descargar a este equipo">descargar ↓</a><span class="lbx" data-lb="close" title="Cerrar (Esc)">✕</span></div>
    <div class="lbimg fit"><img alt=""></div>${many ? '<span class="lbnav prev" data-lb="-1" title="Anterior (←)">‹</span><span class="lbnav next" data-lb="1" title="Siguiente (→)">›</span>' : ''}`;
  const show = () => {
    const f = list[i];
    lb.querySelector('img').setAttribute('src', f.src);
    lb.querySelector('.lbimg').classList.add('fit');
    lb.querySelector('.lbname').textContent = clean(f.name);
    lb.querySelector('.lbcount').textContent = many ? `${i + 1} / ${list.length}` : '';
  };
  lb.go = d => { if (many) { i = (i + d + list.length) % list.length; show(); } };
  lb.addEventListener('click', e => {
    e.stopPropagation();
    const a = e.target.closest('[data-lb]'), k = a && a.dataset.lb;
    if (k === '-1' || k === '1') return lb.go(+k);
    if (k === 'tab') return vscode.postMessage({ type: 'bj-open', name: list[i].name });
    if (k === 'down') { const name = list[i].name; if (!busy.has(name)) { const id = 'g' + Date.now(); downs.set(id, { name, parts: [] }); busy.set(name, '…'); vscode.postMessage({ type: 'bj-down', id, name }); } return; }
    if (e.target.tagName === 'IMG') return e.target.parentElement.classList.toggle('fit');
    if (k === 'close' || e.target.classList.contains('lbimg')) { lb.remove(); lb = null; }
  });
  document.body.appendChild(lb);
  show();
}
document.addEventListener('keydown', e => {
  if (!lb) return;
  if (e.key === 'Escape') { lb.remove(); lb = null; }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); lb.go(e.key === 'ArrowLeft' ? -1 : 1); }
});

window.addEventListener('message', ({ data: m }) => {
  if (!m || typeof m.type !== 'string') return;
  if (m.type === 'bj-gal') { data = m; render(); }
  if (m.type === 'bj-error') note(`Error: ${m.text}`);
  if (m.type === 'bj-down-chunk') {
    const d = downs.get(m.id); if (!d) return;
    const bin = atob(m.b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    d.parts.push(a);
    if (m.size > 2 * (1 << 20)) { busy.set(d.name, `${Math.round(m.got / m.size * 100)}%`); render(); }
  }
  if (m.type === 'bj-down-end') {
    const d = downs.get(m.id); if (!d) return;
    downs.delete(m.id); busy.delete(d.name); render();
    if (m.error) return note(`No se descargó: ${m.error}.`);
    const url = URL.createObjectURL(new Blob(d.parts)), a = document.createElement('a');
    a.href = url; a.download = m.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
});
vscode.postMessage({ type: 'bj-list' });
setInterval(() => { if (data) render(); }, 60000);  // «hace N min»
