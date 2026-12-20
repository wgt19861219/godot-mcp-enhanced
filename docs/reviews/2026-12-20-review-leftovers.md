# 独立审查：审查遗留项与四项既有问题的修复批次（0.42.2）

- 审查对象：分支 `fix/review-leftovers-20261220` 相对 master（`2dabaabb`）的改动。派审查时是 6 笔已提交的改动加工作区里的定版改动；审查进行中实现者另补了一笔测试替身的修复，审查之后又按审查发现补了三笔（见「处置提交」）
  - 源码：`src/core/bridge-client.ts`、`src/core/error-codes.ts`、`src/scripts/inspect_node.gd`、`src/tools/android.ts`、`src/tools/ui/anchor-rebase.ts`、`src/tools/ui/index.ts`、`addons/godot_mcp_server/commands/sync_commands.gd`
  - 测试：`test/bridge-utf8-chunked-decode.test.ts`、`test/ui-anchor-rebase.test.ts`、`test/android.test.ts`、`test/core/error-codes-android.test.ts`、`test/integration/inspect-node-signal-connections-integration.test.ts`、`test/integration/solve-from-current-empty-root-integration.test.ts`、`test/game-bridge.test.ts`
  - 文档与定版：`README.md`、`README.en.md`、`docs/使用指南.md`、`docs/error-codes.md`、`CHANGELOG.md`、`docs/tools/**`、`docs/capability-matrix.*`、`src/tools/rule-templates.ts` 的头注释、版本件
- 来源：`docs/reviews/2026-12-19-全维度项目审查.md` 里的 L-2（环境变量文档缺口）与 L-4（四项既有遗留：Bridge 跨块解码、插件退出告警、`inspect_node` 的 `signal_connections`、`solve_from_current` 空根）；2026-12-19 两份审查记下没修的两项（`logcat` 预检查的错误码、`deploy` / `launch` 失败文案不带 stderr）；`android` 一族错误码未登记（2026-12-19 的条目里写明「这次没动」）
- 处置提交：`0b36d432` `fix(core)`、`726e1e58` `fix(editor)`、`d176e5e0` `fix(scene)`、`e87b89e3` `fix(ui)`、`160c331a` `fix(tools)`、`a5af4ff5` `docs`（环境变量说明）、`b1bcfa84` `test(bridge)`、`95a16075` `test(scene)`、`a4bf3377` `docs`（开关说明订正）、`f4753980` `chore(release)`；本文件随后另提交一笔
- 审查日期：2026-12-20
- 审查方式：独立审查子代理做静态审查，读了全部 diff 与相关调用方，抽查了 README 新表 32 行里的 30 行（对照源码读取点），跑了环境变量对账脚本，并把 CHANGELOG 与提交说明里的数字逐项对到代码与测试文件。按约束没有跑全量、lint、build，没有起 Godot 引擎。这几项由实现者补，写在文末。
- 审查档位：审查子代理跑在 Flash 档（本机约定：未命中升级规则的子代理一律用 haiku）。实现者对它的每条结论先逐条复核，再处置；复核结果写在下面各条里。

---

## 总体判定

审查方原判：**可合并，有次要问题**（无阻塞；建议 4 条，其中 1 条是周边记录）。

处置结果：建议里修 2 条（第 1 条的文档订正、第 3 条的契约描述补全）；第 2 条复核下来是审查方对、实现者错——原说法对 `bind` 那一半不成立，已订正并补用例；第 4 条记录不动。审查之外，全量测试抓到一处本批引入的回归（测试替身缺 `setEncoding`），已修，见「审查没覆盖到、由实现者补上的」。

---

## 审查方认可的地方（要点）

- Bridge 解码（`0b36d432`）：五个收包处理器全部由 `Buffer` 改字符串，`src` 里没有漏改的同族路径（`dap.ts` 整帧转换、`function-profiler.ts` 按字节块索引、`EditorConnection.ts` 走 `ws` 完整消息，都不存在跨块解码的缺陷）；`setEncoding` 在 `createConnection` 的同一个 tick 里设置，早到的数据不会赶在设置前投递。新测试在第一个汉字的第 1、2 字节之间拆两段，修复前必红；整行到达那条是对照组。〔订正 2026-12-20（第五轮全维度审查 L-2）：上面「`src` 里没有漏改的同族路径」只对收包路径成立——括号里列的三处都是 socket 一侧的消费者，进程输出路径当时没有搜。`src/tools/runtime.ts` 里游戏进程的输出（逐块 `toString().split('\n')` 进输出桶）与 `run_tests` 单进程路径的输出收集、`src/core/orphan-cleanup.ts` 的扫描输出都还是逐块解码，其中前两处有实际影响（第三处的清理结果只认纯数字的 PID 行，不受跨块解码影响）。已在后续提交 `06e419b0`、`92e44667` 修掉，说明见 CHANGELOG 的 [Unreleased]。〕
- 插件退出告警（`726e1e58`）：`cleanup()` 的唯一调用链在 `_exit_tree` 里，出树时跳过断开与旧行为等价（旧代码此时 `get_tree()` 同样是 null，只是多报一条错误）；节点随后 `queue_free`，对象销毁时自动断连，没有信号泄漏。
- `solve_from_current`（`e87b89e3`）：四个节点的期望值手算逐一核对（含 float32 重算口径）全部正确；「锚点不小于 0」的断言正钉住旧代码写出负锚点的缺陷。`simulateMargins`（不传 `viewport` 的入口）、深层链断节点、根内缩锚定与全锚带非零 offset 两种形态都不受影响；`planRebase` 第 5 步的代码没动。被改夹具的那条既有用例原意保住了，另立的正例期望值核对无误。
- `android`（`160c331a`）：三个失败分支的错误码与文案自洽；`docs/error-codes.md` 的 10 行与 `src/core/error-codes.ts` 逐条对过。测试断言的是 stderr 内容透出，不是自证。
- 文档（`a5af4ff5`）：审查方自己跑了对账脚本，三份文档均 0 遗漏，排除的 `GODOT_MCP_RULES` 确实是导出常量。
- 仓库级约束：生成物与源码逐字一致；版本件七处一致、`package-lock.json` 零改动；`rule-templates.ts` 头注释与新对账脚本的事实一致；六笔提交没有顺手改动，没有调试遗留与 secret。

---

## 逐条处置

| # | 审查发现 | 实现者复核 | 处置 |
|---|---|---|---|
| 建议 1 | README 新表与 `README.en.md` 的 `GODOT_MCP_WARN_LEGACY` 行写「`1` 开、默认 `0`」；源码判据是非空即开，照表设 `0` 反而会打开 | 成立。`src/core/tool-registry.ts` 的判据是 `!!process.env.GODOT_MCP_WARN_LEGACY`。`docs/使用指南.md` 第 13 节的既有行是同样写法，审查方没报 | 修：三处改成「设任意非空值即开（含 `0`，要关就不设），未设为关」（`a4bf3377`）。不改源码行为 |
| 建议 2 | 「lambda / bind 出来的连接引擎不列入」未核实，`bind` 那一半可能不成立 | 审查方对，实现者错。重看第一轮探针的输出，每次都带一条 `Signal 'pressed' is already connected to given callable`——`bind` 连接与同方法的普通连接并存，被引擎按重复连接拒掉，当时根本没测到 `bind`。单独探针（Godot 4.5.1 / 4.7.2 / 4.8）的结论：`bind` 出来的连接会列入，`Callable.get_method()` 是绑定前的方法名；只有 lambda 不列入 | 订正源码注释与 CHANGELOG 的说法；补一条真引擎用例钉住（`95a16075`）。产品代码不用改：`bind` 连接照常输出 `from` 与 `method`。提交 `d176e5e0` 说明里那句错话不改写历史，订正记在 `95a16075` 的说明与 CHANGELOG 里 |
| 建议 3 | 两类边界下 `from` 也缺失，CHANGELOG 只说了 `method`：发送方已释放、发送方不是 Node | 部分成立。探针（三版）证实发送方不是节点（如 `Tween`、带信号的 `RefCounted`）时条目在、没有 `from`；「发送方已释放」这种情况实际不出现——发送方释放后连接随之从列表消失 | 文档补全：CHANGELOG 的行为变化与条目写明「发送方不是节点时没有 `from`」，并进上面那条用例的第二条断言。不给非节点发送方补 `from` 字符串：没有路径可写，类名已经在 `signal` 字段里 |
| 建议 4（周边记录） | `signal` 字段的字符串形态来自 `str(Signal)`，引擎改格式测试就碎 | 成立，属已知风险 | 不动。补用例时多记一个事实：发送方挂了脚本时形态是「原生类名（脚本文件名）`::[signal]`信号名」（如 `Button(btn.gd)::[signal]pressed`），三版一致 |

审查方没能核实的四类（真引擎断言、测试实际运行与变异检验、生成物重跑、`bind` 的引擎行为）里，前三类由实现者在提交前跑过，数字见文末；第四类按建议 2 处置。

---

## 审查没覆盖到、由实现者补上的

- **全量测试抓到一处回归**。第一次默认并行的全量（Godot 4.7.2）580 个文件里 1 个失败：`test/game-bridge.test.ts` 63 条里 45 条失败、8 个错误，报 `sock.setEncoding is not a function`。这份文件用 `EventEmitter` 冒充 socket，没有 `setEncoding`；`0b36d432` 让 `bridge-client` 在建连回调里调它之后，走连接路径的用例都落到 `BRIDGE_ERROR`。实现者做定向验证时按文件名挑了六个文件，漏了这份全仓唯一 mock 掉 `net` 的测试。处置：加一个带 `StringDecoder` 解码的 `mockSocket()`，24 处构造统一换掉，既有断言不动（`b1bcfa84`）；单跑 63 条全过。
- **第二次全量被实现者自己的操作污染**。做单文件类型检查对照时，把修改前的测试副本临时放进了 `test\` 目录，vitest 按目录收集，把它当成第 581 个文件跑了（同一个 45 条失败），真正的 `test/game-bridge.test.ts` 这次是过的。临时文件已删；此后全量在跑时不再往 `test\` 下写任何东西。
- **订正一处实现者自己的假验证**（即建议 2）。第一轮探针的输出里有一条错误行，说明想测的连接根本没建立，当时却据此写了结论。

---

## 验证（最终树）

最终树是分支顶点 `f4753980`（10 笔，相对 master `2dabaabb`），Godot 4.7.2，起跑时机器空闲（CPU 12%，没有 Godot 进程，空闲内存约 15GB），全量期间实现者没有往仓库里写东西。

- 全量 `npm test`（默认并行）：共 580 个文件，562 个通过 / 18 个跳过；8615 条通过 / 104 跳过 / 0 失败；205 秒，退出码 0。日志里 `PEER_UNVERIFIED`、`Test timed out`、未处理的拒绝、`MEMGUARD` 都是 0 行。跑完工作区与起跑前一致，夹具没被改写。日志留在不入库的 `test-output\review-leftovers-20261220\full-test-4.7.2-run3.log`
- 全量此前红过两次，原因都不在产品代码的最终状态，但都是实现者自己的失误。第一次（`11:09`）是 `0b36d432` 引入的测试替身回归，45 条失败，`b1bcfa84` 已修；第二次（`11:17`）是实现者做类型检查对照时把一份旧测试临时放进了 `test\`，被当成第 581 个文件收集，同一个 45 条失败，真正的 `test/game-bridge.test.ts` 那次是过的
- `npm run build`、`npm run lint`（0 errors，531 warnings，上限 533）、`typecheck:helpers`、`/verify` 的 typecheck / lint / build 三项通过；`/verify` 的选测阶段选中的文件超过 300 个，按规定交给全量
- 15 项 `check:*` 全部退出码 0；`STRICT=1` 的 `check:rules-sync` 与 `check:changelog-sync` 通过；`check-rules-version-bump` 确认模板变更伴随版本 bump；`version-sync --check` 一致（0.42.2）；`build-matrix` 与 `gen:tool-docs` 再跑一遍差异不变
- GDScript：`check:gdscript` 在 Godot 4.7.2 / 4.5.1 / 4.8 上均 `errors=0 warnings=0`。`validate_scripts` 对仓库根目录校验 `inspect_node.gd`、`mcp_bridge.gd` 各 0 错误；`sync_commands.gd` 依赖全局类名，对仓库根目录直接校验会报 `CommandHelpers` 未声明（规则里写明的 headless 校验器盲区），对导过的夹具项目校验是 0 错误
- 真引擎：`inspect_node` 的集成测试（2 条）加「警告当错误」用例集（15 条）在 Godot 4.7.2 / 4.5.1 / 4.8 上各 17 条全过；`solve_from_current` 的空根闭环在三版引擎上通过；三轮连接探针（条目的键、`bind`、非节点发送方）三版结论一致
- `test/game-bridge.test.ts` 单跑 63 条全过；修改前后的单文件类型错误集合相同（44 处存量）

没跑的：Linux 无头 / UTC 时区 / 无显示器三类平台差异，以及矩阵任务的端到端清单，本机模拟不到（本批不推送，也就没有 CI 结果）；`android` 相关没有真机验证；自 spawn 编辑器的端到端用例（需 `E2E_EDITOR=1`）没跑，本批没有改编辑器运行期的路径。

---

## 挂账与观察

- `test/game-bridge.test.ts` 在严格模式的单文件类型检查下有 44 处错误（修改前后集合相同），它不在 `tsconfig.test.json` 的清单里，三道门都看不见；本批新增的四个测试文件同样没有登记，只用单文件类型检查核过。要不要登记由维护者定。
- `GODOT_MCP_WARN_LEGACY` 的判据「非空即开」与文档惯例（设 `true` / `1` 才开）不一致。本批只改文档；要改成只认 `1` / `true` 是行为变化，另行决定。
- `inspect_node` 的 `signal_connections` 对 `bind` 连接不体现绑定参数。
- `android` 的用例按模拟的 adb 结果断言，没有真机验证。
- 第四轮审查报告里「两份 README 各缺 36 个」与实测不符：实测 `README.md` 缺 39 个，`README.en.md` 此前只有内存治理一张表、缺 72 个，`docs/使用指南.md` 缺 66 个。
- 工作区里未跟踪的 `docs/reviews/2026-12-19-全维度项目审查.md` 与 `tmp/` 不是本批的，没有动。
- 本批不推送、不发版；最近的标签仍是 v0.41.2。

---

## 值得进 memory 的工程教训

1. 改了一个模块的收包方式之后，定向验证要按「谁替身了这个模块」找测试（搜对 `net` 模块的 `vi.mock`），不按文件名猜。本批漏了全仓唯一 mock 掉 `net` 的测试，到全量才红。
2. 全量在跑的时候，`test\` 目录里不要出现任何临时文件：vitest 按目录收集，一份为做对照临时拷进去的旧版本测试被当成第 581 个文件跑了。
3. 探针要确认「想测的那件事真的发生了」。探针输出里带着一条 `already connected` 的错误行，说明 `bind` 连接根本没建立，当时却据此写了「`bind` 不列入」。输出里的错误行不是噪音。
4. 后台任务通知里的退出码是整条 shell 命令的，不是其中 `npm test` 的。取证要读日志末行，或者让命令以 `exit $code` 结尾。
5. 引擎事实（`Node.get_incoming_connections()`，Godot 4.5.1 / 4.7.2 / 4.8 一致）：列的是「调用到本节点方法上」的连接；lambda 不列入，`bind` 列入且方法名取绑定前的；非节点的发送方也列入；发送方释放后条目消失；`str(Signal)` 在发送方挂了脚本时带脚本文件名。
6. 独立审查起不了引擎时，会把「未核实」标出来。这类标注值得逐条回头查——本批它指出了一个假验证。
