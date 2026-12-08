import { describe, it, expect } from 'vitest';
import { PROFILES, resolveProfile, expandGroups } from '../../src/core/tool-registry.js';

// G7 (2026-08-13) basic profile(附录 E.4,借鉴 GoPeak compact 默认)。
// basic = 默认 profile(BREAKING from full),复用 lite 9 组,省 ~60% context。
// RCE action 经 action-gate 默认全 gate 兜底(本测试只覆盖 profile 集合,action-gate 独立)。

describe('G7 basic profile(默认省 context)', () => {
  it('PROFILES.basic 存在 + 组清单 = lite 9 组', () => {
    expect(PROFILES.basic).toBeDefined();
    expect(PROFILES.basic).toEqual([
      'core', 'bridge', 'animation', 'audio', 'signal', 'visual', 'code', 'test', 'profiler',
    ]);
  });

  it('basic = lite(语义名,组清单一致)', () => {
    expect(PROFILES.basic).toEqual(PROFILES.lite);
  });

  it('resolveProfile("basic") 展开为 9 组的工具并集', () => {
    const basic = resolveProfile('basic');
    const lite = resolveProfile('lite');
    expect(basic.size).toBe(lite.size);
    for (const t of basic) expect(lite.has(t)).toBe(true);
  });

  it('basic ⊂ full(basic 工具是 full 子集,省 context)', () => {
    const basic = resolveProfile('basic');
    const full = resolveProfile('full');
    expect(basic.size).toBeLessThan(full.size); // basic 省 context(少于 full)
    for (const t of basic) expect(full.has(t)).toBe(true);
  });

  it('basic 含 core 组(protected,manage_tools/help 等元工具必须可用)', () => {
    const basic = resolveProfile('basic');
    const coreTools = expandGroups(['core']);
    for (const t of coreTools) expect(basic.has(t)).toBe(true);
    // 2026-12-07:显式断言。manage_tools 此前不在任何组里,上面的循环对它是空转(标题与实现不符)。
    expect(basic.has('manage_tools')).toBe(true);
    expect(basic.has('help')).toBe(true);
  });

  // 2026-12-07:manage_tools 是运行时启停工具组的唯一入口。不属于任何组时会被 profile 过滤
  // (getFilteredTools 只留"组展开得出的工具")滤出 tools/list——ALWAYS_ALLOWED 只管可调不管可见,
  // 而客户端只允许调用 tools/list 里出现过的工具。修复:归入 core 组(每个预置 profile 都含)。
  it('每个预置 profile 的展开集都含 manage_tools', () => {
    for (const name of Object.keys(PROFILES)) {
      expect(resolveProfile(name).has('manage_tools'), name).toBe(true);
    }
  });

  it('PROFILES 含 basic(7 preset: full/lite/basic/minimal/slim/bridge_dev/3d_dev)', () => {
    expect(Object.keys(PROFILES)).toContain('basic');
    expect(Object.keys(PROFILES).length).toBeGreaterThanOrEqual(7);
  });
});
