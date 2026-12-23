#!/usr/bin/env python3
# Panel 360 · status line de Claude Code que guarda el estado de cada sesión para el panel.
#
# Claude Code pasa por stdin, a la status line, un JSON con los límites de uso (5 h y semana), el contexto y el modelo.
# Es la única vía para conocer esos límites sin llamar a ninguna API. Este script guarda ese JSON en
# ~/.cache/claude-status.d/<sesión>.json (un archivo por sesión: una sesión inactiva no pisa los datos de otra) y luego
# muestra una línea de estado. Si ya tenías otra status line, su comando está en ~/.claude/panel360-statusline-anterior.txt
# (texto plano, lo escribe «Conectar límites») y es la que se muestra.
# Solo usa la biblioteca estándar: funciona con cualquier Python 3 en Windows, macOS y Linux. No usa la red.
import json, os, shutil, subprocess, sys, tempfile, time

def save(raw):
    d = os.path.join(os.path.expanduser("~"), ".cache", "claude-status.d")
    os.makedirs(d, exist_ok=True)
    try: sid = json.loads(raw).get("session_id") or "sin-id"
    except ValueError: return None
    sid = "".join(c for c in str(sid) if c.isalnum() or c in "-_") or "sin-id"
    fd, tmp = tempfile.mkstemp(dir=d, prefix=".tmp.")
    with os.fdopen(fd, "wb") as f: f.write(raw)
    os.replace(tmp, os.path.join(d, sid + ".json"))
    old = time.time() - 8 * 86400  # limpia sesiones de hace más de 8 días
    for n in os.listdir(d):
        p = os.path.join(d, n)
        try:
            if n.endswith(".json") and os.path.getmtime(p) < old: os.remove(p)
        except OSError: pass
    return json.loads(raw)

def run_previous(cmd, raw):
    """La status line que había antes, con la misma shell que usaría Claude Code."""
    if os.name == "nt":
        bash = shutil.which("bash")
        argv = [bash, "-c", cmd] if bash else ["powershell", "-NoProfile", "-Command", cmd]
    else:
        argv = [shutil.which("bash") or "/bin/sh", "-c", cmd]
    try:
        out = subprocess.run(argv, input=raw, capture_output=True, timeout=10).stdout
        sys.stdout.buffer.write(out)
        return True
    except (OSError, subprocess.SubprocessError):
        return False

def line(d):
    d = d or {}
    parts = [((d.get("model") or {}).get("display_name") or "Claude")]
    cwd = (d.get("workspace") or {}).get("current_dir") or d.get("cwd") or ""
    if cwd: parts.append(os.path.basename(cwd.rstrip("/\\")) or cwd)
    ctx = (d.get("context_window") or {}).get("used_percentage")
    if ctx is not None: parts.append(f"ctx {round(ctx)}%")
    rl = d.get("rate_limits") or {}
    for k, lbl in (("five_hour", "5h"), ("seven_day", "sem")):
        p = (rl.get(k) or {}).get("used_percentage")
        if p is not None: parts.append(f"{lbl} {round(p)}%")
    return " · ".join(parts)

def main():
    raw = sys.stdin.buffer.read()
    try: d = save(raw)
    except OSError: d = None
    try:
        with open(os.path.join(os.path.expanduser("~"), ".claude", "panel360-statusline-anterior.txt"), encoding="utf-8") as f: prev = f.read().strip()
    except OSError: prev = ""
    if prev and run_previous(prev, raw): return
    if d is None:
        try: d = json.loads(raw)
        except ValueError: d = {}
    sys.stdout.buffer.write((line(d) + "\n").encode("utf-8"))  # UTF-8 también en Windows (la consola usaría cp1252)

if __name__ == "__main__":
    main()
