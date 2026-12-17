完整规则见 `AGENTS.md`(不自动加载,按索引 Read)。

## 红线(详见「Non-Negotiables」)

1. 不打印 secret;缺 secret 停下问,不编造。
2. 危险命令(删根、强推、格式化)先确认。
3. 不手改生成物:`build/`、`docs/capability-matrix.*`、锁文件。
4. 声明"完成"前必须说出验证方式。
5. 不确定就停:跨子系统、删他人文件、外部 API、失败 2 次。

## 验证(详见「完成前强制检查」)

- 声明完成前:`npm run lint` → `npm run build` → `npm test` 全绿。
- 改 `.gd` 后:`validate_scripts`(`incomplete: true` 不算通过);动了 `addons/` 再跑 `check:gdscript`。
- 发版前(须用户明确要求):`verify_delivery` 全绿。

## AGENTS.md 节级索引

- 任何改动 → 语言、行为准则、错误处理 / 失败时行为、Commit 规范
- 改 `AGENTS.md` → 工具兼容性差异
- 用 MCP 工具、写测试 → MCP 工具验证规则、开发命令、测试策略
- 工具 / 分层 / 安全 → 架构约束、代码风格、项目概述
- 规则副本、发版、plan 落地 → 完成前强制检查;收尾 → 完成前必登 memory

## 规则按需索引(`docs/rules/godot-mcp-*.md`)

- `core` 已自动加载;其余 8 份按需读(`core.md` 说的 `.claude/rules/` 指用户项目)。
- 改 `addons/`、`src/scripts/` 下的 `.gd` 前:读 editor 与 engine-quirks「版本兼容与 parse-safe」段;结果反常、无报错却不生效:读 engine-quirks。
- `launch_editor` → editor;`game_*` → bridge;`ui_*` → ui;`runtime(record_*)` → recording。
- 改 `.gd`/`.tscn`、交付验证:对照 `godot-mcp-workflow-safe-edit.md`、`godot-mcp-workflow-verify.md`。
