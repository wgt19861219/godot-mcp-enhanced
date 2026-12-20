// 2026-12-20(第四轮审查 L-4):inspect_node 的 signal_connections 此前只带 signal——Godot 4.x 的
// get_incoming_connections() 条目只有 signal / callable / flags 三个键,脚本判的 source / method
// 两个键不存在,from / method 字段恒缺失(4.5.1 与 4.8 实测一致)。修法:来源与方法从 callable 取。
// 真引擎一侧:临时场景里 Button 的 pressed 连到根脚本的两个方法(其中一条是延迟连接),经真实的
// inspect_node.gd 取根节点的 signal_connections。没有 GODOT_PATH 时整组跳过(沿用仓库里真引擎
// 测试的 describe.skipIf 模式)。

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

  it('tscn 里的两条连接(一条延迟):每条带 signal / from / method,from 是发送方节点的路径', async () => {
    const proj = join(tmpdir(), `inspect-conn-${process.pid}-${Date.now()}`);
    made.push(proj);
    mkdirSync(join(proj, 'scenes'), { recursive: true });
    writeFileSync(join(proj, 'project.godot'), 'config_version=5\n', 'utf-8');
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

    const { spawnGodot } = await import('../../src/tools/spawn-helper.js');
    const { createSpawnMarker } = await import('../../src/core/spawn-marker.js');
    const { parseMcpScriptOutput } = await import('../../src/core/config-parser.js');
    const marker = createSpawnMarker();
    const args = ['--headless', '--path', proj, '--script', join(SCRIPTS, 'inspect_node.gd'),
      JSON.stringify({ scene_path: 'res://scenes/main.tscn', max_depth: 2 })];
    const r = await spawnGodot(GODOT_PATH, args, { spawnMarker: marker.token, timeoutMs: 90_000 });
    const parsed = parseMcpScriptOutput(r.stdout, r.exitCode ?? 0, marker.resultMarker, marker.errorMarker) as Record<string, unknown>;
    expect(parsed.error, `退出码 ${r.exitCode} 超时 ${r.timedOut};stderr 尾部:${r.stderr.slice(-300)}`).toBeUndefined();
    // signal 的值沿用既有形态(引擎把 Signal 值转成字符串:发送方类名 + 信号名);2026-12-20 补的是 from / method
    expect(parsed.signal_connections).toEqual([
      { signal: 'Button::[signal]pressed', from: '/root/Main/Btn', method: '_on_pressed' },
      { signal: 'Button::[signal]pressed', from: '/root/Main/Btn', method: '_on_pressed_deferred' },
    ]);
    // 引擎侧不再因为读不存在的键而报错或告警
    expect(r.stdout + r.stderr).not.toMatch(/SCRIPT ERROR|USER ERROR/);
  }, 120_000);
});
