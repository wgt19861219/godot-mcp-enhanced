# Godot MCP Enhanced

> Free · Open Source · Secure — a rare open-source MCP server for Godot offering **systematic security protections + a three-tier architecture + runtime control**.

An MCP server that gives AI (Claude Code, Cursor, and other MCP clients) a tool layer to truly **read, write, run, and verify** Godot projects: 46 MCP tools (merged, with 279 actions; full list in [capability-matrix](docs/capability-matrix.md)) covering scenes / scripts / UI / animation / physics / particles / navigation / audio / testing / export, a three-tier architecture (headless + editor + game bridge) + path allowlist / injection defense / sandbox security.
While competitors bet on **authoring** (generation), this project bets on **verification** — QA orchestration, regression diffs, an operation audit log, and deterministic playtesting together form a **continuous verification pipeline for AI-assisted game development** (CI for AI game dev).

> **Tool descriptions are in Chinese** (serving the Chinese Godot developer community; i18n PRs welcome). This English README covers positioning, comparison, security, and setup; for the full per-action tool list see the [Chinese README](README.md) and [capability-matrix](docs/capability-matrix.md).

**[中文文档](README.md)**

## Beginner Path: Make a Game Without Opening the Godot Editor

New to game engines? After installing [Godot](https://godotengine.org/download), describe your idea to the AI in one sentence ("make a 2048 clone", "add a double jump to my character") — reading, writing, running, and verification are all done by the AI through this tool, **without ever opening the Godot editor**:

1. **Say what you want** — the AI scaffolds the project (`create_project`) and writes scenes & scripts (`quick_scene` / `write_script`);
2. **See it run** — `run_and_verify` actually runs the game with structured error analysis; `screenshot` (action `capture`) shows you what it looks like;
3. **Iterate** — every script edit goes through `validate_scripts` (per-script `load()` compile check; full project compile via `npm run check:gdscript`); you just give feedback;
4. **Accept** — `qa` runs a structured suite against the *real running game* (`playtest.seed` locks RNG: same input → reproducible); `verify_delivery` gates delivery (scene-tree integrity + script health + performance);
5. **Mistakes are cheap** — editor-tier writes all register into Godot's native undo stack: one **Ctrl+Z** reverts any AI mistake.

**No Godot installed yet?** One command auto-installs it (official GitHub releases, same-source SHA512 verification, zero prerequisites):

```bash
npx godot-mcp-enhanced install        # latest stable by default; or pin a tag like 4.7.2-stable
```

It installs into `~/.godot-mcp/godot/<version>/` and registers the binary into the search chain and the path allowlist; `setup` also offers interactive installation when no Godot is detected.

**Generate a playable game directly?** Built-in templates (four-piece set: playable demo + GDD + deterministic qa suite + CSV tuning table):

```bash
npx godot-mcp-enhanced init my-game --template=2048    # or snake / breakout
cd my-game
npx godot-mcp-enhanced qa run qa/2048.qa.md --project .   # real-run deterministic assertions
```

Zero external assets (procedural placeholder art), runs without ever opening the editor; retune by editing `tuning/*.csv` → re-export via `csv_to_resources` → restart; `design/gdd/` ships an 8-section game design document (passes `validate_gdd`) for the AI to iterate on.

**Record gameplay into a demo GIF with one command** (share it anywhere):

```bash
npx godot-mcp-enhanced gif . --seconds 8 --fps 4              # arrow keys by default; breakout: --keys left,right
```

Bridge-driven fixed-rate screenshots + key timeline injection, with a zero-dependency hand-written GIF89a encoder (exact palette ≤256 colors / median-cut quantization); output defaults to `dist/demo.gif` inside the project; paths outside the project require y/N confirmation.

**Export to the web and play in the browser**:

```bash
npx godot-mcp-enhanced web .            # auto-installs export templates (~1GB first time) → exports → serves locally
```

Headless `--export-release` (official path) + a `127.0.0.1` path-traversal-proof static server; prints `http://127.0.0.1:<port>/` to play; `web --serve-only <dir>` replays an existing export.

Using the [Claude Code Game Studios](https://github.com/Donchitos/Claude-Code-Game-Studios) template? See the **[CCGS integration guide](docs/guides/ccgs-integration.md)** (Chinese) — CCGS owns the design workflow, this project owns real runtime verification.

**Not sure where to start?** The `game-wizard` skill: four-track triage (no idea / vague / clear / existing project) → stage machine (env → create → tweak → **hard qa gate** → export → share), every gate decided by the qa exit code — "don't ask if the doc is written, ask if the game runs":

```bash
npx godot-mcp-enhanced skills install    # installs game-wizard (plus 6 more skills); then tell the AI "make me a playable game"
```

> **Roadmap**: the six-batch one-stop journey (distribution / install / templates / GIF / Web / wizard) has fully landed; future directions in [ROADMAP](ROADMAP.md).

## Comparison

> **This project does not chase "the most tools".** In the ecosystem, godot-mcp-pro has 175 tools but is closed-source at $15; the free Coding-Solo has only 13. What's genuinely scarce is not tool count, but the combination of **free + open source + systematic security** — the security dimension is almost unaddressed across the field.
> Data as of 2026-06-27 (stars / tool counts / pricing may change; see each project's repo).

| Dimension | **This project** | godot-mcp-pro | GDAI MCP | Coding-Solo/godot-mcp | yanhuifair/Godot-MCP [^p4] |
|---|:---:|:---:|:---:|:---:|:---:|
| Price | **Free** | $15 one-time [^p1] | $19 one-time [^p2] | Free [^p3] | Free [^p4] |
| Open Source | **✅ MIT** | ❌ server precompiled/closed [^p1] | ❌ [^p2] | ✅ [^p3] | ✅ [^p4] |
| Tools | **46** ([matrix](docs/capability-matrix.md)) | 175 [^p1] | ~30 [^p1] | 13 [^p1] | 386 [^p4] |
| Security features | **✅ path allowlist / injection defense / sandbox / confirm tokens / output anti-forgery** | — | — | — | Partial (TCP token) [^p4] |
| Architecture | **three-tier: headless + editor + bridge** | single editor WS [^p1] | stdio [^p1] | headless CLI [^p1] | TS server + editor plugin over TCP [^p4] |
| **Runtime control (engine-level)** | **✅ game bridge: live state / input simulation / record-replay / frame-verify** | ❌ file & editor only | ❌ | ❌ | ✅ 11 runtime tools [^p4] |
| **Deterministic playtest (freeze / frame-stepping / RNG lock)** | **✅ freeze / step_until with structured conditions / `playtest.seed` RNG lock + fixed_delta / snapshot-restore** | — | — | — | ✅ freeze→step→screenshot (no RNG lock / conditional stepping) [^p4][^p5] |
| Godot 4.5–4.8 compat matrix | **✅** | — | — | — | — (4.x only) [^p4] |
| Chinese tool descriptions | **✅** | — | — | ❌ | ❌ |

[^p1]: https://github.com/youichi-uda/godot-mcp-pro README (includes its own comparison table), fetched 2026-06-27
[^p2]: GDAI MCP, quoted from godot-mcp-pro's comparison table, 2026-06-27
[^p3]: https://github.com/Coding-Solo/godot-mcp, fetched 2026-06-27
[^p4]: https://github.com/yanhuifair/Godot-MCP, fetched 2026-08-19 (tool count 386 verified via `grep -c "registry.register(" src/tools/register.ts`)
[^p5]: That README claims "freeze/step/screenshot — **No other public Godot MCP does this**", which is inaccurate: this project's `playtest.freeze` / `step_until` (structured conditional stepping) and [satelliteoflove/godot-mcp](https://github.com/satelliteoflove/godot-mcp)'s deterministic playtesting (since 2025-12) both predate the claim — readers are invited to verify.

_"—" means the project's public README does not disclose the capability; not necessarily absent. PRs welcome._

> **Not just a file-level bridge — engine-level runtime control.**
> Most solutions in the field (including closed-source commercial SaaS) only let AI read/write project files — they **can't see or control a running game**.
> This project's Game Bridge connects to a live game over TCP: read live node trees & properties, GPU viewport screenshots, property sampling, signal watching, input simulation, record-replay, plus `frame-verify` anti-cheat — closing the loop **change → run → verify**, not just editing files.

> **"Determinism" levels: frame stepping ≠ true determinism.** The word "deterministic" is being stretched in this field (one project labels freeze / fixed-frame stepping as "Deterministic" — with no RNG seeding, the same input on different random states is still not reproducible). Deterministic testing actually has three levels:
>
> | Level | Capability | Meaning |
> |---|---|---|
> | **L1 frame stepping** | freeze / fixed-frame step / screenshot | "pause and inspect frame by frame" |
> | **L2 input timeline** | frame-timed input timeline (`send_input_sequence`) | locks "what the player did on frame N" |
> | **L3 true determinism** | `playtest.seed` RNG lock + `fixed_delta` physics step lock + `step_until` conditional stepping + `snapshot/restore` | same input + same seed ⇒ **reproducible across runs** |
>
> This project implements all three. As of 2026-08-20, known competitors reach at most L1 (freeze/fixed-frame step, no RNG lock) or L2 (frame-timed input, no pause, no seed). Reproducible "AI testing AI-written games" requires at least L3.

> **Upgrading from [Coding-Solo/godot-mcp](https://github.com/Coding-Solo/godot-mcp)?** See the **[migration guide](docs/migration-from-coding-solo.md)** — zero capability loss; gain three-tier architecture / security / verification gates / cross-version matrix.

## Security

As of 2026-06-28, systematic security features are rare among Godot MCP solutions. This project ships multiple defense layers, suitable for scenarios that require a trusted boundary:

- **Path access control** — `ALLOWED_PROJECT_PATHS` allowlist (deny-by-default), with junction / symlink bypass defense
- **GDScript injection defense** — dangerous-API pattern scanning + string-concatenation bypass detection
- **Confirm tokens for dangerous ops** — node deletion etc. require explicit confirmation
- **Output anti-forgery** — random per-execution marker prevents GDScript from forging MCP output
- **Local-only** — no remote exposure, no third-party data upload (note: update-checker queries npm registry on startup, see "Anonymous Telemetry" below)

<details>
<summary><b>⚠️ Honest boundaries (read before relying on this)</b></summary>

The above is a **mistake-prevention layer**, not an unbreakable security boundary. GDScript has full system access; the sandbox can be bypassed indirectly (`call()` dynamic dispatch, multi-step variable construction of API names, etc.).

- For real isolation: container / VM + `GODOT_MCP_ALLOW_UNSAFE=false`
- Disable scanning: `GODOT_MCP_SANDBOX=disabled` (development only)
- This tool is **for local trusted environments only**; no remote attestation or encryption.

</details>

## Anonymous Telemetry (off by default)

**Opt-in, zero egress by default.** Only enabled when `GODOT_MCP_TELEMETRY=true` is set explicitly; Stage 0 endpoint defaults to empty = **no data leaves the process**.

- **What we collect**: tool name + success bool + duration_ms + error category (whitelist-sanitized, not raw text) + salted sha256 project hash (irreversible)
- **Never collected**: source code / scene content / file paths / project names / editor logs / email, IP, account
- **Install UUID lives at**: `~/.godot-mcp/telemetry-uuid.txt` (POSIX 0o600)
- **CI forced off**: `CI=true` ignores the opt-in even if set

> **⚠️ Honest disclosure — update-checker egress**: every MCP server startup passively fetches `https://registry.npmjs.org/godot-mcp-enhanced/latest` via `fetch(REGISTRY_URL)` in `src/core/update-checker.ts` (24h cache). This is unrelated to telemetry but does send data off-host. **As of v0.25.7, set `GODOT_MCP_UPDATE_CHECK=false` (or `0`/`no`/`off`, case-insensitive) to disable this startup egress**; the `self_update` check action bypasses this gate via `force:true`, and since its risk='read' requires no confirmation token, **AI can autonomously trigger egress** (IP/UA leak to npmjs.org). For strict zero egress, use firewall or readOnly mode rejecting the entire tool. The CLI download chain (`install`/`web` fetching GitHub releases, user-triggered) is a separate egress point — see [`docs/telemetry.md`](docs/telemetry.md).
>
> **Proxy environment variables (verified)**: Node's native fetch (undici) **does NOT read** `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY` by default (Node ≥24 can set `NODE_USE_ENV_PROXY=1` to enable). Verified: with a dead proxy port set, fetching registry.npmjs.org still returns 200 via direct connection. In enterprise proxy environments the update check **connects directly** (possibly silently blocked by the firewall); `NO_PROXY` is **not** an effective zero-egress measure. See the proxy section in [`docs/telemetry.md`](docs/telemetry.md).
>
> **⚠️ Honest disclosure — vision-router egress**: when `screenshot` analyze action sets `vision_route=true` + `GODOT_MCP_VISION_KEY`, the screenshot base64 + prompt is sent to `https://api.groq.com` (groq vision model). **Dual opt-in, zero egress by default** (no `vision_route` or no key → fallback to local detail tier). Set `GODOT_MCP_VISION_BASE_URL` to point to self-hosted/ollama/regional proxy to avoid egress to groq. See [`docs/telemetry.md`](docs/telemetry.md).

## Core Capabilities

### Three-tier architecture — static editing / live debugging / runtime verification

Not a single connection, but three tiers split by scenario (auto-detected, non-conflicting):

| Tier | Connection | Use case |
|---|---|---|
| **Headless CLI** | standalone Godot process | file R/W, batch creation, one-shot verification (default) |
| **Editor WebSocket** | connects running editor | live scene ops, undo, scene-tree sync |
| **Game Bridge** | TCP to running game | E2E testing, runtime debugging, input simulation, state verification |

Every editor-tier write registers into Godot's native undo stack (10 production command files, 53 `create_action` call sites, recursive incl. the `commands/asset/` subdirectory — verify with `grep -rc "create_action" addons/godot_mcp_server/commands/ | grep -v ":0"`): if the AI makes a mistake, one **Ctrl+Z** in the editor reverts it. The widest undo coverage in this field.

### Closed-loop AI development

```
scene(read_scene) / script(read_script) → understand structure → script(write_script / edit_script)
→ validation(run_and_verify, error analysis) → validation(validate_scripts) → validation(verify_delivery, delivery gate)
```

- **`verify_delivery`** — end-to-end delivery gate: scene-tree integrity + script health + performance + custom assertions
- **`validate_scripts`** — per-script Godot `load()` compile check (legacy alias kept for the merged `validation` tool's action; **not** a full project compile — use `npm run check:gdscript` for that), catches Parse Errors headless runs miss
- **`dev_loop`** — execute → verify → screenshot, with acceptance criteria

### Batch ops & resource management

- **`batch_add_nodes`** — add multiple nodes in one call, single pack+save at the end (avoids per-node headless restart)
- **`validate_project`** — static scan for missing resources, broken `preload()`/`load()` paths, orphaned `.import` files
- **`import_resources`** — bulk-register resources (images/audio/fonts/3D), auto-generate `.import`

### Structured workflows (with checklists)

Following agentic-skills methodology (e.g. obra/superpowers), this project ships AI-followable structured development workflows (`setup_project_rules` generates them to `.claude/rules/godot-mcp-workflow-*.md`):

- **Bridge E2E flow** — install → run(wait_for_bridge) → ping → input+wait → screenshot/frame-verify
- **Edit→Run→Verify loop** — read → edit → run_and_verify → validate_scripts → verify_delivery
- **Safe-edit flow** — search_and_replace first / validate after edit / override-guard / confirm token

Each workflow ships with a checklist + common-deviation tips, keeping AI on-rails and reducing footguns.

## Tools (46)

> **46 MCP tools** (merged tool definitions, 279 actions). **Tool descriptions are in Chinese** — see the [Chinese README](README.md) for the full per-action list. For English-speaking technical users, the value of [capability-matrix](docs/capability-matrix.md) is its **security classification** (`danger-api` / `guarded` / `safe`) and coverage structure — evidence of the systematic security approach, not a tool catalog.

## MCP Resources

AI clients can discover and read project context via the `godot://` URI scheme without explicit tool calls.

| URI | Description |
|-----|------|
| `godot://project/info` | project metadata + file stats (JSON) |
| `godot://project/config` | raw `project.godot` file |
| `godot://scene/{path}` | read a `.tscn` scene as a node-tree summary |
| `godot://script/{path}` | read a `.gd` script file |
| `godot://file/{path}` | read any text file from the project |

Security: paths must be under project root (no `../` traversal); `.godot/`, `.import/`, `node_modules/` blocked; `.import`/`.uid`/`.godot` extensions blocked.

## Quick Start

### Claude Code — User Scope (available in all Godot projects)

```bash
claude mcp add -s user godot -- npx -y godot-mcp-enhanced
```

> **Why `-s user`?** Godot MCP is a personal dev tool used across many Godot projects. `-s user` writes to `~/.claude.json` top-level, available in every project automatically. See [Claude Code MCP docs](https://code.claude.com/docs/en/mcp#mcp-installation-scopes).

### Cursor / Cline / Windsurf / others

Add to your project's `.cursor/mcp.json` or MCP configuration:

```json
{
  "mcpServers": {
    "godot": { "command": "npx", "args": ["-y", "godot-mcp-enhanced"] }
  }
}
```

### Tencent CodeBuddy (CN users)

CodeBuddy (2026-06-27 verified) supports external stdio MCP servers: **Settings → MCP tab → Add MCP**, paste the same json. Or one-click install from its MCP Market (once listed).
> ⚠️ End-to-end onboarding verification pending.

### Warp

[Warp](https://www.warp.dev/) supports MCP natively: **Settings → Agents → MCP servers → + Add → CLI Server**, paste the same json (`command: npx`, `args: ["-y", "godot-mcp-enhanced"]`).

### ZCode (Zhipu GLM-5.2 ADE)

[ZCode](https://zcode.z.ai/) supports MCP. **Settings → MCP servers → New** (stdio, `command: npx`, `args: ["-y", "godot-mcp-enhanced"]`), or write to `<project>/.zcode/config.json` / `.agents/mcp.json`. **Key**: ZCode reads `AGENTS.md` (not `CLAUDE.md`) — run `setup_project_rules` (dual-write by default) to generate `AGENTS.md`.
> Full steps, three config methods, env / permission matrix in [ZCode guide](docs/使用指南-ZCode.md).

### One-click setup

```bash
npx godot-mcp-enhanced setup
# Auto-detects: Godot path + AI client + writes config
```

### First-time use

After connecting to a Godot project, run the project-rules setup tool:

```
setup_project_rules(project_path="your/project/path")
```

This auto-generates:
- **`.claude/settings.json`**: PostToolUse hook reminding the AI to run `validate_scripts` after editing `.gd` files
- **`CLAUDE.md`**: project-level rules with GDScript validation and release gate (`verify_delivery`)

## Acknowledgements

- [godot-mcp](https://github.com/Coding-Solo/godot-mcp) — original project; this is a fork (Copyright (c) 2025 Solomon Elias, MIT; see [LICENSE](LICENSE))
- [Hastur Operation Plugin](https://github.com/rayxuln/hastur-operation-plugin) — inspiration for dynamic GDScript execution & structured output
- [Claude Code Game Studios](https://github.com/Donchitos/Claude-Code-Game-Studios) — borrowed concepts: hooks + rules, verify / gate-check, workflow pipeline, GDScript lint, GDD standard, chain-of-verification, code templates (using CCGS? see the [integration guide](docs/guides/ccgs-integration.md))

## Requirements

- Godot Engine 4.x (4.5–4.8 compat matrix)
- Node.js >= 20 (matches package.json engines)
- GUT addon (for `run_tests`)

## Environment Variables

Variables marked as feature flags only accept `true` (case-insensitive) when set; any other value turns the flag off, and an unset variable uses the default. Full descriptions are in the Chinese `README.md` (section 环境变量); the memory-guard variables are listed in the next section.

| Variable | Description | Default |
|----------|-------------|---------|
| `GODOT_PATH` | Path to the Godot executable | auto-detected (PATH / registry / Scoop / Downloads) |
| `GODOT_PROJECT_PATH` | Default project path | auto-detected from cwd |
| `ALLOWED_PROJECT_PATHS` | Project path allow-list (semicolon-separated; deny-by-default, unset means cwd only; each entry covers its whole subtree) | unset (cwd only) |
| `GODOT_MCP_SEARCH_PATHS` | Extra Godot search directories (semicolon-separated) | none |
| `GODOT_MCP_ALLOWED_GODOT_PATHS` | Allow-list of Godot binaries (semicolon-separated, realpath-normalized). Empty = fall back to `~/.godot-mcp/godot-paths.json`; both empty = back-compat pass-through | empty (falls back to config) |
| `DEBUG` | Verbose logging | `false` |
| `GODOT_MCP_PROFILE` | Tool profile: `basic`/`lite`/`minimal`/`full`/`bridge_dev`/`3d_dev` or a comma-separated group list. **Default `basic`** | `basic` |
| `GODOT_MCP_MODE` | Legacy spelling of the profile (`minimal`/`lite`/`full`, lower priority than `GODOT_MCP_PROFILE`); `editor` = connect to the editor plugin at startup | unset (`basic`, headless) |
| `GODOT_MCP_NO_FALLBACK` | `true` = with `GODOT_MCP_MODE=editor`, exit (code 1) instead of degrading to headless when the editor plugin cannot be reached | `false` |
| `GODOT_MCP_READ_ONLY` | `true` = read-only mode (write actions are rejected; alias `READ_ONLY_MODE`) | `false` |
| `GODOT_MCP_STARTUP_CLEANUP` | Feature flag. `true` = clean up Godot processes left over from a previous session at startup (the second, machine-wide scan takes about 15 s; use with care on shared machines) | `false` |
| `GODOT_MCP_AUTO_IMPORT` | `false` = disable the automatic `godot --headless --import` warm-up (run when `.godot/imported/` is missing or new assets are detected) | on |
| `GODOT_MCP_UPDATE_CHECK` | npm update check at startup: `false`/`0`/`no`/`off` (case-insensitive) turns it off; a manual `self_update(action=check)` is not affected | on |
| `GODOT_MCP_INSTALL_TAG` | Pins the version tag installed by the CLI `install` command (e.g. `4.7.2-stable`) | unset (latest) |
| `GODOT_MCP_CLASS_CACHE_IMPORT_TIMEOUT_MS` | Timeout of the automatic `--import` run that rebuilds the class cache when `write_script`/`edit_script` add or change a `class_name` (ms, clamped to 1000-120000) | `15000` |
| `GODOT_MCP_MULTI_INSTANCE` | Feature flag. `true` = multi-instance mode (several servers coexist; cross-instance requests are forwarded over HTTP) | `false` |
| `GODOT_MCP_INSTANCE_PORT_RANGE` | HTTP port range for multi-instance mode, format `start-end` | `9081-9090` |
| `GODOT_MCP_MAX_SESSIONS` | Max number of projects run in parallel by `run_project` | `4` |
| `GODOT_MCP_MAX_FINISHED_SESSIONS` | Number of finished-run output snapshots kept per project (FIFO eviction; this is what `get_debug_output` reads after a window closes) | `16` |
| `GODOT_MCP_NO_DASHBOARD` | `1`/`true` = do not auto-open the Dashboard TUI in a new terminal window | unset |
| `GODOT_MCP_WEB_GUI` | `0` = disable the web panel server | on |
| `GODOT_MCP_WEB_GUI_PORT` | First port tried by the web panel (up to 20 ports are tried) | `9550` |
| `GODOT_MCP_WEB_GUI_ENTRY` | `0` = do not write the panel entry page file | written |
| `GODOT_MCP_BRIDGE_PORT` | First listen port of the game bridge (auto-increments when occupied, up to +9) | `9081` |
| `GODOT_MCP_BRIDGE_PERSISTENT_SECRET` | `true` = the game bridge uses a fixed secret (no re-handshake after the 5-minute TTL; the secret no longer rotates, so local testing only; read by the game process, set before launching it) | unset |
| `GODOT_MCP_EDITOR_PERSISTENT_SECRET` | `true` = the editor plugin reuses the existing `mcp_editor.key` (never regenerated or deleted; a security downgrade, local testing only) | `false` |
| `GODOT_MCP_EDITOR_RECONNECT_ATTEMPTS` | Max reconnection attempts after the editor connection drops (used with the next two variables) | `20` |
| `GODOT_MCP_EDITOR_RECONNECT_INTERVAL` | Initial reconnection interval (ms); grows on later attempts | `1000` |
| `GODOT_MCP_EDITOR_RECONNECT_MAX_INTERVAL` | Upper bound of the reconnection interval (ms) | `60000` |
| `GODOT_MCP_EDITOR_REQUEST_TIMEOUT_MS` | Per-request timeout of the editor WebSocket connection (ms). The MCP client's own request timeout is outside the control of the server | `30000` |
| `GODOT_MCP_FORWARD_TIMEOUT_MS` | Timeout of multi-instance HTTP forwarding (ms) | `30000` |
| `GODOT_MCP_BRIDGE_REQUIRE_CR_AUTH` | `true` = require the challenge-response handshake for the bridge and refuse the plaintext fallback (alias `GODOT_MCP_REQUIRE_CR_AUTH`) | `false` |
| `GODOT_MCP_EDITOR_REQUIRE_CR_AUTH` | `true` = require the challenge-response handshake for the editor plugin and refuse the plaintext fallback (alias `GODOT_MCP_REQUIRE_CR_AUTH`) | `false` |
| `GODOT_MCP_PEER_OWNER_PROBE_TIMEOUT_MS` | Timeout of the single owner probe run before a plaintext fallback (ms; values above 60000 are clamped) | `8000` |
| `GODOT_MCP_BRIDGE_DISABLE` | `1` = the game process does not start the bridge | unset |
| `GODOT_MCP_BRIDGE_ALLOWED_PROFILES` | Comma-separated build profiles allowed to start the bridge (a release build should not ship the bridge) | `debug` |
| `GODOT_MCP_BRIDGE_EXTRA_METHODS` | Comma-separated extension of the bridge read-only method allow-list (the built-in denylist still applies) | unset |
| `GODOT_MCP_BRIDGE_CUSTOM_HOT_RELOAD` | `0` = disable the custom hot reload of the bridge | on |
| `GODOT_MCP_EDITOR_CALL_DENYLIST_OVERRIDE` | Comma-separated additions to the denylist of editor `call` actions (can only add; an explicit empty string removes the denylist entirely, at your own risk) | unset |
| `GODOT_MCP_UNRESTRICTED` | `true` = disable path restrictions (development only) | `false` |
| `GODOT_MCP_SANDBOX` | `disabled`/`strict`/default | default (scan) |
| `GODOT_MCP_ALLOW_UNSAFE` | `true` = allow blocked dangerous operations (development only) | `false` |
| `GODOT_MCP_DISABLE_SAFETY` | `true` = one of the two opt-out switches for the GDScript sandbox scan (together with `GODOT_MCP_ALLOW_UNSAFE`; both also require `GODOT_MCP_UNRESTRICTED=true`) | `false` |
| `GODOT_MCP_ALLOW_UNSAFE_CONFIRM` | `true` = skip the out-of-band confirmation for confirm-class write operations (weakens a safety net; the server refuses to start with it in production) | `false` |
| `GODOT_MCP_EXTRA_DANGEROUS_PATTERNS` | Extra sandbox deny patterns as a JSON array (one regex source per item) | unset |
| `GODOT_MCP_PRIVILEGED_GROUPS` | Comma-separated list of gated tool groups to unlock (e.g. `code-execution` unlocks `execute_gdscript`) | unset (all gated) |
| `GODOT_MCP_UNTRUSTED_ENVELOPE` | `0` = disable the untrusted-content envelope on read-path output | on |
| `GODOT_MCP_AUDIT` | Audit log (local disk only). Any value other than `true`/`1` turns it off | on |
| `GODOT_MCP_AUDIT_STRICT` | `true` = a failed audit write fails the tool call | `false` |
| `GODOT_MCP_AUDIT_CODE` | `true` = the audit log records the executed GDScript (string literals are redacted) | `false` |
| `GODOT_MCP_AUDIT_EXTERNAL_DIR` | Audit log directory override | `~/.godot-mcp/audit` |
| `GODOT_MCP_MACHINE_AUDIT_FILE` | Machine-level audit trail file override | `~/.godot-mcp/machine-audit.jsonl` |
| `GODOT_MCP_RESTORE_POINTS_DIR` | Restore-point directory (snapshots taken before scene changes) | `~/.godot-mcp/restore-points` |
| `GODOT_MCP_QA_REPORTS_DIR` | QA report output directory | `~/.godot-mcp/qa-reports` |
| `GODOT_MCP_INFLIGHT_DIR` | Inflight execution registry directory override | `~/.godot-mcp` |
| `GODOT_MCP_INFLIGHT_LOG` | `0` = disable the inflight orphan-execution log | on |
| `GODOT_MCP_OVERRIDES` | Semicolon-separated override scripts injected as `MCPOVERRIDE_*` autoloads at startup | unset |
| `GODOT_MCP_PRETTY_JSON` | `1` = indented JSON tool output | `0` |
| `GODOT_MCP_VAULT_PATH` | Obsidian vault path (overrides `vaultPath` in the user settings) | unset (user settings) |
| `GODOT_MCP_TELEMETRY` | Anonymous telemetry, opt-in | `false` |
| `GODOT_MCP_TELEMETRY_ENDPOINT` | Telemetry endpoint (only meaningful with `GODOT_MCP_TELEMETRY=true`) | unset (nothing is sent) |
| `GODOT_MCP_VISION_KEY` | API key for the vision route of `screenshot(action=analyze)` (opt-in) | unset |
| `GODOT_MCP_VISION_BASE_URL` | Base URL of the vision route (point it at a self-hosted gateway to avoid the built-in external endpoint) | unset (built-in endpoint) |
| `GODOT_MCP_VISION_MODEL` | Model requested by the vision route | unset (router default) |
| `GODOT_MCP_VISION_TIMEOUT_MS` | Per-request timeout of the vision route (ms) | unset (router default) |
| `GODOT_MCP_TOOL_DEADLINE_MS` | Global deadline for a single tool call (ms); `<=0` disables it | `3600000` |
| `GODOT_MCP_TOOL_GROUPS` | Feature flag. Dynamic tool-group activation (`manage_tools`) | on |
| `GODOT_MCP_RESPONSE_LIMIT` | Feature flag. Tool output size protection (oversized results are truncated with a notice) | on |
| `GODOT_MCP_HEALTH_MONITOR` | Feature flag. Connection health monitoring | on |
| `GODOT_MCP_ELICITATION` | Feature flag. Confirmation (elicitation) middleware; when off, that step passes through | on |
| `GODOT_MCP_TOOL_CIRCUIT_BREAKER` | Feature flag. Per-tool failure circuit breaker (write actions only; 3 identical failures in a row are refused, half-open after 10 minutes) | on |
| `GODOT_MCP_WARN_LEGACY` | Any non-empty value turns it on (including `0`; unset to turn it off): warn when a legacy tool name is migrated | unset (off) |
| `GODOT_TEST_MODE` | Injected as `1` into headless tool processes so project autoloads do not touch real `user://` saves | `1` for headless tools |

> **Note:** variables that the source reads by prefix (`GODOT_MCP_BRIDGE_*` / `GODOT_MCP_EDITOR_*` / `GODOT_MCP_DECLARED_MB_*`) are listed individually in this table and in the next section. Internal and test-injection variables (`GODOT_MCP_SPAWN_MARKER`, `GODOT_MCP_BRIDGE_PORT_OVERRIDE`, `GODOT_MCP_BRIDGE_REGISTRY_DIR`, `GODOT_MCP_BRIDGE_OWNER_PID`) are written by the server into child process environments and must not be set by hand. The legacy name `GODOT_MCP_FULL_SYSTEM_SCAN` has no consumer and does nothing; the current switch is `GODOT_MCP_STARTUP_CLEANUP`.

## Memory Guard Environment Variables (v0.38.2+)

Admission control (three checks before every Godot spawn) + per-process budget watchdog + machine-level soft/hard pressure thresholds + idle-session reaping + observability panel (see `CHANGELOG.md` [0.39.0] for details). Lease ledger is shared across servers at `~/.godot-mcp/memory-leases.json`.

| Variable | Description | Default |
|----------|-------------|---------|
| `GODOT_MCP_MEMORY_GUARD` | Master switch. `0`/`false` = off — admission always passes (dummy lease, zero disk side effects), watchdog never starts; at your own risk | on |
| `GODOT_MCP_MIN_FREE_MB` | Low-water mark (MB): both physical free AND commit headroom must be >= this to admit a new spawn | `3072` |
| `GODOT_MCP_MEM_BUDGET_PCT` | Machine memory budget percent (1-100): Σ max(declared MB, measured RSS) + incoming declaration <= pct × total physical | `67` |
| `GODOT_MCP_MAX_MACHINE_INSTANCES` | Machine-wide Godot process cap (third admission check). Note: **0 does NOT mean disabled** — non-positive values fall back to the default | `8` |
| `GODOT_MCP_MEM_POLL_SECONDS` | Watchdog RSS sampling interval (seconds); lower bound 5 (each sample spawns a PowerShell process), upper bound 3600 | `10` |
| `GODOT_MCP_DECLARED_MB_HEADLESS` etc. | Per-kind declared budget (MB): `_HEADLESS` / `_GUT_SHARD` / `_GAME_WINDOW` / `_EDITOR`, each overridable. If measured RSS exceeds declared × kill factor (headless/gut_shard ×2, game_window/editor ×3), the watchdog kills the process tree and reports MEM_BUDGET_EXCEEDED with a bump-this-env hint | `1024`/`8192`/`3072`/`4096` |
| `GODOT_MCP_SESSION_IDLE_MINUTES` | (Phase 2) Idle-reap threshold (minutes) for non-preview game sessions: windows with no bridge interaction for this long are reaped (tree-kill + lease release). Preview windows are exempt; `0` = off | `15` |
| `GODOT_MCP_MEM_PRESSURE_SOFT_MB` | (Phase 2) Machine-level soft threshold (MB): either metric (physical free / commit headroom) below this for **30s sustained** enters pressure state — new spawns rejected, running tasks kept (kubelet soft-eviction semantics); 5min sustained recovery returns to normal | `3072` |
| `GODOT_MCP_MEM_PRESSURE_HARD_MB` | (Phase 2) Machine-level hard threshold (MB): either metric below this triggers **immediate eviction** (0s grace) — this server's leases tree-killed in descending measured-RSS÷declared order, preview/editor last, stopping once past threshold + 2GB reclaim margin; external processes (user-launched) are never killed | `1536` |
| `GODOT_MCP_WATCHDOG_EXEMPT` | (Phase 3) Eviction-candidate exemption groups: comma-separated `preview`/`editor` (case-insensitive, trimmed) — matching groups are excluded from hard-threshold eviction candidates entirely (**last-in-order semantics unchanged**: non-exempt groups still sort last and remain killable); the per-process hard cap (declared × kill factor) is **unaffected** (unbounded exemption is forbidden); unknown tokens warn on stderr and are ignored. Visible via the panel's `watchdogExempt` field and the doctor first line | unset |
| `GODOT_MCP_MEM_SAMPLE` | (Phase 4) Memory-guard sampling switch: governance events (admission / reject / RSS sample / kill / pressure change / reap) are appended line by line to `~/.godot-mcp/memory-guard-events.jsonl` (8MB × 4 generations rotation, mode 0600, **contains project paths and pids**) for the tier look-back judgments (see `docs/memory-guard-lookback.md` in the repository). `0`/`false` = sampling off (any other value and unset = on); zero disk writes as well when the master switch `GODOT_MCP_MEMORY_GUARD=0`; delete the file to clear history. Write failures only warn and never affect governance | on |
| `GODOT_MCP_MEM_SAMPLE_FILE` | (Phase 4) Sample file path override (rotated generations are `<file>.1`–`.4` in the same directory; the look-back tool reads this path by default) | `~/.godot-mcp/memory-guard-events.jsonl` |

> **Memory-guard sampling look-back (Phase 4, v0.41.0):** with the guard on, governance events land in `~/.godot-mcp/memory-guard-events.jsonl` by default (**includes project paths and pids**). Set `GODOT_MCP_MEM_SAMPLE=0` to turn sampling off, delete the file to clear it, or run `uninstall --purge` to remove the whole `~/.godot-mcp/` directory. The look-back criteria for whether declared tiers / thresholds should be adjusted are documented in `docs/memory-guard-lookback.md` (repository). Installed users run the read-only analysis tool with `node node_modules/godot-mcp-enhanced/scripts/memguard-review.mjs` (never auto-tunes).

## License

[MIT](LICENSE) — includes upstream [Coding-Solo/godot-mcp](https://github.com/Coding-Solo/godot-mcp) copyright (Copyright (c) 2025 Solomon Elias).

## Roadmap

Project direction & milestones (M1 positioning & reach / M2 robustness P0 / M3 security P1 / M4 feature parity P2): see [ROADMAP.md](ROADMAP.md).

## Changelog

Full change log: see [CHANGELOG.md](CHANGELOG.md).
