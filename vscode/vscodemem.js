// Memoria y swap que usa VS Code (solo Linux): suma los procesos de VS Code leyendo /proc.
// Cuenta el proceso principal y todos sus descendientes que son el mismo ejecutable (ventanas, GPU,
// hosts de extensiones, terminal integrada); deja fuera lo que corre dentro de las terminales (zsh, claude…)
// y los programas aparte que lanzan las extensiones. Usa PSS: la memoria compartida se reparte entre los
// procesos, así la suma no se infla. En Remote-SSH mide el servidor de VS Code de esta máquina.
const fs = require('fs');

const read = p => { try { return fs.readFileSync(p, 'utf8'); } catch (_) { return ''; } };
const exeOf = pid => { try { return fs.readlinkSync(`/proc/${pid}/exe`); } catch (_) { return ''; } };
function ppidOf(pid) {
  const s = read(`/proc/${pid}/stat`);
  const i = s.lastIndexOf(')');
  return i < 0 ? 0 : Number(s.slice(i + 2).split(' ')[1]) || 0;
}
const kb = (text, key) => { const m = text.match(new RegExp(`^${key}:\\s+(\\d+) kB`, 'm')); return m ? Number(m[1]) * 1024 : 0; };

// Qué es cada proceso, para el detalle. Chromium no dice cuál NodeService es el host de extensiones,
// la terminal o el proceso compartido, así que van juntos.
function kindOf(pid) {
  const cmd = read(`/proc/${pid}/cmdline`).split(/[\0 ]+/).filter(Boolean);
  const type = (cmd.find(a => a.startsWith('--type=')) || '').slice(7);
  const util = (cmd.find(a => a.startsWith('--utility-sub-type=')) || '').slice(19);
  if (type === 'renderer') return 'Ventanas';
  if (type === 'gpu-process') return 'GPU';
  if (type === 'zygote') return 'Base de Chromium';
  if (type === 'utility') return /node\.mojom/.test(util) ? 'Extensiones, terminal y servicios' : 'Red y otros servicios';
  if (type) return 'Otros';
  if (cmd.some(a => /extensionHost|server-main\.js|ptyHost|fileWatcher/.test(a))) return 'Extensiones, terminal y servicios';
  return cmd.length > 1 ? 'Servidores de lenguaje' : 'Principal';
}

let root = null;
function findRoot() {
  // el antepasado más alto que es el mismo ejecutable que este host de extensiones
  const exe = exeOf(process.pid);
  let pid = process.pid;
  for (let i = 0; i < 20; i++) {
    const pp = ppidOf(pid);
    if (pp <= 1 || exeOf(pp) !== exe) break;
    pid = pp;
  }
  return { pid, exe };
}

function measure() {
  if (process.platform !== 'linux') return null;
  if (!root || !read(`/proc/${root.pid}/stat`)) root = findRoot();
  const children = new Map();
  for (const d of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    const pp = ppidOf(d);
    if (!children.has(pp)) children.set(pp, []);
    children.get(pp).push(Number(d));
  }
  const mine = [], stack = [root.pid];
  while (stack.length) {
    const pid = stack.pop();
    if (exeOf(pid) !== root.exe) continue;  // otra cosa (shell, claude, un servidor de lenguaje): no se cuenta
    mine.push(pid);
    for (const c of children.get(pid) || []) stack.push(c);
  }
  let pss = 0, swap = 0;
  const groups = new Map();
  for (const pid of mine) {
    const r = read(`/proc/${pid}/smaps_rollup`);
    const p = kb(r, 'Pss'), s = kb(r, 'SwapPss') || kb(read(`/proc/${pid}/status`), 'VmSwap');
    pss += p; swap += s;
    const k = kindOf(pid), g = groups.get(k) || { pss: 0, swap: 0, n: 0 };
    g.pss += p; g.swap += s; g.n++; groups.set(k, g);
  }
  const mi = read('/proc/meminfo');
  const memTotal = kb(mi, 'MemTotal'), swapTotal = kb(mi, 'SwapTotal');
  return { pss, swap, memTotal, swapTotal, n: mine.length,
           memPct: memTotal ? pss / memTotal * 100 : 0, swapPct: swapTotal ? swap / swapTotal * 100 : 0,
           groups: [...groups].sort((a, b) => b[1].pss - a[1].pss) };
}

module.exports = { measure };
