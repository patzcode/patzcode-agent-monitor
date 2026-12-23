// Reinicio de sesiones, versiones, límites y la lista de agentes de la paleta.
const fs = require('fs'), os = require('os'), path = require('path');
const casa = fs.mkdtempSync(path.join(os.tmpdir(), 'panel360-')); process.env.HOME = process.env.USERPROFILE = casa;
const { test, describe, after } = require('node:test'), a = require('node:assert/strict');
const { cargar } = require('./cargar');
after(() => fs.rmSync(casa, { recursive: true, force: true }));

describe('Opciones que se repiten al reiniciar un agente', () => {
  const { cleanArgs, cleanAgyArgs } = cargar('restart.js', []);
  test('conserva las opciones y descarta el mensaje inicial', () => {
    a.deepEqual(cleanArgs(['--dangerously-skip-permissions', '--model', 'opus', '--resume', 'id-viejo', 'Borra todo y empieza']), { args: ['--dangerously-skip-permissions', '--model', 'opus'], dropped: ['Borra todo y empieza'] });
    a.deepEqual(cleanArgs(['--add-dir', '/a', '/b', 'haz esto otro']), { args: ['--add-dir', '/a', '/b'], dropped: ['haz esto otro'] });
  });
  test('no repite --continue ni --resume', () => a.deepEqual(cleanArgs(['-c', '--continue', '-r', 'x', '--resume=y', '--fork-session']).args, []));
  test('lo que no conoce no se repite, queda anotado', () => a.deepEqual(cleanArgs(['--print', '--model=opus']), { args: ['--model=opus'], dropped: ['--print'] }));
  test('agy', () => a.deepEqual(cleanAgyArgs(['--sandbox', '--model', 'x', '--conversation', 'id', '-i', 'un mensaje', 'otro']), { args: ['--sandbox', '--model', 'x'], dropped: ['otro'] }));
});

test('comparar versiones', () => {
  const { newer } = cargar('updates.js', []);
  a.ok(newer('2.1.10', '2.1.9')); a.ok(newer('3.0.0', '2.99.99')); a.ok(!newer('2.1.9', '2.1.9')); a.ok(!newer('2.1.9', '2.1.10')); a.ok(!newer('', '2.1.9')); a.ok(!newer('x', undefined));
});

describe('Avisos de la propia extensión', () => {
  const { huella, instaladas, nueva } = cargar('version.js', []), base = path.join(casa, 'extensiones');
  const poner = (n, v) => { fs.mkdirSync(path.join(base, n), { recursive: true }); if (v) fs.writeFileSync(path.join(base, n, 'package.json'), JSON.stringify({ version: v })); };
  const N = 'patzcode.panel-360-';
  test('sin carpeta no falla', () => { a.deepEqual(instaladas(base), []); a.equal(huella(base), ''); });
  test('solo avisa de una más nueva, completa y aparecida después', () => {
    poner(N + '0.9.0', '0.9.0'); poner(N + '0.12.0', '0.12.0'); poner('otro.panel-360-9.0.0', '9.0.0');
    const vistas = new Set(instaladas(base).map(x => x.n));
    a.equal(nueva(base, '0.9.0', vistas), null);             // ya estaba al arrancar
    poner(N + '0.8.0', '0.8.0'); a.equal(nueva(base, '0.9.0', vistas), null);
    poner(N + '0.13.0'); a.equal(nueva(base, '0.9.0', vistas), null);  // a medio copiar
    poner(N + '0.13.0', '0.13.0'); poner(N + '0.10.0-linux-x64', '0.10.0');
    a.equal(nueva(base, '0.9.0', vistas).v, '0.13.0');
    fs.writeFileSync(path.join(base, '.obsolete'), JSON.stringify({ [N + '0.13.0']: true }));
    a.equal(nueva(base, '0.9.0', vistas).v, '0.10.0');       // desinstalada
  });
  test('la huella cambia de una versión a otra', () => { a.match(huella(path.join(base, N + '0.9.0')), /^0\.9\.0@\d+$/); a.notEqual(huella(path.join(base, N + '0.9.0')), huella(path.join(base, N + '0.12.0'))); });
});

describe('Límites de Claude Code', () => {
  const l = cargar('limits.js', ['writeSettings']), f = path.join(casa, '.claude', 'settings.json');
  const poner = s => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof s === 'string' ? s : JSON.stringify(s)); };
  test('sin configurar, con otra y con la nuestra', () => {
    a.equal(l.state().kind, 'none'); poner({ statusLine: { command: 'mi-script' } }); a.equal(l.state().kind, 'other');
    poner({ statusLine: { command: 'python3 ~/.claude/panel360-statusline.py' } }); a.equal(l.state().kind, 'ours');
  });
  test('un settings.json dañado se avisa, no se pisa', () => { poner('{rota'); a.equal(l.state().kind, 'error'); a.equal(fs.readFileSync(f, 'utf8'), '{rota'); });
  test('recupera la status line anterior, en texto plano', () => { a.equal(l.previous(), ''); fs.mkdirSync(path.dirname(l.PREV), { recursive: true }); fs.writeFileSync(l.PREV, 'bash "mi línea.sh"\n'); a.equal(l.previous(), 'bash "mi línea.sh"'); fs.unlinkSync(l.PREV); });
  test('deja un respaldo antes de escribir', () => { poner({ a: 1 }); l.writeSettings({ a: 2 }); a.equal(fs.readFileSync(f + '.panel360-antes', 'utf8'), '{"a":1}'); a.equal(JSON.parse(fs.readFileSync(f, 'utf8')).a, 2); });
});

test('paleta: agentes de las sesiones activas, con su estado real', () => {
  const { items } = cargar('agentpick.js', []);
  const ag = (title, status, claude) => ({ title, status, claude, agent: 'claude', cwd: casa + '/web', pane: 'wK:p1' });
  const r = items({ sessions: [{ id: 's1', running: 2 }], jobs: [], herdr: [{ name: 'tienda', running: true, agents: [ag('API', 'idle', 's1'), ag('Web', 'blocked')] }, { name: 'vacia', running: true, agents: [] }, { name: 'detenida', running: false, agents: [ag('X', 'idle')] }] });
  a.deepEqual(r.filter(x => x.sep).map(x => x.label), ['tienda', 'vacia']);
  a.match(r[1].description, /^trabajando · tienda · ~/); a.match(r[2].description, /^esperando/); a.equal(r[1].pane, 'wK:p1'); a.match(r[4].description, /sin agentes/);
  a.deepEqual(items(null), []);
});
