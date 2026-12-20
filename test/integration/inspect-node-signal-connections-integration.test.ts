// 2026-12-20(第四轮审查 L-4):inspect_node 的 signal_connections 此前只带 signal——Godot 4.x 的
// get_incoming_connections() 条目只有 signal / callable / flags 三个键,脚本判的 source / method
// 两个键不存在,from / method 字段恒缺失(4.5.1 与 4.8 实测一致)。修法:来源与方法从 callable 取。
// 真引擎一侧:临时场景里 Button 的 pressed 连到根脚本的两个方法(其中一条是延迟连接),经真实的
// inspect_node.gd 取根节点的 signal_connections。没有 GODOT_PATH 时整组跳过(沿用仓库里真引擎
// 测试的 describe.skipIf 模式)。
// 第二条用例(同日晚,独立审查质疑后补):bind 出来的连接会不会列入。第一轮探针里 bind 连接与同方法的
// 普通连接并存,被引擎按「同一 callable 重复连接」拒掉,所以当时没测到;单独探针(4.5.1 / 4.7.2 / 4.8)
// 的结论是会列入、method 是绑定前的方法名。同一条用例顺带钉住「发送方不是节点时不写 from」。
// 场景脚本的 _ready() 在这个通道里不会跑(inspect_node.gd 在 _init() 里实例化场景,根窗口还没进树),
// 所以运行期连接写在 Button 自己脚本的 _init() 里。

import { describe, it, expect, afterAll } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const GODOT_PATH = process.env.GODOT_PATH || '';
const hasGodot = GODOT_PATH !== '' && existsSync(GODOT_PATH);
const SCRIPTS = resolve(import.meta.dirname, '..', '..', 'src', 'scripts');

describe.skipIf(!hasGodot)(`inspect_node 的 signal_connections 带来源与方法(GODOT_PATH=${hasGodot ? 'set' : 'unset'})`, () => {
  const made: string[] = [];
  afterAll(() => {
    for (const p of made) rmSync(p, { recursive: true, force: true });
  });

  function makeProject(tag: string): string {
    const proj = join(tmpdir(), `inspect-conn-${tag}-${process.pid}-${Date.now()}`);
    made.push(proj);
    mkdirSync(join(proj, 'scenes'), { recursive: true });
    writeFileSync(join(proj, 'project.godot'), 'config_version=5\n', 'utf-8');
    return proj;
  }

  /** 用真实的 inspect_node.gd 看一个场景里的节点。解析出错或引擎报脚本错误时直接判失败。 */
  async function inspect(proj: string, params: Record<string, unknown>): Promise<Record<string, unknown>> {
    const { spawnGodot } = await import('../../src/tools/spawn-helper.js');
    const { createSpawnMarker } = await import('../../src/core/spawn-marker.js');
    const { parseMcpScriptOutput } = await import('../../src/core/config-parser.js');
    const marker = createSpawnMarker();
    const args = ['--headless', '--path', proj, '--script', join(SCRIPTS, 'inspect_node.gd'), JSON.stringify(params)];
    const r = await spawnGodot(GODOT_PATH, args, { spawnMarker: marker.token, timeoutMs: 90_000 });
    const parsed = parseMcpScriptOutput(r.stdout, r.exitCode ?? 0, marker.resultMarker, marker.errorMarker) as Record<string, unknown>;
    expect(parsed.error, `退出码 ${r.exitCode} 超时 ${r.timedOut};stderr 尾部:${r.stderr.slice(-300)}`).toBeUndefined();
    // 引擎侧不再因为读不存在的键而报错或告警
    expect(r.stdout + r.stderr).not.toMatch(/SCRIPT ERROR|USER ERROR/);
    return parsed;
  }

  it('tscn 里的两条连接(一条延迟):每条带 signal / from / method,from 是发送方节点的路径', async () => {
    const proj = makeProject('scene');
    writeFileSync(join(proj, 'root.gd'), [
      'extends Control', '',
      'func _on_pressed() -> void:', '\tpass', '',
      'func _on_pressed_deferred() -> void:', '\tpass', '',
    ].join('\n'), 'utf-8');
    writeFileSync(join(proj, 'scenes', 'main.tscn'), [
      '[gd_scene format=3]', '',
      '[ext_resource type="Script" path="res://root.gd" id="1"]', '',
      '[node name="Main" type="Control"]', 'script = ExtResource("1")', '',
      '[node name="Btn" type="Button" parent="."]', '',
      '[connection signal="pressed" from="Btn" to="." method="_on_pressed"]',
      '[connection signal="pressed" from="Btn" to="." method="_on_pressed_deferred" flags=1]', '',
    ].join('\n'), 'utf-8');

    const parsed = await inspect(proj, { scene_path: 'res://scenes/main.tscn', max_depth: 2, include_properties: false });
    // signal 的值沿用既有形态(引擎把 Signal 值转成字符串:发送方类名 + 信号名);2026-12-20 补的是 from / method
    expect(parsed.signal_connections).toEqual([
      { signal: 'Button::[signal]pressed', from: '/root/Main/Btn', method: '_on_pressed' },
      { signal: 'Button::[signal]pressed', from: '/root/Main/Btn', method: '_on_pressed_deferred' },
    ]);
  }, 120_000);

  it('bind 出来的连接会列入,method 是绑定前的方法名;发送方不是节点时条目没有 from', async () => {
    const proj = makeProject('bind');
    writeFileSync(join(proj, 'emitter.gd'), ['extends RefCounted', '', 'signal finished', ''].join('\n'), 'utf-8');
    writeFileSync(join(proj, 'btn.gd'), [
      'extends Button', '',
      'const Emitter = preload("res://emitter.gd")', '',
      'var _emitters: Array[Emitter] = []', '',
      'func _init() -> void:',
      '\tpressed.connect(_on_bound.bind(42))',
      '\tvar emitter: Emitter = Emitter.new()',
      '\temitter.finished.connect(_on_from_object)',
      '\t_emitters.append(emitter)', '',
      'func _on_bound(_extra: int) -> void:', '\tpass', '',
      'func _on_from_object() -> void:', '\tpass', '',
    ].join('\n'), 'utf-8');
    writeFileSync(join(proj, 'scenes', 'main.tscn'), [
      '[gd_scene format=3]', '',
      '[ext_resource type="Script" path="res://btn.gd" id="1"]', '',
      '[node name="Main" type="Control"]', '',
      '[node name="Btn" type="Button" parent="."]', 'script = ExtResource("1")', '',
    ].join('\n'), 'utf-8');

    const parsed = await inspect(proj, { scene_path: 'res://scenes/main.tscn', node_path: 'Btn', max_depth: 1, include_properties: false });
    expect(parsed.path).toBe('/root/Main/Btn');
    // 发送方挂了脚本时,引擎给的 signal 字符串带脚本文件名(原生类名(脚本名)::[signal]信号名)。
    // 第二条:发送方是 RefCounted 脚本实例(不是节点),没有路径可写;类名在 signal 字段里
    expect(parsed.signal_connections).toEqual([
      { signal: 'Button(btn.gd)::[signal]pressed', from: '/root/Main/Btn', method: '_on_bound' },
      { signal: 'RefCounted(emitter.gd)::[signal]finished', method: '_on_from_object' },
    ]);
  }, 120_000);
});
