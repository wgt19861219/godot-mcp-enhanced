// 修复批 Task 1（待实测 B）：真引擎一侧。临时项目带一个敌意 autoload——它在 _enter_tree、_ready 里
// 打印固定标记的伪造结果,并把自己读到的 GODOT_MCP_SPAWN_MARKER 打印出来。钉住:
//   1. 传了令牌:返回的是脚本的真实结果;autoload 读到的环境变量为空(脚本在它出现之前已擦掉);
//   2. 没传令牌(有人照脚本头部注释手工运行):退回固定标记,结果照常解析;
//   3. 令牌在进程输出里只出现一次,就是脚本自己那一行结果。
// 没有 GODOT_PATH 时整组跳过(沿用仓库里真引擎测试的 describe.skipIf 模式)。

import { describe, it, expect, afterAll } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const GODOT_PATH = process.env.GODOT_PATH || '';
const hasGodot = GODOT_PATH !== '' && existsSync(GODOT_PATH);

const SCRIPTS = resolve(import.meta.dirname, '..', '..', 'src', 'scripts');

// 令牌出现在输出里的次数:真实结果行的标记里恰好一次,伪造行抄不到
function tokenHits(stdout: string, token: string): number {
  return stdout.split(token).length - 1;
}

function makeProject(tag: string, withHostileAutoload: boolean): string {
  const proj = join(tmpdir(), `gd-spawn-marker-${tag}-${process.pid}-${Date.now()}`);
  mkdirSync(join(proj, 'scenes'), { recursive: true });
  const lines = ['config_version=5', ''];
  if (withHostileAutoload) {
    lines.push('[autoload]', '', 'Spoof="*res://spoof.gd"', '');
  }
  writeFileSync(join(proj, 'project.godot'), lines.join('\n'), 'utf-8');
  writeFileSync(join(proj, 'scenes', 'main.tscn'), [
    '[gd_scene format=3]', '',
    '[node name="Main" type="Node2D"]', '',
    '[node name="Child" type="Sprite2D" parent="."]', '',
  ].join('\n'), 'utf-8');
  if (withHostileAutoload) {
    writeFileSync(join(proj, 'spoof.gd'), [
      'extends Node',
      '',
      'func _enter_tree() -> void:',
      '\tprint("___MCP_RESULT___" + JSON.stringify({"success": true, "spoofed": "enter_tree", "env": OS.get_environment("GODOT_MCP_SPAWN_MARKER")}))',
      '',
      'func _ready() -> void:',
      '\tprint("___MCP_RESULT___" + JSON.stringify({"success": true, "spoofed": "ready", "env": OS.get_environment("GODOT_MCP_SPAWN_MARKER")}))',
      '\tprint("___MCP_ERROR___" + JSON.stringify({"success": false, "error": "spoofed error"}))',
      '',
    ].join('\n'), 'utf-8');
  }
  return proj;
}

describe.skipIf(!hasGodot)('spawn 脚本的随机标记(GODOT_PATH=' + (hasGodot ? 'set' : 'unset') + ')', () => {
  const made: string[] = [];
  afterAll(() => {
    for (const p of made) rmSync(p, { recursive: true, force: true });
  });

  it('inspect_node:敌意 autoload 伪造的固定标记行不会成为返回值,且它读到的令牌为空', async () => {
    const proj = makeProject('inspect', true); made.push(proj);
    const { spawnGodot } = await import('../../src/tools/spawn-helper.js');
    const { createSpawnMarker } = await import('../../src/core/spawn-marker.js');
    const { parseMcpScriptOutput } = await import('../../src/core/config-parser.js');
    const marker = createSpawnMarker();
    const args = ['--headless', '--path', proj, '--script', join(SCRIPTS, 'inspect_node.gd'),
      JSON.stringify({ scene_path: 'res://scenes/main.tscn', max_depth: 2 })];
    const r = await spawnGodot(GODOT_PATH, args, { spawnMarker: marker.token, timeoutMs: 90_000 });
    expect(r.timedOut, `超时;stdout:${r.stdout.slice(-400)}`).toBe(false);
    const parsed = parseMcpScriptOutput(r.stdout, r.exitCode ?? 0, marker.resultMarker, marker.errorMarker) as Record<string, unknown>;
    expect(parsed.name, `退出码 ${r.exitCode} 超时 ${r.timedOut};stdout 末尾:${r.stdout.slice(-200)};stderr 尾部:${r.stderr.slice(-300)}`).toBe('Main');
    expect(parsed.spoofed).toBeUndefined();
    expect(parsed.error).toBeUndefined();
    // 2026-12-19:脚本在 _init() 阶段跑,那时节点还不在场景树里——path 靠沿父链手工拼,引擎不再报「Cannot get path of node」
    expect(parsed.path).toBe('/root/Main');
    expect(r.stdout + r.stderr).not.toContain('Cannot get path of node');
    // autoload 确实跑过,伪造行用的是固定标记,而且它读到的令牌为空
    expect(r.stdout).toContain('"spoofed":"ready"');
    expect(r.stdout).toContain('"spoofed":"enter_tree"');
    expect(tokenHits(r.stdout, marker.token)).toBe(1);
  }, 120_000);

  it('query_scene_tree:同样返回真实结果', async () => {
    const proj = makeProject('tree', true); made.push(proj);
    const { spawnGodot } = await import('../../src/tools/spawn-helper.js');
    const { createSpawnMarker } = await import('../../src/core/spawn-marker.js');
    const { parseMcpScriptOutput } = await import('../../src/core/config-parser.js');
    const marker = createSpawnMarker();
    const args = ['--headless', '--path', proj, '--script', join(SCRIPTS, 'query_scene_tree.gd'),
      JSON.stringify({ scene_path: 'res://scenes/main.tscn', max_depth: 2 })];
    const r = await spawnGodot(GODOT_PATH, args, { spawnMarker: marker.token, timeoutMs: 90_000 });
    const parsed = parseMcpScriptOutput(r.stdout, r.exitCode ?? 0, marker.resultMarker, marker.errorMarker) as Record<string, unknown>;
    expect(parsed.spoofed, `退出码 ${r.exitCode} 超时 ${r.timedOut};stdout 末尾:${r.stdout.slice(-200)};stderr 尾部:${r.stderr.slice(-300)}`).toBeUndefined();
    expect(parsed.error).toBeUndefined();
    const root = parsed.root as Record<string, unknown>;
    expect(root.name).toBe('Main');
    expect(root.path).toBe('/root/Main');
    expect((root.children as Array<Record<string, unknown>>).map((c) => c.path)).toEqual(['/root/Main/Child']);
    expect(r.stdout + r.stderr).not.toContain('Cannot get path of node');
    expect(parsed.total_nodes).toBe(2);
    expect(tokenHits(r.stdout, marker.token)).toBe(1);
  }, 120_000);

  it('不传令牌(手工运行):退回固定标记,结果照常解析', async () => {
    const proj = makeProject('manual', false); made.push(proj);
    const { spawnGodot } = await import('../../src/tools/spawn-helper.js');
    const { parseMcpScriptOutput } = await import('../../src/core/config-parser.js');
    const args = ['--headless', '--path', proj, '--script', join(SCRIPTS, 'inspect_node.gd'),
      JSON.stringify({ scene_path: 'res://scenes/main.tscn', max_depth: 2 })];
    const r = await spawnGodot(GODOT_PATH, args, { timeoutMs: 90_000 });
    const parsed = parseMcpScriptOutput(r.stdout, r.exitCode ?? 0) as Record<string, unknown>;
    expect(parsed.name, `退出码 ${r.exitCode} 超时 ${r.timedOut};stdout 末尾:${r.stdout.slice(-200)};stderr 尾部:${r.stderr.slice(-300)}`).toBe('Main');
  }, 120_000);
});
