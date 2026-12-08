# 独立审查：manage_tools 可见性修复 + 明文认证降级前的对端归属核验

- 审查对象：worktree `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\manage-tools-peer-check`（分支 `fix/manage-tools-and-handshake-peer-check`，基线 `ed864457`，改动全部未提交）
- 审查日期：2026-12-07
- 审查方式：**纯静态审查**。仅使用 Read / Grep / `git diff` / `git status` / `git log` / `git show` 取证，**未运行任何测试、构建、lint 命令**（主会话正在同一目录并发跑全量测试）。
- ⚠️ 并发改动声明：审查期间 worktree 处于被实现会话持续修改的状态。相对审查开始时的首份 diff，期间出现了至少三处追加变更：① `src/core/tool-registry.ts` 注释改写（见 B-4）；② `test/core/editor-connection-manager-recovery.test.ts` 与 `test/godot-server.test.js` 各新增替身/断言；③ 新增未跟踪文件 `test/e2e-legacy-peer-owner-real.test.ts`。本审查以**最后一次 `git status` 快照时的文件内容**为准；此后若再有改动，超出本审查范围。

---

## 总体判定

**BLOCKING ISSUES**（1 条：未声明的共享 fixture 改动，需解释或还原；安全设计本身未发现阻断问题）

---

## A. 设计正确性（安全）

### A-1 明文 secret 发送路径全量盘点——三条路径全部有归属核验，未发现第五条

在 `src/` 全目录 grep 三种形态（`method: 'auth'` / `params: { … secret … }` / `sock.write`），明文 secret 上线的发送点共 **3 处**，逐一核实守卫：

| # | 发送点 | 守卫 | 结论 |
|---|--------|------|------|
| 1 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\manage-tools-peer-check\src\core\EditorConnection.ts:663-668`（`legacyPlaintextAuth`，`ws.send(JSON.stringify({ … method:'auth', params:{ secret } }))`） | 仅两个调用点：`:530-531`（TTL 记忆分支，先 `await this.assertLegacyPeerTrusted()`）与 `:553`→`:561`（crFallback 降级分支，先 assert 再写记忆再明文）。grep 确认 `legacyPlaintextAuth` 无第三调用点 | ✅ 全覆盖 |
| 2 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\manage-tools-peer-check\src\core\bridge-client.ts:713`（`_openSocket` legacyAuth=true，建连回调里 `sock.write(… method:'auth', params:{ secret } …)`） | `:706` `if (legacyAuth) await assertLegacyPeerTrusted(port);` 在建连 Promise 之前、`readBridgeSecret` 之后。`_doConnect` 的两条 legacy 入口（TTL 分支 `:611-613`、cr-probe 降级分支 `:633`）都经 `_openSocket(timeout, true)`，守卫放在唯一入口内比放在各调用点更防漏 | ✅ 全覆盖 |
| 3 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\manage-tools-peer-check\src\core\bridge-client.ts:1237`（`degradeProbeLegacy`，探测用独立 socket 明文 auth） | `:1228` `if (await probeListenerOwner(port) !== 'self') { …; return false; }` 在建连之前 | ✅ 全覆盖 |

反面向核对：`auth_begin`（`:715`、`:1172`）、`auth_proof`（HMAC proof，`:784`、`:1209`）均不含 secret 本身，无需守卫。`src/web-gui/`、`src/daemon/`、`src/cli/` 经 grep 无独立 auth 发送构造（CLI 的 bridge 会话链走 `sendToBridge` → `_doConnect`，同受守卫）；`port-listener-owner.ts:16` 注释自述 web-gui 的同型探测只取 pid 供 kill 比对、不发 secret，与 grep 结果一致。**未发现漏守卫的发送路径。**

### A-2 Windows 分支（`buildWindowsProbeArgs`）逻辑审查

文件：`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\manage-tools-peer-check\src\core\port-listener-owner.ts:73-88`

- **语法**：7 条语句以 `;` 连接，括号/引号逐对核对平衡；第 4 条语句内 `{ }` 脚本块中的 `;` 属同一管道表达式，顶层拼接不产生歧义。PowerShell 5.1（System32 绝对路径，`:58-61`）具备 `Get-CimInstance`/`Invoke-CimMethod`。
- **注入面**：port 在 `:51-53` 校验为 1-65535 整数、`:185` 入口再校验一次后才进正则插值，无元字符可能；`execFile` 数组形式（`:42`）不经 shell，PowerShell 路径取 SystemRoot 绝对路径不经 PATH。**无注入面，结论成立。**
- **netstat 行筛选**（`:78-80`）：`-ano -p TCP` 输出列固定为 Proto/Local/Foreign/State/PID，取 `$f[1]`（本地地址以 `:port` 结尾）+ `$f[2]` 匹配 `^(\[::\]|0\.0\.0\.0):0$`（外部地址）+ `$f[-1]` 正整数。**逻辑成立**：监听套接字的外部地址恒为 `0.0.0.0:0` / `[::]:0`，ESTABLISHED/TIME_WAIT 等外部地址为对端 → 被排除；出向连接本地端口恰为该端口的概率与"外部地址 :0"条件交集为空；表头行字段数 <5 被过滤；不匹配 `LISTENING` 字样，非英文系统（中文"侦听"）安全。
- **误判方向**：判 self 的唯一条件是 CIM 查到的属主 SID == 当前用户 SID（`:83-84`），即进程确属当前用户。"同一用户下的其他进程可通过核验"是**已如实声明的残余面**（`port-listener-owner.ts:12-14`），不是缺陷。netstat→CIM 间隙的 pid 复用 TOCTOU 理论存在，属固有窗口、量级可忽略。
- **失败分支落点**：命令失败/超时 → `:189` unknown；输出不认识/结论后有噪声 → `:91-95` 只认最后一个非空行的 `self`/`other`；脚本内查不到监听/`$me` 为空 → `:81` 输出 `unknown` 后 exit；CIM 属主查询被拒（非管理员查系统进程，ReturnValue≠0）→ `:84` unknown；`probeListenerOwner` 外层 try/catch（`:193-195`）兜底 unknown。**全部失败分支落到 unknown（fail-closed），核实无误。**
- **多监听者优先级**：`:85` other > unknown > self，保守方向正确（IPv4/IPv6 双栈监听时任一非本人即拒）。

### A-3 POSIX 分支（`probePosix`）审查

文件：`port-listener-owner.ts:154-179`

非 root **不可能把别人的监听误判成 self**：Linux 下 `ss -tlnpH`（`:163`）对他人套接字不给 `pid=`（空集回落 lsof）；非 root `lsof -i` 只报本用户进程（查不到 → `:169` unknown）；一旦拿到 pid，uid 读取走 `/proc/<pid>/status`（world-readable，`:137-146`）或 BSD `ps`，uid ≠ me 即 `other`（`:176`）。查不到 uid（进程退出/ps 失败）→ unknown。macOS 无 ss、`/proc` 不存在走 lsof+ps，同上 fail-closed。`me === undefined` → unknown（`:160`）。**结论成立。**

### A-4 状态机审查

- **editor（`EditorConnection.ts`）**：TTL 分支 `:529-531` 先 assert 后明文；crFallback 分支 `:551-561` assert 抛出时 `:554-555` 的记忆写入不会执行——**被拒时降级记忆确实不写入**，测试 `test/editor-connection.test.js` 新增用例有 `expect(conn._useLegacyAuth).toBe(false)` 直接断言。
- **bridge（`bridge-client.ts`）**：降级记忆置位从"catch 内先置位再重连"改为"`await _openSocket(timeout, true)` 成功后置位"（`:631-636`）。语义变化：① 核验拒绝 → 不置位 ✅；② 明文重连因其他原因失败（如游戏恰在此刻退出，ECONNREFUSED）→ 也不再置位。旧语义下②会置位并在 TTL 内直接明文重试；新语义下下次连接重走 CR 探测。方向更安全且 CHANGELOG 已披露，可接受。
- **editor 被拒的副作用**：`performAuth` 抛 `PEER_UNVERIFIED` → `connect()` 的 auth catch（`EditorConnection.ts:255-283`）`authFailureCount++`、5 次后 5min lockout（`:257-259`）、`reconnectEnabled=false` + `fireReconnectExhausted` → `handleStall` 降级 headless（`EditorConnectionManager.ts:210-213, 287-298`）。**判定：可接受**——对端不可信时降级 headless 是合理的 fail-closed 终态，且 lockout 为该循环提供了有限终止；但语义上把"端口被他人占用"混入"认证失败"计数（含 B-2 讨论的探测开销），见 Nits #2。

### A-5 未核实处

- Windows 探测"实测约 2s"（`port-listener-owner.ts:65` 注释、CHANGELOG）与真实环境冒烟结论（`test/core/port-listener-owner.test.ts:157-158` 注释）：**未核实**（静态审查不起子进程、不跑测试）。
- PowerShell 脚本仅做纸面推演，未在真机执行验证（`GODOT_MCP_E2E_PEER_OWNER=1` 门控的冒烟测试存在，跑不跑由实现方决定）。

---

## B. 第 1 项改动（manage_tools 归入 core）的副作用

- **profile 可见性**：`PROFILES` 全部预置档（`tool-registry.ts:206-218`）均含 `core`，`expandGroups` 按 `TOOL_GROUPS` 展开 → manage_tools 随 core 出现在 basic/lite/minimal/slim/bridge_dev/3d_dev/full 的 tools/list。这正是修复意图，静态核算成立。
- **`toolToGroup` / `isToolAllowed`**：`:250-255` 构建映射时 manage_tools 从"不在映射"变为 `core`；`isToolAllowed`（`:307-312`）先查 `ALWAYS_ALLOWED`（`:258` 仍含 manage_tools），调用许可语义不变。
- **`getGroupForTool`**：返回值从 `undefined` 变 `'core'`。两处消费方：`src/tools/manage-tools.ts:137`（discover 的组标注，显示更准确）；`src/capability/extract.ts:33`（原 `?? (tool.name === 'manage_tools' ? 'core' : 'unknown')` 兜底变成死代码，见 Nits #3）。均无破坏。
- **deactivate / protected**：core 组 `protected: true`（`tool-registry.ts:173`），`src/tools/manage-tools.ts:251-256` 对 protected 组拒绝 deactivate——manage_tools 随 core 不可停用，与其"唯一入口"地位一致。
- **READ_ONLY 过滤**：`ToolDispatcher.getFilteredTools`（`ToolDispatcher.ts:203-207`）在 profile 过滤之前按 `readOnlyGuard.check` 过滤，manage_tools 在 READ_ONLY 模式下的可见性由 readOnlyGuard 决定——该路径本批**未改动**，无回归面。
- **slim 兜底**：`ToolDispatcher.ts:232-237` 只保证 `godot_advanced_tool`，与 manage_tools 无关。
- **B-4（重要，已自愈）**：`test/regression/defects.ts:1124-1132` 的 `asset-android-tool-orphan` 探测器以 `f.slice(indexOf('export const TOOL_GROUPS'), indexOf('ALWAYS_ALLOWED'))` 截取扫描窗——注释里若出现 `ALWAYS_ALLOWED` 字面量会把截取终点提前到注释处，使 asset/android 组落在窗外、探测器误报复发。审查首份 diff 的注释原文含该字面量，当前版本已改写为"恒允许清单"（`tool-registry.ts:167-172`）并加了说明注释。**该改写是必要的**，且从侧面印证主会话测试在并发驱动修复。
- **godot-server.test.js 的 lite 清单断言**已同步加 `'manage_tools'`（`test/godot-server.test.js:520`）。

---

## C. 测试质量

- **断言对象是"服务端实际收到的报文"**：editor 侧 `test/editor-connection.test.js` 用假插件记录 `receivedRaw`（每条原始 ws 帧），断言 `methods === ['auth_begin']` 且任何帧不含 secret 字面量、`_useLegacyAuth === false`；bridge 侧 `test/bridge-legacy-peer-owner.test.ts:94` `leaked()` 对服务端收到的全部原始行查 SECRET 子串。**这类断言真正证明了"明文 secret 从未上线"，质量合格。**
- **替身写法**：`vi.hoisted` + `vi.mock` 是 Vitest 标准提升模式，mock factory 提供 `probeListenerOwner` + `PEER_UNVERIFIED` 两个被导出符号，与 `EditorConnection.ts:6` / `bridge-client.ts:29` 的 import 面吻合；`test/editor-connection.test.js:1` 显式 `import { expect, vi } from 'vitest'`，无空转风险。三处既有降级链路测试（`test/bridge-legacy-auth-reset.test.ts:10-16`、`test/editor-connection-manager-recovery.test.ts:17-24`、`test/editor-connection.test.js:9-15`）都以 `self` 替身保持原时序——必要且正确（否则这些用例会在 Windows 上真起 PowerShell）。
- **本机环境依赖**：`test/core/port-listener-owner.test.ts` 全部用注入的 `CommandRunner`/`UidReader` 与 stub 的 `process.platform`（`:62-74` afterEach 还原），不依赖真 PowerShell/lsof/ss；真实环境冒烟 `describe.skipIf(!process.env.GODOT_MCP_E2E_PEER_OWNER)`（`:159`）与新文件 `test/e2e-legacy-peer-owner-real.test.ts:12` 同款门控，**默认跳过**。✅
- **覆盖面**：editor 的 TTL 分支拒绝、cr-probe 降级拒绝、self 照旧、CR 路径零查询（`mockProbeOwner` not called）四态齐；bridge 的首连降级拒绝/成功、TTL 记忆分支拒绝、`isBridgeReady` 拒绝/成功、`GODOT_MCP_REQUIRE_CR_AUTH=true` 硬锁优先（且断言 `mockProbeOwner` 未被调用）齐。未测的只剩"owner 在探测与发送之间翻转"这类 TOCTOU，属固有窗口，不强求。
- 小缺口：`port-listener-owner.test.ts:54` 断言 `'0\\.0\\.0\\.0):0$'` 只锚了 IPv4 半边（`[::]:0` 半边无显式断言），纸面核对源码 `:79` 两分支均在——nit 级。

---

## D. 仓库级约束（AGENTS.md 独立核查）

依据 `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\manage-tools-peer-check\AGENTS.md`：

| 约束 | 核查结果 |
|------|---------|
| 禁止手改生成产物（capability-matrix、build/ 等，AGENTS.md:75-81） | `git status` 无 `docs/capability-matrix.*`、无 `build/`、无 `package-lock.json` ✅ |
| capability-matrix 是否需重建（AGENTS.md:295-297「改动工具清单后必跑 build-matrix」） | 本批不增删工具/action，仅组归属变化；且 `extract.ts:32-33` 在改动**之前**就把 manage_tools 兜底归 `core`，矩阵输出本就按 core 计——**无漂移，无需重建**（静态推断；未实跑 `build-matrix` 比对，标未核实）。CHANGELOG "能力矩阵无漂移" 的声明与代码一致 ✅ |
| `.claude/rules` 与 `rule-templates.ts` 双副本（AGENTS.md:398-405） | 两者均不在改动清单 ✅，无同步义务 |
| 版本号「默认不发版」（AGENTS.md:287） | `package.json` 未动，CHANGELOG 写 `[Unreleased]` 段 ✅；未触发规则模板 bump 硬门禁 |
| 审查文档产出（AGENTS.md:314-322） | 即本文件 |
| **⚠️ 改动面完整性** | **`test/fixtures/gdscript-check/project.godot` 被删一行 `MCPBridge="*res://mcp_bridge.gd"`，不在任务改动面声明内，也无任何注释说明——见 Blocking #1** |

---

## E. 文档与代码一致性

- **README.md:236**（basic 27 条 = 46 顶层工具中 26 个 + 内联 confirm_and_execute）：静态核算吻合——basic 组展开注册工具 = core 10（project/scene/script/runtime/validation/godot_get_context/runtime_assert/help/audit/manage_tools）+ bridge 2 + animation 3 + audio 1 + signal 1 + visual 3 + code 4 + profiler 2 = 26，加内联 1 = 27。`manage_tools` 从"ALWAYS_ALLOWED 恒可调但不可见"的旧表述改为可见，与 `ToolDispatcher.ts:187-228` 行为一致 ✅。
- **README.md:718 / docs/使用指南.md:688**（`GODOT_MCP_BRIDGE_REQUIRE_CR_AUTH` 默认值描述补归属核验）与 `bridge-client.ts:642-646, 706` 一致 ✅。
- **docs/error-codes.md:16-17**：bridge 侧错误 message 确以 `[PEER_UNVERIFIED]` 开头（`bridge-client.ts:657-661`）；editor 侧 `establish` 失败 detail 为 `"Editor connection failed: {msg}"`（`EditorConnectionManager.ts:278-283`），msg 含 `[PEER_UNVERIFIED]` 前缀（`EditorConnection.ts:621-624`），"detail 含 [PEER_UNVERIFIED]"表述成立 ✅。
- **CHANGELOG [Unreleased]**：两条目与代码行为逐点对得上；一处措辞问题见 Nits #4。数字类声明（stdio 冒烟 27/27/11/12/17/19/47、探测约 2s）未核实。

---

## Blocking Issues

1. **未声明的共享 fixture 改动：`test/fixtures/gdscript-check/project.godot` 删除了 `MCPBridge="*res://mcp_bridge.gd"`（diff 删 1 行），任务改动面声明未列、无注释说明。** 该行是 commit `711c5cd0`（批 D audit:tools，2026-10-26）**有意添加**的：同 commit 的 `.gitignore` 把 `test/fixtures/gdscript-check/mcp_bridge.gd`（fixture 根的运行时拷贝件，非 `src/scripts/` 下那份）登记为"qa auto_install_bridge 拷贝件同款运行时产物"，`test/fixtures/tool-audit/specs/game.json` 的 bridge 契约（wait_for_node /root/Main + errors max_count=0）依赖该 autoload 在 audit:tools 实跑时生效。删行后：(a) 若 audit:tools 运行时会由 auto_install 重写该行则可能无害，(b) 但也可能改变 errors 基线或使 autoload 断链——**两种解读未经运行验证，均无法在本静态审查中裁决（未核实）**。它要么是本会话工具链（对 fixture 跑过 install/uninstall 类操作）留下的意外副产物，要么是未声明的有意修复——无论哪种都必须由实现者二选一：**还原该行，或补充声明 + 给出 audit:tools / check:gdscript 仍通过的验证证据**。

---

## Nits

1. **`isBridgeReady` 轮询内每次降级都起子进程探测**：`bridge-client.ts:1283-1307` 每 500ms 一轮 `probeOnce` → `probeCr`（1s 超时）收到 error 即调 `degradeProbeLegacy` → `probeListenerOwner`（`port-listener-owner.ts:37` 上限 8s）。owner≠self 且 secret 存在时，整个 wait_for_bridge 窗口会以"每轮一次 PowerShell/lsof spawn"的节奏跑满 deadline。建议按 port 加短 TTL 的 verdict 缓存，或 guard 拒绝后对该端口短路至窗口结束。
2. **editor 侧把 `PEER_UNVERIFIED` 计入 authFailureCount**（`EditorConnection.ts:255-259`）：对端不可信与认证失败共用计数与 lockout，且 TTL 窗口内每次重连都伴随一次 ~2s 探测。终态安全（降级 headless + lockout 有限终止），但值得在 `assertLegacyPeerTrusted` 注释里把这两个副作用写明，便于后人排查"端口被占后 server 沉默降级"。
3. **`src/capability/extract.ts:33` 的 manage_tools 兜底成为死代码**：`getGroupForTool('manage_tools')` 现恒返回 `'core'`，`?? (… ? 'core' : …)` 分支不可达。可顺手清理（保留亦无害，但注释 `:32` 的前提已失效，易误导）。
4. **CHANGELOG "四个降级决策点" 的括号列举实际是 5 条路径**（editor TTL 分支 + editor cr-probe 分支 + bridge `_doConnect` 两分支 + `degradeProbeLegacy`）；按守卫代码点算是 4 处（EditorConnection×2、`_openSocket:706`×1、`degradeProbeLegacy:1228`×1）。建议改为"4 处守卫覆盖 5 条降级路径"之类的精确表述。
5. `test/core/port-listener-owner.test.ts:54` 的脚本内容断言只锚 IPv4 半边 `0\.0\.0\.0):0$`，未显式断言 `[::]:0` 分支存在（源码 `:79` 有）。
6. CHANGELOG/注释中"Windows 实测约 2s""stdio 冒烟 27/27/11/12/17/19/47"为运行时实测数字，本次静态审查未能复现（minimal=11 与 `MINIMAL_TOOLS.size` 断言、basic=27 与静态核算相符，其余未核实）。

---

## 值得记进 memory 的工程教训

1. **被正则截取扫描的文件，注释里的标识符字面量会改变扫描终点**：`test/regression/defects.ts` 的 detect 闭包用 `slice(indexOf('export const TOOL_GROUPS'), indexOf('ALWAYS_ALLOWED'))` 划窗，在 tool-registry.ts 注释里写 `ALWAYS_ALLOWED` 会让 asset/android 组落到窗外、防复发探测器误报"复发"。给这类文件加注释前先 grep 它在 defects.ts 里的截取方式（本批实现者已自己踩到并修掉）。
2. **守卫放在"发送函数的唯一入口"比放在各调用点防漏**：明文 secret 的守卫放 `_openSocket(legacyAuth=true)` 内部（`bridge-client.ts:706`），使 TTL 记忆分支与降级分支天然都被覆盖；editor 侧因明文发送在私有方法内、调用点只有两个，逐调用点前置守卫也成立——两种布局都以"grep 全部发送点逐一回溯守卫"为验收动作。
3. **fail-closed 的三态核验在权限受限环境会系统性拒绝**：Windows 非管理员查不了系统进程属主（ReturnValue≠0 → unknown → 拒绝），POSIX 非 root 看不到他人监听（unknown → 拒绝）。这类设计必须配套两条：文档如实声明边界（本批 CHANGELOG 已做）+ env 硬锁逃生口之外的**可用性出口**（错误消息里给"释放端口/换端口/升级插件"指引，本批已做）。

---

## 实现者复核与处置（2026-12-07，主会话；审查文档定稿后追加）

审查快照之后又有四处改动，均已回归：`src/capability/extract.ts`（移除失效兜底）、`CHANGELOG.md`（措辞）、`test/core/port-listener-owner.test.ts`（断言补强）、`src/core/EditorConnection.ts`（仅注释，行号较审查时后移 3 行）。

### 阻断项

| # | 复核 | 处置 |
|---|---|---|
| 1 | **成立，但不是有意改动。** `test/fixtures/gdscript-check/project.godot` 那一行是被测试运行改写的：新建的 worktree 里没有 `.gitignore` 第 102 行忽略的运行时拷贝件 `mcp_bridge.gd`（主检出里有），对夹具跑 Godot 导入时悬空的 autoload 行被删掉。`check:gdscript` 和每一轮全量测试都会复现 | 已还原到 HEAD（`git checkout -- test/fixtures/gdscript-check/project.godot`），最终 `git status` 不含该文件。没有改任何逻辑，所以不需要补 audit:tools 的验证 |

### Nits

| # | 复核 | 处置 |
|---|---|---|
| 1 | 现象属实 | **不采纳。** 旧版 bridge 在场时第一轮探测就判完，只查一次；被冒充时每轮多一次约 2 秒的查询并记一行告警，到 `bridge_timeout` 为止。加缓存要引入新的模块级状态和测试复位口径，`AGENTS.md` 明确不鼓励。留作后续观察 |
| 2 | 属实 | 采纳：在 `assertLegacyPeerTrusted` 的注释里写明副作用（计入认证失败计数、触发降级 headless；之后的 rebuild 新建实例） |
| 3 | 属实 | 采纳：`extract.ts` 移除 `manage_tools` 专用兜底并更正注释；`diff-matrix` 确认矩阵输出不变 |
| 4 | 属实 | 采纳：`CHANGELOG` 改为“4 处核验调用覆盖 5 条降级分支” |
| 5 | 属实 | 采纳：断言改为同时锚定 IPv4 与 IPv6 两半边 |
| 6 | 静态审查无法核实 | 运行时数字以主会话的实测输出为证，见下 |

### 主会话独立复核

- `src` 里明文密钥发送点共 3 处（`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\manage-tools-peer-check\src\core\EditorConnection.ts:669`、`D:\GitHub\godot-mcp-series\godot-mcp-enhanced\.claude\worktrees\manage-tools-peer-check\src\core\bridge-client.ts:713` 和 `:1237`），每处之前都有核验调用——与审查 A-1 一致（主会话自己 grep 的结果）。
- 内置安全审查（`/security-review`，识别子任务加误报过滤，只审未提交的这一批）：候选 0 条。

### 复核后判定

**SHIPPED WITH NITS**（阻断项已消除；6 条 Nits 中 4 条已处置、1 条有理由不采纳、1 条以实测为证）。

### 验证证据（主会话，2026-12-07）

- lint 0 错误；`typecheck:helpers`、`build` 通过；CI 的 10 个检查脚本全部 exit 0（`check:gdscript` errors=0）；`diff-matrix` no drift。
- 红绿：撤掉源码修复后 12 个回归用例失败，恢复后通过。
- 真实 stdio 冒烟：`tools/list` 条数为 默认/basic/lite 27、minimal 11、slim 12、bridge_dev 17、3d_dev 19、full 47，全部含 `manage_tools`。
- 归属核验实测（Windows 11，非管理员）：本进程监听 → `self`（约 2 秒）；系统服务的 135 和 445 → `unknown`（查属主返回码 2，拒绝访问）；无人监听 → `unknown`。
- 全量测试（CI 并发口径 `--maxWorkers=2`，`GODOT_PATH` 指向 console 版 Godot）：561 文件 543 passed / 18 skipped / 0 failed；8500 用例 8398 passed / 102 skipped / 0 failed。默认并发的三轮里出现过与改动无关的“真跑 Godot”用例失败（分别 0、1、4 个，单独重跑均通过）；其中第一轮另有 3 个由本批改动引起的失败，已修。还原夹具与追加本节后于 2026-12-08 带 build 复跑全量（`npm test -- --maxWorkers=2`，耗时 411.40s）结果一致（543/561 文件、8398/8500 用例、exit=0）；对应提交 `460a29de` 与 `e795788e`。

### 未验证与已知边界

- POSIX 分支（`ss` / `lsof` / `/proc` / `ps`）只有注入命令结果的单元测试，未在真实 Linux / macOS 上执行。
- Windows 非管理员拿不到别的账户进程的属主，`other` 判定在本机只有替身用例覆盖。
- 同一用户下的其他进程仍能通过核验（已声明的边界）；要彻底关闭明文降级用 `GODOT_MCP_EDITOR_REQUIRE_CR_AUTH` / `GODOT_MCP_BRIDGE_REQUIRE_CR_AUTH=true`。

---

## 二次独立审查与修复收口（2026-12-08）

2026-12-08 对合入主仓后的 4 个提交（`460a29de`、`e795788e`、`503822a2`、`fae18dfe`）执行了独立代码审查与本机 Windows 实测，发现首轮纯静态审查遗漏的 4 项问题并已同步修复：

| # | 级别 | 首轮漏检项 | 修复与证据 |
|---|---|---|---|
| 1 | 重要 | **Windows `netstat -ano -p TCP` 只查 IPv4（0 行 IPv6）**：本机 Windows 11 实测纯 IPv6 (`::1`) 监听返回 `unknown`，导致双栈劫持可绕过且纯 IPv6 合法端被误拒；另 `^[1-9][0-9]*$` 静默过滤 PID=0 监听行 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\src\core\port-listener-owner.ts` 改为合并 `@(netstat -ano -p TCP)+@(netstat -ano -p TCPv6)` 并保留 PID=0 归为 `unknown`；`test/core/port-listener-owner.test.ts` 新增纯 `::1` 真实环境测试，实跑通过 |
| 2 | 重要 | **Linux 非 root `ss` 混行绕过 & macOS `lsof -t` 通配双绑盲区**：`parseSsPids` 只提取 `pid=` 而忽略不含 `pid=` 的他用户 LISTEN 行，无 `pid=` 时回落 `lsof` 可能掩盖他人套接字；macOS `lsof -t` 丢弃绑定地址无法分辨 `*:port` 与精确 `127.0.0.1:port` | Linux 升级为优先零子进程直读 `/proc/net/tcp` 与 `/proc/net/tcp6`（非 root 覆盖双栈与全用户 uid，`tcp6` 半残 fail-closed），不可用时回落 `ss` 按行严检（`parseSsListeners`）；macOS 改用 `lsof -nP -iTCP:<port> -sTCP:LISTEN -Fpun` 校验全部监听者属当前用户且至少一条精确绑定 `127.0.0.1:<port>`/`[::1]:<port>`；全平台多监听者按 `other > unknown > self` 对齐 |
| 3 | 中 | **`EditorConnection.performAuth()` 2~8s 异步阻塞期缺少代际校验**：挂起期间 `disconnect()` 或新一轮 `connect()` 发生后，旧探测唤醒会脏写 `_useLegacyAuth`、向新 `ws` 发明文或累加新连接 `authFailureCount`；TTL 分支早于判空守卫 | `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\src\core\EditorConnection.ts` 为 `performAuth`/`challengeResponseAuth`/`legacyPlaintextAuth` 传入 `gen`/`ws`、前置判空、每次 `await` 后及 `connect()` 成功/异常分支复核代际；`test/editor-connection.test.js` 补两条竞态回归用例通过 |
| 4 | 文档 | `docs/THREAT_MODEL.md` §2.6/§2.7 仍停留在旧明文描述；`README.md` 与 `docs/使用指南.md` 环境变量表缺 `GODOT_MCP_EDITOR_REQUIRE_CR_AUTH`；本审查文档前文含临时 worktree 失效路径与行号漂移（注：前文作为历史快照保留，现行主仓路径请以 `D:\GitHub\godot-mcp-series\godot-mcp-enhanced\` 为准） | 已同步更新 `docs/THREAT_MODEL.md`、`README.md`、`docs/使用指南.md`、`CHANGELOG.md` 并在 `port-listener-owner.ts` 头注释补明 macOS 非 root `lsof -t` 边界 |
| 5 | 附带修复 | `EditorConnection.ts:213` 拼接 WebSocket URL 时对 `host === '::1'` 未包方括号（白名单允许 `::1`，但裸拼 `ws://::1:port` 会抛 `Invalid URL`） | `EditorConnection.ts` 改为 `host.includes(':') ? \`[\${host}]\` : host`（保持 `ws://` 单点）；在 `test/editor-connection.test.js` 与 `test/e2e-legacy-peer-owner-real.test.ts` 补齐 `host="::1"` 单测与 Windows 真机明文降级端到端用例 |

### 二次修复验证证据（2026-12-08）

- `/verify`：`typecheck PASS`、`lint PASS`（`--max-warnings 533`，0 error）、`build PASS`；`npm run diff-matrix`（no drift）、`check-token-budget`（0 error）全绿；
- `GODOT_MCP_E2E_PEER_OWNER=1` 定向与真机回归（含本机 Windows 11 真机 IPv4 + 纯 IPv6 `::1` 端口探测与 `EditorConnection` 纯 `::1` 明文降级端到端验证、Linux `/proc/net/tcp{,6}` 与 `ss` 混行、macOS `lsof -Fpun` 精确回环绑定、EditorConnection 两项代际竞态用例、`defects-fixed` 回归网）：全绿；
- 完整全量测试（`GODOT_PATH=D:/godot/Godot_v4.7.2-stable_win64_console.exe`，CI 并发口径 `npm test -- --maxWorkers=2`，耗时 415.81s）：**562 文件 543 passed / 19 skipped / 0 failed，8514 用例 8406 passed / 108 skipped / 0 failed（exit=0）**。
