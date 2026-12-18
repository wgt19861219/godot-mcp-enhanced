# 第二轮独立审查：`feat/rollback-report-and-godot-4-8` 全分支 7 笔提交

- 审查对象：分支 `feat/rollback-report-and-godot-4-8` 相对 `master`（merge-base `7ab7490a`）的全部 7 笔提交，HEAD `9607c0a5`
  - `cb529f0c` fix(script): `project_replace` 回滚失败时保留备份并在报文点名
  - `a12c9182` ci: `godot-matrix` 矩阵加入 Godot 4.8-stable
  - `ff648a28` chore(release): 规则库补 Godot 4.8 变化并定版 0.41.5
  - `06b34c3f` fix(script): `project_replace` 的相对路径改用 `path.relative` 并补报文分支测试
  - `468f6768` docs(reviews): 归档分支独立审查并登记审查后处置
  - `d70f60f3` chore(release): Godot 4.8 列为正式支持范围并定版 0.41.6
  - `9607c0a5` docs(changelog): [0.41.6] 段留 `e6243394` 的哈希指针，消除同日两版的漏登误报
- 代码位置：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8`
- 审查日期：2026-12-18
- 审查方式：静态 diff/源码审查 + 仓库自带门禁脚本 + 定向 vitest + 全仓支持范围文案/枚举反查 + 外部出处核对（本地 `godot-docs` 仓库、GitHub 4.8-stable 发布包 HEAD 请求）。**未跑全量 vitest，未启动 Godot，未跑真机 E2E，未修改任何被跟踪文件。**
- 与前一轮的关系：本分支已有一份独立审查文档 `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\docs\reviews\2026-12-18-rollback-report-and-godot-4-8.md`，只覆盖前 3 笔提交，文末附实现方的审查后处置补记。本轮覆盖全部分支内容，**不把前一轮文档的结论或「已验证」声明当作事实**，仓库内可核对项全部重新取证；前一轮文档提及的仓外日志证据则明确标为「未能核实」。

---

## 总体判定

**IMPORTANT ISSUES**（无 BLOCKING；1 项 IMPORTANT + 3 项 NIT，修掉 IMP-1 后可合入）

核心行为改动（`project_replace` 回滚失败保留原件备份）、回归测试、规则双副本、版本四件套与生成物均经实证通过。问题集中在 0.41.6 的「Godot 4.8 列为正式支持范围」：sweep 只改了 7 处声明文本，漏掉 `doctor` 这条用户直接可见的版本兼容判定（Godot 4.8 仍被判为「未验证兼容」并 `warn`），以及若干文档、模板与工具参数枚举里的旧范围残留。

---

## 0. 改动面与提交清单

- 规模：`git diff master...HEAD --stat` = **66 files changed, 555 insertions(+), 76 deletions(-)**；其中 `docs/tools/*` 46 个文件只改自动生成头的版本号（0.41.5 → 0.41.6）。
- 分支仅在本地，`git status --short` 审查前为空。
- 版本链：`0.41.4 → 0.41.5`（`ff648a28`）→ `0.41.6`（`d70f60f3`）；`package-lock.json` 按仓库既有约定不改（根版本仍为 `0.41.4`，`version-sync` 不检查该文件）。

| 提交 | 主题 | 主要文件 | 本轮结论 |
|------|------|---------|---------|
| `cb529f0c` | 回滚失败保留备份 + 报文点名 | `src/tools/script/project-replace.ts`、`test/script-project-replace-rollback.test.js` | 通过 |
| `a12c9182` | CI 矩阵加 4.8-stable | `.github/workflows/ci.yml` | 通过 |
| `ff648a28` | 规则补 4.8 变化 + 定版 0.41.5 | `docs/rules/godot-mcp-engine-quirks.md`、`src/tools/rule-templates.ts`、版本四件套、生成物 | 通过 |
| `06b34c3f` | `relOf` 改 `path.relative` + 补测试 | `project-replace.ts`、`script-project-replace-rollback.test.js` | 通过 |
| `468f6768` | 归档第一轮审查 + 处置登记 | `docs/reviews/2026-12-18-rollback-report-and-godot-4-8.md`、`CHANGELOG.md`、`README.md`、`docs/flaky-watchlist.md` | 通过 |
| `d70f60f3` | 4.8 列为正式支持范围 + 定版 0.41.6 | README 双语、`AGENTS.md`、`server.json`、`Dockerfile`、规则双副本、版本四件套、生成物、CHANGELOG | **有 IMP-1 / NIT-1** |
| `9607c0a5` | CHANGELOG 留 `e6243394` 哈希指针 | `CHANGELOG.md` | 通过 |

---

## A. `project_replace` 回滚失败保留备份（`cb529f0c` + `06b34c3f`）

**结论：逻辑正确，未发现仍会静默丢原件的新路径；报文与实际状态相符；测试强度足够。**

### A-1 catch 分支逐项核对

文件：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\src\tools\script\project-replace.ts:162-209`

- **回滚范围正确**：回滚循环只遍历 `[0, renamedCount.value)`（`:170`）——只有这些文件的目标已被换入替换后内容（Step 3 `:157-161` 逐个 rename 后才 `renamedCount.value++`），正是需要从 `.bak` 还原的集合；尚未换入的目标仍持有原件，其 `.bak` 在 `:191-194` 清掉是正确行为。
- **回滚失败两层兜底**：`renameSync(bak, target)` 抛错时，先尝试把 `.bak` 改名为 `<target>.rollback-failed.bak`（`:176`），同名存在则 `.rollback-failed.1.bak`、`.2.bak` 递增（`:177`，`existsSync` 探测，不覆盖既有文件）；连改名也失败则 `kept = bak` 并加入 `keepInPlace`（`:180-183`），清理循环对其 `continue` 跳过（`:192`）。两种情况都不会静默删除唯一原件。
- **计数准确**：`restoredCount = renamedCount.value - rollbackFailed.length`（`:195`）。循环内每个文件恰好归入「还原成功」或 `rollbackFailed` 之一。
- **清理安全**：`.tmp` 回收（`:188-190`）删除的是替换后内容，不损原件；普通 `.bak` 回收（`:191-194`）跳过 `keepInPlace`。
- **三报文分支**（`:196-202`）：
  - 全部还原成功：`Rolled back N file(s); all originals restored.`（`:197-198`）
  - 一个都没换入：`No target file was replaced.`（`:199`）
  - 有回滚失败：`Rolled back K file(s); M file(s) could NOT be restored ...` 并列 `relOf(target) -> relOf(backup)`，上限 20 条 + `... and N more` 溢出计数（`:200-202`）
- **suggestion 分支**（`:203-207`）：改名保留的备份提示 `Renamed backups (*.rollback-failed.bak) are not touched by later runs`（与 `:118-123` 残留清理只删 `pw.filePath + '.bak' / '.tmp'` 精确命名空间相符）；原地保留分支如实写明 `the next run of this tool on the same file deletes them - restore them first`。
- **相对路径**（`06b34c3f`）：`relOf = (absPath) => relative(p, absPath)`（`:66-68`），「跳过的目录」同步改为 `relative(p, dir) || dir`（`:58`），修复了 `project_path` 带尾部分隔符时截断路径的既有缺陷（原按 `p.length + 1` 截取）。注释里保留了 NIT-1 的来由。

### A-2 既有顺序（继承前一轮 NIT-2，未改）
- 残留清理（`:115-125`）仍在写入门禁 / 沙箱扫描（`:131-138`）**之前**执行：原地保留的 `.bak` 在下一次对同一文件运行（即使被沙箱拒绝、零写入）会被先删掉。这是既有代码顺序，不是本分支引入；风险已在 `suggestion`（`:206`）与 `CHANGELOG.md` `[0.41.5]` 中如实披露，前一轮审查裁定不改并留给维护者，本轮不重复计入发现。

### A-3 与旧实现对照
旧实现（`master`）的 catch 分支是 `try { renameSync } catch { /* best effort */ }` + 随后无条件清理全部 `.bak` + 报文只写 `Rollback attempted for N files.`：回滚失败时 `.bak` 被删，目标留着替换后内容，原件丢失且报文不点名。本分支两层兜底 + 计数 + 点名 + suggestion 均针对性补上。

---

## B. 回归测试（`test/script-project-replace-rollback.test.js`）

**结论：7 条用例覆盖核心分支与边界，配合既有 `test/script-project-replace.test.js` 8 条共 15 条实测全过。**

文件：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\test\script-project-replace-rollback.test.js`

| 行号 | 用例 | 钉住的行为 |
|------|------|-----------|
| `:103` | `returns ATOMIC_WRITE_FAILED and cleans up .tmp files on rename failure` | 基础原子失败 + `.tmp` 清理 + 未换入文件原样 |
| `:133` | `keeps the backup and names it in the error when rollback itself fails` | 回滚失败时 `.rollback-failed.bak` 保留且持原件、目标持替换后内容、报文点名、后续运行改写同一文件不删该备份 |
| `:174` | `keeps an unrenamable .bak in place instead of deleting it` | 连改名也失败时原地保留 `.bak` 不清理，suggestion 提示 `restore them first` |
| `:191` | `numbers the preserved backup instead of overwriting an earlier one` | 同名已存在时产生 `.rollback-failed.1.bak`，更早那份内容逐字不变 |
| `:206` | `reports that all originals were restored when rollback succeeds` | 全部还原成功报文分支 |
| `:227` | `keeps full relative paths when project_path ends with a separator` | `project_path` 尾分隔符时相对路径完整（`path.relative` 修复） |
| `:246` | `lists at most 20 unrestored files and counts the rest` | 20 条上限 + 溢出计数 |

- 断言以文件系统真实状态为主、报文为辅，mock 只拦截指定 rename 对（`a.gd.bak→a.gd`、`b.gd.tmp→b.gd`、`blockBackupRename`），其余走真实 fs。
- 残余缺口（继承前一轮 NIT-3，NIT 级）：同一批里「改名成功 + 原地保留」混合时 suggestion 只显示原地分支文案，没有专门用例；`.bak` 被下一次运行删除的已披露行为也无专门用例。
- 实测：`npx vitest run test/script-project-replace-rollback.test.js test/script-project-replace.test.js` → **2 files / 15 tests passed**（1.04s）。测试 stderr 中复现既有已知告警「`ATOMIC_WRITE_FAILED` 未在 `ERROR_CODES` 注册」，非本分支引入。

---

## C. CI 矩阵加入 Godot 4.8-stable（`a12c9182`）

**结论：合法、与既有条目同构。**

- `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\.github\workflows\ci.yml:206` 为 `godot-matrix` job；`:203` 注释更新为「4.6.3 + 4.7.2 + 4.8」；矩阵新增条目见 `:220-222`：
  - `name: "4.8"`
  - `url: "https://github.com/godotengine/godot/releases/download/4.8-stable/Godot_v4.8-stable_linux.x86_64.zip"`
  - `bin: "Godot_v4.8-stable_linux.x86_64"`
- 与既有 `:214-216`、`:217-219` 键结构、缩进一致；后续步骤（build、check:gdscript、gdscript gate、16 个 E2E 文件、non-empty gate）对矩阵所有行通用，无版本特化步骤。
- 实测对该 zip URL 发 HEAD 请求：**HTTP 200**，重定向附件文件名即 `Godot_v4.8-stable_linux.x86_64.zip`，与 `bin` 一致。
- `editor-e2e.yml:57-65` 仍只装 4.7.2，已在 `CHANGELOG.md` `[0.41.6]` 的「未动」清单与第一轮审查文档 `:223` 中如实披露，不算隐瞒。
- 分支保护若把 `Godot 4.6.3` / `Godot 4.7.2` 设为必需检查，需要手动加入 `Godot 4.8`；属仓库外配置，CHANGELOG 已提醒，不可在仓库内核实。

---

## D. 规则库 4.8 条目与双副本

**结论：双副本逐字同步通过；引用出处可核对；「实测」结论本轮未复测，标为未能核实。**

文件：`docs\rules\godot-mcp-engine-quirks.md:81,83,85,86` 与 `src\tools\rule-templates.ts:1162,1164,1166,1167`

- `STRICT=1 npm run check:rules-sync` → `OK: 9 个模板与规则副本(.claude/rules/、docs/rules/)双向对账一致…事实对账通过`。
- 支持矩阵文案与跨版本验证文案均已改成 4.5–4.8 / `GODOT_PATH=<4.8.x>`（`docs/rules/...:81,83`、`rule-templates.ts:1162,1164`）。
- frontmatter `description` 同步补入 `4.8 升级迁移 全屏快捷键 新建项目默认值`（两份一致）。
- 出处核对：本地仓库 `D:\GitHub\godot-ecosystem\godot-docs` HEAD = `a272665d44635ec24da0d73835198b3273c58053`（2026-12-10），文件 `tutorials/migrating/upgrading_to_godot_4.8.rst` 存在，条目引用的 GH-39708、GH-115003、GH-121171、GH-120631、GH-120399、GH-115426 均在指南中命中；另 `Image.compress` 参数改名 `profile`、`extends` 内部类限制、三个新建项目默认值（Balloon / 忽略失焦手柄 / 多重反弹 AO）与指南对应段落吻合。
- 规则中标「实测」的 4.7.2 / 4.8-stable 探针对照结论本轮未复跑，列为未能核实（见文末）。

---

## E. 版本定版、生成物与仓库级约束

**结论：仓库自带门禁全绿；生成物无漂移；版本多处同步到位。**

- `node scripts/version-sync.mjs --check` → `✓ 版本元数据一致 (0.41.6)`。
- 版本 0.41.6 实证位置：`package.json:3`、`manifest.json:5`、`server.json:9,14`（简介同步改 `Godot 4.5-4.8`）、`addons\godot_mcp_server\plugin.cfg:6`、`Dockerfile:1,9`、`docs\使用指南.md`、`src\scripts\mcp_bridge.gd:25`（`BRIDGE_SCRIPT_VERSION := "0.41.6"`）。
- `node scripts/check-rules-version-bump.mjs` → `✓ 规则模板未变更，跳过版本 bump 检查`（该脚本比较 `HEAD` 与工作区；工作区干净时必然跳过。分支上规则模板改动分别随 `ff648a28`（0.41.5）与 `d70f60f3`（0.41.6）定版，符合门禁要求）。
- `STRICT=1 npm run check:changelog-sync` → `[changelog-sync] … 3 个待检 commit 均已登记`（`9607c0a5` 在 `CHANGELOG.md:14` 起的 [0.41.6] 段引言留 `e6243394` 哈希指针后，同日两版不再误报）。
- `npm run diff-matrix` → `hasDrift: false`；`npm run gen:tool-docs` → 生成 46 文件（matrix v0.41.6），随后 `git status --short` 为空，无漂移。
- `npm run lint` → **0 errors, 532 warnings**（上限 533，通过）；`npm run build` 成功。
- `CHANGELOG.md:14` [0.41.6] 与 `:26` [0.41.5] 两段、`README.md:913-914` 版本表行、`AGENTS.md:142` 技术栈行、`server.json:4` 简介、`Dockerfile:1` 简介均已按 0.41.6 更新；`package-lock.json` 根版本保持 `0.41.4` 是仓库既有约定（手改 `package.json` + `version-sync`，不用 `npm version`）。

---

## F. 跨文件一致性（本轮问题集中区）

### F-1 [IMPORTANT] `doctor` 仍把 Godot 4.8 判为「未验证兼容」
- `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\src\cli\doctor.ts:276` 注释仍写「本项目支持 4.5–4.7」。
- `:285-297` 的判定逻辑：
  - `:290` 条件 `major === 4 && minor >= 5 && minor <= 7` → `:291` 输出 `Godot version ... (supported 4.5–4.7)`；
  - `:292-293` `major === 4 && minor > 7` → `:293` 输出 `⚠ Godot version 4.8.x > 4.7 — 未验证兼容,遇异常可回退 4.7.x`；
  - `:295` 否则 `unsupported (requires 4.5–4.7)`。
- 结果：Godot 4.8 用户运行 `godot-mcp-enhanced doctor` 会看到「未验证兼容」警告，与 `CHANGELOG.md:14-24`、`README.md:913` 的「Godot 4.8 列为正式支持范围」直接矛盾。
- `test\cli\doctor.test.ts:158,166,178,182-191` 把旧行为写进断言：`reports supported version 4.5–4.7 as ✓`、`requires 4.5–4.7`，以及 `reports Godot > 4.7 as warn (unverified)`——用 `4.8.1.stable` 断言必须输出 `! Godot version 4.8.1.stable > 4.7`。
- 提交 `d70f60f3` 说明写「支持范围声明里的「4.5–4.7」全部改成「4.5–4.8」，共 7 处」，列举的 7 处为 README 双语对比表、`AGENTS.md`、`server.json`、`Dockerfile` 与规则双副本各 2 行；实际漏了 `doctor.ts`。该提交落在第一轮独立审查之后且未再送审，这处 sweep 遗漏正好是独立复查应拦下的点。
- 建议修复（约 10 行）：
  - `doctor.ts:290` 改 `minor <= 8`；`:291` 文案改 `supported 4.5–4.8`；`:295` 改 `requires 4.5–4.8`；`:276` 注释同步；
  - `doctor.test.ts:182-191` 将 warn 用例的版本改为 `4.9.1.stable`，新增 `4.8.1.stable` 为 ✓ 且含 `supported 4.5–4.8` 的断言；更新 `:166` / `:178` 期望文案。

### F-2 [NIT] 支持范围扫尾残留（文档与工具枚举）
- `README.md:878` 系统要求仍写「Godot Engine 4.x（已测试 4.7；4.6/4.5 向后兼容）」——未提 4.8；`README.en.md:265` 写「Godot Engine 4.x (tested 4.6+)」——中英两版不一致，且均与「4.8 正式支持」的表述不齐。
- 分发/指南文档仍写 4.5–4.7：
  - `docs\distribution\README.md:21,31,35`（三处 `Godot 4.5–4.7 compatibility matrix`）；
  - `docs\migration-from-coding-solo.md:12,73`；
  - `docs\guides\ccgs-integration.md:28`；
  - `src\game-templates\snake\design\gdd\snake.md:38`、`src\game-templates\2048\design\gdd\2048.md:39`、`src\game-templates\breakout\design\gdd\breakout.md:40`。
- `src\tools\cpp.ts:37-39,63` 与 `src\tools\cpp-templates.ts:10,41,47`：`scaffold_gdextension` 的 `godot_version` description 仍写 4.4–4.7，`enum: ['4.4', '4.5', '4.6', '4.7']`、`SUPPORTED_GODOT_VERSIONS = ['4.4','4.5','4.6','4.7']`、`GODOTCPP_V10_TRACK = new Set(['4.6','4.7'])`；4.8 用户无法在该工具里选择 4.8，这是 4.8 进入正式支持范围后的功能面缺口（godot-cpp 对 4.8 的 ref/api_version 语义需另行确认，建议单独跟进而非随本次 sweep 硬改）。
- 已披露的「未动」项不算发现：`editor-e2e.yml` 每日工作流仍只跑 4.7.2、`docs` 工具离线 API 快照仍为 4.7（`CHANGELOG.md` [0.41.6] 与第一轮审查文档 `:223` 均写明）。

### F-3 [NIT] 0.41.6 声明变更未再送独立审查
- 第一轮审查文档 `docs\reviews\2026-12-18-rollback-report-and-godot-4-8.md:223` 明确写「这一笔落在独立审查之后，没有再送审」；`468f6768` 之后又追加了 `d70f60f3` 与 `9607c0a5` 两笔（其中 `d70f60f3` 实际修改了规则模板、版本号与大量声明）。按仓库 AGENTS.md「plan 落地后必出第三方审查文档」，每条链路应有独立审查文档覆盖；本轮 F-1 的遗漏说明 sweep 类改动尤其需要独立复查。建议修复 F-1 时同步补一份第二轮审查记录（或把本轮结论落档），而不是只在旧文档末尾追记。

### F-4 [NIT] 关键验证数字依赖仓外日志，仓库内不可复现
- `CHANGELOG.md` / 各提交说明 / 第一轮审查文档引用的以下数字只指向 `C:\Users\wgt\AppData\Local\Temp\comp-20261218\` 等仓外日志，本轮无法独立核实：全量 vitest 544 文件 / 8426、8429、8432 条；`check:gdscript` 41 文件 errors=0；16 个 E2E 文件 182 条中 180 过 / 0 失败 / 2 跳过；编辑器层 5 个文件 17 条全过；规则条目里的「实测」探针结论。
- 建议（非阻断）：后续在审查文档或 `docs/reviews/` 中附上可重放的命令摘要或把关键报告（如 JSON 汇总）随文档留存，降低只靠临时目录日志的取证风险。

---

## 发现清单

| 级别 | 号 | 发现 | 位置 | 建议 |
|------|----|------|------|------|
| **IMPORTANT** | IMP-1 | `doctor` 版本兼容判定与文案仍以 4.5–4.7 为上限，Godot 4.8 被报「未验证兼容」警告；测试 `doctor.test.ts` 锁死该旧行为，与 0.41.6「Godot 4.8 列为正式支持范围」矛盾 | `src\cli\doctor.ts:276,285-297`；`test\cli\doctor.test.ts:158,166,178,182-191` | 改 `minor <= 8` 与两处范围文案；更新/新增测试断言（4.8 ✓、4.9 warn） |
| NIT | NIT-1 | 支持范围扫尾残留：README 系统要求与中文/英文版不一致；分发/迁移/指南/模板 GDD 文档仍写 4.5–4.7；`scaffold_gdextension` 的 `godot_version` 枚举无 4.8 | `README.md:878`、`README.en.md:265`、`docs\distribution\README.md:21,31,35`、`docs\migration-from-coding-solo.md:12,73`、`docs\guides\ccgs-integration.md:28`、`src\game-templates\snake\design\gdd\snake.md:38`、`src\game-templates\2048\design\gdd\2048.md:39`、`src\game-templates\breakout\design\gdd\breakout.md:40`、`src\tools\cpp.ts:37-39,63`、`src\tools\cpp-templates.ts:10,41,47` | 逐处统一到 4.5–4.8（cpp 枚举另开跟进确认 godot-cpp v10 语义） |
| NIT | NIT-2 | `d70f60f3` / `9607c0a5` 落在第一轮独立审查之后且未再送审；仅在旧审查文档末尾由实现方补记 | `docs\reviews\2026-12-18-rollback-report-and-godot-4-8.md:223` | 修复 IMP-1 后补独立审查记录 |
| NIT | NIT-3 | 全量测试 / E2E / 编辑器层 / 探针的验证数字依赖仓外临时日志，仓库内无法复现 | 各 commit 说明、`CHANGELOG.md`、审查文档附录 | 留存可重放命令摘要或报告文件 |

**无 BLOCKING。**

观察项（非分支缺陷，不计入发现）：
- 首次运行 `test/cli/doctor.test.ts` 时 `listAddonFiles skips symlinks (B6 escape prevention)`（`:864-879`）失败 1 次（45/46），整文件重跑 46/46 通过、单跑该用例通过；该文件与 `listAddonFiles` 实现均未被本分支改动，属 Windows symlink 环境偶发。
- 测试 stderr 复现既有告警 `ATOMIC_WRITE_FAILED 未在 ERROR_CODES 注册`（`src/core/error-codes.ts`），与分支无关。
- `package-lock.json` 根版本保持 0.41.4，为仓库既有约定（不改锁文件）。

---

## 附录：实际运行的命令与结果

> 以下命令均在被审查 worktree `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8` 下执行；写入本文档前 `git status --short` 为空。

1. `git log --format="%h %s" master..HEAD` → 7 笔提交，与清单一致；`git rev-list --count master..HEAD` → 7；`git diff master...HEAD --stat` → 66 files changed, 555 insertions(+), 76 deletions(-)。
2. `git status --short` → 空（干净）。
3. `node scripts/version-sync.mjs --check` → `✓ 版本元数据一致 (0.41.6)`。
4. `node scripts/check-rules-version-bump.mjs` → `✓ 规则模板未变更，跳过版本 bump 检查`。
5. `STRICT=1 npm run check:changelog-sync` → `[changelog-sync] … 3 个待检 commit 均已登记`。
6. `STRICT=1 npm run check:rules-sync` → `[check-rules-content-sync] OK: 9 个模板与规则副本(.claude/rules/、docs/rules/)双向对账一致… + 事实对账通过`。
7. `npm run build` → 成功（复制 `mcp_bridge.gd` 等脚本与模板到 `build/`）。
8. `npm run lint` → `0 errors, 532 warnings`（`--max-warnings 533` 通过）。
9. `npm run diff-matrix` → `{ ... "hasDrift": false }` / `[diff-matrix] no drift`。
10. `npm run gen:tool-docs` → `生成 46 文件 → docs/tools/`（matrix v0.41.6）；随后 `git status --short` 为空 → 生成物无漂移。
11. `npx vitest run test/script-project-replace-rollback.test.js test/script-project-replace.test.js` → `Test Files 2 passed (2)`、`Tests 15 passed (15)`、`Duration 1.04s`。
12. `npx vitest run test/cli/doctor.test.ts` → 首次 `Tests 1 failed | 45 passed (46)`（失败用例为 `:864` symlink 用例）；整文件重跑 → `Tests 46 passed (46)`；`-t "listAddonFiles skips symlinks"` 单跑 → `1 passed | 45 skipped`。
13. `rg -n "^\s*it\(" test/script-project-replace-rollback.test.js` → 7 个用例（`:103, :133, :174, :191, :206, :227, :246`）。
14. `curl.exe -sI -L -o NUL -w "%{http_code} %{url_effective}\n" "https://github.com/godotengine/godot/releases/download/4.8-stable/Godot_v4.8-stable_linux.x86_64.zip"` → `200`，重定向 URL 的 `filename=` 为 `Godot_v4.8-stable_linux.x86_64.zip`。
15. `git -C D:/GitHub/godot-ecosystem/godot-docs rev-parse HEAD` → `a272665d44635ec24da0d73835198b3273c58053`；`git log -1 --format="%h %cs %s"` → `a272665d4 2026-12-10 Merge pull request #12575 …`；在 `tutorials/migrating/upgrading_to_godot_4.8.rst` grep `GH-39708|GH-115003|GH-121171|GH-120631|GH-120399|GH-115426` 全部命中。
16. 全仓 grep 支持范围与版本声明（`4.5–4.7|4.5–4.8|4.8` 等）→ 确认已改 7 处声明生效，同时定位到 F-1 / F-2 列出的残留位置；`rg "4\.5–4\.8" AGENTS.md README.md README.en.md`、`rg "4\.5–4\.7"` 残留清单、`rg -n "4\.8" src/cli/doctor.ts test/cli/doctor.test.ts` 均以 grep 输出为据。

## 未能核实

- 全量 vitest 544 文件 / 8426、8429、8432 条；`npm run check:gdscript` 41 文件 errors=0；16 个 Godot E2E 文件 182 / 180 / 0 / 2；编辑器层 5 文件 17 条全过——这些数字只出现在提交说明、`CHANGELOG.md`、第一轮审查文档及仓外临时日志中，本轮未重跑全量与真机测试。
- 规则条目中标「实测（2026-12-18）」的 4.7.2 / 4.8-stable 探针对照结论（本轮只核对了出处指南与 GH 编号）。
- GitHub Linux runner 上 4.8 矩阵首跑结果；GitHub 分支保护是否已将 `Godot 4.8` 加为必需检查（仓库外配置）。
- godot-cpp v10 对 Godot 4.8 的 ref / `api_version` 语义（影响 NIT-1 的 `cpp.ts` 枚举扩展方式，未调研）。
- 第一轮审查文档中依赖 `C:\Users\wgt\AppData\Local\Temp\comp-20261218\` 日志的声明（未重新逐条读日志）。

---

## 审查后处置（实现方补记，2026-12-18 晚；不是审查人的结论）

处置前逐条按代码与真机复核过，结论如下。

- **IMP-1 属实，已修**（commit `f91fe1ef`）。复现：用真的 4.8-stable 可执行文件运行 `godot-mcp-enhanced doctor`，修前输出 `! Godot version 4.8.stable.official.6b1d9928d > 4.7 — 未验证兼容,遇异常可回退 4.7.x`。修法与建议一致：
  - `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\src\cli\doctor.ts`：判定上限 7 → 8，三句文案与注释同步；4.5–4.8 判 supported，高于 4.8 仍是警告（回退建议改为 4.8.x），其余分支不变。
  - `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\test\cli\doctor.test.ts`：三条范围断言跟着改（「未验证」用例改用 `4.9.1.stable`），新增「4.8 判 ✓ 且不带未验证警告」一条，版本串取自 4.8-stable 的 `--version` 实际输出。先红后绿：只改测试时 47 条里 4 条失败，改代码后 47 条全过。
  - 修后冒烟：真的 4.8-stable 与 4.7.2 各跑一次 `doctor`，都输出 `✓ Godot version … (supported 4.5–4.8)`。
- **NIT-1 部分采纳**（声明面已对齐，其余几类有意不动）：
  - 已对齐 9 处：`README.md` 系统要求、`README.en.md` 系统要求（中文原写「已测试 4.7；4.6/4.5 向后兼容」，英文原写「tested 4.6+」，两版本来就不一致，统一为「兼容矩阵 4.5–4.8」）；`docs\migration-from-coding-solo.md` 两处；`docs\guides\ccgs-integration.md`；`docs\distribution\README.md` 的两段草稿文案（`:31`、`:35`）；以及来件没有列到的一处——`.claude\agents\editor-plugin-reviewer.md` 的审查范围（描述与「关键审查点」各一处）由 4.5/4.6/4.7 扩到 4.5/4.6/4.7/4.8，并指向规则库里的 4.8 条目。后者的理由：4.8 进了正式支持范围之后，改编辑器插件的审查也要看 4.8 的差异。
  - `docs\distribution\README.md:21` 没改。它是已经发出的 awesome-mcp-servers PR #9067 的条目原文记录（文档开头写「✅ 已发」），改了会与实际发出去的内容不符。目录里的线上文案要更新需要另提 PR，属仓库之外的动作。
  - 三个游戏模板的设计文档没改（`snake` / `2048` / `breakout` 的 GDD）。那是逐模板的依赖声明，而 `test\game-templates.test.ts` 不启动 Godot，这三个模板的游戏脚本在 4.8 上没有任何实测依据；要改需先把三个模板各在 4.8 上跑一遍。
  - `scaffold_gdextension` 的版本枚举没改，同意来件的判断：那是 GDExtension 脚手架的功能面，4.8 要先确认 godot-cpp 的 ref 与 `api_version` 语义，另行跟进。
  - 复核时另查到、同属「不是声明面」而没有动的：`src\tools\code-templates.ts` 各模板的 `verifiedGodotVersion: "4.7"`（逐模板的实测标签，升到 4.8 要按文件内注释的办法在 4.8 上逐个重验）；`src\tools\gdscript-lint.ts` 的 `godot_target` 与 `src\tools\project.ts` 生成 CI 时的默认版本 `4.7`（默认值，不是上限）；`src\scripts\godot_operations.gd`、`src\scripts\mcp_bridge.gd` 与 `test\scene-uid-preserve.test.ts` 注释里「兼容 4.5-4.7」的说法（兼容性事实）；`docs\使用指南*.md` 的「4.6+ 已测试」（不含上限，与本版不矛盾）；`docs\plans`、`docs\reviews`、`docs\research`、`docs\asset-library-submission-v*`、CHANGELOG 的历史段与 README 版本表里旧版本的行（历史记录）。
- **NIT-2 属实**。本文件就是 0.41.6 那两笔补上的独立审查。本次处置的两笔提交又落在本轮审查之后，已另送第三轮独立审查，文档归档在同目录的 `2026-12-18-rollback-report-and-godot-4-8-r3.md`。
- **NIT-3 属实，补了可重放的部分**。原始日志在仓库外的系统临时目录，按仓库惯例不入库，删除后以重跑为准；此前重跑所需的命令只散在提交说明与仓外的开发日志里，现在列在下面。规则条目里标「实测」的探针是临时脚本，没有入库，要复现需按条目描述重写探针——这一部分没有补。
- **观察项（Windows symlink 用例偶发失败）**：实现方当晚也遇到，规模更大——4.8 全量第一遍 44 条 `EPERM: operation not permitted, symlink`，第二遍 1 条 `EPERM: rename`，第三遍干净通过；成因没有查明，判为环境问题（当时机器不卡、进程创建只要一百多毫秒、失败的文件单独跑全过）。已记入 `docs\flaky-watchlist.md` 的 FLAKY-009。

### 附：重放全量验证的命令（在仓库根目录执行，`GODOT_PATH` 用 console 版可执行文件）

```bash
# 全量 vitest（npm test 自带构建）
GODOT_PATH=<Godot 4.7.2 console 版> npm test -- --maxWorkers=2
GODOT_PATH=<Godot 4.8 console 版> npx vitest run --maxWorkers=2
# CI godot-matrix 作业的 16 个真 Godot 端到端文件（文件清单照抄 .github/workflows/ci.yml）
GODOT_PATH=<同上> GODOT_MCP_E2E_L2=1 GODOT_MCP_MULTI_INSTANCE=1 npx vitest run --no-file-parallelism <16 个文件> --reporter=json --outputFile=coverage/e2e-report.json
# GDScript 编译门禁
GODOT_PATH=<同上> npm run check:gdscript
# CI check 作业里「Run vitest」之前的各步照 ci.yml 执行；其中 check:rules-sync 与 check:changelog-sync 两步要带 STRICT=1
```

处置后的验证（提交 `f91fe1ef` 加上声明面对齐的改动）：lint 0 错误（532 条警告）；全量 vitest 在 4.7.2 与 4.8-stable 上各 544 文件 / 8433 条通过（另有 103 条跳过；比修复前多 1 条，是新增的 `doctor` 用例）0 失败；CI 检查清单 20 项通过（两项严格模式都过）；GDScript 门禁两版各 41 个文件 errors=0；验证技能 `READY_FOR_SHIP tree=2cca49f4e585`。
