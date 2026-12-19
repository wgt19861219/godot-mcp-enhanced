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

// 2026-12-19(五仓库借鉴点定向深挖 第 15 条):自定义组清单只是组名展开,不会补 core——不带 core 的清单
// 会把 help/godot_get_context/manage_tools/confirm_and_execute 一起滤出 tools/list,于是别的组再也
// 启用不了、带确认令牌的操作也执行不了。修复:自定义清单恒带这 4 个引导工具(自诊断工具不可被
// 裁掉);只补这 4 个而不是整个 core 组,调用者刻意收窄的写工具面不被扩大。
describe('自定义组清单保留引导工具(2026-12-19)', () => {
  it('自定义组清单始终带 4 个引导工具,且不扩大写工具面', () => {
    const tools = resolveProfile(' navigation , tilemap ,');
    for (const n of ['help', 'godot_get_context', 'manage_tools', 'confirm_and_execute']) expect(tools.has(n), n).toBe(true);
    expect(tools.has('nav')).toBe(true);
    expect(tools.has('tilemap')).toBe(true);
    expect(tools.has('script')).toBe(false);
    expect(tools.has('scene')).toBe(false);
  });

  it('清单里已有 core 时结果与组展开一致', () => {
    expect([...resolveProfile('core,nav')].sort()).toEqual([...expandGroups(['core', 'nav'])].sort());
  });

  it('7 个预设的结果不变', () => {
    for (const [name, groups] of Object.entries(PROFILES)) {
      expect([...resolveProfile(name)].sort(), name).toEqual([...expandGroups(groups)].sort());
    }
  });

  it('全是未知组名的清单返回空集(回退 minimal 由 ToolDispatcher 的兜底分支负责)', () => {
    expect(resolveProfile('bogus').size).toBe(0);
    expect(resolveProfile('bogus,also_bogus').size).toBe(0);
  });
});
