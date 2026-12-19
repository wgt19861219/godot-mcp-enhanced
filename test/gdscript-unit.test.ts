/**
 * 报告③阶段1：GDScript 纯函数行为测试。
 *
 * 用 executeGdscript 在 headless `--script` 模式跑 addons/godot_mcp_server/commands/command_helpers.gd
 * 的纯函数（values_equal / parse_vec3 / has_path_traversal），补强 GDScript 侧零行为覆盖
 * （capability-matrix L2=0/35 自承认）。command_helpers.gd 有 class_name CommandHelpers 且无 @tool，
 * gdscript-check fixture 启用了插件，class cache 含 CommandHelpers，可直接 CommandHelpers.xxx()。
 *
 * 复用 e2e-p1-p5.test.ts 的 skipIf 无 GODOT_PATH 模式（防 CI 假绿）。
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { executeGdscript } from '../src/gdscript-executor.js';
import { syncCheckProjectFixture } from '../src/scoring/check-gdscript.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const GODOT_PATH = process.env.GODOT_PATH || '';
const hasGodot = existsSync(GODOT_PATH);
const CHECK_PROJECT = resolve(__dirname, 'fixtures', 'gdscript-check');

if (!hasGodot) {
  process.stderr.write(
    `[gdscript-unit-SKIP] 未找到 GODOT_PATH (${GODOT_PATH}) — GDScript 纯函数测试将被跳过。\n` +
    `  设置 GODOT_PATH 环境变量以启用（CI godot-matrix job 已配置）。\n`,
  );
}

/** 从 executeGdscript 结果里按 key 找 _mcp_output 收集的值 */
function out(result: { outputs: { key: string; value: string }[] }, key: string): string {
  const entry = result.outputs.find(o => o.key === key);
  if (!entry) throw new Error(`未找到 _mcp_output key="${key}"，已有 keys: ${result.outputs.map(o => o.key).join(',')}`);
  return entry.value;
}

// FLAKY-011:本 describe 是本文件里最早起 headless Godot 的一批用例,第一个用例在全新克隆里
// 要吃冷启动的全价;用例自己的执行器预算是 30 秒,vitest 默认 10 秒会先把用例杀掉。显式给
// 超时预算,与同文件后面 validate_save_path 的 60_000 一致。
describe.skipIf(!hasGodot)('CommandHelpers 纯函数行为测试（报告③阶段1）', { timeout: 60_000 }, () => {
  it('values_equal: 同类型直接 ==', async () => {
    const result = await executeGdscript({
      godotPath: GODOT_PATH,
      projectPath: CHECK_PROJECT,
      timeout: 30,
      code: [
        '_mcp_output("int_eq", str(CommandHelpers.values_equal(1, 1)))',
        '_mcp_output("str_eq", str(CommandHelpers.values_equal("a", "a")))',
        '_mcp_output("vec3_same", str(CommandHelpers.values_equal(Vector3(1, 2, 3), Vector3(1, 2, 3))))',
        '_mcp_output("int_ne", str(CommandHelpers.values_equal(1, 2)))',
        '_mcp_done()',
      ].join('\n'),
    });
    expect(result.run_success).toBe(true);
    expect(out(result, 'int_eq')).toBe('true');
    expect(out(result, 'str_eq')).toBe('true');
    expect(out(result, 'vec3_same')).toBe('true');
    expect(out(result, 'int_ne')).toBe('false');
  });

  it('values_equal: Array ↔ Vector3 分量比（C9 修复点，JSON [1,2,3] 对 Vector3）', async () => {
    const result = await executeGdscript({
      godotPath: GODOT_PATH,
      projectPath: CHECK_PROJECT,
      timeout: 30,
      code: [
        '_mcp_output("arr_vec3", str(CommandHelpers.values_equal(Vector3(1, 2, 3), [1, 2, 3])))',
        '_mcp_output("arr_vec3_ne", str(CommandHelpers.values_equal(Vector3(1, 2, 3), [1, 2, 4])))',
        '_mcp_output("arr_short", str(CommandHelpers.values_equal(Vector3(1, 2, 3), [1, 2])))',
        '_mcp_output("arr_vec2", str(CommandHelpers.values_equal(Vector2(1, 2), [1, 2])))',
        '_mcp_done()',
      ].join('\n'),
    });
    expect(result.run_success).toBe(true);
    expect(out(result, 'arr_vec3')).toBe('true');
    expect(out(result, 'arr_vec3_ne')).toBe('false');
    expect(out(result, 'arr_short')).toBe('false');   // 长度不足，分量不比
    expect(out(result, 'arr_vec2')).toBe('true');
  });

  it('values_equal: int↔float 数字宽松；bool↔int fallback→false（语义正确）', async () => {
    const result = await executeGdscript({
      godotPath: GODOT_PATH,
      projectPath: CHECK_PROJECT,
      timeout: 30,
      code: [
        '_mcp_output("int_float", str(CommandHelpers.values_equal(1, 1.0)))',
        '_mcp_output("float_int", str(CommandHelpers.values_equal(1.0, 1)))',
        '_mcp_output("bool_int", str(CommandHelpers.values_equal(true, 1)))',
        '_mcp_output("bool_int_ne", str(CommandHelpers.values_equal(true, 0)))',
        '_mcp_done()',
      ].join('\n'),
    });
    expect(result.run_success).toBe(true);
    expect(out(result, 'int_float')).toBe('true');
    expect(out(result, 'float_int')).toBe('true');
    // bool↔int 走 str fallback：str(true)="true" ≠ str(1)="1" → false（文档明确语义正确）
    expect(out(result, 'bool_int')).toBe('false');
    expect(out(result, 'bool_int_ne')).toBe('false');
  });

  it('parse_vec3: Array / PackedFloat64Array / 短数组 / 非 array', async () => {
    const result = await executeGdscript({
      godotPath: GODOT_PATH,
      projectPath: CHECK_PROJECT,
      timeout: 30,
      code: [
        '_mcp_output("arr", str(CommandHelpers.parse_vec3([1.0, 2.0, 3.0])))',
        '_mcp_output("packed", str(CommandHelpers.parse_vec3(PackedFloat64Array([4, 5, 6]))))',
        '_mcp_output("short", str(CommandHelpers.parse_vec3([1, 2])))',
        '_mcp_output("non_arr", str(CommandHelpers.parse_vec3("not array")))',
        '_mcp_done()',
      ].join('\n'),
    });
    expect(result.run_success).toBe(true);
    expect(out(result, 'arr')).toBe('(1.0, 2.0, 3.0)');
    expect(out(result, 'packed')).toBe('(4.0, 5.0, 6.0)');
    expect(out(result, 'short')).toBe('(0.0, 0.0, 0.0)');     // 短数组返回 ZERO
    expect(out(result, 'non_arr')).toBe('(0.0, 0.0, 0.0)');   // 非 array 返回 ZERO
  });

  it('has_path_traversal: ../ 各形态 + 正常路径', async () => {
    const result = await executeGdscript({
      godotPath: GODOT_PATH,
      projectPath: CHECK_PROJECT,
      timeout: 30,
      code: [
        '_mcp_output("mid", str(CommandHelpers.has_path_traversal("a/../b")))',
        '_mcp_output("prefix", str(CommandHelpers.has_path_traversal("../etc")))',
        '_mcp_output("suffix", str(CommandHelpers.has_path_traversal("a/..")))',
        '_mcp_output("only", str(CommandHelpers.has_path_traversal("..")))',
        '_mcp_output("clean", str(CommandHelpers.has_path_traversal("res://scripts/a.gd")))',
        '_mcp_done()',
      ].join('\n'),
    });
    expect(result.run_success).toBe(true);
    expect(out(result, 'mid')).toBe('true');
    expect(out(result, 'prefix')).toBe('true');
    expect(out(result, 'suffix')).toBe('true');
    expect(out(result, 'only')).toBe('true');
    expect(out(result, 'clean')).toBe('false');
  });

  // 2026-12-19 推送后审查修复(独立审查发现的既有缺口):反斜杠形式的 .. 此前被放行,
  // res://..\evil.tscn 这类写法在 GDScript 侧守卫下能过。修复前本条为红
  // (Godot 4.7.2 实测,断言停在第一项:bs_mid 实际输出 false)。
  it('has_path_traversal: 反斜杠形式的 .. 也算(先归一再判)', async () => {
    const result = await executeGdscript({
      godotPath: GODOT_PATH,
      projectPath: CHECK_PROJECT,
      timeout: 30,
      code: [
        '_mcp_output("bs_mid", str(CommandHelpers.has_path_traversal("res://a\\\\..\\\\b")))',
        '_mcp_output("bs_prefix", str(CommandHelpers.has_path_traversal("..\\\\etc")))',
        '_mcp_output("bs_suffix", str(CommandHelpers.has_path_traversal("res://a\\\\..")))',
        '_mcp_output("mixed", str(CommandHelpers.has_path_traversal("res://a/..\\\\b")))',
        // 对照:有反斜杠但没有 .. 段、连续点号不是 .. 段,都不得误判
        '_mcp_output("bs_clean", str(CommandHelpers.has_path_traversal("res://a\\\\b.gd")))',
        '_mcp_output("dots", str(CommandHelpers.has_path_traversal("res://a..b/c...gd")))',
        '_mcp_done()',
      ].join('\n'),
    });
    expect(result.run_success, 'raw:' + result.raw_output).toBe(true);
    expect(out(result, 'bs_mid'), '中段').toBe('true');
    expect(out(result, 'bs_prefix'), '前缀').toBe('true');
    expect(out(result, 'bs_suffix'), '后缀').toBe('true');
    expect(out(result, 'mixed'), '混合分隔符').toBe('true');
    expect(out(result, 'bs_clean'), '反斜杠但无 ..').toBe('false');
    expect(out(result, 'dots'), '连续点号').toBe('false');
  });
});

// ─── Task A(2026-09-17 架构审查 H-1/H-2): mcp_bridge 参数守卫行为测试 ──────────
// 毒参数(null/容器)直驱 fixture 内 mcp_bridge.gd 实例(.new() 不入树 → _ready 不触发,
// 零服务器副作用),断言守卫生效:无 SCRIPT ERROR + 可读回退,而非裸转中断。
// 执行模式取舍(对齐 gdscript-bridge-error-capture.test.ts 踩坑记录):本文件既有的
// _mcp_output/_mcp_done(wrapper 模式)对 mcp_bridge 实例字段绑定有怪异行为,故本段
// 用 SceneTree full-class 模式 + print("RESULT key=") 解析;run_success=false 是预期
// (RID leak cleanup),真失败信号 = SCRIPT ERROR / Parse Error,断言基于 RESULT 行。
async function runBridgeGuardProbe(bodyLines: string[]): Promise<{ realError: boolean; values: Record<string, string> }> {
  const code = [
    'extends SceneTree',
    '',
    'func _init():',
    '\tvar b = load("res://src/scripts/mcp_bridge.gd").new()',
    ...bodyLines.map(l => '\t' + l),
    '\tquit()',
  ].join('\n');
  const result = await executeGdscript({
    godotPath: GODOT_PATH,
    projectPath: CHECK_PROJECT,
    timeout: 30,
    code,
  });
  const raw = result.raw_output;
  const realError = /\b(Parse Error|SCRIPT ERROR|Invalid |ENGINE ERROR)\b/.test(raw);
  const values: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const m = line.match(/^RESULT\s+(\S+?)=(.*)$/);
    if (m) {
      values[m[1]!] = m[2]!;
    }
  }
  return { realError, values };
}

describe.skipIf(!hasGodot)('mcp_bridge 参数守卫行为测试(H-1/H-2 毒参数负向)', () => {
  it('_math_comp 分量白名单: 容器/null/非法数字串分量 → null;数值与合法数字串放行', async () => {
    const { realError, values } = await runBridgeGuardProbe([
      'print("RESULT dict_container=" + str(b._math_comp({"x": {}}, 0, "x")))',
      'print("RESULT arr_container=" + str(b._math_comp([[], 2], 0, "x")))',
      'print("RESULT comp_null=" + str(b._math_comp([null, 2], 0, "x")))',
      'print("RESULT bad_str=" + str(b._math_comp({"x": "abc"}, 0, "x")))',
      'print("RESULT good_str=" + str(b._math_comp({"x": "3.5"}, 0, "x")))',
      'print("RESULT good_int=" + str(b._math_comp([7, 2], 1, "y")))',
      'print("RESULT missing_key=" + str(b._math_comp({"y": 2}, 0, "x")))',
      'print("RESULT oob_index=" + str(b._math_comp([1], 5, "x")))',
    ]);
    expect(realError, '不应有 SCRIPT ERROR(容器分量穿透到 float() 即崩)').toBe(false);
    expect(values.dict_container).toBe('<null>');
    expect(values.arr_container).toBe('<null>');
    expect(values.comp_null).toBe('<null>');
    expect(values.bad_str).toBe('<null>');
    expect(values.good_str).toBe('3.5');
    expect(values.good_int).toBe('2');
    expect(values.missing_key).toBe('<null>');
    expect(values.oob_index).toBe('<null>');
  });

  it('_coerce_math_value 毒分量(game_write set_node_property position={"x":{}} 路径)→ null 无 SCRIPT ERROR,上游走 -8 可读错误', async () => {
    const { realError, values } = await runBridgeGuardProbe([
      'print("RESULT coerce_dict_poison=" + str(b._coerce_math_value(TYPE_VECTOR2, {"x": {}, "y": 2})))',
      'print("RESULT coerce_arr_poison=" + str(b._coerce_math_value(TYPE_VECTOR3, [{}, 2, 3])))',
      'print("RESULT coerce_valid=" + str(b._coerce_math_value(TYPE_VECTOR2, {"x": 1.5, "y": 2})))',
    ]);
    expect(realError, '不应有 SCRIPT ERROR(H-1: float({}) = Nonexistent float constructor)').toBe(false);
    expect(values.coerce_dict_poison).toBe('<null>');   // 上游 _cmd_set_node_property 返 -8 可读错误
    expect(values.coerce_arr_poison).toBe('<null>');
    expect(values.coerce_valid).toBe('(1.5, 2.0)');
  });

  it('_int_guarded 守卫全形态: 整值/整值 float/合法数字串放行,其余回 fallback', async () => {
    const { realError, values } = await runBridgeGuardProbe([
      'print("RESULT ig_int=" + str(b._int_guarded(7, -1)))',
      'print("RESULT ig_float_whole=" + str(b._int_guarded(4.0, -1)))',
      'print("RESULT ig_float_frac=" + str(b._int_guarded(4.7, -1)))',
      'print("RESULT ig_inf=" + str(b._int_guarded(INF, -1)))',
      'print("RESULT ig_nan=" + str(b._int_guarded(NAN, -1)))',
      'print("RESULT ig_str=" + str(b._int_guarded("42", -1)))',
      'print("RESULT ig_str_float=" + str(b._int_guarded("4.0", -1)))',
      'print("RESULT ig_badstr=" + str(b._int_guarded("abc", -1)))',
      'print("RESULT ig_null=" + str(b._int_guarded(null, -1)))',
      'print("RESULT ig_dict=" + str(b._int_guarded({}, -1)))',
      'print("RESULT ig_arr=" + str(b._int_guarded([], -1)))',
      'print("RESULT ig_bool=" + str(b._int_guarded(true, -1)))',
    ]);
    expect(realError, '不应有 SCRIPT ERROR').toBe(false);
    expect(values.ig_int).toBe('7');
    expect(values.ig_float_whole).toBe('4');
    expect(values.ig_float_frac).toBe('-1');
    expect(values.ig_inf).toBe('-1');      // is_finite 拦截
    expect(values.ig_nan).toBe('-1');
    expect(values.ig_str).toBe('42');
    expect(values.ig_str_float).toBe('-1'); // "4.0" 非合法 int 串(is_valid_int 拒)
    expect(values.ig_badstr).toBe('-1');
    expect(values.ig_null).toBe('-1');
    expect(values.ig_dict).toBe('-1');
    expect(values.ig_arr).toBe('-1');
      expect(values.ig_bool).toBe('-1');     // bool 在 Godot 4 Variant 里不是 int(true is int == false)
  });

  it('send_input_sequence 毒 at_frame(null/容器)→ 可读 error(at_frame must be 1-600)而非裸转中断', async () => {
    const { realError, values } = await runBridgeGuardProbe([
      'var r1 = b._cmd_control_input_sequence({"timeline": [{"at_frame": null, "type": "key", "key": "A"}]}, 1)',
      'print("RESULT isq_null=" + JSON.stringify(r1))',
      'var r2 = b._cmd_control_input_sequence({"timeline": [{"at_frame": {}, "type": "key", "key": "A"}]}, 1)',
      'print("RESULT isq_dict=" + JSON.stringify(r2))',
    ]);
    expect(realError, '不应有 SCRIPT ERROR(H-2: int(null) = Nonexistent int constructor)').toBe(false);
    expect(values.isq_null).toContain('"error"');
    expect(values.isq_null).toContain('at_frame must be 1-600, got 0');
    expect(values.isq_dict).toContain('"error"');
    expect(values.isq_dict).toContain('at_frame must be 1-600, got 0');
  });

  it('_num 守卫既有行为复核(float 裸转统一复用面): null/容器 → fallback', async () => {
    const { realError, values } = await runBridgeGuardProbe([
      'print("RESULT num_null=" + str(b._num(null, 0.0)))',
      'print("RESULT num_dict=" + str(b._num({}, 0.0)))',
      'print("RESULT num_arr=" + str(b._num([], 7.5)))',
      'print("RESULT num_badstr=" + str(b._num("abc", 7.5)))',
      'print("RESULT num_str=" + str(b._num("3.5", 0.0)))',
    ]);
    expect(realError, '不应有 SCRIPT ERROR').toBe(false);
    expect(values.num_null).toBe('0.0');
    expect(values.num_dict).toBe('0.0');
    expect(values.num_arr).toBe('7.5');
    expect(values.num_badstr).toBe('7.5');
    expect(values.num_str).toBe('3.5');
  });
});

// ─── gdscript-check 夹具入库基线(2026-12-19 推送后审查修复) ────────────────────
// 夹具 project.godot 曾被误提交进一段 MCPBridge autoload(2026-10-26 手工审计跑 qa 自动装桥
// 留下的运行时产物),而它指向的根目录 mcp_bridge.gd 被 .gitignore——全新克隆 / worktree 里
// 执行器跑在这个夹具上时,repairOrphanedBridgeAutoload 把 autoload 行当孤儿摘掉,改写了入库
// 文件;主检出里留着一份旧副本则不摘,但加载的是过期桥脚本。基线应为「无 autoload」。
describe('gdscript-check 夹具入库基线无 MCPBridge autoload', () => {
  const configPath = join(CHECK_PROJECT, 'project.godot');

  it('入库的 project.godot 不含 MCPBridge autoload 行(否则产品代码的孤儿修复会改写它)', () => {
    const config = readFileSync(configPath, 'utf8');
    expect(config).not.toMatch(/^MCPBridge=/m);
    expect(config).not.toMatch(/\[autoload\]/);
  });

  it.runIf(hasGodot)('执行器在夹具上跑过之后,project.godot 逐字节不变', async () => {
    const before = readFileSync(configPath, 'utf8');
    const result = await executeGdscript({
      godotPath: GODOT_PATH,
      projectPath: CHECK_PROJECT,
      timeout: 30,
      code: '_mcp_done()',
    });
    expect(result.run_success, 'raw:' + result.raw_output).toBe(true);
    expect(readFileSync(configPath, 'utf8')).toBe(before);
  });
});

// ─── save_scene 显式路径守卫(2026-12-19 推送后审查:存疑项实测为真后修复) ────────
// ProjectSettings.localize_path 按字面比较,Windows 上盘符或目录大小写不同的项目内绝对路径
// 曾被误拒(实测 d:/ 与 D:/ 互不相认)。修复后仅 Windows 回落到按不区分大小写比对项目根前缀。
describe.skipIf(!hasGodot)('save_scene 路径守卫 validate_save_path', () => {
  const run = async () => executeGdscript({
    godotPath: GODOT_PATH,
    projectPath: CHECK_PROJECT,
    timeout: 30,
    code: [
      'var guard = load("res://addons/godot_mcp_server/commands/scene_commands.gd")',
      'var root: String = ProjectSettings.globalize_path("res://")',
      'var outside: String = OS.get_environment("SystemRoot") + "/outside.tscn" if OS.get_name() == "Windows" else "/etc/outside.tscn"',
      'var r: Dictionary = guard.validate_save_path(root.to_upper() + "scenes/new.tscn")',
      '_mcp_output("upper", "error" if r.has("error") else str(r.get("path", "")))',
      'r = guard.validate_save_path(root.to_lower() + "scenes/new.tscn")',
      '_mcp_output("lower", "error" if r.has("error") else str(r.get("path", "")))',
      'r = guard.validate_save_path(root.substr(0, 1).to_lower() + root.substr(1) + "scenes/new.tscn")',
      '_mcp_output("drive_lower", "error" if r.has("error") else str(r.get("path", "")))',
      'r = guard.validate_save_path(outside)',
      '_mcp_output("outside", "error" if r.has("error") else str(r.get("path", "")))',
      'r = guard.validate_save_path(root + "a/../scenes/new.tscn")',
      '_mcp_output("dotdot", "error" if r.has("error") else str(r.get("path", "")))',
      'r = guard.validate_save_path(root.substr(0, root.length() - 1) + "\\\\..\\\\outside.tscn")',
      '_mcp_output("backslash_dotdot", "error" if r.has("error") else str(r.get("path", "")))',
      'r = guard.validate_save_path("res://..\\\\evil.tscn")',
      '_mcp_output("res_backslash_dotdot", "error" if r.has("error") else str(r.get("path", "")))',
      '_mcp_done()',
    ].join('\n'),
  });

  it.runIf(process.platform === 'win32')('Windows:大小写不同的项目内绝对路径放行并归一成 res://', async () => {
    const result = await run();
    expect(result.run_success, 'raw:' + result.raw_output).toBe(true);
    expect(out(result, 'upper'), '全大写').toBe('res://scenes/new.tscn');
    expect(out(result, 'lower'), '全小写').toBe('res://scenes/new.tscn');
    expect(out(result, 'drive_lower'), '仅盘符小写').toBe('res://scenes/new.tscn');
  }, 60_000);

  // 本条在 Linux CI 上执行:大小写不同的路径在区分大小写的文件系统上是另一个路径,守卫不得放宽
  it.runIf(process.platform !== 'win32')('非 Windows:大小写不同的路径仍然拒(守卫只在 Windows 回落)', async () => {
    const result = await run();
    expect(result.run_success, 'raw:' + result.raw_output).toBe(true);
    expect(out(result, 'upper'), '全大写的项目根不是本项目').toBe('error');
  }, 60_000);

  it('项目外路径与含 .. 的路径 → 拒(各平台一致)', async () => {
    const result = await run();
    expect(result.run_success, 'raw:' + result.raw_output).toBe(true);
    expect(out(result, 'outside')).toBe('error');
    expect(out(result, 'dotdot')).toBe('error');
    // 反斜杠形式的 ..(项目内绝对路径):回落分支先把反斜杠归一,这里锁住归一后的复查
    expect(out(result, 'backslash_dotdot'), '反斜杠形式的 ..').toBe('error');
    // res:// 开头 + 反斜杠 ..:以 res:// 开头,不经过回落分支,靠 has_path_traversal 自己识别
    // (2026-12-19 推送后审查修复:此前在函数开头就以 res:// 放行,修复前本项为红)
    expect(out(result, 'res_backslash_dotdot'), 'res:// 开头的反斜杠 ..').toBe('error');
  }, 60_000);
});

// ─── Fix round 1(2026-09-17 H-1 第三副本): editor command_helpers Array 分量守卫 ──
// editor 源副本 coerce_value_for_property 的 float(val[0])/int(val[0]) 裸转收口——
// 毒分量 = "Nonexistent constructor" SCRIPT ERROR(editor 常驻进程不挂死,但中断后落
// return val → node.set(Array) 静默 no-op 假成功)。守卫后:毒/缺分量返 null,调用方
// coerce_property_value 走 {ok:false, error} 可诊断错误(对齐 headless/bridge 两副本语义)。
// fixture 依赖:gdscript-check 的 addons 副本须与仓库根一致(既有测试隐式依赖上次
// check:gdscript 拷贝;本 describe 显式同步,保证测的是当前源)。
describe.skipIf(!hasGodot)('CommandHelpers Array 分量守卫(H-1 editor 第三副本收口, fix round 1)', () => {
  beforeAll(() => {
    syncCheckProjectFixture();
  });

  it('毒分量 → 守卫拒绝返 null,无 SCRIPT ERROR;合法数值/数字串放行(修复前 float({}) 裸转中断)', async () => {
    const result = await executeGdscript({
      godotPath: GODOT_PATH,
      projectPath: CHECK_PROJECT,
      timeout: 30,
      code: [
        'var n = Node2D.new()',
        'n.position = Vector2(1, 2)',
        '_mcp_output("poison_dict", str(CommandHelpers.coerce_value_for_property(n, "position", [{}, 2])))',
        '_mcp_output("poison_nested", str(CommandHelpers.coerce_value_for_property(n, "position", [{"x": 1}, 2])))',
        '_mcp_output("bad_str", str(CommandHelpers.coerce_value_for_property(n, "position", ["abc", 2])))',
        '_mcp_output("comp_null", str(CommandHelpers.coerce_value_for_property(n, "position", [null, 2])))',
        '_mcp_output("valid", str(CommandHelpers.coerce_value_for_property(n, "position", [1.5, 2])))',
        '_mcp_output("str_num", str(CommandHelpers.coerce_value_for_property(n, "position", ["3.5", 2])))',
        'n.free()',
        '_mcp_done()',
      ].join('\n'),
    });
    expect(result.run_success, 'raw:' + result.raw_output).toBe(true);
    expect(result.raw_output, '不应有 SCRIPT ERROR(裸转中断,editor 侧假成功根因)').not.toMatch(/SCRIPT ERROR/);
    expect(out(result, 'poison_dict')).toBe('<null>');
    expect(out(result, 'poison_nested')).toBe('<null>');
    expect(out(result, 'bad_str')).toBe('<null>');
    expect(out(result, 'comp_null')).toBe('<null>');
    expect(out(result, 'valid')).toBe('(1.5, 2.0)');
    expect(out(result, 'str_num')).toBe('(3.5, 2.0)');
  });

  it('短数组(分量缺失)→ null 而非透传原 Array(对齐两副本:不再 set no-op 假成功)', async () => {
    const result = await executeGdscript({
      godotPath: GODOT_PATH,
      projectPath: CHECK_PROJECT,
      timeout: 30,
      code: [
        'var n = Node2D.new()',
        'n.position = Vector2(1, 2)',
        '_mcp_output("short_v2", str(CommandHelpers.coerce_value_for_property(n, "position", [1])))',
        'n.modulate = Color(1, 1, 1)',
        '_mcp_output("short_color", str(CommandHelpers.coerce_value_for_property(n, "modulate", [0.5, 0.5])))',
        'n.free()',
        '_mcp_done()',
      ].join('\n'),
    });
    expect(result.run_success).toBe(true);
    expect(out(result, 'short_v2')).toBe('<null>');     // 修复前透传 "[1]"
    expect(out(result, 'short_color')).toBe('<null>');  // 修复前透传 "[0.5, 0.5]"
  });

  it('coerce_property_value 报错链: 毒/缺分量 Array → {ok:false, error 含 cannot coerce}(可诊断非静默)', async () => {
    const result = await executeGdscript({
      godotPath: GODOT_PATH,
      projectPath: CHECK_PROJECT,
      timeout: 30,
      code: [
        'var n = Node2D.new()',
        'var r1 = CommandHelpers.coerce_property_value(n, "position", [{}, 2])',
        '_mcp_output("err_poison", JSON.stringify(r1))',
        'var r2 = CommandHelpers.coerce_property_value(n, "position", [1])',
        '_mcp_output("err_short", JSON.stringify(r2))',
        'var r3 = CommandHelpers.coerce_property_value(n, "position", [3, 4])',
        '_mcp_output("ok_valid", JSON.stringify(r3))',
        'var r4 = CommandHelpers.coerce_property_value(n, "position", null)',
        '_mcp_output("null_passthrough", JSON.stringify(r4))',
        'n.free()',
        '_mcp_done()',
      ].join('\n'),
    });
    expect(result.run_success).toBe(true);
    expect(out(result, 'err_poison')).toContain('"ok":false');
    expect(out(result, 'err_poison')).toContain('cannot coerce');
    expect(out(result, 'err_short')).toContain('"ok":false');
    expect(out(result, 'err_short')).toContain('cannot coerce');
    expect(out(result, 'ok_valid')).toContain('"ok":true');
    expect(out(result, 'ok_valid')).toContain('"value":"(3.0, 4.0)');  // GD JSON.stringify 对 Vector2 序列化为字符串
    // 非 Array null 输入透传不受守卫影响(守卫拒绝仅限 Array 输入)
    expect(out(result, 'null_passthrough')).toContain('"ok":true');
  });
});
