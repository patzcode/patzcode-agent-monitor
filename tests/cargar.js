// Carga un archivo de la extensión sin VS Code: `vscode` es un doble que solo anota, y las funciones internas que se
// nombran quedan a la vista. El archivo de la extensión no se modifica.
const fs = require('fs'), path = require('path'), Module = require('module');

const avisos = [];
const ventana = new Proxy({}, { get: (_, k) => k === 'createOutputChannel' ? () => ({ appendLine() {} }) : (...a) => { avisos.push([k, a[0]]); return Promise.resolve(); } });
const vscode = { window: ventana, workspace: { getConfiguration: () => ({ get: (_, d) => d }) }, commands: { registerCommand() {}, executeCommand() {} } };
const original = Module._load;
Module._load = function (id, ...r) { return id === 'vscode' ? vscode : original.call(this, id, ...r); };

function cargar(nombre, internos) {
  const f = path.join(__dirname, '..', 'vscode', nombre), m = new Module(f, null);
  m.filename = f; m.paths = Module._nodeModulePaths(path.dirname(f));
  // __poner cambia una variable del módulo (ctx, current…) desde la prueba
  m._compile(fs.readFileSync(f, 'utf8') + `\nmodule.exports = { ...module.exports, ${internos.map(x => x + ', ').join('')}__poner: (k, __v) => eval(k + ' = __v') };`, f);
  return m.exports;
}

// Un fetch falso: anota cada pedido y contesta lo que diga `responder`
function red(t, responder) {
  const pedidos = [], antes = global.fetch;
  global.fetch = async (url, o = {}) => {
    const p = { url: String(url), metodo: o.method || 'GET', cabeceras: { ...o.headers }, cuerpo: o.body ? JSON.parse(o.body) : null };
    pedidos.push(p);
    const r = responder ? responder(p) : {};
    return r instanceof Response ? r : new Response(JSON.stringify(r), { headers: { 'content-type': 'application/json' } });
  };
  t.after(() => { global.fetch = antes; });
  return pedidos;
}
const png = () => new Response(Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]), { headers: { 'content-type': 'image/png' } });
const ctx = clave => ({ secrets: { get: async () => clave }, globalState: { get: () => undefined, update() {} } });

module.exports = { cargar, red, png, ctx, avisos };
