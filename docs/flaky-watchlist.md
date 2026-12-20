# flaky 测试观察名单

> 活文档：登记**偶发失败（flaky）但未修复**的测试用例，追踪复发频次。
> 与 `test/regression/defects.ts` 的分工：defects 体系管**源码缺陷的防复发断言**（静态 grep / 行为断言，稳定可测）；本档案管**测试基建自身的偶发行为**（竞态、环境态污染、时序敏感），无法用稳定断言钉住，只能靠复发时人工计数。
>
> **记录规则**：每次全量测试遇到下表用例失败，先单跑复验（`npx vitest run <file> -t "<用例名>"`）——单跑绿 = flaky 复发，追加一行复发记录；单跑也红 = 已转稳定失败，升级为缺陷（开 defects 条目或 issue）。连续两次全量绿不删条目（保留累计视角）。
>
> 里程碑基线（2026-11-23，0.40.0 → 0.40.1 清债批）：coverage 82.4/74.92/85.59/84.18、lint 533 warnings、vitest 全量首跑 1 skip。
>
> **并发口径差异（2026-11-25 注）**：CI 的全量 vitest 是 `--maxWorkers=2`（`.github/workflows/ci.yml` 的 Run vitest 步），本地 `npm test` 不限 worker 数（默认按核数，20 核机器上并发压力远大于 CI）。下面 FLAKY-003 起的三条都出现在本地全量里，单跑均绿。

---

## FLAKY-001 · defects-fixed 复发计数偶发非 0

- **首见**：2026-11-22（memory-guard 三期全量首跑，终审 Deferred #9）
- **位置**：`test/regression/defects-fixed.test.ts`（FIXED 33 条 `detect() === 0` 硬断言族中的某条；具体用例名三期会话 worktree 已清理不可考，**复发时补名**）
- **现象**：全量跑偶发某条 FIXED 用例 `detect()` 返回非 0（复发误报）；单跑即绿
- **疑似机理**：全量并发下其它测试用例污染源码形态扫描的输入（文件系统/模块状态竞态），非真复发
- **处置倾向**：观察。若复发频次 ≥ 1 次/周，考虑给 defects-fixed 单独开 worker（vitest config pool 隔离）
- **复发记录**：（暂无）

## FLAKY-002 · vitest worker teardown 竞态

- **首见**：2026-11-22（memory-guard 三期全量首跑，终审 Deferred #9）
- **位置**：vitest worker teardown 阶段（非业务用例断言；具体 worker/用例归属三期会话不可考，**复发时补名**）；2026-12-19 复发时 vitest 把它归属到 `test/cli/init.test.ts`（报错段里的 "This error originated in … test file"），那个文件本身的用例都通过
- **现象**：全量跑偶发 worker teardown 报未捕获错误/句柄未关类失败，测试本体已过。2026-12-19 的形态：汇总行多出 `Errors 1 error`，`Unhandled Rejection` 段是 `EnvironmentTeardownError: [vitest-worker]: Closing rpc while "onUserConsoleLog" was pending`——worker 收尾、关闭通道的时候还有一条控制台日志回调没处理完。vitest 的退出码因此是 1，用例 8595 条通过 / 104 条跳过 / 0 失败
- **疑似机理**：fake timers / PowerShell 子进程 / 临时文件句柄在 worker 撤收时序里未完全释放（memory-guard 相关测试大量使用三者）
- **处置倾向**：观察。teardown 失败不影响用例判定语义，优先级低
- **复发记录**：2026-12-19 推送前模拟 1 次（全新浅克隆，Godot 4.7.2，`--maxWorkers=2 --coverage`，冷缓存的首轮）；同一克隆同口径紧接着复跑，退出码 0（8595 条通过 / 104 条跳过）；2026-12-20 推送前模拟又 1 次（master `08ed892c` 的全新浅克隆，Godot 4.7.2，`--maxWorkers=2 --coverage`，同样出在冷缓存的首轮：用例 8626 条通过 / 104 条跳过 / 0 失败，汇总行多出 `Errors 1 error`，归属文件同样是 `test/cli/init.test.ts`）；同克隆同口径紧接着复跑，退出码 0（8626 条通过 / 104 条跳过，388 秒）。两次都出在冷缓存的首轮，紧接着的第二轮都通过。2026-12-20 主检出全量又 1 次（分支 `fix/b1b2-fixture-leak-20261220` 的工作区，Godot 4.7.2，默认并行，不带 coverage，起跑时机器负载 5%：用例 8631 条通过 / 104 条跳过 / 0 失败，汇总行同样多出 `Errors 1 error`，归属文件同样是 `test/cli/init.test.ts`）；单跑该文件 3 passed。与前两次不同，这次不是全新克隆冷缓存的首轮
- **核查**：全量日志里 `grep -n "Unhandled"`；`Unhandled Rejection` 段下一行的 "This error originated in" 给出归属文件。退出码非 0 而 `Tests` 行是 0 失败时，先看这一段

## FLAKY-003 · qa「立即返回」计时断言与被 mock 的套件时长没有余量（已修复）

- **首见**：2026-11-25（门禁修复批 `fix/ci-gates-20261125` 顶点 `928961ad` 全量首跑）
- **位置**：`test/qa-tasks-wire.test.ts`，用例「声明 tasks 能力的客户端：qa run → 立即返回 + _meta.relatedTask.taskId = run_id；tasks/get 轮询到终态」
- **现象**：`expect(Date.now() - t0).toBeLessThan(150)` 实测 159ms；同顶点第二跑通过；单跑 3 次通过
- **根因（已证实）**：阈值 150ms 与被 mock 的后台套件时长（`sleep(150)`）相同，零余量——事件循环停顿一次就越线，而行为本身是对的（同用例的 `status` 快照断言已证明返回早于完成）。复现：40 个忙循环进程压 20 核，12 轮里 1 轮失败（实测 403ms）
- **修复**：commit `2d1fb9dd`——模拟套件改 2000ms、阈值改 1000ms。变异检验：把实现临时改成同步路径（等套件完成再返回），用例仍失败在计时断言上（实测 2036ms）；同款负载下复跑 20 轮 0 失败
- **代价**：用例耗时由约 0.2s 增至约 2s；能抓到的「返回前等待」从 ≥150ms 变为 ≥1000ms
- **同族暴露面（未修，风险假设）**：① `test/qa-index.test.ts` 两处同形态断言，余量同样很小——阈值 150ms 对后台 200ms、阈值 80ms 对后台 100ms，测的是同一条自动异步分流路径，但直接调 handler，比 dispatcher 往返轻；② `test/tools/workflow.test.ts` 的「waitMs(0) 立即通过」阈值 80ms，比较对象是被测实现内部的 100ms 定时器，要确定性得上 fake timers。**复现尝试**：`qa-index` 整文件在 40 个与 100 个忙循环进程压 20 核下各跑 15 与 10 轮，均未复现（三次全量里也都通过）——按「无法复现只记录不修」登记。该负载只在启动突发的那一轮复现过上面已修的那条，对全量里的真实压力（同步 I/O 阻塞、GC 停顿）不是好的代理，不等于没有风险。定位命令：`grep -nE 'Date\.now\(\) - t0\)\.toBeLessThan' test/qa-index.test.ts`。仓内同形态的「`Date.now()` 差值 < 阈值」断言共 4 个文件（`grep -rlE 'Date\.now\(\) *- *[A-Za-z_0-9]+ *\)\.toBeLessThan' test/`），另两处余量充足（5s 对 30s 超时、2s 对快速停止）
- **复发记录**：（修复后暂无）

## FLAKY-004 · init.test.ts 的 afterEach 清理临时目录偶发 ENOTEMPTY（已加修复，真实触发者未定）

- **首见**：2026-11-25（同分支同顶点全量第二跑）
- **位置**：`test/cli/init.test.ts` 的 `afterEach`（`rmSync(testDir, { recursive: true, force: true })`），报在用例「uses default name when no args」之后
- **现象**：`ENOTEMPTY, Directory not empty: 'C:\Users\wgt\AppData\Local\Temp\mcp-init-test-…'`；首跑通过；单跑 3 次通过
- **已排除**：`init` 命令全是同步 fs 调用，目录名按毫秒唯一，进程内没有并发写入者
- **已证实（错误码的来向）**：删除进行时目录里仍有或又出现目录项。另一线程持续往目录里写文件时，默认选项稳定报 `ENOTEMPTY`（3/3，约 105ms）。别的进程以不含删除共享的方式占用文件或目录句柄、或把 cwd 放在目录内时，默认报 `EPERM`。本机（Windows 11 + Node 24）上含删除共享的句柄不阻塞删除
- **未定**：真实运行里是哪个外部进程造成目录项残留（杀软扫描、索引器是常见嫌疑，未能复现）
- **修复**：commit `b8a8f0a2`——`maxRetries: 5, retryDelay: 100`（线性退避，合计 1.5s，只在被干扰时才等）。实验里干扰一停即删成功（约 0.9s）
- **同类暴露面（未修，已登记待立项）**：全仓调用 `tmpdir()` 的测试文件 161 个（`grep -rlE 'tmpdir\(\)' test/ --include=*.ts --include=*.js | wc -l`），其中带删除重试的只有本文件（`grep -rlE 'maxRetries|retryDelay' test/`）；`test/cli/clients/cursor.test.ts` 有一段自制重试循环，重试之间没有等待。且这些目录都落在 C 盘系统临时目录，与「测试数据放项目目录内」的约定不一致
- **复发记录**：2026-12-20 21:17，同类暴露面第一次实际触发，在另一个文件——`test/game-templates.test.ts:131`（「init --template 落地四件套」用例末尾的 `rmSync(sandbox, { recursive: true, force: true })`，沙箱前缀 `gme-init-`）。全量（Godot 4.7.2，默认并行，起跑时负载 5%）1 条失败 / 8630 通过 / 104 跳过，报错文字与首见相同（`ENOTEMPTY, Directory not empty`，目录 `gme-init-IbYMhb`）；用例里的断言都通过，失败在收尾的删除上；单跑该文件 16 条通过。同机当时另有两个会话在跑不到 1 分钟的 GUT 短跑，是否相关没有核实。沙箱目录 `gme-init-IbYMhb` 因此留在系统临时目录（删除抛错后没有第二次清理）。未修：这个文件没有删除重试，属于上面登记的同类的暴露面。

## FLAKY-005 · B2「DISABLE 下不得起监听」全局探测 9081 端口，受并发 e2e 干扰（已修复）

- **首见**：2026-11-25（同分支顶点 `b8a8f0a2` 全量第三跑）
- **位置**：`test/e2e-bridge-port-linear-b1b2.test.ts`，用例「B2: GODOT_MCP_BRIDGE_DISABLE=1 spawn → 无监听日志无窗口 secret 文件」
- **现象**：`DISABLE 下不得在默认窗口起监听: expected true to be false`；前两跑通过；单跑 2 次通过
- **疑似机理**：用例起一个 `GODOT_MCP_BRIDGE_DISABLE=1` 的游戏进程后，全局探测 9081 端口 8 秒并断言无人监听，前提是「窗口内只可能有本实例」。本地全量并发时，别的 e2e 文件也在起带 bridge 的游戏（默认随机起点落在 9081–9090 窗），任一个恰好占住 9081 就会误报。未直接观测到占用者，属推断。**佐证**：失败那次用例只跑了 450ms 就判定 9081 可达（单跑时 B1 先后起两个实例、等到各自监听共约 1.7 秒），提示探测一开始端口就已被别的进程占着，不是本实例自己起的监听
- **处置倾向**：把断言收窄到本实例——stdout 无 `Listening on`（用例后半已有这条）+ 按 PID 核对该进程没有监听套接字，去掉全局端口探测。已动手，见下一条「修复」；其中「按 PID 核对监听套接字」没有做，原因写在「修复」里
- **修复**：commit `b00c5910`——去掉全局端口探测。用例先等本实例 stdout 里出现禁用提示（进程提前退出就不空等），再观察 5 秒，断言只看本实例的证据：没有 `Listening on` 日志，私有夹具目录 `.godot` 里没有窗口端口的 secret 文件，进程仍在运行（后两项原用例已有）。依据：`mcp_bridge.gd` 的 `_ready()` 第一段就是 DISABLE 判断，打印提示后直接 `return`；监听只会从 `_ready()` 经 `_start_server()` 发生，提示出现后本实例不可能再监听。占用者从「推断」变成确定性的：另起一个进程占住 9081 后单跑本文件，修复前 B2 15ms 就在第 147 行失败（报错文字与此前 10 次复发相同），B1 通过；修复后在同样条件下与不占 9081 时各跑一次，均 2 passed（7.55 秒与 7.54 秒，此前固定等满 8 秒）。没有按 PID 核对监听套接字：要分平台调 `netstat` / `/proc` / `lsof`，本机只能验证 Windows，CI 的 Linux 与 macOS 分支在推送前没法验证；为一项边际信号引入三套平台代码不值当。同文件 B1 的 `waitForPort(9095/9096)` 同样是机器级探测，但这两个端口在本套件里只有本文件使用（已 grep），只会被套件外的进程干扰，未改。修复后的全量（Godot 4.7.2，默认并行）：8631 条通过 / 0 条失败 / 104 条跳过，563 个文件通过，210.2 秒。独立审查（Flash 档，只读；范围是相对 `53ec9e9f` 的工作区改动）：可以合并，没有必须修或应该修的问题，另有 2 条观察（不需要改代码）。
- **核查**：单跑 `GODOT_PATH=<4.7.2> npx vitest run test/e2e-bridge-port-linear-b1b2.test.ts`；占用者复现：先起一个进程占住 9081 再单跑（留证脚本与日志在主检出 `test-output\flaky-005-fix-20261220\`，不入库）；读码 `grep -n "GODOT_MCP_BRIDGE_DISABLE\|_start_server()" src/scripts/mcp_bridge.gd`
- **附带发现（非 flaky，稳定残留，已修）**：同文件 `afterAll` 先杀进程、紧接着 `rmSync` 夹具目录且吞错，进程未退干净时删除失败——每跑必留一个夹具目录在系统临时目录。2026-11-25 实测 `%TEMP%` 下 `b1b2-port-e2e-*` 共 74 个、17.7MB（11-22 起 45 个、11-23 17 个、11-24 6 个、11-25 6 个），即当天每个全量/单跑各留一个。修法：等进程退出后再删，并带重试。2026-12-20 实测共 205 个（当天 16 个）。2026-12-20 晚已修（commit `1000f123`）：`afterAll` 先等进程退出再删，带 5 秒预算重试，删不掉就报错；修后连跑 10 次零新增，另用拒绝删除共享的句柄验证过重试与报错两条路径。诊断：杀完立即 `rmSync` 报 EPERM，约 165ms 后进程退出，同一时刻删除成功（`diag-test.log`）
- **复发记录**：2026-11-25 全量第三跑 1 次；2026-11-26 分支 `fix/confirm-dialog-yes-20261126` 的全量 3 次（同分支另两轮通过；前两次失败后单跑均 2 passed，单跑时 9081 无监听、无残留 Godot 进程；同顶点按 CI 并发口径的全量通过）；2026-11-27 分支 `chore/release-0.41.2-20261127`（master `92d6c287` 加版本号，代码未变）按 CI 并发口径的全量 1 次——9ms 即判 9081 可达，跑前 9081 无监听，跑完无残留监听与 Godot 进程，占用者未直接观测到；单跑 2 passed；同内容第二轮全量通过（538 文件 / 8331 例 passed、0 failed）；2026-12-08 分支 `fix/feedback-batch-20261125`（0.41.4 定版前）按 `--maxWorkers=2` 全量 1 次（2872ms 判 9081 可达，跑前跑后 9081 均空闲，其余 542 文件 / 8418 例全部通过；单跑 `test/e2e-bridge-port-linear-b1b2.test.ts` 2 passed）；2026-12-17 分支 `chore/agent-instruction-text-phase2-20261217`（基点 `e464e203` 的工作区）不限 worker 的全量 2 次（分别 3193ms 与 371ms 判 9081 可达；跑前未查 9081，开跑时机器上无 Godot 进程；其余 542 文件 / 8418 例全部通过；失败后单跑 2 次均 2 passed。同一工作区的另两轮全量本文件通过，但各中了 FLAKY-008 一次）；2026-12-20 第五轮全维度审查的全量（master `390248f8`，Godot 4.7.2，默认并行）1 次（断言在第 147 行；全量 580 个文件里 561 个通过、1 个失败、18 个跳过，8614 条通过 / 1 条失败，246.66 秒；单跑 2 passed）。同一棵树上同日另一轮全量（审查遗留修复批次的第三轮，默认并行）本文件通过，8615 条通过 / 0 失败；2026-12-20 处置第五轮遗留四项的批次（分支顶点 `5e401920`，Godot 4.7.2，默认并行）的全量又 1 次（仍是第 147 行的断言：581 个文件里 562 个通过，1 个失败，18 个跳过；8630 条通过 / 1 条失败 / 104 条跳过，207.86 秒；单跑 2 passed）。同日第二次复发，累计 10 次；修复后暂无

## FLAKY-006 · dap「断点上限」用例 257 次串行请求共用默认超时，负载下超时（未修复）

- **首见**：2026-11-25（同分支顶点 `98384820`，不限 worker 的全量）
- **位置**：`test/dap.test.ts`，用例「DAP-d: 断点上限 256/source 与 512 sources(dap_limit_exceeded)」
- **现象**：`Test timed out in 10000ms`，同文件另报 2 个 `read ECONNRESET` 未处理错误；单跑通过，同顶点按 CI 口径（`--maxWorkers=2`）的全量也通过
- **机理（读码可得，未做负载复现）**：用例对 mock DAP server 串行发 257 次 `set_breakpoint`，每次调用都要经工具发请求并等响应，而用例没设自己的超时，共用 vitest 的默认用例超时 10s（用例注释假定 mock 即时回、速度快）。并发压力下 257 次请求的累计耗时越线。`ECONNRESET` 的来源没有直接观测到，推断是超时后 `afterEach` 关闭 mock 时的残留连接
- **处置倾向**：给用例显式的超时预算，或减少构造簿记超限所需的请求次数；归入 flaky 清理批。未动手
- **核查**：请求次数与默认超时 `grep -n "i <= 257" test/dap.test.ts`、`grep -n "testTimeout" vitest.config.ts`；超时现场是当日不限 worker 的全量日志（`test-output/full-run-98384820.log`，在 ignored 目录里，可能已清；其中 `ECONNRESET` 相关行为每个错误两行）
- **复发记录**：2026-11-25 不限 worker 的全量 1 次

## FLAKY-007 · gdscript-executor 审计回填两例在不限 worker 的全量下偶发失败（未修复）

- **首见**：2026-11-26（分支 `fix/validate-scripts-stderr-20261126` 的工作区，不限 worker 的全量；同一代码前后另两轮全量通过）
- **位置**：`test/gdscript-executor-audit-runtime.test.js`，用例「backfills executionId on crash with Parse Error (path :1323)」与「backfills executionId on RID-leak exit (path :1306)」
- **现象**：两例各跑约 5 秒后失败（5087ms / 5289ms）；失败报错文本未捕获（当轮输出只留了用例名）。单跑本文件 3 passed，用例合计 195ms。被测的是 `executeGdscript` 的审计回填，与本批改动的三个文件（`src/tools/validation.ts`、`src/tools/batch-tools.ts`、`src/tools/workflow.ts`）没有代码路径关联
- **疑似机理**：两例耗时都贴近 5 秒整数，推断是等待审计事件落盘的轮询在高并发下越过了 5 秒期限；没有读 `runAndEmit` 与 `extractAuditEvent` 的实现核实，属推断
- **处置倾向**：先读这两个辅助函数的等待期限与余量；若确为固定期限，按 FLAKY-003 的先例给显式的超时预算或改用条件等待。未动手
- **核查**：单跑 `npx vitest run test/gdscript-executor-audit-runtime.test.js`；全量复现时用 `grep -E "^ FAIL |AssertionError|^\s+Error:"` 抓现场——只匹配 `timed out` 会把 web-gui 测试的预期日志（`Import warmup timed out after 120000ms`）也带进来
- **复发记录**：2026-11-26 不限 worker 的全量 1 次

## FLAKY-008 · fallback 集成用例的「仍是 editor 模式」断言失败（已修复：根因是归属核验探测超时，见 FLAKY-012）

- **首见**：2026-12-17（分支 `chore/agent-instruction-text-phase2-20261217` 的工作区，基点 `e464e203`，不限 worker 的全量；同一工作区其后两轮全量本文件通过，但各中了 FLAKY-005 一次）
- **位置**：`test/editor-fallback-integration.test.js`，用例「degrades to headless when hm enters reconnecting via REQUEST_TIMEOUT (path B: half-open stall)」（断言在第 177 行）与「degrades to headless after real reconnect exhaustion (path A)」（第 137 行）。同一文件里同形态的两条，两轮各中一条
- **现象**：`expected 'headless' to be 'editor'`，即 `await server.run()` 返回时连接模式已经降级；失败用例耗时 8.4–8.8 秒，所在文件整文件 25–35 秒；单跑本文件 3 次，每次 4 passed
- **疑似机理**（读码可得，未做负载复现）：用例以 `connectionMode: 'editor'` 起真实 `GodotServer`，连本地 mock WebSocketServer（随机端口；密钥与 fs 已 mock）。连接与认证超时取 `EditorConnection` 的默认 10 秒，超时后走 `GodotServer.ts` 的 `onDegrade` 回调把模式改成 headless。失败用例的耗时就贴着这个超时，判断是机器高负载下握手来不及完成。**佐证**：两轮失败期间本机另有一个会话在跑别的仓库的全量门禁（Godot 测试进程 PID 持续变化）；机器空闲后的两轮全量里本文件通过。与端口冲突无关（`WebSocketServer({ port: 0 })`）
- **与当次改动的关系**：该文件不读取当次改动的任何文件，当次也没有改 `src/` 下的代码
- **处置倾向**：按 FLAKY-003 的先例给连接等待显式的超时预算，或改用条件等待；或把本文件挪进限并发的 e2e 项目。未动手
- **核查**：单跑 `npx vitest run test/editor-fallback-integration.test.js`；超时常量 `grep -n "connectTimeout ??\|authTimeout ??" src/core/EditorConnection.ts`；降级回调 `grep -n "onDegrade" src/GodotServer.ts`
- **复发记录**：2026-12-17 不限 worker 的全量 2 次（path B、path A 各 1 次；两轮其余 542 文件 / 8418 例通过；失败后单跑 3 次均 4 passed）
  - 2026-12-18 1 次：分支 `feat/rollback-report-and-godot-4-8` 的验证技能选测（148 个文件，并发高于 CI 的 2 个 worker；path A 第 137 行，报错与上面相同）。同一天同一工作区用 `--maxWorkers=2` 的全量 6 轮，本文件全部通过；失败后单跑 6 次均 4 passed。当次改动只涉及 `src/tools/script/project-replace.ts` 与它的测试，本文件不读取

- **订正（2026-12-19，已修复）**：上面「疑似机理」不成立。真正的原因是明文降级前的对端归属核验在负载下超过 8 秒上限，认证被拒（`PEER_UNVERIFIED`）后 `server.run()` 直接降级——与 FLAKY-012 是同一根因，经过与证据写在那里。判断依据：失败用例耗时 8.4–8.8 秒，不到握手默认的 10 秒，贴的是探测的 8 秒上限；把探测上限压到 1 毫秒后，本文件 4 个用例全部以同样的 `expected 'headless' to be 'editor'` 失败，位置正是上面记的第 137 / 177 行（另两条在第 213 / 247 行）。修复（归属核验替身）后本文件不再做真实探测。握手本身在负载下超时这一点没有证据，不再单列。

## FLAKY-009 · Windows 上在系统临时目录建符号链接/目录联接偶发 `EPERM: operation not permitted, symlink`（环境性，未修复）

- **首见**：2026-12-18（分支 `feat/rollback-report-and-godot-4-8` 的 worktree，`--maxWorkers=2` 的全量，Godot 4.8-stable；同一棵树 20 分钟前的全量与之后的第三遍全量均通过）
- **位置**：凡是建目录联接（`symlinkSync(…, 'junction')`）或文件符号链接的用例——`test/core/routed-path-params.test.ts`、`test/core/routed-path-params-dispatcher.test.ts`、`test/core/EditorToolExecutor-path-params.test.ts`、`test/security-paths.test.js`、`test/addon-version.test.ts`、`test/editor-auth.test.js`、`test/cli/doctor.test.ts` 的 `listAddonFiles skips symlinks (B6 escape prevention)`；同一次运行里还伴随写文件/改名超时（`test/user-settings.test.ts`、`test/web-gui/server-*.test.ts`、`test/web-gui/settings-api.test.ts`、`test/gdscript-unit.test.ts`）
- **现象**：前置步骤里 `symlinkSync` 抛 `EPERM: operation not permitted, symlink '<目标>' -> '<链接>'`，该文件其余用例随之连带失败（清理时 `afterEach` 报 `restore is not a function` / `executor` 为 undefined、`ENOTEMPTY`、多出一条审计记录）；另有一批 10 秒超时，与 1 条 `EPERM: rename … .tmp -> …`
- **规模**：第一遍全量 11 个文件 56 条失败（其中 44 条是建链接被拒），耗时 1021 秒（正常约 430 秒）；第二遍全量 1 条（`test/godot-finder-path-config.test.ts` 里 `.tmp` 改名被拒）；第三遍全量 0 条。另一位审查方独立运行 `test/cli/doctor.test.ts` 时同一类用例失败 1 次，整文件重跑通过
- **疑似机理**（没有定位到具体软件）：出错期间机器并不卡（CPU 约 15%、空闲内存约 10GB、磁盘空闲），进程创建只要一百多毫秒，失败的文件单独跑全过（`routed-path-params` 21 条 775 毫秒）——像是系统临时目录下刚写出的文件或新建的链接被别的程序占着或拒掉，常见来源是杀毒软件的实时扫描。不是权限位的问题：同一个 shell 稍后就能建
- **与当次改动的关系**：失败的是路径安全类用例，不读当次改动的文件（版本声明、`doctor` 的版本判定）
- **处置倾向**：遇到时先判断是不是环境问题（同一文件单独跑、看机器负载、看是否成批出现在建链接处），是就重跑，不往代码里追；连续两遍以上再查安全软件的拦截记录。可以考虑给建链接的测试辅助函数加一次有限重试（`EPERM` 时等 100 毫秒再试一次），未动手
- **核查**：全量前先做预检——在临时目录里各建一次目录联接、文件符号链接、原子写并计时（任一步失败或超过 1 秒就不开跑）；出错后数 vitest `Failed Tests` 段里 `Error: EPERM … symlink` 的条数
- **复发记录**：2026-12-18 全量 2 次（第一遍 56 条、第二遍 1 条；其间与之后的单跑均通过）

## FLAKY-010 · inflight 孤儿记录两例在全量下偶发失败：条目数少 1 与连锁读到上一例残留（已修复）

- **首见**：2026-12-19（分支 `worktree-post-push-review-fixes` 的树 `79eb0595`（已随变基改写为 `74a1f59f`），全新浅克隆里照 CI `check` 任务的全量，`--maxWorkers=2`，Godot 4.7.2；同一棵树的 Godot 4.8 全量通过）
- **位置**：`test/p4-batch.test.ts`，用例「INF-L13: mark/clear 交错后文件始终完整可 parse,且无 .tmp 残留」（第 128 行）与「INF-a: mark 登记 → clear 移除 → 全空删文件」（第 141 行），同一 describe「P4-3: inflight 孤儿记录」
- **现象**：INF-L13 报 `expected […] to have a length of 10 but got 9`（循环 10 轮 `ping`/`pong` 交错后 `pong` 只有 9 条）；INF-a 报 `expected 'pong' to be 'verify_delivery'`。全量 Duration 523 秒（同口径常见 370–430 秒），其余 548 个文件通过。失败后单跑本文件（Godot 4.7.2）3 次，每次 11 passed
- **疑似机理**（读码可得，未做负载复现）：`src/core/inflight.ts` 的 `writeOwn` 是「写临时文件 + 改名」且把异常整个吞掉（best-effort，诊断设施不反噬主路径）；`markInflight` / `clearInflight` 都是「读文件 → 改数组 → 写回」。循环里只要有一次改名没成功（负载下刚写出的文件被别的程序短暂占住，与 FLAKY-009 第二遍全量里「`.tmp` 改名被拒」同类），那一轮的 `pong` 就静默丢失，下一轮 `clearInflight('ping')` 读到旧内容再写回，条目守恒被打破。INF-a 是连锁：INF-L13 在第 128 行断言失败后中止，第 130 行的 `clearAllInflight()` 没有执行，文件里留着上一例的 `pong`；INF-a 没有自清前置，`mark` 之后读到的首条就是它。已排除的两种解释：进程内异步写盘（实现全是同步 `fs` 调用）与跨进程互删共享目录（固定目录 `.tmp-inflight-test` 只有本文件使用，文件名带本进程 pid）
- **与当次改动的关系**：当次只改了 `addons/godot_mcp_server/commands/command_helpers.gd`、`scene_commands.gd`、`test/gdscript-unit.test.ts` 与文档；`src/core/inflight.ts`、`src/GodotServer.ts`、`src/core/ToolDispatcher.ts`、`test/p4-batch.test.ts` 在该分支的 5 笔与同期并入 master 的 12 笔里都没有改动
- **修复**：commit `e5460622`——`writeOwn` 写临时文件或改名被 `EPERM` / `EBUSY` / `EACCES` 拒绝时最多重试 2 次（线性退避，同步等待合计 300ms 上限），重试耗尽或不是瞬态错误时往 stderr 报一行，仍然不影响工具调用；`INF-a` 加 `clearAllInflight()` 自清前置。复现从「等负载偶发」变成确定性的：`test\inflight-write-retry.test.ts` 用 `vi.mock('fs')` 让改名或写入被拒（`vi.spyOn` 不行，内建模块的导出不可配置），修复前 4 条全红（写入或改名只调 1 次就放弃、放弃时 stderr 为空），修复后全绿，「连续被拒」一条实测 311ms，与 100ms + 200ms 的退避对得上；`INF-a` 的连锁是在它前面临时插一个留下残留的用例复现的（报同样的 `expected 'pong' to be 'verify_delivery'`），加前置后 12 条全过。修复后的 CI 口径全量（Godot 4.7.2，机器负载 5%）8596 通过 / 0 失败
- **核查**：单跑 `npx vitest run test/p4-batch.test.ts`；实现 `grep -n "renameSync\|rmSync" src/core/inflight.ts`；全量复现时 `grep -n "toHaveLength(10)\|toBe('verify_delivery')" test/p4-batch.test.ts` 取断言位置
- **复发记录**：2026-12-19 全量 1 次；同一会话其后在树 `74a1f59f` 上的两轮全新克隆全量里本文件通过；修复后暂无

## FLAKY-011 · `gdscript-unit` 的第一个用例在全新克隆的全量下 10 秒超时（已修复）

- **首见**：2026-12-19（分支 `worktree-post-push-review-fixes` 的树 `74a1f59f`，全新浅克隆里照 CI `check` 任务的全量，`--maxWorkers=2`，Godot 4.7.2；紧挨在前的是同一棵树的 Godot 4.8 全量，通过；之后机器负载 10% 时的第三轮全新克隆全量也通过）
- **位置**：`test/gdscript-unit.test.ts`，用例「values_equal: 同类型直接 ==」（describe「CommandHelpers 纯函数行为测试」的第一个用例），本文件里最早起 headless Godot 进程的用例
- **现象**：`Error: Test timed out in 10000ms.`，用例耗时 10014ms；同文件后面的用例（含 `has_path_traversal` 的与三条 `validate_save_path` 回归）都通过。全量 Duration 486 秒（同口径常见 370–430 秒），其余 555 个文件通过。失败后单跑本文件（Godot 4.7.2）18 passed / 1 skipped，7 秒
- **疑似机理**（推断，未做负载复现）：这个 describe 的用例没有设自己的超时，共用 `vitest.config.ts` 的默认 10 秒；每次用例都经 `executeGdscript` 起一个 headless Godot 进程，到 `gdscript-check` 夹具上跑脚本。全新克隆里夹具刚由 `test/global-setup.ts` 拷进去，本文件第一个起引擎的用例要吃冷启动的全价，机器负载一高就越线。同文件后面三条 `validate_save_path` 用例写明了 `60_000` 的超时，前面这批纯函数用例没有
- **与当次改动的关系**：当次在本文件只追加了用例（排在失败用例之后），没有改它的代码与夹具；同一棵树的 Godot 4.8 全量里本文件通过
- **修复**：commit `e5460622`——describe 级显式给 60 秒（`{ timeout: 60_000 }`，预算与同文件后面 `validate_save_path` 三条用例的相同）；用例自己的执行器预算仍是 30 秒，超了仍然失败。机理顺带坐实：把 `test\fixtures\gdscript-check\.godot` 移走后单跑本文件，首个用例 7069ms、第二个 382ms；缓存建好后再跑，同一个用例 380ms——多出的约 6.7 秒是首次建导入缓存的开销，默认 10 秒只剩不到三成余量。两次都是 18 passed / 1 skipped
- **同族暴露面（未修）**：同文件另外三个没有自己超时的 describe（「mcp_bridge 参数守卫行为测试(H-1/H-2 毒参数负向)」「gdscript-check 夹具入库基线无 MCPBridge autoload」「CommandHelpers Array 分量守卫(H-1 editor 第三副本收口, fix round 1)」）同样共用默认 10 秒；它们排在本文件后面，运行时导入缓存已建好，没见过失败。要单独验冷启动得只跑那个 describe 并先移走导入缓存。未动手
- **核查**：单跑 `GODOT_PATH=<4.7.2> npx vitest run test/gdscript-unit.test.ts`；超时 `grep -n "testTimeout" vitest.config.ts`；全量复现时在 `Failed Tests` 段里找 `values_equal: 同类型直接 ==`
- **复发记录**：2026-12-19 全量 1 次；修复后暂无

## FLAKY-012 · 明文降级前的归属核验在负载下超时，真实 `EditorConnection` 的用例报 `PEER_UNVERIFIED`（已修复）

- **首见**：2026-12-17（分支 `chore/agent-instruction-text-phase2-20261217` 的工作区，不限 worker 的全量；当时记成 FLAKY-008，机理记的是握手超时）。2026-12-19 第四轮全维度审查的全量（master `d62f86e9`，Godot 4.7.2，默认并行）里以 `PEER_UNVERIFIED` 的报错形态再见，记为本条
- **位置**（行号为修复前）：`test/editor-tool-executor.test.js`，用例「forwards unknown tool args as-is to plugin」（该文件真实 WS 的 5 个用例同形态，负载再重一点都会中）；`test/editor-fallback-integration.test.js` 的 path D（第 247 行），以及 FLAKY-008 记的 path A / path B（第 137 / 177 行）与同文件 path C（第 213 行）
- **现象**：`ConnectionError: [PEER_UNVERIFIED] 端口 N 上的监听进程的归属无法核验(查询不到、无权限或超时),已拒绝明文认证(secret 未发送)`，堆栈 `EditorConnection.assertLegacyPeerTrusted` ← `performAuth`；fallback 集成文件里不抛到用例，表现成 `expected 'headless' to be 'editor'`。全量 Duration 275.81 秒，其余 555 个文件通过。失败后单跑：`editor-tool-executor` 30 passed（17.11 秒）、`editor-fallback-integration` 4 passed（18.88 秒）
- **根因（已证实）**：两个文件用真实的 `EditorConnection`，假插件对 `auth_begin` 回的是不带 challenge 的 result，连接必走明文降级；降级之前要查端口监听进程是否属于当前用户（`src/core/port-listener-owner.ts`，Windows 上起 PowerShell：两次 `netstat` 加一次 CIM 查询，单次上限 8 秒，空闲机器上一次 2~3 秒）。全量负载下这次查询没有在上限内给出结论，判成 `unknown`，按 fail-closed 拒绝认证。这两个文件没有替身 `probeListenerOwner`（同期的 `test/editor-connection.test.js` 等 4 个文件都替了），每个连接都真查一次。确定性复现：把探测上限压到 1 毫秒——`GODOT_MCP_PEER_OWNER_PROBE_TIMEOUT_MS=1 npx vitest run test/editor-tool-executor.test.js test/editor-fallback-integration.test.js`，修复前 9 条失败（5 + 4），报错与堆栈同上。负载下那几次失败究竟是查询超时还是 CIM 查询被拒，没有保留现场，两者都判 `unknown`；修复不依赖这个区分。修复后的全量（默认并行，223.68 秒，起跑时 CPU 0%）期间在旁边另起进程对同一查询采样：全量进行中的 7 个样本 2.2–7.7 秒，最慢一次 7.73 秒，离 8 秒上限只剩 3%；全量开始前与结束后的样本 2.1–3.9 秒。超时的解释成立。
- **与当次改动的关系**：2026-12-19 的那一轮只做审查、没有改代码；`port-listener-owner.ts` 是 2026-12-07 引入的，4 次复发都在它之后
- **修复**：（一）两个文件把归属查询替身为「当前用户」（`vi.mock('../src/core/port-listener-owner.js')`，与 `test/editor-connection.test.js` 同款），握手、认证降级、重连与降级接线仍走真实代码；同一环境变量下复跑 34 条全过，不带时也全过。（二）探测上限留出 env 出口 `GODOT_MCP_PEER_OWNER_PROBE_TIMEOUT_MS`（正整数毫秒，未设或非法回落 8000、超过 60000 按 60000 取；默认值不变），给机器长期高负载、又要连旧版插件 / bridge 的使用方。真实环境里的降级路径由默认跳过的 `test/e2e-legacy-peer-owner-real.test.ts` 与 `test/core/port-listener-owner.test.ts`（都需 `GODOT_MCP_E2E_PEER_OWNER=1`）盯着，修复后跑过一轮 21 条全过。修复后默认并行的全量 8600 条通过 / 104 条跳过 / 0 失败，日志里没有 `PEER_UNVERIFIED`。
- **没变的**：产品路径上探测在重负载机器上仍可能超时并拒绝明文降级，这是有意的 fail-closed；用 challenge-response 的新版插件与 bridge 不经过这里
- **核查**：复现命令见上；超时常量 `grep -n "DEFAULT_PROBE_TIMEOUT_MS\|probeTimeoutMs" src/core/port-listener-owner.ts`；全量复现时在 `Failed Tests` 段里找 `PEER_UNVERIFIED`
- **复发记录**：2026-12-17 全量 2 次、2026-12-18 验证技能选测 1 次（原记在 FLAKY-008）；2026-12-19 全量 1 次（两个文件各 1 条）——4 次运行共 5 条；修复后暂无

## FLAKY-013 · `check-changelog-sync` 的用例在全量负载下 10 秒超时（已修复）

- **首见**：2026-12-19（第四轮全维度审查的全量，master `d62f86e9`，Godot 4.7.2，默认并行；同一轮全量里另两个文件中的是 FLAKY-012）
- **位置**（行号为修复前）：`test/scripts/check-changelog-sync.test.ts`，用例「正文只有署名尾行的短提交，尾行里的追踪号形态字样不算（主题与正文须按行拼接）」（第 146 行）与「全大写评审发现编号（CRITICAL-1 / NIT-2）与技术词（UTF-8 / SHA-256）不是登记键」（第 165 行）
- **现象**：`Error: Test timed out in 10000ms`。失败后单跑本文件 18 passed（审查报告记 16.51 秒）
- **机理（读码 + 单跑计时可得，未做负载复现）**：每个用例都在临时仓库里串行起一批子进程（`git init`、逐笔 `add` / `commit` / `rev-parse`，再起一个 node 跑脚本本体，脚本里再调 git），共用 `vitest.config.ts` 默认的 10 秒。空闲机器上单跑整文件 18 条 14.2 秒，单条 555–1120 毫秒——默认预算只有约 9~18 倍余量，全量负载下子进程起得慢就越线
- **修复**：三个 describe 各给 `{ timeout: 60_000 }`。Vitest 4.1.12 下 describe 级超时对内部用例生效，用一次性探针实测过：`{ timeout }` 对象写法与第三参数写法各放一条睡 11.5 秒的用例，都通过；没有 describe 超时的对照组 10 秒超时失败。读运行器源码片段会得出「describe 超时只传给钩子」的错误印象，以实测为准（传播点在 `@vitest/runner` 产物的 suiteFn 里：`inherit repeats, retry, timeout from suite` 一行把 describe 的选项并给用例）；这也说明 FLAKY-011 那次的 describe 级写法是有效的（当时冷启动只用了 7 秒，没有触到 10 秒线）。修复后默认并行的全量 8600 条通过 / 104 条跳过 / 0 失败，日志里没有 `timed out`。
- **同族暴露面（未排查）**：同样「子进程密集 + 默认 10 秒」的测试文件有多少没有数过；FLAKY-006（dap 257 次串行请求）同型，仍开放
- **核查**：单跑 `npx vitest run test/scripts/check-changelog-sync.test.ts --reporter=verbose` 看逐用例耗时；超时 `grep -n "testTimeout" vitest.config.ts`；全量复现时在 `Failed Tests` 段里找位置是 `test/scripts/check-changelog-sync.test.ts` 的 `timed out in 10000ms`
- **复发记录**：2026-12-19 全量 1 次；修复后暂无
