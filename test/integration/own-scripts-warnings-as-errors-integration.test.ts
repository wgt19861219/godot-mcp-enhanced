// 修复批 Task 2(待实测 A):六个随包分发的脚本在「把 GDScript 警告当成错误」的项目里也要能编译。
// MCP 自有脚本是拿到用户项目里跑的,项目的 debug/gdscript/warnings/* 对它们同样生效。
// 2026-12-19 实测:把引擎认识的全部警告设为 2 之后,mcp_bridge.gd / inspect_node.gd / query_scene_tree.gd
// --check-only 退出码 1,inspect_node 与 query_scene_tree 实际返回的是错误载荷(Godot 4.6.3 / 4.7.2 / 4.8 一致)。
// 同日补测:godot_operations.gd / screenshot_capture.gd / safe_values.gd 三个在同样设置下也编译失败(四版一致),一并覆盖。
// 没有 GODOT_PATH 时整组跳过(沿用仓库里真引擎测试的 describe.skipIf 模式)。

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { MARKER_RESULT } from '../../src/core/shared/gdscript-templates.js';

const GODOT_PATH = process.env.GODOT_PATH || '';
const hasGodot = GODOT_PATH !== '' && existsSync(GODOT_PATH);

const SCRIPTS_DIR = resolve(import.meta.dirname, '..', '..', 'src', 'scripts');
const OWN_SCRIPTS = ['mcp_bridge.gd', 'inspect_node.gd', 'query_scene_tree.gd', 'godot_operations.gd', 'screenshot_capture.gd', 'safe_values.gd'];

function godot(args: string[], cwd?: string): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(GODOT_PATH, args, { encoding: 'utf-8', timeout: 90_000, cwd, env: { ...process.env, GODOT_TEST_MODE: '1' } });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/** 引擎认识的 GDScript 警告名(debug/gdscript/warnings/ 下取值为整数的键)。 */
function listWarningNames(proj: string): string[] {
  const lister = join(proj, 'list_warnings.gd');
  writeFileSync(lister, [
    'extends SceneTree', '',
    'func _initialize() -> void:', '\tvar names: Array = []',
    '\tfor p in ProjectSettings.get_property_list():', '\t\tvar n: String = p.name',
    '\t\tvar is_warning: bool = n.begins_with("debug/gdscript/warnings/")',
    '\t\tvar is_int: bool = ProjectSettings.get_setting(n) is int',
    '\t\tif is_warning and is_int:', '\t\t\tnames.append(n.trim_prefix("debug/gdscript/warnings/"))',
    '\tprint("WARNINGS=" + JSON.stringify(names))', '\tquit()', '',
  ].join('\n'), 'utf-8');
  const r = godot(['--headless', '--path', proj, '--script', lister]);
  const m = r.stdout.match(/WARNINGS=(\[.*\])/);
  return m ? (JSON.parse(m[1]) as string[]) : [];
}

const firstLines = (s: string, n = 5): string =>
  s.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, n).join(' | ');

describe.skipIf(!hasGodot)(`自有脚本在「警告当成错误」的项目里能编译(GODOT_PATH=${hasGodot ? 'set' : 'unset'})`, () => {
  let proj = '';
  let projDefault = '';
  let warningCount = 0;

  beforeAll(() => {
    proj = join(tmpdir(), `gd-own-scripts-warnings-${process.pid}-${Date.now()}`);
    mkdirSync(proj, { recursive: true });
    writeFileSync(join(proj, 'project.godot'), 'config_version=5\n\n[application]\nconfig/name="gd-own-scripts-warnings"\n', 'utf-8');
    // 另备一个默认设置的项目:注解里要是写了这一版引擎不认识的标识符,默认设置下也会解析失败
    projDefault = join(tmpdir(), `gd-own-scripts-default-${process.pid}-${Date.now()}`);
    mkdirSync(projDefault, { recursive: true });
    writeFileSync(join(projDefault, 'project.godot'), 'config_version=5\n\n[application]\nconfig/name="gd-own-scripts-default"\n', 'utf-8');
    const names = listWarningNames(proj);
    warningCount = names.length;
    if (names.length === 0) return;
    // 把引擎认识的全部警告设为 2(当成错误)
    writeFileSync(join(proj, 'project.godot'),
      `config_version=5\n\n[application]\nconfig/name="gd-own-scripts-warnings"\n\n[debug]\n${names.map((n) => `gdscript/warnings/${n}=2`).join('\n')}\n`, 'utf-8');
    for (const f of OWN_SCRIPTS) {
      copyFileSync(join(SCRIPTS_DIR, f), join(proj, f));
      copyFileSync(join(SCRIPTS_DIR, f), join(projDefault, f));
    }
    writeFileSync(join(proj, 'main.tscn'), '[gd_scene format=3]\n\n[node name="Main" type="Node2D"]\n\n[node name="Child" type="Sprite2D" parent="."]\n', 'utf-8');
  }, 180_000);

  afterAll(() => {
    rmSync(proj, { recursive: true, force: true });
    rmSync(projDefault, { recursive: true, force: true });
  });

  it('取到了引擎的警告清单', () => {
    expect(warningCount).toBeGreaterThan(20);
  });

  it.each(OWN_SCRIPTS)('%s:默认设置下 --check-only 退出码 0', (file) => {
    const r = godot(['--headless', '--path', projDefault, '--check-only', '--script', join(projDefault, file)]);
    expect(r.status, `${file} 的报错:${firstLines(r.stderr || r.stdout)}`).toBe(0);
  }, 120_000);

  it.each(OWN_SCRIPTS)('%s:全部警告当成错误时 --check-only 退出码 0', (file) => {
    const r = godot(['--headless', '--path', proj, '--check-only', '--script', join(proj, file)]);
    expect(r.status, `${file} 的报错:${firstLines(r.stderr || r.stdout)}`).toBe(0);
  }, 120_000);

  it.each([
    ['inspect_node.gd', { scene_path: 'main.tscn', node_path: 'root', max_depth: 2 }],
    ['query_scene_tree.gd', { scene_path: 'main.tscn', max_depth: 2 }],
  ])('%s:全部警告当成错误时实跑仍返回真实结果', (file, params) => {
    const r = godot(['--headless', '--path', proj, '--script', join(proj, file), JSON.stringify(params)]);
    const markerLine = r.stdout.split('\n').find((l) => l.trim().startsWith(MARKER_RESULT));
    expect(markerLine, `stdout:${firstLines(r.stdout)} stderr:${firstLines(r.stderr)}`).toBeTruthy();
    const parsed = JSON.parse(markerLine!.trim().substring(MARKER_RESULT.length)) as Record<string, unknown>;
    // inspect_node 的结果顶层带 name;query_scene_tree 的结果带 root.name
    const name = parsed.name ?? (parsed.root as Record<string, unknown> | undefined)?.name;
    expect(name).toBe('Main');
  }, 120_000);
});
