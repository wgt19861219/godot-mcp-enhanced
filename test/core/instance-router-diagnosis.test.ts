import { describe, it, expect, vi } from 'vitest';
import { InstanceRouter, buildNoSelectionResult, buildSwitchInProgressResult } from '../../src/core/instance-router.js';
import type { InstanceInfo } from '../../src/core/instance-manager.js';
import type { ToolResult } from '../../src/types.js';

// 2026-12-19(五仓库借鉴点定向深挖 第 10 条):没选上实例时,线上报错此前只有一句
// "No instance selected for dynamic routing."。现在区分「从没选过」与「选中的实例已消失」,
// 带实例清单与一条可直接发出的下一步。

type Err = {
  error: string;
  error_code: string;
  retryable?: boolean;
  suggestion?: string;
  instances?: Array<{ id: string; projectName: string; projectPath: string; port: number }>;
  next_call?: { tool: string; arguments?: Record<string, unknown>; reason: string };
};

function makeInstance(over: Partial<InstanceInfo>): InstanceInfo {
  return {
    id: 'i0',
    projectPath: 'D:/games/default',
    projectName: 'default',
    port: 65000,
    pid: 1,
    lastSeen: new Date().toISOString(),
    godotVersion: '4.7.2.stable',
    capabilities: [],
    ...over,
  };
}

function parse(r: ToolResult): Err {
  return JSON.parse(r.content.map(c => (c.type === 'text' ? c.text : '')).join('')) as Err;
}

describe('InstanceRouter 的选择状态诊断(2026-12-19)', () => {
  it('从没选过:route 返回提示,state=none', async () => {
    const router = new InstanceRouter({ instances: [], sendToInstance: vi.fn() });
    expect(await router.route('game_query', {})).toContain('No instance selected');
    expect(router.getSelectionDiagnosis()).toEqual({ state: 'none' });
  });

  it('选中的实例消失:route 换一句提示,state=lost 并记住原实例', async () => {
    const a = makeInstance({ id: 'i1', projectName: 'a' });
    const b = makeInstance({ id: 'i2', projectPath: 'D:/games/b', projectName: 'b' });
    const router = new InstanceRouter({ instances: [a, b], sendToInstance: vi.fn() });
    await router.selectInstance('i1');
    expect(router.getSelectionDiagnosis()).toEqual({ state: 'selected' });
    router.updateInstances([b]);
    expect(await router.route('game_query', {})).toContain('Selected instance no longer available');
    expect(router.getSelectionDiagnosis()).toEqual({ state: 'lost', lost: a });
  });

  it('重新选中后清掉丢失记录', async () => {
    const a = makeInstance({ id: 'i1' });
    const b = makeInstance({ id: 'i2' });
    const router = new InstanceRouter({ instances: [a, b], sendToInstance: vi.fn() });
    await router.selectInstance('i1');
    router.updateInstances([b]);
    await router.selectInstance('i2');
    expect(router.getSelectionDiagnosis()).toEqual({ state: 'selected' });
  });

  it('实例在册但不可达:异常原样抛出,不误报成「没选」', async () => {
    const a = makeInstance({ id: 'i1' });
    const router = new InstanceRouter({
      instances: [a],
      sendToInstance: vi.fn().mockRejectedValue(new Error('Connection refused')),
    });
    await router.selectInstance('i1');
    await expect(router.route('editor/tree', {})).rejects.toThrow('Connection refused');
  });
});

describe('buildNoSelectionResult(2026-12-19)', () => {
  const a = makeInstance({ id: 'i1', projectPath: 'D:/games/a', projectName: 'a', port: 65001 });
  const b = makeInstance({ id: 'i2', projectPath: 'D:/games/b', projectName: 'b', port: 65002 });

  it('未选、0 实例:清单为空、没有 next_call、可重试', () => {
    const e = parse(buildNoSelectionResult({ state: 'none' }, [], { selectVisible: true, toolArgs: {} }));
    expect(e.error_code).toBe('INSTANCE_NOT_SELECTED');
    expect(e.retryable).toBe(true);
    expect(e.instances).toEqual([]);
    expect(e.next_call).toBeUndefined();
  });

  it('未选、2 实例、project_path 命中其一(写法不同也能对上):next_call 选它', () => {
    const e = parse(buildNoSelectionResult({ state: 'none' }, [a, b], { selectVisible: true, toolArgs: { project_path: 'D:\\games\\b\\' } }));
    expect(e.instances).toHaveLength(2);
    expect(e.instances?.[1]).toEqual({ id: 'i2', projectName: 'b', projectPath: 'D:/games/b', port: 65002 });
    expect(e.next_call?.tool).toBe('godot_select_instance');
    expect(e.next_call?.arguments).toEqual({ instance_id: 'i2' });
    expect(typeof e.next_call?.reason).toBe('string');
  });

  it('未选、2 实例、无命中:不给 next_call,suggestion 逐个列出', () => {
    const e = parse(buildNoSelectionResult({ state: 'none' }, [a, b], { selectVisible: true, toolArgs: {} }));
    expect(e.next_call).toBeUndefined();
    expect(e.suggestion).toContain('a');
    expect(e.suggestion).toContain('b');
  });

  it('未选、1 实例、godot_select_instance 不可见:next_call 改为先启用 multi_instance 组', () => {
    const e = parse(buildNoSelectionResult({ state: 'none' }, [a], { selectVisible: false, toolArgs: {} }));
    expect(e.next_call?.tool).toBe('manage_tools');
    expect(e.next_call?.arguments).toEqual({ action: 'activate', groups: ['multi_instance'] });
  });

  it('选中的实例消失、同项目的新实例在册:next_call 选同项目的那个', () => {
    const a2 = makeInstance({ id: 'a2', projectPath: 'D:/games/a', projectName: 'a', port: 65003 });
    const e = parse(buildNoSelectionResult({ state: 'lost', lost: a }, [a2, b], { selectVisible: true, toolArgs: {} }));
    expect(e.next_call?.arguments).toEqual({ instance_id: 'a2' });
    expect(e.error).toContain('no longer available');
  });

  it('选中的实例消失、只剩别的项目的一个实例:不替调用者选', () => {
    const e = parse(buildNoSelectionResult({ state: 'lost', lost: a }, [b], { selectVisible: true, toolArgs: {} }));
    expect(e.next_call).toBeUndefined();
    expect(e.suggestion).toContain('原实例已不在清单里');
  });

  // 独立审查 Minor-2(2026-12-19):同项目起了多个实例时,不能取清单里第一个当候选。
  it('选中的实例消失、同项目起了两个实例:不替调用者选,suggestion 逐个列出', () => {
    const a2 = makeInstance({ id: 'a2', projectPath: 'D:/games/a', projectName: 'a', port: 65003 });
    const a3 = makeInstance({ id: 'a3', projectPath: 'D:/games/a', projectName: 'a', port: 65004 });
    const e = parse(buildNoSelectionResult({ state: 'lost', lost: a }, [a2, a3, b], { selectVisible: true, toolArgs: {} }));
    expect(e.next_call).toBeUndefined();
    expect(e.suggestion).toContain('a2');
    expect(e.suggestion).toContain('a3');
  });

  // 内置代码审查(2026-12-19,high)Important-1:候选不唯一时同样要看 godot_select_instance 调不调得到。
  it('未选、2 实例、无命中、godot_select_instance 不可见:next_call 改为先启用 multi_instance 组,清单照列', () => {
    const e = parse(buildNoSelectionResult({ state: 'none' }, [a, b], { selectVisible: false, toolArgs: {} }));
    expect(e.next_call?.tool).toBe('manage_tools');
    expect(e.next_call?.arguments).toEqual({ action: 'activate', groups: ['multi_instance'] });
    expect(e.suggestion).toContain('a');
    expect(e.suggestion).toContain('b');
    expect(e.suggestion).not.toMatch(/下一步:godot_select_instance/);
  });
});

describe('buildSwitchInProgressResult(2026-12-19)', () => {
  it('切换进行中:报 BUSY、可重试,带稍后重发的提示,不给 next_call', () => {
    const e = parse(buildSwitchInProgressResult());
    expect(e.error_code).toBe('BUSY');
    expect(e.retryable).toBe(true);
    expect(e.error).toContain('switch in progress');
    expect(typeof e.suggestion).toBe('string');
    expect(e.next_call).toBeUndefined();
  });
});
