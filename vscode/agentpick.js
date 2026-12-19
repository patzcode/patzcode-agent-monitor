// «Ir a un agente de herdr…» en la paleta de comandos: la lista de sesiones y agentes de la vista lateral, para buscar
// escribiendo. Aquí solo se arma la lista; elegir uno hace lo mismo que el clic en la vista (attachHerdr).
const os = require('os');

const tilde = p => { const h = os.homedir(); return p === h ? '~' : p && p.startsWith(h + '/') ? '~' + p.slice(h.length) : p || ''; };

// El mismo estado que muestra la vista (stOf en media/view.js): herdr ve quieto a un agente que espera a sus
// subagentes o que siguió en segundo plano, pero está trabajando.
function state(a, d) {
  if (a.status === 'working') return ['sync', 'trabajando'];
  if (a.status === 'blocked') return ['bell-dot', 'esperando'];
  if (a.claude) {
    const x = (d.sessions || []).find(s => s.id === a.claude);
    if ((x && x.running) || (d.jobs || []).some(j => j.parent === a.claude && j.state === 'trabajando')) return ['sync', 'trabajando'];
  }
  return ['circle-outline', { idle: 'inactiva', done: 'terminado' }[a.status] || a.status || ''];
}

// [{ sep, label } | { label, description, detail, name, pane }], una separación por sesión activa
function items(d) {
  const out = [];
  for (const h of ((d && d.herdr) || []).filter(h => h.running)) {
    out.push({ sep: true, label: h.name });
    for (const a of h.agents) {
      const [icon, txt] = state(a, d);
      // La sesión va en la descripción para poder buscar por ella: el separador no cuenta en la búsqueda
      out.push({ label: `$(${icon}) ${a.title || a.agent}`, description: [txt, h.name, tilde(a.cwd)].filter(Boolean).join(' · '), name: h.name, pane: a.pane });
    }
    if (!h.agents.length) out.push({ label: `$(layout) ${h.name}`, description: 'sin agentes · abrir la sesión', name: h.name });
  }
  return out;
}

function register(ctx, { last, attachHerdr }) {
  const vscode = require('vscode');
  ctx.subscriptions.push(vscode.commands.registerCommand('panel360.herdrGo', async () => {
    const d = last();
    if (!d) return vscode.window.showInformationMessage('El panel todavía está leyendo los datos. Prueba de nuevo en unos segundos.');
    const list = items(d);
    if (!list.length) {
      const a = await vscode.window.showInformationMessage('No hay sesiones de herdr activas.', 'Nueva sesión');
      return a && vscode.commands.executeCommand('panel360.herdrNew');
    }
    const pick = await vscode.window.showQuickPick(list.map(i => i.sep ? { label: i.label, kind: vscode.QuickPickItemKind.Separator } : i),
      { title: 'Ir a un agente de herdr', placeHolder: 'Escribe el agente, la sesión, la carpeta o el estado', matchOnDescription: true });
    if (pick) await attachHerdr(pick.name, pick.pane);
  }));
}

module.exports = { register, items };
