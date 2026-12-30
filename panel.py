#!/usr/bin/env python3
"""panel — vista 360 del workspace en la terminal: el equipo (lo de fastfetch), la tailnet de Tailscale,
el uso de Claude Code (límites, tokens, costo), el sistema y las sesiones de Claude Code con sus subagentes.

Se navega por niveles, como carpetas:
  Inicio   → resumen del equipo, Claude Code y sistema; sesiones, trabajos, dispositivos de la tailnet y procesos
  Sesión   → los subagentes que esa sesión lanzó, agrupados por estado, y sus procesos
  Agente   → qué tarea recibió, cuánto lleva, cuánto costó y lo último que hizo
  Equipo   → ficha de un dispositivo de la tailnet · Proceso → comando completo

Teclas: ↑/↓ (o j/k) moverse · Enter/→ entrar · ←/Esc/Retroceso volver · Inicio/Fin · q salir.
Lee archivos locales (~/.claude), /proc, `fastfetch --format json` y `tailscale status --json`.
El costo es el equivalente a precios de la API (USD); con suscripción no es lo que se cobra.
`panel --once` imprime el inicio una vez. `agentes` es el mismo comando."""
import getpass, glob, json, os, platform, queue, re, shutil, signal, socket, subprocess, sys, textwrap, threading, time
from datetime import datetime, timedelta
WINDOWS, MACOS = sys.platform == "win32", sys.platform == "darwin"

import psutil

# ── Paleta macOS / WhiteSur ──────────────────────────────────────────────────────────────
def rgb(r, g, b): return f"\033[38;2;{r};{g};{b}m"
BLUE, INDIGO, PURPLE, PINK = rgb(10, 132, 255), rgb(94, 92, 230), rgb(191, 90, 242), rgb(255, 55, 95)
GREEN, YELLOW, RED, ORANGE, TEAL = rgb(48, 209, 88), rgb(255, 214, 10), rgb(255, 69, 58), rgb(255, 159, 10), rgb(100, 210, 255)
TEXT, DIM, FAINT = rgb(235, 235, 245), rgb(142, 142, 147), rgb(72, 72, 74)
SELBG = "\033[48;2;44;44;58m"
B, R = "\033[1m", "\033[0m"
ANSI = re.compile(r"\033\[[0-9;]*m")

HOME = os.path.expanduser("~")
CLAUDE = os.path.join(HOME, ".claude")
PROJECTS, SESSIONS, JOBS = (os.path.join(CLAUDE, d) for d in ("projects", "sessions", "jobs"))

# USD por millón de tokens: entrada, salida, lectura de caché. Escritura de caché: 1.25× (5 min) y 2× (1 h) la entrada.
PRICES = {
    "fable-5-2": (8, 40, 0.20), "mythos-5-2": (8, 40, 0.20),
    "fable-5-1": (10, 50, 0.25), "mythos-5-1": (10, 50, 0.25), "fable-5": (10, 50, 1.0),
    "opus-5-5": (4, 20, 0.20), "opus-5": (5, 25, 0.50),
    "opus-4-8": (5, 25, 0.50), "opus-4-7": (5, 25, 0.50), "opus-4-6": (5, 25, 0.50),
    "sonnet-5-5": (2, 10, 0.10), "sonnet-5": (2, 10, 0.20), "sonnet-4-6": (3, 15, 0.30),
    "haiku-5-5": (0.10, 0.50, 0.01), "haiku-4-5": (1, 5, 0.10),
}

def price_for(model):
    m = (model or "").replace("claude-", "")
    for k in sorted(PRICES, key=len, reverse=True):
        if m.startswith(k): return PRICES[k]
    return None

def cost_of(model, u):
    p = price_for(model)
    if not p: return 0.0
    pin, pout, pread = p
    cc = u.get("cache_creation") or {}
    w5, w1 = cc.get("ephemeral_5m_input_tokens"), cc.get("ephemeral_1h_input_tokens")
    if w5 is None and w1 is None: w5, w1 = u.get("cache_creation_input_tokens", 0), 0
    c = (u.get("input_tokens", 0) * pin + u.get("output_tokens", 0) * pout
         + (w5 or 0) * pin * 1.25 + (w1 or 0) * pin * 2 + u.get("cache_read_input_tokens", 0) * pread) / 1e6
    return c * 2 if u.get("speed") == "fast" else c

# ── Formato ─────────────────────────────────────────────────────────────────────────────────
def human(n):
    for u, d in (("B", 1e9), ("M", 1e6), ("k", 1e3)):
        if n >= d: return f"{n / d:.1f}{u}"
    return str(int(n))

def money(c): return f"${c:,.0f}" if c >= 100 else f"${c:,.2f}"

def dur(sec):
    sec = max(0, int(sec))
    if sec < 60: return f"{sec}s"
    m, s = divmod(sec, 60); h, m = divmod(m, 60); d, h = divmod(h, 24)
    return f"{d}d {h}h" if d else f"{h}h {m:02d}m" if h else f"{m}m {s:02d}s"

def bytes_h(n):
    for u in ("B", "KB", "MB", "GB"):
        if n < 1024: return f"{n:.0f} {u}"
        n /= 1024
    return f"{n:.1f} TB"

def clock(t):
    if not t: return "—"
    d = datetime.fromtimestamp(t)
    return f"{d:%H:%M}" if d.date() == datetime.now().date() else f"{d:%d/%m %H:%M}"

def short_path(p): return "~" + p[len(HOME):] if p and p.startswith(HOME) else (p or "")

def cut(s, n):
    s = " ".join(str(s).split())
    return s if len(s) <= n else s[: max(0, n - 1)] + "…"

def vlen(s): return dwidth(s)

def pad(s, n):
    """Corta o rellena un texto con colores a n columnas visibles."""
    w = dwidth(s)
    return s + " " * (n - w) if w <= n else clip(s, n) + R


import re as _re, unicodedata as _ud
_ANSI = _re.compile(r"(\033\[[0-9;]*m)")

def cw(ch):
    """Columnas que ocupa un carácter en la terminal (emoji y anchos dobles = 2)."""
    if _ud.combining(ch) or ch in "\u200d\ufe0f": return 0
    return 2 if _ud.east_asian_width(ch) in "WF" else 1

def dwidth(s): return sum(cw(c) for c in _ANSI.sub("", s))

def clip(s, n):
    """Recorta un texto con colores a n columnas visibles, terminando en … si se cortó."""
    if dwidth(s) <= n: return s
    out, used = [], 0
    for part in _ANSI.split(s):
        if part.startswith("\033["): out.append(part); continue
        for ch in part:
            w = cw(ch)
            if used + w > n - 1: out.append("…\033[0m"); return "".join(out)
            out.append(ch); used += w
    return "".join(out)

SPARK = "▁▂▃▄▅▆▇█"
def spark(vals):
    hi = max(vals) or 1
    return "".join(SPARK[min(7, int(v / hi * 7.999))] if v else "·" for v in vals)

# ── Lectura incremental de transcripciones ──────────────────────────────────────────────────
class FileStat:
    __slots__ = ("offset", "cost", "today", "tok", "tin", "out", "msgs", "first", "last", "models",
                 "inp", "cw", "cr", "ctx", "model", "tools", "tids", "sh")
    def __init__(self):
        self.offset = 0; self.cost = self.today = 0.0; self.tok = self.tin = self.out = self.msgs = 0
        self.first = self.last = None; self.models = {}
        # para el detalle de una sesión: entrada sin caché, caché escrita y leída, contexto de la última respuesta,
        # su modelo y cuántas veces usó cada herramienta (por id de uso: un mensaje ocupa varias líneas)
        self.inp = self.cw = self.cr = self.ctx = 0; self.model = ""; self.tools = {}; self.tids = set(); self.sh = {}

_files, _seen, _days, _tok_today = {}, set(), {}, {}
_today = None
_seen_tools, _days_tok, _days_skill, _days_mcp = set(), {}, {}, {}  # uso por día: tokens, skills y conectores
_days_n = {}  # por día: [respuestas, tokens de salida]
_days_sh = {}  # por día: programas lanzados por la terminal (gh, git, curl…), para ver qué se hace por shell y no por conector

SHELL_TOOLS = ("Bash", "PowerShell")
_SH_SPLIT = re.compile(r"&&|\|\||[;|\n(){}]|\$\(|`")
_SH_SKIP = {"cd", "export", "set", "unset", "true", "false", "fi", "done", "for", "while", "in", "case", "esac", "local", "return",
            "exit", "source", ".", "echo", "printf", "sleep", "wait", "read", "test", "[", "[[", "]]", "]", "elif", "until", "function", "pushd", "popd"}
# envuelven a otro comando: cuenta el que va detrás (timeout 30 gh … → gh)
_SH_WRAP = {"sudo", "env", "time", "timeout", "nice", "nohup", "exec", "command", "builtin", "stdbuf", "then", "else", "do", "if", "!"}

_SH_HEREDOC = re.compile(r"<<-?\s*['\"]?(\w+)['\"]?[^\n]*\n.*?^\s*\1\s*$", re.S | re.M)
# leer, buscar y recortar texto: lo que haría la herramienta Read o Grep; se cuentan juntas para que no tapen al resto
SH_BASIC = {"grep", "rg", "head", "tail", "sed", "cat", "wc", "sort", "uniq", "cut", "tr", "awk", "ls", "find", "xargs", "tee",
            "diff", "stat", "file", "less", "more", "basename", "dirname", "realpath", "readlink", "column", "nl", "fd"}
SH_BASIC_NAME = "leer o buscar texto"

def shell_progs(cmd):
    """Programas que lanza un comando de terminal: «cd x && gh pr list | head» → {gh, head}. Sin variables,
    redirecciones ni lo básico del shell (cd, echo, export…); de una ruta queda el nombre (./instalar.sh → instalar.sh)."""
    out = set(); cmd = str(cmd or "")[:8000]
    cmd = _SH_HEREDOC.sub("", cmd)  # el cuerpo de un heredoc es texto, no comandos
    cmd = re.sub(r"'[^']*'|\"(?:[^\"\\]|\\.)*\"", "''", cmd, flags=re.S)  # ni lo que va entre comillas (python -c "…")
    for seg in _SH_SPLIT.split(cmd):
        for w in seg.split():
            if re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", w) or w.startswith(("-", ">", "<", "2>", "&", "$", "\"", "'", "#")): continue
            w = w.rsplit("/", 1)[-1].lower()
            if w in _SH_WRAP or re.match(r"^\d+[smhd]?$", w): continue
            if w and w not in _SH_SKIP and re.match(r"^[a-z0-9][a-z0-9._+-]{0,30}$", w): out.add(SH_BASIC_NAME if w in SH_BASIC else w)
            break
    return out

def mcp_server(name):
    """mcp__claude_ai_Claude_Docs__read → «Claude Docs»; mcp__plugin_mi-plugin_mi-servidor__x → «mi-servidor»."""
    srv = name.split("__")[1] if name.count("__") >= 2 else name
    if srv.startswith("claude_ai_"): srv = srv[len("claude_ai_"):]
    elif srv.startswith("plugin_"): srv = srv.split("_", 2)[-1]
    return srv.replace("_", " ")

_TS = re.compile(rb'"timestamp":"([^"]+)"')

def scan(path, today_start):
    st = _files.get(path)
    if st is None: st = _files[path] = FileStat()
    try:
        size = os.path.getsize(path)
        if size < st.offset: st.__init__()  # el archivo se reescribió
        if size == st.offset: return st
        with open(path, "rb") as fh:
            fh.seek(st.offset)
            for raw in fh:
                if not raw.endswith(b"\n"): break
                st.offset += len(raw)
                if b'"timestamp"' not in raw: continue
                # Atajo: sin consumo ni herramientas solo importa la hora, y se saca sin decodificar la línea
                # (son la mayoría de los bytes: resultados de herramientas). Primera carga ~4 veces más rápida.
                if b'"usage"' not in raw and b'"tool_use"' not in raw:
                    m = _TS.search(raw)
                    if not m: continue
                    try: t = datetime.fromisoformat(m.group(1).decode().replace("Z", "+00:00")).timestamp()
                    except ValueError: continue
                    if st.first is None: st.first = t
                    st.last = t
                    continue
                try: d = json.loads(raw)
                except ValueError: continue
                ts = d.get("timestamp")
                if not ts: continue
                try: t = datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp()
                except ValueError: continue
                if st.first is None: st.first = t
                st.last = t
                msg = d.get("message") if isinstance(d.get("message"), dict) else {}
                if d.get("type") == "assistant" and isinstance(msg.get("content"), list):
                    for blk in msg["content"]:  # un mensaje ocupa varias líneas, una por herramienta: se cuenta por id de uso
                        if not isinstance(blk, dict) or blk.get("type") != "tool_use": continue
                        nm = blk.get("name") or ""
                        progs = shell_progs((blk.get("input") or {}).get("command")) if nm in SHELL_TOOLS and isinstance(blk.get("input"), dict) else ()
                        if blk.get("id") not in st.tids:
                            st.tids.add(blk.get("id")); st.tools[nm] = st.tools.get(nm, 0) + 1
                            for pg in progs: st.sh[pg] = st.sh.get(pg, 0) + 1
                        if blk.get("id") in _seen_tools: continue
                        if progs:
                            _seen_tools.add(blk.get("id"))
                            dd2 = _days_sh.setdefault(datetime.fromtimestamp(t).date(), {})
                            for pg in progs: dd2[pg] = dd2.get(pg, 0) + 1
                            continue
                        if nm == "Skill" and isinstance(blk.get("input"), dict) and blk["input"].get("skill"):
                            key2, bucket = str(blk["input"]["skill"]), _days_skill
                        elif nm.startswith("mcp__"):
                            key2, bucket = mcp_server(nm), _days_mcp
                        else: continue
                        _seen_tools.add(blk.get("id"))
                        dd2 = bucket.setdefault(datetime.fromtimestamp(t).date(), {})
                        dd2[key2] = dd2.get(key2, 0) + 1
                u = msg.get("usage")
                if not u or msg.get("model") in (None, "<synthetic>"): continue
                key = (msg.get("id"), d.get("requestId"))
                if key in _seen: continue  # mismo mensaje copiado en un fork o reanudación
                _seen.add(key)
                c = cost_of(msg["model"], u)
                st.cost += c; st.msgs += 1; st.out += u.get("output_tokens", 0)
                tin = u.get("input_tokens", 0) + u.get("cache_creation_input_tokens", 0) + u.get("cache_read_input_tokens", 0)
                st.tin += tin; st.tok += tin + u.get("output_tokens", 0)
                st.inp += u.get("input_tokens", 0); st.cw += u.get("cache_creation_input_tokens", 0); st.cr += u.get("cache_read_input_tokens", 0)
                if not d.get("isSidechain"): st.ctx, st.model = tin, msg["model"]
                model = msg["model"].replace("claude-", "")
                st.models[model] = st.models.get(model, 0) + c
                day = datetime.fromtimestamp(t).date()
                dd = _days.setdefault(day, {})
                dd[model] = dd.get(model, 0) + c
                _days_tok[day] = _days_tok.get(day, 0) + tin + u.get("output_tokens", 0)
                dn = _days_n.setdefault(day, [0, 0]); dn[0] += 1; dn[1] += u.get("output_tokens", 0)
                if t >= today_start:
                    st.today += c
                    m = _tok_today.setdefault(model, [0, 0, 0, 0, 0])  # entrada, salida, caché escrita, caché leída, respuestas
                    m[0] += u.get("input_tokens", 0); m[1] += u.get("output_tokens", 0)
                    m[2] += u.get("cache_creation_input_tokens", 0); m[3] += u.get("cache_read_input_tokens", 0); m[4] += 1
    except OSError:
        pass
    return st

def refresh_usage(force_paths=()):
    global _today
    today = datetime.now().date()
    if today != _today:  # nuevo día: se recalcula todo
        _files.clear(); _seen.clear(); _days.clear(); _tok_today.clear(); _today = today
        _seen_tools.clear(); _days_tok.clear(); _days_n.clear(); _days_skill.clear(); _days_mcp.clear(); _days_sh.clear()
    today_start = datetime.combine(today, datetime.min.time()).timestamp()
    # todas las transcripciones (Claude Code borra las de más de 30 días): después solo se lee lo nuevo de cada una
    paths = set(force_paths) | set(glob.glob(f"{PROJECTS}/*/*.jsonl") + glob.glob(f"{PROJECTS}/*/*/subagents/*.jsonl"))
    for f in sorted(paths, key=lambda p: os.path.getmtime(p) if os.path.exists(p) else 0):
        scan(f, today_start)
    save_history()

# ── Historia de uso: un resumen por día que sobrevive a la limpieza de Claude Code ─────────
HISTORY = os.path.expanduser("~/.local/share/panel/historia.json")
_hist, _hist_saved = None, 0

def history():
    """Días leídos de las transcripciones, completados con los guardados. Por día vale el que tenga más tokens:
    si Claude Code ya borró parte de las transcripciones de un día, se conserva lo que se guardó antes."""
    global _hist
    if _hist is None:
        try: _hist = json.load(open(HISTORY, encoding="utf-8"))
        except (OSError, ValueError): _hist = {}
    days = dict(_hist)
    for day in set(_days_tok) | set(_days_skill) | set(_days_mcp) | set(_days_sh) | set(_days):
        k = day.isoformat()
        cur = {"tok": _days_tok.get(day, 0), "cost": round(sum(_days.get(day, {}).values()), 4),
               "skills": _days_skill.get(day, {}), "mcp": _days_mcp.get(day, {}), "sh": _days_sh.get(day, {})}
        if k not in days or cur["tok"] >= days[k].get("tok", 0): days[k] = {**cur, **({"ag": days[k]["ag"]} if days.get(k, {}).get("ag") else {})}
    for day, per in _ag_days.items():  # otros agentes: por agente vale el que tenga más tokens (lo guardado o lo leído)
        k = day.isoformat(); e = days.setdefault(k, {"tok": 0, "cost": 0, "skills": {}, "mcp": {}}); ag = dict(e.get("ag") or {})
        for key, (tok, cost) in per.items():
            if tok and tok >= (ag.get(key) or [0])[0]: ag[key] = [tok, round(cost, 4) if cost is not None else None]
        if ag: days[k] = {**e, "ag": ag}
    return days

def save_history(every=300):
    global _hist, _hist_saved
    if time.time() - _hist_saved < every: return
    _hist_saved = time.time()
    try:
        days = history()
        os.makedirs(os.path.dirname(HISTORY), exist_ok=True)
        tmp = f"{HISTORY}.{os.getpid()}.tmp"
        with open(tmp, "w", encoding="utf-8") as fh: json.dump(days, fh, separators=(",", ":"), sort_keys=True)
        os.replace(tmp, HISTORY); _hist = days
    except OSError: pass

def usage_top(days, kind, n_days, limit=8):
    """Más usados en los últimos n_days (kind: skills, mcp o sh)."""
    since = (datetime.now().date() - timedelta(days=n_days - 1)).isoformat(); tot = {}
    for k, v in days.items():
        if k >= since:
            for name, c in (v.get(kind) or {}).items(): tot[name] = tot.get(name, 0) + c
    return sorted(tot.items(), key=lambda x: -x[1])[:limit]

# ── Qué hizo: lee el final de una transcripción ─────────────────────────────────────────────
TOOL_KEYS = ("description", "command", "file_path", "path", "pattern", "url", "query", "skill", "prompt", "subject")

def tool_summary(name, inp):
    if not isinstance(inp, dict): return name
    for k in TOOL_KEYS:
        v = inp.get(k)
        if isinstance(v, str) and v.strip():
            if k in ("file_path", "path"): v = short_path(v)
            return f"{name} · {v}"
    return name

def activity(path, n=10, tail=256 * 1024):
    """Últimas acciones: herramientas usadas y textos del modelo, con su hora."""
    ev = []
    try:
        with open(path, "rb") as fh:
            fh.seek(0, 2); size = fh.tell(); fh.seek(max(0, size - tail))
            data = fh.read().split(b"\n")
        if size > tail: data = data[1:]
    except OSError:
        return ev
    for raw in data:
        if b'"assistant"' not in raw: continue
        try: d = json.loads(raw)
        except ValueError: continue
        if d.get("type") != "assistant": continue
        try: t = datetime.fromisoformat(d.get("timestamp", "").replace("Z", "+00:00")).timestamp()
        except ValueError: t = 0
        for blk in (d.get("message") or {}).get("content") or []:
            if not isinstance(blk, dict): continue
            if blk.get("type") == "tool_use":
                ev.append((t, "tool", tool_summary(blk.get("name", "?"), blk.get("input"))))
            elif blk.get("type") == "text" and blk.get("text", "").strip():
                ev.append((t, "text", blk["text"].strip()))
    return ev[-n:]

def first_prompt(path):
    """La instrucción que recibió el agente (primer mensaje de usuario)."""
    try:
        with open(path, "rb") as fh:
            for _ in range(20):
                raw = fh.readline()
                if not raw: break
                try: d = json.loads(raw)
                except ValueError: continue
                if d.get("type") != "user": continue
                c = (d.get("message") or {}).get("content")
                if isinstance(c, list): c = " ".join(b.get("text", "") for b in c if isinstance(b, dict))
                if isinstance(c, str) and c.strip(): return c.strip()
    except OSError:
        pass
    return ""

# ── Procesos ────────────────────────────────────────────────────────────────────────────────
_pcache = {}

def cached(pid):
    p = _pcache.get(pid)
    try:
        if p is None or not p.is_running():
            p = _pcache[pid] = psutil.Process(pid); p.cpu_percent(None)
    except psutil.Error:
        _pcache.pop(pid, None); return None
    return p

_kids = {}  # pid → hijos; se arma una vez por ciclo en system_info() en lugar de recorrer /proc por cada sesión

def descendants(pid):
    out, todo = [], list(_kids.get(pid, ()))
    while todo:
        c = todo.pop(); out.append(c); todo.extend(_kids.get(c, ()))
    return out

def proc_tree(p):
    rows = []
    for kpid in descendants(p.pid):
        k = cached(kpid)
        if not k: continue
        try:
            cl = k.cmdline()
            args = " ".join(cl[1:]) if cl else ""
            if "shell-snapshots/snapshot-" in args: continue  # envoltorio del Bash de Claude: se listan sus hijos
            name = os.path.basename(cl[0]) if cl else k.name()
            if name and name[0].isdigit(): name = "claude:" + k.name()  # binarios internos (ripgrep, etc.)
            rows.append(dict(pid=k.pid, cpu=k.cpu_percent(None), rss=k.memory_info().rss, name=name, args=args,
                             start=k.create_time(), cwd=_safe(k.cwd)))
        except psutil.Error:
            pass
    for pid in [x for x in _pcache if not psutil.pid_exists(x)]: _pcache.pop(pid, None)  # sin acumular
    return sorted(rows, key=lambda r: (-r["cpu"], -r["rss"]))

def _safe(fn):
    try: return fn()
    except psutil.Error: return ""

# ── Límites de uso (los escribe la status line de cada sesión) ─────────────────────────────
STATUS_FILE = os.path.expanduser("~/.cache/claude-status.json")   # formato antiguo (un solo archivo)
STATUS_DIR = os.path.expanduser("~/.cache/claude-status.d")       # un archivo por sesión

def best_limits():
    """Una sesión inactiva conserva el porcentaje de su última respuesta, que puede ser viejo. Dentro de una
    misma ventana el uso solo sube: vale la ventana más reciente y, en ella, el porcentaje más alto."""
    now = time.time(); best = {}
    for f in glob.glob(f"{STATUS_DIR}/*.json") + [STATUS_FILE]:
        try: d = json.load(open(f, encoding="utf-8")); mt = os.path.getmtime(f)
        except (OSError, ValueError): continue
        for key, r in (d.get("rate_limits") or {}).items():
            if not isinstance(r, dict): continue
            rs = r.get("resets_at") or 0
            if rs and rs < now: continue  # esa ventana ya se reinició
            cand = (round(rs / 300), r.get("used_percentage", 0))
            if key not in best or cand > best[key][0] or (cand == best[key][0] and mt > best[key][2]):
                best[key] = (cand, r, mt)
    ages = [now - v[2] for v in best.values()]
    return {k: v[1] for k, v in best.items()}, (min(ages) if ages else None)

def level(p): return GREEN if p < 60 else YELLOW if p < 85 else RED

def bar(p, w):
    p = max(0, min(100, p)); n = round(p * w / 100)
    return f"{level(p)}{'◼' * n}{FAINT}{'◼' * (w - n)}{R}"

def size_h(n):
    for u in ("B", "KB", "MB", "GB", "TB"):
        if n < 1024: return f"{n:.0f} {u}" if u in ("B", "KB") else f"{n:.1f} {u}"
        n /= 1024
    return f"{n:.1f} PB"

# ── Fuentes lentas en segundo plano: fastfetch (cada 5 min) y Tailscale (cada 5 s) ──────────
_bg = {"ff": {}, "ts": None, "ts_err": None}

def _poll(fn, every):
    def loop():
        while True:
            try: fn()
            except Exception: pass
            time.sleep(every)
    threading.Thread(target=loop, daemon=True).start()

def _os_name():
    if MACOS: return f"macOS {platform.mac_ver()[0]}".strip()
    if WINDOWS: return f"Windows {platform.release()} ({platform.version()})"
    try: return platform.freedesktop_os_release().get("PRETTY_NAME") or "Linux"
    except (AttributeError, OSError): return "Linux"

def _basic_info():
    """Lo que fastfetch daría, sacado de Python, para equipos sin fastfetch."""
    try: user = getpass.getuser()
    except Exception: user = ""
    return {"Title": {"userName": user, "hostName": socket.gethostname()}, "OS": {"prettyName": _os_name()},
            "Kernel": {"release": platform.release()}, "Host": {"name": platform.node()},
            "CPU": {"cpu": platform.processor() or platform.machine(), "cores": {"logical": os.cpu_count()}}}

def _fastfetch():
    if not shutil.which("fastfetch"):
        ff = _basic_info(); ff["Shell"], ff["Terminal"] = shell_and_terminal(); _bg["ff"] = ff; return
    out = subprocess.run(["fastfetch", "--format", "json", "-s",
                          "title:os:host:kernel:packages:de:wm:cpu:gpu:display:localip"],
                         capture_output=True, text=True, timeout=10).stdout
    ff = {m["type"]: m.get("result") for m in json.loads(out) if "result" in m}
    ff["Shell"], ff["Terminal"] = shell_and_terminal()
    _bg["ff"] = ff

SHELLS = {"bash", "zsh", "fish", "sh", "dash", "ksh", "tcsh", "nu", "xonsh", "elvish"}
SKIP = {"tmux: server", "tmux", "screen", "sudo", "su", "login", "claude", "python3", "python", "node", "sshd-session"}
TERMNAMES = {"ptyxis-agent": "Ptyxis", "ptyxis": "Ptyxis", "gnome-terminal-server": "GNOME Terminal", "kgx": "Console",
             "konsole": "Konsole", "kitty": "kitty", "alacritty": "Alacritty", "wezterm-gui": "WezTerm", "ghostty": "Ghostty",
             "xterm": "xterm", "tilix": "Tilix", "terminator": "Terminator", "code": "VS Code", "foot": "foot", "warp": "Warp"}

def shell_and_terminal():
    """fastfetch ve a este script como su padre: el shell y la terminal se buscan subiendo por los procesos."""
    shell, term = None, None
    try: p = psutil.Process(os.getpid()).parent()
    except psutil.Error: p = None
    while p and p.pid > 1:
        try: name = p.name()
        except psutil.Error: break
        name = name[:-4] if name.lower().endswith(".exe") else name
        if name in SHELLS and not shell: shell = name
        elif shell and name not in SHELLS and name not in SKIP:
            term = TERMNAMES.get(name, name); break
        try: p = p.parent()
        except psutil.Error: break
    shell = shell or os.path.basename(os.environ.get("SHELL", "")) or ("PowerShell" if WINDOWS else "")
    ver = ""
    try:
        if not shell or not shutil.which(shell): raise OSError
        v = subprocess.run([shell, "--version"], capture_output=True, text=True, timeout=2).stdout
        m = re.search(r"(\d+\.\d+(?:\.\d+)?)", v); ver = m.group(1) if m else ""
    except (OSError, subprocess.TimeoutExpired): pass
    if os.environ.get("TMUX"): term = f"{term or '?'} · tmux"
    return {"prettyName": shell, "version": ver}, {"prettyName": term or os.environ.get("TERM_PROGRAM", "?"), "version": ""}

def _tailscale_bin():
    for c in ("tailscale", "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
              os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), "Tailscale", "tailscale.exe")):
        if shutil.which(c) or os.path.isfile(c): return c
    return "tailscale"

def _tailscale():
    try:
        p = subprocess.run([_tailscale_bin(), "status", "--json"], capture_output=True, text=True, timeout=3)
        _bg["ts"], _bg["ts_err"] = json.loads(p.stdout), None
    except (FileNotFoundError, PermissionError): _bg["ts"], _bg["ts_err"] = None, "no instalado"
    except (subprocess.TimeoutExpired, ValueError): _bg["ts"], _bg["ts_err"] = None, "sin conexión"

def tailnet():
    """Dispositivos: este primero, luego en línea, luego por última conexión."""
    d = _bg["ts"]
    if not d or d.get("BackendState") != "Running": return []
    def seen(p):
        try: return datetime.fromisoformat((p.get("LastSeen") or "1970-01-01T00:00:00Z").replace("Z", "+00:00")).timestamp()
        except ValueError: return 0
    devs = [dict(d.get("Self") or {}, Online=True, _me=True)] + list((d.get("Peer") or {}).values())
    for p in devs:
        p["_name"] = (p.get("DNSName") or "").split(".")[0] or p.get("HostName", "?")
        p["_seen"] = seen(p)
    return sorted(devs, key=lambda p: (0 if p.get("_me") else 1 if p.get("Online") else 2, 0 if p.get("Online") else -p["_seen"]))

# ── Sistema ─────────────────────────────────────────────────────────────────────────────────
_net_prev = None
DISK_ROOT = (os.environ.get("SystemDrive", "C:") + "\\") if WINDOWS else "/"
_temp_file = []  # se busca una vez: recorrer todos los sensores en cada ciclo tarda ~90 ms

def cpu_temp():
    if not sys.platform.startswith("linux"):
        try:
            for name, rows in (psutil.sensors_temperatures() or {}).items():
                if rows and rows[0].current: return rows[0].current
        except (AttributeError, OSError): pass
        return None
    if not _temp_file:
        for name in ("k10temp", "coretemp", "zenpower", "acpitz"):
            hit = next((d for d in sorted(glob.glob("/sys/class/hwmon/hwmon*"))
                        if open(f"{d}/name", encoding="utf-8").read().strip() == name and os.path.exists(f"{d}/temp1_input")), None)
            if hit: _temp_file.append(f"{hit}/temp1_input"); break
        else: _temp_file.append(None)
    try: return int(open(_temp_file[0]).read()) / 1000 if _temp_file[0] else None
    except (OSError, ValueError): _temp_file.clear(); return None

def system_info():
    global _net_prev
    s = {"cpu": psutil.cpu_percent(), "vm": psutil.virtual_memory(),
         "swap": psutil.swap_memory(), "disk": psutil.disk_usage(DISK_ROOT), "boot": psutil.boot_time(), "temp": None}
    s["temp"] = cpu_temp()
    try: s["bat"] = psutil.sensors_battery()
    except Exception: s["bat"] = None
    n = psutil.net_io_counters(); t = time.time()
    s["net"] = (((n.bytes_recv - _net_prev[1]) / (t - _net_prev[0]), (n.bytes_sent - _net_prev[2]) / (t - _net_prev[0]))
                if _net_prev and t > _net_prev[0] else None)
    _net_prev = (t, n.bytes_recv, n.bytes_sent)
    top = []; _kids.clear()
    for p in psutil.process_iter(["pid", "ppid", "name", "cpu_percent", "memory_info"]):
        try:
            _kids.setdefault(p.info["ppid"], []).append(p.info["pid"])
            top.append((p.info["cpu_percent"] or 0, p.info["memory_info"].rss, p.info["name"], p.info["pid"]))
        except (psutil.Error, AttributeError): pass
    s["top"] = sorted(top, reverse=True)[:15]
    return s

# ── Recolección de datos ────────────────────────────────────────────────────────────────────
STATUS = {"busy": (GREEN, "●", "trabajando"), "shell": (GREEN, "●", "ejecutando comando"), "waiting": (YELLOW, "◉", "esperando"), "idle": (DIM, "○", "inactiva")}
def claude_version(exe=None):
    """Versión de Claude Code: el instalador nativo deja cada versión en …/claude/versions/X.Y.Z."""
    try: path = exe or os.path.realpath(shutil.which("claude") or "")
    except OSError: return ""
    v = os.path.basename(path.replace(" (deleted)", ""))
    return v if re.fullmatch(r"\d+\.\d+\.\d+", v) else ""

def proc_argv(p):
    """Argumentos con que se abrió la sesión (para reabrirla igual al reiniciar herdr)."""
    try: return p.cmdline()[1:]
    except (psutil.Error, OSError): return []

def proc_version(p):
    try: return claude_version(p.exe())
    except (psutil.Error, OSError): return ""

_bgs = {"t": 0, "list": []}
def bg_sessions(every=10):
    """Sesiones en segundo plano (claude --bg) según `claude agents --json --all` (~0,1 s, cada 10 s)."""
    if time.time() - _bgs["t"] < every: return _bgs["list"]
    _bgs["t"] = time.time()
    try:
        out = subprocess.run([shutil.which("claude") or "claude", "agents", "--json", "--all"], capture_output=True, text=True, timeout=10).stdout
        _bgs["list"] = [x for x in json.loads(out) if x.get("kind") == "background"]
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return _bgs["list"]

def bg_parent(b):
    """La sesión de la que salió una sesión en segundo plano («--fork-session --resume …/<id>.jsonl» en su proceso o el
    de su anfitrión): así herdr puede mostrar trabajando al panel cuya conversación siguió en segundo plano."""
    pid = b.get("pid")
    if not pid: return None
    try:
        p = psutil.Process(pid)
        for q in (p, p.parent()):
            args = q.cmdline() if q else []
            if "--resume" in args:
                i = args.index("--resume")
                sid = os.path.basename(args[i + 1]) if i + 1 < len(args) else ""
                sid = sid[:-6] if sid.endswith(".jsonl") else sid
                return sid if sid and sid != b.get("sessionId") else None
    except (psutil.Error, ValueError):
        pass
    return None

BGSTATE = {"running": "trabajando", "working": "trabajando", "busy": "trabajando", "idle": "esperando", "waiting": "esperando",
           "done": "terminado", "failed": "falló", "stopped": "detenido", "killed": "detenido"}

def copy_text(text):
    """Copia al portapapeles: wl-copy/xclip en este equipo; si es una conexión SSH, OSC 52 (lo copia la terminal del otro lado)."""
    if not os.environ.get("SSH_CONNECTION"):
        for cmd in (["pbcopy"], ["clip"], ["wl-copy"], ["xclip", "-selection", "clipboard"]):
            if shutil.which(cmd[0]) and (cmd[0] in ("pbcopy", "clip", "xclip") or os.environ.get("WAYLAND_DISPLAY")):
                try: subprocess.run(cmd, input=text, text=True, timeout=3); return True
                except (OSError, subprocess.SubprocessError): pass
    import base64
    sys.stdout.write(f"\033]52;c;{base64.b64encode(text.encode()).decode()}\a"); sys.stdout.flush(); return True

_herdr = {"t": 0, "list": []}
def herdr_bin():
    """Ruta de herdr: la del PATH o, si no está ahí, las carpetas donde lo deja el instalador. En Windows el PATH
    del usuario apunta a una carpeta con la versión, que un proceso abierto antes de instalar o actualizar no ve."""
    if time.time() - _hbin["t"] < 60: return _hbin["v"]
    v = shutil.which("herdr")
    if not v:
        home = os.path.expanduser("~")
        if sys.platform == "win32":
            local = os.environ.get("LOCALAPPDATA") or os.path.join(home, "AppData", "Local")
            cands = [os.path.join(local, "Programs", "Herdr", "bin")]
            rel = os.path.join(home, ".herdr", "packages", "standalone", "releases")
            try:
                for d in sorted(os.listdir(rel), key=lambda x: [int(n) if n.isdigit() else n for n in re.split(r"(\d+)", x)], reverse=True):
                    cands += [os.path.join(rel, d), os.path.join(rel, d, "bin")]
            except OSError: pass
            exe = "herdr.exe"
        else:
            cands = [os.path.join(home, ".local", "bin"), os.path.join(home, ".herdr", "bin"), "/opt/homebrew/bin", "/usr/local/bin"]
            exe = "herdr"
        v = next((os.path.join(d, exe) for d in cands if os.path.isfile(os.path.join(d, exe))), None)
    _hbin.update(t=time.time(), v=v)
    return v
_hbin = {"t": 0, "v": None}

HERDR_ST = {"working": "trabajando", "blocked": "esperando", "idle": "inactiva", "done": "terminado", "unknown": "—"}
def herdr_sessions(every=5):
    """Sesiones de herdr (multiplexor para agentes) con sus espacios y agentes. Solo lee: `session list`,
    `workspace list`, `agent list` y `pane list` (la etiqueta que el usuario le puso a cada panel) por el socket
    local (~5 ms cada uno). Vacío si herdr no está instalado."""
    if time.time() - _herdr["t"] < every: return _herdr["list"]
    _herdr["t"] = time.time()
    if not herdr_bin(): _herdr["list"] = []; return []
    def run(*a):
        try: return json.loads(subprocess.run([herdr_bin(), *a], capture_output=True, text=True, timeout=3).stdout or "{}")
        except (OSError, ValueError, subprocess.SubprocessError): return {}
    out = []
    for x in run("session", "list", "--json").get("sessions", []):
        h = {"name": x.get("name", "?"), "running": bool(x.get("running")), "workspaces": [], "agents": []}
        if h["running"]:
            h["workspaces"] = [{"label": w.get("label", ""), "tabs": w.get("tab_count", 0), "panes": w.get("pane_count", 0),
                                "status": w.get("agent_status", "unknown")}
                               for w in run("--session", h["name"], "workspace", "list").get("result", {}).get("workspaces", [])]
            labels = {x.get("pane_id"): (x.get("label") or "").strip()
                      for x in run("--session", h["name"], "pane", "list").get("result", {}).get("panes", [])}
            h["agents"] = [{"agent": a.get("agent", "?"), "label": labels.get(a.get("pane_id"), ""),
                            "title": labels.get(a.get("pane_id")) or agent_title(h["name"], a, run),
                            "status": a.get("agent_status", "unknown"), "cwd": a.get("cwd", ""), "pane": a.get("pane_id", ""),
                            "focused": bool(a.get("focused")),
                            "claude": (a.get("agent_session") or {}).get("value") if a.get("agent") == "claude" else None,
                            "agy": _agy_pane.get((h["name"], a.get("pane_id", ""))) if a.get("agent") == "agy" else None}
                           for a in run("--session", h["name"], "agent", "list").get("result", {}).get("agents", [])]
        h["attach"] = f"herdr session attach {h['name']}"
        if h["running"]: h["server_version"] = herdr_server_version(h["name"])
        out.append(h)
    out.sort(key=lambda h: (not h["running"], not h["agents"], h["name"]))
    _herdr["list"] = out
    return out

_hver = {}
def herdr_server_version(name, every=60):
    """Versión del servidor de una sesión de herdr (`--session X status`, solo lectura; cada 60 s)."""
    t, v = _hver.get(name, (0, ""))
    if time.time() - t < every: return v
    try:
        out = subprocess.run([herdr_bin(), "--session", name, "status"], capture_output=True, text=True, timeout=3).stdout
        m = re.search(r"server:.*?version:\s*(\S+)", out, re.S)
        v = m.group(1) if m else ""
    except (OSError, subprocess.SubprocessError): v = ""
    _hver[name] = (time.time(), v)
    return v

def herdr_version():
    """Versión del herdr instalado (el cliente); la del servidor de cada sesión puede ser más vieja."""
    t, v = _hver.get("client", (0, ""))
    if time.time() - t < 60: return v
    try: v = (re.findall(r"\d+\.\d+\.\d+", subprocess.run([herdr_bin(), "--version"], capture_output=True, text=True, timeout=3).stdout) or [""])[0]
    except (OSError, subprocess.SubprocessError): v = ""
    _hver["client"] = (time.time(), v)
    return v

# Título de un shell («usuario@equipo: carpeta»): no es el nombre del agente
_PROMPT = re.compile(r"^[\w.-]+@[\w.-]+:\s?\S")

def agent_title(session, a, run):
    """Nombre de un agente de herdr: el título de su terminal (Claude Code pone ahí el nombre de la sesión). Si el
    agente no lo pone y queda el título del shell, se busca en sus archivos (agy) o se muestra el tipo de agente."""
    t = a.get("terminal_title_stripped") or a.get("name") or ""
    if a.get("agent") == "agy":  # siempre: también deja a mano su conversación y opciones para el reinicio
        n = agy_title(session, a.get("pane_id", ""), run)
        if n and (not t or _PROMPT.match(t)): return n
    return a.get("agent", "?") if not t or _PROMPT.match(t) else t

_agy = {}  # pid → (conversación, carpeta de agy, hora de lectura, nombre)
_agy_pane = {}  # (sesión, panel) → {"conv", "argv"}: para reabrirlo igual al reiniciar la sesión
def agy_title(session, pane, run):
    """Nombre de la conversación de agy (Antigravity CLI) que corre en un panel de herdr. Su proceso mantiene
    abierto <carpeta de agy>/presence/<conversación>.lock; el nombre (el de /rename, o el primer mensaje) está en
    conversation_summaries.db, que se abre solo para leer. Se relee cada 30 s por si se renombra."""
    import sqlite3
    try:
        fg = run("--session", session, "pane", "process-info", "--pane", pane).get("result", {}).get("process_info", {}).get("foreground_processes", [])
        pid = next((p.get("pid") for p in fg if p.get("name") == "agy"), None)
        if not pid: return ""
        conv, base, t, title = _agy.get(pid, (None, None, 0, ""))
        if conv and time.time() - t < 30: return title
        if not conv:
            lock = next((f.path for f in psutil.Process(pid).open_files()
                         if os.sep + "presence" + os.sep in f.path and f.path.endswith(".lock")), None)
            if not lock: return ""
            conv, base = os.path.basename(lock)[:-5], os.path.dirname(os.path.dirname(lock))
        c = sqlite3.connect(f"file:{os.path.join(base, 'conversation_summaries.db')}?mode=ro", uri=True, timeout=0.2)
        try: row = c.execute("select title, preview from conversation_summaries where conversation_id = ?", (conv,)).fetchone()
        finally: c.close()
        title = ((row[0] or row[1]) if row else "")[:80]
        if len(_agy) > 50: _agy.clear(); _agy_pane.clear()
        _agy[pid] = (conv, base, time.time(), title)
        try: argv = psutil.Process(pid).cmdline()[1:]
        except psutil.Error: argv = []
        _agy_pane[(session, pane)] = {"conv": conv, "argv": argv}
        return title
    except (psutil.Error, OSError, sqlite3.Error, AttributeError, TypeError):
        return ""

def herdr_of(session_id):
    """Nombre de la sesión de herdr donde corre esa sesión de Claude Code, si corre en una."""
    return next((h["name"] for h in _herdr["list"] for a in h["agents"] if a["claude"] == session_id), None)

AGSTATE = {"corriendo": (GREEN, "▶"), "esperando shell": (YELLOW, "◷"), "terminado": (DIM, "✓"), "detenido": (RED, "■"), "interrumpido": (ORANGE, "✗")}

def gather(quick=False):
    now = time.time(); si = system_info()  # primero: arma también el mapa de procesos hijos
    sessions = []
    for f in glob.glob(f"{SESSIONS}/*.json"):
        try: d = json.load(open(f, encoding="utf-8"))
        except (OSError, ValueError): continue
        p = cached(d.get("pid") or -1)
        try:
            if not p or ("claude" not in " ".join(p.cmdline()[:2]).lower() and p.name() != "claude"): continue
        except psutil.Error:
            continue
        d["_proc"] = p
        d["_version"] = d.get("version") or proc_version(p)
        sid = d.get("sessionId", "")
        rank = lambda x: ({"busy": 0, "shell": 0, "waiting": 1}.get(x.get("status"), 2), -x.get("startedAt", 0))
        prev = next((x for x in sessions if x.get("sessionId") == sid), None)
        if prev:  # la misma sesión abierta en otra terminal: una sola fila, con la más activa al frente
            if rank(d) < rank(prev):
                d["_copies"] = prev.pop("_copies") + [prev]; d.update(_file=prev["_file"], _agents=prev["_agents"])
                sessions[sessions.index(prev)] = d
            else:
                prev["_copies"].append(d)
            continue
        d["_copies"] = []
        hits = glob.glob(f"{PROJECTS}/*/{sid}.jsonl")
        d["_file"] = hits[0] if hits else None
        ags = []
        for meta in glob.glob(f"{PROJECTS}/*/{sid}/subagents/*.meta.json"):
            try: m = json.load(open(meta, encoding="utf-8"))
            except (OSError, ValueError): continue
            m["_id"] = os.path.basename(meta)[len("agent-"):-len(".meta.json")]
            m["_file"] = meta[: -len(".meta.json")] + ".jsonl"
            ags.append(m)
        d["_agents"] = ags
        sessions.append(d)
    if not quick:  # «quick»: sin leer los registros (lo lento al arrancar); costos y tokens quedan pendientes
        refresh_usage([s["_file"] for s in sessions if s["_file"]] +
                      [a["_file"] for s in sessions for a in s["_agents"] if os.path.exists(a["_file"])])
    today_start = datetime.combine(datetime.now().date(), datetime.min.time()).timestamp()
    for s in sessions:
        # Comandos del Bash de Claude que siguen vivos (los lanza con un shell-snapshot); su carpeta dice de qué agente son
        # si el agente trabaja en un worktree propio
        shells = []
        try:
            for c in s["_proc"].children():
                try:
                    if c.name().lower().removesuffix(".exe") in ("bash", "zsh", "sh") and "shell-snapshots" in " ".join(c.cmdline()): shells.append(c.cwd())
                except psutil.Error: pass
        except psutil.Error: pass
        s["_shells"] = len(shells)
        st = _files.get(s["_file"]) if s["_file"] else None
        s["_own"], s["_own_today"] = (st.cost, st.today) if st else (0, 0)
        for a in s["_agents"]:
            fs = _files.get(a["_file"])
            last = fs.last if fs and fs.last else (os.path.getmtime(a["_file"]) if os.path.exists(a["_file"]) else 0)
            if a.get("stoppedByUser"): state = "detenido"
            elif a.get("finished"):
                # Claude Code lo marca terminado aunque siga esperando un comando suyo en segundo plano
                wt = a.get("worktreePath")
                state = "esperando shell" if wt and any(c == wt or c.startswith(wt.rstrip("/\\") + os.sep) or c.startswith(wt + "/") for c in shells) else "terminado"
            elif now - last > 1800: state = "interrumpido"
            else: state = "corriendo"
            a.update(_state=state, _first=(fs.first if fs and fs.first else last), _last=last, _stat=fs,
                     _cost=fs.cost if fs else 0, _today=fs.today if fs else 0,
                     _is_today=last >= today_start)
        s["_sub"] = sum(a["_cost"] for a in s["_agents"]); s["_sub_today"] = sum(a["_today"] for a in s["_agents"])
        s["_running"] = sum(a["_state"] == "corriendo" for a in s["_agents"])
        s["_waiting_ag"] = sum(a["_state"] == "esperando shell" for a in s["_agents"])
        s["_today_n"] = sum(a["_is_today"] for a in s["_agents"])
        try: s["_cpu"], s["_rss"] = s["_proc"].cpu_percent(None), s["_proc"].memory_info().rss
        except psutil.Error: s["_cpu"], s["_rss"] = 0, 0
        s["_procs"] = proc_tree(s["_proc"])
    sessions.sort(key=lambda s: ({"busy": 0, "shell": 0, "waiting": 1}.get(s.get("status"), 2), -s.get("startedAt", 0)))
    jobs = []
    open_ids = {x.get("sessionId") for x in sessions}
    for b in bg_sessions():
        if b.get("sessionId") in open_ids and b.get("state") not in ("running", "working", "busy", "idle", "waiting"): continue
        short = b.get("id") or (b.get("sessionId") or "")[:8]
        try: d = json.load(open(f"{JOBS}/{short}/state.json", encoding="utf-8"))
        except (OSError, ValueError): d = {}
        try: up = datetime.fromisoformat(d.get("updatedAt", "").replace("Z", "+00:00")).timestamp()
        except ValueError: up = (b.get("startedAt") or 0) / 1000
        d.update(daemonShort=short, name=b.get("name") or d.get("name") or short, cwd=b.get("cwd") or d.get("cwd"), _parent=bg_parent(b),
                 _up=up, _state=BGSTATE.get(b.get("state"), b.get("state", "?")), _attach=f"claude attach {short}")
        if d["_state"] in ("trabajando", "esperando") or now - up < 2 * 86400: jobs.append(d)
    jobs.sort(key=lambda d: -d["_up"])
    # herdr a veces ve «inactiva» una sesión de Claude que está trabajando: si la conocemos, manda su propio estado
    by_id = {x.get("sessionId"): x.get("status") for x in sessions}
    by_file = {x.get("sessionId"): x.get("_file") for x in sessions}
    for h in herdr_sessions():
        for a in h["agents"]:
            st = by_id.get(a.get("claude"))
            if st: a["status"] = {"busy": "working", "shell": "working", "waiting": "blocked", "idle": "idle"}.get(st, a["status"])
            fs = _files.get(by_file.get(a.get("claude")))
            if fs and fs.last: a["last"] = fs.last
            else:  # sesión de Claude que no está abierta aquí: la fecha de su historial
                hit = glob.glob(f"{PROJECTS}/*/{a['claude']}.jsonl") if a.get("claude") else []
                a["last"] = os.path.getmtime(hit[0]) if hit else 0
    # arriba las que están trabajando, luego las que esperan; dentro de cada grupo, la de actividad más reciente
    HRANK = {"working": 0, "blocked": 1}
    hrank = lambda ags: min((HRANK.get(a["status"], 2) for a in ags), default=3)
    for h in herdr_sessions():
        h["agents"].sort(key=lambda a: (HRANK.get(a["status"], 2), -a.get("last", 0)))
        h["last"] = max((a.get("last", 0) for a in h["agents"]), default=0)
    herdr_sessions().sort(key=lambda h: (not h["running"], hrank(h["agents"]), -h["last"], h["name"]))
    return sessions, jobs, si

# ── Vistas ──────────────────────────────────────────────────────────────────────────────────
# Cada vista devuelve (encabezado: list[str], filas: list[Row]).
# Row = (clave o None si no se puede seleccionar, texto, acción al pulsar Enter o None)
expanded = set()

def section(t, color, W, note=""):
    n = f"  {FAINT}{note}{R}" if note else ""
    return (None, f"{color}{B}{t}{R}{n} {FAINT}{'─' * max(0, W - len(t) - vlen(note) - 4)}{R}", None)

def kv(label, value): return (None, f"  {DIM}{label:<16}{R}{value}", None)

def wrap_rows(text, W, color=TEXT, indent=4, limit=None):
    lines = []
    for para in str(text).splitlines() or [""]:
        lines += textwrap.wrap(para, max(20, W - indent)) or [""]
    if limit and len(lines) > limit: lines = lines[:limit] + ["…"]
    return [(None, " " * indent + f"{color}{l}{R}", None) for l in lines]

def title_line(t, color, w, note=""):
    n = f"  {FAINT}{note}{R}" if note else ""
    return f"{color}{B}{t}{R}{n} {FAINT}{'─' * max(0, w - dwidth(t) - vlen(note) - 4)}{R}"

# Colores de las etiquetas, en degradé como en la configuración de fastfetch
KEYCOL = [rgb(10, 132, 255), rgb(38, 119, 247), rgb(66, 105, 238), rgb(94, 92, 230), rgb(126, 91, 234),
          rgb(159, 91, 238), rgb(191, 90, 242), rgb(212, 78, 193), rgb(234, 67, 144), rgb(255, 55, 95)]

def equipo_lines(w):
    ff = _bg["ff"]
    if not ff: return [title_line("Equipo", BLUE, w), f"  {FAINT}leyendo fastfetch…{R}"]
    g = lambda k: ff.get(k) or {}
    items = [("os", g("OS").get("prettyName", ""))]
    h = g("Host"); items.append(("host", h.get("sku") or h.get("name", "")))
    items.append(("kernel", g("Kernel").get("release", "")))
    items.append(("uptime", dur(time.time() - psutil.boot_time())))
    pk = g("Packages")
    items.append(("pkgs", ", ".join(f"{v} {n}" for n, v in pk.items() if isinstance(v, int) and v and n != "all")))
    sh, te = g("Shell"), g("Terminal")
    items.append(("shell", " · ".join(x for x in (f"{sh.get('prettyName', '')} {sh.get('version', '')}".strip(), te.get("prettyName", "")) if x)))
    de, wm = g("DE"), g("WM")
    items.append(("entorno", f"{de.get('prettyName', '')} {de.get('version', '')}".strip() + (f" · {wm.get('protocolName')}" if wm.get("protocolName") else "")))
    c = g("CPU"); items.append(("cpu", f"{c.get('cpu', '')} ({(c.get('cores') or {}).get('logical', '?')})"))
    for gp in ff.get("GPU") or []: items.append(("gpu", gp.get("name", "")))
    for dp in ff.get("Display") or []:
        o = dp.get("output") or {}
        items.append(("pantalla", f"{o.get('width')}×{o.get('height')} {o.get('refreshRate', 0):.0f}Hz {dp.get('name', '')}"))
    for ip in ff.get("LocalIp") or []:
        items.append(("ip", f"{(ip.get('ipv4') or '').split('/')[0]} {FAINT}{ip.get('name', '')}"))
    t = g("Title")
    who = f"{BLUE}{B}{t.get('userName', os.environ.get('USER', ''))}{R}{DIM}@{R}{BLUE}{B}{t.get('hostName', '')}{R}"
    items = [i for i in items if i[1]]
    out = [title_line("Equipo", BLUE, w), f"  {who}"]
    for i, (key, val) in enumerate(items):
        out.append(f"  {KEYCOL[min(i * len(KEYCOL) // max(1, len(items)), len(KEYCOL) - 1)]}{key:<9}{R}{TEXT}{val}{R}")
    return out

def _bw(w): return max(6, min(24, w - 29))

def claude_lines(w, sessions):
    bw = _bw(w)
    rl, age = best_limits()
    out = [title_line("Claude Code", PURPLE, w, f"hace {dur(age)}" if age and age >= 120 else "")]
    for key, label in (("five_hour", "Bloque 5h"), ("seven_day", "Semana")):
        r = rl.get(key)
        if r:
            p = round(r.get("used_percentage", 0)); rs = r.get("resets_at") or 0
            out.append(f"  {DIM}{label:<10}{R}{bar(p, bw)} {level(p)}{p:>3}%{R}" + (f" {DIM}↻{dur(rs - time.time())}{R}" if rs else ""))
        else:
            out.append(f"  {DIM}{label:<10}{FAINT}sin datos{R}")
    tk = list(_tok_today.values())
    out.append(f"  {DIM}{'Tokens':<10}{TEXT}{B}{human(sum(sum(m[:4]) for m in tk))}{R} {DIM}hoy · {sum(m[4] for m in tk)} resp"
               + (f" · salida {TEXT}{human(sum(m[1] for m in tk))}" if w >= 52 else "") + R)
    today = datetime.now().date()
    per_day = [sum(_days.get(today - timedelta(days=i), {}).values()) for i in range(6, -1, -1)]
    out.append(f"  {DIM}{'Costo':<10}{ORANGE}{B}{money(per_day[-1])}{R} {DIM}hoy · 7d {TEXT}{money(sum(per_day))} {ORANGE}{spark(per_day)}{R}")
    run = sum(s["_running"] for s in sessions); work = sum(s.get("status") in ("busy", "shell") for s in sessions)
    wsh = sum(s["_waiting_ag"] for s in sessions)
    out.append(f"  {DIM}{'Sesiones':<10}{GREEN if work else DIM}● {work}{DIM}/{len(sessions)} trabajando · {GREEN if run else DIM}▶ {run}{DIM} subagente{'s' if run != 1 else ''}"
               + (f" · {YELLOW}◷ {wsh}{DIM} esperando shell" if wsh else "") + R)
    ver = claude_version(); old = sum(1 for s in sessions if s.get("_version") and s["_version"] != ver)
    out.append(f"  {DIM}{'Versión':<10}{TEXT}{ver or '?'}{R}" + (f" {YELLOW}· {old} sesi{'ones' if old != 1 else 'ón'} con una anterior{R}" if old else f" {DIM}· todas al día{R}"))
    return out

def sistema_lines(w, si):
    bw = _bw(w); out = [title_line("Sistema", TEAL, w)]
    row = lambda label, val: out.append(f"  {DIM}{label:<10}{R}{val}")
    pct = lambda p: f"{bar(p, bw)} {level(p)}{p:>3.0f}%{R}"
    row("CPU", pct(si["cpu"]) + (f" {DIM}{si['temp']:.0f}°C{R}" if si["temp"] else ""))
    vm = si["vm"]; row("Memoria", pct(vm.percent) + f" {DIM}{size_h(vm.total)}{R}")
    if si["swap"].total: row("Swap", pct(si["swap"].percent) + f" {DIM}{size_h(si['swap'].used)}{R}")
    du = si["disk"]; row("Disco /", pct(du.percent) + f" {DIM}{size_h(du.free)}{' libre' if w >= 50 else ''}{R}")
    row("Red", f"{GREEN}↓ {size_h(si['net'][0])}/s{R}  {BLUE}↑ {size_h(si['net'][1])}/s{R}" if si["net"] else f"{DIM}midiendo…{R}")
    if si["bat"]: row("Batería", pct(si["bat"].percent) + (" ⚡" if si["bat"].power_plugged else ""))
    return out

def short_ago(sec):
    return f"{int(sec // 60)}m" if sec < 3600 else f"{int(sec // 3600)}h" if sec < 86400 else f"{int(sec // 86400)}d"

def tailnet_lines(w, limit=7):
    devs = tailnet(); ts = _bg["ts"] or {}
    if not devs:
        st = ts.get("BackendState") if ts else None
        return [title_line("Tailnet", PINK, w), f"  {FAINT}{_bg['ts_err'] or (st if st and st != 'Running' else 'leyendo…')}{R}"]
    on = sum(bool(p.get("Online")) for p in devs)
    out = [title_line(f"Tailnet {on}/{len(devs)}", PINK, w, "t abrir")]
    nw = max(8, min(24, w - 24)); now = time.time()
    for p in devs[:limit]:
        ip = (p.get("TailscaleIPs") or ["—"])[0]
        if p.get("_me"): out.append(f"  {BLUE}●{R} {TEXT}{B}{pad(cut(p['_name'], nw), nw)}{R} {DIM}{ip:<15}{R} {BLUE}←{R}")
        elif p.get("Online"): out.append(f"  {GREEN}●{R} {TEXT}{pad(cut(p['_name'], nw), nw)}{R} {DIM}{ip:<15}{R}"
                                         + (f" {ORANGE}⇄{R}" if p.get("ExitNode") else ""))
        else: out.append(f"  {FAINT}○ {pad(cut(p['_name'], nw), nw)} {ip:<15} {short_ago(now - p['_seen'])}{R}")
    if len(devs) > limit: out.append(f"  {FAINT}+{len(devs) - limit} más{R}")
    return out

def consumo_lines(w, si, n=4):
    out = [title_line("Más consumo", ORANGE, w, "p abrir")]
    nw = max(8, min(20, w - 22))
    for c, m, name, pid in si["top"][:n]:
        out.append(f"  {TEXT}{pad(cut(name, nw), nw)}{R} {level(min(c, 100))}{c:>5.1f}%{R} {DIM}{size_h(m):>9}{R}")
    return out

def band(cols, widths, gap=2):
    n = max(len(c) for c in cols)
    cols = [c + [""] * (n - len(c)) for c in cols]
    return [(None, (" " * gap).join(pad(l, w) for l, w in zip(parts, widths)).rstrip(), None) for parts in zip(*cols)]

def view_home(data, W):
    sessions, jobs, si = data
    now = time.time()
    rows = []
    stack3 = lambda *ls: [x for i, l in enumerate(ls) for x in ([""] if i else []) + l]
    if W >= 116:  # tres columnas
        w1 = (W - 4) * 32 // 100; w2 = (W - 4) * 36 // 100; w3 = W - 4 - w1 - w2
        rows += band([equipo_lines(w1), stack3(claude_lines(w2, sessions), sistema_lines(w2, si)),
                      stack3(tailnet_lines(w3), consumo_lines(w3, si))], [w1, w2, w3])
    elif W >= 76:  # dos columnas
        w1 = (W - 2) // 2; w2 = W - 2 - w1
        rows += band([equipo_lines(w1), stack3(claude_lines(w2, sessions), sistema_lines(w2, si))], [w1, w2])
        rows.append((None, "", None))
        rows += band([tailnet_lines(w1, 5), consumo_lines(w2, si)], [w1, w2])
    else:
        for part in (claude_lines(W, sessions), sistema_lines(W, si), tailnet_lines(W, 4), equipo_lines(W)):
            rows += [(None, l, None) for l in part] + [(None, "", None)]
    rows.append((None, "", None))

    # Sesiones de Claude Code (seleccionables)
    rows.append(section(f"Sesiones de Claude Code ({len(sessions)})", PURPLE, W, "Enter ver agentes · c copiar --resume"))
    nw = max(12, min(30, W - 60)); ew = 26 if W >= 100 else 16; aw = 16 if W >= 80 else 11; cur_ver = claude_version()
    show_dir = W >= 110
    for s in sessions:
        col, ico, txt = STATUS.get(s.get("status"), (DIM, "○", s.get("status", "?")))
        if s.get("status") == "waiting" and s.get("waitingFor"): txt = f"esperando {s['waitingFor']}"
        quiet = now - (s.get("statusUpdatedAt") or s.get("updatedAt") or now * 1000) / 1000
        txt = cut(f"{txt} · {dur(quiet)}" if W >= 100 else txt, ew)
        name = (s.get("name") or s["sessionId"][:8]) + (f" ×{len(s['_copies']) + 1}" if s["_copies"] else "")
        old = f"{YELLOW}v{s['_version']}{R} " if s.get("_version") and s["_version"] != cur_ver else ""
        hd = herdr_of(s["sessionId"]); old += f"{BLUE}herdr {hd}{R} " if hd else ""
        ag = (f"{GREEN}▶ {s['_running']} {'corriendo' if W >= 80 else ''}{R}" if s["_running"] else
              f"{DIM}{s['_today_n']} agentes hoy{R}" if s["_today_n"] else f"{FAINT}—{R}")
        rows.append((("s", s["sessionId"]),
                     f"{col}{ico}{R} {TEXT}{B}{pad(cut(name, nw), nw)}{R} {col}{txt:<{ew}}{R} "
                     f"{pad(ag, aw)} {ORANGE}{money(s['_own_today'] + s['_sub_today']):>8}{R}"
                     + (f"  {old}{FAINT}{short_path(s.get('cwd'))}{R}" if show_dir else f"  {old}" if old else ""), ("session", s["sessionId"])))
    if not sessions: rows.append((None, f"  {FAINT}no hay sesiones de Claude Code abiertas{R}", None))
    if jobs:
        rows.append((None, "", None))
        rows.append(section(f"Sesiones en segundo plano ({len(jobs)})", TEAL, W, "c copia el comando para entrar"))
        for j in jobs:
            txt = j["_state"]
            col = GREEN if txt == "trabajando" else YELLOW if txt == "esperando" else DIM if txt == "terminado" else ORANGE
            rows.append((("j", j["daemonShort"]),
                         f"{col}●{R} {TEXT}{pad(cut(j['name'], nw), nw)}{R} {col}{txt:<12}{R}{DIM}hace {dur(now - j['_up']):<8}{R} "
                         f"{BLUE}{j['_attach']}{R}  {FAINT}{cut(j.get('detail', ''), max(0, W - nw - 52))}{R}",
                         ("job", j["daemonShort"])))
    hs = herdr_sessions()
    if hs:
        live = [h for h in hs if h["running"]]
        rows.append((None, "", None))
        rows.append(section(f"herdr ({len(live)} de {len(hs)} activas)", BLUE, W, "c copia herdr session attach"))
        for h in hs:
            busy = any(a["status"] == "working" for a in h["agents"])
            col = GREEN if busy else TEXT if h["running"] else FAINT
            ico = "●" if busy else "○" if h["running"] else "·"
            ws = " · ".join(f"{w['label']} ({w['panes']} panel{'es' if w['panes'] != 1 else ''})" for w in h["workspaces"]) or ("" if h["running"] else "detenida")
            rows.append((("h", h["name"]), f"{col}{ico}{R} {TEXT}{B}{pad(cut(h['name'], nw), nw)}{R} {DIM}{cut(ws, max(10, W - nw - 4))}{R}", None))
            for a in h["agents"]:
                c2, _, t2 = STATUS.get({"working": "busy", "blocked": "waiting", "idle": "idle"}.get(a["status"], ""), (DIM, "○", HERDR_ST.get(a["status"], a["status"])))
                if a["status"] == "done": t2 = "terminado"
                rows.append((None, f"    {FAINT}└{R} {c2}{pad(cut(a['title'], nw - 2), nw - 2)}{R} {c2}{t2:<12}{R}{DIM}{a['agent']}{R}"
                             + (f"  {FAINT}{short_path(a['cwd'])}{R}" if show_dir else ""), None))
    return [], rows

def view_tailnet(data, W, _=None):
    devs = tailnet(); ts = _bg["ts"] or {}; now = time.time()
    if not devs: return [f"  {FAINT}{_bg['ts_err'] or 'Tailscale no está conectado'}{R}"], []
    on = sum(bool(p.get("Online")) for p in devs)
    head = [f"  {DIM}{on}/{len(devs)} en línea · {ts.get('MagicDNSSuffix', '')}{R}"]
    rows = [section("Dispositivos", PINK, W, "Enter para la ficha")]
    for p in devs:
        ip = (p.get("TailscaleIPs") or ["—"])[0]
        via = ("directo" if p.get("CurAddr") else f"relay {p.get('Relay')}" if p.get("Relay") else "") if p.get("Online") else ""
        ex = f"  {ORANGE}⇄ salida{R}" if p.get("ExitNode") else ""
        if p.get("_me"): txt = f"{BLUE}●{R} {TEXT}{B}{pad(cut(p['_name'], 24), 24)}{R} {DIM}{p.get('OS', ''):<9}{ip:<16}{R} {BLUE}← este{R}"
        elif p.get("Online"): txt = f"{GREEN}●{R} {TEXT}{pad(cut(p['_name'], 24), 24)}{R} {DIM}{p.get('OS', ''):<9}{ip:<16} {FAINT}{via}{R}{ex}"
        else: txt = f"{FAINT}○ {pad(cut(p['_name'], 24), 24)} {p.get('OS', ''):<9}{ip:<16} hace {dur(now - p['_seen'])}{R}"
        rows.append((("t", p.get("ID") or p["_name"]), txt, ("device", p.get("ID") or p["_name"])))
    return head, rows

# ── Uso: diagrama de cuadritos (tipo GitHub), skills y conectores ──────────────────────────
HEAT = [rgb(45, 51, 59), rgb(14, 68, 41), rgb(0, 109, 50), rgb(38, 166, 65), rgb(57, 211, 83)]
DIAS = ["lun", "", "mié", "", "vie", "", ""]
MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

def heat_weeks(days, weeks):
    """Columnas de semanas (lunes a domingo) que terminan en la actual; cada celda es (fecha, tokens) o None si es futura."""
    today = datetime.now().date(); start = today - timedelta(days=today.weekday() + 7 * (weeks - 1))
    cols = []
    for w in range(weeks):
        col = []
        for d in range(7):
            day = start + timedelta(days=7 * w + d)
            col.append(None if day > today else (day, (days.get(day.isoformat()) or {}).get("tok", 0)))
        cols.append(col)
    return cols

def heat_cuts(vals):
    """Cortes de los 4 niveles: cuartiles de los días con uso (como GitHub)."""
    v = sorted(x for x in vals if x > 0)
    return [v[min(len(v) - 1, len(v) * q // 4)] for q in (1, 2, 3)] if v else [1, 2, 3]

def heat_level(x, cuts): return 0 if x <= 0 else 1 + sum(x > c for c in cuts)

def view_usage(data, W, _=None):
    days = history(); rows = []
    weeks = max(4, min(53, (W - 8) // 2))
    cols = heat_weeks(days, weeks)
    cuts = heat_cuts([c[1] for col in cols for c in col if c])
    tot = sum(c[1] for col in cols for c in col if c); act = sum(1 for col in cols for c in col if c and c[1] > 0)
    best = max((c for col in cols for c in col if c), key=lambda c: c[1], default=None)
    rows.append(section(f"Tokens por día · últimas {weeks} semanas", GREEN, W,
                        f"{human(tot)} en {act} días" + (f" · récord {human(best[1])} el {best[0].day} {MESES[best[0].month - 1]}" if best and best[1] else "")))
    head = [" "] * (weeks * 2)
    for i, col in enumerate(cols):  # nombre del mes sobre la primera semana que lo empieza
        first = next((c for c in col if c), None)
        if first and (i == 0 or first[0].day <= 7):
            lab = MESES[first[0].month - 1]
            if all(ch == " " for ch in head[i * 2:i * 2 + 4]): head[i * 2:i * 2 + len(lab)] = list(lab)
    rows.append((None, f"      {DIM}{''.join(head)}{R}", None))
    for d in range(7):
        line = "".join(("  " if c is None else f"{HEAT[heat_level(c[1], cuts)]}■ ") for c in (col[d] for col in cols))
        rows.append((None, f"  {DIM}{DIAS[d]:<4}{R}{line}{R}", None))
    rows.append((None, f"      {DIM}menos {''.join(f'{h}■ ' for h in HEAT)}{DIM}más{R}   {FAINT}la historia se guarda en {short_path(HISTORY)}{R}", None))
    for kind, title, color in (("skills", "Skills más usadas", PURPLE), ("mcp", "Conectores más usados", BLUE),
                               ("sh", "Programas por terminal", ORANGE)):
        top30 = usage_top(days, kind, 30, 10); top7 = dict(usage_top(days, kind, 7, 100))
        rows.append((None, "", None))
        rows.append(section(f"{title} · 30 días", color, W, "usos en 7 días · 30 días"))
        if not top30: rows.append((None, f"  {FAINT}sin usos registrados{R}", None))
        mx = max((c for _, c in top30), default=1); nw = max(16, min(44, W - 50)); bw = max(6, min(30, W - nw - 26))
        for name, c in top30:
            n = max(1, round(c / mx * bw))
            rows.append(((kind, name), f"{TEXT}{pad(cut(name, nw), nw)}{R} {color}{'◼' * n}{FAINT}{'◼' * (bw - n)}{R} "
                                       f"{DIM}{top7.get(name, 0):>5}{R} {TEXT}{B}{c:>6}{R}", None))
    return [], rows

def view_procs(data, W, _=None):
    rows = [section("Procesos que más CPU usan", ORANGE, W, "Enter para el comando completo")]
    for c, m, name, pid in data[2]["top"]:
        rows.append((("x", pid), f"{TEXT}{pad(cut(name, 24), 24)}{R} {level(min(c, 100))}{c:>5.1f}%{R}  {DIM}{size_h(m):>9}  pid {pid}{R}",
                     ("pid", pid)))
    return [], rows

def view_device(data, W, did):
    p = next((x for x in tailnet() if (x.get("ID") or x["_name"]) == did), None)
    if not p: return [f"  {FAINT}El dispositivo ya no aparece en la tailnet.{R}"], []
    now = time.time()
    st = (f"{BLUE}● este equipo{R}" if p.get("_me") else f"{GREEN}● en línea{R}" if p.get("Online")
          else f"{DIM}○ desconectado · visto hace {dur(now - p['_seen'])} ({clock(p['_seen'])}){R}")
    head = [f"  {st}"]
    rows = [section("Ficha", PINK, W)]
    rows.append(kv("Nombre", f"{TEXT}{p['_name']}{R}" + (f"{DIM}  ({p.get('HostName')}){R}" if p.get("HostName") not in (None, p["_name"]) else "")))
    rows.append(kv("DNS", f"{TEXT}{(p.get('DNSName') or '').rstrip('.')}{R}"))
    rows.append(kv("Sistema", f"{TEXT}{p.get('OS', '?')}{R}"))
    for i, ip in enumerate(p.get("TailscaleIPs") or []): rows.append(kv("IPs" if i == 0 else "", f"{TEXT}{ip}{R}"))
    if p.get("Online") and not p.get("_me"):
        rows.append(kv("Conexión", f"{TEXT}{'directa · ' + p['CurAddr'] if p.get('CurAddr') else 'por relay DERP ' + str(p.get('Relay', '?'))}{R}"))
    elif p.get("Relay"):
        rows.append(kv("Relay", f"{TEXT}{p['Relay']}{R}"))
    if p.get("RxBytes") or p.get("TxBytes"):
        rows.append(kv("Tráfico", f"{GREEN}↓ {size_h(p.get('RxBytes', 0))}{R}   {BLUE}↑ {size_h(p.get('TxBytes', 0))}{R}"))
    if p.get("ExitNode"): rows.append(kv("Nodo de salida", f"{ORANGE}en uso{R}"))
    elif p.get("ExitNodeOption"): rows.append(kv("Nodo de salida", f"{DIM}disponible{R}"))
    if p.get("Tags"): rows.append(kv("Etiquetas", f"{TEXT}{', '.join(p['Tags'])}{R}"))
    if p.get("KeyExpiry"):
        try:
            ke = datetime.fromisoformat(p["KeyExpiry"].replace("Z", "+00:00")).timestamp()
            rows.append(kv("Clave vence", f"{TEXT if ke - now > 14 * 86400 else ORANGE}{datetime.fromtimestamp(ke):%d/%m/%Y} (en {dur(ke - now)}){R}"))
        except ValueError: pass
    if p.get("Created"):
        rows.append(kv("Agregado", f"{DIM}{p['Created'][:10]}{R}"))
    return head, rows

def view_pid(data, W, pid):
    try:
        p = psutil.Process(pid)
        with p.oneshot():
            info = dict(name=p.name(), cmd=" ".join(p.cmdline()), user=p.username(), start=p.create_time(),
                        rss=p.memory_info().rss, cwd=_safe(p.cwd), threads=p.num_threads(), cpu=p.cpu_percent(0.05))
    except psutil.Error:
        return [f"  {FAINT}El proceso ya terminó.{R}"], []
    head = [f"  {DIM}CPU {TEXT}{info['cpu']:.1f}%{DIM} · RAM {TEXT}{size_h(info['rss'])}{DIM} · corriendo hace "
            f"{TEXT}{dur(time.time() - info['start'])}{DIM} · pid {pid} · {info['threads']} hilos{R}"]
    rows = [kv("Programa", f"{TEXT}{info['name']}{R}"), kv("Usuario", f"{TEXT}{info['user']}{R}"),
            kv("Carpeta", f"{TEXT}{short_path(info['cwd'])}{R}"), (None, "", None), section("Comando completo", ORANGE, W)]
    rows += wrap_rows(info["cmd"] or info["name"], W, DIM, 4)
    return head, rows

# ── Agentes: agrupados por trabajo ──────────────────────────────────────────────────────────
TASK_RE = re.compile(r"\b([A-Z][A-Z0-9]{1,9}-\d+)\b")
TYPECOLS = [rgb(94, 92, 230), rgb(100, 210, 255), rgb(255, 159, 10), rgb(191, 90, 242), rgb(48, 209, 88), rgb(255, 55, 95)]

def task_key(a):
    """Trabajo al que pertenece un agente: el primer código tipo MIN-224 de su tarea, si lo tiene."""
    m = TASK_RE.search(a.get("description") or "")
    return m.group(1) if m else None

def type_color(t):
    return TYPECOLS[sum(map(ord, t or "")) % len(TYPECOLS)]

def took_of(a, now):
    return (now if a["_state"] == "corriendo" else a["_last"]) - a["_first"]

def agent_row(a, W, depth=0, hide_task=None, inset=0):
    """Una fila por agente: estado · tipo · tarea · hora · duración · costo (columnas fijas)."""
    now = time.time()
    col, ico = AGSTATE[a["_state"]]
    t = a.get("agentType", "?")
    desc = a.get("description", "")
    if hide_task: desc = " ".join(desc.replace(hide_task, "").split()) or desc  # el código ya está en el encabezado
    when = "ahora" if a["_state"] == "corriendo" else clock(a["_last"])
    tags = f"{TEAL}⎇{R}" if a.get("spawnedWithWorktree") else " "
    indent = " " * inset + "  " * depth + (f"{FAINT}└ {R}" if depth else "")
    tw = 20 if W >= 100 else 14
    tail = f"{DIM}{when:>11} {dur(took_of(a, now)):>8}{R} {ORANGE}{money(a['_cost']):>8}{R}" if W >= 90 else f"{ORANGE}{money(a['_cost']):>8}{R}"
    desc_w = min(56, max(8, W - tw - (31 if W >= 90 else 12) - 6)) - 2 * depth - inset
    return (("a", a["_id"]),
            f"{indent}{col}{ico}{R} {type_color(t)}{pad(cut(t, tw), tw)}{R} {tags} {TEXT}{pad(cut(desc, desc_w), desc_w)}{R} {tail}",
            ("agent", a["_id"]))

def agent_header(W, inset=0):
    tw = 20 if W >= 100 else 14
    desc_w = min(56, max(8, W - tw - (31 if W >= 90 else 12) - 6)) - inset
    tail = f"{'terminó':>11} {'duró':>8} {'costo':>8}" if W >= 90 else f"{'costo':>8}"
    return (None, f"  {FAINT}{' ' * inset}  {'agente':<{tw}}   {'tarea':<{desc_w}} {tail}{R}", None)

def agent_list(rows, agents, all_agents, W, hide_task=None, inset=0):
    """Lista de agentes con sus subagentes anidados debajo."""
    ids = {a["_id"] for a in all_agents}; kids = {}
    for a in all_agents:
        if a.get("parentAgentId") in ids: kids.setdefault(a["parentAgentId"], []).append(a)
    def walk(a, depth):
        rows.append(agent_row(a, W, depth, hide_task, inset))
        for c in sorted(kids.get(a["_id"], []), key=lambda x: x["_first"]): walk(c, depth + 1)
    for a in agents:
        if a.get("parentAgentId") in ids: continue
        walk(a, 0)

def task_groups(agents):
    """Agrupa por trabajo; los grupos más recientes primero y, dentro, en el orden en que corrieron."""
    groups = {}
    for a in agents: groups.setdefault(task_key(a) or "", []).append(a)
    out = [(k, sorted(v, key=lambda a: a["_first"])) for k, v in groups.items() if k]
    out.sort(key=lambda kv: -max(a["_last"] for a in kv[1]))
    if "" in groups: out.append(("", sorted(groups[""], key=lambda a: -a["_last"])))
    return out

def group_line(key, ags, W, now):
    icons = "".join(f"{AGSTATE[a['_state']][0]}{AGSTATE[a['_state']][1]}{R}" for a in ags)
    cost = sum(a["_cost"] for a in ags)
    span = max(took_of(a, now) for a in ags) if len(ags) == 1 else (max(a["_last"] for a in ags) - min(a["_first"] for a in ags))
    last = "corriendo" if any(a["_state"] == "corriendo" for a in ags) else f"terminó {clock(max(a['_last'] for a in ags))}"
    name = key or "Sin código de tarea"
    return (None, f"{TEXT}{B}{name}{R}  {icons}  {DIM}{len(ags)} agente{'s' if len(ags) != 1 else ''} · {last} · "
                  f"{dur(span)} en total ·{R} {ORANGE}{money(cost)}{R}", None)

def agent_block(rows, title, color, agents, all_agents, W, key=None, note="", grouped=True):
    """Sección de agentes. Con key es plegable (Enter muestra u oculta)."""
    if not agents: return
    rows.append((None, "", None))
    if key is not None:
        closed = key not in expanded
        rows.append((("g", key), f"{color}{B}{'▸' if closed else '▾'} {title} ({len(agents)}){R}  {FAINT}"
                     f"{'Enter para mostrar' if closed else 'Enter para ocultar'}{R}", ("toggle", key)))
        if closed: return
    else:
        rows.append(section(f"{title} ({len(agents)})", color, W, note))
    now = time.time()
    groups = task_groups(agents) if grouped else [("", agents)]
    if grouped and len(groups) == 1 and not groups[0][0]: grouped = False
    inset = 2 if grouped else 0
    rows.append(agent_header(W, inset))
    for i, (k, ags) in enumerate(groups):
        if grouped:
            if i: rows.append((None, "", None))
            rows.append(group_line(k, ags, W, now))
        agent_list(rows, ags, all_agents, W, hide_task=k or None, inset=inset)

TOOL_KIND = {"Bash": "Terminal", "BashOutput": "Terminal", "KillShell": "Terminal", "PowerShell": "Terminal", "Monitor": "Terminal",
             "Read": "Archivos", "Edit": "Archivos", "Write": "Archivos", "MultiEdit": "Archivos", "Glob": "Archivos", "Grep": "Archivos",
             "NotebookEdit": "Archivos", "LS": "Archivos", "Skill": "Skills", "Agent": "Subagentes", "Task": "Subagentes",
             "SendMessage": "Subagentes", "WebFetch": "Web", "WebSearch": "Web"}

def tool_kind(name): return "Conectores" if name.startswith("mcp__") else TOOL_KIND.get(name, "Otras")

def session_detail(x):
    """Detalle de una sesión para la extensión: contexto, tokens, costo y herramientas (solo cifras y nombres;
    nunca el texto de los mensajes). El contexto exacto viene de la barra de estado si está conectada."""
    st = _files.get(x["_file"]) if x.get("_file") else None
    subs = [a["_stat"] for a in x["_agents"] if a.get("_stat")]
    def tok(fs): return [fs.inp, fs.out, fs.cw, fs.cr, round(fs.cost, 4), fs.msgs] if fs else [0, 0, 0, 0, 0, 0]
    sub = [sum(v) for v in zip(*[tok(f) for f in subs])] if subs else [0, 0, 0, 0, 0, 0]
    tools, sh = {}, {}
    for fs in ([st] if st else []) + subs:
        for k, v in fs.tools.items(): tools[k] = tools.get(k, 0) + v
        for k, v in fs.sh.items(): sh[k] = sh.get(k, 0) + v
    kinds, mcp, skills = {}, {}, {}
    for k, v in tools.items():
        kd = tool_kind(k); kinds[kd] = kinds.get(kd, 0) + v
        if kd == "Conectores": mcp[mcp_server(k)] = mcp.get(mcp_server(k), 0) + v
    top = lambda d, n: sorted(d.items(), key=lambda i: -i[1])[:n]
    out = {"tok": tok(st), "sub": sub, "n_sub": len(subs), "tools": top(tools, 14), "kinds": top(kinds, 9), "mcp": top(mcp, 8), "sh": top(sh, 10),
           "model": (st.model if st else "").replace("claude-", ""), "ctx": st.ctx if st else 0, "exact": False}
    try:
        f = os.path.join(STATUS_DIR, f"{x['sessionId']}.json")
        with open(f, encoding="utf-8") as h: sl = json.load(h)
        cw = sl.get("context_window") or {}; cu = cw.get("current_usage") or {}
        if cw.get("context_window_size"):
            used = sum(cu.get(k, 0) for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
            out.update(ctx=used or out["ctx"], size=cw["context_window_size"], pct=cw.get("used_percentage"), exact=True, age=int(time.time() - os.path.getmtime(f)))
        m = sl.get("model") or {}; c = sl.get("cost") or {}
        if m.get("display_name"): out["model_name"] = m["display_name"]
        if sl.get("effort"): out["effort"] = sl["effort"] if isinstance(sl["effort"], str) else (sl["effort"] or {}).get("level")
        if c.get("total_lines_added") is not None: out["lines"] = [c.get("total_lines_added", 0), c.get("total_lines_removed", 0)]
        if c.get("total_api_duration_ms"): out["api_s"] = round(c["total_api_duration_ms"] / 1000)
    except (OSError, ValueError, TypeError, AttributeError): pass
    if not out.get("size"):  # sin la barra de estado: estimado con la última respuesta y la ventana estándar
        out["size"] = 1_000_000 if "[1m]" in (x.get("_argv_model") or "") or out["ctx"] > 200_000 else 200_000
        out["pct"] = round(out["ctx"] * 100 / out["size"]) if out["ctx"] else None
    return out

def status_text(s):
    col, ico, txt = STATUS.get(s.get("status"), (DIM, "○", s.get("status", "?")))
    if s.get("status") == "waiting" and s.get("waitingFor"): txt = f"esperando {s['waitingFor']}"
    return col, ico, txt

def view_session(data, W, sid):
    s = next((x for x in data[0] if x["sessionId"] == sid), None)
    if not s: return [f"  {FAINT}La sesión se cerró.{R}"], []
    now = time.time()
    col, ico, txt = status_text(s)
    ags = s["_agents"]
    run = [a for a in ags if a["_state"] == "corriendo"]
    head = [f"  {col}{ico} {txt}{R} {DIM}desde hace {dur(now - (s.get('statusUpdatedAt') or now * 1000) / 1000)}{R}"
            f"   {DIM}·{R}   {GREEN if run else DIM}▶ {len(run)} agente{'s' if len(run) != 1 else ''} corriendo{R}"
            f"   {DIM}·{R}   {DIM}hoy{R} {ORANGE}{B}{money(s['_own_today'] + s['_sub_today'])}{R}"]
    rows = [section("Resumen", INDIGO, W)]
    rows.append(kv("Carpeta", f"{TEXT}{short_path(s.get('cwd'))}{R}"))
    rows.append(kv("Abierta", f"{TEXT}hace {dur(now - s.get('startedAt', now * 1000) / 1000)}{R}"))
    rows.append(kv("Costo hoy", f"{ORANGE}{money(s['_own_today'] + s['_sub_today'])}{R}  {DIM}sesión {money(s['_own_today'])}"
                   f" + agentes {money(s['_sub_today'])} · acumulado {money(s['_own'] + s['_sub'])}{R}"))
    rows.append(kv("Agentes hoy", f"{TEXT}{s['_today_n']}{R}  {DIM}lanzados en total {len(ags)}{R}"))
    rows.append(kv("Recursos", f"{TEXT}CPU {s['_cpu']:.0f}% · RAM {bytes_h(s['_rss'])}{R}  {DIM}pid {s.get('pid')}{R}"))
    ver = claude_version()
    rows.append(kv("Versión", f"{TEXT}{s.get('_version') or '?'}{R}" + (f"  {YELLOW}hay {ver}: ciérrala y ábrela con el comando de abajo para actualizarla{R}"
                                                                     if s.get("_version") and s["_version"] != ver else f"  {DIM}al día{R}")))
    rows.append(kv("Para retomarla", f"{BLUE}claude --resume {s['sessionId']}{R}  {DIM}c lo copia{R}"))
    for c in s["_copies"]:
        try: tt, age = c["_proc"].terminal() or "?", time.time() - c["_proc"].create_time()
        except psutil.Error: tt, age = "?", 0
        rows.append(kv("También en", f"{ORANGE}otra terminal{R} {DIM}{tt.replace('/dev/', '')} · pid {c.get('pid')} · {STATUS.get(c.get('status'), (DIM, '', c.get('status', '?')))[2]}"
                                      f" · abierta hace {dur(age)}{R}"))
    if s["_file"]:
        ev = activity(s["_file"], 4)
        if ev:
            rows.append((None, "", None)); rows.append(section("Lo último de la sesión principal", BLUE, W))
            rows += event_rows(ev, W)
    if not ags:
        rows.append((None, "", None)); rows.append((None, f"  {FAINT}Esta sesión no ha lanzado subagentes.{R}", None))
    done_today = [a for a in ags if a["_state"] in ("terminado", "detenido") and a["_is_today"]]
    broken = [a for a in ags if a["_state"] == "interrumpido"]
    older = [a for a in ags if a["_state"] in ("terminado", "detenido") and not a["_is_today"]]
    agent_block(rows, "Corriendo ahora", GREEN, sorted(run, key=lambda a: a["_first"]), ags, W, grouped=False)
    agent_block(rows, "Esperando un comando en segundo plano", YELLOW, [a for a in ags if a["_state"] == "esperando shell"], ags, W, grouped=False,
                note="terminó su turno pero un shell suyo sigue vivo")
    agent_block(rows, "Terminados hoy", BLUE, done_today, ags, W, note="agrupados por tarea")
    agent_block(rows, "Interrumpidos (nunca terminaron)", ORANGE, broken, ags, W, key=f"{sid}:int")
    agent_block(rows, "Días anteriores", DIM, older, ags, W, key=f"{sid}:old")
    procs = s["_procs"]
    rows.append((None, "", None))
    key = f"{sid}:procs"; closed = key not in expanded and len(procs) > 6
    rows.append(section(f"Procesos que lanzó ({len(procs)})", PINK, W, "comandos y servidores MCP"))
    for p in procs[:5] if closed else procs:
        rows.append((("p", p["pid"]), f"{TEXT}{pad(cut(p['name'], 14), 14)}{R} {DIM}{p['cpu']:>5.1f}% {bytes_h(p['rss']):>7} "
                     f"{dur(now - p['start']):>7}{R}  {FAINT}{cut(p['args'], W - 44)}{R}", ("proc", (sid, p["pid"]))))
    if len(procs) > 6:
        rows.append((("g", key), f"{PINK}{'▸ ver los ' + str(len(procs)) + ' procesos' if closed else '▾ mostrar solo los 5 que más consumen'}{R}"
                     f"  {FAINT}Enter{R}", ("toggle", key)))
    if not procs: rows.append((None, f"  {FAINT}ninguno ahora{R}", None))
    return head, rows

def clean_md(text):
    """Quita el marcado de markdown para leer la instrucción como texto."""
    out = []
    for line in str(text).splitlines():
        l = re.sub(r"^\s*#+\s*", "", line)
        l = re.sub(r"\*\*(.+?)\*\*", r"\1", l); l = re.sub(r"`([^`]+)`", r"\1", l)
        l = re.sub(r"^(\s*)[-*]\s+", r"\1• ", l)
        out.append(l)
    while out and not out[-1].strip(): out.pop()
    return "\n".join(out)

def event_rows(ev, W):
    rows = []
    for t, kind, txt in ev:
        if kind == "tool":
            name, _, rest = txt.partition(" · ")
            body = f"{PINK}⚒ {name}{R}" + (f" {DIM}{rest}{R}" if rest else "")
        else:
            body = f"{TEXT}💬 {' '.join(txt.split())}{R}"
        rows.append((None, f"  {FAINT}{clock(t)}{R}  " + clip(body, W - 10), None))
    return rows

def view_agent(data, W, aid):
    s, a = next(((s, x) for s in data[0] for x in s["_agents"] if x["_id"] == aid), (None, None))
    if not a: return [f"  {FAINT}El agente ya no está disponible.{R}"], []
    now = time.time(); st = a["_stat"]
    col, ico = AGSTATE[a["_state"]]
    parent = next((x for x in s["_agents"] if x["_id"] == a.get("parentAgentId")), None)
    t = a.get("agentType", "?")
    head = [f"  {type_color(t)}{B}{t}{R}  {TEXT}{a.get('description', '')}{R}"]
    rows = [section("Ficha", INDIGO, W)]
    when = (f"empezó {clock(a['_first'])} · sigue trabajando" if a["_state"] == "corriendo"
            else f"{clock(a['_first'])} → {clock(a['_last'])}")
    rows.append(kv("Estado", f"{col}{ico} {a['_state']}{R}  {DIM}{when} · duró {TEXT}{dur(took_of(a, now))}{R}"))
    rows.append(kv("Costo", f"{ORANGE}{B}{money(a['_cost'])}{R}" + (f"  {DIM}{human(st.tok)} tokens · {st.msgs} respuestas{R}" if st else "")))
    model = a.get("pickedEffortModel") or a.get("model") or "?"
    rows.append(kv("Modelo", f"{TEXT}{model.replace('claude-', '')}{R}  {DIM}"
                   + ("segundo plano" if a.get("requestShape") == "background" else "primer plano (la sesión lo espera)")
                   + (" · copia de la sesión" if a.get("isFork") else "") + R))
    rows.append(kv("Lanzado por", f"{TEXT}{parent.get('agentType') + ' · ' + parent.get('description', '') if parent else 'la sesión ' + (s.get('name') or '')}{R}"))
    if a.get("worktreePath") or a.get("inheritedWorktreePath"):
        rows.append(kv("Copia del repo", f"{TEAL}{short_path(a.get('worktreePath') or a.get('inheritedWorktreePath'))}{R}"
                       + (f"{DIM}  rama {a['worktreeBranch']}{R}" if a.get("worktreeBranch") else "")))
    k = task_key(a)
    sib = [x for x in s["_agents"] if k and task_key(x) == k and x["_id"] != aid]
    if sib:
        rows.append((None, "", None)); rows.append(section(f"Mismo trabajo · {k}", PURPLE, W, "Enter para abrir"))
        agent_list(rows, sorted(sib + [a], key=lambda x: x["_first"]), s["_agents"], W, hide_task=k)
    kids = [x for x in s["_agents"] if x.get("parentAgentId") == aid]
    if kids:
        rows.append((None, "", None)); rows.append(section(f"Agentes que lanzó ({len(kids)})", PURPLE, W))
        for x in kids: rows.append(agent_row(x, W))
    prompt = first_prompt(a["_file"])
    if prompt:
        rows.append((None, "", None)); rows.append(section("Instrucción que recibió", BLUE, W))
        rows += wrap_rows(clean_md(prompt), W, DIM, 4, limit=12)
    ev = activity(a["_file"], 40)
    if a["_state"] != "corriendo":
        final = next((txt for _, kind, txt in reversed(ev) if kind == "text"), None)
        if final:
            rows.append((None, "", None)); rows.append(section("Resultado que entregó", GREEN, W, "su último mensaje"))
            rows += wrap_rows(clean_md(final), W, TEXT, 4, limit=14)
    if ev:
        rows.append((None, "", None))
        rows.append(section("Lo último que hizo", TEAL, W, "más reciente abajo"))
        rows += event_rows(ev[-10:], W)
    return head, rows

def view_proc(data, W, key):
    sid, pid = key
    s = next((x for x in data[0] if x["sessionId"] == sid), None)
    p = next((x for x in (s or {}).get("_procs", []) if x["pid"] == pid), None)
    if not p: return [f"  {FAINT}El proceso ya terminó.{R}"], []
    now = time.time()
    head = [f"  {DIM}CPU {TEXT}{p['cpu']:.1f}%{DIM} · RAM {TEXT}{bytes_h(p['rss'])}{DIM} · corriendo hace {TEXT}{dur(now - p['start'])}"
            f"{DIM} · pid {pid}{R}"]
    rows = [kv("Programa", f"{TEXT}{p['name']}{R}"), kv("Carpeta", f"{TEXT}{short_path(p['cwd'])}{R}"),
            kv("Sesión", f"{TEXT}{s.get('name')}{R}"), (None, "", None), section("Comando completo", PINK, W)]
    rows += wrap_rows(p["args"] or p["name"], W, DIM, 4)
    return head, rows

def view_job(data, W, short):
    j = next((x for x in data[1] if x.get("daemonShort") == short), None)
    if not j: return [f"  {FAINT}El trabajo ya no aparece.{R}"], []
    now = time.time()
    head = [f"  {DIM}estado {TEXT}{j['_state']}{DIM} · actualizado hace {TEXT}{dur(now - j['_up'])}{DIM} · "
            f"{human(j.get('tokens') or 0)} tokens{R}"]
    rows = [kv("Para entrar", f"{BLUE}{B}{j['_attach']}{R}  {DIM}c lo copia · ← vuelve a la lista de agentes · Ctrl+Z a la terminal{R}"),
            kv("Carpeta", f"{TEXT}{short_path(j.get('cwd'))}{R}"),
            kv("Tareas activas", f"{TEXT}{(j.get('inFlight') or {}).get('tasks', 0)}{R}"),
            (None, "", None), section("Último pedido", BLUE, W)]
    rows += wrap_rows(j.get("intent", ""), W, DIM)
    rows += [(None, "", None), section("En qué estaba", GREEN, W)]
    rows += wrap_rows(j.get("detail", ""), W, TEXT)
    return head, rows

VIEWS = {"home": view_home, "session": view_session, "agent": view_agent, "proc": view_proc, "job": view_job,
         "device": view_device, "pid": view_pid, "tailnet": view_tailnet, "procs": view_procs, "usage": view_usage}

# ── Navegación ──────────────────────────────────────────────────────────────────────────────
stack = [("home", None)]
cursor = {}    # vista → clave seleccionada
scrolls = {}

def crumb(data):
    parts = ["Inicio"]
    for kind, arg in stack[1:]:
        if kind == "session":
            s = next((x for x in data[0] if x["sessionId"] == arg), None); parts.append(f"sesión {s.get('name') if s else '?'}")
        elif kind == "agent":
            a = next((x for s in data[0] for x in s["_agents"] if x["_id"] == arg), None)
            parts.append(f"agente {a.get('agentType') if a else '?'}")
        elif kind == "proc": parts.append(f"proceso {arg[1]}")
        elif kind == "job":
            j = next((x for x in data[1] if x.get("daemonShort") == arg), None); parts.append(f"segundo plano {j['name'] if j else arg}")
        elif kind == "device":
            p = next((x for x in tailnet() if (x.get("ID") or x["_name"]) == arg), None); parts.append(f"equipo {p['_name'] if p else '?'}")
        elif kind == "pid": parts.append(f"proceso {arg}")
        elif kind in ("tailnet", "procs", "usage"): parts.append({"tailnet": "tailnet", "procs": "procesos", "usage": "uso"}[kind])
    return f" {FAINT}›{R} ".join(f"{TEXT}{B}{p}{R}" if i == len(parts) - 1 else f"{DIM}{p}{R}" for i, p in enumerate(parts))

def render(data, cols, rows_n, interactive=True):
    kind, arg = stack[-1]
    W = max(30, min(cols - 4, 240 if kind == "home" else 140))
    head, rows = VIEWS[kind](data, W, arg) if arg is not None else VIEWS[kind](data, W)
    home = len(stack) == 1
    vk = (kind, str(arg))
    sel = [i for i, r in enumerate(rows) if r[0] is not None]
    cur = cursor.get(vk)
    idx = next((i for i in sel if rows[i][0] == cur), sel[0] if sel else None)
    if idx is not None: cursor[vk] = rows[idx][0]
    top = ([f"  {BLUE}{B}●{R} {TEXT}{B}Panel 360{R}  {DIM}{datetime.now():%a %d %b · %H:%M:%S}{R}"] if home else
           [f"  {BLUE}{B}●{R} {TEXT}{B}Panel 360{R}  {DIM}{datetime.now():%H:%M:%S}{R}", f"  {crumb(data)}"]) + [""] + head + ([""] if head else [])
    keys = ("↑↓ moverse · Enter abrir · ← volver · q salir" if len(stack) > 1 else "↑↓ moverse · Enter abrir · q salir")
    legend = ("▶ corriendo  ✓ terminado  ✗ interrumpido  ■ detenido  ⎇ copia aparte del repo  · costo = precio API"
              if W >= 100 else "▶ corre ✓ terminó ✗ interrumpido ■ detenido ⎇ copia") if stack[-1][0] in ("session", "agent") else \
             "se actualiza cada 2 s · costo = equivalente a precio API"
    foot = ["", f"  {FAINT}↑↓ moverse · Enter abrir · c copiar comando · t tailnet · p procesos · u uso · q salir · cada 2 s · costo = precio API{R}"] if home \
        else ["", f"  {FAINT}{keys}{R}", f"  {FAINT}{legend}{R}"]
    if time.time() - flash["t"] < 4: foot[1] = f"  {GREEN}✓ {flash['text']}{R}"
    body = []
    for i, (key, text, _) in enumerate(rows):
        line = "  " + text
        if interactive and i == idx: line = SELBG + f"{TEAL}›{R}{SELBG} " + pad(text, W).replace(R, R + SELBG) + R
        body.append(line)
    fit = lambda ls: [clip(l, cols - 1) for l in ls]
    if not interactive: return fit(top + body + foot), rows, idx
    avail = max(3, rows_n - len(top) - len(foot) - 1)
    sc = scrolls.get(vk, 0)
    if idx is not None:
        if idx < sc: sc = idx
        if idx >= sc + avail - 1: sc = idx - avail + 2  # la última fila puede ser el aviso «↓ más abajo»
        # si encima hay títulos o resúmenes (no se eligen) y caben, se muestran: así subir siempre vuelve a verlos
        while sc > 0 and rows[sc - 1][0] is None and idx - (sc - 1) < avail - 1: sc -= 1
    sc = max(0, min(sc, max(0, len(body) - avail))); scrolls[vk] = sc
    view = body[sc: sc + avail]
    if sc > 0: view[0] = f"  {FAINT}↑ {sc} líneas más arriba{R}"
    if sc + avail < len(body): view[-1] = f"  {FAINT}↓ {len(body) - sc - avail + 1} líneas más abajo{R}"
    return fit(top + view + foot), rows, idx

def move(rows, idx, step):
    sel = [i for i, r in enumerate(rows) if r[0] is not None]
    if not sel:  # ficha sin filas elegibles: las flechas desplazan el texto
        vk = (stack[-1][0], str(stack[-1][1])); scrolls[vk] = max(0, scrolls.get(vk, 0) + step); return
    pos = sel.index(idx) if idx in sel else 0
    pos = max(0, min(len(sel) - 1, pos + step))
    cursor[(stack[-1][0], str(stack[-1][1]))] = rows[sel[pos]][0]

def start_sources():
    _poll(_fastfetch, 300); _poll(_tailscale, 5)
    psutil.cpu_percent()
    for p in psutil.process_iter(): 
        try: p.cpu_percent()
        except psutil.Error: pass

# ── Otros agentes de código: Codex, Gemini CLI, Copilot CLI, Cursor CLI y OpenCode ────────────
# Solo lee sus registros locales (sin red). Cada uno guarda cosas distintas:
#   Codex     ~/.codex/sessions/AAAA/MM/DD/rollout-*.jsonl  tokens por respuesta y % de 5 h / semana (rate_limits)
#   Gemini    ~/.gemini/tmp/<proyecto>/chats/session-*.json[l]  tokens por mensaje
#   Copilot   ~/.copilot/session-state/<id>/events.jsonl   tokens al cerrar la sesión y premium requests
#   Cursor    ~/.cursor/chats/<hash>/<id>/store.db        solo sesiones: no guarda el uso
#   OpenCode  ~/.local/share/opencode/opencode.db         tokens y costo por mensaje (SQLite)
AGENTS = [("codex", "Codex", ("codex",)), ("gemini", "Gemini CLI", ("gemini",)), ("copilot", "Copilot CLI", ("copilot",)),
          ("cursor", "Cursor CLI", ("cursor-agent",)), ("opencode", "OpenCode", ("opencode",))]
_ag = {"t": 0, "list": [], "files": {}, "ver": {}, "win": 400}  # win: días hacia atrás; 400 la primera vez, para llenar el historial
_ag_days = {}  # día → {agente: [tokens, costo o None]}, de lo leído en esta corrida

def _env_dir(var, *default): return os.environ.get(var) or os.path.join(HOME, *default)

def _ts(v):
    """Marca de tiempo (ISO, segundos o milisegundos) a segundos epoch."""
    if v is None or v == "": return None
    if isinstance(v, (int, float)): return v / 1000 if v > 1e11 else float(v)
    try: return datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp()
    except ValueError: return None

def _jsonl(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            for ln in f:
                try: yield json.loads(ln)
                except ValueError: pass
    except OSError: return

def _recent(pattern, days=None):
    lim = time.time() - (days or _ag["win"]) * 86400
    out = []
    for f in glob.glob(pattern, recursive=True):
        try: m = os.path.getmtime(f)
        except OSError: continue
        if m >= lim: out.append((f, m))
    return out

def _per_file(kind, path, mtime, fn):
    """Lee cada archivo una sola vez mientras no cambie."""
    k = (kind, path); c = _ag["files"].get(k)
    if c and c[0] == mtime: return c[1]
    r = fn(path); _ag["files"][k] = (mtime, r); return r

def _day(t): return datetime.fromtimestamp(t).date() if t else None

def _codex_file(path):
    ev, lim, prev = [], {}, None  # ev: (t, tokens, salida); lim: ventana → (t, datos), la última de cada una
    for o in _jsonl(path):
        pl = o.get("payload") or {}
        if o.get("type") != "event_msg" or pl.get("type") != "token_count": continue
        t = _ts(o.get("timestamp")) or os.path.getmtime(path)
        info = pl.get("info") or {}
        tot = (info.get("total_token_usage") or {}).get("total_tokens")
        last = info.get("last_token_usage") or {}
        if last and tot != prev:  # el mismo total repetido es solo una actualización de límites
            ev.append((t, int(last.get("total_tokens") or 0), int(last.get("output_tokens") or 0))); prev = tot
        for w in ((pl.get("rate_limits") or {}).get("primary"), (pl.get("rate_limits") or {}).get("secondary")):
            if w: lim[_codex_window(w)] = (t, w)
    return {"ev": ev, "lim": lim}

def _codex_window(w):
    mins = w.get("window_minutes") or 0
    return "five_hour" if mins <= 600 else "seven_day" if mins <= 20160 else "month"

def _codex():
    root = _env_dir("CODEX_HOME", ".codex")
    files = _recent(os.path.join(root, "sessions", "*", "*", "*", "rollout-*.jsonl"))
    ev, lim = [], {}
    for f, m in files:
        r = _per_file("codex", f, m, _codex_file); ev += r["ev"]
        for k, v in r["lim"].items():
            if k not in lim or v[0] > lim[k][0]: lim[k] = v
    limits, now = {}, time.time()
    for key, (t0, w) in lim.items():
        reset = w.get("resets_at") or (t0 + w["resets_in_seconds"] if w.get("resets_in_seconds") is not None else None)
        reset = _ts(reset)
        pct = 0 if reset and reset < now else round(w.get("used_percent") or 0)  # la ventana ya se reinició
        limits[key] = {"pct": pct, "resets_in": reset - now if reset and reset > now else None}
    return {"ev": ev, "limits": limits, "files": files, "limits_t": max((v[0] for v in lim.values()), default=None)}

def _gemini_file(path):
    msgs, order = {}, []
    if path.endswith(".json"):
        try:
            with open(path, encoding="utf-8") as f: data = json.load(f)
        except (OSError, ValueError): data = {}
        rows = data.get("messages") or [] if isinstance(data, dict) else []
    else: rows = _jsonl(path)
    for o in rows:
        if not isinstance(o, dict): continue
        if "$rewindTo" in o:  # la conversación se rebobinó: lo posterior a ese mensaje ya no cuenta
            rid = o["$rewindTo"]
            if rid in msgs: i = order.index(rid); [msgs.pop(x, None) for x in order[i + 1:]]; order = order[:i + 1]
            continue
        if not o.get("id") or "type" not in o: continue
        if o["id"] not in msgs: order.append(o["id"])
        msgs[o["id"]] = o  # el mismo mensaje se reescribe cuando llegan sus tokens: vale la última copia
    ev = []
    for o in msgs.values():
        tk = o.get("tokens") or {}
        if o.get("type") == "gemini" and tk:
            tot = tk.get("total") or sum(int(tk.get(k) or 0) for k in ("input", "output", "thoughts", "tool"))
            ev.append((_ts(o.get("timestamp")) or os.path.getmtime(path), int(tot), int(tk.get("output") or 0)))
    return {"ev": ev}

def _gemini():
    root = os.environ.get("GEMINI_CLI_HOME") or HOME
    files = [x for x in _recent(os.path.join(root, ".gemini", "tmp", "*", "chats", "**", "*.json*")) if x[0].endswith((".json", ".jsonl"))]
    ev = []
    for f, m in files: ev += _per_file("gemini", f, m, _gemini_file)["ev"]
    return {"ev": ev, "files": files}

def _copilot_file(path):
    ev, prem, resp, closed = [], 0, [], False
    for o in _jsonl(path):
        ty, dt = o.get("type"), o.get("data") or {}
        t = _ts(o.get("timestamp")) or os.path.getmtime(path)
        if ty == "assistant.message": resp.append(t)
        elif ty in ("session.usage_checkpoint", "session.shutdown"):
            prem = dt.get("totalPremiumRequests") or prem
            if ty == "session.shutdown":
                closed = True
                for mm in (dt.get("modelMetrics") or {}).values():
                    u = mm.get("usage") or {}
                    ev.append((t, sum(int(u.get(k) or 0) for k in ("inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens", "reasoningTokens")),
                               int(u.get("outputTokens") or 0)))
    return {"ev": ev, "resp": resp, "prem": prem, "closed": closed}

def _copilot():
    root = os.environ.get("COPILOT_HOME") or os.path.join(HOME, ".copilot")
    files = _recent(os.path.join(root, "session-state", "*", "events.jsonl"))
    ev, resp, prem, today, opn = [], [], 0, datetime.now().date(), []
    for f, m in files:
        r = _per_file("copilot", f, m, _copilot_file)
        ev += r["ev"]; resp += r["resp"]
        if _day(m) == today: prem += r["prem"] or 0
        if not r["closed"]: opn.append((f, m))
    return {"ev": ev, "resp": resp, "files": opn, "note": f"{prem:g} premium requests hoy" if prem else ""}

def _cursor():
    files = []
    for root in (os.path.join(HOME, ".cursor", "chats"), os.path.join(HOME, ".config", "cursor", "chats")):
        files += _recent(os.path.join(root, "*", "*", "store.db"))
    return {"ev": [], "files": files, "empty": "Cursor no guarda el uso en el equipo"}

def _opencode():
    import sqlite3
    db = os.environ.get("OPENCODE_DB") or os.path.join(os.environ.get("XDG_DATA_HOME") or os.path.join(HOME, ".local", "share"), "opencode", "opencode.db")
    if not os.path.exists(db): return {"ev": [], "files": []}
    since = (time.time() - _ag["win"] * 86400) * 1000
    ev, files = [], []
    try:
        con = sqlite3.connect(f"file:{db}?mode=ro", uri=True, timeout=1)
        try:
            for tab, ses, cwd in (("session_message", "session_v2", "directory"), ("message", "session", "directory")):
                try:
                    rows = con.execute(f"SELECT time_created, data FROM {tab} WHERE time_created >= ?" + (" AND type='assistant'" if tab == "session_message" else ""), (since,)).fetchall()
                except sqlite3.Error: continue
                for tc, data in rows:
                    try: o = json.loads(data)
                    except (TypeError, ValueError): continue
                    if o.get("role", "assistant") != "assistant" or not isinstance(o.get("tokens"), dict): continue
                    tk = o["tokens"]; cache = tk.get("cache") or {}
                    ev.append((tc / 1000, int(tk.get("input") or 0) + int(tk.get("output") or 0) + int(tk.get("reasoning") or 0)
                               + int(cache.get("read") or 0) + int(cache.get("write") or 0), int(tk.get("output") or 0), float(o.get("cost") or 0)))
                try:
                    files = [(r[0], r[1] / 1000) for r in con.execute(f"SELECT id, time_updated FROM {ses} WHERE time_updated >= ?", (since,))]
                except sqlite3.Error: pass
                break
        finally: con.close()
    except sqlite3.Error: pass
    return {"ev": ev, "files": files, "cost": True}

def _agent_version(exe):
    v = _ag["ver"].get(exe)
    if v is not None: return v
    _ag["ver"][exe] = ""
    def run():  # en segundo plano: algunos tardan segundos en arrancar (Node)
        try:
            out = subprocess.run([exe, "--version"], capture_output=True, text=True, timeout=15, stdin=subprocess.DEVNULL).stdout
            m = re.search(r"\d+\.\d+(\.\d+)?", out or ""); _ag["ver"][exe] = m.group(0) if m else ""
        except (OSError, subprocess.SubprocessError): pass
    threading.Thread(target=run, daemon=True).start()
    return ""

def other_agents(every=20):
    """Un resumen por agente instalado o con registros recientes, para la sección «Agentes»."""
    if time.time() - _ag["t"] < every: return _ag["list"]
    _ag["t"] = now = time.time()
    today = datetime.now().date()
    herd = {}  # agentes que herdr ve en sus paneles, por tipo: [total, trabajando]
    for h in _herdr["list"]:
        for a in h.get("agents", []):
            c = herd.setdefault(a.get("agent"), [0, 0]); c[0] += 1; c[1] += a.get("status") == "working"
    out, per_day_ag = [], {}
    for key, name, exes in AGENTS:
        exe = next((shutil.which(e) for e in exes if shutil.which(e)), None)
        try: r = {"codex": _codex, "gemini": _gemini, "copilot": _copilot, "cursor": _cursor, "opencode": _opencode}[key]()
        except Exception: r = {"ev": [], "files": []}
        ver = _agent_version(exe) if exe else ""
        hs = herd.get(key, [0, 0])
        # Se muestra si dejó registros, si herdr lo ve en un panel o si su programa responde con una versión
        # (un lanzador que solo ofrece instalarlo, como el «copilot» de algunas distros, no cuenta)
        if not ver and not hs[0] and not r.get("files") and not r.get("ev"): continue
        ev = r.get("ev", [])
        tday = [e for e in ev if _day(e[0]) == today]
        resp = len([t for t in r["resp"] if _day(t) == today]) if "resp" in r else len(tday)
        days = [today - timedelta(days=i) for i in range(6, -1, -1)]
        has_cost = r.get("cost")
        per_day = [sum((e[3] if has_cost else e[1]) for e in ev if _day(e[0]) == dd) for dd in days]
        recent = [m for _, m in r.get("files", []) if now - m < 1800]
        g = {"id": key, "name": name, "version": ver,
             "sessions": max(hs[0], len(recent)), "working": max(hs[1], len([m for m in recent if now - m < 90])),
             "today": {"tokens": sum(e[1] for e in tday), "out": sum(e[2] for e in tday), "responses": resp,
                       "cost": sum(e[3] for e in tday) if has_cost else None},
             "per_day": per_day, "limits": r.get("limits") or {},
             "week": {"tokens": sum(e[1] for e in ev if _day(e[0]) in days), "out": sum(e[2] for e in ev if _day(e[0]) in days),
                      "responses": len([t for t in r["resp"] if _day(t) in days]) if "resp" in r else len([e for e in ev if _day(e[0]) in days])}, "cost_note": r.get("note", ""), "empty": r.get("empty", "")}
        if has_cost: g["cost_7d"] = sum(per_day)
        if r.get("limits_t"): g["limits_age"] = int(now - r["limits_t"])
        out.append(g)
        for e in ev:  # por día, para el historial y la pantalla de uso
            dd = _day(e[0])
            if not dd: continue
            v = per_day_ag.setdefault(dd, {}).setdefault(key, [0, 0.0 if has_cost else None]); v[0] += e[1]
            if has_cost: v[1] += e[3]
    _ag_days.update(per_day_ag)  # los días fuera de la ventana de esta lectura quedan como estaban
    _ag["list"] = out
    _ag["win"] = 8
    return out

# ── Modo --serve: los mismos datos en JSON, para la extensión de VS Code ─────────────────────
def snapshot(data):
    """Lo que muestra la portada, como datos simples (sin colores ni anchos)."""
    sessions, jobs, si = data
    now = time.time(); today = datetime.now().date()
    ff = _bg["ff"] or {}; g = lambda k: ff.get(k) or {}
    sh, te, de, wm, c, t = g("Shell"), g("Terminal"), g("DE"), g("WM"), g("CPU"), g("Title")
    equipo = [["os", g("OS").get("prettyName", "")], ["host", g("Host").get("sku") or g("Host").get("name", "")],
              ["kernel", g("Kernel").get("release", "")], ["uptime", dur(now - psutil.boot_time())],
              ["pkgs", ", ".join(f"{v} {n}" for n, v in g("Packages").items() if isinstance(v, int) and v and n != "all")],
              ["shell", " · ".join(x for x in (f"{sh.get('prettyName', '')} {sh.get('version', '')}".strip(), te.get("prettyName", "")) if x)],
              ["entorno", f"{de.get('prettyName', '')} {de.get('version', '')}".strip() + (f" · {wm.get('protocolName')}" if wm.get("protocolName") else "")],
              ["cpu", f"{c.get('cpu', '')} ({(c.get('cores') or {}).get('logical', '?')})" if c else ""]]
    equipo += [["gpu", gp.get("name", "")] for gp in ff.get("GPU") or []]
    equipo += [["ip", (ip.get("ipv4") or "").split("/")[0]] for ip in ff.get("LocalIp") or []]
    rl, age = best_limits()
    limits = {k: {"pct": round(r.get("used_percentage", 0)), "resets_in": (r.get("resets_at") or 0) - now if r.get("resets_at") else None}
              for k, r in rl.items() if k in ("five_hour", "seven_day")}
    tk = list(_tok_today.values())
    week = [today - timedelta(days=i) for i in range(6, -1, -1)]
    per_day = [sum(_days.get(d7, {}).values()) for d7 in week]
    ses = []
    for x in sessions:
        quiet = now - (x.get("statusUpdatedAt") or x.get("updatedAt") or now * 1000) / 1000
        ses.append({"id": x["sessionId"], "name": x.get("name") or x["sessionId"][:8], "status": x.get("status", "?"),
                    "waiting_for": x.get("waitingFor"), "quiet": dur(quiet), "running": x["_running"], "today_n": x["_today_n"],
                    "waiting_shell": x["_waiting_ag"], "shells": x["_shells"],
                    "cost_today": x["_own_today"] + x["_sub_today"], "cwd": short_path(x.get("cwd")), "copies": len(x["_copies"]),
                    "version": x.get("_version", ""), "resume": f"claude --resume {x['sessionId']}", "herdr": herdr_of(x["sessionId"]),
                    "pid": x["_proc"].pid, "argv": proc_argv(x["_proc"]), "quiet_s": int(quiet),
                    "agents": [{"id": a["_id"], "type": a.get("agentType", "?"), "desc": a.get("description", ""), "state": a["_state"],
                                "cost": a["_cost"]} for a in x["_agents"] if a["_state"] in ("corriendo", "esperando shell")],
                    "detail": session_detail(x)})
    devs = tailnet()
    return {
        "t": now,
        "who": f"{t.get('userName', os.environ.get('USER') or os.environ.get('USERNAME', ''))}@{t.get('hostName', '')}" if t else "",
        "equipo": [i for i in equipo if i[1]],
        "claude": {"limits": limits, "limits_age": age, "tokens_today": sum(sum(m[:4]) for m in tk),
                   "responses_today": sum(m[4] for m in tk), "out_today": sum(m[1] for m in tk),
                   "cost_today": per_day[-1], "cost_7d": sum(per_day), "per_day": per_day,
                   "tokens_7d": sum(_days_tok.get(d7, 0) for d7 in week), "responses_7d": sum(_days_n.get(d7, [0, 0])[0] for d7 in week),
                   "out_7d": sum(_days_n.get(d7, [0, 0])[1] for d7 in week),
                   "cache_pct": round(100 * sum(m[3] for m in tk) / max(1, sum(m[0] + m[2] + m[3] for m in tk))),
                   "models_today": sorted(([m, round(c, 2)] for m, c in _days.get(today, {}).items() if c > 0), key=lambda x: -x[1]),
                   "running": sum(x["_running"] for x in sessions), "waiting_shell": sum(x["_waiting_ag"] for x in sessions),
                   "shells": sum(x["_shells"] for x in sessions), "working": sum(x.get("status") in ("busy", "shell") for x in sessions),
                   "version": claude_version()},
        "sistema": {"cpu": si["cpu"], "temp": si["temp"], "mem": si["vm"].percent, "mem_total": size_h(si["vm"].total),
                    "swap": si["swap"].percent if si["swap"].total else None, "swap_used": size_h(si["swap"].used),
                    "disk": si["disk"].percent, "disk_free": size_h(si["disk"].free),
                    "net": [size_h(si["net"][0]), size_h(si["net"][1])] if si["net"] else None,
                    "bat": si["bat"].percent if si["bat"] else None},
        "tailnet": {"error": None if devs else (_bg["ts_err"] or "leyendo…"),
                    "devices": [{"name": p["_name"], "ip": (p.get("TailscaleIPs") or ["—"])[0], "me": bool(p.get("_me")),
                                 "online": bool(p.get("Online")), "seen": None if p.get("Online") else short_ago(now - p["_seen"])}
                                for p in devs]},
        "top": [{"name": n, "cpu": cpu, "mem": size_h(m)} for cpu, m, n, _ in si["top"][:6]],
        "sessions": ses,
        "uso": usage_snapshot(),
        "herdr": herdr_sessions(),
        "agents": other_agents(),
        "herdr_version": herdr_version() if herdr_bin() else "",
        "jobs": [{"id": j["daemonShort"], "name": j["name"], "state": j["_state"], "ago": dur(now - j["_up"]),
                  "detail": j.get("detail", ""), "attach": j["_attach"], "parent": j.get("_parent")} for j in jobs],
    }

def usage_snapshot():
    days = history(); since = (datetime.now().date() - timedelta(days=370)).isoformat()
    today = datetime.now().date()
    def by_model(n):  # costo por modelo en los últimos n días (solo lo que sigue en las transcripciones)
        tot = {}
        for day, mm in _days.items():
            if (today - day).days < n:
                for m, c in mm.items(): tot[m] = tot.get(m, 0) + c
        return sorted(([m, round(c, 4)] for m, c in tot.items() if c > 0), key=lambda x: -x[1])
    # Tokens por día y por agente: Claude Code (sus transcripciones) y los demás (lo que cada uno guarda en el equipo)
    names = {"claude": "Claude Code", **{k: n for k, n, _ in AGENTS}}
    per = {"claude": {k: v.get("tok", 0) for k, v in days.items() if k >= since and v.get("tok")}}
    cost_ag = {}
    for k, v in days.items():
        if k < since: continue
        for key, (tok, c) in (v.get("ag") or {}).items():
            if tok: per.setdefault(key, {})[k] = tok
            if c is not None: cost_ag.setdefault(key, {})[k] = c
    total = {}
    for dd in per.values():
        for k, t in dd.items(): total[k] = total.get(k, 0) + t
    agents = [{"id": key, "name": names.get(key, key), "days": per[key], "cost": cost_ag.get(key)}
              for key in ["claude"] + [k for k, _, _ in AGENTS] if per.get(key)]
    return {"days": total, "agents": agents,
            "cost": {k: round(v.get("cost", 0), 4) for k, v in days.items() if v.get("cost")},
            "models": {"7": by_model(7), "30": by_model(30)},
            "skills": [[n, c, dict(usage_top(days, "skills", 7, 100)).get(n, 0)] for n, c in usage_top(days, "skills", 30, 8)],
            "mcp": [[n, c, dict(usage_top(days, "mcp", 7, 100)).get(n, 0)] for n, c in usage_top(days, "mcp", 30, 8)],
            "sh": [[n, c, dict(usage_top(days, "sh", 7, 100)).get(n, 0)] for n, c in usage_top(days, "sh", 30, 8)]}

def _stdin_lines():
    """Lee stdin en un hilo y entrega las líneas por una cola (select sobre stdin no anda en Windows). None = cerrado."""
    q = queue.Queue()
    def reader():
        for line in sys.stdin: q.put(line)
        q.put(None)
    threading.Thread(target=reader, daemon=True).start()
    return q

def utf8_stdio():
    for f in (sys.stdout, sys.stdin):
        try: f.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError): pass

def serve():
    """Una línea JSON por actualización. Por stdin se cambia el ritmo: «fast» (vista abierta, 3 s) o «slow» (solo barra de estado, 5 s), con los segundos opcionales («fast 2»)."""
    utf8_stdio()
    every = 3.0; cmds = _stdin_lines()
    gather(quick=True); time.sleep(1)  # primera medición de CPU y red
    # Primero un paquete rápido sin leer los registros (sistema, procesos, herdr, sesiones, límites) marcado
    # «partial»: las vistas lo muestran con líneas de carga en costos y tokens. El completo llega al terminar la lectura.
    try:
        quick = snapshot(gather(quick=True)); quick["partial"] = True
        sys.stdout.write(json.dumps(quick, ensure_ascii=False, default=str) + "\n"); sys.stdout.flush()
    except BrokenPipeError: return
    except Exception: pass
    while True:
        try: line = json.dumps(snapshot(gather()), ensure_ascii=False, default=str)
        except Exception as e: line = json.dumps({"error": f"{type(e).__name__}: {e}"})
        try: sys.stdout.write(line + "\n"); sys.stdout.flush()
        except BrokenPipeError: return  # VS Code se cerró
        end = time.time() + every
        while (left := end - time.time()) > 0:
            try: cmd = cmds.get(timeout=left)
            except queue.Empty: break
            if cmd is None: return  # stdin cerrado: VS Code se cerró
            word, _, num = cmd.strip().partition(" ")
            try: n = min(max(float(num), 1.0), 300.0)  # «fast 2», «slow 30»: ritmo elegido en la configuración
            except ValueError: n = None
            if word == "fast": every = n or 3.0; break
            if word == "slow": every = n or 5.0
            if word == "now": _herdr["t"] = 0; break  # p. ej. tras renombrar un panel: herdr se relee ya

def open_at(args):
    """panel --session ID / --agent ID: abre directo en esa pantalla, con Inicio (y la sesión) detrás para volver."""
    def arg(flag):
        return args[args.index(flag) + 1] if flag in args and args.index(flag) + 1 < len(args) else None
    sid, aid = arg("--session"), arg("--agent")
    if aid and not sid:  # la sesión de un agente es la carpeta que contiene sus subagentes
        hit = glob.glob(f"{PROJECTS}/*/*/subagents/agent-{aid}.meta.json")
        sid = os.path.normpath(hit[0]).split(os.sep)[-3] if hit else None
    if "--uso" in args: stack.append(("usage", None))
    if "--procesos" in args: stack.append(("procs", None))
    if sid: stack.append(("session", sid))
    if aid: stack.append(("agent", aid))

def main():
    start_sources()
    if "--serve" in sys.argv: return serve()
    open_at(sys.argv[1:])
    if "--once" in sys.argv:
        gather(); time.sleep(1)  # primera medición de CPU/red y espera a fastfetch y Tailscale
        lines, _, _ = render(gather(), shutil.get_terminal_size().columns, 0, interactive=False)
        print("\n".join(lines)); return
    utf8_stdio()
    keys_in = Keys()
    sys.stdout.write("\033[?1049h\033[?25l")
    def restore(*_):
        keys_in.close()
        sys.stdout.write("\033[?25h\033[?1049l"); sys.stdout.flush(); sys.exit(0)
    signal.signal(signal.SIGTERM, restore)
    if hasattr(signal, "SIGHUP"): signal.signal(signal.SIGHUP, restore)
    sys.stdout.write("\033[H\033[2J  leyendo registros de Claude Code…"); sys.stdout.flush()
    data, last = None, 0
    try:
        while True:
            if data is None or time.time() - last >= 2: data, last = gather(), time.time()
            cols, rows_n = shutil.get_terminal_size()
            lines, rows, idx = render(data, cols, rows_n)
            sys.stdout.write("\033[H" + "\n".join(l + "\033[K" for l in lines[: rows_n - 1]) + "\033[J"); sys.stdout.flush()
            keys = keys_in.wait(max(0.05, 2 - (time.time() - last)))
            if not keys: continue
            view_now = stack[-1]
            if any(k in ("q", "Q") for k in keys): break
            for k in keys:
                handle_key(k, rows, current_idx(rows))
                if stack[-1] != view_now:  # cambió de pantalla: hay que armar sus filas
                    lines, rows, idx = render(data, cols, rows_n); view_now = stack[-1]
    except KeyboardInterrupt:
        pass
    finally:
        restore()

KEY_RE = re.compile(r"\033\[[0-9;]*[A-Za-z~]|\033O[A-Za-z]|\033|.", re.S)

# Teclas de Windows (msvcrt): prefijo \xe0 o \x00 + código → la misma secuencia que en una terminal Unix
WIN_KEYS = {"H": "\033[A", "P": "\033[B", "M": "\033[C", "K": "\033[D", "I": "\033[5~", "Q": "\033[6~", "G": "\033[H", "O": "\033[F"}

class Keys:
    """Lectura de teclas sin esperar Enter: termios en Linux y macOS, msvcrt en Windows."""
    def __init__(self):
        if WINDOWS:
            import msvcrt; self.m = msvcrt
            os.system("")  # activa las secuencias ANSI en la consola de Windows
        else:
            import termios, tty
            self.fd = sys.stdin.fileno(); self.termios = termios
            self.old = termios.tcgetattr(self.fd); tty.setcbreak(self.fd)

    def close(self):
        if not WINDOWS: self.termios.tcsetattr(self.fd, self.termios.TCSADRAIN, self.old)

    def wait(self, timeout):
        """Espera hasta timeout segundos y devuelve las teclas que llegaron (lista vacía si ninguna)."""
        if WINDOWS:
            end = time.time() + timeout
            while not self.m.kbhit():
                if time.time() >= end: return []
                time.sleep(0.03)
            out = []
            while self.m.kbhit():
                c = self.m.getwch()
                if c in ("\x00", "\xe0"): out.append(WIN_KEYS.get(self.m.getwch(), ""))
                elif c == "\x03": raise KeyboardInterrupt
                else: out.append(c)
            return [k for k in out if k]
        import select
        if not select.select([self.fd], [], [], timeout)[0]: return []
        # Una secuencia de escape puede llegar partida (Esc y luego [A) o varias juntas al mantener una flecha
        buf = os.read(self.fd, 64).decode(errors="ignore")
        while re.search(r"\033(\[[0-9;]*|O)?$", buf) and select.select([self.fd], [], [], 0.05)[0]:
            buf += os.read(self.fd, 64).decode(errors="ignore")
        return KEY_RE.findall(buf)

def current_idx(rows):
    """Fila seleccionada en la pantalla actual, sin volver a dibujarla."""
    sel = [i for i, r in enumerate(rows) if r[0] is not None]
    cur = cursor.get((stack[-1][0], str(stack[-1][1])))
    return next((i for i in sel if rows[i][0] == cur), sel[0] if sel else None)

flash = {"text": "", "t": 0}

def copy_cmd(rows, idx):
    """c: copia el comando para entrar a lo que está seleccionado (o a la pantalla abierta)."""
    kind, arg = stack[-1]
    key = rows[idx][0] if idx is not None else None
    cmd = None
    if kind == "job" or (isinstance(key, tuple) and key[0] == "j"):
        short = arg if kind == "job" else key[1]
        cmd = f"claude attach {short}"
    elif isinstance(key, tuple) and key[0] == "h": cmd = f"herdr session attach {key[1]}"
    elif kind == "session": cmd = f"claude --resume {arg}"
    elif isinstance(key, tuple) and key[0] == "s": cmd = f"claude --resume {key[1]}"
    if cmd and copy_text(cmd): flash.update(text=f"copiado: {cmd}", t=time.time())

def handle_key(k, rows, idx):
    if k in ("c", "C"): copy_cmd(rows, idx); return
    if k in ("t", "p", "u") and stack[-1][0] not in ("tailnet", "procs", "usage"):
        stack.append(({"t": "tailnet", "p": "procs", "u": "usage"}[k], None))
    elif k in ("j", "\033[B", "\033OB"): move(rows, idx, 1)
    elif k in ("k", "\033[A", "\033OA"): move(rows, idx, -1)
    elif k in ("\033[6~", " "): move(rows, idx, 10)
    elif k == "\033[5~": move(rows, idx, -10)
    elif k in ("\033[H", "\033OH", "\033[1~", "g"): move(rows, idx, -10**6)
    elif k in ("\033[F", "\033OF", "\033[4~", "G"): move(rows, idx, 10**6)
    elif k in ("\r", "\n", "l", "\033[C", "\033OC"):
        if idx is not None and rows[idx][2]:
            act, arg = rows[idx][2]
            if act == "toggle": expanded.symmetric_difference_update({arg})
            else: stack.append((act, arg))
    elif k in ("\033", "h", "\033[D", "\033OD", "\x7f", "\x08") and len(stack) > 1:
        stack.pop()

if __name__ == "__main__":
    main()
