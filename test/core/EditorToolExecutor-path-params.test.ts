import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { EditorToolExecutor } from '../../src/core/EditorToolExecutor.js';
import { clearRegistry, registerTools } from '../../src/core/tool-registry.js';
import { isolatePathEnv, asUnrestrictedPath } from '../helpers/path-isolation.js';
import type { ToolResult } from '../../src/types.js';

function makeMockConn() {
  return {
    request: vi.fn().mockResolvedValue({ status: 'ok' }),
    startOperation: vi.fn(), endOperation: vi.fn(), onNotification: vi.fn(), offNotification: vi.fn(),
    addOnDisconnectHandler: vi.fn(), addOnReconnectHandler: vi.fn(),
    removeOnDisconnectHandler: vi.fn(), removeOnReconnectHandler: vi.fn(),
  };
}

let root: string;
let proj: string;
let restore: () => void;
let conn: ReturnType<typeof makeMockConn>;
let executor: EditorToolExecutor;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'executor-path-params-'));
  proj = join(root, 'proj');
  mkdirSync(proj);
  mkdirSync(join(root, 'outside'));
  mkdirSync(join(proj, 'inside_target'));
  const type = process.platform === 'win32' ? 'junction' : 'dir';
  symlinkSync(join(root, 'outside'), join(proj, 'link_out'), type);
  symlinkSync(join(proj, 'inside_target'), join(proj, 'link_in'), type);
  restore = isolatePathEnv({ allowed: [proj] });
  clearRegistry();
  registerTools([{ name: 'scene', readonly: false, long_running: false }, { name: 'asset', readonly: false, long_running: false }]);
  conn = makeMockConn();
  executor = new EditorToolExecutor(conn as unknown as ConstructorParameters<typeof EditorToolExecutor>[0], undefined, () => false);
});
afterEach(() => {
  executor.destroy();
  clearRegistry();
  restore();
  rmSync(root, { recursive: true, force: true });
});

const textOf = (r: ToolResult) => {
  const first = r.content[0];
  return first && 'text' in first ? (first.text ?? '') : '';
};

describe('EditorToolExecutor 路径参数守卫', () => {
  it('open_scene 经链接指向项目外 → PATH_NOT_ALLOWED,不发给插件', async () => {
    const r = await executor.execute('scene', { action: 'open_scene', project_path: proj, scene_path: 'res://link_out/probe.tscn' });
    expect(r.isError).toBe(true);
    expect(JSON.parse(textOf(r)).error_code).toBe('PATH_NOT_ALLOWED');
    expect(conn.request).not.toHaveBeenCalled();
  });
  it('项目内的链接 → 照常转发', async () => {
    await executor.execute('scene', { action: 'open_scene', project_path: proj, scene_path: 'res://link_in/probe.tres' });
    expect(conn.request).toHaveBeenCalledTimes(1);
    expect(conn.request.mock.calls[0][0]).toBe('open_scene');
  });
  it('edit_node 属性值经链接 → 拒', async () => {
    const r = await executor.execute('scene', { action: 'edit_node', project_path: proj, node_path: 'Sprite', properties: { material: 'res://link_out/a.tres' } });
    expect(JSON.parse(textOf(r)).error_code).toBe('PATH_NOT_ALLOWED');
    expect(conn.request).not.toHaveBeenCalled();
  });
  it('动态工具名带项目外路径 → 拒;纯文本参数 → 按工具名转发', async () => {
    const bad = await executor.execute('godot_custom_bake', { project_path: proj, texture: 'res://link_out/x.png' });
    expect(JSON.parse(textOf(bad)).error_code).toBe('PATH_NOT_ALLOWED');
    await executor.execute('godot_custom_bake', { project_path: proj, label: 'hello' });
    expect(conn.request).toHaveBeenCalledTimes(1);
    expect(conn.request.mock.calls[0][0]).toBe('godot_custom_bake');
  });
  // 2026-12-01 整体审查修复 3:本仓库真正的动态工具是编辑器 live schema 返回的扁平方法名
  // (registerDynamicTools 注册,如 add_node、ui_set_theme;godot_ 前缀的名字在入口工具分组层
  // 就被拒,到不了转发前)——补一条真实形态的用例
  it('动态扁平方法名 add_node 属性值经链接指外 → 拒,不发给插件', async () => {
    const bad = await executor.execute('add_node', { project_path: proj, properties: { material: 'res://link_out/a.tres' } });
    expect(JSON.parse(textOf(bad)).error_code).toBe('PATH_NOT_ALLOWED');
    expect(conn.request).not.toHaveBeenCalled();
  });
  it('动态扁平方法名 add_node 纯文本属性 → 按工具名 add_node 转发', async () => {
    await executor.execute('add_node', { project_path: proj, properties: { text: 'hello' } });
    expect(conn.request).toHaveBeenCalledTimes(1);
    expect(conn.request.mock.calls[0][0]).toBe('add_node');
  });
  it('已注册但不走路由表的静态工具不做保守扫描,照常按工具名转发', async () => {
    registerTools([{ name: 'script', readonly: false, long_running: false }]);
    await executor.execute('script', { action: 'read_script', project_path: proj, file_path: join(root, 'outside', 'x.gd') });
    expect(conn.request).toHaveBeenCalledTimes(1);
    expect(conn.request.mock.calls[0][0]).toBe('script');
  });
  it('GODOT_MCP_UNRESTRICTED=true → 放行', async () => {
    const restoreUnrestricted = asUnrestrictedPath();
    try {
      await executor.execute('scene', { action: 'open_scene', project_path: proj, scene_path: 'res://link_out/probe.tscn' });
      expect(conn.request).toHaveBeenCalledTimes(1);
    } finally {
      restoreUnrestricted();
    }
  });
  // 2026-12-01 任务 3:save_scene 的 new_path 此前是哑参数(插件读 path),映射前校验按 new_path 拦
  it('save_scene: new_path 经链接 → 拒;项目内 → 转发时带上 path', async () => {
    const bad = await executor.execute('scene', { action: 'save_scene', project_path: proj, new_path: 'res://link_out/a.tscn' });
    expect(JSON.parse(textOf(bad)).error_code).toBe('PATH_NOT_ALLOWED');
    await executor.execute('scene', { action: 'save_scene', project_path: proj, new_path: 'res://scenes/a.tscn' });
    expect(conn.request.mock.calls[0][0]).toBe('save_scene');
    expect(conn.request.mock.calls[0][1]).toMatchObject({ new_path: 'res://scenes/a.tscn', path: 'res://scenes/a.tscn' });
  });
  it('asset.save 另存到项目内尚不存在的路径 → 照常转发', async () => {
    await executor.execute('asset', { action: 'save', project_path: proj, node_path: '.', resource_path: 'res://new_dir/a.tscn' });
    expect(conn.request.mock.calls[0][0]).toBe('asset_save');
  });
});
