# 第三轮独立审查：`feat/rollback-report-and-godot-4-8` 的处置两笔（`f91fe1ef` + `f10785d3`）

- 审查对象：分支 `feat/rollback-report-and-godot-4-8` 上 `9607c0a5..HEAD` 的两笔提交
  - `f91fe1ef` fix(cli): doctor 的 Godot 版本兼容判定同步到 4.5–4.8
  - `f10785d3` docs(reviews): 归档第二轮独立审查并对齐支持范围的声明残留
- 代码位置：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8`
- 审查日期：2026-12-18
- 审查方式：静态 diff/源码审查 + 全仓支持范围文案/枚举反查 + 定向纯单元测试（不启动 Godot）+ 实现方留下的三份全量日志逐项核对。**未跑全量 vitest，未启动 Godot，未联网，未修改任何被跟踪文件。**
- 与前两轮的关系：这两笔是对第二轮独立审查（`docs/reviews/2026-12-18-rollback-report-and-godot-4-8-r2.md`，判定 IMPORTANT ISSUES：IMP-1 + NIT-1～NIT-3）的处置。本轮**不把 r2 文档（含文末「审查后处置」补记）的声明当作事实**，逐条重新取证；实现方留下的仓外日志（`C:\Users\wgt\AppData\Local\Temp\comp-20261218\`）本轮实际打开核对。

---

## 总体判定

**SHIPPED WITH NITS**（无 IMPORTANT、无 BLOCKING；1 项 NIT + 2 条观察项）

两笔提交的核心内容全部实证成立：`f91fe1ef` 的 doctor 判定边界正确（4.5–4.8 判支持、高于 4.8 警告、低于 4.5 或主版本非 4 判不支持），文案/注释/测试三处同步，`test/cli/doctor.test.ts` 47 条实测全过且无旧上限断言残留；`f10785d3` 的「已对齐 9 处」逐处核对属实，「有意不动」的每一类理由经代码核实均成立。唯一的 NIT 是 r2 文档处置补记里的全量用例数写 8433，实现方自己的日志实为 8432（两遍各 8432 passed）。

---

## A. doctor 判定逻辑（`f91fe1ef`）

**结论：边界正确，文案、注释与判定一致；`src/` 全域反查无第二处写死支持范围或旧文案。**

文件：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\src\cli\doctor.ts:273-297`

- `:292` 条件 `major === 4 && minor >= 5 && minor <= 8` → `:293` 输出 `Godot version ... (supported 4.5–4.8)`：4.5–4.8（含 4.8.0 与 4.8.x）判支持 ✓
- `:294` `major === 4 && minor > 8` → `:295` warn `Godot version ${ver} > 4.8 — 未验证兼容,遇异常可回退 4.8.x`：高于 4.8 仍是警告（非错误），回退建议已从 4.7.x 改为 4.8.x ✓
- `:296-297` 其余（major ≠ 4 或 minor < 5）→ `unsupported (requires 4.5–4.8)` + `hasError = true`：判不支持 ✓
- 三句文案与 `:275-278` 注释同步（`:275` 注释改为「本项目支持 4.5–4.8」，`:277-278` 补 IMP-1 来由）✓
- 版本正则 `/^(\d+)\.(\d+)/`（`:288`）对 `4.8.stable.official.6b1d9928d` 解析出 major=4/minor=8，落入支持分支，与新增测试一致 ✓
- `src/` 反查：`未验证兼容|requires 4.5|supported 4.5|minor <= 7|minor > 7` 只命中 `doctor.ts:278`（注释）、`:293`、`:295`、`:297`，无其他写死点 ✓
- 全仓 `4.5–4.7|4.5-4.7` 反查（见 C 节）：`src/` 内仅剩 `cpp.ts`（有意不动，理由成立）与三处 GDScript/测试注释（兼容性事实陈述），无被漏改的判定逻辑 ✓

## B. 测试（`test/cli/doctor.test.ts`）

**结论：改过的三条断言与新增的一条都钉住行为；无旧上限断言漏改；否定断言当前有效。实测 47/47 通过。**

文件：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\test\cli\doctor.test.ts`

- `:158` `reports supported version 4.5–4.8 as ✓` + `:166` 断言 `supported 4.5–4.8` ✓
- `:172-181` 新增 `reports Godot 4.8 as ✓ without the unverified warning`：mock `4.8.stable.official.6b1d9928d`（注释写明取自 4.8-stable 实际 `--version` 输出），断言 `:180` 含 `✓ ... (supported 4.5–4.8)`、`:181` `not.toContain('未验证兼容')` ✓
- `:193` `unsupported (requires 4.5–4.8)`（3.5 用例）✓
- `:197-205` warn 用例改用 `4.9.1.stable`，断言 `! Godot version 4.9.1.stable > 4.8` ✓
- 旧上限残留反查：文件内 `4.7` 仅剩 `:10`（顶层 mock 默认 `4.7.2.stable`，属支持的版本，正确）与 `:170-171` 注释里的历史描述，无断言残留 ✓
- 否定断言评估：`not.toContain('未验证兼容')` 作用于整个 doctor 输出。当前 `doctor.ts` 里该文案只出现在版本判定的 warn 分支（`:295`），若判定回退到旧行为（4.8 落入 warn），输出会含该词、断言失败——所以它钉住了行为，不是恒真。弱点（见观察项 O-2）：若将来 doctor 其他检查也使用该词，断言会误报，宜配合 `:180` 的正面断言一起看（两者都在，实际风险很小）。
- 实测：`npx vitest run test/cli/doctor.test.ts --maxWorkers=1` → **1 file / 47 tests passed**（1.70s，无警告）。实现方「先红后绿：只改测试时 47 条里 4 条失败」的过程性声明本轮未复演（需要回退代码，违反只读约束），以提交说明为准。

## C. 声明残留与「审查后处置」逐条核实

**结论：「已对齐 9 处」属实；「有意不动」的每一类理由经代码核实均成立；声明面无漏网残留。**

### C-1 「已对齐 9 处」逐处核对（全部在 `f10785d3` diff 中实证）

| # | 位置 | 改动 | 核实 |
|---|------|------|------|
| 1 | `README.md:878` 系统要求 | 「已测试 4.7；4.6/4.5 向后兼容」→「兼容矩阵 4.5–4.8」 | ✓ |
| 2 | `README.en.md:265` 系统要求 | `(tested 4.6+)` → `(4.5–4.8 compat matrix)` | ✓ |
| 3 | `docs\migration-from-coding-solo.md:12` | 「4.5–4.7 实测兼容」→「4.5–4.8」 | ✓ |
| 4 | `docs\migration-from-coding-solo.md:73` | 「4.5 / 4.6 / 4.7 实测兼容」→「4.5 / 4.6 / 4.7 / 4.8」 | ✓ |
| 5 | `docs\guides\ccgs-integration.md:28` | 「已装 Godot 4.5–4.7」→「4.5–4.8」 | ✓ |
| 6 | `docs\distribution\README.md:31` 中文草稿 | 「4.5–4.7 兼容矩阵」→「4.5–4.8」 | ✓ |
| 7 | `docs\distribution\README.md:35` 英文草稿 | `4.5–4.7 compat matrix` → `4.5–4.8` | ✓ |
| 8 | `.claude\agents\editor-plugin-reviewer.md:3`（description） | `4.5/4.6/4.7` → `4.5/4.6/4.7/4.8` | ✓ |
| 9 | `.claude\agents\editor-plugin-reviewer.md:21`（关键审查点） | 同上，并指向规则库 4.8 条目 | ✓ |

= 9 处，与处置记录一致。

### C-2 「有意不动」逐类核实

- **`docs\distribution\README.md:21` 确为已发 PR 的原文记录**：该行是 PR [#9067](https://github.com/punkpeye/awesome-mcp-servers/pull/9067) 条目的逐字引用（文档 `:18` 写「✅ 已执行：PR #9067 … commit `fcaa22f`」，`:8` 也标「已发」），保留 4.5–4.7 与「原文记录」语义自洽。理由成立 ✓。（外部 PR 实际内容本轮未联网核对，见「未能核实」。）
- **三个游戏模板设计文档不改**：`src\game-templates\snake\design\gdd\snake.md:38`、`src\game-templates\2048\design\gdd\2048.md:39`、`src\game-templates\breakout\design\gdd\breakout.md:40` 确实仍是「Godot 4.5–4.7」且未改。理由（逐模板依赖声明、无 4.8 实测依据）成立——模板 GDD 是逐模板的兼容承诺，改文本不改不了事实 ✓。
- **`src\tools\cpp.ts` 版本枚举不改**：`:37` description 仍写 4.4–4.7、`:38` `default: '4.7'`、`:39` `enum: ['4.4','4.5','4.6','4.7']`、`:63` 兜底 `'4.7'`，未改。r2 NIT-1 本身也建议「另行跟进而非随 sweep 硬改」（godot-cpp 对 4.8 的 ref/api_version 语义未确认）。理由成立 ✓。
- **处置记录「另查到」的几类**（均核实存在且未改，分类准确）：
  - `src\tools\code-templates.ts` 各模板 `verifiedGodotVersion: "4.7"`（`:39,58,93,122,147,...`，逐模板实测标签）✓
  - `src\tools\gdscript-lint.ts:158` `godot_target: "4.7"`、`src\tools\project.ts:77` CI 生成默认 `4.7`（默认值，非上限）✓
  - `src\scripts\godot_operations.gd:1229`、`src\scripts\mcp_bridge.gd:2781`、`test\scene-uid-preserve.test.ts:16` 注释里的「4.5-4.7」（兼容性事实陈述）✓
  - 历史记录类：`docs\asset-library-submission-v*.md`（5 个历史提交稿）、`docs\plans`、`docs\reviews`、`docs\research`、`docs\superpowers`、`CHANGELOG.md` 历史段（`:504,516,1085` 等）、`README.md` 版本表旧版本行（如 `:935` v0.36.1 行）——均为历史/归档内容 ✓
- **全仓反查结论**：`4.5–4.7|4.5-4.7|4.5/4.6/4.7|已测试 4.7|tested 4.6` 的全部现存活命中，要么已对齐（上表 9 处），要么落在上述有意不动的分类内。**未发现声明面漏网残留。**

## D. 变更记录与 README

**结论：`CHANGELOG.md` [0.41.6] 段的新增条目与实际 diff 相符；README 版本表 v0.41.6 行新增的句子属实；唯一数字失准在 r2 文档（见 NIT-1）。**

- `CHANGELOG.md:22-25` 新增行为变化第 2 条（doctor 不再对 4.8 报「未验证兼容」，判定上限 4.7→4.8，高于 4.8 仍警告、回退建议 4.8.x，低于 4.5/主版本非 4 判不支持，提醒文本匹配 `> 4.7` 的脚本跟着改）——与 `doctor.ts` diff 逐句相符 ✓
- `CHANGELOG.md:27` 归档条目：覆盖全分支 7 笔、判定 IMPORTANT ISSUES、IMP-1 = doctor 修复、NIT-1 残留清单（README 双语系统要求、migration、ccgs、distribution 两段草稿、editor-plugin-reviewer）、有意不动各项指向 r2 处置记录、FLAKY-009 入观察名单——与 `f10785d3` diff 相符 ✓
- `CHANGELOG.md:29` fix 条目：漏改点描述、`doctor.ts` 判定上限改动、`doctor.test.ts` 三条断言改 + 新增一条（4.9.1.stable、4.8-stable 版本串）、提交号 `f91fe1ef`——与 diff 及 git log 相符 ✓。「先红后绿 47 条里 4 条失败」「真机 4.8-stable 与 4.7.2 各跑一次 doctor」为过程性声明，本轮未复演（见「未能核实」）。
- `README.md:913` 版本表 v0.41.6 行新增「`doctor` 的版本判定与 README 系统要求等处的声明残留一并同步（第二轮独立审查 IMP-1、NIT-1）」——与两笔 diff 实际改动相符，属实 ✓。该行原有内容（依据、未动清单、版本四件套）未变 ✓
- `docs\reviews\2026-12-18-rollback-report-and-godot-4-8.md:224` 末尾新增一行指向 r2 文档，描述（覆盖 7 笔、判定、IMP-1 内容）与 r2 文档一致 ✓

## E. 观察名单 FLAKY-009（`docs/flaky-watchlist.md:96-107`）

**结论：关键数字全部从实现方留下的日志核实通过。**

日志实际文件名与任务委托所写略有出入：第一遍为 `wt-final3-4.8.clean.log`（非 `.log.clean`），第二遍 `wt-final3-4.8.run2.log.clean`，第三遍 `wt-final3-4.8.run3.log.clean`，均在 `C:\Users\wgt\AppData\Local\Temp\comp-20261218\`。

| FLAKY-009 声明 | 日志证据 | 结果 |
|---|---|---|
| 第一遍 11 个文件 56 条失败 | `wt-final3-4.8.clean.log:3252-3253` `Test Files 11 failed \| 533 passed` / `Tests 56 failed \| 8370 passed` | ✓ |
| 其中 44 条是建链接被拒 | 同文件 `grep -c "EPERM: operation not permitted, symlink"` = **44** | ✓ |
| 耗时 1021 秒（正常约 430 秒） | `:3255` `Duration 1021.23s`；第二/三遍分别 434.31s / 432.94s | ✓ |
| 第二遍 1 条（`godot-finder-path-config` 里 `.tmp` 改名被拒） | `run2.log.clean:2429-2430` `Tests 1 failed`；`:2416` `EPERM ... rename ...godot-paths.json.tmp -> ...godot-paths.json` | ✓ |
| 第三遍 0 条 | `run3.log.clean:2400-2401` `544 passed / 8432 passed`，0 failed | ✓ |
| 环境机理推断（CPU 15%、内存 10GB、进程创建一百多毫秒） | 日志为 vitest 输出，不含系统负载数据 | 未能核实（合理推断，不影响条目成立） |

附带发现（促成 NIT-1）：r2 处置补记与 `f91fe1ef` 提交说明写「全量 vitest 在 4.7.2 与 4.8-stable 上各 544 文件 / **8433 条** 0 失败」，而日志中两版都是 **8432 passed + 103 skipped**（`wt-final3-4.7.2.log:2423-2424` 与 `run3.log.clean:2400-2401`），8535 为含 skip 总数。8433 多记了 1。

## F. 子代理定义（`.claude/agents/editor-plugin-reviewer.md`）

**结论：frontmatter 仍合法，改动没有破坏用途。**

- frontmatter 三键：`name: editor-plugin-reviewer`、`description: 审查 Godot 编辑器插件…`、`tools: Read, Grep, Glob`——`f10785d3` 只改 description 内的版本清单（`4.5/4.6/4.7` → `4.5/4.6/4.7/4.8`），键结构、`---` 围栏、其余内容未动，合法 ✓
- 正文 `:21` 关键审查点同步扩 4.8 并补规则库指引，与 description 一致 ✓
- 用途（编辑器插件 + editor 同步改动的审查代理）未变；触发文件清单（`addons/**/*.gd`、`editor-sync.ts`、`editor-auth.ts`）未动 ✓。4.8 进正式支持范围后扩大该代理的版本视野，与 CHANGELOG/README 声明方向一致 ✓

---

## 发现清单

| 级别 | 号 | 发现 | 位置 | 建议 |
|------|----|------|------|------|
| NIT | NIT-R3-1 | r2 文档处置补记与 `f91fe1ef` 提交说明写全量 vitest「各 544 文件 / 8433 条 0 失败」，实现方自己的日志两版均为 8432 passed + 103 skipped（总 8535），8433 多记 1 | `docs\reviews\2026-12-18-rollback-report-and-godot-4-8-r2.md:250`；提交 `f91fe1ef` 说明（不入库）；证据 `wt-final3-4.7.2.log:2424`、`wt-final3-4.8.run3.log.clean:2401` | 合入前把 r2 文档 `:250` 的 8433 订正为 8432（提交说明已落历史，可不追） |

**无 IMPORTANT、无 BLOCKING。**

观察项（不计入发现）：
- **O-1**：任务委托与实现方文档引用的第一遍日志文件名 `wt-final3-4.8.log.clean` 与实际文件 `wt-final3-4.8.clean.log` 不一致（同目录两种后缀并存：`.log` / `.log.clean` / `.clean.log`）。仅命名口径问题，内容已核对。
- **O-2**：`doctor.test.ts:181` 的 `not.toContain('未验证兼容')` 是对全输出的弱否定断言，当前有效（该词在 `doctor.ts` 仅一处），但若其他检查未来使用同文案会误报。正面断言 `:180` 同时在场，实际风险可忽略。

---

## 附录：实际运行的命令与结果

> 以下命令均在被审查 worktree 下执行；写入本文档前 `git status --short` 仅含本文件。

1. `git log --stat 9607c0a5..HEAD` → 2 笔（`f91fe1ef` 3 files +33/−12；`f10785d3` 10 files +276/−11），与清单一致。
2. `git diff 9607c0a5..HEAD -- src/cli/doctor.ts test/cli/doctor.test.ts CHANGELOG.md README.md README.en.md docs/migration-from-coding-solo.md docs/guides/ccgs-integration.md docs/distribution/README.md .claude/agents/editor-plugin-reviewer.md docs/flaky-watchlist.md docs/reviews/2026-12-18-rollback-report-and-godot-4-8.md` → 全文已读，与各节核对。
3. `npx vitest run test/cli/doctor.test.ts --maxWorkers=1` → `Test Files 1 passed (1)`、`Tests 47 passed (47)`、Duration 1.70s。
4. `npx vitest run test/cpp.test.ts --maxWorkers=1` → `Tests 18 passed (18)`（确认 cpp.ts 枚举保持现状时其测试仍绿，枚举扩展留待跟进）。
5. Grep（Grep 工具，多字节安全）：`未验证兼容|requires 4\.5|supported 4\.5|minor <= 7|minor > 7`（`src/`，仅 doctor.ts 4 命中）；`4\.5–4\.7|4\.5-4\.7`（全仓，逐条分类见 C-2）；`已测试 4\.7|tested 4\.6|4\.5/4\.6/4\.7|向后兼容`（命中均为已对齐处、历史条目或与版本无关的「向后兼容」表述）；`verifiedGodotVersion`（code-templates.ts，全 "4.7"）。
6. `cd C:\Users\wgt\AppData\Local\Temp\comp-20261218` 后：`grep -c "EPERM: operation not permitted, symlink"` 三份日志 = 44/0/0；`grep -n "EPERM" run2.log.clean` = 1 条 rename（`:2416`）；`grep -n -E "Test Files|Tests  "` 三份日志 + `wt-final3-4.7.2.log` = 11 failed/56 failed/0 failed/8432 passed；`grep -n "Duration"` = 1021.23s / 434.31s / 432.94s。
7. `ls` 该目录确认日志文件名：`wt-final3-4.8.clean.log`（非 `.log.clean`）、`wt-final3-4.8.run2.log.clean`、`wt-final3-4.8.run3.log.clean`、`wt-final3-4.7.2.log`。

## 未能核实

- 「先红后绿」过程（只改测试时 47 条里 4 条失败）与「真机 4.8-stable / 4.7.2 各跑一次 doctor 输出 supported 4.5–4.8」——需回退代码或启动引擎，本轮只读约束下未复演；判定逻辑经源码审查与 mock 测试覆盖。
- `f10785d3` 提交说明的「CI 检查清单 20 项通过」「读取这些文档的 9 个测试文件共 17 文件 / 347 条通过」——无随附日志可核对，未复跑全量。
- r2 处置补记的「GDScript 门禁两版各 41 个文件 errors=0」「验证技能 READY_FOR_SHIP tree=2cca49f4e585」——依赖引擎与验证技能，未复跑。
- awesome-mcp-servers PR #9067 的线上实际内容（`distribution/README.md:21` 是否与已发内容逐字一致）——需联网，本轮不核对；文档内自洽性已核。
- FLAKY-009 的环境机理推断（CPU 15%、内存 10GB、进程创建一百多毫秒）——日志为 vitest 输出，不含系统负载数据。
- 分支状态：`f91fe1ef`/`f10785d3` 两笔仍未合并、未推送（截至本轮 `git log` 所见），合并动作不在本轮范围。

---

## 审查后处置（实现方补记，2026-12-18 晚；不是审查人的结论）

- **NIT-R3-1 不成立，数字不订正。** 审查人核对的是修复**前**那一轮的两份日志（`wt-final3-4.7.2.log` 与 `wt-final3-4.8.run3.log.clean`，各 8432 通过 + 103 跳过 = 8535）；那三份日志是委托里为了核对 FLAKY-009 的数字指给他的。r2 文档处置补记与提交 `f91fe1ef` 说明里的 8433 来自修复**后**的两遍全量：
  - `r2-full-4.7.2.log.clean`：`Test Files 544 passed | 18 skipped (562)`、`Tests 8433 passed | 103 skipped (8536)`、`Duration 422.05s`
  - `r2-full-4.8.log.clean`：`Test Files 544 passed | 18 skipped (562)`、`Tests 8433 passed | 103 skipped (8536)`、`Duration 448.83s`

  比修复前多的那 1 条，就是 `f91fe1ef` 新增的用例 `reports Godot 4.8 as ✓ without the unverified warning (supported since 0.41.6)`。r2 文档那一句已改写成「8433 条通过（另有 103 条跳过）」并注明多出来的 1 条的来由，避免再被误读。两份日志与上面三份在同一个仓外目录。
- **O-1 属实。** 第一遍全量的清洗日志实际文件名是 `wt-final3-4.8.clean.log`，委托里写成了 `wt-final3-4.8.log.clean`，是实现方写错了后缀顺序；审查人自己找到并核对了内容。
- **O-2 知悉，不改。** `not.toContain('未验证兼容')` 与同一用例里的正面断言（`✓ Godot version … (supported 4.5–4.8)`）并存；若将来 `doctor` 的其他检查也用这句话，这条否定断言会误报，届时收窄到版本那一行。
- **对「未能核实」各项，补证据位置**（都在仓外的 `C:\Users\wgt\AppData\Local\Temp\comp-20261218\`，不入库，删除后以重跑为准）：
  - 先红后绿：`r2-doctor-red.log`（只改测试时 `Tests 4 failed | 43 passed (47)`）、`r2-doctor-green.log`（改代码后 `Tests 47 passed (47)`）。
  - 真机 `doctor` 冒烟（可重放，在仓库根目录，先 `npm run build`）：
    ```bash
    GODOT_MCP_ALLOWED_GODOT_PATHS="<4.8 console 版>;<4.8 非 console 版>" GODOT_PATH=<4.8 console 版> node build/index.js doctor
    # 期望出现：✓ Godot version 4.8.stable.official.6b1d9928d (supported 4.5–4.8)
    ```
  - `f10785d3` 说明里的数字：`r2-ci-checks.log`（提交 `f91fe1ef` 之前，20 项全过）、`r2-ci-checks-phaseB.log`（提交 `f10785d3` 之前，20 项全过）、`r2-docs-readers.log`（`Test Files 17 passed (17)`、`Tests 347 passed (347)`）。
  - GDScript 门禁：`r2-gdscript-4.7.2.log`、`r2-gdscript-4.8.log`（各 41 个文件，errors=0 warnings=0）；验证技能：`r2-verify-run2.log`，当时 `gstack-checks status` 输出 `READY_FOR_SHIP tree=2cca49f4e585`（工作树含这两笔的全部改动，夹具处于被测试摘掉一行后的状态）。
  - FLAKY-009 里的机器负载数据来自当场的采样脚本输出，没有落盘；awesome-mcp-servers PR #9067 的线上内容没有核对。
- **处置后的分支状态**：归档本文件之前分支共 9 笔（`cb529f0c` … `f10785d3`），没有合并、没有推送。
