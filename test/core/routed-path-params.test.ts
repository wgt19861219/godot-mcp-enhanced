import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, symlinkSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { isolatePathEnv, asUnrestrictedPath } from '../helpers/path-isolation.js';
import { _resetProjectPathCache } from '../../src/core/path-utils.js';
import {
  findPathParamViolation, findEscapingPathString, validateRoutedPathParams,
} from '../../src/core/routed-path-params.js';

let root: string;
let proj: string;
let restore: () => void;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'routed-path-params-'));
  proj = join(root, 'proj');
  mkdirSync(proj);
  mkdirSync(join(root, 'outside'));
  mkdirSync(join(proj, 'inside_target'));
  const type = process.platform === 'win32' ? 'junction' : 'dir';
  symlinkSync(join(root, 'outside'), join(proj, 'link_out'), type);
  symlinkSync(join(proj, 'inside_target'), join(proj, 'link_in'), type);
  restore = isolatePathEnv({ allowed: [proj] });
});
afterEach(() => {
  restore();
  rmSync(root, { recursive: true, force: true });
});

const PATH = [{ key: 'p', mode: 'path' }] as const;
const RES = [{ key: 'props', mode: 'resource-values' }] as const;
const OUT = { key: 'p', reason: 'outside-project' };

describe('findPathParamViolation · path 模式', () => {
  it('经链接指向项目外 → outside-project', () => {
    expect(findPathParamViolation(PATH, { p: 'res://link_out/x.tscn' }, proj)).toEqual(OUT);
  });
  it('项目内的链接 → 放行', () => {
    expect(findPathParamViolation(PATH, { p: 'res://link_in/x.tres' }, proj)).toBeNull();
  });
  it('含 .. 段 → outside-project', () => {
    expect(findPathParamViolation(PATH, { p: 'res://../outside/x.tscn' }, proj)).toEqual(OUT);
  });
  it('项目外的绝对路径 → 拒;项目内的绝对路径 → 放行', () => {
    expect(findPathParamViolation(PATH, { p: join(root, 'outside', 'x.tscn') }, proj)).toEqual(OUT);
    expect(findPathParamViolation(PATH, { p: join(proj, 'scenes', 'new.tscn') }, proj)).toBeNull();
  });
  it('目标还不存在时放行:父目录存在与不存在各一', () => {
    mkdirSync(join(proj, 'scenes'));
    expect(findPathParamViolation(PATH, { p: 'res://scenes/new.tscn' }, proj)).toBeNull();
    expect(findPathParamViolation(PATH, { p: 'res://not_yet/deep/new.tscn' }, proj)).toBeNull();
  });
  it('数组里的每个路径都查', () => {
    expect(findPathParamViolation(PATH, { p: ['res://a.gd', 'res://link_out/b.gd'] }, proj)).toEqual(OUT);
  });
  it('user:// → unsupported-scheme', () => {
    expect(findPathParamViolation(PATH, { p: 'user://fonts/x.ttf' }, proj))
      .toEqual({ key: 'p', reason: 'unsupported-scheme' });
  });
});

describe('findPathParamViolation · resource-values 模式', () => {
  it('数组套对象里的 res:// 值被查到,并报出位置', () => {
    expect(findPathParamViolation(RES, { props: [{ a: 'res://x.gd' }, { b: 'res://link_out/y.gd' }] }, proj))
      .toEqual({ key: 'props[1].b', reason: 'outside-project' });
  });
  it('不以协议开头的字符串一律不看', () => {
    expect(findPathParamViolation(RES, { props: { text: 'C:/Windows/win.ini', size: 12, name: 'hello' } }, proj)).toBeNull();
  });
  it('值本身是 res:// 字符串时也查', () => {
    expect(findPathParamViolation(RES, { props: 'res://link_out/z.tres' }, proj))
      .toEqual({ key: 'props', reason: 'outside-project' });
  });
});

describe('findEscapingPathString(保守扫描)', () => {
  const SKIP = new Set(['action', 'project_path']);
  it('跳过指定的键;普通文本放行', () => {
    expect(findEscapingPathString({ action: 'bake', project_path: proj, text: 'see res:// in the middle' }, proj, SKIP)).toBeNull();
  });
  it('任意深度的经链接路径或项目外绝对路径 → 拒', () => {
    expect(findEscapingPathString({ args: { nested: ['res://link_out/x.tres'] } }, proj, SKIP))
      .toEqual({ key: 'args.nested[0]', reason: 'outside-project' });
    expect(findEscapingPathString({ target: join(root, 'outside', 'x') }, proj, SKIP))
      .toEqual({ key: 'target', reason: 'outside-project' });
  });
  it('其他协议前缀 → unsupported-scheme', () => {
    expect(findEscapingPathString({ font: 'user://f.ttf' }, proj, SKIP))
      .toEqual({ key: 'font', reason: 'unsupported-scheme' });
  });
});

describe('validateRoutedPathParams', () => {
  const textOf = (r: NonNullable<ReturnType<typeof validateRoutedPathParams>>) => (r.content[0] as { text: string }).text;
  it('scene.open_scene 经链接 → PATH_NOT_ALLOWED,响应里不回显原路径', () => {
    const r = validateRoutedPathParams('scene', { action: 'open_scene', project_path: proj, scene_path: 'res://link_out/probe.tscn' });
    expect(r?.isError).toBe(true);
    expect(JSON.parse(textOf(r!)).error_code).toBe('PATH_NOT_ALLOWED');
    expect(JSON.parse(textOf(r!)).error_category).toBe('path');
    expect(textOf(r!)).not.toContain('link_out');
    expect(textOf(r!)).toContain('scene_path');
  });
  it('scene.edit_node 属性值经链接 → 拒;项目内 → null', () => {
    expect(validateRoutedPathParams('scene', { action: 'edit_node', project_path: proj, properties: { material: 'res://link_out/a.tres' } })?.isError).toBe(true);
    expect(validateRoutedPathParams('scene', { action: 'edit_node', project_path: proj, properties: { material: 'res://link_in/a.tres' } })).toBeNull();
  });
  it('theme_set_property 的 user:// 值 → 拒', () => {
    expect(validateRoutedPathParams('ui', { action: 'theme_set_property', project_path: proj, item_type: 'default_font', value: 'user://f.ttf' })?.isError).toBe(true);
  });
  it('未声明路径参数的路由(scene.remove_node)→ null', () => {
    expect(validateRoutedPathParams('scene', { action: 'remove_node', project_path: proj, node_path: 'Probe' })).toBeNull();
  });
  it('没有 project_path 而参数里确有路径 → 拒;没有路径候选 → null', () => {
    expect(validateRoutedPathParams('scene', { action: 'open_scene', scene_path: 'res://a.tscn' })?.isError).toBe(true);
    expect(validateRoutedPathParams('scene', { action: 'remove_node', node_path: 'Probe' })).toBeNull();
  });
  // 2026-12-01 整体审查修复 1:没有 project_path 时回落默认项目(resolveProjectPath,
  // 与入口第 0.5 步同源)——按默认项目判,指外拒、指内放行
  it('没有 project_path 但默认项目可解析(GODOT_PROJECT_PATH)→ 按默认项目判', () => {
    // resolveProjectPath 要求 env 路径下有 project.godot 才认
    writeFileSync(join(proj, 'project.godot'), 'config_version=5\n', 'utf8');
    vi.stubEnv('GODOT_PROJECT_PATH', proj);
    _resetProjectPathCache();
    try {
      expect(validateRoutedPathParams('scene', { action: 'open_scene', scene_path: 'res://link_out/probe.tscn' })?.isError).toBe(true);
      expect(validateRoutedPathParams('scene', { action: 'open_scene', scene_path: 'res://link_in/probe.tres' })).toBeNull();
    } finally {
      vi.unstubAllEnvs();
      _resetProjectPathCache();
    }
  });
  it('显式 project_path 不在白名单 → 不回落默认项目,仍然拒', () => {
    // project.godot 就位:若实现错误地对不可信显式值回落默认项目,默认项目可解析且
    // res://a.tscn 在 proj 内 → 会放行,这条即红(变异检验有区分力)
    writeFileSync(join(proj, 'project.godot'), 'config_version=5\n', 'utf8');
    vi.stubEnv('GODOT_PROJECT_PATH', proj);
    _resetProjectPathCache();
    try {
      // 若错误地回落到默认项目(proj),res://a.tscn 会放行;正确行为是显式值不可信即拒
      expect(validateRoutedPathParams('scene', { action: 'open_scene', project_path: join(root, 'outside'), scene_path: 'res://a.tscn' })?.isError).toBe(true);
    } finally {
      vi.unstubAllEnvs();
      _resetProjectPathCache();
    }
  });
  it('GODOT_MCP_UNRESTRICTED=true → 放行', () => {
    const restoreUnrestricted = asUnrestrictedPath();
    try {
      expect(validateRoutedPathParams('scene', { action: 'open_scene', scene_path: 'res://link_out/probe.tscn' })).toBeNull();
    } finally {
      restoreUnrestricted();
    }
  });
});
