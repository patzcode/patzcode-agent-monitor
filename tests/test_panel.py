"""Pruebas de panel.py y statusline.py: costos, tokens, límites y lectura de los otros agentes.

Solo biblioteca estándar, sin internet y con datos inventados en una carpeta temporal.
    python -m unittest discover -s tests
"""
import base64, json, os, sqlite3, subprocess, sys, tempfile, time, unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, RAIZ)
import panel

M = 1_000_000
HOY = datetime.now().astimezone().replace(hour=12, minute=0, second=0, microsecond=0)
iso = lambda t: t.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


class Carpeta(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory(); self.addCleanup(t.cleanup); self.dir = t.name

    def ruta(self, *p):
        r = os.path.join(self.dir, *p); os.makedirs(os.path.dirname(r), exist_ok=True); return r

    def lineas(self, ruta, filas, modo="w"):
        with open(ruta, modo, encoding="utf-8", newline="\n") as f:
            for x in filas: f.write(json.dumps(x) + "\n")
        return ruta

    def parche(self, **kw):
        for k, v in kw.items():
            p = mock.patch.object(panel, k, v); p.start(); self.addCleanup(p.stop)


class Costos(unittest.TestCase):
    def test_precio_por_modelo(self):
        self.assertEqual(panel.price_for("claude-opus-5-5"), panel.PRICES["opus-5-5"])
        self.assertEqual(panel.price_for("claude-opus-5-5-20260901"), panel.PRICES["opus-5-5"])  # no el de opus-5
        self.assertEqual(panel.price_for("claude-opus-5-20260101"), panel.PRICES["opus-5"])
        self.assertIsNone(panel.price_for("otro-modelo"))
        self.assertIsNone(panel.price_for(None))

    def test_cada_tipo_de_token(self):
        with mock.patch.dict(panel.PRICES, {"demo": (4, 20, 0.2)}):
            c = lambda **u: panel.cost_of("claude-demo", u)
            self.assertAlmostEqual(c(input_tokens=M), 4)
            self.assertAlmostEqual(c(output_tokens=M), 20)
            self.assertAlmostEqual(c(cache_read_input_tokens=M), 0.2)
            self.assertAlmostEqual(c(cache_creation_input_tokens=M), 5)  # sin detalle: caché de 5 min, 1,25×
            self.assertAlmostEqual(c(cache_creation_input_tokens=2 * M, cache_creation={"ephemeral_5m_input_tokens": M, "ephemeral_1h_input_tokens": M}), 5 + 8)
            self.assertAlmostEqual(c(input_tokens=M, output_tokens=M, speed="fast"), 48)  # modo rápido: el doble

    def test_modelo_desconocido_no_inventa_costo(self):
        self.assertEqual(panel.cost_of("otro-modelo", {"input_tokens": M}), 0.0)

    def test_formato(self):
        self.assertEqual([panel.human(n) for n in (0, 999, 1500, 2_500_000, 3_100_000_000)], ["0", "999", "1.5k", "2.5M", "3.1B"])
        self.assertEqual([panel.money(c) for c in (0, 9.5, 1234.5)], ["$0.00", "$9.50", "$1,234"])
        self.assertEqual([panel.dur(s) for s in (-5, 59, 61, 3700, 90000)], ["0s", "59s", "1m 01s", "1h 01m", "1d 1h"])

    def test_nombre_del_conector(self):
        self.assertEqual(panel.mcp_server("mcp__claude_ai_Claude_Docs__read"), "Claude Docs")
        self.assertEqual(panel.mcp_server("mcp__plugin_mi-plugin_mi-servidor__x"), "mi-servidor")
        self.assertEqual(panel.mcp_server("mcp__linear__get_issue"), "linear")


class Transcripciones(Carpeta):
    def setUp(self):
        super().setUp()
        self.parche(PROJECTS=self.dir, HISTORY=os.path.join(self.dir, "historia.json"), _hist=None, _hist_saved=time.time(), _today=None)
        precios = mock.patch.dict(panel.PRICES, {"demo": (1, 10, 0.1)}); precios.start(); self.addCleanup(precios.stop)

    def msg(self, n, cuando=HOY, modelo="claude-demo", contenido=None, **uso):
        return {"type": "assistant", "timestamp": iso(cuando), "requestId": f"r{n}",
                "message": {"id": f"m{n}", "model": modelo, "content": contenido or [], "usage": uso or {"input_tokens": M, "output_tokens": M}}}

    def leer(self):
        panel.refresh_usage(); return panel._days.get(HOY.date(), {}), panel._days_tok.get(HOY.date(), 0)

    def test_suma_costo_y_tokens(self):
        f = self.lineas(self.ruta("p", "a.jsonl"), [self.msg(1), self.msg(2, input_tokens=0, cache_read_input_tokens=M)])
        dias, tok = self.leer()
        self.assertAlmostEqual(dias["demo"], 11.1); self.assertEqual(tok, 3 * M)
        st = panel._files[f]
        self.assertAlmostEqual(st.today, 11.1); self.assertEqual((st.msgs, st.out), (2, M))

    def test_mensaje_repetido_cuenta_una_vez(self):  # al reanudar o bifurcar, Claude Code copia los mensajes
        self.lineas(self.ruta("p", "a.jsonl"), [self.msg(1), self.msg(1)])
        self.lineas(self.ruta("p", "b.jsonl"), [self.msg(1), self.msg(2)])
        dias, tok = self.leer()
        self.assertAlmostEqual(dias["demo"], 22); self.assertEqual(tok, 4 * M)

    def test_incluye_subagentes(self):
        self.lineas(self.ruta("p", "a", "subagents", "x.jsonl"), [self.msg(1)])
        self.assertAlmostEqual(self.leer()[0]["demo"], 11)

    def test_lee_solo_lo_nuevo_y_espera_la_linea_completa(self):
        f = self.lineas(self.ruta("p", "a.jsonl"), [self.msg(1)]); self.leer()
        fila = json.dumps(self.msg(2))
        with open(f, "a", encoding="utf-8", newline="\n") as h: h.write(fila[:40])
        self.assertAlmostEqual(self.leer()[0]["demo"], 11)
        with open(f, "a", encoding="utf-8", newline="\n") as h: h.write(fila[40:] + "\n")
        self.assertAlmostEqual(self.leer()[0]["demo"], 22)

    def test_lo_de_ayer_no_es_de_hoy(self):
        ayer = HOY - timedelta(days=1)
        f = self.lineas(self.ruta("p", "a.jsonl"), [self.msg(1, ayer), self.msg(2)])
        self.assertAlmostEqual(self.leer()[0]["demo"], 11)
        self.assertAlmostEqual(panel._days[ayer.date()]["demo"], 11)
        self.assertAlmostEqual(panel._files[f].today, 11); self.assertAlmostEqual(panel._files[f].cost, 22)

    def test_ignora_mensajes_sinteticos_y_lineas_rotas(self):
        f = self.lineas(self.ruta("p", "a.jsonl"), [self.msg(1, modelo="<synthetic>")])
        with open(f, "a", encoding="utf-8") as h: h.write('{"timestamp": rota "usage"\n')
        self.lineas(f, [self.msg(2)], "a")
        self.assertEqual({k: round(v, 6) for k, v in self.leer()[0].items()}, {"demo": 11})

    def test_cuenta_skills_y_conectores(self):
        usa = lambda i, nombre, **inp: {"type": "tool_use", "id": i, "name": nombre, "input": inp}
        self.lineas(self.ruta("p", "a.jsonl"), [self.msg(1, contenido=[usa("t1", "Skill", skill="revisar"), usa("t2", "mcp__linear__get_issue")]),
                                                self.msg(2, contenido=[usa("t2", "mcp__linear__get_issue"), usa("t3", "mcp__linear__list"), usa("t4", "Bash")])])
        self.leer()
        self.assertEqual(panel._days_skill[HOY.date()], {"revisar": 1}); self.assertEqual(panel._days_mcp[HOY.date()], {"linear": 2})

    def test_cuenta_programas_de_terminal(self):  # para ver qué se hace por shell y no por un conector o una skill
        usa = lambda i, cmd: {"type": "tool_use", "id": i, "name": "Bash", "input": {"command": cmd}}
        f = self.lineas(self.ruta("p", "a.jsonl"), [self.msg(1, contenido=[usa("t1", "cd ~/x && gh pr list | head -3"), usa("t2", "git status")]),
                                                    self.msg(2, contenido=[usa("t2", "git status"), usa("t3", "python3 - <<'EOF'\nopen(p)\nEOF\ngh api x")])])
        self.leer()
        self.assertEqual(panel._days_sh[HOY.date()], {"gh": 2, panel.SH_BASIC_NAME: 1, "git": 1, "python3": 1})
        st = panel._files[f]
        self.assertEqual(st.tools, {"Bash": 3}); self.assertEqual(st.sh["gh"], 2)
        self.assertEqual(panel.history()[HOY.date().isoformat()]["sh"]["gh"], 2)

    def test_detalle_de_sesion(self):
        usa = lambda i, nombre: {"type": "tool_use", "id": i, "name": nombre, "input": {}}
        f = self.lineas(self.ruta("p", "s1.jsonl"), [self.msg(1, contenido=[usa("t1", "Read"), usa("t2", "mcp__claude_ai_Linear__list")]),
                                                     self.msg(2, input_tokens=10, cache_read_input_tokens=1000, cache_creation_input_tokens=90, output_tokens=5)])
        sub = self.lineas(self.ruta("p", "s1", "subagents", "a.jsonl"), [self.msg(3, contenido=[usa("t3", "Read")])])
        self.leer()
        self.parche(STATUS_DIR=os.path.join(self.dir, "sin-barra"))
        x = {"sessionId": "s1", "_file": f, "_agents": [{"_stat": panel._files[sub]}]}
        d = panel.session_detail(x)
        self.assertEqual(d["tok"][:4], [M + 10, M + 5, 90, 1000]); self.assertEqual(d["sub"][:2], [M, M]); self.assertEqual(d["n_sub"], 1)
        self.assertEqual(d["ctx"], 1100); self.assertEqual(d["size"], 200_000); self.assertFalse(d["exact"])  # sin barra de estado: estimado
        self.assertEqual(dict(d["tools"]), {"Read": 2, "mcp__claude_ai_Linear__list": 1})
        self.assertEqual(dict(d["kinds"]), {"Archivos": 2, "Conectores": 1}); self.assertEqual(d["mcp"], [("Linear", 1)])
        os.makedirs(panel.STATUS_DIR)
        with open(os.path.join(panel.STATUS_DIR, "s1.json"), "w", encoding="utf-8") as h:
            json.dump({"context_window": {"context_window_size": 1_000_000, "used_percentage": 13, "current_usage": {"input_tokens": 2, "cache_read_input_tokens": 129998}},
                       "model": {"display_name": "Demo 1"}, "cost": {"total_lines_added": 7, "total_lines_removed": 1}}, h)
        d = panel.session_detail(x)
        self.assertEqual((d["ctx"], d["size"], d["pct"], d["exact"]), (130000, 1_000_000, 13, True))
        self.assertEqual((d["model_name"], d["lines"]), ("Demo 1", [7, 1]))

    def test_programas_de_un_comando(self):
        self.assertEqual(panel.shell_progs('export A=1; DBUS=x git -c a=b commit -m "x; rm y"'), {"git"})
        self.assertEqual(panel.shell_progs('python3 -c "import a; b(c)" | jq .x'), {"python3", "jq"})
        self.assertEqual(panel.shell_progs("for f in *; do echo $f; done"), set())
        self.assertEqual(panel.shell_progs("timeout 30 gh run view; sudo -n apt list; cd ~/x/y"), {"gh", "apt"})
        self.assertEqual(panel.shell_progs("if [ -f a ]; then npm test; fi"), {"npm"})
        self.assertEqual(panel.shell_progs("./instalar.sh && sed -n 1p a"), {"instalar.sh", panel.SH_BASIC_NAME})

    def test_el_historial_conserva_lo_que_claude_code_borra(self):
        viejo, hoy = (HOY - timedelta(days=90)).date().isoformat(), HOY.date().isoformat()
        with open(panel.HISTORY, "w", encoding="utf-8") as h:
            json.dump({viejo: {"tok": 5, "cost": 1.5, "skills": {}, "mcp": {}}, hoy: {"tok": 1, "cost": 0.1, "skills": {}, "mcp": {}}}, h)
        self.lineas(self.ruta("p", "a.jsonl"), [self.msg(1)]); self.leer()
        d = panel.history()
        self.assertEqual(d[viejo]["cost"], 1.5); self.assertEqual(d[hoy]["tok"], 2 * M)
        panel.save_history(every=0)
        with open(panel.HISTORY, encoding="utf-8") as h: self.assertEqual(json.load(h)[viejo]["cost"], 1.5)

    def test_mas_usados(self):
        d = lambda n: (datetime.now().date() - timedelta(days=n)).isoformat()
        dias = {d(0): {"skills": {"a": 1, "b": 5}}, d(6): {"skills": {"a": 9}}, d(7): {"skills": {"c": 99}}}
        self.assertEqual(panel.usage_top(dias, "skills", 7), [("a", 10), ("b", 5)])


class Limites(Carpeta):
    def setUp(self):
        super().setUp(); self.parche(STATUS_DIR=self.dir, STATUS_FILE=os.path.join(self.dir, "no-existe"))
        self.t = time.time()

    def estado(self, n, **ventanas):
        with open(self.ruta(f"{n}.json"), "w", encoding="utf-8") as h:
            json.dump({"rate_limits": {k: {"used_percentage": p, "resets_at": self.t + s} for k, (p, s) in ventanas.items()}}, h)

    def test_vale_el_porcentaje_mas_alto_de_la_ventana(self):  # una sesión quieta conserva un valor viejo
        self.estado("a", five_hour=(40, 3600)); self.estado("b", five_hour=(12, 3600))
        lim, edad = panel.best_limits()
        self.assertEqual(lim["five_hour"]["used_percentage"], 40); self.assertLess(edad, 60)

    def test_una_ventana_mas_nueva_gana_aunque_sea_menor(self):
        self.estado("a", five_hour=(90, 600)); self.estado("b", five_hour=(3, 17000))
        self.assertEqual(panel.best_limits()[0]["five_hour"]["used_percentage"], 3)

    def test_ignora_la_ventana_ya_reiniciada(self):
        self.estado("a", five_hour=(95, -10), seven_day=(20, 9000))
        self.assertEqual(list(panel.best_limits()[0]), ["seven_day"])

    def test_sin_datos_o_con_archivos_rotos(self):
        with open(self.ruta("x.json"), "w", encoding="utf-8") as h: h.write("{rota")
        self.assertEqual(panel.best_limits(), ({}, None))


class OtrosAgentes(Carpeta):
    def setUp(self):
        super().setUp()
        env = {"CODEX_HOME": "codex", "GEMINI_CLI_HOME": "gemini", "COPILOT_HOME": "copilot"}
        p = mock.patch.dict(os.environ, {**{k: os.path.join(self.dir, v) for k, v in env.items()}, "OPENCODE_DB": os.path.join(self.dir, "opencode.db")})
        p.start(); self.addCleanup(p.stop)
        self.parche(HOME=self.dir, _ag={"t": 0, "list": [], "files": {}, "ver": {}, "win": 400}, _ag_days={}, _herdr={"t": 0, "list": []},
                    HISTORY=os.path.join(self.dir, "historia.json"), _hist=None, _hist_saved=time.time(), _days_tok={}, _days={}, _days_skill={}, _days_mcp={})
        w = mock.patch.object(panel.shutil, "which", lambda *a, **k: None); w.start(); self.addCleanup(w.stop)

    def agente(self, k): return next((a for a in panel.other_agents(every=0) if a["id"] == k), None)

    def test_sin_agentes_no_aparece_ninguno(self): self.assertEqual(panel.other_agents(every=0), [])

    def test_codex(self):
        def ev(total, ultimo, sal, pct, reinicio, cuando=HOY):
            return {"type": "event_msg", "timestamp": iso(cuando), "payload": {"type": "token_count",
                    "info": {"total_token_usage": {"total_tokens": total}, "last_token_usage": {"total_tokens": ultimo, "output_tokens": sal}},
                    "rate_limits": {"primary": {"used_percent": pct, "window_minutes": 300, "resets_at": time.time() + reinicio},
                                    "secondary": {"used_percent": 40, "window_minutes": 10080, "resets_at": time.time() - 5}}}}
        f = self.ruta("codex", "sessions", "2026", "01", "02", "rollout-1.jsonl")
        self.lineas(f, [ev(100, 100, 10, 5, 900), ev(100, 100, 10, 6, 900, HOY + timedelta(seconds=1)), ev(350, 250, 20, 13, 900, HOY + timedelta(seconds=2))])
        a = self.agente("codex")
        self.assertEqual((a["today"]["tokens"], a["today"]["out"], a["today"]["responses"]), (350, 30, 2))  # el total repetido no suma
        self.assertIsNone(a["today"]["cost"])
        self.assertEqual(a["limits"]["five_hour"]["pct"], 13); self.assertEqual(a["limits"]["seven_day"]["pct"], 0)  # ya se reinició

    def test_gemini_usa_la_ultima_copia_y_respeta_el_rebobinado(self):
        m = lambda i, **k: {"id": i, "type": "gemini", "timestamp": iso(HOY), **k}
        self.lineas(self.ruta("gemini", ".gemini", "tmp", "x", "chats", "s.jsonl"),
                    [m("1"), m("1", tokens={"total": 50, "output": 5}), m("2", tokens={"input": 10, "output": 7, "thoughts": 3}), m("3", tokens={"total": 900, "output": 90}), {"$rewindTo": "2"}])
        a = self.agente("gemini")
        self.assertEqual((a["today"]["tokens"], a["today"]["out"], a["today"]["responses"]), (70, 12, 2))

    def test_copilot(self):
        self.lineas(self.ruta("copilot", "session-state", "s", "events.jsonl"),
                    [{"type": "assistant.message", "timestamp": iso(HOY)}, {"type": "assistant.message", "timestamp": iso(HOY)},
                     {"type": "session.shutdown", "timestamp": iso(HOY), "data": {"totalPremiumRequests": 3, "modelMetrics": {"x": {"usage": {"inputTokens": 100, "outputTokens": 20, "cacheReadTokens": 5}}}}}])
        a = self.agente("copilot")
        self.assertEqual((a["today"]["tokens"], a["today"]["responses"], a["sessions"]), (125, 2, 0)); self.assertIn("3 premium", a["cost_note"])

    def test_opencode_trae_su_costo(self):
        con = sqlite3.connect(os.path.join(self.dir, "opencode.db")); ahora = int(HOY.timestamp() * 1000)
        con.execute("CREATE TABLE message (time_created INTEGER, data TEXT)"); con.execute("CREATE TABLE session (id TEXT, time_updated INTEGER)")
        tk = {"input": 100, "output": 20, "reasoning": 5, "cache": {"read": 10, "write": 1}}
        for rol, costo in (("assistant", 0.25), ("user", 9), ("assistant", 0.5)):
            con.execute("INSERT INTO message VALUES (?, ?)", (ahora, json.dumps({"role": rol, "cost": costo, "tokens": tk})))
        con.commit(); con.close()
        a = self.agente("opencode")
        self.assertEqual((a["today"]["tokens"], a["today"]["responses"]), (272, 2)); self.assertAlmostEqual(a["today"]["cost"], 0.75); self.assertAlmostEqual(a["cost_7d"], 0.75)

    def test_el_uso_suma_los_otros_agentes_por_dia_y_lo_guarda(self):
        antes = HOY - timedelta(days=40)
        tc = lambda t, n: {"type": "event_msg", "timestamp": iso(t), "payload": {"type": "token_count", "info": {"total_token_usage": {"total_tokens": n}, "last_token_usage": {"total_tokens": n, "output_tokens": 1}}}}
        f = self.lineas(self.ruta("codex", "sessions", "2025", "01", "01", "rollout-v.jsonl"), [tc(antes, 400)])
        os.utime(f, (antes.timestamp(), antes.timestamp()))  # 40 días: solo entra en la primera lectura, la amplia
        self.lineas(self.ruta("codex", "sessions", "2026", "01", "02", "rollout-h.jsonl"), [tc(HOY, 100)])
        self.parche(_days_tok={HOY.date(): 1000})
        panel.other_agents(every=0); self.assertEqual(panel._ag["win"], 8)
        panel.other_agents(every=0)  # la segunda lectura ya no ve el archivo viejo, pero el día se conserva
        u = panel.usage_snapshot(); ag = {a["id"]: a for a in u["agents"]}
        self.assertEqual(list(ag), ["claude", "codex"])
        self.assertEqual(u["days"][HOY.date().isoformat()], 1100); self.assertEqual(u["days"][antes.date().isoformat()], 400)
        self.assertEqual(ag["codex"]["days"], {antes.date().isoformat(): 400, HOY.date().isoformat(): 100}); self.assertIsNone(ag["codex"]["cost"])
        panel.save_history(every=0)
        with open(panel.HISTORY, encoding="utf-8") as h: self.assertEqual(json.load(h)[antes.date().isoformat()]["ag"]["codex"], [400, None])

    def test_un_agente_visto_en_herdr_aparece_sin_registros(self):
        self.parche(_herdr={"t": 0, "list": [{"agents": [{"agent": "codex", "status": "working"}, {"agent": "codex", "status": "idle"}]}]})
        a = self.agente("codex"); self.assertEqual((a["sessions"], a["working"]), (2, 1))

    def test_marcas_de_tiempo(self):
        self.assertEqual(panel._ts(1_700_000_000), 1_700_000_000); self.assertEqual(panel._ts(1_700_000_000_000), 1_700_000_000)
        self.assertEqual(panel._ts("2023-11-14T22:13:20Z"), 1_700_000_000); self.assertIsNone(panel._ts("no es fecha")); self.assertIsNone(panel._ts(None))


class StatusLine(Carpeta):
    def correr(self, datos, *args):
        env = {**os.environ, "HOME": self.dir, "USERPROFILE": self.dir}
        r = subprocess.run([sys.executable, os.path.join(RAIZ, "vscode", "statusline.py"), *args], input=json.dumps(datos).encode(), capture_output=True, env=env, timeout=30)
        self.assertEqual(r.returncode, 0, r.stderr); return r.stdout.decode("utf-8").strip()

    def guardados(self): return os.listdir(os.path.join(self.dir, ".cache", "claude-status.d"))

    def test_guarda_los_limites_y_muestra_la_linea(self):
        d = {"session_id": "abc-1", "model": {"display_name": "Opus"}, "workspace": {"current_dir": "/x/proyecto"}, "context_window": {"used_percentage": 12.4},
             "rate_limits": {"five_hour": {"used_percentage": 38}, "seven_day": {"used_percentage": 24}}}
        self.assertEqual(self.correr(d), "Opus · proyecto · ctx 12% · 5h 38% · sem 24%"); self.assertEqual(self.guardados(), ["abc-1.json"])

    def test_el_id_no_puede_salir_de_la_carpeta(self):
        self.correr({"session_id": "../../fuera"}); self.assertEqual(self.guardados(), ["fuera.json"])

    def test_respeta_la_status_line_anterior(self):
        os.makedirs(os.path.join(self.dir, ".claude"), exist_ok=True)
        with open(os.path.join(self.dir, ".claude", "panel360-statusline-anterior.txt"), "w") as f: f.write("echo mi-linea\n")
        self.assertEqual(self.correr({"session_id": "a"}), "mi-linea"); self.assertEqual(self.guardados(), ["a.json"])


if __name__ == "__main__":
    unittest.main()
