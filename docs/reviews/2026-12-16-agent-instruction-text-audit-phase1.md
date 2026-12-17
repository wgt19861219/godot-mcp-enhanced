# agent 指令文本审计 · Phase 1 盘点报告

> 审计对象：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced`
> 快照：HEAD `e464e203`（2026-12-08，v0.41.4）
> 报告日期：2026-12-16（同日按审查意见修订；2026-12-17 完成 §8.4 五项裁决，见 §8.6）。修订内容见 §11
> 状态：Phase 1 完成。Phase 2 已于 2026-12-17 执行（分支 `chore/agent-instruction-text-phase2-20261217`；执行结果见 `docs/reviews/2026-12-17-agent-instruction-text-audit-phase2.md`）。本报告正文记录的是执行前的盘点与裁决，执行后的回填见 §11 末行
> 说明：关键文件引用使用本机绝对路径；正文中的 `package.json`、`CHANGELOG.md`、`docs/tools/` 等为仓库内通用名称简称。若提交上游，可统一替换为仓库相对路径。

---

## 0. 执行摘要

1. 本仓库面向 agent 的文本总量约 **219KB**（219,429B，1KB=1000B；不含会话记忆目录、`.superpowers/`、`.claude/worktrees/` 等工作产物），其中 `.claude/rules/` 占 **136KB**（136,036B），是绝对大头。
2. 真正的**常驻成本**集中在三处：`AGENTS.md` 35.3KB（OpenCode/ZCode 自动加载；Claude Code 不自动加载，遥测中被手动 Read 18 次）；`src/instructions.md` 2.4KB（每次 MCP 客户端连接都下发）；**Claude Code 下全部 9 份规则 136KB**——实测 Claude Code 2.1.346 会话启动即全量注入，`alwaysApply` 不是开关（§2.5）。
3. `CLAUDE.md` 四节内容与 `AGENTS.md` 语义高度重复：四节都有对应，但逐字命中的很少（24 条非空条款里只有 3 条，其余是压缩改写或标点全半角不同）。它只有 3.1KB，成本不高，但形成第二份需要同步维护的副本。
4. 按行段估算（脚本生成，附录 D-2），`AGENTS.md + CLAUDE.md` 中 **A 类（复述代码/配置）约 15.8KB（41%）、B 类（可机制化）约 3.2KB（8%）、C 类（不可压缩判断）约 19.4KB（51%）**。
5. 仓库已有 **18 个 check 脚本**，规则双副本、工具数、token 预算、SSOT 参数、生成文档漂移、覆盖率阈值等都已机制化；仍存在的机制缺口见 §6.2，其中补起来便宜的是 `skills/` 分发目录的新鲜度与 Commit 规范。
6. 9 个 Claude Code 会话的遥测显示：仓库自有 7 个 skill 的 Skill 调用为 **0**，5 个 reviewer agent 中仅 `headless-reviewer` 被调度 **1 次**，其余 4 个为 0。它们更像**产品分发资产**，而非仓库日常开发指令。
7. Phase 1 结论：优先做 **P1**（约 −18.6KB：纯删除/指针化 −12.6KB，压缩与移出 C 类 −6.0KB）；P2 空间很小（约 −0.3KB）。**收益最大的一项不在删字节的账上**：8 份非 core 规则移出 `.claude/rules/`，Claude Code 每会话常驻从 136KB 降到 23.6KB。五项议题已于 2026-12-17 裁决（§8.6），尚未执行。

---

## 1. 审计目标与边界

### 1.1 目标

把仓库中面向 agent 的非结构化文本，按「是否复述代码 / 是否可机制化 / 是否是不可压缩判断」分类，为后续迁移与删除提供依据。核心问题不是「文档写得好不好」，而是：

> **这段文字删掉之后，agent 的行为会不会变差？如果不会，为什么还要付这份上下文成本？**

### 1.2 审计范围（in scope）

| 类别 | 具体对象 |
|---|---|
| 根指令 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\AGENTS.md`、`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\CLAUDE.md` |
| 规则 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules\` 下 9 份 markdown |
| 技能 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\skills\` 与 `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\skills\` 各 7 份 `SKILL.md` |
| 子代理 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\agents\` 下 5 份定义 |
| MCP 指令 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\src\instructions.md` |
| 一次性文档 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\verification-plan.md` |

### 1.3 审计范围（out of scope）

- `C:\Users\wgt\.claude\projects\D--GitHub-godot-mcp-series-godot-mcp-enhanced\memory\`：Claude Code 会话记忆的工作产物（不在仓库内），不是稳定指令。
- `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.superpowers\`：计划/进度草稿。
- `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\`：worktree 重复副本。
- `node_modules/`、`build/`、`coverage/`、`test-output/`、`tmp/`。
- `docs/` 下的产品文档与 `docs/tools/` 自动生成文档：它们是审计的**证据面**，不是本轮删除对象。

### 1.4 分类标准

| 类别 | 定义 | 处置 |
|---|---|---|
| **A** | 复述代码、类型、配置、目录结构、工具清单，或与 git/CHANGELOG 重复 | 直接删除；必要时留一行指针 |
| **B** | 可以被 lint / 类型 / 测试 / CI 检查替代 | 先补机制，机制生效后删除文字 |
| **C** | 不可压缩的判断、经验知识、安全保险、流程约束 | 仅在足够精炼时保留；精炼不等于删除 |

> **补充维度「环境绑定」**：有的规则不属于 A/B/C 任一类的删除对象，但只在特定机器或特定用户配置下成立（vault 路径、工作区路径红线、绝对路径规范、全局配置镜像）。它要回答的是「该不该留在共享的仓库文件里」，而不是「压到几行」，单列为裁决议题（§8.4 #3，已裁决，见 §8.6）。

### 1.5 阶段划分

| 阶段 | 内容 | 状态 |
|---|---|---|
| Phase 0 | 快照与基线 | 已完成 |
| Phase 1 | 盘点、分类、机制覆盖映射 | **本报告** |
| Phase 2 | 机制迁移 + 删除，冻结 diff 供人工审 | 已执行（2026-12-17） |
| Phase 3 | 配对双盲消融：≥4 任务 × ≥5 重复，A 全量 / B 仅领域 / C 最简根指令 | 未开始 |
| Phase 4 | 独立评判模型打分，产出记分卡 | 未开始 |

> Phase 3 的预注册规则：**「不可区分 = 删」**；同时为安全/保险类规则设豁免——低概率高损失的规则不因消融无差异而删除。

### 1.6 设计取舍（相对原始提示词的修正）

| 原始做法 | 风险 | 本方案 |
|---|---|---|
| 先删后测 | 毁掉基线，删除效果无法归因 | Phase 1 冻结基线；Phase 2 只做有机制覆盖或明确重复的删除；Phase 3 再做消融 |
| 1–2 个任务 × 3 次重复 | 统计功效不足，噪声大于信号 | ≥4 个任务 × ≥5 次重复，配对双盲 |
| 统一「不可区分 = 删」 | 系统性删除低概率高损失的保险规则 | 预注册保险规则豁免：安全红线、密钥、危险操作确认不参与删除判定 |
| 单一评判 | 评分偏差与风格偏好 | 独立评判模型，只对去标识产物打分 |
| 直接改仓库 | 无法人工复核 | Phase 2 产出冻结 diff，逐条人工审阅后才提交 |

---

## 2. 取证方法

### 2.1 快照

| 项 | 值 |
|---|---|
| HEAD | `e464e203` |
| 提交日期 | 2026-12-08 |
| 提交主题 | `chore(release): 同步规则双副本与安全编辑技能并定版 0.41.4` |
| 工作区状态 | 仅 1 个未跟踪测试文件 `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\test\e2e-symlink-routing-probe.test.ts`（视为用户工作，未触碰）；本报告自身同为未跟踪文件 |

### 2.2 文件盘点

- 使用 PowerShell 递归读取 markdown 文件大小与行数。
- 排除 `node_modules`、`build`、`coverage`、`test-output`、`tmp`、`.git`、`.claude/worktrees`。
- 对 `AGENTS.md` 按**行段**切分并逐段归类（行段表与脚本见附录 D-2）；行段首尾相接，合计等于磁盘字节数 35,322B。
- 对 `.claude/rules/` 读取 frontmatter，记录 `alwaysApply` 与 `description`。

### 2.3 会话遥测

**数据源**：`C:\Users\wgt\.claude\projects\D--GitHub-godot-mcp-series-godot-mcp-enhanced` 下的 `.jsonl` 会话日志。

**统计口径**：

- 只统计 `Read` / `Write` / `Edit` / `MultiEdit` 工具调用中的 `file_path`（下文 R/W/E/ME 即四者的次数）。
- 只保留仓库根下与 agent 面相关的路径（`AGENTS.md`、`CLAUDE.md`、`.claude/rules|skills|agents`、`skills/`、`src/instructions.md`、`.claude/verification-plan.md`）。
- 排除 `.claude/worktrees/` 下的重复副本；子代理转录（`isSidechain`）不计。
- 另统计 `docs/` 下的读与写/改、`Skill` 工具的 `skill` 参数、`Task` / `Agent` 工具的 `subagent_type`，以及每个会话 Read `AGENTS.md` 的次数。
- 脚本见附录 D-1，输出与 §3.1、§7 各表一一对应。

**样本**：13 份日志，其中 9 份含工具调用，约 90MB（修订会话内复跑；样本随会话进行持续增长，复跑数字只会不小于本文）。

**局限**：

- 只覆盖 Claude Code（2.1.346）；OpenCode / ZCode 的会话不在这些日志中。
- 工具调用计数不等于「内容被模型阅读」：自动注入的内容（`CLAUDE.md`、全部 rules、MCP instructions）不会有 Read 记录；缓存命中、系统提示拼装也无法从日志区分。
- 9 个会话仍是小样本，不能据此单独判定文件无用。
- 日志可能被轮转或清理，历史窗口不完整。

### 2.4 复现命令

```powershell
# 快照
git -C "D:\GitHub\godot-mcp-series\godot-mcp-enhanced" rev-parse --short HEAD
git -C "D:\GitHub\godot-mcp-series\godot-mcp-enhanced" status --porcelain

# 文件体量
Get-ChildItem "D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules" -File |
  Select-Object Length, Name
```

```text
# 遥测（脚本见附录 D-1，存为 agent-surface-telemetry.mjs）
node agent-surface-telemetry.mjs "C:\Users\wgt\.claude\projects\D--GitHub-godot-mcp-series-godot-mcp-enhanced"

# AGENTS.md 行段字节与 A/B/C 合计（脚本见附录 D-2，存为 agent-surface-bytes.mjs）
node agent-surface-bytes.mjs "D:\GitHub\godot-mcp-series\godot-mcp-enhanced\AGENTS.md" "D:\GitHub\godot-mcp-series\godot-mcp-enhanced\CLAUDE.md"
```

### 2.5 规则注入实测（Claude Code）

初稿把 `alwaysApply` 当成加载开关，并据此认为只有 `core.md` 可能常驻。这一前提已实测，结果相反：

- **方法**：在 Claude Code 2.1.346 的会话里直接看启动上下文（不调用任何工具）。
- **结果**：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules\` 下 9 份规则**全文**都在启动上下文里（逐份标注 "project instructions, checked into the codebase"），其中 8 份 frontmatter 为 `alwaysApply: false`，只有 `godot-mcp-core.md` 为 `true`。`CLAUDE.md` 同样自动进入；`AGENTS.md` 不在。
- **结论**：在 Claude Code 下 `alwaysApply` 不是加载开关，9 份规则（136,036B）每会话常驻。
- **局限**：单版本、单机配置下的一次直接观察；OpenCode / ZCode 的规则加载行为未测。

---

## 3. 文件清单与加载面

### 3.1 agent 面文件总表

| 文件/目录 | 字节 | 行数 | 加载方式 | 主要受众 | 9 会话实测（R/W/E） |
|---|---:|---:|---|---|---|
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\AGENTS.md` | 35,322 | 494 | OpenCode/ZCode 自动；Claude Code 不自动 | 仓库开发 agent | 18 / 0 / 4 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\CLAUDE.md` | 3,072 | 43 | Claude Code 自动 | 仓库开发 agent | 2 / 0 / 2 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules\godot-mcp-core.md` | 23,572 | 178 | Claude Code 启动全量注入（frontmatter `alwaysApply: true`） | 仓库开发 + 分发 | 4 / 0 / 4 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules\godot-mcp-engine-quirks.md` | 19,095 | 84 | 同上（`alwaysApply: false`，照样注入） | 仓库开发 + 分发 | 2 / 0 / 2 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules\godot-mcp-ui.md` | 37,886 | 349 | 同上 | 仓库开发 + 分发 | 0 / 0 / 1 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules\godot-mcp-bridge.md` | 35,554 | 304 | 同上 | 仓库开发 + 分发 | 0 / 0 / 0 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules\godot-mcp-editor.md` | 8,847 | 102 | 同上 | 仓库开发 + 分发 | 0 / 0 / 0 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules\godot-mcp-recording.md` | 6,062 | 124 | 同上 | 仓库开发 + 分发 | 0 / 0 / 0 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules\godot-mcp-workflow-safe-edit.md` | 1,640 | 25 | 同上 | 仓库开发 | 2 / 0 / 2 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules\godot-mcp-workflow-verify.md` | 1,565 | 24 | 同上 | 仓库开发 | 0 / 0 / 0 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules\godot-mcp-workflow-bridge-e2e.md` | 1,815 | 25 | 同上 | 仓库开发 | 0 / 0 / 0 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\skills\`（7 份） | 15,704 | — | 描述常驻、正文按需 | 仓库开发 + 分发 | Skill 调用 0 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\skills\`（7 份） | 15,704 | — | npm 分发源、`load_skill` | 终端用户 | Skill 调用 0 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\agents\`（5 份） | 8,486 | — | 子代理调度时加载 | 仓库开发 agent | 调度见 §7.3 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\src\instructions.md` | 2,412 | 30 | MCP server 初始化下发 | 所有 MCP 客户端 | 2 / 0 / 0 |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\verification-plan.md` | 2,693 | 62 | 无自动加载，纯草稿 | — | 0 / 0 / 0 |

**合计（不含 docs 与工作产物）**：约 **219,429B（约 219KB，1KB=1000B）**。

> 注 1：规则文件的 0 次 Read 不代表没用——Claude Code 已自动注入，无需再读（§2.5）。
> 注 2：`src/instructions.md` 的 2 次 Read 是把它当文件读（修订或审查时），不反映 MCP 下发情况。
> 注 3：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\src\tools\rule-templates.ts`（139,272B）是 `.claude/rules/` 的源码侧 SSOT，按代码管理，未计入上表 219KB。

### 3.2 常驻成本 vs 按需成本

| 成本类型 | 文件 | 体量 | 说明 |
|---|---|---:|---|
| OpenCode/ZCode 每次会话常驻 | `AGENTS.md` | 35.3KB | 自动加载，无法按需（依据 `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\AGENTS.md:20-28` 的兼容性表，本次未实测） |
| 每次 MCP 客户端连接常驻 | `src/instructions.md` | 2.4KB | server `instructions` 字段，所有客户端都收 |
| Claude Code 每次会话常驻 | `CLAUDE.md` | 3.1KB | 自动加载 |
| **Claude Code 每次会话常驻** | **全部 9 份 rules** | **136.0KB** | 实测（Claude Code 2.1.346）：启动即全量注入，`alwaysApply` 不改变结果（§2.5） |
| Claude Code 每次会话常驻 | 7 份 skill、5 份 agent 的 description | 未单独计量 | 只有描述进上下文 |
| 按需 | 7 份 skills × 2 副本的正文 | 31.4KB | 调用时加载 |
| 按需 | 5 份 agents 正文 | 8.5KB | 调度时加载 |
| 不自动进入 Claude Code 上下文 | `AGENTS.md` | 35.3KB | 仅手动 Read 时进入 |

**关键洞察**：

- **Claude Code 的规则常驻成本是 136KB，不是 23.6KB。** 初稿按 `alwaysApply` 推断「只有 `core.md` 常驻、其余 8 份按需」，实测 9 份全部常驻。遥测里 bridge/editor/recording 等规则 0 次 Read，是「已自动注入」的表现，不是「没被用到」。
- **`AGENTS.md` 正相反。** 它是 OpenCode/ZCode 的自动加载面，却不是 Claude Code 的自动加载面；Claude Code 每需要一次仓库规则，就要手动读一次 35KB。但这项代价集中在少数会话：18 次 Read 里 17 次来自 2 个会话，其余 6 个会话一次没读（§7.5）。

### 3.3 受众分离：仓库开发指令 vs 产品分发资产

这是本次审计最重要的视角修正：

| 受众 | 典型文件 | 使用方式 | 删除风险 |
|---|---|---|---|
| **仓库开发 agent** | `AGENTS.md`、`CLAUDE.md`、`.claude/rules/`、`.claude/agents/` | 当前会话直接读 | 删了会影响本仓库开发行为 |
| **终端用户项目** | `src/tools/rule-templates.ts` 的 `DETAILED_RULE_TEMPLATES`、`src/tools/claudemd-builder.ts`、`src/tools/agentsmd-builder.ts`、`skills/` | `setup_project_rules` 写入目标 Godot 项目；`load_skill` 读取 | 删了会改变产品分发给用户的内容 |
| **两者共享** | `.claude/rules/*.md` 与 `DETAILED_RULE_TEMPLATES` 的双副本 | 仓库自用 + 分发源 | 必须成对修改 |

因此，`.claude/rules/` 里的引擎经验（headless 2D 空白、bridge 密钥 TTL、EditorInterface 4.7 差异等）对终端用户是**产品核心价值**，对 Claude Code 下的仓库开发则是**每会话常驻的 136KB**。审计时不能因为遥测里没被 Read 就判定没用；能否削减，取决于 8 份非 core 规则要不要留在 `.claude/rules/`（§8.4 #1，已裁决，见 §8.6）——它们同时是 `rule-templates.ts` 的对账副本，挪动要连带调整 `check-rules-content-sync.mjs`。

---

## 4. 重复关系

### 4.1 五组重复

| # | 重复关系 | 体量 | 机制状态 | 风险 |
|---|---|---|---|---|
| 1 | `CLAUDE.md` 四节 ↔ `AGENTS.md` | 3.1KB | 无同步机制 | 改一处漏一处 |
| 2 | `.claude/rules/*.md` ↔ `src/tools/rule-templates.ts` | 131KB | `check-rules-content-sync.mjs` + CI `STRICT=1` | 已机制化，低风险 |
| 3 | workflow 模板（`rule-templates.ts`）→ `.claude/skills/` + `skills/` | 源 5.0KB → 派生 3 份 4.9KB × 2 | `build:skills` 生成；`.claude/skills/` 有单测 DRY 校验，`skills/` 分发目录没有 | `.claude/skills/` 漂移会被单测拦住；`skills/` 被手改或漏重生成时可能静默漂移 |
| 4 | MCP 子系统速查表 ×2（`AGENTS.md` ↔ `CLAUDE.md`） | 1.7KB × 2 | 无同步机制 | 两处手维护；`src/` 下没有第三份 |
| 5 | `src/instructions.md` ↔ `core.md` | 2.4KB | 无同步机制 | 工具速查/模式决策重叠，且已有一处结论相反（§4.4） |

### 4.2 其他镜像、文件内重复与过期内容

- `AGENTS.md` 的「变更日志」2.8KB 是修订史的镜像，且已停更：末条为 2026-10-14，而 `AGENTS.md:305` 含 2026-11-26 的修订。
- `AGENTS.md` 的「测试策略」阈值/排除清单自认「真相源 `vitest.config.ts`，本处仅为镜像」。
- `AGENTS.md` 的「MCP 子系统速查表」与 `CLAUDE.md` 对应表格近逐字重复，差异是标点全半角、加粗与预设列举。
- **`AGENTS.md` 文件内重复**（初稿只查了跨文件重复）：
  - 「独立副本同步」完整重述 2 处：`AGENTS.md:306-312`、`AGENTS.md:398-405`（另有 2 处一句话提及：`:78`、`:204`）。
  - GDScript 两层验证写法 3 处：`AGENTS.md:298-304`、`:431`、`:440`（`CLAUDE.md` 还有第 4 处）。
  - 「连续失败 2 次就停」3 处：`AGENTS.md:42`、`:95`、`:130`。
- `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\verification-plan.md` 是一次性验证草稿，引用旧工具名与旧流程，已不具备当前指导价值。

### 4.3 重复度量化

| 对象 | 与谁重复 | 估算重复度 |
|---|---|---|
| `CLAUDE.md` | `AGENTS.md` | 语义 ≈100%（四节均有对应）；逐字命中很低：24 条非空条款里 3 条，其余为压缩改写或标点全半角不同（独立审查按另一口径计 26 条里 5 条） |
| `.claude/rules/` | `rule-templates.ts` | 100%（逐字归一化后比对） |
| `.claude/skills/` 3 份 workflow 派生 skill | `rule-templates.ts` 的 workflow 模板（与 `.claude/rules/godot-mcp-workflow-*.md` 内容一致） | 100%（自动生成） |
| `skills/` 目录 | `.claude/skills/` 目录 | 100%（同一生成器的双输出；复核时两目录逐字节一致） |
| `AGENTS.md` MCP 子系统表 | `CLAUDE.md` 同表 | ≈95%（仅加粗、预设列举等细节差异） |
| `AGENTS.md`「独立副本同步」 | 同文件另 1 处完整重述 | 同一约束：`:306-312` ↔ `:398-405` |
| `AGENTS.md` GDScript 两层验证 | 同文件另 2 处 | 同一知识：`:298-304` 完整版，`:431`、`:440` 压缩版 |

### 4.4 重复副本的内容分叉

初稿只统计了重复的体量，没有比对内容。实际比对发现，「本应相同」的副本已经出现分叉——这正是无同步机制的重复最危险的形态（不报错、不易察觉）：

| # | 位置 | 分叉 | 性质 |
|---|---|---|---|
| 1 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\src\instructions.md:16` 写「3D 不受影响」；`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\rules\godot-mcp-core.md:147`（及 `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\src\tools\rule-templates.ts:161`）写「3D 同样受影响，非仅 2D」 | 同一事实，结论相反 | **内容错误**：headless 用 RendererDummy，3D 同样空白 |
| 2 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\AGENTS.md:24` 写「Claude Code 读 workspace 根 AGENTS.md ✅」（注 2026-07-22 核实）；同文件第 5 行写 `CLAUDE.md` 面向 Claude Code | 自相矛盾，且第 24 行与 §2.5 实测不符 | **过期或误记** |
| 3 | `AGENTS.md:455` 与 `CLAUDE.md:24` 速查表：「录制回放」的入口工具为 `recording_start` | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\docs\capability-matrix.json` 里没有 `recording_start`：录制回放是 `runtime` 工具的 action `record_start`。表内 12 个具名入口里只有 `animation` 是工具名；其余 11 个里 8 个是矩阵里现存的 action 名，`nav_create_region` 与 `material_read` 是「工具名_action」的合写（实际是 `nav` 的 `create_region`、`material` 的 `read`），只有 `recording_start` 既不是工具也不是 action | **过期名**；表头「入口工具」应为「入口 action」 |
| 4 | `AGENTS.md:181` 写 Vitest `^4.1.11`；`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\package.json:104` 为 `^4.1.12` | 版本号漂移 | **A 类漂移**：指令文本里不该写依赖版本号 |
| 5 | `AGENTS.md:480-494`「变更日志」末条为 2026-10-14；`AGENTS.md:305` 含 2026-11-26 的修订 | 变更日志停更 | **镜像失效**：支持整段删除（P1-1） |

> 第 1 行涉及分发面（`src/instructions.md`），已裁决随下一个 fix 提交订正（§8.6 #5）；第 2–5 行只涉及仓库自身文件，可先行订正（§8 开头）。

---

## 5. A/B/C 分类

### 5.1 AGENTS.md 逐节分类

字节数与类别拆分由附录 D-2 的脚本生成；混合类别的节在「类别」列写出拆分。

| 行号 | 章节 | 字节 | 类别 | 判断依据 | 建议处置 |
|---|---|---:|---|---|---|
| L1-9 | 标题与元信息 | 680 | C | 文件定位与分发边界说明 | 保留 |
| L10-17 | 知识库（vault）路径 | 615 | C | 流程约束；个人环境规则（§1.4） | 删，知识库归属走全局配置映射（P1-13） |
| L18-33 | 工具兼容性差异 | 796 | C | 客户端行为经验；第 24 行与实测不符（§4.4） | 保留，订正第 24 行 |
| L34-48 | TL;DR 速查表 | 843 | **A** | 红线摘要层，正文各节完整保留 | 删（P1-2） |
| L49-98 | Non-Negotiables | 2,558 | C | 安全保险，低概率高损失 | 保留 |
| L99-107 | 语言 | 348 | C | 个人环境规则（§1.4） | 压到 2 行仓库约定（P1-13） |
| L108-117 | 行为准则 | 703 | C | 判断原则，不可机制化 | 保留 |
| L118-127 | 路径规范 | 576 | C | 个人环境规则（§1.4） | 删，走全局配置（P1-13） |
| L128-135 | 错误处理 / 失败时行为 | 360 | C | 判断原则 | 保留 |
| L136-171 | Commit 规范 | 1,267 | B 341 / C 926 | 格式与两条规则可 lint；「不替用户提交」「master 不开新 commit」「Git 卫生」是行为约束 | 补 commitlint 后压缩 B 部分（P2-2） |
| L172-208 | 项目概述 | 4,056 | A 3,179 / C 877 | 目录/模块清单可读代码；架构定位是 C | 压到 8–10 行（P1-11） |
| L209-274 | 开发命令 | 1,402 | A 1,110 / C 292 | 命令清单以 `package.json` 为准；`GODOT_PATH`/白名单前提不在其中 | 删清单，留前提段与 1 行指针（P1-3） |
| L275-325 | 完成前强制检查 | 6,420 | A 689 / B 1,047 / C 4,684 | 发版策略与审查流程是 C；rules 同步与 build-matrix 已由 CI 强制；教训订正段是历史叙述 | A/B 部分压成指针（P1-7、P1-8、P1-10） |
| L326-340 | 代码风格 | 920 | B 444 / C 476 | TS 五条由 eslint/tsconfig 强制；命名约定与工具描述语言是 C | TS 五条压成 1 行（P1-9） |
| L341-413 | 架构约束 | 5,943 | B 1,349 / C 4,594 | 分层意图/安全边界是 C；`core→tools`、生成产物表、独立副本同步已有 eslint/CI 强制 | 保留 C；B 部分并入 P1-7、P1-10 |
| L414-435 | 测试策略 | 1,258 | A 1,173 / C 85 | `vitest.config.ts` 是 SSOT，文中自认镜像 | 压到 3 行（P1-5） |
| L436-468 | MCP 工具验证规则 | 2,950 | **A** | 与 `CLAUDE.md`、同文件 §6、rules 重复；速查表入口工具列有过期名 | 删速查表（P1-4）；验证规则本身保留 |
| L469-479 | 完成前必登 memory | 838 | C | 流程约束，暂不可机制化 | 保留 |
| L480-494 | 变更日志 | 2,789 | **A** | 修订史镜像且已停更 | 删（P1-1） |
| 全文 | `CLAUDE.md` | 3,072 | **A** | 与 `AGENTS.md` 近逐字重复 | 精简到 ≤1.5KB（P1-12） |

**分类汇总**：

| 类别 | 字节 | 占 `AGENTS.md + CLAUDE.md` |
|---|---:|---:|
| A | 15,805 | 41.2% |
| B | 3,181 | 8.3% |
| C | 19,408 | 50.5% |
| 合计 | 38,394 | 100% |

> 与初稿（A 38% / B 21% / C 41%）的差别有两个来源：初稿把「Commit 规范」与「完成前强制检查」整节算作 B，而这两节的大部分是行为约束与流程策略；初稿的 A 合计与其脚注（「项目概述」含约 3.2KB 清单）也对不上，按脚注加总应为 15.5KB。

### 5.2 CLAUDE.md

| 节 | 字节估算 | 类别 | 说明 |
|---|---:|---|---|
| MCP 工具验证规则 | ~900 | A | 与 `AGENTS.md` L436-444 近逐字重复 |
| 发版门禁 | ~300 | A/C | `AGENTS.md`「发版前额外门禁」已覆盖；`verify_delivery` 是流程 C |
| MCP 子系统速查 | ~1,200 | A | 与 `AGENTS.md` L446-465 重复 |
| src 目录分组规则 | ~600 | A | 与 `AGENTS.md` L367-374 重复 |

**处置建议**：不要把 `CLAUDE.md` 删光。Claude Code 只自动读它、不自动读 `AGENTS.md`。保留一份 **≤1.5KB 的精简版**（现文件 43 行 3,072B，精简后约 15–20 行）：Claude 特有差异（验证双层、发版门禁）+ 指向 `AGENTS.md` 的指针 + 最关键红线。

### 5.3 rules / skills / agents / 其他

| 对象 | 字节 | 类别 | 说明 |
|---|---:|---|---|
| 6 份细则 rules | 131,016 | C | Godot 引擎实测经验，代码推不出来；同时是产品分发内容；Claude Code 下每会话常驻 |
| 3 份 workflow rules | 5,020 | B | 与 `rule-templates.ts` 内容一致（CI 保证）；同时是 3 份派生 skill 的上游 |
| 3 份自动派生 skills | 4,921 × 2 | B | `build:skills` 生成；`.claude/skills/` 有单测 DRY 校验，`skills/` 没有 |
| 4 份手写 skills（game-wizard / router / tween-taste / screenshot-verify） | 10,783 × 2 | C | 判断与经验，手写维护 |
| 5 份 reviewer agents | 8,486 | C | 审查清单是判断；但 4 份零调度，需产品裁决 |
| `src/instructions.md` | 2,412 | C/A 混合 | 工具速查部分与 core.md 重叠；「五大致命陷阱」是经验 C，其中第 16 行与 core.md 结论相反（§4.4） |
| `.claude/verification-plan.md` | 2,693 | **A** | 过期一次性草稿，无当前指导价值 |

---

## 6. 机制覆盖映射

### 6.1 已有机制

| 主张 | 机制 | CI 接入 | 文本可否删 |
|---|---|---|---|
| `.claude/rules` ↔ `rule-templates.ts` 内容一致 | `check-rules-content-sync.mjs`（`STRICT=1`） | 是，阻断 | 可删至 1 行（P1-7） |
| 规则模板变更强制版本 bump | `check-rules-version-bump.mjs` | 是 | 可删细节 |
| 工具数 / action 数漂移 | `check-tool-count.mjs` | 是 | 可删数字 |
| 工具描述 token 预算 | `check-token-budget.mjs` | **按 `ci.yml:45` 注释为 warn-only 基线**（error 阈值极高） | 暂不足以删阈值说明 |
| inputSchema 参数 SSOT | `check-ssot-params.mjs` | 是（豁免白名单需人工核对） | 可删参数清单 |
| E2E L2 覆盖 | `check-e2e-l2-coverage.mjs` | 是 | 可删说明 |
| TS ↔ GD 契约 | `check-contract.mjs` | 是 | 可删说明 |
| 测试质量门禁 | `check-test-quality.mjs` | 是 | 可删说明 |
| 测试环境隔离 | `check-env-isolation.mjs` | **advisory**（`continue-on-error`，不阻断） | **不足以删说明** |
| 路径参数覆盖 | `check-path-param-coverage.mjs --strict` | 是 | 可删说明 |
| 协议版本 | `check-protocol-versions.mjs` | 是 | 可删说明 |
| 工具分组 | `check-tool-groups.mjs` | 是 | 可删说明 |
| GD 命令文档 ↔ TS schema | `check-command-docs-drift.mjs` | 是（全 63 条映射；`ci.yml:76` 的注释仍写「一期」，已过期） | 相关说明可删 |
| addons GDScript 重复 | `check-gd-duplicates.mjs` | 是 | 可删说明 |
| CHANGELOG 同步 | `check-changelog-sync.mjs` | 是（`STRICT=1`） | 可删说明 |
| 模块加载同步 | `check-modules-sync.mjs` | 是 | 可删数字 |
| capability matrix 漂移 | `node build/capability/diff-matrix.js` | 是 | 可删说明（P1-10） |
| `docs/tools/*.md` 与 matrix 为最新生成物 | CI H-5：`build-matrix` + `gen:tool-docs` + `git diff --exit-code` | 是 | 可删说明（初稿误列为缺口） |
| 版本号同步 | `version-sync.mjs --check` | 是 | 可删说明 |
| 覆盖率阈值 | `vitest.config.ts` + CI `--coverage` | 是 | 可删阈值镜像 |
| core 不依赖 tools | eslint `no-restricted-imports` | 是（lint） | 可删规则复述 |
| TS 五条（禁 `any`/未使用变量/`prefer-const`/ESM 扩展名） | eslint + `tsconfig.json` + `tsc --noEmit` | 是（lint/typecheck） | 可压成 1 行（P1-9） |
| GDScript 项目级编译 | `npm run check:gdscript` | 是（本步 exit 0，阻断经 `score:gate`） | 保留触发条件 1 行 |

### 6.2 机制缺口

| 主张 | 现状 | 建议机制 | 成本 |
|---|---|---|---|
| `skills/` 分发目录的新鲜度 | `build:skills` 一次写两个目录。`.claude/skills/` 的 6 份有单测 DRY 校验（`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\test\skills\skill-builder.test.ts:122-132`），game-wizard 两份有逐字节一致测试（`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\test\skills-handwritten-sync.test.ts:13-20`）；但 `skills/` 的 6 份只检查名称存在（`test/cli/skills.test.ts:78-86`），CI 也没有 `build:skills` 后 `git diff --exit-code` 的门禁 | 把 DRY 断言扩到 `skills/` 目录（约 3 行）；CI 门禁可选 | 低 |
| Commit 规范 | 无 commitlint / husky；本机 `core.hooksPath` 指向一个不存在的目录 | commitlint 接 CI（husky 非必需；若要配，需先修 hooksPath） | 中 |
| 模块级 setter 上限（26 个） | 无 lint 约束 | 自定义 eslint 规则或计数脚本 | 中 |
| 「完成前必登 memory」 | 无可验证机制 | 暂不可机制化；可降级为 checklist | 高/不划算 |
| 「plan 落地后第三方审查文档」 | 无机制 | 可做「plan 目录存在时 docs/reviews 必须有对应文件」检查 | 中，误报率高 |

### 6.3 不可机制化清单（C 类核心）

- Non-Negotiables 的安全判断（密钥、危险命令、禁改类别、验证声明、不确定就停）。
- 架构约束中的「为什么三层」「安全是防误操作层不是防对抗边界」。
- 发版策略（「默认不发版」与规则模板 bump 的解耦）和「plan 落地后第三方审查」流程。
- 引擎陷阱知识（headless 2D 空白、bridge 密钥 TTL、EditorInterface 4.7 差异、原生类虚函数 super() 等）。
- 审查 agent 的判断清单（认证常量时间、重连退避、CSV OOM 防护等）。
- 行为准则（Karpathy 四原则）与失败时行为。

---

## 7. 遥测证据

### 7.1 文件打开频次（9 个有工具调用的会话）

| 文件 | Read | Write | Edit |
|---|---:|---:|---:|
| `AGENTS.md` | 18 | 0 | 4 |
| `.claude/rules/godot-mcp-core.md` | 4 | 0 | 4 |
| `.claude/rules/godot-mcp-engine-quirks.md` | 2 | 0 | 2 |
| `CLAUDE.md` | 2 | 0 | 2 |
| `.claude/rules/godot-mcp-workflow-safe-edit.md` | 2 | 0 | 2 |
| `src/instructions.md` | 2 | 0 | 0 |
| `.claude/rules/godot-mcp-ui.md` | 0 | 0 | 1 |
| 其余 5 份 rules | 0 | 0 | 0 |
| `.claude/skills/*` 与 `skills/*` | 0 | 0 | 0 |
| `.claude/agents/*` | 0 | 0 | 0 |
| `.claude/verification-plan.md` | 0 | 0 | 0 |

MultiEdit 全部为 0。

> `src/instructions.md` 通过 MCP 协议下发，不会表现为文件 Read，故文件 Read 次数不代表使用情况。
> 规则文件的 Read 多数发生在 Edit 前后（`core.md` 4 读 4 改），属于修改时的回读，不是「需要时才去读」。

### 7.2 Skill 调用

9 个会话中，仓库自有 skill（`game-wizard`、`godot-router`、`godot-mcp-safe-edit`、`godot-mcp-verify-loop`、`godot-mcp-bridge-e2e`、`godot-tween-taste`、`screenshot-verify`）的 Skill 调用为 **0**。

实际被调用的是外部技能：

| 技能 | 次数 |
|---|---:|
| `verify` | 14 |
| `superpowers:writing-plans` | 8 |
| `superpowers:subagent-driven-development` | 8 |
| `superpowers:finishing-a-development-branch` | 6 |
| `superpowers:verification-before-completion` | 5 |
| `superpowers:receiving-code-review` | 4 |
| `superpowers:systematic-debugging` | 4 |
| `code-review` | 3 |
| `superpowers:using-git-worktrees` | 3 |
| `obsidian:obsidian-markdown` | 2 |
| `obsidian:defuddle` | 2 |
| `superpowers:brainstorming` | 1 |
| `update-config` | 1 |

**解读**：仓库自有 skill 的受众是终端用户（`load_skill`）与 Claude Code 项目级自动发现，不是本仓库开发流程。它们 0 调用不等于无价值，但说明「仓库开发 agent 不会主动走这些 checklist」。

### 7.3 子代理调度

| subagent_type | 次数 |
|---|---:|
| `general-purpose` | 121 |
| 未传 `subagent_type` | 61 |
| `Explore` | 6 |
| `claude-code-guide` | 2 |
| `headless-reviewer` | 1 |
| `code-reviewer` | 1 |
| `bridge-reviewer` | 0 |
| `data-import-reviewer` | 0 |
| `editor-plugin-reviewer` | 0 |
| `recording-reviewer` | 0 |

**解读**：5 个 reviewer agent 中只有 `headless-reviewer` 被使用 1 次，其余 4 个零调度。可能的解释有两种：审查任务由 `general-purpose` 或内置 `code-reviewer` 承担；或者分工描述不够触发。遥测只统计了子代理类型，没有统计提示词内容，无法区分这两者。建议在 Phase 2 由用户裁决：合并为 1-2 个通用 reviewer，还是保留作为团队资产。

### 7.4 其他遥测

- `docs/` 下的文件被 Read 34 次、Write/Edit 79 次。`docs/` 主要是**产出目录**（审查与计划文档的落盘），不是查询来源。初稿写的「Read 112 次」是把四类文件操作加在了一起，相应结论「按需查文档是真实工作方式」不成立，已撤回。
- `docs/flaky-watchlist.md` 被 Edit 11 次。
- `CHANGELOG.md` 被 Edit 43 次、Read 15 次，说明变更日志是高频工作对象——这反而支持把 `AGENTS.md` 里的「变更日志」删掉，历史应留在 `CHANGELOG.md`。
- 会话记忆目录的 `MEMORY.md` 被 Edit 58 次（`C:\Users\wgt\.claude\projects\D--GitHub-godot-mcp-series-godot-mcp-enhanced\memory\MEMORY.md`）。它是 Claude Code 的文件型记忆通道，不是 `AGENTS.md` 指定的 MCP `mcp__memory__create_entities`；这说明「登记 memory」确有行为发生，但不能证明 MCP memory 通道在用。

### 7.5 `AGENTS.md` 读取分布

- 18 次 Read 来自 3 个会话（10 + 7 + 1，其中 1 次是本次审查会话），其余 6 个会话一次没读。
- Read 次数是 Edit 次数（4 次）的 4.5 倍，多数 Read 发生在修改前后的回读循环里。
- 含义：「Claude Code 每需要一次规则就重读 35KB」只发生在少数会话；没读的 6 个会话是本来不需要，还是不知道该读，遥测回答不了。据此裁决：不自动加载，改用精简版 `CLAUDE.md` 加节级索引（§8.6 #2）。

### 7.6 Godot MCP 工具使用

9 个会话共 4,373 次工具调用，其中 `mcp__godot__*` 只有 7 次，全部来自 1 个会话（2026-11-26 至 11-27：`script` 4 次、`confirm_and_execute` 3 次）；其余 8 个会话一次没用（脚本见附录 D-3）。

**解读**：本仓库的开发会话以 TypeScript 改动和 vitest 验证为主，Godot 侧行为靠 e2e 测试来验证，而不是靠 agent 现场调 MCP 工具。Claude Code 每会话常驻的 136KB 规则，是给「用 MCP 工具操作 Godot」准备的，在这个仓库的开发会话里几乎没有用到的机会。终端用户项目里情况相反。所以这条证据只支持把规则移出**本仓库的常驻面**，不支持删减规则本身。

---

## 8. Phase 2 建议

**先行的事实订正**（与删减无关，只动仓库自身文件，不涉及分发面）：

| 位置 | 问题 | 订正 |
|---|---|---|
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\AGENTS.md:24` | 兼容性表写「Claude Code 读 workspace 根 AGENTS.md ✅」，与实测（§2.5）及同文件第 5 行不符 | 改为「不自动加载」，或注明所依据的版本 |
| `AGENTS.md:181` | Vitest `^4.1.11`，`package.json` 为 `^4.1.12` | 删版本号（A 类） |
| `AGENTS.md:455`、`CLAUDE.md:24` | 速查表「录制回放」入口工具 `recording_start` 已过期 | 表随 P1-4 删除则无需改；若保留则改为 `runtime(action="record_start")` |
| `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.github\workflows\ci.yml:76` | 注释写「一期覆盖 debug + engine 工具组」，脚本已扩到全 63 条映射 | 注释改为全量覆盖 |

### 8.1 P1a：纯删除 / 指针化（低风险）

每一项都满足 §8.5 验收标准第 2 条（有机制覆盖、有指针、或属 A 类重复）。

| # | 动作 | 目标位置 | 预计减少 | 依据与风险 |
|---|---|---|---:|---|
| 1 | 删「变更日志」 | `AGENTS.md` L480-494 | 2,789B | A；修订史走 `git log`。低 |
| 2 | 删「TL;DR 速查表」 | `AGENTS.md` L34-48 | 843B | A；正文各节完整保留。低 |
| 3 | 「开发命令」删命令清单，保留 Godot 环境变量前提段（L263-274）与 1 行指针 | `AGENTS.md` L209-262 | ~1,020B | A；命令以 `package.json` 为准。低 |
| 4 | 删「MCP 子系统速查表」（L444 的指针保留） | `AGENTS.md` L446-465 | 1,707B | A；与 `CLAUDE.md` 重复，入口工具列有过期名。低；非 Claude 客户端会失去「子系统 → rule 文件」对照，可把该列并入 L444 一句话 |
| 5 | 「测试策略」压到 3 行 | `AGENTS.md` L414-431 | ~900B | A；`vitest.config.ts` 是 SSOT。低 |
| 6 | 删过期验证草稿 | `.claude/verification-plan.md` | 2,693B | A；已入库、无引用。低 |
| 7 | 「独立副本同步」两处合一：删 L398-405，L306-312 压到 3 行 | `AGENTS.md` L306-312、L398-405 | ~1,320B | B；CI `STRICT=1 check:rules-sync` 与 `check-rules-version-bump` 已强制。低（CI 兜底） |
| 8 | 「教训订正」历史段压成 1 句 | `AGENTS.md` L305 | ~540B | A；叙述留在 CHANGELOG / memory。低 |
| 9 | 「代码风格」TS 五条压成 1 行指针 | `AGENTS.md` L329-333 | ~350B | B；eslint / tsconfig 已强制。低 |
| 10 | 「改动工具清单后」「生成产物表」压成指针 | `AGENTS.md` L295-297、L382-389 | ~400B | B；`diff-matrix` 与 H-5 门禁已强制。低 |

**P1a 合计**：约 **−12.6KB**（12,562B），全部落在 A/B 两类（合计 18,986B）之内。初稿给速查表估的「~2,500B」有误，实测该表为 1,707B。

### 8.2 P1b：压缩（中风险，涉及 C 类内容，逐条人工审）

| # | 动作 | 目标位置 | 预计减少 | 风险 |
|---|---|---|---:|---|
| 11 | 「项目概述」压到 8-10 行（主要压缩 dashboard / web-gui / cli 三条叙述，L193-199 共 2,080B） | `AGENTS.md` L172-208 | ~3,000B | 中，保留架构意图 |
| 12 | `CLAUDE.md` 精简到 ≤1.5KB：红线 5 条 + 验证两层与发版门禁 + `AGENTS.md` 节级索引 + 规则按需索引（§8.6 #2） | `CLAUDE.md` | ~1,600B | 中，**不能删光**；保留 Claude 自动加载面。终稿 1,677B，超 ≤1.5KB 目标 177B，超出部分来自 Phase 2 独立审查后补的三处（规则索引按工具细分、改 `addons/` 前读哪份规则、节级索引补漏），经复核接受、不删内容（2026-12-17 回填） |
| 13 | 个人环境规则移出：删 vault 路径段（L10-17）与路径规范（L118-127），语言压到 2 行（L99-107），工作区路径红线改成「当前仓库根」（L94）；前提是各 agent 工具的全局配置已覆盖（§8.6 #3） | `AGENTS.md` L10-17、L94、L99-107、L118-127 | ~1,400B | 中；先核对全局配置再删 |

**P1b 合计**：约 **−6.0KB**。**P1 合计**：约 **−18.6KB**。

### 8.3 P2：先补机制，再删文字

| # | 机制动作 | 随后删除/压缩 | 预计减少 | 成本 |
|---|---|---|---:|---|
| 1 | skills 新鲜度：把 `skill-builder.test.ts:127` 的 DRY 断言扩到 `skills/` 目录（CI 的 `git diff --exit-code` 门禁可选） | 无文字可删 | 0B | 低；纯防漂移。初稿估的 ~500B 对应的「改 workflow 后手动重生成」说明，在 `AGENTS.md` / `CLAUDE.md` 里并不存在 |
| 2 | 引入 commitlint（接 CI；husky 非必需） | 「Commit 规范」的格式、type 与可 lint 的两条 → 1 行 | ~290B | 中 |
| 3 | setter 计数脚本（可选） | 「26 个 setter」改为指针 | ~200B | 中 |

**P2 合计**：约 **−0.3KB**（不含可选项）。初稿估 −6～8KB：其中 `gen-tool-docs --check` 一项基于不存在的缺口，`check:all` 与 commitlint 两项把行为约束算成了可替换文字。

### 8.4 P3：裁决议题

以下五项于 2026-12-17 裁决，结果与依据见 §8.6。

| # | 议题 | 选项 |
|---|---|---|
| 1 | **8 份非 core 规则是否留在 `.claude/rules/`**（Claude Code 下每会话常驻 112.5KB；遥测无法回答它们是否被用到） | A. 保持现状；B. 全部移出，只留 `core.md`，其余改由 skill 正文或 `docs/` 按需读（需同步调整 `check-rules-content-sync.mjs` 的对账路径）；C. 只移出体量最大的 `ui`（37.9KB）与 `bridge`（35.5KB） |
| 2 | Claude Code 如何拿到 `AGENTS.md` 内容 / `CLAUDE.md` 保留策略 | A. 保持手动 Read + 精简版 `CLAUDE.md`（≤1.5KB）；B. `CLAUDE.md` 用 `@AGENTS.md` 导入，使其成为常驻面（每会话 +35.3KB；该写法未在本版本实测）；C. 精简版 `CLAUDE.md` 里加节级索引（哪类任务读 `AGENTS.md` 哪几节） |
| 3 | 个人环境规则去留（vault 路径 L10-17、工作区路径红线 L94、绝对路径规范 L118-127、语言 L99-107） | A. 留在 `AGENTS.md`；B. 移到用户全局配置，仓库文件只留对任何贡献者都成立的表述；C. 集中到一节并标注「仅本机」 |
| 4 | 5 个 reviewer agent | A. 保留；B. 合并为 1-2 个通用 reviewer；C. 只留 `headless-reviewer` + `code-reviewer` |
| 5 | `src/instructions.md` 与 core.md 的分叉与去重 | A. 只把 `instructions.md:16` 改成与 core.md 一致；B. 抽取公共段；C. 让 instructions 只保留「入口 + 陷阱」 |

> #1、#5 涉及分发面或对账副本，改动要走版本流程；#2 的 B 选项会改变 Claude Code 的常驻成本，需先实测导入语法。

### 8.5 Phase 2 验收标准

1. 所有 CI 检查保持绿色，尤其是 `STRICT=1 npm run check:rules-sync`、`check:tool-count`、`check:budget`、`check:changelog-sync`。
2. 每条被删内容必须满足至少一条：有机制覆盖、有指针、属于 A 类重复。P1b 的两项不满足本条，单独逐行人工审。
3. 生成冻结 diff（`git diff` 存档），人工逐条审阅后才允许提交。
4. 改动前后各记录一次 agent 面文本总字节数与常驻字节数（Claude Code 常驻按 9 份规则全量计）。
5. 不删除任何 `# WA:` 标记的绕过代码；本次审计不涉及代码，但规则同样适用。

### 8.6 裁决结果（2026-12-17）

| # | 议题 | 裁决 | 依据 | 落地要点 |
|---|---|---|---|---|
| 1 | 8 份非 core 规则去留 | **B：移出 `.claude/rules/`，只留 `core.md`** | 9 个会话里 Godot MCP 工具只用过 7 次（§7.6）；Claude Code 不看 `alwaysApply`，9 份全部常驻（§2.5）；作者的本意就是只有 `core.md` 常驻，其余 8 份标的是 `alwaysApply: false` | 8 份移到 `docs/rules/`（目录尚不存在，需新建）。`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\scripts\check-rules-content-sync.mjs` 的 `rulesDir`（第 39 行）改成同时读两个目录；`AGENTS.md:444` 与 `CLAUDE.md` 改成按需指针。Claude Code 规则常驻 136KB → 23.6KB。不触及分发内容，不需要 bump 版本 |
| 2 | `AGENTS.md` 的加载方式 / `CLAUDE.md` 保留策略 | **C：精简版 `CLAUDE.md` + 节级索引，不自动加载 `AGENTS.md`** | 18 次 Read 只来自 3 个会话，6 个会话一次没读（§7.5），自动加载会让这 6 个会话白付 35.3KB；但只留指针也不行——没读 `AGENTS.md` 的会话连红线都看不到 | `CLAUDE.md` 精简到 ≤1.5KB（终稿 1,677B，超出的 177B 为审查修复所需，经复核接受，见 §8.2 第 12 项），四块内容：红线 5 条、验证两层与发版门禁、`AGENTS.md` 节级索引（哪类任务读哪节）、规则按需索引（用 Godot MCP 工具或改 `.gd`/`.tscn` 前读哪份规则） |
| 3 | 个人环境规则去留 | **B：移到全局配置，仓库文件只留通用表述** | 在用的三个工具（Claude Code、ZCode、OpenCode）的全局配置都已覆盖语言、绝对路径、知识库归属——OpenCode 经由 `~/.claude/CLAUDE.md` 共用，项目归属查 `D:\workspace\Obsidian\CLAUDE.md:62`。仓库是公开的，机器路径对外部贡献者不成立，`AGENTS.md:94` 还会让他们误触发「停下问用户」 | 删 vault 路径段与路径规范段；语言压成 2 行仓库约定；`:94` 改成「路径不在当前仓库根（`git rev-parse --show-toplevel`）之内」（P1-13）。**前置**：若用 Codex 开发本仓库，先在其全局指令里写入语言规则（`C:\Users\wgt\.codex` 下没有 `AGENTS.md`） |
| 4 | 5 个 reviewer agent | **A：保留，不合并也不删除** | 常驻的只有 description，8.5KB 正文仅在调度时加载；清单属安全类判断，按 §1.5 的豁免原则不因低频而删。零调度的根因是审查流程走 superpowers 与内置 `/code-review`，合并或删除都改变不了这一点 | 本轮不动。想用上它们，在自己的审查流程里按改动面点名即可 |
| 5 | `src/instructions.md` 与 core.md 的分叉 | **A：只订正 `instructions.md:16`** | MCP instructions 每次 MCP 连接都会下发，是所有客户端的兜底，应保持自足；抽公共段会让 npm 包内文案依赖仓库文件 | 把「3D 不受影响」改成与 core.md 一致的「3D 同样受影响」。属分发面：走普通 fix 提交，CHANGELOG `[Unreleased]` 记一行；不涉及规则模板，不需要 bump |

> 裁决只定方向，Phase 2 尚未执行。执行顺序建议：先做 §8 开头的事实订正与 P1a，再做裁决 #1（移文件、改对账脚本、改指针），最后做 P1b 与 #3。两点注意：
> - 别把本仓库自己当成 `setup_project_rules` 的目标项目，那会把规则重新写回 `.claude/rules/`。
> - #1 落地后观察 5～10 个会话。如果出现「改 `.gd` 没读规则、靠 `check:gdscript` 才发现问题」的回退，把 `engine-quirks` 与 `editor` 两份挪回常驻。

---

## 9. 风险与待决问题

### 9.1 风险

| 风险 | 说明 | 缓解 |
|---|---|---|
| 删 `CLAUDE.md` 过狠 | Claude Code 只自动读 `CLAUDE.md`，删光会导致它失去自动规则 | 保留精简版 + 指针，不删光 |
| 遥测样本偏差 | 9 个 Claude Code 会话，不含 OpenCode/ZCode | 结论只用于「仓库开发侧」，不用于判定产品分发内容 |
| 规则常驻的结论只在一个版本实测 | Claude Code 2.1.346、单机配置；OpenCode/ZCode 的规则加载行为未测 | 版本升级后重看启动上下文；迁移规则前对目标客户端分别实测 |
| 按 CI 兜底删说明（P1-7、P1-9、P1-10） | agent 失去事前提示，只能靠 CI 事后拦截 | 每项保留 1 行指针与触发条件 |
| 规则改按需后没人读（裁决 #1） | 常驻规则移出后，agent 改 `.gd` 或用 Godot MCP 工具前可能不读规则 | `CLAUDE.md` 精简版写明触发条件；CI 的 gdscript 门禁兜底；落地后观察 5～10 个会话，出现回退就把 `engine-quirks` 与 `editor` 挪回常驻 |
| A/B/C 粒度粗 | 行段级估算，段内仍可能混合类别 | Phase 2 逐条落到行级，删除前复核 |
| 双副本同步 | 改 `.claude/rules` 必须同步 `rule-templates.ts` | 已有 STRICT 检查，照常跑 |
| 重复副本的内容分叉 | §4.4 的 5 处尚未订正，删减时可能把错的一版留下 | 先做 §8 开头的事实订正，再动重复段 |
| 文档绝对路径 | 本文档使用本机绝对路径 | 提交上游前统一替换为仓库相对路径 |

### 9.2 待决问题

§8.4 的五项已于 2026-12-17 裁决（§8.6），尚未执行。仍待定的只有：

1. Phase 3 消融的任务集与评判模型：是否现在预注册，还是等 Phase 2 完成后再定？
2. 裁决 #3 的前置核对：实际在用的其他 agent 工具（如 Codex）的全局指令里有没有语言规则——`C:\Users\wgt\.codex` 下没有 `AGENTS.md`。

---

## 10. 附录

### 附录 A：AGENTS.md 章节索引（字节由附录 D-2 脚本生成）

| 行号 | 章节 | 字节 |
|---|---|---:|
| L1-9 | 标题与元信息 | 680 |
| L10-17 | 知识库（vault）路径 | 615 |
| L18-33 | 工具兼容性差异 | 796 |
| L34-48 | TL;DR 速查表 | 843 |
| L49-98 | Non-Negotiables | 2,558 |
| L99-107 | 语言 | 348 |
| L108-117 | 行为准则 | 703 |
| L118-127 | 路径规范 | 576 |
| L128-135 | 错误处理 / 失败时行为 | 360 |
| L136-171 | Commit 规范 | 1,267 |
| L172-208 | 项目概述 | 4,056 |
| L209-274 | 开发命令 | 1,402 |
| L275-325 | 完成前强制检查 | 6,420 |
| L326-340 | 代码风格 | 920 |
| L341-413 | 架构约束 | 5,943 |
| L414-435 | 测试策略 | 1,258 |
| L436-468 | MCP 工具验证规则 | 2,950 |
| L469-479 | 完成前必登 memory | 838 |
| L480-494 | 变更日志 | 2,789 |
| 合计 | — | 35,322 |

### 附录 B：检查脚本全表（`package.json`）

> 本表是 `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\package.json` 的镜像（按本文自己的定义属 A 类），以源文件为准；快照 `e464e203`。`scripts/` 下共 16 个 `check-*.mjs`，加上 `build/capability/diff-matrix.js` 与 `build/scoring/check-gdscript.js` 共 18 个 check 程序。

| 脚本 | 命令 |
|---|---|
| `check:gdscript` | `node build/scoring/check-gdscript.js` |
| `check:modules-sync` | `node scripts/check-modules-sync.mjs` |
| `check:budget` | `node scripts/check-token-budget.mjs` |
| `check:tool-count` | `node scripts/check-tool-count.mjs` |
| `check:ssot-params` | `node scripts/check-ssot-params.mjs` |
| `check:e2e-l2` | `node scripts/check-e2e-l2-coverage.mjs` |
| `check:contract` | `node scripts/check-contract.mjs` |
| `check:test-quality` | `node scripts/check-test-quality.mjs` |
| `check:env-isolation` | `node scripts/check-env-isolation.mjs` |
| `check:path-coverage` | `node scripts/check-path-param-coverage.mjs --strict` |
| `check:rules-sync` | `node scripts/check-rules-content-sync.mjs` |
| `check:protocol-versions` | `node scripts/check-protocol-versions.mjs` |
| `check:tool-groups` | `node scripts/check-tool-groups.mjs` |
| `check:command-docs-drift` | `node scripts/check-command-docs-drift.mjs` |
| `check:gd-duplicates` | `node scripts/check-gd-duplicates.mjs` |
| `check:changelog-sync` | `node scripts/check-changelog-sync.mjs` |
| `build:skills` | `npm run build && node scripts/build-skills.mjs` |
| `gen:tool-docs` | `node scripts/gen-tool-docs.mjs` |
| `build-matrix` | `npm run build && node build/capability/build-matrix.js` |
| `version-sync` | `node scripts/version-sync.mjs` |

### 附录 C：CI check job 顺序（`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.github\workflows\ci.yml`）

> 同为镜像，以源文件为准。初稿漏了 H-5「Generated docs drift gate」与「Generate score.json」两步；同一文件里另有 `godot-matrix`、`macos-smoke`、`docker-smoke` 三个 job，不在本表范围。

```text
npm ci --ignore-scripts
npm run lint
npx tsc --noEmit
npm run typecheck:helpers
npm run build
node build/capability/diff-matrix.js
# Generated docs drift gate（H-5）：重生成后 diff 必须为空
npm run build-matrix
npm run gen:tool-docs
git diff --exit-code docs/capability-matrix.json docs/capability-matrix.md docs/tools
node scripts/check-token-budget.mjs                 # warn-only 基线（error 阈值极高）
node scripts/check-tool-count.mjs
node scripts/check-ssot-params.mjs
node scripts/check-e2e-l2-coverage.mjs
npm run check:tool-groups
npm run check:modules-sync
npm run check:command-docs-drift
npm run check:gd-duplicates
node scripts/check-contract.mjs
node scripts/check-rules-version-bump.mjs
node scripts/version-sync.mjs --check
npm run check:test-quality
npm run check:protocol-versions
STRICT=1 npm run check:rules-sync
node scripts/check-env-isolation.mjs               # advisory，continue-on-error
STRICT=1 npm run check:changelog-sync
npm run check:path-coverage
# ---- 以下为测试与评分，不是 check 脚本 ----
# （前置）安装 Godot 4.6.3 并导出 GODOT_PATH
npx vitest run ... --coverage
npm run check:gdscript                             # 本步 exit 0，阻断经 score:gate
npm run audit:json --silent > coverage/audit.json  # non-blocking
npm run build && npm run score                     # Generate score.json，non-blocking
npm run score:gate
npm run score:pr-comment
npm run score:html
```

### 附录 D：复现脚本

D-1 对应 §3.1 与 §7，D-2 对应 §5.1 与附录 A。脚本未入库，需要时按 §2.4 的文件名另存。

#### D-1 遥测

```js
// 用法：node agent-surface-telemetry.mjs "<Claude Code 会话日志目录>"
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const REPO = 'godot-mcp-enhanced/'; // 仓库目录名，换仓库时改这里
const SURFACE = /^(AGENTS\.md|CLAUDE\.md|\.claude\/(rules|skills|agents)\/|skills\/|src\/instructions\.md|\.claude\/verification-plan\.md)/;
const FILE_TOOLS = ['Read', 'Write', 'Edit', 'MultiEdit'];
const files = fs.readdirSync(dir).filter(f => f.endsWith('.jsonl'));

const counts = new Map();              // 仓库相对路径 → {Read, Write, Edit, MultiEdit}
const skills = new Map();              // Skill 工具的 skill 参数 → 次数
const agents = new Map();              // Task/Agent 工具的 subagent_type → 次数
const readers = new Map();             // 会话文件 → 该会话 Read AGENTS.md 的次数
const docs = { Read: 0, written: 0 };  // 仓库 docs/：读 vs 写/改
let withTools = 0, bytes = 0, sessionMemoryEdits = 0;

for (const f of files) {
  const text = fs.readFileSync(path.join(dir, f), 'utf8');
  bytes += Buffer.byteLength(text);
  let hasTool = false;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue; // 子代理转录不计
    const content = o?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const c of content) {
      if (c?.type !== 'tool_use') continue;
      hasTool = true;
      if (c.name === 'Skill') {
        const s = String(c.input?.skill ?? '(空)');
        skills.set(s, (skills.get(s) ?? 0) + 1);
      }
      if (c.name === 'Task' || c.name === 'Agent') {
        const s = String(c.input?.subagent_type ?? '(未传 subagent_type)');
        agents.set(s, (agents.get(s) ?? 0) + 1);
      }
      if (!FILE_TOOLS.includes(c.name)) continue;
      const raw = String(c.input?.file_path || c.input?.path || '').replace(/\\/g, '/');
      const i = raw.indexOf(REPO);
      if (i < 0) continue;
      const rel = raw.slice(i + REPO.length);
      // 仓库内没有 memory/ 目录；能命中的只有会话记忆目录（…-godot-mcp-enhanced/memory/）
      if (rel === 'memory/MEMORY.md' && c.name === 'Edit') sessionMemoryEdits++;
      if (rel.startsWith('docs/')) c.name === 'Read' ? docs.Read++ : docs.written++;
      if (!SURFACE.test(rel)) continue;
      const v = counts.get(rel) ?? { Read: 0, Write: 0, Edit: 0, MultiEdit: 0 };
      v[c.name]++;
      counts.set(rel, v);
      if (rel === 'AGENTS.md' && c.name === 'Read') readers.set(f, (readers.get(f) ?? 0) + 1);
    }
  }
  if (hasTool) withTools++;
}

const top = n => [...n.entries()].sort((a, b) => b[1] - a[1]);
console.log(`jsonl=${files.length} 含工具调用=${withTools} 字节=${bytes}`);
console.log(`docs/ Read=${docs.Read} 写/改=${docs.written} | 会话记忆 MEMORY.md Edit=${sessionMemoryEdits}`);
const dist = [...readers.values()].sort((a, b) => b - a);
console.log(`读过 AGENTS.md 的会话=${dist.length}/${withTools}，各会话次数=${dist.join(' + ') || '无'}`);
for (const [rel, v] of [...counts.entries()].sort((a, b) =>
  (b[1].Read + b[1].Edit + b[1].MultiEdit) - (a[1].Read + a[1].Edit + a[1].MultiEdit))) {
  console.log(`${rel}\tR=${v.Read}\tW=${v.Write}\tE=${v.Edit}\tME=${v.MultiEdit}`);
}
console.log('Skill 调用：');
for (const [s, n] of top(skills)) console.log(`  ${s}\t${n}`);
console.log('subagent_type：');
for (const [s, n] of top(agents)) console.log(`  ${s}\t${n}`);
```

#### D-2 行段字节与 A/B/C 合计

```js
// 用法：node agent-surface-bytes.mjs "<AGENTS.md 路径>" "<CLAUDE.md 路径>"
import fs from 'node:fs';

const [agentsPath, claudePath] = process.argv.slice(2);
const lines = fs.readFileSync(agentsPath, 'utf8').split(/\r?\n/);
const bytesOf = (a, b) => Buffer.byteLength(lines.slice(a - 1, b).join('\n'), 'utf8') + 1; // +1：补回行尾换行

// [起行, 止行, 行段名, 类别]；行段须首尾相接覆盖全文；'·' 前为章节名
const RANGES = [
  [1, 9, '标题与元信息', 'C'],
  [10, 17, '知识库（vault）路径', 'C'],
  [18, 33, '工具兼容性差异', 'C'],
  [34, 48, 'TL;DR 速查表', 'A'],
  [49, 98, 'Non-Negotiables', 'C'],
  [99, 107, '语言', 'C'],
  [108, 117, '行为准则', 'C'],
  [118, 127, '路径规范', 'C'],
  [128, 135, '错误处理 / 失败时行为', 'C'],
  [136, 150, 'Commit 规范·格式与 type', 'B'],
  [151, 153, 'Commit 规范·节标题', 'C'],
  [154, 154, 'Commit 规范·subject 语气与句号', 'C'],
  [155, 156, 'Commit 规范·可 lint 的两条', 'B'],
  [157, 171, 'Commit 规范·其余规则与 Git 卫生', 'C'],
  [172, 183, '项目概述·定位与技术栈', 'C'],
  [184, 208, '项目概述·仓库结构清单', 'A'],
  [209, 262, '开发命令·命令清单', 'A'],
  [263, 274, '开发命令·Godot 环境变量前提', 'C'],
  [275, 294, '完成前强制检查·前三项与发版门禁', 'C'],
  [295, 297, '完成前强制检查·改动工具清单后', 'B'],
  [298, 304, '完成前强制检查·改动 GDScript 后', 'C'],
  [305, 305, '完成前强制检查·教训订正（历史叙述）', 'A'],
  [306, 312, '完成前强制检查·改动 .claude/rules/ 后', 'B'],
  [313, 325, '完成前强制检查·plan 落地后审查', 'C'],
  [326, 328, '代码风格·标题', 'C'],
  [329, 333, '代码风格·TS 五条（eslint/tsconfig 已强制）', 'B'],
  [334, 340, '代码风格·其余约定', 'C'],
  [341, 377, '架构约束·三层架构/安全体系/目录分组', 'C'],
  [378, 378, '架构约束·core 不依赖 tools（eslint 已强制）', 'B'],
  [379, 381, '架构约束·CLI 复用与禁新增 setter', 'C'],
  [382, 389, '架构约束·生成产物表', 'B'],
  [390, 397, '架构约束·分发模板源表', 'C'],
  [398, 405, '架构约束·独立副本同步约束', 'B'],
  [406, 413, '架构约束·生成代码边界', 'C'],
  [414, 431, '测试策略', 'A'],
  [432, 435, '测试策略·TDD 鼓励', 'C'],
  [436, 468, 'MCP 工具验证规则（含子系统速查表）', 'A'],
  [469, 479, '完成前必登 memory', 'C'],
  [480, 494, '变更日志', 'A'],
];

const sum = { A: 0, B: 0, C: 0 };
const sections = new Map();   // 章节名 → {from, to, bytes, A, B, C}
let cursor = 1;
for (const [a, b, name, cat] of RANGES) {
  if (a !== cursor) throw new Error(`行段不连续：期望从 ${cursor} 开始，实际 ${a}`);
  cursor = b + 1;
  const n = bytesOf(a, b);
  sum[cat] += n;
  const sec = name.split('·')[0];
  const s = sections.get(sec) ?? { from: a, to: b, bytes: 0, A: 0, B: 0, C: 0 };
  s.to = b;
  s.bytes += n;
  s[cat] += n;
  sections.set(sec, s);
}
const claudeBytes = fs.statSync(claudePath).size;
sum.A += claudeBytes;

console.log('章节\t行号\t字节\tA\tB\tC');
for (const [sec, s] of sections) console.log(`${sec}\tL${s.from}-${s.to}\t${s.bytes}\t${s.A}\t${s.B}\t${s.C}`);
console.log(`CLAUDE.md 全文\t-\t${claudeBytes}\t${claudeBytes}\t0\t0`);
const total = sum.A + sum.B + sum.C;
const pct = n => (n / total * 100).toFixed(1) + '%';
console.log(`AGENTS.md 磁盘字节=${fs.statSync(agentsPath).size}，行段合计=${total - claudeBytes}`);
console.log(`A=${sum.A} (${pct(sum.A)})  B=${sum.B} (${pct(sum.B)})  C=${sum.C} (${pct(sum.C)})  合计=${total}`);
```

#### D-3 Godot MCP 工具使用

```js
// 用法：node godot-mcp-usage.mjs "<会话日志目录>"
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2];
const files = fs.readdirSync(dir).filter(f => f.endsWith('.jsonl'));
const perTool = new Map();
const rows = [];
for (const f of files) {
  let godot = 0, rulesRead = 0, any = 0, first = '', last = '';
  const mine = new Map();
  for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    if (o.timestamp) { if (!first) first = o.timestamp; last = o.timestamp; }
    const content = o?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const c of content) {
      if (c?.type !== 'tool_use') continue;
      any++;
      if (String(c.name).startsWith('mcp__godot__')) {
        godot++;
        const t = c.name.slice('mcp__godot__'.length);
        mine.set(t, (mine.get(t) ?? 0) + 1);
        perTool.set(t, (perTool.get(t) ?? 0) + 1);
      }
      if (c.name === 'Read' && /\.claude[/\\]rules[/\\]/.test(String(c.input?.file_path || ''))) rulesRead++;
    }
  }
  if (any) rows.push({ f: f.slice(0, 8), first: first.slice(0, 10), last: last.slice(0, 10), any, godot, rulesRead, mine });
}
rows.sort((a, b) => a.first.localeCompare(b.first));
for (const r of rows) {
  const tools = [...r.mine.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t}×${n}`).join(' ');
  console.log(`${r.f} ${r.first}~${r.last} 调用=${r.any} godot工具=${r.godot} 规则Read=${r.rulesRead} | ${tools}`);
}
console.log(`会话=${rows.length}；用过 godot 工具的会话=${rows.filter(r => r.godot > 0).length}；godot 调用合计=${rows.reduce((n, r) => n + r.godot, 0)}`);
console.log([...perTool.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t}=${n}`).join(' '));
```

### 附录 E：术语表

| 术语 | 含义 |
|---|---|
| agent 面文本 | 会被 agent 读入上下文的指令、规则、技能、子代理定义、MCP 指令 |
| 常驻成本 | 每次会话/每次连接都会进入上下文的字节数 |
| R/W/E/ME | `Read` / `Write` / `Edit` / `MultiEdit` 工具调用的次数 |
| A 类 | 复述代码/配置，可直接删 |
| B 类 | 可机制化，迁移到 lint/类型/测试/CI 后删 |
| C 类 | 不可压缩判断/经验/安全保险，精炼后保留 |
| 个人环境规则 | 只在特定机器或用户配置下成立的规则（§1.4 补充维度） |
| 双副本 | `.claude/rules/*.md` 与 `src/tools/rule-templates.ts` 的独立两份内容 |
| 分叉 | 两份本应相同的重复副本内容不一致（§4.4），多数不报错 |
| 分发面 | 通过 `setup_project_rules` / `load_skill` 写入终端用户项目的内容 |
| 消融 | Phase 3 中按 A/B/C 三套指令集做配对任务，比较 agent 表现 |

---

## 11. 变更记录

| 日期 | 变更 |
|---|---|
| 2026-12-16 | 初版：Phase 0-1 盘点、A/B/C 分类、机制覆盖、遥测证据、Phase 2 建议 |
| 2026-12-16 | 按审查意见修订：①订正规则常驻成本（Claude Code 实测 9 份全量注入，新增 §2.5、§7.5）；②删除不存在的「`docs/tools` 新鲜度」缺口及对应 P2 项，附录 C 补 H-5 门禁等漏列步骤；③修正会话记忆目录路径、提交主题、`docs/` 读取口径、速查表份数、check 脚本数、advisory 标注；④A/B/C 与 P1/P2 改为脚本生成并重排（P1 分纯删除与压缩两组）；⑤新增 §4.4 内容分叉、§8 开头的事实订正、个人环境规则裁决项；⑥附录 D 换成可复现 §5、§7 全部数字的两个脚本 |
| 2026-12-17 | 完成 §8.4 五项裁决（新增 §8.6）；补 Godot MCP 工具使用遥测（§7.6、附录 D-3）；订正 §4.4 第 3 行的证据（`recording_start` 既不是工具也不是 action，矩阵里对应的是 `runtime` 的 `record_start`）；P1 增第 13 项（个人环境规则移出），P1 合计改为约 −18.6KB；§9.2 改为已裁决 |
| 2026-12-17 | 按独立审查订正（`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\docs\reviews\2026-12-17-agent-instruction-text-audit-phase1-review.md`，SHIPPED WITH NITS，6 项全部成立）：①skills 校验现状——`.claude/skills/` 已有单测 DRY 校验，缺口只在 `skills/` 分发目录（§0、§4.1、§5.3、§6.2、§8.3）；②`check-command-docs-drift` 实为全 63 条映射，§6.1 沿用了 `ci.yml` 的过期注释，并把它列入先行订正；③§0 第 5 条与 §6.2 口径对齐；④§4.4 第 3 行补全入口名核对；⑤附录 D-2 的 Commit 行段边界订正（L154 是规则）；⑥「重复度 ≈100%」改为语义重复并给出逐字命中数。数字与五项裁决不变 |
| 2026-12-17 | Phase 2 执行后回填：§8.2 第 12 项与 §8.6 裁决 #2 补记 `CLAUDE.md` 终稿 1,677B（超 ≤1.5KB 目标 177B，来源为 Phase 2 独立审查后的三处修复，经复核接受、不删内容）；开头状态行与 §1.5 的 Phase 2 状态改为已执行。Phase 2 的执行结果、逐轮验证与裁决不在本报告内，见 `docs/reviews/2026-12-17-agent-instruction-text-audit-phase2.md` |
