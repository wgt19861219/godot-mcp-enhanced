# 修复批：spawn 脚本随机标记、警告当错误下可编译、analyze_error 建议对照等 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 2026-12-19 小件批次里「坐实但没修」的几项修掉：两个独立 spawn 脚本的结果标记可被项目代码伪造（待实测 B）、三个自有脚本在「警告当错误」的项目里编译失败（待实测 A），以及三件同批带上小项。

**Architecture:** 随机标记照搬 `executeGdscript` 已有的做法（每次调用生成令牌），只是通道换成环境变量——脚本在 `_init()` 一开头读完即擦，autoload 等 project code 这时还不存在。警告当错误一项先用真引擎把「报错信息 → 警告标识符」对上，再给脚本加文件级 `@warning_ignore` 区域。其余三项都是 TS 侧小改加测试。

**Tech Stack:** TypeScript（Node ESM）、GDScript（Godot 4.5–4.8）、vitest；真引擎集成测试沿用 `GODOT_PATH` 存在才跑的 `describe.skipIf` 模式。

**Spec:** `docs/superpowers/plans/2026-12-19-small-borrowings-batch.md`「进度」小节里待实测 A–E 的结论与第 4 项处置；`docs/reviews/2026-12-19-small-borrowings-batch.md` Minor-3。

## 进度（执行中更新，压缩后从这里接续）

- 分支 `fix/spawn-hardening-2026-12-19`（基于 master `b89d9a6c`），工作区 `.claude/worktrees/spawn-hardening-2026-12-19`。**合并与推送等用户发话**（交办范围只到「修」）。
- 引擎与另外三个会话共用：起 Godot 前先向它们递「已开始」，跑完递「已结束」（会话重启后对端名字会变，先 `ListAgents`）；跑全量前确认机器上有 `adb.exe` 服务进程，没有就在同一条命令里先 `adb start-server`。
- **已提交 6 笔**：`0b1f4675` docs(plans)；`98ed3190` Task 3（实例列表工具刷新路由器）；`05a2c9b2` Task 4（`analyze_error` 对照表）；`e4894f2e` Task 1（随机标记）；`c780f337` Task 2（警告当错误）；`9b2f0957` Task 5（模板编译常驻测试）。
- **已有证据**（2026-12-19，均在提交前的同一份内容上取得）：
  - Task 1：真引擎测试 `test/integration/spawn-marker-integration.test.ts` 3 条通过（Godot 4.7.2，带会打印伪造结果的 autoload）。
  - Task 2：四版（4.5.1 / 4.6.3 / 4.7.2 / 4.8）下三个脚本在「全部警告=2」与默认设置里 `--check-only` 退出码都是 0，两个 spawn 脚本在严格设置里实跑返回真实结果（仓库外复验脚本 `C:\Users\wgt\AppData\Local\Temp\sb-20261219\verify-a.mjs`）；集成测试在 4.5.1 与 4.8 通过；`call_method` 等待完成与 `click` 真实事件两组端到端（`test/e2e-bridge-feedback-pits.test.ts`、`test/p3-e2e.test.ts`、`test/e2e-bridge-input-sequence.test.ts`，需 `GODOT_MCP_E2E_L2=1`）在 4.5.1 与 4.8 逐个单独跑通过；`check:gdscript` 4.5.1 与 4.8 均 errors=0。
  - Task 4：实测 E 的 15 个样本在真引擎原始输出上逐条核对，带源码片段的错误 17 条，每条都是专属建议。
  - Task 5：真引擎下 21 条通过（Godot 4.7.2）。
  - 不碰引擎：受影响测试文件 105 个通过 / 2074 条通过；lint 0 错误、531 条警告；`/verify` 的类型检查、lint、构建三项通过（测试项 `TOO_BROAD`）。
- **待办**：① 两版全量（4.7.2 与 4.8，等引擎时段——排在「被中断的会话」「6.1att联网功能对齐」「att-crusade 会话继续」之后）；② `ci-checks.sh` 的 23 项静态检查；③ 独立审查并处置，产出 `docs/reviews/2026-12-19-spawn-hardening-batch.md`；④ 落 Obsidian 日志与记忆，向用户交汇报。
- **下个引擎时段开头先做**：其余随包脚本（`godot_operations.gd`、`screenshot_capture.gd`、`safe_values.gd`）与 `addons/` 下的脚本在「全部警告=2」下是否也编译失败——待实测 A 只点名了三个脚本，其余没测过；失败的话按 Task 2 同法处理或记为发现。
- **发现但不在本批范围**（只在收尾汇报里提）：`query_scene_tree.gd` 在 `_init()` 里调 `node.get_path()`，节点此时还没进场景树，引擎报 `Cannot get path of node as it is not in a scene tree.` 且路径为空串（原有行为，退出码 0，结果照常返回）；`src/tools/android.ts` 的 adb 卡死（有复现路径）；`test/e2e-bridge-feedback-pits`、`test/p3-e2e`、`test/e2e-bridge-input-sequence` 共用夹具 `input-seq-e2e`，并排跑会互相抢游戏实例（要逐个单独跑）。

## Global Constraints

- `src/core/**` 不得 import `../tools/`；不新增模块级 setter。
- 改 `src/scripts/*.gd` 遵守 parse-safe：新增 API 先确认 4.5 已存在；改完跑 `npm run check:gdscript`，跨版本 4.5.x 与 4.8.x 各一次。
- 子进程环境变量走 `buildSafeEnv` 白名单，服务端安全开关不下传；本批只新增一个键 `GODOT_MCP_SPAWN_MARKER`。
- 不动版本号（本批不改规则模板）；改动登记进 CHANGELOG `[Unreleased]`。
- lint 警告预算 533，新测试不新增 `any`。
- `# WA:` 标记的代码不得删除或「修复」。

## Review Focus

1. 令牌经环境变量传入后，project code 有没有可能赶在 `_init()` 之前读到它（autoload、场景里挂的脚本、`--script` 之外先跑起来的东西）——用带敌意 autoload 的真引擎测试钉住。
2. 没传令牌时（有人照脚本头部注释手工运行）必须退回固定标记，不能变成「没有结构化输出」。
3. 固定标记 `___MCP_RESULT___` 是随机标记 `___MCP_RESULT_<令牌>___` 的近似前缀，解析方向上不能互相误认。
4. `@warning_ignore` 里写了某个引擎版本不认识的标识符会怎样（报错、告警还是静默）——先用真引擎探明再定清单。
5. 新的解析分支不能把真实引擎输出里原有的分类改坏——用真引擎原始输出做夹具回归。

---

### Task 1: 两个 spawn 脚本改用每次调用的随机标记（待实测 B）

**Files:**
- Create: `src/core/spawn-marker.ts`
- Modify: `src/core/godot-finder.ts`（`BuildSafeEnvOptions.spawnMarker`）、`src/tools/spawn-helper.ts`（`spawnGodot` 的 `spawnMarker` 选项）
- Modify: `src/tools/scene/index.ts`（`query_scene_tree`、`inspect_node` 两处）、`src/tools/validation.ts`（场景树抓取一处）
- Modify: `src/scripts/inspect_node.gd`、`src/scripts/query_scene_tree.gd`
- Test: `test/core/spawn-marker.test.ts`、`test/tools/spawn-marker-plumbing.test.ts`、`test/spawn-marker.godot-integration.test.ts`

**Interfaces:**
- Produces: `SPAWN_MARKER_ENV = 'GODOT_MCP_SPAWN_MARKER'`；`createSpawnMarker(): { token, resultMarker, errorMarker }`（令牌 24 位十六进制，结果标记 `___MCP_RESULT_<令牌>___`、错误标记 `___MCP_ERROR_<令牌>___`）；`buildSafeEnv({ spawnMarker })` 只多出这一个键；`spawnGodot(godot, args, { spawnMarker })`。

- [ ] **Step 1: 写失败的测试**——单元：令牌形状与两次调用不同、标记拼法、`buildSafeEnv` 只多一个键且不传时没有这个键、服务端安全开关仍被剥掉；行为：替身 `spawnGodot` 返回「真实结果行 + 其后一行固定标记的伪造结果」，`inspect_node` / `query_scene_tree` 返回真实结果；真引擎：带敌意 autoload 的临时项目里，autoload 在 `_enter_tree`、`_ready` 各打印一行固定标记伪造结果并打印自己读到的环境变量，脚本结果不被替换、autoload 读到的环境变量为空；不传令牌时仍按固定标记返回。
- [ ] **Step 2: 跑测试确认失败**
- [ ] **Step 3: 实现**——TS 三处 + GDScript 两个脚本（`_init()` 第一行 `_adopt_spawn_marker()`：读环境变量、擦掉、校验十六进制后拼标记；没传则保持固定标记）
- [ ] **Step 4: 跑测试确认通过；`check:gdscript` 两端**
- [ ] **Step 5: 提交 `fix(scene)`**

### Task 2: 三个自有脚本在「警告当错误」的项目里能编译（待实测 A）

**Files:**
- Modify: `src/scripts/mcp_bridge.gd`、`src/scripts/inspect_node.gd`、`src/scripts/query_scene_tree.gd`
- Test: `test/own-scripts-warnings-as-errors.godot-integration.test.ts`

- [ ] **Step 1: 真引擎探明**——三版以上各跑一遍：全部警告设为 2 时三个脚本的完整报错清单；逐条警告单独设为 2，把报错信息对到标识符；`@warning_ignore` 写不认识的标识符时的行为。
- [ ] **Step 2: 写失败的测试**——临时项目的 `project.godot` 把引擎认识的全部 GDScript 警告设为 2，三个脚本 `--check-only` 退出码 0；`inspect_node` 实跑返回真实结果。
- [ ] **Step 3: 加 `@warning_ignore_start(...)` / `@warning_ignore_end`**（清单按 Step 1 的结果定，只用各版本都认识的标识符）
- [ ] **Step 4: 四版（4.5.1 / 4.6.3 / 4.7.2 / 4.8）真引擎确认退出码 0，默认设置下行为不变；`check:gdscript` 两端**
- [ ] **Step 5: 提交 `fix(scripts)`**

### Task 3: 实例列表工具顺手刷新路由（审查 Minor-3）

**Files:**
- Modify: `src/tools/instance-tools.ts`（`handleListInstances`）
- Test: `test/tools/instance-tools.test.ts`

- [ ] Step 1: 写失败测试——实例被移除后调 `godot_list_instances`，此后动态路由报「原实例已不在清单里」而不是照旧当它还在。
- [ ] Step 2–4: 实现（`_router?.updateInstances(_manager.getAllInstances())`）、通过、提交 `fix(core)`。

### Task 4: `analyze_error` 的「报错 → 原因与修法」对照（待实测 E 的五条）

**Files:**
- Create: `test/fixtures/analyze-error/*.txt`（真引擎原始输出，文件头注明引擎版本与触发脚本）
- Modify: `src/error-analyzer.ts`
- Test: `test/tools/validation-analyze-error.test.ts`

- [ ] Step 1: 用真引擎重跑实测 E 的 15 个样本，把原始输出存成夹具。
- [ ] Step 2: 写失败测试——五条缺口各一条：未定义标识符 / 参数太少 / 类型不符各有专属建议；`null instance`、`previously freed` 判成 `null_reference`；越界、除零、已释放对象各有针对性建议；`Failed to load script` 这类后果性报错不重复计数；建议里没有「..」。
- [ ] Step 3–5: 实现、通过、提交 `fix(validation)`。

### Task 5: 模板与脚手架的引擎编译常驻测试（待实测 D）

**Files:**
- Create: `test/gd-templates-compile.godot-integration.test.ts`

- [ ] Step 1: 把 `experiments2.mjs` 里实测 D 的做法搬成测试（按「片段包装」口径，逐项 `--check-only` 退出码 0；T003、A002 按源码注释跳过）。
- [ ] Step 2–4: 引擎下通过、提交 `test(scripts)`。

### Task 6: 收尾

- [ ] CHANGELOG `[Unreleased]` 逐条登记；`docs/THREAT_MODEL.md` 2.5 节已知限制 ② 改为已修并在年表补一笔。
- [ ] lint → build → 全量（两版）→ `ci-checks.sh`；独立审查并处置，产出 `docs/reviews/2026-12-19-spawn-hardening-batch.md`。
- [ ] 落 Obsidian 日志与记忆；向用户交汇报，合并与否等用户定。
