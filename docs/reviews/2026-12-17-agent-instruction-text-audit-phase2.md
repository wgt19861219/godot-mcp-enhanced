# agent 指令文本审计 Phase 2 独立审查（2026-12-17）

> 审查对象：分支 `chore/agent-instruction-text-phase2-20261217` 工作区（基点 `e464e203`，改动未提交）。
> 计划：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\docs\reviews\2026-12-16-agent-instruction-text-audit-phase1.md` §8。
> 审查包：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.superpowers\sdd\2026-12-16-agent-instruction-text-audit-phase1\`。
> 审查方式：只读；原始文件经 `git show e464e203:<路径>` 取到系统临时目录对照；不预设实现者声明为真，每条结论附 file:line。

## 总体判定：SHIPPED WITH NITS

核心改动成立、可提交，但有三条 Important 级别的 Nit 建议在提交前修掉（N1–N3），另有一项验收证据尚未闭环（全量 `npm test` 未在最终状态重跑）。

**成立的证据**：

- 冻结 diff 与 `git diff HEAD -M` sha256 一致（`56bc3feb…`，20 文件 +76/−325，8 个 100% rename）。
- 8 份规则 blob 哈希与基点逐份一致（`git hash-object docs/rules/*` 对 `git rev-parse e464e203:.claude/rules/*`），`.claude/rules/` 只剩 `godot-mcp-core.md`，`core.md` 未动。
- `scripts/check-rules-content-sync.mjs` 改为两目录并集 + 重名检查，无行为回归；变异检验四场景（正向 / drift / 重名 / 还原）结果与代码一致（`steps\mut-check.log`）。
- `STRICT=1 npm run check:rules-sync` 等共 26 项 check PASS（`checks-final\summary.txt`）。
- 5 个改读取路径的契约测试单跑 52 用例通过（审查者复跑）；`npm test` 首跑的 5 个失败文件正是这 5 个，原因均为 ENOENT 旧路径（`27-npm-test.log:2455-2506`），其余 538 文件 8390 用例绿。
- 字节报告（`steps\bytes-report.txt`）四行数字逐一复核吻合：agent 面 219,429 → 202,758；Claude Code 常驻 139,108 → 25,070（= core 23,572 + CLAUDE.md 1,498）；AGENTS.md 35,322 → 22,900。
- diff 中无 `# WA:` 行（§8.5 第 5 条）。
- 裁决 #3 的前提成立：Claude Code（`C:\Users\wgt\.claude\CLAUDE.md` 语言/路径/Obsidian 三段）、OpenCode（`C:\Users\wgt\.config\opencode\opencode.json:4-5` instructions 含 `~/.claude/CLAUDE.md`；`~/.config/opencode/AGENTS.md` 首段与「Obsidian 知识库」段明示共用 + 查映射表）、ZCode（`C:\Users\wgt\.zcode\AGENTS.md:13-14,103,187`）均覆盖；`D:\workspace\Obsidian\CLAUDE.md` 映射表含本仓库 → `GodotMCP/`。
- `ref-check.mjs` 审查者复跑通过（标题/分隔线前空行、围栏闭合、「」引用落标题、反引号路径存在、CLAUDE.md 索引节名与 AGENTS.md 标题逐字对应）。

**未闭环的验收证据**：§8.5 第 1 条要求「所有 CI 检查保持绿色」，`npm test` 只在修测试路径之前完整跑过一次（5 红），修后只单跑了那 5 个文件。改动面是纯路径替换，风险极低，但「全绿」的证据要等全量重跑。

---

## 逐维度结论

### 1. 验收标准 §8.5 五条

| # | 标准 | 结论 | 证据 |
|---|---|---|---|
| 1 | CI 全绿（尤其 `STRICT=1 check:rules-sync`、`check:tool-count`、`check:budget`、`check:changelog-sync`） | **部分满足，待闭环** | `checks-final\summary.txt:22` rules-sync PASS、`:10` tool-count PASS、`:9` token-budget PASS（8 warn / 0 error，与报告 §6.1「warn-only 基线」一致）、`:24` changelog-sync PASS；`:27` npm-test FAIL 为修路径前，修后只单跑 5 文件 |
| 2 | 每条被删内容满足机制覆盖 / 指针 / A 类之一；P1b 单独人工审 | 满足 | 见维度 2、3 |
| 3 | 冻结 diff 存档、人工审阅后才提交 | 满足 | 哈希一致；工作区未提交 |
| 4 | 前后各记一次 agent 面总字节与常驻字节（Claude Code 按 9 份规则全量计） | 满足 | `bytes-report.txt` 四行；before 常驻 139,108 = 136,036（9 份）+ 3,072（CLAUDE.md），after 25,070 = 23,572 + 1,498；`bytes-report.mjs:27-29` 口径与标准一致 |
| 5 | 不删 `# WA:` | 满足 | `git diff HEAD -M \| grep "WA:"` 为空 |

### 2. P1a 十项

机制声明逐条用仓库文件核实：

| # | 删除内容（原 AGENTS.md 行） | 三选一 | 核实结果 |
|---|---|---|---|
| 1 | 变更日志 L480-494 | A 类 | 成立；修订史在 `git log` 与 CHANGELOG |
| 2 | TL;DR 速查表 L34-48 | A 类 | 8 行中 7 行正文有对应节（语言 L76 / 红线 L26 / 验证方式 L60 / 不确定 L64 / commit L101 / 技术栈 L140 / 发版 L174）；「路径」行的唯一正文来源（路径规范节 L118-127）同时被 P1-13 删除——由全局配置承接，属计划内 |
| 3 | 命令清单 L213-261 | A 类 | `package.json` scripts 逐条存在：lint:41 / build / test:47 / test:coverage:49 / test:regression:51 / test:integration:59 / smoke:83 / build-matrix:64 / diff-matrix:65 / version-check:45 / check:budget:69 / inspector:61 / score:gate:53 / watch:63；「存量 warnings 533」在 L168 保留 |
| 4 | MCP 子系统速查表 L446-466 | A 类 | Claude Code 侧：`core.md` 有同款表（含「前提」列，也含 `recording_start` 过期名——分发面，不在本次范围）；其他客户端侧：`AGENTS.md:300` 一句话指针列了 5 份规则与各自内容。计划依据「与 CLAUDE.md 重复」在终态不成立（CLAUDE.md 也删了），但计划 §8.1 #4 已预见并建议并入一句话，实现者照做 |
| 5 | 测试策略 L416-431 → 2 行 | A 类 | `vitest.config.ts`：globals:10、testTimeout:15、include:25、阈值 76/67/80/77（:91-96）、覆盖率排除:78 均在；「~4% margin、持续超出应上调」在 `vitest.config.ts:81-82` 注释里，C 类判断未丢。Ruling 5 删第 3 行（MCP 工具验证）的理由成立：原 L431 与 L440-442 同义重复 |
| 6 | `.claude/verification-plan.md` | A 类 | 全仓引用仅审计报告自身 |
| 7 | 独立副本同步两处合一 | B 类 | `.github/workflows/ci.yml:96-97` `STRICT=1 npm run check:rules-sync`；`:88-89` `check-rules-version-bump.mjs`。`AGENTS.md:198-199` 保留了触发条件 |
| 8 | 教训订正 L305 → 1 句 | A 类 | `AGENTS.md:194` 保留结论（0.41.2 前只读 stdout 恒报 0 errors、缺陷已修、「改 addon 后必跑 check:gdscript」不变）；删的是 commit/回归 SHA 等历史细节 |
| 9 | TS 五条 L329-333 → 1 行 | B 类 | `eslint.config.js:11` no-explicit-any error / `:12` no-unused-vars error（`^_` 豁免）/ `:16` prefer-const error，范围 `src/**/*.ts`（:8）；`tsconfig.json` strict / noUncheckedIndexedAccess / module Node16（ESM `.js` 扩展名由 Node16 解析隐含强制）。原「零警告」对 `test/` 不成立（`eslint.config.js:106` 为 warn），新版「以配置为准」更准确 |
| 10 | 生成产物表 L384-389 → 指针 | B 类 | `ci.yml:32-35` diff-matrix；`:36-43` H-5（build-matrix + gen:tool-docs + `git diff --exit-code`）。措辞问题见 N10 |

P1a 十项全部成立。

### 3. P1b 三项

**#11 项目概述压缩（L172-208 → L137-144）**

对照原文，dashboard / web-gui / cli 三条叙述里不可从代码推出的约束全部保留：

- dashboard：「独立只读 CLI 进程」「无 HTTP、无写入、无 editor 连接」「**不得有影响 server 行为的设置项**」→ `AGENTS.md:142`。
- web-gui：「server 进程内嵌 HTTP+SSE 监控面 + 设置面板」「GUI 设置优先于客户端注入的 env」「`GODOT_MCP_UNRESTRICTED` 仍 env-only,不进 GUI」→ `AGENTS.md:142`。
- cli：「竞品研究易误判"enhanced 无客户端配置能力"」→ `AGENTS.md:143`。

删掉的是 A 类：目录/文件逐条描述、依赖版本号、15 个客户端名、12 个子命令名、批次历史号、`LogReader→Aggregator→render` 管线名、「清除恢复启动快照」（行为细节，可从 `src/core/user-settings.ts` 推出）。`addons/` 的分发约束在 `AGENTS.md:280`（生成代码边界）有原文。丢失一项方法论提示：`fast-check`（属性测试）在新 AGENTS.md 完全不提（原 L181、L416 两处）——见 N12。

**#12 CLAUDE.md 重写（3,072B → 1,498B）**

- 四块齐全（`CLAUDE.md:3` 红线 / `:11` 验证 / `:17` 节级索引 / `:27` 规则按需索引），`:1` 明示 AGENTS.md 不自动加载。
- 红线 5 条（`CLAUDE.md:5-9`）与 Non-Negotiables 对应：密钥 → `AGENTS.md:30-35`、危险命令 → `:37-46`、禁止编辑 → `:48-58`、验证方式 → `:60-62`、不确定就停 → `:64-72`。省略的是细节（`.env.example`、密钥不入 config、`chmod`/`dd`、`.git/`、IDE 配置、`DO NOT EDIT`、规则副本须同步、「路径不在仓库根」），「详见」指针到位，**未歪曲原意**。
- 验证 3 行（`CLAUDE.md:13-15`）与 `AGENTS.md:166-170`、`:190-192`、`:182` 一致。
- 索引表 5 行的节名与 AGENTS.md 标题逐字对应（`ref-check.mjs:81-88` 验证）。
- 问题：`:30` 触发条件过宽（N2）、`:31` 缺 engine-quirks 映射（N3）、索引漏「工具兼容性差异」节（N11）。

**#13 个人环境规则移出**

- 前提核实成立（见总体判定）。
- `AGENTS.md:71`「路径不在当前仓库根(`git rev-parse --show-toplevel`)之内」比原硬编码路径更准确，对外部贡献者不再误触发「停下问用户」。
- 影响：对不读全局配置的 agent（外部贡献者、Codex——`C:\Users\wgt\.codex\` 无 AGENTS.md，计划 §8.6 #3 前置已注明），绝对路径规范与「任务真相源 = GodotMCP/项目待办.md」两条个人工作流信息无处可寻；语言约束仍在但语气弱化（N5）。Codex 的前置在计划里已写明，属用户待决。

### 4. 裁决 #1–#5 落地

| # | 裁决 | 结论 | 证据 |
|---|---|---|---|
| 1 | 8 份移到 `docs/rules/`，只留 core.md；对账脚本读两目录；AGENTS.md:444 与 CLAUDE.md 改指针；不 bump | **落地，无遗漏读者** | 旧路径读者全仓排查：`src/` 中读 `.claude/rules` 的全部作用于目标项目 `projectPath`（`src/tools/get-context.ts:353`、`src/tools/project.ts:574,893`），不读本仓库；`test/` 中读本仓库副本的恰为被改的 5 个文件，其余 17 个引用是目标项目临时目录、`DETAILED_RULE_TEMPLATES` 键名或 mock（`test/tools/get-context.test.ts:208-219`、`test/scripts/check-tool-count.test.ts:31-32` 造 fixture 到临时目录）；`package.json` files（:24-35）既不含 `.claude/` 也不含 `docs/rules/`，npm 分发面无影响；`.claude/agents/*.md` 零引用；`.claude/skills/` 3 份派生 skill 引用文件名不带路径（分发产物，`CLAUDE.md:29` 补了路径索引）；`README.md:680` 说的是目标项目 CLAUDE.md；`scripts/check-tool-count.mjs:121` 读 core.md（未动）；`.cursor/` 仅 mcp.json.example。`check-rules-version-bump.mjs:17-18` 只监视 `rule-templates.ts` 与 `claudemd-builder.ts`，本次未触发，与「不 bump」一致 |
| 1 | 对账脚本行为 | **无回归** | 新版 `scripts/check-rules-content-sync.mjs:42-44,69-70,74-83`：目录不存在时返回空数组而非抛异常（原版 `readdirSync` 会崩，新版在「缺文件」处报问题后 STRICT exit 1，更友好）；模板对账取首个命中目录；重名时第二个出现被标记且第一个仍参与对账；`RULE_FILE_RE` 与原正则同值。变异检验 `steps\mut-check.log` 四场景与代码一致 |
| 2 | 精简版 CLAUDE.md + 节级索引，不自动加载 AGENTS.md | 落地 | 见维度 3 #12；1,498B ≤ 1.5KB |
| 3 | 个人环境规则移到全局配置，仓库只留通用表述 | 落地 | 4 处均改（`AGENTS.md:10-17` 删 / `:71` / `:76-79` / `:118-127` 删） |
| 4 | 5 个 reviewer agent 保留 | 落地 | `.claude/agents/` 5 文件 mtime 均为 Jul 5，未动 |
| 5 | 只订正 `instructions.md:16`，登 CHANGELOG，不 bump | 落地 | `src/instructions.md:16` 改「3D 同样受影响（非仅 2D）」与 core.md「Headless 截图限制」段一致；`CHANGELOG.md:9` 登一行；`rule-templates.ts` 未动 |

### 5. 新 AGENTS.md / CLAUDE.md 内部一致性

- **结构**：`ref-check.mjs` 自跑通过（AGENTS.md 311 行 / CLAUDE.md 31 行）；强制检查编号 1→8 连续（`AGENTS.md:168,169,170,182,186,190,198,204`）。
- **按名引用**：「独立副本同步约束」被 `AGENTS.md:55,144,207` 与 `scripts/check-rules-content-sync.mjs:152` 报错文案引用，Ruling 6 保留主干使引用全部有效；`:296`「完成前强制检查」§6 指向 `:190` 的第 6 条，编号未漂移。
- **指针一致性**：`AGENTS.md:5`（CLAUDE.md 是自动加载的精简版）、`:16`（Claude Code 不自动加载 AGENTS.md）、`CLAUDE.md:1`（AGENTS.md 不自动加载）三处口径一致。
- **CLAUDE.md:29** 括注「`core.md` 说的 `.claude/rules/` 指用户项目」：`core.md:16-17` 是仅有的两处 `.claude/rules/` 引用，且 core.md 作为分发副本不能改（改需 bump），括注是正确的补丁。
- **因本次改动变得不成立 / 过期的陈述**：N1（订正引入的新矛盾）、N6（`:178` 与 `:199` 说法不一致，既有但本次触碰）、N7（`:218` 悬空指针，本次只改路径）、N8（`:159` 旧路径示例）、N10（`:268` 对 `build/` 的措辞）、N13（`:5`「19 维」）。
- **事实订正 4 条**：`:24→:16` 订正但引入 N1；`:181` 删版本号 ✓；速查表过期名随表删除 ✓；`ci.yml:76` 新注释「未映射应为 0」与脚本实际输出一致（`checks-final\15-command-docs-drift.log`：「0 未映射(应为 0),64 GD docs 总计」）。

### 6. 对开发 agent 的行为风险

**OpenCode / ZCode（自动加载 AGENTS.md 22.9KB）**：风险低。所有 C 类红线、流程约束、架构判断完整在文件内；失去的 A 类由 `package.json` / eslint / tsconfig 承接；速查表降为一句话指针（`AGENTS.md:300`）；语言与绝对路径由各自全局配置覆盖（`~/.config/opencode/AGENTS.md`、`~/.zcode/AGENTS.md`）。对外部贡献者：N5。

**Claude Code（自动加载 CLAUDE.md 1,498B + core.md 23,572B）**：常驻从 139KB 降到 25KB，代价是 bridge / editor / ui / engine-quirks / recording 五份（合计 107,444B）不再常驻。具体风险：

- `CLAUDE.md:30`「用 MCP 工具前读 [五份]」触发条件过宽——开发本仓库时几乎每个动作都用 MCP 工具，agent 要么忽略这条（等同没有索引），要么每会话读 107KB（比原来常驻更费，常驻是一次性的）。计划 §8.6 #2 的意图是「用 Godot MCP 工具或改 `.gd`/`.tscn` 前读**哪份**规则」，实际写成了「读全部」。见 N2。
- `CLAUDE.md:31`「改 `.gd`/`.tscn` 前读 `godot-mcp-workflow-safe-edit.md`」——safe-edit.md 是操作 checklist（沙箱 / 确认令牌 / headless 改盘 / 验证），不含 engine-quirks「版本兼容与 parse-safe」段（EditorInterface 4.7 返 null、原生类虚函数禁 `super()`、新增 API 用 `.call()` + `has_method` 守卫）。这段是开发本仓库 `addons/**/*.gd` 最关键的引擎陷阱（654b162 先例）。CI `check:gdscript` 在 4.6.3 + 4.7.2 matrix（`ci.yml:127,214-217`）兜底 parse 期错误，运行时差异（`Engine.get_singleton` 返 null）不兜底。见 N3。
- 3 份派生 workflow skill 的 description 自动加载（safe-edit / verify-loop / bridge-e2e），提供第二通道。
- 计划 §8.6 末尾「观察 5～10 个会话，出现回退就把 engine-quirks 与 editor 挪回常驻」是合理缓解，但 N2/N3 应先修——否则观察到回退时分不清是「索引没用」还是「索引没写对」。

### 7. 测试面

- 5 个文件的读取路径修改正确：`test/bridge-feedback-batch-a5-contract.test.ts:66`、`test/cmp-9-bridge-call-method.test.ts:113`、`test/p1-gda-callable.test.ts:101`、`test/p4-batch.test.ts:14`（`resolve(__dirname, …)` 更鲁棒）、`test/scene-batch-b-contract.test.ts:40`。审查者单跑 5 文件 52 用例通过。
- 其余 `test/` 引用不受影响（目标项目临时目录 / 模板键名 / mock，见维度 4）。
- 未引入新问题。相对路径依赖 vitest cwd = 仓库根是既有写法；Ruling 3 诚实声明「日后再移位还会红」。
- 缺口：对账脚本的重名检查是新逻辑，无回归测试（Ruling 13）。`test/scripts/` 下有 7 个 check 脚本的测试先例（`check-tool-count.test.ts` 等），`check-rules-content-sync` 此前确无测试文件——Ruling 13 的事实陈述成立，但「scripts 的 check 脚本不写测试」不是本仓库惯例。代价声明诚实，按用户「测试时机熔断」规则可接受。

### 8. 其他发现

- **工作区 staged / unstaged 混合**：8 个 rename 与 1 个 delete 在 index（`git mv` / `git rm` 自动 stage），其余修改在工作区。提交时需 `git add -A` 或逐个 add，容易漏。操作提醒，非缺陷。
- **CHANGELOG** 只登 `instructions.md` 一行（裁决 #5 要求）；规则移位、AGENTS/CLAUDE 重写按 chore/docs 惯例未登，`check:changelog-sync` 检测的是 fix/feat/BREAKING commit，提交时用 `chore:` 即不被要求登记。与实现者「由用户定」一致。
- **`ci.yml:52` 注释**「rule-templates.ts vs .claude/rules/」位于 check-tool-count 步骤下，该脚本只读 `core.md`（`scripts/check-tool-count.mjs:121`，未移），注释仍准确，不是过期。
- **Ruling 12**：`ci.yml:76` 不写死「63 条」是对的，脚本实际输出 64 条（60 + 3 + 1）。

---

## Blocking Issues

无。

## Nits

### Important（建议提交前修）

**N1. `AGENTS.md:16` 事实订正引入表格内部矛盾。**
`AGENTS.md:16` 把 Claude Code「读 workspace 根 AGENTS.md」改为 ❌ 不自动加载，但同行表 `:19`「递归扫描子目录 AGENTS.md | ✅(就近优先)」与 `:20`「多层级 AGENTS.md 合并 | ✅」未改。Claude Code 既然不读根 AGENTS.md，不可能递归扫描子目录 AGENTS.md 或做多层级合并——三格逻辑上不能同时成立；`:18`「展开 `@import` / `@include` | ✅」同理对 AGENTS.md 不适用。原表在 `:24` 写 ✅ 时内部自洽（只是与实测不符），订正后反而自相矛盾。`progress.md`「发现但未动」第 4 条只说「未在 2.1.346 复测」，但问题不是复测，是订正要成组做。建议 `:18-20` Claude Code 列改为「不适用（不自动加载 AGENTS.md）」或「未实测」。

**N2. `CLAUDE.md:30` 触发条件过宽，「按需索引」不按需。**
「用 MCP 工具前读 `godot-mcp-engine-quirks.md` 及 `godot-mcp-{editor,bridge,ui,recording}.md`」= 用任何 MCP 工具前读五份共 107,444B。计划 §8.6 #2 落地要点写的是「用 Godot MCP 工具或改 `.gd`/`.tscn` 前读**哪份**规则」，意图是按任务映射。实际要么被忽略，要么比常驻更费。建议按操作类型拆分，例如：editor 实时操作 → `editor`；bridge / 运行时 → `bridge`；UI 布局 → `ui`；录制 → `recording`；改 `.gd` → `engine-quirks`「版本兼容与 parse-safe」+ `workflow-safe-edit`。`CLAUDE.md` 现 1,498B，加两行会超 1.5KB，但 ≤1.5KB 是目标不是硬约束。

**N3. `CLAUDE.md:31` 缺「改 `addons/**/*.gd` 前读 engine-quirks「版本兼容与 parse-safe」段」的映射。**
见维度 6。safe-edit.md 不含 parse-safe 知识；`AGENTS.md:296` 只要求改 `.gd` 后跑 `validate_scripts` + `check:gdscript`，不指向前置阅读。这是裁决 #1 落地后 Claude Code 面最可能回退的具体点。

### 一般

**N4. `AGENTS.md:199` 删掉 bump 命令指引后没给正确做法的指针；Ruling 7 代价低估。**
原文 L311 写 `npm version patch --no-git-tag-version`，Ruling 7 删掉它（项目记忆 `version-bump-discipline` 记录该命令会改锁文件），理由成立。但被 `check-rules-version-bump.mjs` 拦下的 agent 会看到 `scripts/check-rules-version-bump.mjs:92` 的文案「请 bump package.json version 后再提交规则模板改动：npm version patch --no-git-tag-version」——等于把 agent 推回同一个坑。Ruling 7 的代价写「agent 需自行查 bump 步骤」，实际是「agent 查到的是错误步骤」。建议 `:199` 补一个指针（如「bump 步骤见 CHANGELOG 最近一次 bump 先例」或 memory 名）。脚本文案本身是既有问题，不在本次范围。

**N5. `AGENTS.md:78` 语言约束语气弱化。**
原 L101-102「**必须始终使用简体中文回复**。**禁止**切换到英文…」→「回复与文档(含代码注释、错误与日志说明)用**简体中文**」。对本机三个工具，全局配置有强语气版兜底；对外部贡献者与不读全局配置的 agent，陈述句的遵从度低于强制句。裁决 #3 说「语言压成 2 行仓库约定」，压行数不等于去强制语气——「仓库约定」本身可以是「必须」。

**N6. `AGENTS.md:178` 与 `:199` 对 `check-rules-version-bump.mjs` 触发条件说法不一致（既有，本次触碰）。**
`:178`「批次涉及 `src/tools/rule-templates.ts` 或规则副本(`.claude/rules/`、`docs/rules/`)变更时,`check-rules-version-bump.mjs` 硬门禁强制 bump」——脚本只监视两个 TS 文件（`scripts/check-rules-version-bump.mjs:17-18`），改规则副本不会触发。`:199`「改了 `rule-templates.ts` 还须 bump 版本(`check-rules-version-bump.mjs` 拦截)」是准确的。C289 动作扩路径时保留了错误语义。`progress.md`「发现但未动」第 2 条已记录。

**N7. `AGENTS.md:218` 悬空指针（既有，本次只改路径）。**
「见 `docs/rules/godot-mcp-engine-quirks.md` 的 GDScript 规范段」——该文件无此段（`grep "GDScript 规范\|规范段\|官方风格"` 零命中）。C334 动作把旧路径换成新路径，指针仍悬空。`progress.md`「发现但未动」第 1 条已记录。

**N8. `AGENTS.md:159` `ALLOWED_PROJECT_PATHS` 示例是旧仓库路径（既有）。**
`"D:/GitHub/godot-mcp-enhanced"`——仓库已在 `D:\GitHub\godot-mcp-series\godot-mcp-enhanced`（`D:\workspace\Obsidian\CLAUDE.md:62` 映射表注明原路径「已随 D:\GitHub 重组失效」）。`progress.md`「发现但未动」第 3 条已记录。

**N9. `scripts/check-rules-content-sync.mjs:4,14` 头注释过期。**
仍写「`.claude/rules/godot-mcp-*.md` 与 `src/tools/rule-templates.ts`…是两份独立副本」「模板键↔.claude/rules/godot-mcp-*.md 文件名双向」。脚本本体已改为两目录（`:39-44`），头注释没跟上。

**N10. `AGENTS.md:268` 对 `build/` 的「漏跑由 CI 重生成后比对拦截」措辞不准。**
`build/` 在 `.gitignore`，CI 没有 committed 产物可比对；CI 是重新 build（`ci.yml:31`）后跑测试，过期产物问题在 CI 里「天然不出现」而非「被拦截」。对 `docs/capability-matrix.*` 该句成立（H-5 `git diff --exit-code`）。

**N11. `CLAUDE.md:17-25` 节级索引未覆盖「工具兼容性差异」节（`AGENTS.md:10`）。**
该节是对「修改 AGENTS.md 本身」的约束（不写 `@import`、ZCode 下死链）。Claude Code 改 AGENTS.md 的场景少，但索引声称「哪类任务读哪节」，漏一节就是不完整。

**N12. `fast-check`（属性测试）在新 AGENTS.md 完全消失。**
原 L181、L416 两处提到，新版项目概述只写 Vitest、测试策略压缩后也不提。A 类（`package.json` 有），但「属性测试」是方法论提示，与「TDD 鼓励」（`AGENTS.md:288`）同级。

**N13. `AGENTS.md:5`「按通用 AGENTS.md 模板 19 维重组」（既有，本次删 3 节后更不准）。**
删了 TL;DR / 路径规范 / 变更日志三节、合并了独立副本两节。「19 维」是 2026-07-22 初版的历史描述。

### 观察（不需动手）

**N14.** 全量 `npm test` 未在最终状态重跑（见总体判定）。
**N15.** 工作区 staged / unstaged 混合（见维度 8）。

---

## 对 15 条 Ruling 的评价

| # | 评价 | 理由 |
|---|---|---|
| 1 | 认同 | `AGENTS.md:123` 与 §8.5 #3 |
| 2 | 认同 | 代价已声明；补充：主检出有未提交改动期间，任何 stash/checkout 都有混入风险（操作层面） |
| 3 | 认同 | 必要；`grep -rn "readFileSync.*rules" test/` 可提前抓到这 5 个，不必等全量测试暴露 |
| 4 | 认同 | 两目录并集确实引入「靠前掩盖靠后」盲区，+2 行值得 |
| 5 | 认同 | 原 L431 与 L440-442 同义重复，核实成立 |
| 6 | 认同 | 三处按名引用 + 脚本文案依赖，主干保留是对的 |
| 7 | **部分认同** | 删 `npm version patch` 指引的理由成立；但代价低估——被拦 agent 会按 `check-rules-version-bump.mjs:92` 文案走回错误做法，应补正确做法指针（N4） |
| 8 | 认同 | core.md 有同款表含前提列；三层架构表（`AGENTS.md:231-236`）也有 Editor/Bridge 的运行前提 |
| 9 | 认同 | 必要且准确 |
| 10 | 认同 | 报告本身把目录清单归 A 类；`addons/` 约束在 `:280` 有原文 |
| 11 | 认同 | core.md「脚本编辑」节与 safe-edit skill description 都有 `search_and_replace` 提示 |
| 12 | 认同 | 脚本输出 64 条，与 `ci.yml:76` 新注释一致 |
| 13 | **部分认同** | 「此前无测试文件」成立；但 `test/scripts/` 有 7 个 check 脚本测试先例，「不写测试」不是本仓库惯例。重名检查作为新逻辑只有一次性变异检验、无回归保护。代价声明诚实，按用户「测试时机熔断」规则可接受 |
| 14 | 认同 | 审查者能读到；代价（清理忽略目录时丢）已声明 |
| 15 | 不评价 | 流程决定 |

---

## 值得进 memory 的工程教训

1. **事实订正要成组做**：改一张表的一格前，检查同表其他格是否依赖它。`AGENTS.md:16` 把「读根 AGENTS.md」改 ❌ 后，`:19-20` 的「递归扫描 / 多层级合并 ✅」在逻辑上不可能成立——订正一行制造了新的自相矛盾。
2. **「按需索引」的触发条件必须按操作类型细分**：「用 X 前读全部 N 份」在实践中等于没有索引，或者比常驻更费。写索引时每条映射应是「做 A → 读 a」，不是「做任何事 → 读全部」。
3. **删「错误做法」要同时给「正确做法」指针**：删掉 `npm version patch` 指引是对的，但 CI 脚本的报错文案仍推荐它，被拦的 agent 会照文案走回坑里。删指引时顺手查报错文案。
4. **规则副本移位的三处同步面**：对账脚本、测试读取路径、agent 面指针。测试读取路径靠全量测试暴露才发现——`grep -rn "readFileSync.*rules\|join(.*'rules'" test/` 能提前抓到。
5. **`git rev-parse <ref>:<path>` 对不存在路径会把参数原样打到 stdout 并返回非零**，`||` fallback 会把两段输出拼进同一变量，导致哈希比对误报 DIFF。比对时 `git rev-parse` 与 `git hash-object` 各自独立取值，或直接看 `git status` 的 `R` 相似度（100%）。
6. **分发面与仓库自用面分开核对**：`package.json` files 不含 `.claude/` 与 `docs/rules/`，npm 包不受规则移位影响；但 Claude Code 常驻面、CI 对账、测试读取是自用面，三处都要动。`core.md:16-17` 作为分发副本不能改，用 `CLAUDE.md:29` 括注补丁是正确做法。
7. **全量测试在修路径后必须重跑才算「全绿」证据**：单跑修复的文件只证明「修好了」，不证明「没弄坏别的」。改动面是纯路径替换时风险极低，但验收标准要的是证据不是推断。

---

## 实现者回应（2026-12-17）

逐条对仓库核实后处置如下。修复一轮完成；除下表所列，没有其他改动。

| 编号 | 是否成立 | 处置 | 证据 |
|---|---|---|---|
| N1 | 成立 | 已修：兼容性表 Claude Code 列的 @import / 递归扫描 / 多层级合并三行改「—(见注)」，表下加注——只实测了根文件不加载，其余三项未实测、按不适用处理 | `ref-check.mjs` 新增「兼容性表不得自相矛盾」检查：修前报 3 处，修后通过 |
| N2 | 成立 | 已修：`CLAUDE.md` 规则按需索引改为按操作类型映射（`launch_editor` → editor、`game_*` → bridge、`ui_*` → ui、`runtime(record_*)` → recording；结果反常、无报错却不生效 → engine-quirks） | `CLAUDE.md`「规则按需索引」节 |
| N3 | 成立，细节订正 | 已修：改 `addons/`、`src/scripts/` 的 `.gd` 前读 editor **与** engine-quirks「版本兼容与 parse-safe」段。审查意见把「原生类虚函数禁 `super()`」归在 engine-quirks，实际在 `docs/rules/godot-mcp-editor.md:97`；parse-safe 段在 `docs/rules/godot-mcp-engine-quirks.md:79`。两份都指 | 同左 |
| N4 | 成立 | 已修：第 7 项补「bump 做法见上方『发版前额外门禁』的例外条款与 CHANGELOG 最近一次定版条目（不改动 `package-lock.json`）」 | `CHANGELOG.md` 0.41.4 段写明「不改动 `package-lock.json`」 |
| N5 | 成立 | 已修：语言约束恢复「必须始终用简体中文」 | `AGENTS.md`「语言」节 |
| N6、N7、N8、N13 | 成立 | 2026-12-17 **未修**（既有问题，列入台账「延后未修」待用户定）；**2026-12-18 已修**，见文末「延后项处置（2026-12-18）」 | 见文末 |
| N9 | 成立 | 已修：对账脚本头注释两处改为不带路径的表述 | `scripts/check-rules-content-sync.mjs:4,14` |
| N10 | 成立 | 已修：「漏跑由 CI 重生成后比对拦截」只挂在 capability-matrix 后，`build/` 不再带这句 | `AGENTS.md`「分发产物与独立副本边界」节 |
| N11 | 成立 | 已修：节级索引补「改 `AGENTS.md` → 工具兼容性差异」；`ref-check.mjs` 增加「索引不得漏节」检查 | 修前报漏，修后通过 |
| N12 | 成立 | 已修：技术栈补 `fast-check`（属性测试） | `AGENTS.md`「项目概述」节 |
| N14 | 成立 | 全量 `npm test` 在最终状态的重跑结果见台账「最终验收」一节 | `.superpowers\sdd\2026-12-16-agent-instruction-text-audit-phase1\progress.md` |
| N15 | 观察 | 不动手。提交时注意：8 个重命名与 1 个删除在索引里，其余修改在工作区 | — |

**对两条 Ruling 异议的回应**

- Ruling 7：接受「代价低估」，已按 N4 补指针。对账脚本同目录的 `check-rules-version-bump.mjs:92-96` 报错文案仍推荐 `npm version`，属既有问题，未动，已列入台账（2026-12-18 已修，见文末「延后项处置」）。
- Ruling 13：接受「本仓库有给 check 脚本写测试的惯例」这一事实订正。仍未新增测试：给对账脚本写测试要先给脚本加可注入的仓库根；「`.claude/rules/` 只留 core.md」的布局锁会挡住报告 §8.6 预留的回退路径（把 engine-quirks、editor 挪回常驻）。作为延后项交用户定。

**因修复新增的裁决**

- `CLAUDE.md` 终稿 1,677B，超出报告自定的 1.5KB 上限 177B；多出的正是 N2、N3、N11 的内容。

**修复后的状态**（数字由脚本输出）

- `AGENTS.md` 23,285B / 313 行；`CLAUDE.md` 1,677B / 30 行。
- Claude Code 每会话常驻 139,108 → 25,249B；agent 面总量 219,429 → 203,322B。
- 冻结 diff 20 个文件，+82 / −330，8 个 100% 重命名，与 `git diff HEAD -M` 逐字节一致，无 `# WA:` 被删。

---

## 延后项处置（2026-12-18）

用户裁决：N7 删括注、N8 换当前仓库路径；修完开分支提交并快进合并进本地 master。分支 `docs/agents-deferred-nits-20261218`。

| 项 | 改动 | 依据 |
|---|---|---|
| N6 | `AGENTS.md`「发版前额外门禁」例外条款改为：改了模板源 `src/tools/rule-templates.ts` 或 `src/tools/claudemd-builder.ts` 时门禁强制 bump，规则副本经 `check:rules-sync` 须与模板源逐字同步；第 7 项补上 `claudemd-builder.ts` | 脚本的 `TEMPLATE_FILES`（`scripts/check-rules-version-bump.mjs:16-19`）只列这两个文件 |
| N7 | `AGENTS.md` 代码风格节删掉指向不存在段落的括注，只留「遵循 Godot 官方风格指南」 | `docs/rules/godot-mcp-engine-quirks.md` 的标题里没有 GDScript 规范段 |
| N8 | `AGENTS.md` 开发命令节示例改为 `D:/GitHub/godot-mcp-series/godot-mcp-enhanced` | — |
| N13 | `AGENTS.md` 开头删掉「按通用 AGENTS.md 模板 19 维重组」 | — |
| 报错文案 | `scripts/check-rules-version-bump.mjs` 不再推荐 `npm version`，改为「手改 `package.json` 的 version → `npm run version-sync` → CHANGELOG 定版段与 README 版本行」，并指向 AGENTS.md 的例外条款 | 变异检验：干净树 exit 0；给 `src/tools/rule-templates.ts` 追加一行后 exit 1 并输出新文案 |

验证（数字由命令输出）：

- `ref-check.mjs` 结构自检通过（`AGENTS.md` 313 行 / `CLAUDE.md` 30 行）。
- `git grep` 查「19 维」「旧仓库路径」「GDScript 规范段」「`npm version patch --no-git`」在 `AGENTS.md` 与脚本中零命中。
- `npx eslint scripts/check-rules-version-bump.mjs` 0 errors，1 条既有 warning（第 79 行 `no-useless-assignment`，不是本次引入）。

没做的：

- 没有另派独立审查：修法来自本审查的既定结论，改动是 4 处文字订正加 1 处报错文案。
- `src/tools/rule-templates.ts` 头注释（第 4–8 行）仍把规则副本写在 `.claude/rules/`，2026-12-17 移位后已过期；改它会触发版本门禁，留到下一次 bump 时一并改。
- 对账脚本的回归测试与布局锁（Ruling 13 / 19）仍待用户定。
