# 独立审查：agent 指令文本审计 Phase 1 盘点报告

- 审查对象：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\docs\reviews\2026-12-16-agent-instruction-text-audit-phase1.md`（902 行；快照 `HEAD e464e203`，2026-12-08，v0.41.4）
- 审查日期：2026-12-17
- 审查方式：**独立实测复核**。逐项对照仓库文件、脚本、CI 配置，并从报告附录提取 D-1/D-2/D-3 脚本重跑；审查期间未改动任何仓库文件，仅本文件为新增。
- 局限：Claude Code 2.1.346「9 份 rules 全量注入」这一单机单版本观察无法复现，采信报告自陈并维持其 §9.1 的边界声明；遥测为持续增长数据，重跑数字只增不减（报告 §2.3 已声明）。

---

## 总体判定

**SHIPPED WITH NITS**（6 项，其中 1 项为机制现状事实错误、1 项为风险口径低估需在 Phase 2 动手前订正；主体数据全部通过复核，不推翻 §8.6 五项裁决方向与 P1/P2 字节估算）。

---

## A. 复核通过项

| 维度 | 复核结果 | 证据 |
|------|---------|------|
| 快照与工作区 | 通过 | `git rev-parse --short HEAD` = `e464e203`（2026-12-08，v0.41.4）；工作区仅 2 个 untracked（被审报告 + `test/e2e-symlink-routing-probe.test.ts`） |
| 体量与行数 | 通过（逐项吻合） | `AGENTS.md` 35,322B/494 行、`CLAUDE.md` 3,072B/43 行、`src/instructions.md` 2,412B/30 行、`.claude/verification-plan.md` 2,693B/62 行、`src/tools/rule-templates.ts` 139,272B/1,247 行；9 份 rules 合计 136,036B；两份 skills 各 7 份共 15,704B 且逐字节一致；5 份 agents 8,486B；合计 219,429B |
| 规则 frontmatter | 通过 | 8 份 `alwaysApply: false`，仅 `godot-mcp-core.md` 为 `true` |
| 关键行号引用 | 通过 | `src/instructions.md:16`「3D 不受影响」vs `.claude/rules/godot-mcp-core.md:147` / `src/tools/rule-templates.ts:161`「3D 同样受影响」；`AGENTS.md:24` 兼容性表；`AGENTS.md:181` Vitest `^4.1.11` vs `package.json:104` `^4.1.12`；`AGENTS.md:455` / `CLAUDE.md:24` `recording_start`；`AGENTS.md:480-494` 变更日志停更至 2026-10-14 而 `AGENTS.md:305` 含 2026-11-26 |
| 附录 D-2（A/B/C 字节分类） | 通过（数字完全一致） | 重跑输出 `A=15,805 (41.2%) / B=3,181 (8.3%) / C=19,408 (50.5%) / 合计 38,394`，与报告 §5.1 / 附录 A 一致；P1a 12,562B、P1b 6,000B、P1 合计 18,562B≈18.6KB、A+B=18,986B 亦一致 |
| 附录 D-1 / D-3（遥测） | 通过（基线吻合） | 13 份 jsonl、9 会话、工具调用 91,233,562B；docs Read=34/写改=79、`AGENTS.md` Read=18/Edit=4/来自 3 会话、`MEMORY.md` Edit=62（报告 58，已注明随会话增长）、Godot MCP 工具 1 个会话共 7 次（`script`×4 `confirm_and_execute`×3）；Skill/subagent_type 表基线一致。增量属日志增长，不构成错误 |
| 机制核验 | 通过 | `scripts/` 16 个 `check-*.mjs` + `build/capability/diff-matrix.js` + `build/scoring/check-gdscript.js` = 18 个 check 程序；`scripts/check-rules-content-sync.mjs:39` 硬编码 `.claude/rules`；`ci.yml` 含 H-5 生成文档漂移门禁（`build-matrix` + `gen:tool-docs` + `git diff --exit-code`）、token-budget warn-only（`ci.yml:44-49`）、env-isolation advisory（`continue-on-error: true`，`ci.yml:98-103`）、`STRICT=1` 的 rules-sync/changelog-sync；`check:gdscript` 本步 exit 0、阻断经 `score:gate`；本机 `core.hooksPath` 指向不存在目录；`C:\Users\wgt\.codex` 无 `AGENTS.md` |
| 个人环境/知识库事实 | 通过 | `D:\workspace\Obsidian\CLAUDE.md:62` 映射表指向 `GodotMCP/`；`C:\Users\wgt\.zcode\AGENTS.md` 存在且含语言/路径/Obsidian 规则 |

---

## B. 需订正项

### B-1【高】`skills` 同步现状：「CI 与测试均无校验」不成立

- 位置：报告 §0 第 5 条（第 17 行）、§6.2 第 1 行（第 365 行）。
- 事实：
  - `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\test\skills\skill-builder.test.ts:122-132` 已有 DRY 一致性测试，断言 `.claude/skills/<name>/SKILL.md` 与 `buildAllSkills()` 结果严格相等，覆盖 3 份派生 + 3 份手写共 6 个 skill。
  - `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\test\skills-handwritten-sync.test.ts:13-20` 断言 `skills/game-wizard/SKILL.md` 与 `.claude/skills/game-wizard/SKILL.md` 逐字节一致。
  - CI 的 vitest 步骤会收集并执行这些测试（`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\vitest.config.ts:24-46` 的 `unit` project `include: ['test/**/*.test.{js,ts}']`，排除列表不含 `test/skills/` 与 `test/skills-handwritten-sync.test.ts`）。
- 真实剩余缺口：`skills/` 分发目录下前 6 份 skill 没有与 `buildAllSkills()` 的 DRY 校验（`test/cli/skills.test.ts:78-86` 只检查名称存在），CI 也没有 `build:skills && git diff --exit-code` 门禁——改 `rule-templates.ts` 后忘重生成，`.claude/skills/` 会被单测拦住，`skills/` 仍可能静默过期。
- 建议：§6.2 改为「`.claude/skills/` 6 份有单测 DRY 校验；`skills/` 6 份无新鲜度校验，CI 无 `build:skills && git diff --exit-code` 门禁」；§0 第 5 条与 §3.2 机制表（第 223 行）同步修正。

### B-2【中】`check-command-docs-drift.mjs` 覆盖范围过期

- 位置：报告 §6.1 第 349 行「是（一期仅覆盖 debug + engine 工具组）」。
- 事实：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\scripts\check-command-docs-drift.mjs:24` 注释已写明「从一期 7 method(debug+engine)扩充到全 63 条映射(GD docs 64)」；实测映射表 63 条：debug 10、engine 4、scene 8、editor 3、animation_track 3、animation 1、animtree 5、particles 5、nav 5、validation 4、testing 2、ui 8、asset 5。
- 根因：报告沿用了 `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.github\workflows\ci.yml:76` 的过期注释（该注释本身也建议顺手订正为全量覆盖）。
- 建议：改为「全 63 条映射覆盖」，对应结论从「覆盖到的部分可删说明」改为「相关说明可删」。

### B-3【中】§0 第 5 条与 §6.2 内部口径不一致

- 位置：报告第 17 行 vs 第 361-369 行。
- 事实：§0 称「仍是机制缺口的只有 skills 生成新鲜度 与 Commit 规范」，§6.2 列了 5 项（skills、Commit、模块级 setter 上限 26 个、完成前必登 memory、plan 落地后第三方审查文档）。
- 建议：§0 改为「已机制化的主要门禁……；仍存在的机制缺口见 §6.2（其中成本较低可直接补的是 `skills/` 分发目录新鲜度与 Commit 规范）」。

### B-4【低】§4.4 第 3 行：`nav_create_region` 可核实，且漏列 `material_read`

- 位置：报告第 258 行。
- 事实：`nav_create_region` 字面确未在 `docs/capability-matrix.json` 命中，但它是 `nav` 工具 action `create_region`；同为「工具前缀_action」而非工具名的还有 `material_read`（`material` 工具 action `read`）；`particles_create`、`tilemap_read`、`ui_build_layout`、`dev_loop` 亦是。表内唯一真工具名是 `animation`。报告已承认表头「入口工具」不准确，但漏了 `material_read`，`nav_create_region` 可给出明确结论而无需留「未进一步核对」。

### B-5【低】附录 D-2 行段标签错位

- 位置：报告第 776-779 行。
- 事实：`[151, 154, 'Commit 规范·节标题', 'C']` 实际覆盖 `AGENTS.md` L151 空行、L152 `### 规则`、L154 `subject 用祈使句…`（一条规则）；`[155, 156, 'Commit 规范·可 lint 的两条', 'B']` 对应 L155 长度 ≤72 / L156 type 前缀英文，二者本身正确，但 L154 被错归进「节标题」C 类。因段边界总字节不变（1,267B），不影响 §5.1 汇总；建议修正标签与边界，避免 Phase 2 按行删除时误判。

### B-6【低】§4.3 / §0 第 3 条「≈100%」措辞偏强

- 位置：报告第 15 行、第 242 行。
- 事实：`CLAUDE.md` 26 条非空条款（剔除标题/分隔线/引用行）中只有 5 条在 `AGENTS.md` 正文逐字出现，其余为压缩改写、去反引号后的表格行或换行差异；语义高度重复成立，但「重复度≈100%」字面偏强。括号内「同文或近逐字对应」已作限定，建议正文改为「高度重复（语义对应，多为压缩改写）」。

---

## Blocking Issues

无。B-1 为事实错误但不阻断 Phase 2 方向，建议在 Phase 2 动手前先订正报告。

---

## Nits

1. 报告使用本机绝对路径（§9.1 已自陈「提交上游前统一替换」）——保留即可。
2. 报告自陈的「Claude Code 2.1.346 单机单版本实测 9 份 rules 全量注入」无法在本次审查复现，采信为已知边界；Phase 2 迁移规则前应按 §9.1 对目标客户端补实测。
3. `ci.yml:76` 注释仍写「一期覆盖 debug + engine 工具组」，与脚本实际覆盖不符；建议作为独立文档订正顺手修掉。

---

## 验证方式与证据

1. 用 node（UTF-8）读取被审报告与仓库文件，逐项比对字节数、行数、frontmatter、关键行号引用；统计 `CLAUDE.md` 条款与 `AGENTS.md` 的逐字匹配率（26 条非空条款中 5 条逐字命中）。
2. 从报告附录提取脚本并重跑：`C:\Users\wgt\AppData\Local\Temp\opencode\D-1.mjs`（遥测）、`D-2.mjs`（A/B/C 字节分类）、`D-3.mjs`（Godot MCP 工具统计）；D-2 输出与报告 §5.1 / 附录 A 完全一致，D-1/D-3 与报告 §7 基线一致。
3. 用 node 脚本解析 `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\docs\capability-matrix.json` 的 46 个工具与 action 枚举，核实 `recording_start` / `nav_create_region` / `material_read` 等入口名。
4. 核对 `scripts/check-command-docs-drift.mjs` 映射表条数与分组（63 条），核对 `vitest.config.ts` 的 include/exclude、`test/skills/skill-builder.test.ts:122-132` 与 `test/skills-handwritten-sync.test.ts:13-20` 的断言。
5. 核对 `.github/workflows/ci.yml`、`scripts/check-rules-content-sync.mjs:39`、`git config core.hooksPath`、`C:\Users\wgt\.codex` 与 `D:\workspace\Obsidian\CLAUDE.md:62`。

---

## 值得记进 memory 的工程教训

1. **报告引用 CI 注释前必须回查脚本本体**：`ci.yml:76` 的过期注释（「一期仅覆盖 debug+engine」）被原样带进报告 §6.1，而 `scripts/check-command-docs-drift.mjs:24` 早已扩充到全 63 条映射——注释与实现漂移时以脚本为准。
2. **下「测试无校验」断言前先 grep `test/`**：报告 §6.2 漏掉 `test/skills/skill-builder.test.ts:122-132` 的 DRY 一致性测试与 `test/skills-handwritten-sync.test.ts` 的双副本一致测试，把「`skills/` 分发目录无校验」夸大成「CI 与测试均无校验」。

---

## 修订复核（2026-12-17）

报告作者已按本审查订正 `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\docs\reviews\2026-12-16-agent-instruction-text-audit-phase1.md`（现 905 行，65,653B），复核确认 6 项全部闭合：

| 项 | 复核结果 |
|---|---|
| B-1 | §0 第 5 条、§4.1、§5.3、§6.2、§8.3 已改为「`.claude/skills/` 有单测 DRY 校验；缺口只在 `skills/` 分发目录 6 份」；P2 第 1 项改为把 `skill-builder.test.ts:127` 断言扩到 `skills/`（CI 门禁可选） |
| B-2 | §6.1 第 349 行改为「全 63 条映射；`ci.yml:76` 注释已过期」；`ci.yml:76` 列入 §8 先行事实订正（第 476 行），仓库文件未动 |
| B-3 | §0 第 5 条已改为指向 §6.2 |
| B-4 | §4.4 第 3 行补全：12 个具名入口只有 `animation` 是工具名，`nav_create_region` / `material_read` 为「工具名_action」合写，`recording_start` 唯一既非工具也非 action |
| B-5 | 附录 D-2 行段拆为 `[151,153]` 节标题、`[154,154]` subject 语气与句号、`[155,156]` 可 lint 两条；重跑更新后的脚本输出与改前一致：`A=15,805 / B=3,181 / C=19,408，合计=38,394`，`AGENTS.md` 行段合计=35,322 |
| B-6 | §0 第 3 条与 §4.3 改为「语义高度重复」并给出逐字命中数。报告同时列出两个口径（24 条里 3 条 / 独立审查 26 条里 5 条）；经复核，本审查原口径未剔除 2 条表格分隔行（`\|---\|`），作者口径更精确，结论一致 |

- 全文已无「无校验 / 无新鲜度 / 一期仅覆盖」等旧表述；工作区仍为 3 个未跟踪文件（审计报告、本审查文档、symlink 探测测试），`ci.yml` 无 diff。
- 残留 nit：`D:\workspace\Obsidian\GodotMCP\开发日志\2026-12-16 agent 指令文本审计 Phase 1 盘点.md:43` 的待办仍写「P2 机制：skills 新鲜度（CI 复用 H-5 做法）」，与更新后的 P2 第 1 项（扩 DRY 断言、CI 门禁可选）略有出入，可顺手改。
