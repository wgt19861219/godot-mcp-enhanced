import { describe, it, expect } from 'vitest';
import { opsError, opsErrorResult } from '../../src/core/shared/errors.js';

// 2026-12-19(拉取结果与主线源码级深读 B8,借鉴 godot-ai 的 next_call):错误结果里除了给人读的
// 文本 suggestion,可以再带一条「可以原样发出的调用」。
describe('opsError 的结构化下一步 next_call(2026-12-19)', () => {
  it('传了 nextCall 就输出 next_call(工具名、参数、原因)', () => {
    const nextCall = { tool: 'godot_list_instances', arguments: { foo: 'bar' }, reason: '看看还有哪些实例' };
    const err = opsError('NOT_FOUND', 'm', { nextCall });
    expect(err.next_call).toEqual(nextCall);
  });

  it('不传时没有 next_call 键,其余键不变', () => {
    const err = opsError('NOT_FOUND', 'm');
    expect('next_call' in err).toBe(false);
    expect(err).toMatchObject({ success: false, error: 'm', error_code: 'NOT_FOUND', warnings: [] });
  });

  it('opsErrorResult 的文本里带 next_call', () => {
    const r = opsErrorResult('NOT_FOUND', 'm', { nextCall: { tool: 'x', reason: 'r' } });
    const text = r.content.map(c => (c.type === 'text' ? c.text : '')).join('');
    expect(JSON.parse(text).next_call).toEqual({ tool: 'x', reason: 'r' });
  });
});
