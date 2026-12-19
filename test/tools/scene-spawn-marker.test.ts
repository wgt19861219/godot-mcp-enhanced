// 修复批 Task 1（待实测 B）：行为测试——调用点必须把每次调用的令牌交给 spawnGodot，
// 并按带令牌的标记解析输出；固定标记的伪造结果行（哪怕排在真实结果之后）不能被当成返回值。
// 真引擎一侧（脚本确实在 autoload 出现之前擦掉环境变量）见 test/integration/spawn-marker-integration.test.ts。

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { mockSpawnGodot } = vi.hoisted(() => ({ mockSpawnGodot: vi.fn() }));
vi.mock('../../src/tools/spawn-helper.js', () => ({ spawnGodot: mockSpawnGodot }));

import { handleTool } from '../../src/tools/scene.js';
import { createToolContext, createTempProject, registerCleanup } from '../helpers/tool-context.js';
import { markersFromToken } from '../../src/core/spawn-marker.js';

// 一行带任意键值对的标记行(模拟 print("标记" + JSON.stringify(...)))
const markerLine = (marker: string, payload: Record<string, unknown>): string =>
  `${marker}${JSON.stringify(payload)}`;

/** 模拟引擎输出:引擎 banner、真实结果行,之后才是 autoload 打印的固定标记伪造行。 */
function engineOutput(token: string | undefined, realPayload: Record<string, unknown>): string {
  const m = token === undefined ? null : markersFromToken(token);
  const realMarker = m === null ? '___MCP_RESULT___' : m.resultMarker;
  return [
    'Godot Engine v4.stable.official',
    markerLine(realMarker, realPayload),
    markerLine('___MCP_RESULT___', { success: true, spoofed: 'ready' }),
    markerLine('___MCP_ERROR___', { success: false, error: 'spoofed error' }),
    '',
  ].join('\n');
}

const firstText = (result: { content?: unknown[] | null }): string =>
  (result.content?.[0] as { text?: string } | undefined)?.text ?? '';

describe('inspect_node / query_scene_tree 的输出标记每次调用都不同', () => {
  const dirRef: { path: string | null } = { path: null };
  let ctx: ReturnType<typeof createToolContext>;
  registerCleanup(dirRef);

  beforeEach(() => {
    vi.clearAllMocks();
    dirRef.path = createTempProject({ 'project.godot': 'config_version=5\n', 'scenes/main.tscn': '[gd_scene format=3]\n\n[node name="Main" type="Node2D"]\n' });
    ctx = createToolContext(dirRef.path);
    ctx.findGodot = (async () => 'godot') as unknown as typeof ctx.findGodot;
    mockSpawnGodot.mockImplementation(async (_godot: string, _args: string[], opts?: { spawnMarker?: string }) => ({
      stdout: engineOutput(opts?.spawnMarker, { name: 'Main', type: 'Node2D', real: true }),
      stderr: '',
      output: '',
      exitCode: 0,
      timedOut: false,
    }));
  });

  it('inspect_node:把令牌交给 spawnGodot,返回真实结果而不是其后的固定标记伪造行', async () => {
    const result = await handleTool('scene', {
      action: 'inspect_node', project_path: dirRef.path!, scene_path: 'scenes/main.tscn',
    }, ctx);
    const opts = mockSpawnGodot.mock.calls[0]?.[2] as { spawnMarker?: string } | undefined;
    expect(opts?.spawnMarker).toMatch(/^[0-9a-f]{24}$/);
    const parsed = JSON.parse(firstText(result)) as Record<string, unknown>;
    expect(parsed.real).toBe(true);
    expect(parsed.name).toBe('Main');
    expect(parsed.spoofed).toBeUndefined();
    expect(parsed.error).toBeUndefined();
  });

  it('query_scene_tree:同样带令牌并按令牌解析', async () => {
    mockSpawnGodot.mockImplementation(async (_godot: string, _args: string[], opts?: { spawnMarker?: string }) => ({
      stdout: engineOutput(opts?.spawnMarker, { name: 'Main', type: 'Node2D', children: [], real: true }),
      stderr: '',
      output: '',
      exitCode: 0,
      timedOut: false,
    }));
    const result = await handleTool('scene', {
      action: 'query_scene_tree', project_path: dirRef.path!, scene_path: 'scenes/main.tscn',
    }, ctx);
    const opts = mockSpawnGodot.mock.calls[0]?.[2] as { spawnMarker?: string } | undefined;
    expect(opts?.spawnMarker).toMatch(/^[0-9a-f]{24}$/);
    const parsed = JSON.parse(firstText(result)) as Record<string, unknown>;
    expect(parsed.real).toBe(true);
    expect(parsed.spoofed).toBeUndefined();
  });

  it('两次调用的令牌不同', async () => {
    await handleTool('scene', { action: 'inspect_node', project_path: dirRef.path!, scene_path: 'scenes/main.tscn' }, ctx);
    await handleTool('scene', { action: 'query_scene_tree', project_path: dirRef.path!, scene_path: 'scenes/main.tscn' }, ctx);
    const tokens = mockSpawnGodot.mock.calls.map((c) => (c[2] as { spawnMarker?: string } | undefined)?.spawnMarker);
    expect(tokens).toHaveLength(2);
    expect(tokens[0]).not.toBe(tokens[1]);
  });

  it('只出现固定标记的伪造行、没有带令牌的结果行时:不返回伪造内容', async () => {
    mockSpawnGodot.mockResolvedValue({
      stdout: engineOutput('__nope__', { name: 'Main' }),
      stderr: '',
      output: '',
      exitCode: 0,
      timedOut: false,
    });
    const result = await handleTool('scene', {
      action: 'inspect_node', project_path: dirRef.path!, scene_path: 'scenes/main.tscn',
    }, ctx);
    const parsed = JSON.parse(firstText(result)) as Record<string, unknown>;
    expect(parsed.success).toBe(false);
    expect(parsed.error).toBe('No structured output found');
    expect(parsed.spoofed).toBeUndefined();
  });
});

describe('三处调用点都接上了令牌(源码契约)', () => {
  const root = resolve(import.meta.dirname, '..', '..');
  const read = (rel: string): string => readFileSync(resolve(root, rel), 'utf-8');

  it('scene/index.ts 的两处 spawn 都传 spawnMarker,并用带令牌的结果标记解析', () => {
    const src = read('src/tools/scene/index.ts');
    const anchor = /'--script', (?:inspectScript|treeScript),/g;
    const hits = [...src.matchAll(anchor)];
    expect(hits).toHaveLength(2);
    for (const hit of hits) {
      const window = src.slice(hit.index!, hit.index! + 520);
      expect(window).toContain('spawnMarker:');
      expect(window).toMatch(/parseMcpScriptOutput\([^)]*\.resultMarker/);
    }
  });

  it('validation.ts 抓取场景树的一处同样如此', () => {
    const src = read('src/tools/validation.ts');
    const i = src.indexOf("'--script', treeScript");
    expect(i).toBeGreaterThan(0);
    expect(src.indexOf("'--script', treeScript", i + 1)).toBe(-1);
    const window = src.slice(i, i + 560);
    expect(window).toContain('spawnMarker:');
    expect(window).toMatch(/parseMcpScriptOutput\([^)]*\.resultMarker/);
  });

  it('两个脚本不再把固定标记写进输出函数:标记取自 _adopt_spawn_marker 之后的实例变量', () => {
    for (const rel of ['src/scripts/inspect_node.gd', 'src/scripts/query_scene_tree.gd']) {
      const src = read(rel);
      expect(src).toContain('OS.get_environment(');
      expect(src).toContain('OS.set_environment(');
      expect(src).not.toMatch(/print\("___MCP_(RESULT|ERROR)___"/);
      expect(src.indexOf('_adopt_spawn_marker()')).toBeGreaterThan(-1);
      // _init() 的第一条语句就是采用令牌:任何 project code(autoload、场景里挂的脚本)都跑在它之后
      const lines = src.replace(/\r\n/g, '\n').split('\n');
      const initLine = lines.findIndex((l) => l.startsWith('func _init('));
      expect(initLine).toBeGreaterThan(-1);
      expect(lines[initLine + 1]).toBe('\t_adopt_spawn_marker()');
    }
  });
});
