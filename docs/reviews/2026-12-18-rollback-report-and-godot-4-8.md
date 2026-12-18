# 独立审查：project_replace 回滚失败保留备份 + CI 矩阵加 Godot 4.8 + 规则库补 4.8 变化并定版 0.41.5

- 审查对象：分支 `feat/rollback-report-and-godot-4-8` 相对 `origin/master`（7ab7490a）的 3 笔提交
  - `cb529f0c` fix(script): `project_replace` 回滚失败时保留备份并在报文点名
  - `a12c9182` ci: `godot-matrix` 矩阵加入 Godot 4.8-stable
  - `ff648a28` chore(release): 规则库补 Godot 4.8 变化并定版 0.41.5
- 审查日期：2026-12-18
- 审查方式：静态审查（`git show` / Read / Grep）+ 轻量命令取证（vitest 两文件、四项同步检查、探针日志与证据日志核对、迁移指南 git 读取、下载地址 HEAD 请求）。**未跑全量测试，未跑任何会启动 Godot 的命令，未改动任何被跟踪文件。**
- 实际运行过的命令与结果见文末附录。

---

## 总体判定

**SHIPPED WITH NITS**（无 BLOCKING / 无 IMPORTANT；4 条 NIT，均不阻断合并）

---

## A. 回滚逻辑的正确性

**结论：逻辑正确，未发现仍会静默丢原件的新路径；报文与实际状态相符。**

### A-1 catch 分支主流程逐项核对

文件：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\src\tools\script\project-replace.ts:160-207`

- **记账范围正确**：回滚循环只遍历 `[0, renamedCount.value)`（`:168`）——这段文件的目标已被换入（Step 3 `:156-159` 逐个 rename 后才 `renamedCount.value++`），原件只剩 `.bak`，正是需要回滚的集合。`[renamedCount, N)` 区间的目标仍持有原件（换入未发生），它们的 `.bak` 在 `:189-192` 清掉是正确行为，不丢数据。
- **回滚失败两层兜底**：`bak → target` 失败时先试改名 `<target>.rollback-failed.bak`（`:174`），同名存在则 `.1.bak`、`.2.bak` 递增（`:175`，`existsSync` 探测，不覆盖既有文件）；连改名都失败则 `kept = bak` 并加入 `keepInPlace`（`:179-180`），清理循环 `:190` 对其跳过。两层兜底都不会静默删除唯一原件。
- **计数准确**：`restoredCount = renamedCount.value - rollbackFailed.length`（`:193`）——循环内每个文件恰好归入「还原成功」或 `rollbackFailed` 二者之一，无重复、无遗漏。
- **`keepInPlace` 用 Set 存 bak 绝对路径**：每个 pendingWrite 的 filePath 互不相同（`scanDir` 每个目录项只 push 一次，`:44-53`），Set 键无碰撞风险。
- **`.tmp` 清理无副作用**：回滚失败文件的 `.tmp` 是替换后内容，删掉不损失数据（`:186-188`）。

### A-2 报文与实际状态一致性

`:194-200` 三个分支逐条核对：

- 全部还原成功（`rollbackFailed.length===0` 且 `renamedCount>0`）：`"Rolled back N file(s); all originals restored."` —— 与状态相符（每次 `renameSync(bak, target)` 成功即还原）。
- 一个都没换入（`renamedCount===0`，即 Step 1/2 就抛错）：`"No target file was replaced."` —— 相符。
- 有回滚失败：`"M file(s) could NOT be restored (each target now holds the replaced content; the original is kept at the backup path shown)"` —— 相符：回滚 rename 抛错时目标必然仍是替换后内容（Windows rename 原子，抛错即未改动），原件在 `backup` 路径。列出 `relOf(target) -> relOf(backup)`，上限 20 条并附 `"... and N more"` 溢出计数（`:199-200`）。
- **`suggestion` 两种分支文案**（`:201-205`）：改名成功分支写 "*.rollback-failed.bak ... not touched by later runs"（实测成立，见 A-3 与测试）；原地保留分支写 "Backups still named .bak ... the next run of this tool on the same file deletes them - restore them first"（如实披露，见 A-4）。两种单独发生时文案均准确。
- 报文经 `opsErrorResult('ATOMIC_WRITE_FAILED', msg, { suggestion })`（`src/core/shared/errors.ts:55-63`）携带结构化 `suggestion` 字段，签名匹配。

### A-3 与残留清理（:106-123）的交互——改名保留的备份确实安全

残留清理只删 `pw.filePath + '.bak'` 与 `+ '.tmp'` 两个**精确拼接**路径（`:116-117`）。`<target>.rollback-failed.bak` 不等于 `target + '.bak'`，不会被下次运行的清理删掉。测试 `test/script-project-replace-rollback.test.js:165-169` 用第二次真实 `project_replace` 实证：改写同一文件后 `a.gd.rollback-failed.bak` 仍持有原件。提交说明「保留的备份不在工具自己清理的 .bak/.tmp 命名空间里」成立。

### A-4 原地保留的 `.bak` 与下一次运行——已如实披露，但有一个值得知道的细节

回滚失败且改名也失败时，备份仍叫 `<target>.bak`。下一次对同一文件执行 `project_replace`（非 dry-run）时：

1. 残留清理（`:114-123`）在**写入门禁（FileGuard/沙箱扫描，`:129-136`）之前**执行，无条件把 `<target>.bak` 删掉——即使这一批最终被沙箱拒绝、一个字节都没写，原件备份也已经没了。删除的唯一痕迹是报文里的 `Cleaned residuals: ...`（`:229`）。
2. 这一风险在 `suggestion`（`:204`）与 CHANGELOG `[0.41.5]` 里都**如实写明**（"the next run of this tool on the same file deletes them - restore them first"；CHANGELOG 同句披露）。按审查委托的要求核对：**报文有如实说明**。

因此不算缺陷，但注意「下一次运行先清理后门禁」的顺序让披露的风险比字面略宽（连失败的运行也会删）。该顺序是既有代码（M-4 收窄时定下的），本笔提交只是让一个新场景落到它上面——记 NIT-2。

### A-5 边界情况核对

- **编号递增**：`for (let n = 1; existsSync(kept); n++)`（`:175`）——`.rollback-failed.bak`、`.1.bak`、`.2.bak` 依次探测，有洞会填洞（无害），不会死循环，不会覆盖。测试 `test/script-project-replace-rollback.test.js:189-202` 覆盖「不覆盖更早那份」。
- **原地保留分支**：`keepInPlace` 跳过清理，测试 `:172-187` 覆盖。
- **路径分隔符**：报文路径用 `relOf`（`:66`）原样输出，Windows 显示反斜杠，测试断言用 `join()` 构造、与实现同源同平台，Linux/Windows 双端一致。
- **20 条上限**：`slice(0, 20)` + 溢出计数，逻辑正确（无专用测试，见 B-3）。
- **`relOf` 的相对路径计算**：`absPath.slice(p.length + 1)` 假定 `project_path` 不带尾部分隔符。`validatePath = resolvePath`（`src/core/path-utils.ts:40-43`）对**已是绝对路径的输入原样返回**——用户传 `project_path = "D:\proj\"` 时 `join` 出的子路径比 `p` 多出一个字符，`relOf` 会截出 `gd` 这样的残缺路径。这是**既有缺陷**（`changedFiles` 列表 `:103` 同样受影响），但本笔提交让该缺陷新落到一条「照着这个路径把备份拷回去」的恢复关键报文上——记 NIT-1。

### A-6 旧实现对照（确认修复真实生效）

旧实现（`git show origin/master:src/tools/script/project-replace.ts` 的 catch 分支）为 `try { renameSync(...) } catch { /* best effort */ }` + 随后无条件清理所有 `.bak`（含回滚失败那份）+ 报文只写 `Rollback attempted for N files.`。对照之下：回滚失败 → `.bak` 被删 → 目标留替换后内容、原件丢失，且报文无任何点名。本笔提交三层（保留备份 + 报文点名 + suggestion）均针对性补上。**未发现仍可能丢原件的新路径**（A-4 披露路径除外，该路径旧实现同样存在且更糟）。

---

## B. 测试是否真的钉住行为

**结论：三条新用例都能在回退到旧实现时失败；mock 正确；断言以文件系统状态为主、报文为辅，强度足够。**

文件：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\test\script-project-replace-rollback.test.js`

### B-1 逐条「红绿」判定（静态推演旧实现行为）

1. **「keeps the backup and names it in the error」**（`:131-170`）：旧实现下 `a.gd.rollback-failed.bak` 不会存在（`.bak` 被无条件清理）→ `:155 existsSync` 失败；报文无 `could NOT be restored` → `:144` 失败；第二次运行断言 `:169` 也失败。**必红**。断言覆盖了内容双向（目标含 `new_name()` `:154`、备份含 `old_name()` `:156`）与未换入文件原样（`:158`）、普通 `.bak`/`.tmp` 清干净（`:159-161`）——关键状态无遗漏。
2. **「keeps an unrenamable .bak in place」**（`:172-187`）：旧实现下 `a.gd.bak` 被清理 → `:180` 失败；suggestion 缺失 → `:186` 失败。**必红**。
3. **「numbers the preserved backup」**（`:189-202`）：旧实现无 `.rollback-failed.1.bak` 产生 → `:200` 失败；且 `:199` 断言更早那份内容逐字不变（`toBe('EARLIER ORIGINAL\n')`），防覆盖语义被钉死。**必红**。

（审查约束不允许改树重跑旧实现，以上为 diff 对照推演；三条新用例随本笔提交通过实测，见附录命令 2。）

### B-2 mock 正确性

- `vi.mock('fs')` + `vi.hoisted` 中转（`:35-46`）：`vi.mock` 工厂执行早于模块顶层语句，经 `_fsReal` 保存真实 `renameSync`、getter 按需放行，模式正确。源文件从 `'fs'` 具名导入（`project-replace.ts:4`），与 mock 目标模块一致。
- 故障注入选择器按归一化后缀匹配（`:76-92`）：只拦 `b.gd.tmp→b.gd`（触发批量失败）、`a.gd.bak→a.gd`（回滚失败）、`blockBackupRename` 时拦 `a.gd.bak→任意`（含 `→.rollback-failed.bak` 兜底改名——已核对 `a.gd.bak` 后缀匹配先于目标判断，兜底改名确实被拦）。其余改名走真实实现，保证文件系统状态真实。注入面精确，无误伤。
- executor 与 validation 的 mock 沿用既有模式（`:8-28`），与本用例无关。

### B-3 弱断言/覆盖缺口（均 NIT 级）

- 报文分支 `"all originals restored"`、`"No target file was replaced"`、20 条溢出计数 `"... and N more"`、混合场景（同一批里既有改名成功又有原地保留时 suggestion 只显示原地分支文案）——均无测试。逻辑已静态核对正确（A-2/A-5），缺的是回归钉子。
- A-4 披露的「原地 `.bak` 被下一次运行删除」行为也没有专门用例钉住（测试 1 只实证了改名保留那份**不被删**的反面）。
- `:147-148` 对 suggestion 只断言非空字符串（用例 1）；用例 2 补了内容断言（`restore them first`），可接受。

---

## C. CI 改动

**结论：合法、与既有条目同构、无漏改点。**

文件：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\.github\workflows\ci.yml:220-222`

- **YAML 合法性**：新增条目与既有两行（`:214-219`）键结构完全一致（`name`/`url`/`bin`），缩进对齐，`matrix.include` 列表项合法。
- **资产名与下载地址形式**：`https://github.com/godotengine/godot/releases/download/4.8-stable/Godot_v4.8-stable_linux.x86_64.zip` 与 4.6.3/4.7.2 两行同构。审查时对该 URL 发 HEAD 请求实测 **HTTP 200**，重定向后的 attachment 文件名确认就是 `Godot_v4.8-stable_linux.x86_64.zip`（见附录命令 8）。
- **timeout-minutes**：`timeout-minutes: 20`（`:211`）是 **per-job**（每个矩阵条目独立计时），矩阵加一行不摊薄既有条目的预算；步骤集与既有两行完全相同，无需调整。
- **漏改点排查**：以矩阵专属版本号 `4.6.3` 和作业名 `godot-matrix` 在 `src/ test/ scripts/ .github/ docs/ README.md AGENTS.md` 全量反查，命中均为注释/测试夹具/历史实测记录，无枚举 CI 矩阵版本而需同步的地方；`docs/reviews`、`docs/superpowers`、`docs/plans` 按委托约定不算。`check` job 的 `check-e2e-l2-coverage` 对账与版本无关。
- **分支保护**：若 GitHub 仓库设置把 `Godot 4.6.3`/`Godot 4.7.2` 设为必需检查，`Godot 4.8` 这一行要手动加进必需检查列表——仓库内无法核实分支保护配置，CHANGELOG `[0.41.5]` 行为变化第 3 条已如实挂出此注意事项（这不是代码缺陷，是部署侧提醒）。

---

## D. 规则内容的事实准确性

**结论：两条新增条目逐项对照官方迁移指南全部吻合；9 个 PR 号全部正确；「实测」标注均有探针证据支撑；未发现把没测过的东西写成实测。**

文件：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\rollback-report-and-godot-4-8\docs\rules\godot-mcp-engine-quirks.md:85-86`（`src/tools/rule-templates.ts` 同文，双副本一致性见 D-3）

### D-1 「★ Godot 4.8 变化」条目逐项对照指南（`upgrading_to_godot_4.8.rst`，git 读取）

| # | 规则条目 | 指南依据 | 判定 |
|---|---------|---------|------|
| ① | Alt+Enter（macOS Ctrl+Cmd+F）、action `ui_toggle_fullscreen`、关闭键 `display/window/size/enable_toggle_fullscreen_shortcut`（GH-39708） | Input 节 note，三者逐字对上 | ✅ |
| ② | `Image.compress`/`compress_from_channels` 的 `astc_format`→`profile`、官方标 GDScript 不兼容（GH-115003） | Rendering 表两行，GDScript Compatible 列 ❌ | ✅ |
| ③ | 脚本不能继承自己的内部类、按路径继承 `extends "res://..."`（GH-121171） | GDScript 节 note | ✅ |
| ④ | `Node3D._enter_world`/`_exit_world` 移除、改用 NOTIFICATION_*（GH-111504），「未公开文档的」 | 3D 节 note，原文即 "undocumented" | ✅ |
| ⑤ | `ClassDB.can_instantiate` 不再认脚本全局类名、改用 `ProjectSettings.get_global_class_list`（GH-123379） | Core 节 note | ✅ |
| ⑥ | 主屏改 dock、`get_editor_main_screen` 弃用且不再返回真正主屏、`ScriptEditor` 父类 `PanelContainer`→`EditorDock`、旧插件只在最标准写法下可用（GH-113051） | Editor 表 + Editor 节 note，逐项对上 | ✅ |
| ⑦ | `GDScriptTextDocument` 三方法移除、「从未实现的桩」（GH-114533） | GDScript 表 + note（"stubs that were never implemented"） | ✅ |
| ⑧ | `res://android/build` 目录结构、`GodotApp.java` 与 `res` 挪到 `dataLib/src/main/`（GH-123574） | Android 节 note | ✅ |
| ⑨ | C# 最低 .NET 10 与 VS 2026（GH-123738） | .NET/C# 节 note | ✅ |
| 其余 | GH-122751 / GH-124378 / GH-121487 | GDExtension / Rendering / Input 三节 note | ✅ |

「实测」标注逐项对探针（`PROBE_RESULT` 行）核对：

- ① `has_action_ui_toggle_fullscreen`：4.7.2 `false` / 4.8 `true`，键值 `alt+Enter`（keycode 4194309）——「4.7.2 没有这个 action，4.8 默认启用（实测）」成立。
- ② `Image.compress args`：4.7.2 `astc_format` / 4.8 `profile`——「实测参数名已变」成立。
- ③ 4.8 探针 stderr 第 3-7 行有 `Parse Error: Could not find base class "Inner"` 与 `Failed to load script ... Parse error`，4.7.2 日志无任何解析错误——「4.8 解析期报 Could not find base class（实测，4.7.2 可加载）」成立。
- ⑤ `can_instantiate_ProbeGlobal`：4.7.2 `true` / 4.8 `false`；`class_exists_ProbeGlobal` 两版均 `false`——与条目逐字一致。
- ⑥ `ScriptEditor_parent`：`PanelContainer`→`EditorDock`；`has_get_editor_main_screen` 两版 `true`——「方法还在（实测）」成立。
- ⑦ 三个 `has_*`：4.7.2 全 `true` / 4.8 全 `false`——移除实证。（「从未实现的桩」出自指南 note，非探针范围，措辞未超出指南。）
- ⑥⑦等条目中**没有**标「实测」的子句（如 ④⑧⑨ 及「其余条目」）均只转述指南，未越界标注。

条目 ⑤ 里「本项目的 `engine.class_info` 与 headless 实例化都先过 `ClassDB.class_exists`，不受影响」另经源码核实：headless 实例化先 `class_exists` 再 `can_instantiate`（`src/scripts/godot_operations.gd:425→433`）；`engine.class_info` 同样先过 `class_exists` 才取 `can_instantiate` 字段（`addons/godot_mcp_server/commands/engine_commands.gd:90→94`），且该字段只作信息透出、不作实例化门。**说法成立。**

### D-2 「4.8 编辑器新建项目的三个默认值」条目

- 三个键名与默认值变化（`auto_focus_strategy`→Balloon GH-120631、`ignore_joypad_on_unfocused_application`→true GH-120399、`multi_bounce_occlusion/enabled`→true GH-115426）与指南 Changed defaults 节三条 note 逐字对上；「升级上来的项目不变」对应指南三处 "**newly created** projects" 的限定，**没有把新建项目默认值误写成全员行为变化**。✅
- 「实测（2026-12-18）：project.godot 没写这三个键的项目在 4.8 上读到的仍是旧值（0 / false / false），带不带 config/features 的 4.8 标记都一样」：4.8 探针 settings 段读数 `auto_focus_strategy=0`、`ignore_joypad=false`、`multi_bounce_occlusion=false`；`gd48probe-4.8-feat.log`（带 features 标记的项目）读数完全相同。**实测说法成立。**
- 影响描述（焦点走向按相邻控件位置 / Forward+ SSAO 或 AO 贴图观感变化）均为指南原文措辞的忠实转述。✅

### D-3 双副本一致性

`STRICT=1 npm run check:rules-sync` 通过：9 个模板与 `.claude/rules/`、`docs/rules/` 双向对账一致 + 事实对账（action 引用 ⊆ 运行时 enum；端口 ∈ GD 常量范围）。`docs/rules/godot-mcp-engine-quirks.md` 与 `src/tools/rule-templates.ts:1166-1167` 两条新增内容目视同文（对账脚本归一化换行/版本行后判定一致）。frontmatter description 补的三个关键词（`4.8 升级迁移 全屏快捷键 新建项目默认值`）与新增内容对应。✅

### D-4 探针工具侧观察（非本笔提交缺陷）

4.8 探针 JSON 的 `inner_inherit_loads: true` 单看会误读为「4.8 仍可加载」——实际是 `load()` 对 parse 失败的脚本仍返回非 null 的残缺对象，规则条目 ③ 的证据在 stderr 而非这个键。建议后续探针把该键改为「load 返回值可 `new()` 且无 stderr 错误」的复合判据，或在键名上体现。不影响本笔提交的规则内容正确性。

---

## E. 定版与变更记录

**结论：四项检查全绿；CHANGELOG 与 README 引用的全部数字与证据日志一致；版本六处同步到位。**

- **检查命令**：`node scripts/version-sync.mjs --check` → `✓ 版本元数据一致 (0.41.5)`；`node scripts/check-rules-version-bump.mjs` → `✓`（跳过逻辑正常）；`npm run check:changelog-sync` → `✓ 2 个待检 commit 均已登记`；`STRICT=1 npm run check:rules-sync` → OK（见 D-3）。
- **版本六处同步**：`package.json`、`manifest.json`、`server.json`、`addons/godot_mcp_server/plugin.cfg`、`src/scripts/mcp_bridge.gd:25`（`BRIDGE_SCRIPT_VERSION`）、`Dockerfile:9` 均 0.41.5，grep 实证。
- **CHANGELOG `[0.41.5]` 数字核对**（`CHANGELOG.md` 该段）：
  - 「未改动代码全量 544 文件 / 8426 条 0 失败」↔ `wt-baseline-4.8b.log`：`Test Files 544 passed | 18 skipped`，`Tests 8426 passed | 103 skipped`。✅
  - 「最终树两版各 544 文件 / 8429 条 0 失败」（`ff648a28` 提交说明）↔ `wt-final-4.7.2.log` 与 `wt-final-4.8.log`：两份均 `544 passed` / `8429 passed | 103 skipped`。✅（8426→8429 的 +3 恰为 `cb529f0c` 的 3 条新用例，数字链自洽。）
  - 「16 个 E2E 文件 182 条中 180 过 / 0 失败 / 2 跳过，4.7.2 同结果」↔ `e2e-local-4.8.json` / `e2e-local-4.7.2.json`：两份均 `numTotalTests 182 / numPassed 180 / numFailed 0 / numPending 2`。✅
  - 「check:gdscript 41 个文件 errors=0（两版）」↔ `wt-gdscript-final-4.7.2.log` / `wt-gdscript-final-4.8.log` 尾行 `errors=0 warnings=0`，且 `coverage/gdscript-report.json` 的 `files: 41`、`errors: 0`。✅
  - `[0.41.5]` 段引用的 commit 哈希 `cb529f0c`、`a12c9182`、`e6243394`、`81596360` 均存在且主题相符（后两个是 master 上已落地、收编进本版的前置修复）。
  - 「收编 [Unreleased] 四条已落地条目」与 diff 相符（四条移入、`(计划中)/(已收口)` 遗留清单保留在 Unreleased）。
- **README 版本表新行**（`README.md:913`）：引用的 8426 / errors=0 / 180 过 0 失败 / `ws` 8.21.0→8.23.3 / 「支持矩阵声明仍是 4.5–4.7」「不增删工具/action」均与上述证据及 diff 相符。「新建项目的三个默认值只对 4.8 编辑器新建的项目生效」的概括与指南一致。
- **报文文案变更的兼容提示**：CHANGELOG 行为变化第 1 条明确写了「靠文本匹配旧报文的客户端或脚本需要跟着改」；全仓 grep 确认旧文案 `Rollback attempted` 无残留消费点（仅 CHANGELOG 历史叙述里出现）。✅

---

## 发现清单

| 级别 | 发现 | 位置 |
|------|------|------|
| NIT-1 | `relOf` 按 `p.length + 1` 截相对路径，`project_path` 带尾部分隔符时（`resolvePath` 对绝对路径输入原样返回）报文路径残缺——既有缺陷，但本笔让它落到「照着拷贝恢复」的关键报文上，建议 `relOf` 改用 `path.relative` 或入口归一化掉尾分隔符 | `src/tools/script/project-replace.ts:66`、`src/core/path-utils.ts:40-43` |
| NIT-2 | 原地保留的 `.bak` 在下一次运行时于**写入门禁之前**被残留清理删掉（连最终被沙箱拒绝、零写入的运行也会删），删除痕迹只有成功报文里的 `Cleaned residuals`——suggestion 与 CHANGELOG 已如实披露风险，属可接受残余面；可考虑把残留清理挪到门禁之后或在删除备份路径时给独立 warning | `src/tools/script/project-replace.ts:114-123`（清理先于 `:129-136` 门禁） |
| NIT-3 | 四个报文分支缺回归钉子：`all originals restored`、`No target file was replaced`、20 条溢出计数、混合场景 suggestion（只显示原地分支文案，改名保留的那部分文件拿不到 "not touched by later runs" 的安抚句）；以及「原地 `.bak` 被下次运行删除」这一已披露行为无用例钉住 | `src/tools/script/project-replace.ts:194-205`、`test/script-project-replace-rollback.test.js` |
| NIT-4 | 探针 JSON 的 `inner_inherit_loads` 键在 4.8 上读 `true`（`load()` 对 parse 失败脚本仍返回残缺对象），单看会误读；规则条目证据实际在 stderr。建议探针改复合判据 | `C:\Users\wgt\AppData\Local\Temp\comp-20261218\gd48probe-4.8.log`（stderr 第 3-7 行 vs JSON 键） |

无 BLOCKING、无 IMPORTANT。

已知的三个既有问题（`ATOMIC_WRITE_FAILED` 未登记错误码注册表——本次测试运行输出中再次复现该 warn；启动 Godot 的测试摘掉夹具 autoload 行；README/规则库支持矩阵 4.5–4.7 为有意不改）均按委托确认为既有状态，不计入发现。

---

## 附录：实际运行的命令与结果

1. `git log --oneline origin/master..HEAD` / `git status --short` / `git show <hash>` ×3 —— 3 笔提交与委托清单一致，工作树干净（审查前）。
2. `npx vitest run test/script-project-replace-rollback.test.js test/script-project-replace.test.js` —— **2 文件 / 12 用例全过**（792ms，未启动 Godot）；输出中复现既有 warn「ATOMIC_WRITE_FAILED 未登记注册表」。
3. `STRICT=1 npm run check:rules-sync` —— OK：9 模板与双副本对账一致 + 事实对账通过。
4. `node scripts/version-sync.mjs --check` —— ✓ 版本元数据一致 (0.41.5)。
5. `node scripts/check-rules-version-bump.mjs` —— ✓（规则模板本轮未再变更，跳过）。
6. `npm run check:changelog-sync` —— ✓ 2 个待检 commit 均已登记。
7. `git -C D:/GitHub/godot-ecosystem/godot-docs show HEAD:tutorials/migrating/upgrading_to_godot_4.8.rst` —— 全文读取，D-1/D-2 逐项对照依据。
8. `curl -sI -L "https://github.com/godotengine/godot/releases/download/4.8-stable/Godot_v4.8-stable_linux.x86_64.zip"` —— HTTP 200，attachment 文件名与矩阵 `bin` 一致。
9. 探针/证据日志核对（grep + `python -I` 读 JSON）：三份 `gd48probe-*.log` 的 `PROBE_RESULT` 与 stderr；`wt-baseline-4.8b.log`（544/8426）、`wt-final-4.7.2.log` 与 `wt-final-4.8.log`（544/8429）、`e2e-local-4.8.json` 与 `e2e-local-4.7.2.json`（182/180/0/2）、`wt-gdscript-final-*.log`（errors=0）+ `coverage/gdscript-report.json`（files=41）。
10. 源码反查：`can_instantiate` 调用点两处均先过 `class_exists`；旧文案 `Rollback attempted` 无残留消费点；`4.6.3`/`godot-matrix` 全仓反查无漏改枚举。

## 未能核实

- GitHub 分支保护是否已把矩阵作业设为必需检查（仓库外配置，CHANGELOG 已挂提醒）。
- Linux runner 上 4.8 条目的首跑结果（提交说明已声明「以 CI 为准」，属委托范围内的已知开放项）。
- B-1 的「旧实现必红」为 diff 对照推演，未在旧实现上实际重跑（审查约束禁止改树）。

---

## 审查后处置（实现方补记，2026-12-18；不是审查人的结论）

- **NIT-1 已修**（commit `06b34c3f`）：`relOf` 与「跳过的目录」一处改用 `path.relative`。补回归用例 `keeps full relative paths when project_path ends with a separator`，先红后绿——旧实现下报文是 `  cripts\a.gd -> cripts\a.gd.rollback-failed.bak`（1 条失败 / 6 条通过），修复后涉及 `project_replace` 的 10 个测试文件 336 条通过。
- **NIT-3 已补**（同一笔）：回滚全部成功的报文、`project_path` 带尾部分隔符、超过 20 条的溢出计数三条用例；首条用例补「一个目标都没换入」的断言。混合场景的 suggestion 文案与「原地 `.bak` 被下一次运行删除」仍没有专门用例。
- **NIT-2 不改**：残留清理先于写入门禁是既有顺序，风险已在 `suggestion` 与 CHANGELOG 里写明；是否调整顺序留给维护者。
- **NIT-4 不改**：说的是不入库的临时探针脚本。
- **对「未能核实」第 3 条的补充**：B-1 的第 1 条用例在实现未改时实际跑过一次，失败点就是旧报文（`Rollback attempted for 1 files.`）；第 2、3 条没有在旧实现上重跑。
- **验证时遇到的**：提交 `06b34c3f` 之前，验证技能的选测里 `test/editor-fallback-integration.test.js` 失败 1 次，即 `docs/flaky-watchlist.md` 的 FLAKY-008（path A，第 137 行）；单跑 6 次均通过，已在观察名单里补一条复发记录。再跑一轮，4 项全过。
- **审查之后追加的一笔（2026-12-18 晚，未再送审）**：维护者决定把 Godot 4.8 列为正式支持范围，定版 0.41.6。改动是把支持范围声明里的「4.5–4.7」全部改成「4.5–4.8」：`README.md`、`README.en.md`、`AGENTS.md`、`server.json`、`Dockerfile`，以及规则双副本 `docs/rules/godot-mcp-engine-quirks.md` 与 `src/tools/rule-templates.ts` 里的两处；生成物按流程重生成，没有手改。编辑器层在本机实测过：按 `.github/workflows/editor-e2e.yml` 的方式，把 5 个编辑器端到端测试文件逐个放进独立进程跑（真 GUI 编辑器 + 插件），4.8-stable 与 4.7.2 都是 17 条全过、0 跳过。这一笔落在独立审查之后，没有再送审。没有动的三项：`editor-e2e.yml` 每日工作流仍只跑 4.7.2；`docs` 工具用的离线 API 快照仍是 4.7；GitHub 仓库简介在仓库之外。
- **第二轮独立审查（同日晚，另一位审查方）**：[`2026-12-18-rollback-report-and-godot-4-8-r2.md`](2026-12-18-rollback-report-and-godot-4-8-r2.md) 覆盖全分支 7 笔，判定 IMPORTANT ISSUES——上面这笔清理漏了 `src\cli\doctor.ts` 的版本判定（4.8 仍被判「未验证兼容」）和若干文档里的范围残留。处置记录在该文档末尾。
