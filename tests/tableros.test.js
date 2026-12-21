// Conversión de ClickUp y GitHub a la forma del tablero, cambios de estado y a dónde viaja cada token.
//   node --test tests/
process.env.TZ = 'America/Lima';
const { test, describe } = require('node:test'), a = require('node:assert/strict');
const { cargar, red, png, ctx } = require('./cargar');

const cu = cargar('clickup.js', ['issue', 'columns', 'commentMd', 'status', 'day', 'image', 'move', 'req']);
const gh = cargar('github.js', ['typeOf', 'prioOf', 'issueOf', 'shortIds', 'milestonesOf', 'columns', 'signImages', 'image', 'move', 'loadProject', 'devOf', 'gql']);
const li = cargar('linear.js', ['columns', 'image', 'move', 'gql']);
const bs = cargar('boardsum.js', []);

describe('ClickUp', () => {
  const tarea = { id: 'abc', name: 'Cupones', url: 'u', priority: { id: '2' }, status: { status: 'en curso', type: 'custom', color: '#123456', orderindex: 3 },
    due_date: '1767243600000', date_created: '1767000000000', date_updated: '1767000000000', assignees: [{ id: 7, username: 'Ana' }, { id: 8, initials: 'LP' }],
    tags: [{ name: 'web', tag_bg: '#fff' }], list: { id: 5, name: 'Sprint' }, space: { id: 9 }, time_estimate: 5400000, parent: 'p1' };
  test('una tarea', () => {
    const i = cu.issue(tarea);
    a.equal(i.identifier, '#abc'); a.equal(i.priority, 2); a.equal(i.estimate, '1.5 h'); a.equal(i.dueDate, '2026-01-01');
    a.deepEqual(i.state, { id: 'en curso', name: 'en curso', type: 'started', color: '#123456', position: 3 });
    a.deepEqual(i.assignees.map(x => x.name), ['Ana', 'LP']); a.equal(i.assignee.id, '7'); a.equal(i.parentId, 'p1');
    a.deepEqual(i.project, { id: '5', name: 'Sprint' });
  });
  test('una tarea casi vacía no falla', () => {
    const i = cu.issue({ id: 'x', name: 'y' });
    a.equal(i.priority, 0); a.equal(i.assignee, null); a.equal(i.dueDate, null); a.equal(i.project, null); a.equal(i.estimate, null);
  });
  test('tipos de estado', () => a.deepEqual(['open', 'custom', 'done', 'closed', 'otro'].map(t => cu.status({ status: 's', type: t }).type), ['unstarted', 'started', 'completed', 'completed', 'started']));
  test('columnas: por hacer → terminado, con las vacías, y lo urgente primero', () => {
    const s = (n, type, position) => ({ id: n, name: n, type, position, color: '' });
    const t = (id, p, st) => ({ id, priority: p, updatedAt: '2026', state: st });
    const H = s('Hecho', 'completed', 0), P = s('Por hacer', 'unstarted', 0), E = s('En curso', 'started', 1);
    const c = cu.columns([t('1', 0, P), t('2', 3, P), t('3', 1, P), t('4', 1, H)], [H, E, P]);
    a.deepEqual(c.map(x => [x.name, x.issues.map(i => i.id)]), [['Por hacer', ['3', '2', '1']], ['En curso', []], ['Hecho', ['4']]]);
  });
  test('comentario con formato → markdown', () => {
    const md = cu.commentMd({ comment: [{ text: 'Hola ' }, { type: 'tag', user: { username: 'Ana' } }, { text: ' mira ' }, { text: 'esto ', attributes: { bold: true } }, { text: '\n' },
      { text: 'uno' }, { text: '\n', attributes: { list: { list: 'bullet' } } }, { text: 'dos' }, { text: '\n', attributes: { list: { list: 'checked' } } },
      { text: 'x = 1' }, { text: '\n', attributes: { 'code-block': true } }] });
    a.equal(md, 'Hola **@Ana** mira **esto** \n\n- uno\n- [x] dos\n\n```\nx = 1\n```');
  });
  test('comentario sin formato: el texto plano', () => a.equal(cu.commentMd({ comment_text: 'hola' }), 'hola'));
});

describe('GitHub', () => {
  const base = { __typename: 'Issue', id: 'I1', number: 7, title: 'T', url: 'u', state: 'OPEN', createdAt: 'c', updatedAt: 'u', repository: { name: 'app', nameWithOwner: 'org/app' },
    assignees: { nodes: [{ login: 'ana', name: 'Ana' }] }, labels: { nodes: [{ name: 'bug', color: 'ff0000' }] }, milestone: { title: 'Beta', dueOn: '2026-03-01T08:00:00Z' } };
  test('nombre de la columna → tipo', () => a.deepEqual(['Backlog', 'Ready', 'In progress', 'In review', 'Done', 'Cancelado', 'Por hacer', 'Hecho'].map(gh.typeOf),
    ['backlog', 'unstarted', 'started', 'started', 'completed', 'canceled', 'unstarted', 'completed']));
  test('prioridades en inglés y español', () => a.deepEqual(['Urgent', 'P0', 'High', 'Alta', 'Medium', 'Low', 'Baja', '', 'rara'].map(gh.prioOf), [1, 1, 2, 2, 3, 4, 4, 0, 0]));
  test('un issue', () => {
    const i = gh.issueOf(base);
    a.equal(i.identifier, 'app#7'); a.equal(i.state.name, 'Abierto'); a.equal(i.dueDate, '2026-03-01'); a.equal(i.labels.nodes[0].color, '#ff0000'); a.equal(i.assignee.name, 'Ana');
    a.equal(gh.issueOf({ ...base, state: 'CLOSED' }).state.name, 'Cerrado'); a.equal(gh.issueOf({ ...base, __typename: 'PullRequest' }).type.name, 'PR');
  });
  test('un borrador no tiene repo ni número', () => { const i = gh.issueOf({ __typename: 'DraftIssue', id: 'D', title: 'Idea' }); a.equal(i.identifier, 'borrador'); a.equal(i.project, null); });
  test('campos del Project: cada uno en su sitio y sin repetir', () => {
    const f = (name, v) => ({ __typename: 'x', field: { name }, ...v });
    const i = gh.issueOf(base, { pfields: { nodes: [f('Status', { name: 'Ready' }), f('Priority', { name: 'High', color: 'RED' }), f('Risk', { name: 'Low', color: 'BLUE' }), f('Size', { name: 'M' }),
      f('Target date', { date: '2026-02-10' }), f('Frente', { name: 'Web', color: 'GREEN' }), f('Horas', { number: 0 })] } });
    a.equal(i.priority, 2); a.deepEqual(i.risk, { name: 'Low', es: 'bajo', color: '#4493f8' }); a.equal(i.estimate, 'M'); a.equal(i.dueDate, '2026-02-10');
    a.deepEqual(i.fields, [{ name: 'Frente', value: 'Web', color: '#3fb950' }, { name: 'Horas', value: '0', color: '' }]);
  });
  test('identificadores cortos', () => {
    const c = (...r) => { const l = r.map(([repo, n]) => ({ kind: 'Issue', repo: 'org/' + repo, identifier: `${repo}#${n}` })); gh.shortIds(l); return l.map(i => i.shortId); };
    a.deepEqual(c(['app', 1], ['app', 2]), ['#1', '#2']); a.deepEqual(c(['mi-web', 1], ['mi-api', 2]), ['web#1', 'api#2']); a.deepEqual(c(['web', 1], ['api', 2]), ['', '']);
  });
  test('milestones: avance y orden por fecha', () => {
    const i = (n, f, type) => ({ projectMilestone: { id: n, name: n, dueOn: f }, state: { type } });
    const m = gh.milestonesOf([i('B', '2026-05-01', 'started'), i('A', '2026-03-01', 'completed'), i('A', '2026-03-01', 'started'), i('C', null, 'started'), { state: {} }]);
    a.deepEqual(m.map(x => [x.name, x.progress]), [['A', 50], ['B', 0], ['C', 0]]);
  });
  test('las columnas siguen el orden del Project', () => {
    const s = (name, type, position) => ({ name, type, position });
    a.deepEqual(gh.columns([], [s('Hecho', 'completed', 0), s('Listo', 'unstarted', 1)]).map(c => c.name), ['Hecho', 'Listo']);
  });
  test('un Project: salta lo archivado y enlaza la tarea principal', async t => {
    gh.__poner('ctx', ctx('clave-gh'));
    const it = (id, c, x = {}) => ({ id, isArchived: false, status: { optionId: 'o2' }, fields: { nodes: [] }, content: { ...base, ...c }, ...x });
    red(t, () => ({ data: { node: { title: 'P', url: 'pu', field: { id: 'f', options: [{ id: 'o1', name: 'Backlog', color: 'GRAY' }, { id: 'o2', name: 'In progress', color: 'YELLOW' }] },
      items: { pageInfo: { hasNextPage: false }, nodes: [it('it1', { id: 'I1' }), it('it2', { id: 'I2', parent: { id: 'I1' } }), it('it3', { id: 'I3' }, { isArchived: true }), it('it4', { id: 'I4' }, { status: null })] } } } }));
    const r = await gh.loadProject('p');
    a.deepEqual(r.issues.map(i => [i.id, i.state.name, i.parentId]), [['it1', 'In progress', null], ['it2', 'In progress', 'it1'], ['it4', 'Sin estado', null]]);
  });
  test('imagen privada: se cambia por su enlace firmado', () => {
    const id = '12345678-1234-1234-1234-123456789abc', u = `https://private-user-images.githubusercontent.com/1/${id}.png?jwt=a&amp;b=1`;
    a.equal(gh.signImages(`![x](https://github.com/user-attachments/assets/${id})`, `<img src="${u}">`), `![x](${u.replace('&amp;', '&')})`);
    a.equal(gh.signImages('sin imagen', ''), 'sin imagen');
  });
});

describe('Desarrollo de un issue de GitHub', () => {
  const repository = { nameWithOwner: 'o/r' }, com = (oid, m = oid) => ({ commit: { oid, abbreviatedOid: oid.slice(0, 7), messageHeadline: m, url: 'cu/' + oid, committedDate: 'f' } });
  const pr = (n, x = {}) => ({ __typename: 'PullRequest', id: 'P' + n, number: n, title: 'PR ' + n, url: 'u' + n, state: 'OPEN', isDraft: false, repository, ...x });
  const it = (prs, ev) => ({ __typename: 'Issue', repository, closedByPullRequestsReferences: { nodes: prs }, timelineItems: { nodes: ev } });
  test('cada PR con su estado y sus commits, el más nuevo primero', () => {
    const d = gh.devOf(it([pr(1, { state: 'MERGED', commits: { totalCount: 2, nodes: [com('a'), com('b')] } }), pr(2, { isDraft: true }), pr(3, { state: 'CLOSED', isDraft: true, repository: { nameWithOwner: 'o/otro' } })], []), id => id === 'P1' ? 'item1' : id);
    a.deepEqual(d.prs.map(p => [p.id, p.identifier, p.state.name, p.commits.map(c => c.oid), p.total]), [['item1', '#1', 'Fusionado', ['b', 'a'], 2], ['P2', '#2', 'Borrador', [], 0], ['P3', 'o/otro#3', 'Cerrado', [], 0]]);
  });
  test('no repite: lo que ya está en un PR no sale como commit suelto ni como mención', () => {
    const cruz = p => ({ __typename: 'CrossReferencedEvent', source: p }), ref = (...x) => ({ __typename: 'ReferencedEvent', ...com(...x) });
    const d = gh.devOf(it([pr(1, { mergeCommit: { oid: 'm' }, commits: { totalCount: 1, nodes: [com('a')] } })], [ref('a'), ref('m'), ref('s'), ref('s'), cruz(pr(1)), cruz(pr(5)), cruz(pr(5)), cruz({ __typename: 'Issue' })]));
    a.deepEqual(d.commits.map(c => c.oid), ['s']); a.deepEqual(d.mentions.map(p => p.identifier), ['#5']);
  });
  test('lo que el token no puede ver (null) no rompe el detalle', () => {
    a.deepEqual(gh.devOf(it([null], [null, { __typename: 'ReferencedEvent', commit: null }, { __typename: 'CrossReferencedEvent', source: null }])), { prs: [], issues: [], commits: [], mentions: [] });
    a.deepEqual(gh.devOf({ __typename: 'Issue' }), { prs: [], issues: [], commits: [], mentions: [] });
  });
  test('un PR: sus commits y los issues que cierra', () => {
    const d = gh.devOf(pr(1, { commits: { totalCount: 60, nodes: [com('a')] }, closingIssuesReferences: { nodes: [{ id: 'I', number: 9, title: 'T', url: 'u', state: 'CLOSED', repository }] } }));
    a.equal(d.total, 60); a.equal(d.url, 'u1/commits'); a.deepEqual(d.issues.map(i => [i.identifier, i.state.name]), [['#9', 'Cerrado']]);
  });
});

describe('Fallos de red en los tableros', () => {
  const casos = [['Linear', () => li.gql('q'), li], ['ClickUp', () => cu.req('/user'), cu], ['GitHub', () => gh.gql('q'), gh]];
  const con = (t, f) => { const antes = global.fetch; global.fetch = f; t.after(() => { global.fetch = antes; }); };
  for (const [n, pedir, m] of casos) {
    test(`${n}: sin red, lo dice claro`, async t => { m.__poner('ctx', ctx('k')); con(t, async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); }); await a.rejects(pedir, { message: `Sin conexión con ${n} (ENOTFOUND)` }); });
    test(`${n}: si no contesta, corta la espera`, async t => {
      m.__poner('ctx', ctx('k')); const real = AbortSignal.timeout; let ms = 0; AbortSignal.timeout = x => { ms = x; return real.call(AbortSignal, 5); }; t.after(() => { AbortSignal.timeout = real; });
      const vivo = setTimeout(() => {}, 1000); t.after(() => clearTimeout(vivo));
      con(t, (u, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason))));
      await a.rejects(pedir, { message: `${n} no respondió en 20 segundos` }); a.equal(ms, 20000);
    });
  }
  for (const [n, pedir, m] of [casos[0], casos[2]]) test(`${n}: una respuesta que no es JSON`, async t => { m.__poner('ctx', ctx('k')); con(t, async () => new Response('<html>')); await a.rejects(pedir, /no se pudo leer/); });
});

describe('Cada token viaja solo a su servicio', () => {
  const ajenos = ['https://evil.com/x.png', 'https://linear.app.evil.com/x.png', 'https://evil-linear.app/x.png', 'https://evil.com/linear.app/x.png', 'https://api.clickup.com/x.png', 'https://api.github.com/x.png'];
  const lleva = (p, clave) => JSON.stringify(p).includes(clave);
  test('Linear: solo a linear.app y por https', async t => {
    li.__poner('ctx', ctx('clave-li')); const p = red(t, png);
    for (const u of [...ajenos, 'http://uploads.linear.app/x.png']) await li.image(u);
    a.equal(p.length, ajenos.length); a.ok(!p.some(x => lleva(x, 'clave-li')));
    a.match(await li.image('https://uploads.linear.app/x.png'), /^data:image\/png;base64,/); a.equal(p.at(-1).cabeceras.Authorization, 'clave-li');
  });
  for (const [n, m] of [['ClickUp', cu], ['GitHub', gh]]) test(`${n}: las imágenes se piden sin token`, async t => {
    m.__poner('ctx', ctx('clave-x')); const p = red(t, png);
    for (const u of ajenos) await m.image(u + '?' + n);
    a.equal(p.length, ajenos.length); a.ok(!p.some(x => lleva(x, 'clave-x')));
  });
  test('una respuesta que no es imagen se descarta', async t => {
    red(t, () => new Response('<html>', { headers: { 'content-type': 'text/html' } }));
    for (const m of [li, cu, gh]) a.equal(await m.image('https://x.com/no-imagen'), '');
  });
});

describe('Mover una tarjeta solo cambia el estado', () => {
  const prep = (m, lista, extra = {}) => { m.__poner('ctx', ctx('k')); m.__poner('refresh', () => {}); m.__poner('lastIssues', lista); for (const [k, v] of Object.entries(extra)) m.__poner(k, v); };
  test.beforeEach(t => t.mock.timers.enable({ apis: ['setTimeout'] }));
  test('GitHub: un pull request nunca se cierra', async t => {
    const p = red(t); prep(gh, [{ id: '1', kind: 'PullRequest', contentId: 'c', identifier: 'a#1', state: { name: 'Abierto' } }], { current: 'mine' });
    await gh.move('1', 'Cerrado'); a.equal(p.length, 0);
  });
  test('GitHub: en «Mis issues» cierra el issue; en un Project toca solo Status', async t => {
    const p = red(t, () => ({ data: {} })); const i = () => ({ id: '1', kind: 'Issue', contentId: 'c', identifier: 'a#1', state: { name: 'Abierto' } });
    prep(gh, [i()], { current: 'mine' }); await gh.move('1', 'Cerrado');
    a.match(p[0].cuerpo.query, /closeIssue/); a.deepEqual(p[0].cuerpo.variables, { id: 'c' });
    prep(gh, [i()], { current: 'PJ', lastStatus: { fieldId: 'F', options: [{ id: 'o', name: 'Done', type: 'completed' }] } }); await gh.move('1', 'Done');
    a.match(p[1].cuerpo.query, /updateProjectV2ItemFieldValue/); a.deepEqual(p[1].cuerpo.variables, { p: 'PJ', i: '1', f: 'F', o: 'o' }); a.equal(p.length, 2);
    a.ok(p.every(x => x.url === 'https://api.github.com/graphql'));
  });
  test('ClickUp: envía solo el estado', async t => {
    const p = red(t, x => x.metodo === 'PUT' ? { status: { status: 'hecho', type: 'closed' } } : { statuses: [{ status: 'hecho', type: 'closed' }] });
    prep(cu, [{ id: 't1', identifier: '#t1', project: { id: '5', name: 'L' }, spaceId: '9', state: { name: 'en curso' } }]);
    await cu.move('t1', 'Hecho'); const w = p.filter(x => x.metodo !== 'GET');
    a.equal(w.length, 1); a.equal(w[0].url, 'https://api.clickup.com/api/v2/task/t1'); a.deepEqual(w[0].cuerpo, { status: 'hecho' });
  });
  test('Linear: cambia solo el estado, y a uno del mismo equipo', async t => {
    const hecho = { id: 's2', name: 'Hecho', type: 'completed' };
    const p = red(t, x => /mutation/.test(x.cuerpo.query) ? { data: { issueUpdate: { success: true, issue: { id: 'i', state: hecho } } } } : { data: { team: { states: { nodes: [hecho] } } } });
    prep(li, [{ id: 'i', identifier: 'T-1', team: { id: 'eq', key: 'T' }, state: { id: 's1', name: 'En curso' } }]);
    await li.move('i', 'Hecho'); const w = p.filter(x => /mutation/.test(x.cuerpo.query));
    a.equal(w.length, 1); a.deepEqual(w[0].cuerpo.variables, { id: 'i', s: 's2' });
    await li.move('i', 'No existe'); a.equal(p.filter(x => /mutation/.test(x.cuerpo.query)).length, 1);
  });
});

describe('Resumen de la vista lateral', () => {
  const t = (id, who, type, pr = 0) => ({ id, priority: pr, assignees: who.map(x => ({ id: x })), state: { type }, labels: { nodes: [] } });
  const l = [t('1', ['yo'], 'started', 1), t('2', ['otra'], 'started'), t('3', [], 'unstarted'), t('4', ['otra', 'yo'], 'unstarted')];
  const r = f => { const s = bs.summarize(l, bs.savedFilters({ f }), 'yo'); return [s.started.map(i => i.id), s.unstarted]; };
  test('filtra igual que el tablero', () => {
    a.deepEqual(r({}), [['1', '2'], 2]); a.deepEqual(r({ who: ['@me'] }), [['1'], 1]); a.deepEqual(r({ who: ['none'] }), [[], 1]); a.deepEqual(r({ who: ['@me'], prio: ['1'] }), [['1'], 0]);
  });
  test('texto del filtro', () => { a.equal(bs.label({ who: ['@me'], prio: ['1'] }), 'asignados a mí · 1 filtro'); a.equal(bs.label({}), 'todos'); a.equal(bs.label({ who: ['a', 'b'] }), '2 responsables'); });
});
