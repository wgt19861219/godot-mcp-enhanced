# 独立审查：第四轮全维度项目审查的处置（M-1 / L-1 / L-3）

- 审查对象：分支 `fix/full-review-20261219` 相对 master（`d62f86e9`）的工作区改动，提交前审查
  - `src/core/port-listener-owner.ts`、`src/tools/android.ts`
  - `test/android.test.ts`、`test/core/port-listener-owner.test.ts`、`test/editor-fallback-integration.test.js`、`test/editor-tool-executor.test.js`、`test/scene-commit-restore.test.ts`、`test/scripts/check-changelog-sync.test.ts`
  - `CHANGELOG.md`、`README.md`、`docs/flaky-watchlist.md`
- 来源：`docs/reviews/2026-12-19-全维度项目审查.md` 里的 M-1、L-1、L-3（M 是主要问题，L 是次要问题）
- 处置提交：`a968c308` fix(tools)（L-1）、`adc4547a` fix(core)（M-1）、`21d8cc53` 与 `9c3e41fa` test(unit)（M-1、L-3）、`da47e2a0` docs（观察名单）；本文件随后另提交一笔
- 审查日期：2026-12-19
- 审查方式：独立审查子代理做静态审查，读了全部 diff 与两个调用方，跑了两组定向测试（`test/core/port-listener-owner.test.ts` 加 `test/android.test.ts` 46 条通过 / 1 条跳过；两个 editor 测试文件 34 条通过），并把 CHANGELOG 里的数字逐项对到源码。按约束没有跑全量、lint、build，没有起 Godot 引擎，也没有跑需要 `GODOT_MCP_E2E_PEER_OWNER=1` 的真实探测冒烟。这几项由实现者补，写在文末。
- 审查档位：审查子代理跑在 Flash 档（本机约定：未命中升级规则的子代理一律用 haiku）。实现者对它的每条结论先逐条复核，再处置；复核结果写在下面各条里。

---

## 总体判定

审查方原判：**可以合并**（无 Critical；Important 1 条；Minor 4 条）。

处置结果：Important 修 1 条；Minor 里修 2 条（第 2 条，第 3 条的注释部分），不采纳 2 条（第 3 条的「加总预算」与第 4 条，都记挂账），不必改 1 条（第 5 条）。审查方列为「拒绝下判断」的 4 条逐条裁定见下。

---

## 审查方认可的地方（要点）

- `src/core/port-listener-owner.ts`：默认值与上限拆成两个常量，`probeTimeoutMs()` 每次调用时读环境变量（便于测试，也避免启动时固化）；注释把「为什么要封顶」写清楚了（`EditorConnection` 在 ws 打开时就清掉连接定时器，`bridge-client` 在建连之前 `await` 核验）。
- 覆盖完整：模块里的命令调用点全部换用 `probeTimeoutMs()`；全仓库没有别的写死 8 秒的同类超时（`daemon.ts` 的 400 毫秒与 `EditorConnection.ts` 的 1500 毫秒是另外两回事）。
- `test/core/port-listener-owner.test.ts` 断言的是「传给命令通道的超时参数」，不起子进程；非法取值穷举了空串、非数字、零、负数、小数，并验证了 60000 的边界与 3600000 被封顶。
- `test/android.test.ts` 三条失败路径与实现一一对应；实现侧多一层保险：`runAdb` 超时走 `ETIMEDOUT`，即使引擎版本变化让退出码拿不到，`exitCode ?? -1` 也会落进 `ADB_FAILED`，不会退回误报 `NO_DEVICES`。
- 两个替身只换 `probeListenerOwner` 一个函数，工厂导出的 `PEER_UNVERIFIED` 与真实导出的字符串值一致；握手、认证降级、重连、降级到 headless 的接线仍走真实代码。复跑两个文件 34 条通过（6.88 秒，已没有真实的 PowerShell 探测）。
- CHANGELOG 里的数字逐项对过源码与实测：`android` 29 条、`check-changelog-sync` 18 条、「已替身的 4 个文件」的名字、未登记错误码的 `retryable` 处理。
- Vitest 4.1.12 的 describe 级超时继承，审查方在运行器产物里核到了那段源码，结论与实现者的一次性探针一致。

---

## 逐条处置

| # | 审查发现 | 实现者复核 | 处置 |
|---|---|---|---|
| Important 1 | `docs/使用指南.md` 的环境变量表漏了新行：README 加了 `GODOT_MCP_PEER_OWNER_PROBE_TIMEOUT_MS`，中文指南里那张同构的表没加，两份文档从此漂移 | 成立。该表与 README 的表行序一致，`GODOT_MCP_REQUIRE_CR_AUTH`、`GODOT_MCP_INFLIGHT_DIR` 两行都在 | 修：在 `GODOT_MCP_INFLIGHT_DIR` 行之前补同一行，默认值与上限都写上 |
| 次要 2 | `docs/flaky-watchlist.md` 两处句子粘连（140、151 行），上一句的末尾直接接下一句 | 成立，而且是三处：138 行那处审查方没报。成因是实现者往行尾追加数字的脚本没有先补句号 | 修：三处补句号；顺带把运行器传播点的检索办法写进 FLAKY-013 的核查线索 |
| 次要 3 | POSIX 回落路径的探测时长可叠加：`ss` 一次加每个 pid 各一次 `ps`，每次各封 60 秒，没有总预算；环境变量设到上限时最坏要等两分钟以上。注释里「不让一次连接在降级路径上一直等」说重了，封顶的是单次查询 | 成立 | 注释改准确（封顶单次查询，不是整条连接）。「给 `probeListenerOwner` 加总预算」不在本批做，记挂账 |
| 次要 4 | `android` 的 `logcat` 预检查遇到非零退出仍报 `LOGCAT_FAILED`，与 `list_devices` 这次定下的 `ADB_FAILED` 口径不一致 | 成立。预存在：那个回执是同日上一批修复定的，有测试钉着 | 不动，记挂账 |
| 次要 5 | `Number()` 解析偏宽松：`1e3`、`0x10`、首尾带空白的串都会被当成合法整数 | 成立 | 不改：文档写的是「正整数毫秒」，宽松接受没有实际危害 |

审查方自己也建议次要 3 的总预算只记挂账：加总预算要改 `probeListenerOwner` 的签名或内部结构，超出这次「只加环境变量出口」的范围。

---

## 实现者在派审查之前自查补上的一处

- 探测超时的环境变量出口最初没有封顶。核实两个调用方之后确认归属核验没有上层超时兜底，误设一个很大的值会让一次连接长时间等待，于是加了 60 秒上限（超过按上限取），回归用例补两条断言，并做了变异检验（去掉封顶后报 `expected 3600000 to be 60000`）。审查方审到的版本已含这一处。

---

## 审查方拒绝下判断的 4 条与裁定

| 项 | 裁定 |
|---|---|
| 用替身之后，「真实 PowerShell / CIM 探测在负载下的行为」只剩默认跳过的 e2e 盯着 | 接受这个取舍。全量里此前那两处是意外覆盖到的真实探测，不是有意的门禁；真实路径靠 `GODOT_MCP_E2E_PEER_OWNER=1` 的冒烟。要不要接进 CI 另议，记挂账 |
| `docs/reviews/2026-12-19-全维度项目审查.md` 与 `tmp/` 两个未跟踪项未审 | 同意，不是本批的产物，不动 |
| CHANGELOG 与观察名单里的实验数字无法在不还原修复前状态的前提下重放，按记录采信 | 同意。数字来自留档的日志 |
| `deploy` / `launch` 的失败文案不带 stderr | 既有问题，不在本批范围，见下 |

---

## 实验中另见到的既有问题（不在本批范围，没有改）

1. 归属核验没有总预算（见上表次要 3）。
2. `android` 的 `logcat` 预检查非零退出的错误码口径（见上表次要 4）。
3. 真实的归属核验路径没有默认运行的门禁，只有设了 `GODOT_MCP_E2E_PEER_OWNER=1` 才跑的冒烟。
4. `android` 工具整族的错误码都没有登记进 `src/core/error-codes.ts`，`opsError` 按未登记码处理（`retryable: false`，每个码告警一次）。这次新增的 `ADB_FAILED` 与它们保持一致。
5. `deploy` / `launch` 的失败文案不带 adb 写在 stderr 的报错。

---

## 审查方陈述里的两处订正

- 「全模块 5 处命令调用点」：实际是 4 处（`ps`、`ss`、`lsof`、Windows 的 PowerShell），审查方列出的也是这 4 个。
- 运行器传播点的位置写的是 `chunk-artifact.js:2008-2010`，实际在 1804–1807 行。观察名单里不写行号，以注释原文 `inherit repeats, retry, timeout from suite` 作检索锚点。

---

## 验证

审查方跑的两组定向测试见文首「审查方式」。下面是实现者在最终树上做的（本批四笔代码改动都还在工作区的时候）：

- `/verify`（gstack-checks）：typecheck、lint、build 三项通过；测试项没能跑起来。分支相对远端的改动面含了另外 14 个未推送的提交，选测挑出 240 个测试文件，拼成 8953 字节的命令行，超过 Windows 的上限，vitest 没有启动（本机已知的环境问题，以全量结果为准）。
- lint：0 errors、531 条警告（上限 533）。
- 静态门禁：15 项 `check:*`（不含要起引擎的 `check:gdscript`，本批没动 GDScript）加 `typecheck:helpers`，全部退出码 0。
- 真实探测冒烟（`GODOT_MCP_E2E_PEER_OWNER=1`，真起 PowerShell）：`test/e2e-legacy-peer-owner-real.test.ts` 加 `test/core/port-listener-owner.test.ts`，21 条通过。
- 全量 `npm test`（Godot 4.7.2，默认并行；起跑时 CPU 3%，没有 Godot 与 vitest 进程）：558 个文件通过 / 18 跳过，8600 条通过 / 104 跳过 / 0 失败，205 秒。
  - 日志里 `PEER_UNVERIFIED` 0 行，`timed out` 失败 0 行；另有两行是 web-gui 测试里被替身的告警文本（`Import warmup timed out after 120000ms`），不是用例超时。跑后工作区与起跑前一致。
- 没跑的：Godot 4.8，Linux 与 macOS 的 CI 矩阵（要等推送之后才有结果）。
