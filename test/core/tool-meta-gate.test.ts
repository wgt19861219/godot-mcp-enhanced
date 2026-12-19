import { describe, it, expect, vi } from 'vitest';
import { PROTOCOL_VERSION_META_KEY } from '@modelcontextprotocol/server';
import { registerAllModules } from '../../src/module-loader.js';
import { getAllToolDefinitions, SESSION_START_TOOLS } from '../../src/core/tool-registry.js';
import { ANTHROPIC_META_MIN_PROTOCOL, gateAnthropicToolMeta, resolveRequestProtocolVersion } from '../../src/core/tool-meta-gate.js';

// 2026-12-19(五仓库借鉴点定向深挖 第 1 条 = 12-17 综述 6.3 的 C):godot_get_context 带
// anthropic/alwaysLoad,且只在协商到的协议版本不低于 2025-06-18 时发。
registerAllModules();

const sample = () => [
  { name: 'godot_get_context', _meta: { 'anthropic/alwaysLoad': true } },
  { name: 'x', _meta: { 'other:key': 1, 'anthropic/alwaysLoad': false } },
  { name: 'y' },
];

describe('gateAnthropicToolMeta(2026-12-19)', () => {
  it('协商到 2025-06-18 及以后:原样返回(同一个数组引用)', () => {
    const input = sample();
    expect(ANTHROPIC_META_MIN_PROTOCOL).toBe('2025-06-18');
    expect(gateAnthropicToolMeta(input, '2025-06-18')).toBe(input);
    expect(gateAnthropicToolMeta(input, '2025-11-25')).toBe(input);
    expect(gateAnthropicToolMeta(input, '2026-07-28')).toBe(input);
  });

  it('版本更旧或未知:剥掉 anthropic/ 键,其余 meta 保留,剥空则连 _meta 一起删', () => {
    // 独立审查 Minor-5(2026-12-19):请求信封里的版本值由客户端自报,不是 YYYY-MM-DD 形状的
    // ('latest'、补零不对的、空串)同样按未知处理,不能靠字符串比较蒙混过去。
    for (const version of ['2025-03-26', undefined, 'latest', '2025-6-18', '']) {
      const out = gateAnthropicToolMeta(sample(), version);
      expect(out[0]).toEqual({ name: 'godot_get_context' });
      expect('_meta' in out[0]!).toBe(false);
      expect(out[1]).toEqual({ name: 'x', _meta: { 'other:key': 1 } });
      expect(out[2]).toEqual({ name: 'y' });
    }
  });
});

describe('resolveRequestProtocolVersion(2026-12-19)', () => {
  const negotiated = (v?: string) => ({ getNegotiatedProtocolVersion: vi.fn(() => v) });

  it('信封带版本:用信封', () => {
    const ctx = { mcpReq: { envelope: { [PROTOCOL_VERSION_META_KEY]: '2026-07-28' } } };
    expect(resolveRequestProtocolVersion(negotiated('2025-03-26'), ctx)).toBe('2026-07-28');
  });

  it('信封没有版本:回落到 initialize 协商值', () => {
    expect(resolveRequestProtocolVersion(negotiated('2025-11-25'), { mcpReq: { envelope: {} } })).toBe('2025-11-25');
    expect(resolveRequestProtocolVersion(negotiated('2025-11-25'), undefined)).toBe('2025-11-25');
  });

  it('两者都没有:undefined(调用方按最旧处理)', () => {
    expect(resolveRequestProtocolVersion(negotiated(), undefined)).toBeUndefined();
  });

  it('server 替身上没有这个方法:同样按协商不到处理,不抛错', () => {
    expect(resolveRequestProtocolVersion({} as unknown as { getNegotiatedProtocolVersion(): string | undefined }, undefined)).toBeUndefined();
    expect(gateAnthropicToolMeta(sample(), undefined)[0]).toEqual({ name: 'godot_get_context' });
  });
});

describe('SESSION_START_TOOLS 与工具定义一致', () => {
  it('等于全部工具定义里带 anthropic/alwaysLoad 的集合', () => {
    const declared = new Set(
      getAllToolDefinitions()
        .filter(t => t._meta?.['anthropic/alwaysLoad'] === true)
        .map(t => t.name),
    );
    expect([...declared].sort()).toEqual([...SESSION_START_TOOLS].sort());
    expect(declared.has('godot_get_context')).toBe(true);
  });
});
