// src/core/editor-method-map.ts
// editor 模式 (tool, action) → command_handler 扁平 method 映射。
//
// 背景：EditorToolExecutor._executeInner 原本用工具名（如 'asset'）直接当 JSON-RPC
// method 转发给 command_handler.gd，但 command_handler 只有扁平分支
// （asset_create / asset_path / asset_batch / asset_undo / asset_save），无 'asset'
// 聚合入口 → 走兜底 -32601。本表把 (tool=asset, action=create) 映射到 asset_create，
// 让 editor 转发真正命中 GD handle_*。
//
// 未命中（list_shapes / list_materials 等无对应 GD 分支的 action，或未登记的工具）
// 返回 null，调用方 fallback 到工具名，维持原 -32601 → headless 回退路径
// （见 ToolDispatcher._isUnknownMethod）。
//
// command_handler 分支命名不统一（asset_create 有前缀 / add_node 无前缀 / guard_*
// 域前缀），无法自动推导，故用显式表。新增 (tool,action) 工具时在此登记映射。

import type { PathParamSpec } from './routed-path-params.js';

type Args = Record<string, unknown>;

export interface EditorMethodEntry {
  /** command_handler.gd 的扁平 method 名 */
  readonly method: string;
  /** 可选：转发前变换 args（如修正字段层级） */
  readonly transformArgs?: (args: Args) => Args;
  /**
   * 可选：该条目的路径参数声明（2026-12-01 符号链接对照测试清点出 17 个条目）。
   * editor 转发前由 routed-path-params.validateEditorForwardArgs 据此校验，
   * 拦截经 junction/符号链接指向项目外的路径。type-only import，无运行时循环引用。
   */
  readonly pathParams?: readonly PathParamSpec[];
}

// asset.create 的 transform 修正（不兼容 B）：TS schema 把 position/rotation/scale
// 放顶层（asset-ops.ts，与 params 平级），但 GD handle_create 只把内层 params 传给
// place_one / _apply_transform，顶层 transform 会被静默丢弃。此处把顶层 transform
// 并入 params（params 已有同名键优先，免覆盖 shape 参数）。
export function mergeTransformIntoParams(args: Args): Args {
  const params =
    args.params && typeof args.params === 'object'
      ? { ...(args.params as Args) }
      : {};
  for (const key of ['position', 'rotation', 'scale'] as const) {
    if (args[key] !== undefined && params[key] === undefined) {
      params[key] = args[key];
    }
  }
  // 顶层 position/rotation/scale 已并入 params（GD handle_create 只读内层 params），
  // 从顶层剥离避免双重传参在日志/调试时造成视觉混淆。
  const rest = { ...args };
  delete rest.position;
  delete rest.rotation;
  delete rest.scale;
  return { ...rest, params };
}

// save_scene:TS schema 的参数名是 new_path,插件读的是 path。校验器按 new_path 校验(在 transformArgs 之前),
// 这里把通过校验的值映射过去。已带 path 的参数不动。
export function mapNewPathToPath(args: Args): Args {
  if (args.new_path !== undefined && args.path === undefined) return { ...args, path: args.new_path };
  return args;
}

// animation_track 的 transform：TS action 是全名（add_track/add_keyframe/set_curve），
// 编码「子域+短动作」;GD handler 按短动作 match（animation_track match add/remove;
// animation_keyframe match add/remove/update）。此处把 action 改成 GD 期望的短名
// （method 由 MAP 条目决定走哪个 handler）。set_curve 不带 transform（animation_curve 忽略 action）。
export function shortenAction(shortAction: string): (args: Args) => Args {
  return (args) => ({ ...args, action: shortAction });
}

// pathParams 声明清单(2026-12-01 符号链接对照测试清点的 17 个带路径参数条目):
// editor 转发前经 routed-path-params.validateEditorForwardArgs 校验,拦截经
// junction/符号链接指向项目外的显式路径与容器内 res:// 值。mode=path 是显式路径
// 参数(含数组);mode=resource-values 是容器里任意深度的协议前缀字符串值。
// save_scene 的 new_path→path 参数名错位由 transformArgs(mapNewPathToPath)修正(2026-12-01 任务 3)。
const MAP: Record<string, Record<string, EditorMethodEntry>> = {
  asset: {
    create: { method: 'asset_create', transformArgs: mergeTransformIntoParams, pathParams: [{ key: 'material', mode: 'resource-values' }] },
    path: { method: 'asset_path', pathParams: [{ key: 'material', mode: 'resource-values' }] },
    batch: { method: 'asset_batch', pathParams: [{ key: 'items', mode: 'resource-values' }] },
    undo: { method: 'asset_undo' },
    save: { method: 'asset_save', pathParams: [{ key: 'resource_path', mode: 'path' }] },
  },
  scene: {
    add_node: { method: 'add_node', pathParams: [{ key: 'properties', mode: 'resource-values' }] },
    // editor-version-tear §5: edit_node / batch_add_nodes 登记打通 editor 路由,
    // editor 连接时直走 GD handle_edit_node/handle_batch_add_nodes（改内存属性 + undo）,
    // 不再 fallback headless spawnGodot 改盘（致磁盘/内存版本撕裂）
    edit_node: { method: 'edit_node', pathParams: [{ key: 'properties', mode: 'resource-values' }] },
    batch_add_nodes: { method: 'batch_add_nodes', pathParams: [{ key: 'nodes', mode: 'resource-values' }] },
    remove_node: { method: 'remove_node' },
    instance_scene: { method: 'instance_scene', pathParams: [{ key: 'instance_path', mode: 'path' }, { key: 'properties', mode: 'resource-values' }] },
    set_instance_property: { method: 'set_instance_property', pathParams: [{ key: 'value', mode: 'resource-values' }] },
    open_scene: { method: 'open_scene', pathParams: [{ key: 'scene_path', mode: 'path' }] },
    save_scene: { method: 'save_scene', transformArgs: mapNewPathToPath, pathParams: [{ key: 'new_path', mode: 'path' }] },
  },
  // CRITICAL(2026-07-13 协议断链): animation_track 工具 TS action 全名编码「子域+短动作」,
  // GD 按 method 分 handler → 按 action 映射到不同 method + shortenAction 转短名。
  // 未登记时 method=animation_track 命中 GD :165 但 match 只认 add/remove → -32004 (非 -32601,
  // 不触发 headless 回退) → editor 模式 6 action 全失效。
  animation_track: {
    add_track: { method: 'animation_track', transformArgs: shortenAction('add') },
    remove_track: { method: 'animation_track', transformArgs: shortenAction('remove') },
    add_keyframe: { method: 'animation_keyframe', transformArgs: shortenAction('add') },
    remove_keyframe: { method: 'animation_keyframe', transformArgs: shortenAction('remove') },
    update_keyframe: { method: 'animation_keyframe', transformArgs: shortenAction('update') },
    set_curve: { method: 'animation_curve' },
  },
  // CRITICAL(2026-07-13 协议断链): export_* editor 死锁 — method fallback 'validation'
  // → GD 无此 method -32601 → headless → test-framework 硬返 EDITOR_ONLY。登记 export_*
  // 直走 GD export 分支。assert/stress 不登记(headless 可处理,无死锁)。
  validation: {
    export_list_presets: { method: 'export_list_presets' },
    export_get_preset: { method: 'export_get_preset' },
    export_build: { method: 'export_build' },
  },
  // P2-12: McpTestSuite runner. editor-only, async coroutine (290s 预算 via
  // EditorToolExecutor startOperation)。漏登记 → fallback toolName 'testing'
  // → GD 无此 method -32601 → headless → testing.ts 硬返 EDITOR_ONLY（死锁，
  // 与 export_* 同类协议断链）。method 名与 command_handler.gd 分支一致。
  testing: {
    run: { method: 'test_run' },
    manage: { method: 'test_manage' },
  },
  // CMP-3 (2026-08-08): debug 组 Phase 1 断点管理(editor-only)
  // CMP-14 (2026-08-09): Phase 2/3 调试器集成(stack/inspect/evaluate/step/continue/pause/reload)
  // method 名与 command_handler.gd handle()/handle_debug_async() 分支一致。
  debug: {
    // Phase 1(同步,经 handle())
    set_breakpoint: { method: 'debug_set_breakpoint', pathParams: [{ key: 'path', mode: 'path' }] },
    clear_breakpoint: { method: 'debug_clear_breakpoint', pathParams: [{ key: 'path', mode: 'path' }] },
    list_breakpoints: { method: 'debug_list_breakpoints' },
    // Phase 2/3(异步,经 handle_debug_async())
    stack_trace: { method: 'debug_stack_trace' },
    inspect_frame: { method: 'debug_inspect_frame' },
    evaluate: { method: 'debug_evaluate' },
    step: { method: 'debug_step' },
    continue: { method: 'debug_continue' },
    pause: { method: 'debug_pause' },
    reload_scripts: { method: 'debug_reload_scripts', pathParams: [{ key: 'paths', mode: 'path' }] },
  },
  // CMP-4 (2026-08-08): engine 组 实时 ClassDB 内省(editor-only)
  // 走 editor 层直调 ClassDB(不经沙箱——ClassDB 在 gdscript-executor 被列为危险模式)。
  engine: {
    class_info: { method: 'engine_class_info' },
    search: { method: 'engine_search' },
    get_inheritance: { method: 'engine_get_inheritance' },
    // CMP-9-A (2026-08-08): call_method — 编辑器场景树节点实例方法调用(对标竞品 node.call)
    call_method: { method: 'engine_call_method' },
  },
  // IMPORTANT(2026-07-13 协议断链): 下列族 editor 漏登记 → fallback toolName → -32601
  // → headless → GD 带 undo 分支成死代码,丢 editor 实时+undo。登记后 editor 模式走 GD 带 undo。
  // recording 不登记(GD editor 主动禁用 -32009,走 bridge)。headless-only action
  // (nav.query_path / animtree.animtree_state_edit / ui.ui_draw_recipe / ui.ui_build_layout)不登记。
  // method 名与 GD command_handler 分支一致(action↔method 映射经子代理核实)。
  particles: {
    particles_create: { method: 'particles_create' },
    particles_set_emission: { method: 'particles_set_emission' },
    particles_set_process: { method: 'particles_set_process' },
    particles_load_preset: { method: 'particles_load_preset' },
    particles_set_material: { method: 'particles_set_material' },
  },
  nav: {
    create_region: { method: 'nav_create_region' },
    bake_mesh: { method: 'nav_bake_mesh' },
    create_agent: { method: 'nav_create_agent' },
    set_params: { method: 'nav_set_params' },
    create_link: { method: 'nav_create_link' },
  },
  animtree: {
    animtree_create: { method: 'animtree_create' },
    animtree_add_state: { method: 'animtree_add_state' },
    animtree_add_transition: { method: 'animtree_add_transition' },
    animtree_set_blend: { method: 'animtree_set_blend' },
    animtree_play: { method: 'animtree_play' },
  },
  ui: {
    ui_create_control: { method: 'ui_create_control', pathParams: [{ key: 'properties', mode: 'resource-values' }] },
    ui_set_layout: { method: 'ui_set_layout' },
    ui_get_layout: { method: 'ui_get_layout' },
    ui_anchor_preset: { method: 'ui_anchor_preset' },
    ui_container_add: { method: 'ui_container_add', pathParams: [{ key: 'child_properties', mode: 'resource-values' }] },
    theme_set_property: { method: 'theme_set_property', pathParams: [{ key: 'value', mode: 'resource-values' }] },
    // ui_set_theme/theme_create 暂不登记:GD handle_ui_set_theme(ui_commands.gd:244)/
    // handle_theme_create(:353) 读 params.action 做聚合子分派(create/set_params/save/load |
    // create/extract),与 TS 顶层 action(ui_set_theme/theme_create)契约不一致 → 登记会返 -32004
    // (非 -32601,不回退 headless)回归。待 GD handler 改读专用子操作字段(如 theme_op)后再登记。
    // 当前 editor fallback headless(现状,非回归)。
  },
};

/** 解析 (toolName, args.action) → command_handler method。未命中返回 null。 */
export function resolveEditorMethod(toolName: string, args: Args): EditorMethodEntry | null {
  const actionMap = MAP[toolName];
  if (!actionMap) return null;
  const action = args.action;
  if (typeof action !== 'string') return null;
  return actionMap[action] ?? null;
}

/** 只读枚举全部路由条目(2026-12-01 整体审查修复 4):漂移检测的正向清单(17 条
 *  pathParams 声明)钉不住「将来新增一个带路径参数的条目却没声明」——反向守卫用例
 *  遍历本导出,凡 pathParams 为空的条目都必须出现在「已核对不带文件系统路径参数」的
 *  允许清单里。只读视图,调用方不得修改。 */
export function listEditorRouteEntries(): ReadonlyArray<{ readonly tool: string; readonly action: string; readonly entry: EditorMethodEntry }> {
  const out: Array<{ readonly tool: string; readonly action: string; readonly entry: EditorMethodEntry }> = [];
  for (const [tool, actionMap] of Object.entries(MAP)) {
    for (const [action, entry] of Object.entries(actionMap)) {
      out.push({ tool, action, entry });
    }
  }
  return out;
}

// 供漂移检测测试引用：asset 写动作映射到的扁平 method 名（须与
// command_handler.gd 的 asset_* 分支一致）。
export const ASSET_EDITOR_METHODS = [
  'asset_create',
  'asset_path',
  'asset_batch',
  'asset_undo',
  'asset_save',
] as const;
