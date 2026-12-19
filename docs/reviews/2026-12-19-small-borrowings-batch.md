# 独立审查：小件批次落地（五仓库第一批 + B8 + B6 + alwaysLoad + 威胁模型订正）

- 审查对象：分支 `feat/small-borrowings-2026-12-19` 相对 `origin/master`（48cae3e0）的 12 笔提交
  - `fc64a200`、`89adb6fd` docs(plans)：实施计划与进度小节
  - `37b8dcda` feat(core)：自定义组清单恒带 4 个引导工具
  - `a491c4d6` feat(validation)：`analyze_error` 可传 `project_path` 附出错行源码片段
  - `950fa6d6` feat(core)：错误结果可带结构化下一步 `next_call`
  - `4264bdf8` fix(core)：多实例动态路由报错带实例清单与下一步，sender 改经 `route()`
  - `5e8f0bf7` feat(core)：`godot_get_context` 带 `anthropic/alwaysLoad`，体积门禁统计会话开始占用
  - `9c8713c2`、`36015fe1` docs(threat-model)：2.2 / 2.4 / 2.5 节行号订正，新增第 5 节「已修复的问题」
  - `8763a0ee` fix(core)：全量测试抓到的两处回归修复
  - `08249518` build(deps)：MCP SDK 2.3.1 → 2.6.0，Tasks / Events 扩展评估
  - `1f2664fb` fix(validation)：错误位置行按真实引擎写法解析
- 审查日期：2026-12-19
- 审查方式：独立审查子代理做静态审查——通读 12 笔 diff、7 个焦点文件的完整实现、9 个新增或改动的测试文件，并对文档里的行号逐条用命令实测核对；按约束没有运行测试，也没有起 Godot 引擎（当时本机引擎由另一个会话独占）。
- 审查档位：审查子代理跑在 Flash 档（本机约定：未命中升级规则的子代理一律用 haiku）。实现者对它的每条结论先逐条复核，再处置；复核结果写在下面各条里。

---

## 总体判定

审查方原判：**With fixes**（无 Critical；Important 1 条；Minor 9 条）。

处置结果：Important 1 条已修。Minor 里修了 4 条（M-2、M-4、M-5、M-8），记录不改 4 条（M-3、M-7、M-9、M-10），核实后判不成立 1 条（M-6 的一半：生产路径的失败语义并没有变，错的是计划里对旧行为的描述）。处置提交之后的验证见文末附录。

---

## 做得好的地方（审查方原话要点）

1. `route()` 接入生产路径是真实接线：在途计数与切换排空从此在生产上生效；「切换进行中」分支只在 `selected` 态下可达，逻辑排他正确。
2. 回归修复 `8763a0ee` 处置干净：恢复 `resolveProfile` 的空集契约并钉住；转发超时契约测试不只改计数，还加了「文件里每个 `fetch(` 都配超时」的反向断言，比原来更强。
3. `analyze_error` 的路径安全链完整：`project_path` 走 dispatcher 通用白名单；片段读取限定 `res://` 前缀并经 `resolveWithinRoot` 防遍历，读不出白名单项目外的文件。
4. `parseLocation` 的新规则与真实输出对得上：带空格的路径、带括号的路径、Windows 盘符、`::` 函数名都能正确解析；测试用的是真实引擎输出样本。
5. 威胁模型年表可信：7 笔提交全部存在，日期与版本段一致；订正后的行号审查方逐条实测全对上。
6. `gateAnthropicToolMeta` 不改传入对象：剥除时构造新对象，版本够新时返回同一个数组引用（有测试钉住）。
7. 文档与代码一致：`INSTANCE_NOT_SELECTED` 双登记、`next_call` 约定与实现的候选判定逐条对应、协议债文档新增行号实测全对。

---

## Important

### I-1 `docs/THREAT_MODEL.md` 2.4 节仍留着一个过期的行号区间

- 审查说法：2.4 节机制段引用的 `ToolDispatcher.ts:336-397` 已过期，当前那个区间是 deadline 错误处理与 schema 校验；本批两笔威胁模型提交声称订正了 2.4 节的行号，却只改了 `guard.ts` 侧，留下了同一段里的这个区间，与文档「全部实测」的自述和变更记录里的说法直接矛盾。
- 复核：**属实**。`grep -n "name === 'confirm_and_execute'" src/core/ToolDispatcher.ts` 命中第 413 行；分支入口在 412-414，`_handleConfirmAndExecute` 定义在第 500 行，`_confirmExecute` 定义在第 975 行。实现者在变更记录里写了「2.4 节已复核」，实际只核了 `guard.ts` 的引用。
- 处置：**已修**。该处改为 `src/core/ToolDispatcher.ts:412-414`（分支入口）→ `_handleConfirmAndExecute`（`:500` 起）→ `_confirmExecute`（`:975` 起）。

---

## Minor

| 编号 | 审查说法 | 复核 | 处置 |
|---|---|---|---|
| M-2 | `buildNoSelectionResult` 在「原实例消失」时用 `instances.find` 取同项目候选，同项目有两个实例时静默选了第一个，与按 `project_path` 找候选时「唯一才选」的规则不一致 | **属实**。代码没做到函数注释和变更记录里写的「候选不唯一时不猜」 | **已修**：同项目候选也要求唯一；多候选时不给 `next_call`，在 `suggestion` 里逐个列出。先加失败测试再改（`test/core/instance-router-diagnosis.test.ts`） |
| M-3 | 「所选实例已消失」报文在生产上很难出现：`updateInstances` 只在选实例的流程里被调用，实例列表工具只刷新 manager 不刷新 router，所以选中实例死后动态路由先拿到的是原始网络异常 | 与实现者读到的调用关系一致；不是本批引入的缺陷，但变更记录里「区分两种情形」的实际覆盖面比字面小 | **记录，不改**：已在收尾汇报里说明。修法方向是让路由失败时也刷新 router 的实例清单，属于下一批 |
| M-4 | 体积门禁的「会话开始占用」逐档位统计把不在该档位里的工具名也计入，窄档位数字虚高、各档位几乎相同 | **属实** | **已修**：先把工具清单按该档位过滤再统计。改后各档位数字随档位变化（`full` 3574B，`minimal` / `slim` 2881B）；阈值不变 |
| M-5 | `gateAnthropicToolMeta` 对不是日期格式的版本串是 fail-open：`"latest" >= "2025-06-18"` 为真，注解被保留；信封里的版本值由客户端自报 | **属实**，且与函数注释「或未知时剥掉」的说法不符 | **已修**：先验 `YYYY-MM-DD` 形状，不是这个形状的按未知处理。先加失败测试再改（`test/core/tool-meta-gate.test.ts`） |
| M-6 | 计划的 Review Focus #4 承诺的「`Dynamic route … unreachable` 文案」没有被钉住；新 sender 删掉了 try/catch，网络异常改为抛出；`RouterDependencies.sendToInstance` 的契约从「永不抛」变成「可抛」，请确认是否有意 | **一半不成立**：`git show 48cae3e0:src/GodotServer.ts` 显示基点上生产用的动态 sender 本来就没有 try/catch，网络异常一直是抛出后由上层分类的；带 try/catch 的是 router 依赖里那个从未上生产的 `sendToInstance`。所以生产路径的失败语义没变，变更记录「失败语义不变」成立。错的是计划文本：它把 router 依赖的那个 sender 当成了生产行为。「sender 可抛」是有意的契约 | **已在计划文档的执行偏差里更正描述**；代码不动 |
| M-7 | `analyze_error` 的白名单拒绝没有该工具专属的测试：现有测试直调 `handleTool`，绕过了 dispatcher，靠通用中间件的既有测试兜底 | 属实。中间件对所有工具统一生效，风险低 | **记录，不改** |
| M-8 | SDK 2.6.0 还把 `Server.getClientCapabilities` / `getClientVersion` 标了弃用，本仓库 3 处在用；协议债文档只记了类级弃用 | **属实**（类型定义里两个方法都带 `@deprecated`，建议改从每请求的上下文读客户端身份）。在用位置：`src/core/elicit.ts:42`、`src/GodotServer.ts:260`、`src/GodotServer.ts:303` | **已补记**到 `docs/protocol-debt-2026-07-28.md` 第 4 节，归入同一次迁移评估 |
| M-9 | 多实例报文的 `suggestion` 文案是中文，`opsError` 的 message 是英文，仓库其余工具负载以英文为主 | 属实，纯一致性问题 | **记录，不改** |
| M-10 | 路径归一不对齐（既有）：`buildNoSelectionResult` 的候选判定做了盘符大小写与分隔符归一，选实例工具按 `project_path` 回退时是严格相等 | 属实，本批之前如此。照 `next_call` 里的实例 id 去选不受影响 | **记录，不改** |

---

## 审查方判定为范围之外、实现者的裁决

| 事项 | 裁决 |
|---|---|
| SDK Tasks / Events 扩展的实际接入 | 计划明确本批只评估不接入；结论与再评估触发条件已在协议债文档第 4 节 |
| 计划里的 Task 7 / 8 / 10 / 11 / 13 | 审查时还没做完或已声明本批不动（Task 10 规则模板、待实测 E 的 unslop 一侧留给用户定） |
| `manage_tools` 在刻意收窄的档位下可见后可激活任意组 | 这是 Task 1 的设计目标（清单写错时能自恢复），计划已裁决 |
| 实例列表工具不刷新 router | 既有行为，见 M-3 |
| `docs/THREAT_MODEL.md` 其余各节的行号未重核 | 文档变更记录已自我声明；抽查 2.1 节两个函数的实际位置（`path-utils.ts:156`、`:270`）与文档写的区间起点差几行 |
| 仓库简介里「secure sandbox」的措辞偏强 | 留给用户定 |

---

## 附录：实现者实际跑过的验证

以下均为处置提交之前或处置过程中跑的；本笔处置提交之后在最终树上重跑的结果，记在 Obsidian 开发日志与收尾汇报里。

- **Godot 4.7.2 全量**（回归修复之后、审查之前的树，内容等同 `08249518`）：8451 通过 / 103 跳过 / 0 失败，共 8554 条、567 个文件，`--maxWorkers=2`，console 版引擎。
- **全量第一次跑**抓到两条本批引入的回归（`resolveProfile` 空集契约、转发超时契约计数），修复后复跑通过，见 `8763a0ee`。
- **实测 E 后的修复**（`1f2664fb`）：涉及错误分析的 12 个测试文件 273 条通过；15 条真实 Godot 4.7.2 报错重跑，脚本侧 17 条错误全部带上文件、行号与片段（修复前 0 条）。
- **审查处置后**：相关测试 9 个文件 231 条通过；`node scripts/check-token-budget.mjs` 0 error、8 warning；typecheck、lint、build 通过。
- **CI 等价检查**（处置前的树 `1f2664fb`）：照 `.github/workflows/ci.yml` 的 `check` 作业重列的 23 项静态检查全部通过（两项带 `STRICT=1`）。
- **`/verify`**：typecheck、lint、build 三项通过；测试项因按改动挑出 381 个测试文件、超过内循环 300 个的上限而判 `TOO_BROAD`，状态行恒为 `NOT_READY`，测试由两版全量兜底。
- **没做过的**：Godot 4.8 的全量在最终树上的结果、`check:gdscript`（要起引擎）——两者都在本机引擎空闲后补跑。

---

## 第二轮：内置 `/code-review`（high，2026-12-19）

合并前在本批最终树（独立审查处置之后）上跑了内置 `/code-review`（high）。5 条发现逐条核实属实，全部处置。下表的编号与表述是实现者按审查输出整理的（Important-1、Important-2 沿用源码注释里的叫法），审查的原话没有保存在这份文档里。

| 编号 | 级别 | 发现 | 核实 | 处置 |
|---|---|---|---|---|
| R-1 | Important | 没选上实例、候选不唯一时，报文只给文本建议让调用方调 `godot_select_instance`；默认档位下这个工具不在工具清单里，调用方发不出去 | 属实：`buildNoSelectionResult` 的「没有候选」分支没有看 `opts.selectVisible` | 工具不可见时给 `next_call`：先启用 `multi_instance` 组（`manage_tools`），报文照旧带 `instances` 清单；清单为空的分支单独保留 |
| R-2 | Important | 选实例时等在途请求排空的上限写死 10 秒，而一次动态路由最长可以跑一个转发超时（默认 30 秒）；在途请求跑满 10 秒以上，选实例必然超时 | 属实。这处上限早就有，是本批 Task 4 把生产的动态路由接进 `route()` 之后才在生产路径上成立 | `RouterDependencies.drainTimeoutMs` 可配，`GodotServer` 传「转发超时 + 1 秒」；等待方从单个回调改成集合，并发的两次选实例各等各的（此前后一次覆盖前一次，前一次只能等到自己的超时） |
| R-3 | nit | 排空到点没完成时，选实例报 `SELECT_FAILED`（不可重试），而实际情况是稍后重发即可；`SELECT_FAILED` 也没登记进错误码表 | 属实 | 新增 `RouterDrainTimeoutError`（`code` 为 `BUSY`），`godot_select_instance` 对它报 `BUSY`；`SELECT_FAILED` 与一直在用但没登记的 `INSTANCE_NOT_FOUND` 补登记进 `src/core/error-codes.ts` 与 `docs/error-codes.md` |
| R-4 | nit | 实例切换进行中的动态路由调用返回不带错误码的纯文本，与「错误响应带 `retryable`」的契约不一致 | 属实：`GodotServer` 的动态 sender 里那一分支是裸的文本结果 | 改为 `buildSwitchInProgressResult()`：`BUSY`、`retryable: true`、提示稍后重发同一条调用 |
| R-5 | nit | 错误位置行的函数名只认不含空白的写法，lambda 帧解析不出文件与行号 | 属实 | `parseLocation` 的函数名允许空格；加 lambda 帧用例。用例里的位置行起初是按引擎写法手写的，随后用真引擎复核：Godot 4.5.1 / 4.6.3 / 4.7.2 / 4.8 四版一致输出 `at: <anonymous lambda> (res://x.gd:行)`，内联 lambda 与存进变量的 lambda 两种写法下，分析器都解析出文件、行号与函数名并附上源码片段（探针脚本与日志在仓库外 `C:/Users/wgt/AppData/Local/Temp/sb-20261219/experiments-lambda.mjs`、`exp-lambda-log.txt`） |

顺带做的两处（不是审查发现）：`godot_select_instance` 出错分支的注释改准（实例不存在在选实例之前就被拒，报 `INSTANCE_NOT_FOUND`；`SELECT_FAILED` 现在只在等排空期间目标实例被移除这类情况下出现）；转发超时的源码契约测试先剥掉注释再数 `fetch(`，注释里出现这个字样不会被当成调用。

**行为变化**：排空超时的错误码由 `SELECT_FAILED` 变为 `BUSY`、`retryable` 由 false 变为 true；实例切换进行中的动态路由调用由纯文本变为带 `retryable` 的 `BUSY` 报文。

**验证**：相关测试 8 个文件 111 条通过（路由、路由报错、选实例工具、`analyze_error`、转发超时契约、`GodotServer`、二期验收、规则模板）；`npm run lint` 0 错误、531 条警告（预算 533，本笔没有新增警告）。
**最终树验证**（定版提交 `dd31275e`，console 版引擎，`--maxWorkers=2`）：Godot 4.8 全量 8464 通过 / 103 跳过 / 0 失败（共 8567 条，367 秒）；Godot 4.7.2 全量 8464 通过 / 103 跳过 / 0 失败（417 秒）；`check:gdscript` 在 4.8 与 4.7.2 下都是 errors=0 warnings=0。

定版后的第一次 4.8 全量抓到一处漏项：规则模板改动后，由它派生的 verify-loop 技能文件没有跟着重生成（要跑 `npm run build:skills`），`test/skills/skill-builder.test.ts` 的一致性测试失败 1 条；重生成并入定版提交之后，才是上面的结果。23 项静态门禁查不出这一项。

4.7.2 全量的第一次重跑没有跑完，记在这里备查：机器上当时没有 adb 服务进程，`test/e2e-full-tool-verification.test.ts` 的「logcat: 一次性快照」一条卡了 17 分钟，之后会话中断。成因在 `src/tools/android.ts`（早于本批）：它用 `execFileSync` 带管道起 adb，adb 客户端发现服务没在跑会把它拉起来，新起的服务继承了这次调用的输出管道，20 秒超时到点后调用仍然回不来；在测试之外先 `adb start-server` 再跑就正常。列为后续修复。
