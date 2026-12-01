# 编辑器路由路径校验(符号链接越界修复):独立审查与处置记录

**日期**:2026-12-01　**审查人**:控制器(Claude Code 主会话,实跑门禁与变异检验,复核对照验收的原始记录)+ 独立审查者(任务级审查 4 次与任务级复审 2 次,haiku 档;整支分支审查 1 次与修复轮复审 1 次,`code-reviewer` 子代理,opus 档)　**分支**:`fix/editor-route-path-validation-20261201`(基于 master `a0801fd9`)
**范围**:新增 `src/core/routed-path-params.ts`;改动 `src/core/editor-method-map.ts`、`src/core/ToolDispatcher.ts`、`src/core/EditorToolExecutor.ts`、`addons/godot_mcp_server/commands/scene_commands.gd`、`scripts/check-path-param-coverage.mjs`;新增测试 `test/core/routed-path-params.test.ts`、`test/core/routed-path-params-dispatcher.test.ts`、`test/core/EditorToolExecutor-path-params.test.ts`、`test/e2e-testing-save-scene-path-guard.test.ts`、`addons/godot_mcp_server/testing/suites/test_save_scene_path_guard.gd`,改动 `test/core/editor-method-map.test.ts`、`test/core/ToolDispatcher.test.ts`、`test/regression/defects.ts`;文档 `docs/THREAT_MODEL.md`、`docs/使用指南.md`、`.claude/rules/godot-mcp-editor.md`、`src/tools/rule-templates.ts`、`README.md`、`CHANGELOG.md`;版本四件套 0.41.2→0.41.3 与生成物(`docs/capability-matrix.json`、`docs/tools` 46 个)。合计 73 个文件,+1188/-78,不含本记录
**依据**:2026-12-01 符号链接对照测试(报告在仓库外:`D:\GitHub\_notes\2026-12-01-符号链接对照测试报告.md`)与落地方案 `D:\GitHub\_notes\2026-12-01-符号链接路径校验修复-落地方案.md`;执行台账、任务报告、审查包与验收产物归档在 `D:\GitHub\_notes\2026-12-01-符号链接路径校验修复-数据\`

---

## 一、范围与方法

- **为什么有这一批**:2026-12-01 的符号链接对照测试实测,editor 模式转发给 Godot 插件的路径参数不经真实路径校验。路由表 59 个条目里 17 个带文件路径参数,其中 15 个经真实入口能把项目外资源带进项目;`scene.save_scene` 只在直连 executor 时越界,因为 TS 侧的 `new_path` 是哑参数(插件读的是 `path`)。headless 侧只有显式路径参数经 `resolveWithinRoot` 校验,嵌在属性里的 `res://` 值经 junction 同样能加载项目外资源(`scene.add_node` / `edit_node` / `batch_add_nodes` 有落盘文本证据)。
- **改了什么**:①路由表条目加 `pathParams` 声明(17 条),新增校验器 `src/core/routed-path-params.ts`;②把校验器接进两个必经点——入口 `handleCall` 与编辑器转发前;③`scene.save_scene` 的 `new_path` 映射成插件读的 `path`,插件侧补字面检查;④文档、规则双副本与版本四件套同步,定版 0.41.3(未发布)。策略不变:指回项目内的链接放行;不在 GDScript 里做真实路径解析;已登记的路由不做全量扫描。
- **控制器**:按 `.github/workflows/ci.yml` 的 check 清单实跑 24 条静态门禁(两次)与全量测试;对真实服务端做修复前后的对照验收(子代理执行,控制器回原始响应核对);对确认流复检做变异检验。
- **独立审查者**:任务级审查只读任务书、实现者报告与审查包(分支差异),不复跑;整支分支审查独立核对声明表、消费端与仓库级约束。下文的实跑数字全部来自控制器,或出自控制器复核过命令与输出的实现者报告。

## 二、总体判定

**SHIPPED WITH NITS**(控制器判定)。整支分支审查的结论是 **BLOCKING ISSUES / Ready to merge: No**;阻断项 B-1 修复后复审为已处理,复审给出的书面结论是「Ready to merge: With fixes」,唯一条件是修正一条假绿的接线用例。该修正已提交(`0c8b75a0`),控制器用变异检验核对(第七节)。延后项全部是已知限制或惰性缺口,列在第六节。有一面验证没做成(第九节)。

## 三、逐维度结论

### 1. 设计正确性 — 通过

- 校验位置是两个必经点加一处复检:入口 `src/core/ToolDispatcher.ts:408-410`(第 1.6 步,在路径白名单 `:405` 之后、确认令牌分支 `:413` 之前,不分连接模式);编辑器转发前 `src/core/EditorToolExecutor.ts:117-118`(`transformArgs` `:120` 之前);确认流复检 `src/core/ToolDispatcher.ts:1004-1008`(与既有的 `validatePathArgs` 复检同位)。
- 拒绝不触发 headless 回退:`_isUnknownMethod`(`src/core/ToolDispatcher.ts:1230-1237`)只认数字 `-32601`,拒绝响应带的是字符串错误码 `PATH_NOT_ALLOWED`。
- 判法(`src/core/routed-path-params.ts`):协议识别 `:36`,`judgeString` `:48`,`findPathParamViolation` `:142`,`findEscapingPathString` `:156`,`extractProjectRoot` `:175`,`validateRoutedPathParams` `:206`,`validateEditorForwardArgs` `:229`。`res://` 去前缀后走 `resolveWithinRoot`;其他协议拒;目标不存在但父目录在项目内放行;拒绝说明只写参数名与原因,不回显路径原值;`GODOT_MCP_UNRESTRICTED=true` 放行。
- 整支分支审查确认核心缺口已堵住:headless 嵌套属性 `res://` 经 junction 越界、editor 转发侧显式路径与嵌套值无防线。
- 设计上有一处已知偏宽(N-1)和一类惰性缺口(N-4),见第六节。

### 2. TS-GD 一致性 — 通过

- 取候选的规则与两个消费端一致:校验器只把 `res://` 开头的字符串当路径;插件 `addons/godot_mcp_server/commands/command_helpers.gd:286` 与 headless 模板 `src/core/shared/gdscript-templates.ts:191` 也只对字面 `res://` 字符串 `load`,其余字符串显式拒绝。所以 `properties` 里的项目外绝对路径不经校验器,也不是缺口。
- `scene.save_scene`:映射 `mapNewPathToPath`(`src/core/editor-method-map.ts:59`)挂在该条目的 `transformArgs` 上,而守卫先于 `transformArgs` 执行,被校验的是调用方传入的值。插件侧 `validate_save_path`(`addons/godot_mcp_server/commands/scene_commands.gd:81-89`)只做字面检查——`..` 段拒,非 `res://` 的值经 `ProjectSettings.localize_path` 归一化后必须仍在项目内(`user://` 因此被拒)——接入点 `:94`;不在 GDScript 里做第二套真实路径解析。
- 审查者提出的「`scene.merge_scene` 未见 `resolveWithinRoot`」不成立:`src/tools/scene/index.ts:495` 对两个路径都调了。

### 3. 测试质量 — 通过,带两处补课

- 用例:`test/core/routed-path-params.test.ts` 21 例、`test/core/routed-path-params-dispatcher.test.ts` 6 例(真实注册表 + 真实 `handleCall` + 真实 junction + 真实的默认项目解析)、`test/core/EditorToolExecutor-path-params.test.ts` 10 例(真实 junction)、`test/core/editor-method-map.test.ts` 加声明漂移检测与反向守卫(42 条「不带文件系统路径参数」允许清单)、`test/core/ToolDispatcher.test.ts` 的接线用例(`:961`、`:973`)与确认流复检用例(`:1563`)、GD 套件 6 例(经 `test/e2e-testing-save-scene-path-guard.test.ts` 在真实编辑器里真跑)。
- vitest 全局旁路:`test/setup.js:6` 给所有 vitest 运行注入 `GODOT_MCP_UNRESTRICTED=true`,校验器在 dispatcher 级的既有用例里恒被旁路。校验器的用例靠 `isolatePathEnv`(`test/helpers/path-isolation.ts`)还原环境,`ToolDispatcher.test.ts` 则把校验器整模块 mock 成默认放行(`:106`)——新守卫的行为只能由专门写的用例证明。
- vitest 不做类型检查:照方案写的 `textOf` 参数类型有 3 个 TS2345,测试照样绿(`2adb8cbb` 修正);此后每个新增测试文件提交前各跑一次单文件严格 tsc。
- 变异检验只做了一处(确认流复检,第七节);其余新增用例没有逐条做。

### 4. 部署同步与独立副本 — 通过

- 规则双副本同步:`.claude/rules/godot-mcp-editor.md` 的「forward 机制」条与 `src/tools/rule-templates.ts:591`;`STRICT=1 check:rules-sync` 报 9 个模板双向对账一致。
- 规则模板改动与版本 bump 同一提交(`33595f9f`),`check-rules-version-bump` 通过。
- 版本 0.41.2→0.41.3 经 `npm run version-sync` 同步,`version-sync --check` 通过;生成物(`docs/capability-matrix.json`、`docs/tools`)重生成,重跑生成命令后工作区干净。
- 插件改动随 `addons/` 分发:`check:gdscript` errors=0,`check:modules-sync` 通过。

### 5. 仓库级约束 — 通过

- 24 条静态门禁按 `.github/workflows/ci.yml` 的 check 清单在 `c961de41` 与 `c0a83adc` 两次全部 exit 0(数字见第七节)。
- CHANGELOG:三条 fix 条目与整体审查修复条目在 `[0.41.3]` 段(`CHANGELOG.md:26-29`),`[Unreleased]` 只留记账行;`STRICT=1 check:changelog-sync` 通过。
- 方案文件清单之外改了一个文件:`test/regression/defects.ts` 的防复发谓词(条目加 `pathParams` 后字面正则必红,放宽了尾部锚定)。

### 6. 验证完整性 — 通过,有一面没做成

见第七节与第九节。

## 四、Blocking Issues(均已修)

### B-1 修复把 `debug` 的三个 action 打死了(整支分支审查发现;方案缺陷)

- **证据**:`debug` 在 `NO_PROJECT_PATH_TOOLS`(`src/core/tool-registry.ts:349`)里,入口第 0.5 步(`src/core/ToolDispatcher.ts:367`)不给它注入 `project_path`,它的 schema 也不声明这个参数;方案给 `debug.set_breakpoint` / `clear_breakpoint` / `reload_scripts` 声明了路径参数(`src/core/editor-method-map.ts:131-141`);校验器的 `extractProjectRoot` 原先只认 `args.project_path`,拿不到返回 null,命中「有路径候选却没有项目根 → 拒」。三个 action 在真实入口调用即返回 `PATH_NOT_ALLOWED`,显式补 `project_path` 又被 schema 当未知参数拒掉——编辑器模式下完全不可用。
- **为什么此前无从暴露**:任务级审查按任务书逐项核对,而任务书把「无 `project_path` 拒」写成预期行为;全量测试在 `GODOT_MCP_UNRESTRICTED=true` 下跑;对照验收第一轮只测了 `scene`。四个任务级审查与控制器都没抓到,整支分支审查核对声明表与 `NO_PROJECT_PATH_TOOLS` 的交集才发现。
- **修法**(`028f92ae`):`extractProjectRoot`(`src/core/routed-path-params.ts:175-183`)在 `args.project_path` 缺失时回落到 `resolveProjectPath()`——与入口第 0.5 步同源(`GODOT_PROJECT_PATH`,或从服务端当前目录向上找 `project.godot`)——回落结果同样过 `isPathInAllowedRoots`。**显式传了 `project_path` 但不在白名单时仍然拒,不回落**;两者都没有才拒,说明补一句指引(`NO_ROOT_MESSAGE`,`:185`)。判法其余部分不动。
- **测试**:`test/core/routed-path-params-dispatcher.test.ts` 6 例,含不变量「`NO_PROJECT_PATH_TOOLS` 里带 `pathParams` 声明的工具集合恰为 `{ debug }`」;`test/core/routed-path-params.test.ts` 加 2 例纯函数层回落用例。
- **复审**(opus):显式在白名单、显式不在白名单、缺失且默认项目可解析、缺失且默认项目不在白名单、缺失且解析不出,五种情形逐一核对为已处理。
- **真实服务端**:对照验收第二轮 D1~D4 确认(第七节)。

## 五、修复过程中抓到并已修的缺陷

| 发现者 | 问题 | 修法 |
|---|---|---|
| 任务 2 审查者 | 两条 `fix(core)` 条目登记在已发布的 `[0.41.2]` 段(任务 1 放错,任务 1 的审查核成符合,控制器读到也没反应) | `8f335920` 移回 `[Unreleased]`,定版时进 `[0.41.3]` |
| 控制器(单文件 tsc) | `test/core/EditorToolExecutor-path-params.test.ts` 的 `textOf` 参数类型 3 个 TS2345 | `2adb8cbb` 改用 `ToolResult` 并收窄 |
| 控制器(读任务 4 报告) | 「修复来源」表述不准,三处:读者会以为升级前 headless 模式没有暴露 | `c961de41` 订正 |
| 任务 4 审查者 | README 与 CHANGELOG 写「17 个条目」却只列了 16 个(漏 `scene.set_instance_property`) | `c961de41` 补上 |
| 修复轮复审者 | `test/core/ToolDispatcher.test.ts:1563` 的确认流复检用例假绿:`mockReturnValueOnce(err)` 被入口第 1.6 步那次更早的调用吃掉,用例在入口就短路,删掉复检代码照样绿 | `0c8b75a0` 改成两次显式排队;控制器做变异检验 |
| 修复轮复审者 | `CHANGELOG.md` 任务 2 条目仍写「动态工具名 `godot_*` 前缀」,与订正后的行为变化第 4 条不一致 | `c0a83adc` 订正 |

## 六、Important 与 Nits(延后,未动)

**Important(已知限制)**:

- **N-1 编辑器模式下校验基准是调用方声明的 `project_path`**:`extractProjectRoot` 取 `args.project_path`(须在白名单)。调用方传项目的祖先目录且白名单较宽时,基准比真实项目根宽,但不越白名单。headless 模式下入口第 0.5 步会注入解析出的项目根,不受影响。深层修法要把连接已知的项目根从 executor 传进校验器,改动面大。基准已写在 `docs/THREAT_MODEL.md:55`。
- **N-4 畸形协议前缀**:`res:/`、`res:`、带前导空白的 `res://` 在 TS 侧不被识别为路径候选,放行到消费端;插件与 headless 模板对资源型属性只认字面 `res://`,这些值在那里被拒。没有采纳审查者「放宽候选条件」的建议:会把 `properties` 里「Note: …」这类普通文本误判成路径。
- **N-5 文案过时**:`addons/godot_mcp_server/commands/ui_commands.gd:410`、`:419`、`:522`、`:580`、`:602` 仍写「must start with res:// or user://」,而 `ui_set_theme` / `theme_create` 的路径值现在经转发前校验,`user://` 被拒。行为无误,只是提示不准。
- **其他协议一律被拒**:`user://`、`uid://` 等在声明了路径参数的工具与未登记的转发上都被拒,不分模式。插件与 headless 模板对资源型属性本来就只认 `res://`,没有已知可用场景被收掉;`user://` 此前的表现没有实测过。

**Nits**:

- N-7 `mapNewPathToPath` 的「已带 `path`」分支经 dispatcher 不可达:`path` 不是 `scene.save_scene` schema 的参数,传了会被未知参数检查拒掉。
- N-8 GD 侧 `CommandHelpers.has_path_traversal` 不认反斜杠分隔的 `..` 段;TS 侧校验在它之前,暂不构成缺口。
- `src/core/path-utils.ts:68` 的注释写「cached for 30s」,常量是 300_000ms(原有问题,不在本批)。
- `test/regression/defects.ts` 放宽后的谓词要求引号后紧跟 `,` 或 `}`;条目若恢复成带空格的 `{ method: 'edit_node' }` 会误报。
- `judgeString`(`src/core/routed-path-params.ts:48`)用裸 `catch`:审查者证明 NUL 字节等异常正是靠它归到 `outside-project`,建议保留并补一行注释。
- 测试小项:`EditorToolExecutor-path-params.test.ts` 的静态工具用例可加一行注释说明「headless handler 自己校验」;`test_save_scene_path_guard.gd` 的链式调用被本机 gdformat 钩子展开成多行;`test/e2e-testing-save-scene-path-guard.test.ts` 有一条近似无效的 `expect(parsed).toBeDefined()`。

**范围外与未测面**:

- `scene.commit` 的操作项、`engine.call_method`、headless 专用且不在路由表里的 action 的嵌套值:不在声明表,也不经编辑器转发,校验器不覆盖。
- 多实例的 `_dynamicSender` HTTP 通道不经 `EditorToolExecutor`;`delegateCall` 在生产中没有委托注册。
- Windows 8.3 短名在 `fs.realpathSync` 下的行为未实测。
- `score:gate`(带覆盖率的全量与 `npm audit`)本地没有重跑。

## 七、验证证据(控制器实跑)

- **门禁**:24 条静态门禁在 `c961de41` 与 `c0a83adc` 两次全部 exit 0;本记录只新增一个 Markdown 文件,提交前在含本记录的工作树上第三次跑过,结果相同,生成物重生成后工作区只多出本记录。关键数字:lint 0 errors / 532 warnings;`check:test-quality` 786 ≤ 860;token-budget 8 warning / 0 error;`check:changelog-sync`(STRICT)4 个待检 commit 均已登记;`check:rules-sync`(STRICT)9 个模板双向对账一致;`check:path-coverage` 无未登记项;`check:gdscript` errors=0。
- **全量**(`npx vitest run --maxWorkers=2`,CI 并发口径,跑前确认 9081 无监听):`c961de41` 上 `540 passed | 17 skipped (557)`,8364 passed / 99 skipped / 0 failed;最终顶点 `c0a83adc` 上 `Test Files 541 passed | 17 skipped (558)`,`Tests 8376 passed | 99 skipped (8475)`,0 failed,447.55s。测试对夹具 `test/fixtures/gdscript-check/project.godot` 的改写已恢复,不入提交。
- **对照验收**(真实服务端 `build\index.js`,stdio,不启动编辑器;子进程 `ALLOWED_PROJECT_PATHS=<临时项目>`、`GODOT_MCP_ALLOW_UNSAFE_CONFIRM=true`(只跳过确认弹窗)、未设 `GODOT_MCP_UNRESTRICTED`;临时项目带两个 junction:`link_out` 指向项目外,`link_in` 指回项目内):
  - 修复前(主检出的旧构建,确认不含新模块):`scene.edit_node` / `add_node` / `batch_add_nodes` 带 `properties.material: 'res://link_out/outside.tres'` 全部经 headless 执行成功,`main.tscn` 里出现 `link_out`(sha 28a3c5d2 → b394d9dd)。
  - 修复后:上述三条全部 `PATH_NOT_ALLOWED`(说明点名 `properties.material` / `nodes[0].properties.material`),`main.tscn` 保持初始 sha,项目外的 `saved.tscn` 不存在;对照用例(普通属性修改,B4)照常落盘。`open_scene` 指向外与 `user://` 由修复前的 `EDITOR_ONLY` 变为 `PATH_NOT_ALLOWED`;指回项目内的链接两轮都放行到 `EDITOR_ONLY`;`instance_scene` 与 `save_scene` 的显式路径参数修复前后都被拒(修复前已有旧校验)。
  - 第二轮(B-1 修复后):上述 10 条回归结果不变;`debug.set_breakpoint` 传指回项目内的链接 → `EDITOR_ONLY`(D1),传指向项目外的链接 → `PATH_NOT_ALLOWED`(D2),`debug.reload_scripts` 带指向项目外的路径 → `PATH_NOT_ALLOWED`(D4);不设 `GODOT_PROJECT_PATH` 且当前目录不在任何项目里时,项目内的路径也被拒,说明含 `GODOT_PROJECT_PATH` 指引(D3)。
- **变异检验**:`test/core/ToolDispatcher.test.ts:1563` 的用例在复检代码在位时 1 passed;临时移除 `src/core/ToolDispatcher.ts:1004-1008` 后 1 failed;`git checkout --` 恢复后 1 passed,工作区干净。
- **局限**:独立审查者都没有复跑;对照验收的编辑器部分没做成(第九节)。

## 八、行为变化须知

见 `CHANGELOG.md:18-24` 的五条。与日常使用最相关的三条:

1. 声明了路径参数的 17 个工具 action,带路径的参数与嵌在 `properties` 等容器里的 `res://` 值,经符号链接或 junction 指向项目外、含 `..` 段、或是项目外的绝对路径时被拒,返回 `PATH_NOT_ALLOWED`;编辑器模式与 headless 模式都适用;指回项目内的链接照常可用。
2. `scene.save_scene` 在编辑器模式下 `new_path` 此前被插件忽略(保存回原场景),现在生效,路径必须在项目内。
3. `debug` 的 `set_breakpoint` / `clear_breakpoint` / `reload_scripts` 不收 `project_path`,校验基准取默认项目;解析不出默认项目时返回 `PATH_NOT_ALLOWED`。

## 九、未完成的验证面

**编辑器连接下的真机对照验收(E1~E9)没有做成**:编辑器拉起后插件 WebSocket 始终没连上(`launch_editor` 返回成功,轮询 240 秒 editor 组一直 `disconnected`)。当时机器在并发跑全量测试与审查,空闲内存一度只有 0.4GB,headless 回退被 `MEMGUARD_LOW_WATER` 拒绝;原因没有查明。

因此下面几条只有组合证据(单元测试 + 插件 GD 套件 + 不连编辑器的真实服务端),没有真实编辑器上的端到端证据:

- 编辑器模式下经 junction 越界的调用在转发前被拒(`EditorToolExecutor` 的用例用真实 junction + mock 连接覆盖)。
- `scene.save_scene` 的 `new_path` 在真实编辑器上生效并落盘到指定路径(TS 侧映射的用例 + 插件侧守卫的 GD 套件)。
- 扁平动态工具名(如 `add_node`)的保守扫描在真实编辑器上生效(`EditorToolExecutor` 的用例覆盖)。

## 十、工程教训

- 给已有工具加「有路径参数就必须有项目根」这类规则前,先 grep `NO_PROJECT_PATH_TOOLS` 与声明表的交集。两个各自正确的设计会相撞出阻断(B-1),而按任务书逐项核对的任务级审查看不见它。
- 全量测试全绿不证明安全校验器有效:`test/setup.js:6` 让每一次 vitest 运行都在 `GODOT_MCP_UNRESTRICTED=true` 下进行。校验器的证据只能来自还原环境后经真实入口的用例,和不设该变量的真实服务端对照验收。
- 安全类修复的验收要按工具家族铺开用例。对照验收第一轮只测了 `scene`,漏掉的 `debug` 正是 B-1 所在。
- `mockReturnValueOnce` 排队前先数清同一入口会对这个 mock 调几次。修完假绿用例要做变异检验:删掉被测代码,用例必须变红。
- vitest 不做类型检查。方案里写的测试代码有 3 个类型错误,测试照样绿;新增测试文件提交前各跑一次单文件严格 tsc。
- CHANGELOG 条目落在哪一段要亲自 grep(`grep -n '^## \[' CHANGELOG.md`)。两条 fix 条目进了已发布的 `[0.41.2]` 段,实现者放错、任务级审查核成符合、控制器读到也没反应,到下一个任务的审查才被打回。
- 任务级审查用便宜档时,跨模块的回归抓不住(这次类型错误、CHANGELOG 落段、条目枚举三处各漏过一次,分别由控制器和另一位审查者补抓)。整支分支唯一的整体审查席位值得用最强档。
- 写进文档的计数要回到源头数一遍:订正说明把 `scene` 的 7 个条目列成 6 个,README 与 CHANGELOG 照抄后同漏。
- 本仓库的「动态工具」是编辑器 live schema 注册的扁平方法名(`add_node`、`ui_set_theme`),不是 `godot_*` 前缀;后者属于 advanced-proxy,在工具分组层就被拒。文档和测试里写「动态工具名」时要用前者的形态。

## 附:执行期裁定

执行中共 19 条裁定,全文(每条含决定、理由、错了的代价)在归档的执行台账里。影响代码或行为描述的几条:

| 裁定 | 决定 |
|---|---|
| R-9 | 接受 `test/regression/defects.ts` 防复发谓词的放宽(方案文件清单漏了它) |
| R-12 | 行为变化的适用范围由「编辑器模式下」订正为「编辑器模式与 headless 模式都适用」 |
| R-13 | `res://` 以外的协议一律被拒,记录,不改实现 |
| R-15 | 在方案任务 5 之外加做真实服务端的修复前后对照验收 |
| R-16 | 整支分支审查用 opus 档 |
| R-17 | 整体审查后只派一轮修复,范围五项(B-1、确认流复检、动态工具名措辞、声明表反向守卫、文档) |
| R-18 | N-4、N-1 的深层修法、N-5、N-7、N-8 不进修复轮 |
| R-19 | 破例把复审发现的假绿用例发回做一次最小修改,由控制器用变异检验核对 |
