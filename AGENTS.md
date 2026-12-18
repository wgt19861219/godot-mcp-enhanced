# godot-mcp-enhanced AGENTS.md

> **适用范围**:本目录及子目录。
> **文件定位**:`godot-mcp-enhanced` 仓库自身的**单一项目配置**(开发本 MCP server 时遵循的规则)。
> **与 CLAUDE.md 的关系**:本文件独立存在;`CLAUDE.md` 面向 Claude Code 客户端(自动加载的精简版:红线摘要 + 验证 + 本文件的节级索引,全文以本文件为准)。ZCode / Codex / Cursor / Cline 等遵循 AGENTS.md 标准的客户端读本文件。
> **注意区分**:本文件**不是** `setup_project_rules` 工具分发给目标 Godot 项目的 AGENTS.md(那是运行时产物,由 `src/tools/agentsmd-builder.ts` 生成);本文件是开发本仓库时用的规则。

---

## ⚠️ 工具兼容性差异(必读)

不同 agent 工具对 AGENTS.md 的加载行为差异极大(2026-07-22 经 ZCode 官方文档核实):

| 特性 | Claude Code | Cursor / Windsurf | ZCode |
|------|------------|------------------|-------|
| 读 workspace 根 AGENTS.md | ❌ 不自动加载(2026-12-16 于 2.1.346 实测;需手动 Read,Claude Code 自动加载的是 `CLAUDE.md`) | ✅ | ✅ |
| 读用户全局 `~/.zcode/AGENTS.md` 或 `~/.claude/CLAUDE.md` | ✅ | ✅ | ✅ |
| **展开 `@import` / `@include`** | —(见注) | ✅ | ❌ **不支持** |
| **递归扫描子目录 AGENTS.md** | —(见注) | 部分 | ❌ **不支持** |
| 多层级 AGENTS.md 合并 | —(见注) | 部分 | ❌ 只读根 + 用户全局 |

> 注:Claude Code 列后三行标「—」:2.1.346 实测它不自动加载 `AGENTS.md`(见首行),这三项针对 `AGENTS.md` 未再实测,按不适用处理;它的自动加载面是 `CLAUDE.md`。

**关键影响**:本文件按"单文件、自包含"设计,所有规则在文件内,不依赖 `@import`。不要写 `@XXX.md` import 语句——在 ZCode 下是死链。

---

## Non-Negotiables(不可妥协红线)

**触发即停**:

### 密钥

- 禁止打印/粘贴 secret(token、API key、cookie、密码)到聊天、commit、日志。
- CI env 变量**只照搬名字不照搬真值**;缺 secret 时停下问用户,不编造占位符。
- 只认 `.env.example`,真凭证永不入库。
- **密钥不入 config**:工具配置文件里**不要 inline 写 API Key**;改用环境变量或独立 secrets 文件(如 `secrets.env` + `.gitignore`),启动时加载。

### 危险命令

执行以下命令前**必须先向用户确认**:

- `rm -rf /`、`rm -rf ~`、`rm -rf /*`、`rm -rf C:/*`(递归删根/家目录)
- `git push --force *`、`git push -f *`(强推覆盖远端)
- `mkfs*`(格式化)、`*dd*of=/dev/*`(块设备覆写)
- `chmod -R 777 /`、`chmod -R 777 /etc*`、`chmod -R 777 /usr*`(系统目录权限放开)

非上述清单的危险操作(删库、删 `node_modules` 之外的大目录、跨盘移动)同样先确认。

### 禁止编辑的文件类别

agent 不得直接编辑(需改时改源文件并说明同步方式):

- **生成目录**:`node_modules/`、`build/`、`dist/`、`.godot/`、`.import/`、`__pycache__/`、`coverage/`、`.ruff_cache/`
- **锁文件**(只让对应包管理器改):`package-lock.json`
- **VCS 元数据**:`.git/`(尤其 `hooks/`、`config`)
- **IDE/工具配置**(除非用户明确要改):`.vscode/`、`.idea/`、`.cursor/`、`.zcode/`。规则副本(`.claude/rules/godot-mcp-core.md` 与 `docs/rules/godot-mcp-*.md`)进 git 且是**独立副本**(非生成产物),改它们时必须同步改 `src/tools/rule-templates.ts`(见「独立副本同步约束」)
- **capability-matrix 生成产物**:`docs/capability-matrix.json`、`docs/capability-matrix.md` 由 `npm run build-matrix` 生成,不手改;改源在 `src/capability/`
- **scoring 构建产物**:`build/scoring/` 由 `src/scoring/` 编译产出,不手改
- 任何带 `DO NOT EDIT` banner 的文件(通常是 codegen / 同步产物)

### 完成前必说验证方式

声明任务"完成"前,**必须明确说出验证方式**(跑了什么命令 / 看了什么输出 / 截图编号)。只说"已完成"不说"怎么验证的",视为未完成。

### 不确定就停

满足任一条件,**停下问用户**而不是继续猜:

- 改动会影响多个子系统(如同时改 `src/tools/` 和 `src/core/` 和 `addons/`)
- 要删除/覆盖非自己创建的文件
- 命令涉及网络下载 / 外部 API / 大额付费操作
- 路径不在当前仓库根(`git rev-parse --show-toplevel`)之内
- 同一问题连续尝试 2 次失败(贴已试方法 + 报错,问用户)

---

## 语言

- **必须始终用简体中文**回复与写文档(含代码注释、错误与日志说明);代码、命令、标识符保持原样。
- commit message 的 type 前缀必须英文(`feat`/`fix`/`docs`...),subject 可中文。

---

## 行为准则(Karpathy 编程四原则 + 验证优先)

1. **先想后写** — 不确定就问,不瞎猜;发现更简单的方案主动说出来。
2. **简约至上** — 不写没被要求的功能,不为单次使用建抽象层;能 50 行解决别写 200 行。
3. **精确编辑** — 只动被要求的部分,匹配已有风格;不相关问题提一嘴别动手。
4. **目标驱动** — 给验收标准而非步骤:写测试→让它通过;复杂任务列分步计划带验证点。
5. **验证优先** — 写进文档的具体数字/commit SHA/行号,落盘前必须用代码命令(`grep`/`node`/`git show`)亲自验证;不验证就只写方法论 + 核查命令,不写具体数字。

---

## 错误处理 / 失败时行为

- 同一问题**连续尝试 2 次失败后停下汇报**:贴出已尝试的方法 + 报错输出,问用户而不是继续试第三种。
- 不要悄悄吞错:命令报错时,把 stderr 完整贴出来,不要只说"失败了"。
- 命令涉及网络下载 / 外部 API / 大额付费操作时,**先确认再执行**。

---

## Commit 规范

### 格式:Conventional Commits

```
<type>(<scope 可选>): <subject>

<body 可选>

<footer 可选>
```

### type 取值

`feat` / `fix` / `docs` / `refactor` / `perf` / `test` / `chore` / `style` / `ci` / `build`

### 规则

- subject 用**祈使句**("add X" 不写 "added X"),不加句号。
- Subject 长度 ≤ 72 字符(英文)或 ≤ 40 汉字。
- type 前缀必须英文,subject 可中文。
- 提交前必跑验证命令(`npm run lint` + `npm test` + `npm run build`),全绿才提交。
- **不替用户提交**除非:(a) 用户明确说"提交吧";或 (b) 项目已有明确约定且非破坏性。
- 默认分支 `master` 上不开新 commit,先开分支。
- PR 标题与 commit subject 同格式;描述里给出**改了什么** / **为什么** / **怎么验证**(贴命令或截图)。

### Git 卫生(不做这些)

- **不 `--no-verify` 跳过 hook**——除非用户明确要跳且知道后果。
- **不 `amend` / `rebase` 已 push 的 commit**——等于改写远端历史。
- **不 force push 到共享分支**(`master`/`develop`/`release/*`)。
- **不在 commit message 里暴露敏感信息**——token、内部 URL 绝不进 commit。
- **不提交大文件**——二进制资源走 Git LFS 或外部存储。

---

## 项目概述

- **定位**:开源 MCP server(TypeScript npm 包,MIT),给 AI 客户端(Claude Code、Cursor、CodeBuddy 等)提供操作 Godot 的工具层。
- **技术栈**:TypeScript(ES2022 / strict / Node16 模块)+ GDScript(Godot 4.5–4.7)+ MCP SDK v2;Vitest + `fast-check`(属性测试);ESLint;`tsc` 构建。依赖版本与项目版本号以 `package.json` 为准(版本由 `npm run version-sync` 管理,任何文档都不写死)。
- **`src/`** 按子系统分目录(入口 `index.ts`):`tools/`、`core/`、`scripts/`、`tscn/`、`capability/`、`scoring/`、`cli/`、`daemon/`、`web-gui/`、`dashboard/`、`skills/`、`game-templates/`、`telemetry/`(opt-in,默认关)。
- **dashboard ≠ web-gui**:`src/dashboard/` 是**独立只读 CLI 进程**(读日志渲染 TUI;无 HTTP、无写入、无 editor 连接,**不得有影响 server 行为的设置项**);`src/web-gui/` 是 **server 进程内嵌**的 HTTP+SSE 监控面 + **设置面板**(GUI 设置优先于客户端注入的 env;`GODOT_MCP_UNRESTRICTED` 仍 env-only,不进 GUI)。
- **`src/cli/`**:客户端适配器 + `setup` / `configure` / `skills` / `doctor` 等子命令。竞品研究易误判"enhanced 无客户端配置能力",实际都在这里。
- **规则副本**:与 `src/tools/rule-templates.ts` 须手动同步的**独立副本**(见「独立副本同步约束」)——`core` 在 `.claude/rules/`(Claude Code 自动加载),其余 8 份在 `docs/rules/`(按需读)。

---

## 开发命令

> 命令清单以 `package.json` 的 `scripts` 为准(安装、构建、lint、测试与覆盖率、build-matrix、各类 check),此处不复述;下面只列 `package.json` 里没有的前提。

### Godot 相关(需 `GODOT_PATH` 环境变量)

```bash
# 设置 Godot 可执行文件路径(示例)
export GODOT_PATH="D:/godot/Godot_v4.7.1-stable_win64.exe"

# 可选:允许操作的项目路径白名单(分号分隔)
export ALLOWED_PROJECT_PATHS="D:/GitHub/godot-mcp-series/godot-mcp-enhanced"
```

---

## 完成前强制检查(MANDATORY)

改动代码后,**报告完成 / 提交 / 开 PR 前**必须依次跑:

1. `npm run lint` — ESLint 风格检查(`src/ + test/ + scripts/`;存量 warnings 以 `--max-warnings 533` 锁定防恶化,src/ 维持全 error 零容忍)
2. `npm run build` — TypeScript 编译(strict 模式,零错误才过)
3. `npm test` — Vitest 全绿

任一失败:修复后重跑,直到全绿。**不允许跳过**。typing 一直失败时停下问用户。

### 发版前额外门禁

**默认不发版**(2026-08-19 用户定规):小版本迭代(feature/fix 批)合并即可,不随批走版本链——版本号不 bump、README 版本表不加行、matrix 按 package.json 当前版本生成;变更记录进 CHANGELOG `[Unreleased]` 段(Keep a Changelog 标准做法)。仅当用户明确说「发版/打 tag/发 release」时,才 bump 版本 + 跑下面第 4 项门禁 + `version-sync` + CHANGELOG 段定版 + README 版本行。

**例外:规则模板门禁触发的 bump ≠ 发版**(2026-08-20 用户裁决 N-C):批次改了模板源 `src/tools/rule-templates.ts` 或 `src/tools/claudemd-builder.ts` 时,`check-rules-version-bump.mjs` 硬门禁强制 bump(脚本只监视这两个文件;规则副本(`.claude/rules/`、`docs/rules/`)经 `check:rules-sync` 须与模板源逐字同步,改副本同样落到这条门禁上)——此时**照常走** bump + `npm run build` + `version-sync` + CHANGELOG 定版段 + README 版本行(即 0.32.7/0.32.8 先例),**但 npm publish / tag / GitHub Release 仍属发布动作,待用户明确指令**。原则:「默认不发版」管的是发布节奏;硬门禁管的是分发内容的版本演进(模板内嵌 `{{MCP_VERSION}}`,不 bump 则目标项目 reconcile 感知不到规则更新)——两者解耦,不视为冲突。

发版(打 tag / 发 release)前,在上述三项基础上额外跑:

4. **`verify_delivery`**(MCP 工具,非 npm script)— 端到端交付门禁:场景树完整性 + 脚本健康 + 性能 + 自定义断言。这是发版的硬性门禁,不通过不发版。

### 改动工具清单后

5. `npm run build-matrix` — 工具清单变更后重建 `docs/capability-matrix.{json,md}`(漏跑由 CI 的 `diff-matrix` 与生成文档门禁拦截)

### 改动 GDScript 后

6. 编辑 `.gd` 文件后，验证语法有两个层次，按改动范围选用：
   - **`validate_scripts`**（MCP 工具）：headless 进程里对每个脚本做 Godot `load()` 编译（单次最多 50 个脚本），能报真实 Parse Error（含块缩进，实测 else 块体缺缩进）。它**不等于项目级完整编译**：autoload / 全局 class_name 在 headless 校验器里不可解析，引用它们的报错按项目符号集过滤——全新或从未导入的项目没有类缓存，引用 `class_name` 的脚本会如实报错，先 `godot --headless --import` 或打开编辑器一次再校验；校验器没跑完时返回 `incomplete: true` 与 `validator_failures`，不要当成通过。适合单文件小改动的快速反馈。
   - **`npm run check:gdscript`**：**项目级完整编译**（fixture 项目 `test/fixtures/gdscript-check` 启用 plugin 跑 `godot --headless --import`）——整项目一起编译并建好全局类缓存，没有上面那些 headless 盲区。**改 `addons/**/*.gd` 后必须跑这个**（不只是 validate_scripts）。需 `GODOT_PATH` 环境变量。

   > ⚠️ 教训订正（2026-11-26 查明根因）:0.41.2 之前 `validate_scripts` 只读 stdout,对真实 Parse Error 恒报 0 errors,「逐文件解析、不等于项目级完整编译」并不是当时漏网的原因;缺陷已修复,「改 addon 后必跑 `check:gdscript`」不变(原记录见 memory `Godot MCP verification blind spot`)。

### 独立副本同步约束（改动规则副本后，⚠️ 高频踩坑）

7. 规则副本文件与 `src/tools/rule-templates.ts` 是**两份独立副本**(非生成关系),改任一份必须同步另一份;CI 以 `STRICT=1 npm run check:rules-sync`(`scripts/check-rules-content-sync.mjs`)双向逐字对账,本地预验需先 `npm run build`。
   - 改了 `rule-templates.ts` 或 `claudemd-builder.ts` 还须 bump 版本(`check-rules-version-bump.mjs` 拦截)+ `npm run build`;bump 做法见上方「发版前额外门禁」的例外条款与 CHANGELOG 最近一次定版条目(不改动 `package-lock.json`)。
   - 来由:2026-07-27 get_node_layout PR(final review 漏抓 drift,第三方审查才发现)。

### plan 落地后必出第三方审查文档

8. 每条 spec → plan → 实现 → 验证链路完成后，**必须**产出独立审查文档放 `docs/reviews/YYYY-MM-DD-<feature>.md`（目录不存在则建）。
   - **审查者**：派 `code-reviewer` 子 agent 独立审查（隔离视角，不预设 plan 作者声明为真，所有声明 grep/read 实测）。
   - **审查范围**：设计正确性 / TS-GD 一致性 / 测试质量 / 部署同步 / **仓库级约束（AGENTS.md）独立核查**（不能只对照 spec §改动面清单打勾）/ 验证完整性。
   - **⚠️ spec §改动面清单本身要核查完整性**：spec 作者可能漏列仓库级约束涉及的文件（如 `rule-templates.ts`、`build/`、`capability-matrix`）。审查者必须独立 grep 仓库级约束（AGENTS.md「独立副本同步约束」「分发产物与独立副本边界」段）涉及的文件，不能只核对 spec 列出的改动清单。源于 2026-07-27 get_node_layout PR 教训：spec §4 漏列 `rule-templates.ts`，final review 只对照 spec 打勾，漏抓 B-1 BLOCKING drift（详见 memory `final-review-must-check-repo-constraints-not-just-spec`）。
   - **格式**：总体判定（SHIPPED / SHIPPED WITH NITS / BLOCKING ISSUES）+ 逐维度结论（带 file:line 证据）+ Blocking Issues + Nits + 值得进 memory 的工程教训。
   - 历史模式参考：`docs/review-2026-07-06-*.md`、`docs/review-2026-07-20-editor-routing-followup.md`、`docs/reviews/2026-07-27-get-node-layout.md`。
   - 此规则源于 2026-07-27 用户反馈：7 月起多条 spec/plan 落地后断了审查文档产出（6 月还有，7 月回退）。

---

## 代码风格

- **TypeScript**:
  - 细则(`strict` + `noUncheckedIndexedAccess`、禁 `any`、未使用变量、`prefer-const`、ESM import 带 `.js` 扩展名)由 `tsconfig.json` 与 `eslint.config.js` 强制,以配置为准。
- **GDScript**:遵循 Godot 官方风格指南。
- **缩进**:TypeScript 2 空格(项目惯例);GDScript 按官方 Tab。
- **文件命名**:`kebab-case.ts`(如 `game-bridge.ts`、`error-analyzer.ts`);工具目录同名(如 `src/tools/animation/`)。
- **工具描述**:MCP 工具的 `description` 字段用**简体中文**(服务中文 Godot 开发者社区)。

---

## 架构约束

### 三层架构(headless + editor + bridge 域,层=目标进程域×通道矩阵)

server 按目标进程域分工三层,自动检测互不冲突。**"层"的语义是目标进程域,一个域可含多条通道**(2026-09-12 架构检查 D2 定规:P9 的 dap 引入第 4 条通道后,原"层=连接方式"表述已不覆盖):

| 域 | 通道 | 适用场景 | 核心入口 |
|---|---|---|---|
| **Headless**(独立 Godot 进程) | CLI 子进程 | 文件读写、批量创建、一次性验证(默认) | `src/gdscript-executor.ts` |
| **Editor**(运行中的编辑器) | ① WebSocket 9090(经 editor 插件) | 实时操作当前场景、Undo、场景树同步 | `src/core/EditorConnection.ts` |
| | ② DAP TCP 6006(TS 直连官方调试协议,**不经 method-map**) | 断点/单步/栈帧/REPL 调试 | `src/tools/dap.ts` |
| **Game Bridge**(运行中的游戏) | TCP(bridge autoload) | E2E 测试、运行时调试、输入模拟、状态验证 | `src/tools/game-bridge.ts` + `addons/` |

新增工具时必须明确属于哪个域、哪条通道。**仅 editor 域的 WebSocket 通道工具需在 `src/core/editor-method-map.ts` 登记**;DAP 通道与 editor-method-map 无关(dap 工具不经该表)。未来新增第 5 条通道时,先在此表登记通道再实现工具。

### 安全体系(核心护城河,改动需谨慎)

本项目以「免费 + 开源 + 系统化安全防护」为差异化定位,**安全相关改动必须同步更新测试 + 文档**:

- **路径白名单**:`ALLOWED_PROJECT_PATHS` deny-by-default,防 junction / 符号链接绕过(`src/core/` 路径解析逻辑)
- **GDScript 注入防御**:危险 API 模式扫描 + 字符串拼接绕过检测
- **危险操作确认令牌**:删节点等操作需显式确认(MCP `elicitInput` out-of-band gate,堵 AI 自读自确认)
- **输出标记防伪造**:每次执行随机标记,防 GDScript 伪造 MCP 输出

诚实边界:以上是**防误操作层**,不是不可绕过的安全边界。GDScript 拥有完整系统访问权限,沙箱可被间接方式绕过。需真正隔离用容器/VM + `GODOT_MCP_ALLOW_UNSAFE=false`。

### src 目录分组规则

| 子系统形态 | 放置规则 |
|-----------|---------|
| 一个工具由 **≥2 个源文件**实现 | 建同名目录(如 `src/tscn/`、`src/tools/scene/`、`src/tools/ui/`、`src/tools/animation/`) |
| **单文件**实现 | 平铺在父目录(如 `src/tools/script.ts`) |

判定依据是"文件数 / 职责可分性",**不是行数**。大文件(如 `script.ts` ~1000 行)只要单文件单职责就不拆。新增工具时:先单文件起步,需要拆分时再升级为目录。

### 分层约束与全局状态规则(2026-08-21 架构审查定规)

- **core 不依赖 tools**(eslint `no-restricted-imports` 机械门禁,`src/core/**` 下禁止 import `../tools/`):组合根在 `src/module-loader.ts`(应用层,44 个工具模块 import 的唯一集中点;计数以 `npm run check:modules-sync` 为准)。
- **CLI 子命令禁止散布 `import '../tools/...'`**:需要起游戏/bridge 的命令复用 `src/cli/bridge-session.ts` 会话链(装 bridge → run_project → teardown);底层 bridge 客户端(`sendToBridge`/`setBridgeProjectDir`)在 `src/core/bridge-client.ts`,CLI 直接 import core 版。CLI 与 server 同源的领域壳(如 `cli/qa.ts` 之于 `tools/qa/`)属合法例外,新增时须在文件头声明。
- **禁止新增模块级 setter 注入点**(`export function setXxx(...)` 写模块级单例,现存量 26 个:process-state/logger/progress/game-bridge 回调等):此类注入靠纪律维持,`GodotServer.close()` 需逐一手动清理,历史多次因清理遗漏致测试隔离泄漏/热重启残留(见 `GodotServer.ts` close() 注释的修复记录)。新代码的依赖一律走构造器注入(参照 `ToolDispatcher`/`EditorConnectionManager` 模式);给存量模块补功能时优先扩展既有 setter 语义而不是新增 setter。存量 26 个的清算是长期重构项,不做一次性大改。

### 分发产物与独立副本边界(改源不改产物)

生成产物(改源不改产物):`docs/capability-matrix.{json,md}` 改 `src/capability/` 后跑 `npm run build-matrix`(漏跑由 CI 重生成后比对拦截);`build/` 改 `src/` 后跑 `npm run build`。

以下文件是**分发模板源**,由 `setup_project_rules` 工具运行时写入**目标 Godot 项目**(不在本仓库产出文件,是运行时分发):

| 分发模板源 | 写入目标项目 | 生成入口 |
|-----------|-------------|---------|
| `src/tools/rule-templates.ts`(`DETAILED_RULE_TEMPLATES`)+ `src/tools/claudemd-builder.ts`(`GODOT_MCP_RULES`) | 目标项目 `.claude/rules/godot-mcp-*.md` + `godot-mcp.md` | `setup_project_rules` 工具 |
| `src/tools/agentsmd-builder.ts` | 目标项目 `AGENTS.md` | `setup_project_rules` 工具(`agents_md=true`,默认开) |

### 生成代码边界

- `src/scripts/*.gd` 是**打包进 build 的运行时脚本**,改后必须 `npm run build` 同步到 `build/scripts/`。
- `addons/` 是**分发给目标 Godot 项目**的 editor 插件,改动需考虑向后兼容(目标项目 Godot 版本可能不同)。

---

## 测试策略

- **真相源**:`vitest.config.ts`——框架、测试位置、覆盖率阈值与排除、超时均以它为准,本处不复述。
- **分类**:单元 `test/*.test.ts`;回归 `test/regression/`;集成 `test/integration/`;E2E 冒烟 `test/e2e-full-tool-verification.test.ts`(对应 npm script 见 `package.json`)。
- **TDD 鼓励**:新功能优先写失败测试 → 实现 → 验证通过。

---

## MCP 工具验证规则(项目特有)

本项目自身就是一个 MCP server,开发时频繁用 MCP 工具验证 Godot 侧行为:

- 编辑 `.gd` 文件后，验证语法：`validate_scripts`（逐脚本 `load()` 编译，能报 Parse Error；全新项目先导入一次，`incomplete: true` 不算通过）+ **`npm run check:gdscript`**（项目级完整编译，改 `addons/**/*.gd` 后必须跑；详见「完成前强制检查」§6）。
- 使用 `edit_script` 时优先选择 `search_and_replace` 模式(CRLF 安全、行号偏移鲁棒)。
- 发版前必须运行 `verify_delivery`,确保场景树完整性 + 脚本健康 + 性能正常 + 自定义断言通过。
- **AI 开发闭环**:`read_scene` / `read_script` → 理解结构 → `write_script` / `edit_script` → `run_and_verify`(错误分析)→ `validate_scripts` + `check:gdscript` → `verify_delivery`(交付门禁)。`dev_loop` 工具可执行→验证→截图一体化,支持 acceptance 验收标准。
- 详细的 godot-mcp 子系统使用规则见规则副本(按需 Read;`core` 在 `.claude/rules/`,其余在 `docs/rules/`):模式选择与运行时工具看 `core`,引擎陷阱 / 导航 / 材质看 `engine-quirks`,editor / bridge / ui / recording 各有同名规则;ZCode 等客户端用 `setup_project_rules` 生成的内联版 AGENTS.md。

---

## 完成前必登 memory（跨会话上下文不丢）

声明任务"完成"前，**必须**把以下信息登进 memory（MCP `mcp__memory__create_entities`）：

- **feature-decision-log**：feature 名 / commit 清单 / 关键设计决策（含被拒方案及理由）/ 实现位置（file:line）/ deferred 项（诚实标注）/ 遗留 issue 指针。
- **engineering-lesson / methodology-lesson / testing-lesson**：本次过程中发现的、值得跨会话保留的工程教训（每条一句话，含可复现的 file:line 或场景）。

不登 memory 视为未完成 —— 跨会话上下文会丢，下个 agent 拿不到决策依据。此规则源于 2026-07-27 用户反馈：7 月多条链路（self-update / batchf / client-adapters / ci-matrix / get-node-layout）memory 零登记，跨会话上下文全丢。
