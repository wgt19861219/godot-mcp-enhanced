// 修复批 Task 1（待实测 B）：两个独立 spawn 脚本（inspect_node.gd / query_scene_tree.gd）的结果标记
// 此前是写死的固定常量，项目 autoload 打印一行同前缀的假结果就能替换返回值（「后出现的那行胜出」）。
// 这里钉住 TS 侧的令牌与子进程环境变量白名单；行为与真引擎部分见
// test/tools/scene-spawn-marker.test.ts 与 test/spawn-marker.godot-integration.test.ts。

import { describe, it, expect, afterEach } from 'vitest';
import { createSpawnMarker, markersFromToken, SPAWN_MARKER_ENV } from '../../src/core/spawn-marker.js';
import { buildSafeEnv } from '../../src/core/godot-finder.js';

describe('spawn 脚本的每次调用随机标记', () => {
  it('令牌是 24 位十六进制,两次调用不同', () => {
    const a = createSpawnMarker();
    const b = createSpawnMarker();
    expect(a.token).toMatch(/^[0-9a-f]{24}$/);
    expect(b.token).toMatch(/^[0-9a-f]{24}$/);
    expect(a.token).not.toBe(b.token);
  });

  it('结果与错误标记都带令牌', () => {
    const m = createSpawnMarker();
    expect(m.resultMarker).toBe(`___MCP_RESULT_${m.token}___`);
    expect(m.errorMarker).toBe(`___MCP_ERROR_${m.token}___`);
  });

  it('随机标记不以固定标记开头:按固定标记解析时不会被误认', () => {
    // 固定标记 ___MCP_RESULT___ 是随机标记的近似前缀,只差末尾那一段——两个方向都要对不上。
    const m = createSpawnMarker();
    expect(m.resultMarker.startsWith('___MCP_RESULT___')).toBe(false);
    expect(m.errorMarker.startsWith('___MCP_ERROR___')).toBe(false);
    expect('___MCP_RESULT___{}'.startsWith(m.resultMarker)).toBe(false);
    expect('___MCP_ERROR___{}'.startsWith(m.errorMarker)).toBe(false);
  });

  it('从令牌还原标记:只接受 24 位小写十六进制,其余返回 null', () => {
    const ok = markersFromToken('0123456789abcdef01234567');
    expect(ok).not.toBeNull();
    expect(ok!.resultMarker).toBe('___MCP_RESULT_0123456789abcdef01234567___');
    expect(ok!.errorMarker).toBe('___MCP_ERROR_0123456789abcdef01234567___');
    for (const bad of ['', 'ABCDEF0123456789abcdef012345', '0123456789abcdef0123456', '0123456789abcdef012345678', 'abc"___', 'abc def']) {
      expect(markersFromToken(bad), `输入:${JSON.stringify(bad)}`).toBeNull();
    }
  });
});

describe('buildSafeEnv 的 spawnMarker 选项', () => {
  const savedUnrestricted = process.env.GODOT_MCP_UNRESTRICTED;
  const savedAllowed = process.env.ALLOWED_PROJECT_PATHS;

  afterEach(() => {
    if (savedUnrestricted === undefined) delete process.env.GODOT_MCP_UNRESTRICTED;
    else process.env.GODOT_MCP_UNRESTRICTED = savedUnrestricted;
    if (savedAllowed === undefined) delete process.env.ALLOWED_PROJECT_PATHS;
    else process.env.ALLOWED_PROJECT_PATHS = savedAllowed;
  });

  it('传了令牌:子进程环境只多出 GODOT_MCP_SPAWN_MARKER 这一个键', () => {
    const without = Object.keys(buildSafeEnv({ defaultTestMode: true })).sort();
    const withMarker = buildSafeEnv({ defaultTestMode: true, spawnMarker: 'a'.repeat(24) });
    const added = Object.keys(withMarker).filter((k) => !without.includes(k));
    expect(added).toEqual([SPAWN_MARKER_ENV]);
    expect(withMarker.GODOT_MCP_SPAWN_MARKER).toBe('a'.repeat(24));
    expect(SPAWN_MARKER_ENV).toBe('GODOT_MCP_SPAWN_MARKER');
  });

  it('不传令牌:没有这个键', () => {
    expect(buildSafeEnv({ defaultTestMode: true }).GODOT_MCP_SPAWN_MARKER).toBeUndefined();
    expect(buildSafeEnv().GODOT_MCP_SPAWN_MARKER).toBeUndefined();
  });

  it('服务端安全开关照旧不下传给子进程', () => {
    process.env.GODOT_MCP_UNRESTRICTED = 'true';
    process.env.ALLOWED_PROJECT_PATHS = 'C:/';
    process.env.GODOT_MCP_ALLOW_UNSAFE = 'true';
    const env = buildSafeEnv({ defaultTestMode: true, spawnMarker: 'b'.repeat(24) });
    expect(env.GODOT_MCP_UNRESTRICTED).toBeUndefined();
    expect(env.ALLOWED_PROJECT_PATHS).toBeUndefined();
    expect(env.GODOT_MCP_ALLOW_UNSAFE).toBeUndefined();
  });
});
