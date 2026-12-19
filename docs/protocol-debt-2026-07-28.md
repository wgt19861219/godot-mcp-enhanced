# MCP 2026-07-28 规范对齐债与决策记录

> **建立日期**：2026-08-15（v0.30 D 批）
> **背景**：MCP `2026-07-28` 规范正式废弃 Roots / Sampling / Logging（12 个月窗口，SEP-2577），Tasks 转正为扩展（SEP-2663），MCP Apps 进入 extensions 框架（SEP-1865）。本文记录 enhanced 对每一项的实测影响面、v0.30 处置与后续计划。
> **SDK 基线**：`@modelcontextprotocol/server` 2.0.0（re-export core 2.0.0）。以下 SDK 能力判断基于当日 `node_modules` dist 类型定义实测。

---

## 1. Roots —— ✅ v0.30 已退役（处置完毕）

**原用途**：server 在 `oninitialized` 拉取 client 声明的 roots（`listRoots()`），解析 `file://` URI 后**整体替换** `ALLOWED_PROJECT_PATHS` 作为路径白名单（"client 是授权权威"信任模型）。

**实测影响面**：
- modern era（2026-07-28 协议）下 `listRoots()` 直接 throw（SDK `_assertPushApiInServedEra`）、`oninitialized` 不触发——**modern 客户端本就只走 env**，删除零行为变化。
- legacy（2025-era）+ 配置了 roots 的客户端：删除后回落 `ALLOWED_PROJECT_PATHS` env。SDK 弃用注释的官方迁移路径就是 configuration（env），无现代等价 push API（`server/discover` / `extensions` 是 server→client 方向，承载不了"client 授权路径给 server"）。

**处置**（v0.30 D 批）：
- 删 `GodotServer.initRootsIntegration`（原 :310-369）+ `path-utils.ts` 动态 roots 三函数（`setAllowedRootsFromClient`/`hasDynamicRoots`/`parseFileRootUris`），`getAllowedProjectPaths()` 简化为仅读 env。
- `oninitialized` 回调保留（承载与 Roots 无关的 logger/progress client-ready 信号）。
- 行为变化在 CHANGELOG 0.30.0 段声明；契约锁定：`test/core/godot-server-oninitialized.test.ts`（负向断言源码无 Roots API 引用）。

## 2. Logging —— ⏸ 窗口内保持，迁移路径已定（SEP-2577）

**实测使用点**（4 处，全部经 SDK `sendLoggingMessage`，SDK 已标 `@deprecated 2026-07-28`）：
| 位置 | 用途 |
|------|------|
| `src/GodotServer.ts:537,555`（原行号，P1-7 改造后） | server 级 warn/error 推送（正规 SDK 路径） |
| `src/core/logger.ts:200` | 无 per-request logFn 时的降级推送 |
| `src/core/EditorConnectionManager.ts:227` | editor 事件通知转发 |

**不受影响面**：工具调用内日志走 `ctx.mcpReq.log`（per-request envelope logLevel，P1-7/SEP-2577 已改造）；`logging/setLevel` 是 SDK 声明 logging capability 后自动注册的内置 handler（`test/k-subscribe-setlevel.test.ts` 锁定）。

**决策**：12 个月窗口内不动代码（仍工作，SDK 承诺窗口内兼容）。到期前（≈2027-07）迁移：server 级 warn/error 改 **stderr**（SDK 官方迁移方向；enhanced 的 stderr 已用于 diagnostics 通道）。届时同步调整 `logger.ts` 降级路径与 `EditorConnectionManager` 事件转发，并在 `docs/telemetry.md` 披露。

## 3. Sampling —— ✅ 零使用，零影响

全仓 `src/` 无 `sampling/createMessage` 调用（2026-08-15 grep 实测）。视觉链路不走 sampling：`src/core/vision-router.ts` 是 server 直连 groq HTTP API（`GODOT_MCP_VISION_KEY`，双重 opt-in）；`screenshot` analyze 是把 image content 放进工具结果交客户端自身视觉能力。**无需任何动作。**

## 4. Tasks 扩展 —— 🟡 自研通道在用；SDK 2.6.0 已带运行时，接入待评估（见本节末 2026-12-19 复核）

**SDK 实测**（core dist 类型定义）：`TaskSchema`/`TaskStatusNotificationSchema`/`ServerTasksCapabilitySchema` 等全套 wire schema 已导出，但 `tasks/get|result|list|cancel` 被显式排除出类型化 handler 表（`createMcpHandler` d.mts 注释原话 "Task methods are 2025-11-25 wire vocabulary with no SDK runtime"）——`setRequestHandler('tasks/…')` 无类型支持，Server 类也没有 task store / status 通知 helper。

**enhanced 诉求**：长跑操作（`export_build` 分钟级、`qa run` 套件、e2e）目前全部同步阻塞 + 大超时（`run_tests` 硬编码 120s 强杀；qa 套件预算上限 600s）。Tasks 的 durable handle + poll 天然契合。

**决策**：v0.30 不做（对抗 SDK 强转 handler + 自建任务注册表/状态机/清理的成本，超出本版范围；qa 长任务用同步 + `suite_budget_ms` 顶住）。v0.31+ 若 SDK 落地 runtime 再评估接入 `export_build`/`qa run`；自研注册表可参照 `process-state.ts` 的 `_spawnedGodotPids` + watch/monitor 的 start-poll 模式。

**2026-12-19 复核（SDK 2.3.1 → 2.6.0，读本仓库 `node_modules` 里的类型定义）**：上面「SDK 无 task 运行时」的前提已不成立。`@modelcontextprotocol/server` 新增 `/ext/tasks`、`/ext/events`、`/ext/skills` 三个导出子路径。

- **Tasks 扩展**（`io.modelcontextprotocol/tasks`，`TasksExtension`）有运行时了：`create(ctx, options)` 由工具 handler 调用，返回带任务的 `TaskToolResult`；任务存取抽象成 `TaskStore`（`create` / `get` / `update` / `cancel`，创建须先落定再返回），自带 `InMemoryTaskStore`（写侧 `TaskHandle`：`status` / `requireInput` / `complete` / `fail`，带一个在取消、TTL 过期或存储关闭时中止的 `signal`）；默认 TTL 24 小时、轮询间隔提示 5 秒；可按 `principal` 绑定归属，别的主体一律得到「任务不存在」。
- **线上词汇与本仓库通道的差异**：扩展只定义 `tasks/get`、`tasks/update`、`tasks/cancel` 三个方法（结果经 `tasks/get` 取），状态是 `working` / `input_required` / `completed` / `failed` / `cancelled`，靠轮询。本仓库的通道（`src/GodotServer.ts:306-360`，2025-11-25 词汇）多出 `tasks/list` 与 `tasks/result`，没有 `tasks/update`，终态靠 `notifications/tasks/status` 推送（`src/GodotServer.ts:256-267`，`as never` 发出）。状态用词（`src/tools/qa/task-view.ts:14`）与扩展一致，只少 `input_required`。工具结果里任务的承载位置（`src/tools/qa/index.ts:226` 放在 `_meta.relatedTask`）也要对齐扩展的 `TaskToolResult`。
- **Events 扩展**（`io.modelcontextprotocol/events`，SEP-3415）：只在协议修订版 `2026-07-28` 及以后提供；`events/*` 下有 list / subscribe / unsubscribe / poll / stream 五个方法，事件类型用 `registerEvent` 登记（`check` 轮询式，或 `emitOnly` 推送式），另有 webhook 投递与重投队列。两个扩展的类型上都标着「实验性，小版本内可能变」。
- **这次没实测的**：本仓库用的是低层 `Server` 类（`src/GodotServer.ts:179`），SDK 的示例是 `new McpServer(info, { extensions: [tasks, skills] })`，低层类能不能直接挂扩展没试；也没有实测任何客户端是否声明这两个扩展。另外 2.6.0 的类型定义把低层 `Server` 类标为弃用（建议改用 `McpServer`，只在高级场景用 `Server`）：本仓库的 `tasks/*` 字符串 handler 与自定义通知依赖低层 API，迁到 `McpServer` 的代价没评估。同一份类型定义里 `getClientCapabilities` / `getClientVersion` 两个方法也标着弃用（建议改从每请求的上下文读客户端身份），本仓库有 3 处在用（`src/core/elicit.ts:42`、`src/GodotServer.ts:260`、`src/GodotServer.ts:303`）。

**现行结论（2026-12-19）**：依赖先升到 2.6.0——构建、lint、协议版本快照检查、涉及 server 和 tasks 通道的 60 条定向测试（含 `test/qa-tasks-wire.test.ts`）与 Godot 4.7.2 全量都过，线上行为不变。接入不做：接口还是实验性的；换了通道，现有调用方（`qa run` 的任务结果、`tasks/result`）得跟着改；也没有客户端侧需求的证据。复核触发条件改为「出现按 SDK 任务扩展写的客户端，或扩展去掉实验性标注」，届时做一次适配评估：给现有 `src/tools/qa/registry.ts` 写一个 `TaskStore` 适配层，三个 handler 交给扩展，`tasks/result` 与 `tasks/list` 是否留作兼容别名一并定。Events 暂不评估：候选事件源（bridge 状态、内存守卫的拒绝与压力切换、编辑器连接状态）现在都靠 `godot_get_context` 轮询。

## 5. MCP Apps（ui://）—— 🔴 SDK 2.0.0 零支持，降级方案 defer v0.32+

**SDK 实测**：`ui:` scheme / `AppManifest` / `apps/list` / iframe / sandbox 在 server 与 core 两包 dist 中**零命中**；`resources/read` 无特殊 HTML/ui 资源类型。

**enhanced 诉求**：`src/dashboard/`（ANSI 终端 TUI，LogReader→Aggregator→render 纯数据层）是现成候选——数据层无终端依赖可直接复用，但渲染层需新写 HTML。

**降级方案**（defer）：不依赖 Apps 扩展也能做——普通 `resources/read` + 自定义 URI（如 `dashboard://`，仓库已有 `bridge://events` 先例）返回聚合 HTML/JSON + `resources/subscribe` + `notifications/resources/updated` 推刷新；聚合层需从 dashboard 子进程宿主进 server 进程（或仍读同一日志目录）。"dashboard 不在 server 加设置项"的既有约束不变。

**决策**：v0.32+ 视 SDK Apps 支持落地情况二选一（原生 Apps vs 降级 resource）。本文记录两条路径的底座评估，避免重新调研。

## 6. 其他 2026-07-28 变更（已对齐项备忘）

- 无状态核心 / MRTR / header 路由 / 可缓存 list（`ttlMs`+`cacheScope`）：P0-1/P0-2/P1-4 已在 0.26-0.28 落地。
- HTTP+SSE transport 废弃：enhanced 仅 stdio，无影响。
- `initialize` 握手退役：`server/discover` 由 SDK 按 era 自动注册（`GodotServer.ts` supportedProtocolVersions 已含 `2026-07-28`，`test/p1-3-modern-era.test.ts` 锁定）。

---

## 复核节奏

| 项 | 触发条件 |
|----|---------|
| Logging stderr 迁移 | 2027-04 前启动（预留 3 个月缓冲至 12 个月窗口关闭） |
| Tasks 接入评估 | 2026-12-19 已随 SDK 2.6.0 复核一次（见 §4 末），暂不接入；再评估的触发条件：出现按 SDK 任务扩展写的客户端，或扩展去掉实验性标注 |
| MCP Apps | SDK 落地 ui:// 或 v0.32 规划时按本文 §5 底座评估直接选型 |
