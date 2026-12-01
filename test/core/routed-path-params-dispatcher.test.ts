// test/core/routed-path-params-dispatcher.test.ts
//
// 2026-12-01 整体审查修复 1(阻断):debug 的三个带路径参数 action(set_breakpoint /
// clear_breakpoint / reload_scripts)在真实入口必然被拒 PATH_NOT_ALLOWED。
// 根因:debug 在 NO_PROJECT_PATH_TOOLS(tool-registry),入口第 0.5 步不给它注入
// project_path,schema 也不声明;校验器的 extractProjectRoot 只认 args.project_path,
// 拿不到即命中「有路径候选却没有项目根 → 拒」;显式补 project_path 又被 schema 当未知参数拒。
// 修法:extractProjectRoot 在 args.project_path 缺失时回落到 resolveProjectPath()(默认项目,
// 与入口第 0.5 步同源)。本文件钉住回落后的真实入口行为(真实注册表 + 真实 dispatcher,
// 默认项目解析用真身——GODOT_PROJECT_PATH + resolveProjectPath 的 5 分钟缓存)。
//
// 装配照 test/core/ToolDispatcher.no-project-path.test.ts(注册表与 dispatcher 用真身);
// 环境变量一律经 test/helpers/path-isolation.ts 的 isolatePathEnv(关掉全局 setup 注入的
// GODOT_MCP_UNRESTRICTED=true);GODOT_PROJECT_PATH 用 vi.stubEnv,afterEach 统一
// vi.unstubAllEnvs();resolveProjectPath 有 5 分钟缓存,每条用例前 _resetProjectPathCache()。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, symlinkSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ToolDispatcher } from '../../src/core/ToolDispatcher.js';
import type { ReadOnlyGuard } from '../../src/core/ReadOnlyGuard.js';
import { registerAllModules } from '../../src/module-loader.js';
import { _resetProjectPathCache } from '../../src/core/path-utils.js';
import { NO_PROJECT_PATH_TOOLS } from '../../src/core/tool-registry.js';
import { listEditorRouteEntries } from '../../src/core/editor-method-map.js';
import { isolatePathEnv } from '../helpers/path-isolation.js';
import type { HandlerResult } from '../../src/types.js';

// 注册表与 dispatcher 用真身(默认项目解析不接管——回落语义本身就是要测真身解析链)
registerAllModules();

let root: string;
let proj: string;
let restore: () => void;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'routed-path-dispatcher-'));
  proj = join(root, 'proj');
  mkdirSync(proj);
  // resolveProjectPath 要求目录下有 project.godot 才认(默认项目回落语义的前提)
  writeFileSync(join(proj, 'project.godot'), 'config_version=5\n', 'utf8');
  mkdirSync(join(root, 'outside'));
  mkdirSync(join(proj, 'inside_target'));
  const type = process.platform === 'win32' ? 'junction' : 'dir';
  symlinkSync(join(root, 'outside'), join(proj, 'link_out'), type);
  symlinkSync(join(proj, 'inside_target'), join(proj, 'link_in'), type);
  restore = isolatePathEnv({ allowed: [proj] });
  _resetProjectPathCache();
});

afterEach(() => {
  restore();
  _resetProjectPathCache();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

function makeDispatcher(): ToolDispatcher {
  return new ToolDispatcher({
    readOnly: false,
    mode: 'full',
    connectionMode: 'headless',
    noFallback: false,
    readOnlyGuard: { check: () => ({ blocked: false }) } as unknown as ReadOnlyGuard,
    opsScript: '',
    findGodot: async () => 'godot',
    toolCallDelegate: () => {},
  });
}

/** 全部 text 块按序拼接(HandlerResult 是 CallToolResult | InputRequiredResult 联合,先窄化)。 */
function resultText(r: HandlerResult): string {
  if (!('content' in r) || !Array.isArray(r.content)) return '';
  return r.content.map((c) => ('text' in c && typeof c.text === 'string' ? c.text : '')).join('\n');
}

function errorCode(r: HandlerResult): string {
  try {
    const parsed = JSON.parse(resultText(r)) as { error_code?: string };
    return parsed.error_code ?? '';
  } catch {
    return '';
  }
}

const DEBUG_SET_BREAKPOINT = { action: 'set_breakpoint', path: 'res://link_in/a.gd', line: 10 } as const;
const DEBUG_SET_BREAKPOINT_OUT = { action: 'set_breakpoint', path: 'res://link_out/a.gd', line: 10 } as const;

describe('路由路径校验的默认项目回落(2026-12-01 整体审查修复 1)', () => {
  it('debug.set_breakpoint 不带 project_path:GODOT_PROJECT_PATH 可解析 → 不再被 PATH_NOT_ALLOWED 拒', async () => {
    vi.stubEnv('GODOT_PROJECT_PATH', proj);
    _resetProjectPathCache();
    const r = await makeDispatcher().handleCall({
      params: { name: 'debug', arguments: { ...DEBUG_SET_BREAKPOINT } },
    });
    // 校验放行后调用会走到别处(headless 下 handler 回 EDITOR_ONLY,或落确认流)——
    // 照实断言不是 PATH_NOT_ALLOWED 即可,不钉后续形态
    expect(errorCode(r)).not.toBe('PATH_NOT_ALLOWED');
    expect(resultText(r)).not.toContain('Set GODOT_PROJECT_PATH');
  });

  it('debug.set_breakpoint 路径经链接指向项目外 → PATH_NOT_ALLOWED(按默认项目判)', async () => {
    vi.stubEnv('GODOT_PROJECT_PATH', proj);
    _resetProjectPathCache();
    const r = await makeDispatcher().handleCall({
      params: { name: 'debug', arguments: { ...DEBUG_SET_BREAKPOINT_OUT } },
    });
    expect(errorCode(r)).toBe('PATH_NOT_ALLOWED');
  });

  it('默认项目解析不出(不设 GODOT_PROJECT_PATH 且 cwd 向上无 project.godot)→ PATH_NOT_ALLOWED', async () => {
    // cwd 切到临时 root(root 下无 project.godot;向上 30 层到 tmpdir 祖先,均无 Godot 项目)
    restore();
    restore = isolatePathEnv({ allowed: [proj], cwd: root });
    const r = await makeDispatcher().handleCall({
      params: { name: 'debug', arguments: { ...DEBUG_SET_BREAKPOINT } },
    });
    expect(errorCode(r)).toBe('PATH_NOT_ALLOWED');
  });

  it('显式 project_path 场景仍按显式值判:scene.edit_node 属性值指外 → 拒', async () => {
    vi.stubEnv('GODOT_PROJECT_PATH', proj);
    _resetProjectPathCache();
    const r = await makeDispatcher().handleCall({
      params: { name: 'scene', arguments: { action: 'edit_node', project_path: proj, node_path: 'Sprite', properties: { material: 'res://link_out/a.tres' } } },
    });
    expect(errorCode(r)).toBe('PATH_NOT_ALLOWED');
  });

  it('显式 project_path 不在白名单:即使默认项目可解析也拒', async () => {
    vi.stubEnv('GODOT_PROJECT_PATH', proj);
    _resetProjectPathCache();
    const r = await makeDispatcher().handleCall({
      params: { name: 'scene', arguments: { action: 'open_scene', project_path: join(root, 'outside'), scene_path: 'res://a.tscn' } },
    });
    expect(errorCode(r)).toBe('PATH_NOT_ALLOWED');
  });

  it('不变量:NO_PROJECT_PATH_TOOLS 里带 pathParams 声明的工具集合恰为 { debug }', () => {
    // 将来有人往这类不收 project_path 的工具上加路径声明,这条会红——提醒补回落语义的用例
    const withDecls = new Set(
      listEditorRouteEntries()
        .filter((e) => (e.entry.pathParams?.length ?? 0) > 0)
        .map((e) => e.tool)
        .filter((t) => NO_PROJECT_PATH_TOOLS.has(t)),
    );
    expect([...withDecls].sort()).toEqual(['debug']);
  });
});
