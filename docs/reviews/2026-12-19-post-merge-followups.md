# 独立审查：合并后收尾的两个修复（`android` 的 `logcat` 空等、spawn 脚本的 `path`）

- 审查对象：分支 `fix/post-merge-followups-2026-12-19` 相对 master（`dbe3d1d8`）
  - `f2b29bde` fix(tools)：`android` 的 `logcat` 先查设备列表，没接设备时不再空等 20 秒
  - 审查时还在工作树里的改动，随后提交为 `38cf3745` fix(scripts)：`inspect_node` / `query_scene_tree` 的 `path` 不再是空串
- 处置提交：`e8a22c01` fix(tools)（次要 1、2、3）
- 审查日期：2026-12-19
- 审查方式：独立审查子代理做静态审查——通读两处 diff、三个调用点与 `godot_operations.gd` 的路径剥离链。按约束没有起 Godot 引擎，也没有运行 adb（当时本机引擎由别的会话占用，共享端口上的 adb 服务有别的会话在用），只跑了 `test/android.test.ts`（22 条全过），另在仓库外用探针实测了 `execFileSync` 超时错误对象的形状。真引擎与 adb 的证据由实现者提供，写在文末。
- 审查档位：审查子代理跑在 Flash 档（本机约定：未命中升级规则的子代理一律用 haiku）。实现者对它的每条结论先逐条复核，再处置；复核结果写在下面各条里。

---

## 总体判定

审查方原判：**能合并**（无 Critical；无 Important；Minor 5 条）。

处置结果：Minor 里修 3 条（1、2、3），不采纳 2 条（第 4 条在这次需求之外；第 5 条的前提经真引擎核实不成立）。审查方列为「搁置未判」的 6 条逐条裁定见下。实验中另见到三个既有问题，不在本批范围，记在文末。

---

## 审查方认可的地方（要点）

1. 预检查复用现有的 `runAdb` / `parseDevices`，没有新增解析分支；`NO_DEVICES` 的错误码、文案、建议与 `list_devices` 一致。
2. 超时判定 `e.code === 'ETIMEDOUT'` 是用探针实测的，不是凭印象。
3. 新增测试钉的是行为：调用次数加参数钉住「不再调 logcat」；按命令分流的替身保证设备在时的正路径仍被覆盖。
4. `test/e2e-full-tool-verification.test.ts` 里 `L3: android(adb)` 的 logcat 用例用 `expectAnyOutcome`，`NO_DEVICES` 算正路径，不受影响。
5. `_path_of` 不改生命周期，只用 4.5 已有的接口；新代码触发的警告都在文件顶部已列的五种之内。
6. 下游三条消费链核实无误：`add_node` 的文本链与 GD 链都会剥掉 `/root/` 和场景根名两层前缀，`run_and_verify` 的场景树快照原样透传；`gdscript-check` 夹具里的副本是运行时同步的产物，没有第二份源码要手工同步。

---

## 逐条处置

| # | 审查发现 | 实现者复核 | 处置 |
|---|---|---|---|
| 1 | `runAdb` 丢 stderr：adb 的报错（device offline 等）写在 stderr，非零退出且 stdout 为空时文案只剩「adb … exit 1」 | 成立。实现者另用探针实测（Node 24.22.1）：非零退出时错误对象上 `stdout` / `stderr` 都是字符串；可执行文件不存在（`ENOENT`）时这两个字段是 undefined；超时时 `code=ETIMEDOUT`、`signal=SIGTERM` | 修（`e8a22c01`）：`AdbRun` 加 `stderr`，不是字符串按空串；失败文案在 stdout 为空时带上 stderr |
| 2 | 预检查不区分设备状态，offline / unauthorized 的设备也会放行去调 `logcat` | 成立，而且不只是文案问题：目标设备 offline 时 `logcat` 会不会又去等设备，手边没有设备无法实测 | 修（`e8a22c01`）：目标设备都不在 `device` 状态时返回 `LOGCAT_FAILED` 并列出各设备状态，不调 `logcat` |
| 3 | 预检查自身的两条失败路径没有测试 | 成立 | 修（`e8a22c01`）：补 4 条——预检查超时、预检查时 adb 不存在、设备未就绪、报错只写在 stderr |
| 4 | `deploy` 的 install / launch 超时文案没同步 | 成立，预存在 | 不采纳：这次的需求到 `logcat` 为止，`deploy` 路径不动 |
| 5 | 信号来源路径的改动没有测试，建议在夹具里加一条连接并断言 `from === '/root/Main'` | **前提不成立**。真引擎（4.5.1 / 4.8）实测：场景里的连接确实建立（`is_connected=true`），`get_incoming_connections()` 按接收方列，返回的字典只有 `signal` / `callable` / `flags` 三个键；脚本判的 `source` / `method` 两个键不存在，`from` / `method` 字段在 4.x 下不会出现，那条断言加上去必然失败 | 不采纳。那一行已同改（去掉一处对不在树里的节点调 `get_path()` 的写法），但在 4.5–4.8 下走不到；`signal_connections` 缺来源与方法记为既有问题（见下） |

审查方按任务书要求评估了「把主逻辑挪到 `_initialize()`」：能根治，但 `_initialize()` 晚于 autoload 初始化，会破坏「令牌读完即擦必须早于项目代码」的防伪造时序前提（同日已修的待实测 B）。实现者认同维持 `_path_of`。

---

## 审查方搁置未判的 6 条与裁定

| 项 | 裁定 |
|---|---|
| `list_devices` 不检查退出码与超时：adb 超时时 stdout 为空，误报 `NO_DEVICES` | 预存在，不在本批范围；记为既有问题 |
| `deploy` / `launch` 分支同样丢 stderr | 同次要 4，不动 |
| offline / unauthorized 设备上 `adb logcat -d` 是否绝对不等待 | 未经实测（手边没有设备）。预检查已改为没有 `device` 状态的设备就不调 `logcat`，不再依赖这个假设 |
| `parseDevices` 对更多畸形输出的鲁棒性 | 只核了现有测试覆盖的形态，不在本批范围 |
| 真引擎验证按约束未跑 | 由实现者补，见「验证」 |
| `_path_of` 在警告当错误项目下的编译 | 由实现者用真引擎补，见「验证」 |

---

## 实验中另见到的既有问题（不在本批范围，没有改）

1. `inspect_node` 的 `signal_connections` 在 4.x 下每个条目只有 `signal`（形如 `Node2D::[signal]ready`），没有来源路径与方法。`src/scripts/inspect_node.gd` 的 `_get_signal_connections` 判的 `source` / `method` 两个键，在 4.x 引擎返回的字典里不存在。实测 4.5.1 与 4.8 一致。
2. 插件每次退出（禁用或关闭编辑器）引擎报一条 `ERROR: Parameter "data.tree" is null.`：`addons/godot_mcp_server/plugin.gd` 的 `_exit_tree` 调 `command_handler.cleanup()`，再到 `commands/sync_commands.gd:184` 的 `get_tree()`。子节点先于父节点出树，这时它的 `data.tree` 已是空的。默认设置与严格设置、4.5.1 与 4.8 都有，与 GDScript 警告设置无关；`check:gdscript` 只数 `SCRIPT ERROR` 行，所以没被统计到。
3. `android` 的 `list_devices` 在 adb 超时或非零退出时报的是 `NO_DEVICES`（见上表第 1 项）。

---

## 验证

- 定向测试：`test/android.test.ts` 26 条全过（原 19 条）。
- `/verify`（gstack-checks）跑了两次，四项全过：`READY_FOR_SHIP tree=81edc1a6466e`（第一处修复）、`READY_FOR_SHIP tree=06c753c5beec`（审查处置与第二处修复；`38cf3745` 提交前核对过树标识一致）。
- 真实 adb（本机没接设备）：`logcat` 37 毫秒返回 `NO_DEVICES`；指定不存在的序列号 35 毫秒。
- 真引擎（Godot 4.5.1 与 4.8）：`test/integration/spawn-marker-integration.test.ts` 与 `test/integration/own-scripts-warnings-as-errors-integration.test.ts` 两个文件各 18 条通过；不再出现 `Cannot get path of node`，`path` 为 `/root/Main` 与 `/root/Main/Child`；`check:gdscript` 两端 `errors=0 warnings=0`。
- 插件目录脚本（同日补测，`addons/godot_mcp_server/` 35 个）：先让编辑器无头导一遍（`--import`）再逐个 `--check-only`，四版引擎（4.5.1 / 4.6.3 / 4.7.2 / 4.8）在默认设置与「全部警告=2」下都是 0/35 失败。对照样本（一个不写类型的脚本）在默认设置下退出码 0、严格设置下退出码 1，说明严格设置确实生效。插件启用 + 严格设置的编辑器启动（`--import`）在 4.5.1 与 4.8 下退出码 0、脚本相关报错 0 条。实验只验证编译与启动，没有在启用了插件的编辑器里改盘。
- 变基之前的全量（分支还基于 `dbe3d1d8` 时；按 unit 与 godot-integration 两个项目分开跑，`--maxWorkers=2`）：Godot 4.8 的 unit 项目 546 个文件通过 / 11 跳过，8427 条通过 / 69 跳过 / 0 失败。

---

## 合并前的最终验证（变基到 `098c0454` 之后）

验证期间本地 master 前进到 `098c0454`（另一批 6 笔，改了插件里的 `command_helpers.gd`、`scene_commands.gd` 与随包的 `godot_operations.gd`、`mcp_bridge.gd`）。本分支变基上去之后，下面各项都在两批合在一起的树上重跑；两批的文件重叠只有 `CHANGELOG.md`。

- 全量（按 unit 与 godot-integration 两个项目分开跑，`--maxWorkers=2`）：
  - Godot 4.8：unit 项目 546 个文件通过 / 10 跳过，8449 条通过 / 69 跳过 / 0 失败（292 秒）；集成项目 11 个文件通过 / 8 跳过，143 条通过 / 35 跳过 / 0 失败（137 秒）。
  - Godot 4.7.2：集成项目 11 个文件通过 / 8 跳过，143 条通过 / 35 跳过 / 0 失败（128 秒）。这一版的 unit 项目没有重跑——本批改的 TypeScript 逻辑与引擎版本无关，由 4.8 的 unit 项目覆盖。
- 23 项 CI 等价静态检查：全过（lint、类型检查、构建、契约、规则版本、变更记录登记的严格模式等）。
- 真引擎（4.5.1 与 4.8）：`spawn-marker-integration` 与 `own-scripts-warnings-as-errors-integration` 两个文件各 18 条通过；`check:gdscript` 两端 `errors=0 warnings=0`。
- 插件脚本（合并后的树，4.5.1 与 4.8）：35 个在默认设置与「全部警告=2」下都是 0/35 失败，对照样本符合预期；插件启用 + 严格设置的编辑器启动脚本报错 0 条。
- `/verify`：typecheck、lint、build 通过；测试项在变基之后没能跑起来——分支相对远端的改动面含了另一批的 85 个文件，选测挑出 239 个测试文件，命令行超过 Windows 的长度上限，vitest 没有启动（本机已知问题，以全量为准）。变基之前跑过两次，四项全过。
- 远端 CI：要等推送之后才有结果。本批与另一批的 6 笔写这份文档时都还没推送。
