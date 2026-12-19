# 小件批次：alwaysLoad、多实例报错、结构化下一步等 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 2026-12-17 综述与 2026-12-18 两份深挖报告里「小而独立」的借鉴点落地到 godot-mcp-enhanced，并完成五项待实测（A–E）。

**Architecture:** 改动全部落在 server 侧（`src/core/`、`src/tools/`、`scripts/`）与文档，不动 `addons/` 与 `src/scripts/*.gd`。每条一个提交，先写失败测试再实现；规则模板那一条按仓库门禁同笔升版本。大件（B2/B3/B5/B7/B9/B10、文件级检查点）不在本计划内。

**Tech Stack:** TypeScript（ESM、strict）、Vitest、`@modelcontextprotocol/core` / `@modelcontextprotocol/server` v2、Node ≥ 20、Godot 4.7.2 与 4.8（console 版）。

**Spec（工作区研究笔记，不在仓库内）:**
- `D:\GitHub\_notes\2026-12-18-五仓库借鉴点定向深挖.md` 第四节第 1、10、14、15、16、18、19 条与第六节（含待实测 A–E 的步骤与验收）
- `D:\GitHub\_notes\2026-12-18-拉取结果与主线源码级深读.md` 第四节 B6、B8
- `D:\GitHub\_notes\2026-12-17-竞品与头部项目更新综述.md` 6.3 的 C、F，6.4 第 3、5 条

## 进度（执行中更新，压缩后从这里接续）

- **用户 2026-12-19 把收尾汇报里的 7 项交本会话酌情处理，处置如下（接续时以这一条为准）**：
  1. 合并与推送：最终树上的 Godot 4.8 全量、4.7.2 全量、`check:gdscript` 通过，并处置完内置 `/code-review high` 的发现后，快进合并到 master 并推送；**不发版**（npm 与 tag 不动）。本批定版 **0.42.0**（次版本号：有 5 项新增功能；原拟 0.41.7 作废）。合并次序已与「中断会话的恢复」会话约定：本会话先合，合并推送后把 master 新尖端递给它（它的分支 `worktree-post-push-review-fixes` 基于 48cae3e0，会在本批之上重定版本）。
  2. 规则模板两条（Task 10）：做。落点 `godot-mcp-workflow-verify.md`「常见偏离」，措辞照本计划 Task 10 的原稿；双副本同步；钉住措辞的测试是 `test/tools/rule-templates-workflow-verify.test.ts`；与定版同一笔提交。
  3. 待实测 E 的 unslop 一侧：**不运行**下载来的第三方脚本。只读核对后发现 unslop 的 `explain` 接的是它自家 lint 规则的编号（如 `D001`），不是引擎报错文本，报告里「两边各跑一遍比建议」的设想本身不成立。可借的是按真实报错建一张「报错 → 原因与修法」对照，并入下面的修复批。
  4. A、B 两条坐实的缺陷：修，放在本批合并之后的单独分支（基于合并后的 master），同批带上：`analyze_error` 的建议质量对照表（实测 E 记下的五条）、模板与脚手架的引擎编译测试（把实测 D 的脚本变成常驻测试）、「所选实例已消失」报文在生产上很少出现的刷新问题（审查 Minor-3）。
  5. 合并前的更高档审查：跑内置 `/code-review`（high），发现逐条核实后处置，处置提交排在定版提交之前。
  6. GitHub 简介里的「secure sandbox」：已改为「GDScript sandbox guard」并读回一致。`server.json` 的描述里仍是「secure GDScript sandbox」，不在交办的 7 项里，没动。
  7. 大件（B2 / B7 / B10 / B9 / B3 / B5 / 文件级变更日志等）：本轮不实现，只给排序与切入方案，放进收尾汇报；每一项动手前单独出实施计划。
- **接续步骤（按序）**：① 等内置 `/code-review` 的结果并处置；② 跑 `C:\Users\wgt\AppData\Local\Temp\sb-20261219\release.py <仓库根>`（先手改 `package.json` 版本为 0.42.0 之前或之后都行，脚本只改 CHANGELOG 与 README），再 `npm run version-sync`、`npm run build && npm run build-matrix && npm run gen:tool-docs`，过 `STRICT=1 check:rules-sync`、`version-sync --check`、`check-rules-version-bump`、`STRICT=1 check:changelog-sync` 与 `ci-checks.sh`，提交 `chore(release): 小件批次定版 0.42.0`；③ 引擎空出来后（排队次序：6.1att 会话 → att-crusade 会话 → 本会话 → 「中断会话的恢复」会话）跑 4.8 全量、4.7.2 全量、`check:gdscript`；④ 通过后快进合并并推送，把 master 新尖端递给「中断会话的恢复」；⑤ 开修复批分支做第 4 项。

- **接续进度（2026-12-19，内置审查处置之后）**：接续步骤 ① 已完成——内置 `/code-review high` 的 5 条发现（2 条 Important、3 条 nit）全部核实并处置，逐条见审查文档「第二轮」；顺带补登记了一直在用但不在错误码表里的 `INSTANCE_NOT_FOUND`。相关测试 8 个文件 111 条通过，`npm run lint` 531 条警告（预算 533）。② 已完成（定版提交 `dd31275e`，只定版不发版；途中补了两次漏项：`addons/godot_mcp_server/plugin.cfg` 的版本号没列进提交，由规则模板派生的 verify-loop 技能文件要跑 `npm run build:skills` 重生成——后者 23 项静态门禁查不出，是 4.8 全量里的一致性测试抓到的）。③ 已完成：最终树上 Godot 4.8 全量 8464 通过 / 103 跳过 / 0 失败，Godot 4.7.2 全量同数，`check:gdscript` 在 4.8 与 4.7.2 下 errors=0；lambda 帧位置行用四版真引擎复核通过。④ 合并推送进行中（合并后把 master 尖端递给「被中断的会话」，它接替了原来的「中断会话的恢复」）。定版或改规则模板后的完整套路比原先记的多两步：`npm run build:skills`、提交时带上 `addons/godot_mcp_server/plugin.cfg`。
- **已完成并提交**：Task 0（基线）；Task 1 `37b8dcda`；Task 2 `a491c4d6`；Task 3 `950fa6d6`；Task 4 `4264bdf8`；Task 5 `5e8f0bf7`；Task 9 `9c8713c2`、`36015fe1`；回归修复 `8763a0ee`；Task 6 `08249518`；Task 2 的缺陷修复 `1f2664fb`；独立审查处置一笔（哈希见 `git log`，审查文档是 `docs/reviews/2026-12-19-small-borrowings-batch.md`）。计划文档本身 `fc64a200`、`89adb6fd`。Task 12（GitHub 仓库简介）已改并读回一致，不涉及仓库文件。
- **独立审查结论**：审查子代理跑在 Flash 档，原判 With fixes；实现者逐条复核后处置——Important 1 条已修，Minor 修 4 条、记录不改 4 条、核实后判不成立 1 条。逐条见审查文档。
- **执行偏差**：
  - Task 1 曾把「全是未知组名时回退 minimal」搬进 `resolveProfile`，改掉了它「返回空集、由 `ToolDispatcher` 兜底」的既有契约；全量测试抓到后恢复（`8763a0ee`）。此前每项只跑了定向测试，没覆盖到那两个文件。
  - Task 2 的测试用的是手写的位置行（`at: res://player.gd:4`），真引擎的写法解析不了、片段附不上；待实测 E 抓到后按真实格式修复（`1f2664fb`）。
  - Task 4 的 Review Focus #4 对旧行为的描述不准确：基点上生产用的动态 sender 本来就没有 try/catch，网络异常一直是抛出后由上层分类；带 try/catch 的是 router 依赖里从未上生产的那个 `sendToInstance`。「sender 可抛」是有意的契约，生产路径的失败语义没变。
  - Task 9 的范围比计划多了 2.2 节与 2.4 节的行号订正（同一份文档里的同类过期引用）；2.4 节里 `confirm_and_execute` 分支的行号是审查指出后才补订正的。
  - Task 6 的提交比计划要求的早一步：计划写的是两版全量通过后再提交，实际是 Godot 4.7.2 全量通过后提交，Godot 4.8 的全量在最终树上补。
  - `/verify` 在本分支的测试项恒为 `TOO_BROAD`（按改动挑出 381 个测试文件，超过内循环 300 的上限），状态行恒为 `NOT_READY`，测试靠两版全量兜底。
- **待实测结论（2026-12-19；原始输出都在仓库外 `C:/Users/wgt/AppData/Local/Temp/sb-20261219/`）**：
  - A（警告升成错误）风险坐实，Godot 4.6.3 / 4.7.2 / 4.8 三版一致：把引擎认识的全部警告（三版分别 48 / 49 / 50 条）设为 2 后，`mcp_bridge.gd`、`inspect_node.gd`、`query_scene_tree.gd` 三个自有脚本 `--check-only` 退出码 1；实际调用 `inspect_node` 与 `query_scene_tree` 返回的是错误载荷，即调用失败。修复（加 `@warning_ignore_start` 清单并补集成测试）列为下一批，本计划不动手。日志 `exp-log.txt`。
  - B（固定标记）风险坐实，三版一致：临时项目的 autoload 在 `_enter_tree`、`_ready` 里各打印一行带 `___MCP_RESULT___` 前缀的假结果，`inspect_node` 返回伪造的那条。已写进 `docs/THREAT_MODEL.md` 2.5 节已知限制 ② 与诚实边界第 9 条；修复（每次运行的随机标记）列为下一批。
  - C（alwaysLoad）：线上一侧已证——两份真实构建走 stdio 握手，协商到 2025-06-18 或 2025-11-25 时 `godot_get_context._meta` 带 `anthropic/alwaysLoad`（定义 2921B，多 38 字节），协商到 2024-11-05 时不带。客户端一侧未证——嵌套的 `claude -p` 会话不延迟加载 MCP 工具，嵌套会话的模型调用又因凭据不可用失败，分辨不出差别；合并后要在真正的交互会话里开新会话确认。日志 `claude-p-*.jsonl`，脚本 `experiments-c.mjs`。
  - D（模板编译）通过：修复模板与架构模板按「片段包装」口径共 22 项，三版 `--check-only` 全部退出码 0；T003、A002 按源码注释跳过。按「原样独立编译」的口径有 8 项不过，原因是它们是要粘进函数体的片段。
  - E（`analyze_error` 对真实报错）：enhanced 一侧做了——临时项目里 15 个各带一种常见错误的小脚本，用 Godot 4.7.2 跑出真实报错再喂给分析器。抓到并修掉 Task 2 的缺陷（见上）；修后脚本侧 17 条错误都带文件、行号与片段。看到但没改的建议质量问题：未定义标识符、参数太少、类型不符都归成「检查冒号、缩进、拼写」；`null instance`、`previously freed` 没判成 `null_reference`；越界、除零、已释放对象只有一句通用建议；编译错误后面那条 `Failed to load script` 被当成第二条错误计数；建议文本里有「..」双句号。unslop 一侧没做（要运行下载来的第三方脚本，留给用户定）。日志 `exp-e-log.txt`，脚本 `experiments-e.mjs`。
- **环境变化**：`C:/Users/wgt/AppData/Local/Temp/comp-20261218/` 已被清掉，原来的符号链接预检脚本与本地 CI 等价检查脚本都没了。预检脚本重写在 `C:/Users/wgt/AppData/Local/Temp/sb-20261219/preflight-symlink.mjs`（已验证可用）；CI 等价检查脚本照 `.github/workflows/ci.yml` 的 `check` 作业重写为同目录的 `ci-checks.sh`（23 项静态检查）。
- **留给用户定、本轮不动**：Task 10（规则模板两条，会连带升版本），写成提案放进收尾汇报；Task 11 的 unslop 一侧。
- **未动**：收尾的 Godot 4.8 全量与 `check:gdscript`（都要起引擎，等本机引擎空闲）、Obsidian 开发日志、记忆、收尾汇报。
- **要带进收尾汇报**：Task 4 用了约 25 次调用，超过单子问题 20 次的上限（横跨 4 个文件，不是卡住）；Task 9 用了约 17 次；威胁模型其余各节行号没有重核（抽查：2.1 节两个函数实际在 `path-utils.ts:156`、`:270`，文档写的区间起点偏了几行）；B8 目前只有机制加多实例一个使用点；威胁模型年表只收了对得上的 7 笔，`6872ba09`（白名单前缀语义）与 `013fc718`（machine-audit 串行化）在变更记录里对不上，没有收；SDK 2.6.0 把低层 `Server` 类与 `getClientCapabilities` / `getClientVersion` 标为弃用，本仓库依赖它们，迁移代价没评估；「所选实例已消失」的报文在生产上很少出现（实例列表工具不刷新 router，属既有行为）；仓库简介里「secure sandbox」的措辞比威胁模型的自述（防误操作层）强，没动；`alwaysLoad` 的文档依据是官方 MCP 文档（经子代理转引，实现者自己抓不了那一页）。

## Global Constraints

- 简体中文回复、注释、文档；commit 的 type 前缀英文，subject ≤ 40 汉字、祈使句、不加句号。
- **执行偏差（以本行为准）**：Task 1 的「未知组名」改成在 `resolveProfile` 内回退 `minimal` 并告警（不改 `ToolDispatcher`）；Task 4 的 `INSTANCE_NOT_SELECTED` 报文里，多候选时 `suggestion` 逐个列出「项目名(id=…)」，候选判定的第 ③ 条只在「从没选过」时适用。
- 不手改 `build/`、`docs/capability-matrix.*`、`package-lock.json`（锁文件只让 npm 改）。
- 提交前 `npm run lint` → `npm run build` → `npm test` 全绿。全量测试在 Godot 4.7.2 与 4.8 各跑一遍：`GODOT_PATH=D:/godot/Godot_v4.7.2-stable_win64_console.exe`（4.8 同名替换）加 `--maxWorkers=2`，前台跑，开跑前先过 `C:\Users\wgt\AppData\Local\Temp\comp-20261218\preflight-symlink.mjs`。
- 只在分支 `feat/small-borrowings-2026-12-19` 上提交；不合并不推送不发版。
- 默认不 bump 版本；只有改 `src/tools/rule-templates.ts` 的提交按门禁同笔 bump。
- `src/core/**` 不得 import `../tools/`；不新增模块级 setter，依赖走参数。
- 工具的 inputSchema 是参数 SSOT：handler 读的键必须已声明（`check:ssot-params`）。
- 新错误码在 `src/core/error-codes.ts` 与 `docs/error-codes.md` 登记。
- 文档里的行号、SHA、数字落盘前用命令核实。
- 本文件内路径相对仓库根（已提交的跨平台文档）；对外回复用绝对路径。

## Review Focus

1. 自定义组清单带多余空格或逗号（`' nav , tilemap ,'`）——应正确解析且仍带引导工具（Task 1 测试钉住）。
2. 协商不到协议版本（没握手就 `tools/list`、测试直调 handler）——一律剥掉 `anthropic/*`（Task 5 测试钉住 `undefined`）。
3. `analyze_error` 的 `project_path` 不在白名单——应由 dispatcher 的路径校验拒绝，不读盘（Task 2 测试钉住）。
4. 所选实例在册但 HTTP 不可达——保持 `Dynamic route … unreachable` 文案，不误报成「没选」（Task 4 测试钉住）。
5. `next_call` 指向的工具被 profile 滤掉——`godot_select_instance` 不可见时改推荐 `manage_tools`（Task 4 测试钉住）。

---

### Task 0: 工作区与基线（已完成）

- worktree `.claude/worktrees/small-borrowings-2026-12-19`，分支 `feat/small-borrowings-2026-12-19`，基点 `master@48cae3e0`。
- `npm ci` 通过（`prepare` 已构建）；`npm run lint` 0 错误 / 532 警告。
- 全量基线不在此重跑：同一提交 2026-12-18 晚在 4.7.2 与 4.8 各 8433 条 0 失败，CI 运行 50353522754 全绿；收尾在两版上重跑。

---

### Task 1: 自定义组清单保留引导工具（五仓库第 15 条）

**Files:**
- Modify: `src/core/tool-registry.ts:234-244`（`resolveProfile`）、`:259-260`（`ALWAYS_ALLOWED` 注释）
- Modify: `src/core/ToolDispatcher.ts:216-228`（未知 profile 的告警判据）
- Test: `test/core/profile-basic.test.ts`

**Interfaces:**
- Produces: `export const BOOTSTRAP_TOOLS: ReadonlySet<string>`（`help`、`godot_get_context`、`manage_tools`、`confirm_and_execute`）
- Produces: `resolveProfile(profile: string): Set<string>`——自定义清单的结果恒含 `BOOTSTRAP_TOOLS`；预设不变。

- [ ] **Step 1: 写失败测试**（加入 `test/core/profile-basic.test.ts`）

```ts
it('自定义组清单始终带 4 个引导工具，且不扩大写工具面', () => {
  const tools = resolveProfile(' nav , tilemap ,');
  for (const n of ['help', 'godot_get_context', 'manage_tools', 'confirm_and_execute']) expect(tools.has(n), n).toBe(true);
  expect(tools.has('nav')).toBe(true);
  expect(tools.has('tilemap')).toBe(true);
  expect(tools.has('script')).toBe(false);
  expect(tools.has('scene')).toBe(false);
});
it('清单里已有 core 时结果与组展开一致', () => {
  expect([...resolveProfile('core,nav')].sort()).toEqual([...expandGroups(['core', 'nav'])].sort());
});
it('7 个预设的结果不变', () => {
  for (const [name, groups] of Object.entries(PROFILES)) {
    expect([...resolveProfile(name)].sort(), name).toEqual([...expandGroups(groups)].sort());
  }
});
it('全是未知组名的清单只得到引导工具', () => {
  expect([...resolveProfile('bogus')].sort()).toEqual(['confirm_and_execute', 'godot_get_context', 'help', 'manage_tools']);
});
```

- [ ] **Step 2: 跑测试确认失败** — `npx vitest run test/core/profile-basic.test.ts`，预期前 4 条中「引导工具」「未知组名」两条失败。
- [ ] **Step 3: 实现** — `resolveProfile` 的自定义清单分支返回 `expandGroups(groups)` 与 `BOOTSTRAP_TOOLS` 的并集；`ALWAYS_ALLOWED` 上方注释写明 `testing`、`csv_to_resources` 不属于任何组，在 `full` 以外的档位下不进 `tools/list`。
- [ ] **Step 4: dispatcher 告警** — `ToolDispatcher` 在 profile 模式下，若去掉引导工具后一个已知组都没展开出工具，仍打原有的 `resolved to empty set … Check for typos.` 告警；过滤结果只剩引导工具（比 MINIMAL 更窄）。在现有 dispatcher 测试文件里加一条：`mode='bogus'` 时 `getFilteredTools()` 只含 4 个引导工具。
- [ ] **Step 5: 跑测试通过** — `npx vitest run test/core/profile-basic.test.ts test/core/phase3-acceptance.test.ts test/core/tool-registry-groups.test.ts`
- [ ] **Step 6: CHANGELOG `[Unreleased]` 加一条，提交** — `feat(core): 自定义组清单恒带 4 个引导工具`

---

### Task 2: `analyze_error` 接收 `project_path`（五仓库第 16 条小改）

**Files:**
- Modify: `src/tools/validation.ts:741-750`（`analyze_error` 分支）、`:595`（`output` 参数描述旁说明 `project_path` 可选）
- Test: `test/tools/` 下现有 `analyze_error` 用例所在文件（实现时用 Grep 定位）

**Interfaces:**
- Consumes: `analyzeOutput(output: string[], options?: AnalyzeOptions)`，`AnalyzeOptions.projectPath` 已能附 `ParsedError.snippet`。

- [ ] **Step 1: 写失败测试** — 临时项目里建 `player.gd`（≥5 行），输出文本含 `res://player.gd:3: Identifier "foo" not found in the current scope.`；调 `analyze_error` 带 `project_path=<临时项目>`，断言 `errors[0].snippet` 含 `>` 且含第 3 行内容；不带 `project_path` 时 `snippet` 为 undefined。
- [ ] **Step 2: 确认失败** — snippet 为 undefined。
- [ ] **Step 3: 实现** — 分支里取 `const projectPath = typeof args.project_path === 'string' && args.project_path.trim() ? args.project_path : undefined;`，传 `analyzeOutput(lines, projectPath ? { projectPath } : undefined)`。
- [ ] **Step 4: 跑测试通过**；`npm run check:ssot-params`（`project_path` 已在 `validation` 的 schema 里）。
- [ ] **Step 5: CHANGELOG 加一条，提交** — `feat(validation): analyze_error 可传 project_path 附出错行源码片段`

---

### Task 3: 错误结果带结构化下一步 `next_call`（B8 机制）

**Files:**
- Modify: `src/core/shared/errors.ts:23-61`
- Modify: `docs/error-codes.md`（`next_call` 的约定一段）
- Test: `test/core/` 下现有 errors 测试文件；没有则新建 `test/core/shared-next-call.test.ts`

**Interfaces:**
- Produces:
```ts
export interface NextCall { tool: string; arguments?: Record<string, unknown>; reason: string }
// opsError / opsErrorResult 的 opts 增 nextCall?: NextCall；传了才输出键 next_call
```
- 约定：只推荐只读或自诊断工具；只在下一步无歧义时给。

- [ ] **Step 1: 写失败测试** — `opsError('X', 'm', { nextCall: { tool: 'godot_list_instances', arguments: {}, reason: 'r' } }).next_call` 等于传入对象；不传时输出里没有 `next_call` 键；其余键不变。
- [ ] **Step 2: 确认失败** — 类型报错 / 断言失败。
- [ ] **Step 3: 实现** — 两个 opts 类型扩成同一个 `OpsErrorOptions` 接口，输出加 `...(opts?.nextCall ? { next_call: opts.nextCall } : {})`。
- [ ] **Step 4: 跑测试通过；lint。**
- [ ] **Step 5: CHANGELOG 加一条，提交** — `feat(core): 错误结果可带结构化下一步 next_call`

---

### Task 4: 多实例动态路由的完整报错，并接上 `route()`（五仓库第 10 条）

**Files:**
- Modify: `src/core/instance-router.ts`（删 `autoSelect`、`resolvePort`；加丢失记录、诊断与报文构造）
- Modify: `src/GodotServer.ts:509-568`（动态路由 sender 经 `router.route()`）
- Modify: `src/core/error-codes.ts`、`docs/error-codes.md`（新码）
- Test: `test/core/instance-router.test.ts`、`test/core/phase2-acceptance.test.ts`（删被删方法的用例）、新建 `test/core/instance-router-diagnosis.test.ts`

**Interfaces:**
- Produces:
```ts
export type SelectionDiagnosis = { state: 'none' } | { state: 'lost'; lost: InstanceInfo } | { state: 'selected' };
// InstanceRouter 新方法
getSelectionDiagnosis(): SelectionDiagnosis
export function buildNoSelectionResult(
  diagnosis: Exclude<SelectionDiagnosis, { state: 'selected' }>,
  instances: InstanceInfo[],
  opts: { selectVisible: boolean; toolArgs: Record<string, unknown> },
): ToolResult
```
- 报文：`opsError('INSTANCE_NOT_SELECTED', …)` 的 JSON，另带 `instances`（`id`、`projectName`、`projectPath`、`port`）与可选 `next_call`。
- 候选判定：`toolArgs.project_path` 等于某实例的 `projectPath` 且唯一 → 选它；否则实例恰 1 个 → 选它；否则不给 `next_call`，`suggestion` 里逐个列出。
- `godot_select_instance` 不可见时，`next_call` 改为 `manage_tools` 的 activate 调用（参数照 `src/tools/manage-tools.ts` 的 schema），`reason` 写明「`godot_select_instance` 不在当前工具清单里，先启用 `multi_instance` 组」。

- [ ] **Step 1: router 测试** — `route()` 未选时返回 `'No instance selected. Use godot_select_instance first.'` 且 `getSelectionDiagnosis().state === 'none'`；选中后 `updateInstances` 去掉它 → `route()` 返回 `'Selected instance no longer available. Use godot_list_instances to discover.'`、`state === 'lost'` 且 `lost.id` 正确；重新选中后 `state === 'selected'`。
- [ ] **Step 2: 报文测试**（`buildNoSelectionResult`，纯函数）—
  1. 未选、0 实例 → `instances` 为空、无 `next_call`、`retryable === true`。
  2. 未选、2 实例、`selectVisible=true`、`toolArgs.project_path` 命中其一 → `next_call === { tool: 'godot_select_instance', arguments: { instance_id: <命中 id> }, reason: … }`。
  3. 未选、2 实例、无命中 → 无 `next_call`，`suggestion` 含两个 `projectName`。
  4. 未选、1 实例、`selectVisible=false` → `next_call.tool === 'manage_tools'`，`arguments` 含 `multi_instance`。
  5. 丢失、同项目的新实例在册 → `next_call` 选它，`reason` 提到原实例已消失。
- [ ] **Step 3: 确认失败** — 方法/函数不存在。
- [ ] **Step 4: 实现 router 改动**；删两个死方法及 `instance-router.test.ts:180-250`、`phase2-acceptance.test.ts:120-180` 中调它们的用例。
- [ ] **Step 5: 接线** — `sendToInstance` 闭包改为现有 sender 的动态路由 POST（保留 `Dynamic route … error/unreachable` 文案，去掉对路由名的标识符正则——sender 已校验 `^[a-zA-Z0-9\-/]+$`）；sender 改为 `const outcome = await router.route(route, toolArgs); if (typeof outcome !== 'string') return outcome;`，否则取 `manager.getAllInstances()` 与 `dispatcher.getFilteredTools()` 构造报文。测试：选中实例的 mock `sendToInstance` 拒绝连接时，sender 返回的文本含 `unreachable`、不含 `No instance selected`。
- [ ] **Step 6: 登记错误码** `INSTANCE_NOT_SELECTED: { retryable: true, category: 'validation', meaning: '多实例：未选择实例，或所选实例已消失' }`。
- [ ] **Step 7: 跑测试** — `npx vitest run test/core/instance-router*.test.ts test/core/phase2-acceptance.test.ts test/core/phase3-acceptance.test.ts test/tools/instance-tools.test.ts test/tools/advanced-proxy.test.ts`
- [ ] **Step 8: CHANGELOG 加一条，提交** — `fix(core): 多实例动态路由报错带实例清单与下一步，route 接入生产路径`

---

### Task 5: `godot_get_context` 带 `anthropic/alwaysLoad`，门禁加「会话开始占用」（五仓库第 1 条 ＝ 12-17 综述 C）

**Files:**
- Modify: `src/tools/get-context.ts:50-52`
- Create: `src/core/tool-meta-gate.ts`
- Modify: `src/core/tool-registry.ts`（`SESSION_START_TOOLS`）、`src/GodotServer.ts:287-293`
- Modify: `scripts/check-token-budget.mjs`
- Test: `test/core/tool-meta-gate.test.ts`（新）、`test/core/profile-basic.test.ts`（一致性）、现有 token-budget 脚本测试文件

**Interfaces:**
- Produces:
```ts
// src/core/tool-meta-gate.ts
export const ANTHROPIC_META_MIN_PROTOCOL = '2025-06-18';
export function gateAnthropicToolMeta<T extends { name: string; _meta?: Record<string, unknown> }>(tools: T[], protocolVersion: string | undefined): T[];
export function resolveRequestProtocolVersion(
  server: { getNegotiatedProtocolVersion(): string | undefined },
  ctx: { mcpReq?: { envelope?: Record<string, unknown> } } | undefined,
): string | undefined;
// src/core/tool-registry.ts
export const SESSION_START_TOOLS: ReadonlySet<string>;
```
- `gateAnthropicToolMeta`：版本为 `undefined` 或小于 `2025-06-18` 时剥掉 `_meta` 里所有 `anthropic/` 键；剥空则删 `_meta`。`resolveRequestProtocolVersion` 先读 `ctx.mcpReq.envelope[PROTOCOL_VERSION_META_KEY]`，再回落 `getNegotiatedProtocolVersion()`。
- 门禁脚本新导出 `sessionStartBytes(caps, alwaysLoaded: Set<string>): number`：带 `alwaysLoad` 的工具 `totalBytes` 之和，加其余工具每个 `Buffer.byteLength(JSON.stringify({ name })) + 1`。每个 profile 打印一行 `会话开始占用`，阈值 `sessionStart: { warn, error }`（warn 取实测值向上取整到 KiB 再加 1 KiB，error 为 warn 的两倍，写进 `THRESHOLDS` 注释说明校准日期）。

- [ ] **Step 1: 写失败测试** —
  1. `gateAnthropicToolMeta([{name:'godot_get_context', _meta:{'anthropic/alwaysLoad':true}}, {name:'x', _meta:{'other:k':1}}], '2025-11-25')` 原样返回。
  2. 同输入 `'2025-03-26'` → 第一个无 `_meta`，第二个 `_meta` 仍为 `{'other:k':1}`；`undefined` 同 `'2025-03-26'`。
  3. `resolveRequestProtocolVersion`：信封有值用信封；信封没有用协商值；两者都没有返回 `undefined`。
  4. 一致性：`SESSION_START_TOOLS` 等于全部工具定义里 `_meta['anthropic/alwaysLoad'] === true` 的名字集合。
  5. `sessionStartBytes`：A（alwaysLoad，total 1000）、B（total 2000，名 `bbbb`）→ `1000 + byteLength('{"name":"bbbb"}') + 1`。
- [ ] **Step 2: 确认失败。**
- [ ] **Step 3: 实现** — 定义处加 `_meta: { 'anthropic/alwaysLoad': true }`（注释写明只加 Anthropic 这一个键的理由）；`tools/list` 处理函数改 `(request, ctx) => …`，返回前过 `gateAnthropicToolMeta(tools, resolveRequestProtocolVersion(this.server, ctx))`。
- [ ] **Step 4: 跑测试** — `npx vitest run test/core/tool-meta-gate.test.ts test/core/profile-basic.test.ts test/godot-server.test.ts test/scripts`；`npm run build && npm run check:budget` 打印出每个 profile 的 `会话开始占用`。
- [ ] **Step 5: `npm run build-matrix`**（工具定义变了，矩阵含描述体积；`diff-matrix` 不许漂移）。
- [ ] **Step 6: CHANGELOG 加一条，提交** — `feat(core): godot_get_context 带 anthropic/alwaysLoad，门禁统计会话开始占用`

---

### Task 6: SDK 升到最新并评估 Tasks、Events 扩展（B6）

**Files:**
- Modify: `package.json`、`package-lock.json`（只经 `npm install` 改）
- Modify: `docs/protocol-debt-2026-07-28.md`（追加评估一节）
- Modify: `CHANGELOG.md`

- [ ] **Step 1: 查最新版** — `npm view @modelcontextprotocol/core version`、`npm view @modelcontextprotocol/server version`，两者取同一个最新版本号。
- [ ] **Step 2: 升级** — `npm install @modelcontextprotocol/core@<v> @modelcontextprotocol/server@<v>`；`git diff --stat package.json package-lock.json` 只有这两个文件相关行变化。
- [ ] **Step 3: 构建+定向测试** — `npm run build`；`npx vitest run test/godot-server.test.ts test/core` 下与协议、tasks 相关的文件；`npm run check:protocol-versions`。
- [ ] **Step 4: 评估** — 读 `node_modules/@modelcontextprotocol/server/package.json` 的 `exports` 与包内 README，确认 Tasks（`io.modelcontextprotocol/tasks`）与 Events 两个扩展子路径在 `<v>` 的导入方式与最小接入面；对照本仓库现有 `tasks/*` 字符串通道处理（`src/GodotServer.ts:302` 起）与 `qa` 的 task-augmented 路径，给出「本轮不接入 / 接入成本与前置」的结论和依据。
- [ ] **Step 5: 写评估** — 追加到 `docs/protocol-debt-2026-07-28.md`：版本、变更点（ breaking changes 逐条对照本仓库用法）、Tasks/Events 结论。
- [ ] **Step 6: 全量测试两版**（见 Task 13 的命令）通过后，CHANGELOG 加 `build(deps)` 条目，提交 — `build(deps): MCP SDK core/server 升到 <v> 并记录 Tasks/Events 评估`

---

### Task 7: 待实测 A、B、D（需要起引擎）

**Files:**
- Create（仓库外，临时目录）: 驱动脚本 `C:\Users\wgt\AppData\Local\Temp\sb-20261219\run-tool.mjs`（经 stdio 起 `build/index.js`，用 SDK client 调工具，结果写 JSON）；各实验的临时 Godot 项目。
- Modify: `docs/THREAT_MODEL.md`（B 的结论，随 Task 9 提交）；`docs/flaky-watchlist.md` 或 CHANGELOG 只在确有缺陷时动。

- [ ] **Step 0: 引擎排期** — 起引擎前给在线的在忙会话递话（「谁先起跑谁先跑」），并跑预检脚本。
- [ ] **Step 1: D 模板编译** — 从 `src/tools/code-templates.ts` 取全部模板 id（修复 11、架构 4）与 3 套脚手架；每个用默认参数渲染成 `.gd`，在 4.6.3、4.7.2、4.8 上各跑 `godot --headless --check-only --script <file>`；不能独立编译的（注释点名的 T003、A002）记为跳过。产出红绿清单（id × 版本）。
- [ ] **Step 2: A 警告升成错误** — 临时项目 `project.godot` 把 `debug/gdscript/warnings/*` 全设为 2；装桥接脚本；调 `scene` 的 `query_scene_tree` 与 `inspect_node`。验收：三样照常返回，或列出被触发的警告与所在文件。
- [ ] **Step 3: B 固定标记** — 临时项目的 autoload 里打印一条带 `___MCP_RESULT___` 前缀的假结果；调 `inspect_node`。验收：返回真实结果（风险排除），或返回假结果（风险坐实）。
- [ ] **Step 4: 结论落档** — 三项的步骤、原始输出路径、结论写进 Obsidian 日志；A/B 若坐实，修复方案（`@warning_ignore_start` 清单 / spawn 脚本随机标记）列为下一批建议，不在本计划内动手（涉及 `addons/`、`src/scripts/*.gd`）。

---

### Task 8: 待实测 C：`alwaysLoad` 在新会话里的效果与成本（依赖 Task 5）

- [ ] **Step 1: 对照组** — 用主检出的 `build/index.js`（不带 alwaysLoad）起一个无界面新会话：`claude -p "<要求直接调 godot_get_context>" --mcp-config <指向该 build 的 json> --output-format json`，记录是否必须先检索工具。
- [ ] **Step 2: 实验组** — 同样命令换成本 worktree 的 `build/index.js`，记录：不检索能否调到、`tools/list` 里 `godot_get_context` 是否带 `_meta`。
- [ ] **Step 3: 成本** — 两组各取 `contextUsage`（或等价字段）相减，得会话开始占用的增量；与 `npm run check:budget` 打印的字节数并列记录。
- [ ] **Step 4: 结论**写进 Obsidian 日志与 CHANGELOG 的 Task 5 条目（补一句实测结果）。

---

### Task 9: 威胁模型订正与「已修复的问题」（五仓库第 14 条订正、第 18 条）

**Files:**
- Modify: `docs/THREAT_MODEL.md:84-88`（2.5 节）、`:160-187`（新增一节与变更日志）

- [ ] **Step 1: 核实行号** — `grep -n` 取 `generateMarker`（`src/gdscript-executor.ts`）、注入点（同文件 `C-01` 注释处）、`parseMcpMarkers`、`parseMcpScriptOutput`（`src/core/config-parser.ts`）的当前行号。
- [ ] **Step 2: 改 2.5 节** — 机制一行换成核实后的行号；`__MCP_<16hex>__` 改 `__MCP_<32hex>__`；补一句：`src/scripts/inspect_node.gd`、`query_scene_tree.gd` 两个经 spawn 运行的脚本用固定标记（原因见各自文件内的 NOTE），解析时后出现的标记行覆盖前面的。
- [ ] **Step 3: 已知限制** — 写入 Task 7 的 B 结论。
- [ ] **Step 4: 新增「已修复的问题」一节** — 表：修复版本 / 日期 / 原来错在哪 / 怎么修的 / 谁发现的。条目只收 CHANGELOG 与 `git log` 能对上的安全修复（候选：路径白名单 realpath 归一、确认令牌消费修复、沙箱网络回连模式、editor/bridge 握手与明文降级属主核验、只读 git 调用加固、web-gui 403 审计留痕），每条附 commit SHA。后续章节顺延编号，变更日志加一行。
- [ ] **Step 5: 提交** — `docs(threat-model): 订正 2.5 节并新增已修复问题年表`

---

### Task 10: 规则模板两条与定版（五仓库第 19 条文档部分）

**前置：落点与措辞先经用户确认（会触发版本 bump）。**

**Files:**
- Modify: `src/tools/rule-templates.ts`（与 `docs/rules/godot-mcp-workflow-verify.md` 逐字同步）
- Modify: `package.json`（版本）、CHANGELOG 新版本段、README 版本表行，及 `npm run version-sync` 覆盖的文件

- [ ] **Step 1: 写入两条** — ①错误披露：汇报时把每一种可能的失败各写一行（哪项检查、哪个文件），不合并成「已验证」。②返回值写观测到的：写读回到的值，不写请求的值。
- [ ] **Step 2: 同步与门禁** — `npm run build && STRICT=1 npm run check:rules-sync`；bump 做法 CHANGELOG 最近一次定版条目；`npm run version-sync`；重生成工具文档。
- [ ] **Step 3: 提交** — `chore(release): 规则模板补错误披露与观测值两条并定版 <版本>`

---

### Task 11: 待实测 E：报错解释对照

- [ ] **Step 1: 取样** — 从测试夹具与本轮实测输出里取 ≥8 条真实 Godot 报错文本（解析错、空引用、类型错、缺节点、缺资源各至少 1 条）。
- [ ] **Step 2: enhanced 侧** — 每条跑 `analyze_error`，记录分类与建议。
- [ ] **Step 3: unslop 侧** — 运行下载来的第三方脚本，**先向用户明确征得同意**；不同意则只交 enhanced 侧结果并注明。
- [ ] **Step 4: 对照表**写进 Obsidian 日志；若 unslop 的建议明显更有用，把差距写进 CHANGELOG 的 Task 2 条目或下一批建议。

---

### Task 12: GitHub 仓库简介（12-17 综述 F）

- [ ] **Step 1: 取现值与数据源** — `gh repo view wgt19861219/godot-mcp-enhanced --json description`；工具数与 action 数用 `docs/capability-matrix.json` 实测（`npm run build-matrix` 之后）；支持范围与版本取 `package.json`、README 兼容矩阵。
- [ ] **Step 2: 写新简介** — 以 `server.json` 的 `description` 为底，只改数字与范围；不超过 GitHub 简介长度上限。
- [ ] **Step 3: 改并回读** — `gh repo edit wgt19861219/godot-mcp-enhanced --description "<新简介>"`，再 `gh repo view` 回读一致。

---

### Task 13: 全量验证、独立审查、落档

- [ ] **Step 1: 预检 + 两版全量** — 预检脚本；`GODOT_PATH=…4.7.2…console.exe npm test -- --maxWorkers=2`；换 4.8 再跑一遍。各 0 失败。
- [ ] **Step 2: CI 等价检查** — `C:\Users\wgt\AppData\Local\Temp\comp-20261218\ci-checks.sh`（20 项，两项带 `STRICT=1`）全过。
- [ ] **Step 3: 独立审查** — 派 `code-reviewer` 子代理，产出 `docs/reviews/2026-12-19-small-borrowings-batch.md`（判定＋逐维度 file:line 证据＋仓库级约束独立核查）；逐条核实并处置，补提交。
- [ ] **Step 4: 落档** — Obsidian 开发日志（`D:\workspace\Obsidian\GitHub项目\2026-12-19 小件批次落地与待实测 A–E.md`）；记忆（feature-decision-log 式一条＋教训）；`MEMORY.md` 索引行。
- [ ] **Step 5: 汇报** — 每条改动的验证命令与输出、待实测结论、独立审查判定、等用户决定的事项（合并、推送、是否发版、A/B 若坐实的修复）。
