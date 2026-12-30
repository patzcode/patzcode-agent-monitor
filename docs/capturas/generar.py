#!/usr/bin/env python3
"""Capturas del README de la extensión, con datos inventados.

Dibuja las páginas reales de vscode/media (vista lateral, panel completo y tablero) dentro de un marco que imita la
ventana de VS Code, con Chromium sin ventana. Nada sale de este equipo ni de una cuenta: todo está escrito abajo.

Uso: generar.py [nombre…]     (sin nombres, las hace todas; deja los PNG junto a este archivo)
Chromium: variable CHROMIUM o el que haya instalado Playwright.
"""
import datetime as dt, glob, json, math, os, subprocess, sys, tempfile, time
from html import escape

AQUI = os.path.dirname(os.path.abspath(__file__))
MEDIA = os.path.join(AQUI, "..", "..", "vscode", "media")
MURL = "file://" + os.path.realpath(MEDIA)
HOY = dt.date.today()
AHORA = time.time()
dia = lambda n: (HOY + dt.timedelta(days=n)).isoformat()
iso = lambda h: dt.datetime.fromtimestamp(AHORA - h * 3600, dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

# ── Datos de Claude Code, herdr y el equipo ──────────────────────────────────
def uso():
    days, cost = {}, {}
    for n in range(230):
        f = HOY - dt.timedelta(days=n)
        ola = 0.55 + 0.45 * math.sin(n / 11) + 0.25 * math.sin(n * 2.3)
        c = max(0.0, (4 if f.weekday() > 4 else 21) * ola * (1 - n / 420))
        if n == 0: c = 18.42
        if c > 0.8: cost[f.isoformat()] = round(c, 2); days[f.isoformat()] = int(c * 2_050_000)
    return dict(sorted(days.items())), dict(sorted(cost.items()))

DAYS, COST = uso()
# Otros agentes (inventados): Codex casi a diario las últimas semanas, OpenCode con su costo, Gemini de vez en cuando
def otro(cada, escala, dias):
    return {dia(-n): int(v * escala) for n in range(dias) if n % cada == 0 for v in [DAYS.get(dia(-n), 0)] if v}
CODEX, GEMINI, OPENCODE = otro(1, .35, 45), otro(4, .12, 120), otro(2, .08, 60)
AGENTES = [dict(id="claude", name="Claude Code", days=DAYS, cost=None), dict(id="codex", name="Codex", days=CODEX, cost=None),
           dict(id="gemini", name="Gemini CLI", days=GEMINI, cost=None),
           dict(id="opencode", name="OpenCode", days=OPENCODE, cost={k: round(v / 2_400_000, 2) for k, v in OPENCODE.items()})]
TOTAL = {k: sum(a["days"].get(k, 0) for a in AGENTES) for k in DAYS}
suma = lambda n: sum(COST.get(dia(-i), 0) for i in range(n))

def ses(i, name, status, quiet, cost, cwd, herdr, agents=(), waiting=None):
    sid = f"{i:08d}-demo"
    return dict(id=sid, name=name, status=status, waiting_for=waiting, quiet=quiet, quiet_s=30 * i, running=sum(a[2] == "corriendo" for a in agents),
                today_n=len(agents), waiting_shell=0, shells=0, cost_today=cost, cwd=cwd, copies=0, version="2.1.353",
                resume=f"claude --resume {sid}", herdr=herdr, pid=1000 + i, argv=[],
                agents=[dict(id=f"a{i}{k}", type=t, desc=d, state=s, cost=c) for k, (t, d, s, c) in enumerate(agents)])

SES = [
    ses(1, "API de pagos", "busy", "12s", 7.84, "~/tienda/api", "tienda",
        [("implementer", "Webhooks con reintentos", "corriendo", 1.92), ("tester", "Pruebas de reembolso", "corriendo", 0.61)]),
    ses(2, "Checkout web", "busy", "41s", 5.10, "~/tienda/web", "tienda", [("reviewer", "Revisar accesibilidad", "corriendo", 0.38)]),
    ses(3, "Migración de datos", "waiting", "3m 05s", 2.96, "~/tienda/datos", "datos"),
    ses(4, "Documentación", "idle", "18m", 1.48, "~/tienda/docs", "docs"),
    ses(5, "Infraestructura", "idle", "42m", 1.04, "~/infra", "infra"),
]

def hs(name, label, agents, running=True):
    return dict(name=name, running=running, attach=f"herdr session attach {name}", server_version="0.9.5", last=AHORA - 60,
                workspaces=[dict(label=label, tabs=len(agents), panes=len(agents), status="working")] if running else [],
                agents=[dict(agent="claude", title=t, status=s, cwd=c, pane=f"w1:p{k+1}", focused=k == 0, claude=f"{i:08d}-demo", agy=None, last=AHORA - 60 * (k + 1))
                        for k, (t, s, c, i) in enumerate(agents)])

DATA = dict(
    t=AHORA, who="dev@workstation", equipo=[["os", "Ubuntu 26.04 LTS"], ["host", "Workstation"], ["kernel", "7.0"], ["uptime", "3d 4h"]],
    claude=dict(limits=dict(five_hour=dict(pct=38, resets_in=7900), seven_day=dict(pct=24, resets_in=331000)), limits_age=3,
                tokens_today=37_700_000, responses_today=412, out_today=286_000, cost_today=18.42, cost_7d=suma(7),
                per_day=[COST.get(dia(-i), 0) for i in range(6, -1, -1)], tokens_7d=int(suma(7) * 2_050_000), responses_7d=2310,
                out_7d=1_720_000, cache_pct=96, models_today=[["opus-5-5", 14.9], ["sonnet-5-5", 3.52]], running=3, waiting_shell=0,
                shells=0, working=2, version="2.1.353"),
    sistema=dict(cpu=34.0, temp=58.0, mem=47.0, mem_total="32.0 GB", swap=4.0, swap_used="0.3 GB", disk=41.0, disk_free="512 GB", net=["1.2 MB", "240 KB"], bat=None),
    tailnet=dict(error="", devices=[]), top=[dict(name="node", cpu=18.2, mem="1.1 GB"), dict(name="postgres", cpu=6.4, mem="640 MB"), dict(name="claude", cpu=5.1, mem="410 MB")],
    sessions=SES, jobs=[], agents=[], herdr_version="0.9.5",
    uso=dict(days=TOTAL, agents=AGENTES, cost=COST, models={"7": [["opus-5-5", suma(7) * .78], ["sonnet-5-5", suma(7) * .19], ["haiku-5-5", suma(7) * .03]],
                                        "30": [["opus-5-5", suma(30) * .74], ["sonnet-5-5", suma(30) * .22], ["haiku-5-5", suma(30) * .04]]},
             skills=[["code-review", 42, 3], ["tests", 31, 2], ["deploy", 12, 1], ["docs", 9, 0]], mcp=[["linear", 318, 12], ["github", 204, 9], ["postgres", 88, 2]]),
    herdr=[hs("tienda", "tienda", [("API de pagos", "working", "/home/dev/tienda/api", 1), ("Checkout web", "working", "/home/dev/tienda/web", 2)]),
           hs("datos", "datos", [("Migración de datos", "blocked", "/home/dev/tienda/datos", 3)]),
           hs("docs", "docs", [("Documentación", "idle", "/home/dev/tienda/docs", 4)]),
           hs("infra", "infra", [("Infraestructura", "idle", "/home/dev/infra", 5)])])

# ── Tablero ──────────────────────────────────────────────────────────────────
ANA, LEO, MIA = [dict(id=n, name=n, color=c) for n, c in (("Ana Ruiz", "#4e9bcd"), ("Leo Paz", "#8a6fc0"), ("Mia Sol", "#3f9d78"))]
PJ = dict(id="pj", name="Tienda 2.0", url="", projectMilestones=dict(nodes=[dict(id="m1", name="Beta cerrada", targetDate=dia(21), sortOrder=0, progress=0.6)]))
LAB = {n: dict(id=n, name=n, color=c) for n, c in (("backend", "#4e9bcd"), ("web", "#8a6fc0"), ("datos", "#c99a2e"), ("seguridad", "#c8553d"))}
EST = [("Por hacer", "unstarted", "#a0a6ac"), ("En curso", "started", "#d9a62e"), ("En revisión", "started", "#4e9bcd"), ("Hecho", "completed", "#4caf7a")]
n_ = [100]
def tarea(col, titulo, prio, quien, labs, vence=None, est=None, padre=None):
    n_[0] += 1
    s = dict(id=EST[col][0], name=EST[col][0], type=EST[col][1], color=EST[col][2], position=col)
    return dict(id=f"i{n_[0]}", identifier=f"TND-{n_[0]}", title=titulo, url="", priority=prio, estimate=est, dueDate=dia(vence) if vence is not None else None,
                createdAt=iso(96), updatedAt=iso(n_[0] % 9 + 1), completedAt=iso(20) if col == 3 else None, sortOrder=n_[0], state=s, assignee=quien,
                labels=dict(nodes=[LAB[x] for x in labs]), project=dict(id="pj", name="Tienda 2.0"), team=dict(id="t", key="TND"),
                parent=padre and dict(id=padre["id"], identifier=padre["identifier"], title=padre["title"]), projectMilestone=dict(id="m1", name="Beta cerrada"))

PAGOS = tarea(1, "Webhooks de pago con reintentos", 1, ANA, ["backend"], 3, 5)
TAREAS = [PAGOS,
    tarea(0, "Cupones por campaña", 3, None, ["backend"], 12, 3), tarea(0, "Búsqueda con filtros por talla", 3, LEO, ["web"], 15, 5),
    tarea(0, "Rotar las claves de la pasarela", 2, None, ["seguridad"], 6, 2), tarea(0, "Reporte diario de ventas", 4, MIA, ["datos"], None, 3),
    tarea(1, "Checkout en un solo paso", 2, LEO, ["web"], 5, 8), tarea(1, "Migrar pedidos históricos", 2, MIA, ["datos"], 8, 5),
    tarea(2, "Reembolsos parciales", 2, ANA, ["backend"], 1, 3), tarea(2, "Contraste y foco del teclado", 3, LEO, ["web"], 2, 2),
    tarea(3, "Inicio de sesión con passkeys", 2, ANA, ["seguridad"]), tarea(3, "Carrito que no se pierde", 3, LEO, ["web"]), tarea(3, "Índices de la tabla de pedidos", 3, MIA, ["datos"])]
sub = lambda t, col: dict(id="s" + t, identifier="", title=t, state=dict(name=EST[col][0], type=EST[col][1], color=EST[col][2]), assignee=ANA)
DETALLE = dict(PAGOS, project=dict(name="Tienda 2.0", url=""), team=dict(key="TND", name="Tienda"), branchName="ana/tnd-101-webhooks", cycle=dict(number=14, name="Ciclo 14"),
    creator=dict(name="Mia Sol"), startedAt=iso(30), attachments=dict(nodes=[]), children=dict(nodes=[]),
    description="Si la pasarela no responde, el pedido queda sin confirmar. Reintentar sin cobrar dos veces.\n\n### Criterios\n\n- [x] Cada evento se procesa **una sola vez**\n- [x] Reintentos con espera creciente\n- [ ] Aviso al quinto intento fallido\n\n| Intento | Espera |\n|---|---|\n| 1 | 30 s |\n| 2 | 2 min |\n| 3 | 10 min |\n",
    comments=dict(nodes=[dict(id="c1", user=LEO, createdAt=iso(3), body="Probado con la pasarela de pruebas: no duplica cobros.", replies=[])]))
BOARD = dict(type="data", me=dict(id="Ana Ruiz", name="Ana Ruiz"), projects=[PJ], pending=0, current="pj", at=int(AHORA * 1000),
             columns=[dict(id=n, name=n, type=t, color=c, position=k, issues=[x for x in TAREAS if x["state"]["name"] == n]) for k, (n, t, c) in enumerate(EST)])

# ── Páginas ──────────────────────────────────────────────────────────────────
VARS = """:root{--vscode-font-family:'Segoe UI','Noto Sans',system-ui,sans-serif;--vscode-foreground:#ccc;--vscode-descriptionForeground:#9aa3ab;
--vscode-charts-green:#4caf7a;--vscode-charts-blue:#59a4f9;--vscode-charts-yellow:#cca700;--vscode-editorWidget-background:#252526;--vscode-editor-background:#1f1f1f;--vscode-panel-border:#2e3236;--vscode-focusBorder:#4e9bcd}
::-webkit-scrollbar{display:none}body{font:13px var(--vscode-font-family);color:#ccc}"""
js = lambda o: json.dumps(o, ensure_ascii=False).replace("</", "<\\/")

def pagina(css, scripts, estado, mensajes, fondo, body="", extra="", tras=""):
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8">{"".join(f'<link rel="stylesheet" href="{MURL}/{c}">' for c in css)}
<style>{VARS}html,body{{background:{fondo}!important}}{extra}</style></head><body {body}><div id="app"></div>
<script>window.acquireVsCodeApi=()=>({{getState:()=>({js(estado)}),setState(){{}},postMessage(m){{const r={js(mensajes.get('responde', {}))}[m.type];if(r)setTimeout(()=>window.postMessage(r,'*'),5);}}}});</script>
{"".join(f'<script src="{MURL}/{s}"></script>' for s in scripts)}
<script>for(const m of {js(mensajes.get('envia', []))})window.postMessage(m,'*');{tras}</script></body></html>"""

ok = lambda t: dict(state="ok", text=t)
off = lambda t: dict(state="off", text=t)
val = lambda x: dict(value=x, default=x, modified=False)
enc = [x for x in TAREAS if x["state"]["type"] == "started"]
COMUN = [dict(type="prefs", p=dict(hidden=[], warn=60, bad=85, showStopped=True)), dict(type="data", d=DATA),
         dict(type="config", values={"colors": val("theme"), "sidebar.hidden": val([]), "alerts.waiting": val(True), "alerts.limit": val(90), "updates.check": val(0)}, updates={},
              diag=[["Python con psutil", ok("listo")], ["Límites 5 h / semana", ok("llegan")], ["Claude Code", ok("versión 2.1.353")], ["herdr", ok("4 sesiones activas")],
                    ["Tailscale", off("no instalado")], ["Linear", ok("conectado")], ["ClickUp", off("sin conectar")], ["GitHub", off("sin conectar")]]),
         dict(type="linear", s=dict(connected=True, started=enc, unstarted=4))]

def lateral():
    cerradas = {k: True for k in ("sistema", "tailnet", "top", "equipo", "jobs", "adjuntos", "uso", "herdr")}
    return pagina(["filter.css", "view.css"], ["filter.js", "view.js"], dict(closed=cerradas), dict(envia=COMUN), "#181818", extra="body{margin:0;padding:0 10px}")

def panel(tab):
    return pagina(["filter.css", "dash.css"], ["filter.js", "settings.js", "dash.js"], dict(tab=tab, cards=dict(order=["ses", "lin", "hd", "sys"], hidden=[], size=dict(ses=[4, 7], lin=[2, 5], sys=[2, 5]))), dict(envia=COMUN), "#1f1f1f", extra="body{margin:0}")

# Pull requests inventados (vista «Pull requests» del tablero de GitHub)
def _pr(n, repo, title, review, checks, author, head, add, dele, revs=(), ok=(), issues=(), conflict=False, h=2):
    return dict(id=f"pr{n}", number=n, title=title, url=f"https://ejemplo.com/pr/{n}", repo=f"org/tienda-{repo}", repoName=f"tienda-{repo}", state="open", draft=review == "draft",
                createdAt=iso(h + 30), updatedAt=iso(h), author=author, head=head, base="main", add=add, dele=dele, files=max(1, add // 20), review=review,
                conflict=conflict, checks=checks, comments=2, assignees=[], labels=[dict(name="backend", color="#4493f8")] if repo == "api" else [],
                reviewers=list(revs), approvedBy=list(ok), issues=[dict(id=f"tienda-{repo}#{i}", title="un issue", url=f"https://ejemplo.com/i/{i}") for i in issues])
PRS = dict(type="prs", which="pj", repos=["org/tienda-web", "org/tienda-api", "org/tienda-pagos"], total=dict(open=6, closed=40), at=int(AHORA * 1000), prs=[
    _pr(212, "pagos", "Reintentos de webhooks con backoff exponencial", "changes", "fail", "leo", "leo/webhooks-reintentos", 184, 41, ["ana"], issues=[101]),
    _pr(88, "api", "Paginación por cursor en /pedidos", "pending", "ok", "ana", "ana/cursor-pedidos", 96, 12, ["leo", "sofi"], issues=[57], h=5),
    _pr(91, "api", "Caché de catálogo con invalidación por evento", "pending", "run", "sofi", "sofi/cache-catalogo", 240, 88, ["ana"], h=9),
    _pr(340, "web", "Checkout en una sola página", "approved", "ok", "ana", "ana/checkout-1p", 512, 230, ["leo"], ["leo"], [118], h=1),
    _pr(345, "web", "Modo oscuro en el panel de pedidos", "none", "ok", "leo", "leo/modo-oscuro", 64, 9, h=30, conflict=True),
    _pr(213, "pagos", "Exportar conciliación a CSV", "draft", "", "sofi", "sofi/conciliacion-csv", 33, 0, h=50)])
PRS["prs"] += [dict(_pr(200 + k, r, t, "approved", "ok", a, f"{a}/cambio-{k}", 20 * k, k, h=24 * k + 3), state=st, closedAt=iso(24 * k + 3))
                for k, (r, t, a, st) in enumerate([("web", "Carrito persistente", "ana", "merged"), ("api", "Índices en pedidos", "leo", "merged"), ("pagos", "Prueba de Stripe v2", "sofi", "closed")], 1)]
for x in PRS["prs"]: x["del"] = x.pop("dele")

def tablero(vista="board", prov="", abrir=True):
    return pagina(["kanban.css"], ["vendor/marked.js", "vendor/purify.js", "kanban.js"], None,
                  dict(responde=dict(ready=BOARD, detail=dict(type="detail", issue=DETALLE), prs=PRS)), "#1f1f1f", body=(f'class="{prov}" data-prov="{prov}" ' if prov else "") + "data-state='" + json.dumps(dict(mode=vista, dw=400)) + "'",
                  tras="setTimeout(()=>document.querySelector('[data-id=\"i101\"]').dispatchEvent(new MouseEvent('click',{bubbles:true})),300)" if abrir else "")

ICO = open(os.path.join(MEDIA, "icon-color.svg")).read()
def marco(titulo, editor, side=None, alto=820):
    """Una ventana tipo VS Code: barra de actividad, vista lateral, pestaña del editor y barra de estado."""
    fr = lambda h: f'<iframe srcdoc="{escape(h, quote=True)}"></iframe>'
    act = "".join(f'<i class="{"on" if k == 1 else ""}">{ICO if k == 1 else "<b></b>"}</i>' for k in range(4))
    return f"""<!DOCTYPE html><meta charset="utf-8"><style>{VARS}*{{box-sizing:border-box}}body{{margin:0;background:#181818;height:{alto}px;display:grid;
grid-template:34px 1fr 24px/{'46px 330px 1fr' if side else '46px 1fr'};overflow:hidden}}iframe{{border:0;width:100%;height:100%;display:block}}
.t{{grid-column:1/-1;display:flex;align-items:center;gap:8px;padding:0 14px;border-bottom:1px solid #2b2b2b;color:#8b949e;font-size:12px}}.t u{{width:11px;height:11px;border-radius:50%;background:#3a3f44}}
.t span{{flex:1;text-align:center;margin-right:50px}}.a{{border-right:1px solid #2b2b2b;display:flex;flex-direction:column;align-items:center;padding-top:8px}}
.a i{{width:46px;height:42px;display:grid;place-items:center;border-left:2px solid transparent}}.a .on{{border-color:#4e9bcd}}.a svg{{width:24px;height:24px}}.a b{{width:19px;height:19px;border:1.6px solid #5b6268;border-radius:4px}}
.s{{border-right:1px solid #2b2b2b;display:flex;flex-direction:column;min-height:0}}.s p{{margin:0;padding:10px 20px 6px;font-size:11px;letter-spacing:.04em;color:#a5abb1}}
.e{{display:flex;flex-direction:column;min-width:0;min-height:0;background:#1f1f1f}}.h{{height:35px;flex:none;background:#181818;border-bottom:1px solid #2b2b2b;display:flex}}
.h div{{background:#1f1f1f;border-top:1px solid #4e9bcd;border-right:1px solid #2b2b2b;padding:0 16px;display:flex;align-items:center;gap:8px}}.h svg{{width:15px;height:15px}}
.b{{grid-column:1/-1;border-top:1px solid #2b2b2b;display:flex;align-items:center;justify-content:flex-end;gap:18px;padding:0 14px;font-size:12px;color:#a5abb1}}</style>
<div class="t"><u></u><u></u><u></u><span>tienda</span></div><div class="a">{act}</div>{f'<div class="s"><p>PANEL 360</p>{fr(side)}</div>' if side else ''}
<div class="e"><div class="h"><div>{ICO}{titulo}</div></div>{fr(editor)}</div>
<div class="b"><span>● 2 trabajando · ▶ 3 · $18.42 · 5 h 38%</span><span>CPU 34% 58° · Mem 47%</span></div>"""

TOMAS = dict(
    resumen=(1640, 940, lambda: marco("Panel 360", panel("resumen"), lateral(), 940)),
    tablero=(1360, 800, lambda: marco("Linear · Tienda 2.0", tablero(), None, 800)),
    costos=(1180, 830, lambda: marco("Panel 360", panel("costos"), None, 830)),
    bienvenida=(1080, 690, lambda: marco("Panel 360", panel("inicio"), None, 690)))

def chromium():
    c = os.environ.get("CHROMIUM") or next(iter(sorted(glob.glob(os.path.expanduser("~/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell")), reverse=True)), None)
    return c or sys.exit("Falta Chromium: npx playwright install chromium-headless-shell, o define CHROMIUM")

def main():
    exe = chromium()
    for n in sys.argv[1:] or TOMAS:
        w, h, hacer = TOMAS[n]
        with tempfile.TemporaryDirectory() as t:
            f = os.path.join(t, "p.html"); open(f, "w").write(hacer())
            png = os.path.join(AQUI, n + ".png")
            subprocess.run([exe, "--headless", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--force-device-scale-factor=1.5", "--virtual-time-budget=5000",
                            f"--user-data-dir={t}/u", f"--window-size={w},{h}", f"--screenshot={png}", "file://" + f], check=True, timeout=90, stderr=subprocess.DEVNULL)
            print(png, os.path.getsize(png) // 1024, "KB")

if __name__ == "__main__":
    main()
