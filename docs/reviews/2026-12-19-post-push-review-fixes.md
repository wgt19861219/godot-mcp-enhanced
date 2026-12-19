# 独立审查：推送后全面审查的修复批次

- 审查对象:分支 `worktree-post-push-review-fixes` 相对 `48cae3e0` 的三笔提交
  - `8f7cd78a` fix:处置推送后全面审查的路径守卫与输出截断问题
  - `8a52d0cd` docs:订正过期的版本要求与适用范围表述
  - `9b74bbe3` chore(release):审查后修复批次定版 0.42.1
  - 哈希是并入小件批次 0.42.0、变基到 `master`(`b89d9a6c`)之后的值.两路审查针对的是变基之前同一份改动,当时尚未提交,版本定为 0.41.7.
- 由来:对已推送的 47 笔提交(`a0801fd9..48cae3e0`)补做的全面审查只出了发现,用户说「按你的建议来修」之后形成本批.
- 审查日期:2026-12-19
- 审查方式:两路独立审查子代理,只读,不起 Godot 引擎(当时引擎由别的会话占用).整体审查一路通读全部 diff 与相关实现,并用构建产物实测边界;GDScript 兼容一路(editor-plugin-reviewer)工具面只有读与搜,没有 Bash,改为直接读改动后的文件状态.写代码与审查不在同一上下文,实现者对每条结论先复核再处置,复核结果写在各条里.
- 审查档位(子代理 meta 的 `model` 字段):整体审查 opus,GDScript 兼容审查 haiku.
- 过程事实:整体审查进行期间 `addons/godot_mcp_server/commands/scene_commands.gd` 被并发修改过一次(补了尾部斜杠加固,见 M-1),审查人以最新内容为准出结论.

---

## 总体判定

审查方原判:两路都是**没有发现会阻塞合并的 bug**.整体审查给出低优先级 2 条、信息项 2 条、交回用户决定的既有缺口 1 条,外加一条 GUT 旧版本汇总格式的疑点,另有 10 项核对无误;GDScript 兼容审查给出中等(条件性风险假设)1 条、低 1 条、记录 2 条,并附一张逐边界的落点表.下文把它们整理成 10 条.

处置结果:**SHIPPED WITH NITS**.10 条里修了 3 条(L-1、M-1、R-2),写明注释 1 条(I-1),核实后无需处置 1 条(I-2),记录不改 4 条(L-2、L-3、R-1、I-3);U-1 复核时发现审查结论有误,并带出一处本批自己引入的回归,已堵上.审查之后又暴露一处两路都没抓到的问题(守卫端到端测试改写共享夹具),已在同一笔修复里解决,见下面「审查之后才暴露的问题」.处置之后的验证见文末附录.

---

## 整体审查

### L-1(低)尾部缓冲按 UTF-16 code unit 切,可能切在代理对中间

- 位置:`src/tools/runtime.ts` 的 `runGutProcess`,`MAX_TAIL` 一带.
- 审查说法:`tail = (tail + s).slice(-MAX_TAIL)` 以 code unit 为单位,Godot 输出含非 BMP 字符(emoji 等)且恰好落在缓冲开头时,会留下孤立代理.大输出且尾部缓冲开头正好是一个 4 字节字符被切半才触发,`raw_output` 开头出现一个乱码字符;`gutCountMatches` 不受影响(汇总行在末尾,正则行首锚定).影响极低,GUT 输出基本是 ASCII.每个 chunk 独立解码导致的多字节截断是既有问题,本次只多了这一处 `slice`.
- 复核:属实,JS 语义确定.
- 处置:**已修**.`slice` 之后去掉开头的孤立低代理(`src/tools/runtime.ts:561`).

### L-2(低)新的 runtime 用例只锚定了尾部缓冲四种形态中的一种

- 位置:`test/runtime.test.js` 的尾部缓冲用例.
- 审查说法:只覆盖「第一块已越限、汇总在后块」;「单块恰越限且无后续块」「超时」「spawn 异步 error」三种靠读码确认正确,没有用例钉住.审查人自己标为非必须.
- 复核:属实.
- 处置:**未补**,记为延后项.三种形态的读码结论见「核对无误的要点」第 3 条.

### I-1(信息·设计边界)`NODE_PATH_KEY_RE = /node/i` 比意图中的「节点路径键」宽

- 位置:`src/core/routed-path-params.ts:59`.
- 审查说法:实测 `nodemanager`、`denode`、`xnode`、`NODE`、`nodepath_x` 都命中豁免.审查人逐一核对了插件里所有含 `node` 的参数(Animation、AnimTree、Asset、Engine、Nav、Node、Particle、Scene、UI 共 41 处),全部是节点路径、节点名或节点类型,没有一处当文件路径用,当前没有利用面.Linux 上 `/root/secret`(无扩展名)确实会被豁免,但需要「未登记的动态工具、键名含 node、插件把该键当文件路径」三个条件同时成立.
- 复核:属实.
- 处置:正则不改;在定义处写明注释(`src/core/routed-path-params.ts:57`)——键名匹配有意放宽为子串匹配,将来若新增含 `node` 的文件路径参数,须同步收紧.

### I-2(信息)「无 project_path」用例无法自证走的是无根分支

- 位置:`test/core/routed-path-params.test.ts`.
- 审查说法:两条断言在有根、无根分支下结果相同.但审查人核实了它实际走的就是无根分支:隔离环境下 `proj` 没有 `project.godot`,仓库根也没有,白名单只含 `proj`,`extractProjectRoot` 必然返回 null.有效,不是恒绿.
- 复核:同意审查人自己的核实.
- 处置:无需处置.

### U-1(周边·非本次引入)`has_path_traversal` 不检查反斜杠形式

- 位置:`addons/godot_mcp_server/commands/command_helpers.gd:49`,实现是 `"/../" in p or p.begins_with("../") or p.ends_with("/..") or p == ".."`.
- 审查说法:`res://..\..\evil.tscn` 在 GDScript 侧放行.TS 侧 `resolveWithinRoot`(`src/core/path-utils.ts`)先把 `\` 归一成 `/` 再逐段查 `..`,经 TS 校验的路径是安全的.本次新增的 Windows 回落分支不会让它变糟,理由是回落在 `has_path_traversal` 之后,生成的路径一定以 `res://` 字面开头.GDScript 兼容审查的核对项「`..` 穿越」得出同样的结论,认为注释里「这里没有穿越面」的声明成立.
- 复核:前半属实,**「不会让它变糟」不成立**.回落分支先把候选路径里的反斜杠归一成 `/` 再拼到 `res://` 后面,而 `has_path_traversal` 的检查在归一之前——`proj\..\x` 这类写法归一之后才显形,会拼出带 `..` 的 `res://` 路径.这是回落分支本来会引入的回归,两路只读审查都没看出来,独立审查之后做加固时才发现并堵上.
- 处置:回归**已堵上**——归一之后再过一次 `..` 检查(`addons/godot_mcp_server/commands/scene_commands.gd:96` 到 `:99`),并加了回归断言(下面 R-2 的第三条).接续的会话用只读探针在 Godot 4.7.2 与 4.8 上先红后绿坐实:插件副本是「加了回落、没加复查」的版本时,项目根去掉尾斜杠再接 `\..\outside.tscn` 被放行成 `res://../outside.tscn`;换成当前源码后拒绝,两版输出一致.
- 既有缺口本身:`has_path_traversal` 不认反斜杠形式的 `..`,`res://..\evil.tscn` 这种写法在函数开头就以 `res://` 放行,不经过回落分支.经 MCP 的调用在 TS 侧已被拦下;直连插件 WebSocket 的客户端没有这层保护.
- 后续处置(用户决定收紧):`has_path_traversal` 改成先把反斜杠归一成 `/` 再判(`addons/godot_mcp_server/commands/command_helpers.gd:49`),`validate_save_path` 归一后的复查保留为第二道防线.回归测试先红后绿,红是实测的(Godot 4.7.2,实现未改):纯函数对 `res://a\..\b` 判 false,`validate_save_path("res://..\evil.tscn")` 放行并原样返回该路径,同文件其余用例不受影响.修复后的验证见附录,详见变更记录 `[0.42.1]` 段的 `has_path_traversal` 条目.

### I-3(信息)`GUT_TESTS_PATTERNS` 对 GUT 9.5 及更早版本可能重复计数

- 审查说法:若 9.5 及更早版本真是 `Tests: N`、`Passing Tests: N`、`Failing Tests: N` 三行冒号格式,`/Tests:\s*(\d+)/g` 会把三者求和.审查人读了夹具里 GUT 9.7.1 的 `summary.gd`,确认 `log_end_run` 只调一次 `_log_totals`,本次尾部缓冲接入不会重复计数;9.5 及更早版本的格式没有验证.
- 复核:同意.
- 处置:不改,记入「未验证面」.

---

## GDScript 多版本兼容审查

### M-1(中等,条件性风险假设)`root` 未保证以 `/` 结尾

- 位置:`addons/godot_mcp_server/commands/scene_commands.gd:94`.
- 审查说法:回落分支用 `candidate.substr(root.length())` 截取剩余部分,正确性取决于 `ProjectSettings.globalize_path("res://")` 是否带尾部分隔符.不带的话有两个后果同时出现:归一结果是 `res:///scenes/x.tscn`(三个斜杠),下游 `simplify_path()` 把它塌成 `res:/scenes/x.tscn`,与场景原路径的字符串比较和离线保存守卫都可能误判;前缀匹配没有路径边界,项目根为 `D:\project` 时 `D:/project-evil/x.tscn` 也命中,用户指定的兄弟目录被静默改写成项目内路径(写入目标仍是 `res://`,没有越界面).仓库里另有两处对它做 `rstrip("/")`,指向引擎实际带尾斜杠,但审查人没有起引擎,标为未验证.
- 复核:建议的修法无论引擎行为如何都成立,同时修掉边界问题.
- 处置:**已加固**.`root` 补成恰好一个尾部斜杠(`rstrip("/") + "/"`).探针实测 4.7.2 与 4.8 上 `globalize_path("res://")` 都带尾斜杠,这条在这两版上实际不触发;4.5.1 与 4.6.3 没有运行时证据,见「未验证面」.

### L-3(低,边界记录)candidate 恰好等于项目根时放行为 `res://`

- 审查说法:`save_path` 等于项目根时相对尾部为空串,返回 `{"path": "res://"}`;旧代码会拒绝.属行为变化,输入本身退化,下游 `save_scene_as("res://")` 以引擎报错收场,没有数据风险.
- 复核:属实.
- 处置:**不改**,记为延后项.想收紧可在命中后拒绝空的相对尾部.

### R-1(记录)`RES://` 等 scheme 大小写变体的落点未验证

- 审查说法:`RES://foo.tscn` 不满足字面的 `begins_with("res://")`,走 `ProjectSettings.localize_path`,不会进入新回落分支,与本批改动正交;引擎对它的具体产出未验证.无论哪种结果,行为在改动前后一致,不是本次回归面.
- 复核:同意.整体审查实测 `RES://`、`Res://` 在 TS 侧不会被当成网络地址豁免(仍报 `unsupported-scheme`);插件侧的产出仍未实测.
- 处置:不改,记入「未验证面」.

### R-2(记录)`test_save_scene_path_guard.gd` 没有覆盖回落分支的用例

- 审查说法:现有 6 个用例(空路径、`res://` 放行、`..` 拒绝、项目外拒绝、项目内绝对路径、`user://` 拒绝)都不覆盖 Windows 大小写回落,建议随本修复补一条.
- 处置:**已补**.`test/gdscript-unit.test.ts` 新增 3 条回归测试(`gdscript-unit.test.ts:302` 起的 describe),用无头引擎直接调守卫函数:Windows 上全大写、全小写、仅盘符小写三种写法放行并归一成 `res://scenes/new.tscn`;非 Windows 上大小写不同的路径仍然拒(在 Linux CI 上执行,保证守卫没有被放宽);项目外、含 `..`、反斜杠形式的 `..` 三种路径各平台一致拒.

### 逐边界核对的分支落点(审查人给出,择要)

| 输入形态 | 落点 |
|---|---|
| `RES://x.tscn`(scheme 大写变体) | 不进回落分支,走 `localize_path`,结果未验证(见 R-1) |
| UNC 路径(项目在 `D:`) | 归一成 `//server/share/...`,不命中根前缀,拒绝 |
| `\\?\D:\project\x.tscn` | 归一成 `//?/d:/project/...`,不命中,拒绝.保守但正确 |
| `D:foo`(盘符相对路径) | 不命中根前缀,拒绝 |
| `to_lower()` 改变长度的字符(如土耳其 İ) | 无此风险:`to_lower` 是逐字符 1:1 映射,长度不变,且只用于前缀判断,截取偏移用原串 |
| 路径以反斜杠结尾 | 命中回落,放行为 `res://sub/`,尾斜杠留给下游报错,非回归 |
| 混合分隔符 `D:/project\scenes\x.tscn` | 全量归一,正确命中 |
| `user://x.tscn` | 不命中回落,拒绝(GUT 套件已有用例) |

### `remove_node` 根守卫(审查无发现)

审查人核对了四点:新守卫(`src/scripts/godot_operations.gd:714`)在直查与 `#` 回退分支之后,两条路径解析出的节点都经过它,`UI#..` 回退到 `UI/..` 的写法也会被它拦下;拒绝路径的资源释放与本函数其余拒绝分支写法一致,退出码 1 能被读回;字面的早退守卫(`godot_operations.gd:698`)必须保留,因为 `get_node("根名")` 查的是同名子节点;没有用到新 API,`==` 是对象引用比较.

---

## 审查人核对无误的要点(整体审查 10 项,`remove_node` 守卫已单列;末条来自 GDScript 兼容审查)

1. **网络地址豁免送不了本地路径**.用构建产物实测:`file://`、`FILE://`、`user://`、`USER://`、`RES://`、`Res://`、`ftp://`、`javascript://`、`data://`、`blob://`、`about://`、`httpx://`、`https+unix://` 全部仍报 `unsupported-scheme`,`http`、`https`、`ws`、`wss` 任意大小写豁免.声明为路径模式的键不走豁免,`scene_path: 'https://…'` 仍拒(含数组).任意深度的嵌套与数组都走同一判断.
2. **节点路径豁免的边界**.实测仍拒:`/root/.ssh/id_rsa`、`/root/a/../b`、`/root/a\b`、`/root/a%2e%2e`、`/root/a:b`、`/root/a@b`、`/root/a"b`、`/root//etc/passwd`、`/root/C:/Windows/win.ini`、`/root/x.`、`/root/.x`、`/rootx/a`、`/root`、`/root/`、`/root/Player/`.嵌套对象内层的 `path` 键不豁免;`node_paths` 数组里只有第一个元素豁免,`/etc/passwd` 仍拒.
3. **尾部缓冲的其余三种形态**.单块恰越限、超时、spawn 异步 error 三种下游行为读码正确;分片路径取到的末尾 4000 字符现在含真正的汇总行.
4. **GDScript 4.5 到 4.8 的 API**.用到的都是 4.0 起就有的基础 API,类型标注显式;`to_lower` 是逐字符 1:1 映射,长度不变.
5. **`validate_save_path` 的大小写回落边界**.UNC、`\\?\`、盘符相对路径、`/root/…` 都不匹配项目根前缀而被拒;补了尾部斜杠之后前缀有了路径边界(`D:/proj/foobar` 不会被 `D:/proj/foo/` 命中).
6. **夹具 autoload 行的删除是安全的**.在 `test/` 下搜 `gdscript-check` 命中 12 个测试文件,没有一处依赖被删掉的 autoload 行;`repairOrphanedBridgeAutoload` 没有 orphan 行时零写入.
7. **新测试的平台与区分力**.本机实跑 5 个不需要 Godot 的测试文件全绿(`routed-path-params` 23 条、`runtime` 52 条、`doctor` 13 条、`port-listener-owner` 18 条、`project-replace` 10 条);`isAbsolute('/root/x')` 在 Windows 与 POSIX 上都是 true.
8. **工作流**.两份 YAML 合法,新步骤排在非空守门之前,守门的报告前缀过滤覆盖它.
9. **`GODOT_TEST_MODE` 的文字**.参数描述、背景注释、测试断言与 `buildSafeEnv` 的实际行为一致(未设注入 1,`0` / `false` 删除,其他值透传).
10. **只在 Windows 放开的边界**.写入目标恒为归一后的 `res://` 路径,大小写命中只改写相对尾部,没有把落点移出项目的通道;符号链接与 junction 的解析仍在 TS 侧.

---

## 没能在审查时核实、之后补上的证据

| 审查时未核实的点 | 之后的证据 |
|---|---|
| 三个需要真 Godot 的测试文件(`scene-gd-operations-e2e`、`gdscript-unit`、`e2e-testing-save-scene-path-guard`) | 分支树与最终树的 Godot 4.8 全量、最终树的 4.7.2 全量都通过;守卫套件在 4.7.2 与 4.8 各 6/6 |
| Windows 上 `localize_path` 对大小写不同路径的实际返回值 | 变更记录 `[0.42.1]` 段写明:实现者用探针在 4.7.2 上实测,修复前全大写、全小写、仅盘符大小写不同、反斜杠加小写四种写法都被误拒(接续的会话没有重跑) |
| `remove_node` 改动前退出码是 0 | 变更记录写明实现者在 4.7.2 上实测属实(同上,没有重跑) |
| `globalize_path("res://")` 是否带尾斜杠 | 探针实测 4.7.2 与 4.8 都带 |

---

## 审查之后才暴露的问题

两路审查都是只读、不起引擎,抓不到接线类改动的运行时副作用.引擎阶段第一次全量就红了一条:`test/e2e-testing-save-scene-path-guard.test.ts` 被接进串行池之后真正跑起来,它以 `--editor` 打开 `test/fixtures/real-project`,编辑器把夹具的 `config/features` 从 `4.6` 升到所用引擎的版本并重写 `project.godot`,等于默认值的 base key `file_logging/enable_file_logging=false` 被省掉;用例原先只断连、杀进程,不还原.验证脚本把它排在全量前面,全量里的 P0-2a 契约测试读到缺 base key 的夹具就失败.Godot 4.7.2 与 4.8 每跑必现.

处置:用例在 `beforeAll` 起编辑器之前备份 `project.godot`,`afterAll` 等编辑器退出后写回(`test/e2e-testing-save-scene-path-guard.test.ts:65` 一带);本地流程里这类端到端测试排在整个全量之后.全量本身不设 `E2E_EDITOR`,这些用例是跳过的,CI 的主全量不受影响.同类的自 spawn editor 用例起编辑器的方式相同,没有逐个实测,也没有改.

---

## 附录:处置之后的验证

都在最终树 `9b74bbe3` 上实跑.

- 不起引擎的 22 项检查全过(lint、tsc、build、能力矩阵漂移、契约、规则双副本同步、变更记录同步等).
- 全新浅克隆照 CI 的 `check` 任务跑 31 步:计数步骤 28 过、0 失败;Godot 4.7.2 全量 8480 通过、0 失败、104 跳过;`check:gdscript` 在 4.7.2 与 4.6.3 各 41 个文件、errors=0;Windows 守护两文件与评分门禁通过.
- `check:gdscript` 在 4.5.1、4.6.3、4.7.2、4.8 各 errors=0、41 个文件.
- Godot 4.8 全量 8485 通过、0 失败、104 跳过.
- 守卫端到端测试在 4.7.2 与 4.8 各 6/6,跑完夹具不变;跑完后工作区没有残留.

`/verify` 的选测阶段没有跑成:它把 234 个测试文件名拼进 `npx vitest run` 的命令行,超过 Windows `cmd.exe` 的 8191 字符上限,vitest 没有启动.用 400 个参数的对照命令复现确认了原因,属工具限制;它要覆盖的测试在上面两轮全量里都跑过.

---

## 未验证面

- **4.5.1 与 4.6.3 上 Windows 大小写回落的运行时行为**.这两版只做过编译检查;回落分支的回归测试与探针只在 4.7.2 与 4.8 上跑过.
- **插件侧 `localize_path` 对 `RES://` 等 scheme 大小写变体的产出**.
- **GUT 9.5 及更早版本的汇总输出格式**,以及 `GUT_TESTS_PATTERNS` 在那种格式下是否重复计数.
- **Linux CI 慢盘上 203 个文件那条用例的真实耗时**(审查人预估 3 到 5 倍仍在 10 秒内),交给 CI.
- **同类的自 spawn editor 用例会不会也改写共享夹具**(见「审查之后才暴露的问题」).

---

## 值得记下的工程教训

1. **只读审查对「既有缺口 × 新代码」的交互特别弱**.两路审查都知道 `has_path_traversal` 不认反斜杠,却都认定它与新加的回落分支无关.复核审查意见时,要把审查人提到的每个既有缺口与自己改的代码合起来推演一遍.
2. **写代码和审查代码分开**.M-1、L-3 这些边界是实现者自己没看出来的.
3. **只读审查抓不到接线类改动的运行时副作用**.新接线的测试要真跑一轮,并且做到「跑完不留痕」.
4. **存疑项先用探针实测再决定修不修**.`validate_save_path` 的大小写误拒,审查时只凭读码归为存疑,几秒钟的探针就测成了真问题.
5. **归一之后要复查**.任何「把一种分隔符归一成另一种」的回落分支,归一之后都要再过一遍穿越检查.
