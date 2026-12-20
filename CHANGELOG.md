# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

- (计划中) memory-guard 二期遗留:多 server 租约读-改-写互斥(Task 1 终审 deferred M-3)、树杀异步吞错→失败路径归因虚报+进程失管收口(终审 T3-M-2,triage #9——killPidTree promise 化+杀后验证;杀前探活收窗+60s orphan 扫描双兜底已在一期)、blender 档位扩展(Task 4 终审裁定留档)。
- (已收口) 驱逐豁免 env `GODOT_MCP_WATCHDOG_EXEMPT` **三期已实现**(原二期 spec §L2 设计层 deferred 项)——Task 1 候选过滤(commit 0eec3f20)+ Task 2 可见性四件(见 [0.40.0]),移出遗留清单。
- (已收口) 杀事件入 JSONL 审计通道 **四期已实现**(原二期 Task 3 终审 deferred M-3 / T3-M-3)——三类杀事件(budget_kill/evict/evict_exhausted)写 `~/.godot-mcp/machine-audit.jsonl` 并与采样通道双落(commit b7b466e4,见 [0.41.0]),移出遗留清单。
- (已收口) 反馈批 Task 4(挂起)——bridge 实例归属 **0.41.1 已实现**(原 11-22 条挂账的「可见性/隔离面」):spawn 注入 owner → 心跳与 ping 透出 `ownerPid` → `resolveBridgePort` 偏好本 server 条目 → ping 归属注解 + `run_project` 响应被杀尾注(Task 4,commits 759dc487+1dc6fdc8,见 [0.41.1]),移出遗留清单;「跨 server 互杀」根因经代码求证排除,A 窗口消失的原因未定位。

## [0.42.3] - 2026-12-20

> 2026-12-20 定版(patch),版本四件套 0.42.2→0.42.3,随发版做(打标签 `v0.42.3` 并建 GitHub Release;npm 发布由维护者手动做,不在工作流里)。不增删工具/action(仍是 46 工具 / 279 action)。本段收 0.42.2 定版之后留在 [Unreleased] 的 6 条:2026-12-20 处置第五轮全维度审查遗留的修复批次(下面前三条)、同一轮审查里值得做的四项(第四条),以及两处 e2e 测试的修复(FLAKY-005 与夹具目录泄漏,最后两条)。四批都做过独立审查(审查子代理跑在 Flash 档,实现者逐条复核),前两批的记录在 `docs/reviews/2026-12-20-fifth-review-leftovers.md` 与 `docs/reviews/2026-12-20-fifth-review-worth-doing.md`;推送前的全新克隆模拟在 `2651dabc` 上通过(照 CI 的 `check` 任务跑 31 步,计数的 28 步全部通过)。
>
> **行为变化**(都来自修复批次):(a) 游戏进程的 stdout / stderr 与 `run_tests` 单进程路径的输出按 UTF-8 字符流解码并按行缓冲,跨块的多字节字符不再变成替换符,`SCRIPT ERROR:` 开头的报错行不再被拆成两条;没收到换行的半行要等换行到来,流结束或进程退出才出现在 `get_debug_output` 里,已结束会话读到的是完整快照;(b) `setup` 的本地开发入口不再依赖 `import.meta.dirname`,Node 20.0 到 20.10 上写进客户端配置的启动命令不再指向错误位置;(c) `.github/workflows/ci.yml` 顶层默认 `permissions: contents: read`(只影响 CI)。**没改的**:工具清单与参数(46 工具 / 279 action),规则副本与模板内容,面向模型的描述;`check:budget` 的三条阈值校准与类型检查范围的扩大属于仓库门禁,不在分发内容里。

- **fix(runtime): 游戏进程的输出按 UTF-8 字符流解码并按行缓冲,`run_tests` 单进程路径的输出同样按字符流解码(2026-12-20, commits 06e419b0+1e71070e)**:`run_project` 此前把游戏进程的 stdout / stderr 逐块 `toString().split('\n')` 塞进输出桶,`run_tests` 的单进程路径(`runGutProcess`)逐块 `toString()`。一个多字节字符被拆到两个块里时前后各解成一个替换符(游戏打印的中文偶发乱码);一行被拆到两个块里时会记成两行——`SCRIPT ERROR:` 开头的报错行被截成前半句一条 error、后半句一条 print,`get_debug_output` 与 `stop_project` 的 `errors`、`warnings` 跟着错。现在两条输出流各按 UTF-8 字符流解码,攒住没收到换行的尾巴,流结束或进程 `close` 时补送最后一行。**行为变化**:没收到换行的尾巴要等换行到来、流结束或进程退出才出现在 `get_debug_output` 里(此前半行立刻可见,续上的后半句另成一行);超时自动停、`wait_for_bridge` 等不到就绪这两条路径在把输出挪进快照前也补送,此后迟到的输出不再入桶——已结束会话的 `get_debug_output` 读到的是完整快照,此前迟到的零星几行会把快照挡住;`run_tests` 的 `raw_output` 尾部若有残缺的字节序列(进程被截断时才会出现),不再补成替换符,直接丢弃。来源:第五轮全维度审查 `docs/reviews/2026-12-20-全维度项目审查-第五轮.md` 的 L-2。
- **fix(core): orphan 全系统扫描的输出按 UTF-8 字符流解码(2026-12-20, commit 92e44667)**:`runShellScan` 此前把扫描进程的 stdout / stderr 逐块 `toString()` 再拼接。这条通道默认关闭(设 `GODOT_MCP_STARTUP_CLEANUP=true` 才走)。清理结果不受影响:解析只认 stdout 里纯数字的 PID 行(Windows 分支的 stdout 也只有 PID,Unix 分支还会带匹配到的命令行文本),实际受影响的是进 debug 日志的 stderr(本地化的报错文字里,多字节字符跨块时变成替换符)。两条流各自解码,回执不变。来源:同上 L-2。
- **fix(cli): `setup` 的本地开发入口不再依赖 `import.meta.dirname`(2026-12-20, commit 6e5eaa38)**:`detectMcpCommand` 在仓库开发布局下用它拼 `index.js` 的路径,而这个属性要 Node 20.11 起才有,`engines` 写的是 `>=20.0.0`。Node 20.0 到 20.10 上它回落成相对当前目录的 `../index.js`,写进客户端配置的启动命令指向错误位置。改成和 `cli/` 其他命令一样按模块 URL 解析;Node 20.11 及以上解析结果不变。来源:同上 L-1。
- **chore: 处置第五轮全维度审查遗留的四项(2026-12-20, commits 77cf0b68+6a40b869+b8ea5f9c+d0e1642f+793c40e1+5e401920)**:① `check:budget` 的三条阈值校准:`perToolSchema.error` 13600→14336,`perToolTotal.error` 14400→15360(ui 工具定义实测 schema 13306B / total 14341B,距旧 error 线只剩 294B / 59B,下一次动 ui 的参数或描述就会红;按「接受水位,校准并写理由」的惯例各留约 1KiB 余量),`totalSum.warn` 113KiB→116KiB(全量实测 117286B,越过旧 warn 线 1574B);其余 warn 线与 `totalSum.error` 120KiB 不动,面向模型的描述没有改。② `test/game-bridge.test.ts`(63 条用例)与近两批新增的 5 个 `.ts` 测试文件纳入 `typecheck:helpers`(`tsconfig.test.json` 是显式清单,新文件不会自动进),`game-bridge` 在门禁口径下的 44 处类型错误清零,只做类型层面的修改;它在 Linux CI 里仍按设计排除(issue #15)。③ `.github/workflows/ci.yml` 顶层加 `permissions: contents: read`:`godot-matrix` / `macos-smoke` / `docker-smoke` 不再继承仓库默认的 token 权限,`check` 任务自己的声明不变;收窄的真实效果要等推送后的 CI。④ `.gitignore` 加 `/tmp/`(别的工具留在仓根的工作文件不再出现在 `git status` 里)。来源:`docs/reviews/2026-12-20-全维度项目审查-第五轮.md` 的 L-3 / L-4 / L-5 第三条 / I-1。
- **test(e2e): B2「DISABLE 下不得起监听」不再探测机器上的 9081 端口(2026-12-20, commits b00c5910+111d9266)**:`test/e2e-bridge-port-linear-b1b2.test.ts` 的 B2 用例此前起一个 `GODOT_MCP_BRIDGE_DISABLE=1` 的游戏进程后,全局探测 127.0.0.1:9081 八秒并断言无人监听——探测的是机器上的端口而不是本实例,全量并发时别的测试文件起的带 bridge 的游戏进程占住 9081 就误报(`docs/flaky-watchlist.md` 的 FLAKY-005,修复前累计复发 10 次,单跑始终通过)。现在先等本实例 stdout 里出现禁用提示(进程提前退出就不空等),再观察五秒;断言只看本实例的证据:没有 `Listening on` 日志,私有夹具目录里没有窗口端口的 secret 文件,进程仍在运行。修复前后在同一条件下对照:另起一个进程监听 9081,修复前 B2 15ms 就在第 147 行失败,修复后通过;不占 9081 时修复后同样通过。没有按 PID 核对监听套接字(要分平台调 `netstat` / `/proc` / `lsof`,本机只能验证 Windows),stdout 与私有夹具目录的 secret 文件两项已经是本实例的证据。
- **test(e2e): B1/B2 端口用例不再在系统临时目录留夹具目录(2026-12-20, commits 1000f123+2651dabc)**:`test/e2e-bridge-port-linear-b1b2.test.ts` 的 `afterAll` 此前杀完游戏进程立刻 `rmSync` 夹具目录,并把错误整个吞掉——进程还没退干净时删除被拒(Windows 上实测报 EPERM,约 165ms 后才能删),于是每跑一次就在系统临时目录留一个 `b1b2-port-e2e-*` 目录,里面还有被强杀的实例来不及自己清掉的 bridge secret 文件;2026-11-25 实测 74 个,2026-12-20 实测 205 个。现在先等进程退出(上限 10 秒),再带预算重试删除(5 秒),预算用完仍删不掉就抛出来,不再静默;顺带去掉 `projectGodotSnap` 快照变量(`beforeAll` 里赋值)与 `afterAll` 里把它写回私有夹具的那一行(目录紧接着就删,写入一旦失败还会让删除被跳过)。修复后连跑 10 次零新增;用拒绝删除共享的句柄占住夹具里的文件做过对照:占 1.5 秒时重试后删除成功,占 20 秒时用例按设计报错「夹具目录删不掉」;观察名单 FLAKY-005 的附带发现到此收口。
- **chore(release): 定版 `0.42.3`(patch)**:`package.json` 0.42.2→0.42.3(手改,不用会动锁文件的 `npm version`),经 `npm run version-sync` 同步 `manifest.json`、`addons/godot_mcp_server/plugin.cfg`、`server.json`、`Dockerfile`、`docs/使用指南.md`、`src/scripts/mcp_bridge.gd`(`BRIDGE_SCRIPT_VERSION`)六处;重跑 `npm run build-matrix` 与 `npm run gen:tool-docs`,`docs/tools` 46 个文档与能力矩阵随版本重生成(每个文档只变了首行的版本号,再跑一遍差异不变);不改 `package-lock.json`。`Dockerfile` 固定的安装版本随之前移到 0.42.3:它此前固定 0.42.2,而 0.41.3 起的版本都还没发布到 npm,`docker build -f Dockerfile` 装不到包(第五轮全维度审查的 I-2);CI 的 Docker stdio smoke 用 `Dockerfile.ci` 自建包,不受影响。README 版本表加行。

## [0.42.2] - 2026-12-20

> 2026-12-20 定版(patch),版本四件套 0.42.1→0.42.2。不增删工具/action(仍是 46 工具 / 279 action)。本段收两部分:2026-12-19 修复批与合并后收尾的条目(此前留在 [Unreleased],0.42.1 定版后一直没有发布),以及 2026-12-20 处置第四轮全维度审查遗留项与四项既有问题的修复。独立审查一轮(审查子代理跑在 Flash 档,实现者逐条复核;它指出的一处说法有误已订正),报告在 `docs/reviews/2026-12-20-review-leftovers.md`;合并前在分支最终树上跑过全量,结果记在同一份报告里。
>
> **行为变化(使用方须知)**:
>
> 1. **`ui` 的 `solve_from_current` 在场景根没有自己的布局行时按视口完整求解**:此前只有「全铺且 offsets 全 0」的一级子节点在传了 `viewport` 时以它作父尺寸,带锚点的一级子(顶栏 preset 10 / 角落按钮全锚带负 offset 等)连同子树整个被跳过,`dry_run=false` 时一个都不写。现在只要根是视口形态(anchors 与 offsets 都是默认值)且传了 `viewport`,所有一级子节点不论锚点形态都按它求解。`viewport` 应等于根的实际运行时尺寸,不等时写出的边距会跟着错。根有自己的布局行时行为不变。
> 2. **`android` 的错误码与失败文案**:`logcat` 的预检查(`adb devices -l`)自身没跑成(超时 / 非零退出)时改报 `ADB_FAILED`(此前 `LOGCAT_FAILED`);`deploy` 的安装失败与 `launch` 的启动失败文案带上 adb 的 stderr;一族 10 个错误码登记进全局注册表,回执多出 `error_category` 字段,码本身与触发条件不变。
> 3. **`scene` 的 `inspect_node` 的 `signal_connections` 每条多出 `from` 与 `method`**:`from` 是信号发送方的节点路径,`method` 是连到本节点的方法名;此前每条只有 `signal` 一个键。发送方不是节点(如 `Tween`、带信号的 `RefCounted`)时没有 `from`,类名看 `signal` 字段;`bind` 出来的连接照常列出,`method` 是绑定前的方法名。
> 4. **`validation` 的 `analyze_error` 的错误条数、`type` 与 `suggestion` 可能变化**(2026-12-19 修复批):同一段输出的错误条数可能比以前少(少了后果行),部分错误的 `type` 与 `suggestion` 文本变了;`file`、`line`、`function`、`snippet` 不变。
> 5. **`android` 的 `logcat` 没接设备时不再空等 20 秒**(2026-12-19):没有设备或指定的序列号不在列表里直接返回 `NO_DEVICES`;目标设备都不在 `device` 状态时返回 `LOGCAT_FAILED` 并列出各设备状态。
> 6. **`godot_list_instances` 在所选实例已从清单消失时清掉选中状态**(2026-12-19):之后的动态路由调用会收到带实例清单与下一步的 `INSTANCE_NOT_SELECTED`,此前路由仍把它当「已选中」。`GODOT_MCP_MULTI_INSTANCE` 默认关闭,不开多实例的使用方不受影响。
>
> **没改的**:`inspect_node` 的 `signal_connections` 看不到 lambda 出来的连接(引擎不列入 `get_incoming_connections`),`bind` 出来的连接列的是绑定前的方法名、不带绑定参数;`solve_from_current` 的 `viewport` 仍由调用方传入;`android` 的 `runAdb` 仍是同步调用(adb 真卡住时会把服务进程冻住最多 20 秒),本批的 `android` 用例按模拟的 adb 结果断言,没有真机验证;`package-lock.json` 本批不动;README.en.md 的环境变量表是概览,完整说明仍只在中文 README;最近的标签仍是 v0.41.2,0.41.3 起的版本都没有打过标签。

- **fix(core): `godot_list_instances` 顺手刷新路由器的实例清单(2026-12-19, commits 98ed3190+2863978e)**:多实例下,实例列表工具每次都从注册表重新读清单,但只更新了管理器,没同步路由器——此前只有选实例时才同步。所选实例从清单里消失后,调一次列表工具,路由仍把它当「已选中」,「原实例已不在清单里」的报文在生产上几乎不会出现(独立审查 Minor-3)。现在列表工具读完注册表就同步路由器,所选实例确实不在清单里时,之后的动态路由调用会收到带实例清单与下一步的 `INSTANCE_NOT_SELECTED`。`GODOT_MCP_MULTI_INSTANCE` 默认关闭,不开多实例的使用方不受影响。独立审查复核时补了一道保护:所选实例不在这一次读到的清单里时再读一次注册表——条目是写临时文件后改名替换的,单次读可能恰好漏掉仍然活着的实例,只凭一次读就同步会把它的选中清掉;第二次读仍然不在才当它真的消失。

- **fix(validation): `analyze_error` 按报错原文给专属建议,编译错误后面的「加载失败」行不再重复计数(2026-12-19, commits 05a2c9b2+32120d4e)**:拿 15 条 Godot 4.7.2 的真实报错逐条核对时发现五处:① 未定义标识符、参数太少、类型不符都归成「检查冒号、缩进、拼写」;② `null instance`、`previously freed` 没判成 `null_reference`;③ 越界、除零、已释放对象只有一句通用建议(原有的「参数太少」「下标越界」两条规则用的措辞引擎并不输出,从未命中);④ 编译错误后面那行 `Failed to load script … with error "Parse error"` 被当成第二条错误计数;⑤ 建议里有「..」双句号。现在:编译错误有一张按报错原文的对照表(未定义标识符、函数或成员不存在、参数太少或太多、类型不符的赋值与传参、推断不出类型、preload 文件不存在、类体里写语句),未定义的标识符是 autoload 或全局类名时判成 headless 限制;运行期错误新增六条规则:空对象与已释放对象(判成 `null_reference`)、除零、属性名拼错、函数不存在、节点找不到、JSON 解析失败;越界与文件找不到两条改成认引擎现行措辞(后者补了 `Cannot open file` 与 `Failed loading resource` 两种写法);同一脚本前面已经记了解析错误时,「加载失败」那行不再计(只截到这一行时照旧算一条);通用句不再补出双句号。**行为变化**:同一段输出的错误条数可能比以前少(少了后果行),部分错误的 `type` 与 `suggestion` 文本变了;`file`、`line`、`function`、`snippet` 不变。新测试 `test/tools/error-analyzer-real-messages.test.ts` 里的报错行都是引擎原文。对着完整原始输出的回归在 `test/tools/error-analyzer-raw-output.test.ts`,夹具 `test/fixtures/analyze-error/` 是 Godot 4.7.2 重跑 15 个样本得到的原始输出与触发脚本。来源:2026-12-18《五仓库借鉴点定向深挖》待实测 E。

- **fix(scene): `inspect_node`、`query_scene_tree` 的输出标记每次调用随机生成(2026-12-19, commit e4894f2e)**:这两个脚本各自起一个 Godot 进程,此前输出用的是写死的固定标记 `___MCP_RESULT___` / `___MCP_ERROR___`,而调用方解析时「后出现的标记行生效」——项目里的 autoload 在脚本 `_init()` 返回之后才初始化,打印一行同前缀的假结果就能替换这两个只读工具的返回值(2026-12-19 实测坐实,Godot 4.6.3 / 4.7.2 / 4.8 一致;`execute_gdscript` 通道早已是每次随机,这两个脚本当时漏了)。现在调用方每次调用生成 24 位十六进制令牌,经子进程环境变量 `GODOT_MCP_SPAWN_MARKER` 传给脚本(`src/core/spawn-marker.ts`);脚本在 `_init()` 的第一条语句采用令牌并擦掉环境变量,autoload 读到的是空串,伪造行对不上带令牌的标记。覆盖 `scene` 的 `inspect_node`、`query_scene_tree` 与 `run_and_verify` 的场景树捕获三处调用点。不传令牌时(照脚本头部注释手工运行)退回固定标记,结果照常解析。残余面(这道防线防的是项目代码顺手伪造,不是同一个进程里的恶意代码)写在 `docs/THREAT_MODEL.md` §2.5。真引擎测试 `test/integration/spawn-marker-integration.test.ts` 用一个会打印伪造结果的 autoload 钉住。来源:2026-12-18《五仓库借鉴点定向深挖》待实测 B。

- **fix(scripts): 自带的六个脚本在「把 GDScript 警告当成错误」的项目里也能加载(2026-12-19, commits c780f337+6ed3f960)**:`mcp_bridge.gd`、`inspect_node.gd`、`query_scene_tree.gd`、`godot_operations.gd`、`screenshot_capture.gd`、`safe_values.gd` 是拿到用户项目里运行的,项目的 `debug/gdscript/warnings/*` 对它们同样生效——全设成 2 时六个脚本整份编译失败:bridge autoload 起不来,spawn 脚本直接返回错误载荷——多数 headless 工具用的主脚本 `godot_operations.gd` 也在内(Godot 4.5.1 / 4.6.3 / 4.7.2 / 4.8 一致;后三个是同日补测发现的,最初的实测只点了前三个)。现在六个脚本在 `extends`(或 `class_name`)行之后各加一个不闭合的 `@warning_ignore_start(...)` 区域,只列该脚本实际触发、且四版引擎都认识的标识符(两个 spawn 脚本各 5 个,bridge 12 个,`godot_operations.gd` 7 个,`screenshot_capture.gd` 6 个,`safe_values.gd` 2 个);不写 `@warning_ignore_end`——实测把它放在文件末尾本身就是解析错误,不闭合时区域自动到文件末尾。bridge 里两处有意「发完不管」的协程调用(`call_method` 等待完成、`click` 真实事件)由直接调用改成方法引用调用 `f.call(...)`:4.6 起直接调用协程不加 `await` 会触发 `missing_await`,而 4.5.1 的注解不认识这个标识符;运行时不变(同步执行到协程第一个 `await` 为止),相关端到端在 4.5.1 与 4.8 上照常通过。默认设置下六个脚本的行为不变。编辑器插件目录下的 35 个脚本同日晚补测:先让编辑器无头导一遍(`--import`)再逐个 `--check-only`,四版引擎、默认与严格两种设置下全部编译通过;插件启用时的严格设置编辑器启动(4.5.1 / 4.8)也没有脚本错误。此前「18 个在默认设置下也编译失败」是项目没扫描、全局类名缓存为空所致,不是插件脚本的问题。真引擎测试 `test/integration/own-scripts-warnings-as-errors-integration.test.ts`。来源:2026-12-18《五仓库借鉴点定向深挖》待实测 A。

- **test(integration): 模板与脚手架生成的脚本在真引擎下常驻编译检查(2026-12-19, commit 9b2f0957)**:修复模板、架构模板与三套脚手架(`2d-platformer`、`3d-fps`、`visual-novel`)生成的 `.gd` 此前只有字符串层面的断言,写出来能不能被引擎编译没有测试盯着。现在 `test/integration/gd-templates-compile-integration.test.ts` 把每一份产物交给真引擎 `--check-only`(没有 `extends` 的产物按它本来的用法包一层再编译),21 条;没有 `GODOT_PATH` 时整组跳过。只加测试,不改产物。来源:2026-12-18《五仓库借鉴点定向深挖》待实测 D 的常驻化。

- **fix(tools): `android` 的 `logcat` 没接设备时不再空等 20 秒(2026-12-19, commits 43a89f55+a2b715a9)**:没接设备时 `adb logcat -d` 会一直等设备出现,带 `-d` 也一样(adb 服务在不在跑、环境是否精简都如此;adb 36.0.2 实测)。`logcat` 此前无条件调用它,所以没接设备时每次都要等到 20 秒超时,返回的还只是一句 `adb logcat exit -1`。现在 `logcat` 先跑 `adb devices -l`:没有设备、或指定的 `device_serial` 不在列表里,直接返回 `NO_DEVICES`;目标设备都不在 `device` 状态(offline / unauthorized)时返回 `LOGCAT_FAILED` 并列出各设备状态——两种情况都不去调 `logcat`。adb 调用超时的错误文案点明「timed out after 20s」;adb 的报错(device offline 等)写在 stderr,stdout 为空时带进失败文案。本机没接设备实测:`logcat` 由等到 20 秒超时变为 37 毫秒返回,指定不存在的序列号 35 毫秒。此前记的「没有 adb 服务进程时新起的服务占着管道导致卡死」经实验推翻(没服务时 adb 自动起服务后照常返回),全量测试里那次卡死的确切机制没有复现,这次修的是已查实的触发点。`runAdb` 仍是同步调用,adb 真卡住时会把服务进程冻住最多 20 秒,这次没动。独立审查(Flash 档)判「能合并」,次要 5 条的处置见 `docs/reviews/2026-12-19-post-merge-followups.md`。来源:修复批合并后收尾时的两个发现之一。

- **fix(scripts): `inspect_node`、`query_scene_tree` 返回的 `path` 不再是空串(2026-12-19, commit dbfed381)**:这两个脚本在 `_init()` 里把实例化出来的场景挂到根窗口后调 `get_path()`,而这时根窗口自己还没进场景树——引擎每次报一条 `Cannot get path of node as it is not in a scene tree`,结果里每个节点的 `path` 都是空串。现在两份脚本各用一个沿父链拼路径的小函数,结果与节点进树后的 `get_path()` 一致(`/root/<场景根名>/…`);主逻辑仍在 `_init()` 里(挪到 `_initialize()` 会让 autoload 先于脚本运行,破坏同日「输出标记每次调用随机生成」那条的时序前提)。调用方拿这个 `path` 去填 `add_node` 的父路径、`edit_node` / `remove_node` 的节点路径都能被正确解析(两处都会剥掉 `/root/` 与场景根名前缀)。`inspect_node` 的 `signal_connections` 在 4.x 下只有 `signal` 一个键(引擎返回的字典是 signal / callable / flags,脚本判的 `source` / `method` 两个键不存在),缺来源与方法是既有问题,这次没动。真引擎断言加在 `test/integration/spawn-marker-integration.test.ts`。来源:修复批合并后收尾时的两个发现之一。
- **fix(core): in-flight 记录写盘被瞬态错误拒绝时不再静默丢失(2026-12-19, commit e5460622)**:`markInflight` / `clearInflight` 的落盘是「写临时文件 + 改名」,此前失败时整个吞掉——写入或改名一旦被别的程序占住而拒绝(Windows 上的常见情形),那一次登记就无声丢失,机器负载高时的全量里 `test\p4-batch.test.ts` 的 INF-L13 因此偶发数出 9 条(`docs\flaky-watchlist.md` 的 FLAKY-010)。现在写入或改名被 `EPERM` / `EBUSY` / `EACCES` 拒绝时最多重试 2 次(线性退避,同步等待合计 300ms 上限);重试耗尽或不是瞬态错误时往 stderr 报一行,仍然不影响工具调用。代价:写盘失败的那一次调用最多多等约 300ms,stderr 多一行告警。回归测试 `test\inflight-write-retry.test.ts`(4 条,用 `vi.mock('fs')` 确定性地制造失败,修复前全红、修复后全绿;其中「连续被拒」一条实测 311ms,与 100ms + 200ms 的退避对得上);同批给 INF-a 加自清前置,不再被上一例的残留拖连。
- **test(unit): `gdscript-unit` 的纯函数用例有了显式超时预算(2026-12-19, commit e5460622)**:这批用例是本文件里最早起 headless Godot 的。夹具没有导入缓存时,第一个用例要吃首次建缓存的全价——空闲机器上实测 7069ms(缓存建好后同一个用例 380ms),共用 `vitest.config.ts` 默认的 10 秒只剩不到三成余量,机器负载一高用例就被杀(全新克隆的全量里偶发 `Test timed out in 10000ms`,`docs\flaky-watchlist.md` 的 FLAKY-011)。现在 describe 级显式给 60 秒,预算与同文件后面 `validate_save_path` 三条用例的相同;用例自己的执行器预算仍是 30 秒,超了它仍然失败。同文件另外三个没有自己超时的 describe 没动(`mcp_bridge` 参数守卫、夹具入库基线、`CommandHelpers` Array 分量守卫;都不是最早起引擎的,也没见过失败),记为观察名单里的同族暴露面。

- **test(unit): `check-changelog-sync` 的用例有了显式超时预算(2026-12-19, commit 21d8cc53;第四轮全维度审查 M-1)**:这批用例每个都要在临时仓库里串行起一批子进程,共用 `vitest.config.ts` 默认的 10 秒;空闲机器上单条 555–1120 毫秒,全量负载下越线,`Test timed out in 10000ms`(`docs\flaky-watchlist.md` 的 FLAKY-013)。三个 describe 各给 60 秒。Vitest 4.1.12 下 describe 级超时对内部用例生效,这次用一次性探针实测过(两种写法各一条睡 11.5 秒的用例通过,没有 describe 超时的对照组 10 秒超时失败)。同一轮全量里本文件 18 条全过,没有 `timed out`。
- **test(unit): `scene-commit-restore` 收尾时带走自己建出来的空 `tmp/` 目录(2026-12-19, commit 9c3e41fa;第四轮全维度审查 L-3)**:这个文件把还原点根目录指到仓库根的 `tmp/`,`afterEach` 此前只删自己那一级,留下空的 `tmp/`。现在顺带删空的 `tmp/`:只删得了空目录,别的会话或工具放在里面的文件不动。订正审查里的一处归因:全量后 `git status` 里的 `?? tmp/` 不是这个测试造成的——git 不显示空目录,那一行来自别的工具放在 `tmp/` 里的文件;这次改动清掉的是磁盘上的空目录,`git status` 要不要显示 `tmp/` 仍取决于里面有没有别人的文件。

- **fix(core): Bridge 连接按 UTF-8 字符流解码,跨块的多字节字符不再乱码(2026-12-20, commits 0b36d432+b1bcfa84)**:`src/core/bridge-client.ts` 的三处 `net.createConnection` 此前按 `Buffer` 收包,逐块 `data.toString()` 之后按换行分行做 `JSON.parse`。一个多字节字符被 TCP 分到两个包里时,前后两半各解成一个替换符(U+FFFD):bridge 的响应与推送里带中文的内容(节点名 / 错误串 / `game_query` 返回的文本)偶发乱码,出不出错取决于当时数据怎么分包。现在 socket 设 `setEncoding('utf8')`,由 Node 的解码器在内部拼好跨块字符;五个收包处理器(主连接的响应与推送、`sendToBridge` 的临时处理器、两个探测连接)改为直接拼接字符串。回归测试 `test/bridge-utf8-chunked-decode.test.ts`(3 条):真实 TCP 服务端按 challenge-response 应答,把带中文的一行 JSON 在第一个汉字的第 1、2 字节之间拆两段写出(间隔 20ms),分别断言响应的 `result`、推送消息的 `params` 与整行到达。变异检验:去掉主连接的 `setEncoding` 后两条跨块用例变红(`'���雄名称'`),整行那条仍绿。全量测试抓到一处回归:`test/game-bridge.test.ts` 用 `EventEmitter` 冒充 socket、没有 `setEncoding`,改动后这份文件里走连接路径的 45 条用例都落到 `BRIDGE_ERROR`(`sock.setEncoding is not a function`;做定向验证时按文件名挑文件,漏了这份全仓唯一 mock 掉 `net` 的测试)。现在假 socket 统一用带 `StringDecoder` 解码的 `mockSocket()`,调用 `setEncoding` 之后 `data` 事件发的是字符串,与真实 `net.Socket` 一致;既有断言没动。来源:2026-12-19 第四轮全维度审查的遗留项。

- **fix(editor): 编辑器插件退出时不再报「Parameter "data.tree" is null」(2026-12-20, commit 726e1e58)**:`addons/godot_mcp_server/commands/sync_commands.gd` 的 `cleanup()` 无条件调 `get_tree()` 去断开 `node_added` / `node_removed` 信号。插件退出时这个节点已经先出了树(子节点先于父节点),`get_tree()` 返回 null,引擎报一条 `ERROR: Parameter "data.tree" is null.`。现在先判 `is_inside_tree()`:不在树里就没有信号可断。验证:启用插件的夹具项目跑 `godot --headless --import`,修复前(Godot 4.7.2)日志里有 1 条该 ERROR,修复后 4.7.2 / 4.5.1 / 4.8 各跑一次均为 0 条,脚本错误 0 条;MCP `validate_scripts` 对该脚本 `total_errors` 为 0。只改退出时的清理路径,编辑器运行期间的行为不变。来源:同上。

- **fix(scene): `inspect_node` 的 `signal_connections` 补上来源与方法(2026-12-20, commits d176e5e0+95a16075)**:`src/scripts/inspect_node.gd` 的 `_get_signal_connections` 此前按 `source` / `method` 两个键取值,而 Godot 4.x 的 `get_incoming_connections()` 返回的条目只有 `signal` / `callable` / `flags` 三个键:每条恒只有 `signal` 一个键,`from` 与 `method` 从来没有过(2026-12-19 记为既有问题)。现在 `from` 取条目里 `Signal` 值的发送方(节点路径),`method` 取 `callable` 的方法名;`signal` 的形态不变(如 `Button::[signal]pressed`)。它列的是「调用到本节点方法上」的连接:lambda 出来的连接引擎不列入 `get_incoming_connections`,这里看不到;`bind` 出来的连接会列入,`method` 是绑定前的方法名,绑定参数不体现;发送方不是节点(如 `Tween`、带信号的 `RefCounted`)时不写 `from`,类名看 `signal` 字段;目标已释放的连接不写 `method`。这些接口事实在 Godot 4.5.1 / 4.7.2 / 4.8 上用探针核过,三版一致。**订正一处**:提交说明与源码注释起初写的是「lambda / bind 出来的连接都不列入」,依据的第一轮探针里 bind 连接与同方法的普通连接并存,被引擎按「同一 callable 重复连接」拒掉,并没测到 bind;独立审查起不了引擎,只能把这句标成未核实并提出怀疑,单独探针(三版)证实 bind 会列入,注释已改。真引擎测试 `test/integration/inspect-node-signal-connections-integration.test.ts` 两条:场景里两条连到根脚本的 `pressed` 连接(其中一条延迟调用),断言 `from` 与 `method`,修复前红(条目只有 `signal`);Button 挂脚本、在 `_init()` 里连一条 `bind` 连接与一条来自 `RefCounted` 脚本实例的连接,断言前者带 `from` 与 `method`、后者没有 `from`。写第二条时记下一个引擎事实:发送方挂了脚本时 `signal` 字符串是「原生类名(脚本文件名)::[signal]信号名」(如 `Button(btn.gd)::[signal]pressed`),三版一致。该文件两条加「警告当错误」用例集(15 条)在三版引擎上各 17 条全过。来源:同上(2026-12-19 记下的既有问题)。

- **fix(ui): `solve_from_current` 在空根下按视口求解全部一级子(2026-12-20, commit e87b89e3)**:场景根没有自己的布局行时根尺寸解不出来。此前只有「全铺且 offsets 全 0」的一级子节点在传了 `viewport` 时以它作父尺寸(2026-11-18 反馈引入);带锚点或 offset 的一级子(顶栏 preset 10 / 角落按钮全锚带负 offset 等)按 0×0 父尺寸算出退化边距,再被 `planRebase` 以视口求解,写出的锚点是塌掉或为负的,这些节点连同其子树整个进 `skip`:`dry_run=false` 时一个都不写,返回结果里只有跳过原因。现在只要根是视口形态(anchors 与 offsets 都是默认值)且传了 `viewport`,所有一级子节点不论锚点形态都按它求解;根有自己的布局行(内缩锚定 / 全锚带非零 offset)时行为不变。`viewport` 参数的描述同步改写。单元测试 `test/ui-anchor-rebase.test.ts`:空根加 `viewport` 的新用例集,四个节点 `[0,0,800,40]` / `[12,8,200,32]` / `[704,440,800,480]` / `[250,140,550,340]` 位级还原,不传 `viewport` 全部跳过,根的另两种形态仍跳过。既有用例「深层链断零锚孙层不被 viewport 兜底」的夹具根由视口形态改成内缩锚定 `0.1..0.9`:它的本意是「真实父尺寸不等于视口的链不兜底」,夹具根恰好是视口形态才在旧规则下成立,新规则下这条链本就可解,所以另立一条正例钉住。变异检验:还原旧条件后两条正例变红(顶栏 `[0, 0, 0, 40]`,宽度塌成 0),两条守护例仍绿。真引擎闭环 `test/integration/solve-from-current-empty-root-integration.test.ts`:空根页面以全锚摆进全铺宿主,`ui_measure_layout` 量出基线(顶栏 `[0,0,800,40]`),`solve_from_current` 写 4 条且 `skip` 为空,四个节点矩形求解前后逐值相同(Godot 4.7.2 / 4.5.1 / 4.8)。headless 下测量要走带视口覆写的方式(`genUiMeasureScript` 的 `viewport` 选项),否则量出来的根窗口尺寸不可信。来源:同上(2026-11-18 反馈的遗留;两种修法里取完整求解,由维护者选定)。

- **fix(tools): `android` 的失败文案带上 stderr,`logcat` 预检查失败改报 `ADB_FAILED`,整族错误码登记进注册表(2026-12-20, commit 160c331a)**:三处。① `deploy` 的安装失败与 `launch` 的启动失败此前只回 stdout,adb 写在 stderr 的报错(签名不符 / 包名不对等)看不到;现在复用 `adbFailureMessage`。② `logcat` 的预检查(`adb devices -l`)自身没跑成(超时 / 非零退出)此前报 `LOGCAT_FAILED`,与「`logcat` 调用本身失败」混在一起;现在报 `ADB_FAILED`,与 `list_devices` 同码。`LOGCAT_FAILED` 此后表示 `logcat` 调用本身失败,或目标设备都不在 `device` 状态(offline / unauthorized)。③ `android` 一族的 10 个错误码(`ADB_NOT_FOUND` / `NO_DEVICES` / `ADB_FAILED` / `NO_ANDROID_PRESET` / `EXPORT_FAILED` / `INSTALL_FAILED` / `LAUNCH_FAILED` / `VERSION_DETECT_FAILED` / `TEMPLATE_MISSING` / `LOGCAT_FAILED`)登记进 `src/core/error-codes.ts`(全部 `retryable: false`),`docs/error-codes.md` 同步;此前整族未登记,回执不带 `error_category`,首次出现时 server 日志 warn 一行并落兜底 `retryable=false`。测试:`test/android.test.ts` 里预检查超时那条改为断言 `ADB_FAILED`,新增预检查非零退出 / `install` 失败带 stderr / `launch` 失败带 stderr 三条;新增 `test/core/error-codes-android.test.ts`,断言工具内的每个码都在全局注册表里且 `meaning` 非空。来源:2026-12-19 两份审查的遗留项。

- **docs: 三份文档补齐环境变量说明(2026-12-20, commits a5af4ff5+a4bf3377)**:`src` 里读取的 `GODOT_MCP_*` 开关有一大批没进文档。按「`src` 里出现的名字都在文档里列出」对账:README.md 缺 39 个,`docs/使用指南.md` 第 13 节缺 66 个(连内存治理一族都没有),README.en.md 缺 72 个(它此前只有内存治理一张表;第四轮审查报告写的「两份 README 各缺 36 个」与实测不符)。README.md 主表后加「其他 / 高级开关」小表(32 行),`docs/使用指南.md` 第 13 节补 57 行(内存治理一族沿用 README 的措辞),README.en.md 加英文概览表(73 行,一行一条,完整说明指向中文 README)。说明逐条对照源码读取点核实(取值 / 默认值 / 生效前提);按前缀拼接读取的同族变量、内部与测试注入项、无消费者的旧名 `GODOT_MCP_FULL_SYSTEM_SCAN` 在表下另行注明。对账结果三份文档均为 0 遗漏。独立审查抽查了新表 32 行里的 30 行,发现 1 行与源码不符:`GODOT_MCP_WARN_LEGACY` 的判据是非空即开(`src/core/tool-registry.ts`),表里却写「`1` 开、默认 `0`」,照表设 `0` 反而会打开;README.md、README.en.md 与 `docs/使用指南.md` 里的既有行(同样写法)一并订正成「设任意非空值即开(含 `0`,要关就不设),未设为关」。来源:2026-12-19 第四轮全维度审查的遗留项。

- **chore(release): 定版 `0.42.2`(patch)**:`package.json` 0.42.1→0.42.2(手改,不用会动锁文件的 `npm version`),经 `npm run version-sync` 同步 `manifest.json`、`addons/godot_mcp_server/plugin.cfg`、`server.json`、`Dockerfile`、`docs/使用指南.md`、`src/scripts/mcp_bridge.gd`(`BRIDGE_SCRIPT_VERSION`)六处;重跑 `npm run build-matrix` 与 `npm run gen:tool-docs`,`docs/tools` 46 个文档与能力矩阵随版本重生成(`ui` 的 `viewport` 参数描述同步进去);不改 `package-lock.json`。同批订正 `src/tools/rule-templates.ts` 的头注释:规则副本自 2026-12-17 起是 `.claude/rules/godot-mcp-core.md` 加 `docs/rules/` 下 8 份,内容对账的脚本名是 `check-rules-content-sync.mjs`(2026-12-17 审计时记下的待办)。模板内容没变;按门禁惯例,这个文件的改动与版本 bump 放在同一笔提交。README 版本表加行。

## [0.42.1] - 2026-12-19

> 2026-12-19 对已推送的 47 笔提交(`a0801fd9..48cae3e0`)补做全面审查后的修复批次,版本四件套 0.42.0→0.42.1(patch)。不增删工具/action。本批先按 0.41.7 定版,与小件批次([0.42.0],基于同一基线)合并后重定为 0.42.1;工具文档与能力矩阵按合并后的代码重生成。
>
> **行为变化(使用方须知)**:
>
> 1. **路由路径校验放行网络地址**:属性值以 `http://`、`https://`、`ws://`、`wss://` 开头(协议名不分大小写)不再被当成资源路径拒掉——此前把 Label 文本设成 `https://godotengine.org` 会返回 `PATH_NOT_ALLOWED`。`file://`、`user://` 与未登记的协议照旧拒;声明为路径的参数(如 `scene_path`)传网址仍然拒。
> 2. **`scene` 的 `remove_node` 按「解析到的节点是不是场景根」拒绝删根**:此前只按路径字面比较,`UI/..` 这类写法能绕过守卫,落到 GDScript 运行时报错,而且**进程退出码是 0**。现在报 `Cannot remove root node`、退出码 1,场景文件不变。
> 3. **`scene` 的 `save_scene` 显式路径在 Windows 上不区分大小写**:引擎的 `ProjectSettings.localize_path` 按字面比较,盘符或目录大小写不同的项目内绝对路径(如 `d:/…` 对 `D:/…`)此前被误拒为「save path must be inside the project」。现在仅 Windows 回落到按不区分大小写比对项目根前缀并归一成 `res://`;macOS 与 Linux 行为不变(区分大小写的文件系统上,大小写不同的路径是另一个路径)。
> 4. **`runtime` 的 `run_tests` 在输出超过 50 万字符时仍能读到汇总行**:此前超出部分一律丢弃,而 GUT 的汇总在最后,真实执行会被判成 `no_tests`。现在超出的输出进一个定长的尾部缓冲。
> 5. **`script` 的 `project_replace` 回滚失败清单上限由 20 提到 200**:超出部分写明备份的命名规则(`<目标>.rollback-failed.bak`、它的编号变体,或仍叫 `<目标>.bak`);靠文本匹配 `... and N more` 的客户端需要跟着改。
> 6. **`editor-e2e.yml` 工作流改名**为 `Editor E2E (daily + manual)`(实际触发一直是每日),失败时自动建的 issue 标题由 `Weekly` 改为 `Daily`;并新增一步跑 `save_scene` 路径守卫的端到端测试。job 名不变。
> 7. **插件的共享路径守卫认反斜杠形式的 `..`**:`res://..\evil.tscn` 这类 Windows 风格写法此前在 GDScript 侧被放行;现在拒绝,按各命令原有的 `..` 拒绝路径报错(`save_scene` 是 `INVALID_PATH`)。经 MCP 的调用一直有 TS 侧拦着,不受影响;受影响的只有直连插件 WebSocket 的客户端。
>
> 8. **`android` 的错误码更准**:`list_devices` 在 adb 超时或非零退出时报 `ADB_FAILED`(此前报 `NO_DEVICES`);`logcat` 在调用时 adb 已不在报 `ADB_NOT_FOUND`(此前报 `LOGCAT_FAILED`)。按这两个码做分支的客户端需要跟着认 `ADB_FAILED`。
>
> **没改的**:锁文件本批不动,根版本仍是 `0.41.6`(小件批次升级依赖时由 npm 写入,见 [0.42.0]);`docs/reviews/` 两份审查归档里的状态记述是历史快照;`scaffold_gdextension` 的版本枚举仍到 4.7;`run_tests` 的退出码判定保持保守(退出码非 0 或有失败用例即 `failed`)。

- **fix(core): 路径校验放行网络地址与 Godot 绝对节点路径(2026-12-19, commit 2f540e87)**:`src/core/routed-path-params.ts` 的 `resourceValueCandidates` 与保守扫描 `escapingScan` 此前把任何「协议://」开头的字符串当资源路径候选,`judgeCandidate` 对非 `res://` 的一律拒——`set_instance_property` 的 `value`、`add_node` / `edit_node` 的 `properties` 等声明为 resource-values 模式的键都受影响(12-01 的 `efa346e3` 引入)。现在两类字符串不取候选:网络地址(白名单 `http` / `https` / `ws` / `wss`,未登记的协议照旧拒);保守扫描里键名含 `node` 的 Godot 绝对节点路径(`/root/` 加不含 `. : @ / " %` 的段)——它在 Windows 与 POSIX 上都被当成项目外文件路径拒过(审查时写的「Windows 不受影响」经探针实测不成立)。键名不含 `node` 的参数与带点段的字符串(如 `/root/.ssh/id_rsa`)仍按文件路径查。回归测试 8 条(`test/core/routed-path-params.test.ts`),每条带「同位置的违规值仍被拒」的对照;25 条用例的只读探针修复前 10 条不符、修复后全部符合。

- **fix(scene): `remove_node` 的根守卫按解析结果判定(2026-12-19, commit 2f540e87)**:`src/scripts/godot_operations.gd` 的 `remove_node` 在节点解析完成后补一道守卫:解析到的节点就是场景根时拒绝。修复前实测(Godot 4.7.2,Windows):`node_path` 传 `UI/..`、`./UI/..`、`/root/Main/UI/..` 都解析到场景根,`get_parent()` 为 null,在 `parent.remove_child` 处 GDScript 运行时报错后函数中止——进程退出码是 0,只留一段回溯与泄漏警告。回归测试 1 条(`test/scene-gd-operations-e2e.test.ts`);同文件补 1 条 `父名#子名` 回退写法的用例(2026-11-25 反馈引入的兼容分支此前没有测试)。

- **fix(editor): `save_scene` 路径守卫在 Windows 上按不区分大小写比对项目根(2026-12-19, commit 2f540e87)**:审查时列为存疑的条目,用无头探针直接调 `validate_save_path` 实测为真——Godot 4.7.2 / Windows 下,项目根的全大写、全小写、仅盘符大小写不同、反斜杠加小写四种写法都被误拒,原样、反斜杠、`res://` 与空路径放行。`addons/godot_mcp_server/commands/scene_commands.gd` 的 `validate_save_path` 在 `localize_path` 没认出来且平台是 Windows 时,按不区分大小写比对项目根前缀,命中则归一成 `res://`;只在 Windows 放开,macOS 存在区分大小写的卷。独立审查之后加了两处加固:项目根补成恰好一个尾部斜杠(不假定各版本的 `globalize_path` 都带——不带时归一结果会多一个斜杠,前缀比对也会失去路径边界);反斜杠归一成 `/` 之后复查一次 `..`——`CommandHelpers.has_path_traversal` 只认正斜杠形式,`proj\..\x` 这类写法归一之后才显形,不复查会拼出带 `..` 的 `res://` 路径(这是回落分支本来会引入的回归,堵在这里;`has_path_traversal` 本身不认反斜杠是既有缺口,之后另行收紧,见下方 `has_path_traversal` 条目)。回归测试 3 条(`test/gdscript-unit.test.ts`,无头引擎直接调守卫函数):Windows 上三种大小写变体放行并归一成 `res://scenes/new.tscn`;非 Windows 上大小写不同的路径仍然拒(在 Linux CI 上执行);项目外、含 `..`、反斜杠形式的 `..` 三种路径各平台一致拒。写的时候踩到一个引擎事实并记下:4.7.2 上 `OS.has_feature("Windows")` 是 false、`OS.has_feature("windows")` 才是 true(平台标签是小写的),所以判断平台用 `OS.get_name() == "Windows"`。

- **fix(runtime): `run_tests` 输出超限时保留尾部缓冲,并统一 `GODOT_TEST_MODE` 的说明(2026-12-19, commit 2f540e87)**:`runGutProcess` 的输出收集此前到 50 万字符后一律丢弃后续内容,而 GUT 的汇总行(`Tests:` / `Failed:` / `Totals`)在最后——大测试集的输出一截,计数归零,真实执行被判成 `no_tests`。现在超出的部分进一个 3.2 万字符的尾部缓冲,拼接处插一行截断标记。回归测试 1 条(`test/runtime.test.js`),变异检验:丢掉尾部缓冲后该用例报 `expected +0 to be 12`。同批把 `GODOT_TEST_MODE` 的过期说明统一成实际行为(默认注入 `1`,外部显式设 `0` / `false` 关闭,其他值原样透传):`shards` 参数描述、`run_tests 加固` 段的背景注释、规则库 `godot-mcp-engine-quirks.md` 与模板的对应条目(`docs/tools/runtime.md` 随版本重生成),`test/e2e-gut-shard.test.ts` 的头注释与用例标题同步。

- **fix(script): `project_replace` 回滚失败清单上限由 20 提到 200(2026-12-19, commit 2f540e87)**:`src/tools/script/project-replace.ts` 的 `ATOMIC_WRITE_FAILED` 报文此前只列前 20 个没能恢复的文件,而给的建议是「把列出的备份逐个拷回目标」——第 21 个之后没列出,用户无从知道哪些文件已被替换。现在上限是 200,超出部分写明备份的命名规则。测试(`test/script-project-replace-rollback.test.js`):原「22 个只列 20」用例改为「22 个全部列出」与「203 个列 200、余 2 并说明」两条;补「写 `.tmp` 失败」「拷 `.bak` 失败」两条(两种故障下原件逐字节不变,`.tmp` / `.bak` 不留残留,报文写 `No target file was replaced`)。

- **fix(test): `gdscript-check` 夹具去掉误提交的 `MCPBridge` autoload(2026-12-19, commit 2f540e87)**:`test/fixtures/gdscript-check/project.godot` 末尾的 `[autoload]` 段是 2026-10-26 手工审计跑 qa 自动装桥时留下的运行时产物(见 `.gitignore` 该目录 `mcp_bridge.gd` 的注释),它指向的桥脚本本身被忽略、不入库。此前全新克隆与 worktree 里,执行器一跑到这个夹具,`repairOrphanedBridgeAutoload`(`src/gdscript-executor.ts` 调用)就把 autoload 行当孤儿摘掉,改写了入库文件;主检出里留着一份 0.36.2 的旧副本则不摘,但加载的是过期桥脚本——本地与 CI 行为不一致(审查时测试面给的根因「Godot 在 `--import` 时摘的行」经实跑排除)。回归测试 2 条(`test/gdscript-unit.test.ts`):入库基线不含 `MCPBridge` autoload 行;执行器在夹具上跑过之后 `project.godot` 逐字节不变。

- **ci: `save_scene` 路径守卫的端到端测试接进串行池与每日工作流(2026-12-19, commit 2f540e87)**:`test/e2e-testing-save-scene-path-guard.test.ts` 加进 `vitest.config.ts` 的并行池排除清单与 `godot-integration` 串行池收录清单,`editor-e2e.yml` 新增一步点名它(末尾的非空守门自动覆盖新报告)。此前它的文件头写着走该工作流,但没有任何步骤点名它、池清单也没收录:插件侧 `validate_save_path` 的 6 个用例从不运行,本地设 `E2E_EDITOR=1` 时它还留在并行池,与串行池的自 spawn 用例抢同一夹具、9090 端口与 secret(12-01 的 `b6d22cc7` 引入)。同文件把「weekly」措辞改准:触发注释(实际 `cron` 自 2026-08-11 起是每日)、工作流名、失败 issue 的标题与正文。接线后真跑出来的副作用(接续会话实测):editor 打开 `config/features` 写着 `4.6` 的夹具会升级版本号并重写 `test/fixtures/real-project/project.godot`——等于默认值的键被省略,`file_logging/enable_file_logging=false` 这条 base key 随之丢失——而用例原先只断连、杀进程,不还原。现在 `beforeAll` 在起 editor 之前备份该文件,`afterAll` 等 editor 退出后写回(内容没变不写)。不还原时工作区留下改动,紧随其后的全量里 P0-2a 契约测试(`test/p0-logfile-race-contract.test.ts`)读到缺 base key 的夹具即失败,Godot 4.7.2 与 4.8 都复现。同类的自 spawn editor 用例起编辑器的方式相同,本批没有逐个实测,也没有动。

- **test: 补三处测试缺口(2026-12-19, commit 2f540e87)**:`doctor` 的版本边界值(`test/cli/doctor.test.ts`:下界 4.5 放行;4.4、5.x 与解析不出版本号的串判不支持并 exit 1);端口归属核验的默认命令通道(`src/core/port-listener-owner.ts` 的 `execCommand` 导出供测试,`test/core/port-listener-owner.test.ts` 用 Node 自身当无害命令覆盖成功、非零退出、可执行文件不存在、超时四种结局,不起 PowerShell);`#` 回退分支与 `project_replace` 的两条故障注入见上面各条。

- **docs: 过期表述整理(2026-12-19, commit 8a967e65)**:`README.en.md` 的 Node.js 要求由 `>= 18` 改为 `>= 20`(与 `package.json` 的 engines 一致);三份使用指南抬头的「4.6+ 已测试」改为「兼容矩阵 4.5–4.8」;规则库 `godot-mcp-editor.md` 与模板里对 `websocket_server.gd` 端口常量的引用由过期的 `:3` `BASE_PORT` 改为 `_base_port := 9090` 且不再带行号;`ci.yml` 的矩阵注释补上 4.8。

- **fix(editor): `has_path_traversal` 认反斜杠形式的 `..`(2026-12-19,独立审查发现的既有缺口)**:`addons/godot_mcp_server/commands/command_helpers.gd` 的共享段级 `..` 检查此前只认正斜杠,`res://..\evil.tscn` 这类 Windows 风格写法在 GDScript 侧被放行——以 `res://` 开头的路径在 `validate_save_path` 开头就直接放行,不经过上面 save_scene 条目里的归一后复查。调用它的都是资源路径:打开场景与实例化场景、`save_scene`、`ui` 的资源路径校验、`asset` 的保存与材质创建、属性值里的资源路径。经 MCP 的调用一直有 TS 侧 `resolveWithinRoot` 拦着(它先归一反斜杠再逐段查 `..`),受影响的只有直连插件 WebSocket 的客户端。现在先把反斜杠归一成 `/` 再判,与 TS 侧和 headless 侧 `_sanitize_res_path` 的做法对齐;正斜杠形态的判定不变,不含 `..` 段的反斜杠路径与连续点号不误伤。`validate_save_path` 归一后的复查保留,改成第二道防线。回归测试(`test/gdscript-unit.test.ts`):纯函数 6 项(反斜杠的中段、前缀、后缀、混合分隔符判真,反斜杠无 `..` 与连续点号判假),外加 `validate_save_path` 对 `res://..\evil.tscn` 判拒;修复前实测为红(Godot 4.7.2:前者判 false,后者放行并原样返回该路径)。版本仍是 0.42.1(未发布,并入同一批)。

- **fix(tools): `android` 的 `list_devices` 在 adb 没跑成时不再报 `NO_DEVICES`,`logcat` 在 adb 没了时不再报 `LOGCAT_FAILED`(2026-12-19,第四轮全维度审查 L-1)**:`list_devices` 此前只认「adb 不存在」,adb 超时或非零退出时直接去解析 stdout——这时 stdout 多半是空的,结果是 0 台设备,报成 `No Android devices attached`,调用方会去查设备连线,而问题在 adb(daemon 起不来等)。现在这两种情况报 `ADB_FAILED`,文案复用 `adbFailureMessage`(超时点明「timed out after 20s」,adb 写在 stderr 的报错带进来),并建议先在终端跑一次 `adb devices`。另一处是 `logcat`:它先查设备列表再调 `logcat`,两次调用之间 adb 被卸载或路径失效时,第二次的结果带着「找不到 adb」的标记却被当成普通失败,报 `LOGCAT_FAILED`(`adb logcat exit -1`);现在报 `ADB_NOT_FOUND`。`ADB_FAILED` 与本工具其余错误码一样没有登记进 `src/core/error-codes.ts` 的注册表(`retryable` 保守补 false,首次出现时 server 日志 warn 一行),这是既有状态,这次没动。测试(`test/android.test.ts`):`list_devices` 超时与非零退出各一条、`logcat` 调用时 adb 不在一条,修复前三条全红(`expected 'NO_DEVICES' to be 'ADB_FAILED'`、`expected 'LOGCAT_FAILED' to be 'ADB_NOT_FOUND'`),修复后 29 条全过。`deploy` / `launch` 分支的失败文案没带 stderr,是同日另一份审查里记下的既有问题(见 `docs/reviews/2026-12-19-post-merge-followups.md`),这次没动。版本仍是 0.42.1(未发布,并入同一批)。

- **fix(core): 明文降级前的归属核验超时可配,真实 `EditorConnection` 的两组用例不再依赖本机探测(2026-12-19,第四轮全维度审查 M-1)**:旧版 editor 插件 / bridge 走明文降级之前,要先确认端口上的监听进程属于当前系统用户(`src/core/port-listener-owner.ts`,2026-12-07 引入;Windows 上起 PowerShell,两次 `netstat` 加一次 CIM 查询,空闲机器上一次 2~3 秒),单次上限 8 秒,超时按「核验不了」处理,拒绝认证并返回 `PEER_UNVERIFIED`。现在这个上限可以用 `GODOT_MCP_PEER_OWNER_PROBE_TIMEOUT_MS` 覆盖(正整数毫秒;未设或非法回落 8000,超过 60000 按 60000 取(归属核验发生在建连与认证超时都不管的时段,留封顶防误设)),**默认值不变**,给机器长期高负载、又要连旧版插件 / bridge 的使用方留一个出口;README 的环境变量表加了一行。同根因的一处测试问题一并修掉:`test/editor-tool-executor.test.js` 与 `test/editor-fallback-integration.test.js` 用真实的 `EditorConnection`,假插件对 `auth_begin` 回的是不带 challenge 的 result,每个连接都要真查一次归属,全量负载下查询拿不到结论就失败——前者报 `PEER_UNVERIFIED`,后者表现成 `expected 'headless' to be 'editor'`。两个文件现在把归属查询替身为「当前用户」(与 `test/editor-connection.test.js` 同款),握手、降级、重连与降级接线仍走真实代码;同一条件下复跑 34 条全过。这也订正了 `docs\flaky-watchlist.md` 里的 FLAKY-008:它记的「握手 10 秒超时」不成立,12-17 起 4 次运行里的 5 条失败与这次是同一根因,现并入新条目 FLAKY-012。产品路径上探测在重负载机器上仍可能超时并拒绝降级,这是有意的 fail-closed。回归测试在 `test/core/port-listener-owner.test.ts`(断言传给命令通道的超时);真实环境冒烟(需 `GODOT_MCP_E2E_PEER_OWNER=1`)修复后 21 条全过。版本仍是 0.42.1(未发布,并入同一批)。修复后默认并行的全量(Godot 4.7.2,起跑时 CPU 0%)8600 passed / 104 skipped / 0 failed,223.68 秒;全量进行中另起进程采样同一查询,7 个样本 2.2–7.7 秒,最慢一次 7.73 秒。

- **chore(release): 规则双副本同步并定版 `0.42.1`(patch)**:`package.json` 0.42.0→0.42.1(手改,不用会动锁文件的 `npm version`),经 `npm run version-sync` 同步 `manifest.json`、`addons/godot_mcp_server/plugin.cfg`、`server.json`、`Dockerfile`、`docs/使用指南.md`、`src/scripts/mcp_bridge.gd`(`BRIDGE_SCRIPT_VERSION`)六处;重跑 `npm run build-matrix` 与 `npm run gen:tool-docs`,`docs/tools` 46 个文档随版本重生成;不改 `package-lock.json`。本条先按 0.41.7 写成,与小件批次合并后重定 0.42.1:版本件经 `version-sync` 再同步一次,工具文档与能力矩阵按合并后的代码重跑 `build-matrix` 与 `gen:tool-docs`。


## [0.42.0] - 2026-12-19

> 2026-12-19 小件批次合版:五仓库借鉴点第一批(自定义组清单恒带引导工具、`analyze_error` 附源码片段、多实例路由报错带下一步)、B8 的 `next_call` 机制、`godot_get_context` 带 `anthropic/alwaysLoad`、MCP SDK 2.6.0 与 Tasks / Events 扩展评估、威胁模型订正、规则库补两条。不增删工具/action(仍是 46 工具 / 279 action)。独立审查一轮(审查子代理跑在 Flash 档、实现者逐条复核,报告在 `docs/reviews/2026-12-19-small-borrowings-batch.md`),合并前另跑过一轮内置代码审查(high),5 条发现全部核实并处置(同一份报告的「第二轮」)。
>
> **行为变化(使用方须知)**:
>
> 1. **自定义组清单恒带 4 个引导工具**:设了自定义 `GODOT_MCP_PROFILE` 清单(如 `navigation,tilemap`,不含 `core` 组)的使用方,`tools/list` 会多出 `help`、`godot_get_context`、`manage_tools`、`confirm_and_execute`——此前这类清单会把它们一起裁掉,导致别的组再也启用不了。7 个预设档位的结果不变。
> 2. **多实例动态路由**:没选实例时的报错从一句话变成带实例清单与 `next_call` 的结构化报文(`INSTANCE_NOT_SELECTED`,可重试);实例切换进行中(选实例时在等在途请求跑完,至多一个转发超时加 1 秒,默认 31 秒)的动态路由调用会收到可重试的 `BUSY`「切换进行中」报文——此前切换保护在生产上是空的;选实例等在途请求而到点没跑完时,错误码由 `SELECT_FAILED` 改为 `BUSY`(可重试)。`GODOT_MCP_MULTI_INSTANCE` 默认关闭,不开多实例的使用方不受影响。
> 3. **`godot_get_context` 带 `anthropic/alwaysLoad`**:支持该键的客户端会让它不经工具检索直接可调,会话开始多占约 3.6KB;协商到的协议版本低于 2025-06-18 或未知时自动剥掉,其余客户端拿到的清单不变。在真实交互会话里的效果待确认。
> 4. **错误结果可能多出 `next_call` 字段**(`{ tool, arguments, reason }`),只加不改;`error`、`error_code`、`suggestion` 等既有字段不变。
> 5. **`analyze_error` 可选传 `project_path`**,传了会附出错行的源码片段;同时修了位置行解析——此前在真实引擎输出上文件名取错、行号为空,现在能拿到正确的 `file`、`line` 与 `function`。
> 6. **依赖**:`@modelcontextprotocol/core` 与 `@modelcontextprotocol/server` 2.3.1 → 2.6.0(范围 `^2.6.0`)。SDK 2.6.0 把低层 `Server` 类标为弃用,本仓库仍在用,迁移另评估。
> 7. **规则库 `godot-mcp-workflow-verify.md`「常见偏离」新增两条**:已装过旧规则文件的项目要重新运行 `setup_project_rules`(传 `rules_mode=update`)才会拿到新条目。

- **docs(threat-model): 威胁模型订正 2.2 / 2.4 / 2.5 节行号并新增「已修复的问题」年表(2026-12-19, commits 9c8713c2、36015fe1)**:沙箱规则表与扫描函数、确认令牌模块、输出标记的现行位置逐处核实后回填;标记长度由 16 位改成 32 位的事实(2026-09-19 批 1 已修)写进机制说明;补记两个 spawn 脚本用固定标记的实测结论(Godot 4.6.3 / 4.7.2 / 4.8 一致:只读工具 `inspect_node` 的返回值可被项目代码替换,未修);新增第 5 节「已修复的问题」,只收变更记录与 `git log` 对得上的 7 笔,原第 5 / 6 节顺延为第 6 / 7 节。来源:2026-12-18《五仓库借鉴点定向深挖》。
- **docs(rules): 规则库「workflow-verify」常见偏离补两条(2026-12-19)**:`docs/rules/godot-mcp-workflow-verify.md` 与 `src/tools/rule-templates.ts` 模板同步(双副本,`STRICT=1 npm run check:rules-sync` 通过):①汇报验证结果时把每一种可能的失败各写一行,不合并成「已验证」;②返回值写读回到的值,不写请求的值。已装过旧规则文件的项目要重新运行 `setup_project_rules`(传 `rules_mode=update`)才会拿到新条目。来源:2026-12-18《五仓库借鉴点定向深挖》第 19 条。
- **feat(core): 自定义组清单恒带 4 个引导工具(2026-12-19, commit 37b8dcda)**:`GODOT_MCP_PROFILE=navigation,tilemap` 这类自定义组清单只是组名展开,不带 `core` 时 `help`、`godot_get_context`、`manage_tools`、`confirm_and_execute` 会一起从 tools/list 消失——其他组再也启用不了,带确认令牌的操作也执行不了。现在自定义清单恒带这 4 个引导工具(只补这 4 个,不扩大调用者刻意收窄的写工具面);全是未知组名时照旧返回空集,由 `ToolDispatcher` 告警并回退 `minimal`(这部分没动);7 个预设的结果不变。来源:2026-12-18《五仓库借鉴点定向深挖》第 15 条。
- **feat(validation): `analyze_error` 可传 `project_path` 附出错行源码片段(2026-12-19, commit a491c4d6)**:粘贴 Godot 报错来问时,此前不带项目上下文,分析结果里没有出错行的源码;现在 `project_path` 可选,传了就把出错行附近的片段(出错行标 `>`)附到 `ParsedError.snippet`。不传或传空白串时行为不变。来源:2026-12-18《五仓库借鉴点定向深挖》第 16 条的小改。
- **feat(core): 错误结果可带结构化下一步 `next_call`(2026-12-19, commit 950fa6d6)**:`opsError` / `opsErrorResult` 新增可选项 `nextCall`,传了就在结果里输出 `next_call: { tool, arguments, reason }`——一条可以原样发出的调用,与给人读的文本 `suggestion` 并存。约定(写进 `docs/error-codes.md`):只推荐只读或自诊断工具;只在下一步没有歧义时给;`tool` 被当前 profile 滤掉时改推荐能把它启用的调用。本条只加机制,不改任何现有报错;第一个使用点是下一条多实例报错,其余 113 处文本建议不变。来源:2026-12-18《拉取结果与主线源码级深读》B8。
- **fix(core): 多实例动态路由报错带实例清单与下一步,`route()` 接入生产路径(2026-12-19, commit 4264bdf8)**:开着 `GODOT_MCP_MULTI_INSTANCE=true` 而没选实例时,动态路由调用此前只返回一句 `No instance selected for dynamic routing.`。现在区分「从没选过」与「所选实例已从清单消失」,报文(`INSTANCE_NOT_SELECTED`,可重试)带 `instances` 清单(项目名、路径、端口)与 `next_call`:候选唯一时是 `godot_select_instance` 调用(原实例消失后同项目的新实例、调用参数 `project_path` 唯一命中的实例、从没选过且只有一个实例);多候选时不替调用者选,`suggestion` 逐个列出;`godot_select_instance` 不在当前工具清单里时(默认档位就是如此)改为先启用 `multi_instance` 组的 `manage_tools` 调用。同时 sender 改经 `InstanceRouter.route()` 发送——此前它绕过 `route()`,类里维护的「切换时等在途请求跑完」在生产里是空的;**行为变化**:实例切换进行中(至多 10 秒)的动态路由调用会收到「切换进行中,稍后重试」。失败语义不变(HTTP 非 2xx 返回带状态码的结果,网络异常照旧抛给上层分类)。删掉只有测试在调的 `autoSelect()` 与 `resolvePort()`。来源:2026-12-18《五仓库借鉴点定向深挖》第 10 条。
- **feat(core): `godot_get_context` 带 `anthropic/alwaysLoad`,体积门禁统计「会话开始占用」(2026-12-19, commit 5e8f0bf7)**:Claude Code 把 MCP 工具的 schema 放在工具检索后面,不先检索就调不到——实测 `godot_get_context` 和另外 25 个工具一起被延迟加载。现在它的工具定义带 `_meta["anthropic/alwaysLoad"]: true`,支持该键的客户端会让它不经检索直接可调。只加 Anthropic 这一个键(context7 的注释记过反例:别的客户端在提示预算很紧时会把带 `alwaysLoad` 的工具挤到调不到);协商到的协议版本低于 2025-06-18 或无从得知时自动剥掉,旧客户端拿到的清单不变。`check:budget` 新增「会话开始占用」一项(带 `alwaysLoad` 的工具定义 + 其余工具的名字),逐档位打印,首录实测 3621B,warn 5120B / error 10240B。待实测 C(2026-12-19)的结论:线上一侧已证——两份真实构建走 stdio 握手,协商到 2025-06-18 或 2025-11-25 时 `godot_get_context._meta` 带 `anthropic/alwaysLoad`(定义 2921B,比不带时多 38 字节),协商到 2024-11-05 时不带,两份构建都是 27 个工具、没有别的工具带 `_meta`;客户端一侧未证——嵌套的 `claude -p` 会话不延迟加载 MCP 工具(官方文档写明工具检索只在 Claude Opus 4 / Sonnet 4 / Haiku 4.5 及以后的模型上启用,其他模型全部预先加载),嵌套会话的模型调用又因凭据不可用而失败,分辨不出差别。合并后要在真正的交互会话里开新会话确认 `godot_get_context` 不经检索即可调用。来源:2026-12-18《五仓库借鉴点定向深挖》第 1 条、2026-12-17《竞品与头部项目更新综述》6.3 的 C。
- **fix(core): 全量测试抓到的两处回归(2026-12-19, commit 37b8dcda)**:① `resolveProfile` 对全是未知组名的清单曾改成直接回退 `minimal`,改掉了它「返回空集、由 `ToolDispatcher` 兜底」的既有契约(`test/tool-groups.test.js` 钉着),现恢复为返回空集;本节 `feat(core): 自定义组清单恒带 4 个引导工具` 一条里对应的表述已更正。② 转发超时的源码契约测试写死了「两处 fetch」,动态路由改经 `router.route()` 后两处合为一处,测试计数随之改为 1,并加一条断言:`GodotServer.ts` 里每个 `fetch(` 都配 `AbortSignal.timeout(forwardTimeoutMs)`。修复后 Godot 4.7.2 全量 8451 通过 / 103 跳过 / 0 失败。
- **build(deps): MCP 官方 SDK 2.3.1 → 2.6.0(2026-12-19, commit 08249518)**:`@modelcontextprotocol/core` 与 `@modelcontextprotocol/server` 同步升级(范围改为 `^2.6.0`),线上行为不变——构建、lint、协议版本快照检查(SDK 5 个 / 快照 5 个)、涉及 server 和 tasks 通道的 60 条定向测试,以及 Godot 4.7.2 全量(8451 通过 / 103 跳过 / 0 失败)都过。新版带 Tasks 与 Events 两个扩展的运行时(类型上都标着实验性、小版本内可能变),并把低层 `Server` 类标为弃用(建议改用 `McpServer`):本仓库的 `tasks/*` 通道(2025-11-25 词汇)暂不切换,迁移代价没评估;线上词汇差异、没实测的事项与再评估的触发条件记在 `docs/protocol-debt-2026-07-28.md` 第 4 节。来源:2026-12-18《拉取结果与主线源码级深读》B6。
- **fix(validation): 错误位置行按真实引擎的写法解析,源码片段附得上(2026-12-19, commit 1f2664fb)**:待实测 E 用 Godot 4.7.2 的 15 条真实报错喂 `analyze_error` 时发现,本节 `feat(validation): analyze_error 可传 project_path` 一条在真实输出上一条片段都附不上。引擎的位置行是 `at: GDScript::reload (res://x.gd:行)`、`at: _init (res://x.gd:行)` 这种「函数 + (路径:行号)」的写法,解析器只认不带函数名前缀的两种,整段被当成文件名、行号为空(当时的测试用的是手写的位置行)。现在补上识别,函数上下文记进 `function`;引擎自身错误的位置(如 `at: get_node (scene/main/node.cpp:1975)`)同样解析成文件与行号,不附片段。重跑同一批样本,脚本侧的 17 条错误全部带上了文件、行号与片段。同一批实测看到的建议质量问题本条不动,列为后续改进:未定义标识符、参数太少、类型不符都归成「检查冒号、缩进、拼写」;`null instance`、`previously freed` 没判成 `null_reference`;越界、除零、已释放对象只有一句通用建议;编译错误后面那条 `Failed to load script` 被当成第二条错误计数。来源:2026-12-18《五仓库借鉴点定向深挖》待实测 E。
- **fix(core): 独立审查处置(2026-12-19, commit 38fe2c0d)**:① 多实例没选上实例时的报文里,「原实例消失后同项目的新实例」此前取清单里第一个,同项目起了多个实例时会替调用方选错;改为唯一才当候选,多候选时在 `suggestion` 里逐个列出(与按 `project_path` 找候选的规则同口径)。② `anthropic/` 注解的版本门只认 `YYYY-MM-DD` 形状的版本号,别的写法按未知处理、照旧剥掉(请求信封里的版本值由客户端自报)。③ 体积门禁的「会话开始占用」逐档位只统计该档位 `tools/list` 里的工具,此前把不在该档位里的工具名也算了进去,窄档位的数字虚高(阈值不变;各档位数字都变小,最大的 full 档由 3621B 变为 3574B)。④ `docs/THREAT_MODEL.md` 2.4 节补订正 `confirm_and_execute` 分支的行号(上一笔只改了 `guard.ts` 侧);`docs/protocol-debt-2026-07-28.md` 第 4 节补记 SDK 2.6.0 对 `getClientCapabilities` / `getClientVersion` 的方法级弃用(本仓库 3 处在用)。审查报告见 `docs/reviews/2026-12-19-small-borrowings-batch.md`。
- **fix(core): 内置代码审查处置(2026-12-19, commit 1c7d61e0)**:合并前跑了内置 `/code-review`(high),5 条发现逐条核实属实。① 没选上实例、候选又不唯一时(清单里有多个实例、没有唯一命中的项目),报文此前只给一句「按项目选一个」的文本建议,让调用方去调 `godot_select_instance`;默认档位下这个工具不在工具清单里,调用方发不出去。现在这种情况与候选唯一时一样看待工具可不可见:不可见就给 `next_call`,先启用 `multi_instance` 组。② 选实例时等在途请求跑完的上限此前写死 10 秒,而一次动态路由的转发最长可以跑 30 秒(转发超时);本节前文把动态路由接进 `route()` 之后,在途请求跑满 10 秒以上,选实例就超时。现在上限可配,生产上传「转发超时 + 1 秒」;并发的两次选实例各等各的(此前后一次覆盖前一次的等待,前一次只能等到自己的超时)。③ 在途请求到点没排空时报 `BUSY`(可重试,稍后重发即可);`SELECT_FAILED` 与一直在用但没登记的 `INSTANCE_NOT_FOUND` 补登记进错误码表与 `docs/error-codes.md`。**行为变化**:排空超时的错误码由 `SELECT_FAILED` 变为 `BUSY`,`retryable` 由 false 变为 true。④ 实例切换进行中的动态路由调用,此前返回不带错误码的纯文本,现在按契约返回带 `retryable` 的 `BUSY` 报文。⑤ 错误位置行里的函数名允许带空格(lambda 帧的函数名是 `<anonymous lambda>`),此前这种帧解析不出文件和行号;转发超时的源码契约测试改为先剥掉注释再数 `fetch(`。审查发现与处置见 `docs/reviews/2026-12-19-small-borrowings-batch.md`「第二轮」。
- **chore(release): 小件批次定版 `0.42.0`(minor)**:`package.json` 0.41.6→0.42.0(手改,不用会动锁文件的 `npm version`),经 `npm run version-sync` 同步其余版本件;`docs/capability-matrix.*` 与 `docs/tools/**` 经 `npm run build-matrix && npm run gen:tool-docs` 重生成,由规则模板派生的 verify-loop 技能文件经 `npm run build:skills` 重生成;README 版本表加行。按次版本号定:本版有 5 项新增功能(自定义组清单恒带引导工具、`analyze_error` 附源码片段、`next_call`、`anthropic/alwaysLoad`,以及多实例报文的实例清单)。

## [0.41.6] - 2026-12-18

> 2026-12-18 把 Godot 4.8 列为正式支持范围(维护者决定),版本四件套 0.41.5→0.41.6(patch)。不增删工具/action。
>
> 同日较早的 `e6243394`(fix(deps):升级 ws 并清除 npm audit 的其余依赖通告)**不属于本版**,它已随 [0.41.5] 登记在 [0.41.5] 段。`check:changelog-sync` 的窗口按最近版本段的日期取整天、只查 [Unreleased] 与最近版本段,同日的第二个版本会把前一个版本段里的登记当成漏登,所以这里留一个哈希指针。
>
> **行为变化(使用方须知)**:
>
> 1. **支持范围声明由 4.5–4.7 改为 4.5–4.8**:README 双语对比表、`AGENTS.md` 的技术栈行、`server.json` 与 `Dockerfile` 的简介同步改;规则库 `godot-mcp-engine-quirks.md`「版本兼容与 parse-safe」段的支持矩阵改为 4.5–4.8,「跨版本验证跑双端」的上限由 4.7.x 改为 4.8.x(下限 4.5 不变:新增 API 仍先确认 4.5 已存在)。已装过旧规则文件的项目要重新运行 `setup_project_rules`(传 `rules_mode=update`)才会拿到。
>
> 2. **`doctor` 对 Godot 4.8 不再报「未验证兼容」**:`godot-mcp-enhanced doctor` 的版本判定上限由 4.7 提到 4.8,4.5–4.8 输出 `✓ … (supported 4.5–4.8)`;高于 4.8 的版本仍是警告(回退建议改为 4.8.x),低于 4.5 或主版本不是 4 仍判不支持。靠文本匹配 `> 4.7` 的脚本需要跟着改。

- **docs(reviews): 归档第二轮独立审查并对齐支持范围的声明残留(2026-12-18)**:[`docs/reviews/2026-12-18-rollback-report-and-godot-4-8-r2.md`](docs/reviews/2026-12-18-rollback-report-and-godot-4-8-r2.md) 覆盖全分支 7 笔,判定 IMPORTANT ISSUES(无阻塞项):IMP-1 是下面这条 `doctor` 修复;NIT-1 指出支持范围声明还有残留——已对齐 README 双语的系统要求、`docs/migration-from-coding-solo.md`、`docs/guides/ccgs-integration.md`、`docs/distribution/README.md` 的两段草稿文案,以及 `.claude/agents/editor-plugin-reviewer.md` 的审查范围(扩到 4.8);有意不动的各项(已发出的 PR 原文、三个游戏模板的设计文档、`scaffold_gdextension` 的版本枚举等)与理由见该文档末尾的处置记录。另把「Windows 上建符号链接偶发 `EPERM`」记入 `docs/flaky-watchlist.md`(FLAKY-009)。处置的提交另经第三轮独立审查([`docs/reviews/2026-12-18-rollback-report-and-godot-4-8-r3.md`](docs/reviews/2026-12-18-rollback-report-and-godot-4-8-r3.md)),判定 SHIPPED WITH NITS;唯一一条发现(全量用例数多记 1)经复核不成立。

- **fix(cli): `doctor` 的 Godot 版本兼容判定同步到 4.5–4.8(2026-12-18, commit f91fe1ef)**:把支持范围声明改成 4.5–4.8 时漏了这条用户直接可见的判定——4.8 用户运行 `godot-mcp-enhanced doctor` 会看到「⚠ Godot version … > 4.7 — 未验证兼容,遇异常可回退 4.7.x」,与 README 和规则库的声明矛盾(第二轮独立审查 IMP-1,见 [`docs/reviews/2026-12-18-rollback-report-and-godot-4-8-r2.md`](docs/reviews/2026-12-18-rollback-report-and-godot-4-8-r2.md))。`src/cli/doctor.ts` 的判定上限由 4.7 提到 4.8,三句文案与注释同步;`test/cli/doctor.test.ts` 里三条范围断言跟着改(「未验证」用例改用 `4.9.1.stable`),新增一条「4.8 判 ✓ 且不带未验证警告」的用例(版本串取自 4.8-stable 的 `--version` 实际输出)。先红后绿:只改测试时 47 条里 4 条失败,改代码后 47 条全过。修后用真的 4.8-stable 与 4.7.2 可执行文件各跑一次 `doctor`,都输出 `✓ Godot version … (supported 4.5–4.8)`。

- **docs(release): Godot 4.8 列为正式支持范围并定版 `0.41.6`(patch, 2026-12-18)**:CI 的 `godot-matrix` 已在 [0.41.5] 加入 4.8-stable(headless 与游戏桥两层)。本版补上编辑器层的本机实测:按 `.github/workflows/editor-e2e.yml` 的方式,把 5 个编辑器端到端测试文件逐个放进独立进程跑(真 GUI 编辑器 + 插件),4.8-stable 与 4.7.2 都是 17 条全过、0 跳过(崩溃重连与并发 2 条、撤销 1 条、资源工具 7 条、断点调试 4 条、能力发现 3 条)。**没改的**:`editor-e2e.yml` 每日工作流仍只跑 4.7.2;`docs` 工具用的离线 API 快照仍是 4.7(4.8 的差异靠 `engine` 工具查运行中引擎);GitHub 仓库简介在仓库之外,没有动。版本四件套经 `npm run version-sync`、`npm run build-matrix`、`npm run gen:tool-docs` 完成(`docs/tools` 46 个文档随版本重生成),不改 `package-lock.json`。

## [0.41.5] - 2026-12-18

> 2026-12-18 借鉴点第一批(规则库补 Godot 4.8 / CI 矩阵加 4.8-stable / `project_replace` 回滚失败保留原件)与两项先行修复(2026-12-18 依赖安全更新、2026-12-17 MCP 服务端指令订正)合版,版本四件套 0.41.4→0.41.5(patch)。不增删工具/action;规则双副本同步补 4.8 条目。
>
> **行为变化(使用方须知)**:
>
> 1. **`script` 的 `project_replace` 回滚失败时不再丢原件,报文措辞变化**:批量替换中途失败、回滚又失败的文件,备份改名为 `<目标>.rollback-failed.bak` 保留(同名已存在时编号递增,连改名也失败则原地保留并跳过清理);`ATOMIC_WRITE_FAILED` 的报文由「Rollback attempted for N files.」改为「Rolled back K file(s); M file(s) could NOT be restored」,列出「目标 -> 备份」路径并附 `suggestion`。靠文本匹配旧报文的客户端或脚本需要跟着改。输出里的相对路径改用 `path.relative` 计算,`project_path` 带尾部分隔符时不再少一个字符。
> 2. **规则库 `godot-mcp-engine-quirks.md`「版本兼容与 parse-safe」段新增两条 Godot 4.8 条目**:已装过旧规则文件的项目要重新运行 `setup_project_rules`(传 `rules_mode=update`)才会拿到新条目。
> 3. **CI 的 `godot-matrix` job 由两行变三行**(4.6.3 + 4.7.2 + 4.8):面向贡献者;GitHub 分支保护若把前两行设为必需检查,需手动把 `Godot 4.8` 加进去。

- **docs(rules): 规则库「版本兼容与 parse-safe」段补 Godot 4.8 变化与新建项目默认值(2026-12-18)**:`docs/rules/godot-mcp-engine-quirks.md` 与 `src/tools/rule-templates.ts` 模板同步(双副本,`STRICT=1 npm run check:rules-sync` 对账一致),frontmatter description 补「4.8 升级迁移 全屏快捷键 新建项目默认值」关键词。新增两条:①「★ Godot 4.8 变化」——内置全屏切换快捷键 Alt+Enter 与 action `ui_toggle_fullscreen`(GH-39708)、`Image.compress` / `compress_from_channels` 的参数 `astc_format` 改名 `profile`(GH-115003)、脚本不能再继承自己的内部类(GH-121171)、`Node3D._enter_world` / `_exit_world` 回调移除(GH-111504)、`ClassDB.can_instantiate` 不再认脚本全局类名(GH-123379)、编辑器主屏改成 dock 与 `EditorInterface.get_editor_main_screen` 弃用(GH-113051)、`GDScriptTextDocument` 三个桩方法移除(GH-114533)、`res://android/build` 目录结构变化(GH-123574)、C# 最低 .NET 10(GH-123738);②「4.8 编辑器新建项目的三个默认值」——焦点策略 Balloon(GH-120631)、窗口失焦时忽略手柄输入(GH-120399)、多重反弹环境光遮蔽默认开启(GH-115426)。出处是官方迁移指南《Upgrading from Godot 4.7 to 4.8》(godot-docs `a272665d4`,2026-12-10);条目里标「实测」的部分另在 4.7.2 与 4.8-stable 上用 headless 探针对照核实,两条实测结论写进了条目:`project.godot` 里没写那三个键的项目在 4.8 上读到的仍是旧值(带不带 `config/features` 的 4.8 标记都一样,本项目 `init` 与模板建出的项目属于这一类);本项目两处 `ClassDB.can_instantiate` 调用(`engine.class_info`、headless 实例化)都在 `ClassDB.class_exists` 之后,不受 GH-123379 影响。支持矩阵声明(4.5–4.7)未改,4.8 是否列为正式支持范围另行决定。
- **fix(script): `project_replace` 回滚失败时保留原件备份并在报文里点名(2026-12-18, commit cb529f0c)**:批量替换中途失败后的回滚(`.bak` → 目标)此前是 best effort——`renameSync` 抛错被吞,随后清理阶段把这个 `.bak` 也删掉:目标文件留着替换后的内容,原件无处可寻,报文只写「Rollback attempted for N files.」。现在回滚失败的文件单独记账:备份改名为 `<目标>.rollback-failed.bak` 保留(同名已存在时编号递增为 `.rollback-failed.1.bak` 等,不覆盖更早的那份),连改名也失败时原地保留并跳过清理;报文改为「Rolled back K file(s); M file(s) could NOT be restored」并列出每个文件的「目标 -> 备份」相对路径(最多 20 条,其余计数),附 `suggestion`(先把备份拷回目标,再对该文件做别的)。保留的备份不在工具自己清理的 `.bak`/`.tmp` 命名空间里,之后改写同一文件不会被删;原地保留的 `.bak` 仍会被下一次改写同文件的残留清理删掉,`suggestion` 里已写明。回滚全部成功时报文写明「all originals restored」。新增回归测试 3 条(`test/script-project-replace-rollback.test.js`:备份改名保留 / 备份原地保留 / 编号不覆盖)。**审查后追加(2026-12-18, commit 06b34c3f)**:独立审查([`docs/reviews/2026-12-18-rollback-report-and-godot-4-8.md`](docs/reviews/2026-12-18-rollback-report-and-godot-4-8.md))判定 SHIPPED WITH NITS,没有阻塞项与重要项,4 条小建议的处置如下。NIT-1 已修:`relOf` 原先按 `project_path` 的长度截取相对路径,`project_path` 带尾部分隔符时会少一个字符(成功报文的改动清单同样受影响,是既有缺陷),而回滚失败的恢复报文靠它给出备份位置,故改用 `path.relative`,「跳过的目录」一处同步。NIT-3 已补:回滚全部成功的报文、`project_path` 带尾部分隔符、超过 20 条时的溢出计数三条用例,首条用例补「一个目标都没换入」的断言,回归测试共 6 条。NIT-2 不改:残留清理先于写入门禁是既有顺序,原地保留的 `.bak` 会被下一次对同一文件的替换删掉,这一点已在 `suggestion` 与本条里写明。NIT-4 说的是不入库的临时探针脚本,不涉及本仓库。
- **ci: `godot-matrix` 矩阵加入 Godot 4.8-stable(2026-12-18, commit a12c9182)**:`.github/workflows/ci.yml` 的 `godot-matrix` job 由 4.6.3 + 4.7.2 两行扩为三行,新增 `4.8`(Linux x86_64 官方发布包 `Godot_v4.8-stable_linux.x86_64.zip`,与既有两行走同一条下载链路),同样跑编译门禁(`check:gdscript` + gdscript-only gate)与 16 个真 Godot E2E 测试文件。加入前在本机(Windows)用 4.8-stable 做了三层验证:未改动代码的全量 vitest 544 文件 / 8426 条 0 失败;`check:gdscript` 41 个文件 errors=0;`godot-matrix` job 那 16 个 E2E 文件(`GODOT_MCP_E2E_L2=1` + `GODOT_MCP_MULTI_INSTANCE=1`)182 条中 180 过 / 0 失败 / 2 跳过(跳过的是 editor GUI 正路径与安卓 adb 部署两条,4.7.2 上同结果)。Linux runner 上的首跑结果以 CI 为准。`docs/adr/2026-11-13-engine-adapter-layer-deferral.md` 附录里「等 4.8 stable 再进矩阵」的挂账已接上。**没改的**:README 对比表与规则库里的支持矩阵声明仍是 4.5–4.7,4.8 是否列为正式支持范围另行决定;GitHub 分支保护若把 `Godot 4.6.3` / `Godot 4.7.2` 设为必需检查,需手动把 `Godot 4.8` 加进去。
- **fix(deps): 依赖安全更新清除 `npm audit` 的 5 条通告(2026-12-18, commit e6243394)**:推送前在全新浅克隆里复跑 CI `check` 流程时,`score:gate` 因 security 维硬否决而失败——`npm audit` 报 5 个有漏洞的包(严重 2 / 高 2 / 中 1),均为新披露的通告,与 2026-11-27 以来的提交无关(那之后 `package-lock.json` 没动过)。经 `npm audit fix` 修复,只更新 `package-lock.json`(改 12 个包、新增 1 个),不改 `package.json` 的版本范围、不需要 `--force`:运行时依赖 `ws` 8.21.0 → 8.23.3(GHSA-37g9-w4hg-h9qr,pong 自动回应无上限导致内存耗尽 DoS);开发与测试依赖的传递更新——`cross-spawn` 7.0.6 → 7.1.2、`minimatch` 11.0.3 → 11.0.17、`semver` 7.8.1 → 7.8.6、`vite` 8.3.5 → 8.4.4、`rolldown` 1.2.16 → 1.5.1、`postcss` 8.5.32 → 8.5.35、`source-map-js` 1.2.2 → 1.3.0,以及 `@oxc-project/types`、`@isaacs/nonrecursive-glob-match`、`@rolldown/pluginutils` 与 rolldown 各平台绑定,新增 `napi-windows-process-start-time`。连带两处写盘变化:锁文件根版本号由 0.39.0 同步为 0.41.4(与 `package.json` 一致);锁文件里 `resolved` 指向 registry.npmjs.org 的条目由 7 条变为 36 条(被更新的包按修复时指定的官方源写入,其余仍在 npmmirror)。修后 `npm audit` 为 0 漏洞。
- **fix(instructions): MCP 服务端指令订正「3D 不受影响」的错误结论(2026-12-17, commit 81596360; agent 指令文本审计 Phase 2)**:`src/instructions.md`「五大致命陷阱」第 3 条原写 headless 截图空白「3D 不受影响」,与 `godot-mcp-core.md` 规则的「3D 同样受影响,非仅 2D」相反——headless 用 RendererDummy 无渲染后端,2D CanvasItem 与 3D mesh 都不渲染像素。改为「3D 同样受影响(非仅 2D)」。仅文案订正,不改工具行为,不涉及规则模板。
- **chore(release): 规则双副本同步并定版 `0.41.5`(patch)**:`package.json` 0.41.4→0.41.5(手改,不用会动锁文件的 `npm version`),经 `npm run version-sync` 同步 `manifest.json`、`addons/godot_mcp_server/plugin.cfg`、`server.json`、`Dockerfile`、`docs/使用指南.md`、`src/scripts/mcp_bridge.gd`(`BRIDGE_SCRIPT_VERSION`)六处;重跑 `npm run build-matrix` 与 `npm run gen:tool-docs`,`docs/tools` 46 个文档随版本重生成,`build:skills` 产物无变化;不改 `package-lock.json`。

## [0.41.4] - 2026-12-08

> 2026-12-07/08 竞品综述落地批(P0 属主核验加固 / P1 四项可靠性与安全加固 / P2-1 无密钥 SLSA 构建证明 / P2-2 Godot 4.8-rc2 兼容修复)与 2026-11-25 反馈批合版,版本四件套 0.41.3→0.41.4(patch)。不增删工具/action;规则双副本与技能同步修正。
>
> **行为变化(使用方须知)**:
>
> 1. **`manage_tools` 在全部预置 profile 下可见**:归入 `core` 组,默认 `basic` 的 `tools/list` 由 26 条变为 27 条,Claude Code 可直接调用 `manage_tools discover/activate/reconnect`。
> 2. **editor / bridge 明文认证降级前核验端口监听进程属主**:监听者不属于当前 OS 用户或不可核验时 fail-closed 拒发明文 secret 并返回 `PEER_UNVERIFIED`(彻底禁用明文降级仍设 `GODOT_MCP_EDITOR_REQUIRE_CR_AUTH` / `GODOT_MCP_BRIDGE_REQUIRE_CR_AUTH=true`)。
> 3. **`run_tests` 零测试不再判为通过**:分片与单进程双路径新增 `verdict`('passed'|'failed'|'no_tests')与 0 用例 `warning`,全片合计 0 用例时 `all_passed` 为 `false`。
> 4. **headless 工具进程默认注入 `GODOT_TEST_MODE=1`**:`scene` 引擎路径 / `validate_scripts` / `execute_gdscript` / `ui_*` / `run_tests` / `screenshot` 拉起项目进程时默认注入 `GODOT_TEST_MODE=1`(外部显式设 `0`/`false` 可关闭),防止项目 autoload 登录首存误写玩家真实 `user://` 存档;`run_project` 与 `launch_editor` 不自动注入。
> 5. **`add_node` 文本路径不再错加 `load_steps`,`remove_node` 兼容 `#` 回退**:`tscn-editor-add` 按实际资源数对齐已有 `load_steps` 且不向省略头硬写 `load_steps=2`;`remove_node` 规则统一为标准 NodePath `/`,同时对旧文档 `父名#子名` 写法保留回退兼容。
> 6. **`write_script` 原子写、回显字节数并缩短 `class_name` 自动 `--import` 超时**:默认由 30s 缩至 15s(可通过 `GODOT_MCP_CLASS_CACHE_IMPORT_TIMEOUT_MS` 调整),超时提示明确说明脚本已落盘无需重写。

- **fix(core): `manage_tools` 归入 `core` 组,所有预置 profile 下可见可调(2026-12-07, commit 460a29de)**:`manage_tools` 是运行时启停工具组的唯一入口,此前不属于任何工具组——`getFilteredTools` 在 profile 模式下只保留"组展开得出的工具",它在 `basic` 等所有非 `full` profile 下被滤出 `tools/list`;`ALWAYS_ALLOWED` 只管"可调"不管"可见",而 MCP 客户端只允许调用 `tools/list` 里出现过的工具,于是服务端指令里的"工具清单见 `manage_tools`"、README 写的"运行时 `manage_tools activate <组>` 动态开启"、降级后的 `manage_tools reconnect` 都调不到。修复后它随 `core` 组出现在每个预置 profile 里。**行为变化**:默认 `basic` 的 `tools/list` 由 26 条变 27 条(2026-12-07 真实 stdio 冒烟:basic/lite 27、minimal 11、slim 12、bridge_dev 17、3d_dev 19、full 47,全部含 `manage_tools`);多出的一条约 1.2KB。不增删工具/action,能力矩阵无漂移。
- **feat(security): 明文认证降级前核验端口监听进程的归属(2026-12-07, commit e795788e;2026-12-08 二次审查加固)**:editor 与 bridge 握手为兼容旧版插件保留的明文 auth 降级通道,此前对端只要对 `auth_begin` 回一个 JSON-RPC error(或回不含 challenge 的 result)就能收到明文 secret。现在 4 处核验调用(editor 2 处;bridge 的明文入口 `_openSocket(timeout, true)` 1 处、就绪探测 `degradeProbeLegacy` 1 处)覆盖全部 5 条降级分支(editor 的 TTL 记忆分支与 cr-probe 降级分支;bridge 的同样两条,外加就绪探测的降级分支),在发明文之前都先确认端口上的监听进程属于当前 OS 用户:新增 `src/core/port-listener-owner.ts`(Windows 合并 `netstat -ano -p TCP` 与 `-p TCPv6` 取双栈监听 pid、PID=0 保守拒 + CIM `GetOwnerSid` 比对 SID,实测约 2s;Linux 优先零子进程直读 `/proc/net/tcp` 与 `/proc/net/tcp6` 全用户双栈 uid,不可用时回落 `ss -tlnpH` 按行严检、任意监听行缺 `pid=` 直接 `unknown` 不回落 `lsof`;macOS `lsof -nP -iTCP:<port> -sTCP:LISTEN -Fpun` 一次取 uid 与地址并要求精确回环绑定 `127.0.0.1:<port>`/`[::1]:<port>`,通配绑定保守判 `unknown`;多监听者全平台按 `other > unknown > self` 保守判定)。**不是本人、或查不到/无权限/超时,一律拒绝降级**:抛 `PEER_UNVERIFIED`,降级记忆不写入,secret 不上线;属于本人则照旧降级,旧插件兼容不受影响。challenge-response 成功路径不经此核验,常规连接没有新增开销。bridge 侧降级记忆改为"明文认证真正连上之后才置位";editor 侧 `performAuth` 绑定连接代际与 `ws` 引用并在每次异步等待后复核,消除 2~8s 阻塞窗口内 `disconnect()`/新 `connect()` 竞态,并顺手修复 `EditorConnection` 在 `host="::1"` 时 URL 未加方括号的拼接缺陷。**边界(如实声明)**:同一用户下的其他进程(比如别的工具的 bridge 占了同一端口)仍会通过核验;Windows 非管理员查不了系统进程的属主,表现为"无法核验",同样拒绝;macOS 非 root 下仅对精确回环绑定放行(通配监听保守拒);POSIX 路径只有注入命令/文件结果的单元测试,未在真实 Linux/macOS 上实测。要彻底关闭明文降级仍用 `GODOT_MCP_EDITOR_REQUIRE_CR_AUTH` / `GODOT_MCP_BRIDGE_REQUIRE_CR_AUTH=true`。
- **fix(runtime): `run_tests` 零测试不再判为通过(2026-12-08, P1-1)**:分片模式当全部片合计 `total_tests === 0` 时 `all_passed` 由 `true` 改为 `false` 并新增 `verdict: 'no_tests'` 与 `warning`(个别含辅助脚本的 0 用例分片标 `no_tests: true` 但整轮有通过用例时仍判 `passed`);单进程模式保留既有 4 字段零破坏,新增 `tests_run`、`tests_failed`、`verdict`('passed'|'failed'|'no_tests')与 0 用例 `warning`。
- **fix(security): 两处用户项目目录 `git` 只读调用统一加固(2026-12-08, P1-2)**:新增 `src/core/git-safe.ts` 共享命令行级 `-c` 安全覆盖参数(`core.fsmonitor=false`、`core.hooksPath` 指向空设备、`core.pager=cat`、`submodule.recurse=false`、`status.submoduleSummary=false`、`core.untrackedCache=false`),接入 `src/tools/import-integrity.ts`(顺手补 `windowsHide: true`)与 `src/web-gui/kb-api.ts`,防止不可信 `.git/config` 在只读探测中执行外部程序。
- **feat(core): `manage_tools discover` 输出透出工具行为提示(2026-12-08, P1-3)**:每条发现结果新增 `access`('read-only'|'modifies'|'destructive')与 `annotations`({readOnly, destructive, idempotent}),数据直接取自 `module-loader` 已注入的 MCP `ToolAnnotations`,零新增依赖。
- **fix(core): `GodotServer.close()` 毫秒级本地清理前置以适配 Windows 300ms stdio 退出宽限(2026-12-08, P1-4)**:将定时器停止、watchdog/idle 停机、DAP/profiler 句柄关闭、`uninstallAllOverrides`、`stateStore.flush/destroy` 与 `agentCtx.destroy` 全部前置到耗时异步收尾(`cancelAndAwaitWorkingRun` / `webGuiServer.stop` / `killAllRunSessions`)之前,降低 Windows 关闭 stdin 后 300ms 强杀进程树时的本地状态残留风险。
- **ci(release): 接入无密钥 SLSA build provenance 构建证明(2026-12-08, P2-1)**:`.github/workflows/release.yml` 补充 `id-token: write` 与 `attestations: write` 最小必要权限,在创建 GitHub Release 前调用 SHA 固定的 `actions/attest@1e69f48acb82d1966a394da916b4c1698aa569d6`(v4.2.2)为 `godot-mcp-enhanced-addon.zip` 生成 Sigstore OIDC 无密钥构建证明(可通过 `gh attestation verify` 验签),并同步 `docs/THREAT_MODEL.md` §2.11 声明验签方式与信任边界。
- **fix(compat): 替换 4 处 `char(0)` 为 `to_utf8_buffer().has(0)` + `%00` 检查以兼容 Godot 4.8+(2026-12-08, P2-2, commit 0554a3ba)**:Godot `4.8-rc2` 将 `char(0)` 升级为 GDScript 解析期 Parse Error(`Invalid argument for "char()" function: 0 is not a valid character code.`),阻断 `src/core/shared/gdscript-templates.ts`(`_mcp_res_path_ok`)及 `src/scripts/{godot_operations,inspect_node,query_scene_tree}.gd`(`_sanitize_res_path`/`_sanitize_scene_path`)全部加载;同时实测发现 Godot 4.5~4.8 的 `String.uri_decode()` 遇 `%00` 会静默截断使旧 `decoded.find(char(0))` 失效。现统一改为在 `uri_decode()` 前后均检查 `to_utf8_buffer().has(0) or find("%00") != -1`,兼顾 Godot 4.5.1/4.6.3/4.7.2/4.8-rc2 全版本并真实拦截 `%00`/`%2500`;`test/e1-headless-coerce-contract.test.ts` 新增全仓 `.gd` 禁 `char(0)` 反向回归锁。
- **fix(core): headless 工具子进程默认注入 `GODOT_TEST_MODE=1` 保护真实存档(2026-12-08, 2026-11-25 反馈批, commit 15e9231c)**:`buildSafeEnv` 新增 `defaultTestMode` 选项并接入 5 处 headless 工具 spawn 入口(`spawnGodot`、`executeGdscript`、`runHeadlessCollector`、`runGutProcess`、`screenshot`),外部未设时注入 `GODOT_TEST_MODE='1'`,外部显式设 `'0'`/`'false'` 时剥除该键;`run_project` 与 `launch_editor` 保持透传不自动注入。
- **fix(scene): 修复 `add_node` `load_steps` 误算并让 `remove_node` 兼容 `父名#子名` 写法(2026-12-08, 2026-11-25 反馈批, commit 1d41d26b)**:`src/tscn/tscn-editor-add.ts` 将无条件 `incrementLoadSteps` 改为 `syncLoadSteps`(按实际 `[ext_resource]`+`[sub_resource]`+1 对齐已有 `load_steps`,原头省略时不再硬写 `load_steps=2`);`src/scripts/godot_operations.gd` `remove_node` 在标准 NodePath 未命中且含 `#` 时回退将 `#` 转为 `/` 并重剥根名前缀。同时实证此前 `add_node` 引擎路径的 `Unexpected NUL character` ×2 告警源自旧 `char(0)`,已随 `0554a3ba` 消除。
- **fix(script): `write_script` 原子写、回显字节数并缩短 `class_name` 自动导入默认超时(2026-12-08, 2026-11-25 反馈批, commit 3feb0602)**:`src/tools/script/write.ts` 改用 `writeFileAtomic` 并在回执附写入字节数;`src/tools/script/shared.ts` 将 `ensureClassNameImport` 默认超时由 30s 调至 15s(支持 `GODOT_MCP_CLASS_CACHE_IMPORT_TIMEOUT_MS` 覆写,1s~120s),失败/超时文案明示文件已落盘无需重写。
- **chore(release): 同步规则双副本与安全编辑技能并定版 `0.41.4`(patch)**:修正 `src/tools/rule-templates.ts`、`.claude/rules/godot-mcp-core.md`、`.claude/rules/godot-mcp-workflow-safe-edit.md` 及两份 `godot-mcp-safe-edit/SKILL.md` 中过期的 `edit_script(search_and_replace)` 免确认描述与 `remove_node` `父名#子名` 路径口径,补充 headless 工具默认注入 `GODOT_TEST_MODE=1` 说明;经 `npm run version-sync`、`npm run build:skills`、`npm run build-matrix`、`npm run gen:tool-docs` 完成 0.41.3→0.41.4 四件套(不改动 `package-lock.json`)。

## [0.41.3] - 2026-12-01

> 2026-12-01 符号链接路径校验修复批三任务合版(任务 1 声明表与校验器 / 任务 2 入口与编辑器转发接线 / 任务 3 `save_scene` 参数名错位与插件侧字面检查),版本四件套 0.41.2→0.41.3(patch)。不增删工具/action;行为变化见下方五条。分支 `fix/editor-route-path-validation-20261201`,commits efa346e3 + b263f292 + b6d22cc7。
>
> **行为变化(使用方须知)**:
>
> 1. **声明了路径参数的工具在入口经真实路径校验(编辑器模式与 headless 模式都适用)**:路由表登记了路径参数的工具(`scene` 的 add_node / edit_node / batch_add_nodes / instance_scene / open_scene / save_scene / set_instance_property,`asset` 的 create / path / batch / save,`debug` 的 set_breakpoint / clear_breakpoint / reload_scripts,`ui` 的 ui_create_control / ui_container_add / theme_set_property),带路径的参数与嵌在 `properties` 这类容器里的 `res://` 值,经符号链接或 junction 指向项目外、含 `..` 段、或是项目外的绝对路径时被拒,返回 `PATH_NOT_ALLOWED`;指回项目内的链接照常可用。
> 2. **`scene.save_scene` 在编辑器模式下 `new_path` 此前被插件忽略(保存回原场景),现在生效;路径必须在项目内。**
> 3. **以 `res://` 以外的协议开头的路径值(如 `user://`)在上述工具上一律被拒,不分模式。** 此前这类值的表现没有实测过(2026-12-01 的对照测试把 `user://` 前缀列为未测面)。
> 4. **没登记的转发做保守扫描**:没在路由表登记的转发(编辑器 live schema 动态注册的扁平方法名,如 `add_node`、`ui_set_theme`;以及未知的工具名),转发前扫描整个参数,出现经链接指向项目外、含 `..`、项目外的绝对路径、或 `res://` 以外协议的字符串时被拒。已注册的静态工具不扫描,由各自的 headless handler 校验。
> 5. **`debug` 的 `set_breakpoint` / `clear_breakpoint` / `reload_scripts` 同样校验路径**:这三个 action 不收 `project_path`,校验基准取默认项目(`GODOT_PROJECT_PATH` 环境变量,或服务端当前目录所在的 Godot 项目);解析不出默认项目时返回 `PATH_NOT_ALLOWED`。

- **fix(core): editor 路由声明路径参数并新增校验器(2026-12-01 符号链接路径校验修复任务 1,分支 `fix/editor-route-path-validation-20261201`,commit efa346e3)**:2026-12-01 符号链接对照测试实测,editor 模式转发给 Godot 插件的路径参数不经真实路径校验——显式路径参数,以及嵌在 `properties` 等容器里的 `res://` 值,经 junction 或符号链接能读到项目外的文件(headless 侧只有显式路径参数经 `resolveWithinRoot` 校验;嵌在属性里的 `res://` 值,以及 editor 转发侧的显式路径参数与嵌套值,都没有这道防线)。本笔落第 1 层(声明表 + 校验器):`EditorMethodEntry` 加 `pathParams` 字段,按对照测试的条目清点给 17 个路由条目声明路径参数(`asset.create/path/batch/save`、`scene.add_node/edit_node/batch_add_nodes/instance_scene/open_scene/save_scene/set_instance_property`、`debug.set_breakpoint/clear_breakpoint/reload_scripts`、`ui.ui_create_control/ui_container_add/theme_set_property`);新增 `src/core/routed-path-params.ts`:`validateRoutedPathParams`(入口用,按路由表声明校验)/`validateEditorForwardArgs`(编辑器转发前用,先按声明校验,未登记的动态与未知工具名做保守递归扫描,已注册静态工具不扫描——转发后插件返 -32601 由 dispatcher 回退 headless)/`findPathParamViolation`/`findEscapingPathString`。判法:`res://` 去前缀后走 `resolveWithinRoot` 真实路径解析(链接指外必拒,`..` 段拒,目标不存在但父目录在项目内放行);其他协议前缀(`user://` 等)拒;拒绝说明只写参数名与原因,不回显路径原值(防泄漏约定);`GODOT_MCP_UNRESTRICTED=true` 放行,与现有路径校验同一语义。**接线在本笔未做**(任务 2 把两个校验入口接进 `ToolDispatcher.ts` 与 `EditorToolExecutor.ts`;`save_scene` 的 `new_path`→`path` 参数名错位是任务 3),本笔只交付声明与校验器本体。**测试**:新增 `test/core/routed-path-params.test.ts` 19 例(路径内/外链接、`..` 段、项目内外绝对路径、不存在目标、数组元素、`user://`、resource-values 任意深度定位、保守扫描跳过键与普通文本、不回显、无 `project_path` 拒、unrestricted 放行);`test/core/editor-method-map.test.ts` 加 17 条目 `pathParams` 声明漂移检测。基线三文件(editor-method-map / EditorToolExecutor / ToolDispatcher)195 passed 无回归。
- **fix(core): 入口与编辑器转发前校验路由路径参数(2026-12-01 符号链接路径校验修复任务 2,分支 `fix/editor-route-path-validation-20261201`,commit b263f292)**:把任务 1 的校验器接到两个必经调用点。`ToolDispatcher.handleCall` 在路径白名单(`validatePathArgs`)之后、确认令牌检查之前调 `validateRoutedPathParams`——被拒的调用直接返回 `PATH_NOT_ALLOWED`,不进确认流(不产生确认令牌)、不到 executor;`EditorToolExecutor.execute` 在 `resolveEditorMethod` 之后、`transformArgs`/`conn.request` 之前调 `validateEditorForwardArgs`——通向插件的唯一出口上兜底,已登记条目按 `pathParams` 声明校验,没在路由表登记的转发(编辑器 live schema 动态注册的扁平方法名,如 `add_node`、`ui_set_theme`;以及未知的工具名)做保守递归扫描,已注册静态工具(如 `script`)不扫描(转发后插件返 -32601,由 dispatcher 回退 headless,handler 自己校验)。校验器返回的是 `PATH_NOT_ALLOWED` 而非 -32601,不会触发 headless 回退。`scripts/check-path-param-coverage.mjs` 的 `src/tools/debug.ts` 豁免理由更新为指向新校验器。**测试**:新增 `test/core/EditorToolExecutor-path-params.test.ts` 6 例(真实 junction:指外链接拒且不发给插件、指内链接照常转发、`edit_node` 属性容器里的指外 `res://` 值拒、动态工具名指外拒/纯文本按工具名转发、已注册静态工具不做保守扫描、unrestricted 放行);`test/core/ToolDispatcher.test.ts` 给 `routed-path-params` 加 mock(默认放行,既有用例不受影响)并补两条接线用例(校验器拒绝 → handleCall 原样返回、不进确认流、不调 executor;返回 null → 流程不变)。接线用例断言因 telemetry 层(G2)给所有返回值统一注入 `_meta` 由引用相等(`toBe`)改为内容相等(`toEqual` + `_meta: expect.any(Object)`),拒绝响应本身原样透传。**验证**:build 前先以 node 直跑 build 产物做 smoke(真实 junction 8 例:入口/转发两侧指外拒、指内放行、`user://` 拒、动态工具名保守扫描、纯文本放行、unrestricted 放行,拒绝说明不含路径原值);`npm run lint` 0 errors / 532 warnings(≤533 上限,无新告警),`npm run build` 通过,`check:path-coverage` 无差集,defects 回归 145 passed 无字面正则误伤;`npm test` 540 文件 8361 用例 passed / 98 skipped / 0 failed(9081 端口空闲)。
- **fix(scene): `save_scene` 映射 `new_path` 并在插件侧校验路径(2026-12-01 符号链接路径校验修复任务 3,分支 `fix/editor-route-path-validation-20261201`,commit b6d22cc7)**:**行为变化**——`scene.save_scene` 的 TS 参数名是 `new_path`,插件 `handle_save_scene` 读的却是 `path`,此前 `new_path` 一直是哑参数:编辑器模式下另存路径被静默忽略(保存到场景原路径),`target_path` 的显式语义从未真正生效。本笔两件事:① TS 侧 `editor-method-map.ts` 新增 `mapNewPathToPath` 并挂到 `scene.save_scene` 条目的 `transformArgs`——校验器按 `new_path` 校验(在 transform 之前,任务 2 的调用顺序),映射只处理已通过校验的值,已带 `path` 的参数不动;② 插件侧 `scene_commands.gd` 新增 `static func validate_save_path`字面检查并接入 `handle_save_scene`:拒含 `..` 段的路径、拒归一化后不在项目内的路径(`user://` 等非 `res://` 一并拒),空路径照常回退场景原路径——真实路径解析(符号链接、junction)仍在 TS 侧(`core/routed-path-params.ts`),插件侧只做字面检查,不引入第二套解析。**测试**:`test/core/editor-method-map.test.ts` 加映射用例(transformArgs 挂载、映射/缺参/已有 path 不覆盖);`test/core/EditorToolExecutor-path-params.test.ts` 加 2 例(经 junction 指外拒、项目内转发参数带 `path`;`asset.save` 另存到项目内尚不存在路径照常转发);新增 GD 套件 `addons/godot_mcp_server/testing/suites/test_save_scene_path_guard.gd` 6 例(空路径放行、`res://` 项目内接受、`..` 段拒 -32004、项目外绝对路径拒、项目内绝对路径归一化、`user://` 拒),经 editor `test_run` 真跑(`test/e2e-testing-save-scene-path-guard.test.ts`,套件不依赖活动场景,无 skip 分支,`error` 即失败):`{"total":6,"passed":6,"failed":0,"skipped":0}`;`check:gdscript` errors=0 warnings=0。
- **fix(core): 路由路径校验补默认项目回落与确认流复检(2026-12-01 整体审查 B-1)**:**现象**——0.41.3 的安全修复把 `debug` 的 `set_breakpoint` / `clear_breakpoint` / `reload_scripts` 误打死了:这三个 action 调用即返回 `PATH_NOT_ALLOWED`(「`project_path` is required…」),显式补 `project_path` 又被 schema 当未知参数拒掉,等于在编辑器模式下完全不可用。**原因**——`debug` 在 `NO_PROJECT_PATH_TOOLS`(`src/core/tool-registry.ts`)里,入口第 0.5 步不给它注入 `project_path`,它的 schema 也不声明这个参数;校验器的 `extractProjectRoot`(`src/core/routed-path-params.ts`)只认 `args.project_path`,拿不到返回 null,于是命中「有路径候选却没有项目根 → 拒」——两个正确的设计相撞出一个阻断。**修法**——`extractProjectRoot` 在 `args.project_path` 缺失时回落到 `resolveProjectPath()`(与入口第 0.5 步同源:`GODOT_PROJECT_PATH` 环境变量,或从服务端当前目录向上找 `project.godot`),回落得到的路径同样过 `isPathInAllowedRoots`;**显式传了 `project_path` 但不在白名单里时仍然拒,不回落**(显式值不可信,不得被默认解析掩盖);两者都没有才拒,`NO_ROOT_MESSAGE` 补一句与入口第 0.5 步一致的指引(`Set GODOT_PROJECT_PATH, run from a Godot project directory, or pass project_path explicitly.`)。校验器其余判法不动,只加这一处回落。**确认流复检**——`_confirmExecute` 在复检 `validatePathArgs` 的同一位置补 `validateRoutedPathParams(pending.toolName, pending.args)` 复检:确认令牌 TTL 内声明或白名单可能变化,且 `pending.args` 不经入口第 1.6 步,不复检则确认流是路由路径校验的旁路。**反向守卫**——`editor-method-map.ts` 新增只读导出 `listEditorRouteEntries()`,`test/core/editor-method-map.test.ts` 加反向用例:凡不带 `pathParams` 声明的路由条目都必须出现在「已核对不带文件系统路径参数」的 42 条允许清单里(2026-12-01 整体审查逐个对照插件 handler 的 `params.get(...)` 核过:场景树 NodePath、preset 名、过滤词、纯数值/枚举,均不读文件系统;唯一路径形态参数 `debug.list_breakpoints` 的 `path` 是比较用过滤词,不 load、不 FileAccess)——将来新增带路径参数的条目漏声明,这条会红。**文档订正**——行为变化第 4 条与 README 版本表的「动态工具名(`godot_` 前缀)」改为实际机制(本仓库真正的动态工具是编辑器 live schema 返回的扁平方法名,由 `registerDynamicTools` 注册;`godot_` 前缀的名字在入口工具分组层就被拒,到不了转发前)。**测试**:新增 `test/core/routed-path-params-dispatcher.test.ts` 6 例(真实注册表 + 真实 dispatcher:默认项目可解析时 `debug.set_breakpoint` 不再被拒、指外仍拒、默认项目解析不出拒、显式 `project_path` 场景仍按显式值判、显式不在白名单即使默认项目可解析也拒、不变量「`NO_PROJECT_PATH_TOOLS` 里带 `pathParams` 声明的工具集合恰为 `{ debug }`」);`test/core/routed-path-params.test.ts` 加 2 例纯函数层回落用例(默认项目可解析按默认项目判指外拒指内放行、显式不在白名单不回落);`test/core/ToolDispatcher.test.ts` 加确认流复检接线用例(第二次调用返回错误 → 最终结果就是该错误,handler 未执行);`test/core/EditorToolExecutor-path-params.test.ts` 加真实形态动态工具用例 2 例(扁平方法名 `add_node` 属性值指外拒且不发给插件、纯文本按工具名转发)。
- **chore(release): 版本四件套 0.41.2→0.41.3(patch)**:`package.json` 版本经 `npm run version-sync` 同步到 A 类 6 文件(`manifest.json`、`addons/godot_mcp_server/plugin.cfg`、`server.json`、`Dockerfile`、`docs/使用指南.md`、`src/scripts/mcp_bridge.gd` 的 `BRIDGE_SCRIPT_VERSION`),CHANGELOG 定版段 + README 版本表行;`docs/capability-matrix.json` 与 `docs/tools` 46 个文档随版本重生成,差异只有版本行(工具数仍为 46,不增删工具/action)。锁文件 `package-lock.json` 未动,没有用会连带改写锁文件的 `npm version`。威胁模型(`docs/THREAT_MODEL.md` §2.1 加「编辑器路由与嵌套资源路径」条、威胁清单 T4 防护栏补编辑器路由校验)与规则双副本(`godot-mcp-editor.md` / `rule-templates.ts` 的「forward 机制」条补路径校验说明)、`docs/使用指南.md` §11.1 末尾补路径校验行为说明,同在本提交——规则模板改动与版本 bump 同批(`check-rules-version-bump` 的不变式)。**验证**:`npm run lint` 0 errors / 532 warnings(≤533 上限),`tsc --noEmit`、`typecheck:helpers`、`npm run build` 通过;CI `check` 任务的静态门禁在本地逐项跑过,矩阵漂移、体积预算(8 warning 0 error)、工具数、SSOT 参数、e2e L2 覆盖、工具组、模块同步、命令文档漂移、GD 重复函数、契约、规则版本与内容同步(STRICT)、版本一致性、测试质量(786 ≤ 860)、协议版本、changelog 同步(STRICT)、路径覆盖均通过,生成物二次重生成无新差异;GDScript 编译检查(真实 Godot 4.7.2)errors=0 / warnings=0。全量 `npm test`:558 文件(541 passed / 17 skipped)、8475 用例(8376 passed / 99 skipped / 0 failed)(跑前确认 9081 无监听;测试对夹具 `test/fixtures/gdscript-check/project.godot` 的副作用已恢复,不入提交)。CI 的 `score:gate` 依赖带覆盖率的全量与 `npm audit`,本地没有重跑。

## [0.41.2] - 2026-11-27

> 门禁修复批(2026-11-25)与确认门 / 确认弹窗 / `validate_scripts` 三项修复(2026-11-26)合版,版本四件套 0.41.1→0.41.2(patch)。不增删工具/action;除下列**行为变化**外,其余改动是缺陷修复与门禁脚本修复。修复来源:2026-11-26 的 MCP 安全与协议审查第一轮(确认门 M-1)与同日验证途中发现的 `validate_scripts` 两条静默假通过(C-1 / C-2);三个修复分支于 2026-11-26 合并进 master(合并提交 `92d6c287`)。合并结果在 9081 端口空闲后按 CI 并发口径复跑(2026-11-27):`554 文件 538 passed / 16 skipped、8429 用例 8331 passed / 98 skipped / 0 failed`。
>
> **行为变化(使用方须知)**:
>
> 1. **确认弹窗改为键入 `yes`**:所有客户端一律在输入框键入小写 `yes` 后点 Accept(首尾空白忽略);此前能勾选布尔框的客户端(如 ZCode)同样要改为键入,布尔值 `true` 不再被接受。背景是 Claude Code 2.1.332 的 elicitation 表单里布尔字段设不上值,确认永远无法提交。
> 2. **用户拒绝或取消确认后立即终止并作废令牌**:返回 `ELICITATION_DENIED`,同令牌重调得 `INVALID_TOKEN`。此前会反复弹窗直到 SDK 往返上限(实测 8 次),期间令牌可重放。
> 3. **`edit_script` 自动验证会对真实解析错误回滚**:`validate_scripts` 自 `6177ddfc`(2026-06-05)起读不到 stderr 里的 `SCRIPT ERROR: Parse Error`,对真实语法错误恒报 0 errors,所以这条回滚路径一直走不到;现在恢复。**全新或从未导入的项目**里引用 `class_name` 的脚本会如实报错并触发回滚——先导入一次(`godot --headless --import` 或打开编辑器)再校验。
> 4. **`validate_scripts` 显式报告校验器失败**:校验器没跑完或没拉起时不再静默丢弃;新增顶层 `validator_failures` 与 `incomplete: true`,未校验的脚本条目带 `validated: false`,summary 以 `VALIDATION INCOMPLETE` 开头。
> 5. **`batch.run_verify` 与 `run_and_verify` 同口径读 stderr**:场景脚本有运行期错误而退出码为 0 时,`run_verify` 不再返回 `passed`;退出期泄漏噪声(`resources still in use at exit` 等)也会被同一分析器计为错误——规则文档写的「应忽略」在分析器里并无实现,属既有不一致,本版未动。

- **fix(dispatcher): 确认门在 elicitation 被拒绝/取消后终止并作废令牌(2026-11-26 MCP 安全与协议审查 M-1,分支 `fix/confirm-gate-20261126`,commit 5952def3)**:`src/core/ToolDispatcher.ts` 的 `_handleConfirmAndExecute` 此前只看 `acceptedContent(responses, 'confirm')` 的返回值——SDK(`@modelcontextprotocol/server` 2.3.1)的 `acceptedContent` 对 decline / cancel / accept-但-未携带内容一律返回 `undefined`,与「客户端尚未应答」无法区分。结果是用户拒绝或取消之后,第二轮仍走「第一轮」分支:再次 peek 同一个令牌、重发 `inputRequired`,如此往复直到撞上 SDK 的往返上限(`inputRequired.maxRounds`,实测 8)才以 maxRounds 文案收场;期间令牌始终不消费,有效期内可重放。**修法**:另用 `inputResponse(responses, 'confirm')` 判别「已响应」;已响应但未给出有效确认时消费令牌并返回 `ELICITATION_DENIED`,文案写明本次结局(decline / cancel / accept 但无有效确认)与「令牌已作废,请勿重试」。第一轮分支与旁路开关 `GODOT_MCP_ALLOW_UNSAFE_CONFIRM` 的行为不变。**有意未做的审计语义变更**:该轮审查的修复建议里有「用户拒绝也落审计」,实现后与既有契约冲突——`test/core/ToolDispatcher-audit.test.ts` 场景③b 钉的是「用户 decline 确认不落盘」;本修复保持「未执行的操作不落审计」,是否改口径待定。**测试**:新增 `test/confirm-gate-wire.test.ts`(真实 SDK + `InMemoryTransport` + 手写 JSON-RPC 握手,协议版本 2025-06-18 / 2025-11-25 各一组):decline / cancel / accept-无内容 → 恰好 1 次 `elicitation/create`、`isError` 且含 `ELICITATION_DENIED`、目标文件不落盘;accept + `confirm:true` 对照组 1 次确认请求后执行落盘;同令牌重调 → 0 次确认请求 + `INVALID_TOKEN`;5 并发 decline → 恰好 5 次。`test/core/ToolDispatcher.test.ts` 补 decline / cancel 两例,并订正两条与实测不符的注释(原注释称 cancel / decline 由 SDK 在客户端侧拦下)。修复前 wire 用例 10 failed / 2 passed(现场:`expected 8 to be 1`、`expected 40 to be 5`)。**验证**:`npm run lint` 0 error / 533 warning(=上限),`npm run build` 通过,`npm test` 552 文件 536 passed / 16 skipped、8404 用例 8306 passed / 98 skipped / 0 failed,`check:test-quality` 785 ≤ 860;移除确认旁路环境变量后以 `build/index.js` 实跑:拒绝 / 取消各 1 次确认请求 + `ELICITATION_DENIED`、同令牌重调 `INVALID_TOKEN`、确认后执行落盘。
- **fix(dispatcher): 确认弹窗的确认值改为字符串 `yes`,Claude Code 下可以提交(2026-11-26,分支 `fix/confirm-dialog-yes-20261126`,叠在 `fix/confirm-gate-20261126` 之上,commit 992266a5)**:`src/core/ToolDispatcher.ts` 的 `_handleConfirmAndExecute` 此前把 `confirm` 声明为必填布尔,第二轮比对 `=== true`。Claude Code 2.1.332 的 elicitation 表单里布尔字段设不上值(显示 `confirm: not set` / "This field is required",光标能移到该行但空格、回车都无效,两次实测一致;v2.1.329 修的是表单内 Tab 导航,不含此项),确认永远无法提交——即 `docs/使用指南.md` 12.12 记载的「必填字段缺陷会卡死」。本机 `C:\Users\wgt\.claude.json` 里三个项目级 godot 配置因此长期带着确认旁路。**修法**:`confirm` 改为必填字符串,提示文案改为「键入 yes 后点 Accept」,服务端显式比对——字符串且去掉首尾空白后恰为 `yes`(首尾空白被忽略:输入法上屏、复制粘贴常带空格而用户看不见),不依赖客户端 schema 校验;旧布尔值 `true`、大小写不符(`Yes`)、空串、不带内容的 accept 一律拒绝并作废令牌。**行为变化**:此前能勾选布尔框的客户端(如 ZCode)同样需要键入 `yes`;布尔值 `true` 不再被接受。**未做**:应答形状不合法时仍会走到 SDK 的往返上限(与 M-1 同类,另立条目)。**测试**:`test/confirm-gate-wire.test.ts` 新增三种无效确认值并断言请求 schema 为字符串字段(协议 2025-06-18 / 2025-11-25 各一组),对照组改为键入 `yes`;`test/core/ToolDispatcher.test.ts` 补 3 例无效确认值与 1 例首尾空白,并订正一条过期标题;`test/core/ToolDispatcher-audit.test.ts` 同步。还原调度器改动后这些用例大面积变红。**验证**:Claude Code 2.1.332 真机实测——键入 `yes` 并 Accept 后执行落盘;`npm run lint` 0 errors / 533 warnings(=上限),`tsc --noEmit` 与 `npm run build` 通过,`check:test-quality` 785 ≤ 860。全量 `vitest run` 在最终状态上:按 CI 并发口径(`--maxWorkers=2`)552 文件 536 passed / 16 skipped、8414 用例 8316 passed / 98 skipped / 0 failed;本地默认并发(按核数)两轮各只红已登记的 FLAKY-005(`test/e2e-bridge-port-linear-b1b2.test.ts`,单跑通过,复发记录已追加),其余 8315 passed。独立代码审查无阻断项,采纳「比对前忽略首尾空白」与四处注释订正。
- **fix(scripts): check-changelog-sync 窗口按零点起算 + 哈希引用即已登记 + 追踪号收口(commits d63af3cd + d3f0b705 + c78fd08c + 064a2458)**:推送前复验发现这条阻断步在合并 0.41.1 后、本地全量克隆下必然误报,根因一并修。**作用范围须知**:CI 上这一步近乎空转——`actions/checkout` 未设 `fetch-depth`(默认浅克隆),`git log --since` 只看得到顶点一笔;让它真正生效需另开条目设 `fetch-depth: 0`(未做)。①`git log --since=<裸日期>` 的语义是「该日的当前时刻」而不是零点(修复前在 `16901907` 上实测:`--since="2026-11-24"` 得 0 个提交,`--since="2026-11-24 00:00:00"` 得 4 个;数字随后续提交变化,复核命令 `git log --since='…' --oneline | wc -l`)——发版当天窗口为空而空过,次日起窗口起点是「发版日的此刻」,只框进发版日当晚的提交;现显式补 `00:00:00`。②「已登记」判定原只看关键词,标识符正则 `[A-Za-z]{2,}-[A-Za-z]*\d+[\w-]*` 把评审标签 `Important-1` / `Minor-1` 当成追踪号(1bf08c1c、c6ad5838 两条已按哈希登记在 [0.41.1] 段,仍被点名);现提交哈希被 [Unreleased] 或最近版本段引用即视为已登记,先于关键词匹配。追踪号收窄为登记键族白名单——SEC / CMP / SEP / CVE / GHSA 公告号与 Pn-x 计划阶段号;评审发现编号(Important-1 / CRITICAL-1 / NIT-2,全史数十族)与技术词(UTF-8 / SHA-256)不再当追踪号(名单依据:CHANGELOG 按公告号/计划号登记的是这几族,`grep -cE 'P[0-9]+-[0-9]+' CHANGELOG.md` 得 111 行)。③(同日追加,真实仓库自测暴露)git log 每条记录后的换行会混进哈希——除首条外的记录取前 7 位只剩 6 位,②的哈希引用规则对它们全部失效;现剥掉前导换行。署名尾行(Co-Authored-By 等)里的型号字样不再当追踪号。④(同日独立复审追加)③的尾行剥离对「正文只有尾行」的短提交失效(主题与正文原用空格拼接,尾行不在行首),现改用换行拼接;②的追踪号收窄当时只挡住混排大小写,全大写评审编号与技术词仍被当追踪号,即上面的白名单。⑤(同日第二轮独立复审追加)白名单首版漏词:SEC 族带类别前缀(`C-SEC-01` / `I-SEC-08`)与阶段复合(`SEC-P2-1`)的写法在全史出现里占多数,首版只认 `SEC-数字`,对它们反而看不见;CMP / Pn-x 的字母后缀子项(`CMP-9B` / `P2-1R`)与 GHSA 短写同样抽不到。已按全史提交与 CHANGELOG 的实测词形补全。另去掉「仅直接执行时才跑」判断,恢复无条件执行(路径含符号链接/junction 时判断不成立,脚本会静默空转)。回归测试 `test/scripts/check-changelog-sync.test.ts`(临时 git 仓库里起子进程跑脚本本体):首版 5 例对旧脚本 4 failed / 1 passed;追加 2 例对首版脚本 2 failed / 5 passed;复审再补 4 例,其中 2 例对上版脚本 2 failed / 9 passed;第二轮复审再补 7 例(登记键词形 4 例对上版脚本全红),并把两条署名尾行用例改成非空过——撤销换行拼接或尾行剥离时对应用例变红(变异检验实测);终版 18 passed。真实仓库实跑(`STRICT=1 node scripts/check-changelog-sync.mjs`):待检 commit 由修复前的 6 个增至 18 个(登记 `064a2458` 后实测),均已登记。本条是门禁脚本修复,不涉及发版。
- **fix(validation): validate_scripts 读不到 stderr 里的解析错误 + 校验器失败被静默丢弃(2026-11-26 验证途中发现 C-1 / C-2,分支 `fix/validate-scripts-stderr-20261126`,commits 12b117dc + 932305b8)**:①**C-1**:`src/tools/validation.ts` 的 `batchValidateScripts` 只解析 `spawnGodot` 的 `stdout`,而 Godot 的 `SCRIPT ERROR: Parse Error` 及其 `at:` 行全部写在 stderr——`validate_scripts` / `batch_validate` / `edit_script` 自动验证对真实语法错误恒报 0 errors。回归自 `6177ddfc`(2026-06-05,A-04 拆分 stderr 时消费点没跟着改)。AGENTS.md 记载的 2026-08-01「validate_scripts 漏报 else 缩进」(`195eabc7`)是同一症状:该写法现在报 `Expected indented block after "else" block`。②**C-2**:`validate_scripts` 组装输出只遍历脚本清单,`batchValidateScripts` 返回的 `<validator>`(校验器没跑完)/`<validator:spawn>`(没拉起)条目被丢弃,校验器超时后仍报 `Validated 3 scripts, found 0 errors`。③**同族消费点**:`batch.run_verify`(`src/tools/batch-tools.ts`)与 `dev_loop` 的校验步(`src/tools/workflow.ts`)同样只看 stdout——场景脚本有运行期错误、退出码为 0 时 `run_verify` 返回 `passed`。**修法**:三处消费点改为 stdout + stderr 两路都读;`validate_scripts` 把校验器失败显式输出——新增顶层 `validator_failures`(含 `not_validated` 清单)与 `incomplete: true`,未校验的脚本条目带 `validated: false`,`validated` 只数真正校验过的脚本,校验器错误单独成句并计入 `total_errors`,summary 以 `VALIDATION INCOMPLETE` 开头。**独立审查(第一轮 BLOCKING,见 `docs/reviews/2026-11-26-validate-scripts-stderr.md`)后追加**:④Windows 上 `validate_scripts` 的输出层丢错——`batchValidateScripts` 的结果键恒正斜杠(`stripProjectPrefix`),`relPathOf` 在 win32 恒反斜杠,子目录脚本的错误查不到(此前无从暴露,因为根本没有错误可查);现建键与查找两侧统一归一。⑤`create_files(validate=true)` 对已是相对路径的结果键调 `relPathOf` 会抛异常,整个响应退化成错误且校验结果丢失(校验器没拉起时早就能触发);现直接以相对路径作键,校验器失败进 `validator_failures` 与 `incomplete`。另订正 `batchValidateScripts` 的「errors 优先」守卫(判断早于归因,从未生效):有 Parse Error 的脚本不再同时挂「编辑已保留」的 load-null 警告。**行为变化须知**:①`edit_script` 自动验证(`auto_validate` 默认开)此后会按既有设计对真实 Parse Error 回滚编辑——这是恢复本该有的行为,该回滚路径自 6 月起实际走不到。有类缓存的项目里引用 autoload / class_name 的脚本经 D2 符号过滤零误报(真机实测)。②**全新或从未导入的项目**没有 `.godot/global_script_class_cache.cfg`,引用 `class_name` 的脚本会如实报 `Identifier "X" not declared`(此时项目本身也解析不了该类)并触发回滚——先导入一次(`godot --headless --import` 或打开编辑器)再校验。③`run_verify` 与 `run_and_verify` 同口径:退出期泄漏噪声(`resources still in use at exit` 等)会被同一个分析器计为错误;规则文档写的「应忽略」在分析器里并无实现(既有不一致,本批未动)。④`dev_loop` 校验步的 `status` 仍只看退出码,本批只修正 `error_count`。**测试**:替身夹具补「错误行在 stderr」的真实流布局;新增 `test/validation-validator-failure.test.js`(校验器超时 / 没拉起 / 子目录脚本 / 正常对照,及 `create_files` 三例)与 `test/validation-real-godot.test.js`(设了 `GODOT_PATH` 才跑:真实 Godot、走 `validate_scripts` 工具层、脚本在子目录);`test/validation-attribution.test.js`、`test/validation-tools.test.js`、`test/batch-tools.test.js`、`test/tools/workflow.test.ts` 各有补充。新增 13 例回归对修复前源码 13 failed / 86 passed,修复后同批 99 passed;仅撤销键归一化时其中 2 例(替身 + 真机)变红——这 2 例的回归锁只在 Windows 上有区分力,CI 跑 Linux 抓不到。另订正既有用例 `test/script-editing-mock.test.js` 的「validate scripts」:它用模块替身替换 `validation.js` 导出的 `batchValidateScripts`,但 `validate_scripts` 在模块内部直接调用真函数,替身管不到——用例一直在拉起不存在的 Godot,靠旧实现丢弃 `<validator:spawn>` 才通过;现把替身下沉到 `spawnGodot`。**验证**:真实 Godot 4.7.2 + 4.6.3——坏脚本(未闭合括号 / else 块缺缩进 / 未声明变量)全部归因,修复前返回 `[]`;真实 server 上含死循环脚本的项目(25s 超时)由 `validated: 3, total_errors: 0` 变为 `validated: 0, incomplete: true`;含运行期错误的场景 `run_verify` 由 `passed: 1` 变为 `failed: 1`。`npm run lint` 0 errors / 533 warnings(=上限),`tsc --noEmit` 与 `npm run build` 通过,`npm test` 553 文件 537 passed / 16 skipped、8405 用例 8307 passed / 98 skipped / 0 failed,`check:test-quality` 785 ≤ 860。同一代码的全量另有一轮 2 例失败在未改动的 `test/gdscript-executor-audit-runtime.test.js`(单跑通过),按风险假设登记为 FLAKY-007。
- **test: 弱断言计数压降 911 → 785(commits ded1208a + af6814db)**:`check:test-quality`(CI 普通阻断步)在 master 上为红(911 > 上限 860)。沿 2026-08-21 批 1 的决策走布尔表达式强化与前置并入,不抬上限、不加豁免通道。**口径如实说明**:126 处(= 911 − 785)改写里,独立复审逐处判定(见 `docs/reviews/2026-11-25-ci-gates-fix.md`):更严 34 处、等价改写 90 处(其中 42 处只是把 `not.toBeNull()` 换成 `v !== null` 的布尔写法)、语义等价替换 2 处——计数降了 126,测试强度只涨了 34 处;42 处布尔写法仍是事实上的弱断言,实质强化(并入对载荷的断言)另立条目。两笔提交主题里的「清零 / 还债」说的是计数口径。更严的几类:工具定义字段改 `toMatchObject`、数组改 `Array.isArray` / `toHaveLength`、布尔前置改 `toBe(true)`;等价改写:结果对象的存在性前置用可选链并入后一条断言,或写成 `v !== null`,`isError` 前置并入为 `v !== null && !result.isError`(成功回执的 isError 是 undefined 而非 false,不能写成 `toBe(false)`)。五个文件(project-tools / batch-tools / runtime / persistence-warning / ui-anchor-rebase)的弱断言计数 36 + 22 + 17 + 32 + 19 → 0。
- **docs(reviews): 反馈批 20261122 终审修复波范围性复审落档**——`docs/reviews/2026-11-25-feedback-batch-20261122-rereview.md`,判定 SHIPPED WITH NITS(Ready to merge: Yes),9 条 Minor 挂账见文档;合并前在分支顶点补齐全量门禁:550 文件 534 passed / 16 skipped,8372 用例 8274 passed / 98 skipped / 0 failed。
- **test: 全量偶发失败用例的处置(commits 2d1fb9dd + b8a8f0a2)**:门禁修复批在同一分支顶点连跑三次全量,三次各中一条不同的用例,单跑均绿——本地 `npm test` 不限 worker 数,并发压力远大于 CI(`--maxWorkers=2`)。逐条记入 `docs/flaky-watchlist.md`:FLAKY-003(qa「立即返回」计时断言与被 mock 的套件时长零余量,已修:模拟套件 2000ms、阈值 1000ms,变异检验确认仍有区分力)、FLAKY-004(`init.test.ts` 的 afterEach 清理临时目录偶发 `ENOTEMPTY`,已加 `maxRetries`;真实触发者未定)、FLAKY-005(B2「DISABLE 下不得起监听」全局探测 9081 端口,受并发 e2e 干扰,**未修**,处置方案已登记)。同族未修项(`qa-index` 两处与 `tools/workflow.test.ts` 一处窄余量计时断言——负载下未复现,按风险假设登记;161 个测试文件用系统临时目录且清理基本不带重试;B1/B2 用例每跑必留一个夹具目录)见观察名单各条。另登记 FLAKY-006(`test/dap.test.ts` 的 DAP-d 用例在不限 worker 的全量里超时——257 次串行请求共用默认的 10s 用例超时,单跑与 CI 口径全量均通过,未修)。
- **docs(reviews): 推送前置门禁修复批独立复审落档**——`docs/reviews/2026-11-25-ci-gates-fix.md`。
- **docs: `validate_scripts` 的旧表述订正（C-1 修复的连带）**:`AGENTS.md` §6(含 2026-08-01「漏报 else 缩进」教训的归因)与「MCP 工具验证规则」、`CLAUDE.md`「MCP 工具验证规则」、`godot-mcp-engine-quirks` 规则双副本(`.claude/rules/` 与 `src/tools/rule-templates.ts`)里「逐文件 parse、不抓块缩进、有盲区」的说法改为现状:逐脚本 `load()` 编译、能报 Parse Error(含块缩进),仍不等于项目级完整编译——autoload / class_name 在 headless 校验器里不可解析、按项目符号集过滤,全新项目需先导入,单次最多 50 个脚本,校验器没跑完时 `incomplete: true` 不算通过。2026-08-01 教训的根因订正为回归 `6177ddfc`,「改 addon 后必跑 `check:gdscript`」不变。逐处核对结论:README 与两份 skills 里没有这句旧说法,`docs/plans/` 下的历史计划保留当时的记录不改;清单里点名的 `godot-mcp-core.md`、`godot-mcp-workflow-verify.md` 也没有这句,未动。模板改动与版本 bump 同在本定版提交(`check-rules-version-bump` 的不变式)。
- **test(e2e): gut-shard 夹具在全新克隆里缺导入缓存时先导入一次**:`test/e2e-gut-shard.test.ts`(2026-11-12 反馈批 D6)依赖夹具 `test/fixtures/gut-shard-e2e` 的导入缓存(`.godot/` 被 gitignore)——主检出里早就有,全新克隆 / CI 没有;GUT 9.7.1 的 `gut_cmdln.gd` 启动时检查全部 `Gut*` class_name 是否已导入,缺缓存直接拒跑(`Some GUT class_names have not been imported… run godot --headless --import`),一条测试都不执行。2026-11-27 推送前在全新克隆里模拟 CI 时暴露:三条用例全红(`expected +0 to be 6` 等),该套 11-12 加入后还没在 CI 上跑过。修法:`beforeAll` 里检测 `.godot/global_script_class_cache.cfg` 缺失就先跑 `godot --headless --import --path <夹具>`,导入失败或缓存仍未生成则抛 `[D6-SETUP]` 明确报错(与 `data-import-integration` 的自预热同款)。红绿:提交 `18150660` 在全新克隆里不带修复 3 failed,带修复 3 passed 且缓存由测试自己生成。只改测试,不改产品代码。产品侧留一个可改进点:`run_tests` 遇到这类 GUT 拒跑时回的是 `total_tests: 0`、`exit_code: 0`,拒跑信息只在 `raw_output` 里。
- **test: CI `check` 任务在 Linux / UTC / 无显示器环境下的三条误红修复(2026-11-27 推送 0.41.2 后的首次 CI 运行 45932337441 暴露)**:三条都与 0.41.2 的内容无关,是用例加入后 CI 一直没跑过才没暴露;只改测试,不改产品代码。①`test/core/memory-guard-sample.test.ts`:`tzOffsetMin` 用 `toBe` 去比当场算出的 `-new Date().getTimezoneOffset()`——采样值经 JSON 写盘再读回,负零变成正零,`toBe`(Object.is)区分零的符号,进程时区为 UTC 时必红(`expected +0 to be -0`);零的符号没有语义,改为按值比较(`===`)。②`test/core/memory-guard-funnels.test.ts` 的 screenshot 漏斗「过态」:假进程只发一次 `close`,而 `captureScreenshot` 在没有产出文件时会重试(帧延迟翻倍;Linux 默认无头,之后还会再试一次窗口模式),重试拿到的仍是那个已经 `close` 的进程,只能等满 `timeout`(用例传 5 秒)——Windows 一次重试约 5 秒、压着用例 10 秒上限通过,CI(Linux)两次重试超过上限(`Test timed out in 10000ms`);改为后续每次 spawn 都给一个立刻正常退出的新进程,本机耗时 5007ms → 2ms。③`test/ui-token-e2e.test.ts` 的 pixel_verify 用例:自带的「capture 通道不可用」降级断言排在 `expect(r.isError).toBeFalsy()` 之后,而没有显示器的 CI 上 capture 失败走 `errorResult`(`isError=true`),走不到降级分支;降级判断改为 `r.isError || body.success !== true`,仍断言错误来自 capture 层(`像素截图|空白|capture|screenshot`)。**验证**:①本机 `TZ=UTC` 复现红,修复后绿;②本机耗时 5007ms → 2ms;③本机(有显示器)只能验证成功路径 9 passed,降级分支由 PR 的 CI 验证。同文件里另有两处同款「单次假进程 + 内部重试」的用例(`runGutProcess`、`spawnGodot` 的过态)在本机各耗时约 5 秒,CI 上未红,未动。
- **fix(scene): 还原点在同一毫秒内连续创建时,列表「新→旧」与清理「留最新」不确定**:`src/tools/scene/commit-restore.ts` 的 `createRestorePoint` 用 `Date.now()` 作时间戳,`listRestorePoints` 按 ts 降序排、`pruneRestorePoints` 按目录 mtime 排——同一毫秒内连续建点时排序键相等,先后退回目录枚举顺序(Linux 上是哈希序)。后果:`commit_restore_list` 可能旧的排在前面;超过保留上限时清理可能把更新的点当成最旧的删掉。2026-11-27 推送后 CI 的 `test/scene-commit-restore.test.ts` 随机红才暴露(两个还原点的 ID 同为 `1795750134361-…`)——本机文件操作慢、两次建点跨毫秒,一直没撞上。**修法**:①建点时间戳在进程内严格递增(`nextRestoreTs`:同一毫秒内后建的加 1,时钟回拨时只增不减);②列表与清理统一按 ts 降序、并列再比目录 mtime(兜住跨进程同一毫秒各建一点);清理不再只看 mtime——manifest 损坏或缺 ts 的点以 mtime 代入,没有 manifest 的目录照旧不参与清理。**回归**:`test/scene-commit-restore.test.ts` 新增两例(固定时钟并控制 ID 的随机段:列表新→旧;前 10 个目录 mtime 抹平后建第 11 个,被删的必须是最旧的),修复前 2 failed,修复后通过。写用例时踩到的坑:用 `Math.random` 的 mock 控制 ID 后缀,取值要落在 6 位 base36 格子的正中——`toString(36)` 输出的是最短可还原表示,贴边的值会变成 `0.000000zzz…`,截 6 位后互相撞车。
- **chore(release): 版本四件套 0.41.1→0.41.2(patch)**:`package.json` 版本经 `npm run version-sync` 同步到 A 类 6 文件(`manifest.json`、`addons/godot_mcp_server/plugin.cfg`、`server.json`、`Dockerfile`、`docs/使用指南.md`、`src/scripts/mcp_bridge.gd` 的 `BRIDGE_SCRIPT_VERSION`),CHANGELOG 定版段 + README 版本表行;`docs/capability-matrix.json` 与 `docs/tools` 46 个文档随版本重生成,差异只有版本行(工具数仍为 46,不增删工具/action)。锁文件 `package-lock.json` 未动——它的根版本自 0.39.0 起就不随定版同步,沿用既有做法,所以没有用会连带改写锁文件的 `npm version`;`README.en.md` 没有版本表,未动。**验证**:`npm run lint` 0 errors / 533 warnings(=上限),`tsc --noEmit`、`typecheck:helpers`、`npm run build` 通过;CI `check` 任务的静态门禁在本地逐项跑过,矩阵漂移、体积预算、工具数、SSOT 参数、e2e L2 覆盖、工具组、模块同步、命令文档漂移、GD 重复函数、契约、规则版本与内容同步、版本一致性、测试质量、协议版本、changelog 同步(STRICT)、路径覆盖均通过,生成物二次重生成无新差异。全量 `npx vitest run --maxWorkers=2` 两轮:第一轮只红 FLAKY-005 的 B2 用例(`test/e2e-bridge-port-linear-b1b2.test.ts`,9ms 即判 9081 可达;跑前 9081 无监听,单跑 2 passed,复发已记入观察名单),第二轮 `554 文件 538 passed / 16 skipped、8429 用例 8331 passed / 98 skipped / 0 failed`。GDScript 编译检查(真实 Godot 4.7.2)40 个文件 errors=0 / warnings=0。CI 的 `score:gate` 依赖带覆盖率的全量与 `npm audit`,本地没有重跑。本定版提交同时带上文的 docs 订正——规则模板改动须与版本 bump 同批,所以并进同一提交。订正部分的验证:规则相关定向测试 11 文件 119 例通过;CI `check` 的静态门禁除下述一项外逐项通过——`check-rules-version-bump` 比对的是工作区与 HEAD,在「版本已在 HEAD、模板改动还在工作区」的状态下必然报红,它守护的不变式(模板改动与版本 bump 同批)由本提交本身满足:相对父提交同时改了 `src/tools/rule-templates.ts` 与 `package.json` 的版本行。

## [0.41.1] - 2026-11-24

> 反馈批 20261122 八任务合版收口:清偿插件反馈库 2026-11-12~11-22 的一批反馈(9 个工作项覆盖 10 条反馈:11-12 / 11-14 / 11-18×6 / 11-20 / 11-22)。计划 v2.1 `docs/superpowers/plans/2026-11-22-feedback-batch-20261122.md`(经两轮独立审查 `docs/reviews/2026-11-22-feedback-batch-plan-review.md` + `docs/reviews/2026-11-24-feedback-batch-plan-review-r2.md` 修订而成)。不增删工具/action、不改 schema 键集;除下列**行为变化**外,其余改动是缺陷修复与守卫/可观测性增强。**反馈里的四处根因假设经代码求证后修正**(详见各条):11-22「跨 server 互杀」被代码排除、11-14「install 自动回写」找不到写入路径、11-18 help 条实际击穿的是三个工具、11-20「沙箱吞错后回执成功」被静态排除——修复策略是不预设根因,让错位可观测、可对账;其中两条(A 窗口消失的原因、mcp_bridge.gd 的真实写入者)至今未定位,反馈库只回标 upstream 不闭环。
>
> **行为变化(使用方须知)**:
>
> 1. **bridge 解析偏好本 server**:本 server 对某项目已有活实例时会一直连自己的实例,想调试同项目手动起的另一个实例要先 `stop_project`(Task 4)。
> 2. **`solve_from_current` 的 `viewport` 语义与全锚继承写盘**:`viewport` 应传场景根的运行时尺寸(不一定是项目视口);全锚中间层按它推导并写盘——此前这类节点不进写盘计划,根无布局行时一级全锚子还会被写成全零锚点(Task 7)。
> 3. **`extract_tree` 的 `draft_path` 接受项目相对路径**:不以 `res://` 开头时自动补前缀(此前 `INVALID_PARAMS`;Task 7)。
> 4. **`theme_create` 的 create 免 `scene_path`**:仅 extract 必填(此前 create 也要求;Task 7)。
> 5. **`game_bridge_install` 内容相同不再重写**:保 mtime(此前同内容重拷贝;Task 3)。
> 6. **`edit_script` 替换结果与原文相同时不再写盘**:回 no-change 文案(此前照常写盘并回 `replaced …`;Task 2)。
>
> ≠发版,npm publish/tag 待用户明确指令。触及 bridge 脚本(`src/scripts/mcp_bridge.gd`:心跳与 ping 的 `ownerPid`、`get_viewport_info` 三键;`BRIDGE_SCRIPT_VERSION` 由 version-sync 写入未手改)、工具回执面(`edit_script` / `game_bridge_install` / `run_project` / `game_query ping` / `ui_measure_layout` / `ui_import_prototype` / `extract_tree` / `theme_create` / `solve_from_current`)与规则文档双副本(bridge.md「坐标系」条补换算说明),版本四件套 0.41.0→0.41.1(patch:未增删工具/action,46 工具 279 action 计数不变);`docs/tools` 46 个文档随版本重生成,顺带清掉自 0.38.0 起的页脚存量漂移与 `godot_get_context` 描述行漂移([0.41.0] 段曾声明不在那批处理)。

- **fix(dispatcher): help/debug/engine 进免注入名单 + 注册表级不变量测试 + dispatcher 级回归(Task 1,commits d8a90431+6cbe2018+9b1473d4)**:三者 inputSchema 都未声明 `project_path`,而 dispatcher(`src/core/ToolDispatcher.ts:347`)对名单外工具一律注入该键,随后被 `validateArgs` 的未知参数检查以「未知参数: project_path」拒掉——`help`(工具自文档/纠错入口)整体不可用。**根因修正:坏的是三个工具,不是一个**——`debug`、`engine` 同类击穿(名单外未声明该键的工具恰好只有这三个;三者的 handler 与 editor 转发路径都不读 `project_path`,`skipProjectPath` 全仓唯一消费点就是注入点)。修法走既有机制:三者进 `NO_PROJECT_PATH_TOOLS`(`src/core/tool-registry.ts`),dispatcher 不再注入。**未知参数检查未放宽**:显式传 `project_path` 仍按 P8 拒绝,与 `docs`/`manage_tools` 等既有免注入工具一致(被拒方案:把 `project_path` 加进 `DISPATCHER_COMMON_KEYS`——所有工具对显式传入的该键都放宽,且注入仍在,非 Godot 目录下照样报 project_path is required)。新增注册表级不变量测试 `test/core/project-path-injection-invariant.test.ts`:名单外每个工具的 inputSchema 必须声明 `project_path`(防再漏;带「注册表非空」前置断言防空转通过),另一例钉住未知参数检查不因本修复放宽。**行为注记**:`debug` 的写动作(断点)在无可解析项目时「成功且不落审计行」——这是 `ToolDispatcher.ts:708-711` 既有的审计归属语义(活跃项目 → `resolveProjectPath()` → 都解析不到则不落行),对所有免注入工具一视同仁,非本批引入。**验证边界**:单元层(名单成员 / 注册表不变量)之外,终审修复波补了 dispatcher 级回归 `test/core/ToolDispatcher.no-project-path.test.ts`(commit 9b1473d4):注册表与 dispatcher 用真身、只接管默认项目解析,在「无可解析项目」与「有可解析项目」两行上下文下各调三者(只传 schema 必填参数),断言不以 `project_path` 被拒且到达 handler——把三者临时移出名单,6 例全红(分别落在 `project_path is required` 与「未知参数: project_path」两种原始失败形态)。editor 模式下 `debug`/`engine` 经 dispatcher 转发到编辑器插件仍无真编辑器 e2e。
- **fix(edit-script): 假成功守卫三件套——no-change 显式文案 / 成功回执附 UTF-8 字节数 / 回滚写补回读(Task 2,commits aa88130e+003a8349)**:`src/tools/script/edit.ts`。①**no-change 守卫**:三条成功路径(replace-all / 单次 / 行号)在算出落盘内容之后、沙箱扫描之前,落盘内容与原文逐字相同则不写盘、不校验,回 `No change made to <path>: … (nothing written).`(行号路径带行号区间)——此前照常写盘并回 `replaced …`,调用方分不清「写了」与「没写」。②**成功回执附字节数**:三条路径的成功主句在既有括注之后追加 `(N bytes written)`,`N = Buffer.byteLength(落盘内容, 'utf8')`(UTF-8 字节,非 UTF-16 码元);复发时拿它与 `git diff` 对账,可区分「没写」与「写了又被盖」。③**回滚写补回读**(探查中发现的真缺口):新增 `rollbackReadbackMessage`,GD 与 C# 两处回滚写之后读盘比对;盘上内容不等于原文(或读盘失败)时不再谎称 `Original file restored`,改报 `⚠️ CRITICAL: rollback write mismatch!`(对外 `isError:true` + `EDIT_REVERTED`),GD 路径附导致回滚的 `Parse errors:` 明细(与同函数既有「回滚失败」分支同格式;C# 路径对齐其既有回滚失败分支,不附 build 输出)。**根因修正两条**:(a) 反馈推断「沙箱拒绝但回执成功、错误被吞」被代码静态排除——三条写盘路径的沙箱扫描都在 `writeFileAtomic` 之前短路返回 `SANDBOX_VIOLATION`,写后回读 `verifyWriteResult` 无条件挂在写盘之后;「同参数两次结果不同」指向环境态(多 MCP server 进程并存 / 多 worktree 同路径文件)。(b) 另记一条可能的外部覆盖:`checkTextResourceGuard` 只在 editor 模式接线(`ToolDispatcher.ts:1161-1167`,headless 不注入),headless 改盘后若编辑器持有该脚本的脏缓冲,后续保存会把旧内容写回——与「回执成功、随后 git diff 为空」的形态吻合。故本任务不预设根因。测试:`test/script-editing-mock.test.js` +7(四条守卫用例 + replace-all 的 no-change、replace-all 与行号路径的字节数括注——字节数以落盘后 `statSync(文件).size` 为断言);既有 C# 回滚用例 `test/script-csharp.test.ts` 现经新增回读。**边界**:no-change 守卫在沙箱扫描之前,「search 与 replace 相同且都含危险模式」的编辑此前被 `SANDBOX_VIOLATION` 拒、现在回 No change(盘上无新增内容,与 D3「只扫增量」同理);行尾符混用的文件「相同替换」会因落盘内容被归一化而不等于原文,照常写盘并报字节数。
- **fix(bridge): game_bridge_install 内容相同跳过重写 + 每次 install 输出决策日志(Task 3,commits 33e32234+f525d1c7)**:`src/tools/game-bridge.ts`。①目标 `mcp_bridge.gd` 已存在且与包内版本逐字相同时不再 `copyFileSync`(此前同内容重拷贝只刷新 mtime),`scriptNote` 置 `existing mcp_bridge.gd identical to bundled version — skipped write (mtime preserved)`(该分支响应文案随之变化,全仓无整串消费方);其余三个分支的写盘行为不变(目标不存在 → 拷贝 / 内容不同 + force → 覆盖 / 内容不同 + 无 force → 保持)。②决策日志:拷贝段之后单个 `console.error` 调用点向 stderr 输出恰好一行 `BRIDGE-INSTALL decision=<installed|overwritten|kept|identical> force=<true|false> bundled=<版本|none> project=<版本|none> project_path=<项目路径>`——`project=` 取 install **动手前**项目内的版本(installed → none、overwritten → 被覆盖的旧版本);版本经新增 `bridgeScriptVersionOrNone` 取自 `extractBridgeScriptVersion`。有意直写 stderr 不走 `getLogger()`(logger 会双写 `~/.godot-mcp/logs` 的 JSONL 且受级别过滤),不进审计通道。**「每次」的口径**:每次**到达拷贝段**的 install——参数校验抛错、包内脚本缺失、`project.godot` 缺失三个早退出口不碰盘、不留行。**根因修正**:反馈称「headless 直跑时插件自动回写项目根 mcp_bridge.gd(版本升级触发)」——代码侧 TS 唯一写入点就是本工具,内容不同时只有显式 `force: true` 才覆盖,全仓自动调用点(qa runner / CLI bridge-session)都不传 force,GD 侧没有任何写 `mcp_bridge.gd` 的代码;现场侧 wt-godot 现库该文件仍为 0.36.2 且干净。**真实写入者未定位**——本任务是卫生改进 + 可观测性,不是 11-14 条的解;复发时在 MCP server 的 stderr 里检索 `BRIDGE-INSTALL` 行即可判断 install 是否写过、写了什么。测试:`test/game-bridge-autoload-key.test.ts` +5(mtime 钉到 2 分钟前断言不变 / 每次 install 恰好一行 / kept·overwritten·identical 三种决策整行精确相等)。
- **fix(bridge): registry owner 归属 + 解析偏好本 server + ping 归属注解 + run 响应被杀尾注(Task 4,commits 759dc487+1dc6fdc8+3eacf8fc)**:①**归属注入**——`run_project` 两处 spawn 的 env 叠加 `GODOT_MCP_BRIDGE_OWNER_PID: String(process.pid)`(命中 `buildSafeEnv` 的 `GODOT_MCP_BRIDGE_` 透传前缀,白名单不动;`src/tools/runtime.ts`)。②**归属透出**——`src/scripts/mcp_bridge.gd` 新增 `_owner_pid()`,心跳条目与 ping 响应在值 >0 时写 `"ownerPid"` 键(手动起的游戏、旧 server 不写;真机 Godot 4.7.2 加载探针:未注入 → 0、`4242` → 4242、非数字 → 0,均无 Parse/SCRIPT ERROR)。③**解析偏好本 server**——`resolveBridgePort`(`src/core/bridge-client.ts`)在既有过滤(项目路径归一/新鲜度/失败记忆)之后双轨维护「全部新鲜条目的最优」与「`ownerPid === process.pid` 子集的最优」,同一份比较规则(`isNewer`:lastSeen 新者胜、平票高 pid 胜——原内联比较提成函数,逐字等价);返回顺序 `ownBest → best → 窗口扫描`,无 owner 条目时回落现行为;端口覆盖早退保持最先。④**ping 归属注解**——纯函数 `annotatePingOwner`:`ownerPid` 为正整数且 ≠ 本 server pid 时附 `ownerNote`(`instance owned by another MCP server (pid N) — this server did not start it; queries may hit a game another session launched`),`game_query` 的 ping 直连路径在版本注解之后套用。⑤**被杀尾注**——`run_project` 四条成功响应共用的 `sessionNote` 末尾追加 ` (killed previous instance pid: N[,M])`(文本尾注,非结构化字段;`(N sessions running)` 在前),没杀不追加,四条前缀契约不动。**杀旧之后的失败出口同样带尾注**(终审 M-3,commit 3eacf8fc):`killedNote` 在停旧段之后算好,五个失败出口(槽位 busy / 内存守卫拒绝 / profiler 端口绑定失败 / spawn 同步抛 / bridge 未就绪)的响应尾部也追加同一尾注——旧窗口已被本次调用杀掉而错误响应里没说,正是 11-22「窗口消失」反馈的形态;没杀旧实例时为空串,失败文案零变化,`Error:` 前缀与 isError 判定不受影响(尾注只追加在最尾部)。**尾注的准确边界**:只记本次 run 真正发信号去杀的实例(入列判据 `!killed && exitCode === null`,与 `killProcess` 的早退条件严格互补)——`close` 事件未送达的已退出实例不记;Windows 上 `stop_project` 的 kill 在途时仍可能附尾注(该分支走 taskkill 不置 `killed` 标志,本次 run 确实又发了一次杀);进程已在操作系统层退出而 Node 尚未派发 exit 的事件循环粒度窗口不可消。**必须知情的行为变化**:本 server 对某项目已有活实例时会一直连自己的实例——想调试同项目手动起的另一个实例要先 `stop_project`(此情形 ping 无 `ownerNote`,因为打到的确实是本 server 起的实例);实例被硬杀时靠既有失败记忆(ECONNREFUSED → 端口拉黑 60s)回落。**根因修正**:反馈根因①「run 先停旧按 project_path 跨 MCP server 全局判定」被代码排除——停旧段只读 `getRunSessionProc`,会话桶是模块级进程内存 Map,B server 查不到 A spawn 的实例;唯一跨进程扫描通道 `GODOT_MCP_STARTUP_CLEANUP` 默认关;memory-guard 的共享租约账本不构成例外(单进程预算杀与整机驱逐候选都按 `serverPid === process.pid` 过滤)。A 窗口消失的原因**未定位**(反馈同时记载 A 侧门禁偶发挂、B 侧 8 实例并发);确定性缺口是**归属不可见**——registry 条目无 owner 字段,解析按「最新 lastSeen 胜出」,B 会话 8 实例注册后 A 的 ping 会被吸到更新的条目。**边界声明**:(a) owner 偏好只对已写心跳的条目生效;`isBridgeReady` 只做 auth 探测、不核对 `ping.pid` 与 `proc.pid`,`run_project` 之后、本实例首个心跳落地之前,仍可能命中他人同项目的实例。(b) 反馈建议②里的「`get_debug_output` 响应透出 owner」不做:它读的是本 server 的会话桶,不存在连到他人实例的问题。(c) 反馈建议③要的是结构化的 `killed_previous_instances: [pid,...]`,本批落成文本尾注——四条响应是纯文本前缀契约。(d) 反馈建议④「实例意外死亡时提供可查询信号」不另做:既有 `get_debug_output` 的 `last_finished_run` 快照已覆盖「死后仍可读输出」。其他观察:pid 复用——新 server 复用已退出 server 的 pid 时会把它遗留的条目当自己的(按自己的实例对待,无破坏性);`bridgeErrorText` 的 -32601 探测 ping 拿到 `ownerPid` 只取版本告警(连到他人实例且命令不存在时只见「版本过旧」)。测试:registry 偏好两例 + 本 server 条目失败回落一例(回归护栏)/ `annotatePingOwner` 三例 / ping 接线一例 / spawn env 注入一例 / 五轮 run 四条前缀 + 尾注 / 「旧实例已退出(close 未送达)→ 再 run 不附尾注」表驱动两例 + 「close 已送达 → 无尾注」对照一例 / GD 源码契约三例(`test/bridge-feedback-batch-20261122-contract.test.ts`,新建;终审修复波给 `_cmd_ping` 一例补 `if owner_pid > 0:` 门控断言)/ 杀旧之后五个失败出口的尾注各一例 + 首跑失败文案零变化对照三例(终审修复波)。
- **fix(ui): 空根/塌 0 双守卫——measure 链塌 0 抑制 quality/order、import 链塌 0 追加 build_warning(Task 5,commits e2bee781+1bf08c1c)**:`src/tools/ui/quality-check.ts` 导出 `isCollapsedMeasure(nodes)`——节点数 >0 且满足任一即判塌 0:① 每个节点 rect 的 w 或 h ≤0(整树退化);② **被测清单的首节点**(被测子树根;measure 输出是文档序前序遍历,`nodes[0]` 即它)w 或 h ≤0,**且**存在带非零锚点的非根节点(`anchors` 的 left/right/top/bottom 任一 ≠ 0;`anchors` 缺失时保守视为带)。空数组 → false。**为什么要有第二支(引擎事实)**:Control 有 minimum_size 钳制——空根(0×0 的 Control 根)下带文字的 `Label("英雄名称")` 是 64×23、`Button("OK")` 是 31×31,**并不塌 0**(全分支终审的 Godot 4.7.2 无窗口探针实测;终审修复波用真实 executor 复测一致)。于是「空根 + 原型里有文字或按钮」——两条反馈的常见形态——下只认全 0 节点的首版判据不成立:既没有 collapsed 提示,报告照旧产出假发现(lane 0 的「多数派共享 right/bottom/center 对齐线」、「Label 溢出 0×0 父」的 out_of_bounds 等)。零尺寸根下带锚点的节点丢掉了比例几何(尺寸要么是 0、要么只是最小尺寸钳制的值,位置只剩 offset),读数不可信,这是第二支的依据;**锚点合取是为了不误伤**——纯 offset 绝对定位(锚点全 0)的子节点在零尺寸根下读数仍然可信(位置与尺寸就是 offset),根自己有尺寸时后代退化是合法的零尺寸中间层,两者都不触发。**measure 链**(`ui_measure_layout`,`src/tools/ui/index.ts`):塌 0 时不出 `quality`/`order` 报告,顶层 `warnings` 追加一行 `measure collapsed (every node is 0-sized, or the measured root has zero size so anchored nodes lose their proportional geometry) — order/quality reports suppressed; check the mount parent size`。**import 链**(`ui_import_prototype`):塌 0 时 `build_warnings` 追加 `measure collapsed: the mount parent measured zero-sized (or all imported nodes measured 0-sized) — anchored nodes cannot be laid out (empty Control root). Fix the parent size (e.g. offset_right/offset_bottom = viewport) or import under a sized parent; layout_verify is unreliable for this run`,quality/order 不挂。**只压制推导,不压制事实**——rect 清单与 `layout_verify` 照常输出(用户仍能看到塌 0 本身)。**`stalled`(布局未收敛)时不追加塌 0 行**,两条链路对称(`stalled !== true && collapsed` 才追加):塌 0 行含「挂载父零尺寸」的推断,stalled 时全 0 快照可能只是尚未完成首次布局,与 D8「stalled 时不出判定只报 stalled」同口径。**不做**「自动写入 viewport 尺寸 offset」(修在场景侧:给挂载父补尺寸,或挂到有尺寸的父下)。测试:`test/ui-quality-check.test.ts`(纯函数四例 + 两链接线 + 两条「塌 0 叠加 stalled → 不追加」门控回归;终审修复波补第二支的纯函数四例与两链接线,含「纯 offset 不触发」「根有尺寸不触发」两条护栏并做变异验证)。**真机验证**(终审修复波,Godot 4.7.2 headless measure,走真实 executor):空 Control 根 + 全锚 Panel + 带文字 Label + 带文字 Button → collapsed 提示在位、quality/order 不挂、节点清单仍在(实测 Label 64×23、Button 31×31);根加尺寸(800×480)与「根不设尺寸、子节点全部纯 offset」两个对照均不触发。此前只有「守卫不误触发」一个方向的真机证据。
- **fix(bridge): get_viewport_info 附 DPI 诊断字段 + 规则双副本换算说明 + 版本 0.41.1(Task 6,commit 9ef6b697)**:`_cmd_get_viewport_info`(`src/scripts/mcp_bridge.gd`)在既有 `size` 之外新增三键——`content_scale_factor`(float)、`window_size`(`{x,y}`,窗口像素)、`scale_hint`(字符串:`window {W}x{H}px / viewport {w}x{h} → inject coords = logical * window_size/size ({ratio})`,ratio 三位小数)。降级:`get_window()` 为 null 时省略后两键;视口尺寸任一维 ≤0 时省略 `scale_hint`。**两条使用须知**:(1) **`scale_hint` 的倍率取 x 轴(`window_size.x / size.x`),仅窗口与视口宽高比一致时成立**——DPI 等比缩放(常见场景)x/y 倍率相同;宽高比不同时(如 `keep` 模式带黑边)它对两轴都不是正确乘数,**以 `window_size`/`size` 为准**按轴自行换算。(2) 「视口」缩放模式(`CONTENT_SCALE_MODE_VIEWPORT`)下 `content_scale_factor` 恒为 1.0(缩放体现在视口尺寸变小上)——只看第一个键判断不了 DPI 缩放,有效诊断是 `window_size` 与 `scale_hint`。规则双副本(`src/tools/rule-templates.ts` + `.claude/rules/godot-mcp-bridge.md`)「坐标系＝窗口像素」条末补一句换算说明(`STRICT=1 check:rules-sync` 一致;规则模板变更与版本 bump 同一提交)。**版本四件套 0.41.0→0.41.1**:package.json + version-sync 六 A 类文件(manifest/plugin.cfg/server.json/Dockerfile/使用指南/`BRIDGE_SCRIPT_VERSION`——由 version-sync 写入未手改);`docs/capability-matrix.json` 仅版本字段,`docs/tools` 46 个文档随版本重生成(带入自 0.38.0 起未随版本重生成的页脚存量漂移,与 `godot_get_context.md` 描述行漂移)。**`send_mouse_click` 坐标自动归一化 deferred**(前置条件:e2e fixture 补「Windows DPI 缩放窗口」用例——现有 e2e 在无缩放窗口下两空间重合,假绿)。验证:契约用例 4/4 RED→GREEN;真机无窗口加载探针(Godot 4.7.2 默认 + 缩放变体、4.5.1)整脚本编译通过、三键在位、倍率 1.000/2.400(800×480 视口 / 1920×1080 窗口);未做带窗口的真机 DPI 验证。
- **fix(ui): 三条 UI 小修——draft_path 相对路径自动补 `res://` / theme_create 的 create 免 `scene_path` / solve_from_current 全锚继承(Task 7,commits 119be78c+3baa0587+c6ad5838)**:①**`extract_tree` 的 `draft_path`**:新增纯函数 `normalizeDraftResPath`(`src/tools/ui/ui-extract.ts`)——不以 `res://` 开头的项目相对路径(如 `tmp/b1_assets/_draft.tres`)自动补 `res://`(此前多级相对路径被误判 `path traversal`);落盘脚本与 `persist.path` 回执**同用归一值**。拒绝面不变:`..` 段、URL 编码的穿越(`tmp/%2e%2e/x.tres`,由调用处既有 `sanitizeResPath` 迭代解码后拦)、反斜杠、绝对路径与盘符路径仍 `INVALID_PARAMS`,文案统一 `draft_path 非法: …`;空白串等同未提供。②**`theme_create` 的 create 免 `scene_path`**(仅 extract 必填):`genThemeCreateScript(scenePath | null, …)` 的场景加载守卫按 action 分支,create 产物不含 `if not _mcp_load_scene(`(守卫缺席时函数体首行紧贴;有 `scene_path` 时产物逐字节不变——45 组输入新旧生成器对照);handler 仅在 extract 缺 `scene_path` 时报 `scene_path is required for theme_create (extract)`;schema 描述末尾补 `;theme_create 仅 extract 必填`(消 SSOT 漂移,生成物随动)。③**`solve_from_current` 全锚继承**(`src/tools/ui/anchor-rebase.ts`):传 `viewport` 时,「父=场景根」的全锚 `(0,1,0,1)` 零 offset 节点在根尺寸不可解或非正时以 `viewport` 作父尺寸走既有 float32 公式,子节点随后按文档序正常求解,多层全锚链自然传递;不传 `viewport` 时结果与改动前逐字节相同(20 场景 × 6 调用形态新旧对照)。**顺带修掉既有缺陷**:根无布局行时,一级全锚子此前被以视口求解成**全零锚点**并落盘(`dry_run=false` 时布局塌掉)——成因是边距按退化的 0×0 根尺寸算成 `{0,0,0,0}` 进了边距表,⑤ 步兜底对它放行;现保持全锚、子树按 `viewport` 求解。**继承规则的适用范围**(只对两类根生效——根 offsets 全 0 且 anchors 全 0 或全锚):「根没有授权自身尺寸」(无布局行或显式 0×0 行:Godot 4 的 Control 缺省 anchors/offsets 全 0,构造尺寸 0×0,运行时尺寸由宿主/脚本决定)或「根全锚且 offset 全 0」(构造尺寸即视口);根自身内缩锚定、根全锚带非零 offset、其他非零锚保持诚实 skip(以视口求解其子树写盘即偏移)。**必须知情的语义**:对没有授权自身尺寸的根,`viewport` 被当作**根的运行时尺寸**——这是调用方的断言而非几何事实;`solve_from_current` 的 `viewport` 应传**场景根的运行时尺寸**(页被宿主摆进非视口尺寸的内容区时不是项目视口),不等时子树写盘后偏移(全锚节点自身不受影响;靠写后 measure 的 `compareBaseline` 0 容差比对暴露,**不是自动门禁**——`viewport` 的 schema 描述仍是「须与项目视口一致」,本批未改)。测试:`test/ui-extract-draft-path.test.ts`(新建)+ 五个既有文件,新增 14 例(4 条 RED + 回归守护锚 + 根形态表驱动四例);生成物 `docs/capability-matrix.{json,md}` + `docs/tools/ui.md` 随 schema 描述重生成。
- **已知问题(既有,未在本批处理)**:
  1. `src/core/bridge-client.ts` 按 TCP 分块各自解码 UTF-8(`buffer += data.toString()`,没有 `setEncoding`):多字节字符跨块时解成替换符;`\n` 不会出现在多字节序列内,JSON 结构不受影响,只是响应里的中文字符串偶发乱码(暴露面以中文节点名/错误串为主)。修法候选 `sock.setEncoding('utf8')`。
  2. `solve_from_current`:根无布局行(或显式 0×0)又传了 `viewport` 时,除全锚零 offset 外的**任何非零锚一级子节点**都会按退化的 0×0 父尺寸求解并写出错误锚点——部分锚形态写错锚、宽度/高度塌掉(锚点非负),全锚带 offset 写负锚点。(终审探针发现,终审修复波探针复现,视口 800×480:顶栏 `anchors_preset=10`、`offset_bottom=40` 被写成 `anchors=(0,0,0,0.0833)`,运行时右边 = 0、宽度塌掉;左宽 `anchors_preset=12` 的 `anchor_bottom` 被写成 0、高度塌掉;右下角按钮与居中面板的四锚被写成负值或正负混合、位置错;全锚带 `offset_bottom=-40` 写出 `anchor_bottom=-0.0833`。不传 `viewport` 时这些节点仍诚实 skip。)成因与本批修掉的既有缺陷同构——⑤ 步的边距表对「父尺寸条目存在但非正、边距已按 0×0 退化算出」的条目没有防线;本批的全锚继承规则只覆盖 offset 全 0 的节点,其余形态改动前后一致。代码修复排下一批。
- **Deferred(本批明确不做,登记防丢失)**:
  1. **ALLOWED_PROJECT_PATHS git commondir 放行**(11-20 建议⑤)——结构性改动(worktree 形态识别),需独立设计讨论;短期判例已沉淀(固定路径 worktree 可预配)。
  2. **send_mouse_click 坐标自动归一化**(11-12 建议①)——前置条件:e2e fixture 补「Windows DPI 缩放窗口」用例。
  3. **send_key/send_drag/send_text flush 接入**(低优)。
  4. **30s 硬超时根因**——已 env 可配,根因待重启宿主定谳(11-11 条 round-2 结论)。
  5. **宿主工具索引升级后不刷新的文档化**(11-18 附带发现)——非本仓代码缺陷,落点(README 升级说明 / CHANGELOG)待定。
- **docs+chore(release): CHANGELOG 定版 + README 版本行 + 反馈库回标 + 全量门禁(Task 8,本笔)**:①CHANGELOG:`[Unreleased]` 的「反馈批 Task 4(挂起)落地后随下版发布」回标「已收口」移出遗留清单(其余挂账保留)+ 本定版段。②README 版本表 v0.41.1 行。③反馈库(`D:\workspace\Obsidian\GodotMCP\插件反馈与改进建议.md`,仓外)逐条回标并互链开发日志。门禁(CI 同款清单逐条实跑):全量 vitest 8254 passed / 0 failed / 98 skipped(549 文件;首跑因冷导入缓存 3 例红,补齐后复跑绿)、lint 533 warnings / 0 errors(基线持平)、`tsc --noEmit` 与 `typecheck:helpers` 零错、`check:gdscript` errors=0 warnings=0、score:gate 94.8 通过(CI 口径)、生成物漂移门禁无差异;**既有红灯** `check:test-quality`(弱断言 911 > 上限 860,与 master 持平,本批未抬高)。

## [0.41.0] - 2026-11-23

> memory-guard 四期(采样落盘 + 档位回看判定标准 + 只读分析工具)八任务合版收口:治「档位/阈值校准没有数据可依据——面板是运行时查询查完即散,MEMGUARD 杀事件只在 stderr 与 console.error」。前置:三期 0.40.0(`9cac529b`)+ 同日清债批 0.40.1(`e90c476b`,终审 Minor-1/Minor-2/Deferred #9 flaky 观察名单)。三件事:①杀事件入既有审计通道(清偿二期 Task 3 终审 deferred M-3 / T3-M-3);②采样落盘——治理面事件追加到独立采样 JSONL(机器级单文件,复用既有轮转机制);③档位回看判定标准成文(「什么数据表现 → 触发什么调整动作 → 攒多少数据才动手」)配只读分析工具。设计 v2 `docs/superpowers/specs/2026-11-23-memory-guard-p4-design.md`,判定标准永久落档 `docs/memory-guard-lookback.md`(设计文档字面与实现不一致处以该文档为准)。**采样纯观察面旁挂,不动治理行为本身**:写盘 fail-open,绝不因采样炸 spawn/驱逐路径;工具只出建议不自动调档。≠发版,npm publish/tag 待用户明确指令。无工具面变更(capability-matrix 仅版本字段机械重生成——工具与 action 计数不变;`docs/tools` 页脚存量漂移自 0.38.0 起未随版本重生成,不在本批处理);触及规则文档双副本,版本 bump 四件套 0.40.1→0.41.0(新功能批次 minor)。

- **feat(core): memSample 采样单点——公共壳/server_start 惰性首发/fail-open/双开关/0600/测试隔离(Task 1,commits 4b46ac74+4fc15bef)**:`src/core/memory-guard.ts` 模块尾部新增内聚采样区——`memSample(event, fields, snap?)` 同步签名、内部 fire-and-forget,公共壳自动拼 `ts/v/event/serverPid + fields + machine + pressure`(after-state)。**双开关短路在文件不创建级别**(不 mkdir 不 append):`GODOT_MCP_MEMORY_GUARD=0`(治理整体旁路)与 `GODOT_MCP_MEM_SAMPLE=0/false`(仅关采样,实时读不缓存);路径 env `GODOT_MCP_MEM_SAMPLE_FILE` 优先,默认 `~/.godot-mcp/memory-guard-events.jsonl`;`appendFile` mode 0600(对齐 user-settings.ts settings 先例)。**server_start 惰性首发**:进程内首个事件 append 前自动先落一行全部阈值/档位/系数快照(pkgVersion/thresholds/declaredMB 四档/killFactor 四档/pollSeconds/tzOffsetMin)——历史数据按事件时刻阈值判定,不按分析时的当前 env;killFactor/pollSeconds 硬编码复制不 import(watchdog 已 import 本模块,反向成环);killFactor 经 Task 6 机械比对测试防漂移(三方相等),pollSeconds 是函数、同式复制、仅注释登记(终审 Minor-3 措辞精度)。`snap` 语义:null 显式 `machine:null`/对象序列化/缺省只读 `_snapshotCache`(**绝不新起 PowerShell**——同步 2×5s 超时打脸「延迟零感知」)。fail-open:`mkdir → appendFile` 任一步失败 `warnSampleFailOnce`(同因去重,首次一行 console.error),绝不抛(未处理 rejection 在 Node 20 崩进程)。实现中抓到并修复的真 bug:首版每行独立 fire-and-forget,libuv 线程池完成序不确定致**行序颠倒**(连跑回归抓到 server_start 与首事件行互换)——改模块级 `_sampleAppendChain` 串行链(每段自带 catch,单段失败不阻断后续段),行序=调用序,连跑 5 轮零复现。测试隔离:`test/setup.js` 把 `GODOT_MCP_MEM_SAMPLE_FILE` 统一重定向到 mkdtemp tmp(照 `GODOT_MCP_AUDIT_EXTERNAL_DIR`/`GODOT_MCP_BRIDGE_REGISTRY_DIR` 先例),guard-on 测试不写真实 home。审查 Important-1(4fc15bef):5 个新增模块级变量逐个点名登记 `test/regression/defects.ts` module-level-mutable-state baseline 110→115(`_sampleWarnedOnce`/`_serverStartLogged`/`_sampleAppendCount`/`_lastSizeCheckAt`/`_sampleAppendChain`)。测试:`test/core/memory-guard-sample.test.ts`(新建)。
- **feat(core): 准入/生命周期五事件接线——lease_acquired/spawn_started/spawn_reject(check 序号)/idle_reap/exit_reap(Task 2,commit dff06a07)**:调用点一行式 bare memSample(不包 try/catch,内部 fail-open)。`lease_acquired`(acquireLease 成功,declaredMB;准入成功≠进程起来,此时无 `pid` 键)、`spawn_started`(bindLeasePid,pid=进程身份确立点)、`spawn_reject`(四查各自 denial return 前,`check` 序号 ⓪=0/水位=1/预算=2/实例=3——⓪与①共用 MEMGUARD_LOW_WATER,check 是唯一区分;leaseId 拒绝时未生成则字段整个缺席;thresholds 契约 查⓪ `{softMB}`/查① `{minFreeMB}`/查② `{budgetPct, usedMB}`/查③ `{maxInstances}`)、`idle_reap`(scanIdleSessions 回收链之后)、`exit_reap`(gracefulReapSessions 收尾)。M3 坑防线:aliveMs 的 processStartTime 在回收链**之前**捕获(clearRunSession 归零它)。**计划已裁定偏离**:无 `spawn_failed` 事件——失败数由分析端 `lease_acquired − spawn_started` 差值推导。**import 路径偏离**:exit-watchdog 的 memSample 走 session-idle-timer 透传而非直连 `./memory-guard.js`——三期正交性源码锚测试断言 exit-watchdog.ts 不含该 import 字符串,直连会破坏既有 270 行正交性测试(约束层级「既有测试零破坏」>「import 路径字面」),零新增依赖边。测试:⑥⑦ describe 9 用例(含 editor exemptChecks → machine:null 且 psRunner 零调用)。
- **feat(core): pressure_change 全 4 切换 + watchdog 降级/恢复事件接线(Task 3,commit 43ba8167)**:`updatePressureState` 四处切换点各加一行 bare memSample——hard→pressure 降级(两级恢复第一级)/任意→hard(0s 宽限)/normal→pressure(30s 去抖满)/pressure→normal(5min 恢复满),均 `from`/`to`;guard=0 早退先于一切切换判定,零事件。`buildSampleLine` 壳对 pressure_change 条件省略 `pressure` 键(from/to 即切换前后态,第三个「切换后态」键与 to 同值有歧义——分析端接口契约)。mem-watchdog:`noteDegrade` 在 `=== DEGRADE_THRESHOLD`(退避真正触发点,与 warn 同款只记一次)落 `watchdog_degraded{consecutiveRounds}`;恢复点仅此前已降级(≥3)后的首轮拿到读数才落 `watchdog_recovered`。测试:⑧⑨ describe 8 用例(⑨ 用 memory-guard 部分 mock 驱动非 Windows 恒空的 RSS 通道)。
- **feat(core): rss_sample 五策略采样 + kill 三事件采样行 + final sample(Task 4,commit 5cb90ea3)**:`pollOnce` 新增策略采样——①**首采必落**(bind 后首个拿到读数的轮,治短命作业 0 样本)②时间驱动 60s(`RSS_SAMPLE_INTERVAL_MS`,非轮次计数,POLL_SECONDS 改动不漂)③长活 >1h 降频 300s(锚 `MemLease.startedAt` 既有字段)④压力态恢复 60s 档(长活降频收回,不加密到每轮);kill 轮的读数由 kill 事件行携带,本轮已释放租约不采。kill 三事件采样行:`budget_kill`(rssBytes=杀时读数/budgetBytes=声明×系数/killFactor)、`evict`(ratio/reason='hard'/rssBytes=推算读数 ratio×声明,无 killFactor)、`evict_exhausted`{envExempted}——被杀进程的读数喂 per-process max(右删失下界 vs 峰值证据)。final sample:`releaseLease` 查 `_lastRssByPid`(watchdog 轮询读数表,表本体在 memory-guard 防 watchdog 反向 import 成环;读后即删防 pid 复用误关联)有读数补一行 rss_sample——短命进程末值,零 PowerShell 成本。**终审修复(Important-1)**:读数表改为按 leaseId 键的快照 `_lastRssByLease`(值含 pid/kind/project/declaredMB/rssBytes/at),`releaseLease` 在任何账本查找之前按 leaseId 取快照落 final 行——原实现经 `listActiveLeases` 找租约,自然退出路径(进程已死,读时清理先行把租约移出账本)整段跳过、pid 键条目永不删除;快照按 at 10min TTL 惰性清理保有界,测试补「释放时 pid 已死仍落 final 行」与 TTL 用例。`buildSampleLine` 对 rss_sample 省略 machine 键(高频行省 20-30% 体积),pressure 键保留。defects baseline 115→118(点名 `_lastRssByPid`/`_sampledOnce`/`_lastSampleAt`)。测试:⑩ describe 8 用例(⑤⑥ Windows-only)。
- **feat(core): rotateIfNeeded 参数化 + 采样轮转 8MB×4 + 杀事件入 machine-audit——T3-M-3 清偿(Task 5,commit b7b466e4)**:①`src/core/audit-log.ts` 新增 `rotateIfNeededWith(filePath, sizeBytes, keepGens)`——自原 `rotateIfNeeded` 抽出阈值/代数参数,锁(wx 独占创建/持有者存活跳过/死亡抢占)、链式代际、finally 释放锁逐行保留;唯一差异是失败不在函数内处置而经返回值 `{outcome: rotated|skipped|failed, error}` 交调用方,**不 reject**(total 函数,放 fire-and-forget 链上无未处理 rejection 风险);原函数委托默认参数(10MB×3),对外行为不变。②采样文件轮转 8MB×4 代(`SAMPLE_ROTATE_SIZE`/`SAMPLE_ROTATE_KEEP`):检查作为串行链上的一环排在对应 append 之前(并行链与 append 竞态会丢行/落错代);检查时机三选一——进程首条 append 前 stat 一次(防已有大文件时「500 次后检查」形同虚设)/每 500 次 append/失败重试标志(下一条 append 即重查,不等下个 500);轮转失败走采样通道口径(同因去重 warn + 重试,**不计**审计失败统计),不阻断本次 append;「他人持活锁跳过」非失败不置位(终审修复 Minor-4:亦不清重试标志——仅 rotated 才清,防对方轮转随后失败时双方都停在 500 边界)。③**杀事件审计通道双写**:`mem-watchdog.ts` 新增 `auditKill`,三处 kill 点旁(`budget_kill`/`evict`/`evict_exhausted`)追加 `appendMachineAuditLine`(`trace_id: 'memguard'`、`tool: 'memory-guard'`、`risk: 'process'`;details 按 leaseId/pid/kind/declaredMB/rssBytes + budgetBytes|ratio|envExempted;候选耗尽 `project_path` 空)——**机器级恒写不经 `isAuditEnabled`**(机器级审计对启动/杀进程类事件的既有契约:审计关闭仍留痕),审计写失败经 `recordAuditWriteFailure` 计数,kill 与采样不受影响;探活已死的早退分支(非看门狗杀)不写。`getMachineAuditFile()` 支持 env `GODOT_MCP_MACHINE_AUDIT_FILE` 覆盖(测试隔离重定向,同 `GODOT_MCP_AUDIT_EXTERNAL_DIR` 一类不进 README env 表)。`appendMachineAuditLine` 补接大小轮转 10MB×3(此前只 append 无轮转,既有债随 T3-M-3 清偿)。**终审修复(Important-2)**:`appendMachineAuditLine` 的 `mkdir → 轮转检查 → appendFile` 整段进进程内串行链 `_machineAuditChain`(与采样链同款,每段自带 catch)——轮转锁对同 pid 重入放行,同 tick 连发的并发追加(驱逐循环 evict×N + evict_exhausted)在文件超 10MB 时并发轮转致整代审计丢失;串行后仅轮转一次、行序 = 调用序,测试补「并发 3 次三代全在」与链失败隔离两例。defects baseline 118→119(`_sampleRotateRetry`),终审修复 119→120(`_machineAuditChain`)。测试:audit-log +6(参数化阈值/keepGens=4 链式与删除/结果三态/包装器不 reject/machine-audit 轮转)、采样 ⑪ 轮转 4 例 + ⑫ 审计通道 4 例(含 `GODOT_MCP_AUDIT=false` 下两通道照落、审计写失败 kill 照常且无 unhandledRejection)。
- **feat(scripts): memguard-review 只读分析工具——leaseId 聚合/九条判定三态/常量机械比对/golden fixture(Task 6,commits de4bed5d+8f31313d+91092c99)**:新增 `scripts/memguard-review.mjs`(零依赖、Node 内置模块、随 npm 包分发;安装用户 `node node_modules/godot-mcp-enhanced/scripts/memguard-review.mjs`)。读主文件 + 轮转代际 `.1`–`.4` 按 ts 稳定排序合并(`<file>.lock` 不是代际);坏行/半行逐行 try-parse 跳过计数,未知 event/更高 v 分别计数(前向兼容)。**聚合口径**(控制器三处裁定):进程=`leaseId`(pid 复用不并错),进程 RSS=max(全部 rss_sample/budget_kill/evict 读数);nearest-rank 分位,n<20 报样本不足;比值按各进程自身声明折算,**ratio 分位按 ratio 升序取秩**(审查 Important-1,91092c99——kind 内声明混合时 mb 序≠ratio 序,沿用 mb 序会让 #1/#2/#8 的 P50/P95/max(ratio) 全部失真:fixture G 20 进程混合集修复前 #8 假命中);**观察窗=max(1,(末−首)/24h)**——不足 1 天按 1 天计,不折 24 倍频次,≥1 天取小数故「≥14 天」是严格判定(C1);spawn 失败数按 kind 用 `lease_acquired − spawn_started` 差值推导。**pressure episode 按 serverPid 分段重建**,悬挂 episode(无 `to:'normal'` 闭合)**只从 #5b 时长集剔除**,其切换行在 #5a/#6 照常计入(控制器裁定 C3,8f31313d——进入行与降级行是完整观测的事实,未闭合只让「时长」不可知;整段丢弃会系统性漏掉「直进 hard → 机器吃紧 → 用户杀掉 server」这类恰恰最该被 #6 抓到的样本);直进 hard 与升级 hard 分计。**九条判定**(#1/#2/#3/#4/#5a/#5b/#6/#7/#8)逐条三态(命中/未命中/数据不足);#3 的「跨多日复发」按裁定降为辅助信息(列出 budget_kill 的不同日)。**触发条件**(某 kind `spawn_started ≥ 30` 或观察窗 ≥14 天)不满足时报告首部明报「窗口不足,以下判定仅供参考」且**退出码为 1**,即使个别判定已有结论(C2)。**退出码**:0=有结论/1=数据不足/2=读失败;**任一代际文件读失败(部分读失败)即钳为 2**,已读部分照常出报告并在首部提示「数据不完整」(审查 Important-2,91092c99——最旧代际丢失会让观察窗缩短、X/天频次虚高,脚本化调用方却把 0 当可信信号)。常量 `KILL_FACTOR`/`PRESSURE_RECOVER_MS`/`HARD_MIN_RECLAIM_MB` 在脚本里硬编码复制,**测试读源码文本机械比对防漂移**(KILL_FACTOR 三方相等:分析脚本 ↔ 看门狗源码 ↔ 守卫源码的 `SAMPLE_KILL_FACTOR`)。golden fixture 七场景 A–G(命中侧/右删失/pid 复用 + 跨 server/悬挂 episode 两形态/坏行与代际合并/观察窗折算/声明混合)+ CLI 退出码 0/1/2 实跑,每条判定均有命中与未命中证据;`test/scripts/memguard-review.test.ts` 31 用例。
- **feat(cli): doctor Memory guard 段补 sampling 可见性行(Task 7,commits 34e2a3ed+3bd5f9f8)**:段末一行 `sampling: …`(设计 N6——用户遇「数据不足」可自证采样在跑)。有效采样态=守卫开且 `GODOT_MCP_MEM_SAMPLE` 开(与 memSample 双开关短路同源);off 点名原因(`memory-guard disabled` / `GODOT_MCP_MEM_SAMPLE disabled`),不读文件。开时:有数据 `✓ sampling: on, file <大小>, last event <fmtAgo>`;文件不存在 `⊘ sampling: on, no data yet`;空文件 `⊘ … file 0 B, no data yet`;文件非空却无可解析完整行 `! … no readable event`(异常态:文件损坏或路径指向别的文件,控制器裁定与「还没数据」分开,用本段 warn 前缀);年龄复用 `fmtAgo`(5s/1m/3h 分档,未来 ts 钳 0,与相邻 entered/poked 行同风格)。只读采样文件末尾 64KB(8MB/代不整读),末尾无 `\n` 终止的半行跳过;行自带 try-catch——读/解析出错降级 ⊘ 一行,doctor 不中断、exit code 不受影响。测试:`test/cli/doctor.test.ts` +9(全文件 46 例)。
- **docs+chore(release): 文档收口 + 版本四件套 0.40.1→0.41.0(Task 8,本笔)**:①新增永久文档 `docs/memory-guard-lookback.md`——真源链条 spec → 本文档 → `scripts/memguard-review.mjs`;内容:两条落盘通道(采样通道默认 `~/.godot-mcp/memory-guard-events.jsonl`、权限 0600、**含项目路径与 pid**、8MB×4 代轮转、`GODOT_MCP_MEMORY_GUARD=0` 或 `GODOT_MCP_MEM_SAMPLE=0/false` 任一成立零写盘、删除文件即清空、`uninstall --purge` 清整个目录 / 审计通道三类杀事件双落 `machine-audit.jsonl`、不受 `GODOT_MCP_AUDIT` 控制、10MB×3 轮转)、13 事件清单、聚合口径、九条判定表(数据表现/判定/建议动作逐条搬自设计文档,阈值未改)+ 触发条件 + 三态、工具用法与退出码、已知局限、调整旋钮对照(env vs 源码常量)。②README 双语 env 表 +2 行(`GODOT_MCP_MEM_SAMPLE`/`GODOT_MCP_MEM_SAMPLE_FILE`)+ 表后链接句(披露采样文件位置/含项目路径与 pid/如何关闭与删除 + 安装用户运行回看工具的命令);README 版本表 v0.41.0 行。③规则双副本(`src/tools/rule-templates.ts` + `.claude/rules/godot-mcp-core.md`)「内存治理」段补**用户面**采样语义(开关/文件位置/如何删除/回看判据指向 lookback 文档;**维护者回看判据不进分发模板**),`STRICT=1 npm run check:rules-sync` 双副本逐字一致。④CHANGELOG:`[Unreleased]` 的「杀事件入 JSONL 审计通道(Task 3 终审 deferred M-3)」回标「四期已实现」移出遗留清单(其余挂账保留)+ 本定版段。⑤版本四件套:package.json 0.40.1→0.41.0 + version-sync 六 A 类文件(manifest/plugin.cfg/server.json/Dockerfile/使用指南/mcp_bridge.gd BRIDGE_SCRIPT_VERSION 机械 bump,GDScript 内容零改动;规则模板变更触发 check-rules-version-bump 硬门禁,须与 bump 同一提交)。**capability-matrix 仅版本字段机械重生成**(无工具面变更:未增删工具/action/schema,工具与 action 计数不变——matrix 内嵌 version 字段须随 package.json 同步,CI 的 check-tool-count 与生成物漂移门禁要求);`docs/tools` 页脚存量漂移(自 0.38.0 起历次 bump 未重生成)不在本批处理,已还原不纳入;verify_delivery 不适用(非发版)。

## [0.40.1] - 2026-11-23

> memory-guard 三期终审遗留清债批(Minor-1/2 + Deferred #9)+ 四期开题前置:hard 态查⓪ 主旨句分支化、WATCHDOG_EXEMPT 未知 token warn 进程生命周期去重、flaky 2 例追踪档案建立。三项均零行为面变化(报文文案精度/日志频次/纯文档),patch bump。同日四期范围圈定:采样落盘功能 + 档位回看判定标准 spec(design 另档)。≠发版,npm publish/tag 待用户明确指令。

- **fix(core): hard 态查⓪ 拒绝报文主旨句分支化(终审 Minor-1,本笔)**:acquireLease 查⓪ 拒绝报文原对 pressure/hard 两态共用主旨句「整机内存压力(**软阈值**)持续 30s——拒新保旧」——「持续 30s」是软阈值去抖窗的进入条件语义,hard 0s 宽限直进(跌破硬阈值即入),该句对其失真(三期 Task 6 裁定「主旨句保持」时已有后缀「已持续 Ns」降误,终审仍建议迭代分支化)。现 hard 态报「整机内存压力(硬阈值)——拒新保旧」不带持续窗,pressure 主旨句不变——进入条件语义各自成立;时长后缀两态共用不变(enteredAt 单点)。测试:⑫⑨ 补 hard 主旨句正反向断言(含 `not.toContain('软阈值')`——hard 报文不再误述软阈值去抖窗)。
- **fix(core): WATCHDOG_EXEMPT 未知 token warn 去重——同 token 进程生命周期只警一次(终审 Minor-2,本笔)**:`watchdogExemptGroups()` 每次调用实时读 env 不缓存(三期设计,保证面板与实际生效一致),代价是 hard 态驱逐循环期间每 10s 轮询、每次面板/doctor 查询对同一非法 token 重复打同一 stderr warn。现模块级 `_warnedExemptTokens` Set 记已警 token(trim+lowercase 归一形态为键——同 token 不同大小写/空格形态算一个),第二次起静默;**去重只影响日志不影响解析结果**(与「实时读 env」语义正交),报文展示仍取 `token.trim()` 原大小写(Deferred #2 裁定维持)。`_resetForTest()` 同步清 Set(测试隔离通道,防用例间声明序耦合)。测试:⑭⑥(同 token 三调只警一次/换 token 再警/解析不受去重影响/大小写归一同 token)。
- **docs(test): flaky 测试观察名单建立(终审 Deferred #9,本笔)**:`docs/flaky-watchlist.md` 活文档——与 defects 体系分工(defects 管源码缺陷防复发断言,本档案管测试基建自身偶发行为,竞态/环境态污染无法稳定断言只能复发计数)。首批登记 FLAKY-001(defects-fixed 复发计数偶发非 0,疑似全量并发污染源码形态扫描输入)/FLAKY-002(vitest worker teardown 竞态,fake timers/PowerShell 子进程/临时句柄撤收时序),均 2026-11-22 三期全量首见、单跑即绿、复发记录空;记录规则:复发先单跑复验,单跑绿=追加计数,连续红=升级缺陷。具体用例名三期 worktree 已清理不可考,复发时补名。
- **chore(release): 版本四件套 0.40.0→0.40.1(patch)**:package.json + version-sync 六 A 类文件(manifest/plugin.cfg/serverJson/Dockerfile/使用指南/mcp_bridge.gd BRIDGE_SCRIPT_VERSION 机械 bump,GDScript 内容零改动)+ CHANGELOG 本段 + README 版本表 v0.40.1 行(B 类手动)。门禁:vitest 相关三文件 113 passed/1 skipped(既有 skip)、tsc --noEmit 零错。

## [0.40.0] - 2026-11-22

> memory-guard 三期(WATCHDOG_EXEMPT 收敛 + L3 可见性 + 正交性测试 + static_mem 实测 + 查⓪ 报文时长)六任务合版收口:治「驱逐想保 preview/editor 只能靠殿后排序、整机压力拒新报文缺时长上下文」两缺口。计划 docs/superpowers/plans/2026-11-22-memory-guard-phase3.md。≠发版,npm publish/tag 待用户明确指令;触及工具面(get_context memory 对象/doctor 行)与规则文档双副本,版本 bump 四件套(0.39.0→0.40.0)已随 Task 6 收口执行。

- **feat(core): 查⓪ pressure 拒绝报文附持续时长+版本收口 0.40.0(Task 6,本笔)**:acquireLease 查⓪(整机软阈值 pressure 拒新保旧)报文 reason 接上既有 `getPressureEnteredAt()`——主旨句「持续 30s」保持(进入条件语义,软阈值去抖窗),后缀拼「——已持续 Ns」为**当前已持续时长**(`Math.round((Date.now()-enteredAt)/1000)`,状态可含 hard 态:hard 进入/降级同样重置 enteredAt,由其覆盖——拒新语义 pressure/hard 共用,时长单点一致)。enteredAt 理论非 null(状态机三处进入点——soft enter/hard enter/hard exit 降级——均同时设值,仅恢复 normal 才清 null),防御性 null 跳过后缀不炸(不可达分支,测试钉住可达分支恒有 enteredAt)。测试:⑫⑧(pressure 进入后再过 45s,报文含「已持续 45s」+主旨句保持)/⑨(hard 态 12s 同覆盖)。版本四件套:package.json 0.39.0→0.40.0+version-sync 六 A 类文件(manifest/plugin.cfg/server.json/Dockerfile/使用指南/mcp_bridge.gd BRIDGE_SCRIPT_VERSION——分发指纹与包版本同步是 version-sync 设计语义「防漂移」,本期 GDScript 内容零改动、机械 bump 无功能影响,反向不 bump 才会造成未来真改 bridge 时的同指纹异内容漂移且 version-check 门禁红)+CHANGELOG 本段收口+README 版本表 v0.40.0 行(B 类手动)。
- **docs(verify): static_mem 真机窗口模式实测非 null——二期 skip 清账(Task 5,本笔)**:0.39.0 Task 5 的 `_cmd_get_performance` 补 `static_mem` 行当时仅 **headless** 探针验证(25046826.0),真机**窗口模式**验证因旧会话环境 skip 遗留,本批清账。链路(控制面 Ruling:无 mcp__godot__* 工具,Node 一次性脚本 require `build/` 产物等价验收)——`handleTool(game_bridge_install)` 拷捆绑 bridge 脚本至 `test/fixtures/p3-e2e`(autoload 键 fixture 已有,幂等分支仍拷脚本)→ 窗口模式 spawn `D:\godot\Godot_v4.7.2-stable_win64.exe`(无 --headless,真窗口弹出;ping 响应 pid=26548/project 指纹双核验防多实例连错)→ challenge-response 认证后 `sendToBridge('get_performance')`。响应 JSON 原文:`{"id":2,"result":{"fps":925,"frame_time":0.004757,"node_count":18,"object_count":1524,"physics_time":0.000146,"static_mem":50370206}}`——**`static_mem`=50370206 有限数字非 null,断言 PASS**(键存在+Number.isFinite 双查);bridgeVersion 0.39.0/scriptFingerprint 认证链全过。清理纪律:taskkill 树杀本 pid(他人 Godot 进程不碰)+fixture 运行产物全清(mcp_bridge.gd/`.godot/mcp_bridge_*.secret`/machine+project 双 registry 心跳条目),git 状态跑前跑后逐字节一致(仅剩先存 gdscript-check/project.godot 脏文件)。验证脚本 `.superpowers/sdd/2026-11-22-memory-guard-phase3/static-mem-probe.mjs`(工作区一次性,不入项目树)。
- **docs(bridge): 订阅重发勿续命 TODO——周期重试改造时必须 poke:false(Task 4,commit e206f551)**:bridge-client `_resendSubscriptions` 补注释警示——该函数 sendToBridge 未传 poke 选项(`SendOptions.poke` 缺省 true),每次重发刷新 IdleTimer 会话空闲钟;现状可容忍(仅断线重连后一次性触发,不构成周期流量,**不会让已连接会话永久免于 15min 空闲回收**);未来若改周期重试/定时重发**必须传 `{poke:false}`**,否则重发流量持续续命,IdleTimer 对已连接 bridge 会话永久失效(与二期 Task 1 审查 Critical-1 keepalive 同款根因,防线前移到注释钉住)。
- **test(core): 钉住两处注释论证的契约——pressure×exit-watchdog 正交+IdleTimer×驱逐双路回收幂等(Task 3,commit 1df3a576)**:注释论证的契约升级为测试锚,防未来改动无声破坏——①exit-watchdog.test.ts:退出链在 normal 态与 hard 态跑同一链,回收目标/preview 豁免/优雅→强杀调用序逐字段完全一致(exit 链永不读 pressure);正交是双向的——「跑完退出链后状态机原样仍 hard」钉住 exit 不写 pressure;源码锚断言 exit-watchdog.ts 不含 pressure 面(防未来往 exit 链加 pressure 分支)。②session-idle-timer.test.ts:IdleTimer 回收与硬阈值驱逐双路对同一会话幂等(双向时序下回收目标不重复不遗漏)。两文件共 270 行纯测试,零生产代码改动。
- **feat(core): WATCHDOG_EXEMPT 驱逐豁免 env——候选单点过滤+耗尽报文附豁免计数,单进程硬帽恒独立(Task 1,commit 0eec3f20)**:二期 spec §L2 设计层 deferred 项落地(设计层「即使未来 env 显式全豁免驱逐(GODOT_MCP_WATCHDOG_EXEMPT),单进程硬帽仍须生效(无上限豁免被禁令禁止)」的前瞻注释本期兑现为可配语义)。env 逗号分隔 token 列表,合法值 preview/editor(大小写不敏感、trim;未设/空串=无豁免;未知 token 记一行 stderr warn 并忽略,合法 token 照常生效;每次调用实时读 env 不缓存,对齐面板/doctor 同一读法)。命中组的租约**整组剔出驱逐候选**(区别于殿后:殿后=排序最后仍可杀,env 豁免=不进候选),过滤单点在 `memory-guard.getEvictionCandidates`(排序与豁免语义唯一写者,watchdog 只消费最终序;返回结构增 `envExempted {preview,editor}` 计数供耗尽报文归因)——候选耗尽仍处 hard 时既有报文句后附「另有 N 笔租约被 GODOT_MCP_WATCHDOG_EXEMPT 豁免: preview x, editor y——需人工处理或调 env」(全零保持原句,无豁免场景零噪音)。**单进程硬帽(声明×KILL_FACTOR,一期)恒独立于此豁免不受影响**(Docker 反模式禁令:无上限豁免被禁止,对齐 mem-watchdog.ts 头注释声明)。测试:memory-guard ⑭(token 解析/整组过滤/殿后正交)+mem-watchdog 耗尽报文豁免计数归因。
- **docs(core): WATCHDOG_EXEMPT 可见性四件——panel exempt 字段+doctor 行+README env 表+规则双副本(Task 2,本笔)**:①`MemoryPanelData` 加 `watchdogExempt: Array<'preview'|'editor'>`——`buildMemoryPanel` 与驱逐候选计算(`getEvictionCandidates`)同点实时读 `GODOT_MCP_WATCHDOG_EXEMPT` 不缓存,固定序过滤产出(env 乱序/大小写输入 → 输出恒 preview→editor,doctor 行与 typed outputs 展示稳定);guard=0 照常落值(exempt 是 env 事实非治理状态);doctor/get_context 经既有 buildMemoryPanel 单源自动透出,`get-context.ts` outputSchema typed outputs 契约同步声明(B4 契约:schema 从实际返回提炼)。②doctor Memory guard 第一行 **enabled 且非空**时附「 — exempt preview,editor」——disabled 不附(guard=0 看门狗整体旁路,附了会暗示豁免在生效,误导诊断)。③README 双语 env 表加 `GODOT_MCP_WATCHDOG_EXEMPT` 行(驱逐候选豁免/殿后语义不变/单进程硬帽不受影响/未知 token warn 忽略,默认未设)——Task 1 时「README 不载未实现 env」约束随实现解除。④规则双副本(rule-templates.ts + .claude/rules/godot-mcp-core.md)「内存治理」段 L2 硬阈值驱逐句补 env 豁免语义(与殿后正交、硬帽恒独立)。测试:memory-guard ⑬⑦(watchdogExempt 固定序+guard=0 照出)/doctor(enabled+非空附后缀,disabled 不附)/get-context outputSchema 契约。

## [0.39.0] - 2026-11-22

> memory-guard 二期(L0 生命周期 + L2 整机软/硬阈值 + L3 面板)五任务合版收口:非 preview 会话 15min 空闲回收(治「用完忘 stop」常驻泄漏)+ server 退出链(优雅 10s→二次触发强杀→30s 兜底)+ 整机软阈值拒新保旧/硬阈值驱逐排序(kubelet 语义映射)+ doctor/get_context 内存面板(实例 RSS 由 TS 侧按 registry pid WMI 采样,不动 GD 心跳结构——审查降本裁定)。同版收编一期终审 I-1/I-2 修复。≠发版,npm publish/tag 待用户明确指令。触及 bridge 脚本(`_cmd_get_performance` 补 `static_mem` 行,顺手修 performance 恒 null 既有缺陷)/工具面(get_context 旁挂 memory 对象)/规则文档(core.md 双副本补「内存治理」段),按版本纪律 bump 0.38.2→0.39.0(新功能批次 minor)。

- **feat(core): RunSession preview/lastPokeAt 字段 + IdleTimer 空闲回收（Task 1,commits ceb82341+be42c0cd）**:`process-state.ts` 会话桶显式补 `preview: boolean`(run_project 建桶处落值——审查二期前置:preview 只是参数无处可查)与 `lastPokeAt: number`(空闲钟锚:建桶初始化,bridge 交互经统一漏斗 `sendToBridge` 成功后 `pokeRunSession()` 刷新;keepalive 30s 自动 ping 带 `{poke:false}` 排除——审查 Critical-1:不排除则已连 bridge 会话空闲回收永不命中);新增 `src/core/session-idle-timer.ts` 60s 周期扫描,「距最近交互超 `GODOT_MCP_SESSION_IDLE_MINUTES`(默认 15,0=关)」且非 preview 的存活会话走既有 kill 链回收(树杀+清桶+按项目反查释放 game_window 租约+stderr 一行 `MEMGUARD idle-reap`);spawn 本身不算交互(0 交互 15min 照收);timer 回调异常兜底不影响下轮。
- **feat(core): 整机软阈值 pressure 状态机（Task 2,commit 95506066）**:状态机落 `memory-guard.ts`(唯一写者,防 watchdog↔memory-guard 循环依赖——审查二期模块归属修正):双口径(物理空闲/commit 余量)任一低于 `GODOT_MCP_MEM_PRESSURE_SOFT_MB`(默认 3072MB)**持续 30s** 进 pressure(瞬时跌破不抖动)——拒新 spawn 保旧任务(acquireLease 查⓪,复用 MEMGUARD_LOW_WATER 码);恢复需**连续 5min** 双口径高于软阈值(kubelet eviction-pressure-transition-period 语义,中途再跌破重计);mem-watchdog pollOnce 每轮喂快照推进状态;总开关关闭整体旁路(pressure 恒 normal)。
- **feat(core): 整机硬阈值驱逐（Task 3,commit 92d54e7a）**:双口径任一低于 `GODOT_MCP_MEM_PRESSURE_HARD_MB`(默认 1536MB)立即进 hard(0s 宽限,kubelet 硬驱逐语义)——watchdog 消费进驱逐循环:本 server 租约按「实测 RSS÷声明 MB」降序逐个树杀(超声明预算最多者先杀),preview 会话与 editor kind 整组殿后(豁免≠永不杀——硬阈值杀光普通候选仍不够时按组内序继续);杀一个 `getMachineMemorySnapshot({force:true})` 强制重采样再判(10s 缓存会读杀前旧值反复多杀——审查二期),杀到脱离硬阈值+minimum-reclaim 2048MB 即停(迟滞带防 1536 边缘震荡);hard 两级恢复(脱离线=硬阈值+2GB 降 pressure,再按 5min 连续健康回 normal);租约耗尽仍低压诚实上报「已无本 server 可驱逐进程,外部占用需人工处理」不误报;外部进程(用户手开,无租约 pid)永不在候选集。
- **feat(core): 退出 watchdog + 全 spawn 点 timeout/maxBuffer 自查（Task 4,commits 721d86c6+7f9f1be7）**:新增 `src/core/exit-watchdog.ts`(Playwright setupExitWatchdog 模式)——stdin close/SIGINT/SIGTERM 触发优雅回收全部本 server 非 preview 会话(既有 kill 链,10s 有限等待),期间二次触发立即全强杀,30s 兜底 `process.exit(0)`;审查修复(7f9f1be7):watchdog 注册先于 gracefulShutdown 的 exit(1)(二次强杀可达)、close 链不拆除兜底 timer、killAllRunSessions 跳过存活 preview(spec §L0 口径收窄);spawn 点自查 14 点位补显式 timeout/maxBuffer(短命令 15s/长命令按同类,16MB)。
- **feat(core): L3 内存面板 + static_mem 缺陷修复 + 版本收口（Task 5,本笔）**:①**面板共享单源**——`memory-guard.ts` 新增 `buildMemoryPanel()`:双口径水位(机器快照原样)/预算与已占用(Σ max(声明MB,实测RSS_MB),一期 leaseUsageCtx 同源口径)/pressure 状态(state+进入时间戳)/活跃实例表——租约条目与 registry 心跳条目(游戏侧 autoload 写入,含外部手开实例)按 pid 对齐合并(source=lease/registry/both),「最后交互」取 Task 1 会话桶 lastPokeAt,实例 RSS 由 TS 侧按 pid 走一期 sampleRssBytesCached(10s 缓存与准入/驱逐共享,不动 GD 心跳——审查降本裁定);registry 死 pid 心跳不显示,采样 miss 诚实 null。②**godot_get_context** server 字段族旁挂 `memory` 对象(safe wrapper 字段级降级→failedFields/outputSchema typed outputs 契约声明);③**doctor** Memory guard 段两行升级为面板行(pressure 带 entered 时长/budget=上限与已占用/实例表逐行 pid·kind·声明·rss·poked·项目·来源,空表 ⊘ 中性标记);guard=0 面板照常返回但 WMI 观测通道随治理旁路(快照走 os 内置读数、RSS 不采样——只读观测不吃总开关,pressure 恒 normal 是关闭态真实呈现,且未 mock 守卫的其余测试保持零 PowerShell)。④**static_mem 既有缺陷顺手修**——`mcp_bridge.gd` `_cmd_get_performance` 补 1 行 `"static_mem": Performance.get_monitor(Performance.MEMORY_STATIC)`(get-context readPerformance 一直在读但 GD 不返回→performance 恒 null;真机 4.7.2 headless 探针实测 25046826.0 数值型非 null + `npm run check:gdscript` errors=0)。⑤规则文档双副本「内存治理」段 + README 双语 env 表补二期 3 项(SESSION_IDLE_MINUTES/PRESSURE_SOFT_MB/PRESSURE_HARD_MB;WATCHDOG_EXEMPT 未实现不载)+ 版本四件套 0.39.0。
- **fix(core): 一期全分支终审 I-1/I-2 修复（收编入本版,commit be42c0cd,docs/reviews/2026-11-22-memory-guard-p1-review.md)**:①pid=null 租约停续命自愈——`heartbeatLeases` 对 startedAt 超 5min 宽限窗(`LEASE_PID_BIND_GRACE_MS`)仍未绑 pid 的租约不再刷新 lastHeartbeat,使其落入既有 90s 心跳陈旧清理线(泄漏/bindLeasePid 竞态产的无 pid 租约不再被 60s 心跳无限续命,账本自愈);②launch_editor 双入口(src/tools/runtime.ts 与 src/GodotServer.ts editProject)`await findGodot()` 前置于 `acquireLease`——消除「acquire 成功→findGodot 抛→租约悬空」的环境级触发面(GODOT_PATH 配错/PATH 无 godot 即中);③四处 spawn 同步抛补租约归还(headless-process/screenshot/runtime launch_editor/GodotServer editProject——acquire 后→spawn 前的同步抛路径 releaseLease 再抛/reject,screenshot 对齐异步 error 的 resolve-only 契约);④main-entry-symlink doctor 用例显式 `timeout: 30_000`(vitest 全局 10s testTimeout 掐在内层 spawnSync 60s 之前,配置矛盾致全量并发 flaky,CI Linux 持续受害)。原二期计划中「spawn 同步抛路径四处租约归还(Task 4 终审 deferred M-1)」由本条提前落地,移出二期清单。

## [0.38.2] - 2026-11-22

> memory-guard 一期(准入+看门狗)五任务合版收口:治 2026-11-12 全量 GUT 测试 22.5GB 死机类事故——spawn 前准入三查快拒绝 + 运行中单进程预算杀 + 跨 server 租约账本。设计 v1.1(docs/superpowers/specs/2026-11-22-memory-guard-design.md,双第三方审查过审)。≠发版,npm publish/tag 待用户明确指令。本批触及 bridge 脚本(mcp_bridge.gd 版本行)与工具失败契约(新增 MEM_BUDGET_EXCEEDED 归因),按版本纪律 bump 0.38.1→0.38.2。

- **feat(core): memory-guard 核心模块——机器内存快照/声明档位/跨 server 租约存储（Task 1,commits e4b90807+7b9d94b1）**:新增 `src/core/memory-guard.ts`——①机器内存快照 `getMachineMemorySnapshot()`(10s 缓存,PowerShell Get-CimInstance Win32_OperatingSystem 物理空闲/总量 + commit 余量双口径 + Godot 进程计数;失败降级 commit=null/degraded 标记,不阻塞主路径);②声明档位四档 `headless/gut_shard/game_window/editor`(默认 1024/8192/3072/4096MB,env `GODOT_MCP_DECLARED_MB_<KIND>` 逐档覆盖,非正整数拒析回默认);③跨 server 租约存储 `~/.godot-mcp/memory-leases.json`(ensureDir+tmp/rename 原子写;读时三规则清理:pid 死删/未绑 pid 心跳超 90s 删/活 pid 留;读写失败 fail-open 记降级日志不抛)。I-1 审查修复(7b9d94b1):总开关 `GODOT_MCP_MEMORY_GUARD=0/false` 关闭时 acquireLease 恒 ok 返回 dummy 租约(不落盘零副作用),releaseLease 幂等——治理关闭时 spawn 漏斗照常工作,租约机制整体旁路。
- **feat(core): admitSpawn 准入三查——水位双口径/声明预算/机器实例计数,快拒绝附占用清单（Task 2,commit 332b38de）**:acquireLease 建租约前依次过三查——①水位:物理空闲与 commit 余量(非 null 时)均须 ≥ `GODOT_MCP_MIN_FREE_MB`(默认 3072MB);②声明预算:Σ max(租约声明MB, 实测RSS_MB) + 本 kind 声明 ≤ `GODOT_MCP_MEM_BUDGET_PCT`(默认 67,合法 1-100)×物理总量(实测取大者防声明低估);③机器实例计数:Godot 进程数 ≤ `GODOT_MCP_MAX_MACHINE_INSTANCES`(默认 8;非 Windows 无计数通道降级跳过不误拦)。任一不过快拒绝,报文 Bazel 语义:一句话原因+机器读数+占用清单(逐租约 pid/kind/project/声明/实测)+可操作建议(stop_project 释放/稍后重试/GODOT_MCP_MEMORY_GUARD=0 豁免风险自担)。editor 入口 exemptChecks=true 跳三查(用户显式起编辑器不受机器水位约束,仍建租约记账)。拒绝码 MEMGUARD_LOW_WATER/MEMGUARD_BUDGET/MEMGUARD_INSTANCE_CAP。
- **feat(core): mem-watchdog 单进程预算杀——超声明×系数树杀+MEM_BUDGET_EXCEEDED 归因（Task 3,commit 16081f3d）**:新增 `src/core/mem-watchdog.ts`——`GODOT_MCP_MEM_POLL_SECONDS`(默认 10s,clamp 5-3600,下限 5 因每次采样有 PowerShell 进程开销)周期采样本 server 租约 pid 的 WorkingSet(RSS 采样与准入共享 10s 缓存,轮询与准入互击时缓存兜住单轮成本),任一实测 RSS 超「声明MB × KILL_FACTOR[kind]」(headless/gut_shard ×2 治炸弹——GUT 8GB 声明→16GB 杀;game_window/editor ×3 合法重会话余量——游戏实测可至 7GB 不误杀)即 killPidTree 树杀(Windows taskkill /F /T,POSIX pkill -P+SIGTERM)+释放租约+归因记录(wasMemKilled,保留 10min 过期不信任 pid 复用,kubelet 检查点语义)+一行 stderr(MEMGUARD kill pid kind rss budget)。降级:采样通道抛错/读数全空本轮跳过不判杀(防误杀),连续 3 轮失败退避 30s 记一次日志;杀前再探活(进程已自退则仅清租约不记归因——不是看门狗杀的)。只管本 serverPid 的租约,各 server 看门狗各管各的,用户手开的外部进程永不杀。总开关关闭 startWatchdog no-op。
- **feat(core): 七处 Godot spawn 点接入 memory-guard 漏斗（Task 4,commit 5a335613）**:runGutProcess(gut_shard 档——D6 全量 GUT 分片主炸弹链)/gdscript-executor(headless 档)/spawn-helper 五模块(headless 档)/screenshot(headless 档)/run_project(game_window 档,wait_for_bridge 前后均覆盖)/launch_editor 双入口(editor 档豁免检查必记账——exemptChecks 跳三查但租约照建,内存总量仍进账本)。统一模式:spawn 前 acquireLease→拿 pid 后 bindLeasePid→进程退出 releaseLease;拒绝时走 opsError 快失败不 spawn。server 生命周期接线 startWatchdog/stopWatchdog。
- **feat(core): 看门狗杀归因接线——失败路径优先报 MEM_BUDGET_EXCEEDED 附档位上调指引（Task 5,commits 5e03b156+fbb4126c）**:executor/游戏会话(stop_project/run_project close)失败路径优先查 wasMemKilled——命中则报 MEM_BUDGET_EXCEEDED(retryable:false,「若为合法重负载调 GODOT_MCP_DECLARED_MB_<KIND> 上调档位」指引,报文 formatMemKillMessage 单一来源防两处漂移);非看门狗杀回落既有错误码。doctor 新增 guard 状态两行(总开关/水位线/预算百分比与准入判定同源,防两处阈值漂移)。MEM_BUDGET_EXCEEDED 登记 error-codes 注册表(retryable:false+error_category)。审查 I-1/I-2 补 stop_project/分片 mem_killed 归因链测试覆盖(fbb4126c)。
- **docs(release): 真机四场景验证+env 表+版本四件套（Task 6,本笔）**:真机验证(controller 务实降级:直调 build 产物核心模块,真快照/真 PowerShell/真进程)四场景全过——①MIN_FREE_MB=999999 准入拒绝 MEMGUARD_LOW_WATER 报文含占用清单与建议(实测读数 物理空闲 16.3GB/31.8GB+commit 44.2GB);②DECLARED_MB_GUT_SHARD=1(杀线 2MB)真 Godot 4.7.2 headless 猪进程(RSS 实测 219MB)6s 内被树杀+wasMemKilled 归因命中+租约释放,无残留进程;③默认 env headless 准入 ok+release 后租约清空;④双租约落盘两条目+释放后文件清空。README.md/README.en.md env 表新增 memory-guard 组(总开关/水位线/预算百分比/实例上限/轮询间隔/四档声明);CHANGELOG 定版+A 类版本文件 version-sync 0.38.2。

## [0.38.1] - 2026-11-18

> ui.md 规则内容变更（复刻链路段）触发 bump 硬门禁,v0.38.0→v0.38.1;同版收编批3/批4 期间三笔已入库但未登账的 fix/feat commit（changelog-sync STRICT 补登）。

- **docs(rules): ui.md 双副本补「UI 复刻任务默认链路（Refero 总验收）」段**:凡复刻/还原/对照既有 UI 的会话默认走六步链——读源→proto-geometry（`$token` 引用/视觉组容器化）→`ui_import_prototype(theme_path)`→quality/order 报告名单化处置（`solve_from_current` 改造或标注豁免,间距落档率目标 100%）→双档验证（设计档 `compareBaseline` 0 容差;窄档 `viewport={w,h}` 位置对齐不越视口）→`token_list` 审计+`export_doc` 视图→验收记录落档;宿主游戏项目纪律（真实文件只读/副本前缀/收编与提交归用户）随段声明。目的:让下游项目（经 setup_project_rules 分发）的会话 AI 无需用户点名即走总验收链。配套（仓外,不随本仓分发）:DotaLegendGodot 靶子项目加 `.claude/rules/ui-replication-workflow.md`（自包含六步+新工具速查,弥补其旧版 ui.md 规则不含 Refero 新工具）+ UserPromptSubmit 关键词触发 hook（refero-acceptance-trigger.js,靶子项目级注册）。
- **fix(ui) 补登: mapper 'load failed' 分支收紧为全前缀——修 Scene reload failed 误伤（终审 Important-1）+D8 措辞修正（批3 终审 fix wave,commit 3c4850e）**:uiErrorMapper 的 `includes('load failed')` 会误伤既有消息 "Scene re**load failed** (post-persist)"（错标 THEME_NOT_FOUND）;收紧为 `includes('theme_path load failed')` 全前缀 + 锚定单测（reload 消息回落 SCRIPT_EXEC_FAILED）;spec D8「任一无产出省略」措辞修正为「全无产出才省略」。
- **fix(ui) 补登: export_doc 通道计数下限钳制+草稿解析 fail-loud+平票锚（批4 T3 审查修复,commit 1519426f）**:HIGH-1 通道条目 <10 时 more 计数为负（GD 裸减无下限钳制,真机实锤 `| Small | -4: ... |`）——源头 `maxi(0, ...)` 钳制+三层测试锁（源码锚/TS cell/e2e 真机 `<10` cell）;genDraftSaveScript JSON 解析失败 fail-loud;聚类/draft 选举平票次键测试锁定。
- **fix(ui) 补登: 终审 Minor 三项 4 行修正（批4 终审 fix wave,commit 9682743）**:ui-measure 槽位注释「双份」漏随批4 三份口径对齐;批4 验收 md 对齐线 kind/lane 错配纠正（top 85.8px→top 75.8px,快照坐实）;budget 校准史余量 ~700B→~600B（实 596）与「隔日二录」→「同日」措辞修正。
- **feat(ui) 补登: token_set/token_list 文件级 action+全随动面同步（批3 Task 4,commit aa869c81,版本 0.38.0 定版段引用）**:DesignTokens 命名空间读写（token_set 原子落盘/token_list 双通道审计）+计数 277 同步+规则双副本——完整条目见 [0.38.0] 段②③;此处补登 commit 供 changelog-sync 标识符对账。
- **docs(ui): refero 批1 靶子手工验收记录（daily_login 双档闭环）**:新增 `docs/superpowers/plans/2026-11-16-refero-batch1-acceptance.md` + `docs/superpowers/plans/refero-batch1-acceptance/` 四份快照 JSON + 驱动脚本 `scripts/refero-batch1-acceptance.mjs`（stage 机 baseline→plan→write→verify→g800,`GODOT_PATH`+靶子存在双门控,git 干净幂等护栏,0 容差失败自动 `git checkout` 回滚,`ACCEPTANCE_SCENE` env 排练通道）。验收结果（真靶子 DotaLegendGodot `daily_login_content.tscn`,挂主题 g960 基线 36 节点）:① 报告全命中 4 项（裸壳×3/应跟随×1/等距×0/溢出×0,与 Task 4 实测一致）名单化处置零豁免;② `solve_from_current` 写盘 34 节点 + Panel 本体人工补笔 1 节点（工具 `skippedUnresolvedParent` 已知边界——场景根直接子节点父尺寸=视口依赖;补笔用同一导出原语与 f32 感知数学,父尺寸实读 project.godot 960×540,写前位级守卫）;③ **g960 档 compareBaseline ok=true（36 节点 rect 四值严格 ===,0 容差不放宽）**;④ g800（viewport 800×480 SubViewport 通道）:视口生效硬证据=全铺场景根 rect=800×480,一级 Panel 右缘 716.04≤800/下缘 470.89≤480（改造前 859.25/529.75 双越界）,水平中心 400.0000=视口中心,7 节点位置比例落位 Δ=0.000px,Bj rect===Panel rect（应跟随改造生效）,尺寸容偏 h ×8/9 相对美术等比 5/6 偏 +6.7%（D2 声明区间）,g800 档 quality 报告全零。靶子改动仅 `scenes/ui/daily_login_content.tscn` 一文件（+315/−172,注释逐字节保留）,**未 commit——去留由用户裁决**。随动:两个靶子 e2e 改为「改造前/改造后」两态自适应（`test/ui-quality-check.test.ts` quality 全零须以场景已锚点化为证,防检测器哑火假绿;`test/ui-anchor-rebase.test.ts` 改造后 MoneyLay 子树进 skippedUnresolvedParent、written=0 盘未动——anchor-rebase 头注边界的真数据回归锚）——仓库测试不再依赖外部靶子工作区的历史状态。

## [0.38.0] - 2026-11-17

> refero 批 4「periphery」核心三工具一笔收口:verify 分档(批4 首批,compact top 20 压缩)+ extract_tree(整树样式逆向)+ export_doc(设计文档导出)+ 版本 0.38.0 单笔收口。≠发版,npm publish/tag 待用户明确指令。ui.md 规则内容变更(工具表 +2 行 + 「样式逆向与设计文档」小节)触发 bump 硬门禁,版本行 v0.36.9+→v0.38.0+。action 计数 277→279(extract_tree write/export_doc read,read 133→134/write 118→119)。

- **feat(ui): extract_tree 整树样式逆向 + export_doc 只读导出 + 版本 0.38.0 收口（批4 Task 3）**:ui 工具新增两 action。**`extract_tree(scene_path, node_path?, max_depth?, draft_path?)`**——headless 单次 spawn 整树 walk,只扫 theme override(`has_theme_stylebox_override` 七槽/`has_theme_font_size_override("font_size")`/`has_theme_color_override("font_color")` 三门控,默认主题项不进扫描——契约独立于 ui_measure_layout 的「期望 ∪ override」并集,extract 关心「场景作者显式设置了什么」;**顺序锚**(v1 审查 B3 纪律):GD 无 override-only getter,生成脚本 `has_theme_stylebox_override` 首现位置必须在 `get_theme_stylebox(` 之前,单测 indexOf 锁序)→ TS 侧 `extractTreeReport` 聚类纯函数三组:① stylebox 规格(bg_color join + corner/border 数值 + draw_center **精确匹配**,border_width 读回四值 dict 不折叠——引擎侧逐边独立,`ExtractSpec` 局部类型 `Omit<StyleBoxFlatSpec,'border_width'>` 扩 union,不扰动共享类型)→ `{spec, count, nodes, slots, suggested_token}`;② font_size 值;③ font_color 值;suggested_token 约定 `style_<slot>_<rrggbb>`(组内最高频 slot)/`font_size_<n>`/`text_<rrggbb>`;组均 count 降序。**draft 选举**:四类控件(Panel/ProgressBar/Button/Label,styleboxSlotFor 默认槽)各取最高频 spec → ThemeDraft(styleboxes + bg token 进 DesignTokens colors + font_size 组进 constants);`draft_path`(res:// 形式,sanitizeResPath 防穿越)提供**且 draft 非空**才二次 spawn `genDraftSaveScript` 原子落盘(Theme.new()+StyleBoxFlat 逐字段 set+set_stylebox+set_color/set_constant,草稿 JSON 内嵌 escapeForGdLiteral+JSON.parse_string 同 genStyleExpectInit 先例);**只产草稿**(不回写场景不改既有主题);**空扫描→draft=null 零写盘**+notes 一行说明;不可映射类型(如 TextureRect 带 override)报告含组、草稿跳过并在 notes 点名类型(Review Focus 4);非 StyleBoxFlat override 读数跳过聚类并 notes 说明。**`export_doc(theme_path)`**——`genThemeInspectScript` 无场景加载(load 资源,theme 缺失复用 `themeFileNotFoundBlock`——ui-tokens.ts 该函数转导出,错误文案单一真源,经 uiErrorMapper 前置分支 THEME_NOT_FOUND)导出 ① DesignTokens colors/constants 全量 ② `get_type_list()` 逐类型四通道 names **每通道 top 10 + more 计数**(GD 侧截)③ default_font/default_font_size;TS 侧 `buildDesignDoc` 纯函数组装 markdown:头部声明「本文档是 Theme 资源的视图,真源是 .tres;由 export_doc 生成」(**视图非真源**——改设计先改 theme 再重导)+ DesignTokens 全量表(空→一行空档说明)+ 类型槽位摘要**双截断**(类型按通道条目总数排序 top 20 超出 `(+N types)`;names 表内前 5 超出 `(+N more)`)+ 引擎约束三条(ProgressBar 默认主题最小高 ~27px 引用 `PROGRESS_BAR_MIN_HEIGHT` 常量/Label 垂直对齐默认 TOP 需显式 CENTER/透明布局壳须 self_modulate 禁 modulate);响应 `{document, theme_path}` 不落盘;actionRisks extract_tree=write/export_doc=read。schema 增 `draft_path` 参数 + action/theme_path 描述扩写(SSOT)。随动面:types.ts 注释随动(STYLEBOX_SLOTS 双份硬编码改三份——extract_tree 扫描是第三个消费点;DESIGN_TOKENS_TYPE 追加 ui-extract/ui-export 消费点)、规则双副本(rule-templates.ts + .claude/rules/godot-mcp-ui.md,工具表 +2 行 + 「样式逆向与设计文档」小节 + frontmatter 补关键词,版本行 v0.36.9+→v0.38.0+)、action 计数 8 处 277→279(README×3/README.en×2/manifest×2/rule-templates×1/core.md×1,read 134/write 119,server.json/distribution/migration 不在漂移清单不动)、版本 0.38.0 单笔收口(npm version minor + version-sync A 类 6 文件 + README 版本表首行 + 本定版段,[Unreleased] 保留既有条目不动)。新增测试 43 条(生成器 11 + 聚类 9 + 文档组装 7 + handler 契约 6 + e2e 真机 7——fixture 场景(PanelA/B 共享 sub_resource 同 bg+PanelC 异+LabelD 双 override+LabelE 无)聚类数字精确(A/B 组 count=2 token `style_panel_4080bf`)/draft_path 落盘 .tres 含 StyleBoxFlat+bg_color 且 ui_set_theme(load) 挂载无错/空场景空报告+draft null+persist 无/with-tokens 全量表/裸 Theme 空档/BigType 12 colors `(+7 more)`/21 类型 `(+1 types)`);test/ui-tools.test.js 两处 16→18。e2e 真机暴露并修复 GDScript 类型推断坑:`var _cl := _theme.get_color_list(_t)` 对 Variant 返回值 `:=` 推断失败(Cannot infer the type),显式 `var _cl: Array` 标注修复——vitest esbuild 不查类型,tsc 门禁才抓到。随动修:`test/scripts/check-token-budget.test.ts` 断言 13000/14000→13600/14400(前序遗留红——批4 首任务 eee1b894 调线漏改断言,46000677 前 HEAD 即红);`test/regression/defects.ts` module-level-mutable-state 基线 87→88 登记制上调(本批新文件 ui-extract.ts 的 `const _all_slots` GD 模板顶格行 +1——同 ui-measure 先例的第三份硬编码副本,Godot 进程侧类级常量非 Node 模块态,随本批新增一并入账)。门禁 vitest 222 绿(含新增 43)/tsc/lint(基线 533 零新增)/build-matrix(46 tools/279 actions)/gen:tool-docs/ssot/budget(schema < 13600)/tool-count/rules-sync(STRICT)/version-check/changelog-sync(STRICT) 全绿。**审查修复 round 1**(HIGH-1/MINOR-3/5/6/LOW-2):export_doc 通道 more 计数下限钳制 `maxi(0, size-top)`(通道 1-9 条——自定义类型常态——裸减产负数,TS 侧 total 全错,真机实锤 `-4: a, b, c`;三层测试锁:源码锚+TS cell 断言+e2e 真机 `<10` cell);draft_path schema description 补右括号(brief 原文笔误照抄);genDraftSaveScript parse 失败改 fail-loud(error+return,不静默落空 Theme 假报 0/0/0);聚类/draft 选举平票次键补测试锁定(组排序稳定 sort 首见在前,draft reduce 严格 > 取首见);LOW-2 认知纠正(defects 基线 87→88 系本批新文件引入的登记制上调,非前序遗留——上文表述已更正)。
- **feat(ui): verify 分档 detail=compact——不 ok 条目截断 top 20 + 计数 summary（批4 首批,已先行落地 cc8b45ca）**:`ui_measure_layout`(带 expect_tree)/`ui_import_prototype` 新增 `detail` 参数(compact|extended,缺省 extended 逐字节不变)——compact 档 verify 各节(layout_verify.diff/style_verify/flow_verify/quality/order)只返回不 ok 条目 top 20(按偏差量排序)+计数 summary,被压缩数组变为 `{entries, summary}` 对象形态;`data.detail` 挂出档位标记。schema/预算线随动(perToolSchema error 13000→13600、perToolTotal 14000→14400 二线校准,批4 首任务)。
- **chore(budget): ui schema/total error 线二录校准 13000→13600/14000→14400（批4 首任务,已先行落地 eee1b894）**:detail 参数 + draft_path + enum +2 + 描述扩写的正当增量水位,lint 棘轮 533 零新增。

## [0.37.0] - 2026-11-17

> refero 批 3「tokens 层」四任务合版：设计 token 单一真源（theme DesignTokens 命名空间）+ `$name` 引用语法 + 文件级读写工具。≠发版,npm publish/tag 待用户明确指令。ui.md 规则内容变更（工具表 +2 行 + DesignTokens token 层小节）触发 bump 硬门禁,版本行 v0.36.9+→v0.37.0+;ui.md 首行同步。action 计数 274→277（token_set/token_list +2,另收编 ac53ed6f solve_from_current 遗漏的 +1 历史漂移,read 132→133/write 116→118）。

- **feat(ui): token_set/token_list 文件级 action + 全随动面同步（批3 Task 4）**:ui 工具新增两 action——`token_set(theme_path, token_name, token_value)` 向 theme 的 DesignTokens 命名空间写 token 并**原子落盘**（复制 ui-theme.ts save case 的 make_dir_recursive→tmp→ResourceSaver.save→rename 模式,color 数组 `[r,g,b](,[a])` 0-1→`set_color`、有限数字→`set_constant`;theme 缺失/非 Theme 报 THEME_NOT_FOUND 附逐字建主题指引「theme_create(scene_path+save_path) 或 ui_set_theme create+save 建主题」;token_name 白名单 `^[A-Za-z_][A-Za-z0-9_-]*$`（与 $name 引用语法一致）,token_value 非法（字符串/非有限数/3-4 元外数组）全拒 INVALID_PARAMS,校验前置 spawn 前零 Godot 开销）;`token_list(theme_path)` 审计全量 token（colors+constants 双通道,Color 先转 `[r,g,b,a]` 数组进 JSON roundtrip 通道,裸 Theme 返回空双 dict 不报错）。**uiErrorMapper 顺序修正**:`includes('theme file not found')` → THEME_NOT_FOUND 分支**前置**于通用 `includes('not found')` → NODE_NOT_FOUND（该消息含 'not found' 会被截胡）。schema 增 token_name/token_value 两参数（SSOT）,action 描述补 token_set/token_list=设计 token,ui 顶层 description 的 NON_PERSIST 尾注补例外括注（theme_create(save_path)/token_set 直接落盘资源文件）。随动面:规则双副本（rule-templates.ts + .claude/rules/godot-mcp-ui.md）工具清单表 +2 行 + 新增「DesignTokens token 层」小节（真源约定/$name 引用语法与 theme_path 四语义/预取成本提示/token_set 落盘与建主题前置/token_list 审计）,frontmatter description 补 token 关键词;action 计数 9 文件同步（274→277,README :240 read/write 分解 132/116→133/118）。新增测试 26 条（生成器 9 + handler 拒绝/契约/mapper 11 + e2e 真机 4——token_set 写入 token_list 位级读回（float32 安全值逐值 ===）/同名覆盖/缺失分流/裸 Theme 空 dict;test/ui-tools.test.js 两处 14→16）。
- **feat(ui): GD 预取 token map 注入 import/pixel_verify 双链——翻译器纯函数保持（批3 Task 3）**:新增 `src/tools/ui/ui-tokens.ts` `genTokenPrefetchScript(themePath)`——SCENE_TREE_HEADER 无场景加载（只 load 资源）,`get_color_list(DESIGN_TOKENS_TYPE)` 遍历,Color 先转 `[r,g,b,a]` 数组（防 str(Color) 序列化退化）,`_mcp_output("token_map", JSON.stringify(...))`;theme 缺失/非 Theme 报 `theme_path load failed`（消息不含 'not found',不撞 uiErrorMapper 首位,经 'load failed' 分流 THEME_NOT_FOUND）。共享辅助 `resolveTokensForGeometry`（index.ts）:sanitize 上移 → `hasTokenRefs` false 直接透传（**零 spawn**,无 $ 的既有调用零开销零行为变化）;true 而 theme_path 缺 → INVALID_PARAMS 附 DesignTokens 约定路径指引;预取 spawn `loadAutoloads: false`（省启动）→ `resolveGeometryTokens` 换字面量,抛错按前缀分流（TOKEN_NOT_FOUND 单独成码点名 token 与路径）。返回 `tokens_resolved: {theme_path, refs, tokens}`（预取发生才挂,与主题总 token 数解耦可审计）,import/pixel_verify 双链同款注入。
- **feat(ui): $token 解析层 resolveGeometryTokens——纯函数+原型链防线（批3 Task 2）**:prototype-import.ts 新增 `resolveGeometryTokens(geo, {map, themePath})` 纯函数——geometry 四颜色字段（color/bg/fill/border.color）的 `"$name"` 引用逐值替换为 theme DesignTokens colors 的 `[r,g,b,a]` 字面量;`TOKEN_REF_RE = ^\$[A-Za-z_][A-Za-z0-9_-]*$` 引用语法;缺键抛 `TOKEN_NOT_FOUND: <name>`（点名 token 名 + theme 路径,新错误码 TOKEN_NOT_FOUND 登记 ERROR_CODES）;值形状校验（3-4 元有限数组）;map 键前缀 `$` 防双重解析。翻译器保持零 Godot 依赖（token map 由 Task 3 的 GD 预取通道供给）。`hasTokenRefs` 快速判定（无 $ 零开销路径）。
- **chore(budget): perToolSchema error 线校准 12000→13000（批3 Task 1）**:$token 相关 schema 描述增长（geometry.theme_path/theme 双链 token 语义说明）为正当增量,预算线校准并同步测试断言;lint 棘轮 533 warnings 基线保持零新增。

## [0.36.9] - 2026-11-16

> refero 批 1 布局约束 Task 6（1e）：提取脚本 flex 自动检测 + `flow_gap`/`flow_align` 平级新键 + 多层 flow 翻译锚定。≠发版,npm publish/tag 待用户明确指令。ui.md 规则内容变更（evaluate 模板 flex/grid 自动检测段）触发 bump 硬门禁,版本行 v0.17.0+→v0.36.9+。

- **feat(ui): 提取脚本 flex 自动检测+flow_gap/flow_align 平级新键+多层 flow 翻译(批1 1e)**:proto-geometry strictObject 新增平级可选键 `flow_gap`（`z.number().finite().min(0)`，flow 容器间距 px）与 `flow_align`（`z.enum(['start','center','end'])`，跨轴对齐 align-items 词表）——`flow` 枚举形态不动（BC 锚：`{flow:{dir}}` 仍拒），既有 geometry 生产者（不带新键）零影响（无新键逐字节基线回归锚锁定）。翻译器（纯函数零 Godot 依赖保持）：`_Flow` 容器落地 `layout.gap`（下游 genFlexContainerProps 产 `add_theme_constant_override` h/v_separation）与 `layout.align`（start/center/end→flex-start/center/flex-end 词表映射）；两键无 flow 同节点声明时忽略+warning（不静默丢弃）；多层 flow 任意深度嵌套经 buildSpec 递归展开为 Container 子树——每层 flow 的直接子进各自 `_Flow` 容器（既有行为,新增三层嵌套锚定：根 flow row＞子 flow column＞孙 Label,孙不走 rect 锚点、flow_expect 全链不因嵌套丢失）。evaluate 取数模板（双副本 rule-templates.ts + .claude/rules/godot-mcp-ui.md）升级：对每个 `[data-name]` 元素读 computed style 的 `display`——flex/inline-flex/grid/inline-grid 时自动输出 flow（flex-direction 定向,column/row-reverse 就近归 column/row；grid 暂映射 row 不扩枚举并附 data-justify）+ `flow_gap`（gap 计算值＞0 才填,normal 跳过）+ `flow_align`（align-items 的 start/center/end 映射；stretch/normal 默认不输出）,显式 `data-flow` 标注优先于自动检测。新增测试 12 条（schema 6/翻译 5/回归锚 1）。门禁：vitest 101 绿 + check:rules-sync + version bump + build-matrix + ssot-params + budget。

## [0.36.8] - 2026-11-13

> 竞品综述落地批 A/B/C/D 四批（综述建议②③④⑤;方案 docs/plans/2026-11-13-竞品综述落地批方案.md;建议① 4.8-dev6 预跑验证记录于 ADR）。≠发版,npm publish/tag 待用户明确指令。core.md 规则内容变更（orphan 段文档谎言修复）触发 bump 硬门禁,版本行 v0.36.3+→v0.36.8+。同版收编反馈批次 C4（editor/转发超时 env 可配,原 [Unreleased] 条目）。

- **feat(core): A1-A3 错误码注册表 + opsError 自动补全 retryable（综述建议⑤,对齐竞品 IvanMurzak #505）**:新增 `src/core/error-codes.ts` 45 码注册表（码→retryable/category/中文语义;收编 COMMON_ERROR_CODES 5 码 + bridge ERROR_CODES 3 码 + tool-errors 9 异常默认码 + 高频内联码,grep 频率背书）。`opsError` 在 `opts.retryable===undefined` 时查表补全 `retryable`/`error_category`（**显式传参优先零破坏**;未登记码保守 false + 同码只警一次,不拒调用）——535 处 `opsErrorResult` 调用点单点受益,agent 可程序化区分"重试有意义/无意义";异常路径（throw→classifyError）与返回路径由同一张表背书（修复 TIMEOUT 同码不同义断裂）。**对外契约变化:所有 opsError 错误响应新增 `retryable`/`error_category` 字段**（`test/shared.test.js` 快照随动）。新增 `docs/error-codes.md` 语义表（码→category→retryable→典型自愈动作 + did-you-mean 三级机制说明,与注册表单测双向锚定防漂移）;`src/instructions.md` 注入失败处理契约（retryable=true 等 1-2s 或修环境后重试 / false 按 suggestion 改参数勿原样重试,过 check:budget）。
- **fix(core): B1 uncaughtException 接入限时清理链**:旧处理器记 stderr 后裸 `exit(1)`——server 拉起的 Godot 游戏进程/DAP socket/Web GUI 监听全部变孤儿。新增 `src/core/uncaught-cleanup.ts`:记 stderr 后执行带 5s 硬上限的 best-effort 清理（`startMcpServer` 注入与 gracefulShutdown 同源的进程停止步骤 `server.close()`——内部幂等且逐项 best-effort）,超时/清理抛错/清理成功一律 `exit(1)`（uncaught 同步栈已损坏不可恢复,不学 graceful 的 exit 0）;首个终态后不再二次 exit。新增测试 10 条（超时强退/清理成功也退 1/同步抛错/rejected/迟到完成不二次退出/无钩子直接退/预算可注入/stderr 形态）。
- **feat(bridge): B2 启动自愈 sweep——死 registry 条目与死实例 secret 清理（对齐 Erodenn v4 "硬杀自清理"）**:`GodotServer` 构造器（`reportOrphanedInflight` 旁）接线 `sweepStaleBridgeArtifacts()`（`bridge-client.ts`）:扫 machine registry 心跳 JSON,pid 探活（`process-state.isPidAlive`,默认 `() => true` 保守全保留）,**默认面只做无副作用的死 pid 条目 unlink**（活 pid/pid 缺失/非心跳条目/损坏条目一律保留）;`GODOT_MCP_STARTUP_CLEANUP=true`（feature flag,默认关,显式传参非读 env,IPC-R1/R5 哲学）时连带死实例 secret 清理——**先**对死条目项目逐个调 `cleanDeadInstanceSecrets`（判活护栏全复用,活进程 secret 必须保留）**后** unlink 条目（顺序关键:条目删早了判死依据消失）。新增测试 8 条（死条目清/四类保留/flag 关 secret 不动/flag 开误删护栏/无探测全保留/目录不可读 no-op/多项目汇总 + 接线 2 条）。
- **fix(runtime): B3 游戏进程 close handler 补死实例 secret 清理**:`run_project` 的 `proc.on('close')` 尾部补 best-effort `cleanDeadInstanceSecrets(p, undefined, isPidAlive)`（复用 stop_project B3 通道判活护栏）——覆盖"游戏崩溃/用户手杀窗口但 server 活"窗口（stop_project 只在显式 stop 时清,游戏自然死亡不走它）;try-catch 包裹,清理失败仅记日志不影响 close 收尾;正常 stop 路径已清过一轮,此处幂等空跑无害。新增测试 3 条（close 触发调用参数/真实 fs 生效+误删护栏/抛错不拖垮收尾）。
- **docs(rules): B4 `GODOT_MCP_FULL_SYSTEM_SCAN` 文档谎言修复（双副本）**:该 env 在 src 内零消费者（`feature-flags.ts` 注释明言不读 env,实际通道是默认关的 `GODOT_MCP_STARTUP_CLEANUP` 经显式传参）,但三处指引教用户设它（rule-templates.ts:168 orphan 段 + `.claude/rules/godot-mcp-core.md` 同段,CLAUDE.md 经核实无该段）。改后指引与代码逐字一致:崩溃恢复走启动时清理（`GODOT_MCP_STARTUP_CLEANUP=true` + 重启 server）而非 `stop_project` env 开关,并显式声明旧名不生效;补 B2 落地后的启动 sweep 说明。版本行 v0.36.3+→v0.36.8+,过 `check:rules-sync`。
- **fix(security): B5 路径段级 `..` 拒绝（专题 C 两处 low 收口）**:`run_tests` I-SEC-08 前缀检查后补段级拒绝（`replace(/\\/g,'/').split('/').some(s => s === '..')`,对齐 `path-utils.ts:196` 段级形态,防 `res://../<项目外>` 枚举越界;分隔符先统一防 `..\` 混合形态漏网,含 `..` 的合法文件名如 `foo..bar.gd` 不误伤）;`project-config.ts` `validateConfigValue` 的 res_path 分支与 autoload 分支同款（`hasParentSegment` helper）。新增测试 8 条（两分支 `res://../evil` 与混合分隔符拒/合法路径与 `..` 文件名放行透传）。
- **fix(bridge): BRIDGE_TIMEOUT 手拼 JSON 改 opsError 组装（批 B 顺手修,专题 A 例外项）**:`game-bridge.ts` 超时 catch 的手拼 payload 缺 `success`/`error`/`warnings` 契约字段（全仓唯一非 opsError 形态错误响应）。无 requestId 分支直接 `opsErrorResult`（suggestion 透传）;requestId 分支 `opsError(...)` 基座上展开幂等三字段（`outcomeUnknown`/`request_id`/`retry_guidance`）保留,`message` 键统一为 `error` 键（契约对齐的有意变更）。现有超时测试补 `success: false` 断言锁定。
- **feat(core): C1/C2 trace ID 统一 32-hex + gen_ai 语义命名（综述建议② OTel 半边）**:`newTraceId()` 16-hex→32-hex（randomUUID 全长,对齐 W3C trace_id 格式;全仓消费点清点无 16 位长度假设,对外展示位由消费方截断）;`LogEntry` 新增可选 `trace_id` 字段、`toolStart/toolEnd` 透传 `DispatchContext.traceId`——**工具响应里的 trace_id 可直接 grep 日志定位同一调用**（修复 G2 trace_id 与 logger call_id 双 ID 体系割裂,未来 OTel 接入的预铺）;`_meta` 注入 `gen_ai.operation.name=<tool>`/`gen_ai.operation.type='execute_tool'`（对齐 fastmcp #6429 / typescript-sdk #3115 趋同语义,零新依赖）。
- **docs: D1/D2 跨引擎决策 ADR + 守护脚本注释同步（综述建议④ + ①记录）**:新增 `docs/adr/2026-11-13-engine-adapter-layer-deferral.md`（Accepted）——预留引擎适配层但本期不切分（YAGNI:约 62 文件重组成本全沉没、第二引擎形态未知切口可能做错）,含研究事实（core 约 50/62 引擎无关、tools 45/115 含 Godot 语义、CR-auth 双份平行实现、Blender 对称复制先例）、引擎无关清单 + 软约束（新增 core 文件应引擎无关,Godot 语义进 tools 或注入）、复评触发条件（第二引擎立项 / SDK #3115 落地）、**Godot 4.8-dev6 编译验证记录**（2026-11-13 `check:gdscript` errors=0 warnings=0;CI 矩阵暂不加 dev 快照行——dev 版本 URL 会失效,等 beta/stable 再进）。`check-path-param-coverage.mjs` 头注释"CI 未接,观察期"改为已接线现状（ci.yml --strict,2026-10-22 起）。
- **fix(core): editor/转发 30s 超时 env 可配（反馈批次 2026-11-12 Task C4，反馈 2026-11-11）**:勘察定谳 stdio 主路径工具 deadline 本就是 1h（`GODOT_MCP_TOOL_DEADLINE_MS` 可配），代码内真实 30s 硬编码仅两处：①editor WebSocket 单请求超时——`EditorConnection` 构造默认 30000 且 `EditorConnectionManager.establish` 构造时漏传 `requestTimeout`（env 无从覆盖）；②多实例 HTTP 转发——sender 两处 `AbortSignal.timeout(30000)`（`GodotServer.ts` sendToInstance/dynamicSender）+ receiver `DEFAULT_FORWARD_TIMEOUT_MS`。修复：新增 `GODOT_MCP_EDITOR_REQUEST_TIMEOUT_MS`（establish 透传 requestTimeout）与 `GODOT_MCP_FORWARD_TIMEOUT_MS`（新增导出 `resolveForwardTimeoutMs()`，sender 两处与 receiver 构造默认统一经其派生，收发对称不破坏），默认均 30000 行为兼容，非法值回落默认并 console.warn 一行（`readPositiveIntEnv` 同步补 warn）。README/使用指南 env 表补两 env,含定性说明——**宿主侧 MCP 客户端自己的请求超时不在 server 管辖**（11-11 根因为宿主侧/进程卡死,本任务是防御性收口,待用户重启验证）。新增测试 7 条（env 设 60000 透传/未设默认 30000/非法回落+warn/显式注入优先于 env/GodotServer sender 两处无 30000 硬编码源码契约）。

## [0.36.7] - 2026-11-13

> 反馈批次终审条件性收尾——三个小修合一（终审 Important-1/Important-2/Minor-2,均已实况核实锚点）。≠发版,npm publish/tag 待用户明确指令。bridge 规则内容变更（A5 例外行）,版本行 v0.36.6+→v0.36.7+。

- **fix(script): D1 C# 回滚 isError 对称（终审 Important-1）**:`edit_script` C# 路径的 `csharpValidateAndRevert` 回滚响应旧为 `textResult(revertMsg)`（isError=false）,与 GDScript 回滚的 `opsErrorResult('EDIT_REVERTED')`（isError=true）不对称——调用方（AI）在长上下文里误判"编辑成功但静默回滚未落盘"（与 D1 GDScript 同根因）。修复:返回形态改为 `ValidateRevertOutcome`（{reverted, message}）,三处调用点统一 `reverted → opsErrorResult('EDIT_REVERTED')` / 非 revert 附注 → textResult;意外异常（非回滚,编辑保留）走 textResult 附注。测试:`test/script-csharp.test.ts` build 失败回滚断言升级——isError=true + error_code=EDIT_REVERTED（mock dotnet build,gate 路径不受 PRIVILEGED_GROUPS 默认跳过影响）。
- **fix(ui): D5 M1+M2 headless `_mcp_set_prop` res:// load 防护（终审 Important-2）**:`SCENE_TREE_HEADER` 的 `_mcp_set_prop` res:// 分支旧为裸 `load(String(val))` 无 path 防护。M1:新增内联 `_mcp_res_path_ok`（null byte/反斜杠（裸与 %5C）/percent-decode 后 `..`/`.` 段,拒绝语义对齐 `godot_operations.gd _sanitize_res_path`）,load 前过防护,非法路径 → `prop_error` 上报跳过。M2:TYPE_OBJECT 收非 res:// 字符串显式报 prop_error 不再静默 no-op（文案对齐 editor 副本 `command_helpers.gd coerce_property_value`）。契约测试:`test/e1-headless-coerce-contract.test.ts` 新增 D5-j（sanitize 四向量+防护先于 load）/D5-k（非 res:// 字符串 prop_error）。
- **docs(bridge): A5 即时生效段例外行（终审 Minor-2,双副本）**:「输入注入管线要点」即时生效 bullet 补例外说明——`send_key`/`send_drag`/`send_text` 直接路径**未接 flush**（事件坐引擎输入缓冲到次帧派发）,与 timeline 同属例外;需当帧派发改走已接 flush 的 mouse/touch 通道或 `send_input_sequence` 帧对齐。双副本（rule-templates.ts + .claude/rules/godot-mcp-bridge.md）同步。

## [0.36.6] - 2026-11-13

> 反馈批次 2026-11-12 修复 Task B1+B2（bridge 生命周期两小修:显式端口起点线性避让 + GODOT_MCP_BRIDGE_DISABLE env + CI/连跑指南文档）。规则模板 bridge.md 新增「CI/连跑场景」段触发 bump 硬门禁,按 N-C 例外条款走 bump(≠发版,npm publish/tag 待用户明确指令)。BRIDGE_SCRIPT_VERSION 随 mcp_bridge.gd 内容变更。同批 Task B4（install force 响应补编辑器写回提示,纯 TS 文案）合入本版。

- **fix(bridge): B1 显式端口起点线性避让——CI 连跑可按次错开（反馈 2026-11-07 症状①）**:`_bind_available_port` 的候选端口计算旧为环形取模 `PORT_DEFAULT + ((start_port - PORT_DEFAULT + i) % PORT_ATTEMPTS)`,把 env `GODOT_MCP_BRIDGE_PORT` 显式指定的任何起点折回 [9081,9090] 十口窗（9095 被钳回 9085）,CI 多实例连跑无法按次错开端口。修复:env 显式起点时 candidate = start_port + i **线性向上**（被占 +1,越界 65535 break 停,不回绕）;crypto 随机起点保持窗口内取模（默认行为不变,候选集与 TS instance-manager 扫描窗口对称,审查Nit-A 语义保留）;env 起点在窗外时 TS 侧端口解析靠 instance registry 心跳定位（与 run_project 多实例语义一致）。新增源码契约 4 条（env 线性分支无取模/65535 越界停/默认分支取模保留/clampi 前置不变）+ 真机双实例 e2e（`test/e2e-bridge-port-linear-b1b2.test.ts`:GODOT_PATH 门控 headless spawn + Node TCP 探测,PORT=9095 起两实例 → 9095/9096 线性监听,钳窗回归锚断言监听口 ≥9095;4.7.2/4.6.3 双端实测通过）。
- **fix(bridge): B2 GODOT_MCP_BRIDGE_DISABLE env——CI/连跑场景免 secret 残留（反馈 2026-11-07 症状②③）**:headless `--quit` 探针/run_tests 等非交互场景下 bridge autoload 照常启动——写 `.godot/mcp_bridge_*.secret`（污染工作区/误导下轮端口解析）+ machine registry 心跳。新增 `_ready` 顶部守卫:env `GODOT_MCP_BRIDGE_DISABLE` 非空且非 `0`/`false`（大小写不敏感）→ print 一行提示 + return（不起监听/不写 secret/不写 registry,游戏照常跑）;优先级最高（先于 EXPORT-1 导出守卫,DISABLE 语义即彻底不要 bridge,无豁免通道）;命名对齐 `GODOT_MCP_BRIDGE_*` 前缀,`buildSafeEnv` 天然透传给 run_tests/run_project spawn 的游戏进程。新增源码契约 3 条（读取与假值白名单/优先级顺序/守卫段内无 server·secret·registry 写入）+ 真机 e2e（DISABLE=1 spawn → 无 Listening 日志、无窗口 secret 文件、进程存活）。
- **docs(bridge): 「CI/连跑场景」段（B2 交付物,双副本）**:①DISABLE env 用法;②端口按次错开（B1 显式起点线性语义）;③连跑前清 `.godot/mcp_bridge_*.secret`（或 install `clean_stale_secrets: true` 判活护栏）;④冷缓存缺 `.gd.uid` 触发全项目 `.import` 重写——连跑前先 `godot --headless --import --path` 补齐。另「端口 9081 冲突」陷阱 bullet 补显式起点线性语义。双副本（rule-templates.ts + .claude/rules/godot-mcp-bridge.md,版本行 v0.36.5+→v0.36.6+）同步。

## [0.36.5] - 2026-11-13

> 反馈批次 2026-11-12 修复 Task A5（输入注入 flush + 时序/坐标系文档）。规则模板 bridge.md 触发 bump 硬门禁,按 N-C 例外条款走 bump(≠发版,npm publish/tag 待用户明确指令)。BRIDGE_SCRIPT_VERSION 随 mcp_bridge.gd 内容变更。

- **fix(bridge): A5 三处直接注入后立即 `Input.flush_buffered_events()`——事件当帧派发（反馈 2026-10-09 延迟队列重放污染）**:`_cmd_send_mouse_click`/`_cmd_send_mouse_move`/`_cmd_send_touch` 的 `Input.parse_input_event` 此后把事件留在引擎输入缓冲队列、下一帧帧首才派发——延迟队列在特定时序下重放污染游戏输入。修复:三函数注入后紧跟 `if do_flush: Input.flush_buffered_events()`（新增 `do_flush := true` 默认参数;4.0 级 API,4.5-4.7 三版本安全）;`_inject_timeline_event` 复用三函数时显式传 `false`——timeline at_frame 帧对齐是有意延迟,flush 会把事件提前到注入处理当帧破坏帧对齐语义。定谳手法:Engine.max_fps=1 限帧下相邻 bridge 命令各占一帧（socket 只在 _process poll,RTT<<1s）,探针帧号差直接区分当帧/次帧派发——修复前实测 `last_mouse_event_frame == after.frame`（次帧派发）,修复后 `== after.frame - 1`（当帧派发）。新增源码契约 6 条（三处 parse 后紧跟 flush 守卫/timeline 传 false 不 flush/全文件 flush 调用点恰 3 处）+ 文档五要点契约 10 条（双副本关键词级锚定）+ 真机 e2e 1 条（`test/e2e-bridge-mouse-gui.test.ts` A5 describe,fixture 探针扩 frame/last_mouse_event_frame/set_engine_max_fps）。
- **docs(bridge): 「输入注入管线要点」五要点扩充（反馈 2026-10-09/09-19/09-25/11-01 + A2A3 定谳副产品）**:①即时生效语义——flush 后当帧派发但游戏逻辑消费在下一帧,注入后查询状态前等 ≥1 帧,「success 但属性没变」绝大多数是查早了;timeline 不 flush。②坐标系＝窗口像素 vs `get_node_properties` 逻辑坐标——高 DPI/stretch 项目差**窗口缩放倍数**,注入坐标 ＝ 逻辑坐标 × 窗口实际尺寸 / 视口尺寸。③headless 下 CanvasLayer 控件拾取可能不达——结构直驱替代（EXTRA_METHODS/GDA_CALLABLE）。④排查清单补 ④DPI/窗口缩放——新项目裸坐标点击首验先用 `click_button` 对照（text 定位不吃坐标）。⑤headless 下 BaseButton 点击链不达（A2A3 真机定谳,push_input/parse_input_event 均零计数,4.7/4.6.3 双端）——Button 类 e2e 必须带窗口模式;既有「覆盖面」bullet 同步修正（原文「headless 与带窗口 spawn 均正常派发」对 Button 不成立）。双副本（rule-templates.ts + .claude/rules/godot-mcp-bridge.md,版本行 v0.17.0+→v0.36.5+）同步。

## [0.36.4] - 2026-11-13

> 反馈批次 2026-11-12 修复 Task A2+A3（bridge `mcp_bridge.gd` 两处小修,合并一版）。BRIDGE_SCRIPT_VERSION 随 mcp_bridge.gd 内容变更 bump（bump≠发版,npm publish/tag 待用户明确指令）。

- **fix(bridge): A2 real_event verify 窗口全路径存活守卫——自毁钮不再挂死（反馈 2026-10-10/09-24/09-28/11-02,三项目三踩）**:click_button real_event 的 verify 协程（press/release 注入 + 等 4 帧读信号计数）此前在 await 归来后仍读按钮节点——被点击 handler 内 `queue_free` 自身的「自毁钮」在等帧窗口内已释放,末尾读 `btn.get("text")`/`btn.button_pressed`/`recorder.detach(btn)` 对已释放对象操作 → **Debugger Break 挂死主循环,bridge 全堵不再响应任何命令**。修复三件套:①`button_text` 在 press 注入前缓存为局部变量（单次读取）,末尾不再读节点;②每次 await 归来后、任何 btn 访问前 `is_instance_valid(btn)` 守卫——已 free = 点击已生效（handler 释放按钮即证明信号链走通）,跳过 release 注入、signal_counts 按已收计数、verified 如实标记,正常返回响应不崩;`button_pressed` 已 free 读不到诚实给 null（不误报 false）。③**detach 调用点守卫（真机定谳关键）**——勘察认为 `detach()` 内部已有 is_instance_valid 守卫即可,但真机铁证（Godot 4.7 带窗口,"Invalid type in function 'detach'... argument 1 (previously freed)"）证明**向类型化参数（btn: BaseButton）传已 free 对象在参数传递时即 Debugger Break,函数体内守卫执行不到**——调用方必须先判存活再调。新增 5 条源码契约（text 缓存位置/press 后守卫分支/button_pressed null/detach 调用点守卫/device=0 回归）+ 真机 e2e 2 条（`test/e2e-bridge-self-destruct.test.ts`:自毁钮 fixture——Button pressed handler 内 queue_free 自身,click_button real_event 点击后 bridge 仍响应不超时、verify 如实;修复前该 e2e 实测 15s 超时 + bridge 全堵）。
- **fix(bridge): A3 call_method 硬黑名单预检前置——首条报错不再误导（反馈 2026-09-25）**:`_cmd_call_method` 的 EXTRA_METHODS_BLOCKLIST 分支此前挂 `(_extra_ok or _gda_ok)` 前缀,普通调用 blocklist 方法（如 set）落进 -2 白名单首条报错,文案却建议「allow via: env GODOT_MCP_BRIDGE_EXTRA_METHODS / GDA_CALLABLE」;照做设 env 后再撞 -6 硬底线——**误导死路**。预检前移到判定链最前（env/GDA 解析之前）:无论 allowlist 状态,blocklist 方法首条报错即 -6 硬底线终判（文案保留 hard floor 措辞,B-2 内层 args[0] 检查随迁）;非 blocklist 方法的 -2 allow via 指引不变。真机 e2e 锚定（call_method set 无 env 命中 → 首条即 code -6 + "hard floor"、不含 "allow via"）+ 源码契约 4 条;`p1-gda-callable.test.ts` GDA-c 断言同步新形态（语义不变且更强:无条件拦截）。
- **e2e 侧引擎行为定谳（副产品,已写入测试文件头注释）**:headless（--headless）下普通 Control.gui_input 派发正常（C2 既有结论成立）,但 **BaseButton 点击链不响应注入**（press 无论 push_input 还是 parse_input_event,button_down/pressed 均零计数;headless viewport 仅 64x64）——real_event 自毁钮 e2e 必须带窗口模式（run_project）验证;另实测 4.7/4.6.3 双端同行为。动态未命名 Button 默认名为 `@Button@N` 形态（非同名叠加,排查时的误判来源）。

## [0.36.3] - 2026-11-12

> 反馈批次修复 Task D4（scene 加载失败诊断增强）。规则模板 core.md 新增 B 轨段落触发 `check-rules-version-bump` 硬门禁,按 2026-08-20 N-C 例外条款走 bump(≠发版,npm publish/tag 待用户明确指令)。

- **fix(scene)+docs: 场景加载失败归因诊断 + 绑脚本场景 B 轨推荐通道文档（反馈批次 Task D4,2026-11-09 反馈）**:headless 加载绑 autoload 依赖脚本的场景必编译失败,此前 `_mcp_load_scene` 只报裸 "Failed to load scene" 无归因,且 executor 解析的引擎错误行（`result.errors`,error-analyzer 从 stderr 解析的结构化 ParsedError）被 `parseGdscriptResult` 整组丢弃——调用方看不到哪个 .gd 哪行什么错。①`src/core/shared/gdscript-templates.ts` 的 `_mcp_load_scene` null 分支文案追加归因提示（"scene or its attached scripts failed to compile, check script dependencies/autoloads (headless lacks autoload/class_name resolution; structural changes should use the editor WS channel)";前缀保持 "Failed to load scene" 不破坏 scene-instance errorMapper 的 LOAD_FAILED 匹配与 scene-commit 测试锚）;②`src/core/shared/errors.ts` 的 `parseGdscriptResult` 三个失败分支（compile_success=false / run_success=false / errorMapper 出的 error entry 如 LOAD_FAILED）统一经 `formatEngineErrorLines` 拼 `result.errors.slice(0,5)`（`file:line: message` 形态,超出附 `(+N more)`,空/缺省数组返回空串不拼段——兼容极简对象调用方,消息保持原样）;③规则模板双副本（`src/tools/rule-templates.ts` + `.claude/rules/godot-mcp-core.md`,版本行 v0.17.0+→v0.36.3+）新增「绑脚本场景（B 轨）结构改动推荐通道」段:识别信号（归因提示 + 前 5 行引擎错误行）/headless 仍可用操作（read_scene 纯文本 parse、edit_script/write_script 改源码）/结构性改动走编辑器 WS 通道（launch_editor → open_scene → add_node/edit_node → save_scene,编辑器有完整 autoload 注册 + 全局类缓存）。新增 4 条测试（归因文案锚/compile 前 5 行+溢出计数截断/LOAD_FAILED 拼接引擎错误行/空 errors 消息保持原样）。门禁:build 零错 + 定向 vitest 绿 + check:rules-sync STRICT 一致。

- **fix(deps): eslint/minimatch 链 11 moderate 全清(GHSA-g3hv-75wg-m249,minimatch globparts amplification DoS,用户决策清偿)**:修复线 minimatch ≥11.0.1,但 eslint 全 10.x 线(至 10.14.0)均锁 `^10.2.x`,`npm audit fixAvailable` 建议的 eslint@4.0.0 为远古版本不可行——落 `package.json` `overrides: { "minimatch": "^11.0.3" }`(本仓库无直接 minimatch 依赖,override 只影响 devDependency 链;engines node ≥20 满足 minimatch 11 要求),lock 全树 dedupe 至单一 minimatch@11.0.3。验证:官方 registry `npm audit` **found 0 vulnerabilities**(vitest 链 + eslint 链累计 14 条全清)+ lint 0e/533w 与基线逐位一致(eslint 功能无破坏)+ build 零错 + 全量 7,482 passed/0 failed。

- **fix(core/deps): 2026-10-29 第三轮审查遗留 3 条全清(遗留1 vitest 链 + 遗留2 dry_run 探测编译覆盖 + 遗留3 确认请求子串面收紧)**:①vitest `^4.1.11`→`^4.1.12`(`@vitest/coverage-v8` 随动)——登记时「修复线 4.1.12 未发布、需 major 升 5」的前提已变(4.1.12 于 2026-10-15 发布),patch 升级即修 GHSA-qxg6-89mg-rqv8/GHSA-xp26-3454-mjgp,官方 registry `npm audit` vitest 链清零(**剩余 11 moderate 全为 eslint/minimatch 链,非本遗留登记范围,是否清偿待用户决策**;已于同日用户决策清偿,见上条);全量 7,482 passed/0 failed 验证兼容。②dry_run 探测脚本纳入 check:gdscript(L-2 收尾)——实测 `--import` 只编译资源引用链触达的脚本(孤儿脚本注入语法错误静默 errors=0;对照被 test_main.tscn 引用的 audit_label.gd 注入即被抓),故走 L-2 原建议的 check:gdscript 路径而非批 D 审计契约(qa nightly 为 bridge 域调不到 headless 工具):代表性 ops(覆盖全部 5 类探测块)的生成器输出固化为静态快照 `test/fixtures/gdscript-check/validate_probe_sample.gd`(同步锚测试防漂移,`UPDATE_FIXTURE=1` 重生成)+ check-gdscript 新增 ⑤b 步对孤儿样本跑 `--check-only --script`(显式清单制——fixture 根级存在 gitignore 运行时残留 mcp_bridge.gd,枚举式会造成本地/CI 漂移;样本缺失 → incomplete 防假绿,对齐 Major-F1 哲学);三态真机实证(绿 errors=0 / 注入错误 errors=1 / 样本缺失 incomplete=true)。③`isTokenRequestResult`(audit-log)与 `isConfirmationRequest`(tool-circuit-breaker)两处同步收紧:同时要求 `"confirmation_token"` 子串在场(真实令牌响应两键恒同现,ToolDispatcher 确认门),堵单 requires_confirmation 子串被工具正文伪造的误判面;两处各 1 条收紧回归用例(audit-log 37+circuit-breaker 21 绿)。

- **fix(scene/core): 批B审查清偿补登**(2026-10-26 commit `12a256`,当时 changelog-sync 为 advisory 未拦;本批 H-2 升 STRICT 后暴露,补录)——①B-1(Blocking)guard dry_run 豁免白名单化:`DRY_RUN_IMPLEMENTED` 集合(scene.commit/script.project_replace,仅 handler 真实实现 dry_run 语义的 action),堵任意写删 action 传 `dry_run:true` 绕过确认令牌(2026-07-12 dynamicRiskOverride 同型教训);②I-1 commit-restore 双层路径校验:restore_point_id 格式白名单(newRunId 形态)+ manifest.files 逐条 `resolveWithinRoot` 复核(磁盘 JSON 可变输入);③I-2 CHANGELOG/README 测试计数实测修正 + 熔断插位描述更正;④Nit-1 熔断 middleware 层拒绝码不清零真实失败计数。该批详情见 `docs/reviews/` 批B独立审查报告。

- **fix(core): 2026-10-29 第三轮审查清偿——B-1 熔断集成面失效(F1 确认流绕过 + F2 指纹漂移)+ M-2 半开单飞 + M-3 开路淘汰**:批 B3 熔断 middleware 孤体正确但默认配置下永不触发——① F1:write 类工具真实执行经 confirm_and_execute 两轮往返,`_confirmExecute` 直调 `_dispatchEditorOrHeadless` 绕过 middleware 链(外层 ctx.toolName=`confirm_and_execute` 恒不可熔);② F2:executeToolCall 在 before 之后原地注入 `args.project_path`,before/after 键漂移,开路状态永远查不到。修复:`tool-circuit-breaker.ts` 导出 `CircuitBreakerMiddleware`(checkOpen/recordOutcome)供确认流在真实执行点显式接入(与 middleware 共用计数表);before 时键快照进 ctx(after 不重算,elicitation 补填/注入字段不再漂移);指纹剔除注入类字段(project_path)使确认流 pending.args 与直接调用落同键;确认令牌第一轮 requires_confirmation 响应计数中性(原成功分支清零会让确认流永不达阈值);M-2 半开试探在飞期间并发拒绝(probingAt 时间戳 + probeTimeoutMs 防丢失锁死);M-3 全开路超限按最旧 openedAt 淘汰(Map 不再无界增长)。新增 dispatcher 级集成测试 4 条(含独立审查 I-1 返工:确认流 dispatch 抛异常型失败同样记账——try/catch 包裹、catch 内记账后 rethrow;核心 3 条经 git stash 验证修复前全红/修复后全绿)+ 孤体测试 7 条。
- **fix(docs): B-2 docs/tools 46 篇重建(页脚 v0.36.1→0.36.2 + scene.md 补 commit_restore/commit_restore_list)+ H-2 changelog-sync CI 补 STRICT=1(名实不符假阻断)**:批 B 版本链 bump 时漏跑 `gen:tool-docs`(同类问题第三次:0.33.8 → v0.36.1 → 本次,重建已纳入批次收尾意识);ci.yml changelog-sync 步骤 L-28 commit 声称阻断但漏传 `env STRICT: '1'`,实际 advisory——补 env 落地阻断声明。
- **fix(deps): H-1 zod 高危 advisory 修复(GHSA-mrhx-c7xc-m3w5,内存耗尽类)**:zod `^4.2.0`→`^4.6.7`(>=4.6.6 修复线;zod 用于 MCP 工具参数 schema 校验,输入面风险);build + schema 相关测试全过。遗留:vitest 链 3 moderate(GHSA-qxg6-89mg-rqv8/GHSA-xp26-3454-mjgp,<=4.1.11)修复需 major 升级到 vitest 5(4.1.12 未发布),超出本批范围,待评估。
- **fix(security): L-1 commit-restore backups[] 双数组全量消毒**:restoreFromPoint 的 `manifest.backups` 与 files 同为磁盘可变 JSON——原实现 `join(dir, backups[i])` 无消毒(伪造 manifest 可把任意本地文件拷回项目路径),且 backups 短于 files 时 join(undefined) 抛 TypeError 被上层误报。修复:backups 逐条 `resolveWithinRoot(dir, backup)` 复核(逃逸进 missing 拒拷贝);结构前置校验(数组形态/逐条 string/与 files 等长)显式报 manifest corrupted。回归测试 3 条(backups 逃逸拒绝/长度不齐/非 string)。
- **fix(test): M-1 六个自 spawn e2e 文件移入 godot-integration 串行池**(e2e-asset-tools / e2e-bridge-get-node-layout / e2e-debug-tools / e2e-phase1-discovery / e2e-resilience-editor / e2e-testing-undo-manager)——共享 real-project fixture + 9090 端口 + `.godot/mcp_editor.key`,留在 unit 并行池时 `E2E_EDITOR=1 npm test` 复现 M-7 同类冲突;默认 env 守卫下行为不变。
- **fix(tools): L-2 scene.commit dry_run 口径收窄 + L-3 install-plugin 死文案 + L-5 注释快照**:dry_run 描述从「不执行变更不写盘」收窄为「不执行变更 op、不写场景/资源文件(load 可能触发 .godot import 缓存、instantiate 执行场景脚本 _init,非严格零副作用)」——经独立审查 I-2 返工落位到注册链真源 `src/tools/scene/index.ts`(初版误改 DEPRECATED 死 schema,对外面零变化),tools/list 与 docs/tools/scene.md 均已生效;install-plugin.js `--verify` 失败分支提示改为 node 直跑脚本形态(CLI 路由无 install-plugin 子命令);check-token-budget 测试注释终值同步 111923B(与 mjs 实现注释一致)。
- **fix(readme): L-4 npm 包页 404 链接改 GitHub 绝对链接**(capability-matrix.md / 使用指南.md / docs/tools/ 等不在 npm files 内的文档链接,registry 页相对链接 404)——含独立审查 Nit 1 返工:残留 telemetry.md(含锚点)/使用指南-Warp/ZCode/guides/ccgs-integration/migration-from-coding-solo 共 9 处一并清零。

- **feat(qa): 批 D——工具正确性审计框架 + 首批 4 族契约(2026-10-25 竞品综述建议4,对标 yanhuifair d2f4407 "adjudicated by the engine")**:新增 `npm run audit:tools`(`qa nightly test/fixtures/tool-audit/specs --project test/fixtures/gdscript-check`)——复用既有 qa nightly 编排器(逐套件跑 + 与上一报告基线 diff 出回归判定),正确性审计从「方法论」落为「一条命令的周期性资产」。首批 4 份契约 spec(scene/script/ui/game 各一条,**引擎实跑裁决,禁 mock**):scene_structure(运行树节点存在性+类型)、node_state(audit_label.gd 的 _ready 实跑后 text=AUDIT-FIXTURE——脚本挂载与执行链路)、screen_text(渲染树可见文本)、errors(全程零新增运行时错误)。fixture 增强:test_main.tscn 加挂脚本 Label 锚点 + project.godot 补 run/main_scene(原 fixture 是 --import 用项目无主场景)+ `audit_label.gd`(脚本在 fixture 根,src/ 目录被 .gitignore:66 整体忽略);bridge 拷贝件按 input-seq-e2e 先例加 .gitignore。真机验证(Godot 4.7.2):4/4 PASSED,基线 diff 工作(IMPROVED/NO_STATUS_CHANGE 判定正常)。审计报告落 `~/.godot-mcp/qa-reports/`(GODOT_MCP_QA_REPORTS_DIR 可重定向)。

- **docs(adr): 批 C——bridge 运行时执行安全评估 ADR(维持「无任意 GDScript 执行」决策,2026-10-25 竞品综述建议3,用户拍板;批 C+D 审查 4 处转述失实已修正)**:新增 `docs/adr/2026-10-26-bridge-runtime-script-execution.md`——对标 IvanMurzak #421(游戏内 Roslyn 执行,双重 opt-in)论证 enhanced 的等价物(三层白名单 ALLOWED_METHODS[22 个只读方法]/EXTRA_METHODS/GDA_CALLABLE + EXTRA_METHODS_BLOCKLIST 硬底线[17 项] + install_override 双门通道)、Expression Tier 1 规避依据(Erodenn 规则表)、审计覆盖勘误(G3 audit 对 game_write[risk=process≠read] 每调用落盘——**调用级覆盖已有;method 级追溯 AuditEntry 不含 args 属 deferred,原稿「无需新增代码」的等价性经审查再勘误修正**)、重评估触发条件三条。纯文档批:零代码改动、不触发任何门禁、不 bump。

## [0.36.2] - 2026-10-26

> 本版含批 A/B(2026-10-25 竞品综述修复方案前四批中的 P0 两批;方案批准于同日)。规则模板工具表 action 数 272→274 触发 `check-rules-version-bump` 硬门禁,按 2026-08-20 N-C 例外条款走 bump(≠发版,npm publish/tag 待用户明确指令)。

- **feat(scene/core): 批 B1+B2——scene.commit 的 dry_run 只读预检 + restore point 作用域回滚(竞品综述建议2 三件套之二/三,对标 Unreal_mcp 8dd2cbc5/685e59cd)**:**B1 dry_run**——commit 新增 `dry_run` 参数(默认 false):headless load 场景后逐 op 只读探测(tile 操作的节点存在性+TileMap/TileMapLayer 类型、TileSet 资源存在性、layer 索引越界[physics/navigation/custom-data 三类计数]、node_add 父节点、node_property 目标),不 set 不 save 不写盘;返回 `{dry_run, ok, issues[{op_index,code,message}], plan[], would_write[]}`;VALIDATE_RESULT marker 与 COMMIT_RESULT 同款 balanced-braces 解析;`layer 越界检查嵌在 load 成功分支内`(防 null.get_ 崩溃,有防回归测试锚定)。**风险侧豁免**:`guard.ts requiresConfirmation` 与 `tool-circuit-breaker` 同款 `dry_run=true` 免确认/免熔断(语义约定:声明 dry_run 即承诺不写盘;预检就是要反复试探的场景)。**B2 restore point**——commit 写盘前对将写文件(场景 .tscn + TILESET_RESOURCE_OPS 的 .tres)做文件级备份到 `~/.godot-mcp/restore-points/<projectHash8>/<runId>/`(env `GODOT_MCP_RESTORE_POINTS_DIR` 可覆盖);COMMIT_RESULT 成功与失败两路都附 `restore_point:{id,files}`;新 action `commit_restore`(write,按 id 恢复本 commit 触及的文件,restored/missing 明细如实返回,不删除新建文件——删除属破坏性语义交上层)+ `commit_restore_list`(read,新→旧);LRU 保 10 点防盘胀;纯新建(全部文件不存在)无备份面返回 null。**诚实边界**:文件级备份非内存事务;恢复会覆盖备份后用户手工改动(manifest 带 ts 供决策)。新增 14 条测试(dry-run 9 + restore 5;含嵌套防回归/豁免回归/LRU/missing 明细;批 B 审查 B-1/I-1 清偿另补 guard 白名单与穿越用例)。验证:lint 0e/533w + build 零错 + check:tool-groups/tool-count 全绿 + matrix 重建(totalSum 112,390B,warn 线内余量 2.3KB)。

- **feat(core): 批 B3——工具级失败熔断 middleware(2026-10-25 竞品综述建议2 三件套之一,对标 Unreal_mcp 8266bd35「同调用连续 3 败即拒」)**:新 `src/core/tool-circuit-breaker.ts`(middleware 形态,先例 `createRateLimitMiddleware`)——同一 `tool.action` + 稳定参数指纹(canonical JSON 递归键排序 + FNV-1a,键序无关/值变即新 key)连续失败 3 次即拒绝执行,返回 `TOOL_CIRCUIT_OPEN`(retryable,附首错摘要 + 「read 目标状态或改参数后重试;参数不同即新指纹」自愈指引);成功清零;开路 10 分钟后半开放行一次试探(失败续开路重新计时,成功关路);key 表上限 1000(超限清未开路条目,开路防御态优先保留)。**边界**:仅 write/destructive/process 类 action 生效(risk 经 `getActionRisk` 查 `TOOL_META.actionRisks`;read 不熔——探测失败属正常探路;risk 未知同样不熔——防御层不因元数据缺失误伤);只计工具真实执行的失败(middleware 链早拒经 before-passed 标记排除,MISSING_PARAM/RATE_LIMIT 错误码排除,InputRequiredResult 由 executeMiddleware 整体跳过);接线位置 audit 之前、rate-limit 之前(顺序锁:audit 须为最后一个带 after 的 hook;before 链熔断先于 audit/rate-limit,拒绝调用仍可审计——原稿误写 rate-limit 之后,批 B 审查 I-2 清偿修正)。开关 `GODOT_MCP_TOOL_CIRCUIT_BREAKER`(feature-flags 注册,默认开,设 'false'/'0' 关)。新增 12 条单测(指纹稳定性/3 败开路/参数变化新 key/成功清零/read 与 unknown risk 豁免/dry_run 豁免/半开两段/MISSING_PARAM 不计/env 关闭/maxKeys 保留开路态)。验证:lint 0e/533w + build 零错 + 全量 7,444 passed(全量并行时 gdscript-executor-audit-runtime 2 败为已知 flaky,串行复跑 3/3 绿)。

- **feat(budget): 批A——tools/list 预算水位治理(2026-10-25 竞品综述建议1「按需工具组」的现状勘误版:NPGameDev 式 profile/组/manage_tools 基础设施已齐,真实缺口是全量 schema 逼近 120KB 硬线+默认会话成本不可见)**:全库 3 个通用句式 61 处统一压缩(project_path 120→55B/godot_path/load_autoloads)+ ui/game/qa/runtime/script/scene/workflow/validation/profiler/cpp/screenshot/animation/load-skill/data-import/runtime-assert 等工具的顶层描述与 action 枚举导航瘦身(深层语义与使用细节归 `.claude/rules/` 规则文档,分发链已有;SLIM_CONFIG 应急通道不动——P4-1/P8-3 定规 schema 属性键是 SSOT 防线不可砍)。实测 116,975→111,923B(−5,052B);totalSum warn 线 116→112KB 校准(沿「瘦身即校准」惯例,error 120KB 硬线不动,回弹语义保留)。`check-token-budget.mjs` 新增 **per-profile 暴露量统计**(PROFILES×capability-matrix 交集,默认会话 tools/list 成本可见:full ~107.8KB / basic ~68.2KB / minimal ~25.4KB;与 manage_tools profilePriceTags 工具集口径一致、字节口径略有差异——后者含 slim 变换后实测;3 个不归组的 ALWAYS_ALLOWED 工具不在任何 profile 统计内;build 产物缺失时降级提示)。描述内容契约测试锚定的关键子串全部保留(GDA_CALLABLE 白名单指引/预检-10/at_frame 时间线/playtest. 五原语前缀/near_node/step_until 条件形状——压缩不降安全契约);SLIM-c warn 线锚随校准更新(116→112KB)。验证:lint 0 errors/533 warnings + build 零错 + 全量 7,435 tests 通过 + check:tool-count 46 工具/272 actions 一致。**plan 验收偏差对照**:方案目标 totalSum ≤105KB,实际落地 111,923B(≈109.3KB)未达——剩余体积大头为 schema 结构形状(enum/嵌套 properties,SSOT 防线不可砍),继续压缩将损害描述可用性;以 warn 线校准至 112KB 收尾(余量 2,765B),偏差原因与取舍已记录。独立审查:SHIPPED WITH NITS(5 Nit 已清偿——快照数字终值刷新/void→await 竞态修复/口径注释/plan 偏差对照/SLIM-a 锚校准 9800→8200;报告 `docs/reviews/2026-10-26-批A-预算水位治理.md`)。

- **feat(core/tools/cli): 规则分发可靠性批——毒化拦截 + 状态可见化 + CLI `rules` 批量分发(方案 `docs/plans/2026-10-24-规则分发可靠性方案.md`,源于 2026-10-24 UI 迁移批验收分发实测暴露的产品缺陷)**:根因=`setup_project_rules` 分发版本行(磁盘运行时读)与模板内容(import 进进程内存)两源不一致,旧进程上分发写出"新版本号+旧内容"毒化文件,之后 reconcile 按版本行判"已是新版"永久跳过更新。**P0 毒化拦截**——`PKG_VERSION` 固化版本单一来源化到 `core/update-checker.ts`(export,新增 `readInstalledPkgVersion` 磁盘读 + `checkServerFresh` 注入式纯函数);`setup_project_rules` 与 `self_update(update)` 分发/更新前比对两侧读数,不一致拒绝并报 `SERVER_STALE`(新错误码,retryable,指引重启客户端);分发内版本行来源统一切 `PKG_VERSION`(结构性同源,防绕过拦截的调用点)。**P1 可见化 + 指纹判定**——reconcile 新增第五文件分类 `content-drift`(版本行相同 + manifest hash ≠ 当前进程模板 hash + 用户未动过;update 模式覆盖修复,用户动过仍 warn-keep 保护);`godot_get_context` 暴露 `server: { version, startedAt, pid }` 进程身份(outputSchema 同步声明);`self_update(check)` 新增 `rules` 数组报告各项目分发状态(current/stale/content-drift/missing);`doctor` 新增 Rules distribution 检查段(CLI 进程恒新,含毒化检测)。**P2 CLI 批量分发**——新子命令 `godot-mcp-enhanced rules`(`--all` 白名单全量/`--paths "a;b;c"` 显式,monorepo 父目录深度 2 探测 project.godot;`--mode check|update|overwrite`;usage 严格校验 exit 2,失败非零退出)——CLI 每次新起进程天然免疫毒化;`setup_project_rules` case 主体外提 `distributeRules` 可编程核心(纯外提,MCP 壳变薄壳,wire 不变)。文档:README 新增「升级两步走」小节(npm update 后:重启客户端→重跑分发),使用指南 FAQ 12.5 补第二句。不 bump 版本(规则模板零变更,`check-rules-version-bump` 不触发)。

## [0.36.1] - 2026-10-24

- **feat(ui/rules): UI 迁移构建侧整改批 A+B——跨引擎迁移 UI 四症状(①背景框圆角变形 ②内容超出背景框 ③该整体的控件被拆散 ④对齐乱)治理(方案 `docs/plans/2026-10-24-UI迁移构建侧整改方案.md` v2.1,两轮独立审查后执行)**:归因=护栏未覆盖模型实际走的通道(add_node/手写 tscn)+分发规则缺迁移 playbook,而非工具能力缺口。**批 A 规则层**(rule-templates.ts 双副本同步 .claude/rules/,触发 bump 硬门禁):A0 ★修正分发规则「布局收敛闭环」既有错误——原第一步 `ui_build_layout` 不传 persist(默认 false),而 measure 是独立 Godot 进程从磁盘 `_mcp_load_scene` 加载,persist=false 时刚建的运行时树随进程退出即丢、measure 测到旧场景(2026-08-16 prototype-import 审查 B-1 已记录、规则文本一直未修的旧账)——改为每轮 persist=true 落盘 + 临时场景路径工作流(**前置:临时场景文件与所在目录须先存在**,build 首行 `_mcp_load_scene` 对不存在的场景直接退出),并新增集成测试 `test/integration/ui-loop-closure-integration.test.ts` 钉死闭环(build persist=true → 独立进程 measure expect_tree 同树含 rect → diffLayout 全绿非空,真实 Godot 4.7.2 通过);A1 ui.md 新增「跨引擎迁移 UI 构建策略」段——视觉组必须容器化(治拆散/超框)按构建路径分支:ui_build_layout/手写 tscn 背景自适应首选 PanelContainer(本身是 Container 随子内容撑开;Panel 继承 Control 不是 Container 不会被撑开,要 Panel 样式外包 PanelContainer),ui_import_prototype 背景仍用 Panel(翻译器样式槽位仅映射四控件)+ 绝对 rect 子节点永不放 Container 父下,同款条目建独立场景再 instance;对齐三原则(容器内交给 size_flags+alignment/跨控件交给共同父容器/绝对坐标仅限 overlay)+ 嵌套圆角(Concentric Radius)与光学对齐(ink_center_shift,构建期 ui_measure_layout 粗判/运行期 get_font_report)设计知识;A2 概述补「迁移/搭建 UI 的默认闭环」——数值优先 ui_measure_layout(**必须传 expect_tree 含 rect**,不传没有 diff/overlaps/out_of_bounds 判定)→ 视觉兜底 screenshot(capture 窗口模式)或 ui_pixel_verify(窗口模式专属独立 spawn 不经 bridge,终验定位)→ 修 → 复验,搭完不验=未完成;数值审计已知边界(NaN/stalled/2px 容差/overlaps 只看兄弟)与深度审计(dump_layout_tree + layout_compare 基准比对)一并写入;A3 engine-quirks 新增两条布局陷阱——★StyleBoxFlat 圆角是固定像素半径不随 Control resize 重算(治症状①;变通:容器自适应/四角独立属性/NinePatchRect 九宫格)、★Control 默认 clip_contents=false 不裁剪子树溢出(症状②引擎侧根因;解法优先级:容器自适应>clip,静态布局开 clip 是掩盖布局错误);A4 API 验证约定——不确定的 API/属性先查 docs 工具,查不到标 unverified 不凭训练记忆断言,钉版本用 Engine.get_version_info(),项目自定义脚本类离线 fallback execute_gdscript+get_property_list 枚举;两模板 frontmatter description 补关键词(迁移/PanelContainer/clip_contents/圆角/对齐 + StyleBoxFlat/corner_radius)。**批 B 验证层**:B1 消除 ui_import_prototype border 四边各异静默缺口(现状 CSS 四边各异提取脚本只取 top 无任何提示,style_verify 期望与实测同源恒绿,ui_pixel_verify 采样点不采边框本身只能间接暴露)——geometry schema 新增 `border.perSides:{top,right,bottom,left}`(top>0 且四边各异时提取脚本附带,四边各异时翻译器发 "border sides differ...using top" warning,渲染仍取 top 行为不变)+ node 级 `borderNotice` 提示字段(top=0 其余边>0 的仅下边框/分隔线场景:不产 border spec 防「有 border 无 bg」被设 draw_center=false 全透明回归,提取侧提示透传成 warning);schema 层 border.width 收紧 `min(0)`→`positive()`(width=0 语义即无边框应省略字段——手写 geometry 显式 width:0 + 无 bg 曾走 hasBorderish → draw_center=false 全透明静默回归,第三方审查 I-1 回偿);GeometryNode 接口/NodeSchema(strictObject 未知字段拒绝故须显式声明)/翻译器/规则自认句/evaluate 提取脚本模板/工具 description 七处同步,新增 6 条测试(schema 合法非法+翻译器 warning 存在性+回归+top=0 路径+width:0 拒绝)。**兼容性**:旧提取片段不带 perSides 零影响;新版 server 收旧 geometry 亦零影响(字段全可选)。**deferred 记录在案**:工具侧强制挂载(C2)/活反射工具(C1)/build+measure 单 spawn 合成(C3)——观测本批规则引导在真实迁移项目的效果后再决策。验证:build 零错 + STRICT=1 check:rules-sync 双副本一致 + lint 0 errors/533 warnings + 全量测试绿(含新增 6 条:5 B1 单测 + 1 A0 集成)+ build-matrix/gen:tool-docs 重生成。bump 走 2026-08-20 例外条款(bump≠发版,npm publish/tag 待用户明确指令)。

- **chore(npm): package.json 补 `repository` + `publishConfig.registry` 元数据(0.36.0 发 npm 前防呆双字段)**:`repository` 指向 `git+https://github.com/wgt19861219/godot-mcp-enhanced.git`(此前缺失,发布后 npm 包页面无 GitHub 仓库链接、`npm repo` 不可用);`publishConfig.registry` 固定 `https://registry.npmjs.org/`(开发机全局 registry 指向 npmmirror 只读镜像,不固定则裸 `npm publish` 打错 registry 必失败)。纯元数据变更**不 bump 版本**——0.36.0 尚未发布,合入后 publish 打出的 tarball 自带两字段,与 git 无漂移窗口。

- **fix(deps/ci): npm audit 修复批——security 维度 45→85 过 score gate 硬否决线(PR #73 首跑暴露:基线 CI 从未跑到 score gate 步,本批修好 vitest 后首次执行即红)**:`npm audit fix`(官方 registry)升级 `@modelcontextprotocol/server` 2.0.0→**2.3.1**(semver 内,修 3 个 high:GHSA-jm63 共享 transport 跨客户端消息泄漏/GHSA-46jr 请求内内存耗尽/GHSA-rvq5 bearer 认证跨服务令牌错配)——security 扣分 4×10+3×5=55(45 分)→ 3×5=15(**85 分 ≥ 80 转 pass**);剩余 3 moderate 集中在 vitest 4.1.11 链(@vitest/mocker GHSA-qxg6 mock 注册注入/GHSA-xp26 Windows 反斜杠绕过 + 传递链),修复需跨大版本升 vitest 5.0.5(major,牵连面大)**登记待办独立批次处理,不混入本批**。验证:build 零错 + 全量 7384/0/95 skipped(SDK 2.0→2.3 无回归)+ lint 0 errors/533 warnings + protocol-versions/budget PASS。

- **fix(ci/test): 2026-10-23 CI 红清偿批——3 项(master CI 三个失败 job 全部根治;诊断基线:ea94603c(10-22 push)同 job 已红,非 0.36.0 发版批引入)**:①**vitest projects 下 CLI --exclude 失效致 game-bridge.test.ts 被误跑**(check job required,CI 38 失败)——M-7 引入 `test.projects` 后 CLI `--exclude` 不透传进 project 文件收集(实测:单次 exclude + 显式点名文件,文件仍被收集执行),issue #15 平台 bug(vi.mock('fs'/'net') 非 Windows 隔离缺陷:fs mock 未接管 → secret 读取走真 fs → BRIDGE_NOT_CONNECTED 短路全部连接用例)随之暴露;修复:平台条件排除内置 `vitest.config.ts` unit project exclude(`process.platform === 'win32' ? [] : ['test/game-bridge.test.ts']`——Windows 本地全量仍跑保 game-bridge 覆盖,非 Windows 排除;反转条件实验确认 glob 生效,vitest 输出可见 exclude 列表含目标);CI 命令行 --exclude 保留(双保险)。②**Docker stdio smoke 改测当前 commit**(非 required,新增即红)——生产 Dockerfile 从 registry 装 `godot-mcp-enhanced@<version>`,两次 publish 之间必 ETARGET(npm 最新 0.34.0,0.35.0/0.36.0 均未发布,实测 ETARGET No matching version);新增 `Dockerfile.ci` tarball 等价形态(宿主 `npm pack --ignore-scripts` 出包,镜像内 `npm install -g` tarball——与 registry 安装完全同构,成品无 lifecycle;曾试 `npm install -g --ignore-scripts ./` 本地目录形态,npm 对本地目录安装仍强制执行 prepare(容器无 devDeps 的 tsc → exit 127),CI 实测弃用),`ci.yml` docker-smoke job 补 setup-node + `npm ci --ignore-scripts` + `npm run build` + `npm pack` 后以 Dockerfile.ci 构建;生产 Dockerfile 保持 registry 形态不变(Glama 验证用途)。③**wall_timeout e2e 快机帧率假设失效**(Godot 4.7.2 job required,1/181 失败)——headless 主循环无 vsync 不限帧(本地实测 ~135fps,CI 快机更高),wall_timeout 用例"at_frame=600 @60fps ≈ 10s ≫ 1s wall 预算必截断"的假设在 CI 失效(1s 内跑完 600 帧 → success=true → 断言红);修复:`input-seq-e2e` fixture `probe.gd` `_ready` 设 `Engine.max_fps = 60`(headless 节流实测生效:不限 ~135fps/限后 ~57fps,一次性 SceneTree 脚本实验),600 帧 ≈ 10s 任意机型必截断;freeze/step 用例不受影响(冻结态帧由 playtest.step 驱动,不走真实时间节流,本地 6/6 复验)。验证:lint 0 errors/533 warnings(锁定值)+ build 零错 + 全量 7384/0/95 skipped + e2e-bridge-input-sequence 单文件 6/6(GODOT_MCP_E2E_L2=1+Godot 4.7.2)+ probe.gd `--check-only` exit 0。第三方审查(2026-10-23,`docs/reviews/2026-10-23-ci-red-fix.md`)判定 SHIPPED WITH NITS 零 Blocking,N-1~N-4 全部随批清偿:①probe.gd 注释机制勘误(frozen 下 send_input_sequence 系临时解 pause 开窗真跑受 max_fps 节流,安全边界按"frames_budget×@60fps ≪ wall 预算"推演,非"step 驱动不走真实时间");②ci.yml 注释指向 config 排除防线(CLI --exclude 标注当前无效仅防御未来行为变化);③Dockerfile.ci 头部明示边界(镜像不含 docs/addons/skills,覆盖 initialize/tools/list 握手面不覆盖 docs 工具调用面);④新增 `.dockerignore`(context 瘦身,排除 node_modules 等数百 MB;生产 Dockerfile 无 COPY 零副作用;保留 package.json+build 供 Dockerfile.ci COPY)。

## [0.36.0] - 2026-10-23

- **fix(core/cli/tools/web-gui/ci): 2026-10-22 审查第二轮 P3 Low 清理批——21 项(计划 `docs/plans/2026-10-22-review-round2-fix-plan.md` Batch 4,不 bump 版本——未动 rule-templates/.claude/rules)**:①**L-1 未知 --flag 报错退出 2**——`findUnknownFlag` 纯函数(router)已知 MCP flag(`--minimal/--lite/--profile=/--overrides=`)外报错,不再静默落入 stdio 挂起。②**L-2 web --port 严格校验**——非法值报错 exit 2,不再静默转随机端口。③**L-3 输出截断显式失败**——10MB 截断强杀后 marker 已输出的场景 `run_success:false`+`truncated:true`(原半截输出被当完整成功)。④**L-4 proof 清理**(实现已随 P1 批 H-2 落地:无断言仅 frame_sequence 同样清理,零增量登记)。⑤**L-5 waitMs(0)**——`|| 100` 改数值校验,显式零延迟生效。⑥**L-6 game_input/click_button 风险 read→write**(输入注入改变运行态)。⑦**L-7 ensureProjectDir 显式 project_path 优先**——显式参数胜过 ctx.projectDir;显式路径非法则报错不静默打到别的项目。⑧**L-8 通知异步 rejection 吞掉**——bridge push 转发与 `sendToolListChanged` 改 `void Promise.resolve(...).catch(...)`(兼容非 Promise 返回),消 unhandledRejection 面。⑨**L-9 connect supersede 立即 reject pending**——`failAllPending` 统一入口,terminate 前 fail(CONNECTION_LOST),不再挂满 30s。⑩**L-11 resetBridgeState 清 legacy 明文认证记忆**(`_testBridgeCacheState` 加可见性)。⑪**L-12 executor destroy 注销 scene_tree_changed**(防 sync 中途销毁双重消费)。⑫**L-13 inflight 原子写**(临时文件+rename,防半截 JSON 致诊断失忆;clearAll 顺手清 tmp)。⑬**L-14 audit 轮转跨进程锁**(per-file `.lock` 内容 pid,活 pid 持锁跳过/陈旧锁覆盖,防多实例交错丢行;窄竞态窗诚实注释)。⑭**L-19 install-plugin usage 文案**改真实调用形态(路由表无此子命令)。⑮**L-20 web-gui Host 校验**——loopback 白名单防 DNS rebinding(`/mcp` 例外归 handler 自理;有意不拒「无 Origin 写请求」——那是 curl 带 token 合法通道,浏览器跨站写必带 Origin 已被拦,plan 字面项偏离见审查文档)。⑯**L-22 登记 pid/port 整数+范围校验**(拒 NaN/负数/小数/超界)。⑰**L-24 scoring 报告路径**——固定落输入旁 `score-report.md`,自定义 outPath 不再被 Markdown 反向覆盖。⑱**L-25 tscn 摘要递归防环**(visited+深度 64;实测当前键构造下环不可达,纵深防御)。⑲**L-26 check-tool-count main 直跑守卫**(import 不再杀测试进程)。⑳**L-27 project.godot 读取 10MB 上限**(错误返回非崩溃)。㉑**L-28 CI 加固**——3 workflow 18 处 `uses:` SHA 固定(6 action,tag 注释保留);changelog-sync 门禁升阻断;diff-matrix 扩 description/optionalParams/size 三维(size 兜 inputSchema 内部变化,params 集合不变时的唯一信号);budget 时序注释订正(即时校验已由 H-5 前置达成)。**明确不修**:L-10(legacy 明文认证降级——已披露的本机威胁模型取舍,高安全走 `GODOT_MCP_EDITOR_REQUIRE_CR_AUTH=true`);L-29 已随 P2 批 M-8 收口。**审查外顺手修(P3 批收尾发现)**:android `runAdb` 的 `execFileSync` 补 20s 超时——adb daemon 病态环境下同步挂死 worker 事件循环连 testTimeout 都无法触发,实测拖死整个全量(与 L-17 installer fetch 超时同族);审查 B-1/N-1/N-3(game.md 重生成/README 子数/codecov SHA peel)已清偿。审查文档 `docs/reviews/2026-10-22-review2-p3-fix.md`(初判 BLOCKING,清偿后终判 SHIPPED)。

- **fix(tools/cli/web-gui/core/ci): 2026-10-22 审查第二轮 P2 下迭代批——11 项 Task 13-18(计划 `docs/plans/2026-10-22-review-round2-fix-plan.md` Batch 3,不 bump 版本——未动 rule-templates/.claude/rules)**:①**M-4 project_replace dry-run 零副作用**——原残留清理无条件扫项目根+一级子目录删 `*.bak`/`*.mcp-tmp`(dry-run 也删用户自备份;`.mcp-tmp` 后缀从未产生过,原注释命名空间失实);现仅在真实写入前清 matchedFiles 同路径的 `.bak`/`.tmp` 历史残留(工具可证命名空间),命名空间外用户文件不动。②**M-5 setup/uninstall 失败退出码**——`adapter.configure`/`unconfigure`/`--purge` 删除失败累计 `failed`,存在失败 `process.exitCode=1`(原 catch 只打印 ✗ 仍 exit 0,CI 无法区分「已完成」「全部失败」「无可做」)。③**M-6 npx 路径判定收紧**——`hasTempSegment` 由「任何 `.` 开头路径段」改显式集合 `.package/.staging/.package-tmp`;`~/.npm/_npx/<hash>/...` 与 `~/.npm-global/...` 不再被误判临时 → 输出 `npx godot-mcp-enhanced`(缓存清理后配置不损坏,README 推荐试用方式)。④**M-8 JSONC 反配置注释保护**——`json-config.ts` 新增 `readJsonConfigForUnconfigure`(损坏 JSON 仍抛错不动文件;JSONC 特征先落 `.jsonc.<uuid>.bak` 备份再重写),`json-adapter`/`antigravity`/`opencode` 三处 unconfigure 换用(原 `readJsonForCheck` 纯读,剥注释重写静默毁注释无备份,L-29 同源一并收口)。⑤**M-9 editor-e2e 权限**——`permissions:` 补 `contents: read`(原仅 `issues: write`,其余权限收为 none,私有 fork checkout 失败)。⑥**L-15 headless 超时不裸 resolve**——超时分支 `forceKillTree` 后等真实 `close` 再 resolve(流句柄不悬空);kill 失败 5s failsafe destroy 流强收防 Promise 永悬。⑦**L-16 zip 目录条目校验**——目录条目(尾 `/`)同样过 `assertSafeEntryName`(`../evil-dir/` 不再跳过),并加 `resolve` 前缀硬验(产出必须仍在 destDir 内,纵深防御)。⑧**L-17 installer fetch 超时**——版本查询补 `AbortSignal.timeout(10s)`+重试上限 2,下载补 300s 整体超时(超时走既有断点续传重试链;原裸 fetch 弱网挂起永久卡住安装)。⑨**L-18 addon 删除比对分发清单**——`diffAddonForRemoval` 纯函数比对项目 addon 与本仓分发(`addons/godot_mcp_server`,逐文件内容):一致删/用户改过(modified)与自加(untracked)保留并警告;`<file>.uid` 且分发存在 `<file>` 视为引擎伴生可删;分发目录不可用保守跳过(原 `rmSync recursive` 整删连坐用户文件)。⑩**L-21 POSIX 端口归属探测**——`probePortOwnerPidDefault` 补 POSIX 分支(Low-2 原仅 Windows):linux 先 `ss -tlnpH` 解析 `pid=` 再 `lsof` 回落,darwin 直 `lsof`;解析提为 `parseSsOwnerPid`/`parseLsofOwnerPid` 纯函数跨平台单测;工具缺失返 null 回落纯探活(与 Windows 失败语义对称)。⑪**L-23 opener 去 shell 拼接**——`defaultOpener` 普通 tab 模式 `exec(拼接串)` 改 `execFile` 参数数组(win 经 `cmd /c start ""`;mac `open`;linux `xdg-open`);token 已走 hash fragment(批4-T10 先例)。验证:lint 0 errors/532 warnings(≤533)+build 零错+全量测试全绿+新增 22 用例(M-4×2/M-5×3/M-6×5/M-8×4/L-15×2+1 改造/L-16×1/L-17×1/L-18×2+fixture 对齐分发/L-21×4/L-23×4)。
- **fix(verify/docs/core/test): 2026-10-22 审查第二轮 P1 本迭代批——7 项 Task 6-12(计划 `docs/plans/2026-10-22-review-round2-fix-plan.md` Batch 2,不 bump 版本——未动 rule-templates/.claude/rules)**:①**H-2 frame_sequence 归档链路(验证可信)**——归档 copyScript 由普通 `executeGdscript`(默认沙箱,`FileAccess.open(...WRITE)` 必拦,每帧 `compile_error` 假红)切 `executeGdscriptTrusted`(脚本全服务端拼接:仅 proof `run.dir`+定值 frameName 参与,无用户输入);`run.dir` 嵌入前统一正斜杠+转义引号(修 Windows 反斜杠在 GDScript 双引号串内非法转义);acceptance 汇总移出「断言非空」块——有 acceptance 对象即汇总,`frame_sequence.error` 纳入 `passed`(帧捕获失败即验收失败,不再静默通过),错误透出 `frame_sequence_error` 字段;proof 清理随汇总一并移出(仅有 frame_sequence 无断言场景同样清理,L-4 方向);断言上限 20 早退路径保留。②**H-5 文档漂移**——`manage-tools.ts` 两处「全量 45 工具×action」去数字(防再漂移);README.md 计数修正 read 134+write 112→133+113(matrix 聚合实测);README.en.md `240+ actions`→`272`、AI 闭环段 legacy 工具名改合并工具表述(`script(write_script/edit_script)`/`validation(...)`),`validate_scripts` 注明 legacy 别名+完整编译指向 `npm run check:gdscript`;`src/instructions.md:3` 删 npm 包不含的 `docs/capability-matrix.md` 引用;46 篇 `docs/tools/*.md`+matrix 经 `build-matrix`+`gen:tool-docs` 再生成至 v0.35.0;ci.yml check job 新增 `Generated docs drift gate (H-5)`(重生成后 `git diff --exit-code` 堵 npm 分发文档与实现漂移)。③**H-6 snippet root 重命名词法安全化**——`wrapSnippet` 增 `declaresRoot` 守卫(declarationLines 无 `var root` 声明时整段跳过重命名,修主害 `get_node("/root/Main")`/字符串/注释被误改);有声明时替换走新 `renameOutsideLiterals`(字符串字面量整段保留+引号外 `#` 注释整段保留,仅代码段 token 替换)。④**M-1 autoload 实例入树**——`createAutoloadLoaderScript` 在 `_initialize()` 调用前 `add_child(instance)`,用户脚本(extends Node)的 `get_tree()`/节点树 API 不再恒 null。⑤**M-2 POSIX 强杀升级**——`forceKillTree` 增 `{ignoreKilled}` 选项:`killProcess` 5s 兜底改走升级路径(不被 `proc.killed` 短路),POSIX 分支 `ignoreKilled` 时直接 `SIGKILL`(SIGTERM 已证无效再发同信号无意义;Windows 二次 taskkill 幂等无害)。⑥**M-3 close 幂等**——`GodotServer.close()` 实例级 `_closePromise` 复用(并发/重入同一 Promise,清理链恰执行一次);transport `server.close()` 提为清理链第一步(停止收新请求先于进程级清理,onSelfRestart 窗口内不再处理新调用,logger 全容错故链内日志安全)。⑦**M-7 集成测试串行化**——`vitest.config.ts` 改 Vitest 4 `test.projects` 双池(计划模板的 `vitest.workspace.ts` 系 Vitest 2/3 机制,4.1.11 已移除,现场适配):unit 保持并行,`godot-integration`(`test/integration/**`+`test/tools/*integration*.test.ts`+依赖真 Godot 的 e2e smoke)`fileParallelism: false` 文件级串行——消除共享 fixture( `test/fixtures/real-project`+固定输出路径)并行互踩;新增 `test:unit` script,`test:integration` 改指 `--project godot-integration`;coverage 聚合与阈值(76/67/80/77)在根 config 保留不动。**测试**:新增 11 用例(H-2 2+H-6 3+M-1 1+M-2 3+M-3 2)。验证:lint(0 errors/532≤533 warnings)+build+`npm test` 全量 **7324 passed/95 skipped/0 failed**(5 轮 4 绿,第 2 轮 1 次计时型 flaky 未复现,与基线同款)+覆盖率 80.93/73.3/84.2/82.8 全超阈值+`check:gdscript`(4.7.2 exe 直指,40 files errors=0 warnings=0;注:`godot.cmd` 统一入口经该工具 spawn EINVAL 假绿,须用 `.exe`)+tool-count 46/272 一致+H-5 门禁本地预跑(提交后重生成零 diff)。
- **fix(security/ci/verify/cli): 2026-10-22 审查第二轮 P0 发布阻断批——5 项(计划 `docs/plans/2026-10-22-review-round2-fix-plan.md`,审查 `docs/reviews/2026-10-22-全维度项目审查-第二轮.md`,第三方审查 `docs/reviews/2026-10-22-review2-p0-fix.md` 判定 SHIPPED WITH NITS,不 bump 版本——未动 rule-templates/.claude/rules)**:①**C-1(Critical)动态工具 action 级风险解析**——`METHOD_TO_TOOL` 值类型升级 `DynamicToolMapping{tool,action,actions?}`,`animation_track`/`animation_keyframe` 登记 GD 短 action 表(add/remove[/update],与 `animation_commands.gd` 硬校验取值一致);`resolveDynamicTool` 增第二参 `actualAction`——actions 表缺该 action 返 undefined(fail-closed);ToolDispatcher 四调用点(confirm 门/action-gate/audit middleware/confirm 审计)同口径接真实 `args.action`,堵 `animation_keyframe{action:"remove"}` 按默认 `add_keyframe`(read)判定致破坏性操作无确认执行;mjs 独立副本同步三条 actions,contract 测试解析器支持新形状;新增 8 测试(contract 5 + dispatcher 3)。②**B-1(Blocking)Dockerfile 启动配置**——删 `ENV GODOT_MCP_UNRESTRICTED=true`(与生产模式 FATAL 检查冲突,容器启动即 exit 1);ci.yml 新增 docker-smoke job(build 镜像 + stdio initialize 握手)堵启动回归。③**H-1 截图陈旧文件**——captureScreenshot 运行前 `unlinkSync` 旧输出,堵 Godot 失败/超时时 `existsSync` 命中上次旧图返回假成功(视觉验证/verify_delivery 证据链防假通过);重试分支仅 `!existsSync` 进入天然无旧文件。④**H-3 断言结构化协议**——wrapper pass/fail 两分支各输出 `_mcp_output("assert_protocol_pass","true"/"false")`;无 expect 时 passCond 修正 `"false"` 字符串语义错误;新导出 `resolveAssertionPass` 为判定唯一口径(协议缺失/非 true 一律 fail-closed,expect 匹配 TS 侧双保险);workflow/delivery 判定切换,actual 提取从 `startsWith('assert_')` 改显式 `assert_result`(防误命中新协议字段);计划测试样例自相矛盾(用例 2/3 同输入反期望)按 fail-closed 语义修正输入构造。⑤**H-4 install 非交互退出码**——runInstall 对齐 uninstall 先例:非 TTY 且无 --yes → `EXIT_CODES.EXIT_USAGE`(2) + 指引,不发起版本查询/下载(原实现 'cancelled by user' → exitCode 0,CI 误判成功);新增 `--yes` 旗标,versionTag 过滤 `--` 前缀。验证:lint(0 errors/532≤533 warnings)+build+定向面全绿(contract+dispatcher 131/screenshot 系 8 文件 64 含 test/screenshot-2d.test.ts/assertions+workflow+delivery+e2e 151/test:cli 230)+全量 npm test 7310 passed/95 skipped(3 failed 为 ui-import/ui-layout 集成计时型 flaky——审查报告 M-7 已记载的本批前同款失败,隔离重跑 17/17+5/5 全过,非本批引入)+check-command-docs-drift+STRICT check:rules-sync 通过。审查 Nits:P1 批补 audit 侧 C-1 端到端测试锚;空 action 口径差异('' 时 confirm 门更保守先拦,无绕过)留档。
- **fix(security/core/web-gui/test/ci): 2026-10-22 全维度审查修复落地 15 项(审查文档 `docs/reviews/2026-10-22-全维度项目审查.md` 判定 SHIPPED WITH NITS,不 bump 版本——未动 rule-templates/.claude/rules)**:①**安全最重项 Major-S1(B5 批 open 项清偿,增量×安全两子代理交叉确认)**——`godot-finder.ts` 项目级 override 三来源(`.godot/mcp-godot.json`/`project.godot [godot_mcp]`/`.godot-version`)从 `origin='auto'` 收紧为 `'override'`:三来源均为项目内 AI 可写文件,与已收紧的工具参数面威胁链同构(白名单未配置时 fail-closed,被拒回落 GODOT_PATH env/自动发现链);README 安全段例外声明同步扩展+迁移说明;`godot-finder.test.js` 既有项目 override 用例 describe 级 stub UNRESTRICTED(专注读取/优先级语义),新增 fail-closed 拒绝回落 env + 白名单放行 2 用例(注意 `test/setup.js` 全局设 `GODOT_MCP_UNRESTRICTED='true'`,新用例须显式覆盖为空串才测得到真路径);②**Major-A1(eslint console 门禁覆盖缺口)**——files 清单补 `src/resources.ts`(GodotServer readMcpResource 消费的 server 可达面,I-1 同类漏项复发)+ `src/packaged-skills.ts`;③**Major-F1(fixture 供给链断链)**——`check-gdscript.ts` 新增 `listPluginAssets`(.cfg/.tscn 随链填充,原只拷 .gd 致 CI 全新 checkout 上插件悬空启用、`check:gdscript` 编辑器模式覆盖落空,本地磁盘残留副本掩盖断链),main 加 plugin.cfg 在场自检(缺失 → incomplete 硬否决,防 core 层 ERROR 不匹配 RE_ERROR 的假绿);`git clean -xdf` 模拟全新 checkout 复验 errors=0 闭环;④**N-6 下沉(B5 批 deferred 清偿)**——`packagedSkillsDir/listPackagedSkills` 从 `cli/skills.ts` 下沉 `src/packaged-skills.ts`(零副作用纯函数:无 env/写盘/console),server 基础设施(resources.ts)不再依赖 CLI 模块,路径计算随层级变化调整为一级上溯(仓库根/skills 与包根/skills 双场景);⑤**Low-1(M-1 收尾)**——ci.yml 接线 `check:path-coverage`(脚本已 --strict 且 0 违例,观察期结束);⑥**Low-2 + Nit-3(restart 端点)**——kill 前新增端口-PID 身份绑定(Windows `Get-NetTCPConnection` OwningProcess 与登记 pid 比对,不匹配 409;`probePortOwner` 构造器注入对齐 isPidAlive 先例;非 Windows/查询失败回落纯探活)+ 成功日志/审计移到全部验证通过后(原时序在陈旧登记场景落 ok:true+ok:false 矛盾双审计);server-http 新增 owner-mismatch→409 用例;⑦**Medium-T1(测试)**——`check-test-quality.mjs` WEAK_RE 增补 `expect(true).toBe(true)` 恒真断言形态(原检测盲区),全仓 2 处残留清零(Cleanup 块改删除后不存在断言/blender 占位改 it.skip);⑧**Medium-D1(文档)**——`check-changelog-sync.mjs` 检测前缀从限定 `fix(security|reliability|correctness)` 放宽为 type 前缀 `^(feat!?|fix!?|BREAKING)`(原对本仓 fix(core/web-gui/cli) 主流风格全部失明,豁免语义应基于 type 而非 scope 拼写),放宽后 8 个待检 commit 验证无误报;⑨**Nit 批**——`resources.ts` 裸前缀剥离残留第 10 处改 `relPathOf`(R3-tools 补漏)/`wiring-projects.test.ts` 删 vi.mock 后零引用的 `executeRunProject` 存量 import(55ff49ad)/probeCr 与 degradeProbeLegacy data 处理 while 多行循环化(对齐既有处理器,同包多行不再等下一 data 事件)/`_doConnect` 降级记忆分支补 `!_requireBridgeCrAuth()`(防御对称性收口)/SLIM-a 用例名去快照数字(校准史留注释)/10 个 e2e 文件 16 处 afterAll 统一清 `GODOT_MCP_BRIDGE_PERSISTENT_SECRET`(跨文件 env 泄漏)。验证:lint(0 errors/533 warnings=锁定值)+build+`check:gdscript`(4.7.2,git clean 复验 errors=0 warnings=0)+定向面全绿(godot-finder 42/skills 10/resources 26/server-http 51 含新增用例/game-bridge 61)+全量 npm test+8 项对账脚本(check:changelog-sync 放宽后 8 commit 全登记/modules-sync 44/tool-count 46/272/ssot 零漂移/budget/rules-sync STRICT/path-coverage/test-quality 830≤860)。

- **fix(addons): 编辑器 undo 历史上限——根治 AI 工作流下编辑器内存单调增长(2026-10-21,40GB 内存事故溯源批,不 bump 版本)**:①**背景与根因**——AI 经 MCP 的每次 mutation(生产调用实测 37 处,剔注释口径逐行复核:node 4/ui 8/animation 7/particle 5/nav 5/animtree 4/scene 2/asset_placer 2;初版误计 50 系 grep -c 含文件内注释,审查 Nit-1 抓出后修正)都 commit 进编辑器 undo 栈,而 UndoRedo.max_steps 默认 0 = 无上限(官方文档),长 AI 会话数千次编辑致编辑器内存单调增长(40GB 事故三因子之一;引擎侧另有 #74698/#82769 已知泄漏叠加)。②**实现**——`undo_manager.gd` 新增 `MAX_UNDO_STEPS=200` 与 `_cap_undo_history()`:EditorUndoRedoManager 自身无 max_steps(继承 Object 零属性,直接 set 会运行时报错),须经 `get_history_undo_redo()` 对各 history 的 UndoRedo 设置;create_action 无 custom_context 时按首个操作推断目标 history(Node→当前编辑场景,非 Node→GLOBAL_HISTORY),故 global+当前场景两条都盖(幂等,每次 create_action_mixed 调用);场景未打开时只盖 global。上限作用于共享栈(含用户手动编辑),取 200:截断 AI 会话增长、手动 undo 深度基本无感,更深回滚走 git。③**测试**——`test_undo_manager.gd` 新增 `test_create_action_caps_undo_history`(断言两条 history 的 max_steps 落位;不触发 200+ 步真实裁剪避免污染用户历史——裁剪语义由引擎文档保证),头部覆盖清单 5→6 funcs。④**部署注记**——addons 为复制品非符号链接,目标项目(CardGame2 当前 0.23.0)需回补部署修复方生效(方案 B:单文件回补验证收益后另批全量升级;0.23 副本调用方经 grep 实测全部只用 create_action_mixed,整文件覆盖兼容);编辑器行为测试需编辑器上下文,随部署执行。验证:lint(0 errors/533 warnings=锁定值)+build+npm test **7282 用例全绿 exit=0**(首跑 1 失败连续两轮未复现判 flaky)+check:gdscript(4.7.2 console,errors=0 warnings=0)+CI 同款 report 断言 PASS。
- **feat(bridge/qa/cli/resources): 五条建议试点批 B1-B5(2026-10-19,方案 `D:\GitHub\_notes\2026-10-19-五条建议落地方案.md`,第三方审查 `docs/reviews/2026-10-19-五批次试点-第三方审查.md` 判定 SHIPPED WITH NITS,不 bump 版本——未动 rule-templates/.claude/rules)**:①**B1 find_ui_elements 语义查询增强**——GD 侧 `_cmd_find_ui_elements` 加 `role` 过滤(11 值语义角色白名单 `_UI_ROLES`,与 `_ui_role` 返回值一一对应;非法值报错防拼错静默空结果)+ `match` 匹配模式三态(wildcard 默认=现状 Godot match 语法扫 name/text,向后兼容;exact=全等;contains=子串;exact/contains 额外扫 label 语义通道);TS 侧 schema 描述 + handler 透传;fixture `setup_b1_ui()` 动态建 8 种 role 控件(用例内显建不扰动既有断言集);e2e OBS-n 覆盖 11 role 值集合断言 + 三 match 模式语义 + 非法值报错。②**B2 qa 报告 UNMEASURED 状态**——Feel Gate 语义"无法测量的检查不是通过":wait 超时三分支(节点不存在 `exists===false` / wait_for_property 的 error `Node not found` / 属性缺失 `current===null` → UNMEASURED,detail 注明缺什么前提;目标存在但值不符 → FAILED 维持;其他 error → ERROR 不放松);**step_until 假绿修正**(原实现无条件 PASSED,`predicate_met=false`(帧耗尽/wall 超预算)与 result 层 `error`(node/property not found)被无视——现按三态判定,依赖假绿的既有套件将如实转红);summary 加 `unmeasured` 计数(计入 not-passed,整体仍 FAILED 但可辨);md/CLI 渲染与旧报告 diff 向后兼容(旧格式无字段按 0)。③**B3 skills 安装面 + skill:// resources**——CLI `skills install --client <name>`(CLIENT_SKILLS_DIRS 映射只收实锤机制:claude-code/zcode;--client 与 --target 互斥;未知 client 报错列支持项);server resources 挂 `skill://<name>/SKILL.md`(list 不依赖 projectPath,无项目也可发现;read 通道形态白名单正则 + resolve 前缀复核双防线,`../` 等逃逸形态实测拒)。④**B4 typed outputs 试点**(报告 `docs/reviews/2026-10-19-B4-typed-outputs-试点报告.md`)——`structuredResult()` 双通道帮助函数(content 保留 JSON 文本=旧客户端零变化 + structuredContent 挂同对象=modern 客户端免 parse);**完整试点 2 个单形态工具**(`godot_get_context`/`godot_list_instances` 声明 outputSchema,token 增量实测 1350B,总量 116524B 在 116*1024 warn 线内);**game 3 个机器消费 action**(find_ui_elements/monitor_poll/watch_poll)输出侧挂 structuredContent(多 action 工具无法对单 action 如实声明工具级 schema——方案原定试点对象是 action 而非工具,落地修正记录于试点报告);wire 测试(真实 SDK + InMemoryTransport 双协议版本:2025-11-25 + 2025-06-18,后者才是 outputSchema 引入前的真 legacy 面)断言广告侧 schema 透传/双通道等值/legacy 零回归;extract.ts schemaBytes 口径修正(含 outputSchema,原口径漏报增量)。⑤**B5 serena untrusted 对照安全检查(只读)**——报告 `docs/reviews/2026-10-19-B5-serena-untrusted-对照检查.md`:路径解析对照(deny-by-default/junction 双侧 realpath/跨盘前缀边界)无新漏洞;**发现-1(阻塞级,open)**:`tryProjectOverride` 的项目级 godot_path(`.godot/mcp-godot.json`/`project.godot [godot_mcp]`)走 `origin='auto'` 校验(白名单未配置放行),且优先级高于 GODOT_PATH env——与 2026-10-13 M-2 已收紧的工具参数面威胁模型同构(项目内 AI 可写 + 签名可伪造 → spawn 任意 exe),建议单开批 `fix/project-godot-path-override-origin`。锚校准三处同步:SLIM-a 9200→9800(schema 9699B 实测)/budget warn 112→116KB(116524B 实测,二进制口径)/SLIM-c 与 THRESHOLDS 测试同步。审查 Nits 本批修复:N-4(get-context 降级路径同走 structuredResult + 补 mode:null 满足 schema required)/N-5(budget 注释改二进制口径)/N-8(readSkillResource 死代码防线注释标注纵深冗余);N-2(GD 侧 wait_for_property 补 property_exists 字段区分属性缺失与 null 值)/N-3(label 通道独立测试证据)/N-6(packagedSkillsDir 下沉共享层)留后续批。验证:lint(0 errors/533 warnings=锁定值)+build+`check:gdscript`(errors=0 warnings=0)+全量 npm test **7293 用例全绿**+e2e L2 p7(14 用例含新 OBS-n)+build-matrix/diff-matrix no drift+check:budget 0 error。

- **fix(core/web-gui/test): CI 首跑修复批——7 项(2026-10-14,不 bump 版本)**:①**probeCr/degradeProbeLegacy 已解析行未消费**(R2-core 引入的发布级缺陷)——challenge 行永远停在 buffer 头部、authenticated 响应永远解析不到 → isBridgeReady 永超时 → CI Linux 两个 Godot job 的 bridge e2e 全挂;批内 mock 测试对每次 auth_proof 都回包,掩盖了该缺陷(本地复跑甚至因微任务风暴挂死)。修复:对齐 bridge-client 既有处理器(:552/:654/:835)的消费语义 `buffer = buffer.substring(idx + 1)`。②**M1 清扫竞态(两轮修复)**——server start() 的 sweepStaleRegistrations 自拼 regOpts 字面量漏带 isPidAlive 注入,fire-and-forget 清扫按真实探活删掉测试伪造 pid 的登记(Windows 碰巧清扫先完成、Linux 慢 IO 下后跑 → restart 404 非 409);第一轮改为复用 `this.regOpts()` 后暴露反向竞态(401 用例注入 `()=>false` 的清扫晚于邻用例写自己登记执行 → 删掉其 `<pid>.json`,CI 二轮 `me?.current` undefined)。最终设计:**注入 isPidAlive 时不执行启动清扫**(注入是测试读路径语义;生产无注入行为不变),start() 参数归一复用 `this.regOpts()`,测试从此对清扫确定化。③④**R1-tools 测试漏更**——guard.test.js/risk-declarations.test.ts 未随 import_resources risk read→write 更新(确定性失败,本机全量未跑完+批内定向未覆盖而漏网,CI 首跑抓出)。⑤**M3 测试契约反了**——json-config 用例仍断言「JSONC 解析成功不触发 backup」,与 M3 设计(剥离检测命中即落 `.jsonc.<uuid>.bak` 保注释可找回)矛盾;更新为断言备份在场且内容含注释原文。⑥**kb-api fixture 平台写死**——parseRepoMapLine 用例硬编码 Windows 盘符路径,Linux 的 isAbsolute 正确拒绝 → null;fixture 改平台自适应(repoPath 走本机绝对路径语义,映射表本就是本机 git cwd)。⑦**macOS doctor 退出码**——main-entry-symlink 断言 doctor exit 0,但 macOS smoke 是「非 Godot 子集」runner,doctor 按设计 hasError→exit 1;退出码白名单 [0,1](用例本意验 issue #71 路由可达,回归形态「exit 0+零输出」仍被输出断言拦截)。验证:build+lint(0 errors/533 warnings=锁定值)+受影响 7 测试文件 **409/409 全绿**(game-bridge 58 含原微任务风暴用例修复后正常通过)。

## [0.35.0] - 2026-10-14

- **fix(core/tools/web-gui/addons/test): 全维度审查修复落地批——19 项(2026-10-14,审查文档 `docs/reviews/2026-10-14-全维度审查修复落地.md`;上游报告 20 项核心发现逐项核实属实,R2-tools 验证后果断言有偏差降级 Optional 仅修真漏点)**:①**C1 workflow inputSchema 漏合并 batch 7 参数(发布阻断级——真实调用 100% 被未知参数拒绝)**——`batch-tools.ts` 新导出 `BATCH_ACTION_PARAMS` 单源,`workflow.ts` schema 展开引用(两处声明零 drift);SSOT 检查器(`scripts/check-ssot-params.mjs`)新增 `SSOT-DELEGATE` 跨文件委托标记追踪(委托文件键池并入对账)——v0.18 工具吸收"只搬 handler 委托不搬 schema 声明"的三层自检盲区(直调 handler 测试/文件归属 SSOT/自洽 matrix 各自正确地漏过跨文件委托形态)补上跨文件对账机制;②**core 四项**——R1 `executeToolCall` 消费 `ctx.args`(middleware 可变载体)替代闭包原始 args:elicitation 补参到达 handler + 审计 after-hook project_path 注入 footgun 一并消除(变异验证:还原 bug 测试红/恢复修复绿)/R2 bridge `probeOnce` 改 auth_begin challenge-response 探测——合法 challenge(≥16)才发 HMAC proof(**secret 不上线**),遇 JSON-RPC error(旧 bridge)对齐 `_doConnect` 降级矩阵(重开 socket 明文一次,REQUIRE_CR_AUTH 拒降级)/R3 `createSessionDir/cleanupOldSessions` 纳入 try/catch,异常路径释放 short-running slot(对齐 writeTempScript 同款语义)/R4 `_confirmExecute` 入口对 pending(toolName,args) 重跑 `_enforceGates`(profile 硬隔离+action-gate 二次验证);③**tools 五项**——R1 `import_resources` risk `read→write`(批量 writeFileSync 落盘不再零确认)/R3 抽公共 `relPathOf(absPath,projectPath)`(归一分隔符/盘符大小写后剥前缀,失配 throw)替换全部 9 处裸 `f.replace(p+sep,'')`/R4 `serializeGdValue` 全部 `_type` 分支(Vector3/Vector2/Color)补 `typeof number` 守卫/R5 dev_loop 运行时上限:bridge.queries>10 与 acceptance.assertions>20 显式拒绝(对齐 schema maxItems;早退路径清 proof 目录)/R2(降级)`workflow.ts:766` `Unknown action:`(非 Error: 前缀)改 opsErrorResult——其余报告点位经核实 dispatcher healthSample after-hook 已系统性补打 isError=true,不漏;④**CLI/WebGUI/Daemon 六项(M1-M6)**——M1 restart 端点 kill 前端口探测二次验证:登记端口 TCP 可连才放行 killPidTree,连不上(登记陈旧,PID 存活可能是复用的无关进程)→409 拒绝/M2 CLI 壳 spawn 挂 `child.on('error')`(防未捕获异常打崩 CLI)+`child.pid??-1` 改无效 pid 显式 throw/M3 合法 JSONC(注释/尾逗号)剥离检测(stripJsonc 前后长度)命中落 `.jsonc.<uuid>.bak` 备份+warn(重写纯 JSON 丢注释防数据损失;备份失败降级不阻断)/M4 端点级错误统一走 GUI_STRINGS:新增 27 个 `err.*` 键,server.ts 62 处英文硬编码字面量→`guiText(lang,key)`,GET 端点/kb/files 方法签名补 lang;审计 detail 保持英文标识符(机器消费/API 契约);三个 API 契约点用独立键(en 与原字面量逐字一致,复用语义近似键会悄悄改变 en 响应文本破坏既有匹配)/M5 reimport fire-and-forget 加 race 超时(10min 兜真挂死,正常数十秒级导入不误伤)+超时按失败走 pushImportDone 释放 import-mutex+timer unref 防拖进程退出/M6 自愈端口段运行期推导——CSP/ACAO 函数化(`buildWebGuiCsp/buildHealthAcaoRe(portStart)`)按实例 portStart 构建(portStart=0 随机分配语义回落默认段);INDEX_HTML 内联脚本改读 `meta[name=mcp-self-heal-ports]`(**不能改脚本字面量——CSP sha256 校验,发送期替换会 hash 失配被自家 CSP 拦;参数化走 script 外 meta 通道**,缺省回落 9550-9569);portal.ts 扫描段跟随+默认段兜底双扫;⑤**addons 两项**——R1 registry 写登记优先取 websocket_server **实际监听端口**(新增只读访问器 `get_effective_port()`,is_listening 判定;`_enter_tree` 先建 WS(同步 listen)后建 registry,时序保证查询时端口已定格;取不到回落配置链——文件名/port 字段与监听一致,多实例不再互覆)/R2 `.mcpbignore` 追加 `面板入口.html`/`面板独立窗口.bat`(运行时生成物内嵌明文 token,堵 mcpb pack 分发泄漏通道);⑥**test 三项**——R1 `expectHasText` 更名 `expectAnyOutcome`(容错语义显式化:报错也绿,环境依赖用例专用)+godot_list_instances/godot_list_dynamic_routes 2 处确定性用例升级 expectSuccess/R2 lint 范围 `src/`→`src/ test/ scripts/`(config 补 vitest/Node globals 消 1759 处 no-undef 假阳性)/R3 test/scripts 存量真 error 项降 warn+`--max-warnings 533` 锁定当前值(新增即红,存量增量清偿;src/ 维持全 error 零容忍;顺手修 6 处真问题)。新增测试:`test/workflow-batch-schema-regression.test.ts`(8 用例,经 validateArgs 全链路)+`test/elicitation-args-plumbing.test.ts`(端到端判别断言+装配源码断言)。验证:lint(0 errors/533 warnings=锁定值)+build+`tsc --noEmit`+`check:gdscript`(errors=0 warnings=0)+SSOT 46 工具零漂移+STRICT rules-sync 9 模板双向一致+modules-sync 44 import 对账+e2e-l2-coverage 全覆盖+定向面全绿(elicitation 2+batch-regression 8+batch-tools 22+game-bridge 58+confirm/executor/scene/middleware 130+validation/tool-registry/instance/cli 126+web-gui 459+e2e 72);全量 vitest 本机 30min+ 不收敛(慢 IO+测试大量 spawn 子进程的环境性问题,与上游报告第六节一致),以 CI 为权威基线。

- **feat(web-gui): 面板国际化(i18n)——中英文界面切换 + 后端错误消息按 Accept-Language 双语(2026-10-13,不 bump 版本——未动 rule-templates/.claude/rules)**:①**字典层**——新增 `src/web-gui/i18n.ts`:`GUI_STRINGS` 全量双语字典(~250 键,zh 值为抽取前原文案逐字保留=html.test.ts 中文断言锚;en 术语不硬翻:Godot/daemon/stdio/vault 保留),键按区域前缀组织(`status.*` 状态栏/`err.*` 错误子句/`net.*` 网络异常/`proj|sess|inst|out|logs|stats|files|preview|hex|ed|kb|set.*` 功能区/`portal.*` 入口页/`set.stage|set.save|files.save.*` 后端消息);`serializeI18nForInline(prefixes?)` 以 `${JSON.stringify}` 插值内联进模板字符串(不经模板转义——2026-09-30 死锁根因家族免疫;`<`→`\u003c` 防 `</script>` 截断);`guiText(lang,key,params)` 后端取值;`pickGuiLang(acceptLanguage)` 解析(zh*→zh,其余→en,缺省 zh)。②**主面板前端**(html.ts)——内联脚本头部注入 `I18N/LANG/t(key,params)` 基础设施:LANG 检测链 localStorage(`gui-lang`,手动切换持久化)> navigator.language(zh*→zh)> 默认 zh;t() 缺 key 回落 zh 再回落 key 本身(漏译可见不破布局);静态 HTML 段中文保留为 zh 兜底(noscript 可用)+ `data-i18n/-title/-placeholder/-aria-label` 属性,en 时 `applyStaticI18n()` 启动即替换(同步 `documentElement.lang`/`document.title`);JS 动态文案 ~270 处全面换 `t()` 调用(约 20 处拼接型改 `{name}` 占位参数);header 右侧语言切换按钮(zh 显「EN」/en 显「中文」)→ 写 localStorage → `location.reload()`(动态文本全经 render* 从 state 重建,reload 是唯一无残留重建方式);**t() 遮蔽防御**——safeBody/renderLogs/renderStats/会话与实例委托处理器等 7 处局部变量/回调参数 `t` 改名 `txt/ts/ts2/rowStat`(遮蔽全局 t() 会让回调内 `t('key')` 调字符串报 TypeError)。③**入口页**(portal.ts)——`portal.*` 前缀过滤内联 + navigator.language 自动检测(无手动切换:页面存活数秒即跳转;file:// 与 http origin 隔离读不到主面板偏好,注释明示);死页引导文案链接嵌套拆 pre/link/post 三段。④**后端消息双语**——浏览器 fetch 原生带 Accept-Language,`WebGuiServer` settings save/verify 与 files saveText 路由 `pickGuiLang(req.headers['accept-language'])` 传参;`SettingsApi.verify/save` 增可选 `lang` 参数(缺省 zh 向后兼容;service 每 server 一个而语言每请求一个,故方法参数而非构造器注入);settings-api 的 GODOT_STAGE_MESSAGES 等消息表值改字典键按 lang 取值(files-api 的 .gd 沙箱拒绝括号说明同);审计留痕 error 保持英文 stage 描述不动(机器读)。⑤**范围外(明示)**——dashboard TUI(英文现状)、MCP 工具描述/CLI(token 预算 120KB 硬线约束)、kb-api 的 '开发日志'/'任务看板.md' 等 vault 文件命名约定(数据非 UI)。测试:新增 `test/web-gui/i18n.test.ts`(zh/en 键集与占位符一致、内联 JSON 与 GUI_STRINGS 逐字节一致、静态 data-i18n 与 JS t() 引用键全在字典、切换机制接线、pickGuiLang 解析)+ html.test 6 处断言锁 t() 新形态(401 文案计 t('err.authExpired') 调用数、实例组标题锁 t() 键、h2 锁 data-i18n 属性形态)+ server-settings lang 传递用例(含 Accept-Language=en→en)+ settings-api service 层 en 用例;CSP hash **二十次重锚**(`wq1vHgXW…`,含审查 B-1/Nit-1 修复轮换)。**审查收口(第三方 code-reviewer)**:B-1 Blocking——renderStats 时序图循环 `ts.forEach` 是防遮蔽改名 `t→ts2` 的引用残留(机械改名漏一处,strict 模式运行时 ReferenceError,timeSeries 非空即崩;vm.Script 编译防线只验语法不验标识符解析,7265 用例与端到端均漏网)→ 修复 + Nit-1(fetch 统一注入 `accept-language: LANG`,修手动切换语言后后端消息与界面语言混排)+ Nit-2/3(i18n.test 补 portal HTML 扫描 + 命名空间键全形态扫描,覆盖对象 `{key:}` 与三元分支等 t() 正则盲区)。验证:lint 0 警告+build+全量用例全绿;真机端到端(node 起真实服务):GET / 含 langBtn/I18N 字典/applyStaticI18n/reload 切换/61 处 data-i18n,CSP 响应头含新哈希,POST /api/settings 相对路径错误消息 en/zh 按头各自返回('Godot path must be an absolute path'/'Godot 路径必须是绝对路径')。

- **fix(security): 全维度审查安全批落地——M-1/M-2/M-3(2026-10-13,`docs/reviews/2026-10-13-全维度项目审查.md` 第三/四节,不 bump 版本——未动 rule-templates/.claude/rules)**:①**M-2 Godot 二进制 override 面默认收紧**——`godot-finder.ts` 新增 `GodotPathOrigin` 分级:`isGodotPathAllowed`/`validateGodotBinaryDetailed`/`validateGodotBinary` 加可选 origin 参数,`origin='override'`(工具参数 `godot_path`,AI 可控面)在 `GODOT_MCP_ALLOWED_GODOT_PATHS` 与 godot-paths.json 皆未配置时 **fail-closed 拒绝**——堵"cwd(默认在项目白名单内可写)写伪造 `--version` 签名的二进制 → godot_path 参数指向它被 spawn"的任意代码执行链(签名可伪造,`isGodotVersionSignature` 注释自认);GODOT_PATH env 显式值、godot-paths.json 登记路径、PATH/registry/scoop 自动发现链**保留 back-compat 放行**(用户环境而非 AI 可控写盘面,全局收紧会砍断新装用户自动发现链);`ToolDispatcher.resolveFindGodotOverride` 接线 origin='override' + path-not-allowed 错误消息区分「白名单外」与「白名单未配置」两种拒绝;测试 +4(godot-finder-path-config:未配置时 auto 放行/override 拒绝/已配置同语义/UNRESTRICTED 旁路)。②**M-1 路径参数覆盖静态守护**——新增 `scripts/check-path-param-coverage.mjs` + npm script `check:path-coverage`(**strict 模式**):声明 FS 路径参数(schema 属性名匹配)的工具源文件必须 import core/path-utils,或满足自动豁免(仅 project_path/godot_path——dispatcher validatePathArgs 强制 + M-2 通道双重管辖)或进 ALLOWLIST(首轮 25 个差集文件逐个人工核对回填:res:// 域独立校验/下游共享层校验/入口路由文件/节点路径非 FS 语义,各附理由)——把「新增工具漏接 resolveWithinRoot 即绕过根限制」的纪律约束机械化;已知残留:dap source_path(DAP 断点源路径,仅送本地 editor 调试器,低危,ALLOWLIST 注明)。③**M-3/L-1 信任边界披露**——README「诚实的边界」段新增:面板 token 防护等级=防他用户/远程,不防同用户进程(token.txt 同 UID 可读,凭 token 可经设置面板热改项目白名单),同用户进程不可信场景 `GODOT_MCP_WEB_GUI=0` 关闭;README Godot 二进制白名单段同步 M-2 语义。

- **fix(test/docs): 全维度审查测试与文档批——Major-T2 + Nit 系列(2026-10-13,同上审查报告第五/六节,不 bump 版本)**:①**Major-T2 空断言**——`ToolDispatcher.test.ts` setConnectionMode 用例的 `expect(true).toBe(true)` 替换为真断言:验证 C-01 延迟应用语义(pending 登记→下次 handleCall 入口 `_applyPendingModeSwitch` 生效→pending 清空),该形态不在 check-test-quality WEAK_RE 检测面(盲区已登 memory);②**Nit-T2**——`check-env-isolation.mjs` 删除引用不存在文件 `test/regression/check-env-isolation.test.ts` 的死白名单条目;③**Nit-T3**——`delivery-integration.test.js` 用例名「all new test files have no syntax errors」(实际不检查任何文件)改为如实描述(三交付模块动态 import 加载且导出非空);④**Nit-A1/D1**——`module-loader.ts` 头注释 43→44(2026-10-01 B-3 校正的滞后一步);⑤**Nit-D2**——AGENTS.md src/cli 段子命令枚举补全 12 个(漏 web/gif/install/uninstall);⑥**L-2**——`sandbox-scanner.ts` KNOWN LIMITATIONS 注释对账:移除已被后续规则覆盖的两条(Expression.execute 跨行模式/ClassDB 整词),保留两条真实缺口(变量拼接/call() 变量首参——后者有意放行合法 Callable),防安全评估按过时清单误判覆盖面;⑦**Nit-GD1**——`animation_commands.gd` `_coerce_key_value` 短数组(<3 分量)从静默补 `Vector3.ZERO` 假成功改为返回 null 由 3 个调用点(add/update 两分支)报错——对齐 `command_helpers.gd` 三副本「分量缺失返 null 报错」契约。验证:lint+build+check:gdscript(errors=0)+全量 **7252 用例全绿**;check:path-coverage strict 差集 0。

- **fix(web-gui): 知识库联动批全维度审查收口(2026-10-13,`docs/reviews/2026-10-13-全维度项目审查.md` 第二节,不 bump 版本)**:①**Nit-K1 读盘 EBUSY 容错对齐**——`pickBoard` 的 frontmatter 读取/计数读取与 `projectDetail` 的分节摘要读取补 try-catch(对齐 N-2 给 `listLogs` 的单文件容错语义):Windows 文件锁命中时看板候选跳过试下一个/计数降级 null/分节置空,**单文件异常不再炸整个 overview/projectDetail 500**;②**Nit-K2 README 断流口径**——补「距今 90 天观察窗内」限定(实际口径 `RECENT_COMMIT_WINDOW_DAYS=90`,原文漏观察窗易被读成"任何有提交无日志都算断流");③**Nit-K3 null 守卫**——`renderKbLog` 的 `obsidianUri` 拼接 `d.name` 补守卫(与同行文案守卫对齐;当前调用路径不可达 null,防御性一致),CSP hash **十八次重锚**(`GX/B5iWN…`,双通道互证后锁入);④**Major-T1 测试隔离**——`wiring-projects.test.ts` kb 用例的 `GODOT_MCP_VAULT_PATH` 恢复并入 describe 级 afterEach 统一恢复集(此前用例内自行恢复无 try/finally,断言失败时「vault env 被 delete」泄漏到同 worker 后续文件;undefined 走 delete 防落成字符串 'undefined' 的 process.env 经典坑),用例内手动恢复段删除。验证:lint+build+check:gdscript(errors=0)+全量 npm test **7252 全绿**(首跑 3 个失败为负载 flaky,机器空闲后连续两轮全绿)。

- **feat(web-gui): 面板独立窗口——`dashboard --web --app` + 包根双击件「面板独立窗口.bat」;401 空体误报「网络异常」根治(2026-09-16 批,2026-10-13 merge 落地 master,不 bump 版本——未动 rule-templates/.claude/rules)**:①**独立窗口(浏览器 App 模式)**——新增 `src/web-gui/app-window.ts`:`findAppBrowserPath`(Edge 优先/Chrome 兜底,固定候选清单 + existsSync 探测)+ `buildFileUrl`(RFC 3986 白名单编码,盘符冒号保留,中文/空格用户名路径安全)+ `buildAppLauncherBat`(纯 ASCII + CRLF + `%%` 双写,cmd 三陷阱全防;bat 自身零敏感信息——token 由入口页内嵌)+ `ensurePackageRootAppLauncher`(win32 门控幂等落盘);CLI `dashboard --web --app` 经 `open.ts` `defaultOpener` app 分支 `execFile` 直启(不经 shell,exe 来自固定清单无注入面),探测不到降级普通标签页;server `refreshProjectEntries` 包根顺带落双击件。②**401 空体误报修复**——server 鉴权失败只写状态码无响应体,前端无条件 `r.json()` 必 parse('') reject 落 catch,把「鉴权失效」伪装成「网络异常,XX请求未送达」;统一 `safeBody()`(text 先行,空体/非 JSON → body:null)六处 fetch(scan/add/files/file/save/hex)接入,各失败分支按 status 给「鉴权失效,请从 面板入口.html 重新进入」准确文案(刷新不闭环:query 已被 replaceState 清、sessionStorage per-origin 迁移即丢,回入口页带 token 跳转才闭环);顺带修复 add 响应打包漏 status 致 403/404 分支从不命中。测试 +13(app-window 13 用例)+ open/server-projects/html 补断言(bat 无 token 契约)。merge 适配:html.ts safeBody 与 master 后续批次自动合并;router/open/server/open.test 四文件冲突按两侧语义合并(daemon 子命令 + --app 旗标共存)。审查:`docs/reviews/2026-10-13-web-gui-app-window-merge.md`。验证:lint+build+npm test(见审查文档实测输出)。

- **feat(web-gui): 知识库卡片活跃度排序(2026-10-09 用户反馈批,不 bump 版本)**:①**用户痛点**——知识库 tab 里早已不活跃的项目排在前面。②**根因**——原排序「断流在前 → 按 lastLogDate 倒序」:只要写过日志(哪怕半年前)就压在"近期提交但未写日志"的活跃项目之上,死项目浮顶。③**重设计**——`kb-api.ts` overview 排序改三键:**断流警示最前**(检测核心价值不变)→ 其余按「最近活动」(`lastCommitDate` 与 `lastLogDate` 取新者)倒序 → 同活动时间按名称稳定;无任何信号(无 commit 无日志)自然沉底。两源均为 ISO 前缀字符串,字典序对日期有效,无需解析。测试:kb-api 新增活跃度排序用例(死日志项目沉到近期提交项目之下/无信号垫底,四项目全序断言)+ 既有「断流在前」断言保持。验证:lint 0 警告+build+全量 **7232 全绿**(一次 Godot spawn flaky 复跑消失);真实 vault 真机验证(node 直调 KbApi + 重启后线上 API 双通道一致):前 8 全为 2026-10-04 后活跃项目(CardGameGodot2/神曲单机化/FR2Server/TMXYH5/GodotMCP/fnOS/godot-game-studio/MediaBrowser),末尾为 4 月死项目(waterfilter/OldMasterVideo)与无信号(CardGame2)。

- **feat(web-gui): 中列分割 + 与工具统计对调(2026-10-08 用户反馈批×2,不 bump 版本)**:①**诉求 1**——「日志流很重要,文件和知识库也是,不应集中放一起」;②**分割**——中列改上下分割(#midPane):上半「日志流」常驻(52%,`flex: 52 1 0`)+下半(48%);tabLogs 按钮删除(日志不再是 tab),showTab 三态化(files/kb/settings),脏标拦截语义随迁(「离开文件 tab」拦),logCount 恒显(跨 tab 残留问题随日志常驻自然消解),输出浮层改 `.out-open` class 一处管(CSS 隐藏上半+下半)+ closeOutput() 恢复(不切 tab)。③**诉求 2(实施中途插入)**——「和工具统计换一个位置」:下半(文件/知识库/设置)↔ 右列(工具统计+分钟时序)**对调**——统计 6 列表移宽中列舒展(#statsScroller 横滚防护基本退役),查看型 tab 区移右列 420px(#rightPane,tab 条即列头);对调只动 HTML/CSS 未动内联脚本 → CSP hash 不变(第十五次锚继续有效)。④**随批修复(视觉验收 6-1)**——ToolDispatcher 本地 log() 只 join(' ') 不做 printf 格式化,`PROFILE mode (%s): %d tools` 三处占位符原样输出到面板日志流;改 `util.format(...args)` 一处治三处。测试:html.test 分割/对调断言更新(midPane/bottomPane/rightPane 结构链+统计归属 indexOf 链);lint 0 警告+build+全量 **7231 全绿**(一次 flaky:gdscript-unit-path Godot spawn 竞争,单独复跑 5/5 绿,与本批无关)。真机验证:重启实例后 DOM 实测(logsPane 424px/bottomPane 392px=精确 52/48,统计表+chart 在 bottomPane,右列 tabs+filesPane,tab 切换正常,零溢出)+ VisualCoding 验收 ACCEPT WITH NITS(比例目测偏差经 DOM 实测量化排除;分钟时序「无柱」为单桶数据的超宽单柱视觉误判,DOM 实测 1 bar;printf 占位符确认为真 bug 已修)。

- **fix(web-gui)+feat: 实例分类批——修「全是早期实例」误标根因 + 实例列表按类型分组(2026-10-08 用户反馈批,不 bump 版本)**:①**用户疑问**——面板实例区显示的都是「早期实例」,分不清。②**根因**——registry 的 `kind` 字段(daemon 批 A,2026-09-30)只有 daemon 模式写入(`src/daemon/main.ts` 传 `instanceKind:'daemon'`),**stdio 模式(MCP 客户端拉起的全部普通实例)从不写** → 前端把"无 kind"解读为「早期实例(死锁修复前 build)」→ 最新代码起的 stdio 实例也被误标,语义完全失真。③**修复**——`GodotServer.buildWebGuiOptions()` 基座传 `instanceKind:'stdio'`(daemon 侧 overrides 'daemon' 照常覆盖;WebGuiServer 缺省不写 kind 的向后兼容语义不动,daemon-core.test 断言不受影响)。④**分组渲染**——renderInstances 按类型分四组:**本实例 → daemon → stdio → 早期实例**(每组非空才渲染 `.inst-group` 标题;类型徽标上移为组标题,行内保留 daemon 状态徽标「占用中/交接中/空闲」+版本;组标题 hover 出类型说明,「早期实例」组 title 解释"kind 字段 2026-09-30 才加入登记,此前 build 无法判断类型;重启后新实例正确归类")。测试:html.test 三态链断言改分组锚(四组标题文案+inst-group+kind 解释文案)+ wiring 补 `instanceKind:'stdio'` 断言 + CSP hash 十四次重锚(`EUFG7/b7…`)。验证:lint+build+全量 **7231 全绿**;真机重启 5 实例后新登记 `kind:'stdio'` 落盘(python 解析 registry 实证),面板实例区「本实例」组标题渲染、无误标;其余客户端实例下次重连自动归 stdio 组。

- **feat(web-gui): 会话进程输出查看——会话行 📋 按钮 + #outPane 浮层(2026-10-08 用户反馈批,方案 A,不 bump 版本)**:①**用户痛点**——调试项目时报错只能在 Godot 编辑器运行时看到,面板看不到。②**根因**——面板日志流(LogReader 轮询 logger 的 `YYYY-MM-DD.jsonl`)只含 server 工具调用日志;游戏进程 stdout/stderr 存 `process-state` 内存桶(`outputBuffer` 运行中/`lastFinishedRunOutput` 结束快照),但 `getSessionOutput` 取数面 src/ 零消费者、sessions 端点只有 list/start/stop/remove——数据在而面板无查看通道。③**后端**——`WebGuiServerOptions` 新增 `getSessionOutput?: (projectPath) => {status,running,lines}|null` 注入(GodotServer 接线:两态取数,桶不存在 null);`GET /api/sessions/output?project=`(无 token 401/注入缺席 503/缺 project 400/桶不存在 404/200 尾部 500 行截断 `SESSION_OUTPUT_TAIL_LINES` + `total/truncated`),读路径不审计。④**前端**——会话行 📋 按钮(`data-action=sess-output` 走 #sessions 委托读分支,不进 POST 流程);`#outPane` 非 tab 浮层(工具条「← 返回/状态·N 行/⟳ 刷新」静态绑定,返回走 showTab('logs') 顺带收起;showTab 任何切换先隐藏浮层;tab 全部去激活);Godot 报错行高亮(ERROR:/SCRIPT ERROR: 红、WARNING: 黄,与日志流同语义);404/空输出/网络异常三引导态。⑤**踩坑**——报错高亮正则 `\s` 在模板字符串内单写被求值成 `s`(同 `\\n` 陷阱变体,正则语义已错),ESLint no-useless-escape warning 揪出,双写 `\\s` 修复。测试 +3(server-http 五象限含尾部截断断言;html 契约锚;wiring 两态取数+finally 清桶)。CSP hash 十三次重锚(`Pa8iZjGk…`,含正则修复二次轮换)。验证:lint 0 警告+build+全量 **7231 用例全绿**;mock 预览端到端(运行中 7 行渲染 2 红 1 黄/已结束 exited_early 回查/返回收起);DOM+computed style 实证输出视图打开时四 tab 无激活态(VisualCoding 验收 5/6 pass,唯一 fail 项经 computed border-bottom-color=transparent 实证为截图缓存旧帧误判)。

- **feat(web-gui): 面板布局优化批——功能排序分布重排 + 显示效果治理(2026-10-08,不 bump 版本;视觉分析驱动的重构,改动全在 `src/web-gui/html.ts` 前端单文件)**:①**tab 顺序按使用频率重排**——中列 `日志/文件/设置/知识库` → `日志/文件/知识库/设置`,查看型聚左、低频配置「设置」`margin-left:auto` 推最右视觉分组(原「设置」插在文件与知识库之间不符合查看/配置分组惯例);②**修日志计数跨 tab 残留**——`#logCount`(「N 条」)原样残留到其他 tab(知识库 16 张卡片仍显「3 条」的信息错误),showTab 切非日志 tab 时隐藏;③**会话/实例表格→紧凑行式**——原 6/5 列全 `nowrap` 表格在 340px 窄列 min-content 溢出(实测实例区横向滚动条+「停止」按钮滚出视口+实例标题被长说明压竖排),改 flex 行式(项目名/pid ellipsis 收缩,操作按钮恒可见;次要信息 pid/busy/输出行数/startedAt 进 title tooltip;按钮零监听器+容器委托模式不变);④**左列面板标题长文案挪 title**——「增删/扫描影响…」等三段操作后果说明从 h2 行内文本改 hover title,修标题挤压换行;⑤**右列空态兜底**——零调用(server 刚启动)时 stats 空表体给「暂无工具调用——server 收到调用后出现」占位、时序图给「暂无分钟时序数据」占位(原样六列空表头+纯空白在 420px×全高右列渲染成"半成品");⑥**视觉细节**——`--dim` #7b8694→#8b949e(11px 小字对比度不足提亮一档)、tab hover 背景态+命中区加大(padding 4px→6px)、kb 卡片 padding 6px→8px、kb meta 行日期独立 span 提亮(#aab4c0,「最近日志」行关键锚点不再整行 dim)、Obsidian 链接推工具条最右+↗ 前缀(原与按钮同权重混排左侧,视觉验收误读为输入框占位文字)。测试:html.test 实例「类型」表头断言改行式锚 + 新增布局批 6 用例(tab 顺序 indexOf 链/logCount 显隐/sess-row/空态占位/标题 title)+ CSP hash 十二次重锚。验证:`npm run lint` 绿 + `npm run build` 绿 + 全量 **7228 用例全绿**;mock 数据预览实例 + VisualCoding 两轮视觉验收(优化前分析报告 Top5 问题 → 优化后 10/10 逐项 pass,ACCEPT)。

- **fix(web-gui): 真机反馈「设置了 vault 却没数据」——vault 保存与 Godot 表单解耦(2026-10-08 第三轮,不 bump 版本)**:①**诊断**——用户设置 vault 后知识库 tab 无数据;实测 5 个活实例 4 个新代码(有 kb 端点)1 个旧代码(9553,无 kb),且 `~/.godot-mcp/settings.json` 为空壳 `{version:1}`——vaultPath 从未落盘。②**根因(复现实证)**——设置面板「保存设置」是完整表单语义:body 同时带 godotPath+allowedProjectPaths+vaultPath,任一字段校验失败(实测:Godot 路径不在 `GODOT_MCP_ALLOWED_GODOT_PATHS` 白名单 → path-not-allowed)**整体 400,vault 一起被吞不落盘**;用户 Godot 框有无效值时点「保存设置」即触发,vault 静默丢失。③**修复**——vault 区块加独立「保存」按钮(`saveVaultSettings` 单字段 patch `{vaultPath}`,后端 save 早已支持单字段,零后端改动);主「保存设置」回归 godotPath+allowed 两字段原语义,互不拖累;vault 保存成功带 ✓/✗ 就地结果区 + 成功后静默重拉知识库总览。④**真机复验**——模拟踩坑场景(Godot 无效+vault 有效):主表单保存正确报错、vault 独立保存 `✓ 已保存并立即生效`、知识库 tab 立即 50 卡片(断流徽标齐全);settings.json 落盘 `{version:1,vaultPath:D:\workspace\Obsidian}`。⑤**顺手修复用户数据**:经 API 正确保存 vaultPath,4 个新实例热生效(50 项目/断流 5)。html.test 锚更新(独立保存函数/单字段 body/主表单不含 vault)+ CSP hash 十一次重锚;web-gui 31 文件 416 测全绿(全量门禁复跑仅剩与本批无关的集成 flaky:init.test Windows 临时目录清理 ENOTEMPTY + 两个 ui 集成 Godot spawn 竞争,单独复跑均绿)。

- **fix(web-gui): 知识库联动批审查 Nits 全清(2026-10-08 同日二轮,"处理暴露的所有问题",`docs/reviews/2026-10-08-web-gui-kb-linkage.md` N-1/N-3/N-5/N-6/N-7 + 随批存量溢出根治,不 bump 版本)**:①**N-1 项目集同源**——`projectDetail`/`readFile` 前置 `isKbProjectDir`(与 overview 一致),vault 任意子目录不再可探测存在性(404 vs 200 差分面消除);`readFile` 补 `开发日志/` 根存在性(项目目录无日志目录 → not_found 而非穿越链误报)。②**N-3 500 归一**——`kbErr` 未知异常响应归一 `{error:'internal error'}`(fs 异常 message 含本地绝对路径不进响应),详情落 server 日志。③**N-5 补测**——`mapLimit` 导出 + 直接单测(并发峰值 ≤limit 且真并发、保序);`parseFrontmatterHead` 截断不闭合用例;20KB 看板端到端容错(frontmatter 超截断区 → 全文计数兜底)。④**N-6 断流口径修正**——新增 `RECENT_COMMIT_WINDOW_DAYS=90` 观察窗:无日志分支仅 commit 距今 3~90 天才断流(刚起步 ≤3 天与死项目 >90 天不冤枉);前端徽标第四态「· 无日志」中性灰(有 commit 无日志且非断流,替代误导性 🟢);真机:GameSign(commit 2026-05-01 死项目)不再误报,断流 6→5 真断流全保留。⑤**N-7 断言契约化**——html.test 本批新增断言改契约锚(DOM id/API 路径/data-action/可见文案),删实现细节语句串(重构变量名不再假红);jsdom 不引(测试栈级变更,独立批次)。⑥**随批存量溢出根治**——`main` grid `340px 1fr 420px` → `minmax(0,1fr)`(grid 版 min-width:auto 陷阱:1fr 的 auto 最小值被中列内容 min-content 实测撑到 465px → 窄视口整页横向溢出 365px)+ 右列 stats 表容器 `#statsScroller{overflow-x:auto}`;900px 视口三态零溢出(页面宽恒 900/900)。测试 +5、N-6 用例重写三窗点、CSP hash 十次重锚(N-6 徽标分支改 script)。验证:lint+build+npm test 全绿(**7223 用例**);真机 API(GameSign stall=false)+ UI(900px 零溢出、「· 无日志」徽标)。
- **feat(web-gui): 面板 × Obsidian 知识库联动——「知识库」第四 tab(总览进度/面板内浏览/断流检测/obsidian:// 跳转,2026-10-08,不 bump 版本——未动 rule-templates/.claude/rules)**:①**设置层**——`UserSettings` 新增 `vaultPath`(env `GODOT_MCP_VAULT_PATH` 兜底,GUI 优先热生效),设置 tab 新增输入框(绝对路径+存在目录校验,''=清除恢复快照,审计 details 带 vaultPath);②**只读逻辑层** `src/web-gui/kb-api.ts`——`overview()` 扫 vault 一层项目目录(判定:含 开发日志/ 或 任务看板.md/项目待办.md/「* 首页.md」),每项目给活跃看板(候选 [项目待办.md,任务看板.md] 首个非 archived;计数 frontmatter total/done 优先、全文 `- [x]`/`- [ ]` 兜底,限 2MB)、最近日志(文件名 `YYYY-MM-DD` 解析)、CLAUDE.md「项目目录映射」表反引号提取 repoPath(首对=repo/末对=kbDir——真机发现 GodotMCP 行附注含旧路径反引号段,居中取会误读)、git 断流检测(`git log -1 --format=%cI`,并发 8/单查 2s 超时/TTL 10min 缓存,commit 晚于最近日志 >3 天或有 commit 无日志 → stall);`projectDetail()` 日志列表(前 50,倒序)+看板分节摘要(`> [!abstract]`/`## ` 标题,读前 16KB);`readFile()` 日志正文(限 `开发日志/` 内,防穿越复用 `resolveWithinRoot` 链,512KB 上限);frontmatter 轻量手写解析(重复键取首个——CardGameGodot2 堆叠 last-updated 容错,不引 YAML 依赖);③**路由层**——`kb?: KbApi` 注入 + GET `/api/kb/{overview,project,file}` 三端点(KbError→400/403/404/413/503 映射;未配置 vault 时 overview 返回 `{configured:false}` 引导态而非报错);④**前端**——中列第四 tab 三态视图(总览卡片:进度/最近日志/🔴断流🟢同步徽标,断流排前;详情:看板摘要+日志列表;正文:等宽 pre 只读),`obsidian://open?vault=&file=` 协议导航(动态 `a.href`,非 fetch 不受 CSP connect-src 管辖),左列项目行 📚 徽标(repoPath 大小写不敏感精确匹配,启动静默预取),保存设置后静默重拉;⑤**UI 修复(视觉验收抓出)**——`.kb-count`/`.kb-log-title` 补 `min-width:0`+ellipsis(flex 项 min-width:auto 时 nowrap 文本撑破卡片→整列横向溢出丢字)。测试 +25(kb-api 18:两派看板/计数口径/映射附注回归/断流三态/TTL 缓存/穿越/上限/纯函数;server-kb 6:503/401/400/403/404/引导态;settings-api +3;html +5;wiring-projects +1;CSP hash 九次重锚)。验证:lint+build+npm test 全绿(7218 用例);真机 API 验证(真实 vault 50 项目、断流检出 6 个含 CardGameGodot2 +5d/GodotAIKit +59d、穿越 403、effective.vaultPath 热生效);真机 UI 视觉验收(1600/900 双视口三态,VisualCoding 两轮——首轮 FAIL 抓出 count 硬截断,修复后 PASS,DOM 溢出检测 kbPane/列表/工具行零溢出)。
- **fix(web-gui): 入口页实例挑选根治——preferredPort 优先直达最近启动实例(2026-10-08 根治批,不 bump 版本)**:真机验收发现 `面板独立窗口.bat` → `面板入口.html`(portal)的自动跳转挑 `found[0]`(第一个活实例,即端口序最小)——9550 旧实例常驻时,**重启产生的新实例永远轮不到**,用户"重启了面板却看不到更新"。修复:①**探测通道不动**(no-cors opaque 读不到版本;给 /api/health 开 CORS 会推翻 M-4 收紧决策——恶意网页可探测本地服务,不做);②**写入方内嵌自身端口**——server 实例 start() 必重写入口页(registry portal.html / 包根「面板入口.html」/ 各项目目录三处,server.ts 三处调用透传 `this.portValue`),入口页 JS 内 `PREFERRED` 活着优先跳,死了或未内嵌(CLI/registry 层重写无实例上下文)回退挑**最大端口**(替换 found[0];顺延语义下后占高位的多为新实例);③跳转目标按钮 ★ 标注,实例按钮列表保留手动逃生;④CLI open.ts / registry rotate-token 重写入口页时无 preferred → 回退兜底(会把 preferred 清空,回退最大端口仍优于旧 found[0])。已知边界:preferred 指向的实例死后入口页无人重写 → 回退最大端口(可能挑到次新实例);多实例全列按钮可手点。测试 +2(portal.test.ts:preferred 内嵌/挑选表达式/落盘链透传 + 非法端口防御;同步更新 :72 found[0]→target 断言)。验证:lint+build+npm test 全绿(7184 用例);node 模拟浏览器环境执行入口页脚本端到端——五活实例(含 9550 旧实例)直达 preferred 9553 且自动带 token。
- **feat(web-gui): 面板资源重导入 + 运行前自动按需导入(2026-10-08,不 bump 版本——未动 rule-templates/.claude/rules)**:面板「▶ 运行」每次 spawn 全新 Godot 进程,代码/脚本从磁盘加载为最新,但**导入型资源**(纹理/音频/字体/glb)读 `.godot/imported` 缓存、运行进程不做文件系统扫描——编辑器外改的资源在游戏里是旧的或缺失。本批两层修复:①**手动按钮**——项目行新增「⟳ 重新导入资源」按钮 → `POST /api/projects/reimport`(校验链对齐 sessions/start:503→READ_ONLY 403→白名单 403→project.godot 404→**运行中 409**,用户裁决:importer 重写缓存与运行中游戏并发访问在 Windows 撞文件锁,先拒绝并提示停止;前端 `p.running` 时按钮 disabled 前移为 UX)→ 复用 `import-check.ts` 的 `runImport()` 跑 `godot --headless --import` 引擎级扫描+重导入(120s 超时对齐 check:gdscript 先例),fire-and-forget 立即返回,完成/失败经新增 SSE `import` 事件推送;成功 payload 带 integrity 报告,**gutted 非空显式警示**(TMXYH5 教训:--import 曾重写损坏 .import);同项目互斥(`importingProjects` 集,重复请求 `{started:false,reason:'importing'}`)。②**运行前自动按需导入**——面板「▶ 运行」回调头部加 `needsImport()` mtime 快检(毫秒级,`GODOT_MCP_AUTO_IMPORT=false` 时恒 false 即关闭),命中才先杀同项目旧进程(stopSession 同款四步,防 import 与运行中游戏并发)再 `runImport()` 后启动;失败不阻断启动仅 logger.warn(gdscript-executor warmup 同款语义,手动按钮兜底)。诚实边界:needsImport 只扫 assets/scenes/scripts 顶层目录(`src/tools/import-check.ts` ASSET_SCAN_DIRS),其他目录(art/ 等)资源变更自动检测漏检 → 手动「⟳」兜底(手动恒全量 --import);409 前置检查与实际 spawn 间毫秒级竞态窗由 runImport 自身报错兜底。测试 +14(server-projects reimport 端点 8 用例含 409 alive/ended 区分与互斥集摘除;wiring-projects 注入键 + runProject 三分支顺序断言 + 杀进程四步;html 标记断言)+ server-http CSP hash 八次重锚。验证:lint+build+npm test 全绿(7172 用例)。
- **fix(web-gui): 审查遗留 I-1/N-3 修复(2026-10-08,`docs/reviews/2026-10-08-web-gui-reimport.md` 审查批)**:①**I-1 双入口并发缺口**——手动「⟳」端点与 runProject 自动按需导入原先各自「入口内完备」(端点实例 Set / 自动导入裸跑),「点运行→自动导入中→立刻点 ⟳」双向各留数十秒并发 `--import` 窗(恰是 409/互斥要防的 Windows 文件锁场景);修复:互斥状态上提为模块级共享锁 `src/web-gui/import-mutex.ts`(tryAcquire 非阻塞供端点 / acquire FIFO 排队供自动导入 / release 移交),端点 `importingProjects` 实例字段删除换共享锁;自动导入拿锁后**双检** needsImport——等待期间他人导入成功已更新 mtime 缓存则 false 跳过重复导入(零浪费),锁释放走 finally(成功/失败路径均释放)。诚实边界:模块级 = 同进程内有效,跨进程(daemon/stdio 双实例)由 runImport 报错兜底。②**N-3 异步失败审计留痕**——`pushImportDone` 失败分支补 `auditWebGui('projects','reimport',...,{ok:false,error})` + logger.warn(发起时的成功留痕不再掩盖"导入实际失败";scan 无单一 projectPath 不适用本函数语义,维持现状)。测试 +10(import-mutex 单测 6:三语义/FIFO 移交/防御分支/有界等待;server-projects 1:外部持锁 → started:false;wiring 3:排队不并发/双检跳过/finally 释放)。验证:lint+build+npm test 全绿(7182 用例)。

- **fix(cli): issue #71——npm bin symlink 启动时全部 CLI 子命令零输出静默退出(0.34.0 线上回归,Linux/macOS)**:①**根因**——daemon 批 A(2026-09-30 `70b167c1`)给 `src/index.ts` 底部入口 IIFE 加的守卫 `process.argv[1]?.endsWith('index.js')`(防 `daemon/main.ts` import 本模块取 `runStartupSequence` 时误起 stdio server)在 Linux/macOS 上必然误判:npm 安装(全局 `/usr/local/bin/godot-mcp-enhanced` 或本地 `node_modules/.bin/`)的 bin 是 **symlink**,`argv[1]` 是 symlink 路径、不以 `index.js` 结尾 → 守卫判 false 跳过整个 CLI 分流 → `--help`/`-v`/`doctor`/`setup` 等全部子命令**零输出、exit 0 静默退出**(进程加载完顶层 import 后事件循环排空即退)。Windows 不受影响(npm 用 `.cmd` shim,`argv[1]` 是真实 index.js 全路径,`endsWith` 成立)——复现矩阵:Windows 直跑两版均正常/Windows symlink 0.34.0 静默 0.33.1 正常/WSL 真实 npm `.bin` symlink 0.34.0 输出 0 行 exit 0。②**修复**——守卫抽为 `isMainModule()`,补第二条判定 `realpathSync(argv[1]) === __filename`(ESM `import.meta.url` 与 realpath 输出同为解析后真实路径,可比;symlink 经 realpath 解析回本文件 → 照常分流;`daemon/main.js` 经 realpath 是自身路径 ≠ 本文件 → 仍正确不分流,import 链真机验证干净加载)。③**测试**——新增 `test/cli/main-entry-symlink.test.ts` 7 用例(symlink 场景 `--help`/`--version`/`doctor` 有输出且 exit 0 / 直跑路径保底 / 动态 import 不触发 CLI 输出不挂起 / daemon main 产物在场;Windows 无符号链接权限时 symlink 组 skip,Linux/macOS CI 必跑)。验证:lint 绿 + build 绿 + 全量 7158 用例复跑全绿 + WSL 真机 npm install 本地包经 `.bin` symlink `--help` 28 行/`doctor` 34 行输出。

## [0.34.1] - 2026-10-04

> 2026-10-04 竞品回流落地批(来源:2026-10-03 竞品深挖三报告的回流评估,方案 `docs/plans/2026-10-04-竞品回流验证与可靠性落地方案.md`;**bump 由规则模板硬门禁触发**——批次1-4 改 `rule-templates.ts` + `.claude/rules/godot-mcp-engine-quirks.md`,按「门禁触发 bump ≠ 发版」定规走版本链,npm publish/tag 待用户指令)。

- **feat(bridge): 批次2 幂等层——requestId 去重 + outcomeUnknown 超时语义 + 零往返能力协商**(对齐 unity-mcp-server queue-transport "按身份重试而非按命令重试",消解 Godot 卡主线程[编译/场景切换]超时歧义下写命令重复执行):①**GD 侧**(`src/scripts/mcp_bridge.gd`)——请求顶层可选 `requestId` 字段进入 `_idempotency_cache` LRU 去重表(上限 256 条/TTL 120s,命中直接回首次响应用当前请求 id 组装并标记 `idempotentHit=true`,不重复执行);auth 成功响应(cr-proof/明文两处统一 `_auth_ok_result()`)与 ping 响应携带 `bridgeVersion`+`capabilities`(含 `idempotent-v1`),旧版 GD 无此字段 → TS 视为无能力自动退回现行为(滚动兼容零破坏);首期覆盖同步响应命令(`__DEFERRED__` 五条延迟通道不入缓存——响应推送点分散,写类高危命令全在同步路径)。②**TS 侧**(`src/core/bridge-client.ts`)——`sendToBridge` 加 `opts.requestId`(写入请求顶层);`BridgeTimeoutError` 携带 `outcomeUnknown=true`+`requestId`;auth 成功分支缓存桥身份快照(`getBridgeIdentity()`,`_invalidateSocket` 不清/`resetBridgeState` 清)。③**工具层**(`src/tools/game-bridge.ts`)——`game_write`/`custom_command` 自动生成或透传 `request_id`(新 schema 参数,读命令不参与);超时错误结果升级结构化 `{outcomeUnknown, request_id, retry_guidance}`(bridge 有幂等能力→"传同一 request_id 命中去重",无能力→"必须先核实再重试"如实降级)。测试 +14(requestId 透传端到端/读命令排除/身份快照双形态/超时双语义/annotatePing 指纹四态/错误构造)。
- **feat(bridge): 批次3 内容指纹——mcp_bridge.gd 字节级 SHA-256 回传比对 + doctor 检查项**(yanhuifair v1.12.4 内容哈希同步修法,补版本号指纹"项目内脚本被手改但版本串未动"的检测盲区):①**GD 侧**——`_ready` 算自身文件 SHA-256(HashingContext HASH_SHA256 读 `FileAccess.get_file_as_bytes` 后 `hex_encode`——注:PackedByteArray 无 sha256() 方法,check:gdscript 的 --import 对未被引用脚本不触发 load 期 parse 而漏报,靠 p7 真跑探针抓到;读失败留空,TS 跳过比对不误报),ping 响应新增 `scriptFingerprint`;②**TS 侧**——`annotatePingWithVersion` 第三参启用指纹比对(版本一致但字节不一致 → `fingerprintWarning`,版本不一致单报 versionWarning 不叠加);③**doctor**——新增 "Bridge script" 检查段,`compareBridgeScript` 纯函数五态(absent/bundled-missing/in-sync/eol-only/modified,eol-only 单独区分 CRLF 转换的可解释场景),warn 不 fail。install 是字节级 `copyFileSync`,GD 侧读项目内文件与 TS 侧读 bundled 字节同源,指纹一致可证。测试 +5。
- **chore(eslint): 批次1-1 stdio stdout 纪律门禁**——server 进程可达模块(`src/index.ts`/`GodotServer.ts`/`core/**`/`daemon/**`/`web-gui/server.ts`/`registry.ts`)禁 `console.log`(no-restricted-syntax,负向验证注入违例必红):stdio 模式下 stdout 是独占 JSON-RPC 通道,污染即 -32000 断连(yanhuifair v1.12.5 教训机械化;CLI 子命令/dashboard 独立进程不受限);`src/index.ts` 用户取消提示 `console.log`→`console.error`(stderr 人类通道,行为无损)。现有代码门禁范围零违例(验证:lint 全绿 + 注入实验红)。
- **feat(bridge): 批次1-2 身份快照与 legacy 可见化**(方案"ping 身份校验强化"的落地调整——严拒会破坏对自家旧版 GD ≤0.33.x 的滚动兼容,且 CR-auth 本身已提供密码学身份,secret 只有真 bridge 知道;故取"可见化而非拒绝"):legacy 明文降级连接上 auth 响应又无桥身份指纹(旧 GD 形态,异构监听者同形)时 warn 一次使不可见 fallback 可见(Smalldy 迁移可见化原则),CR 路径不 warn(密码学已验证)。
- **docs(rules): 批次1-4 parse-safe 规约入 engine-quirks 双副本**(触发本 bump 的硬门禁项)——新增「版本兼容与 parse-safe」段三条:①缺失的 engine class 方法 parse 期即失败 `has_method` 守卫救不了(直接调用走静态查找,整个 .gd 文件 parse 失败;新增 4.6+/4.7+ API 必须 `Object.call("...")` 字符串形式 + 运行时守卫,yanhuifair v1.12.3 教训);②EditorInterface 两种获取路径语义不同(全局类名表达式 4.x 全可用 ≠ `Engine.get_singleton` 4.7 起 null,插件内一律 `EditorPlugin.get_editor_interface()`);③改 addons 后必须 `check:gdscript` 项目级完整编译(跨版本双端跑)。frontmatter description 补关键词;`STRICT=1 check:rules-sync` 9 模板双向对账一致。
- **实施中发现更正**:方案批次1-3「通用响应字节防线」经查已存在完整实现(`src/core/response-limiter.ts`:UTF-8 字节计数 + 2MB 警告/4MB 截断双阈值 + `truncatedAt`/`totalNodeCount` 恢复元数据 + cursor 分页,ToolDispatcher 两条 dispatch 路径已接线)——方案研究时漏查该文件,无需重做;方案文档已更正。批次2 范围取舍:`game_input` 即时类与 `__DEFERRED__` 延迟通道首期不入幂等(写类高危命令全在同步路径,延迟命令重复执行风险低且推送点分散)。

## [0.34.0] - 2026-10-03

> 2026-10-03 B-7③ 修复批（来源:2026-09-19 易用性终审登记的 open 项;不 bump 版本——未动 rule-templates/.claude/rules）。
- **fix(godot-finder/doctor): B-7③ GODOT_PATH 显式配置校验失败不再静默 fallback——按 stage 分层报错 + doctor 透出具体原因**:①**根因**——`findGodot` 的 GODOT_PATH 分支 `validateGodotBinary` 失败后无任何处理,静默落入 godot-paths.json→PATH→registry/scoop→平台目录搜索链,拿另一个 Godot 掩盖用户的显式配置错误;被 `GODOT_MCP_ALLOWED_GODOT_PATHS` 白名单拒时仅一行 [security] WARN,doctor 判绿不解释(终审 B-7③ 原文),与同分支 G-CONF「指向目录显性报错」不对称。②**修复**——该分支改用 `validateGodotBinaryDetailed`,失败按 D3 stage(`path-not-allowed`/`not-godot-signature`/`version-run-failed`)带排查指引 throw(新增 `GODOT_PATH_STAGE_MESSAGES` 映射;路径值不进消息 PII-safe,完整路径在 server 日志);搜索链候选的静默继续语义不变(`validateGodotBinary` boolean 语义保留供候选循环)。③**doctor**——`findGodot` 的 catch 透出 `err.message`(原一律显示"set GODOT_PATH"误导已配置的用户)。行为变化:GODOT_PATH 显式设置且校验失败从「静默换一个 Godot」变为「显性报错」——版本错乱比报错更危险。已知边界(有意不动):GODOT_PATH 指向不存在的文件仍静默 skip(既有语义,B-7③ 未点名);项目级 override 校验失败仍回落全局链(doctor 有独立状态行)。测试:godot-finder 改写固化旧行为的「skips when validation fails」用例+新增白名单拒/签名失败/运行失败三条;doctor 新增透出 stage 消息断言。

> 2026-10-01 仓库根怪名目录根治批（来源:同日 git status 反复出现 `could not open directory '   /'` 警告的根因排查;用户指令 1 清理 + 2 加固;不 bump 版本——未动 rule-templates/.claude/rules）。
- **fix(audit/godot-finder): 仓库根三个怪名垃圾目录根治——空白 project_path 审计落盘 + cmd.exe spawn 副作用**:排查发现仓库根积了 `'   '`(三空格,内含 `.godot/mcp_audit.jsonl` 20 条污染记录)/`--version`/`.exe` 三个目录:①**'   ' 目录**——`ToolDispatcher.test.ts` 的 V3 用例(whitespace project_path → INVALID_PARAMS)虽被正确拒绝,但审计 after hook 对 `project_path='   '`(truthy)原样落 `appendAuditLine`,`join` 相对路径 `mkdir` 在测试进程 CWD(仓库根)建出 `'   /.godot'`——每轮全量测试积一条(时间戳与当日每轮测试逐一吻合);②**--version/.exe 目录**——web-gui 验证时 `verify cmd.exe` 触发 `validateGodotBinaryDetailed` 的 `execFile(cmd.exe,['--version'])`,cmd.exe 对非开关参数的怪癖是在**继承的 server CWD** 创建同名目录(干净临时目录复现实证;此亦即 NIT-2 stage 漂移的底层机制——首跑目录不存在 exit 0 空输出/复跑 already exists exit 1)。修复三层:**dispatcher 两处**(middleware :667 与 confirm :959)project_path 有效性从 truthy 收紧为 `trim()!==''`(空白视同缺失进 fallback 链);**appendAuditLine 入口守卫**(空白 → throw 交调用方既有 catch 的 recordAuditWriteFailure 可观测,绝不静默建目录);**godot-finder 两处 spawn**(validateGodotBinaryDetailed/detectGodotVersion)加 `cwd: tmpdir()`(--version 无相对路径文件操作,对真 Godot 零影响)。三个垃圾目录已删(空格名需 `\\?\` 前缀绕过 Win32 剥尾随空格)。测试 +2(audit-log 空白拒绝且不建目录;godot-finder spawn opts.cwd 断言)。验证:lint+build+npm test 全绿(7124 用例);全量跑完核查仓库根零垃圾再生;git status 警告清零。

> 2026-10-01 web-gui 面板 NIT 修复批（来源:同日 web-gui 全功能真机验证的 4 个观察项,用户指令"全部修复";不 bump 版本——未动 rule-templates/.claude/rules,按「默认不发版」定规）。
- **fix(web-gui/process-state): 真机验证 4 个 NIT 全修——favicon 404/verify stage 漂移/stop 后误显 errored/a11y label**:①**favicon**——INDEX_HTML head 加内联 SVG data: URI icon（浏览器有显式 icon 即不再请求 /favicon.ico,控制台唯一 404 消除）;配套 `WEB_GUI_CSP` 的 img-src 加 `data:`（Chromium 将 favicon data: URI 纳入 img-src 管辖,真机实测 'self'-only 报 CSP violation;面板动态内容一律 textContent 无 img 注入面,静态单处使用）。②**verify stage 漂移**——cmd.exe 类非法二进制的 exec 行为非确定（间歇 exit 0 空输出 vs exit 1）,godot-finder 可能落 `version-run-failed` 或 `not-godot-signature`,面板对同一输入文案漂移;settings-api 层归一为单一 stage `not-a-godot-binary` + 稳定文案（godot-finder 原始 stage 不动,其余调用方/单测语义锁定;`is-directory`/`path-not-allowed` 原样透传）。③**stop 后误显 errored**——`markSessionExited` 原先只看退出码,主动停止链（面板 stop / MCP stop_project 均先 `markSessionStopping`）被 kill 的退出码非零（Windows taskkill /F → 1）误归 errored;现 stopping 态统一归 exited（2s 内 exited_early 判定同被短路——主动停不算可疑自崩）。④**a11y**——DevTools「No label associated with a form field」实证报的是**孤立 `<label>` 元素**（issue 详情反证:非"字段无 label";aria-label 不被该检查认可）:7 个表单控件补 `aria-label` + `<label for>` 关联（5 个 sr-only 隐藏 label + 设置面板 2 个既有文本 label 加 for）,纯样式区块标题「当前生效(只读)」从 label 改 `.set-lbl` span。测试 +4 处（html:favicon/label for 双向断言——所有 label 必带 for;settings-api:不稳定 stage 归一;process-state:stopping→exited 两分支;server-http:img-src data:）。验证:lint+build+npm test 全绿(7122 用例);隔离实例真机复验——控制台零 error 零 issue、verify 三连 stage 稳定、start→stop 后 status=exited。

> 2026-10-01 lint Blocking 修复（来源:审计修复终审复核补记的 lint 声明不实,独立复验抓出;分支 `fix/lint-preserve-caught-error`,基于 master `00a94a72`）。
- **fix(daemon): controlledRestart 重抛附 `cause` 修 lint preserve-caught-error**:批次 2 commit `183f4a31` 在 `src/daemon/controlled-restart.ts` 的 close-listener catch 重抛未附 `{cause: err}`（ESLint `preserve-caught-error` 违规,确定性 exit 1）;该违规曾随 master 合并入库且终审复核补记误写"npm run lint exit 0"——根因是批次验证用了 `npm run lint 2>&1 | tail -N` 形态,管道让 `tail` 的 exit 0 顶掉 lint 的 exit 1（独立复验实验证实:master 直跑 exit 1、同命令接管道 exit 0）。修复:重抛补 `{cause: err}`（保留原始堆栈）;同分支产出独立核查文档 `docs/reviews/2026-10-01-审计修复完成情况核查.md`（18 项逐条复验表 + 管道吞退出码实验 + 3 条工程教训）。工程教训已登 memory（`pipe-swallows-nonzero-exit-code`）:门禁命令必须直跑不接管道,或显式检查 `${PIPESTATUS[0]}`/`$?`。

> 2026-10-01 批次 7:F-1 第三方许可证声明 + GDScript 副本对账门禁（审查 §7 F-1 MEDIUM / §11 MEDIUM,P3;同分支 `fix/audit-2026-10-01`）。
- **docs(agents): AGENTS.md B-3 校正**（批次 4,commit addc194c,终审 NIT-1 补登）:版本表述去写死数字/SDK v2 依赖名/Vitest ^4.1.11/工具模块 43→44/setter 存量 23→26/工作目录 3 处改 `godot-mcp-series` 实际路径(其一为「不确定就停」红线)/仓库结构补 daemon/telemetry/game-templates/skills 四子系统;详见 AGENTS.md 变更日志表 2026-10-01 行。
- **docs(license)/chore(ci): THIRD_PARTY_NOTICES + 上游 license 核实 + 移植文件头标注 + check-gd-duplicates 门禁**:①**F-1**——新建 `THIRD_PARTY_NOTICES.md`:5 个上游仓库 license 于 2026-10-01 经 GitHub API 核实(`Erodenn/godot-mcp-runtime` MIT/`LuoxuanLove/godot-dotnet-mcp` MIT/`masteryee-labs/Open-Godot-MCP` MIT/`regiellis/godot-mcp-go` MIT/`NPGameDev/godot-mcp-server` **NOASSERTION 待人工**——移植范围 <50 行已在 NOTICES 如实标注);比审查初版多发现 2 处移植(untrusted-wrap.ts/file-guard.ts,均 NPGameDev);8 个移植文件头补来源+license 标注;LICENSE Acknowledgements 补段(初版仅致谢 AssetForge/Coding-Solo,漏 Erodenn 等整文件移植上游)。②**§11 门禁**——新增 `scripts/check-gd-duplicates.mjs` + `npm run check:gd-duplicates` + ci.yml 阻断步骤:editor 插件副本(websocket_server.gd)↔bridge 运行时副本(mcp_bridge.gd)的 4 对安全敏感函数(`_generate_secret`/`_constant_time_compare`/`_constant_time_compare_varlen`/`_restrict_secret_permissions`)做归一化文本对账(去注释/缩进/空行/组件日志前缀 `[MCP Bridge]`→`[MCP]`——前缀是有意的组件可辨识性设计非安全语义);math 三副本(`_coerce_math_value` 族,有意差异)只查 DUPLICATE 标记在场。**首跑即抓到 2 处真实 drift**——`_generate_secret` 变量名 `fallback`(editor)vs `fallback_attempts`(bridge,算法一致纯命名漂移,已同步向 bridge 对齐)、`command_helpers.gd` 缺 DUPLICATE 标记(godot_operations.gd:87 声明三副本关系但 editor 源没标,已补)——印证审查"无门禁漂移隐身"的担忧。改 addons .gd 后 `npm run check:gdscript` 完整编译 errors=0 warnings=0。

> 2026-10-01 批次 6:B-4/B-5 元数据补档 + D-5 低风险三件（审查 §3/§5 LOW,P3;同分支 `fix/audit-2026-10-01`）。
- **fix(meta): Node 版本三处统一 20 + 7 个环境变量补档 + D-5 低风险三件**:①**B-4**——`manifest.json` runtimes `>=18`→`>=20`、`smithery.json` "Node.js >= 18"→20、`Dockerfile` `node:18-slim`→`node:20-slim`(与 package.json engines `>=20` 对齐;此前三处 18 与 engines 冲突);②**B-5**——README.md 环境变量表与 docs/使用指南.md §13 各补 7 行(`GODOT_MCP_AUDIT_CODE`/`GODOT_MCP_BRIDGE_REQUIRE_CR_AUTH`/`GODOT_MCP_INFLIGHT_DIR`/`GODOT_MCP_INFLIGHT_LOG`/`GODOT_MCP_OVERRIDES`/`GODOT_MCP_PRETTY_JSON`/`GODOT_MCP_UNTRUSTED_ENVELOPE`,语义按各消费点代码注释提炼;其中 CR_AUTH 鉴权开关与 UNTRUSTED_ENVELOPE 防注入信封属安全相关);③**D-5 低风险三件**——files-api 原子写 tmp 加 `0o600`(临时文件不弱于终态权限)+失败 finally 清理残留 tmp;registry token.txt 改 tmp+rename 原子写(消并发首启撕裂读窗口);server.ts GET 兜底 catch 加 `headersSent` 守卫(防未来演化踩二次 writeHead 雷)。**defer 清单**(涉及行为/产品语义权衡,不在本批):percent-encode 非单射、Origin 缺席 fail-open、面板入口明文 token、open.ts exec 拼接、--respawn-of 指向校验、CSP style-src/nosniff、根目录 3 个 0.26.0 zip 清理(待用户点头)。

> 2026-10-01 批次 5:B-6 matrix L2 占位标注（审查 §3 B-6 MEDIUM,P2;同分支 `fix/audit-2026-10-01`）。
- **fix(capability): matrix L2 覆盖列显式标注占位语义**（审查 B-6）:L2 汇总行（"covered 0 / partial 0 / none 46"）与"覆盖缺口（L2=none）"段是 `src/capability/extract.ts` 硬编码占位（全工具恒 `l2:'none'`,`relatedDefects: []` 同）,未接线 CI e2e 映射——读起来像"零 L2 覆盖"而 CI 实际跑 16 个 L2 e2e 文件;`diff-matrix` 因提取源与快照同源占位永远 no drift 无法暴露。现 `build-matrix.ts` 输出在 L2 行下加"⚠ 占位说明"子行、缺口段标题标注"占位——非真实覆盖";重方案（实现 L2 提取接线）留后续独立批次。

> 2026-10-01 批次 3:C-2 可移植性 + B-1/B-2 文档数字与门禁盲区（审查 §3/§4,P2;同分支 `fix/audit-2026-10-01`）。
- **fix(test/docs): asset-ops 去 POSIX shell 依赖 + action 数 272 对齐 + tool-count 门禁补 action 校验 + basic profile 可见数修正**:①**C-2**——`test/tools/asset-ops.test.ts` 的裸 as 计数原实现 `execSync('grep -rnE … || true')` 依赖 POSIX shell（Windows 下 execSync 走 cmd.exe 继承进程 PATH,纯 cmd/PowerShell 会话缺 Git coreutils 必失败;Git Bash 会话可过——环境依赖性缺陷,复验证实非"Windows 必红"）,改 Node `readdirSync+readFileSync+正则` 零 shell 依赖;②**B-1**——`manifest.json` description/long_description 两处 "248 actions"→"272"、`README.en.md` "(merged tool definitions, 248 actions)"→272（权威值 capability-matrix 聚合 read 134+write 112+destructive 10+process 16=272）;根因门禁盲区同步堵上——`scripts/check-tool-count.mjs` 的 manifest 块加双捕获组（工具数+action 数）、README.en 块加 action 数捕获组,校验数 24→27 处;拦截力实证:临时回退 248 → "FAIL manifest:6 action 数: 文档=248 ≠ 权威=272";③**B-2**——README.md 工具一览 "默认 basic profile 激活 **29/46**"改为 "**26/46**(真实 stdio 冒烟实测,与 setActiveGroups 静态展开一致)",并写清 29 的成因（ALWAYS_ALLOWED 的 manage_tools/testing/csv_to_resources 恒允许**调用**但不在默认 tools/list,`isToolAllowed` 语义）。

> 2026-10-01 批次 2:D-3 受控交接失败包容（审查 §5 D-3 MEDIUM,P2;同分支 `fix/audit-2026-10-01`）。
- **fix(daemon): controlledRestart 失败包容面 + 失败路径测试**（审查 D-3:四处缺口可收敛为"旧进程活着无 listener + 新实例占端口"双活残留）:①步骤 1 closeListener 原先裸抛（端口状态不明,main.ts catch 还打"已回滚"误导文案）——现包 try/catch:失败=交接中止不 spawn 新实例,尽力 relisten 恢复服务（成功=旧实例原样继续;也失败如实审计,最坏无 listener 进程活着登记仍在可再交接）,审计加 `close-listener-recovery` 步;②步骤 2 spawn 返回无效 pid（<=0）原先静默落步骤 3 白等 ready-timeout——现显式 throw 按 spawn 失败立即回滚;③`spawnDaemonDetached` 补 `'error'` 事件监听（未监听的 emit 会以未捕获异常打崩正在交接的旧 daemon,雪崩;异步失败交由登记轮询超时回滚兜底+warn 落日志）,`child.pid ?? -1` 静默返回改无效 pid 显式 throw;④rollback 的 killTree 失败原先裸抛打断回滚（relisten 不执行端口不恢复）——现如实审计 `kill-failed` 后跳过"等登记消失"白等,直接 relisten 尽力恢复（新实例残留极端场景由 relisten EADDRINUSE 兜底呈现）;⑤main.ts catch 文案去掉写死的"已回滚"——失败阶段语义不同（close-listener 失败=交接中止未 spawn/spawn 与 handover 失败=已回滚/relisten 失败=回滚残留）,err.message 已带阶段语义,统一补审计指引。测试 +3 失败路径用例（⑤closeListener 抛错→中止+relisten 恢复/⑥无效 pid→立即回滚不 kill/⑦killTree 抛错→回滚不被打断 relisten 仍执行）,makeHarness 加 `closeListenerThrows`/`spawnPid`/`killTreeThrows` 三注入开关（同既有 HarnessOpts 模式）。

> 2026-10-01 全维度审查修复批 0+1（输入:审查报告 `docs/reviews/2026-10-01-全维度项目审查.md` + 同日复验补记;分支 `fix/audit-2026-10-01`;不 bump 版本——未动 rule-templates/.claude/rules,按「默认不发版」定规）。
- **fix(packaging): npm 包补 `docs/api/extension_api.json` + 打包内容守护测试**（审查 A-1/A-2,P0）:①`package.json` files 数组补 `"docs/api/extension_api.json"`——`build/godot-docs.js` 运行时以包根 `docs/api/` 为解析目标（`src/godot-docs.ts:212` 的 `join(dirname(import.meta.url),'..','docs','api',...)` 编译后指向包根）,此前 files 只含 `docs/tools/**/*.md`,已发布包内 `docs` 工具必然抛 "Godot docs database not found"（默认 basic profile 的 tools/list 26 个含 docs,发布态功能不可用;仓库无 .npmignore 无法反转）。包体积影响:+7.0MB（6,965,055B）。②新增 `test/packaging-contents.test.ts` 五用例——files 数组含运行时数据路径（extension_api.json + build 产物 + addons + 工具文档）、godot-docs 解析表达式锚（源码改解析路径时提醒同步 files）、仓库根该文件存在且 >1MB、`npm pack --dry-run` 产物端到端实测含 docs/api 与 docs/tools（npm 文件清单走 stderr,spawnSync 两路合并检查——execFileSync 只回 stdout 踩过）。
- **fix(web-gui/daemon): 安全三项 D-1/D-2/D-4**（审查 §5 MEDIUM 三项,P1）:①**D-1 verify 只读穿透**——`POST /api/settings/verify` 此前注释明示"不拦 READ_ONLY"（设置批 2026-09-29 有意设计）,但 verify 会 spawn 候选路径 `--version`（godot-finder execFileAsync）=进程创建动作,属只读契约穿透;现补 `isReadOnly` 403 + logger 留痕,对齐 file_save/settings_save/sessions_start 拦截惯例,`server-settings.test.ts` 旧契约用例（断言 READ_ONLY 200）同步翻转为 403 + verify mock 不被调用。前端 verify 按钮 disable 未做（动 html.ts 需 CSP 重锚,403 错误消息已可读）——defer。②**D-2 跨实例 daemon 硬杀**——`POST /api/instances/restart` 此前任何 registry 活实例 pid 一律 `killPidTree`（仅前端 html.ts 换指引文案,服务端无闸）;daemon 被他实例硬杀绕过受控交接链（无人 respawn/登记残留）,破坏「至多一个活 daemon/受控交接」不变式;现跨实例 `kind==='daemon'` → 403 + 机器级审计（`cross_instance_daemon`）,自重启分支（pid===process.pid 走 onSelfRestart 受控链）不受影响,前端指引文案与服务端语义对齐。③**D-4 /mcp 请求体无上限**——`mcp-endpoint.ts` POST body 缓冲（批 C 单会话嗅探引入）`for await` 全量 concat 无 maxBytes,持 token 者可无界流内存 DoS;现加双上限（导出 `MCP_MAX_BODY_BYTES=4MB` 常量:content-length 预检 + chunked 累计,超限 413 + `req.resume()` 丢弃剩余——对齐面板侧 `readJsonBody` 64KB/600KB 模式;4MB 宽裕值容纳 execute_gdscript 大代码段/ui_build_layout 大 JSON;实测 `req.destroy()` 会先杀连接吃掉 413 响应,故用 resume 保留连接回 413）;审计枚举扩 `payload_too_large`（action=`mcp-body-reject`）。测试 +5:server-settings 旧契约翻转、server-http daemon 403（403 分支先于 killPidTree,绝不真杀）、mcp-endpoint CL 预检/chunked 累计两路径（raw socket 手写 HTTP,响应一到即解析状态码）。

> 2026-09-30 daemon 常驻守护进程专项批 A/B/C（spec `docs/plans/2026-09-30-daemon-spec.md`,分支 feat/daemon-core→feat/daemon-lifecycle→feat/daemon-frontend-accept;不 bump 版本——未动 rule-templates/.claude/rules,按「默认不发版」定规）。
- **feat(daemon): 常驻 daemon + CLI 四命令 + `/mcp` streamable HTTP + 受控交接 + 单会话独占 + 面板三态**（实例管理批立专项后续,用户需求"②常驻守护进程"落地;stdio 行为零变化）:①**daemon 进程入口**（`src/daemon/main.ts`）——启动序复用 `runStartupSequence` 共享段（裁剪 dashboard TUI 自动拉起与 self-update 检查）;GodotServer transport 参数化（`connectTransport` 抽出,daemon 传 HTTP transport 不连 stdio,不注册 stdin end 自杀钩子）;detached 进程 stdout/stderr 落 `~/.godot-mcp/logs/daemon-<timestamp>.log`(pid 在 spawn 之后才确定,而日志文件须先于 spawn 打开,故以时间戳命名,同秒重试不互相覆盖——终审 Fix-1 同步,与 `src/cli/daemon.ts` 实现及偏差声明注释一致);单例检测双层执行（CLI 壳+进程入口,登记即真相源）+ `--respawn-of` 豁免;`GODOT_MCP_WEB_GUI=0` 直接拒绝（daemon 依赖面板端口）。②**`/mcp` 端点**（`src/daemon/mcp-endpoint.ts`,与面板单端口双路由,默认 9550 起递增）——MCP streamable HTTP（WebStandard transport Node/Web wiring,spike 探针先行验证 R1/R3）;**双闸门鉴权**:仅认 `Authorization: Bearer` 头（共享 token,cookie/query 一并拒收——防 DNS rebinding 凭面板 cookie 获完整工具面）+ Host 头白名单中间件（SDK rebinding 选项已 deprecated,按官方口径自接线）;无 token 401 不带 token 值,拒绝落审计。③**单会话独占**——第二个 Initialize 返回 409 + 指引文案（另起 daemon 或连 stdio 实例）;活性超时判定（计数>0 AND lastSeen 新鲜）防 SDK 计数残留死锁;`DELETE` 会话结束即释放。④**CLI 四命令**（`src/cli/daemon.ts`,平铺单文件）——`start [--open]`（detached spawn+registry 就绪轮询确认 pid+port+kind,不用无鉴权 /api/health 分不清实例;打印面板/`/mcp` URL+token 获取方式,token 打码）/`stop [--force]`（主路 `POST /api/shutdown` 受控有序关停——Windows 无跨进程优雅信号;--force 走 killPidTree）/`status [--show-token]`（registry 清单,kind/端口/存活,死登记惰性清）/`restart [--open]`（活实例走受控交接,死实例等价 start）。⑤**受控交接**（`src/daemon/controlled-restart.ts`）——端口不漂移不变式（MCP 客户端配静态 URL,跨端口自愈只救面板浏览器不救 MCP 客户端）:先关 listener 再 detached-spawn 新 daemon（显式 `--port` + strictPort,EADDRINUSE 即败不静默顺延漂端口）;交接成功判定=registry 新登记 port===旧端口且 kind=daemon（登记文件 pid+port 比对）;旧进程删自身登记前校验 pid+startedAt 防 PID 复用误删;失败回滚先 killPidTree 新实例+确认登记消失再重新 listen 原端口,**无双活**;交接窗口秒级双拒连由客户端重试收敛。⑥**面板实例区 daemon 三态**——kind 徽标（daemon/stdio/早期）/会话占用状态（与 409 闸门共用 liveSessionCount 同源判定）/交接中标记（依据 --respawn-of 关联,非错误态）/跨实例对 daemon 的重启按钮改受控指引文案（跨实例强杀不走交接序列无人 respawn,诚实告知需 daemon start 重拉）;CSP 锚第六次重锚。⑦**配置契约**——daemon 配置真相源=`~/.godot-mcp/settings.json`（GUI 设置面板即 daemon 配置界面,保存即热生效,daemon 启动走 `applyUserSettingsAtStartup` 重放;终端 env 按设置批既有优先级参与）;`daemon start` 不加 --godot-path/--projects 参数（配置入口唯一防两通道漂移）。⑧**审计与生命周期**——daemon start/stop/restart/respawn/401/409 拒绝落机器级审计（caller=`web-gui:daemon`,`/mcp` 侧 `daemon:mcp`;批A/B 审查处置补齐 401/403/kill 兜底路径落审计;单会话闸门审查处置 transport 重建防死锁换成 404/400）。⑨**首启预检提示**(终验收 V1 处置)——`daemon start` 就绪输出后,settings.json 与终端 env 均无有效 Godot 路径/白名单时 CLI 追加显著提示块(指引面板设置页,保存即热生效);面板 hello 帧加 `settingsConfigured` 字段 + `#cfgWarn` 黄条(保存后按 effective 刷新即隐);判定纯函数(`hasEnvGodotConfig`/`isGodotConfigMissing`)收 core/user-settings 供 CLI 壳与 hello 共用防漂移;CSP 锚第七次重锚(`BFbdCfBx…`)。⑩**工具档位收口**(终审 Fix-2)——daemon 构造 GodotServer 显式传 `mode`:读 `GODOT_MCP_PROFILE`(缺席落 `GODOT_MCP_MODE` 的 minimal/lite/full,兜底 basic)与 stdio 生产语义同链,消除此前 daemon 无 options 落 GodotServer 兜底 full 档、与 stdio 默认 basic 的决策悬空;解析纯函数 `resolveDaemonToolMode` 收 `src/daemon/main.ts` 供直测。**诚实边界**:daemon 崩溃不自愈（无 watchdog,面板同进程陪葬,需手动 `daemon start` 重拉）;单会话独占（第二客户端 Initialize 409）;ZCode 等 localhost http 客户端行为以真机实测为准。文档:README daemon 章节+三命令区分（daemon/web/dashboard）+客户端 http 配置片段、使用指南/ZCode 版方式 D（重连语义）。

> 2026-09-30 面板死锁修复 + 实例管理批（不 bump 版本——未动 rule-templates/.claude/rules,按「默认不发版」定规）。
- **fix(web-gui): 面板死锁修复**（用户报"面板一直显示连接中"）:设置批 `2b9b4efa` 在 `INDEX_HTML` 模板字符串内给 `join`/`split` 写了单反斜杠 n 分隔符,TS 模板求值成**真实换行**写进内联脚本 → 字符串字面量裸断行 → 浏览器 `SyntaxError` → 整个脚本不执行 → 面板永远停在初始"连接中…"且全失灵。三重漏网:CSP hash 对同一份损坏脚本求值自洽放行 / html.test.ts 子串契约拦不住语法损坏 / 设置批未做真机浏览器验证。修复 `html.ts:454/507` 双写反斜杠;新增**语法级防回归**（`html.test.ts` 用 `vm.Script` 编译内联脚本不执行,反向验证过损坏形态必报 SyntaxError;`String.raw` 定向断言消 TS 源转义歧义）;CSP 锚四次重锚（`PBn35Bzj…`）。
- **feat(web-gui): 实例管理批**（用户需求"面板要能拉起/重启服务"①落地,②常驻守护进程立专项后续）:①`registry.ts` 登记加 `version?` 可选字段（`server.ts` 顶层 `createRequire` 读 package.json,同 GodotServer idiom——注意 src/web-gui 子目录须上两级）;旧登记无字段 → 前端显示「早期实例」（区分新旧代码实例的判据,正是死锁修复批"修了代码旧实例吃不到"的痛点）。②`GET /api/instances`——registry 直读活实例清单 `{me, instances:[{pid,port,startedAt,version,current}]}`（不扩 hello 契约;实例清单非 GodotServer 状态不走 opts 注入）。③`POST /api/instances/restart`——**pid 必须在 registry 活实例集合内,绝不裸收 pid 杀进程**（防任意进程 kill 后门,过 parseRegistrationFile 三字段判型+token 字符集+isPidAlive 三重过滤）;杀他实例走 `killPidTree`（Windows taskkill /F /T——Windows 无跨进程优雅信号）;自重启先响应 200 再走注入的 `opts.onSelfRestart`（GodotServer 注入 `close()→exit(0)` 有序路径,构造器注入不新增模块级 setter）;不受 READ_ONLY 拦（运维操作对齐 sessions/stop）;confirm 文案语义诚实——明示"中断 MCP 会话,客户端若未自动重连请手动重连"（ZCode 重连行为未定论,实测前按需手动告知）。④审计落**机器级** `caller=web-gui:instances`（实例操作无项目归属,对齐批6-N-e 判例;不复用 auditWebGui——其 projectPath 语义绑定项目目录,空路径成功调用会被 existsSync 守卫整条丢弃）。⑤前端左列第三区 `#instPane`（flex 42/33/25 三段重构;`data-action=inst-restart` 容器委托对齐 #sessions 模式;15s 静默轮询 + 重启后 2s×5 定向确认 pid 退出）。⑥测试 +10:server-http 六用例（GET 列表/401/restart 400×3/404/自重启注入/杀他实例防御性条件跑——TEST_PID 先探测本机确无进程才跑 kill 路径,防 mock 绕过探活后误杀真实进程/机器级审计轮询断言）+ registry version 读写 + html 契约三条;CSP 锚五次重锚（`fxmxYFhU…`）。**开发中被自己的防回归层当场拦一次**:实例 confirm 文案初稿又写单反斜杠 n,vm.Script 测试编译即失败——防回归层首战告捷。

> 2026-09-29 web-gui 设置面板批（分支 `feat/web-gui-settings`,不 bump 版本——未动 rule-templates/.claude/rules,按「默认不发版」定规）。
- **web-gui「设置」tab**（Godot 路径/版本 + 项目白名单,保存即热生效+持久化）:①新核心层 `src/core/user-settings.ts`——`~/.godot-mcp/settings.json`（`{version:1, godotPath?, allowedProjectPaths?}`,0o600+原子写）读写与进程内应用;`applyUserSettings` 覆盖 `process.env.GODOT_PATH`/`ALLOWED_PROJECT_PATHS` 并 `clearGodotPathCache()`（白名单每次调用现读 env、GODOT_PATH 解析结果有 _pathCache 故须清缓存,热生效机制依据）;字段清除 = 恢复进程启动时 env 快照（模拟客户端注入值的回退源,`_startupSnapshot` 一次定格,基线 85→86 详见 defects.ts 注释链）;`applyUserSettingsAtStartup` 在 index.ts C-08 白名单提示之前重放（GUI 设置优先于 AI 客户端注入 env）。②新逻辑层 `src/web-gui/settings-api.ts`——get（persisted+effective+godot-paths.json 候选+readOnly 视图）/verify（`validateGodotBinaryDetailed` 结构化 stage + `detectGodotVersion` 版本串,仅显式点「验证」时 spawn）/save（绝对路径+目录存在校验+二进制校验 → merge → 持久化+热生效 → `appendMachineAuditLine` 机器级审计,对齐批6-N-e「无项目可归属归机器」先例）。③`server.ts` 三端点:GET `/api/settings` + POST `/api/settings`（READ_ONLY 403 拦截+结果日志,对齐 file_save 分支惯例）+ POST `/api/settings/verify`（只读探测不拦 READ_ONLY,恒 200 用 body.ok 区分）;POST 白名单注册。④前端「设置」tab（showTab 三态化;Godot 路径输入+验证按钮+版本显示+候选点选委托;白名单 textarea 每行一条;完整表单语义=空即清除;READ_ONLY 403 → 保存禁用）;CSP hash 重锚（`5um2wvWt…`,双通道互证:build 产物 split 重算 = server 实算 CSP = 测试锚）。⑤测试 3 新文件（`test/user-settings.test.ts` 读写容错+快照恢复+启动重放;`test/web-gui/settings-api.test.ts` mock godot-finder/audit-log 的视图/校验/merge/审计断言;`test/web-gui/server-settings.test.ts` 注入 mock SettingsApi 的路由层鉴权/405/403/503/状态码）+ html.test.ts 契约断言 + server-http.test.ts CSP 锚重锚。**边界**:`GODOT_MCP_UNRESTRICTED` 不提供 GUI 开关（安全旁路 env-only）;godotPath 校验含 `GODOT_MCP_ALLOWED_GODOT_PATHS` 白名单拒绝（stage 透传 UI 人话）;AGENTS.md「web-gui 无设置项影响 server 行为」描述同步更新。

> 2026-09-22 布局审计批遗留待办处置（不 bump 版本；随 0.33.9 分支 `feat/layout-audit-capabilities`）。
- **DAP-f 测试稳定化**：`test/dap.test.ts` 连真实 `192.168.1.5:1` 的失败分类断言从单值 `DAP_ERROR` 改为集合 `['DAP_ERROR','DAP_REQUEST_FAILED']`——两者都是"连接失败（非门禁拒）"的合法分类,形态环境相关（直连下 connect 失败——快速 unreachable 与挂起超时——都走 `_connect` rejectPromise 冒泡至 handleTool catch 兜底 `DAP_ERROR`;仅本机 VPN/透明代理把 TCP 接住后无 DAP 响应才走读超时显式失败 `DAP_REQUEST_FAILED`）,原单值断言在本机网络环境下 flaky（2026-09-22 布局审计批全量测试唯一失败,经 diff 归属甄别非该批引入,本处置根治）。
- **布局审计 A→B 端到端 e2e**（`test/layout-audit-e2e.test.ts`,真跑 Godot）:①E2E-1 兑现方案验收"同皮肤行实例×3"——3 棵同构行子树断言 `nameLabel/_2/_3` 递增平铺、hidden 分组、visible_only 剪枝、运行态 global 坐标;②E2E-2 GD 侧导出 JSON 直接喂 TS `layout_compare` 检出 DRIFT/MISSING/EXTRA（数值审计工作流最小闭环）。顺带固化语义边界:分组口径=自身 visible（数据态,参考 `_probe.gd`）与 visible_only 口径=视觉剪枝有意不同（父隐藏但自身 visible=true 的子进 controls,在 visible_only 下被剪）——`mcp_bridge.gd _collect_layout` 注释同步。

## [0.33.9] - 2026-09-22

> 2026-09-22 布局审计能力批（输入:TMXYH5 插件反馈两条 🔴〔布局审计三缺口 + --import 砍残 .import〕+ 方案 `D:\workspace\Obsidian\GodotMCP\布局审计工具方案-20260921.md` + 审查修正〔方案原稿能力 C 的 Font.get_glyph_size/get_glyph_index API 名经 Godot 4.6.3 ClassDB 实测证伪,正确路径在 TextServer 上〕）；改 `src/scripts/mcp_bridge.gd` + `src/tools/rule-templates.ts` + `.claude/rules/` 触发 bump；npm publish / tag 待用户指令。

### Added
- **能力 A `game_query` 新 method `dump_layout_tree`**（bridge,布局审计三缺口之一：控件树读数导出）：整棵 Control 子树一次导出坐标表 `{controls/hidden: {名:[x,y,w,h]}, meta:{visible_count,hidden_count,...}}`——运行态 global 坐标 roundi（设计态 .tscn 文本 rect 不含 anchors 解算结果,比对无意义,故走 bridge 而非静态解析）；隐藏层单独分组（"内容态隐藏"与"真缺失"两类性质不混判）；重名 `_2` 后缀平铺（比对最小单元=名字→rect）；`visible_only=true` 隐藏子树整棵剪枝（CanvasItem 父隐藏则子不可见语义）；`max_depth` 默认 32。相对化（global→皮肤根）交给比对工具 rebase,导出侧不做。参考 TMXYH5 `_probe.gd _collect()`（三期 152+ 例视觉巡检验证:坐标级数值审计零假阳性）。命名避开既有 `get_node_layout`（单节点布局快照,词序颠倒易混淆）。
- **能力 B `analysis` 新 action `layout_compare`**（纯 TS,零 Godot 依赖,布局审计三缺口之二：基准比对）：ref/cand 两份树读数 JSON 容差比对,输出 `DRIFT/MISSING/EXTRA` 数值差异行 + `TREE PASS|FAIL` 汇总。兼容平铺 `{名:[x,y,w,h]}` 与包装 `{"controls":{...},"_anchored":[...]}`（锚点布局项诚实标 null 而非瞎算）；锚点项与任一侧 x/y null 项自动跳过并计数（防假阳性,无开关——TMXYH5 156 例实测教训:不过滤产几百条假 DIFF 淹没真差异）；恰好等于 tol 不判 DRIFT（严格大于,与 visual_gate.py `abs(r-c)>tol` 同语义）；`rebase` cand 侧以指定控件 origin 相对化（跨源比对必需）。ref/cand 路径走 `isPathInAllowedRoots` 白名单（deny-by-default 护城河一致性,设计稿导出可扩 ALLOWED_PROJECT_PATHS）。参考 TMXYH5 `visual_gate.py cmd_tree()`。
- **能力 C `game_query` 新 method `get_font_report`**（bridge,布局审计三缺口之三：字体度量诊断）：子树全部 Label 的字体度量报表——`font_source`(override/theme,fallback 链引擎归因不可见诚实标注)/`font_names`/`font_size`/`h_align`/`v_align`/`line_height`/`ink_height`(text 前 16 字形 union 盒聚合——ink 顶/底取 min(offset.y)/max(offset.y+size.y))/`ink_gap_top`((line_height-ink_height)/2 理论留白)/`ink_center_shift`(ink 中心-行盒中心,负=偏上,即"文字实际偏上量"直接可读;union 盒口径——ink 范围 min/max 聚合各字形 offset.y~offset.y+size.y,混排字形下仍为真实 ink 范围)。ink 度量走 `TextServer.font_get_glyph_index/font_get_glyph_size/font_get_glyph_offset`（font_rid 从 `Font.get_rids()` 取;方案原稿 `Font.get_glyph_size/get_glyph_index` 经 4.6.3 ClassDB 实测不存在）。跨引擎迁移「字体不居中」第一步诊断:Egret 按字形 ink 高度居中 vs Godot 按行盒居中,中文字形 ink 集中行盒上部→垂直偏上,报表一键报出差值。
- **能力 D `.import` 砍残自检**（`--headless --import` 静默重写 atlas_font 系列 .import 只剩 [remap] 段的数据风险防护,TMXYH5 实锤反馈）：新增 `src/tools/import-integrity.ts`——①文本自检:.import 文件头无 `importer=` 行判疑似砍残;②git 增强:项目根有 .git 时列工作区 M 状态 .import 提示 diff 核对（git 不可用静默降级 null）。挂载三入口覆盖全部 `--import` 真实执行链:**`runImport` 尾部**（自动 warmup/class_name 重建等全部 --import 链的汇聚点,gdscript-executor 与 script/shared 都经此;方案原稿只挂 import_resources/run_and_verify 两显式入口——审查发现 import_resources 实为手写占位 .import 的实验工具不跑引擎导入,真正隐蔽链是 import-check 自动 warmup）、**`run_and_verify`**（analysis 附加 import_integrity 字段+summary 提示行）、**`import_resources`**（输出尾部附同目录自检段）;`script/shared.ts` ensureClassNameImport 链把报告上浮到工具输出。

### Changed
- **`analysis` schema 修复上游既有不自洽**:project_path 从 required 移除——原 description 自称"可选（默认 GODOT_PROJECT_PATH 环境变量或当前目录）"但 required 强制（requireProjectPath 本就带兜底,行为不变）;layout_compare 也不消费 project_path。
- **bridge 规则双副本同步**（`.claude/rules/godot-mcp-bridge.md` + `src/tools/rule-templates.ts`）:method 表新增 `dump_layout_tree`/`get_font_report` 两行——触发 0.33.9 bump。

> 2026-09-20 可移植性批(输入:可移植性质量评估;P1 uninstall 卸载链 + P2 CI 注释漂移修正 + P3 macOS CI 最小验证 + P4 editor WS 端口范围可配;不 bump 版本)。
- **P1 `uninstall` 卸载命令**(易替换性缺口:install/setup 有正向链无反向链):新增 `src/cli/uninstall.ts` + CLI 子命令——①15 客户端适配器补 `unconfigure?()` 反向操作(JsonAdapterBase 泛化实现(12 适配器)+opencode/antigravity/codex 三特例,只删 godot 键不连坐其他 server,损坏 JSON 抛错不动文件(区别于 configure 的备份覆盖语义));②项目 addon 移除(project.godot 引用清理:bridge autoload 双键/editor_plugins enabled/[godot_mcp] 段,段感知改写;addons/godot_mcp_server 删除;.godot/ 下 secret/mcp-instances/mcp-godot.json 残留清理;mcp_bridge.gd 判 tool-managed 与包内一致才删);③`--purge` 删 ~/.godot-mcp/ 共享状态(删除前大小盘点+确认);④安全链:非 TTY 未传 --yes 拒绝 exit 2(对齐 setup 约定)/`--dry-run` 零写入/删前扫实例注册表判活在跑实例点名(M-5 哲学 CLI 版)/客户端移除与 addon 移除双审计出口(auditClientRemoved/uninstall_addon)。测试:uninstall.test.ts 13 用例(stripAddonReferences 纯函数 5 + 命令层 8)+4 适配器 unconfigure 用例(claude-code 覆盖基座语义)+router 子命令对断言。踩坑:vitest 4.1 `new mockFn()` 把箭头 impl 当构造器直接 TypeError,模块 mock 工厂 impl 必须普通 function(被测代码 try/catch 吞错致假绿,仪器化定位)。
- **P2 CI 注释漂移修正**:ci.yml:17 注释 "engines>=18 声明不变" 与 package.json 实际 `>=20.0.0` 漂移(doctor.ts:95 同按 >=20 检查),更正为 >=20。
- **P3 macOS CI 最小验证 job**(`macos-smoke`):ubuntu 单平台验证面补 macOS——lint+tsc+build+非 Godot 单测子集(CLI/客户端适配器/纯函数层),不含 Godot 依赖测试(下载链与 xvfb 不适用,平台债见 issue #15 家族),Windows 维持退本地。
- **P4 editor WS 端口范围可配置**:addons websocket_server.gd BASE_PORT/MAX_PORT 从 ProjectSettings `godot_mcp/editor_port_base`/`godot_mcp/editor_port_max` 读取(默认 9090/9094 不变),多 editor 并行超 5 实例的场景有了出口;instance_registry.gd 已有的 `godot_mcp/editor_port` 默认值同步读 base。向后兼容:不设置即原行为。
- **独立审查处置(SHIPPED WITH NITS→全处置)**:Important-1 editor_plugins enabled 清理只匹配裸名,Godot 4 编辑器实际写 `res://addons/godot_mcp_server/plugin.cfg` 路径形式——改双形式匹配+补 res:// 用例与空数组分支用例(fixture 裸名形式与引擎真实输出漂移曾致测试自洽假覆盖);Important-2 auditCliProjectWrite caller 硬编码 'cli:init',uninstall 复用后审计归因错标——caller 提为参数(默认保兼容),uninstall 传 'cli:uninstall';Important-3 Phase 1(15 客户端注册移除,含 global scope)无确认门与文件头注释矛盾——补 confirm(dry-run/--yes 短路);Nit-1 instance_registry 端口非法值回落对齐 WS 侧;Nit-2 审计接线断言补齐。审查文档 `docs/reviews/2026-09-20-可移植性批.md`。

> 2026-09-20 可维护性批7（W6 最后一块:script.ts 巨 switch 拆分,批5a 升级留档兑现;独立审查初判 BLOCKING 经事实核实更正为批2 遗留假绿顺带修复,SHIPPED WITH NITS 全处置;不 bump 版本）。
- **可维护性批7 script.ts 巨 switch 拆分**（`refactor/script-tool-split`,commit `0e959073`+`3293f82c`）:拆分前 1238 行(含 780 行 action-switch 巨函数,7 个 case 无跨 case 变量流、纯机械搬迁零行为变更)拆为入口 142 行(getToolDefinitions+handleTool 路由+ACTIONS+TOOL_META,`shared.ts`+`shared/` 目录并存先例沿用)+`script/` 目录 7 文件——read(68)/write(65)/edit(574,含 9 个 edit 专属 helper:indent 检测/重复行检测/validateAndRevert/csharpValidateAndRevert 等)/test-gen(140)/execute(52)/project-replace(215)/shared(77,跨 action 共享守卫:scanScriptSandboxOrThrow/checkTextResourceGuard/ensureClassNameImport)。4 个外部消费方(batch-tools/code-templates/project/scene)import 直连 `script/shared.js`(顺带消除 script.ts↔code-templates.ts 循环 import 的一半);5 组静态断言/defects 谓词演进(p1-file-guard FG-d 跨 3 文件/p1-untrusted-envelope ENV-e 指 read.ts/p6-batch P3-h 指 execute.ts/defects×2 跨文件计数,均未放宽)+7 处行号注释引用更新(script.ts:79 等历史锚点改指新家)。**审查处置**(`3293f82c`):B-1 path-sandbox-touctou-bypass 谓词假绿——审查者判"本批删除 helpers.ts 致空转",git log 实测该删除在批2 `26cf1e6b`(审查者无 Bash 用批2 前 coverage 旧快照当基准致归属误判),但**问题真实性成立**(批2 漏演进,readSrc 缺失返 '' 恒假绿,空转约 6 批次),补指 `core/path-utils.ts`;N-1 批2 遗留失效注释(execute-run-project.test.ts)同修;N-2 static-grep GROUP_SOURCE_FILES.core 补 `script/execute.ts`(拆分后 execute_gdscript 命中依赖入口字面量是脆弱巧合)+build-matrix 重建 diff-matrix **no drift**。验证:lint/build 零错误,全量 464 files/6910 tests 全绿(首轮 1 failed 为 p6-batch P3-h 分段路径拼接断言漏网,按连续子串 grep 搜不到,演进后全绿)。

> 2026-09-20 可维护性批5+批6（遗留修复:批5a=gdscript-executor 沙箱段拆分;批6=DebuggerProfiler TCP 状态机测试(批4审查 Nit-5 兑现);script.ts 拆分评估后升级留档;不 bump 版本）。
- **可维护性批5a gdscript-executor 沙箱防线段拆分**（`refactor/maintainability-batch5`）:Sandbox scanner + autoload 检测/修复段(原 34-549 行,517 行)整体搬至新建 `core/sandbox-scanner.ts`(危险 API 模式扫描三阶段/stripLiterals/extra patterns env 注入/autoload 解析与孤儿 bridge 行修复/detectAutoloadUsage),gdscript-executor 1579→1081 行;保留全量 re-export(10 符号)兼容存量消费方(bpy-sandbox/overrides/bridge-client/web-gui/测试零改动),新代码直连新家;命名避撞——既有 core/gdscript-scanner.ts 是 tokenizer 职责不同。script.ts(1236 行,handleTool 812 行 action-switch 巨函数)评估后本轮不动:变量流交织复杂度高于沙箱段,升级留档需专门批次。
- **可维护性批6 DebuggerProfiler TCP 状态机测试**（同分支）:真协议 localhost 拨入(net.connect+encodeVariant+4 字节 LE 长度前缀)5 用例——参数校验越界/主链(握手→start 断言出站 ['profiler:servers',tid,[true,[16,false]]]→签名注册→两帧折叠验证首帧丢弃语义(calls=5 非首帧 3)→profile_total 哨兵→stop 排名精确断言)/零长度包与超尺寸包组帧失步 fail 拒绝挂起 start/busy 防重入。验证:lint/build 零错误,全量 Test Files 464/479 一次通过(478→479)。

> 2026-09-20 可维护性批3+批4（接批1/批2;批3=dispatcher 纯重构拆分(审查 SHIPPED WITH NITS,3 Nit 已处置:顺序锁测试/谓词上限/namespace 注释);批4=补 6 缺测文件中 5 个 + dashboard/ui 豁免;不 bump 版本）。
- **可维护性批3 ToolDispatcher 拆分**（`refactor/maintainability-batch3`）:executeToolCall(200→107 行)拆出 `_enforceGates`(28 行,profile 硬隔离+action-gate 前置双门)与 `_handleConfirmAndExecute`(82 行,confirm_and_execute MRTR 两轮+UNSAFE 降级;currentMode/currentExecutor 显式传参保 C-CONC-01 并发快照语义);buildMiddleware(168→84 行)拆出 `_auditMiddleware`(83 行,Nit-5 audit-after-last 顺序约定随 docstring 搬迁保真)。**纯重构判据**:dispatcher 三测试文件 git diff 为零且 139/139 通过(行为级断言 ToolDispatcher.test.ts:1892 锁 isToolAllowed 全链路);defects.ts profile-executeToolCall-isToolAllowed-enforce 谓词随重构等价演进为两段验证(接线+内部检查,任一缺失即检出,失效方向均为保守误报)。审查 Nit 处置:追加 middleware 顺序锁测试(audit 是最后带 after 的 hook+rateLimit/elicitation before-only)、谓词上限 2000→4000、godot-finder 'security' namespace 注释。
- **可维护性批4 补测试(W10 缺口 6→1)**（`refactor/maintainability-batch4`）:新增 5 测试文件 54 用例——`test/core/function-profiler.test.ts`(10:帧解析×1000/零调用行丢弃+rawRowCount/未解析签名/布局漂移 fail-loud 奇数条目/包尾不填满/浮点计数;parseFrame 等 5 内部纯函数 @internal 导出)、`test/tools/profiler-ops.test.ts`(8:capture_functions 注入路径/PROFILER_NOT_SPAWNED/ProfilerError 码映射/ensurePositiveInt 防线/编排透传)、`test/tools/translation-ops.test.ts`(13:CSV RFC4180 引号内逗号换行双引号/CRLF/往返一致性/头校验/PO 续行拼接+Language header+复数取[0]+N-1 单遍转义/project.godot 注册三分支+幂等)、`test/tools/uid-ops.test.ts`(11:四 gen 脚本内容断言/uid_set 三模式互斥/paths 1-200+traversal 防线/INVALID_UID/trusted 通道 timeout=60/errorMapper FILE_NOT_FOUND)、`test/resources.test.ts`(12:readResource 守卫/单段动态 URI/file isSafePath 防线禁止扩展目录逃逸/scene 摘要/listResources 清单)。**dashboard/ui.ts(528 行)豁免**:TUI 渲染依赖终端环境,按 game-bridge.ts issue #15 先例记录豁免理由非硬凑断言;DebuggerProfiler 类 TCP 编排与 GDScript 生成内容正确性属 e2e 面留缺口声明。验证:lint/build 零错误,全量 463/463 一次通过(473→478 测试文件)。

> 2026-09-20 可维护性批1+批2（输入:五维评估 `docs/reviews/2026-09-20-可维护性质量评估.md` + 方案 `docs/plans/2026-09-20-可维护性修复方案.md`;纯 TS 零 GDScript、零 Breaking、不 bump 版本;批3 dispatcher 拆分/批4 补测试随后）。
- **可维护性批1 速赢**（`refactor/maintainability-batch1`）:**W1 BLOCKED_PROPS 下沉**——常量从 `tools/scene/helpers.ts` 搬至 `core/shared/blocked-props.ts`(纯搬家零语义变化),消除 tscn→tools 反向依赖(`tscn-editor-add.ts` 原从上层工具目录取底层安全常量,层次倒置);6 个消费方 import 改指新家。**W11 branches 阈值兑现**——2026-09-20 全量 exit-0 实测 statements 80.07%/branches 71.81%/functions 84.82%/lines 81.88(6850 passed),按「阈值 ≤ 实测-4%」自定规则 branches 51→67(原滞后 20.81%)、functions 79→80,statements/lines 按规则四舍五入维持 76/77;佐证:首次 coverage 跑 qa-tasks-wire 150ms 时序断言 flaky(243ms),隔离重跑 14/14 过,确认为插桩负载误报非回归。
- **可维护性批2 helpers.ts 废弃桶退役**（`refactor/maintainability-batch2`）:兑现拖了 14+ 小版本的清理承诺(v0.19.0 标废弃、TODO v0.20.0 remove,桶文件头注释自称 37 位点实测 45+test 侧 29 处)。**自有函数按语义安家**——`requireString`/`requireNumber`/`requireProjectPath`→新建 `core/args-validation.ts`(15+ 位点主需求,tools/core 两层共用);`buildSafeEnv`/`checkVersionMismatch`→收编 `core/godot-finder.ts`(Godot 子进程 spawn 域,大段安全注释随迁);`allowOutsideProjectPaths`→收编 `core/path-utils.ts`(deprecated 保留——仍有真实调用方 screenshot.ts 5 处,不能删);`ensureDir`→收编 `core/fs-atomic.ts`(共享 fs 工具集)。**67 处 import 迁移**(src 43 静态+game-design.ts 双引号漏网 1+test 23+tool-context.js 从 build/ 路径 1)+10 处 `vi.mock` 按符号拆分改指新家(3 个 ToolDispatcher 测试的 isPathInAllowedRoots 并入既有 path-utils mock 防覆盖);`src/helpers.ts` 删除。迁移脚本教训:`path.relative` 同目录产出缺 `./` 前缀致 Node16 解析失败(7 文件返工),双引号 import 漏匹配(1 文件返工)。

> 2026-09-20 可靠性批（输入:可靠性质量评估(成熟性/容错性/可恢复性三维度,三路独立探索 agent + 关键声明实测复核);纯 TS 零 GDScript、零 Breaking、不 bump 版本;任务②(STARTUP_CLEANUP 默认值评估)结论=维持默认关,论据见本批审查文档 `docs/reviews/2026-09-20-可靠性批-deadline与错误清理.md`）。
- **可靠性批 全局工具 deadline + 错误口径收敛**（`reliability/tool-deadline-and-error-cleanup`）:**任务① dispatcher 全局工具调用 deadline**——新增 `withToolDeadline`(`core/progress.ts`,心跳+deadline 双 timer 内聚一体,deadline 触发以 `ToolDeadlineError`(code=`TOOL_DEADLINE_EXCEEDED`,category=timeout,retryable=true)reject 并就地停心跳,不再向已终结请求发 progress;`ToolDispatcher.handleCall` 接线(`withToolDeadline(progressEmitter, name, ...)` 包整个 executeToolCall),超时就地转结构化 `opsErrorResult`(error_code/retryable/error_category/trace_id)——不冒泡到 executeMiddleware Phase 2(那里会转 'Tool execution error: ...' 裸文本);env `GODOT_MCP_TOOL_DEADLINE_MS` 可调(默认 3600000ms 对齐 qa `run_timeout_s` 上限(3600s,`qa/spec.ts:185`)防误伤最长合法长跑,<=0 禁用退化为纯心跳=改动前行为);诚实边界:deadline 触发后底层 fn 仍在跑(JS 无法中止 Promise),late settle 结果被丢弃——与客户端 idle 杀同款"白花钱的取消",差别是客户端拿到明确错误而非无限等待;堵评估缺口"dispatcher 无全局 deadline,handler 忘写内部超时则调用可无限挂起"(心跳只保活不中止)。**任务③ rate-limit 错误结构化 + Phase 2 预留死码清理**——`createRateLimitMiddleware` 拒绝响应从裸文本 `errorResult('RATE_LIMITED: ...')` 改为 `opsErrorResult('RATE_LIMIT', ...)`(retryable=true/error_category=guard/suggestion 含窗口重置指引,对齐 tool-errors.ts `RateLimitError` 语义),客户端可程序化消费;删除 `core/error-codes.ts` + `core/action-response.ts` 及其测试(Phase 2 统一 Action 路由预留,引入至今 src/ 零消费方(grep 实测,仅互相引用+各自专属测试)——"薄壳预留"违反简约原则,真到 Phase 2 时按当时需求重写成本低于维护无人消费的 API 面)。测试:任务①×9(DL-a~g 单元:禁用退化/deadline 内 settle 透传/永不 settle+deadline 到 reject(含 code/category/retryable/safeMessage 含工具名与 env 指引)/deadline 后心跳停/late settle+late reject 均无 unhandled rejection(fake timers 下用 microtask 链 flush,setImmediate 会被接管挂死)/deadline 前 fn reject 透传 + HB-e 接线契约改断言 withToolDeadline + DL-E2E 端到端:挂起 handler+50ms env deadline→结构化 TOOL_DEADLINE_EXCEEDED)+任务③×1(rate-limit 拒绝响应为结构化 JSON 断言)。

> 2026-09-19 安全加固批6（输入:方案 `docs/plans/2026-09-19-security-fixes-plan.md` §3 批5审查挂账 N-d/N-e 处置;纯 TS 零 GDScript、零 Breaking、不 bump 版本;批5 见下一段）。
- **安全加固批6 批5审查挂账处置（N-d 测试端口隔离 + N-e 拒绝留痕覆盖）**（`security/hardening-batch6`）:**N-d bridge-auth-proof 测试动态端口**——`resolveBridgePort` 新增显式端口覆盖入口 `GODOT_MCP_BRIDGE_PORT_OVERRIDE`(`bridge-client.ts:134`,先例对齐 `GODOT_MCP_BRIDGE_REGISTRY_DIR` 测试注入;发现类信息只改连接目标端口,auth 语义防线不变,生产无人设零行为变化;合法值 1-65535 无条件优先于 registry/窗口扫描/失败记忆,非法值忽略回落正常解析链),`test/bridge-auth-proof.test.ts` 改 `listen(0)` 动态端口+secret 文件名/env 覆盖跟随——此前固定绑 9090 与 e2e editor 测试(E2E_EDITOR=1 同端口)仅靠测试门控隔离;**不扩 scanSecretWindow 窗口**的裁决:GD 侧 `mcp_bridge.gd` 环形绑定 9081-9090 是生产硬约束,TS 侧窗口=GD 绑定窗口,为测试扩窗污染生产语义。**N-e web-gui 拒绝留痕覆盖对齐**——(a)sessions/start 的 readonly 403(`server.ts:619`)与白名单 403(`server.ts:624`)、projects/add 白名单 403(`server.ts:550`)接审计 ok:false+error 拒绝原因,消除"PathError 403 留痕而 readonly/白名单 403 零留痕"的覆盖不齐;(b)`auditWebGui` existsSync 守卫语义升级(`web-gui/audit-helper.ts:38-42`):失败调用+路径不存在(假路径越权探测常见形态)改落机器级 `~/.godot-mcp/machine-audit.jsonl`(`details.project_path_absent` 标注事实,不建目录零垃圾——守卫原始理由保留),成功调用+路径不存在维持跳过(成功路径必存在,竞态下无项目可归属);(c)诚实边界:file_save readonly 403 拦截在 body 解析前无 projectPath、认证层 401/403 无路径信息,均仅 logger 留痕(THREAT_MODEL §4 第 8 条+威胁表 T9)。测试:N-d×5(bridge-auth-proof 3 用例全动态端口化+override 单测 2:合法覆盖优先于 registry 命中/非法值回落)+N-e×8(audit-helper 专项单测新文件 5:假路径失败落机器级+不建目录零垃圾/成功+不存在跳过/路径存在失败走项目审计不回归/审计开关覆盖新分流/既有审计历史 append 不破坏+server-http 3:假路径 403→machine-audit 条目全字段/readonly 403→项目审计/projects-add 403 HTTP+源码契约);关键测试事实:Windows `os.homedir()` 只认 USERPROFILE 不认 HOME(实测),测试双 stub(全仓既有 stubEnv('HOME') 复查全部已配套 USERPROFILE,无假阳性);白名单 403 用例需用例内还原 `test/setup.js` 全局 `GODOT_MCP_UNRESTRICTED=true` 并显式设 ALLOWED_PROJECT_PATHS。

> 2026-09-19 安全加固批5（输入:方案 `docs/plans/2026-09-19-security-fixes-plan.md` §2 审计可核查性演进 + §3 批4审查挂账 N-1/N-4②;纯 TS 零 GDScript、零 Breaking、不 bump 版本;批4 见下一段）。
- **安全加固批5 审计可核查性演进 + 批4挂账处置**（`security/audit-hardening-batch5`）:**T11 divergence 内容级比对**——compareAuditSources 从"单向行数比对(项目内<外置)"升级为双副本**逐行内容比对**(两副本由 appendAuditLine 双写同一 line 字符串,行内容应完全一致),报告新增 `divergenceKind`('length'行数差|'content'同位行内容不同)与 `firstDivergentLine`——"改字段不删行"的篡改形态从不可检测变为可检测(批4 前唯一盲区);诚实边界:双删两份副本仍不可检测(hash 链裁决不做,见方案 §4);**T12 流式读+大小轮转**——readAuditLog 改 readline 流式逐行(内存峰值从"原文+行数组+对象"三份降两份,诚实:扫描量不变,尾部 seek 挂账),appendAuditLine 前置 rotateIfNeeded(10MB 链式轮转 .1→.2→.3 保留 3 代,项目内与外置副本各自独立判定,轮转失败 best-effort 不阻断追加),AuditReplaySummary 新增 `rotatedFiles` 计数(回放只覆盖主文件,轮转代需手动查——显式提示防"历史消失"误判);**N-1(批4审查挂账) bridge auth_proof 语义收敛**——cr-proof 阶段对端回 result 但 `authenticated !== true`(空 result/显式 false/再发 challenge 异形)单点立即拒(消息明确 auth_proof rejected,显式 false 标注 secret mismatch),与 EditorConnection 批4-T1 同语义拉齐;批3 的 N-4 分支(auth_begin 无 challenge 降级判定)限定回 cr-probe 阶段——此前 proof 阶段空 result 走 N-4 分支消息误导("auth_begin got result without challenge");proof 失败不降级语义不变(authPhase='cr-proof' 由 _doConnect 判定);**N-4②(批4审查挂账) web-gui 失败路径留痕**——auditWebGui 加 ok/error 参数,server.ts 4 处失败分支接线(projects/add|remove catch 500、sessions/start 的 PathError 403(越权尝试信号)+catch 500、sessions/stop 的 r.ok=false 500+catch),HTTP 面失败操作从零留痕变为 ok:false+details.error(与 MCP 侧 dispatcher 连失败也落审计对齐);sessions/remove 的 409/404 是状态不符非执行失败不接(诚实取舍)。测试:T11×2(篡改 trace_id 单字段→content 检出+firstDivergentLine=2;删行回归 length)+T12×2(rotateIfNeeded 链式轮转小文件 no-op;rotatedFiles 计数)+N-1×3(真实 TCP mock 按 mcp_bridge.gd 协议应答,happy path 回归锁自证 mock 正确+空 result 拒+authenticated:false 拒;GODOT_MCP_BRIDGE_REGISTRY_DIR 重定向防测试机真实 registry 干扰端口解析)+N-4②×1(失败 stop→ok:false+details.error 查找式断言);npm run lint/build 零错误,npm test 6837 passed/0 failed 一次通过;轮转阈值 10MB 以真实大文件触发(10MB 写入成本可接受,不 mock 常量)。

> 2026-09-19 安全加固批4（输入:五维安全质量评估 `docs/reviews/2026-09-19-五维安全质量评估.md`(保密性/完整性/真实性/抗抵赖性/可核查性) + 方案 `docs/plans/2026-09-19-security-fixes-plan.md`;批4=接线与语义修复 10 任务,批5(审计格式演进)后续另批;纯 TS 零 GDScript、零 Breaking、不 bump 版本）。
- **安全加固批4 接线与语义修复**（`security/hardening-batch4`）:处置评估 P1×2 + P2×7 + P3×2。**T1 auth_proof 响应语义校验**——EditorConnection 对端回 result 但 `authenticated` 非 truthy(恒回空 result 的半协议异构端)视为认证失败,不再"任何 result 即认证成功",语义对齐 bridge 侧(能走到 proof 的必是支持 CR 的 GD 端,其成功必回 authenticated:true,兼容无忧);**T2 降级记忆 TTL 复位**——`_useLegacyAuth`/`_bridgeLegacyAuth` 配套时间戳,TTL(LEGACY_AUTH_RETRY_TTL_MS=10min,导出共用)过期后下次连接重试 challenge-response,成功即复位降级记忆(插件升级免重启恢复 proof 模式),缩窄"一次诱导降级→进程生命周期持续明文"窗口(N-2 残余面收敛);不默认硬锁(保留旧明文通道兼容决策,REQUIRE_CR_AUTH 继续高安全 opt-in)。**T3 before_values 上报通道(P1)**——约定工具在 `result.structuredContent._audit` 放 `{before_values}`(audit-log `extractAuditHint` 提取并入审计 details 并剥离后返回,防成为半公共 API),`project write_config` 成为首生产者(写前读旧值,key 原不存在记 null)——此前该字段零生产者,suggest_rollback 的 project.godot 恢复分支是死路径;audit 工具描述同步诚实化(execute 类 changed_files 不可静态推断恒为空)。**T4 caller 归因归一(P1)**——dispatcher caller 从"_meta.agentId 通常 undefined"改为恒有值通道前缀 `mcp[:agentId]`/`web-gui:<子系统>`/`cli:<命令>`(客户端注入 agentId 时自动细粒度),审计可区分操作来源;**T5 ReadOnlyGuard action 粒度**——check(toolName, action?) 升级:readonly 工具的非 read/未知 action 在只读模式被拒(fail-closed),修复 manage_tools activate/physics collision_overlay 等显式 readonly:true 豁免写 action 的只读承诺破坏;不删工具声明(read action 在只读模式仍可用,比删声明保留功能);**T6 saveText 接沙箱扫描**——web-gui files-api 写 .gd 接 `scanGdscriptSandbox`(修复"全仓写 .gd 必扫描"声明的第 4 入口;bat/sh/ps1 无扫描器明确声明例外);**T7 审计启停留痕**——server run() 落 machine-audit startup 事件(含 audit_enabled/strict/read_only/web_gui 状态),不经 isAuditEnabled 开关(否则审计关闭零留痕,无法区分"没操作"与"审计被关");**T8 web-gui 写端点审计补线**——新 audit-helper `auditWebGui` 统一出口(caller 细分/trace_id 随机/duration 如实),sessions/start|stop|remove(risk=process)与 projects/add|remove(risk=write)5 端点补线(批2 仅 files 一处,sessions/stop 杀进程此前零留痕),saveText 重构复用;**T9 CLI 写面接审计**——新 cli/audit-helper:configure/setup 改 MCP 客户端配置(安全敏感面)落 machine-audit(caller=cli:configure/cli:setup,client+scope 入 details),init 写 project.godot 落项目级审计,skills install 落 machine-audit;**T10 杂项**——web-gui hardenFilePermissionsWindows icacls `:F`→`:M`(token.txt 等凭证面对齐 editor/bridge/api secret 收紧惯例;instance-manager 私有副本非凭证保持 :F),open.ts 打开 URL `?token=`→`#token=`(浏览器历史不留全量 token,前端 hash 通道批2 已支持)。测试:T1×2+T2×3+T3×4(extractAuditHint 单测+middleware/confirm 集成)+T4×2+T5×3+T6×3+T7×1(独立文件 godot-server-startup-audit——godot-server.test.js 的 vi.mock('fs',{...actual}) 展开副本使该环境所有真实 fs/promises 写入静默无副作用,实测直调 node:fs/promises 也零落盘,落盘断言须在无 mock-fs 文件跑)+T8×1+T9×1+既有断言更新×4;defects 基线 module-level-mutable-state 84→85(_bridgeLegacyAuthSince TTL 时间戳,同 _bridgeLegacyAuth 配套字段);npm run lint/build 零错误,npm test 6830 passed/0 failed(首轮 1 failed 为 qa-tasks-wire 150ms 时序 flaky,单独+全量重跑均过,与批3 先例同款,与本批改动路径无交集);build-matrix 重建(46 tools,audit 描述变更同步)。

> 2026-09-19 安全加固批3（输入:方案 `docs/superpowers/specs/2026-09-19-security-hardening-plan.md` 批次 3 节;TS+GDScript 双端协议变更,堵评估 H3"假监听者收 secret";不 bump 版本——协议兼容靠保留旧 auth 设计而非版本号协商,addon 版本随未来发版走）。
- **安全加固批3 challenge-response 握手（proof-of-secret,secret 永不上线路）**（`security/hardening-batch3`）:协议为 auth_begin→服务端随机 challenge→客户端 HMAC-SHA256(secret,challenge) proof→恒时比较——本机恶意进程先占 9090/9081 只能收到 HMAC(对单次 challenge 有效),拿不到 secret 本身,无法连真插件横向复用(堵评估 H3)。TS 侧:EditorConnection.performAuth 拆 challengeResponseAuth(探测+proof)+legacyPlaintextAuth(原逻辑保留);bridge-client._doConnect 拆 _openSocket 编排降级重连。GD 侧:websocket_server.gd/mcp_bridge.gd 新增 auth_begin/auth_proof 分支(与旧 auth 共用 per-peer 锁定,断开即弃 challenge),旧 auth 明文通道保留(旧 TS 兼容)。**降级矩阵**:旧端对 auth_begin 回 JSON-RPC error/无 challenge 的 result → 记忆降级重连明文(_useLegacyAuth/_bridgeLegacyAuth,一次性 warn);**哑占位者(不回应)超时 1.5s 不降级直接 fail**(防把 secret 主动送给占端口进程);proof 阶段失败不降级(secret 错再发明文只会多泄露一次);`GODOT_MCP_EDITOR_REQUIRE_CR_AUTH`/`GODOT_MCP_REQUIRE_CR_AUTH`=true 高安全硬锁拒一切降级。已知残余面(诚实声明):协议感知的假监听者可伪造响应诱降级——localhost 明文模型下不可根除。**真机实测**:headless editor+真插件首测抓出 GD 双端 `_constant_time_compare` 硬编码 SECRET_LEN=32 拒合法 64 字符 HMAC(TS mock 同构测试测不出),修复为 varlen 恒时比较后复测 PASS(editor 日志 authenticated (challenge-response));手动验证脚本留存 `test/fixtures/cr-handshake-e2e.mjs`。doctor 增 `GODOT_MCP_ALLOWED_GODOT_PATHS` 可见性检查(D2 裁决 a 组成)。测试:3 个协议行为锁(secret 全程不上线路断言/旧端降级序列/哑占位者不降级+secret 未发出断言)+3 个既有 mock 升级为真旧端语义(-32001 应答);`check:gdscript` errors=0 warnings=0;defects 基线 module-level-mutable-state 83→84(_bridgeLegacyAuth 降级记忆,同 _cachedSecret 既有连接状态模式)。

> 2026-09-19 安全加固批2（输入:方案 `docs/superpowers/specs/2026-09-19-security-hardening-plan.md` 批次 2 节,D1-D4 用户裁决全按建议 (a);纯 TS 零 GDScript、不 bump 版本;批3 challenge-response 握手随后）。
- **安全加固批2 审计外置双写 + Web GUI 收敛**（`security/hardening-batch2`）:2A 审计外置副本双写——`appendAuditLine` 同时落项目内(兼容不变)与 `~/.godot-mcp/audit/<sha256(项目路径)前16hex>.jsonl`(防篡改主副本:GDScript 沙箱默认拦 FileAccess 读写非 res:// 路径,受沙箱约束的执行流删不到外置;`GODOT_MCP_AUDIT_EXTERNAL_DIR` 可重定向;审查修复 I-1:win32 下 hash 前归一路径大小写,防拼写漂移分裂外置副本致 divergence 漏报),`audit.get_log` 加 `external` 参数读外置副本并附 `divergence` 行数比对(项目内行数<外置=可能被整行删改,堵 parseErrors 发现不了的篡改面);2B Web GUI token 传递收敛——portal 跳转从 `?token=` 改 `#token=` hash(token 不进服务器访问日志/Referer),面板前端补 hash 通道提取后握手 cookie + replaceState 清 URL,CSP 内联脚本 hash 锚随改动重锁(独立重算与 server 实算互证),query 通道保留(CLI 旧链兼容);2C Web GUI 文件写接审计——files-api saveText 此前不经 ToolDispatcher 零留痕,现落 `tool=web-gui` 审计行(changed_files 项目相对路径);2D 机器级审计 error 脱敏——godot-installer/web-exporter 失败审计的 details.error 复用 logger `sanitizeMsg` 词表打敏。测试隔离:test/setup.js 全局把外置审计目录重定向到临时目录(防测试写真实 home)。

> 2026-09-19 安全加固批1（输入:五维安全评估 + 方案 `docs/superpowers/specs/2026-09-19-security-hardening-plan.md`;纯 TS 小改批,零 GDScript、零 Breaking、不 bump 版本;批2 审计外置双写/Web GUI 收敛与批3 challenge-response 握手待 D1-D4 决策后排期）。
- **安全加固批1 审计与标记加固**（`security/audit-hardening-batch1`）:1A 审计写入失败可观测——空 catch 改为模块级失败计数+首次 warn（`audit-log.ts` `recordAuditWriteFailure`/`getAuditFailureStats`,三处调用点接入）+ `GODOT_MCP_AUDIT_STRICT=true` 可选阻断（审计落盘失败操作判失败,middleware 走改写 result——after hook 抛错被框架静默吞,`_auditConfirmedExecution` 走返回值信号）,`audit.get_log` 响应附 `write_failures`;1B 动态工具审计 fail-closed——risk 未知（未映射动态工具/静态漏声明）按保守档 `write` 落审计（`dynamic_unmapped`/`risk_unknown` 标记）,与确认门"未知=按危险处理"语义对齐;1C `AuditEntry` 加可选 `caller` 字段（`_meta.agentId` best-effort 归因,MCP 未标准化通常 undefined,仅审计不作鉴权）;1D 输出 marker 熵 64→122 bit（`generateMarker` substring(0,16)→(0,32),修正 SECURITY CONTRACT 注释与实现不符;`parseMcpMarkers` 前缀匹配长度无关,加长零兼容影响）;1E `GODOT_MCP_AUDIT=false` 关闭时启动打 `[SECURITY]` warn（关闭行为留痕）。测试:audit-log 层 2 用例 + middleware 层 6 用例（fail-closed 两分支/read 跳过/caller 透传/默认 best-effort/STRICT 改判失败）。

> 2026-09-19 易用性修复五批次 + 终审修复波次（输入:审查报告 `docs/reviews/2026-09-19-易用性审查-用户界面三层.md`,方案 `docs/plans/2026-09-19-usability-fixes-plan.md`,终审 `docs/reviews/2026-09-19-易用性修复终审.md`(SHIPPED WITH NITS);零 GDScript 改动、零 Breaking、不 bump 版本;审查 MAJOR 实为 **16 项**(初版头部误计 12,终审 grep 纠正):完全闭环 13 + 替代方案 1 + 部分闭环 1 + defer 1;action 命名统一改名经侦察评估后**拒绝**——34 个域前缀 action 触及 45+ 文件 470 行引用且 action 名是 TS↔GDScript 协议标识符双侧耦合 + b5dda87c 硬切事故先例,以 README 命名说明 + help 工具兜底替代）。
- **易用性终审修复波次**（`fix/usability-review-close`）：终审 7 项 Nit 处置——material/testing 两处 >8 字符英文 action 描述补中文化(A-3 口径外残留);doctor Node 检查线 18→20 对齐 engines(C-1 连带);README basic profile 数字复核为 29/46(setActiveGroups 语义,手写展开曾误计 30——confirm_and_execute 不在 46 清单);budget 注释数字精确化 111019B;B-7③(GODOT_PATH 被白名单拒静默 fallback)登记项目待办;审查报告头部 MAJOR 计数更正 12→16。

### Changed
- **易用性批1 工具接口文案对齐**（`fix/usability-tool-desc`）：5 工具纯英文描述中文化（screenshot/workflow/editor/godot_advanced_tool/docs,含参数级）;`project_path` 37 工具 16 变体→9（标准版+8 特化保留）;23 工具 action 描述≤8 字符→0（逐值/一句话解释,android 补缺失 description）;runtime/validation 补 GODOT_PATH 前提与关键参数要点,runtime/validation/scene/script 尾加 help 工具引流;engine 描述 1240B→~640B 等预算平衡,totalSum 106.4KB→110.8KB,warn 线按先例校准 105→112KB（error 120KB 不动）,5 处锚测试同步。
- **易用性批2 README 修复+工具一览重构**（`fix/usability-readme`）：Node 版本要求 18→20（对齐 engines ≥20）;环境变量表删 2 重复行+补 `ALLOWED_PROJECT_PATHS` 行与安全节配置示例;客户端计数 14→15、skills 数量统一为 7;小白节尾补「接入 AI 客户端→快速开始」衔接;快速开始补「验证配置成功」小节（doctor + get_godot_version）;工具一览 blockquote 补 action 名 vs 工具名说明/三种命名语序/basic profile 30/46 可见性/docs/tools 与使用指南链接;一览补「调试与诊断」「资产与互操作」两个缺域小节（dap/debug/engine/qa/analysis/blender/asset 等 19 工具条目）;Game Bridge 表补 14 个缺失 action 说明。
- **易用性批3 CLI 接缝修补**（`fix/usability-cli-seams`）：人类终端直跑（stderr.isTTY）时 stdio 启动前打两行引导（stdio 模式说明+Ctrl+C/--help/setup 指引,MCP 客户端 spawn 的 stderr 是 pipe 不受影响）;顶层 catch 识别用户主动取消（/cancelled by user/）→「已取消」+ exitCode 0 自然退出（不 process.exit 强杀,避 libuv Windows 断言）,覆盖 install/web 两入口;`setup` 成功出口补「重启客户端生效+验证方式」、零配置出口补 `configure --list`(15 客户端)/`--force` 指引;`init` 无参默认名 TTY 询问确认/非 TTY 仅提示继续（保住无交互测试断言）。
- **易用性批4 doctor 诊断增强**（`fix/usability-doctor`）：新增 Godot 版本兼容检查（此前装 3.x 全绿但工具全挂;4.5–4.7 ✓ / >4.7 ⚠ 未验证 / 其他 ✗+exit 1,detectGodotVersion throw 时 warn 跳过）;新增 ALLOWED_PROJECT_PATHS 可见性检查（未设 warn+一行配置示例,已设 ✓）;not configured ✗ 补修复指引（setup/configure <client>）;not installed 客户端与非 Godot 目录的 project.godot/CLAUDE.md 检查改 ⊘ 中性标记（消除「满屏 ✗ 但 exit 0」误导）;结尾补 Next steps。
- **易用性批5 web-gui 面板文案**（`fix/usability-webgui`）：401/403 文案从「会话凭证已失效」改为「面板需经 CLI 打开完成授权」（直访 URL 的首个 401 是尚未授权而非失效,原措辞误导首次直访用户）;项目/运行会话面板标题补写操作后果提示（增删影响 server 登记状态/停止清理影响运行中游戏进程）;CSP 内联脚本 hash 锚随文案改动重锁（独立重算与 server 实算互证）。

> 2026-09-17 架构审查批 6(工程卫生:gitignore/README 安全陈述,纯 chore 不 bump)。Task 6.2 删 21 个已合并分支待用户确认后执行(plan 前提),app-window 分支处置留用户 review(决策点 1)。
>
> 2026-09-18 代码重复收敛重构（五批次交付 + 终审修复波次，行为锁定测试先行；TS 重复率 4.0%→2.9%（205 块 2615 行→159 块 1847 行）、GDScript 4.1%→3.8%（43 块 695 行→40 块 631 行，剩余大头全为三域 Keep-in-sync 有意冗余）；方案 `docs/plans/2026-09-18-dedup-refactor-plan.md`，第三方审查 `docs/reviews/2026-09-18-dedup-refactor.md`；分析确认的有意冗余（三域副本/沙箱双实现/command 样板）全部零触碰）。

### Changed
- **批1 animation 双工具生成器收敛**（`refactor/dedup-animation`）：`animation_track`/`animation` 两工具的 8 个 GDScript 生成器共享守卫前奏（AP 定位→animation 存在性→track/keyframe 范围检查）收敛至 `src/tools/animation/animation-shared.ts`（`animPreamble`/`trackRangeGuard`/`keyframeRangeGuard` 片段函数 + `genRemoveTrackScript`/`genRemoveKeyframeScript` 单一实现，两对逐字相同函数合一）；两工具 result 输出行（MCP 对外契约）逐字保留。行为锁定：`test/animation-dedup-lock.test.js` inline 快照先固化基线再重构（10 用例含 remove 系与 method 分支），重写后零漂移。净 -202 行。
- **批2 material 四个 shader 生成器复用材质前奏**（`refactor/dedup-material`）：`genShaderRead/Write/LoadFile/ApplyTemplate` 各自内嵌的 ~20 行「节点定位→材质三层 fallback（material→surface_override→mesh.surface）→ShaderMaterial 校验」前奏抽为私有片段函数 `shaderMatPreamble`；F-7 JSON 往返、C-BUG-1 compile_result、`ResourceLoader.exists` 等独有段逐字保留；`genShaderSaveFileScript` 不含前奏未动。锁定测试 `test/material-shader-lock.test.js` 4 快照零漂移。净 -57 行。
- **批3 ops 执行样板收敛为 `runOpsScript`**（`refactor/dedup-ops-runner`）：10 个 ops 工具（audio/node-3d/particles/physics/signal/tilemap/navigation/animtree/ik/uid）action-switch 尾部重复的「executeGdscript→errorMapper→parseGdscriptResult±appendRuntimePersistWarning」链统一为 `src/tools/shared/ops-runner.ts`；`errorMapper` 是工具间真实差异保留在各文件；条件 warn（physics/navigation 的 PERSIST_ACTIONS）与变量 timeout（navigation bake_mesh 120s）按现状传计算值；uid-ops 保 `trusted: true` 原通道；profiler-ops/script.ts 异形态明确排除。
- **批4 core 四处重复收敛**（`refactor/dedup-core-ts`）：`runBlenderHeadless`/`runGodotHeadless` 进程编排收敛至 `src/core/headless-process.ts` 的 `runHeadlessCollector`（错误文本前缀历史断言兼容逐字保留）；`error-analyzer` SCRIPT/ERROR 双分支分类循环抽 `classifyError`（skipParseError 差异参数化）；`orphan-cleanup` Win/Unix 双 shell 分支抽 `runShellScan` 骨架（pid 解析/kill 方式闭包注入逐字搬移）；`frame-verify` 两模板共享的 `_embed`/`_cos` 辅助段抽 `SIM_HELPERS_GD` 常量（生成的 GDScript 仍自包含，产物字节级不变，新增 `test/frame-verify-lock.test.js` 锁定）。
- **批5 GDScript 两处前奏收敛**（`refactor/dedup-gd`，`npm run check:gdscript` 两轮零错误）：`godot_operations.gd` 的 `edit_node`/`remove_node` 共享「sanitize→globalize→file_exists→load→instantiate」+「node_path 前缀剥离」抽 `_load_scene_or_exit`/`_normalize_scene_node_path`；`nav_commands.gd` sync/async 两版 `nav_create_region` 共享构建前奏抽 `_create_nav_region`（error code -32002/-32003 逐字）；undo 栈与 bake_finished 等待逻辑零改动；仅用 4.5–4.7 通用语法保 addons 向后兼容。
- **终审修复波次**（`docs/dedup-review-close`）：`test/regression/defects.ts` 白名单条目 `SIM_HELPERS_GD` 补终止锚定 `\}`（与拼接点精确形态对应，防未来前缀变体静默豁免，regression 193/193 绿）；`test/animation-dedup-lock.test.js` 补 remove 系两个快照用例（批1 收敛后等价断言 trivially true，remove 系 MCP 契约改由独立快照锁定，既有快照零漂移机械证明）。

### Fixed
- **`nav_create_region` 属性名拼错致 editor 路径必炸**（`fix/nav-mesh-property-name`，editor 手工冒烟抓获）：`nav_commands.gd` 的 `mesh.geometry_parsed_collision_mask` 自 P3 批次（d46cdaff）起拼错——NavigationMesh 4.x 无此属性（正确名 `geometry_collision_mask`，int，默认即 0xFFFFFFFF），任何 Godot 4.x 运行时 SCRIPT ERROR「Invalid assignment」→ 协程以默认值恢复 → WS 回 `result: null`。该路径从未被 e2e 真跑暴露（headless navigation.ts 是 TS 侧独立实现；check:gdscript 完整编译对引擎对象属性赋值不报）。批 5 前奏收敛恰好把原两处合成 helper 内一处。修复后 editor 实测：nav 创建 ×2 成功（`Main2D/SmokeNavRegion2`/`Main2D/SmokeNavB`）、编辑器输出 0 SCRIPT ERROR、undo manager e2e suite 真跑通过。
- **`.gitignore` 补 `面板独立窗口.bat` 与 `.playwright-mcp/`**(批6 Task 6.1):工作区两未跟踪项收口——bat 为 web-gui 独立窗口批的包根双击件(运行时产物)、`.playwright-mcp/` 为 playwright MCP 插件 console 日志(会话产物);追加行与 `feat/web-gui-app-window` 分支内 `.gitignore` 改动逐字一致(该分支将来合并时 git 对同内容两侧自动解,零冲突预铺)。
- **README 安全体系补 Web GUI 姿态陈述**(批6 Task 6.3):安全体系列表新增一条——默认启动(`GODOT_MCP_WEB_GUI=0` 关闭)/仅监听 `127.0.0.1`/token 位置(`~/.godot-mcp/web-gui/` 含共享 `token.txt`)与轮换命令(`dashboard --rotate-token`,运行实例需重启收敛)/files API 复用 `ALLOWED_PROJECT_PATHS` 白名单 deny-by-default;四事实均经代码实测锚定(`GodotServer.ts` env 判定/`server.ts` 绑定/`registry.ts` token 路径/`files-api.ts` forbidden 分支)。

## [0.33.8] - 2026-09-18

> 2026-09-17 架构审查批 5（O1 哨兵延迟通道收敛，plan M-7：五变体归一单例槽——行为敏感重构，e2e 守恒网先行）；改 `src/scripts/mcp_bridge.gd` 触发 bump；npm publish / tag 待用户指令。

### Changed
- **O1 哨兵延迟通道收敛——单例槽 `_deferred`**（bridge，重构行为守恒）：五条延迟通道（call_method await_completion 坑4 / click_button real_event P3-2 / playtest.step P2-4 / step_until G1 / input_sequence H1）原为"handler 私有临时变量×5（`_pending_*`）+ 五种哨兵字符串（`__PLAYTEST_STEP__%d__` 等）+ 消费端五段 elif"——每新增延迟命令要动 4 处（变量声明/handler/识别/消费），五变体行为不对称，且 playtest.step 的 frames 编码进字符串、report/profile 走模块级临时变量（为绕过"字符串哨兵装不下数组"而生）。收敛为三段式：handler 平铺返 `{"__deferred__": kind, ...payload}` → `_handle_message` 单键识别（剥离哨兵键得 payload，请求 id 并入——删 `_last_step_request_id`）存单例槽 `_deferred`、统一返 `"__DEFERRED__"` → `_process_buffer_bytes` 按 kind 分派（五分支体沿用原逻辑仅改数据来源，未知 kind push_warning 不炸）。存→取同一 `_process_buffer_bytes` tick 内完成，单槽与原临时变量同语义无并发窗口。净 -10 行。
- **守恒网先行**（批5 Task 5.1）：playtest.step 此前无真机 e2e（仅 TS 元数据/超时计算测试），补守恒用例（frames_stepped/frame_count/report 搭车求值，`test/e2e-gd-symmetry.test.ts`）——五条延迟命令 e2e 守恒全覆盖（call_method await 坑4×3 / input_sequence×5 / click real_event CLICK-b / step_until×3 既有），重构前后同绿；契约测试断言锚同步共 **7 文件**（主提交 5 文件：`bridge-feedback-pits-contract` / `playtest-gd-contract` / `g1-playtest-control-contract` / `p0-callv-precheck-contract` / `p3-unit`；定版批另补全量首跑暴露的漏网 2 文件：`p2-report-freeze` / `p7-unit`——教训：哨兵改名先全 test/ 目录宽 pattern grep 旧字面量，勿逐文件凭记忆改）。

## [0.33.7] - 2026-09-18

> 2026-09-17 架构审查批 4（bridge 行为对称：M-5 uninstall 判活 / M-6·O3 sync_state project 维度 / M-8 -32601 版本比对 / Low 心跳毫秒+TOCTOU + 批1 终审 I-1 editor 命令族 40 处裸转守卫——改 `src/scripts/mcp_bridge.gd` 触发 bump）；随本段一并定版此前 [Unreleased] 累积的批 2（shutdown 完备性）与批 3（web-gui 安全 hygiene）条目；npm publish / tag 待用户指令。

### Added
- **M-6/O3 sync_state 快照 project/port 维度**（bridge）：`SyncSnapshot` 新增 `project_path`/`port` 字段（snapshot 时记录 `getBridgeProjectDir()`+`resolveBridgePort` 时值）——compare 响应回显双方 `project_a/project_b/port_a/port_b`，跨项目比对置 `cross_project: true` + `cross_project_warning`（两快照来自不同项目的 bridge，节点集互不可比，diff 无意义）；同 label 跨项目覆盖时 snapshot 响应带 `overwrote_cross_project` 警告（静默覆盖消除）；同项目双开（host/client 同游戏）不误报（port 不同仅回显不告警）；list 条目含来源维度。响应字段自描述，schema 描述仅加一句提示（P4-1 体积锁 8200B 内）。
- **M-8 -32601 错误自动补 ping 版本比对**（bridge）：错误路径收到 -32601(method not found) 时自动补发一次 ping 比对 `BRIDGE_SCRIPT_VERSION`，把既有 `versionWarning`（旧版拷贝重装指引）拼进错误文案——此前版本指纹只在 `game_query ping` 直连路径注解，agent 直接调 `send_drag` 等新命令撞上项目内旧版 mcp_bridge.gd 只拿到光秃秃的 Method not found。覆盖四条错误路径（game_query/write/input 直连、bridgeAction、game_wait、game_playtest）；版本一致（命令真不存在）不追加；ping 失败 best-effort 维持原文案；ping 自身不探测（防递归）；非 -32601 不探测（不加延迟）。
- **M-2 rotateSharedToken + `dashboard --rotate-token` + CLI 打码**(web-gui/cli):registry.ts 导出 `rotateSharedToken()`——删 token.txt → 生成新值 → 包根入口页(面板入口.html)存在时用新 token 重写(复用 `ensurePackageRootEntry`,portal⇄registry 循环 import 双方仅函数体内互调,ESM live bindings 安全);CLI `dashboard --rotate-token` 打印前 4 位打码形态(全量 token 不落终端);`dashboard --web` 默认 console 输出打码 URL,`--show-token` 显式全量(浏览器 opener 恒收全量,打开功能不变)。诚实边界:已运行实例内存 token 不热更新,须重启收敛新值(rotate 防守"后续不再认旧 token")。

### Fixed
- **M-5 uninstall 判活护栏**（bridge）：`game_bridge_uninstall` 删 secret 前调 `liveHeartbeatPortsFor` 判活（与 install 侧 `clean_stale_secrets` 护栏哲学对称）——原行为无条件删光全部 `mcp_bridge_*.secret`，同项目多实例在跑时在跑实例的 secret 被一并删掉（进程内 auth 仍有效，但 TS 侧重连即断且文案无提示）；现只删无心跳端口的 secret，保留项在响应中点名并附"停游戏后重跑 uninstall"指引。无任何新鲜心跳（游戏全停/旧版 GD/registry 不可读）仍删光——uninstall 的移除语义不被护栏阻塞（与 clean_stale_secrets 的"无法判活即拒清"相反是有意的不对称：前者目标是卸载，后者目标是清理残留）。
- **心跳 lastSeenMs 毫秒 + pid 决胜 + `_doConnect` 端口单次解析**（bridge，审查 Low）：GD `_write_registry_entry` 新增 `lastSeenMs`（`Time.get_unix_time_from_system()*1000`，UTC epoch 毫秒）——旧 `lastSeen` 串仅秒级精度，同项目双开同秒启动的两实例靠 readdir 目录顺序摇摆取胜者（Windows/Linux 顺序不同，非确定）；TS 侧 `entryLastSeenMs` 优先消费 ms 形态（rolling upgrade 两形态混居可直接比较），平票以 pid 决胜（高 pid=后起进程）；`liveHeartbeatPortsFor` 同步（仅 lastSeenMs 的新条目不再误判超龄）。`_doConnect` 端口单次解析后 secret 读取与 TCP 连接同源——此前各调一次 `resolveBridgePort`，两次解析间隙 registry 变化会 secret 读 A 端口、TCP 连 B 端口（auth 必败，secret 按端口分文件）；`findBridgeSecretPath` 并入 `readBridgeSecret(port?)`。
- **I-1 editor 命令族 40 处 `int/float(params.get(...))` 裸转守卫收口**（批1 终审范围增补，2026-09-17 审查 H-2 的覆盖盲区——报告只锁 mcp_bridge.gd）：command_helpers.gd 新增 `num_guarded`/`int_guarded` 静态守卫（Keep in sync 两副本：mcp_bridge.gd `_num`/`_int_guarded` + editor 副本；headless 无数值守卫副本——TS 前置校验兜底，其分量白名单 `_math_comp` 另册同步）；`parse_vec3` Array 分量改经 `_comp_white` 白名单（毒分量按 0.0，对齐短数组 Vector3.ZERO 语义）；animtree(1)/nav(2)/debug(3)/test(1)/asset_factory(13)/custom_meshes(20) 全量替换；新契约测试 `editor-commands-guard-contract.test.ts` 负向断言全命令族禁绝裸转（教训对齐批1——批次C只扫两函数致漏网）。
- **备份 .bak 补 Windows icacls**(web-gui,审查 Low):`saveText` 备份写后调 `hardenFilePermissionsWindows(bakPath)`(复用 registry.ts 导出)——.bak 含旧文件全文,Windows 无视 0o600,ACL 收紧对齐登记文件惯例;Linux .bak 0o600 既有行为锁定。
- **readJsonBody 统一 64KB 上限**(web-gui,审查 Low):content-length 头预检 + chunked(无 CL)累计字节超限即弃读返回(不整读进内存),返回形态区分 `bad_json`/`too_large`(调用方 400/413);file save 调用方显式传 600KB(I-6 语义独立保留且防 chunked 绕过其 CL 预检),其余 POST 端点默认 64KB。
- **CSP script-src 去 'unsafe-inline' 改 sha256 + frame-ancestors**(web-gui,审查 Low):html.ts 导出 `INDEX_SCRIPT_SHA256`(模块加载时对 INDEX_HTML 唯一内联 `<script>` 算 sha256/base64,脚本变更 hash 天然同步;提取仅 CRLF 归一、含前导换行(2026-09-17 playwright 浏览器实证,期望 hash 已硬编码锚进测试));`WEB_GUI_CSP` 的 script-src 改 `'self' 'sha256-<hash>'`(assets 同源脚本不受影响),追加 `frame-ancestors 'none'`(clickjacking 面);style-src 'unsafe-inline' 保留(样式属性面)。测试以独立路径(split,非实现同款 regex)重算 hash 比对锁定。
- **LogReader watcher/pollTimer 补 unref**(dashboard,审查 Low):`fs.watch` watcher(可选链兼容 Node <23.9)与轮询 timer 均 unref——对齐 server.ts 附属句柄先例,server 停止后 LogReader 残留句柄不再挂住进程退出。
- **M-1 token 比较恒定时间 + /api/auth Origin 闸门**(web-gui):`tokenEquals(candidate)`(长度守卫 + `timingSafeEqual`)替换 `authorized()`//api/auth/两处 403-vs-401 判定共 4 个 `===/!== this.token` 字面比较点,防逐前缀定时探测;`/api/auth` 补 `originAllowed` 闸门(403 先于 token 判定)——种 cookie 的握手端点不再响应非本机本端口浏览器源(DNS rebinding 纵深)。源码契约测试锁定(timingSafeEqual import 落位 + 禁字面比较回退)。
- **M-4 /api/health ACAO 白名单回显 + 响应体删 startedAt**(web-gui):ACAO 从 `*` 收紧为 `127.0.0.1|localhost` 的 9550-9569 段 Origin 回显(白名单正则由 CSP 同源常量机械生成,与 `WEB_GUI_CSP`/前端 recoverPanel 扫描范围天然同步;前端自愈跨端口探测仍可读),其他/无 Origin 不发 ACAO 头;响应体删 `startedAt`(前端 probeHealth 只消费 r.ok,registry 登记与 `open.ts` 列表不受影响)。
- **M-3 READ_ONLY 跳过入口页写入 + env 开关**(web-gui):`refreshProjectEntries` 头部双短路——`isReadOnly()` 短路(READ_ONLY 语义不再被"向用户项目目录写 面板入口.html"维度穿透,start/scan 完成/add 成功三时点共用该方法一处全覆盖)+ `GODOT_MCP_WEB_GUI_ENTRY=0` 跳过项目目录/CWD 入口页落盘(不想被写入项目目录的用户出口;registry 目录 portal.html 仍写)。三时点负向断言 + 既有写入用例锁定行为不变。
- **H-4 dap 会话纳入 `GodotServer.close()` 清理链**:新增 `closeAllDapSessions()`(src/tools/dap.ts 导出)——销毁全部 DAP TCP socket + 清 `_sessions`/`_breakpoints` 簿记,`_resetForTest` 复用同一清理循环(测试/生产同语义);`close()` 在 `clearInflight` 步后新增 `safeStep('closeDapSessions')`——此前 dap 长寿命 TCP 连接完全不在 close() 管辖(模块级 `_sessions`,热重启/测试隔离泄漏,对端 editor DAP server 侧残留会话)。
- **M-9 close() 直关 functionProfiler**:`killAllRunSessions` 后新增 `safeStep('stopFunctionProfiler')` 直调 `ctx.functionProfiler.close()` 并同步清引用(runtime.ts stop 先例)——此前依赖游戏进程退出触发 socket close 的间接事件链,killProcess 5s 超时兜底路径不等 proc close 事件,net.Server 端口/句柄泄漏。
- **M-10 inflight 双清**:close() 末尾(`server.close()` 前)新增 `safeStep('clearInflightFinal')` 再清一次本进程 in-flight 文件——首步清理后、close 窗口内并发工具调用的 `markInflight` 会重建文件,单清则正常退出也留孤儿 → 下个启动误报丧。

### Changed
- **抽取 parseRegistrationFile**(web-gui,审查 Low):`listRegistrations` 与 `sweepStaleRegistrations` 共用的 JSON.parse + 三字段判型 + token 字符集白名单抽为单一校验来源,两处消费;纯重构行为不变(既有测试全锁定),新增直接单测覆盖损坏/判型/字符集/不存在 → null。
- **H-3/O2 bridge 首连 Dashboard 装配迁入控制面**:删 src/tools/game-bridge.ts 模块顶层 `setOnBridgeConnected(() => launchDashboardOnce())` 副作用(re-export 保留消费方兼容),迁入 `GodotServer.run()` connect 后装配、`close()` finally 对称置 null——"装配-清理逐项配对"不变量不再被模块顶层副作用绕开;dashboard⇄game-bridge 的 import 链在控制面汇合,方向不变(core/bridge-client 仍不依赖 dashboard)。

## [0.33.6] - 2026-09-17

> 2026-09-17 全仓架构审查 H-1/H-2 收口（bridge 参数守卫统一收口：`_math_comp` 分量白名单 + `_int_guarded` 守卫 + 19 处 params 裸转全量替换 + 契约负向断言扩全文件）；随本段一并定版此前 [Unreleased] 累积的插件反馈批次 D/A 条目（批次D：语义与易用 run_project timeout / find_nodes CanvasLayer / godot_path 诊断 / install_override 卸载 / device=0 对称收口；批次A：bridge 同步与多实例连接 install force / clean_stale_secrets / ECONNREFUSED 端口降级 / 版本指纹 / send_drag velocity）；npm publish / tag 待用户指令。

### Fixed
- **H-1 `_math_comp` 分量类型白名单**（2026-09-17 架构审查：`set_node_property` 数学属性输入 `position={"x": {}, "y": 2}` 的容器/null 分量穿透到 `float()` 即 SCRIPT ERROR——同步分发无异常隔离 → 响应静默变 `result:null`/超时；批次 C 只收口顶层 x/y，分量层漏网）：分量取出后过 int/float/合法数字串白名单，其余返 null 走上游 -8「cannot coerce (missing/null component)」可读错误；行为级测试直驱 fixture 内 bridge 实例锚定（`test/gdscript-unit.test.ts` 毒参数负向段）。
- **H-2 `_int_guarded` int 守卫 + 19 处 params 裸转全量替换**（守卫形态对齐 `_num` 先例：仅整值/合法数字串放行，其余回 fallback；float 裸转直接复用 `_num`）：get_tree max_depth / find_nodes limit·max_distance / get_errors since_seq / monitor interval_frames / watch max_events / find_ui_elements limit / playtest seed·hz·frames / step_until max_frames·wall_budget_ms / 弱网注入 latency·loss·jitter / send_touch·send_drag index / send_input_sequence settle_frames·wall_budget_ms；深预检首步 `int(e["at_frame"])` 毒参数（null/容器）回 0 落入既有 1-600 可读报错分支；`_process` 帧路径 `float(ev["strength"])` 换 `_num`；`_ErrorCapture.poll` 的 `int(e["seq"])` 同款守卫（GDScript 内部类无法访问外层实例方法——Parse Error 实证，同形态 DUPLICATE 副本带同步注释）。契约测试负向断言扩全文件（`int(params.get(`/`float(params.get(` 禁绝 + `_int_guarded` 存在锚——批次 C 只扫两个函数致漏网的教训）。
- **D3 godot_path 校验失败错误带诊断线索**（09-06 fr2 反馈：合法 4.7.2 console exe 被拒只剩单句 `not a valid Godot binary`，无从排查被迫手动 spawn）：`validateGodotBinaryDetailed` 分层返回失败 stage（path-not-allowed / is-directory / version-run-failed / not-godot-signature 含 --version 输出前 80 字符），错误消息带各 stage 的排查指引 + validator pipeline 说明（whitelist → directory → run --version(5s) → signature）；boolean 版签名保留供 finder 候选循环消费。
- **D4 install_override 卸载义务明示 + uninstall 清残留 .uid**（09-06 CardGame2 反馈：取证脚本忘卸载 → autoload 残留 project.godot 污染 GUT 共享门禁 2483/2484；卸载后 `mcpoverride_*.gd.uid` 孤儿残留）：三种安装形态（新装/漂移更新/幂等跳过）响应均明示「取证完必 uninstall_override（会一并清 dest script 与伴生 .gd.uid）」；`uninstallOverride`/`uninstallAllOverrides` 删脚本后同款 best-effort 清 `*.gd.uid`（Godot 4.4+ 伴生文件）。
- **D5 touch/drag/key/text 注入链 device=0 对称收口**（批次C审查 Nit3 挂账）：`_cmd_send_key`/`_cmd_send_touch`/`_cmd_send_drag`/`_cmd_send_text` 显式 `event.device = 0`（mouse 链批次C已收，本批补齐 InputEventKey/ScreenTouch/ScreenDrag——不依赖引擎对默认 -1 的未文档化规范化）；timeline 注入复用同函数自动跟随。行为级 e2e 锚定（probe 设备分布断言：真机 `touch_device_counts={"0":2}` / `key_device_counts={"0":1}`，无 -1 桶）。
- **send_drag 引擎属性 velocity 修复复刻**（与批A分支 `d7b15fa4` 同款，批次D e2e 依赖 send_drag 可用——批次C/D 分支链不含批A提交，`event.speed = speed` 在 Godot 4 上赋值即 SCRIPT ERROR + Debugger Break 卡死游戏，本批 e2e 首跑实锤）：赋值行逐字复刻保 merge 无冲突；批A另修的录制读取 3 处（bridge/editor recording）留批A合并。
- bridge 端口解析的陈旧 secret/死实例误导(2026-09-03/09-06 反馈):ECONNREFUSED 连接失败端口 60s 记忆降级——registry 命中与 secret 窗口扫描均避开刚失败端口、降级次新候选,下次调用自动恢复;错误文案带实际端口与 `clean_stale_secrets` 清理指引。
- dashboard TUI/aggregator：`meta.project_path` 恒 miss 死逻辑改读 `entry.project`；LogReader `getTodayFile()` UTC/本地日期错位（东八区每日 00:00-08:00 启动断流）。

### Added
- **bridge 同步与多实例连接健壮(反馈批A,2026-09-16)**:`game_bridge_install` 新增 `force` 参数——项目内 mcp_bridge.gd 与自带版本不同(旧版未同步)时显式覆盖刷新,drift 提示给出精确路径与刷新指引(send_drag 五踩/registry 断链/button_mask 复踩的共同根源是项目内旧版拷贝 kept-as-is 无刷新路径);新增 `clean_stale_secrets` 参数——清理 `.godot/` 陈旧 `mcp_bridge_*.secret`(判活=项目级 registry 新鲜心跳,无心跳拒清防误删旧版活实例,默认只检测列出可疑残留);bridge 版本指纹——mcp_bridge.gd 顶部 `BRIDGE_SCRIPT_VERSION`(version-sync 新增 bridgeGd target 与 package.json 同步防漂移)随 ping 响应与 registry entry 回传,TS 侧 ping 注解 `bundledBridgeVersion` + 不一致时 `versionWarning`(项目内旧版一眼可辨)。
- **D1 run_project `timeout=0/-1` = 不自动停**（09-02 fr2 反馈：bridge 交互会话逐步驱动总时长天然超冷启动时长，timeout=90 到点静默 kill 游戏呈 BRIDGE_NOT_CONNECTED 假象，排障 8 分钟）：`computeRunTimeout` 显式 ≤0 归一 0 = 不设 auto-stop timer（undefined/NaN/空串/null 仍默认 30 防误伤；`timeout > 0` 消费守卫既有）；schema 与响应文本同步（`no auto-stop (timeout=0/-1; stop via stop_project)`，Bridge-not-ready 消息同款不再误示 0s）。真机冒烟：timeout=0 起 → 8s 后 `running:true` → stop_project 正常停。
- **D2 find_nodes CanvasLayer 盲区定谳 + 防回归锚定**（09-02 fr2 反馈 pattern=`*Map*` 对 CanvasLayer 返回 count=0）：真机核实当前版本（P7 重写后）`_traverse_tree` 全 Node 递归**无盲区**——fixture 动态挂 MapPanel(CanvasLayer, layer=12) 复刻反馈场景，find_nodes 返回 `/root/Main/MapPanel` type=CanvasLayer（pattern 与 type 过滤双命中）；反馈根因同批A/B/C 模式（fr2 项目内 addons 旧版）。e2e 用例锚定，未来若给遍历加 CanvasItem 过滤即红。
- Web GUI 监控面板：server 进程内嵌 HTTP+SSE（127.0.0.1 + token + Origin 白名单），四面板（运行会话/日志流/按项目工具统计/分钟时序），CLI `dashboard --web` 打开浏览器（`GODOT_MCP_WEB_GUI=0` 关闭，端口起点 `GODOT_MCP_WEB_GUI_PORT` 默认 9550）。
- Web GUI 资源管理工作台（Plan A）：项目行「文件」进入文件树浏览（`.godot`/`.git` 等隐藏降噪）、CodeMirror 文本编辑（gd/json/md 高亮，按需同源 assets 加载）、三重护栏保存（READ_ONLY 403 门 + mtime 乐观锁 409 带最新内容 + percent-encode 集中备份）——readOnly 下 GET 放行仅禁写；raw/hex 端点与响应头防线（图片/音频/二进制采样，Plan B 预览消费）。
- Web GUI 面板入口简化与自愈：共享持久 token（registry 目录一份，重启/多实例不变，cookie 持续有效）、`/api/health` 无鉴权探测端点（CORS，仅 ok/port/startedAt）、前端断线自愈（持续失联扫 9550–9569 迁移活实例 + visited 环防护，凭据失效友好指引不乒乓）、connect-src 端口段放宽；书签 `http://127.0.0.1:9550` 即固定入口；另增 file:// 入口页 `~/.godot-mcp/web-gui/portal.html`（server 启动/dashboard CLI 幂等落盘，no-cors 扫描兼容新旧 build，有实例自动跳转、无实例显示启动指引），书签指到它则任何时刻都有响应。
- Web GUI 资源管理工作台（Plan B）：二进制预览——图片/音频内联播放、其余二进制 hex 三列视图（4KB 采样+截断提示+下载链接）、目录路径 bad_request（M-3）。
- Web GUI 项目目录入口页：server 启动/项目新增/扫描完成时为 server 包根（开发模式即本仓库根目录）、CWD 与全部登记的 Godot 项目目录幂等落一份 `面板入口.html`（内容与 portal.html 同源的扫描跳转页，`project.godot` 存在护栏防向任意目录塞文件，包根无条件写）——入口直接放用户天天开的文件夹，双击即用（registry 深路径 `~/.godot-mcp/web-gui/portal.html` 难找的真机反馈）；文件为运行时产物，已加 `.gitignore`。
- Web GUI 零门槛授权：包根 `面板入口.html` 内嵌共享 token（跳转 URL 自动带 `?token=`，**双击直达免 CLI 首授权**，token 轮换随 server 启动自动重写；`0o600` + Windows icacls 收紧，非法形状防御性退化为无 token 版）——项目目录版不内嵌（目录可能被 git 跟踪/分享，token 进公开仓库会配合恶意网页形成攻击链），registry 版保持纯净模板；多实例场景入口页自带实例按钮列表。

## [0.33.5] - 2026-09-17

> 插件反馈批次 C（输入注入：09-10 send_mouse_click gui_input 不触发 / 09-12 headless 注入不派发，双双真机定谳为上游不可复现）；规则模板 bridge 输入节标注触发硬门禁 bump（N-C 条款）；npm publish / tag 待用户指令。

### Fixed
- **send_mouse_click/send_mouse_move/click_button real_event 注入事件显式 device=0**（09-10 反馈建议①）：global_position 上游 2026-05-29（ec65e2e5）起已在位、device 此前依赖引擎派发链对默认 -1 的未文档化规范化（真机 4.6.3 实测探针读到 0）——现在显式设置，消除对引擎内部行为的隐式依赖；timeline 注入复用同函数自动跟随。
- **send_mouse_click/send_touch 的 x/y 裸 float() 收口为 _num 守卫**（2026-09-03 审查 I-C 漏网点：mouse_move/drag 已改守卫，这两处漏改）：null/容器参数触发 SCRIPT ERROR，同步分发无异常隔离 → 响应静默变 `result:null`（真机 headless 实证，第一轮 C2 复现即栽在此处）。

### Added
- **输入注入 e2e（带窗口 + headless 双形态）**：`test/e2e-bridge-mouse-gui.test.ts` + fixture `mouse-gui-e2e`（普通 Control gui_input + 复刻 CardGame2 press→release 位移判 tap 链 + Button 对照 + _input 管线探针）——锚定 09-10 反馈「非 Button 控件 gui_input 不触发」与 09-12「headless 整链不派发」均在上游当前版本**不可复现**（两形态全链正常：Button pressed / Control gui_input / tap 判定 / motion / _input 全触发）；headless describe 手动 spawn `--headless` 进程 + bridge 直连，防引擎未来行为回归。
- **契约测试**：`test/bridge-feedback-batch-c-contract.test.ts` 锚定 device=0 三处落位 + x/y _num 守卫无裸转残留。
- **规则文档标注**（bridge 双副本）：输入注入管线要点——坐标口径（窗口坐标 + 引擎派发自动局部化语义）、覆盖面实测结论、注入无效排查清单（多实例连错→坐标口径→addons 旧版）、复杂交互引导（press/release 分次注入 / send_input_sequence 帧对齐）。

## [0.33.4] - 2026-09-17

> 插件反馈批次 B（scene 序列化：tscn 损坏/数据丢失类，CardGame2 2026-09-03~09-10 反馈）；规则模板白名单变更触发硬门禁 bump（N-C 条款）；npm publish / tag 待用户指令。

### Fixed
- **B1 headless 白名单补 TextureButton/ColorRect**（2026-09-09/09-10 反馈：图片按钮/遮罩色块 UI 刚需被 `Refused: not in the headless allowed types whitelist` 拒）：`godot_operations.gd` `ALLOWED_HEADLESS_TYPES` + `ui_commands.gd` `ALLOWED_CONTROL_TYPES` + TS `CONTROL_TYPES` 三方同步 29→31 种（新增测试 `scene-batch-b-contract` 锚定对齐）；规则模板双副本 `.claude/rules/godot-mcp-ui.md` / `rule-templates.ts` 同步 31 种清单（触发 0.33.4 bump）。
- **B4 add_node 单发 texture 落盘裸字符串（纹理静默丢失）**（2026-09-03 反馈，真机复现：`texture = "res://icon.png"` 落盘后 Godot load 不报错但 `Banner.texture=null`）：文本捷径 `canSerializeProperty` 对 `res://` / `uid://` 字符串一律 fallback GD 链——GD 链 `TYPE_OBJECT` 分支 load 后 pack 自动生成 `[ext_resource]` + `texture = ExtResource("...")`（真机验证落盘即 ExtResource 形态），与 batch 路径行为对齐。
- **B3-text add_node 单发属性数组落盘裸数组字面量（属性静默回退默认值）**（2026-09-10 editor 反馈同族，headless 文本路径真机复现：`color = [0, 0, 0, 0.588235]` 落盘后 Godot 加载 `Shade.color=(0,0,0,1)`，期望的 0.588 透明遮罩静默丢失）：`canSerializeProperty` 对 Array 一律 fallback GD 链——GD 链数学 coerce（`_coerce_math_value`）转换后 pack 序列化为 `color = Color(0, 0, 0, 0.588235)` 合法形态（真机验证）。editor 侧 `coerce_value_for_property` 的 Color 分支上游 `8cbac21`（2026-07-11）已在位，09-10 反馈定位为项目内 addons 旧版未同步（批次 A 同款根因），非上游缺陷。
- **B2 add_node 单发 parent 含场景根名前缀报 not found（与 batch/GD 链行为分叉）**（2026-09-09 反馈）：反馈描述的损坏形态（节点加载即 vanished）在当前上游不可复现（fixture 矩阵验证：相对 parent 正确落盘、根名前缀/绝对路径诚实报错）；真实缺口是 query_scene_tree 拷贝的 `parent_node_path="Root/Child"` 形态在文本捷径被拒、而 GD 链（M-3 剥离链）能正确处理——补 `inferSceneRootName`（root [node] name 属性，缺失回退场景文件名，Godot 同款行为）+ 根名前缀剥离，单发文本路径与 batch/GD 链输入形态统一。
- **B5 scene 写操作落盘自检（损坏当场报错非静默成功）**（09-09/09-10 反馈共同建议）：①TS 文本捷径 add_node 落盘前 `verifySceneTree` 回读 parse 自检（node parent 链逐段可达，断链=Godot 加载 "Parent path has vanished" 静默丢节点——拒写并报 `SCENE_SELF_CHECK_FAILED`）；②GD 链六个写 handler（add_node/edit_node/remove_node/batch_add_nodes/load_sprite/save_scene）`_save_atomic` 成功后 `_verify_saved_scene` 回读（`CACHE_MODE_IGNORE` 绕进程缓存直读盘上文件，`SceneState.get_node_count()` 计数比对，不 instantiate 零脚本副作用），不符 exit 1。

## [0.33.3] - 2026-09-14

> per-project 运行会话分桶（设计 `docs/superpowers/specs/2026-09-13-per-project-run-sessions-design.md`，三轮独立审阅 1C+5I+7M 全落实）；规则模板门禁触发的 patch bump；npm publish / tag 待用户指令。

### Added
- **per-project 会话分桶**：`process-state` 模块级单例改为 `Map<projectKey, RunSession>`（六态状态机 starting/running/stopping/exited/exited_early/errored；运行中上限 `GODOT_MCP_MAX_SESSIONS` 默认 4，溢出拒绝并列出在跑会话；已结束桶快照留档、FIFO 上限 16）——`run_project` 可并行运行多个项目（**多窗口并存**），同项目重复 run 仍先停旧进程；77 个既有 process-state 用例经惰性空桶 + 兼容层语义重定向活跃桶零改动通过。
- `stop_project` / `get_debug_output` 新增可选 `project_path` 参数：缺省操作活跃项目（最近 `run_project`），指定则跨项目停止/查错（快照 per-project，关窗后带 `project_path` 仍可查）。
- audit 归属（I-2）：`ToolDispatcher` 审计 projectPath fallback 链插入活跃桶——runtime 域 risk='process' 操作无参时审计落活跃项目而非 env 项目，防多桶审计归属漂移。
- logger JSONL `tool_start`/`tool_end` 新增 `project` 字段（`pendingTools` 配对携带），为会话面板按 key 归属铺路。
- 规则模板双副本「视觉改动收尾流程」新增多项目说明（多窗口并存/`project_path` 查错/上限/bridge 跟随活跃）；`claudemd-builder`「运行时管理」段同步多项目措辞。

### Fixed
- **并发互杀（C-1，Critical）**：`run_project` 主流程同步写入点（proc 写入/busy 释放/缓冲清理）全部改走 per-key API——`setRunningProcess` 内嵌 forceKillTree 在活跃指针被并发切走时（profiling 路径 `await` 是真实互杀窗口）会杀错窗/写错桶，现该导出对主流程禁用。
- **orphan 误杀非活跃窗**：pid 注册表改 `Map<number, projectKey>`，30s 周期扫描与 stop orphan 分支的排除集合改全部桶内活进程（`getActiveRunPids()`），orphan 节流 per-project 化——项目 B 的 run/stop 不再击杀项目 A 常驻中的 preview 窗口。
- **profiler 误销毁（I-1）**：`capture_functions` 采样最近一次 profiling 会话且不被无关 run 销毁（新 run 无条件 close profiler 改仅同 key 才关；close handler 清理段并入 sessionKey 身份守卫）。
- **FIFO 残留**：FIFO 逐出集合只收已结束桶，活跃/存活桶永不误逐出；busy 错误消息按目标 key 参数化并消除读侧创建副作用（M-1）。
- 输出串桶：游戏输出流 handler 闭包捕获 spawn 时 sessionKey（`appendOutput(lines, key)`），活跃指针切走后输出仍写原桶；spawn 秒退（<2s）单独 `exited_early` 态，快照仍留档可查崩溃原因。
- 活跃指针单写入方收窄（`validate_scripts` 链路改只读，§4.7 裁决）；`gdscript-executor` 游戏进程并发警告改按目标桶判定（I-3，防活跃=B 时对运行中的 A 漏报）；`GodotServer.close()` 走 `killAllRunSessions()` 清全部桶不留孤儿。

## [0.33.2] - 2026-09-13

> 规则模板门禁触发的 patch bump（`check-rules-version-bump.mjs` 硬门禁）；npm publish / tag 待用户指令。

### Added
- `run_project` 新增 `preview` 参数：禁用自动停止，游戏窗口常驻至用户关闭，用于 AI 改完视觉内容后的收尾验证（替代开编辑器）。规则模板双副本新增「视觉改动收尾流程」，`claudemd-builder` 措辞同步。

### Fixed
- 输出快照机制（设计审阅 B-1）：游戏进程结束（关窗/被杀/秒崩）后 `get_debug_output` 仍可读取该次运行输出（`source: "last_finished_run"` 标注）——修复 `setRunningProcess(null)` 连带清空输出缓冲导致"运行结束后查错不可达"。
- 顺带修复现存 bug：`stop_project` 在 `killProcess` 返回后输出缓冲已被 close handler 清空，停止报告的 errors/warnings 实际一直为空；现走快照回落。

## [0.33.1] - 2026-09-13

> **合并说明**:本段内容来自 2026-09-01 完成的「竞品启发加固批」(分支 feat/competitor-inspired-hardening,
> 9 commits,审查报告 docs/reviews/2026-09-01-competitor-inspired-hardening.md 判定 SHIPPED WITH NITS)——
> 当时因批次切换被搁置未合,2026-09-13 经冲突融合并入 master(与 P0-P10 后的 monitor 游戏时间调度/L-1
> 缓冲落盘/FileGuard 语义融合)。版本判级:无新工具/新 action,属既有能力输出增强+内部加固,按 patch。
> 规则模板(bridge.md monitor 条目)变更触发 bump 硬门禁,本批定版 0.33.1。

### Added — bridge monitor 输出可解释性:dropped_blocked 点名 + 数值极值摘要(对标 satelliteoflove 2fb5f07/05f721b)

- **动机**:satelliteoflove 3 天 11 版全打"输出自己解释自己",与 enhanced 工具族重叠度最高;复核 enhanced 现状发现 `monitor_start` 返回的 `properties` 用**原始请求列表**而非过滤后实际监控列表——被 BLOCKED_PROPERTIES 过滤的属性不点名不说明,返回还声称在监控它,比对手修前的"只报数量"更糟。
- **改动**(`src/scripts/mcp_bridge.gd`):①返回 `properties` 改用 `filtered_props` + 新增 `dropped_blocked` 逐个点名(去重);②新增 `_monitor_summary`(数值属性 min/max 及发生帧/时刻;仅 int/float,Vector/Color 经 _jsonify 已是 Dict 跳过;error 样本跳过;同值极值保留首现),接入 `monitor_stop` 两个 return 与 `monitor_poll` active 分支;③start/stop 返回自述 `max_samples`/`interval_frames` 窗口;④`game` 工具描述与 `properties` 参数描述同步。push 模式单帧推送不带摘要(无累计语义,热路径开销考虑,poll 可得)。另固化 bridge 行协议 UTF-8 跨 chunk 免疫性质(对标 blender-mcp 3100b36 同款 bug 的防御证明:`raw.find(0x0A)` 字节切行 + 整行 `get_string_from_utf8` + 无效 UTF-8 主动断连)。
- **验证**:契约测试 `test/monitor-explainability-contract.test.ts` 12/12(M 组 8 + U 组 4,正/负双向锚点);`npm run check:gdscript` errors=0;headless 真跑摘要算法 7/7 PASS(重复极值首现/非数值排除/error 跳过,Godot 4.6.3);game-bridge 44/44;全量 6165 passed。

### Fixed — GODOT_PATH 指向目录:显性报错替代静默 fallback(对标 godot-ai 69ba29f)

- **根因**:`findGodot` 的 env 分支此前对目录候选只在 `execFile` 报 ENOENT/EACCES 后落 debug 日志,用户可见的只剩含混的 "Godot binary not found",且静默落入 registry/scoop 搜索链会用别的 Godot 掩盖用户的配置错误。
- **修复**(`src/core/godot-finder.ts`):新增 `isDirectoryPath`;`GODOT_PATH` 显式配置指向目录直接 throw(错误消息不含路径值,PII-safe;完整路径进 server 日志);`validateGodotBinary` 对目录候选 warn + 拒绝(不 spawn),覆盖 mcp-godot.json / godot-paths.json 候选。同批自查:configure 幂等续配天然满足(单次进程+json-config 原子写+isConfigured 幂等跳过,无 godot-ai daemon 竞态面);裸名解析不采纳(与白名单安全模型冲突);路径规范化已有 safeRealPath 白名单归一+版本签名双防线覆盖。
- **验证**:`test/godot-finder.test.js` +2 例(目录 throw / validate 拒且不 spawn),48/48 绿。

### Changed — 共享原子写上移 core + 高危覆盖点收口(对标官方 mcp servers 562feeb/642a911)

- **动机**:全仓 94 处直接 `writeFileSync` 中,覆盖**已存在用户资产**的写入点非原子——`save_scene` 写回 .tscn 同目录已有 `writeAtomic` 却漏用直写;`edit_script` 三条路径直写 .gd(靠 validateAndRevert 兜"验证失败回滚",不兜进程崩溃窗口);而原子写实现已有 3 份重复(scene/helpers、project、json-config)。
- **改动**:新增 `src/core/fs-atomic.ts`(三份实现的并集语义:mode 保持 + 随机 tmp 后缀防并发互踩 + 失败清理 + Windows 锁定降级直写),三处旧名薄委托/re-export 保兼容(消费方零改动;json-config 消费链 rename 失败语义从"直接抛"变"Windows 降级直写",已在其注释披露);接入 save_scene 写回、quick_scene 两处、edit_script 三条路径。**存量收口(同日第二批)**:scene-instance(detach 写回 .tscn)/translation-ops(translation_register 写 project.godot + write CSV)/game-bridge(install/uninstall 写 project.godot)/overrides(install/uninstall/uninstallAll 三处)全部迁到共享实现——覆盖用户资产的自写 tmp+rename 至此清零。
- **验证**:`test/fs-atomic.test.ts` 4/4(tmp 编排/mode 保持/Windows 降级/非 Windows 抛出);scene/script/project 定向 180/180;回归门禁 `adapter-no-mode-preserve` 谓词跟随实现位置更新(core 实现+mode 保持+re-export 链+adapter 调用四要素),defects-fixed 136/136;存量收口批定向 139/139(godot-finder/scene-instance/translation/game-bridge/overrides);全量 6165 passed。

### Changed — godot-finder tried 诊断列表死代码清除(审查 N-4)

- **根因**:`findGodot` 内 `tried` 列表只 push 从不消费,不进任何错误消息与日志——纯死代码(22 处),且给人"失败诊断可追溯"的错觉;失败原因的可读化实际由各分支自身的 warn/debug 日志承担(G-CONF 目录拒绝等)。
- **修复**:`tryProjectOverride` 签名去掉 tried 参数,全部 push 与声明删除,相关注释同步;行为零变化。
- **验证**:定向 godot-finder 48/48 绿;lint 0 错;build 0 TS 错。

## [0.33.0] - 2026-09-13

### Fixed — 全仓功能审查修复批(2 BLOCKING+14 IMPORTANT+13 MINOR,22 修+10 备案)(docs/reviews/2026-09-12-全仓功能审查.md)

> **版本口径改判(patch→minor)**:0.32.12-0.32.21 的 P0-P10 十一个批次均为新增功能(新工具 dap/uid/translation、新 action sync_state/send_input_sequence/network_conditioner 等),按语义化版本应为 minor 级;此前一路 patch 递增是「规则模板硬门禁」机械触发 `npm version patch` 的惯性,未按变更性质判级。自本版起归位正确口径——本版含 P0-P10 之后的全仓审查修复,且该批修复伴随大量行为语义修正,以 0.33.0 标记这条 minor 边界。

- **审查方法与范围**:v0.32.21 全部功能模块(46 工具/271 action)——4 个分域只读审查代理(dap / mcp_bridge.gd / TS 执行安全链 / bridge TS+生命周期)逐行实测 + 主审横向机械扫描(TODO/空 catch/定时器/动态正则/spawn 注入面) + 业务冒烟(smoke 72 用例/CLI doctor)。
- **S-B1(BLOCKING)project_replace 写 .gd 完全绕过沙箱扫描**:批量落盘只过 pluginSelfPathGuard,违反自家 `src/tools/script.ts` "全仓所有写 .gd 落盘前必须过此扫描"约束(replace 注入 OS.execute → run_project 即执行)——批量原子检查块对每个 .gd 内容过 `scanScriptSandboxOrThrow`,命中整批拒;回归测试锁定(test/script-project-replace.test.js 注入用例 6 passed)。
- **G-B1(BLOCKING)step_until 完成判定嵌在 for cond 循环体内**(src/scripts/mcp_bridge.gd):① AND 语义破坏——conditions=[A,B] 时 A 满足即完成、B 未评估,predicate_met 谎报全满足;② 同 su_idx 双 append → 消费循环倒序双 remove:单 pending 时空数组越界**中断 _process 当帧**(monitor/watch/custom tick 全跳过),多 pending 时**误删相邻条目**(响应永久丢失+错误 refreeze)。判定移出循环,多条件 AND 语义 e2e 回归锁定。
- **dap 域(4 IMPORTANT+2 MINOR)**:D-I1 output 收集用 messages.length 做游标与 _trimMessages 的 200 上限**数学互斥**(稳态 push 即 shift,slice 恒空——游戏 print 超 200 条后 output action 永久静默失效)→ 消息附单调 `__mcpSeq` 过滤窗口+所有输出出口剥离内部字段;D-I2 socket FIN 断连后残留 initialized=true,带前置的 action 经旧 session 校验通过但重建未握手新连接 → `rebuilt` 标记+立即要求 re-run initialize;D-I3 断点簿记 key 无路径规范化(`D:/a.gd` 与 `D:\a.gd` 生成多份独立簿记,幽灵断点/上限绕过)→ `_normalizeSourceKey`(resolve+Windows 小写+正斜杠统一);D-I4 "超时路径带 messages"测试虚假覆盖(实际命中 endpoint 守卫错误)→ 重写真 initialize 建会话走真超时+显式断言+close 悬挂 finally disconnect;D-M5 capabilities 补 `_sanitizeValue`;D-M6 buffer 上限 +4KB header 余量(恰好 1MB 合法帧先被误杀)。
- **bridge TS+生命周期(2 IMPORTANT)**:B-I1 sync_state 丢弃 GD 侧 truncated 截断标志(P10 审查 N-2 只修了一半——256+ 节点同截断→in_sync 假阳性)→ SyncSnapshot 加 truncated 字段,snapshot 透传+compare 标注 `unreliable: true`;B-I2 **game_wait 单次 probe 超时烧掉整个等待预算**——probe 超时=interval×2(默认 400ms),主线程卡顿>400ms(场景加载/物理重帧常见)即整体失败,30s 总预算只耗 0.4s,错误建议"加大 timeout"无效 → pollWaitCondition 对 probe throw 容错继续轮询(同日 p7-e2e 400ms 假失败的产品侧根因,测试参数加固成纵深双保险)。
- **mcp_bridge.gd + websocket_server.gd(7 IMPORTANT+1 MINOR)**:G-I1 step_until 校验失败仍抢注 owner+残留过期 paused 原值(赋值随开窗副作用移到全部校验之后);G-I2 find_nodes near_node 锚点缺 player 档可观察性检查(private/级联隐藏节点可当锚点差分追踪位置轨迹,穿透 P7 存在性不泄露承诺)→ 锚点补 `_observable_in_player` 检查;G-I3 collect_state 树遍历无 freed 守卫(用户 `_mcp_state()` 内 `.free()` 致已收集 200+ 节点状态静默全丢)→ pop 后 is_instance_valid 守卫跳过;G-I4 未认证 peer 空行保活 DoS(每秒发空行无限续命,5 连接占满 MAX_PEERS 合法客户端永久被拒,无需 secret)→ 未认证空行直接断连;G-I5 websocket_server 顶层标量 JSON("123"/1.5/"x" 经 parse_string 返回 int/float/String 无 has() 方法)运行时错误中断 _process——**无需认证持续发送即实质瘫痪 editor WS 服务** → 改 `not (parsed is Dictionary)`(对齐 bridge 侧既有正确写法);G-I6 custom 命令协程 quiesce 失真(callable.call() 在首个 await 挂起即返回,active_calls 立即归零,热重载释放仍在执行的协程宿主)→ get_class() 字符串比较检测协程(`is GDScriptFunctionState` 类型检查在 4.x Parse Error 挂掉 autoload——实测踩坑);G-M2 playtest.step 补 owner 互斥(对齐 seed 同款)。
- **TS 执行安全链(S-I2+S-M1/S-M3/S-M4)**:S-I2 **cmdline 标记窃取链拦截**——`OS.get_cmdline_args()` 取回脚本路径+变量首参 FileAccess.open 读包装后脚本正文恢复随机 marker(两条 FileAccess 模式均不匹配变量首参的黑名单盲区)→ DANGEROUS_PATTERNS 增补;S-M1 cleanupOldSessions 正则 `/-(\d+)-$/` 与 mkdtemp 随机后缀永不匹配(A-02 文件名时间戳解析从未生效恒走 mtime 兜底)→ 前缀锚定引用 TMP_PREFIX;S-M3 execute_gdscript 的 outputs.value/raw_output 补 `maybeWrapUntrusted` 信封包装(对齐 workflow 通道);S-M4 wrapUntrusted kind/source 属性 `"` → `&quot;` 转义(source 来自用户 _mcp_output key 攻击者可控,含 " 逃逸信封开标签属性域)。
- **S-I1 处置记录(scrub 修复撤销——契约 vs 漏洞的判定教训)**:初判 IMPORTANT"随机输出标记经 replaceAll 暴露给用户代码",实测**撤销**——固定常量 `___MCP_RESULT___`/`___MCP_ERROR___` 是 C-09 的公开协议契约(ui-layout 等 full-class 测试模板与生成器统一"写常量、server replaceAll 换随机 marker"),scrub 破坏契约致全量 41 用例结构化输出解析全断(二分定位+取证 log 破案);威胁模型重审:单脚本内输出控制权本属脚本作者(marker 防跨执行/重放伪造非当次),execute 通道注入防御由 untrusted 信封承担。降级为设计声明,保留处置注释(src/gdscript-executor.ts executeGdscript 入口)。**教训:改"看似防御"的安全逻辑前先 grep 全仓对该机制的依赖面**。
- **备案未修(10 项,理由见审查报告§三)**:GD I-7 响应阻塞 put_data 慢消费者冻结(架构级下批专项)/`_observable_in_player` 64 层截断 fail-open/playtest.snapshot 深度不限/file-guard 覆盖面声明/dap allow_remote_hosts 联动/`_syncSnapshots` 无上限(有 clear 兜底)/process-state close 不清(存量 23 setter 长线项)/helpers barrel 逾期等。
- **流程盲区新发现(2 项)**:check:gdscript 对 autoload parse error 漏报(`GDScriptFunctionState` 事故 errors=0,手起游戏才暴露,需另开小项);e2e fixture 的 mcp_bridge.gd drift 保守策略放大测试陈旧(gd-symmetry 用旧副本跑,GD-B1 修复"看似无效")。
- **验证**:`npm run lint` 0 错;`npm run build` 过;`npm run check:gdscript` errors=0;分域复验 dap.test 20/20(含重写 DAP-o/新增 DAP-s)、script-project-replace 6/6、game-bridge-wait 8/8(含 2 个 probe 容错)、p10-unit 15/15(含 TS-b3)、gd-symmetry L2 5/5(含 GD-B1 多条件 AND);全量 `npm test` 6348 过/1 flaky 超时(ui-layout-integration 嵌套 rect 用例,单文件复验 7/7 绿——全量并行机器负载所致非回归)/80 skipped。

## [0.32.21] - 2026-09-12

### Added — P10 批:多人状态同步 sync_state(masteryee 移植裁剪)(42 仓尽调 4.2.1,docs/reviews/2026-09-12-p10-batch.md)

- **P10 sync_state**(game 工具新 action,masteryee sync_state 移植裁剪):**快照/比对两段式原语,不做进程编排**——清单"enhanced 已有多实例管理"的假设不成立(InstanceManager 是 MCP server 实例注册表,非游戏进程编排),多游戏实例由用户/agent 起在各端口(bridge 端口避让已有),借连接切换打多个快照后比对。设计与清单偏离声明。
- **GD 侧 collect_state 命令**(src/scripts/mcp_bridge.gd):收集约定——节点实现 `_mcp_state() -> Dictionary` 即被收集(游戏侧声明**离散状态**;浮点位置类建议游戏侧量化);返回非 Dictionary 记 __error__;可选 group(如 mcp_watch)组内无 _mcp_state 成员记 `{"__present__": true}` 存在性标记(节点集增删可测);嵌套 Object 递归降级 str() 不炸 JSON;上限 256 节点/深度 8;game_time_ms 时间戳。
- **TS 侧 sync_state**(src/tools/game-bridge.ts):sub_action=snapshot(label/group→collect_state 存内存快照)/compare(label_a/label_b/tolerance)/list/clear;`compareStates` 纯函数导出(递归比对:数值 |a-b|<=tolerance 容差/dict 逐键/数组逐项+长度/类型不匹配严格不等;键级 diff 输出 missing_in_b/missing_in_a/diffs)。action 计数 270→271(sync_state=read:只收集+本地比对不改游戏状态)。
- **浮点容差是关键设计(masteryee 亲读坑的修复)**:原版 digest 比对不做 hash 且默认属性含浮点 position——host/client 各自物理步进后位置不逐位相等,dict 严格相等在真实多人游戏**永远 false**,实际依赖目标游戏实现 _mcp_state 返回离散状态。enhanced 侧:容差参数(tolerance 默认 0.0001)进比对语义,离散状态约定进收集端——两端都兜。
- **测试**:test/p10-unit.test.ts 11 用例(GD 契约 4:命令注册/_mcp_state 约定/上限+降级/时间戳;TS 契约 1;compareStates 纯函数 6:一致/浮点容差与严格对照/节点集差异/键级 diff+__present__/嵌套数组与容差/类型不匹配)+ p3-e2e 追加 SYNC 用例(真起游戏:snapshot→GDA_CALLABLE toggle_p10_flag 改状态→snapshot→compare 出 flag/ticks 两键 diff→自身对照 in_sync→list/clear;fixture main.gd 实现 _mcp_state 约定含 Vector2 pos 验证浮点序列化)。
- **分发规则双副本**:bridge.md 新增「多人状态同步」段(收集约定/group 存在性/快照流/浮点容差/比对输出/典型用法)(rule-templates.ts + .claude/rules,触发 bump 硬门禁——本批定版 0.32.21)。
- **独立审查与清偿(B-1/N-1..N-5 + 2 旧锚,docs/reviews/2026-09-12-p10-batch.md)**:code-reviewer 判定 BLOCKING——**B-1(置信 88)容差对位置类完全失效**:_state_safe 放行 Vector2 → JSON.stringify 退化 "(10.000001, 20)" 字符串(仓库 send_drag 先例自证的退化),TS 容差只对 number 生效 → host/client 位置比对永远 false,masteryee 坑在核心场景原样复现;且 fixture 常量 Vector2 与实现盲区重合(两侧字符串相等恰好过测,"微差容差判等"从未被验证);同根因:INF→1e99999(同值 Infinity 恒 diff)/NAN→null(值漂移)。清偿三面:GD 几何类型走既有 _jsonify 转 {x,y,z} dict(分量级容差)+float is_finite 检查;TS valuesEqual 数值分支 va===vb 严格短路(同值 Infinity 不经容差算术);e2e 锚 toggle 顺带微移 pos(+0.00001 容差内)真实验证微差 Vector2 不误报。N-1:collect_state 不经 P7 观察层按声明面模式补边界声明(双副本)。N-2:256 截断加 truncated 标记(防两侧同截断 in_sync 假阴性)。N-3:risk 定级注释清理(read 纯读通道 vs custom_command write 的差异说清)。N-4:label 进程全局提示。N-5:审查文档落盘闭环。全量另抓 2 旧锚(game-bridge enum 锁清单+p4-batch SLIM-a 6500→7800 正当增量校准)。清偿过程自曝工具坑:Git Bash heredoc 传中文 pattern 给 python 终端转码失真(三轮替换 assert 过但内容未变的灵异根因),改 Write 工具落 .py 文件后一次成功——教训登 memory。

## [0.32.20] - 2026-09-12

### Added — P9 批:DAP 断点调试工具(LuoxuanLove 移植,TS 直连 editor DAP server)(42 仓尽调 5.2.2/行动清单 #8,docs/reviews/2026-09-12-p9-batch.md)

- **P9 dap 工具**(src/tools/dap.ts,~700 行 TS,新增第 46 个顶层工具):MCP server 作为 **DAP client** TCP 直连 Godot editor 自带 DAP server(默认 127.0.0.1:6006)——引擎官方调试协议,驱动 editor 已有调试端点,比对标竞品"按图标找调试器按钮"的面板 hack 稳。18 action:status/get_settings/set_settings/initialize/launch/attach/configuration_done/disconnect/terminate/threads/set_breakpoint/remove_breakpoint/list_breakpoints/pause/continue/step_over/stack_trace/output。
- **架构决策(设计偏离声明)**:原实现(LuoxuanLove executor.gd 791 行)跑在 GD editor 插件内(StreamPeerTCP + await process_frame);enhanced 改 **TS 侧 node:net 直连**——①无 GD 改动(不增加 editor 插件分发/版本兼容负担);②DAP 场景本就要求 editor 运行中+调试服务器开启,前置一致;③Node 的 TCP/async/帧解码是标准操作,frame 编解码从 GD 最重部分缩到 ~40 行。与既有 debug 工具(editor 层 EditorDebuggerPlugin)并存互补,规则文档写明选择建议(断点/单步优先 dap)。
- **保留(LuoxuanLove 同款防线)**:三段会话状态机(initialized→launched→configured,乱序拒+端点变更守卫);断点簿记自存+setBreakpoints 全量重发(DAP 全量语义,上限 512 sources × 256 lines);SENSITIVE_KEYS/VALUE_MARKERS 双层清洗(token/password/authorization/bearer 等键值→[redacted],防调试输出泄漏 secret);loopback 强制(非 127.0.0.1/localhost/::1 需 set_settings allow_remote_hosts 显式开);超时 30s cap/会话 8/消息 200/buffer+frame 1MB 上限族。
- **SSOT 审计器首战抓漂移**:check:ssot-params 上线后第一批新代码即抓出 dap handler 读取 args.path/args.disconnect/args.terminateDebuggee 未声明——path 别名删除(新工具无历史包袱)、disconnect/client_id/client_name/adapter_id 补 schema、驼峰回退删除。防线自证有效。
- **已知边界(诚实声明)**:只覆盖 GDScript(C# 断点需 .NET debugger,引擎 DAP scope);attach 对 Godot DAP 支持有限(协议层透传);stack_trace 需暂停在断点;e2e 未覆盖真 editor(单测 mock DAP server 走真实 Content-Length 帧协议覆盖协议层/状态机/清洗/上限/loopback/超时;真 editor 路径需手动开 Editor Settings → Network → Debug Adapter,规则文档写明步骤)。
- **工具计数全链同步(45→46/252→270)**:capability-matrix 重建 + tool-count 24 处(README/README.en/manifest/server.json/distribution/migration/rule-templates/core.md)+ risk 子数对齐真实分布(read 132+write 112+destructive 10+process 16);**修复两批累积的版本表历史行误伤**(P8 批批量替换曾把历史行 248→252,本批脚本又 252→270、45→46——已按各批写入时真相恢复 v0.32.13-0.32.19 行计数;教训:批量计数替换绝不碰版本表历史行)。
- **分发规则双副本**:core.md 新增「dap — DAP 断点调试」小节(前置开启步骤/会话流/断点语义/安全/限制)+ check-rules-content-sync 端口白名单扩 DAP 6006(rule-templates.ts + .claude/rules,触发 bump 硬门禁——本批定版 0.32.20)。
- **测试**:test/dap.test.ts 15 用例(mock DAP server node:net 假 server 真实帧协议:工具定义+风险登记 18/initialize 握手+capabilities/状态机前置校验/断点簿记全量重发/256 上限/敏感清洗/loopback 门禁/超时/端点变更守卫/disconnect 清会话/res:// 转绝对路径/set_settings 白名单/output 收集+清洗/timeout 30s cap/连不上报错+开启指引)。
- **独立审查与清偿(N-1..N-5 + 全量测试 3 处注册面,docs/reviews/2026-09-12-p9-batch.md)**:code-reviewer 判定 SHIPPED WITH NITS(0 Blocking)——**N-1(置信 90,建议升格)include_raw 在 17/18 action 无效**(schema 承诺附带原始 DAP request/messages,实际仅 output 实现;失败路径 _args 收而不用——调试工具自身排障路径失效;SSOT 审计器盲区实证:键被引用一次即通过对账,不校验行为承诺全 action 生效);清偿:成功+失败路径补 include_raw+回归 DAP-o。N-2:set_settings 同批次 {host:远程, allow_remote_hosts:true} 顺序回归(TS 逐键循环因旧值先拒 host;还原 gd 预处理顺序——循环前先应用 allow_remote_hosts)。N-3:push 模型 pump 检出的 buffer/frame 超限错误静默降级为 dap_timeout——加 pendingError 通道,_readMessages 优先报出+回归 DAP-q(mock 巨型 Content-Length header)。N-4:同 session 并发首连 socket 覆盖泄漏——_connectInflight Promise 复用(参照 bridge-client 串行化)+回归 DAP-r。N-5:budget totalSum warn 95→105KB 校准(P8+P9 正当增量 ~103.9KB 越旧线,注释记录;同步 p4-batch/check-token-budget.test 两处阈值锁)。全量测试另抓 3 处:risk-coverage GUARDED_KEYS 加 dap(defects 基线 64→66/p8-unit 计数文案放宽)。清偿后 dap 单测 19/19+门禁全绿。
- **版本表历史行误伤修复(本批自曝+P8 遗留)**:P8 批批量计数替换曾把 README 版本表历史行 248→252,本批脚本又 252→270/45→46——已按各批写入时真相恢复 v0.32.13-0.32.19 行(45 工具/248-252);教训沉淀:批量计数替换绝不碰版本表历史行,新工具计数只改顶层当前描述行。

## [0.32.19] - 2026-09-12

### Added — P8 批:mcp_commands 热加载状态机(LuoxuanLove 移植)+ 参数 SSOT 双防线(regiellis 移植)(42 仓尽调组1 #12/组3 #2,docs/reviews/2026-09-11-p8-batch.md)

- **P8-1 自定义命令热加载状态机**(LuoxuanLove user executor.gd 497 行移植,src/scripts/mcp_bridge.gd):游戏运行中改/增/删 `res://mcp_commands/*.gd` 自动重载,无需重启。slot 模型 `{instance,commands,version,state,active_calls,pending_reload,removed_pending,last_mtime,last_error}`;mtime 对比 → 300ms debounce tick(`_process` 限频,无目录秒回);**quiesce 语义**——命令调用中(active_calls>0)绝不换实例,重载/卸载推迟到调用归零(waiting_quiesce);**失败回滚**——契约违反(非 Node/缺 get_commands/非 Dictionary)时 slot 进 reload_failed + last_error,旧实例与旧命令原样继续服务;删除文件调用中 removed_pending 等归零再卸载;重名冲突路径字典序靠前者赢(后者 reload_failed 清空;索引按 sort 顺序全量重建与注册时间无关——审查 N-3 措辞修正);内建诊断 `custom.list` 返回 slot 状态快照;env `GODOT_MCP_BRIDGE_CUSTOM_HOT_RELOAD=0` 关闭热重载(退化启动加载一次)。
- **P8-1 关键设计:GDScript.new() 独立加载,不走 ResourceLoader**。e2e HOT-c 二轮实测抓出的引擎行为:同路径 `ResourceLoader.load` 即使 `CACHE_MODE_IGNORE` 也会**就地替换 ResourceCache 共享 GDScript 资源**——旧实例的方法表随之消失,回滚保留的旧 Callable `is_valid()=false`(诊断打印定位:old_inst_valid=true 但 callable_valid=false,即"实例活着但方法没了")。改用 FileAccess 读源码 + `GDScript.new()` 独立对象加载:坏文件加载失败即丢弃,旧脚本资源从未被触碰,回滚退化为"什么都不做",天然有效且状态机更简。
- **P8-1 已知引擎限制(诚实边界)**:运行中写入**语法坏** .gd 触发 Godot 4.6 Script Debugger REPL(debug> 提示符停等 stdin,主循环挂死,bridge 不可防;GDScript.reload() 预检同样触发,已试并放弃)——语法错误 IDE 侧先消灭;bridge 防线覆盖"合法语法但违反契约"的坏文件(e2e HOT-c 用 extends RefCounted 验证)。规则文档双副本同步声明。
- **P8-2 unknown-param 拒绝 + did-you-mean**(regiellis 移植,src/core/args-validator.ts):所有工具顶层未声明参数一律拒绝(早期 additionalProperties 静默容忍语义反转——schema 删键曾等于"运行时仍默默读",现在是"立刻报错",防 schema 与行为漂移);拼写接近返回 did-you-mean 建议(Levenshtein 相似度 > 0.4,对齐 GD String.similarity 语义;如 alpah → 想传 alpha?)。仅查顶层(schema.properties 非空才查,无 properties 的自由 dict 不查;嵌套层不查)。
- **P8-3 SSOT 审计器**(scripts/check-ssot-params.mjs,CI 阻断 + package.json `check:ssot-params`):文件自证归属(扫 TOOL_META 顶层键 + name 字面量,不信 import 推断——第一版正则不匹配 namespace import 曾全体跳过零漂移假绿)+ 文件级并集对账(handler args.get()/属性访问的键 ⊆ 声明键 ∪ 白名单)+ matrix 自洽(requiredParams/optionalParams ⊆ properties)。白名单 scripts/ssot-allowlist.json 记录有意例外(runtime_assert.evidence_path 有意不暴露防任意路径写;ui.name 是 prop_name 历史兼容别名太泛不宜进 schema)。
- **P8-3 SLIM_CONFIG ui 条目移除**(P8-2 语义反转的必要补全):原 P2-11 曾有意删 ui schema 15 键(theme 系/tree/ops/geometry)约定"handler 仍从 args 读(additionalProperties)"——unknown 拒后该约定失效,不恢复 schema 则 theme/draw/prototype 参数上线即拒。schema 恢复 39 键,"schema 是参数 SSOT"防线成立前提是 schema 不撒谎。
- **测试**:test/p8-unit.test.ts 10 用例(状态机源码契约 GD-a..e:函数群/mtime+debounce/quiesce 记账/回滚+独立加载/重名+custom.list+env;TS-a/b:SLIM_CONFIG 移除+运行时 39 键;AUD-a/b/c:审计器真跑 exit 0+白名单结构+teeth——临时移除白名单项注入真漂移应 exit 1)+ test/p8-e2e.test.ts 4 用例(真起游戏:custom.list 诊断/运行中新增热加载/运行中坏契约回滚保旧实例/删除卸载)+ args-validator 4 新用例(unknown 拒+did-you-mean/低相似度无提示/无 properties 不查/数值)。
- **分发规则双副本同步**:bridge.md 新增「自定义命令热加载」段(状态机/quiesce/回滚/独立加载设计/引擎限制)+ core.md 新增「未知参数被拒 + did-you-mean」陷阱条(rule-templates.ts + .claude/rules,触发 bump 硬门禁——本批定版 0.32.19)。
- **独立审查与清偿(B-1/N-1/N-2/N-3 + 实现期漏改 6 测试,docs/reviews/2026-09-11-p8-batch.md)**:code-reviewer 判定 BLOCKING——**B-1(置信 85)unknown-param 拒绝破坏 godot_path per-call 覆盖**:ToolDispatcher 对所有工具读 args.godot_path(消费在 validateArgs 之前),schema 声明它的仅 10 个工具,约 19 个 headless 工具(particles/tilemap/signal/physics 等)传 godot_path 被硬拒;清偿:DISPATCHER_COMMON_KEYS 豁免集合(与审计器特判同源)+ 全链路回归用例 + core.md/模板补说明。N-1:p3-e2e/p8-e2e 补进 CI L2 白名单(L2 是白名单制,新 e2e 文件默认不进 CI,连续两批漏加)。N-2:ENV=0 冻结语义修复——discovery 分支仅启动扫描建新 slot + 删除分支不卸载(原实现新文件照样热加载、删除照样卸载,与"启动加载一次"文档不符)。N-3:重名冲突措辞修正——"先注册者赢"实为"路径字典序靠前者赢"(索引按 sort 顺序全量重建,五处同步)。另:全量测试抓出实现期漏改——删 SLIM_CONFIG ui 条目时漏改 module-loader-slim ×4 + ui-import-prototype ×2(旧断言反转 P8 语义),教训:语义反转类改动的破坏面探测须全量测试而非抽查。清偿后相关测试 179/179 + 门禁全绿。

## [0.32.18] - 2026-09-11

### Added — P7 批:语义观察层(gua 移植)——观察 profile + 可见性级联 + 字段投影 + UI role(42 仓尽调组3 #3/#4/#10,docs/reviews/2026-09-11-p7-batch.md)

- **P7-1 观察 profile + 可见性级联**(gua gua.cpp project_world_objects 移植):六读通道(find_nodes/get_node_properties/get_node_layout/monitor_start/watch_start/find_ui_elements)新增 `observation_profile` 参数("debug"|"player",默认 debug 直通现状)。player 档下:节点或任一祖先 meta `agent_exposure="private"` 或 `visible_to_player=false` → 整棵子树不可观察(get_node_properties/layout/monitor/watch 对其报 `Node not found`——存在性不泄露,报 404 而非 403)。两维度正交(private=对象级整藏 / visible_to_player=玩家不可见),与渲染 visible 无关(纯声明语义,对齐 gua visible_to_player 是 WorldObject 字段而非渲染状态)。**profile 门禁**:env `GODOT_MCP_BRIDGE_ALLOWED_PROFILES`(逗号分隔,默认仅 debug,_ready 读一次)——agent 不能自授权 player(模式切换不经 agent 通道,对齐 gua "profile 由 host 持有");未授权 -21,非法值 -20。
- **P7-2 字段级暴露策略五模式**(gua AgentFieldRule 移植,GD 单文件化 ~420 行):节点 meta `agent_field_rules`(Array,每条 `{path, mode, replacement?, quantum?}`,path 是输出 dict 键,支持 position.x/y/z 分量级;单节点上限 32 条,重复 path 后者覆盖)——`omit` 删键 / `redact` 数值归 0·bool 归 false·字符串换 "[redacted]" / `replace` 换声明替值 / `quantize` 数值按 quantum snapped(整键作用于 dict 值如 position 时**逐分量应用**)。**坏规则 fail-closed 降级为 redact**(mode 未知/replace 缺 replacement/quantum<=0——与 gua 注册时整 policy 拒不同,enhanced 无注册时机,读时逐条降级;写错规则不会被惩罚成裸暴露)。规则每次查询实时读取——游戏运行中改 meta 即时生效(战争迷雾类动态语义,gua "游戏逻辑更新迷雾内敌人 metadata,查询时引擎侧自动过滤")。
- **P7-3 monitor/watch 中途隐藏**:采样/事件在节点不可观察期间静默跳过(时间线缺格,不泄露),恢复可见自动续记;watch 事件 args 不做字段投影(信号参数是位置参数无字段名,设计偏离在代码注释与规则文档双声明——需要隐藏的信号把信号源藏进不可见子树)。
- **P7-4 near × 投影联动(P5 钩子清偿)**:P5 实现 near 时注释"position 被 OMIT 的对象不可测距防御依赖其投影层,enhanced 无投影层故不适用"——本批投影层落地后补上:player 档下 position 有任何字段规则的锚点被拒(-11,防距离差分反推隐藏/粗化坐标;gua 原文只禁 OMIT,enhanced 收紧为任何规则——quantize 距离同样泄精度)、候选节点被静默排除。
- **P7-5 UI role/label 语义树**(gua auto_adapter _control_role/_control_label 移植裁剪):find_ui_elements 输出新增 `role`(Button→button/CheckBox·CheckButton→checkbox/OptionButton→combobox/Slider·SpinBox→slider/LineEdit·TextEdit→textbox/Label→text/ProgressBar→progressbar/ItemList→list/TabContainer→tablist/ScrollContainer→scrollarea/其余→panel;子类先判防被基类吞)+ `label`(text 类控件取 text,OptionButton 取节点名——其 text 是选中项文本,与 value 语义混淆;容器类取节点名)。**全档位输出**(语义信息非隐私,Playwright a11y tree 的 Godot 手工版)。
- **设计偏离清单(相对 gua,代码注释+规则文档双声明)**:①投影层位置 C++ registry → GD bridge 单文件(分发模型约束);②坏规则处理 注册时整 policy 拒 → 读时逐条 fail-closed 降级;③path 体系 gua 世界模型 → enhanced 输出 dict 键;④QUANTIZE 精确有理数取模 → snapped()(尽调许可简化);⑤watch args 不投影(无字段名映射);⑥agent_allowed_actions 位掩码不移植(动作授权走既有三通道白名单,观察投影只管 read 通道);⑦editor 层(read_scene 等 headless 文件操作)不经此层——"防看穿"只覆盖 bridge 运行时通道。
- **实现过程探针/e2e 抓出两个真 bug(全修)**:①GDScript 4 的 `==` 不做 String↔bool 隐式转换,宽容解析 `v == false or str(v)...` 在 meta 值为字符串时是运行时 Invalid operands 错误(行为探针 PB-e 抓出,修为类型分支);②整键规则作用于 dict 值(position 是 {x,y})时 quantize/redact 把整个 dict 换 "[redacted]" 形状破坏(e2e OBS-b 抓出,修为逐分量应用)。
- **独立审查与清偿(B-1/I-1/N-1/N-4,docs/reviews/2026-09-11-p7-batch.md)**:code-reviewer 判定 BLOCKING——**B-1(置信 90)player 档"防看穿"承诺被四个未接线读出口击穿**:get_tree 整树序列化不过投影(直接违背"private 不进树")、wait_for_node 的 exists 与 wait_for_property 的 current 泄真值与存在性、playtest report 搭车直读真值、call_method 的 ALLOWED_METHODS 本质是只读方法集(get/get_children 可枚举 private 子树)——按入口名归"动作通道"是分类错误。清偿:四出口全接线(player 档下 get_tree 整枝剪除+info 投影/wait exists=false 且 match 基于投影值/report 与 step_until conditions 同语义投影/call_method 不可观察报 not found + get 返回值投影(含 await_completion 协程路径对称) + 结构枚举方法整组拒 -22)+ playtest.snapshot/restore 在 player 档拒 -23(保真语义冲突:投影快照 restore 会把投影值写回游戏)。**审查暴露的更深缺陷一并修**:请求级 profile 参数下 agent 可自降级 debug 绕过投影(env=debug,player 时 agent 全程传 debug 即白开)——env 升级三态语义(单值 `player`=host 强制档,全部观察请求被静默提升为 player,对齐 gua "profile 由 host 持有";多值=请求级可选;默认仅 debug),**I-1 同时消解**(单值 env 不再"关掉 debug",debug 请求照常服务只是按 player 投影)。N-1 replacement 补 _is_safe_value 检查(Object 型替值降级 redact);N-4 take_screenshot 补边界声明(玩家视角的诚实呈现)。清偿过程自修一处:**Edit 缩进事故**——conditions 段替换少一层缩进致 cond_error 块落出 for 循环体(su_entry 越界 Parse Error + 探针全体超时挂起,validate_scripts 曾 0 错因未跑完整编译;check:gdscript 与探针抓出)。
- **分发规则双副本同步**:bridge.md 新增「语义观察层」段(meta 约定/五模式/级联/门禁三态/边界诚实声明)+ find_nodes/find_ui_elements 表行更新(rule-templates.ts + .claude/rules,触发 bump 硬门禁——本批与 Unreleased 的 P6 一并定版 0.32.18)。
- **测试**:test/p7-unit.test.ts 20 用例(源码契约 12:投影核心/六接线点/B-1 四出口接线/强制档/near 联动/role 表顺序/门禁码;行为探针 8:真跑 Godot 直调内部函数——归一化矩阵/fail-closed 降级/三分支 redact/dict 投影/级联矩阵/门禁/强制档提升/role 表)+ test/p7-e2e.test.ts 13 用例(真起游戏:debug 直通对照/player 全投影/级联/存在性不泄露/near 联动/role 全档/monitor 采样投影+中途隐藏+恢复/watch 中途隐藏+恢复/门禁边界/get_tree 剪枝+投影/wait exists=false+match 投影值/call_method get 投影+枚举 -22+snapshot -23)+ p3-e2e 回归适配(fixture 新增 P7 节点改 NEAR 期望集,max_distance 500→400 避 SecretEnemy 距 500 浮点边界)。

### Security — P6 批:GDScript tokenizer 结构化扫描(Erodenn 移植)+ 非字面量 load 拦截(docs/reviews/2026-09-11-p6-batch.md)

- **P6-1 tokenizer 整文件移植**(src/core/gdscript-scanner.ts,432 行,来源 Erodenn-godot-mcp-runtime):手写状态机——剥注释/字符串内容、成员链合并(OS.execute → chain 数组,空白/换行容忍)、$节点路径/三引号/^StringName 归一化、行号列号;附带 classifyFirstArgument(括号深度感知的首参三分类 literal/none/nonliteral——"res://" + evil 不被前导字面量骗过)。
- **P6-2 scanGdscriptSandbox 新增 Phase 3:非字面量 load/preload/ResourceLoader.load 拦截**。正则(Phase 1)只拦字面量非 res:// 路径;变量/表达式形式(load(p)/load("res://" + evil))正则不可见(纯变量零特征)——tokenizer 深度分析补此漏网。取舍对齐 Erodenn Tier 1(动态资源路径=任意加载面,静态不可判指向);override 走既有 double opt-in。
- **架构判断(不移植三级 tier 的决策记录)**:enhanced 的安全架构是"工具级确认 + 内容级硬拦"——execute_gdscript actionRisk='process' 意味每次调用已 100% 经确认令牌 out-of-band gate(AI 不能自确认);Erodenn 的 Tier 2 elicit_required 是为"默认无确认"的 run_script 设计的分级确认,在 enhanced 是重复建设;且把文件写/网络类从硬拦降为"问了再跑"是安全回退(用户确认可能被注入内容欺骗,确认后的硬拦恰是纵深)。审计 sidecar 同理由不引入(决策已在确认令牌+审计日志双层中体现)。
- **runtime 工具族通道(executeGdscriptRuntime)**:Phase 3 上线首跑暴露结构性误伤——15 个 runtime 工具(animation/signal/physics/profiler/scene 等)的生成 code **内联模板函数**(主场景加载 load(_sp),路径来自 ProjectSettings,服务端固定行为)与 AI 代码同通道被拦(e2e 16 用例红)。新增 executeGdscriptRuntime 通道(opaque symbol,防 AI 经 execute_gdscript 伪造):**只跳 Phase 3,保留 Phase 1/2 全部防线**(与全豁免的 executeGdscriptTrusted 区分;AI 若经插值逃逸注入任意代码,OS.execute/ClassDB/网络类正则仍拦)。script.ts(execute_gdscript 工具本体,AI 自由代码唯一入口)刻意保持普通通道——Phase 3 主战场,测试锁定。
- **独立审查与清偿**:code-reviewer 判定 BLOCKING(1B+4N)同批清偿——B-1 workflow dev_loop 的 acceptance 断言经 wrapAssertionCode 间接消费同一模板头(load(_sp))走普通通道被 Phase 3 误拦(单测 mock executor 结构性假绿 + e2e 未覆盖 acceptance 路径,静默回归);修为 executeGdscriptRuntime(delivery 同款,AI 原文有 assertions.ts 前置全相位扫描兜底)+ e2e 补真链路回归锚。N-3/N-4 注释修正(适配点表述/scan-before-wrap 时序契约)。审查教训:共享 GD 模板常量内联 nonliteral load 后全部消费方被通道二分,须 grep 模板的全部**间接**消费方(wrap 函数调用点)而非只看 import 清单;修"误拦类"问题按威胁模型全量枚举消费方,而非按测试红灯清单打勾。
- **误报边界核实**:scanGdscriptSandbox 的输入源全部是 AI 提供代码(execute code/write content/override/assertion);内部脚本(godot_operations.gd 等大量合法 load(变量))直接 spawn 不经扫描——测试锁定该事实防未来误纳入。既有扫描消费方 5 文件 191 测试零回归。
- **测试**:test/p6-batch.test.ts 13 用例(tokenizer 五维行为/classify 三分类矩阵/非字面量 load 矩阵/注释字符串不误报/内部脚本隔离事实锚)。
- 本批未改工具清单/规则模板——按"默认不发版"定规不 bump 版本(AGENTS.md 2026-08-19),随下一触发批次定版(即本 0.32.18)。

## [0.32.17] - 2026-09-11

### Added — P5 发现批:discover 按需发现评分 + near 空间查询(上游报告 #9 / 42 仓尽调 P3 行动项,docs/reviews/2026-09-11-p5-batch.md)

- **P5-1 discover 按需发现评分**(上游 #9,token 经济学最后一块):manage_tools 新增 discover action(query 关键词,top 默认 8/上限 20)。默认 basic profile 只 ships 25 工具,未激活组(engine/blender/android/asset/debug 等)里的能力对 agent 不可见——discover 在**全量 45 工具**上按五维加权评分:工具名×5 > action 名×4 > 组名×3 > schema 属性描述×2 > 顶层描述×1(每词累计,大小写不敏感)。属性描述维度承重:P4 瘦身后 action 级能力词(如 game 的 take_screenshot)只在 method/params 属性描述里,顶层用概览词。返回匹配+所属组+激活态+激活指引(未激活组给 `manage_tools activate ["<group>"]` hint)——"能力可见性"不再依赖全量 ships(satellite discover_tools 模式的 enhanced 适配)。中文关键词可用(描述命中)。
- **P5-2 find_nodes 近邻查询**(gua near 移植简化):params 新增 near_node(锚点节点路径,须 Node2D/Node3D)+ max_distance(默认 1000,≥0)。只收与锚点同维度的节点(2D↔2D/3D↔3D,异维度不收),距离在 GD 侧计算(节点位置是引擎真相源),结果按距离升序(tie 按节点名,gua 同款确定性排序),每项含 distance 字段;锚点自身排除("找附近其他"语义)。gua 的"position 被 OMIT 不可测距"防御依赖其投影层,enhanced 无投影层故不适用(诚实边界)。错误码 -8/-9/-10(锚点不存在/锚点非 2D3D/max_distance 负)。
- **配套**:game params 描述补 find_nodes 形状(含 near);rules 双副本 find_nodes 行补 near 说明;P4 瘦身措辞微调(指针统一"见规则文档",schema 6023B——near 新能力的合理增长,per-tool warn 接受为提醒)。
- **独立审查与清偿**:code-reviewer 判定 BLOCKING(1B+1I+4N)全部同批清偿——B-1 near 树序截断先于距离排序(命中超 limit 时近距离节点静默丢失,小 fixture 结构性测不出;修为 near 模式大上限收集(≤500)+排序后截回 limit,e2e 补 limit=1 排序后截断行为锚);I-1 锚点非 2D3D(-9)/max_distance 负(-10)补 e2e 行为断言;N 系(用例重编号/always-allowed 组回填/审查文档落盘)。教训:排序型查询必须"先收集后截断",凡"遍历→排序"类工具必须有命中数>limit 的用例。
- **测试**:test/p5-batch.test.ts 7 用例(discover 评分排序/中文/多词/top 截断/basic 收窄 hint/空 query 拒绝 + near 契约)+ p3-e2e 追加 NEAR-e2e(Anchor/NearA/NearB/FarAway fixture,过滤+升序+锚点排除+负向,真引擎)。


## [0.32.16] - 2026-09-11

### Changed — P4 效率批:game 描述瘦身 + 失焦降速对抗 + inflight 孤儿记录(42 仓尽调 token 经济学/可靠性项,docs/reviews/2026-09-11-p4-batch.md)

- **P4-1 game 描述瘦身(token 维度实活,尽调 §二判断 3"描述膨胀单月翻倍")**:schema 占全量 82.5%,膨胀分两类——解释性长文本(可砍)与结构形状信息(不可砍)。game 三巨点压缩:顶层 description(1563→428B)/method 枚举(1594→~530B,逐方法解释删/枚举名保)/params 参数表(2089→~820B,紧凑形状保/长解释删);schema 8198→5800B,game 总 9761→6228B(-3.5KB)。被删细节(find_nodes root 限定/button 取值/button_mask)承接进 .claude/rules/godot-mcp-bridge.md 双副本(不进 tools/list 计费的完整知识载体)。**边界结论(尽调沉淀)**:scene.operations(2454B)/workflow.acceptance 等(2978B)是嵌套 JSON Schema 形状信息,每条子描述都是构造调用的必需输入,明确不砍——只砍解释性文本,不砍结构形状。
- **SLIM_CONFIG 口径勘误(审查 B-1)**:初版"零生效"标注把瘦身后产物值(~4.8KB)误当触发判断输入——阈值判断在变换前(原始 barrel schema ≥8000B 触发),slim 对 ui 实际生效(descHint 追加+theme 系属性移除已在产物中)。注释勘误为真实状态;game 无配置走人工压缩路线;机制保留作应急通道。
- **P4-2 失焦降速对抗(beckett 轻量版)**:编辑器失焦时 Godot 主循环 sleep 提到 unfocused 值(默认 ~10fps)——而失焦恰是 MCP 会话常态(人在聊天窗口)。editor 插件 websocket_server.gd:有 MCP 流量(新连接/入站消息)时 clamp 进程级 OS.low_processor_usage_mode_sleep_usec 至 60fps,空闲 10s 恢复原值,_exit_tree 兜底恢复。诚实边界:效果依赖 low_processor_usage_mode 开启(编辑器默认开);刻意不碰机器级 EditorSettings unfocused_*(NPGameDev 全量版才走,需备份+自愈全套)。
- **P4-3 inflight 孤儿记录(BuildersGate 取消经济学)**:工具调用开始/结束在 ~/.godot-mcp/inflight-<pid>.json 登记(≤16 条);进程被客户端 idle 杀后,**下一个 server 启动时**对残留文件 stderr 报丧("上个进程 pid X 死亡时仍在执行: tool A(开始于 Ns 前)")——把"付费任务扣费成功、文件落盘、agent 什么都没看到"的静默损失变成可诊断事件。报丧走 stderr(stdout 是 MCP transport);报过即清防重复;>24h 陈年残留静默清理;正常退出(GodotServer.close)清自己文件;GODOT_MCP_INFLIGHT_LOG=0 可关。
- **守卫收紧**:check-token-budget totalSum warn 90KB→95KB(瘦身后全量 ~94KB 转绿,回弹 >1KB 即警;error 120KB 硬线不动);engine/ui 两条 per-tool desc warn 保留(有意义的瘦身提醒)。
- **分发规则双副本同步**:find_nodes root 限定/button 取值/button_mask 承接条目进 rule-templates.ts + .claude/rules(触发 bump 硬门禁)。
- **独立审查与清偿**:code-reviewer 初判 BLOCKING(1B+3I+3N)全部同批清偿——B-1 SLIM_CONFIG"零生效"标注被证伪(把瘦身后产物值 4.8KB 误当触发判断输入;阈值判断在变换前,slim 对 ui 实际生效——registry 侧 descHint 存在为证),注释/测试/CHANGELOG/README 四处勘误;I-1 inflight 报丧前 process.kill(pid,0) 探活(防多 server 并存误报丧+误删活进程文件);I-2 docs/tools/*.md 再生成(此前停在 v0.32.8,help 输出静默漂移 8 版本);I-3 boost 期间回焦捕获 NOTIFICATION_APPLICATION_FOCUS_IN 放弃恢复(防"有焦编辑器 ~10fps")。另:全量中 ui-layout-integration 单跑 7/7 过(并行资源竞争 flaky,非本批)。附带修复 6+ 个描述契约测试对齐(仓库用测试固化工具描述=产品契约,瘦身前须 grep 全 test/ 搜锁定)。
- **测试**:新增 test/p4-batch.test.ts 10 用例——瘦身回归锚(schema<6500B 防回弹+指针/承接断言/守卫字面量)、失焦降速源码契约(clamp/恢复/退出三件+不碰 EditorSettings 负向)、inflight 真文件系统往返(登记/移除/孤儿报丧/陈年清理/满弃新/开关)。GD 行为由 check:gdscript 项目级完整编译兜底(errors=0)。


## [0.32.15] - 2026-09-11

### Added — P3 能力扩展批:弱网注入 + 真点击验证 + 项目本地命令 + profile 价格标签(42 仓深挖尽调 §7 P3 行动项,docs/reviews/2026-09-11-p3-batch.md)

- **P3-1 network_conditioner 弱网注入**:masteryee network_conditioner.gd 移植为 bridge inner class(_NetworkConditioner extends MultiplayerPeerExtension,Godot 4.1+ 内置可扩展类,无需编译 GDExtension)——装饰器包装真实 MultiplayerPeer,只改出向一条路径 _put_packet_script(静默丢包 randf<loss_pct / 延迟+jitter 进 pending 队列 16ms Timer flush),其余 ~20 虚方法直通。game 工具新增 network_conditioner action(op=set/clear/status)。边界诚实:无 peer(OfflineMultiplayerPeer)诚实报错不装空壳;clear 仅在 conditioner 仍是当前 peer 时恢复(游戏自行换过不覆盖)且幂等;只作用出向(host 侧装=影响 host→所有 client);无带宽限制;依赖 SceneMultiplayer 高阶 API。多人联机测试的独特能力(尽调组 2 唯一 P3 直抄项)。
- **P3-2 click_button real_event 真点击+信号计数验证**:默认路径保持 emit_signal("pressed")(不切换 button_pressed 状态——CheckBox/RadioButton"点击成功但没勾上"的根因,已在规则文档明示);传 real_event=true 时 press/release 两个 InputEventMouseButton 注入 viewport,走完整引擎输入管道(切换 button_pressed/button_group 互斥/focus),等 4 帧后响应带 signal_counts(pressed/toggled/button_down/button_up 计数,LuoxuanLove ClickSignalRecorder 移植)+verified(引擎真实发射信号的客观证据,而非只看自己 emit 的返回值)。延迟响应走 __CLICK_VERIFY__ 哨兵协程(同 call_method await_completion 模式)。
- **P3-3 custom_command 项目本地命令目录**:regiellis mcp_commands 模式移植——游戏开发者丢 .gd 进 res://mcp_commands/(get_commands() -> {"custom.xxx": Callable}),bridge _ready 宽容注册(load 失败/不可实例化/非 Node/无 get_commands/非 Dictionary 一律 push_warning 跳过,绝不破坏启动)。enhanced 约束:命令名强制 custom. 前缀(match 分发不可枚举内建名,前缀隔离天然零内建冲突;内建 match 优先=内建永远赢);信任边界与 GDA_CALLABLE 同哲学(声明面=游戏源码方责任,default deny)。game 工具新增 custom_command action(TS 侧前缀拦截 + validateBridgePath 对 custom.* 参数豁免——path 语义由游戏方定义);未声明命令 bridge 返 -32601。"扩展 API"的最佳轻量单点(无需 fork server)。
- **P3-4 manage_tools list_groups 价格标签**:beckett doctor 模式——响应新增 profiles 数组(每 profile 实测 tools/bytes/approxTokens),Buffer.byteLength 口径(非 string.length——中文描述场景 code unit 计数少报 2/3,beckett 实测 ~100 非 ASCII 少报 ~200B 同款坑)。切 profile 前先看价格(对照 BuildersGate 105k 基线,token 经济学落地)。
- **⚠️ 引擎坑实测(新发现,进 engine-quirks 双副本)**:ENetMultiplayerPeer.get_local_port() 在 Windows Godot 4.6.3 **阻塞挂死主循环**(探针二分定位:create_server(0) OK/set_multiplayer_peer 不挂,唯独 get_local_port() 挂;--script 与完整游戏均复现)——多人 e2e fixture 规避该调用。
- **分发规则双副本同步**:bridge 段(UI 表/新 action 段/坑段/P3 行为说明)+ engine-quirks 段(多人联机与弱网测试)进 rule-templates.ts + .claude/rules(触发 bump 硬门禁)。
- **独立审查与清偿**:code-reviewer 判定 SHIPPED WITH NITS(1I+4N,docs/reviews/2026-09-11-p3-batch.md)全部同批清偿——I-1 审查文档落盘;N-1/2/3 测试小修(基线断言/注释诚实化/断言去冗余);N-4(custom 无 BLOCKLIST)为设计权衡留档。全量测试另暴露 3 处本批引入回归并自修:validateBridgePath 的 take_screenshot 整体豁免误删 node_path 有意防御(既有 I-1 用例锁定,恢复只豁免 path 键,custom.* 才整体豁免);game-bridge.test.js action enum 期望清单补 2 新 action;manage-tools.test.ts vi.mock 补透传 PROFILES/getAllToolDefinitions。
- **测试**:新增 3 文件 27 用例——p3-unit(14:价格标签口径/Buffer 守卫/前缀拦截/validateBridgePath 豁免/源码契约 cmp-9 模式)、p3-network-behavior(5:真引擎探针,inner class 实例化+丢包/延迟/直通三分支+条件往返)、p3-e2e(8:真引擎端到端,emit vs real_event 双路径断言/ENet 生命周期/自定义命令正负用例)。fixture 新增 test/fixtures/p3-e2e(UI 按钮+ENet peer 建立/拆除+mcp_commands 示例,main.gd 用 GDA_CALLABLE 声明面,顺带验证与 P1 能力联动)。


## [0.32.14] - 2026-09-11

### Added — P2 批:函数级 profiling + report 搭车 + freeze 竞争上报 + 三个加固项(42 仓深挖尽调 §7 P2,docs/reviews/2026-09-11-p2-batch.md)

- **P2-1 函数级 profiling(debug 闭环硬缺口)**:整文件移植 Erodenn 的引擎原生 debugger profiler 流接收器(src/core/function-profiler.ts 884 行 + src/core/godot-variant.ts 172 行,经真引擎验证刻意不重写)——TS 侧解码 Variant 流([uint32 长度] 帧),产出**函数级 self/total 热点 + 调用数 + 峰值帧 + 最慢帧 top30 + 帧计时五项 avg/max**,等价编辑器 Profiler 面板。接线:run_project 新增 profiling 参数(spawn 前绑 127.0.0.1:0 随机端口传 --remote-debug,进程 close 自动清理;attach 会话无此通道为协议限制);profiler 工具新增 capture_functions action(一次调用采样窗口+排名,seconds/top/sort/capture_limit)。真引擎 e2e 实测通过(Godot 4.6.3,2 秒窗口端到端)。帧级分析(原 get_data)与函数级互补。
- **P2-2 report 结构化搭车**:playtest.step/step_until 可带 report=[{path,property}](≤16 条),响应自带终态读数——一次往返拿到"推进了什么",省掉紧随的观察调用(来源 satellite)。刻意结构化(不引入 Expression,对齐 step_until conditions 的 RCE 规避边界——Erodenn 规则表把 Expression 列 Tier 1 hard_block);属性过 _is_blocked_property;逐条失败带 error 不炸整调用;求值在推进完成后(读数反映最后一处理帧)。
- **P2-3 freeze 竞争上报**:游戏代码在 freeze 下 unpause(暂停菜单/自动取消暂停的过场)时 bridge re-assert 并计数;unfreeze 响应新增 frozen_for_ms/contested_reasserts(>0 = 游戏对抗过 freeze;每次 re-assert 可漏一帧,诚实报数而非假装密不透风;来源 satellite freeze_contested 变体)。
- **P2-4 bridge 资产清理加固**:uninstall 删 mcp_bridge.gd 时同步删 .uid 伴随文件(Godot 4.4+ 生成,漏删留孤儿);executeGdscript spawn 前置 orphan autoload 自愈——project.godot 残留 McpBridge 条目而脚本已删时(手删/卸载残留)每次 headless 操作都会因 autoload 加载失败而崩,现自动移除悬空条目并 warn(来源 Erodenn repairOrphaned;幂等)。
- **P2-5 CLI 退出码单一注册表**:src/core/exit-codes.ts(0 OK/1 OPERATION_FAILED/2 USAGE,shell 惯例值,类别粒度对齐 aigengame exit_codes.py);核心入口 14 处换常量;CI 静态扫描断言 src/cli 的 process.exit 字面值 ∈ 注册表(新码出表即红)。
- **P2-6 drive-relative 路径形态显式拒(实测抓到的洞)**:resolveWithinRoot 对 "C:foo" 形态此前静默回落项目根(path.resolve 丢弃 base 解析到盘符 cwd + safeRealPath 回落的组合歧义, BuildersGate padserver 实测形态的 enhanced 变体)——现显式拒绝,错误路径形态早暴露;补 UNC/绝对/.. 段/合法含点文件名回归锚用例。
- **分发规则双副本同步**:P2 control 层增强条目(report 搭车/freeze 竞争/函数级 profiling)进 rule-templates.ts + .claude/rules(触发 bump 硬门禁)。
- **独立审查与清偿**:code-reviewer 判定 BLOCKING(1B+2I+6N,docs/reviews/2026-09-11-p2-batch.md)全部同批清偿——B-1 step_until report 校验上移到开窗前(校验先于副作用,防 freeze 意外解除);I-1 freeze 重置仅新会话(重复 freeze 保留竞争历史,删死 clamp);I-2 repairOrphaned 键按写入方常量(MCPBridge=/autoload/MCPBridge=)+ 值校验防误删。清偿中额外自修两处:drive-relative 首版正则误伤项目内绝对路径(修为仅盘符后无分隔符形态,补放行锚);autoload 键大小写连环(MCPBridge 大写,实现与测试双双手误小写被审查修正暴露;纯函数断言拆独立文件隔离合载干扰)。
- **测试**:新增 4 文件 28 用例——profiler(Variant 编解码防御矩阵含真引擎 e2e)、report/freeze(契约 + 校验矩阵行为探针)、orphan 纯函数(逻辑/IO 分离重构)、exit/path/repair(注册表 + 静态扫描 + 路径逃逸矩阵 + IO 冒烟)。


## [0.32.13] - 2026-09-11

### Added — P1 安全批:输出侧防注入/自资产保护/心跳保活/声明制白名单(42 仓深挖尽调 §7 P1,docs/reviews/2026-09-11-p1-batch.md)

- **P1-1 nonce 信封输出侧防注入**:新增 `src/core/untrusted-wrap.ts`(NPGameDev untrusted.gd 的 TS 移植,26 行原版)——读回的项目内容包进带随机 nonce 的信封标签 + scrub 正则防嵌套伪造,让模型能区分"工具说的话"与"项目内容里的字"(六层防御全管"进",这是第一个管"出"的层;与"输出标记防伪造"正交)。接入 4 读通道 6 接点:read_script 两分支/read_scene 两处/get_debug_output/dev_loop 自由文本输出。软防御诚实边界:取决于客户端模型是否尊重标签语义。开关 `GODOT_MCP_UNTRUSTED_ENVELOPE=0` 可关(默认开)。
- **P1-2 插件自资产写保护(FileGuard)**:新增 `src/tools/shared/file-guard.ts`(来源 NPGameDev file_guard.gd)——write_script/edit_script/project_replace(整批原子)/scene commit/quick_scene 共 6 守卫点拒写 enhanced 自己分发到目标项目的插件资产(`addons/godot_mcp_server/**` + 任意位置的同名 `mcp_bridge.gd`(保守:非仅项目根,防路径形态变体)),防"被注入的脚本改写守卫再触发重载"的自毁攻击。尾段精确匹配防误伤同前缀兄弟目录;用户自己的 addons 照常可编辑;无 env 豁免(default-deny)。
- **P1 心跳保活(取消经济学)**:`src/core/progress.ts` 新增 `withToolHeartbeat`,dispatcher 主执行路径全量包裹——长工具每 20s 发 progress notification 心跳防客户端按 idle 上限(常见 1800s)杀掉"无响应"调用(server 侧照样跑完=钱照扣文件照写结果没处送,BuildersGate 夜班实测事故)。首个 tick 在 20s:短工具零开销零消息;无 progressToken(协议无法路由)时 no-op;message 明示 heartbeat 语义防误读为业务进度;finally 清 timer 防泄漏。
- **P1-4 GDA_CALLABLE per-node 声明白名单**:bridge `call_method` 白名单第三通道(来源 aigengame gda_harness.gd,同名约定生态互认)——游戏侧在节点脚本声明 `const GDA_CALLABLE := ["take_damage"]`,bridge 沿脚本基类链静态读 `get_script_constant_map()` 枚举(零项目代码执行,default deny)。粒度从 env 的进程级细化到节点级;信任边界=声明是声明者的断言(进游戏方 code review);EXTRA_METHODS_BLOCKLIST 统一升级为三通道硬底线(env/声明均不可越过)。分发规则双副本同步(rule-templates.ts + .claude/rules,触发 bump 硬门禁)。
- **测试**:新增 4 文件 18 用例——信封单元(5,含 scrub/nonce 随机性/开关)+ FileGuard 判定矩阵(4)+ 心跳 fake-timers(5,含异常清理)+ GDA_CALLABLE 行为探针(4,真跑 Godot 验证动态脚本声明枚举/default deny/StringName 项)。
- **独立审查与清偿**:code-reviewer 判定 BLOCKING(见 docs/reviews/2026-09-11-p1-batch.md),全部同批清偿——B-1 信封破坏 5 处既有裸 JSON.parse 断言(新增 `stripEnvelope` 消费方解包 helper 改造 script-csharp ×2 / runtime ×2 / scene-operations-mock ×3);I-1 BLOCKLIST 拒绝消息补 GDA 通道(env/声明双通道文案);I-2 stop_project 输出补信封(classifyOutput 两消费点防护对称);I-3 mcp_bridge.gd 守卫语义与三处文档对齐(任意位置同名,保守方向);N-1 正则 i 标志;N-2 scrub 放宽洗形似变体(非 hex nonce);N-4 两个 bridge e2e 的 install 前清 Windows EPERM 残留副本(防 install 幂等逻辑保留旧 bridge 测旧代码);N-6 心跳 timer unref;N-5 测试断言写实。补强测试:stripEnvelope 往返/形似变体 scrub/大小写矩阵/任意深度语义/stop_project 信封。
- **验证**:lint 零错误;build+bridge 三副本同步;check:gdscript errors=0;build-matrix v0.32.13;STRICT rules-sync 9 模板一致;全量 `npm test` 唯一失败为基线既有 stdin-close-shutdown(与本批零交集)。


## [0.32.12] - 2026-09-11

### Fixed — P0 修复批:42 仓深挖尽调三坑(2026-09-11,docs/research/2026-09-11-42仓深挖尽调.md §6 + docs/reviews/2026-09-11-p0-batch.md)

- **P0-1 callv 参数预检(修 null 误报成功坑)**:Godot `callv` 对无法转换的参数 push 引擎错误并返回 null,bridge 曾把 null 当"成功返回"误报(与 void 返回不可区分;aigengame 在 4.6.3 实测 String→int/Dictionary→Object/null→int/JSON array→Array[int] 全中)。修复:`_cmd_call_method` 在类型强转后、协程哨兵前加个数+类型双预检(`_call_args_precheck_error`,static func)——个数按 `required = declared - default_args` + vararg 判定;类型按 coerce 后可达性(严格转换表 `_BRIDGE_ARG_STRICT_CONVERSIONS`,JSON 6 源行来自 aigengame 真引擎 callv 一致性矩阵验证表 + INT 宽化行),typed Array/Dict 拒收,不可达组合显式拒绝 code -10;方法签名取不到的动态方法放行。同步 `game_write.call_method` 工具描述。
- **P0-2 .pc 日志 rotate race 防护(双 key)**:并发 Godot 实例共享 `user://logs`,桌面端 RotatedFileLogger 在 rotate 时竞争,abort 被伪装成 engine_crashed(最阴险的 flaky;aigengame conftest 实测)。修复必须**双 key**——base key 默认 false,但 `.pc` feature-tag override 桌面默认 true 且启动时获胜,只关 base 是 no-op。落地:7 个测试 fixture project.godot(test/e2e-scene + test/fixtures 6 个)+ `create_project` 模板 + `cli init` 模板;用户项目刻意不注入(边界留痕:多实例对用户项目的 race 为已知限制)。
- **P0-3 monitor 帧步长改游戏时间采样(satellite #378 同款坑)**:帧步长(interval_frames)在窗口期帧率变化时实际采样节奏漂移 2-4 倍(freeze 后 fps 读数过期尤甚)。修复:采样节奏锚定游戏时间(delta*1000 累计,含 time_scale;interval_ms = interval_frames * 1000/60,60fps 基准后兼容),`tree.paused`(游戏暂停/freeze)期间不计时不采样,长帧跨多个采样点只 resync 不 burst 补帧,monitor_stop 补采终态(带 paused 守卫);样本新增 `t_game_ms` 游戏时间戳。帧末采样(process_priority=1000)评估后**刻意不做**——bridge `_process` 还承担帧定时输入注入(send_input_sequence 的 at_frame 语义),整体移帧末会使输入生效帧偏移一位;决策注释留痕 `_ready`,统一迟一帧记为已知限制。
- **测试**:新增 4 文件 20 用例——callv 预检契约(5)+ **行为探针(8,真跑 Godot 直接调 static 预检,固化 type_name 级函数名事故防回归)** + 日志双 key 契约(2)+ monitor 游戏时间契约(5)。开发中踩坑:预检初版误用 `type_name()`(GDScript 无此全局函数,正确为 `type_string()`),契约测试与 `check:gdscript`(`--import` 不编译未被场景引用的 `src/scripts/*.gd`)双双漏报,由 error-capture 行为测试超时暴露——行为探针即为此盲区的补强。
- **分发规则双副本同步**:`src/tools/rule-templates.ts` 与 `.claude/rules/godot-mcp-bridge.md` 同步补 call_method 预检(-10)与 monitor 游戏时间调度条目(触发版本 bump 硬门禁,按 2026-08-20 N-C 裁决照常 bump;npm publish/tag 待用户指令)。
- **验证**:`npm run lint` 零错误;`npm run build`(bridge 三副本同步一致);`npm test` 6180 passed / 1 failed(唯一失败 `test/stdin-close-shutdown.test.ts` 为基线既有,git stash 对照证实);`npm run check:gdscript` errors=0;build-matrix + check:budget 0 error。独立 code-reviewer 审查:SHIPPED WITH NITS(2 Important 已于本批清偿,详见 docs/reviews/2026-09-11-p0-batch.md)。


### Fixed — MCP server outlives a client that dies without signaling it, leaking as an orphan process

- **Root cause**: `StdioServerTransport` (`@modelcontextprotocol/server`) only wires `'data'`/`'error'` listeners on `process.stdin`, never `'end'`. `index.ts` registers `SIGTERM`/`SIGINT` for a graceful shutdown, but nothing reacts to the client's write end of the pipe closing. A client that dies without signaling this child — crash, force-quit, a closed terminal window, not an unusual way for an editor/IDE integration to disappear — leaves the process running indefinitely: reparented to init once its original parent exits, stdio still open, nothing left to ever notice. Confirmed on a real machine: five such orphans accumulated from ordinary client session churn within a single afternoon, oldest still running unattended hours later.
- **Fix**: `process.stdin.on('end', () => gracefulShutdown('stdin-end'))`, added alongside the existing `SIGTERM`/`SIGINT` registration and routed into the same `gracefulShutdown` — inherits its existing QA-run cancel-and-await-settle (bounded at `min(60s, ttl)`), spawned-Godot-process kill, and state-flush behavior for free, no new shutdown path. `'end'` is a session-level signal: the stdio pipe stays open across arbitrarily long tool calls for as long as the client process is alive, so this cannot fire mid-call while a live client is still waiting on a response — only once the client is actually gone.
- **Verification**: `test/stdin-close-shutdown.test.ts` spawns the real built binary and closes its stdin exactly like a dead client would (mocking `process.stdin` would not exercise real OS pipe EOF propagation, which is the thing that was actually broken), then asserts it exits within 5s. Confirmed hanging past that bound on the pre-fix code and exiting in ~20ms after; `npm run build`, `npm run lint`, `npm run check:test-quality` all clean; full `npm test` — same 30 pre-existing failures (missing local `GODOT_PATH`, environment-specific) on both the pre-fix baseline and this change, none newly introduced or fixed.

### Fixed — 全面维度审查留档项全清偿:I-D/E/F 三 Important + 12 项 Minor(2026-09-03 审查第二批处置,docs/reviews/2026-09-03-full-dimension-review.md)

- **I-D 三处白名单拒绝收口 PathError**:`assertSourceAllowed`/`assertProjectAllowed`(overrides.ts)与 `requireProjectPath`(helpers.ts)原抛原生 Error——install_override 链 catch 直拼外传**绝对路径**(违 P2-17)且无结构化 code;screenshot capture 越权走 requireProjectPath 落笼统 `Internal error`(同工具行为分裂:output_path 有指引而 project_path 没有)。修:三处收口 PathError(PATH_NOT_ALLOWED),消息对齐 throwPathNotAllowed 模式(basename+同源 roots+指引);game-bridge install/uninstall catch 识别 PathError 透传其 code。requireProjectPath 是全仓共享 helper,全部调用方错误形态同步升级。
- **I-E roots 提示同源共享函数**:NIT-2 的复刻式对齐仍有残余漂移(realpath 失败的 allowlist 条目判定侧跳过、提示侧无差别列出)。修:path-utils 导出 `describeAllowedRoots()`(与 isPathInAllowedRoots 同一归一化链),screenshot 调用之;补红测 #3(allowlist 非空消息不含 cwd/空 allowlist 含 cwd,mutation 锚定)。
- **I-F 三件真机 e2e 沉淀**(新文件 `test/scene-gd-operations-e2e.test.ts`,GODOT_PATH skipIf 模式):①batch 属性失败注入→exit 1+stderr per-node 清单+成功节点已落盘+重试防重复提示;②remove_node 子树落盘删除+uid 保留+root 拒绝 exit 1;③parent 剥离链(见 M-3)。另修正 scene-validation-concurrency 的 mock 通道漂移("Node not found" 放 stdout 掩盖 I-A 缺陷,改 stderr 并锚定拼接行为)。
- **Minor-1 部分失败语义显式化**:batch/edit_node 部分失败时 stderr 注明「成功 N 个已落盘,重试前 query_scene_tree 防重复」(add_node 无同级重名检测是已知 OPEN 缺陷,误重试会重复建节点)。
- **Minor-6(M-3) parent 规范化统一**:新增 `_resolve_parent_node`(add_node/batch 共用)——补剥 `/root/` 前缀与场景根名前缀+剥后根名再判定,对齐 edit_node/remove_node;同一输入 `/root/Foo`、`Main/Child` 四操作行为一致(原 fallback 路径 not found)。真机 e2e 锚定。
- **Minor-7 死 op 退出码收口**:export_mesh_library(save 失败/无有效 mesh)与 resave_resources(error_count>0)补 `_exit_with(1)`(原仅 log 落 exit 0 假成功);batch/edit_node 的 save/pack 失败分支手写 `free()+_exit_with` 统一为 `cleanup_and_quit`。
- **Minor-2/L-1 installOverride TOCTOU 消除**:落盘改 `writeFileSync(已扫描的 srcContent 缓冲)`(替代 copyFileSync 重读盘)——扫描即落盘原子化,消除「扫描的内容≠落盘的内容」窗口。
- **Minor-3 内容比对字节化**:`Buffer.equals` 替代 utf-8 解码字符串相等——GBK 等非 UTF-8 源两份字节不同解码出相同 U+FFFD 被误判一致的漂移漏检窗口消除(与拷贝字节语义对称)。
- **Minor-13 类型与风格**:installOverrides 返回类型显式含 `updated?`;screenshot.ts 夹在函数间的 import 移顶部。
- **L-2 take_screenshot 段检查 off-by-one**:`substr(8)`→`substr(7)`("user://" 是 7 字符,原首段永丢首字符;实测无逃逸路径,顺手修正)。
- **L-3 node_name/parent_node_path 控制字符校验**:黑名单补 `\r\n\t`(GD Node.name 原样保留控制字符→stdout 展示层注入伪造 [ERROR]/成功行;判定层不受影响)+ parent_node_path 补控制字符拦截(单 add_node 与 batch 双侧)。
- **M-2 TS blocked 警告死代码删除**:batch/edit_node 的 BLOCKED_PROPS 前置收集+成功路径警告分支不可达(blocked→GD `_is_safe_property` 拒→exit 1→error 路径先返回),删除并留注释;两清单(TS BLOCKED_PROPS/GD BLOCKED_PROPERTIES)不强行统一——GD 多拦 4 项属纵深防御,I-A 后 stderr 误拒详情已可见。
- **M-2 timeline 深预检补 drag 键校验**:drag 事件键白名单+relative/speed 双形态校验——键名拼错(如 rel)原登记期不拒、注入期静默 fallback (0,0)→E2E 假绿,现 all-or-nothing 拒绝。
- **Minor-10 send_drag 归一 fallback 显式警示**:relative/speed 形态非法时响应附 `warnings`(原静默归 (0,0),调用方无法区分「传 0」与「形态错归零」)。
- **Minor-11 录制/回放 button_mask 对称**:GD 录制 mouse_move 补记 `button_mask`(按住拖动的按键态,旧回放器忽略未知字段向后兼容),recording.ts 回放透传——「按住左键拖动」录制回放不再丢按键态。
- **规则沉淀**:engine-quirks 补「★ check:gdscript 编译层抓不到运行时类型错」条目(Variant 赋类型化变量编译过运行时崩;float(null)/float([1,2]) 实证崩;真机 e2e 模式指路)。
- **验证**:check:gdscript errors=0;lint 0 警告;tsc 0 错;新 e2e 3 例+受影响定向 72 passed;全量见提交验证。**不处置**:Minor-12(safeMessage 携 allowlist——本地单用户设计取舍,多用户部署时回收)、F-1(flaky 治理——需立项复现矩阵,3 次全量 2 次失败且失败集各异)。

### Fixed — 全面维度审查四项顺手清偿:add_node 属性静默假成功/stderr 丢失/send_drag 回显退化/元素级类型崩溃(2026-09-03 审查,docs/reviews/2026-09-03-full-dimension-review.md)

- **C-1(Critical,pre-existing) add_node GD fallback 属性失败静默假成功**:`godot_operations.gd` 属性 coerce 失败曾仅 `log_error`(走 stderr)后继续 add_child+pack+save→"added successfully"+exit 0,错误行被 TS 成功路径(只取 stdout)整体丢弃;同一属性集走 batch=整节点失败 exit 1、走 add_node=假成功(同文件同模式,NIT-1 处置只补了 save/pack else 分支漏了「log_error 后继续」路径)。修:对齐 batch「任一属性失败→整节点失败」(`new_node.free()`+`cleanup_and_quit(1)`);TS 成功路径补拼 stderr。真机三态验证:坏属性(`position:[100]` 分量不足)exit 1+stderr "Failed to set property position" 可见+节点不落盘;合法属性(`[100,200]`)/无属性 exit 0+落盘。
- **I-A batch/edit_node/remove_node 失败呈现丢 stderr**:三处 `errorResult` 只拼 stdout,而 GD `log_error` 全走 printerr→stderr——"Node not found"/per-node 失败清单用户不可见,上批「per-node 清单上报」在 headless 路径未真正到达用户(同文件 add_node/create_scene 均已拼,三处是遗漏非惯例;mock 测试曾把错误放 stdout 掩盖漂移)。修:三处补拼 `${result.stderr}`。
- **I-B send_drag 响应 Vector2 未序列化**:relative/speed 裸 Vector2 经 `JSON.stringify` 退化为 `"(100.0, 50.0)"` 字符串(真机 4.7 实证),旧版 Array 输出 `[100,50]` 可结构化消费——上批 `_vec2_from_param` 归一引入的对外契约退化。修:走 `_jsonify` 输出 `{"x","y"}`(对齐 wait_for_property 先例)。
- **I-C float()/int() 元素级类型守卫缺失**:真机实证 `float([1,2])`/`float({"x":1})`/`float(null)` 是运行时 SCRIPT ERROR(上轮审查 A6「float() 对 null 安全」结论作废)——`_vec2_from_param` 元素级无守卫,嵌套容器/null 仍触发上批要根治的 bridge 卡死形态(同步分发无异常隔离,Debugger Break 冻结)。修:新增 `_num()` 白名单守卫(仅 int/float/合法数字字符串放行,其余回 fallback,对齐 `_is_valid_touch_index`/`_compare_values` 先例),覆盖 `_vec2_from_param` 两分支/send_drag 与 send_mouse_move 的 x/y/button_mask;探针实证 null/嵌套容器安全回退不崩。
- **验证**:`check:gdscript` errors=0;lint 0 警告;tsc(build) 0 错;定向 6 文件 104 passed;fixture/build 产物逐字节同步;真机三态+探针如上。5 维度审查(判定 SHIPPED WITH NITS)其余 Important(I-D 三处白名单拒绝收口/I-E describeAllowedRoots 同源共享/I-F GD 侧 e2e 沉淀)与 Minor 留档下批,见报告「处置建议」。

### Fixed — headless 场景写工具退出码被 deferred quit 架空 + remove_node 从不落盘 + batch 静默失败(2026-09-02 反馈批,CardGame2 2026-08-27/08-30 反馈)

- **退出码被架空(真机坐实的历史 bug)**:`godot_operations.gd` `_init` 尾部无参 `call_deferred("quit")` = quit(0),在所有 handler 内 `quit(1)` 之后执行并覆盖退出码——2026-08-07 审查 P1 修复(save/pack 失败必须 quit(1))与 batch「修真静默」机制**从未真正生效过**,两代修复均未真机验证最终 exit code。修:全部 `quit(N)` 收口 `_exit_with(N)`(模块级 `_requested_exit_code` 登记,Godot 4 无 exit code getter),尾部按登记值重放;连带收口 add_node/batch 的 save/pack 失败分支(此前只 log_error 落到 exit 0 假成功,审查 NIT-1)。真机三态验证:失败批 exit 1/成功批 exit 0/not-found exit 1。
- **remove_node 迁持久化链**:原内联脚本只做 remove_child+queue_free **从无 pack+save**(add_node/edit_node/batch 均已迁 ops 持久化链,唯独 remove_node 遗漏)——success 假象不落盘,被删节点在后续写操作中"复活"与新节点双份并存;queue_free 在无帧循环的 --script 模式悬置 → RID leak exit 1。修:迁 `godot_operations.gd` 持久化链(含 uid 回填),TS case 改 spawnGodot+opsScript 模式(含 checkEditorSceneSave 守卫);node_path 补 scene_root.name 前缀剥离(对齐 add_node parent 特判,edit_node 同步对齐),root 删除显式拒绝。
- **batch_add_nodes 静默失败三形态**:①属性 set 失败只 log 不计 failed_count,节点照常 add → "N/N added" 假成功;②node_name 缺失静默落 Godot 自动名 @Control@6;③per-node 错误仅 debug 级。修:任一属性失败 → 整节点失败(不 add_child+计数+free),node_name 守卫,per-node 失败清单 error 级上报。真机验证 unique_name_in_owner:true 落盘成功;@Control@6 自动名实为 remove_node 不落盘的下游症状(旧节点复活→同名 add_child 被引擎改名),随根因消除。
- **验证**:真机 Godot 4.6.3 headless 十项(remove 落盘子树删除+scene uid 保留/退出码三态/unique_name_in_owner/root 拒绝/per-node 上报/缺名守卫);`check:gdscript` 0 错;全量 6155 passed;审查 SHIPPED WITH NITS 无 Blocking(docs/reviews/2026-09-02-feedback-batch.md)。

### Fixed — bridge 反馈三项:send_drag 类型崩溃/take_screenshot path 误校验/install_override 不更新(2026-09-02 反馈批,CardGame2 2026-08-22 + fr2-standalone-game 2026-08-30 反馈)

- **send_drag 类型崩溃卡死游戏**:relative/speed 声明 `Array` 类型化变量,MCP schema 是 object(Dictionary {x,y})——类型化赋值行直接 SCRIPT ERROR(守卫在赋值之后来不及生效)→ 游戏侧 Debugger Break 卡死 + bridge 后续请求全超时。修:`_vec2_from_param` 归一 Array `[x,y]` 与 Dictionary `{x,y}` 双形态(send_input_sequence timeline 同链受益);send_mouse_move 补可选 `button_mask`(1=left/2=right/4=middle,配合先 press 模拟按住拖动)。
- **take_screenshot 的 path 被误校验为节点路径**:mcp 层要 /root/ 前缀、bridge 层要 user:// 前缀,两层校验互相矛盾任意取值必失败。修:`validateBridgePath` 加可选 method 参数(take_screenshot 的 path=文件路径语义豁免,node_path 键仍校验),game_query/write/input、bridgeAction、qa runner input/wait 调用点传 method,可选参向后兼容。
- **install_override 幂等跳过从不比对内容**:修改源脚本后重复 install 返回成功但目标文件仍旧版。修:内容一致才跳过;漂移则重拷贝(autoload 注册不动)返回 `updated:true`;沙箱扫描上移到幂等检查前(重装=新内容=新威胁面须重扫,含负向测试)。
- **验证**:game-bridge-validation +3/overrides +2 定向全绿;schema 描述同步 capability-matrix(game schema +146B)。

### Fixed — screenshot 白名单外路径报笼统 Internal error(2026-09-02 反馈批,CardGame2 2026-08-19 反馈)

- **根因**:6 处白名单校验 throw 原生 Error → `classifyError` 兜底成固定 `Internal error`(INTERNAL,PII 防护设计绝不读 err.message),白名单提示被顺带吞掉,误导排查方向(反馈实测绕过成本 >10min)。
- **修复**:收口 `throwPathNotAllowed` → `PathError`(结构化 PATH_NOT_ALLOWED,safeMessage 外传),消息含允许根列表(与 isPathInAllowedRoots 判定同源生成——空 allowlist 才列 cwd,审查 NIT-2)与修复指引;回显 basename 对齐 P2-17;thumbnail 仅 PNG 的报错补指引(改传 PNG 或 detail=full,零依赖取舍非 bug)。

### Fixed — instance_registry.gd chmod 调不存在的 DirAccess.set_unix_permissions,非 Windows 平台 editor 实例注册中断(issue #65)

- **根因(本地 4.6.3 ClassDB + 运行时双实证)**:`set_unix_permissions` 是 `FileAccess` 的静态方法(method flags 含 static 位,签名 `(file: String, permissions: int) -> Error`),`DirAccess` 从无此方法(`ClassDB.class_has_method("DirAccess", "set_unix_permissions", true)` = false)。原代码在 `DirAccess.open()` 实例上调用它,macOS/Linux 走到该行即 `Invalid call. Nonexistent function 'set_unix_permissions' in base 'DirAccess'` 运行时错误并中止 `_write_instance_json()` → `_write_json_atomic` 永不执行 → `~/.godot-mcp/instances/` 目录建了却永远空着,`godot_list_instances` 发现不了 editor 实例,0700 权限收紧本身也从未生效。Windows 走 icacls 分支故开发期从未触发;`check:gdscript`(Godot `load()` 编译验证)只拦编译期错误,对该运行时错误天然不设防。
- **修复**:改静态调用 `FileAccess.set_unix_permissions(_registry_dir, 0o700)` 并镜像上方 Windows 分支检查返回值——chmod 失败仅 `push_warning` 不阻断注册(registry 写入优先于权限收紧;单人 home 默认私有,本就属 defense-in-depth)。同时修正原注释"实例方法非静态,DirAccess.open"的错误认知。
- **验证**:本地 Windows + Godot 4.6.3 headless 实证——①复现:原调用模式报与 issue 逐字一致的 runtime error,且错误行之后的代码不再执行(连 `quit()` 都不达,进程挂死需 kill);②修复后模拟非 Windows 分支:静态调用合法无中止,失败错误码仅走告警分支继续;③实例化修复后脚本跑 `_write_instance_json()` 全路径,registry JSON 真实落盘且字段完整;④`npm run check:gdscript` errors=0 warnings=0;`test/core/instance-manager.test.ts` 28 passed;`npm run lint` 绿。macOS/Linux 真机行为另由报告者 @mapip 对同思路补丁的验证佐证(instances 目录出现 editor-9090.json、权限 0o700=448、`godot_list_instances` 报 alive)。

### Fixed — editor e2e session 恢复竞态 v2:探测稳定代替盲等(issue #66)

- **根因(run 33290914738 日志 + artifact 实证)**:editor"恢复上次会话场景"异步动作落在 N=5 并发 edit_node 序列**中间**——edit_node[0..2] 成功,[3][4] 报 `Node not found: Camera3D`(-32002,经 EditorToolExecutor PII 护栏转写为 `Internal error` 只留 code)。v1 防护(2026-08-16:盲等 1.5s + reopen)盲等后不再复查,CI runner 变慢后窗口再度失守;8-23/8-30 两次间歇红、同代码其余 14 次绿 = 纯时序竞态非回归。
- **修复(等条件代替赌时间)**:`e2e-resilience-editor.test.ts` 3b 段改为轮询 `editor_get_scene_stats` 的 `stats.path`(活动场景路径,sync_commands.gd 只读统计无副作用),直到连续 3 次(间隔 500ms)等于目标场景才开跑 N=5 并发;探测到被切走即重新 open_scene 切回(`open_scene_from_path` 异步生效,重复 reopen 幂等,Godot 聚焦已开 tab);15s 超时 throw 完整探测序列诊断。残余竞态窗口 = session 恢复迟到超 ~1.5s 观察窗,远低于 v1 的"盲等后不检查"。同款 1.5s 盲等也存在于 `e2e-asset-tools.test.ts`(操作"当前活动场景",语义不同且从未红过),未动。
- **验证**:本地(Windows + Godot 4.7.1 GUI)`E2E_EDITOR=1` e2e 2 用例**两连跑全绿**(含探测循环的 N=5 用例 10.1s);`npm run lint`/`npm run build` 全绿;`npm test` 全量 6146 passed——唯一失败 `ui-layout-integration` 嵌套 rect 超时为既有并行负载 flake(基线对照:stash 改动后单跑该文件 7/7 绿证实与本改动无关)。

### Fixed — editor debug 一次性 stack_dump 信号错过致 frames 恒空(issue #63)

- **根因(4.7 源码实证 + 本地确定性复现)**:Godot 4.7 起 `ScriptEditorDebugger._parse_message` 为 handler-map 优先——`stack_dump`/`stack_frame_vars` 等内置消息走内置 handler,**不再进入 `plugins_capture`**,`debugger_bridge.gd` 的 `_capture` 权威路径对这些消息恒不触发;frames/vars 唯一来源退化为面板信号兜底(`_on_panel_stack_dump` 等)。而引擎只在 break 瞬间请求一次 `get_stack_dump` → 面板只 emit 一次 `stack_dump` 信号:**若此刻 `ensure_connected` 尚未连接面板信号**(play 返回到首次 stack_trace 轮询之间的窗口;CI editor 首次导入期首个请求可延迟数秒,晚于游戏起跑),信号永久丢失,frames 恒空直至 continue 触发新 break——`waitForBreaked` 只能超时,快照 `breaked:true, frames:[]`。weekly run 32609819861(2026-08-23)即此模式;同代码次日重跑全绿(run 32627102577)= 间歇性时序竞态。
- **修复(两层防御)**:① 层 2 防错过——`_toggle_breakpoint`(set_breakpoint 是 play 前最后一步)成功路径提前 `ensure_connected()` 连接面板兜底信号,把错过窗口压到 play 之前;② 层 1 自愈——`debugger_bridge.gd` 新增 `refetch_stack(state)`:`handle_stack_trace`/`handle_inspect_frame` 在 `breaked && !has_stackdump`(错过症状)时经 `session.send_message("get_stack_dump")` 主动补拉(游戏 break 循环内处理,无副作用;回包后面板再次 emit stack_dump,已连接的兜底信号接住;settle 700ms 自然节流,不做每周期一次限制以保证"首次补拉时信号仍未连上"场景下次调用继续自愈)。inspect_frame 同步受益(select_frame 依赖面板栈 Tree 由 stack_dump 驱动填充,frames 空则必败)。
- **验证**:新增 e2e 用例 4「错过窗口回归」确定性复现(play 后刻意 8s 不发任何查询再首查)——修复前必红且失败快照与 CI 逐字节一致(`breaked:true, frames:[]`),修复后绿(frames 含断点行落点);反向验证通过(回退修复→用例红→恢复→绿,非接线零验证)。本地 4.7.1 e2e 4 用例全绿(链路 3.3s 反而快于修复前 4.5s,提前连信号消除 settle 等待);`npm run check:gdscript` 零错;lint/build/test 全绿(6147 passed)。

## [0.32.11] - 2026-08-21

### Fixed — CI e2e 文件级并行竞态(端口随机化暴露)

- **ci.yml e2e 步骤加 `--no-file-parallelism`(文件级串行)**:full-tool(L2 recording)/get-node-layout/resilience 三文件共用 real-project——并行时 get-node-layout 的 beforeAll `rmSync(.godot)` 会删掉旁侧实例已写好的 bridge secret;且 PR#57 端口随机化后,TS 侧在 CI(registry 未命中)按 secret 文件扫描发现端口,双 bridge 实例并行时 secret/端口串门致 `run_project` 的 `wait_for_bridge` 失败。master run 32485788334 两连红同一用例(4.6.3 job),同一代码 PR#58 分支 run 全绿 = 时序竞态非代码回归;PR#57 之前 GD 确定性绑 9081 恰好掩盖此竞态。本地(Windows+4.6.3)同文件清单串行模式全绿 + 单用例复现正路径绿。PR#57 披露的残留缝隙(实例级隔离靠 auth 兜底)不变,本条只消除 CI 并行竞争窗口。

### Fixed — 反馈四坑之三收口(2026-08-19 CardGame2 全量走查反馈,2026-08-21 批;坑 1 button 语义已随 0.32.10 批 2 修)

- **find_nodes 消费 root 参数(坑 2)**:`_cmd_find_nodes` 此前忽略 root(传子树根仍从 /root 全树搜返回无关节点)——现按 root 限定 `_traverse_tree` 起点(推荐绝对路径);无效 root 报结构化错误(-7 Root node not found)而非静默全树。
- **install_override 插入 [autoload] 段末尾(坑 3)**:autoload 声明顺序即 _ready 执行顺序,段头插入曾致 override _ready 先于游戏单例(如 GameData)初始化得 null,须手动 `await <Singleton>.ready` 兜底且文档未说明——现插段末尾(游戏 autoload 之后,_ready 可直接访问游戏单例);工具描述/安装响应明示插入位置;多次安装保持顺序;EOF 无尾换行兜底。
- **call_method 协程双模式(坑 4)**:callv 对协程方法在首个 await 挂起并返回 GDScriptFunctionState(内部类型,`is` 类型名不可解析,经 get_class() 字符串判定;4.5.1/4.6.3/4.7.2 三版探针实证),此前被 _jsonify 序列化为无用信息、AI 误以为拿到返回值——现默认返 `{coroutine:true, result:null, note}` 显式标记;`params.await_completion=true` 走哨兵延迟响应(`await callv` 等真值后推送,形态统一 `{result, undoable, awaited:true}`;非协程穿透立返;peer 断开丢响应/节点失效守卫;长协程由 TS 侧 timeout 兜管)。
- 测试:契约 7 用例(bridge-feedback-pits-contract)+ overrides 顺序单测 3 例 + **行为级 e2e 6 例真机全绿**(find_nodes 子树限定/全树回归/无效 root/协程默认标记/await 真值 33/非协程统一形态);CMP-9B 契约切片改函数边界(固定 3200 窗口脆性);fixture probe 补 slow_add 协程探针 + mcp_bridge fixture 拷贝随批刷新(A2 托管语义:内容不同不覆盖)。

### Fixed — 端口竞态缓解落地(2026-08-21 裁决;批 2 open 项收口)

- **`_bind_available_port` 默认场景起始候选随机化**:env `GODOT_MCP_BRIDGE_PORT` 未指定时起始候选 = `PORT_DEFAULT + crypto 随机 % PORT_ATTEMPTS`(env 显式指定保持确定性)。实测:无缓解时双实例同瞬 spawn 20 轮 **18 轮双 bind 假成功**(双方都从 9081 起步是碰撞主因);随机起点后 50 轮竞态命中 **2(≈4%)**,撞端口率 ≈10-15% 符合理论值且大部分被探测+递增避让消化。随机源用 `_crypto.generate_random_bytes` 而非 `randi()`——`playtest.seed` 锁全局 randi/randf,双实例同 seed 时 randi 同值随机化会失效。
- **危害重估(降级)**:连错实例会被 auth 拒(secret 每实例密码学随机 + 严格本实例比对)——危害=显式 auth failed 需重跑(可用性),**非静默错连**(无数据安全问题),auth 是语义防线;且 qa nightly 为串行循环,实际触发面为多进程并行+毫秒级同瞬。非根治定位如实保留(1/PORT_ATTEMPTS 概率仍可命中,由 auth 兜底)。**残留缝隙(审查 Important-B,与碰撞类不同)**:TS 侧 registry 不可读/漂移时回落 9081——随机化后 GD 约 90% 场景不在 9081,该回落从「无害」退化为「连不上」(触发面=Linux/macOS 显式 XDG_DATA_HOME 漂移等 registry 故障,桌面三平台基本可靠)。
- 契约测试 3 用例(`test/port-race-mitigation-contract.test.ts`:随机化分支存在/禁 randi·randf/env 优先)+ 审查处置:环形取模保候选恒为 9081-9090(Nit-A 窗口漂移)/registry 回落措辞与残留缝披露(Nit-B)/批 2 审查文档带入本分支(Important-D 死链)/三处 9081 文案同步(game-bridge 提示+resources);check:gdscript 零错;全量 6082 passed。


## [0.32.10] - 2026-08-21

### Fixed

- `check:modules-sync` 修复架构审查 D-2 漏改的旧路径(仍指 `src/core/module-loader.ts`,实际已移至 `src/module-loader.ts`)+ import 深度正则与 `generate-all-modules.mjs` 对齐(兼容 `./tools/`)——此前该检查必挂,推上 CI(`ci.yml` 跑此检查)必红;`check:tool-groups` 失败消息中的旧路径同步更正。(业务流程复跑发现,2026-08-21)

### Changed — 审查修复批 1:测试基建(2026-08-20 六专项审查 G-1/G-2/G-4 处置;plan `docs/superpowers/plans/2026-08-21-audit-fixes-master-plan.md`)

- **弱断言还债 860→732(测试G-1 P1)**:防恶化门禁顶格 860/860 零余量(两次复发前科 2b4bc8c/f5e3a8e),本批恢复 **128 预算**。113 处布尔表达式 `toBeTruthy()` 机械强化为 `toBe(true)`/`toBe(false)`(表达式含严格 boolean 信号:比较式/some/every/includes/existsSync 等)+ error-analyzer 15 处 `hasErrors` 布尔字段断言手工强化;2 处替换脚本误改人工修正(qa-index 泛型尖括号误命中判据→`toHaveProperty`;ui-import `find()` 返元素对象→改 `some()` 语义等价强断言)。B 类 83 处(访问前置)与 C 类 657 处(存在性语义)显式不动——达标即止,避免大面积分散改动引入新风险。
- **e2e workflow 非空执行守门(测试G-2 P2)**:vitest 全 skip 返 exit 0(实测 total=2/pending=2 仍 0),fixture 供给链断掉时 e2e 假绿数月无人察(C5 家族)。`ci.yml` matrix e2e 步骤后加单行 gate(对齐 gdscript gate 范式,断言 `numTotalTests>0 && numPendingTests<numTotalTests`);`editor-e2e.yml` 5 个 vitest 步骤后加同款 gate(upload artifact 前)。判据红绿两态实测:正常报告 PASS exit 0/全 skip 报告 FAIL exit 1;YAML 语法 pyyaml 校验通过。
- **mock-results 工厂编译期锚定(测试G-4 P3)**:`test/helpers/mock-results.js`→`.ts`,六工厂 import 真实类型(`ExecuteGdscriptResult`/`SpawnResult`)+ `satisfies` + `Partial` 参数 excess check;配套 `tsconfig.test.json` + `npm run typecheck:helpers` + ci.yml check job 接线——**防假接线**(test/ 不在主 tsconfig、eslint 只查 src、vitest esbuild 只剥类型不检查,单纯 satisfies 无人消费)。反向红测实测:接口外字段 `_probe` → TS2353 + exit 2。20 个消费文件 import 路径零改动(vite .js→.ts 解析,三类消费文件 84/84 验证)。**锚定边界(部分解决)**:接口加/删/改**必选**字段才红,可选字段(如 `autoload_detected?`)不触发;消费文件内联极简对象(不走工厂)仍无锚定。

### Fixed — 审查修复批 2:GD bridge 对称性(2026-08-20 专项审查 审查G-1/G-2/G-3/可靠性P2/F-4 处置;plan `docs/superpowers/plans/2026-08-21-audit-fixes-master-plan.md` 批 2 段)

- **`_compare_values` 数值分支类型白名单(审查G-1 P2)**:target 非数值(int/float 外)return false,对齐 Vector 分支的 N-1 修复——防 String 条件值经 `float("abc")=0` 静默按 0 比较致 `step_until` 假阳性 PASSED(比 N-1 修的假阴性更隐蔽)。
- **freeze 入口 pending 守卫(可靠性 P2)**:开窗期间(input_seq/step_until in flight)并发 freeze 拒(对齐 step 的 D-6 范式)——防 bridge PROCESS_MODE_ALWAYS 下帧照走事件照注入(游戏不消费)的时间线假成功。
- **mouse button 语义 + 深预检扩展(审查G-2 P3)**:新增 `_mouse_button_from_value`(int 1-9 直通/left/right/middle 映射/非法 -1),底层 `send_mouse_click` 与 timeline 深预检同享——`button:"left"` 不再 `int()=0=MOUSE_BUTTON_NONE` 注入无效事件仍报 success;touch/drag 深预检 `index` 非负整数。
- **isq_result 补 `all_applied` 诊断字段(F-4 Nit)**:部分事件 ok:false 时 success 仍 true(截断语义只看 wall_timeout),加 `.all()` 折叠字段一眼区分全量/部分注入,不改 success 判定;qa runner 截断诊断同步透传。
- **coerce String 数值严格判定(审查G-3 P3)**:TYPE_INT/TYPE_FLOAT 的 String 分支改 `is_valid_int()/is_valid_float()` 严格判定——裸 `int()` 部分解析("5px"→5)/失败零值("abc"→0)消除,非法保留原值由类型不匹配显式暴露。
- **端口竞态实测归档(open,修复被证伪回退)**:双进程同瞬 spawn 20 轮 **18 轮双 listen OK**(Windows 双 bind 假成功坐实,远超预估);「listen 后回探自连判属主」修复真机证伪(双属主 15/20 与零属主 6/6 两态漂移)已回退,`_bind_available_port` 注释留实测事实+候选缓解(起始候选随机化);途中抓到 TCPServer 无 poll() 方法(check:gdscript 逐文件 parse 查不出运行时方法存在性)。
- **测试**:契约 12 用例(`test/gd-symmetry-contract.test.ts`,sliceBetween 正负断言,删守卫红测实验双红实证 G-1a/P2a)+ 行为级 e2e 4 用例真机(`test/e2e-gd-symmetry.test.ts`:String value 假阳性回归/数值正向不误伤/button:"left" 映射 1/button:"abc" 结构化拒;freeze 守卫单连接 _sendLock 下行为不可达,契约级覆盖诚实标注)+ 既有 input_sequence e2e 6/6 回归 + 全量 6091 passed。


### Fixed — 审查修复批 4:安全+隐私+杂项清挂账(2026-08-20 专项审查 安全P3-1/2/3、隐私P2/P3/Nit、审查F-3、claudemd 挂账处置;plan `docs/superpowers/plans/2026-08-21-audit-fixes-master-plan.md` 批 4 段)

- **zip-extract 拒 NTFS 交替数据流(安全P3-1)**:`assertSafeEntryName` 补基名含 `:` 拒——`foo.txt:ads` 原可过全部校验,win32 `writeFileSync` 落 NTFS ADS 隐藏流(经典恶意载荷藏匿位)。负向 4 形态用例(foo.txt:ads/dir/hidden:stream/plain:colon/a:b:c)全拒,正向回归不破。
- **web serve 仅 SVG 响应加 CSP(安全P3-2,方案修正稿)**:原待办草案「统一加 `default-src 'none'`」会**弄坏 Godot Web 试玩**(导出 index.html 需同源 js/wasm)——修正为仅对 `image/svg+xml` 响应加 `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'`,封「直接导航 SVG URL」的同源脚本执行面;真 HTTP 往返断言 SVG 带 CSP/index.html/pck 不带。
- **qa readReport 过 realpath(安全P3-3)**:前缀检查前先过 `realpathSync`(dir 对称)——qa-reports 内预置 symlink 指向外部文件可绕字符串前缀比对读任意 JSON;symlink 负向用例实证(本机 symlink 可用,非 skip 假绿)。
- **代理披露实测订正(隐私P2)**:三处(telemetry.md/README 双版)「fetch 遵守 HTTP_PROXY/NO_PROXY(Node 默认 trustEnv)」被实测证伪——Node 原生 fetch(undici)**默认不读**环境代理变量(实测:必拒代理端口下 fetch registry.npmjs.org 仍直连 200;≥24 可 `NODE_USE_ENV_PROXY=1` 启用)。`NO_PROXY` 从「零外传手段」清单移除(声称有遮蔽手段实际没有,误导企业代理与隐私敏感用户);行号漂移订正(src/index.ts:125-133 → :152-153);ToolDispatcher.ts:501 注释 `~/.godot/mcp/` 笔误改 `~/.godot-mcp/`(telemetry/config.ts:12 实证)。
- **CLI 下载链披露补齐(隐私P3)**:telemetry.md 新增「非 telemetry 外传点:CLI 下载链」段——`install`/`web` 的 GitHub releases 下载(api.github.com + 自定义 UA godot-mcp-enhanced-installer,域名白名单+SHA512 同源+y/N 确认+审计仅本机+GODOT_MCP_INSTALL_TAG pin);README 双版各补一句指向。
- **zip-extract 死赋值(审查F-3)**:zip64 extra field 末字段 `q += 8` 删(无后续消费),lint 恢复 0 warning。
- **claudemd-builder 旧工具名清理(挂账)**:`capture_screenshot` → `screenshot(action="capture")`(与 0.32.9 批 P3-1 同点修复,合并取规范形态)(批 1 B-1 挂账,merged 架构改名残留最后一处 src 残留);改动触发 rules-version-bump 硬门禁(check-rules-version-bump.mjs:18 纳入 claudemd-builder.ts),按 N-C 例外条款照常 bump **0.32.10**(原定终态 0.32.9 已被同日七维度审核批用掉,版本终态后移)+ version-sync + 本定版段 + README 版本行(npm publish/tag 待用户)。

### Fixed — 合并善后与批 3 处置

- `e2e-gd-symmetry.test.ts` import 补跟 module-loader 移位(仍指 `src/core/module-loader.js`,套件级 Cannot find module 失败;audit-2 分支自建文件基于移位前 master,合并 master 后暴露)。
- **批 3(`fix/audit-3-cli-args` = d20b1ff)处置**:CLI 参数双形式(init --template/qa --project/skills --target)已随 0.32.9 七维度审核批(P2-7/8/9/10)等价合入;独有内容(in-flight 计数器根治 setBridgeProjectDir 恒误报、`test/cli-args.test.ts`、qa parseFlag 收敛)已移植,分支废弃删除——本版本不含独立批 3 段。


## [0.32.9] - 2026-08-21

### Fixed — 架构审查修复批补登(deffcc6 / a7d865d / 0becdfe,2026-08-21 全仓架构师审核产出)

- **deffcc6(A/B 组)**:未知 CLI 命令显式报错退出(此前静默挂起等 stdin);zip 解压流式化(~1GB export templates 不再整体读入内存,低内存机 OOM 修复);web 静态服务器安全加固(仅绑 127.0.0.1/Host 校验防 rebinding/仅 GET/HEAD/路径校验下沉 resolveWithinRoot/nosniff)。
- **a7d865d(C 组)**:bridge 客户端下沉 `src/core/bridge-client.ts`;CLI 子命令收敛 `src/cli/bridge-session.ts` 会话链(装 bridge → run_project → teardown);eslint 分层门禁(`src/core/**` 禁止 import tools,no-restricted-imports 机械强制)。
- **0becdfe(D 组)**:15 客户端适配器工厂折叠(json-adapter 统一 detect/isConfigured/configure);module-loader 移位组合根;game-templates manifest 双向对账测试守护。

### Fixed — 七维度审核修复批(全仓功能/业务全方向审核;报告 `docs/reviews/2026-08-21-seven-dimension-audit.md`,6 P1 + 12 P2 + P3)

- **P1-1 help 工具 enum 动态化**:`TOOL_NAMES` 从硬编码 38 名单改为 tool-registry 注册表动态构建——原漏 `analysis`/`audit`/`debug`/`engine`/`qa`/`translation`/`uid` 7 个新工具,inputSchema enum 直接拒绝其 help 调用(docs/tools/ 文档存在却不可达);顺带清理 TOOL_META 的 4 个 v0.18 merged 旧工具名残留(`getAllToolNames()` 49→45,不再污染 `isKnownTool`/动态注册判定;旧名映射职责归 `LEGACY_TOOL_MAP`)。
- **P1-2 recording 规则通篇旧 action 名更正**:分发模板与 `.claude/rules/` 双副本的 `recording_*`(17 处)全部更新为 `runtime(action="record_*")` 新名——按旧规则调用必被 enum 拒绝;`STRICT=1 check:rules-sync` 此前绿(双副本一致地错),本次同步修正。
- **P1-3 CHANGELOG 补登**:即本段(架构批 3 commits 此前漏登,违反 2026-08-19「默认不发版,变更进 [Unreleased]」定规);[Unreleased] 空段置顶修正段序(Keep a Changelog)。
- **P1-4 README bridge 协议更正**:`game_bridge_install` 从误标"WebSocket 服务端"更正为"TCP 服务端(NDJSON 协议)"(WebSocket 是 editor 层另一套)。
- **P1-5 分发模板 editor 端口 13100 清除**:三处错误端口(实际 `BASE_PORT=9090`,被占递增至 9094;同文件自相矛盾且随 agentsmd 分发扩散);"Bridge TCP 一次性连接"过时措辞更新(现为持久连接 + 30s keepalive + 订阅断线重发);bridge 段"端口冲突需手动改脚本"更新为自动递增避让 + `GODOT_MCP_BRIDGE_PORT`。
- **P1-6 bridge-session 补单测 + 假就绪文案修复**:`test/bridge-session.test.ts` 锁定 install 判定子串与 "Bridge ready" 契约(接线零验证);`runtime` run_project 在 `wait_for_bridge=false` 时不再无条件宣称 "Bridge ready."(该子串是 bridge-session/qa-runner 的 load-bearing 判据)。
- **P2 组(CLI 参数/可靠性/安全纵深)**:CLI 参数双形式统一——`init --template`/`qa --project`/`skills --target` 此前各只认一种形式致参数静默丢失/装错目录,`args.ts` 扩为完整版(补 `hasFlag`/`num` range),五命令(gif/web/qa/init/skills)统一消费;MCP server 进程加 `unhandledRejection`/`uncaughtException` 全局兜底(此前任一 floating promise 直接 crash 长驻进程);重连后项目校验 promise 链补 `.catch`(现实引爆点);qa teardown 补 `playtest.unfreeze` 兜底(freeze 后 abort 不再残留外部游戏永久暂停);zip 解压读侧强校验(inflate 累计超声明 uncompressedSize 立即断流,不再写满盘后才比对);editor WebSocket `listen` 前端口 connect 预探测(对齐 bridge 侧双 bind 假成功缓解);工具层 PII——catch-and-return 路径不再直泄 `err.message`/绝对路径(runtime-assert 顶层兜底走 `classifyError.safeMessage`、qa 报告/截图/目录错误回显文件名或用户原始输入);web-server `[::1]` Host 解析修复(原为死代码)+ 目录跳 index.html 后复过 `resolveWithinRoot`;bridge auth 被拒(secret 不匹配)立即失败不再干等超时;`game-fs` user:// 相对路径补段级 `..` 拒绝;spawn-helper 异步 spawn 错误补 `SPAWN_FAILED:` 前缀(与同步路径错误分类一致);`validate_scripts` 文档措辞更正(逐文件 parse,非项目级完整编译——README/migration/AGENTS 与 2026-08-01 教训记录对齐)。
- **P3 组**:claudemd 分发副本 `capture_screenshot` 旧名残留清零(改 `screenshot(action="capture")`);规则模板 `node_create_3d`/`physics_raycast`/`scene_commit` 旧调用名更新;`test/cli/router.test.ts` 硬编码子命令清单改 import `SUBCOMMANDS` 单一真相源;`test/game-bridge.test.ts` 头部旧行号注释更新(实现已下沉 core/bridge-client.ts);覆盖率阈值上调至实测值-4%(statements 60→76/functions 69→79/lines 61→77,原滞后 ~20%;branches 实测未取保守不动)。
- 版本号由规则模板变更硬门禁强制 bump(recording/端口/旧名修正触发);npm 发版待用户定夺。

## [0.32.8] - 2026-08-20

### Added — 确定性完全体批(护城河研究 H1 + 叙事正名;报告 `docs/research/2026-08-20-护城河方向研究.md`)

- **`send_input_sequence` 帧定时输入时间线(bridge `game_input` 第 7 个方法)**:`timeline=[{at_frame:int(1-600,开窗后第 N 帧注入), type:"action"|"key"|"mouse_click"|"mouse_move"|"touch"|"drag", ...事件参数}]` + `settle_frames`(0-600)+ `wall_budget_ms`(clamp 1000-50000,D-5 同款)。**延迟响应**(step_until 同款哨兵+pending 通道,登记帧不计数);**owner 互斥**同 control 层(第 4 处校验);**frozen 状态下自动开窗播放、完成后 refreeze**(与 `playtest.freeze` 无缝组合);注入直接复用 `_cmd_send_*`(自带校验,零重复),action 类型走 `InputEventAction`;**深预检 all-or-nothing**(key 可解析/`InputMap.has_action` 存在性/at_frame 范围/类型集合/事件数 ≤256),运行时注入错误记 `applied` 如实上报不中断;响应含 `applied_count/total_events/frames_elapsed/wall_timeout/refrozen`。与 `playtest.seed`/`fixed_delta` 组合达成 **L3 真确定性完全体**(seed 锁随机+时间线锁输入+快照恢复)——竞品最高仅 L1(固定帧 step 无 RNG 锁)或 L2(输入时序无暂停/seed),详见 README「确定性分级」表。
- **超时接线(两处同款)**:game 工具 `game_input` 与 qa `input` 步骤对 `send_input_sequence` 未显式传 timeout 时按 `wall_budget_ms+10000` 自动放宽(60s 硬钳)——默认 10s/30s 会先于延迟响应超时致响应丢失。
- **qa 接线**:`QaStepSchema` input 枚举加 `send_input_sequence`(freeze→input(send_input_sequence)→step_until→assert 编排成立)。
- **README 叙事三连(N1/N2/S1,中英双版)**:①「AI 游戏开发的持续验证管线」定位(竞品押 authoring,本项目押 verification);②「确定性分级」表(L1 帧步进/L2 输入时序/L3 真确定性,回应竞品 "Deterministic" 术语挪用——无 RNG 锁定的帧步进不可复现);③ editor undo 叙事(8 命令模块 45 处 `create_action` 注册,核查命令随文,同赛道最宽)。
- **测试**:18 单测+契约(`test/game-bridge-input-sequence.test.ts`:方法集/schema/qa 枚举正负向/GD 关键结构文本契约——dispatch 注册/owner 互斥第 4 处/at_frame 下限/深预检/D-1 双路径清理/双开窗者互斥还原计数锁定)+ e2e 6 用例真机全绿(`test/e2e-bridge-input-sequence.test.ts`,L2 opt-in;fixture `test/fixtures/input-seq-e2e` 探针记录 `first_seen_frame` 锚定帧对齐——press 被游戏读到/release 生效/refrozen/非 frozen 直播/wall_timeout 截断/三类负向预检拒绝)。
- **第三方审查处置**(SHIPPED WITH NITS,报告 `docs/reviews/2026-08-20-input-sequence.md`):**I-1 已修**——qa input 步骤显式判 result 层 `success=false`(延迟通道 wall_timeout 截断不走顶层 error promote,只查顶层 error 会把截断报 PASSED 的假绿)+ detail 改 `condense(resp.result)` 暴露诊断;**N-1 已修**(schema 补 settle 0-600/wall 1000-50000/事件≤256 范围);**N-2 已修**(还原条件计数断言锁 2 处,防 `includes` 对相同字符串只锁任一);**N-3 已修**(e2e 新增 wall_timeout 正向场景:超长 timeline+1s wall 截断,真机断言 success=false/wall_timeout=true/applied_count=0);**N-4 已修**(`computePlaytestTimeoutMs` 扩展覆盖 send_input_sequence(wall+10s/上界 65000),game_input 与 qa input 两处内联公式收敛删除,附档位行为测试)。审查两条工程教训见 memory:延迟通道响应的 success 语义断层、includes 契约计数盲区。
- **修复 CLI qa opsScript 路径 bug**(demo 套件暴露的既有缺陷):`src/cli/qa.ts` 的 `join(__rootDir,'scripts',...)` 在开发态与 npm 态都不存在(根 `scripts/` 是构建脚本目录无 `.gd`;`package.json` files 的 gd 在 `build/scripts/`)——CLI `qa run/nightly` setup 阶段「Bridge script not found」恒失败。改为 `build/scripts/` → `src/scripts/` 探测式解析。
- **新增确定性 playtest 演示套件** `docs/demo/deterministic-playtest.qa.md`(qa-spec 围栏,一条命令复现):freeze→帧定时输入时间线→step_until→node_state 断言→unfreeze 的 L3 闭环;实测两跑均 5/5 PASSED + `qa diff` 零回归(同 seed+同时间线 ⇒ 状态演化一致),为 README「确定性分级」表的可运行注脚与 gif 录制素材。
- **push 前完整第三方审查**(SHIPPED WITH NITS,报告 `docs/reviews/2026-08-20-input-sequence-full.md`,审查者含 Bash 全命令真机复跑+删守卫红测实验):上轮 I-1/N-1~N-4 处置复核无虚报(两项红测验证断言真锁行为);N-4 收敛对即时方法与 master 逐字等价证明;npm pack 实证 CLI 路径修复在发包态命中;**IMP-1**(CLI qa run 残留 fixture [autoload] 段,既有缺陷被 demo 放大)以文档提示处置(代码侧自动还原会误删用户自装 bridge,不可取);N-A(e2e 计数 5→6)/N-B(NVIDIA 驱动日志目录 gitignore)已修;N-C(「默认不发版」vs 模板 bump 硬门禁的规则冲突)留用户裁决。
- 版本号由规则模板变更硬门禁强制 bump(bridge rule 双副本加 `send_input_sequence` 行,`check:rules-sync` STRICT 通过);npm 发版待用户定夺。

### Added — 小白一条龙批 5:game-wizard 向导(收官批,六批全落地)

- **`skills/game-wizard/SKILL.md`**(第 7 个打包 skill,双副本分发):四档分诊(没想法/模糊/清晰/已有项目)→ 阶段机 S0-S5(环境→造→改玩法→**qa 硬门**→导出→分享);**gate 以 qa CLI 退出码为唯一真相**(0=全 PASSED 才放行——「不问文档写了吗,问游戏跑通了吗」,对标 CCGS gate-check 的文件存在检测);改玩法纪律「GDD→调参表→代码」(能改 `tuning-src/*.csv` 不写码);非 Claude Code 客户端触达(`--target` 项目级安装 / `GODOT_SKILL_LIBRARIES` load_skill 检索 / 纯 CLI 序列直跑);首跑冷启动预热规则内置。
- **不新增 MCP 工具**(SKILL.md 形态,零版本门禁);`skills install` 分发扫描自动识别(实测 listPackagedSkills 第 7 项)。
- **端到端小白旅程实走(Windows+4.7.2,按向导阶段机)**:S1 `init --template=snake` → S3 qa 首跑冷启动 15.4s skipped(按向导规则预热复跑)**exit=0,7/7 PASSED** → S4 EXPORT OK + serve 200 → S5 GIF 95KB 12 帧;S2 调参链路由批 3 CSV↔tres 对应测试+`csv_to_resources` 工具承担(诚实标注:端到端沿用默认参数)。录屏属人工步骤,以 GIF 产物+本记录代素材(业务线教程素材待人工补录)。
- README/README.en 向导段(roadmap 收官注记:六批全落地)。

### Added — 小白一条龙批 4b:Web 试玩闭环(spec B-2 处置落地)

- **CLI `web <project> [--port N]` + `web --serve-only <dir>`**(router 加路由,参数双形式):findGodot → detectGodotVersion → export templates 检测/安装(y/N 确认,首次 ~1GB)→ ensureWebPreset(项目无 export_presets.cfg 时生成最小 Web preset)→ headless `--export-release`(官方路径,绕开 editor stub,超时 300s)→ 确认起服 → 打印 `http://127.0.0.1:<port>/`;Ctrl+C 优雅关服。
- **export templates 安装复用批 2 信任链**(tpz 同为官方 GitHub releases 资产:域名白名单/SHA512 同源/失败审计);安装位置 `export_templates/<ver>.stable/`(模板文件直接位于版本目录下,无中间层——本机 4.6.2 结构为证);**web 模板检测双形态**(≤4.5 裸 wasm / 4.6+ web_release.zip)。
- **零依赖静态服务器** `src/cli/web-server.ts`:仅绑定 127.0.0.1;路径穿越防护(decode 后校验绝对路径/`..`/盘符/反斜杠/normalize 越界全拒);MIME 表(html/wasm/pck/js/png/svg/woff2 等);405/404/403 语义;目录自动落 index.html。
- **真机端到端四连修(Windows + Godot 4.7.2)**:①官方 tpz 是 **zip64**——zip reader 补 EOCD64 locator/记录 + CD 条目 zip64 extra field(带往返测试);②1GB 下载在 787MB 处被远端断连——downloadWithProgress 加 **Range 断点续传**(3 次指数退避,GitHub assets 支持 206);③导出器不建输出目录——预建 build/web;④**tuning CSV 被 Godot 当翻译表 import**(生成损坏 .translation)——模板结构改为 `tuning-src/`(含 .gdignore,CSV 调参源不进 import)+ `tuning/`(仅 .tres 供运行时 load),三模板四件套/注册表/测试/GDD 工作流同步。
- **真机验证**:templates 下载(断点续传生效)→ 安装(层级正确)→ `EXPORT OK`(2048 模板 build/web 产物齐:index.html/wasm/pck/worklet)→ serve:curl **200×3**(html text/html、wasm application/wasm、pck octet-stream)+ **403×2**(穿越与编码穿越)。
- 测试 +11(web-export.test.ts 10 + zip64 往返 1;含 raw-path 穿越负向——**%2e%2e 会被规范 URL 客户端消段,防护针对 raw 客户端**,测试用 {path} 形态直发原始串实证);README/README.en(roadmap「浏览器试玩」转已支持);零 GD 改动、不新增 MCP 工具。

### Added — 小白一条龙批 4a:demo GIF(spec B-1 处置落地)

- **CLI `gif <project>` 子命令**(router 加路由):`--fps`(1-10,默认 4)/`--seconds`(1-30,默认 8)/`--keys`(逗号分隔小写键名,默认方向键循环;breakout 用 `--keys left,right`)/`--seed`(按键取样顺序,Node 侧 LCG 派生,不依赖游戏 RNG)/`--out`(默认项目内 `dist/demo.gif`;**项目外路径 y/N 确认门**,实测非 TTY 自动拒)。
- **链路**:装 bridge → 起游戏(wait_for_bridge)→ 循环:send_input_sequence 按键时间线(直播模式)+ wall 定时(1000/fps ms)→ take_screenshot → `resolveGameDataPath` 取本机 PNG → pngjs 解码 → 编码落盘;teardown 停游戏。**frozen+playtest.step 通道被实测否决**(「game is frozen; unfreeze before stepping」)——demo GIF 无帧级确定性诉求,直播模式 + wall 定时即 spec B-1 的「低频截图循环」。
- **零依赖 GIF89a 编码器**(`src/cli/gif-encoder.ts`):合并帧量化——unique 色 ≤256 **精确直通**(零量化误差,色块游戏常态命中)/ >256 中位切分;GIF 变体 LZW(可变码长 9-12、字典 4096 满发 CLEAR 重置、LSB-first、255 子块);Netscape 无限循环 + GCE 延时。位宽增长时机 = 分配前 `nextCode===1<<bits`(omggif 对齐,早/晚一位都会位流错位——实测踩过)。
- **生产级解码器** `decodeGifFrames`(首帧 diff 验证用;与测试内独立解码器**分开实现**保留锚定独立性)。
- **验证(Windows + Godot 4.7.2)**:三模板真机各出 32 帧 1280×720 GIF(2048 387KB/28 相邻帧变化、snake 260KB、breakout 204KB);**首帧像素 diff PASS**(GIF 首帧 vs 录制源 PNG:超 8/255 差异像素 0.000%、最大通道差 1);单测 7 用例(**测试内自写独立 GIF-LZW 解码器**做编码往返锚定:2/16/256 色 × 多尺寸、200K 像素 4096 重置、精确直通 RGB 全等、结构断言)。
- README/README.en 小白叙事 GIF 段(roadmap「demo GIF」移已支持);plan `docs/superpowers/plans/2026-08-20-xiaobai-batch4a-demo-gif.md`;零 GD 改动(不动 addons,无 check:gdscript 触发)、不新增 MCP 工具(零版本门禁)。

### Added — 小白一条龙批 3:可玩模板库第一期(2048/贪吃蛇/打砖块;spec 未决项 3 选型裁定)

- **CLI `init <name> --template=2048|snake|breakout`**(原 `--template` 死参数赋予真实语义):一条命令落地**可玩**游戏项目四件套——①可玩 demo(`main.tscn` + scripts,色块程序化占位美术,零外部资产);②GDD(`design/gdd/<slug>.md`,8 段过自家 `validate_gdd` 零 error,自产自销;路径与 CCGS `design/gdd/` 惯例互通);③qa 确定性套件(`qa/<slug>.qa.md`,freeze+send_input_sequence 帧定时时间线+step_until 结构化条件+node_state 断言);④调参表(`tuning/<slug>.csv` + 首发 `.tres`,Custom Resource 运行时加载;改表→`csv_to_resources` 重导→重启生效)。
- **资产形态**:独立散文件 `src/game-templates/<slug>/`(7 文件/模板;GDScript 保持原样可被语法校验)+ 新构建拷贝脚本 `scripts/copy-game-templates.mjs` + npm files 扩展 `build/game-templates/**`;注册表 `src/cli/game-templates.ts`(开发态 src/npm 态 build 探测式定位)。
- **真机验证(Windows + Godot 4.7.2,零编辑器预打开)**:三模板游戏启动零 parse error;qa **2048 两跑 6/6 PASSED + `qa diff` NO_STATUS_CHANGE 零回归**(AC-2 确定性)、snake 两跑 7/7 + 零回归、breakout 三连跑 6/6 + 零回归。
- **可玩性工程要点**:输入用运行时注册 action + `Input.is_action_just_pressed`(demo 探针实证模式,bridge 注入 key 设 physical_keycode 可触发);config 用动态字段访问(`cfg.get(...)`)——零编辑器预打开的新项目没有 `global_script_class_cache`,`class_name` 静态引用会 parse error;随机全用全局 RNG(`playtest.seed` 可锁)。
- **测试方法论发现**:freeze 只锁「现在」不锁「过去」——游戏启动到 freeze 间自然帧数存在进程级漂移,**绝对终态断言**(breakout 的 lives)对此敏感需 tolerance,输入驱动型状态(2048 moves/snake steps)天然免疫;breakout lives 断言带 tolerance 1 并在套件注释说明。另:qa 首跑冷启动(资源首 import)可能超 bridge 15s 窗口,预热后稳定。
- **测试**:15 新用例(it.each 参数化,实测 `npx vitest run test/game-templates.test.ts` 15 passed;注册表/文件实存/GDD 过校验器×3/qa JSON 契约×3/CSV↔tres 数值等价×3/init 落地);不新增 MCP 工具 → 不触发 matrix/check:budget/版本硬门禁。
- README/README.en 小白叙事加模板段(「内置可玩模板库」从 roadmap 转已支持);plan `docs/superpowers/plans/2026-08-20-xiaobai-batch3-game-templates.md`。

- **第三方审查处置**(SHIPPED WITH NITS→SHIPPED,报告 `docs/reviews/2026-08-20-xiaobai-batch3.md`):**B-1 已修**——init 未知模板显式报错列出可用项(原静默降级空骨架,plan 验收点「测试测错层」被审查抓出,补 init 层测试);N-1 four_probability 反语义改名 two_probability(四件套全链);N-2 GDD 钳制描述对齐实现 + snake initial_length 钳上限 n/2;N-3 breakout GDD AC 与 qa 断言面对齐 + AC-2 加输入驱动限定;N-4/N-5 代码残留与笔误。处置后复验:16/16 单测 + 三模板真机 qa 全绿(6/7/6)+ 全量 6055 passed。
### Added — 小白一条龙批 2:Godot 自动安装 + 通用官方资产下载基建(近零依赖,仅 Node 内置)

- **CLI `install [tag]` 子命令 + `setup` 缺失引导**:`npx godot-mcp-enhanced install`(默认 latest stable,`GODOT_MCP_INSTALL_TAG` 可 pin;版本 tag 白名单 `/^\d+\.\d+\.\d+-stable$/`);`setup` 检测不到 Godot 时 TTY 交互 y/N 引导安装(非 TTY 保持 exit 1 指引,不阻塞 CI)。Windows 真机手测:4.7.2-stable 全链路 15.1s(下载 SUMS+86MB zip→SHA512 校验→解压→执行位修复→validate 回读自检→登记→审计),`doctor` 确认发现新装二进制。
- **下载信任链(安全子系统)**:域名硬编码白名单(github.com / objects.githubusercontent.com / api.github.com,https 强制);**SHA512 与二进制同 release 同信道**——官方 releases 自带 `SHA512-SUMS.txt`(33 条覆盖全部二进制资产;spec 未决项 1 实测结论:官方不提供独立 SHA256,提供同源 SHA512,信任根=域名白名单,无跨信道假设);校验失败即删不留半成品;流式下载/流式哈希(60MB 级不整读)。
- **白名单架构改造(spec B-3 处置)**:`~/.godot-mcp/godot-paths.json` 机器级登记文件——`isGodotPathAllowed` 优先级链 UNRESTRICTED 旁路 → env 设了即用(显式用户意图)→ config(CLI install 登记路径视为可信)→ 两者皆无 back-compat 放行(签名校验兜底不变);config 写入方唯一(CLI install 用户确认后),**AI/MCP 链路无写入口**,不是 AI 可扩大的信任面;`findGodot` 搜索链接入 config 候选(优先于 PATH)。真机实测新语义:登记后旧 `GODOT_PATH` 指向路径被 config 白名单拦截、登记路径放行——行为正确,收紧提示已写进 install 输出与 README 环境变量表。
- **自写零依赖 zip reader**(`src/cli/zip-extract.ts`,store+deflate,zip64/加密不需要):**系统 tar 方案被真机手测双杀**——Linux GNU tar 不支持 zip 格式;Windows(Git Bash)GNU tar 把 `C:\...` 绝对路径当 host:path 远程语法("Cannot connect to C:")。条目名路径穿越防护(绝对路径/盘符/`..` 段 → 整包拒绝,负向测试覆盖);完整性由外层 SHA512 保证,内层 CRC 不重复校验。
- **机器级审计**:`~/.godot-mcp/machine-audit.jsonl`(install 成功/失败均记;复用 `AuditEntry`+appendFile 原子追加模式;`details` 类型加 index string 自由载荷)。
- **export templates 基建就绪**:下载/哈希/审计链资产名参数化(`buildReleaseUrls(tag, assetTemplate)` + `downloadWithProgress`),tpz 的解压消费留批 4b 复用。
- **测试**:40 新用例(实测 `grep -c "  it("` → 11+29):白名单优先级链 5/读写容错 5/搜索链护栏 1/URL 域名与 tag 白名单 9/平台映射 2/SUMS 解析 4/流式哈希 1/校验失败即删 2/mock fetch 下载 3/pin tag 2/机器审计 1/zip 解压 3(含路径穿越负向)/CLI 确认非 TTY 1/穿越负向多形态 1;fixture 代码自生成(不提交二进制,遵循 pngjs globalSetup 惯例)。
- **文档**:THREAT_MODEL 新增 §2.1.1(下载信任链+config 写入方唯一+行为变化);README/README.en 小白叙事 install 段(「零预装自动安装」从 roadmap 挪入已支持)+ 环境变量表 ALLOWED 回落语义 + GODOT_MCP_INSTALL_TAG。
- 本批不动 MCP 工具清单/规则模板/`addons/`,不触发 matrix、check:budget 与版本硬门禁。

### Added — 小白一条龙批 1:分发/声量(路线图 spec `docs/superpowers/specs/2026-08-20-xiaobai-onestop-roadmap-design.md` 随本批入库;近零代码,纯文档)

- **CCGS 集成指南** `docs/guides/ccgs-integration.md`(新目录 `docs/guides/`):面向 Claude Code Game Studios 存量用户的实战指南——互补性实测(49 agents/73 skills/24225★ 均附核查命令;全 `.claude/` grep "mcp" 零命中、`/playtest-report` 为模板生成器)、三关节点验证工作流(写码后 `run_and_verify`+`validate_scripts` → `qa run` 真跑断言 → `verify_delivery` 交付门禁)、GDD 8 段逐字同源对照表(`validate_gdd` 精确匹配 `^## <段名>$`,个别 `## Tuning` 变体判 missing 的注意项)、CCGS skill → 本项目工具动作对照 7 条、非 Claude Code 客户端触达说明;适配上游 v1.0.0 现状(最后推送 2026-05-21 实测,不承诺上游配合)。README/README.en 致谢节挂指南入口。
- **README 小白叙事节(中英双版)**「小白上手:不用打开 Godot 编辑器也能做游戏」:五步旅程(说需求→看效果→迭代→验收→undo 兜底)**只写已真能做的**(create_project/quick_scene/write_script/run_and_verify/capture_screenshot/edit_script+validate_scripts/qa+playtest.seed/verify_delivery/undo);GIF/Web 分享、自动装 Godot、模板库、wizard 明确标注「路线图,当前版本尚未支持」(spec B-1/B-2 审查约束:批 4a/4b 落地前不得写成已支持)。
- **undo 口径统一(spec 审查 N-2 处置)**:README/README.en 的 editor undo 叙事从「8 命令模块 45 处」修正为「10 生产命令文件 53 处 `create_action` 注册」(递归含 `commands/asset/` 子目录,核查命令随文 `grep -rc ... | grep -v ":0"`,2026-08-20 实测 7+4+6+1+14+7+5+1+3+5=53);护城河报告 N1(确定性分级)叙事已随 0.32.8 落地,本批无重复改动。
- **赞助入口(C-3)待输入**:GitHub Sponsors 经实测**未开通**(profile 无 Sponsors 标签,2026-08-20),BMAC/ko-fi 账号未提供——按「不编造占位符」红线不落无效链接的 FUNDING.yml;待用户提供赞助平台账号后一行 `.github/FUNDING.yml` + 一行 README 徽章即可补齐。
- 本批不动工具清单/规则模板/`addons/`,不触发 matrix、check:budget 与版本硬门禁。

### Added — Godot 4.7.x 适配批(4.7.1/4.7.2 维护版正式发布跟进;两版官方声明零 API 不兼容)

- **cpp scaffold 支持 `godot_version=4.7`**:枚举扩为 `4.4–4.7`,默认 4.7。godot-cpp 自 v10(独立版本号,master 分支)起不再发布 `godot-{ver}-stable` ref,故分轨——4.6/4.7 生成 `git clone`(master)+ SConstruct 显式 `{"api_version": "{ver}"}`(官方推荐,防 master 默认 target 漂移);4.4/4.5 保持旧 `godot-{ver}-stable` 分支。clone 命令收敛为 `godotCppCloneCommand()` 单一来源(README 模板与工具返回值共用)。
- 逐模板真验证:`TEMPLATES`(11)+架构模板(4)的 `generate({})` 产物在 **Godot 4.7.2** `--check-only` 独立编译 13/14 过(T003 混合粘贴片段/A002 模式骨架经 4.6.3 对照行为逐字一致定性),`verifiedGodotVersion` 全量升 4.7、`lastVerified` 2026-08-19;4.7 唯一 GDScript breaking(accessibility,L025)不涉及。

### Fixed

- **cpp scaffold 4.6 选项先行 bug**:原模板生成 `git clone -b godot-4.6-stable ...`,该分支/tag 在 godotengine/godot-cpp 不存在(2026-08-19 GitHub API 实测:分支仅 4.0–4.5),用户照 README 执行必失败——随分轨改造一并修复。
- **T010(state_machine_simple)产物永远编不过**:match 分支生成裸枚举标识符(如 `IDLE:`),缺 `State.` 前缀,Godot 4.6.3/4.7.2 双版本 `--check-only` 均报 "Identifier not declared"(历史 bug,原 `verified 4.6` 从未独立编译验证);修复为 `State.IDLE:` 形态并补测试断言。

### Changed

- **CI Godot 矩阵 4.7.1 → 4.7.2**(`ci.yml` godot-matrix + `editor-e2e.yml`):本地 Godot 4.7.2 实测 `check:gdscript` errors=0 + 模板验证全绿后才切;4.7.2 Linux asset URL 经 GitHub API 核实存在。
- `create_project`/CI 模板默认 `godot_version` `4.4`→`4.7`(与 README "已测试 4.7" 口径一致)。
- `gdscript-lint` `godot_target` `4.6`→`4.7`,与 `docs/api/extension_api.json`(已 4.7.stable 快照)恢复一致;回归登记 `api-db-version-stale` 移 FIXED(135/8 计数同步,detect 查 4.6 残留防回退)。

### Fixed — 反馈批次处理（bridge 多实例劫持 / mcp_bridge.gd 工作区污染 / headless save_scene 抹 uid / run_tests GUT 9.6 兼容）

**Bridge 多实例端口劫持根治（2026-08-19 反馈）**
- GD 侧（`src/scripts/mcp_bridge.gd`）：listen 前主动 connect 探测端口占用（Windows 下两个进程 bind 同一端口可能都"成功"，流量实际都到先占实例——listen 错误码测不出），被占自动递增避让（9081→9090）；env `GODOT_MCP_BRIDGE_PORT` 可设起点；端口全失败的 warning 附 Windows 保留端口段（`netsh ... excludedportrange`）排查提示；ping 响应新增 `pid`/`project` 实例指纹（连错实例一眼可辨）。
- 实例 registry 升级双写：machine-level（`~/.godot-mcp/instances/`，MCP server 解析源）+ project-level（原有）。
- TS 侧（`src/tools/game-bridge.ts`）：新增 `resolveBridgePort`——按 projectPath 匹配最新存活心跳条目（capabilities 过滤 server 自注册条目，>5min 无心跳的超龄条目忽略）解析实际端口，连接/auth 探测/secret 路径全链路接入；registry 不可读时回落 9081（旧版 GD 完全兼容）。
- 双实例 e2e 验证：两实例 9081/9082 各自 auth+ping 通，pid 指纹可区分。

**mcp_bridge.gd 工作区污染守卫（2026-08-18 反馈）**
- `game_bridge_install`：目标 `mcp_bridge.gd` 内容与工具自带版本不同（项目自管/git tracked + 本地修改）时**不覆盖**（保留用户版本并在响应中说明）；一致才覆盖刷新。
- `game_bridge_uninstall`：内容不同时**不删除**（只清 autoload 注册）；自带 bundled 脚本缺失（工具安装损坏，无法证明托管）时同样保守不删（增量复审 N-5 收紧）；uninstall 同时清理全部端口的 secret 文件（避让端口残留）。

**headless 场景写盘保留 uid（2026-07-19 反馈）**
- `_save_atomic` 新增 `preserve_uids_from` 参数：save 后按原文快照文本回填 `[gd_scene]` header uid 与 `[ext_resource]` uid（按 path 匹配、已有不覆盖、失败不阻断 save）。根因：`pack()` 新建 PackedScene 的 uid 为空（ResourceSaver 便不写 `uid=`）、ext uid 依赖 ResourceUID 注册表（headless 未 import 缺失）；Resource 无公开 uid 属性（4.6.3 实测），文本回填是唯一兼容 4.5-4.7 的修法。
- `save_scene`/`add_node`/`edit_node`/`batch_add_nodes`/`load_sprite` 传原路径；`create_scene`（新文件）/`resave_resources`（语义=重生成）不传。
- e2e 验证（Godot 4.6.3）：修前 header+ext uid 全丢 → 修后全保留；`edit_node` 属性持久化与 `batch_add_nodes` res:// 资源绑定（ExtResource 落盘）同轮验证通过。

**runtime 工具**
- `run_tests` 新增 `quit_flag` 参数（`gquit`/`gexit`，默认 `gquit` 保持兼容）——GUT 9.6+ 移除 `-gquit`（报 `Unknown arguments`）时切 `gexit`（2026-07-04 反馈）。
- `run_project` 的 `timeout` schema 描述补强：明示冷启动 >30s 项目可传大值（自 0.24 起 `computeRunTimeout` 已无上限，仅下限 5）与 `wait_for_bridge` 自动 `max(bridge_timeout+10, timeout)` 语义（2026-08-14 反馈）。

### Added — scene_commit 新增 TileSet 资源层配置 9 op(14 个 Godot MCP 竞品中首创,physics/navigation/custom data 三层全可编程,消除「AI 铺瓦片后必须手动配置层」断点)

**碰撞(physics)**
- **`tileset_physics_layer_add`**:向外部 `.tres` TileSet 添加 physics layer,可选 `collision_layer`/`collision_mask` 位掩码,上报新 layer_id。
- **`tile_collision_set`**:为 atlas 瓦片配置碰撞多边形——`shape:"rect"` 全格四点(运行时由 `tile_size` 生成,等价编辑器按 F);`shape:"polygon"` 自定义 `{x,y}[]` 点集;可选 `one_way` 单向碰撞。
- **`tileset_physics_layer_set`**:修改既有物理层位掩码(不必 remove+add 丢数据)。
- **`tileset_physics_layer_remove`** / **`tile_collision_clear`**:对称删除/清空。

**导航(navigation)**
- **`tileset_navigation_layer_add`**:加导航层(可选位掩码),配 nav 工具族形成「AI 铺瓦片+配导航→寻路」闭环。
- **`tile_navigation_set`**:per-tile 导航多边形(rect/polygon);注意与 collision 的 API 不对称——引擎侧是对象级 `set_navigation_polygon(layer, NavigationPolygon)`,生成器构造 `vertices + add_polygon(索引)`。

**自定义数据(custom data)**
- **`tileset_custom_data_layer_add`**:加自定义数据层(`name` + 可选 `type`:int/float/bool/string/color/vector2)——per-tile 玩法元数据(伤害值/摩擦系数等)。
- **`tile_custom_data_set`**:per-tile 写入数据值(`set_custom_data_by_layer_id`)。

**基础设施与安全**
- per-tile 守卫链(资源→source→TileSetAtlasSource→`has_tile`→layer 越界→TileData null)四 op 共用(`tileGuardChain` helper),全结构化报错不崩溃;保存分支对被改 `.tres`(去重)逐个 tmp+rename 原子写(`_save_resource` helper),纯节点 commit 生成物零变化(测试锁定)。
- 安全分层:生成器层浅校验(`res://` 前缀 + 明文 `..` 段拒绝,`TILESET_RESOURCE_OPS` 9 op 全覆盖)+ handler 层对已存在 `.tres` 的 `resolveWithinRoot` realpath 纵深(URL 编码 `%2e%2e` 绕过浅校验的形态被兜底拦截,负向测试含扩展批 op 接线判别);不存在的路径放行至 GD 侧 "TileSet resource not found" 守卫(无覆写面)。
- schema 描述经 token 预算约束压缩(6000B 阈值内),points 逐项校验由运行时 F-5 守卫承担。
- 端到端 Godot 4.6.3 实测:11 op 序列全链(physics 双 add→nav add→cdata add→双 collision set→nav set→cdata set→physics set→clear→remove)+ 重载断言 12 项(含 `V_nav_poly` 四点/`V_cdata_value=12.5`/clear 后 polys=0)+ 负向 3 类结构化报错;**证据归档** `docs/reviews/2026-08-19-tileset-collision-ops-e2e-evidence.md`(COMMIT_RESULT 原文,补首批审查"端到端不留痕"教训)。
- 端到端另修正两处文档与实现偏差:`PackedVector2Array` 构造器只接受 Array;`has_tile` 实收 1 参。
- MVP 边界:排除内嵌 TileSet(subresource 链路复杂,`tileset_assign` 已确立外部 `.tres` 模式)。

## [0.32.7] - 2026-08-20

### Added — 分发优先批（竞品横扫行动:P0-2 configure / P1-1 UID / P1-2 翻译 / 新 resources 组）

- **`skills` 子命令 + skills 分发（P2-2,对标 godogen 分流路线）**:`build:skills` 双输出（.claude/skills/ 仓库自用 + 顶层 skills/ 分发源,后者进 npm files）;`godot-mcp-enhanced skills [list|install]` 一条命令把打包的 6 个 Claude Code skills（godot-router 路由器/godot-mcp-safe-edit 安全编辑/godot-mcp-verify-loop 验证闭环/godot-mcp-bridge-e2e/screenshot-verify 截图留证/godot-tween-taste Tween 审计）装入 `~/.claude/skills/`,`--target <目录>` 装项目级、`--force` 覆盖、幂等 skip。安装摩擦低于手工 MCP 配置（对标 godogen 5.5k★ 分流验证的"安装摩擦是分发核心变量"）。load_skill 生态复用度评估:打包 skills/ 目录（SKILL.md 子目录结构）可直接经 `GODOT_SKILL_LIBRARIES` 注册为 load_skill 库（其 walkMd 递归扫 .md,格式天然兼容）,无需额外适配。

- **`configure <client>` 一键配置子命令（P0-2）**：定向配置单个 AI 客户端，替代手工 docs/使用指南-Warp.md。`--list` 列出全部支持客户端与安装/配置状态；`--force` 越过未检测闸与幂等跳过（客户端装在非默认位置/提前预置配置）；客户端名归一化匹配（"claude-code" ≡ "Claude Code" ≡ "CLAUDE CODE"）。`setup` 的 `detectMcpCommand` 导出共用。
- **Warp 适配器（第 14 客户端）**：写 `<项目>/.warp/.mcp.json`（project scope），`working_directory` 显式设为项目根（使用指南-Warp §5 最大坑：Warp spawn 的 cwd 默认不是 Godot 项目，resolveProjectPath 每次 WARN）；配置后提示 Warp 项目级审批闸步骤；env 白名单保留/损坏 JSON 备份/原子写+mode 保持对齐其他 13 adapter。
- **`uid` 工具（P1-1,4 action,Godot 4.4+ 文件 UID 管理）**:`uid_scan` 全量扫描（缺 .uid 资源 + 孤儿 .uid）/`uid_get` 查询（批量）/`uid_set` 写 .uid（指定 uid、按路径确定性生成 `ResourceUID.create_id_for_path` 与编辑器一致、`fix_missing` 批量修复）/`uid_check_refs` 悬空 `uid://` 引用检测。主数据源为文件系统 .uid（非 headless 下可能过期/缺失的 uid_cache.bin）；脚本走 `executeGdscriptTrusted`（工具自生成 + TS 侧 uid 正则/sanitizeResPath/extensions 白名单校验,对齐 data-import/material-ops 模式）。真机 Godot 4.6.3 全链验证（scan 识别缺失/孤儿 → set 生成 → get 读回 → fix_missing 幂等 → check_refs 抓悬空引用）。
- **`translation` 工具（P1-2,3 action,翻译文件管理,纯 TS）**:`translation_read` 读 CSV（Godot 国际化表格）/PO（gettext,含多行 msgid/msgstr 与 Language header）条目（limit 截断防大文件撑爆上下文）/`translation_write` 写 Godot 兼容 CSV（RFC 4180 转义:逗号/引号/换行;原子写）/`translation_register` 把 .translation/.po 注册进 project.godot `internationalization/locale/translations`（合并去重/幂等/`remove=true` 反向移除;csv 拒绝——CSV→.translation 编译属编辑器导入器职责,诚实边界）。全部文件 IO 过 `resolveWithinRoot` 白名单 + 负向测试（路径遍历/幽灵文件/坏扩展/坏语言码）。
- **TOOL_GROUPS 新增 `resources` 组**（uid + translation,无 editor/bridge 依赖）;工具总数 43→45、action 241→248（read 124/write 98/destructive 10/process 16,matrix 实测）,README/README.en/manifest/server.json/distribution/migration/规则双副本 24 处计数同步。

## [0.32.6] - 2026-08-19

### Added — tilemap 支持可选 scene_path(对任意场景操作,不再局限主场景;PR#36 外部贡献集成)

- **`tilemap` 八个 action 新增可选 `scene_path`**:传入时用 `_mcp_load_scene()` 加载指定场景、`_mcp_get_scene_node()` 在其中解析节点(自动剥离 `root/` 前缀与场景根节点名,`"root/Ground"`/`"Ground"`/`"TrackA/Ground"` 均可);省略时生成脚本逐字节不变(仍 `_mcp_load_main_scene()` + `_mcp_get_node()`,有测试锁定)。此前八个生成器一律硬编码加载 `application/run/main_scene`——主场景是菜单的项目(常见布局)无论怎么写 `node_path` 都只拿到 `TILEMAP_NOT_FOUND`,报错形态还误导排查方向。
- `scene_path` 经 `resolveWithinRoot(normalizeUserProjectPath(...))` 白名单归一(同 ui 工具),越界 → INVALID_PARAMS;九处重复 preamble 收敛为 `scenePreamble` helper。
- 集成对齐(基于 0.32.1 时代 fork 基底):转义按债务批约定对齐 escapeForGdLiteral;handler 越界映射 INVALID_PARAMS + `../` 逃逸负向测试;matrix 重生成。作者 @thefireKS 在真 Godot 4.6.2 项目端到端验证(575 cells 解码)。

## [0.32.5] - 2026-08-19

### Fixed — 债务清理批

- **screenshot_capture 空白检测采样退化修复**：`screenshot_capture.gd` 步进采样在整除视口上退化为最左单列（step 精确整除时采样点全落同列）→ 换 10×10 网格分层采样；screenshot 工具族 800×600 类视口不再误报 BLANK hint；GD 真跑回归测试含「左列均匀 + 其余噪声」铁证用例（该输入下旧算法必假报 BLANK、新算法正确放行）。
- **gdEscape→escapeForGdLiteral 转义类闭类（三批 + 终审 fix wave）**：按上下文语义分流——① 三变量名上下文 22 文件（标识符位禁 `%`）；② 路径类变体 + test-framework 混合上下文拆分（`_path_escape` 等中间层）；③ 四处任意值类（expected/emit args/JSON payload）。效果口径：按三波口径闭类（路径类全量 + 四处任意值类），闭类口径内含 `%` 的路径与值不再被双写（`gdEscape` 会把 `%` 转义成 `%%`，字面量上下文属误伤）——非全量清零声明。终审 fix wave 复查又修 4 处漏网任意值类（ik `target_nodepath` / assertions `expected`+`desc` / ui-draw `draw_string` 渲染文本，各补含 `%` 回归双断言）；值域受限低频残留与待审点另列挂账（见下「转义残留清单」）；唯一 `%` 格式串上下文（test-framework:176）维持 `gdEscape`。
- **PR-4 终审 Minor 清账**：M-1 uiErrorMapper 断言强化 / M-2 mock 死键清理 / M-5 标点修正；M-3 已随 PR#37 CI 修复消解，不再重复处理。**M-4 决策注记：executor timeout 30s 维持**——单 spawn 实测 2935ms 余量 ~10x，不随双倍工作量调整。
- **README 正文口径三处修复**：235→241×2、36→43、205→241 + README.en 同款（116 行 200+→241 actions）。

### Changed

- **check-tool-count 防复发**：新增 4 个数字口径 pattern（覆盖「工具数/action 数」双类声明），防护面 20→24 处。
- **spec §10.5 两决策输入落答**（实验数据 2026-08-18，生产路径 genUiImportSingleScript 真跑 4.7.1 实测）：flow FILL h=39 根因 = Holder 外层 Panel 比例锚点 float32 残差（anchor_top=100/720=0.138888895511627）→ 容器实测 h=39.9999923706055 + HBoxContainer 给 FILL 子的高度整数截断 floor(39.9999924)=39（位置保留浮点残差 y=100.0000076）；dh=+7 为系统性 FILL 拉伸非噪声，修正渠道维持开放（原型侧等高输入或后续翻译规则垂直映射）。flow 容差**维持 2**——系统性偏差是 flow_verify 的价值（如实红），加宽容差只会隐藏；1px 锚点截断噪声成分已在 2px 内。集成测试注释同步根因指针（`test/integration/ui-import-integration.test.ts`）。
- **挂账移交（转义残留清单，单一合并）**：① 值域受限低频值类残留（`node-3d-ops:58`/`ui-theme:33`/`audio-ops:82`，值域实际不含 `%`，终审裁定挂账不扩本批）；② `valueToGd` 序列化器全消费点审计；③ test-framework `property`/`signalName`/`methodName` 三点转义上下文归类——本批未动（① 值域受限、②③ 超出小批范围），留后续批。

## [0.32.4] - 2026-08-18

### Changed — 原型翻译层单 spawn 合成（ui_import_prototype 内部链，PR-4）

- **单进程优化**：`ui_import_prototype` 内部链 build→persist→reload→measure 由两次 Godot spawn（首版实测 ~6s）合成单 spawn（新独立脚本模板 `src/tools/ui/ui-import-single.ts`；二轮审阅 N-2 拍板：不扩 ui-measure、不动共享 `_mcp_load_scene`）；reload 用 `ResourceLoader.load(path, "", ResourceLoader.CACHE_MODE_IGNORE)` 绕过 ResourceCache——同进程裸 load 二载命中缓存旧实例 → verify 全红（spec §6 B-1）；「篡改磁盘后 reload 测出差异」断言（换 Hacked 场景/垃圾内容两例集成用例）证明 reload 真读磁盘；reload 失败错误内嵌「build 已持久化，可重跑 ui_measure_layout」恢复语义（persist 先于 measure 既有顺序保持）；实测耗时 2935ms（RTS 23 节点一次调用；两次 spawn 历史基线 ~6s，降约 51%）。capture 不并入（`ui_pixel_verify` 保持独立调用）。
- **规则双副本措辞精确化（PR-3 终审 M-1/M-2/M-7）**：内缩公式补 `max(0,·)` 下限（短边<4 回落 0，防负内缩）；`alpha<1` → `alpha<0.999`（对齐代码窄界）；未映射控件采样预期红进规则文档（与 build_warnings 样式丢失警告互为印证）。

## [0.32.3] - 2026-08-18

### Added — 原型翻译层像素终验（ui_pixel_verify，PR-3）

- **`ui_pixel_verify` 像素终验**：ui 工具新 action——入参同 `ui_import_prototype`（geometry/geometry_path 二选一）+ 必填 `scene_path`（已构建场景，persist 产物）；窗口模式截图（Windows 专属，headless dummy renderer 空白）→ PNG 解码 → 每 bg 节点采样中心+四角内缩点（内缩 clamp `min(borderRadius+border.width, 短边/2−2)` 防圆角越界）→ 与目标色 0-255 空间 RGB 欧氏距离判定（中心容差 20、角点 60——2026-08-18 集成校准 css-card 真渲染 13 采样点 distance=0.0，零底噪零偏移，阈值维持初值）。采样跳过两类（诚实 skip 不伪装判定）：半透明 bg（alpha<0.999，合成后采样色≠bg_color）与 ProgressBar 系（type/value/fill 任一——fill+百分比文字覆盖 bg 渲染面，无可采样纯色区，bg 槽依赖 style_verify）；带 text 节点跳中心点（居中排版必踩文字像素，仅采 4 角）。BLANK 双条件拦截（stdout BLANK_DETECTED 且 PNG 全图 8x8 网格均匀色，两证据独立一致才拦——防 capture 层步进采样在部分视口退化单列的假拦）；PNG 中间产物临时落 `.godot/` 且失败路径 try/finally 清理；PNG/viewport 尺寸不一致时线性缩放采样坐标。定位**终验**——几何 layout_verify + style_verify 全绿后才跑一次（每次 capture 窗口模式弹窗+秒级耗时）。`actionRisks: write`；action 计数 240→241（规则文档双侧+单测同步）。

### Changed

- **半开区间采样修正**（集成首跑取证 F4）：rect 覆盖像素列 `[x, x+w)`、行 `[y, y+h)`——角点右/下分量取 `x+w−1−inset` / `y+h−1−inset`（否则 inset=0 时角点落覆盖区外一像素格、采到节点外背景，实测 css-card HpBar 角点 d=65.7 假红）；中心点 floor 到 0-indexed 像素格。
- **T5a 措辞修正**（4 处）：border 四边各异「以 style_verify 数值暴露」→ 准确语义——style_verify 期望/实测同源（同一翻译产出）恒绿暴露不了，真暴露渠道是 ui_pixel_verify 像素采样（规则双副本 + README v0.32.1 行 + CHANGELOG 0.32.1 段）。
- **T5c 孙层措辞精确化**（5 处）+ 七槽互指注释：「孙层为近似覆盖」→「孙层由 layout_verify 近似覆盖（非 flow_verify，期望相对输入父原点，容器排布后天然带偏移）」（规则双副本 + measure `_note` + 翻译器 B-2 warning + layout-diff 注释）；STYLEBOX_SLOTS（TS）与 measure 生成脚本 `_all_slots`（GD）双份硬编码加互指注释。

> [0.32.2] 2026-08-18 同日短命 bump（0.32.1→0.32.2→0.32.3 连续，pickaxe 7fce9e2/5c0b87d 证实），变更已并入 [0.32.3] 段；npm 无独立发布（versions 实测无此号）。

## [0.32.1] - 2026-08-18

### Added — 原型翻译层 verify 层（style_verify + flow_verify，PR-2）

- **style_verify（逐节点逐槽位逐属性 diff）**：`ui_import_prototype` 返回与 `ui_measure_layout`（expect_tree 时）新增 `style_verify: [{path, slot, field, target, actual, delta, ok}]`——measure 脚本按需读回（期望清单 ∪ `has_theme_stylebox_override` 并集，期望清单 TS 侧序列化内嵌防「override 没设上被静默架空」）`get_theme_stylebox(slot)` 生效值；非 StyleBoxFlat（如 Label 未 override 的 StyleBoxEmpty）以 type 红条目暴露；颜色容差 0.002（Color float32 精度）。
- **flow_verify（消解上轮 B-2 盲区）**：`TranslateResult` 产出 `flow_expect`（flow 直接子节点最终树路径 + 输入视口绝对 rect，合成根改名后实际名字），import 链与 measure 实测 global rect 直接 diff → `flow_verify: [{path, target, actual, delta, ok}]`；B-2 补偿防线从「screenshot diff 兜底」升级为数字清单；孙层维持近似覆盖（防系统性偏差噪声）。
- **validate 层补强（PR-1 终审 M-2/M-5）**：`bg_color`/`border_color` 四元 number 数组对称校验；`corner_radius` 布尔/null/数组显式拒（原先静默当 0）。
- **fill-only 灰底 warning（PR-1 终审顺手项 3/4）**：显式 Panel/推断布局壳 fill-only（无 bg/border）时声明将以默认主题灰底渲染（透明壳被 fill 输入阻断）；fill+bg 场景不误报。
- **M-1 border 降级声明**：border 四边各异不单独 warning（生产者仅取 top；该差异 style_verify 同源恒绿暴露不了，真暴露渠道为 0.32.3 的 ui_pixel_verify 像素采样），规则双副本显式声明。

## [0.32.0] - 2026-08-17

### Changed — 原型翻译层 StyleBox 通道（bg/fill/borderRadius/border → StyleBoxFlat，PR-1，bg 为 BREAKING）

- **样式翻译从 modulate 近似染色迁移到真 StyleBoxFlat（BREAKING）**：`ui_import_prototype` 的 `bg` 不再产 `modulate` 近似染色（warning 声明偏差的旧行为移除），与新增 `fill`/`borderRadius`/`border` 三字段统一翻译为 StyleBoxFlat override——经 `add_theme_stylebox_override` API 写入（落盘属性名 `theme_override_styles/<slot>`；`node.set()` 该路径 pack 落盘会丢 override，勿手写）。槽位映射：Panel→panel、ProgressBar→background+fill、Button/Label→normal；其余控件 warning+忽略；bg 缺省而 border/radius 存在→`draw_center=false` 保 CSS 透明底。
- **类型层**：StyleBoxSlot 七值白名单 + StyleBoxFlatSpec 校验（`src/tools/ui/types.ts` 类型 + `src/tools/ui/ui-layout.ts` validateUiNodeSpec 校验层）；`UiNodeSpec.styleboxes` 使 `ui_build_layout` 手写树同样可挂 StyleBoxFlat override。
- **GD 生成器**：StyleBoxFlat 构造块 `_sb_N`（1-based 专属计数防同名 var）；`draw_center` 布尔校验（堵 GD 注入向量，审查 I-1）。
- **规则 7 钳制预警恢复无条件（实测推翻条件化）**：实测 Godot 4.7.1 rect.h=16 时无 override→27、bg-only→23、fill-only→27、bg+fill→23，全组合被钳——override 只改变钳制值不消除钳制，故 `rect.h < 27 → "will be clamped"` warning 无条件发出（具名常量 `PROGRESS_BAR_MIN_HEIGHT=27`）。
- **evaluate 取数脚本模板升级**：`toHex`（`#rrggbb` 丢 alpha）→ `toRgba`（`[r,g,b,a]` 0-1 数组保留 alpha；fg/bg 消费点改数组判定跳过浏览器默认黑）；循环体尾部追加三件套采集——`borderRadius`（四角统一 number 或 `{tl,tr,br,bl}`）/ `border`（CSS 四边不同时取 top 的 width+color）/ `fill`（`[data-fill]` 子元素背景，ProgressBar fill 槽色）。
- **规则双副本同步**：`godot-mcp-ui.md`（字段清单 +3 字段 / 翻译规则 StyleBox 槽位映射 / 引擎预警无条件表述 / evaluate 要点 toRgba / 模板本体）与 `godot-mcp-engine-quirks.md`（modulate 段「bg 走 StyleBoxFlat 通道」/ ProgressBar 27px 段无条件预警）↔ `rule-templates.ts` 镜像逐字同步，`STRICT=1 check:rules-sync` 绿（9 模板双向对账一致）。

## [0.31.4] - 2026-08-17

### Added — QA 断言四件套 + 应用级异步长跑（QA 深化 PR-1a/PR-1b）

- **qa 套件 4 新断言 + 4 控制步骤（PR-1a）**：`assert` enum 4→8（+`screenshot_diff`/`signal`/`errors`/`monitor`）；新增 `watch_start|stop`/`monitor_start|stop`（17 种步骤类型）。signal 按 GD `_jsonify` 后形态深比较（Vector2→{x,y}）计数区间；errors 以 setup 后 `next_seq` 锚点增量断言（默认排除 warning，旧 bridge 降级）；monitor 区间 + 单调四档；**B-2 取数铁律**——GD 侧事件满/node_lost 自动置 inactive 后 poll 返空，断言取数 poll 优先 → 补 stop 取全量（不假红）；套件外订阅拒收 + 空缓存 `!== null` 判据（不假绿）。
- **runtime-assert `screenshot_diff` 真实现（PR-1a）**：NOT_IMPLEMENTED 占位 → 像素级对比（复用 `diffPngBuffers`，**差异容忍**语义，threshold 默认 0.12，修复原 0.85 相似度语义反转）；`max_diff_ratio`（默认 0.05）；evidence 染红图落 qa-reports（PASSED/FAILED 均回填）；导出供 qa 同源复用。
- **`qa run mode:'async'` 应用级异步长跑（PR-1b）**：立即返回 run_id 后台执行（化解客户端 ~60s 工具超时）；新增 `qa status`（轮询进度/列表）/`qa cancel`（步骤间生效，teardown 照常）action；run 注册表（SEP-1686 词汇，单 working 互斥 BUSY，TTL 惰性清扫，PR-2 tasks 层单一事实源）；`CANCELLED` 终态（优先于 FAILED）且不作 nightly 基线；close 优雅收尾进行中 run。
- **qa 工具描述重构**：descBytes 773→469（细节移入 schema 字段 description）。

- **MCP Tasks 协议层(2025-11-25 wire,PR-2)**:`tasks/get|list|cancel|result` 四协议 method(单 working 注册表直读,wire 五字段校验)+ `notifications/tasks/status` 终态通知(客户端 tasks 能力门控,best-effort)+ capabilities.tasks 细粒度声明;客户端声明 tasks 能力时 `qa run` 自动 async(`_meta.relatedTask` 回指,显式 mode 优先);`tasks/cancel` audit 留痕(B-3:免二次 elicitation);`@modelcontextprotocol/core` 提升直接依赖(pnpm/PnP 兼容);makeRunId 加随机后缀防同秒覆盖(M-7)+ RunRecord.error 失败原因透传(M-8)。

### Fixed
- **`evidence_path` 任意路径写入注入（PR-1a 终审 I-1，安全）**：内部参数可从 MCP args 注入（args-validator 未知字段允许）→ 前缀校验锁 qa-reports 目录内（含兄弟目录伪装防护）。
- **`assertNodeState` 嵌套 shape 失真（PR-1a e2e 发现的既有缺陷，PR-1b 修）**：真 bridge `get_node_properties` 返回 `{properties:{...}, node}`，原平铺取值致 actual 恒 undefined——双 shape 兼容（嵌套优先）。
- **skill-builder 过时文案**：screenshot-verify skill 清理 NOT_IMPLEMENTED/0.85 相似度残留。

## [0.31.3] - 2026-08-16

### Added — QA 编排收尾（v0.30 方向 B 收口：nightly diff + 录制集成 + 审查 NIT-7/8 处置）

- **`qa nightly <spec-dir>` CLI（夜间跑批）**：跑目录下全部 `*.json`/`*.md` spec，每套件自动与**上次同套件**结果 diff（按报告时间序查基线，首次运行跳过 diff），汇总回归/修复清单 + 退出码（任一套件 FAILED → 1）。`report.ts` 新增 `findPreviousReport`；`qa run` 响应补 `suite_name`/`project_path`。
- **`record_on_failure` 套件选项（失败自动留录制）**：setup 就绪后 `recording.start`，teardown（stop_project 杀游戏断 bridge 前）`recording.stop`；结果非 PASSED 时 events 落盘 `qa-reports/<run_id>-recording.json`（格式与 `recording_play` 的 events_json 兼容，可离线回放复现），成功丢弃。旧 bridge 无录制命令仅记 `teardown_warning` 降级不阻断（同 screenshot 降级哲学）。
- **CLI audit 留痕（v0.30 审查 NIT-7）**：`qa run`/`qa nightly` 直调 `handleTool` 不经 dispatcher 确认/审计门，CLI 层手动 `appendAuditLine`（best-effort），夜间跑批操作审计可追溯。
- **测试补全（v0.30 审查 NIT-8 收口）**：freeze/unfreeze/snapshot/restore 分支 + suite budget 耗尽路径 + record_on_failure 四场景（失败落盘含 recording.stop 先于 stop_project 顺序断言/成功不落盘/start 失败降级/默认关闭负例）+ nightly CLI 四场景（回归检出+汇总+exit 码/多套件无基线/spec 错误不中断/空目录）+ findPreviousReport。

### Fixed — 原型翻译层迭代小修批(2026-08-16 实施审查遗留 ①②⑤)

- **显式 `type:'Panel'` 无 bg 行为翻转无提示**:HTML div 默认透明而 Godot 默认 Panel 主题灰底 stylebox,渲染行为翻转(灰底可见)此前静默——翻译器补 declaration warning(建议补 bg 匹配原型或去掉 type 走推断透明壳),正负测试锁定。
- **`ui_import_prototype` 根级 diff 限制提示假阳性**:`parent_path` 尾斜杠变体(`root/`/`/root/`)与 `/root` 语义等价,字符串全等比较会多弹 warning——改归一化判定(去尾斜杠);场景根名(如 `/Main`)仍保守提示(原点对齐理论差异仍在)。
- **token budget totalSum warn 基线校准**:实测 86412B 超旧线 80KB 达 5.5%,按"覆盖率阈值持续超 4% 应上调"惯例上调至 90KB,消除长期恒 warn 噪声;error 120KB 硬线与单工具 desc warn(有意义的瘦身提醒)不动。

### Changed — 双副本内容一致性 STRICT 门禁(遗留 ③)

- **`.claude/rules/` ↔ `rule-templates.ts` 历史 drift 全量清零 + CI 启用 STRICT**:8/9 文件存在双向内容 drift(core 模板缺 13 行陷阱知识/bridge 模板缺 monitor/watch/UI 发现/manage_tools 四节与 10 条陷阱且示例节点路径用相对形态[GD 侧 `get_node_or_null` 从 autoload 解析,相对路径必失败]/recording 模板字段 `timestamp_ms`+`x,y` 与 GD 权威产物 `time_offset`+`position` 不符且缺自动命名语义/editor 双向缺段/workflow 三件套 rules 侧缺 frontmatter)。逐处仲裁权威侧(GD 实现/工具真实行为)双向合并。
- **校验脚本升级**:`check-rules-content-sync.mjs` 归一化收紧(旧版全 semver 抹平会掩盖 Godot 4.x 真实差异+压缩空白使 diff 粒度退化;新版仅抹版本行锚定 `godot-mcp-enhanced` 前缀+换行归一)+ 双向对账(文件↔模板键)+ 行级差异定位;`ci.yml` 传 `STRICT=1` 阻断(去掉 `continue-on-error` 假接线)。

### Fixed — CI Linux 平台债(2026-08-15 run#122 三 job 全红根因修复)

- **check job 4 文件 23 用例稳定超时/输出丢失**:CI 的 vitest 步骤跑在 `check:gdscript` 之前,而 gdscript-check fixture 的 `src/scripts/`+`addons/` 是被 .gitignore 的运行时拷贝产物 → CI checkout 后 fixture 是空壳,Godot `load()` 得 null → SCRIPT ERROR → `extends SceneTree` 脚本 `_init` 中断、`quit()` 不执行 → headless 进程无限挂 → vitest 10s 超时(本地 Windows 绿是因开发机留有旧拷贝残留,属环境假绿)。修复:`check-gdscript.ts` 抽出 `syncCheckProjectFixture()` 导出函数,vitest 新增 `globalSetup`(`test/global-setup.ts`)在所有测试 worker 启动前填充 fixture——本地/CI 任意 vitest 入口统一就绪,ci.yml 零改动。
- **screenshot-structured-content 3 用例挂(analyze 路径)**:依赖被 `test/fixtures/**/*.png` gitignore 规则忽略的 E2E 运行产物 `e2e-project/screenshot.png`,CI 缺文件。修复:pngjs 自生成 64×64 渐变 PNG 写入测试临时目录,零磁盘 fixture 依赖。
- **matrix job L2 2 用例挂(bridge 正路径/recording)+ `e2e-bridge-get-node-layout` 整 suite 静默 skip**:`buildSafeEnv()` 环境白名单缺 `XAUTHORITY` → xvfb-run 环境下 spawn 的 Godot 游戏进程无法认证 X11 连接秒退(实测:unset XAUTHORITY exit=1 秒退,保留则存活)→ `run_project` 报 `Bridge not ready (process exited during probe)`。修复:白名单补 `XAUTHORITY`(与已透传的 `DISPLAY` 配对的 X11 凭证文件路径)+ `helpers.test.js` 断言防回归。

## [0.31.2] - 2026-08-16

> prototype-import final review 修复波（P2：透明壳误伤 / parent_path 参照系声明 / 坏图可区分性补证据 / screenshot 两处 Minor）。

### Fixed

- **规则 4 透明壳收窄（final review I-1，行为修复）**：旧实现对一切无 text 节点设 `self_modulate:[1,1,1,0]`，`value` 推断的 ProgressBar（无 text/bg）命中 → HP 条不可见而 layout diff 不查 visible（验收假绿，RTS fixture HpBar 即中招）。现只对**推断为布局壳 Panel**（flow 壳，或无显式 type/text/value 的纯布局节点）设透明壳；自带视觉控件一律豁免——ProgressBar（推断或显式）、Button（推断或显式）、任何显式 type（含显式 Panel）。被设透明壳的推断 Panel 追加 build_warnings 使用提示（"set bg or type to keep it visible"）。集成测试补 HpBar 落盘段无 self_modulate 断言（已做负例验证：旧条件下该断言 FAIL）。
- **`screenshot` threshold 显式 null 落默认 0.12（final review Minor-2）**：旧 `Number(null)=0` 把阈值静默变 0（全像素计差）；现 `== null` 覆盖 undefined 与显式 null。
- **`screenshot` action 缺失提示补 diff（Minor-1）**：`(capture or analyze)` → `(capture, analyze or diff)`。

### Docs

- **`parent_path` 根级参照系限制声明（I-2，声明式修复不改 diff 算法）**：`ui_import_prototype` 的 parent_path schema description 加"须为原点对齐（global_position≈0,0）的节点，默认 root——非原点挂载时 layout_verify 根级条目期望按视口原点求解，根级 diff 恒误报"；handler 在 parent_path 非 root 时给 build_warnings 追加同语义提示（mock 单测断言）。
- **坏图可区分性实测证据（I-3，双副本 ui.md/rule-templates.ts 同步）**："坏图 > 0.4" 从无来源声明改为以同布局好图对为基线：本仓实测（threshold=0.12）好图对 web-prototype vs godot-hud ≈0.1762，下半部内容消失合成坏图（godot-hud y>360 置纯黑，模拟 modulate 级联内容消失）≈0.4797（约基线 2.7 倍，> 0.4 成立）；跨项目以自身好图对为基线校准。screenshot-diff 测试补程序化合成坏图用例（断言 bad > good×1.5）。
- 规则双副本（`.claude/rules/godot-mcp-ui.md` + `rule-templates.ts`）同步规则 4 收窄契约与 diff 基线口径；本次同步顺带消除 ui.md 副本历史 drift（归一化 diff 0 差异）。

## [0.31.1] - 2026-08-16

> prototype-import Task 5 审查修复波（SHIPPED 后 Minor-2/3，防首次真实使用翻车）。

### Fixed

- **evaluate 取数脚本模板补 `align` 采集（双副本）**：读 `getComputedStyle(el).textAlign`，映射 left/start→'left'、center→'center'、right/end→'right'，其余值（justify 等）不输出字段（走翻译器缺省 center）。此前模板不采集水平对齐——CSS 默认 left 而翻译器缺省 center，所有未显式设 text-align 的元素会系统性丢失对齐语义。
- **evaluate 模板 `data-value` 守卫（双副本）**：解析改为 `Number.isFinite(v) && v >= 0 && v <= 1 ? v : undefined` 并注释"value 必填 0-1 小数，百分数（如 72）请先除以 100"——`NodeSchema.value` 为 `min(0).max(1)`，`data-value="72"` 直接透传会被 zod 拒（INVALID_PARAMS）。

## [0.31.0] - 2026-08-16

> prototype-import Task 5：登记收尾（规则双副本 / 版本 / 文档归档）。v0.31.0 为原型翻译层 + 视觉验收批次（spec `docs/superpowers/specs/2026-08-16-prototype-import-design.md`）的目标版本；工具实现详录见 [0.30.4]（ui_import_prototype）与 [0.30.5]（screenshot diff）段。

### Added

- **`ui_import_prototype`（ui 工具族 action）**：HTML 原型几何 JSON（扁平视口坐标，strict schema 拒未知字段）**一次调用**完成 翻译→build（固定 persist，无 persist 参数）→measure（二次 spawn）→layout_verify；树按 rect 包含关系自动推导（容差 1px），交叉重叠/等 rect 直接 `INVALID_PARAMS` 拒绝；翻译规则 12+1 条（Label `vertical_alignment:1`、透明壳 `self_modulate`、flow Holder 壳、bg→modulate 近似、ProgressBar 最小高 27 预警、行高钳制预警）；返回含 `verify_coverage`（targets 含合成根 `_PrototypeRoot`，无 flow 时 = 输入节点数+1；flow 直接子节点不受几何 verify 覆盖，补偿防线为 screenshot diff）。
- **`screenshot(action=diff)`**：两张 PNG 逐像素对比（纯 TS + pngjs，零新依赖）；per-pixel 归一化欧氏距离，`threshold` 默认 0.12（严格大于才计差、忽略 alpha）；返回 `{width,height,diff_pixels,diff_ratio,bbox}`；可选 `diff_path` 红染差异图。

### Docs

- **`godot-mcp-ui.md` 规则双副本**（`.claude/rules/` + `rule-templates.ts`）新增 `ui_import_prototype` 专节：AI 全链路工作流（写 HTML 原型→浏览器 evaluate 取数→一次调用→**不绿回 HTML 改（原型是唯一真源）**→绿后像素验收）；proto-geometry JSON 格式与颜色三格式（仅 `#rrggbb`/`[r,g,b]`0-255/`[r,g,b,a]`0-1，CSS `rgb()` 需转换）；**浏览器 evaluate 取数脚本模板**（读 `[data-name]`/`getBoundingClientRect`/`getComputedStyle` background-color 非透明才填 bg，内置 rgb()→#hex 转换，chrome-devtools / playwright 通用）；容差模糊带提示（避免 ≤2px 宽相邻独立节点）与引擎下限预警（fontSize*1.5 行高 / ProgressBar 27px）；Task 4 审查留的 2 条用法契约：**capture 的 viewport 必须与原型 viewport 一致**、**diff_ratio 含字体抗锯齿底噪须设区间断言而非精确值**（实测参考：同布局跨渲染器历史图对 threshold=0.12 时 ≈0.1762）。
- **`godot-mcp-engine-quirks.md` 规则双副本**新增「UI 渲染与控件尺寸」段 4 条：★`modulate` 乘性级联影响整个子树（透明壳必须 `self_modulate`）；★Label 垂直对齐默认 TOP（CSS line-height 居中惯用法需显式 `vertical_alignment=1`）；Control 高度被字体最小行高钳制（rect.h ≥ fontSize*1.5）；★ProgressBar 默认主题最小高 27px（实测 rect.h=16 落地 27px）。
- `claudemd-builder.ts` 分发规则 UI 段补一句：HTML 原型还原优先 `ui_import_prototype`。
- 控制器文档入库：spec（`docs/superpowers/specs/2026-08-16-prototype-import-design.md`）、plan（`docs/superpowers/plans/2026-08-16-prototype-import.md`）、spec 审查（`docs/reviews/2026-08-16-prototype-import-spec.md`）。

### Fixed

- 双副本历史 drift（`rule-templates.ts` 与 `.claude/rules/godot-mcp-engine-quirks.md`）：`set_anchors_preset` 不改 offset 条目（commit a97c6cc 只改了 `.claude/rules` 未同步模板）与 frontmatter 缺失（实际文件无 `--- description ---` 头，其余规则文件均有）——本批以 `.claude/rules` 为准同步模板并补齐 frontmatter，归一化 diff（转义还原 + 版本行归一）核对逐行一致。

## [0.30.5] - 2026-08-16

> prototype-import Task 4：`screenshot` 像素级双图对比。

### Added

- **`screenshot(action=diff)`**：两张 PNG 逐像素对比（纯 TS + pngjs，零 Godot 依赖、零新依赖）。语义：per-pixel 归一化欧氏距离 `sqrt(Δr²+Δg²+Δb²)/(√3×255)`，`threshold` 默认 0.12（0-1，恰好等于阈值不计差，严格大于才计）；**忽略 alpha 只比 RGB**；返回 `{width,height,diff_pixels,diff_ratio,bbox}`（bbox 为差异像素包围盒，无差异为 null）；可选 `diff_path` 写出红染差异图（差异像素纯红 255,0,0，其余保留 a 图原色）。路径策略沿用同工具先例（读取链同 `analyze` 的 image_path 白名单双分支，写出链同 `capture` 的 output_path）；尺寸不一致 / 非法 threshold / 图片缺失 → `INVALID_PARAMS`。历史图对校准（`test/fixtures/visual/{web-prototype,godot-hud}.png`，1280x720 入库）：threshold=0.12 实测 diff_ratio≈0.1762（162408/921600）。
- `decodePng`（`src/tools/screenshot-detail.ts`）加 export；新增纯函数 `diffPngBuffers`（O(n) 单 pass）。

### Fixed

- action 数 drift：`screenshot` 新增 diff action 后 `rule-templates.ts` / `.claude/rules/godot-mcp-core.md` 手写 action 数未同步（237 → 238，check-tool-count 红），本批随版本 bump 0.30.5 修复。

## [0.30.4] - 2026-08-16

> prototype-import Task 3 集成验收 + Task 2 遗留修复波。

### Added

- `ui_import_prototype` 集成验收（真跑 Godot，GODOT_PATH gated）：RTS HUD fixture（23 节点，chrome-devtools 实测 DOM 产出，`test/fixtures/prototype-geometry/rts-hud.json`）经 `geometry_path` 一次调用 → **23/23 节点 layout_verify 全绿 + overlaps/out_of_bounds 空** + `verify_coverage` + `persist saved:true` + 独立重载 measure 验证落盘 `.tscn`；HpBar 按 Godot 4.7 默认主题 ProgressBar 最小高 27px 校准（fixture y=599/h=27），翻译器新增同类引擎下限预警（will be clamped）+ mini-flow 覆盖率语义 + 逃逸负向；一次调用（build+measure 两次 spawn）实测约 5.7s。
- **引擎校准数据**：Godot 4.7 默认主题 ProgressBar 最小高度 27px（实测原型 rect.h=16 落地 27px，`Control.minimum_size` 硬下限）——与 Button 默认主题高 8px 同类的主题硬约束，非翻译器 bug；处置 = 翻译器引擎下限预警（具名常量 `PROGRESS_BAR_MIN_HEIGHT=27`，warning "will be clamped"，规则 7 字体行高同族）+ fixture 按下限校准。

### Fixed

- Task 2 遗留：`ui_import_prototype` measure 阶段失败的错误信息附 `(build 已持久化,可重跑 ui_measure_layout)`——B-1 契约下 build 固定持久化，AI 无需重新 import 即可补测量。
- Task 2 遗留 drift：`ui_import_prototype` 新增 action 后 `rule-templates.ts` / `.claude/rules/godot-mcp-core.md` 手写 action 数未同步（236 → 237，check-tool-count 红），本批随版本 bump 0.30.4 修复。

## [0.30.3] - 2026-08-16

> UI 布局保真 final-review 修复波（合并前唯一修复批次）。

### Fixed

- **嵌套 rect 坐标系修正（C1）**：子节点 rect 此前恒以 viewport(默认 1280x720)求解，嵌套时双双重错位——现按**父尺寸**求解：根节点相对 `viewport` 参数，子节点相对父节点 `rect.w/h`；父未声明 rect（非根、非容器）时降级 viewport 并发 warning（`parent's size is unknown`）。集成测试以真实 Godot 验收：`Panel(rect 100,50,600,400)` 内 `Button(rect 50,30,120,48)` 落地 global=(150,80)、anchors=50/600（相对父尺寸，非视口）。
- **layout_verify.diff 基准修正（C1）**：diff 由"target(父相对) vs measured(global) 直接相减"改为**父相对坐标比较**（子 global − 父 global，与 target 同构；根级 target 以视口原点为参照；父不在测量集时 delta 为 NaN）——嵌套 rect 的 Δ 数值从此真实反映偏差。
- **wrap/grid + space-\* 双 warning 矛盾消除（I1）**：`wrap: "wrap"` 或 `direction: "grid"` 时不再推 "implemented via injected spacer nodes"（与 "ignored when wrap/grid" 语义矛盾），仅保留后者。

### Added

- `ui_build_layout` 顶层 `viewport: {w, h}` 参数：根节点 rect 的求解基准（默认 1280x720，非正数报 INVALID_PARAMS）。
- `ui_measure_layout` 输出新增 `viewport`（项目声明视口尺寸，取 `root.content_scale_size`——headless `--script` 下 Window.size/get_visible_rect 不反映 project 设置，实测 100x100/2496，不可用）与 `stalled` 标志（5 帧上限内未达 2 帧稳定快照时 true）。
- `layout_verify` 透传 `viewport` 字段（根级 rect 参照系上下文）。

### Docs

- `.claude/rules/godot-mcp-ui.md` 与 `src/tools/rule-templates.ts` UI 模板段双副本同步：rect 小节改写为真实父相对语义（含 viewport 参数、容器自身 rect 仅作对照目标）、justify space-\* 小节补 wrap/grid 不注入说明、布局收敛闭环小节改父相对坐标语义（归一化 diff 核对逐字一致）。

## [0.30.2] - 2026-08-16

> UI 布局保真批次（spec v0.31 主菜，`docs/superpowers/specs/2026-08-16-ui-layout-fidelity-design.md`）：rect 绝对几何 + 整树测量 + 期望树 diff 收敛闭环 + persist 持久化。

### Added

- **`ui_measure_layout`**：headless 整树 computed rect 测量（等布局稳定后输出；`node_path` 可选，省略则从场景根整树测；`max_depth` 默认 16 上限 64）。支持 `expect_tree`（同 `ui_build_layout` tree，含 rect）→ `data.layout_verify`：`targets`/`diff`（逐节点 Δ，容差默认 2px）/`overlaps`（兄弟重叠）/`out_of_bounds`（溢出父边界）。
- **`ui_build_layout` rect 绝对几何 + 锚点求解**：节点支持 `rect: {x,y,w,h}`（相对父左上角），反解为显式四值 anchors+offsets（snap 0/0.5/1，比例兜底；不用 set_anchors_preset——引擎陷阱 preset 不重置 offsets）；优先于 `anchor_preset`；父为 Container 时 TS warning + 运行时跳过（容器强制重排子节点）。
- **`ui_build_layout` persist 原子写**：`persist=true`（默认 false）在 build 完成后原子写 .tscn（pack → tmp → rename，失败清理，同 scene-commit F-2 模式）。
- **布局收敛闭环用法**：`ui_build_layout(tree 含 rect)` → `ui_measure_layout(expect_tree=同一棵 tree，不带 node_path)` → 按 diff Δ 修 tree 循环至全绿 → `persist=true` 落盘。

### Fixed

- justify `space-between/space-around/space-evenly` 由近似映射改为 `_spacer_N` spacer 注入真实现（原映射语义丢失；与子节点 `flex.grow` 并存时给出"瓜分剩余空间、分配语义不同于 CSS"的 warning）。

### Docs

- `.claude/rules/godot-mcp-ui.md` 与 `src/tools/rule-templates.ts` UI 模板段双副本同步：工具清单补 `ui_measure_layout` 行、新增 rect/justify/布局收敛闭环三小节、description 关键词补 `ui_measure_layout`/`测量`/`rect`（修复 Task 3 审查 Minor：关键词列表未含 measure）。

> [0.30.1] 2026-08-16 同日短命 bump（0.30.0→0.30.1→0.30.2 连续，pickaxe dcc62fa/0e19620 证实），ui_measure_layout 等变更已并入 [0.30.2] 段；npm 无独立发布（versions 实测无此号）。

## [0.30.0] - 2026-08-15

> 方向拍板（2026-08-15 竞品调研，见 `docs/research/2026-08-15-新版本方向竞品调研.md`）：B AI QA + C 理解层 + D 协议债；A（Asset Store/HTTP transport/dock）因 Asset Store 提交通道问题搁置。零 GDScript 改动（纯 TS 侧批次）。

### ⚠️ Breaking / 迁移需知

- **MCP Roots 动态授权退役**：MCP `2026-07-28` 规范正式废弃 Roots（12 个月窗口），v0.30 删除 `initRootsIntegration` 与 path-utils 动态 roots 三函数。modern era 客户端零行为变化（SDK roots 拉取本就抛错回落 env）；**legacy + 配置了 roots 的客户端此后统一走 `ALLOWED_PROJECT_PATHS` env**（SDK 官方迁移路径即 configuration）。详见 `docs/protocol-debt-2026-07-28.md`。
- **默认 profile（basic）新增 `qa` 与 `analysis` 两个工具**（分别归 bridge/code 组，lite/basic 随组可见；`qa.run` 是 process 风险，经 dispatcher confirm+audit 门）。

### Added — B 批：`qa` 工具（AI QA 测试套件编排，免费开源闭环游戏 QA）

- **`qa` merged 工具（bridge 组，3 action）**：`run`（结构化测试规范 → 自动 `game_bridge_install` → `run_project` → 逐步执行 → 聚合报告）、`report`（读报告，latest/prev/run_id）、`diff`（两份报告按用例回归对比：回归/修复/新增/移除，nightly 跑批用）。
- **13 种步骤类型**：`input`（key/mouse_click/mouse_move/text/touch/drag）、`wait`（wait_for_node/wait_for_property 轮询）、`wait_frames`（确定性帧推进）、`freeze`/`unfreeze`、`step_until`（结构化条件，规避 Expression RCE）、`snapshot`/`restore`、`set`、`call`（bridge 只读白名单 + `GODOT_MCP_BRIDGE_EXTRA_METHODS` 逃生口，不绕过）、`assert`（node_state/scene_structure/screen_text/perf，复用 runtime-assert 同源实现）、`screenshot`（报告证据 PNG）、`sleep`。
- **spec 双源**：inline JSON 对象或 `.json`/`.md` 文件（markdown ```qa-spec 围栏），zod v4 严格校验（仓库既有依赖，零新增）。确定性选项：`seed`/`fixed_delta_hz`/`continue_on_failure`/`suite_budget_ms` 等。
- **报告落盘 `~/.godot-mcp/qa-reports/<run_id>.{json,md}`**（`GODOT_MCP_QA_REPORTS_DIR` 可重定向；不污染用户项目）：每步 PASSED/FAILED/ERROR/SKIPPED + mismatch + 截图证据路径 + 套件汇总；setup 失败全步骤 SKIPPED('setup failed') 如实标注。
- **CLI：`godot-mcp-enhanced qa run <spec> [--project p] [--json]` / `qa report` / `qa diff`**（`npm run qa`；run 退出码 0/1 供 cron 夜间跑批直接判定）。
- **安全设计**：`qa.run` 声明 `process` 风险——整个套件经 ToolDispatcher confirm+audit 门一次性覆盖（与 confirm_and_execute 对已确认操作直调模块的语义一致），步骤层直调 `sendToBridge` 不产生绕门；断言复用 `runtime-assert.ts` 导出的 4 个 assert 函数（v0.30 起导出，同源防 drift）。

### Added — C 批：`analysis` 工具（理解层：免费开源版信号影响面分析）

- **`analysis` merged 工具（code 组，OFFLINE_TOOLS，纯静态零 Godot 依赖）**：`signal_map`（全项目信号连接全景，editor `.tscn [connection]` 与 code `.gd` 文本扫描两来源分开标注 + 盲区诚实声明）；`impact_check`（改动前影响面：signal 目标列全部连接方/发射方/监听方，script 目标列引用场景+节点绑定+文本引用，scene 目标列连接/脚本/被实例化处）。
- **`tscn-parser` 连接属性补全**：`[connection]` 的 `flags`/`binds`/`unbinds` 此前被头部正则静默丢弃（只匹配引号值），现完整捕获（binds 含空格数组覆盖）。
- **`gdscript-lint` helper 导出**：`isInComment`/`isInString`/`isInCommentOrString` 改导出，analysis 的 .gd 信号扫描同源复用（注释/字符串内同名调用不误报，负向用例锁定）。
- 对标 GodotIQ Pro（$19）的空间/影响面分析能力，免费开源且支持到 Godot 4.7（GodotIQ 仅 4.0-4.4）。

### Changed — D 批：协议债处置（详见 `docs/protocol-debt-2026-07-28.md`）

- **Logging（SEP-2577）**：4 处 `sendLoggingMessage` 调用点窗口内保持（SDK 承诺 12 个月兼容），2027-04 前启动 stderr 迁移（文档记录路径）。
- **Sampling**：实测零使用，零影响。
- **Tasks / MCP Apps**：SDK 2.0.0 分别仅 wire 词汇无 runtime / 零支持——自研任务注册表与 `dashboard://` 降级资源 defer，文档记录两条路径的底座评估。
- `oninitialized` 回调保留（承载 logger/progress client-ready，与 Roots 无关）；负向契约测试锁定源码无 Roots API 引用。

### Tests

- B 批 35 新用例：spec 解析正负向（13 步骤类型全解析/未知 type 拒绝/围栏语法错误不进 zod）、报告 diff（回归/修复/新增/移除/ERROR 视为 not-passed/无 label 按 index:type 对齐）、runner mock 编排（install→run→seed→steps→stop 全链调用序列/断言 mismatch 中止/continue_on_failure/bridge error→ERROR/wait 超时→FAILED/setup 失败全 SKIPPED/teardown_warnings）。
- C 批 15 新用例：connection flags/binds 回归、gdscan 正负向（注释/字符串内 emit_signal 不误报/connect_to_host 不误报）、signal_map 两来源/过滤、impact_check 三类目标 + 参数校验。
- D 批：`godot-server-oninitialized.test.ts`（接线 + 负向断言）替换随功能删除的 8 个 roots 注入用例。
- 契约更新：LITE_TOOLS 补 `qa`/`analysis`；GUARDED_KEYS 补 `qa`（run=process 有意设计）；tool-count 20 处文档同步 43 工具/235 action（含 rule-templates.ts + godot-mcp-core.md 独立双副本）。
- 新增 L2 e2e：`test/e2e-qa-suite.test.ts`（真 Godot + 真 bridge 的 qa.run 端到端，`GODOT_MCP_E2E_L2=1` opt-in）。

## [0.29.0] - 2026-08-15

### ⚠️ Breaking / 迁移需知 — autoload 键名迁移(2026-08-14 批次,影响 bridge 安装)

- **autoload 键名去前缀,旧项目重跑 install 自动迁移**:≤0.28.3 的 `game_bridge_install` / `install_override` 在 `project.godot` 的 `[autoload]` 段写入**带 `autoload/` 前缀的坏键**(`autoload/MCPBridge`、`autoload/MCPOVERRIDE_<name>`)。autoload 段键名即 Godot autoload 节点名,`/` 前缀使多个键被 Godot 截断为同名 `autoload` 节点 → **`install_override` 注入的调试脚本不被加载(静默失效,批内实测复现)**;且 bridge 连接预检的裸字符串匹配对新旧形态判定不可靠 → `BRIDGE_NOT_CONNECTED` 误报。修复后:①写入侧键名无前缀(`MCPBridge` / `MCPOVERRIDE_<name>`);②**旧项目重跑 `game_bridge_install` 或 `install_override` 即自动迁移**(检测到旧键删旧写新);③`game_bridge_uninstall` / `uninstall_override` 双键清理;④读侧(连接预检)去前缀比较,新旧两种形态都正确判定——无需手动改 `project.godot`。

### Fixed — 2026-08-14 open findings 分批修复(editor/连接链)

- **P0 编辑器重启后重连恢复链死**:editor auth 失败被计入 reconnect exhaustion,但 exhaustion 事件从未 fire 降级回调 → 编辑器重启后 EditorConnectionManager 卡在不可用状态不自愈,须重启 MCP server。修复:auth 失败路径打通 exhaustion → 降级/恢复链(commit `c42c06c`)。
- **P1 遗留重连 timer 弹跳 + 并发 rebuild 竞态**:重连成功后旧 backoff timer 未清,后续 tick 把好连接当失联再次断开重连(连接弹跳);并发 rebuild 去重,防迟到的竞争连接误清胜者(commit `7a11d2e`)。
- **P3 debug 协程挂死 watchdog + WebSocket 握手超时回收槽位**:editor WS 协程中途 script error 时 reply 永不发出 → 客户端 30s 超时挂死;新增 watchdog 兜底发错误 reply。握手卡在 CONNECTING 的 peer 此前永久占用 MAX_PEERS 槽位,现握手超时回收(commit `cf8be32`)。
- **P2 server close() 清理链补漏**:close() 补 `registerBridgePushHandler`/`dynamicSchema.setFetcher` 两个模块级注入点清理(原持已 close 旧 server 闭包,热重启后 push 事件/动态 schema 错路由到死 server),清理链逐项 try 容错(commit `2fe4eeb`)。

### Fixed — 同批次(bridge / playtest 运行时)

- **P1 订阅断线静默丢失永不恢复**:bridge TCP 断连(60s idle/游戏重启)后 watch/monitor 的 push 订阅静默消失,重连后事件不再推送且无任何报错。修复:连接时登记订阅表 + 重连成功自动重发登记 + 30s keepalive 防 idle 断连(commit `889a712`)。
- **P2 playtest 永久暂停**:freeze 后若 step_until 请求在途,unfreeze 不清 pending 唤醒 → 游戏永久 paused 只能杀进程;现 unfreeze 清 pending。snapshot/restore 补 paused 状态保存-还原(`saved_valid` 守卫,不存在时还原为未暂停而非还原成假值)。`seed`/`fixed_delta` 补 owner 互斥(两 playtest 间锁状态不互斥可互相污染),`_playtest_active` 复位防悬挂(commits `72d8ffb`/`d323aea`/`fd82f64`/`be5bdb0`)。
- **P2 `step_until` 超时竞态**:TS 侧超时与 GD 侧 `wall_budget` 不一致,TS 先超时返回时 GD 循环仍在跑;TS 超时对齐 `wall_budget+5s` 余量,`wall_budget` 钳制范围改 1000-50000ms(commits `8e6d598`/`be5bdb0`)。
- **P2 headless + bridge 属性写入 no-op 假成功**:headless `edit_node` 数学类型属性(Vector2/3 等)传 Array/Dict 时静默不转换直接赋值失败却报成功,现补真实类型转换;bridge `set_node_property` 裸 `set` 对不存在属性/数学类型输入返回假成功,现补存在性校验(String 输入报错)+ 数学 coerce,plain var(未声明脚本属性)存在性放行(commits `7de9ed0`/`0bf53a0`/`71fb911`)。

### Fixed — 同批次(scene / 工具行为)

- **P1 `scene` commit 绕过编辑器写守卫 + 保存失败假成功**:commit 顶层 `success` 硬编码 true——编辑器场景只读未保存时照样"成功";现补 `checkEditorSceneSave` 守卫,保存失败如实报错,`isError` 条件改 success 驱动(覆盖 `stopOnError` 中止 corner)(commits `e590b64`/`7d40fc0`)。
- **P2 `audit` 工具不可见(生产 bug)**:audit 工具未归入任何工具组 → `isToolAllowed` 恒 false,基本/完整 profile 下均不可调用;现归入 core 组(commit `4cdc0ef`)。
- **P2 审计动态通道缺失**:CMP-16-B 动态注册工具经 `godot_advanced_tool` 代理调用时,审计中间件查不到静态 risk 表 → 危险操作不落审计日志;现接 A1 的 dynamic-risk-map 反查,补 9 场景集成测试 + wrapper 直接测试(commits `c11fd30`/`32b27ed`)。
- **P2 debug `reload_scripts` 会话串台 + breakpoint 路径穿越**:reload 改 `resolve_session()` 单 session 语义(多 session 明确报错,不再发 A 读 B);`set_breakpoint`/`clear_breakpoint` 补 `..` 穿越校验(commit `f7d518b`)。
- **P3 undo 回放 freed Object 防御**:undo action 注册期 args 中的已释放 Object(批孤儿扫描 free 后)`callv` 回放即 SCRIPT ERROR;注册期按 `typeof==TYPE_OBJECT and not is_instance_valid` 防御跳过(注意:`is` 对 freed 实例求值本身抛错,惯用法必须先 typeof)(commit `ef66213`)。
- **P3 `list_projects` max_depth 钳制 ≤10**:深目录递归扫描无上界,现钳制;转发孤儿执行观察 log(commit `c402158`)。
- **K-4 实测发现:TS 侧 bridge secret 读路径 ACL 收紧 `:R` 漏改 `:M`**:`readBridgeSecret()` 每次读 secret 用 icacls 收紧为 owner `:R`——GD 侧 `mcp_bridge.gd`/`websocket_server.gd` 的 `_restrict_secret_permissions` 已从 `:R` 改 `:M`(R 是 anti-pattern),但 TS 第三副本漏改,把 GD 写路径的 M 覆写回 R → R-only secret 删不掉(无 DELETE 权限)→ e2e L2 结束后清理失败 → 后续连续跑 e2e 整 suite 静默 skip(本地实测复现,两次干净跑 75 passed、第二次起 beforeAll EPERM 全 skip)。现对齐 `editor-auth.ts:32` 改 `:M`(本批次)。
- **`test_run` editor 路径自 P2-12 起不可用**:GD `websocket_server` reply 构造用点访问读不存在的 `result` 键即 SCRIPT ERROR,`test_run`/`test_manage` 返回 `{"data":...}` 形态的 coroutine 在发 reply 前中断 → 客户端 30s 挂死;reply 改 `response.get("result", response.get("data"))`(commit `ffd6172`)。
- **K-1 push 通知只发已订阅客户端**:`resources/subscribe` 此前为空 handler + push 事件无条件广播,违反 MCP 协议(notifications/resources/updated 应只发订阅者)且 capabilities 未声明 `subscribe: true`;现订阅记录(Set,重复订阅幂等)/unsubscribe 移除/push 仅发已订阅 `bridge://events` 客户端,与 watch_start/monitor_start 文档"client 需订阅 resources/subscribe"语义对齐(本批次)。

### Security — 同批次

- **write_script 沙箱 3 个旁路入口封堵(SEC-P1-1)**:`quick_scene`/`create_files`/`apply_template` 三个写 `.gd` 入口裸 `writeFileSync` 绕过 `scanScriptSandboxOrThrow`(tscn 绑 ExtResource 后编辑器打开/run_project 即执行,与 write_script 同一威胁面);现统一接线落盘前扫描,危险 `.gd` 拒入 failed 不落盘(commit `7d967eb`)。
- **`engine call_method` deny-list 拼写错误 + 内层检查(cmp-9 关联)**:deny-list 条目拼写错误致对应方法从未被挡;补 args 带内层方法名的间接调用检查,契约测试从 `godot-classes.json` 生成防拼写再固化(commit `b7aaf52`)。
- **`load_skill` libraries 白名单 + API nonce 持久化防 symlink 覆写**:`load_skill` 的 `libraries` 参数可读白名单外路径,现限 ALLOWED_PROJECT_PATHS;多实例 API nonce 持久化时补 symlink 预检(commit `effb5fc`)。
- **project create `godot_version` 注入面校验**:`create_project`/`apply_template` 的 `godot_version` 直接进 CI 生成物,现补格式校验(支持 `4.4.1-rc1` pre-release 形态)(commits `3b80e36`/`dd09899`)。

### Docs — 同批次

- **telemetry 披露对齐实现**:`error_category` 字段表改为 T1 固定枚举(原文暗示自由文本与实现矛盾);vision 外传截图描述改为降采样后数据(PNG 最长边 1024px、超 1MB JPEG 拒传),对齐 `screenshot.ts` 实际行为(commit `9bc9aa5`)。
- **blender 工具描述对齐自身沙箱**:`execute_bpy` 描述补"已知危险 API 模式扫描 + 双 opt-in 旁路",对齐 `bpy-sandbox.ts` 实际防护(此前描述低估)。

### Tests — 同批次

- **debug 子系统 e2e 首次真跑**:3 用例(breakpoint 命中/stack_trace/断点穿越校验),新增 `test_debug_driver.gd` 在 editor 主循环内代按"运行场景"驱动(实测踩坑:test_name 子串匹配陷阱/断点注释行陷阱/声明行无 opcode 不命中均记录于批 H 报告);发现并修复上述 `test_run` 挂死。
- **`batch_add_nodes` editor 套件**:5 用例对齐 test_undo_manager 范式真跑绿,锁定 B5 `is_inside_tree()` 计数契约。
- **undo_manager e2e 首次真跑**:修 action 键笔误与两处解析 bug(从未真跑过故从未暴露),commit `66b615e`;e2e-full 补 `.godot` 缓存清理对齐 p1-p5 模式(commit `1075ed7`)。
- **K-1/K-2 行为锁定**:subscribe→push 仅达订阅者/未订阅不收/重复订阅幂等/unsubscribe 停发/close 清理 10 用例;真实 SDK 实测锁定"声明 logging capability 即自动注册内置 setLevel handler"(finding :942④ 前提不成立,详见 test/k-subscribe-setlevel.test.ts)。

### Security — 2026-08-11 审查 open findings 批次(A1-A7)

- **A1 [P1] 动态工具 confirm/action-gate 双绕过修复**:CMP-16-B 动态注册的平铺工具(`engine_call_method`/`debug_evaluate` 等)不在静态 metaRegistry → guard 查不到 risk 永不确认、action-gate 永不命中,等价静态调用(write 需确认)经动态通道绕过双层门。修复:`src/core/dynamic-risk-map.ts`(method→静态 (tool,action) 反查表)+ ToolDispatcher 两道门用反查结果判定;未映射动态方法 fail-closed 要求确认。双副本与 `check-command-docs-drift.mjs` 的 METHOD_TO_TOOL 经契约测试同步。
- **A2 [P1] debug 异步请求 _states 串台修复**:editor WS packet 循环不串行化 coroutine,两个并发 evaluate/inspect_frame 竞争同一 `_states[session_id]`(eval_result 单槽被后发者重置/错消费)。修复:websocket_server debug 请求 in-flight 互斥(新请求立即拒绝,120s stale 自愈)。
- **A4 [P2] debug session 归属错配修复**:`current_break()`(第一个 breaked)与 `active_sessions()[0]`(首个 session)可能指向不同 session,evaluate 发 A 读 B。修复:新增 `resolve_session()` 单 session 语义(多 session 明确报错),stack_trace/inspect_frame/evaluate 三件套统一接线。
- **A5 [P2] bridge EXTRA_METHODS_BLOCKLIST 补间接调用入口**:补 `call_deferred`/`call_threadsafe`/`queue_delete`(可经 args 带内层被禁方法名绕顶层 BLOCKLIST)。
- **A6 [P2] multi-instance HMAC token 加固**:补 timestamp future-skew 上界(5s,原远未来 token 在真实时间追上前持续有效)+ 已用 nonce 持久化 `~/.godot-mcp/.api-nonces.json`(原重启清内存,60s TTL 重放窗口重开;失败降级内存-only)。

### Fixed — 同批次 GDScript 修复(B1-B5,行为契约测试 gd-open-findings-contract)

- **B1 [P1] debugger_bridge 生命周期修复**:`EditorDebuggerPlugin` extends RefCounted,面板信号连接持有绑定 bridge 的 Callable(引用计数)——从不 disconnect 则 bridge 永不释放,插件 reload 后残留连接致新 bridge 重连同一持久化面板、调试器消息双重处理。修复:`_connect_tracked` 登记 + `dispose()` 断全部信号 + `_exit_tree` 接线(引用归零自动释放,不手动 free——check:gdscript 实测 RefCounted free() 报错,审查原始描述"需手动 free"有误)。
- **B2 [P2] _capture/面板信号双重消费 vars 翻倍**:计数去重协议(capture 权威,面板回调发现自己序号 ≤ capture 已消费数时跳过;capture 不触发时面板兜底全量)。
- **B3 [P2] instance_registry 多实例互删**:删除验 pid(原 B 退出删掉 A 的 registry 文件)+ tmp 文件 pid 后缀(原固定路径两实例交错损坏)。
- **B4 [P2] bridge `_jsonify` 补 Object 分支**:非 Node/非 Resource Object 返 `{type, instance_id}`,对齐 editor 侧序列化(原 return val 原样,JSON.stringify 可能失败)。
- **B5 [P2] `batch_add_nodes` added 假成功**:added 改基于 `is_inside_tree()` 真实计数(原 `validated.size()` 把 C11 孤儿扫描 free 掉的也计入)。

### Changed

- **A3 [P2] `GODOT_MCP_EDITOR_CALL_DENYLIST_OVERRIDE` 语义改追加**:env 非空 → env ∪ DEFAULT_CALL_DENYLIST(只能加不能减;原完全替换是 footgun,想多挡一个方法会丢全部默认防护)。显式空串 = 完全放开(逃生口保留)。

### Tests

- **C2 弱断言精确化收尾**:11 处 `includes().toBeTruthy()` → `toContain`(含 instance-scene 4 处 OR 模糊匹配改解析 `error_code` 精确断言)+ 3 处 `length>0` 拆分。
- **C3 project-management 失败分支**:补 7 个 fs 级错误分支用例(缺 project.godot/非法 renderer/已存在项目/白名单外 key/UNKNOWN_ACTION;核实 project.ts 不调 executeGdscript,mockFailureResult 形态不适用)。
- **C5 L2 CI 假接线修复**:`GODOT_MCP_E2E_L2=1` 在 ci.yml matrix 早已设置,但 e2e 内三个 L2 describe 的 skipIf 含 `process.env.CI` 永真短路(从未真跑)。去 CI gate + matrix E2E 步骤包 `xvfb-run`(L2 run_project 起游戏进程需显示);editor 韧性 weekly cron 改每日(回归窗口 7 天→1 天)。

## [0.28.3] - 2026-08-13

### Added — 战略批收尾（14 竞品路线图 G1/G3/G7 落地，详见 [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md)）
- **G3 操作级审计日志**（借鉴 devtool）：danger-api 操作落 `audit.jsonl`（timestamp/operation/changedFiles/details），`appendFile` 原子追加修复 devtool read-modify-write 竞态（多实例并发安全）；confirm gate 真实审计修复（原 getActionRisk 耦合致令牌虚假 ok 绕过审计）。
- **G1 deterministic playtest control 层**（借鉴 satellite）：`freeze`/`unfreeze`/`step_until` 三 action，结构化条件（frame/signal/property/state）规避 Expression RCE；process_mode=ALWAYS 保 bridge freeze 后不自停。
- **G7 能力 profile 默认面**（借鉴 GoPeak）：basic（9 组：core/bridge/animation/audio/signal/visual/code/test/profiler）/ advanced / full 三 profile，复用现有 securityLevel 三层自动分 profile。**BREAKING**：默认 profile 从 full 改 basic（schema 79KB→~30KB，省 ~60% context window）；`GODOT_MCP_PROFILE=full` / `manage_tools` 可切回 full。

## [0.28.2] - 2026-08-12

### Security
- **SEC-P2-1**: `test-framework.ts` 补 `requireProjectPath` root 白名单校验（原裸 `validatePath` 仅 resolve 零安全校验，依赖全局门兜底）。
- **SEC-P2-2**: editor + bridge 两处 GD 侧 secret 写加 symlink 预检（Windows PowerShell `Test-Path`+`Get-Item LinkType`+`exit 3` 拒写；Linux/macOS `readlink` 检测。防预置 symlink follow 覆盖目标文件）。
- **SEC-P1（披露）**: vision-router 外传截图 base64+prompt 到 groq（commit `6f068e8` 引入，双重 opt-in 门控默认零外传）。[docs/telemetry.md](docs/telemetry.md) 补「非 telemetry 外传点：Vision Router」段完整披露外传内容/门控/可控边界/endpoint 覆盖（`GODOT_MCP_VISION_BASE_URL`）。

### Added
- **Tier1-1 structuredContent**: `add_node`/`screenshot` 成功路径补 structuredContent（action/node_name/node_type + image_path/width/height/blank_warning）。
- **Tier1-2 scene_editing_strategy prompt**: 三层 SOP prompt（能力发现 + 决策树 + 闭环验证），引导 LLM 正确调用工具。
- **Tier1-3 execute_gdscript 引导**: script 工具 description 加分步执行最佳实践（每步验证，避免一次性大脚本出错难定位）。
- **Tier2-1 skills**: 新增 3 个 godot skill（godot-router 路由器 / screenshot-verify 视觉验证 / godot-tween-taste Tween 审计）。
- **Tier2-2 tscn parser**: 补 Vector2i/Vector3i/PackedInt32Array/Transform3D 四类型解析（原 fallback 字符串丢失）。
- **CMP-13 generate-all-modules**: 构建期从 module-loader import 块自动生成 ALL_MODULES 数组（新增工具只需加 import 行）。
- **Vision Routing**: `screenshot` analyze action 加 `vision_route` 参数，把截图路由到视觉模型（groq llama-4-scout）翻译成文字描述，让纯文本模型也能"看"截图。双重 opt-in 门控（`vision_route=true` + `GODOT_MCP_VISION_KEY`，默认零外传）。详见 [docs/telemetry.md](docs/telemetry.md) 诚实披露段。
- **G2 trace_id + 结构化错误分类**（速赢批，借鉴 xulek，commit `20f9832`）：每响应附 `trace_id`（16hex 全链路）+ `duration_ms` + 结构化 `error_category`（7 类）+ `retryable`；PII 护栏（主 catch 类型映射，`err.message` 不直泄 client）。审查 SHIPPED WITH NITS（EditorToolExecutor catch→return 盲区 deferred，详见 [docs/reviews/](docs/reviews/)）。

### Security（加固批次）
- **S-1/S-2**: bpy-sandbox 双 opt-in 对齐（`GODOT_MCP_ALLOW_UNSAFE` + `execute_bpy` 显式门）+ spawn 清单补全（commit `53d80be`）。
- **S-3~S-7**: 多实例 registry/editor-auth/http-server 加固（commit `6fe24b7`）。

### Fixed
- **P0（F-6 CRITICAL）**: `animtree_state_edit` sub_action 死代码修复（commit `eed26f2`）。
- **P1（F-1/F-2）**: data-import timeout 钳制 + isErrorText 测试加固（commit `2ee8cc2`）。
- **P2（F-3/F-4/F-5/F-7/F-8）**: 工具层校验精确化（commit `690838d`）。

### Docs
- **G8 威胁模型文档**（借鉴 satellite）：[docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) 声明 10 层防护实测 + accident guard 边界（诚实区分 accident guard vs security boundary，commit `db44d43`）。
- deprecated 注释纠偏 + 全功能审计文档（F-Nit / 2026-08-12 audit，commit `619ab6a`）。

### Testing
- **P2-6**: `waitForEditorSecret` 时序状态机 characterization（4 测试：超时返 null 不抛错 / 无跨调用缓存 secret 刷新读到新值 / 轮询 pickup 200ms / 空内容继续轮询）。
- 新增 `check:changelog-sync` CI 检测（advisory）：`fix(security)`/`feat`/`BREAKING` commit 漏登 `[Unreleased]` 时 warn。

## [0.28.1] - 2026-08-11

### Security
- **批次 C 安全加固**（commit `fdf04ec`）：deny-list / symlink / path / debug.evaluate RCE 多点加固。
- **instance_registry 目录权限**（commit `6bb2755`）：Linux 收紧到 0o700（P2-4）。

### Testing
- 弱断言精确化 + 接线守护批次（P1-3~P1-5 / P2-1 / P2-2：cpp `stubEnv` 隔离 / game-bridge TCP 分片重组 / dispatcher `isPathInAllowedRoots` 接线守护 / scene `add_node` 错误路径 / `length>0` 与 `isError` 全局精确化）。

### CI / Docs
- ci: MULTI_INSTANCE 接入 godot-matrix 版本矩阵（P1-2）。
- docs: 全批次第三方审查文档（SHIPPED WITH NITS，无 Blocking，commit `9b53dcb`）+ script 工具描述沙箱措辞 generic 化（P2-2，commit `17e22a3`，本 commit 引入 0.28.1 version bump）。

## [0.28.0] - 2026-08-09

### Added — CMP-14 debug Phase 2/3 + 后续批次(CMP-16-B/C advanced-proxy/drift 扩充 + CMP-9 confirm gate)

**CMP-14 debug Phase 2/3**(debug 工具组从 3 action 扩到 10,完整交互式调试器):
- **新建 EditorDebuggerPlugin 子类**(`debugger_bridge.gd`):hook 调试器信号,拿 EditorDebuggerSession,处理 stack_dump/stack_frame_vars/evaluation_return 消息
- **Phase 2 栈帧/变量**:`stack_trace`(读调用栈+变量)/ `inspect_frame`(切帧+读变量)/ `evaluate`(断点上下文 REPL)
- **Phase 3 执行控制**:`step`(into/over)/ `continue`(继续到下断点)/ `pause`(请求中断)— 走"按图标找按钮 emit pressed"(send_message("step") 需 thread id 设不了)
- **热重载**:`reload_scripts`(指定脚本重载到运行中游戏)— 4 道安全守卫(playing/session/暂停态拒/MCP 自身保护)
- **异步路由**:`handle_debug_async`(对标 handle_nav_async),websocket_server 按 debug_ 前缀分流(Phase 1 断点保持同步)
- **自动打开脚本**:修 Phase 1 限制(`EditorInterface.edit_script`),set_breakpoint 不再要求脚本已激活
- 对标竞品 regiellis/godot-mcp-go debug 组 + Godot-MCP-Native 调试能力

**CMP-16-B advanced-proxy 改造**:`godot_list_dynamic_routes` 从"假动态"(只读本地)改真动态(调 dynamicSchema.getDynamicTools 拉 editor addon 命令),修复"文档过承诺"技术债

**CMP-16-C drift 映射表扩充**:从 7 method(debug+engine)扩到全 64 method(57 + 7 新 debug),括号匹配版 extractTsSchemas + KNOWN_RENAMES/KNOWN_SCHEMA_SIMPLIFIED 豁免

**CMP-9 confirm gate 二期**:engine call_method 的 confirm gate 通过 CMP-9-A actionRisks=write 自动生效,加守护测试防回退

## [0.27.0] - 2026-08-08

### Added — CMP-9 双通道通用方法调用 + CMP-16 live schema(竞品 regiellis/godot-mcp-go 深度对标)

**CMP-9-A editor 通用方法调用**（`engine` 组新增 `call_method` action）：
- 编辑器场景树节点实例方法调用(对标竞品 `node.call`)。AI 可调任意 ClassDB 暴露的实例方法,不必为每个方法写专用 wrapper。
- 安全护城河:deny-list 默认挡危险方法(`free`/`queue_free`/`set_script`/`call`/`emit_signal` 等),env `GODOT_MCP_EDITOR_CALL_DENYLIST_OVERRIDE` 可定制。不照搬竞品"无过滤"缺陷。
- args 按方法声明类型自动强转(传 `[1,2,3]` 给 Vector3 参数正确转换)。方法不存在时 did-you-mean 建议。response 显式 `undoable=false`。

**CMP-9-B bridge 通道放宽**（`_cmd_call_method` 增强）：
- 复用现有 `GODOT_MCP_BRIDGE_EXTRA_METHODS` env 扩展写/副作用方法(对标竞品 `runtime.call`)。向后兼容,不设 env 时行为不变。
- 新增 did-you-mean + args 类型强转 + `undoable=false`。`EXTRA_METHODS_BLOCKLIST` 硬底线保留。

**CMP-16-A GD param docs metadata**（13 个 command 文件）：
- 每个 command module 实现 `get_command_docs()` 返回结构化 param docs(对标竞品 `base_command.gd doc_param`)。
- `command_handler.gd` 新增 `list_param_docs` 聚合入口(对标竞品 `engine.commands {docs:true}`)。
- `command_helpers.gd` 新增 `doc_param` helper + `godot_type_to_schema_type` 类型映射。
- 共 57 个 method docs 覆盖全部对外 command。

**CMP-16-B TS live schema 构建**（对标竞品 `serve.go fetchTypedTools + buildTypedTools`）：
- 新增 `src/core/dynamic-schema.ts`:从 editor addon 拉 param docs 动态构建 MCP 工具。
- 缓存 + editor 离线降级(返空,只留 `godot_advanced_tool` 兜底)。editor 重连时刷新(修竞品"只 fetch 一次"缺陷)。
- 排序保证幂等 + 名字冲突保留先到 + 体积自限。
- `tool-registry.ts` 新增 `registerDynamicTools` API(动态工具归入 `dynamic` 组,`isToolAllowed` 放行)。
- `GodotServer.ts` tools/list handler merge 动态工具。

**CMP-16-C drift 检测 CI**：
- 新增 `scripts/check-command-docs-drift.mjs`:比对 GD param docs 与 TS inputSchema 参数一致性。
- 一期覆盖 debug + engine 工具组(7 method),其余 50 method 标一期豁免(映射表后续扩充)。
- 已接入 `npm run check:command-docs-drift` + CI。

**CMP-13**:确认已以替代方案(`check:tool-groups` CI invariant 脚本)落地,标记完成。

## [0.26.0] - 2026-08-08

### Changed — P1+P2 批次修复（18 项审查 finding 闭环，竞品对标 + 可靠性 + GDScript 健壮性 + 安全）

**P1 批次（7 项）**：
- **GD-R1** nav bake_mesh_async status/success 同源（消除 deadline 耗尽但 mesh 已生成时矛盾语义）
- **GD-R2/IPC-R7** `_ErrorCapture` _in_log 复位结构重构（GDScript 无 try/finally，有风险操作集中 _capture_entry 辅助方法）
- **GD-R3** debug_commands 注释对齐实现（get_current_script 非 get_open_scripts）
- **IPC-R1/R5** STARTUP_CLEANUP env 传递改显式 options 参数（消除 env 全局状态与周期 orphan 扫描竞态）
- **IPC-R2** 删除 CMP-6 gap 检测（挂在 message 事件但 OS 挂起后无消息恰好不触发，"检测但不动作"是最差状态）
- **IPC-R3** nav bake/test_run 长操作暂停 TS 心跳（pauseHeartbeat/resumeHeartbeat，防 75s 误降级）
- **SEC-P1-1** write_script/edit_script 沙箱扫描（scanScriptSandboxOrThrow 4 写入点阻断式，对齐 execute_gdscript）

**P2 批次（11 项）**：
- **GD-R4** engine enum 补返回值（class_get_enum_constants + class_get_integer_constant，ENUM_CONSTANTS_LIMIT=50）
- **GD-R5** undo_manager reference op Resource 分支警告显式化
- **GD-R6** engine search 字母序排序（原 ClassDB 注册序不可预测）
- **GD-R7** debug _get_current_code_edit 返 Dictionary 含 reason（区分版本不兼容/无 tab/类型不符）
- **GD-R8** scene save_scene_as 错误诊断细化
- **GD-R9** export Array/Dictionary JSON 化（原 str() 非 JSON）
- **GD-R10** recording editor 路由移除（3 个永远返 -32009 的噪音路由 + static-grep 登记同步删）
- **IPC-R4** 重连后 sendLoggingMessage 通知场景树 stale
- **IPC-R6** health-monitor baseline 用 trimmedMean 排除离群点（防 GC 卡顿拉高 baseline）
- **CMP-7** editor instance discovery（addon 新建 instance_registry.gd 写 JSON + 30s lastSeen + 原子写；TS 侧 pid liveness probe）
- rule-templates.ts + .claude/rules 同步补 write/edit 沙箱扫描说明

4667 测试。三次第三方审查（P1 SHIPPED / P2 初审 BLOCKING→修后 SHIPPED / 全量合并 SHIPPED WITH NITS）。

## [0.25.11] - 2026-08-08

### Added — CMP-4 实时 ClassDB 内省（2026-08-08，竞品 godot-mcp-go 深度对标产出）

- **新增 `engine` 工具组（editor-only）**：3 个 action——`class_info` / `search` / `get_inheritance`。走 editor 层直调 ClassDB（不经沙箱），让 AI 发现运行中引擎的实际可用类/方法/属性/信号/枚举。补静态 docs 工具（extension_api.json 4.7 快照，不含第三方 addon/自定义类/4.6/4.8 差异）的缺口。
  - GD 侧新增 `engine_commands.gd`（3 handler + ClassDB.class_get_property_list/method_list/signal_list/enum_list + get_class_list + get_parent_class + Variant.Type 名称映射 + SEARCH_LIMIT=100 防全量返回）。
  - 心智模型：静态查 docs / 实时查 engine。docs 是离线 4.7 快照，engine 是运行中引擎的真实 ClassDB。
  - 9 个新测试（`test/engine-tools.test.ts` TS 契约 + GD 契约 + 注册链路 + static-grep drift）。

## [0.25.10] - 2026-08-08

### Added — CMP-3 debug 组 Phase 1 断点管理（2026-08-08，竞品 godot-mcp-go 深度对标产出）

- **新增 `debug` 工具组（editor-only）**：3 个同步 action——`set_breakpoint` / `clear_breakpoint` / `list_breakpoints`。走 CodeEdit gutter 路径（竞品验证可行），断点进入 editor breakpoint map：gutter 可见 + 现行 game 命中 + 下次 run 同步保持。AI 能预置断点，用户 F5 运行后命中——从无到有的质变。
  - GD 侧新增 `debug_commands.gd`（3 handler + CodeEdit gutter + 二次校验 + 1-based→0-based 行号转换 + res:// 路径校验）。
  - Phase 1 限制：脚本必须在编辑器中打开且是当前活跃 tab（避免异步等帧复杂度，纯同步分发）。
  - 10 个新测试（`test/debug-tools.test.ts` TS 契约 + GD 契约 + 注册链路 + static-grep drift）。
  - 留 Phase 2：step/resume/pause + 栈帧/变量读取（需 EditorDebuggerPlugin + async 分流）。
  - 留 Phase 3：热重载 + 永不命中行检测 + hot callback 警告。

## [0.25.9] - 2026-08-08

### Added — CMP-2 game bridge runtime error 捕获（2026-08-08，竞品 godot-mcp-go 深度对标产出）

- **game bridge 通道新增 runtime error 捕获**（`src/scripts/mcp_bridge.gd`）：新增 `_ErrorCapture` 内部 Logger 子类，`_ready()` 注册 `OS.add_logger`，捕获游戏运行时 `push_error` / 脚本 setter 报错 / 信号回调错误，存入 ring buffer（MAX_ENTRIES=200）。AI 现在能看到游戏运行时错误，不再只靠 `take_screenshot` 间接推断——闭环调试。
  - 新增 2 个 bridge method：`get_errors`（支持 `since_seq` 增量查询 + `clear` 读即焚）、`clear_errors`（清空 buffer）。
  - 错误结构：`{seq, kind, message, code, function, file, line}`，`kind` 分 `error`/`script`/`shader`/`warning`。
  - 捕获全部 4 种 Godot ErrorType（NIT-1 修复后超越竞品只捕 SCRIPT/SHADER/WARNING）。
  - re-entrancy guard（`_in_log` flag）防 error storm 递归卡死；message/code/function/file `substr(0, 4096)` 截断防撑爆消息上限（NIT-4）；rationale 优先于 code（Godot 把错误文本拆两段，前者是人话描述）。
  - `_exit_tree()` 注销 logger（Logger 是 RefCounted，remove_logger 让引擎 logger 链释放引用）。
  - 11 个新测试（`test/regression/bridge-error-capture-contract.test.ts` GD 契约 + `test/game-bridge.test.js` 白名单 + `test/workflow.test.js` size 断言更新）。

### Security — CMP-1 editor 项目匹配检查（2026-08-08，竞品 godot-mcp-go 深度对标产出）

- **editor 连接建立后校验项目匹配**（`src/GodotServer.ts`）：连接成功后发 `editor_get_project_path` RPC 读 editor 的 `res://` 绝对路径，与 `resolveProjectPath()` 结果归一化比对。mismatch → disconnect + 返回 `connected: false`（走降级路径：`noFallback` → exit，否则 → headless）。防跨项目误操作（A 项目开 editor + MCP 配 B 项目 → 拿 A 场景树当 B 操作）。`editorProjectPath=null`（无 project.godot 上下文）→ 跳过校验不阻断。归一化：反斜杠→正斜杠 + 去尾分隔符 + Windows lowerCase + junction/symlink `safeRealPath` fallback。
  - GD 侧新增 `editor_get_project_path` RPC（`addons/godot_mcp_server/command_handler.gd`）：复用 `ProjectSettings.globalize_path("res://")`（与 `websocket_server.gd` `_get_project_dir()` 同款），不依赖 EditorInterface/打开场景。
  - 覆盖三条路径：首次连接（`establishEditorConnection`）、显式 rebuild（`rebuildEditorConnection`）、自动重连（`addOnReconnectHandler`，NIT-1 修复后补重校验 + handleEditorStall 降级）。
  - 10 个新测试（`test/editor-project-check.test.ts`）+ 4 个集成测试 mock 更新（`editor-fallback-integration.test.js` + `godot-server.test.js`）。

### Changed — rule-templates.ts 同步（触发 version bump 0.25.8→0.25.9）

- `src/tools/rule-templates.ts` bridge 段补 `get_errors`/`clear_errors` method 表行。触发 check-rules-version-bump 强制 version bump（0.25.8→0.25.9）。

## [0.25.8] - 2026-08-07

### Fixed — 2026-08-07 审查待办批量修复（5 批 × 60 项 → 26 项新代码 + 13 项核实已落地）

基于 2026-08-07 六份审查报告整理的 60 项真实待办，分 5 批修复。分支 `fix/batch1-gdscript-fake-success` + `fix/batch2-ts-reliability` + `fix/batch4-test-gaps` + `fix/batch3-security-depth` + `fix/batch5-docs-cleanup`（本批）。

- **批次1 GDScript 假成功与清理不对称（10 项 P1/P2）**：save_scene/load_sprite/screenshot 失败补 `quit(1)`（防假成功致数据丢失却报告成功）；_cleanup_peer_state 补清 _playtest_snapshot（防内存泄漏+误恢复）；_cmd_playtest_restore 加 Resource/Node 反向转换（防类型损坏）；export_commands/animtree/asset 类型校验与 null 守卫；recording MAX_ZERO_DELAY 达上限不重发；序列化补 _is_safe_value；inspect_node/query_scene_tree scene_path traversal 过滤。
- **批次2 TS 可靠性（7 项 + 3 项核实已落地）**：resetBridgeState 清 push 子系统状态；STARTUP_CLEANUP 临时设 FULL_SYSTEM_SCAN 让第二层也跑（防 no-op 虚假安全感）；health-monitor baseline 滑动重算（防冷启动误判）+ degraded 不被心跳过早清除（防掩盖工具层失败）；establishEditorConnection rebuild 显式 destroy；playtest owner_pid 多 peer 独占保护。核实已落地：nav bake 超时对齐 / headless spawn orphan 清理 / 心跳降级 B-T5 分流。
- **批次4 测试缺口（7 项 + 4 项 deferred）**：P3-6 socket 竞态并发测试（P0）；C# dotnet build 失败原子回滚测试；4 个 CI 守门脚本（rules-sync / matrix version / C7 目录式 / protocol-versions）。
  - *deferred 明细*（4 项）：① guard actionRisks CI 校验——当前无缺口（破坏性工具都已覆盖），留 follow-up；② bridge change_scene 断连 characterization——需 weekly GUI editor 环境真跑，留 follow-up；③ runtime auth 超时 characterization——同上需 weekly；④ EditorConnection 进程级状态/Windows GUI/项目内 addons——3 类已知盲区（无低成本测试方案），记录性质靠人工反馈。
- **批次3 安全纵深（2 项 + 3 项核实已落地）**：FileAccess READ 非 Godot 协议路径拦截（决策2 升级版，对齐 load() 非 res:// 拦截）；网络回连 API（WebSocketPeer/HTTPClient/StreamPeer）进沙箱清单；stripLiterals 扩 GODOT_PROTOCOLS 支持 res://+user://。核实已落地：execute_bpy 沙箱扫描 / headless 白名单 / defects detect 修正。
- **批次5 文档收尾（4 项 + 2 项外部提示词留用户）**：update-checker 门控文档漂移修正（README×2+CHANGELOG）；update-checker 门控语义健壮化（`=== 'false'` → `/^(false|0|no|off)$/i`，认 falsy 变体+大小写不敏感）；docs/telemetry.md safeErrorCategory 删除标注；launch_editor 崩溃恢复路径文档化（rule-templates editor 段）。
- **外部提示词文件（`D:/AI/提示词精选/godot-mcp-enhanced/`）**：提示词画像过时（#4）+ create_action_mixed 数字滞后 38→69（#6）不在本仓库，留用户更新。本轮所有审查已跑基线实测对照画像，审查流程验证有效。

### Changed — rule-templates.ts 同步（触发 version bump）

- `src/tools/rule-templates.ts` editor 段补「launch_editor 崩溃恢复」文档化条目（fire-and-forget 语义 + 非 PERSISTENT_SECRET rebuild 失败说明 + B-T5 心跳降级分流）。触发 check-rules-version-bump 强制 version bump（0.25.7→0.25.8）。

### Fixed — 2026-08-06 全风险面审查修复（6 份提示词 × 44 findings 分 5 批）

基于 `D:\AI\提示词精选\godot-mcp-enhanced`（通用版 + 专项1-5）对 v0.25.2~v0.25.7 新增 8 个子系统的全方位审查。报告见 Obsidian vault `开发日志/2026-08-06 *.md`（6 份）。

**P0 致命 bug**：
- **action-gate key 漏配**（`src/core/action-gate.ts:19`）：`GATED_ACTIONS['code-execution']` 写 `'runtime.execute_gdscript'`，但 execute_gdscript 实际工具名是 `script` → isActionGated 永不命中 → gate 形同虚设。一行修：`runtime` → `script`。补单测反向断言 + defects detect `action-gate-key-toolname-match`（CRITICAL 防漂移）+ check-contract C7
- **MRTR GODOT_MCP_ALLOW_UNSAFE_CONFIRM 绕过**（`src/index.ts:15`）：启动拦截 dangerousBypassFlags 漏此 env，生产误设则 AI 可自确认 token 直执。补列表
- **runtime_assert screenshot_diff 假阳性**（`src/tools/runtime-assert.ts:264`）：占位返 `pass()`（success:true）致 agent 视觉回归假绿。改返 `error_code: 'NOT_IMPLEMENTED'`

**P1 安全沙箱对称**：
- **overrides 注入不走沙箱**（`src/core/overrides.ts:80`）：installOverride 注入任意 .gd 到项目 autoload 段（_ready=任意代码执行），未调 scanGdscriptSandbox（与 execute_gdscript 严重不对称）。补沙箱扫描 + 双 opt-in 旁路（DISABLE_SAFETY/ALLOW_UNSAFE）
- **C# dotnet build 无沙箱**（`src/tools/script.ts:134`）：csharpValidateAndRevert 调 dotnet build 执行任意 MSBuild Target = RCE 面。加 `GODOT_MCP_PRIVILEGED_GROUPS=code-execution` opt-in 校验；**BREAKING**：已有 C# 项目的用户编辑 .cs 需设此 env 才走 build（未设则 skip）。回滚改原子写（tmp+rename）；抽公共 `runDotnetBuild` helper 消除 `validation.ts:913` 漂移

**P1 GDScript + 进程通信**：
- **playtest physics 锁 peer 断线无 restore**（`src/scripts/mcp_bridge.gd:_cleanup_peer_state`）：peer 断线后 Engine.physics_ticks_per_second 等全局值永久停留测试值。补 restore + step_pending 按 pid 过滤
- **`_collect_node_snapshot` 无递归上限**：大场景 OOM/栈溢风险。加 PLAYTEST_SNAPSHOT_HARD_STOP=50000 守卫
- **set_instance_property owner 误拒**（`addons/.../scene_commands.gd:183`）：`owner != root` 误拒合法嵌套 instance 子节点。改只拒场景根
- **test_assert property_equals 缺 BLOCKED 守卫**（`addons/.../test_commands.gd:33`）：可读 script 等敏感属性。补 BLOCKED + `_` 前缀 + `:`/`/` 守卫 + Object jsonify
- **EditorConnection reconnectExhausted 迭代中修改**（`src/core/EditorConnection.ts:490`）：handler 内调 disconnect().clear() 致后续 handler 静默丢失。三处 fire* 统一加 `Array.from()` 快照 + reconnectExhausted 补 try/catch

**测试加固**：
- `playtest-gd-contract.test.ts` 扩 4 describe 校验三副本 BLOCKED_PROPERTIES 含 instance + 字面量一致
- 3 个 e2e beforeAll 加 `.godot` rmSync（对齐 e2e-p1-p5:53 模式）
- `defects.ts:705` instance detect 加 command_helpers.gd 第 3 副本
- 新增 `runtime-assert-screenshot-diff.test.ts` 锁定 NOT_IMPLEMENTED known-limitation
- 新增 `overrides.test.ts` 3 沙箱扫描测试

**P2/P3 收尾**：
- nav bake timeout 改可配（`navigation.ts:493`，validateTimeout clamp 30-600）
- check-contract 新增 C7 action-gate key × tool_registry 一致性校验
- `docs/telemetry.md` sendBatch 段标注 Stage 0 stub + 新增 dotnet MSBuild Target 外传披露 + update-checker env 门控段更新
- help 候选路径加 `path.basename` 纵深防御
- update-checker 加 `GODOT_MCP_UPDATE_CHECK=false` env 门控

**基线订正**：T3「config.ts readFileSync 未包 try/catch」审查基线声称 open，实测 :37-39 已包 try-catch **已闭合**（提示词漂移）。

**第三方审查 NIT 修复（2026-08-07，commit af63b77）**：

- **NIT-1 [威胁面泄漏]**：`src/tools/validation.ts:912` validate_project 的 dotnet 调用未对称 gate（抽公共 runDotnetBuild helper 后 script.ts 做了 opt-in 但 validation.ts 漏）。补 `GODOT_MCP_PRIVILEGED_GROUPS=code-execution` 校验，未 opt-in 时 `status:'skipped'`
- **NIT-2 [workflow 必崩]**：`.github/workflows/editor-e2e.yml` undo_manager step 原用 `GodotServer.makeCtx()`（不存在）+ 错误构造签名，weekly 首跑必崩。新建 `test/e2e-testing-undo-manager.test.ts`（复用 e2e-resilience-editor 的 spawn + EditorToolExecutor 模式），workflow 改跑此 vitest 文件
- **NIT-3 [测试盲区]**：`test/script-csharp.test.ts` 补 PRIVILEGED_GROUPS gate 测试（现有 .cs 测试都走"无 .csproj"路径到不了 gate 校验，补 1 测试建空 .csproj + 不设 env 断言 skip）

**补充修复（5 个原 TODO 全部落地）**：

- **#1 EditorConnection 崩溃注入 + test_undo_manager editor 实测**（原标 TODO）：新增 `.github/workflows/editor-e2e.yml`，weekly（每周日 00:00 UTC）+ manual 触发，Ubuntu + Xvfb 跑 GUI Godot editor，设 `E2E_EDITOR=1` 启用 `e2e-resilience-editor.test.ts`（SIGKILL 崩溃注入重连 + N=5 并发串行 undo 安全），跑 `test_undo_manager.gd` 5 个 undo 行为测试（经 testing 工具 test_run editor 路由）。不阻塞主 CI，失败通知 last committer
- **#2 env 隔离 footgun lint 守护**（原标 TODO）：新增 `scripts/check-env-isolation.mjs` 扫 test/ 检测危险 env（UNRESTRICTED/DISABLE_SAFETY/SANDBOX/ALLOW_UNSAFE）直接赋值（绕过 stubEnv 致 afterEach restore 漏清），首版 warn-only（现有 60+ 处逐批迁移后升 error）+ package.json 加 `check:env-isolation` script
- **#3 security-path-traversal-task2/3 加 isolatePathEnv**（原标 TODO）：两测试文件 beforeEach 加 `isolatePathEnv({allowed:[tmpProj]})` 三件套（清 UNRESTRICTED + 设 ALLOWED + reset），防 setup.js 全局 UNRESTRICTED=true 致路径安全测试走旁路假绿。13 测试加 env 隔离后仍全绿
- **#4 e2e-bridge-get-node-layout 去 !CI 接 godot-matrix**（原标 TODO）：`RUN = GODOT_MCP_E2E_L2 && !CI` 改为 `RUN = GODOT_MCP_E2E_L2`（去 !CI），`.github/workflows/ci.yml` godot-matrix job 设 `GODOT_MCP_E2E_L2=1` + 把此测试加入 E2E step。bridge 字段级守护（core feature）现在 CI 真跑。e2e-asset-tools 仍需 GUI editor 不接（走 editor-e2e.yml）
- **#5 setBridgeProjectDir 检测 _sendLock 未 settle**（原标 TODO）：`game-bridge.ts:setBridgeProjectDir` 加 in-flight 检测——若 `_sendLock !== Promise.resolve()`（有 sendToBridge in-flight），记录 warn（可视化跨项目并发切换风险）。彻底修复需 per-project 锁（架构级改造，留 follow-up）

## [0.25.7] - 2026-08-06

### Added — P3 选做三批（分支 `feat/p3-selection`）

基于 `docs/plans/2026-08-06-p3-review-and-selection-plan.md`（3 路并行 Explore 核查）。commits: `9d73e72`(P3-1/P3-2) + `021fb6a`(P3-7) + `4a1031a`(P3-6) + `90f065e`(审查修复)。

- **P3-1/P3-2 版本同步收口**：`version-sync.mjs` 的 `TARGET_FILES` 加 `server.json`/`Dockerfile`，根治分发产物版本漂移（根 server.json 0.25.0、Dockerfile 0.24.0 vs package.json 0.25.7）。A 类 5 文件同步到 0.25.7。删除 `docs/distribution/server.json`（0.20.0 旧副本），根 server.json 为唯一真相源；`check-tool-count.mjs` 改读根。审查 SHIPPED WITH NITS（`docs/reviews/2026-08-06-p3-three-batches.md`）。
- **P3-7 C# 阶段一收尾**：`project_replace` 白名单加 `.cs`（原反向禁止）；`read_script` C# 分支补 `using` 列表提取；`edit_script` 验证回滚新增 `csharpValidateAndRevert`（调 `dotnet build --no-restore`，失败回滚；无 .csproj/dotnet 不可用时优雅降级）。generate_test/NUnit 延后。
- **P3-6 subscriptions/listen**：bridge 事件主动推送（server→client notification），三层改造 — addon GDScript `_push_event_to_peer`（watch/monitor `push:true` 模式）+ TS bridge 常驻 data handler（与 sendToBridge 临时 handler 共存）+ GodotServer `registerBridgePushHandler` → `notifications/resources/updated`。opt-in（默认 false，watch_poll/monitor_poll 保留向后兼容）。

### Fixed — P3-6 审查 BLOCKING（commit `90f065e`）

- **sendToBridge 误把 push 消息当响应 resolve**：`sendToBridge` L337 原 `resp.id != null && resp.id !== id` 在收到无 id 的 push 消息时不 continue，误 resolve 正在等待的 request。改为 `resp.id == null || resp.id !== id`（无 id 一律跳过）。76 个 bridge 测试验证无回归。

### Fixed — P2 第三方审查 B-1/I-1/I-2/I-3 + N1/N2/N4（commit `3b57b8b` + `d6fdbf7`）

- **审查 B-1 修复（critical security）**：`mcp_bridge.gd` 的 `BLOCKED_PROPERTIES` 新抄第 4 副本漏 `"instance"`，重开 I-2 ExtResource 注入 RCE。已补 instance + 扩 `defects.ts` detect 扫描范围到 `src/scripts/*.gd`。
- **审查 I-2 修复**：`playtest.step` 的 `frames=1` 在同一 `_process` tick 完成（physics 未推进），加 `_added_this_frame` 标记让加入帧不递减。
- **审查 I-3 修复**：`check:gdscript` 扩编译范围到 `src/scripts/`（原只编译 `addons/`，漏 `mcp_bridge.gd`）；补 GD 侧契约测试（B-1 类 BLOCKED_PROPERTIES 漂移守护）。

## [0.25.6] - 2026-08-06

### Added — P2 Wave2（commit `ff45af5`）

- **P2-4 确定性 playtest 四原语**：`game_playtest` action 新增 5 方法 — `playtest.seed`（锁全局 RNG）、`playtest.fixed_delta`（锁 physics 步长 `physics_ticks_per_second` + `max_physics_steps_per_frame=1` + `physics_jitter_fix=0`，不碰 `time_scale`）、`playtest.step`（单步推进 N 帧，走哨兵+pending 队列延迟响应）、`playtest.snapshot`/`playtest.restore`（结构+属性快照，5 个 accept 限制：不保信号拓扑/Resource 用 resource_path/不复活 free 节点/不保物理流/monitor 不在范围）。
- **P2-5 SEP-2133 extensions 声明**：`GodotServer` capabilities 加 `extensions['io.godot-mcp/runtime-bridge']`（description/version/capabilities），让 modern-era 客户端发现 enhanced 的 runtime-bridge + 确定性 playtest 能力。era-gated（2026-07-28 引入，legacy SDK strip 无害）。

## [0.25.5] - 2026-08-06

### Added — P2 Wave1（commit `9d7ab76`）

- **P2-1 overrides 注入 autoload**：`game_bridge` 工具新增 `install_override`/`uninstall_override` action，启动游戏前注入任意调试脚本（日志钩子/状态快照）到项目 `[autoload]` 段，key 用 `MCPOVERRIDE_` 前缀。新建 `src/core/overrides.ts`。源/目标路径过 `isPathInAllowedRoots`。`--overrides=` CLI flag / `GODOT_MCP_OVERRIDES` env 声明默认脚本（close 时批量卸载；⚠️ CLI flag 本身不 install，须 agent 调 action）。
- **P2-6 recipe 验证闭环**：`ui_draw_recipe` 绘制后 `await process_frame` 读回 `draw_result`（draw_signal_connected + node_valid），非 fire-and-forget。

### Changed — P2 收尾

- **P2-2 validate_scripts autoload**（关闭+纠偏）：核查发现 plan 措辞错误 —— autoload 感知早在 `validate_scripts`（`validation.ts:200-202` `extends SceneTree` + `_initialize` + `load`）落地，`validate_gdd` 实为纯 markdown 校验。补回归测试 + plan 纠偏块。
- **P2-3 nodeType RCE 审计收尾**：`scene-commit` node_add 从黑名单（9 项敏感类）收紧为白名单（`ALLOWED_COMMIT_NODE_TYPES` 58 类镜像 GD `ALLOWED_HEADLESS_TYPES`），堵第三方 addon 注册的 extends Node 恶意 class_name RCE。

## [0.25.4] - 2026-08-05

### Added — MCP 生态调研升级方案 P0（6/6）+ P1（7/7）

基于 `docs/plans/2026-08-05-mcp-ecosystem-research-and-upgrade-plan.md`。P0 协议层关键路径 + P1 协议适配。commits: `5887f2f`~`857f69d`(P0-1/P0-2) + `09b212d`(P0-4) + `d964c7c`(P0-3) + `7315325`(P0-5/P0-6) + `81f7c12`~`8b7e78d`(P1 全 7 项)。

- **P0-1 SDK v2 升级**：`@modelcontextprotocol/sdk` 1.29 → `@modelcontextprotocol/server` 2.0（包名拆分 / `setRequestHandler` method 字符串化 / Node 20+ / zod v4）。用 `serveStdio` 默认双时代行为，2025-era 客户端零破坏。
- **P0-2 MRTR 改造**：`confirm_and_execute` 改用 `inputRequired` 双时代模式（2026-era 返 `inputRequired` result，2025-era 走 `elicitInput`）。
- **P0-3 action 级 capability gate**：默认 gate RCE action（execute_gdscript/execute_bpy/blender），`manage_tools` activate/deactivate 动态开关。
- **P0-4 UndoRedoManager 补全测试**：reference op + asset_placer undo 回归测试。
- **P0-5 runtime_assert 工具**：agent 任意时刻验证节点状态/场景结构/屏幕文本/性能/截图对比，不必走 workflow。
- **P0-6 help 工具**：工具表分层压缩 + help 按需展开，省 4000-8000 tokens。
- **P1-1/P1-2 idempotentHint + annotations 进 matrix**：idempotentHint 派生规则改进 + annotations 进 capability-matrix。
- **P1-3 SEP-2575 opt-in modern era**：双时代支持（2026-07-28 modern era opt-in）。
- **P1-4 SEP-2549 cacheHints**：cacheHints 配置 + listChanged capabilities 补全。
- **P1-5 视觉成本层级**：`detail=full/thumbnail/ascii`（screenshot 工具 token 成本分层）。
- **P1-6 契约检查独立 CI job**：`check-contract.mjs`，6 项核心校验。
- **P1-7 SEP-2577 per-request logLevel**：logging 合规化（修 2 个 pre-existing bug）。

### Changed — 测试覆盖加固批次（P2-8..P2-12 + P1-2/P1-3/P1-4 + N-1，审查 SHIPPED WITH NITS）

纯测试加固，无用户可见行为变化。对应 2026-07-10 测试覆盖审计遗留项 + coverage batch 审查 nit 闭环。

- **P2-8 health-monitor 状态恢复断言 + P1-2 WS 断连批量 reject 故障注入**（`20b20c8`）。
- **P2-9 resetReconnectState 直接单测**（`196485e`）。
- **P2-10 场景树并发竞争真测试**（`641738d`）。
- **P1-4 scene 操作状态反查断言**（`d7f5347`）。
- **P1-3 统一 executeGdscript happy/失败 mock 工厂**（`1010860` + `125239d`）。
- **P2-11 ui schema 瘦身消除 check-token-budget WARN**（`bbca356`）：ui inputSchema 8921B→3560B。
- **N-1 修复 build-matrix TOP5 渲染乱码**（`2985d1b`）。
- **P2-12 slimSchema 直接单测**（`f31c95a`）。

### Fixed — N-3 流程清理

- **N-3 mock-results.js docstring 精度**（coverage-batch 审查 N-3）：去易漂移的具体行号，改述为"对齐 ExecuteGdscriptResult 的 compile/run/sandbox/binary 四种字段形态"。


## [0.25.3] - 2026-08-01

### Fixed — 全天审查 BLOCKING 根治 + NIT 收尾

- **fix(testing): arena 前缀碰撞 BLOCKING 根治（方案 B `_mcp_test_persistent` meta opt-out）**：修复 P2-12 二期 async 改造引入的 arena 在测试间被误 free（第 2 个测试起 SCRIPT ERROR）。根因：`await process_frame` 让 `queue_free` 帧末落地，命中 `_McpTest` 前缀清理规则的 suite 级 arena 被误清。修复：`mcp_test_runner.gd:_free_mcp_test_nodes_recursive` 加 meta opt-out，arena 设 `_mcp_test_persistent`。运行时对照实验闭环（修复版 EXIT_CODE=0 / 对照组 EXIT_CODE=1）。
- **refactor(editor): NIT-3 抽 `_runWithOpTimeout` 辅助方法**：nav_bake 与 test_run 重复结构抽私有方法。实施中修复 `return` 未 `await` 致 reject 绕过 try/catch 的隐藏 bug + 回归测试。
- **feat(security): NIT-2 bpy-sandbox 补 `%` 格式化构造检测**：新增 `detectBpyFormatStringBypass`（对齐 gdscript-executor C-01-fix:217），检测 Python `"os%s" % ".system"` 等价拼接绕过。+ 3 测试。
- **chore(testing): NIT-1 删 testing.ts textResult 死代码**。
- **docs(review): 全天审查报告** `docs/reviews/2026-08-01-full-day-review.md`，SHIPPED。

## [0.25.2] - 2026-08-01

### Added — P2-12 一期 McpTestSuite 移植（editor 路线，关闭 P1-5）

AI 可写标准化 GDScript 测试套件（`extends McpTestSuite`），editor 模式 `testing` 工具执行。借鉴 godot-ai MccpTestSuite，走 enhanced headless/editor 三层架构的 editor 路线（独立 addon 进程，非主线程）。

- **feat(testing): McpTestSuite 框架 + test_run/test_manage 工具**：移植 godot-ai 4 文件到 `addons/godot_mcp_server/testing/`：`mcp_test_suite.gd`（断言 latch + track + skip + SCRIPT ERROR capture + editor_undo/redo，去 McpLogBuffer/McpScenePath 依赖）/ `script_error_capture.gd`（原样）/ `mcp_test_runner.gd`（同步路径 + 发现 + leak cleanup，丢 serviced/checkpoint transport 防饥饿 —— 一期限制 suite <30s，二期补 deferred-response hard gate）。TS 侧新增 `src/tools/testing.ts`（editor-only，headless 硬返 EDITOR_ONLY）+ `editor-method-map.ts` 登记 testing 族 + `module-loader.ts` 自动注册 + `static-grep.ts` EDITOR_COMMAND_ROUTING 补 test_run/test_manage。
- **test(undo_manager): P1-5 套件覆盖 5 方法**（关闭 P1-5）：`addons/.../testing/suites/test_undo_manager.gd` 5 test 覆盖 undo_manager.gd 全部 5 func（setup / create_action_mixed / _add_method freed 守卫 / _apply_op property do+undo / _apply_op unknown type fallthrough）。P1-5 此前零行为测试（headless 编译期拒绝 EditorUndoRedoManager），随本期 editor 路线落地关闭。
- **chore(tool-count): 36 工具 / 205 action 同步**：build-matrix 重建权威源（35→36 / 203→205），20 处文档漂移同步（README/manifest/README.en/server.json/distribution/migration + rule-templates.ts/godot-mcp-core.md 独立副本）。version bump 0.25.1→0.25.2（独立副本同步约束）。

### 限制（一期边界，诚实标注）

- **不测编辑器操作 undo 合约的 transport 防饥饿**：长 suite（>30s）会饿死 editor WS keepalive。二期补 deferred-response hard gate（抄 godot-ai v3 drain-and-reject）。
- **test_undo_manager.gd 5 测试需本地 editor 实测**：CI godot-matrix job 双版本跑 e2e，但 undo_manager 5 测试的 editor 实测需本地 `test_run(suite="undo_manager")` 确认（headless 无 EditorUndoRedoManager）。TS 侧仅测 EDITOR_ONLY 拒绝路径 + 路由登记。

## [0.25.1] - 2026-07-31

### Fixed — 竞品对比批①-④ 落地（feat/competitor-followups，审查 SHIPPED WITH NITS）

- **docs(tool-count): 工具数口径修正**（批①，`e650053`）：核实发现 21 处文档漂移（28/29/33/130+ 五种过时数字），统一为权威值 35 工具 / 203 action（capability-matrix CI 锁定）。最高优先：`src/tools/rule-templates.ts:24` 与 `.claude/rules/godot-mcp-core.md:10` 独立副本重新同步（防 `setup_project_rules` 下游污染）；`docs/distribution/server.json` 防 MCP Registry 错误扩散。version bump 0.25.0→0.25.1（独立副本同步约束）。
- **chore(tool-count): CI 校验脚本根治漂移**（批②，`05ef998`）：新增 `scripts/check-tool-count.mjs`（仿 check-token-budget.mjs，readFileSync 不走 git / 导出纯函数 / 退出码 0-1），从 capability-matrix.json 动态读权威值校验各文档手写数字，支持 negate（反向断言「不应残留 130+」）和双捕获组（rule-templates/core.md 工具数+action 数）。补 `check-rules-version-bump` 只校验版本不校验内容的盲区。+ 6 个单测 + ci.yml 接入。
- **feat(process): P0 周期 orphan 扫描 + P1 启动清理**（批③，`e46ead6`）：`GodotServer.run()` 挂 60s setInterval 周期调 `killOrphanGodotProcesses`（60s 规避内部 30s 节流，unref 不阻塞退出，close() clearInterval 防竞争，第一层只扫本会话 `_spawnedGodotPids` 不误杀用户 Godot）；新增 `STARTUP_CLEANUP` feature flag（默认关 opt-in）启动时清理上一会话残留，不 await 避免拖慢启动。godot-ai 的 detached+lease+reaper 不适用 enhanced（stdio 单 client）不照搬。
- **test(gdscript): command_helpers 纯函数行为测试**（批④，`1d2e56a`）：补强 GDScript 侧零行为覆盖（capability-matrix L2 从 none 35 → partial 1）。用 executeGdscript 在 headless `--script` 模式覆盖 `values_equal`（同类型/Array↔Vector3 分量比/int↔float/bool↔int fallback）/`parse_vec3`/`has_path_traversal`。复用 e2e-p1-p5 的 skipIf 无 GODOT_PATH 模式防 CI 假绿。CI godot-matrix job 双版本（4.6.3/4.7.1）跑。
- **fix(nav): N1 补全 bake_mesh_async 末行 freed 守卫**（`b1b9f51`，两天批次审查发现）：`nav_commands.gd:196→198` 末行属性访问缺 `is_instance_valid` 守卫，deadline 耗尽退出后 nav 可能被并发 peer 删除（MAX_PEERS=5），访问 freed 对象 → GDScript SCRIPT ERROR。对齐同文件 :144（create_region_async 末行）。配套两天批次审查报告 `docs/reviews/2026-07-31-two-day-batch-review.md`（130 commits，SHIPPED）。
- **docs(review): 批①-④ 第三方审查报告**（`12b4344`）：`docs/reviews/2026-07-31-competitor-followups-batch1-4.md`，SHIPPED WITH NITS，无 Blocking。

## [0.25.0] - 2026-07-30

### Security — A-RCE 批次（headless RCE + 沙箱硬化）

- **P1 headless instantiate_class 合并白名单**：`src/scripts/godot_operations.gd` 移除 `is_parent_class("Node")` 兜底（Node 是 Node 的父类 → `extends Node` 恶意脚本绕过 → `_ready` RCE，不经 execute_gdscript 沙箱），改 `ALLOWED_HEADLESS_TYPES`（NODE_TYPES ∪ CONTROL_TYPES ∪ Control − Node）双分支∈检查，对齐 editor `node_commands.gd` 纯白名单。**BREAKING**：`create_scene(root_node_type="Node")` / `add_node(node_type="Node")` 被拒（罕见，用 Node2D/Node3D/Control 或 execute_gdscript）。
- **P1 self_update dest 符号链接校验**：`src/core/addon-version.ts` updateAddon/readAddonVersion 补 `safeRealPath(dest)+isPathInAllowedRoots`，堵 `addons/` 子段符号链接 cpSync/readFileSync 跟随写出/读出 allowlist 外（monorepo 共享 addon 常见）。
- **P2 execute_bpy 危险 API 扫描**：新增 `src/core/bpy-sandbox.ts` `scanBpySandbox`（os/subprocess/eval/exec/__import__/ctypes，negative lookbehind 避免误报 `bpy.ops.image.open()`），对齐 execute_gdscript `scanGdscriptSandbox` 纵深防御；warnings 非空 BLOCK（除非 `GODOT_MCP_DISABLE_SAFETY=true`）。
- **P2 profile 硬隔离**：`src/core/ToolDispatcher.ts` `executeToolCall` 入口加 `isToolAllowed` 强制检查（原仅 getFilteredTools 广告层），堵被转发 MCP 客户端调用 TOOL_GROUPS/slim 过滤工具。
- **ADVISORY godot_path 白名单**：实现 `GODOT_MCP_ALLOWED_GODOT_PATHS` env（分号分隔，realpath 归一），接入 validateGodotBinary/detectGodotVersion/findGodot 全出口，签名校验之上的硬隔离。
- **detect 假绿修正**：`rce-script-branch-no-node-check` 不再把 is_parent_class 当充分守卫（+反向 Node 不在白名单）；`set-prop-no-type-whitelist` 扩扫 headless。
- **Docs**：update-checker 披露 HTTP_PROXY/HTTPS_PROXY/NO_PROXY 遵守（刻意不设 `trustEnv=false`，避免断企业代理用户）。

### Fixed — Reliability (B 批次)

- **P1 nav bake 请求超时对齐**：`EditorToolExecutor` nav bake `conn.request` 传 `{timeoutMs: NAV_BAKE_OP_TIMEOUT_SEC*1000}`（原默认 30s），消除 >30s 烘焙误报 `editor_disconnected/do_not_retry`（GD 实际烘成但客户端禁重试）。
- **P1 headless gdscript spawn orphan 清理**：`gdscript-executor` spawn 注册 `_spawnedGodotPids`（exit/error/timeout 三路径 unregister）；`GodotServer.close` 遍历活跃 spawn `killPidTree` best-effort 清理 in-flight（原只 kill run_project 长进程，挂起脚本+关闭→孤儿无兜底）。
- **P1 心跳降级区分 timeout/refused**：pingFn catch 保留 err.code；`REQUEST_TIMEOUT`（TCP OPEN 主线程卡死）→ `handleEditorStall` 降级；`NOT_CONNECTED/CONNECTION_LOST`（下线/重启）→ 不 `disconnect` 抢占，让 EditorConnection 20 次退避自动重连兜底。重连成功 `hm.reset()` 复位 connected；重连耗尽 `reconnectExhausted` 兜底降级。
- **P2 半开 HOL 预检**：`EditorToolExecutor._executeInner` 入口查 `healthMonitor.getState()`，reconnecting 时即时返 NOT_CONNECTED，跳过 30s conn.request 等待（串行 executeChain ×30s HOL 放大）。
- **P2 全系统扫跳过 --editor**：`fullSystemScanGodot` Windows PowerShell + POSIX sh 过滤加 `--editor` 排除，opt-in 开启时不误杀同项目编辑器。
- 5 条 defects detect 补全（nav-bake/HOL/spawn/heartbeat/fullsystem-scan；#1/#2/#4 原零 detect）。

### Fixed — Correctness (C 批次)

- **P1 adapter env 白名单合并**：14 adapter（含 codex TOML / opencode environment）env 写入抽 `buildEnv(godotPath, oldEnv?)` 共享 helper，reconfigure 时白名单保留 `ALLOWED_PROJECT_PATHS` / `GODOT_MCP_BRIDGE_*` / `GODOT_MCP_EDITOR_*`（原覆盖致用户配置重跑 setup 静默丢失；复发 cli-configure-env-field-overwrite）。
- **P2 nav freed 对象访问**：`nav_commands.gd` 两处 freed 分支删 `nav.bake_finished` 访问，直接 return（对齐 headless navigation.ts:45；freed 对象属性访问致 -32003 丢失）。
- **P2 nav status 动态**：bake status 按 success/`_bake_state["done"]` 派生（bake_completed/bake_failed/bake_timeout），非硬编码（原 success:false 与 status:bake_completed 矛盾）。
- **P2 doctor stripBom**：`doctor.ts` 改用 `readJsonForCheck`（含 stripBom），带 BOM 的 mcp-godot.json 不再静默吞错。
- **P2 readCache 字节上限**：`update-checker.ts` readCache 加 `statSync` 64KB + `latest.length<=64`（防大文件/恶意文件启动期 OOM）。
- **P2 updateAddon 原子化**：`addon-version.ts` 裸 cpSync 改 staging+校验+备份+平台 rename（POSIX rename 原子 / Windows rm+rename+dest.bak 备份回滚），中断不留破损 addon。
- **P2 adapter 文件权限保持**：13 adapter 原子写抽 `writeFileAtomicWithMode`（statSync 旧 mode + writeFileSync{mode}），Unix 保持 0o600 / Windows no-op。
- 7 条 defects detect 补全。

### Added — Telemetry Skeleton (Stage 0, zero egress)

- **feat(telemetry): 新增匿名遥测骨架**（`src/telemetry/`，opt-in 默认关闭，阶段 0 endpoint 空零外传）。`GODOT_MCP_TELEMETRY=true` 启用，`CI=true` 强制关闭。ToolDispatcher after-hook 记录 tool 名 + success + duration_ms + 错误分类（白名单脱敏）+ 加盐 sha256 项目 hash；红线：绝不收集源码/路径/项目名/editor 日志/邮箱 IP 账号。详见 `docs/telemetry.md`。
- **诚实披露 update-checker 外传点**：`docs/telemetry.md` + `README.md` + `README.en.md` 明确标注——每次 MCP server 启动时 `src/core/update-checker.ts` 的 `fetch(REGISTRY_URL)` 被动 fetch npm registry（24h 缓存）。**[2026-08-07 更新]** v0.25.7 起已加 `GODOT_MCP_UPDATE_CHECK=false`(或 `0`/`no`/`off`,大小写不敏感)门控,原文"当前无 env 门控"已过时;`self_update` check action 不受门控(用户主动查询)。

### Fixed — Nav Bake Accuracy (C4 async-dispatch)

- **MCP 调用路径 nav bake_result 准确**：`nav_create_region(bake=true)` / `nav_bake_mesh` 的 bake_result 从乐观 `navigation_mesh != null` 改为 bake 真正完成后 `get_vertices().size() > 0` 判据。
- 实现：A-lite 精确局部化 async-dispatch——`websocket_server` 按 `method.begins_with("nav_")` 分流到新增 coroutine 入口 `handle_nav_async`，非 nav 仍走同步 `handle`（30+ handler 契约不变，packet 循环不串行化）。
- bake 完成检测：`bake_finished` 信号 + Dictionary holder（GDScript 4 lambda by-value 实测）+ 循环内 `is_instance_valid` 守卫 + 超时退化兜底（fallback 方案，Task 0 实测 NavigationRegion3D 无 is_baking 属性）。
- 心跳：nav bake 长操作经 `EditorToolExecutor` 接线 `operation_start/end`（EditorConnection 已有方法）暂停心跳，GD P1#3 hard timeout 兜底。
- headless 侧：`navigation.ts` 同款 fallback + `get_vertices().size()`（`extends SceneTree` 无 `get_tree()`，用 `await process_frame`）。
- **已知局限**：redo 路径 bake 仍乐观（editor undo 系统 `commit_action` 同步执行 do_ops，MCP 层插不进 await）。workaround：redo 后调 `nav_bake_mesh` 走 MCP 路径得准确 bake。
- 详见 `D:\GitHub\godot-mcp-enhanced\docs\superpowers\specs\2026-07-28-c4-nav-async-dispatch-design.md` + plan。

### Fixed — Test Quality

- **e2e beforeAll 清理 `.godot` 缓存**：`test/e2e-p1-p5.test.ts` 的 `beforeAll` 加 `rmSync(test/e2e-scene/.godot, recursive)`，本地运行以 CI fresh-checkout 干净状态起步，防过期导入缓存致 P3-import 的 `.godot/imported` 存在断言命中残留目录而假绿（:101，报告4 P2-10）。
- **弱断言精确化**：机械转 576 条 `includes().toBeTruthy()` → `toContain`（括号感知 codemod，贪婪切分 + receiver 白名单守卫，排除复合 `||` / 函数调用 / negation）+ 鉴权维度 5 条语义强化（inputSchema 形状 / suggestion 类型，delete-red）。gate 弱计数 1349 → 768，上限 1400 → 810（:99，报告4 P2-7）。

## [0.24.1] - 2026-07-27

### Fixed — Documentation Sync

- **rule-templates.ts 同步**：第三方审查（`docs/reviews/2026-07-27-get-node-layout.md`）发现 commit `3d11541` 改了 `.claude/rules/godot-mcp-bridge.md` + `godot-mcp-engine-quirks.md`（get_node_layout method 表 + 节点定位段）但未同步独立副本 `src/tools/rule-templates.ts`（违反 `AGENTS.md` 独立副本同步约束，CI `check-rules-version-bump.mjs` 不校验内容 drift）。本次补齐：method 表加 get_node_layout 行 + engine-quirks 模板补「节点定位与坐标实测」整段（含 Node3D.scale bullet 顺手补 ★ 标记）。

### Docs — Process

- **AGENTS.md 加三段强制流程**：(1)「改动 `.claude/rules/` 后」核查 step；(2)「plan 落地后必出第三方审查文档」；(3)「完成前必登 memory」。源于 get_node_layout PR 第三方审查反馈 + 用户反馈 memory/review 双断档。
- **新增 `docs/reviews/` 目录**：补 7 月 5 条断档链路的第三方审查文档（get-node-layout / client-adapters / ci-godot-matrix / self-update / batchf），每条派独立 code-reviewer 子 agent 审查。

## [0.24.0] - 2026-07-25

### Added — Self-update（Godot AI 追赶 3/3）

- AI 客户端配置 adapter 从 4 个扩到 **13 个**（+9：Claude Desktop / Windsurf / Cline / Zed / Gemini CLI / Antigravity / Trae / Cherry Studio / Qwen Code），对标 Godot AI 19 client auto-configure
- `ClientAdapter` 接口加必需 `scope: 'project' | 'global'` 属性
- scope 分布（plan 前置核实）：**global 8**（Codex/Claude Desktop/Windsurf/Cline/Zed/Antigravity/Trae/Cherry Studio）+ **project 5**（Claude Code/Cursor/OpenCode/Gemini CLI/Qwen Code）
- BOM 防御：`json-config.ts` 加 `stripBom` + `readJsonForCheck`，所有文件型 adapter 的 `isConfigured` 统一经 `readJsonForCheck`（修复带 BOM 合法配置被误判 → doctor 误报 + setup 破坏幂等）
- user-state 字段 per-client 白名单保留（Cline `disabled`/`autoApprove`、Cherry `isActive`/`installSource`、Antigravity `disabled`/`disabledTools`、Gemini CLI `trust`/`timeout`/`includeTools`/`excludeTools`、Qwen Code `trust`/`includeTools`/`excludeTools`/`timeout`/`description`、OpenCode `enabled`）
- `setup` / `doctor` 日志标 `(global)`/`(project)` 让用户知情改了哪些全局配置
- Cherry Studio entry 含 `type:"stdio"`（schema enum 强制，唯一需 type 的 client）
- 注：client adapter 是 CLI 侧配置，不进 capability-matrix（非 MCP 工具能力）
- 新增 `self_update` 工具（action=check/update）：check 查 npm 最新版 + 各项目 addon 版本漂移（只读，免确认）；update 覆盖安装包内 addon 到指定项目（需确认，三层路径校验 + 降级保护）
- MCP 服务端启动异步查 npm registry，有新版 stderr 提示（24h 缓存，失败静默）
- 单工具 + action enum 设计避 `guard.ts:65` confirm 门旁路；readOnly 模式拒整工具

### Fixed — Security（批次 A：RCE + 路径穿越，2026-07-23）

- A1 data-import `class_path` 补 root 校验（堵 RCE，gdscript-template-injection 复发实例）
- A2/A6/A7/A9 TS 路径参数统一 resolveWithinRoot
- A3 workflow user://.. 穿越×3 段级拒绝
- A4 game-bridge symlink 检查移到权限收紧前
- A5 asset_factory material load 补 has_path_traversal
- A8 logger error + call-recorder msg 套 sanitizeMsg
- A10 ui/scene property 改走 coerce_property_value + 删本地 blocked（instance 纵深统一）

### Fixed — Reliability（批次 B：降级链路 + 进程通信 + 资源写原子化，2026-07-23）

10 条可靠性 finding 修复（5 份审查：专项2 可靠性 4 条 + 通用版进程通信 6 条）：

- **降级链路统一（B1+B2+B3+B6）**：B1 evaluateState 按 errorType 分流（仅 heartbeat 驱动 reconnecting，工具失败不再误降级）；B3 心跳用独立 5s 超时（原复用 30s，TCP 半开降级 ~225s→~85s）；B2 handleEditorStall disconnect 清 zombie；B6 重建后 setState('connected') 即刻复位
- **进程通信（B4+B5）**：B4 连接类错误结构化 err.code（do_not_retry 覆盖 Disconnected/JSON parse error，Executor 合并 I-12 分支）；B5 fireDisconnect/fireReconnect try/catch 容错
- **资源写原子化（B7）**：17 处 ResourceSaver.save 改 tmp+rename 原子提交（三环境：headless godot_operations.gd 9 处 + addons 3 处 + TS 生成 5 处），防超时 kill 产半截损坏资源阻塞项目加载
- **advisory（B8+B9+B10）**：isConnected 活性语义 JSDoc；orphan 崩溃恢复 opt-in 文档；authTimeoutMs 参数化

### Fixed — Editor（mcp_editor.key 多实例互删，2026-07-23）

- **editor-secret-cross-instance-delete**：`addons/godot_mcp_server/websocket_server.gd` `_delete_secret_file` 原无条件 `DirAccess.remove_absolute(_secret_file)`，多个 editor 实例（或禁用→启用插件）共享固定路径 `.godot/mcp_editor.key` 时，任一实例 `_exit_tree` 会删掉仍存活实例的 key。现象：editor 日志称 `Auth secret written` 但文件找不到；TS 端 TTL 缓存（5 min）过期后重连读不到 key → editor 工具连不上。改为删前 `FileAccess.get_file_as_string` 校验 `on_disk == _secret`，只清自己生成的 key（读失败返 "" != _secret 也不删，安全侧）。defects.ts 加 FIXED 条目（detect 查 `on_disk == _secret`）+ 计数 80→81。

### Fixed — Correctness（批次 C：协议契约 + 返回值语义 + undo 完整性 + 参数校验，2026-07-23/24）

12 条正确性 finding 修复（5 份审查协议正确性/参数校验段 + addons GDScript 正确性 + data-import）。**C4 deferred**（架构阻塞，见末段）：

- **协议契约（C1+C3）**：C1 `sync_commands.gd` `_on_node_added/_on_node_removed` 改用现成 `_plugin` 字段（删 dead `_command_handler.get_plugin()` indirection——command_handler extends Node 无此方法，has_method 恒 false→传 null→get_edited_scene_root(null) fallback get_child(0) 错场景）；C3 `websocket_server.gd` params:null 改 reject -32602（原 `_rpc_params != null and not is Dictionary` 的 and 短路放行 null→Dictionary 强类型 SCRIPT ERROR 中断帧 packet 循环）
- **返回值语义（C9）**：`test_commands.gd` test_assert 改用 `CommandHelpers.values_equal` 类型感知比较（原 str() 比较 str(Vector3)≠str([10,0,5]) / str(true)≠str(1)，致 Vector3 vs Array / bool vs int 断言永不等；values_equal：同类型直接 ==，Array↔Vector2/3/Color 分量比，bool↔int 严格不等，int/float 宽松）
- **undo 完整性（C10+C11+C12）**：C10 `animtree_commands.gd` add_state/add_transition/set_blend 加 create_action_mixed undo（原仅 create 有 undo，Ctrl+Z 只撤 create；undo: add_state→remove_node / add_transition→remove_transition / set_blend→property old_val）；C11 `node_commands.gd` batch_add_nodes commit 后扫孤儿 is_inside_tree()+free()（GDScript 无异常机制，commit 失败已 instantiate Node 孤儿 leak）；C12 edit_node/set_instance_property 记 undo 前查 PROPERTY_USAGE_READ_ONLY 跳过只读（原 old_val=node.get(key) 对只读/不存在属性返 null→undo 回放 set(key,null) 错误赋值，加 _get_property_usage helper）
- **参数校验（C13+C5）**：C13 `ui_commands.gd` set_params 加 `_theme_has_property` 守卫（theme.set 前校验 Theme 有效属性，避免无效 key silent no-op/动态属性污染）+ default_font/stylebox load null 守卫；C5 `path_generator.gd` resolve_points strip "root/" 前缀（对齐 command_helpers.find_node，内联 strip 保 path_generator 纯几何静态类独立性）
- **TS 正确性（C2+C6+C7+C8）**：C2 `gdscript-executor.ts` extractCompileError 改 \b 词边界正则（原裸 includes 致用户 print("Parse Error: debug") 误判 compile 失败，marker/no-marker 两路径共用一处覆盖）；C8 proc.on('error') :1344 + catch :1143 裸 rm(sessionDir) 改 retryRm（对齐 timer/close，Windows EPERM 容错）；C6 `data-import.ts` csv_content 分支前置 size 守卫（原后置太晚，MCP SDK JSON.parse 阶段已载入 OOM）；C7 data-import GD 模板 `.tmp.tres` 自清从只扫 _output_dir 扩为 `_clean_tmp_global("res://")` 递归扫全局（跨 output_dir 残留，对齐 godot_operations find_files 跳过 .godot + depth≤10）
- **C4 deferred**：nav bake accurate bake_result（coroutine await + vertices_count 判据）——同步 dispatch（command_handler return 无 await + websocket_server not response is Dictionary 检查）不支持 coroutine handler，含 await 会使 handle_nav_create_region 成 coroutine 返 state 命中 -32603（比原 bake_result 不准的 bug 更糟）。需 async-dispatch 重构或 sync-bake API 研究（架构阻塞，超 bug-fix 范畴）。当前 bake 作 do_method 入 undo do_ops（P1 fix 保留），bake_result 乐观（!=null），`defects.ts` nav-bake-in-undo-action deferral 注释跟踪。

defects.ts 加 12 条 FIXED detect（C1/C2/C3/C5-C13）+ 计数 81→93。C4 由 nav-bake-in-undo-action（P1 bake 在 do_ops fixed）+ deferral 注释跟踪，不加新 OPEN detect（accurate bake_result 是架构 follow-up，非 bug-fix 可修）。

### Fixed — Tooling（批次 D：asset/android 工具游离，2026-07-24）

- **asset-android-tool-orphan（D1）**：`src/core/tool-registry.ts` asset/android 工具在 module-loader 注册（`module-loader.ts:57,71,75`）但不在 `TOOL_GROUPS`/`ALWAYS_ALLOWED` → `isToolAllowed('asset'/'android')` 恒 false（发现层 tools/list 隐藏 + profile 不强制，执行层 ReadOnlyGuard 兜底非 RCE）。补 `asset`(requires editor) + `android`(requires []) 2 组，toolToGroup reverse map + activeGroups + getFilteredTools 链自动派生一致。方案 a（不修 executeToolCall，避免破坏 advanced-proxy delegateCall 逃生舱）。android requires:[] 核实（`android.ts:212` deploy=spawnGodot headless export，无 EditorConnection）。

**D2 撤销**（find_node 内置 has_path_traversal）：经 eng-review + memory [[nodepath-traversal-category-error]] 核实为范畴错误复活（批次 A A11 已否决同建议）——has_path_traversal 是 resource 范畴（`command_helpers.gd:46` 注释 "resource path"），find_node 出口 get_node_or_null 纯场景树，NodePath `..` 是 Godot 合法父引用（`../Sibling`）非 fs traversal。D2 转 follow-up（NodePath `..` 策略统一：node_commands:51 项目拒 .. vs memory 范畴错误，历史痕迹需项目方拍板；若对齐 memory 撤既存 8 处节点路径前置，若禁 .. 走 schema pattern 非内置）。

**D2 follow-up 闭环（2026-07-24，方向 A）**：用户拍板撤节点路径前置（对齐 memory 范畴错误判断）。撤 6 处节点路径范畴 `has_path_traversal` 前置（`node_commands:52/108/161/231` + `asset_placer:154/203`）——范畴错误修正：`has_path_traversal` 是 resource 范畴（res:// fs traversal）误用于 scene tree 节点路径，get_node_or_null 受 SceneTree root 子树限制，`..` 是合法父引用（`root/A/../B` 等价 `root/B`）不能逃逸 fs。撤前置后 get_node_or_null 兜底（null→报 not found，-32002 与撤前同 code）。保留 6 处资源范畴前置（command_helpers:203 / scene:23 / ui:387 / asset_commands:112 / asset_factory:131，res:// 真 fs traversal）。memory 分类更正：原「8 处节点路径」误把 resource scope 的 scene/ui 算入，实测节点路径 6 + 资源 6 = 12。defects detect `nodepath-traversal-category-error`（两文件 CommandHelpers.has_path_traversal 计数=0）防复发。

### Fixed — Bridge（take_screenshot null 崩溃吞错，2026-07-24）

- **bridge-take-screenshot-null-crash-swallow**：`src/scripts/mcp_bridge.gd` `_cmd_take_screenshot` 的 `get_viewport().get_texture().get_image()` 链无 null guard，`get_image()` 返回 null（窗口后台/viewport 未就绪/DummyRenderer）时 `img.save_png()` 触发 runtime error 中断函数，`_handle_message` result 停 null → promote error 不触发（null 非 Dictionary）→ 返回 `{"result":null}` 吞错（客户端只见 null，既无 result 也无 error，无法定位）。补 viewport/texture/img 三层 null guard 各返结构化 `{"error":{code:-3,message}}`，`_handle_message` promote error 触发客户端可见。defects.ts 加 FIXED detect（`_cmd_take_screenshot` 函数体含 `get_image()` 必须有 `== null` 守卫）+ 计数 96→97。

### Not Fixed — 经审查否决

- ~~A11 find_node traversal~~：eng-review 否决（范畴错误）。find_node 唯一出口 `root.get_node_or_none` 纯内存，返 Node 零流入 load/DirAccess；NodePath `..` 是 Godot 父节点引用语法不逃逸场景树。若需禁 node_path `..` 应走 schema 契约变更（归 D 工具治理批次）。

### Added — Security（execute 取证，对照 UE 9b128514）

- **execute_gdscript 崩溃取证套件**：spawn godot 之前对【原始用户 code】算字节级 SHA-256 + 生成 `executionId`，记一条 `EXECUTE_BEGIN` 结构化审计日志（不含原始 code，对齐 I-10 字面量脱敏）；`ExecuteGdscriptResult` 回填 `executionId`/`scriptSha256`（成功 / RID leak / 无 marker 三路径都回填）。崩溃/超时后可凭日志反查具体执行（哪段 code 的 hash、写到哪个临时文件），无需原始 code 入日志。新增 `buildExecAuditEvent()` 纯函数 + 8 测试（5 单元 + 3 源码契约锁 log-before-exec 顺序）。差异化护城河：Godot AI 的 `game_eval` 是运行时求值，无 execute 前哈希留痕与崩溃溯源。

### BREAKING — scene 工具行为对齐（spec A 闭环）

- `scene edit_node` 现在自动落盘到 .tscn（之前仅改内存，需配合持久化操作）。迁移：直接调 edit_node 即落盘，无需再调 save_scene
- `scene edit_node` / `batch_add_nodes` 资源属性（texture/font/audio_stream 等 `res://` 路径）现正确 load 成 Resource（之前字面赋值字符串致属性错）
- `scene edit_node` 传 `instance` 属性现被 block（I-2 安全：防注入 ExtResource 实例化恶意场景）
- `scene batch_add_nodes` 部分节点失败现返错误（之前 exit 0 静默）

### 行为变更 — ZCode 深度支持（AGENTS.md 双写 + engine-quirks 分发）

- `setup_project_rules` 现在默认同时生成 `AGENTS.md`（与 `CLAUDE.md` 并列）。`AGENTS.md` 是 ZCode / Codex / Cursor / Cline 等遵循 AGENTS.md 标准的客户端的指令来源。升级后首次运行会在项目根新增 `AGENTS.md` 并进入 git。如不需要，传 `agents_md=false`。
- `setup_project_rules` 现在分发 `godot-mcp-engine-quirks.md`（引擎陷阱知识，原仅在仓库自用 `.claude/rules/`，未纳入分发）。升级后目标项目 `.claude/rules/` 会新增此文件。

## [0.23.0] - 2026-07-13

### Fixed — Security（CRITICAL，多轮独立审查核实）

- **零确认 RCE 复合链**（`6406de4`）：`edit_script` `search_and_replace` 经 `dynamicRiskOverride` 降级 read 绕确认令牌 → 写盘注入恶意 `class_name` + `ensureClassNameImport` 自动注册 + `create_scene` `root_node_type` 无校验 + `godot_operations.gd` 脚本分支 `script.new()` 无 `is_parent_class("Node")` 检查 = 零确认 RCE。修：删 override + create_scene 加 `^[A-Za-z0-9_]+$` + script 加 `get_instance_base_type`/`is_parent_class` 对称 ClassDB 校验
- **`confirm_and_execute` elicitation out-of-band gate**（`18ef867` + review `8819ad5`/`a21fecd`）：堵 AI 自读自确认 token。单客户端 caller/session 绑定无效（AI 同 session 产生+消费 token = 假保护）→ 改 MCP `elicitInput`（server→client→user UI，AI 无法伪造响应）。review 加固：I-1 消息含 `pending.args` 预览（>500 字截断，防盲批）+ I-2 `GODOT_MCP_ALLOW_UNSAFE_CONFIRM` opt-in 降级（默认 fail-closed，显式 true 降级+审计，与仓库 `GODOT_MCP_UNRESTRICTED` 等惯例一致）

### Fixed — editor 路由（协议断链，editor 模式工具此前系统性失效）

- **editor-method-map 登记 6 族 21 action**（`356a061`）：`animation_track`（TS 全名 action→method + `shortenAction` 转短名 add_track→add）/ `export_*`（打通 editor→GD，原 fallback headless 撞 EDITOR_ONLY 死锁）/ `particles`/`nav`（action 加 nav_ 前缀）/`animtree`/`ui`（theme 归 ui）。`ui_set_theme`/`theme_create` 因 GD handler 读 action 做聚合子分派（与 TS 顶层 action 契约不一致）不登记避 -32004 回归；`recording` GD editor 主动禁用走 bridge 不登记
- **scene/node editor 路由**（`214d44a` 等）+ `open_scene` 死映射（`7247682`，TS 入口未接 ACTIONS/switch/actionRisks）+ `manage_tools` reconnecting 卡死（`b008293`，reconnect 失败启动后台重连循环）

### Fixed — bugs

- **path_generator align_vertices 死循环**（`5b63a9c`）：`spacing<=0`+`count>=1`+`align_vertices` 组合 while d+=spacing 永真死循环卡 @tool 编辑器主线程；align_vertices 分支入口加 `spacing<=0.0` early-return 守卫（fbdd684 BUG2 count 优先修复漏此独立 if 分支）
- **scene vector3 set coerce**（`8cbac21`）：`instance_scene`/`set_instance_property` 收 Array `[0,0,-6]` 静默 no-op（Godot 4.7 `Object.set` 不自动转 Array→Vector3）；`coerce_value_for_property` 按属性真实类型转
- **asset Array color 崩 + path count 优先**（`fbdd684`）：create_material 传 `[r,g,b]` 调不存在的 String(Array) 抛 SCRIPT ERROR 材质丢失；count>=1 优先于 spacing 默认 1.0
- **data-import A1/A2/A3**（`e0882c9`/`4d5059f`）：绝对路径双盘符 + csv_to_resources 用 ctx.projectDir 非 args.project_path + instance_scene 无 pack+save 回写

### Fixed — Reliability

- **HealthMonitor 控制回路**（`85f5328`）：editor stall 检测（setState 加 onStateChange 回调 → GodotServer heartbeat 监听 → handleEditorStall 统一降级，15s×5≈75s 远快 OS keepalive ~2h）

### Changed

- **删 ReconnectionManager 死代码**（`f2773fb`，410 行）：src/ 生产零引用，真重连逻辑在 `EditorConnection.ts:448` scheduleReconnect 自实现；审查批评为假保护（与 confirm token caller 绑定同类）

## [0.22.0] - 2026-07-08

### Added — asset-forge 整合（主打：参数化 3D shape 生成）

- **merged `asset` 工具**（7 action：`create`/`path`/`batch`/`undo`/`save`/`list_shapes`/`list_materials`）：单工具聚合参数化 shape 生成 + 路径阵列 + batch 原子 undo + save 预制件。create/path/batch/undo/save 经 editor 持久化（视口可见、可 undo）；list_* 静态返回
- **11 shape**：内置 6（box/cylinder/sphere/prism/wall/ramp）+ 手写 5（cone/tube/torus/stairs/fence）
- **路径阵列**：discrete（离散放置）+ continuous（连续采样）+ align_vertices（贴合表面）
- **batch 原子 undo**：多 shape 混合批量放置，单次 undo 回滚整批
- **10 材质预设**：wood/metal/stone/glass/gold/coral/sand/seaweed/water/default
- **save resource_path 安全校验**：TS 侧 realpathSync + resolveWithinRoot 白名单（防路径遍历）
- **已知限制**：ramp 在 continuous path 模式被拒（方案 A，continuous ramp 顶点对齐复杂度阻塞；discrete 可用）

### Added — MCP 协议增强

- **`godot_get_context` 元工具**（core）：一次调用返回会话全景 11 字段（mode/project/connections/scene/recentCalls/callStats/toolGroups/workflows/rules/performance/hint），替代 AI 探路循环。readScene 三态真实采集（editor EditorInterface / bridge current_scene / headless null）+ CallRecorder 单例记录调用历史
- **MCP Roots 动态授权**（core）：client 运行时动态声明授权根（替换 `ALLOWED_PROJECT_PATHS` env 启动期固定，免改 env 须重启）。Roots 优先 env 兜底（替换式非合并）+ re-fetch 失败保留旧 roots
- **MCP Server Instructions 注入**（core）：initialize 响应携带静态中文速查卡（1417 码元，5 节 + 5 陷阱）注入 client LLM 上下文。失败兜底 undefined 优于泄露错误
- **MCP Logging 协议**（core）：`sendLoggingMessage` 按 warn/error 级 fire-and-forget 推 client（文件 + stderr 双写不变）。四重 guard 保证日志观测层绝不影响主流程

### Changed — 安全标注诚实化

- **idempotentHint 注释修正**：idempotent = 重试安全 ≠ 无副作用，readOnly 是充分条件非定义。merged action 工具保守只在纯读标 true（写动作含创建/删除/任意方法调用，auto derive 写→false 已是协议合规安全姿态）
- **README 沙箱拼装绕过例子**：诚实标注 `execute_gdscript` 检测边界（`"cu"+"rl"` / `str("OS")+".execute()"` 字符串拼装构造 API 名绕过静态正则，深度绕过由容器隔离兜底）

## [0.21.0] - 2026-07-06

### Added — csv_to_resources 新工具（CSV → Godot 资源批量导入）

- **`csv_to_resources` action**（data-import）：从 CSV 批量生成 Godot .tres 资源，双轨实现（TS parseCsv/generateImportScript + GDScript 反射/FileAccess/ResourceSaver）。CRITICAL-1 注入防护（FileAccess 零进脚本，类型白名单反射）+ CRITICAL-2 遍历防护（白名单 + resolveWithinRoot）。集成测试覆盖真 Godot 各类型 + 空值 + 遍历 + 类型错误
- **MCP 标准 ToolAnnotations**（core）：从 actionRisks 派生 `readOnly`/`destructive` hints，客户端据此优化 UI（破坏性操作确认提示等）
- **测试基础设施**：capability reviewer 设施（按子系统切 5 个只读 reviewer agent：bridge/editor-plugin/headless/data-import/recording）+ e2e L2 opt-in（`GODOT_MCP_E2E_L2=1`，默认 skip flaky bridge/recording）

### Fixed — Security（多轮独立审查核实修复）

- **RCE 安全审查 5 条**：EXTRA_METHODS 危险方法黑名单 / command_handler 客户端 force 永远视为 false / DISABLE_SAFETY+SANDBOX=disabled 双开关需 UNRESTRICTED / sanitizeMsg 敏感值脱敏 / 动态路由调 sender 前补只读拦截
- **三份审查报告 9 条 P0/P1**（ipc do_not_retry 防断连期间重试 + particle 4 setter undo + undo is_instance_valid + nav commit 顺序 + editor 录制禁用 + EditorToolExecutor 串行化 + websocket ping 响应/send_text 检查/params 防御 + sync_commands 信号清理 + gdscript-executor slot 兜底）
- **GDScript defect 批**（P1-5/P1-6/P2#1/P1-9）
- **data-import F-5~F-8 审查闭环**：`_safe_float` is_finite 守（Vector2(INF) 落盘视觉损坏）/ csv_path statSync 预检（绕过 readFileSync 阶段 OOM）/ Vector2·Color 显式 `float()` cast + Color.html `is_valid_html_color` 校验

### Fixed — Reliability（ipc + 综合审查）

- **ipc P1-4** connectGeneration 防 disconnect 后进行中 connect() 复活已断开连接
- **ipc P1-7** gdscript-executor slot 泄漏兜底
- **ipc P1-8** game-bridge invalidate race（`_socket === sock` 守卫防废弃 socket 异步 close 错误 invalidate 新 socket）
- **综合审查 P1-1** editor 模式 -32601 Unknown method 自动回退 headless（command_handler 只认扁平 method，TS (tool,action) 工具转发后落 -32601 静默失效，EditorToolExecutor 无回退）
- **综合审查 P1-2** editor_guards 接线（TS 写脚本/场景经 WS 调 guard_text_resource_write/guard_offline_scene_save，防绕过 ScriptEditor/ResourceLoader 缓存致磁盘/内存版本撕裂）
- **综合审查 P1-3** heartbeat 暂停超时改恢复 normal 检测（原 emit timeout_detected 断连与暂停容忍长操作的语义相反）

### Fixed — editor 插件 EditorInterface 4.7 兼容

- Engine singleton → `EditorPlugin.get_editor_interface()`（4.7 EditorInterface 不再注册为 Engine singleton）

### Changed

- **capability gdScriptImpl.editor 按工具命令精确路由**（EDITOR_COMMAND_ROUTING 取代 group→单文件粗粒度映射）
- **M2 证伪订正 + drift CI gate**（移除 generatedAt 噪音）

### Docs

- core.md 吸收 enhanced-boundaries 3 条工具陷阱
- agent-arch 落地状态复核 callout + agentId 假设注释
- ROADMAP #13 分发（awesome-mcp-servers PR #9067 已发 + MCP Registry 待 npm 包带 mcpName）

### Fixed — editor 插件原生类虚函数 super() 回归（654b162）

- **移除 6 处 super()**（`addons/godot_mcp_server/plugin.gd` `_enter_tree`/`_exit_tree` + `websocket_server.gd` `_ready`/`_process`/`_exit_tree` + `ui/status_panel.gd` `_ready`）：`super()`（无方法名）对原生类（EditorPlugin/Node/VBoxContainer）虚函数是 Godot Parse Error "Cannot call the parent class' virtual function ... hasn't been defined"（**4.6.2+ 均报，非 4.7 特有**），addon 加载失败/9090 不监听。IMP-4 "虚函数首行调 super" 仅适用 extends 自定义基类。
- **溯源**：654b162（v0.19.0）违反 `docs/review-followup-2026-06-18.md:93` 与 `mcp_bridge.gd` 移除 super 先例，误将 IMP-4 用到原生类；提交自承"editor 实测待专项"，从未真验证。同期 `.claude/rules/godot-mcp-editor.md` "2026-06-26 4.7 `--check-only` 全编译通过"系假绿（`--check-only <file>` 空跑不触发编译）。
- **验证**：reproducer 红绿闭环（4.7+4.6.2 super 在→parse error / super 删→通过）+ `--headless --import`（`test/fixtures/gdscript-check`）addon 全量编译干净；`defects.ts` `plugin-no-super-call` detect 反转计数"原生类虚函数有 super"=0 留 FIXED 防 654b162 式回归。

### Fixed — editor 插件 Safe save 红字（Godot #40366）

- **消除 `websocket_server.gd` "Safe save failed" 红字**：Windows 上 `FileAccess.open(WRITE).close()` 总走 atomic（写 .tmp + rename，`drivers/windows/file_access_windows.cpp:276`），杀软拦 rename → 红字（非致命，fallback 直接写仍成功，addon 照常起、9090 监听，但红字误导用户以为 addon 损坏）。代码层绕开：Windows 改用 `OS.execute("powershell", WriteAllText)` 直接写（secret 经环境变量传递，不经命令行暴露）；Linux/macOS 的 `FileAccess.close` 不走 atomic，保留 `FileAccess`；PowerShell 失败有 `FileAccess` fallback 兜底。
- **修 `_restrict_secret_permissions` anti-pattern**：`icacls /inheritance:r /grant:r USERNAME:R`（自己只读）→ `USERNAME:F`（自己全控）。R 是 anti-pattern——addon 以 USERNAME 身份运行却要覆盖自己只读的 key，只能靠 FileAccess atomic rename 绕 ACL，正是红字根源。F 让 PowerShell 能直接覆盖写；其他用户因 `inheritance:r` 无 ACE（比 R + 继承残留更严，实测仅 `USERNAME:F`）。
- **验证**：4.7 `--editor --headless` 实测两次（key 新建 + 覆盖）零 Safe save 红字 + `Listening 9090` + key 写成功；`icacls` 实测 ACL 仅 `USERNAME:F`、其他用户零 ACE；F key 可覆盖写。
- **同步 `src/scripts/mcp_bridge.gd`**（DUPLICATE 注释约束）：`_write_secret_to_file` + `_restrict_secret_permissions` 同款修复（Windows PowerShell 绕 atomic + F ACL）。4.7+4.6.2 `--headless` load 编译干净。

## [0.20.0] - 2026-06-30

### Added — cpp GDExtension 脚手架 + 全工具验证靶子

- **cpp `scaffold_gdextension`**：新工具，生成 8 文件 C++ GDExtension 工程骨架（不联网/不编译），填补竞品 C++/GDExtension 赛道空白
- **全工具验证靶子**：`test/fixtures/real-project/` 真实多子系统无 autoload 靶子 + 三层（L1 headless 静态 / L2 运行态 / L3 特殊环境）全自动化验证，覆盖 28/30 顶层工具正路径
- 含 R3 审查修复、全面安全审查 H1-M4 修复（累计自 v0.19.1 的本地增量）

### Fixed — 工具行为一致性(反假绿驱动)

- **default-null 统一**:25 处 `default return null` + 6 处 action 校验 null → `opsErrorResult('UNKNOWN_ACTION')`(工具自报,替代 dispatcher 兜底 HANDLER_NULL);同步修现有 e2e 假绿(ui build_layout/create_control、project info 从未真执行却"通过")
- **run_project bridge-not-ready isError**(bug):`wait_for_bridge + !ready` → `errorResult`(isError:true);修复前 `textResult` isError:false 误报(到 game_query ping 才暴露 BRIDGE_NOT_CONNECTED)
- **run_project timeout race**:提取 `computeRunTimeout` 纯函数,`wait_for_bridge` 时 `timeout ≥ bridge_timeout + 10`(防 auto-stop 与 bridge 就绪 race 致游戏被提前 kill)

## [0.19.1] - 2026-06-27

### Fixed — 版本元数据同步

v0.19.0 发版后版本元数据漂移修复(npm v0.19.0 基于 tag 2a48d06,manifest/plugin.cfg 仍 0.18.2):

- `manifest.json` / `addons/godot_mcp_server/plugin.cfg` / `docs/使用指南.md`: 0.18.2 → 0.19.1(同步)
- `README.md` 版本表补 v0.19.0/v0.18.2 行

注: v0.19.0 npm 包元数据漂移(manifest/plugin.cfg 0.18.2),v0.19.1 彻底同步。功能无变化。

## [0.19.0] - 2026-06-27

### R2 审查响应链(12 commit, CI 全绿)

3 CRITICAL(1 修 + 2 push back 经 TDD 实测) + 安全同源 4 点 + IMP-11 touch 双侧 + 阶段1b 守卫 + editor 插件 undo_manager + super() IMP-4 + 2 defect 闭环(@739 wontfix / @748 fixed)。

#### Fixed — CRITICAL

- **detachInstance 双 parent 属性**(`tscn-editor-detach.ts:441/444/445`): `parent=""` 空串子节点 detach 时,原 `[^"]+` 正则不匹配空串走 else 叠加,残留 `parent=""` → 双 parent 属性致 Godot 解析失败。修复: 正则 `[^"]*` + `:444` 空串等同 `.` 守卫。诚实纠错 CRITICAL-3(阶段3 push back 漏网双 parent)
- **recording MAX_EVENTS 双侧上限**(`recording.ts` + `mcp_bridge.gd`): 录制事件无界增长 → TS 回放 + GDScript 录制双侧上限

#### Fixed — 安全同源(已修未传播至同类)

- **UI BLOCKED_PROPS**(`ui/types.ts` + `ui/index.ts` + `ui-layout.ts`): findBlockedProps 抽 shared + handler 前置硬拒(平铺)/生成层 warnings(嵌套)
- **audio stream_path sanitizeResPath**(`audio-ops.ts`): 同源对齐 res:// 路径校验
- **instance-api-auth symlink**(`instance-api-auth.ts`): lstatSync 检测 + unlink 防 writeFileSync follow symlink
- **instance-manager 段级路径遍历**(`instance-manager.ts`): `includes('..')` 误拒合法路径 → 段级 `seg === '..'`

#### Fixed — 契约双侧

- **IMP-11 touch/ScreenDrag 双侧契约**(`recording.ts` + `mcp_bridge.gd`): TS 回放加 touch 分支(此前 silently skip) + bridge 补 `_cmd_send_touch`/dispatch/`_input` 录制(对齐 `recording_commands.gd`)

#### Added — editor 插件 undo_manager + super 一致性

- **:649 nav/particle/animtree/ui commands 接入 undo_manager**(`command_handler.gd` + 4 模块): setup 加 undo_manager 参数 + 7 处 `add_child+set_owner` 包装 `create_action_mixed`(逐字复用 `node_commands:60-73` 已验证模式) + 补 cleanup()(统一接口)。editor 模式 nav region/agent/link、particles、AnimationTree、UI control/container 创建可 Ctrl+Z 撤销
- **super() IMP-4 一致性**: plugin.gd `_enter_tree`/`_exit_tree` + websocket_server.gd `_ready`/`_process`/`_exit_tree` + status_panel.gd `_ready` 共 6 处加 super()

#### Fixed — 守卫

- **阶段1b 守卫**: EditorConnection connect catch 加 `authenticated=false`(覆盖 performAuth reject/timeout/catch 三路径); ui-theme color 元素 `Number.isFinite` + constant NaN 守卫; tscn-editor-add `incrementLoadSteps` `-?\d+` 匹配负值 + `Math.max(1,n)` clamp

#### Defect 闭环

- **@739 scene-merge 字面量 wontfix**(= CRITICAL-1): 双重保护(正则 `[^"]+` 护城河 + map key 隔离)防字面量 ExtResource/SubResource 篡改。双侧回归测试固化。detect 精确化(避免粗略 detect 复测误重开)
- **:383 nodeName 注入确认已修**(IMPORTANT-5): escapeTscnAttr `$→$$` 转义(`tscn-editor-shared.ts:38`)根因修复覆盖所有 detach/merge 调用点

#### 验证

- TDD red→green(@748 双 parent / IMP-11 touch / 守卫); validate_scripts 0 errors(editor 插件 5 文件); tsc 0; 全测试套无回归
- CI 全绿(12 commit)
- 2 次诚实纠错(阶段5 super push back + @748 CRITICAL-3 push back): push back 须查项目规则 + 穷尽失败模式,静态推理易漏

## [0.18.2] - 2026-06-18

### 安全 — 沙箱加固与防御深度

全面审查修复(GDScript 沙箱绕过组 + 防御深度一致性 + 注入面收敛):

- **沙箱绕过组**(`gdscript-executor.ts`):拼接窗口 4→8(MAX_CONCAT_WINDOW)、补 `Engine/FileAccess/DirAccess/JavaScriptBridge` 索引访问拦截、`Expression.execute` 正则跨行(`[\s\S]{0,500}?` 防 ReDoS)、`ResourceLoader.load` 正则去贪婪、`detectAutoloadUsage` 改 stripLiterals 骨架扫描消除注释误触
- **stripLiterals res:// 保留 + 三引号归一**:剥字符串内容时保留 `res://` 前缀(消除 `load("res://")` 误报回归);三引号开/闭引号归一为单个(让单 `"` 正则覆盖三引号,避免负向预查回溯陷阱)
- **HMAC 启动警告**(`GodotServer.ts`):MULTI_INSTANCE 启用时警告 verifyApiToken 是发送端 only(零生产接线)(注:0.28.x 起 MULTI_INSTANCE 接收端已落地 `verifyApiToken` 闭环——见 instance-http-server.ts 入口验签,本行描述仅反映 0.18.2 当时状态)
- **rate limit 中间件**(`middleware.ts`):createRateLimitMiddleware(全局 60 次/秒软限防 AI 失控循环)
- **scene-commit 转义 + 校验**:serializeGdValue 补 `\r`/`\t` 转义、validateCommitOperations 结构校验(替代 as unknown as 强转)
- **P0 命令注入收敛**:`generate-doc-db.js` execSync → execFileSync 数组参数;`.cursor/mcp.json` 本地路径 example 化 + gitignore

### GDScript 插件

- **bridge super() 修复**(`mcp_bridge.gd`):移除 extends Node 虚函数的 super()(Godot 4.6.2 Parse error;IMP-4 convention 仅适用自定义基类)。GUI 4.6.2 闭环验证(Listening + pong + WASD)
- **command_handler .name**(`websocket_server.gd`):设 `.name="command_handler"`,修 plugin.gd cleanup 死代码
- **instantiate_class Node 检查**(`godot_operations.gd`):补 is_parent_class("Node") 堵非 Node 引擎类
- **ui_commands 白名单**:ALLOWED_CONTROL_TYPES(29 种)替代 is_parent_class 兜底

### 可靠性

- **cleanupOldSessions 降噪+防卡**(`gdscript-executor.ts`):try 移入循环 + EPERM 聚合 + MAX_CLEANUP_PER_RUN=10 上限(根因:190 累积 stale 目录 × retryRm 退避致 E2E 60s 超时,全量 461s→13s)

### 测试与文档

- **E2E CI 假绿修复**:GODOT_PATH 默认空(强制显式,避免 CI 静默 skip 假绿)
- **deprecated TODO v0.20.0**、**ROADMAP 历史里程碑化**、**增量复审 issue 清单**(`docs/review-followup-2026-06-18.md`)

### 验证

- 全量 **2670+ passed / 0 failed**(155 文件)、build/lint EXIT 0、EPERM 0、E2E 13s
- 2026-06-18 全面审查(16 IMPORTANT + 17 ADVISORY)与增量复审(Top 3 P0)已处理

## [0.18.1] - 2026-06-14

### Fixed — 3 个阻塞性 CRITICAL（功能验证审查发现并修复）

经实际 MCP 工具调用验证（在 godot-test-project 端到端测试），修复了 3 个导致核心功能不可用的 CRITICAL 缺陷：

1. **parseTscn 节点属性解析**（`src/tscn-parser.ts`）：`parseTypedValue` 原用冒号 `:` 查找类型分隔符，但 Godot 4.x 节点多行属性格式为 `key = value`（等号），导致 `position`/`script`/`color`/`texture` 等所有多行属性被整行塞进 `name`/`value`，`ExtResource`/`Color`/`Vector2`/`Vector3`/`NodePath`/数组/字典的类型解析逻辑从未触发。改为优先用 `=` 分隔，`value` 经 `parseValue` 正确解析为结构化对象。**实测**：`read_scene` 现在返回 `{name:"script", value:{__type:"ExtResource", id:"1_dodge"}}` 而非整行字符串；`color = Color(0,0,0,1)` 解析为 `{__type:"Color", value:"0, 0, 0, 1"}`；含 `/` 的属性名（如 `theme_override_font_sizes/font_size`）保留完整路径。

2. **parseTscn 头部解析**（`src/tscn-parser.ts`）：`startsWith('gd_scene')` 漏了方括号，实际行是 `[gd_scene ...]`，导致 `header` 恒返回 `{}`，`format`/`load_steps`/`uid` 全部丢失。改为 `startsWith('[gd_scene')` + 正则提取方括号内属性。

3. **wait_for_node / wait_for_property 真正等待**（`src/tools/game-bridge.ts`）：Bridge 端（`mcp_bridge.gd`）的 `_cmd_wait_for_*` 是单次同步快照，工具命名与文档却暗示异步等待，导致所有依赖"等待条件成立"的自动化流程静默失败。新增 `pollWaitCondition`：在 `timeout` 窗口内按 `interval_ms`（默认 200ms，范围 50-2000）反复探测，条件成立立即返回，超时返回 `timed_out`，error 立即中止。返回值新增 `wait_completed`/`elapsed_ms`/`timed_out`，向后兼容。

### 验证

- 全量测试：**2597 passed / 0 failed**（+20 新测试覆盖修复，0 回归）
- 新增测试：`test/tscn-parser.test.js`（属性/头部解析各类型）、`test/game-bridge-wait.test.ts`（轮询/超时/error 中止/向后兼容）
- 端到端实测：`read_scene` 在 dodge/pong/main 三场景确认属性与头部正确解析（ExtResource/Color/数字/字符串/负数/浮点/含 `/` 的属性名）

## [0.18.0] - 2026-06-10

### Breaking Changes — 工具合并（39 → 27 MCP 工具）

9 个独立 MCP 工具被吸收进相关工具组，工具名不再独立存在：

| 旧工具名 | 新路由 | 说明 |
|----------|--------|------|
| `node_create_3d` | `scene(action="create_3d_node")` | 3D 节点创建并入场景工具 |
| `scene_commit` | `scene(action="commit")` | 批量场景提交并入场景工具 |
| `recording` | `runtime(action="record_start/stop/save/load/play")` | 录制系统并入运行时工具 |
| `templates` | `project(action="list/apply")` | 代码模板并入项目工具 |
| `ik` | `animation(action="ik_modifier_create/get/set/list_bones")` | IK 系统并入动画工具 |
| `test` | `validation(action="assert/stress/export_*")` | 测试框架并入验证工具 |
| `game_design` | `validation(action="validate_gdd/chain_verify")` | 游戏设计验证并入验证工具 |
| `verify_delivery` | `validation(action="verify_delivery")` | 交付验证并入验证工具 |
| `batch` | `workflow(action="create_files/run_verify/diff_scenes")` | 批量工具并入工作流工具 |

### Migration Guide

**自动迁移**：调用 `manage_tools(action="migrate")` 获取完整映射 JSON。

**Legacy 兼容模式**：设置环境变量 `GODOT_MCP_WARN_LEGACY=1` 可让旧工具名继续工作（打 warning），保留一个版本后移除。

**手动迁移**：将旧工具调用替换为新路由：
```
旧: node_create_3d(type="Node3D", name="Player", ...)
新: scene(action="create_3d_node", type="Node3D", name="Player", ...)

旧: recording(action="start", ...)
新: runtime(action="record_start", ...)
```

### Added

- **LEGACY_TOOL_MAP**: 旧工具名到新 (tool, action) 的迁移映射表
- **notifyToolsChanged**: `manage_tools` 的 activate/deactivate 操作后发送 MCP `notifications/tools/list_changed`
- **manage_tools migrate action**: 输出完整迁移映射 JSON
- **ErrorCodes 集中定义**: `src/core/error-codes.ts` — MISSING_ACTION/UNKNOWN_ACTION/MISSING_REQUIRED_PARAM/HANDLER_ERROR
- **ActionResult 统一响应**: `src/core/action-response.ts` — wrapResult/toToolResult 兼容旧格式
- **Common Schema**: `src/core/common-schemas.ts` — 共享参数定义 + withCommonParams
- **50 条意图→action 选准率测试**: 验证 action 命名语义化

### Changed

- `ToolDispatcher.dispatchTool`: 新增 legacy fallback 路由，旧工具名自动映射到新 (tool, action)
- `GodotServer`: 注入 MCP Server 实例给 tool-registry（listChanged 支持）
- `module-loader`: 移除 9 个被吸收模块的注册（文件保留，handler 被目标模块导入）

## [0.17.2] - 2026-06-09

### Security

- **F-05**: `_generate_secret()` 截断时返回空字符串 + 拒绝启动 WebSocket/Bridge 服务 — 防止使用弱密钥运行（`websocket_server.gd` + `mcp_bridge.gd`）
- **F-01**: CI/非 TTY 环境下 `isPathInAllowedRoots` 日志级别从 `info` 提升为 `warn`，提醒运维人员配置 `ALLOWED_PROJECT_PATHS`
- **F-02**: `EditorConnection` 客户端白名单移除 `0.0.0.0` 和 `::` — 仅允许明确的 localhost 地址

### Changed

- **F-03**: 移除 `EditorToolExecutor` 中 `_use_undo` 半实现标志 — 插件端未准备好，参数改为原样透传
- **F-04**: 多实例路由添加 `EXPERIMENTAL` 警告日志，明确告知用户功能未完成

### Removed

- A-04: `index.ts` Profile 类型从 `as` 强制断言改为显式 `string`

### Added

- A-03: `parseConfigValue` 递归深度限制（8 层）添加说明注释

## [0.17.1] - 2026-06-08

### Fixed

- **CRITICAL-1**: 删除 `tscn-editor.ts` 中 8 个无引用导出函数（`editNodeProperty`、`deleteNode`、`addConnection`、`removeConnection`、`setNodeScript`、`changeNodeType`、`addExtResource`、`addSubResource`）及 `ResourceAddResult` 接口 — 净减 ~527 行死代码
- **CRITICAL-2**: 解耦 core ↔ tools 双向依赖 — `ToolCallDelegate` 类型定义提升到 `types.ts` 共享层，`ToolDispatcher` 改用构造函数注入 delegate，`GodotServer` 组合根负责连接
- **CRITICAL-3**: `animation-ops.ts` 补充 38 个单元测试 — 参数验证（15）、GDScript 生成验证（13）、路由与导出（5）、边界（5）
- **CRITICAL-4**: `EditorToolExecutor.ts` 补充 16 个 mock 测试 — sync 生命周期、treeChangeRing 缓冲区、reconnect 处理、execute 分支
- **S-03**: `game-bridge.ts` 移除 Bridge 密钥 tmpdir 回退 — `_projectDir` 未设置时抛出明确错误，不再静默回退到全局可读的临时目录
- **S-04**: `editor-auth.ts` 权限检查顺序修正 — `checkFilePermissions()` 先于 `readFileSync()` 执行，拒绝不安全权限的密钥文件
- **D-02**: 删除 `spatial-ops.ts` 空壳文件及 `module-loader.ts` 引用 — 功能已迁移到 `physics-ops.ts`

### Changed

- 工具模块统一使用 `requireProjectPath` 辅助函数，减少重复代码

### Removed

- `src/tools/spatial-ops.ts`（空壳，功能已在 physics-ops.ts）
- `test/spatial-ops.test.js`（对应测试）
- `test/tscn-editor-resources.test.ts`（仅测试死代码函数）

## [0.17.0] - 2026-06-07

### Fixed

- **C-01**: `parseTscn` 中 `rootNode` 多根节点覆盖保护 — 防止畸形 .tscn 文件解析错误
- **C-02**: `deleteNode` 删除节点后递减 `load_steps`，与 `addNode`/`detachInstance` 行为一致
- **C-03**: `addNode` 对含路径的 parent 参数使用 `findNodeSectionLine` 精确匹配，避免同名节点歧义
- **C-04**: 沙箱安全限制文档扩展——列出已知绕过向量（字符串拼接、变量间接调用）和适用场景
- **I-02**: `EditorConnection` 构造函数增加 `0.0.0.0` / `::` 拦截，防止绑定所有接口
- **I-04**: `normalizeArgs` 递归深度超过 5 层时输出 log 警告
- **I-06**: `remapSubResourceIds` / `remapSubResourceRefs` 支持 Godot 4.x 字符串 UID（如 `StyleBoxFlat_xb1kx`）
- **I-07**: `confirm_and_execute` 检测 args 截断标记，拒绝执行不完整代码并返回 `ARGS_TRUNCATED` 错误
- **I-08**: editor 模式 `_duration_ms` 追加前检查是否已存在，避免重复输出

### Security

- **SEC-REV-01**: `isPathInAllowedRoots` 策略从 deny-by-default 恢复为 allow-by-default。v0.15.0 的 C-SEC-01 引入 deny-by-default（未配置时仅允许 `process.cwd()`），但 `npx` 启动场景下 `cwd` 是缓存目录而非用户项目，导致合法用户被阻断且无恢复路径。现改为：未配置 `ALLOWED_PROJECT_PATHS` 时允许所有路径并记录 info 日志；用户可通过设置 `ALLOWED_PROJECT_PATHS=/path1;/path2` 选择性启用白名单限制

### Fixed

- `DEFAULT_SKIP_DIRS` 移除 `'addons'` 和 `'tools'` — 插件和工具是用户代码目录，不应被默认跳过。修复 `list_files`、`get_project_info`、`validate_scripts`、`validate_project` 无法发现 addons 资源的问题
- `collectFilesByExt` / `validate_project` / `project_replace` 中硬编码的 `['addons', 'tools']` 同步移除
- `verify_delivery`（交付检查）**有意保留**跳过 addons — 第三方插件代码不纳入交付质量门禁
- `_pathAllowLogged` 从共享 boolean 改为 per-key `Set` 去重 — `GODOT_MCP_UNRESTRICTED` 和未配置 `ALLOWED_PROJECT_PATHS` 的日志消息各自独立去重

## [0.15.1] - 2026-05-27

### Fixed

- **#7**: Godot 4.6 editor plugin 兼容性 — `undo_manager.gd` 使用 `Callable.bindv()` 替代多参数 `add_do_method`；`scene_commands.gd` 替换已移除的 `String.is_alpha()`；`ui_commands.gd` 替换已移除的 `GROW_DIRECTION_UP/DOWN/LEFT/RIGHT`
- `nav_commands.gd` 修复遗漏的 `bake_navigation_mesh()` 返回值捕获
- `navigation.ts` 生成的 GDScript 中 `bake_navigation_mesh()` 返回值捕获 — 去掉 void 返回值捕获，改用 `navigation_mesh != null` 检查
- `ui_commands.gd` match 语句添加 `_` 默认分支返回错误
- `undo_manager.gd` 添加 null target 防御
- `validation.ts` 嵌套 spawn 补上 `buildSafeEnv()`
- `screenshot.ts` 和 `project.ts` 替换 `as string` 为类型守卫/requireString

## [0.15.0] - 2026-05-27

### Security

- **C-SEC-01**: `isPathInAllowedRoots` 改为 deny-by-default — 未设置白名单时仅允许 `process.cwd()`，新增 `GODOT_MCP_UNRESTRICTED` 环境变量作为逃生阀
- **I-SEC-01**: `list_projects` 的 `search_dir` 参数添加白名单检查，修复绕过漏洞（含 editor 分支）
- **C-SEC-02**: 可选 GDScript 沙箱警告扫描器 — `GODOT_MCP_SANDBOX=strict` 启用，检测 `OS.execute`/`DirAccess.remove`/`FileAccess.open(WRITE)` 等危险操作

### Fixed

- **C-TYP-01**: game-bridge 连接锁 — `_ensureConnection` 拆分为 `_doConnect` + Promise 链锁，防止并发连接竞争
- **C-TYP-02**: process-state TOCTOU 竞争 — `acquireProcessSlot()` 原子操作替代 `isProcessBusy` + `setProcessBusy` 两步模式
- **C-Q-01**: test_stress GDScript 缩进修复 — 空格改为 tab，修复 mixed indentation 解析错误
- **C-Q-02**: 录制功能重构为 Bridge TCP 模式 — start/stop 通过 Bridge 命令实现，修复跨进程状态不可用的架构断裂
- **I-Q-06**: ik-tools.ts 两处 `as any` 替换为 `readonly string[]` 类型守卫
- **I-Q-07**: 4 处 `as Record` 断言添加运行时 object 类型校验
- **I-Q-08**: 7 处关键空 catch 块（子进程/文件 I/O/网络）添加 `console.debug` 日志

### Changed

- **C-Q-03/04/05**: material-ops 提取 `parseMaterialParam` 共享函数；tilemap-ops 提取 4 个辅助函数（layerArg/nodePreamble/tilemapBranch/tilemapCall），净减 101 行
- **I-Q-01/02**: `ensureNumber`/`clampParam`/`validatePositiveInt` 统一到 `shared.ts`，消除 6 个模块的重复定义
- **C-CI-01**: 新增 ESLint 配置（warn-only）+ CI lint 步骤

### Added

- **C-CI-02**: gdscript-executor 核心函数测试 +38（wrapSnippet/buildSafeEnv/createAutoloadLoaderScript 等）
- **C-CI-03**: delivery.ts 维度测试 +50（scene_tree/script_health/performance/assertions），覆盖率 3% → 80%
- **I-CI-01**: GDScript 代码生成正确性测试 +70（gdEscape/SCENE_TREE_HEADER/stressTest/recordingPlay 等）
- 录制功能 Bridge 端：`mcp_bridge.gd` 新增 `_cmd_recording_start/stop` + `_input` 回调

### Post-Review Fixed

- **C-1**: `scene.ts` query_scene_tree/inspect_node 进程槽泄漏 — 7 条退出路径（early return + timeout/close/error 回调）补充 `setProcessBusy(false)`，修复永久锁死
- **I-4**: `recording.ts` 冗余动态 `await import('./game-bridge.js')` 统一为静态导入

## [0.16.0] - 2026-05-31

### Security

- **SEC-01**: Windows 密钥文件 ACL 验证 — `editor-auth.ts` 和 `game-bridge.ts` 的 `icacls` 调用增加 username 格式校验 + 回读验证，确保权限实际生效
- **SEC-02**: `resolveWithinRoot` 路径穿越防护加强 — 预检 `..` 片段 + `safeRealPath` 回退路径 base 校验，堵死 symlink + 编码绕过
- **SEC-03**: README 移除 `execute_gdscript` 自动批准建议，降低任意代码执行风险
- **SEC-04**: GDScript 执行器输出缓冲区 10MB 上限 — 超限截断并强制终止进程树，防内存耗尽
- **SEC-05**: `splitTopLevel` 元素数量上限 10000，防 O(n²) ReDoS
- **SEC-06**: `project_replace` 扩展名白名单（`.gd/.tscn/.tres` 等）+ 硬编码排除 `.git`/`node_modules`
- **SEC-07**: `add_node`/`batch_add_nodes` 标识符正则校验 (`/^[A-Za-z0-9_]+$/`) + 批量上限 100

### Fixed

- **C-01**: EditorConnection 认证超时不再意外调度重连 — 在 `ws.close()` 前设置 `connectAttempt=true`
- **C-02**: Autoload loader 脚本的错误标记随机化 — `randomizeMarkers` 应用到 loader，防止用户代码伪造错误输出
- **C-03**: 进程替换保护 — `setProcessBusy` 守卫机制，运行中的进程不会被其他工具意外 kill
- **T-01/T-02/T-03**: test-framework 和 validation 的 GDScript 使用 `_initialize()` 替代 `_init()`，修复场景树未就绪时节点查找失败；修复 stress test `await process_frame` 缩进
- **T-04/T-05**: physics-ops raycast 添加 `World3D` null 检查，ik-tools owner 设置添加 root null 检查
- **S-02**: 确认令牌不再截断代码 — 用户可审查完整待执行内容
- **I-03**: 参数键只保留 snake_case 版本，消除 camelCase/snake_case 双键冲突
- **T-09/T-10**: ui-tools 生成的 GDScript 统一使用 tab 缩进；`draw_arc` 补充 `point_count` 参数
- **I-06**: `parseConfigValue` 空白字符串不再被错误解析为数字 0
- **I-01**: `gdEscape()` 移除无效的 `$` 转义 — GDScript 双引号字符串中 `$` 不是特殊字符（仅在表达式级别用于 NodePath）
- **I-02**: `ToolDispatcher` 统一所有错误响应使用 `opsErrorResult()` — 7 条路径从混用纯文本/手动 JSON 改为结构化 JSON
- **A-10**: `editor-auth.ts` 消除 TOCTOU 竞争 — 去掉 `existsSync()` 前置检查，直接 `readFileSync()` + try-catch
- **A-01**: `tscn-parser.ts` parseDictContent 分隔符检查 `:` 优先于 `=`（Godot 4.x 标准用冒号）
- **A-02**: Godot 二进制搜索增强 — `detectProjectPath` 深度 5→15，新增 `GODOT_PROJECT_PATH` / `GODOT_MCP_SEARCH_PATHS` 环境变量，扩展用户目录搜索（Downloads/Desktop）
- **C-01**: `godot_operations.gd` return 语句缩进修复（1tab→2tab）+ 混合行尾统一

### Changed

- **A-11**: `.gitignore` 新增 `.ruff_cache/`、`.reviews/`、`.claude/worktrees/`、`tsconfig.tsbuildinfo` 等条目
- **I-03/I-04/I-05**: `EditorConnection.notify()`、`process-state` 并发安全、`gdscript-executor` 沙箱扫描器局限性 — 补充 JSDoc 文档注释

### Added

- `process-state` 新增 `isProcessBusy()` / `setProcessBusy()` 导出
- 新增 17 个测试：busy guard (6)、parseConfigValue (10)、auth timeout reconnect (1)

## [0.12.0] - 2026-05-23

### Added

- **#10**: CSS Grid 翻译层 — `ui_build_layout` 的 `layout.direction` 支持 `"grid"`，使用 GridContainer，支持 `columns` 参数
- **#11**: EditorConnection 重连上限 — `maxReconnectAttempts` 选项（默认 20），超过后停止重连并触发 `onDisconnect`

### Changed

- **#7**: requestId 取模保护 — `websocket_server.gd` 和 `EditorConnection.ts` 的自增 ID 添加 `%` 取模，防止溢出
- **#9**: L015 lint 规则改为逐行扫描 + `isInCommentOrString` 过滤，消除注释/字符串中的误报
- **#6**: `edit_node` 和 `trySetHelper` 属性名自动 camelCase→snake_case 转换，MCP 调用方无需手动转换

## [0.11.1] - 2026-05-22

### Security

- **C1**: EditorConnection 消息大小限制从 `raw.length`（字符数）改为 `Buffer.byteLength(raw, 'utf8')`（字节数），修复多字节字符绕过 1MB 限制。
- **C2**: TCP Bridge 添加 `MAX_MESSAGE_SIZE`（1MB）缓冲区限制，超限时断连对端，与 WebSocket 服务端对称。
- **C3**: `_cmd_wait_for_property` 添加属性屏蔽检查，防止读取被屏蔽的属性。
- **C4**: 提取 `_is_blocked_property()` 统一函数，检查所有点分路径段而非仅首段。
- **M1**: `_is_blocked_property` 补充 `theme_override` 前缀屏蔽。
- **I2**: 点分段遍历中增加下划线前缀检查。

## [0.11.0] - 2026-05-22

### Added

- **verify_delivery** tool: end-to-end delivery verification with 4 dimensions (scene tree integrity, script health, performance, custom assertions)
- **L1 quickVerify**: optional lightweight verification embedded in write tool return values (`verify=true`)
- **dev_loop acceptance**: acceptance criteria parameter for post-execution verification

### Security

- **迭代 URL 解码**: `sanitizeResPath` 和 `resolveWithinRoot` 迭代解码最多 5 轮，防御 `%252e%252e%252f` 双编码路径遍历。
- **密钥文件生命周期**: Bridge 密钥文件不再由客户端读后即删，改为由 GDScript Bridge `_stop_server()` 统一管理，修复多实例兼容性。
- **认证锁定断开连接**: 超过最大认证失败次数后立即断开 TCP 连接，防止 CPU 空转。
- **编辑器 WebSocket 限速**: websocket_server 添加与 mcp_bridge 对称的暴力破解防护（5 次失败 → 30 秒锁定），消除两服务间的安全防护不对称。
- **重复安全函数标注**: `_constant_time_compare` 在两文件中标注 DUPLICATE 同步注释，防止未来修改时遗漏。

### Fixed

- **断言隔离**: verify_delivery 断言改为逐条独立执行，单条失败不阻塞后续断言。
- **认证失败检测**: game-bridge 客户端用 Bridge 错误码 (-32001/-32002) 替代魔法字符串匹配。
- **findAssociatedScenes 性能**: 场景文件内容缓存，避免 O(n*m) 重复读取。
- **项目有效性验证**: verify_delivery 入口检查 `project.godot` 是否存在。
- **quickVerify 占位**: 未实现的 quickVerify 返回 `passed:false` 而非误导性的 `passed:true`。
- **CRLF 处理**: `wrapAssertionCode` 正确处理独立 `\r`（与 `gdEscape` 一致）。
- **密钥生成 fallback**: `_generate_secret` 添加 10 次重试上限防止理论死循环。
- **parseConfigValue 引号**: 数组解析分割时尊重引号边界，不再误拆引号内逗号。

## [0.10.1] - 2026-05-21

### Security

- **Bridge TCP 绑定本地地址**: MCP Bridge 的 TCP 服务器从 `0.0.0.0` 改为 `127.0.0.1`，消除同网络设备未授权连接风险。
- **Bridge 密钥文件读后即删**: 认证密钥首次读取后立即从磁盘删除并缓存到内存，将凭证暴露窗口从整个会话期缩短到毫秒级。
- **Bridge 密钥缓存自愈**: Bridge 重启导致认证失败时自动清除缓存，下次调用重新从磁盘读取新密钥。
- **临时目录符号链接防护**: `cleanupOldSessions()` 使用 `lstatSync` 替代 `statSync` 并跳过符号链接，防止共享临时目录中的符号链接攻击。

### Fixed

- `opsErrorResult()` 返回结果现在包含 `isError: true`，MCP 客户端可正确检测失败响应。
- 新增 `errorResult()` 辅助函数统一错误返回格式。

## [0.10.0] - 2026-05-19

### Added

- CSS Flexbox 布局翻译层 (`ui_build_layout`)
- GDScript Lint 规则引擎 (`validate_scripts`)
- Flexbox 到 Godot Container 映射
- 布局参数验证与错误提示

### Security

- 路径遍历防护增强
- GDScript 转义顺序修复
- `confirm_and_execute` 只读守卫绕过修复
- Windows 进程终止统一
- 认证锁定绕过修复
- 模取偏差修复

### Fixed

- GDScript 字符串字面量修复
- 死代码清理
- 定时器泄漏修复
- 路径遍历绕过修复

---

## 早期版本概览(v0.1.0–v0.9.0 + v0.13.0 / v0.14.0)

> 早期版本无详细 Added/Fixed 记录,此处保留概览(2026-06-28 从原 ROADMAP 历史里程碑迁移,防丢失)。v0.10.0–v0.12.0 / v0.15.0+ 见上方详细变更;v0.13.0 / v0.14.0 暂仅概览(详细待补)。

### v0.14.0(2026-05-24)

7 轴全维度审查修复 + IK 框架 MVP + 测试基础设施升级。

- IK 框架 MVP(4 工具):ik_modifier_create / ik_modifier_get / ik_modifier_set / ik_list_bones
- 7 轴审查:8 CRITICAL + 20 IMPORTANT + 14 ADVISORY 发现,全部 CRITICAL 已修复
- 测试迁移 node:test → Vitest,1257 测试通过,47% 覆盖率;CI/CD GitHub Actions(Node 20/22 矩阵)

### v0.13.0(2026-05-23)

Bridge 安全加固 + 功能增强(C-01~C-03、requestId 取模、EditorConnection 重连上限、CSS Grid 翻译、edit_node camelCase→snake_case、L015 lint 逐行扫描)。

### v0.9.0(2026-05-16)

审查反馈 + 架构优化(118 工具,463 测试):批量工具 / UI 工具 / 录制系统(5 工具)/ editor_sync / 确认令牌 / Read-Only 模式 / Lite 模式。

### v0.8.0(2026-05-13)

架构升级(96 工具):双模式架构(Editor WebSocket + GDScript 插件 + UndoManager)/ 测试框架 + 导出管理 / 高级工具集(粒子+导航+AnimationTree)。

### v0.7.0 及更早

| 版本 | 日期 | 要点 |
|------|------|------|
| v0.7.0 | 2026-05-08 | 安全加固:输入转义、超时泄漏、类型安全、crypto.randomUUID |
| v0.6.0 | 2026-05-03 | 音频播放控制(4) + TileMap 编辑(8) |
| v0.5.0 | 2026-05-02 | 信号控制(4) + 物理查询(2) + 3D 创建(1) + 导航寻路(1) |
| v0.4.0 | 2026-05-01 | 版本检测 + validate_scripts + search_and_replace |
| v0.3.0 | — | edit_script + batch_add_nodes + validate_project + import_resources |
| v0.2.0 | — | read_scene + read/write_script + query_scene_tree + MCP Resources |
| v0.1.0 | — | 基础功能:项目/场景/执行控制/截图/API 文档 |
