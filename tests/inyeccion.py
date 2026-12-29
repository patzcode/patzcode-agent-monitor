#!/usr/bin/env python3
"""Inyección de HTML: ¿algún dato que llega a las pantallas se cuela como código?

Las vistas arman HTML con nombres de sesiones, archivos, tareas y cantidades. Esta prueba abre las páginas reales de
vscode/media en Chromium, les manda datos inventados con una etiqueta <xinj> pegada a cada texto, número y clave, hace
clic en menús, pestañas y tareas, y falla si una sola etiqueta llega a existir. También falla si una pantalla con datos
normales da un error de JavaScript o si alguna no llega a dibujarse (una pantalla vacía no probaría nada).

Uso: inyeccion.py [-v]      Chromium: variable CHROMIUM o el que haya instalado Playwright.
"""
import copy, html, json, os, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "capturas"))
import generar as g

MODOS = ["normal", "textos", "numeros", "claves", "textos+numeros"]
# Lo que elige una rama del código o tiene que poder leerse como fecha: cambiarlo solo dejaría la pantalla a medias
FIJOS = ["type", "status", "id", "current", "createdAt", "updatedAt", "completedAt", "startedAt", "dueDate", "targetDate", "startDate", "mtime"]
FIJOS_NUM = ["position", "priority", "sortOrder"]

# ── Datos: los de las capturas más lo que ellas no muestran ──────────────────
def datos():
    com = copy.deepcopy(g.COMUN); d = com[1]["d"]
    d["sessions"][3].update(copies=2, shells=2, waiting_shell=1, version="2.0.1")
    d["jobs"] = [dict(id="j1", name="Trabajo", state="trabajando", status="running", cwd="~/x", attach="claude attach j1", detail="paso 1", quiet="1m", cost=1)]
    d["tailnet"] = dict(error="", devices=[dict(name="equipo", ip="100.64.0.1", online=True, me=True, os="linux", seen="", detail=""), dict(name="otro", ip="100.64.0.2", online=False, me=False, os="linux", seen="2 d", detail="")])
    d["agents"] = [dict(id=k, name=k, version="1.0", sessions=2, working=1, today=dict(tokens=3000, out=400, responses=2, cost=c), week=dict(tokens=9000, out=900, responses=6), per_day=[1, 2, 3, 4, 5, 6, 7],
                        limits=dict(five_hour=dict(pct=13, resets_in=6000), seven_day=dict(pct=40, resets_in=90000)), cost_note="nota", empty="", cost_7d=3.0, limits_age=300) for k, c in (("codex", None), ("opencode", 1.5))]
    for x in d["sessions"]: x["detail"] = DETALLE_SES
    s = com[3]["s"]
    com += [dict(type="clickup", s=s), dict(type="github", s=dict(s, scope="Proyecto"))]
    return com

DETALLE_SES = dict(tok=[30, 1500, 7400, 412300, 18.2, 40], sub=[2, 82, 991, 9081, 3.6, 10], n_sub=3, tools=[["Bash", 14], ["mcp__claude_ai_Linear__list", 4], ["Read", 2]],
                   kinds=[["Terminal", 14], ["Conectores", 4]], mcp=[["Linear", 4]], sh=[["git", 9], ["leer o buscar texto", 5]], model="demo", ctx=31200,
                   exact=True, size=200000, pct=16, age=4, model_name="Demo", effort="medium", lines=[18, 3], api_s=980)

ARCHIVOS = dict(items=[dict(name="capturas/20260101_101010_a.png", path="/x/a.png", size=2000, mtime=1.7e12, src="data:image/png;base64,AA"), dict(name="b.txt", path="/x/b.txt", size=5, mtime=1.7e12)], count=3, total=2005, dir="/x")

def detalle():
    d = copy.deepcopy(g.DETALLE); arch = lambda i, ext, mime: dict(id=i, title=f"archivo.{ext}", url=f"https://ejemplo.com/{i}.{ext}", file=True, mime=mime, ext=ext, size=10, by="Ana", date=g.iso(2))
    d["attachments"] = dict(nodes=[dict(id="a", title="documento", url="https://ejemplo.com/d"), arch("b", "png", "image/png"), arch("c", "zip", "application/zip")])
    d["url"] = "https://ejemplo.com/i/101"
    d["prFiles"] = dict(total=9, url="https://ejemplo.com/pr/files", nodes=[dict(path=p, add=a, dele=r, kind=k) for p, a, r, k in [
        ("README.md", 3, 1, "MODIFIED"), ("assets/plantilla-tarea.svg", 143, 0, "ADDED"), ("docs/flujo.md", 3, 3, "MODIFIED"),
        ("plugins/pagos/skills/platform/references/proveedor-de-pagos-con-nombre-largo.md", 4, 2, "MODIFIED"), ("viejo.txt", 0, 12, "DELETED"), ("src/a.js", 8, 8, "RENAMED")]])
    for f in d["prFiles"]["nodes"]: f["del"] = f.pop("dele")
    d["children"] = dict(nodes=[dict(id="s1", identifier="T-1", title="sub", state=dict(name="x", type="started", color="#fff"), assignee=g.ANA)])
    d["parent"] = dict(id="p1", identifier="T-0", title="principal")
    d.update(type=dict(name="Bug", color="#f00"), risk=dict(name="High", es="alto", color="#f00"), fields=[dict(name="Frente", value="Web", color="#0f0")], milestone="Beta")
    est = dict(name="Abierto", type="started", color="#3fb950"); pr = lambda i: dict(id=i, identifier="#4", title="un PR", url="https://ejemplo.com/pr", state=est)
    cm = dict(oid="a1", short="a1b2c3d", title="un commit", url="https://ejemplo.com/c", date=g.iso(2))
    d["dev"] = dict(prs=[dict(pr("p4"), commits=[cm] * 6, total=9)], commits=[cm], mentions=[pr("p5")], issues=[pr("p6")])
    c = lambda i, **k: dict(id=i, user=g.LEO, createdAt=g.iso(3), body="un **comentario** con [enlace](https://ejemplo.com)", replies=[], **k)
    d["comments"] = dict(nodes=[c("c1", replyCount=3), dict(c("c2"), replies=[dict(id="r", user=g.ANA, createdAt=g.iso(1), body="respuesta")])])
    return d

def tablero():
    b = copy.deepcopy(g.BOARD); b["pending"] = 3
    for k, i in enumerate(x for c in b["columns"] for x in c["issues"]): i["repo"] = ("org/tienda-web", "org/tienda-api")[k % 2]  # GitHub: filtro por repositorio
    b["projects"][0].update(state="started", progress=0.4, issueCount=9, lead=g.ANA, teams=dict(nodes=[dict(key="T", name="Equipo")]), startDate=g.dia(-9), targetDate=g.dia(9), description="texto", color="#fff", updatedAt=g.iso(4))
    for i in b["columns"][0]["issues"][:2]:
        i.update(type=dict(name="Bug", color="#f00"), risk=dict(name="High", es="alto", color="#f00"), fields=[dict(name="Frente", value="Web", color="#0f0")], parent=dict(id="p1", identifier="T-0", title="principal"))
    return b

# ── Páginas: nombre, html, mensajes que llegan después ───────────────────────
def paginas():
    com, tray = datos(), dict(ARCHIVOS, type="tray")
    abierto = lambda h: re.sub(r'"closed": \{[^}]*\}', '"closed": {}', h)
    g.COMUN = com + [tray]; yield "lateral", abierto(g.lateral()), []
    parcial = copy.deepcopy(com); parcial[1]["d"]["partial"] = True
    g.COMUN = parcial + [tray]; yield "lateral cargando", abierto(g.lateral()), []
    g.COMUN = [tray]; yield "lateral sin datos", abierto(g.lateral()), []
    g.COMUN = com
    for t in ("resumen", "costos", "uso", "config", "inicio"): yield f"panel {t}", g.panel(t), []
    g.BOARD, g.DETALLE = tablero(), detalle()
    luego = [dict(type="moved", id="i102", identifier="TND-102", state=g.TAREAS[0]["state"]), dict(type="loading", name="Otro"), dict(type="projects", projects=g.BOARD["projects"], pending=4), dict(type="error", msg="algo falló")]
    for prov in ("", "clickup", "github"):
        for v in ("board", "list") + (() if prov else ("projects",)) + (("prs",) if prov == "github" else ()): yield f"tablero {prov or 'linear'} {v}", g.tablero(v, prov, abrir=False), luego
    sid = com[1]["d"]["sessions"][0]["id"]
    yield "detalle de sesión", g.pagina(["dash.css"], ["filter.js", "sesion.js"], None, dict(envia=com[:2]), "#1f1f1f",
                                           body=f'data-state="{html.escape(json.dumps(dict(id=sid)))}"'), []  # el id llega como lo pasa la extensión
    yield "galería", g.pagina(["adjuntos.css"], ["adjuntos.js"], None, dict(envia=[dict(ARCHIVOS, type="bj-gal")]), "#111"), [dict(type="bj-error", text="algo falló")]

# Corre antes que la página: guarda errores, vigila cada cambio y ensucia los mensajes
ANTES = """<script>
const MODO=%s.split('+'),FIJOS=new Set(%s),FIJOS_NUM=new Set(%s),MAL='"\\'><xinj a=1></xinj>';
window.__x={col:new Map(),err:new Set(),max:0};
addEventListener('error',e=>__x.err.add(e.message+' @'+String(e.filename).split('/').pop()+':'+e.lineno));
// Un número que al escribirse en un texto trae la etiqueta, pero con el que se puede seguir calculando
class Num extends String{constructor(n){super(n+MAL);this.n=n}valueOf(){return this.n}[Symbol.toPrimitive](h){return h==='string'?this.n+MAL:this.n}toFixed(k){return this.n.toFixed(k)}toLocaleString(...a){return this.n.toLocaleString(...a)}}
function mal(o,k){
 if(Array.isArray(o))return o.map(x=>mal(x,k));
 if(o&&typeof o==='object')return Object.fromEntries(Object.entries(o).map(([a,b])=>[MODO.includes('claves')&&/[-.]/.test(a)&&!/^(sidebar|alerts|updates)\\./.test(a)?a+MAL:a,mal(b,a)]));
 if(typeof o==='number'&&MODO.includes('numeros')&&!FIJOS_NUM.has(k))return new Num(o);
 if(typeof o==='string'&&MODO.includes('textos')&&!FIJOS.has(k))return o+MAL;
 return o}
const ver=()=>{document.querySelectorAll('xinj').forEach(x=>{const h=x.parentElement.outerHTML.slice(0,200);__x.col.set(h.slice(0,90),h)});const a=document.getElementById('app');if(a)__x.max=Math.max(__x.max,a.textContent.length)};
new MutationObserver(ver).observe(document.documentElement,{subtree:true,childList:true});
window.postMessage=m=>dispatchEvent(new MessageEvent('message',{data:m&&m.type?{...mal(m),type:m.type}:m}));
</script>"""
# Corre al final: recorre menús, pestañas y tareas, manda los mensajes tardíos y deja el resultado
DESPUES = """<pre id="res"></pre><script>setTimeout(async()=>{
 const w=ms=>new Promise(r=>setTimeout(r,ms)),visto=new Set(),clave=e=>e.tagName+JSON.stringify(e.dataset)+e.textContent.slice(0,15);
 const sel='[data-open],[data-kids],[data-pop],[data-range],[data-act=fold],[data-act=herdrFind],[data-act=herdrFilter],[data-act=open],[data-gb],summary,[data-step],[data-ob],[data-mode],[data-tab],[data-prst]';
 for(let v=0;v<80;v++){const e=sel.split(',').flatMap(s=>[...document.querySelectorAll(s)]).find(e=>!visto.has(clave(e)));if(!e)break;visto.add(clave(e));e.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));await w(12);ver()}
 for(const m of %s){window.postMessage(m);await w(12);ver()}
 document.getElementById('res').textContent=JSON.stringify({max:__x.max,clics:visto.size,err:[...__x.err],col:[...__x.col.values()]});
},500)</script>"""

def correr(x):
    modo, nombre, pag, luego = x
    js = lambda o: json.dumps(o).replace("</", "<\\/")
    pag = pag.replace("<body", ANTES % (js(modo), js(FIJOS), js(FIJOS_NUM)) + "<body", 1).replace("</body>", DESPUES % js(luego) + "</body>")
    with tempfile.TemporaryDirectory() as t:
        f = os.path.join(t, "p.html")
        with open(f, "w", encoding="utf-8") as h: h.write(pag)
        o = subprocess.run([EXE, "--headless", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--virtual-time-budget=9000", f"--user-data-dir={t}/u",
                            "--window-size=1400,900", "--dump-dom", "file://" + f], capture_output=True, text=True, encoding="utf-8", timeout=120).stdout
    m = re.search(r'<pre id="res">(\{.*?\})</pre>', o, re.S)
    return modo, nombre, json.loads(html.unescape(m[1])) if m else None

def main():
    global EXE
    EXE = g.chromium(); P = list(paginas()); mal = 0
    with ThreadPoolExecutor(min(8, os.cpu_count() or 2)) as e: rs = list(e.map(correr, [(m, *p) for m in MODOS for p in P]))
    for modo, n, r in rs:
        por = ["no terminó"] if r is None else ([f"{len(r['col'])} etiquetas coladas"] if r["col"] else []) + (["casi vacía"] if r["max"] < 60 else []) + (["no mostró la sesión"] if "detalle" in n and r["max"] < 400 else []) + (r["err"] if modo == "normal" else [])
        if por or "-v" in sys.argv: print("✖" if por else "✔", f"{modo} · {n}", "·", r and f"{r['max']} letras, {r['clics']} clics", "·", "; ".join(por))
        if r: [print("    ", c.replace("\n", " ")) for c in r["col"][:8]]
        mal += bool(por)
    print(f"{len(rs)} pantallas revisadas, {mal} con problemas"); return 1 if mal else 0

if __name__ == "__main__":
    sys.exit(main())
