# patzcode-agent-monitor — agent guide

A live dashboard for people running **several Claude Code sessions at once**. Two front-ends over the same data:

- **`panel.py`** — a single-file Python TUI (only dependency: `psutil`). Keyboard navigation: home → session →
  subagent → what it did; also tailnet, processes and usage.
- **`vscode/`** — the "Panel 360" VS Code extension (plain JavaScript, no build, no npm deps). It bundles
  `panel.py` (copied to `vscode/server/` at build time), runs it with the user's Python in `--serve` mode and renders a sidebar webview and status bar items. It also has a **Linear** board (kanban,
  list, projects/milestones, issue detail with markdown) in an editor tab, and the same board for **ClickUp** and **GitHub Projects**.

Human docs: `README.md` (front page, keep it short), `docs/TERMINAL.md` (the `panel` command), `CONTRIBUTING.md` (local work, conventions), `vscode/README.md`
(extension, public: it is the Marketplace page, short), `vscode/GUIA.md` (full reference, public, not packaged), `vscode/DESARROLLO.md` (build, install, publish), `vscode/CHANGELOG.md`
(public changelog of the extension), `CAMBIOS.md` (full changelog). All of them are in Spanish; UI strings are Spanish too.

## Layout

```
panel.py              TUI + `--serve` (JSON line per refresh) + `--once` + deep links (--session, --agent, --uso, --procesos)
instalar-extension.sh/.ps1  one-line installers (curl | sh, irm | iex): latest GitHub release .vsix into the editor. Documented only in the root
                      README: keep download-and-run commands out of vscode/README.md (it ships in the package and Marketplace filters may flag it)
instalar.sh           symlinks ~/.local/bin/panel and ~/.local/bin/agentes to panel.py
vscode/extension.js   finds Python 3.9+ with psutil (setting, own venv in globalStorage, system), spawns server/panel.py --serve, status bar, sidebar
vscode/vscodemem.js   VS Code's own memory and swap (PSS from /proc, same-executable process tree) for the status bar
vscode/linear.js      Linear GraphQL client, board webview panel, issue detail, image proxy, sidebar summary
vscode/adjuntos.js    Adjuntos: files pasted/dropped in the sidebar (on the UI machine) are sent in 1 MB acknowledged chunks to the
                      extension host and saved in the OS cache dir (~/.cache, ~/Library/Caches, %LOCALAPPDATA%)/panel360/adjuntos;
                      the remote path goes to the clipboard
vscode/media/filter.js  search box and filter of the herdr list, shared by view.js and dash.js; hold() before each innerHTML, apply() after.
                      Also themeColors(): `panel360.colors` — accent from the theme (--vscode-textLink-foreground) or body.own (steel blue),
                      and body.own whenever the theme's accent is under 3:1 on the background
vscode/apifetch.js    apiFetch(): the only way the boards call their API; 20 s limit and network errors in Spanish
vscode/agentpick.js   palette command «Ir a un agente de herdr…»: searchable list of agents, opens one like a click in the view
vscode/newsession.js  «+» in the herdr list creates a session (name, folder, Claude or plain shell); «×» stops or deletes one
vscode/herdrenv.js    desktopEnv(): environment for herdr servers started by the extension (drops SSH_*/VSCODE_*/ELECTRON_RUN_AS_NODE
                      and remote-cli from PATH; on Linux takes the desktop's SSH agent, D-Bus and display from systemd --user)
vscode/updates.js     checks for new Claude Code / herdr versions (opt-in), notifies once per version
vscode/version.js     notices about the extension itself: «está listo» after an install, «Recargar» when a newer version lands in the extensions folder
vscode/limits.js      «Conectar límites»: installs statusline.py (stdlib) as the Claude Code status line, keeping the previous one as plain text in ~/.claude/panel360-statusline-anterior.txt
vscode/restart.js     restarts herdr sessions so their Claude agents move to the new version, keeping conversation and flags
vscode/clickup.js     ClickUp REST v2 client; converts lists/tasks to the Linear-shaped data kanban.js expects (lists act as projects)
vscode/github.js      GitHub GraphQL client for Projects v2: each Project is a project, its Status options are the columns; «mine» = open issues/PRs assigned to me
vscode/media/         view.js/.css (sidebar), dash.js/.css (full panel tab: Resumen, Costos, Uso, Configuración), settings.js (Configuración tab, loaded before dash.js; reads/writes panel360.* settings through the extension), kanban.js/.css (board for both; `data-prov="clickup"`/`"github"` on `<body>` switches texts; `P.overview` (Linear only) enables the Projects view), vendor/ (marked, DOMPurify, mermaid 11 — do not edit; mermaid loads lazily, securityLevel strict, output sanitized with DOMPurify)
vscode/empaquetar.py  copies ../panel.py to server/ and builds the .vsix as a plain zip from package.json "files" (no vsce)
vscode/instalar.sh    builds and installs locally and into ~/.vscode-server (Remote-SSH)
vscode/publicar.sh    validates and packages with vsce (the .vsix is uploaded by hand to the Marketplace); --openvsx publishes to Open VSX
tests/                unit tests (stdlib unittest, node:test; no deps, no network, made-up data) and inyeccion.py (HTML injection in Chromium); release.yml requires them
docs/capturas/        generar.py renders the README screenshots from the real vscode/media pages with made-up data
```

## Data sources (all local, read-only)

| Data | Source |
|---|---|
| Sessions | `~/.claude/sessions/*.json` (pid, status: busy / shell / waiting / idle, version) |
| Subagents | `~/.claude/projects/*/<session>/subagents/*.meta.json` + their `.jsonl` |
| Tokens and cost | transcripts `~/.claude/projects/**/*.jsonl`, read incrementally; prices in `PRICES` |
| Usage history | `~/.local/share/panel/historia.json` (Claude Code deletes transcripts after 30 days). Per day `ag: {agent: [tokens, cost|null]}` for the other agents; the first read looks back 400 days to fill it, later reads 8 |
| 5 h / weekly limits | `~/.cache/claude-status.d/*.json` (written by the user's status line; `vscode/limits.js` can install `vscode/statusline.py` as `~/.claude/panel360-statusline.py` and wrap the existing status line, only after a modal, with a `settings.json.panel360-antes` backup) |
| Other coding agents | `other_agents()` in panel.py: Codex `~/.codex/sessions` (tokens + rate_limits), Gemini `~/.gemini/tmp/*/chats`, Copilot `~/.copilot/session-state/*/events.jsonl`, Cursor `~/.cursor/chats/*/*/store.db` (sessions only), OpenCode `opencode.db` (read-only) |
| Background sessions | `claude agents --json --all` (every 10 s) |
| herdr | `herdr session list --json`, `herdr --session X workspace list` / `agent list` / `pane list` (read-only; a pane's label, when set, is the agent's name); `herdr --session X status` (server version); `herdr --session X agent focus wN:pN` only when the user clicks an agent in the herdr list; `restart.js` stops and restarts sessions only after the user confirms (see Rules) |
| Agent names (non-Claude) | herdr's terminal title; for `agy` (Antigravity CLI), `herdr --session X pane process-info` → the pid's open `presence/<conversation>.lock` → `title`/`preview` in `conversation_summaries.db` (sqlite, `mode=ro`). A shell-prompt title falls back to the agent type |
| System, processes | `psutil`; temperature read directly from `/sys/class/hwmon` |
| Machine, tailnet | `fastfetch --format json`, `tailscale status --json` (background threads) |

## Rules

- **No AI features, no network** in `panel.py` and the sidebar. The user runs VS Code with
  `chat.disableAIFeatures: true`; never use chat/language-model APIs. The only network access is the Linear
  board (`api.linear.app`), the ClickUp board (`api.clickup.com`) and the GitHub board (`api.github.com/graphql`), and only
  with the user's personal API key from `SecretStorage`. Send the Linear key only to `*.linear.app` hosts (image proxy included) and the ClickUp
  token only to `api.clickup.com` (its image proxy sends no token), and the GitHub token only to `api.github.com` (its image
  proxy sends no token: private images come signed in `bodyHTML`). GitHub writes only a Project item's Status field, or
  close/reopen of an issue (never a PR) in «Mis issues y PR». `updates.js` (off by default,
  `panel360.updates.check`) reads two public version numbers with a plain GET and a generic User-Agent:
  `downloads.claude.ai/claude-code-releases/<channel>` (Claude's native installer source; npm's dist-tags lag
  behind it) and `api.github.com/repos/herdrdev/herdr/releases`. It sends nothing about the user.
- **Never control herdr** (no `send-keys`, `prompt`, `pane` mutations) and never run bare `herdr` (opens the TUI).
  Exceptions, all started by the user: `agent focus` on a click (only changes what is shown); `pane rename <pane> <label>` / `--clear` when the user edits an agent's name with ✎ in the herdr list (only the label herdr shows; validated session and pane, label ≤ 60 chars, no control characters or leading «-»); `newsession.js` (the
  «+» in the herdr list: starts `herdr --session X server`, `workspace create --cwd`, and optionally
  `agent start claude --kind claude`) and its «×» on each session (`session stop`, and `session delete` for
  «Eliminar», after a modal confirmation that lists what closes); and
  `restart.js` (command "Reiniciar sesiones de herdr en la versión nueva", always after a modal confirmation): it
  restarts only sessions that are free (no agent working, waiting, with subagents or a background shell, or active
  in the last 5 min; busy ones wait in a queue and are re-checked on every refresh), turns
  `resume_agents_on_restore` off in herdr's `config.toml` only while the new server starts and writes the file
  back byte for byte, and relaunches each Claude with `herdr agent start … -- <its original flags> --resume <id>`
  (herdr alone would drop flags like `--dangerously-skip-permissions`). agy panes are relaunched the same way with
  `--kind agy -- <its flags> --conversation <id>` (id from the `presence/<id>.lock` its process holds open). Positional args (an initial prompt) are
  never repeated. It never sends keys or text to an agent. Every herdr server the extension starts gets
  `desktopEnv()`: with Remote-SSH the extension host's environment (SSH_CONNECTION, VSCODE_*, ELECTRON_RUN_AS_NODE,
  no desktop SSH agent) would leak into every pane, and agy then ignores the keyring and asks to sign in. Its "Actualizar y reiniciar" button first runs
  `claude update` and `herdr update` in a visible terminal (those tools' own network access, only on that click).
- **Keep `panel.py` single-file and stdlib + psutil only.**
- **Cross-platform (Linux, macOS, Windows), Python 3.9+:** no top-level `termios`/`tty`/`select` (the TUI uses the
  `Keys` class; `--serve` reads stdin in a thread), open text files with `encoding="utf-8"`, build paths with
  `os.path`, and treat `fastfetch`, `tailscale` and `herdr` as optional. No f-string syntax newer than 3.9.
- **The extension is public** (Marketplace and Open VSX): nothing personal in shipped files (`vscode/` files listed
  in `package.json` `files`, plus `panel.py`), and README links must be absolute (the Marketplace page is served elsewhere). The repo is public too: nothing personal in any file or commit.
- **No reference cycles in per-refresh data** (e.g. agent ↔ session): Python 3.14's GC releases them late and
  memory grew to hundreds of MB. Look things up by id instead.
- **First paint is fast:** `--serve` emits a `partial` snapshot first (`gather(quick=True)`, no transcript reading);
  views show skeletons for costs/tokens while `partial` is set. Keep anything slow out of the quick path.
- **One refresh must stay cheap** (~30 ms): build the ppid map once per cycle, cache the hwmon sensor path, read
  transcripts incrementally.
- **Same data in three places:** a change to the home screen also needs `snapshot()` in `panel.py`,
  `vscode/media/view.js` (sidebar) and `vscode/media/dash.js` (full panel tab).
- **No terminal views of the text version** from the extension: clicking a session goes to its agent (`goSession`:
  herdr pane, else the VS Code terminal whose shell is an ancestor of the Claude pid, else copy `claude --resume`).
  The TUI (`panel`) stays a standalone command.
- **Webviews:** strict CSP with a nonce for scripts; `style-src` needs `'unsafe-inline'` (inline `style`
  attributes); the board allows `img-src data:` only. Markdown is rendered with marked and sanitized with
  DOMPurify; links and images get `data-url` and open through the extension.
- **Escape everything that comes in a message with `esc()`**, numbers included (counts, sizes, percentages): CodeQL (`js/xss`) checks it on every push.
- **Linear GraphQL:** validate every query against the public schema (introspection works without a key).
  Nesting `projectMilestones` inside `projects(first: 100)` exceeds the complexity limit (HTTP 400): milestones
  are fetched in a separate top-level query. Milestone `progress` is a percentage; project `progress` is a
  fraction.
- **VS Code has no API to know whether the bottom panel is visible**; the terminal button uses
  `workbench.action.togglePanel`.
- Every user-visible change bumps `vscode/package.json` `version` and adds an entry at the top of `CAMBIOS.md`.

## Verify

```bash
python3 -m py_compile panel.py vscode/empaquetar.py
python3 -W ignore -m unittest discover -s tests
node --test tests/*.test.js
python3 tests/inyeccion.py   # HTML injection on every screen; needs Chromium (Playwright's headless shell or $CHROMIUM)
HOME=$(mktemp -d) python3 panel.py --once > /dev/null
for f in vscode/*.js vscode/media/*.js; do node --check "$f"; done
shellcheck -S warning instalar.sh vscode/*.sh
vscode/publicar.sh   # vsce must package with no warnings (needs network for npx)
```
