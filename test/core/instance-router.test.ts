import { describe, it, expect, vi } from 'vitest';
import {
  InstanceRouter,
} from '../../src/core/instance-router.js';
import type { InstanceInfo } from '../../src/core/instance-manager.js';

function makeInstance(overrides: Partial<InstanceInfo> = {}): InstanceInfo {
  return {
    id: 'uuid-test',
    projectPath: 'D:/game',
    projectName: 'game',
    port: 9081,
    pid: 100,
    lastSeen: new Date().toISOString(),
    godotVersion: '4.4',
    capabilities: [],
    ...overrides,
  };
}

describe('InstanceRouter', () => {
  describe('selection strategy', () => {
    it('returns error when no instances available', async () => {
      const router = new InstanceRouter({ instances: [], sendToInstance: vi.fn() });
      const result = await router.route('game_query', { action: 'ping' });
      expect(result).toContain('No instance selected');
    });

    // 2026-12-19:autoSelect() 已删(单实例自动选中与「当前指针从不被隐式移动」相悖,生产从未调用)。
    // 这里钉住替代它的规则:哪怕只有一个实例,也要显式选择。
    it('never auto-selects: a single instance stays unselected until explicit selection', async () => {
      const inst = makeInstance();
      const router = new InstanceRouter({ instances: [inst], sendToInstance: vi.fn() });
      expect(router.getSelectedId()).toBeNull();
      expect(await router.route('game_query', {})).toContain('No instance selected');
    });

    it('selects instance by id', async () => {
      const inst = makeInstance();
      const router = new InstanceRouter({ instances: [inst], sendToInstance: vi.fn() });
      await router.selectInstance('uuid-test');
      expect(router.getSelectedId()).toBe('uuid-test');
    });

    it('selects instance by project_path', () => {
      const inst = makeInstance();
      const router = new InstanceRouter({ instances: [inst], sendToInstance: vi.fn() });
      router.selectInstanceByProject('D:/game');
      expect(router.getSelectedId()).toBe('uuid-test');
    });

    it('rejects unknown instance id', async () => {
      const inst = makeInstance();
      const router = new InstanceRouter({ instances: [inst], sendToInstance: vi.fn() });
      await expect(router.selectInstance('nonexistent')).rejects.toThrow('Instance not found');
    });
  });

  describe('routing', () => {
    it('routes request to selected instance', async () => {
      const inst = makeInstance();
      const mockSend = vi.fn().mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] });
      const router = new InstanceRouter({ instances: [inst], sendToInstance: mockSend });
      await router.selectInstance('uuid-test');

      await router.route('game_query', { action: 'ping' });
      expect(mockSend).toHaveBeenCalledWith(inst, 'game_query', { action: 'ping' });
    });

    it('returns error when no instance selected', async () => {
      const inst1 = makeInstance({ id: 'uuid-1' });
      const inst2 = makeInstance({ id: 'uuid-2' });
      const router = new InstanceRouter({
        instances: [inst1, inst2],
        sendToInstance: vi.fn(),
      });
      const result = await router.route('game_query', { action: 'ping' });
      expect(result).toContain('No instance selected');
    });
  });

  describe('switch lock', () => {
    it('queues requests during instance switch', async () => {
      const inst1 = makeInstance({ id: 'uuid-1', port: 9081 });
      const inst2 = makeInstance({ id: 'uuid-2', port: 9082 });
      let resolveSend: () => void;
      const mockSend = vi.fn().mockImplementation(() => new Promise<void>(r => { resolveSend = r; }));

      const router = new InstanceRouter({ instances: [inst1, inst2], sendToInstance: mockSend });
      await router.selectInstance('uuid-1');

      // Start a request (will hang until we resolve)
      const reqPromise = router.route('game_query', { action: 'ping' });

      // Switch instance while request is in-flight
      const switchPromise = router.selectInstance('uuid-2');

      // Resolve the in-flight request
      resolveSend!();

      await reqPromise;
      await switchPromise;

      expect(router.getSelectedId()).toBe('uuid-2');
    });

    it('does not lose lock for concurrent requests during switch', async () => {
      const inst1 = makeInstance({ id: 'uuid-1', port: 9081 });
      const inst2 = makeInstance({ id: 'uuid-2', port: 9082 });
      let resolveSend1: () => void;
      let resolveSend2: () => void;
      const mockSend = vi.fn()
        .mockImplementationOnce(() => new Promise<void>(r => { resolveSend1 = r; }))
        .mockImplementationOnce(() => new Promise<void>(r => { resolveSend2 = r; }));

      const router = new InstanceRouter({ instances: [inst1, inst2], sendToInstance: mockSend });
      await router.selectInstance('uuid-1');

      const req1 = router.route('game_query', { action: 'ping' });
      const req2 = router.route('game_query', { action: 'get_tree' });

      const switchPromise = router.selectInstance('uuid-2');

      resolveSend1!();
      resolveSend2!();

      await Promise.all([req1, req2, switchPromise]);
      expect(router.getSelectedId()).toBe('uuid-2');
    });

    it('throws when target instance removed during switch (CR-4 TOCTOU)', async () => {
      // CR-4: selectInstance 在 await inflight drain 的窗口期间,updateInstances
      // 可能移除目标实例。修复后须重新校验并 throw,而非用过期 inst 触发
      // onInstanceChanged + 写入已失效的 selectedId。
      const inst1 = makeInstance({ id: 'uuid-1', port: 9081 });
      const inst2 = makeInstance({ id: 'uuid-2', port: 9082 });
      let resolveSend: () => void;
      const onInstanceChanged = vi.fn();
      const mockSend = vi.fn().mockImplementation(() => new Promise<void>(r => { resolveSend = r; }));

      const router = new InstanceRouter({
        instances: [inst1, inst2],
        sendToInstance: mockSend,
        onInstanceChanged,
      });
      await router.selectInstance('uuid-1');

      // Start an in-flight request (hangs)
      const reqPromise = router.route('game_query', { action: 'ping' });
      // Start switch to uuid-2 (hangs on inflight drain)
      const switchPromise = router.selectInstance('uuid-2');

      // During the await window, uuid-2 is removed
      router.updateInstances([inst1]);

      // Resolve in-flight → switch proceeds to post-await check
      resolveSend!();
      await reqPromise;

      await expect(switchPromise).rejects.toThrow(/removed during select|not found/i);
      // selectedId must be cleared (null) on TOCTOU — M-1: 精确断言而非 not.toBe
      expect(router.getSelectedId()).toBe(null);
      // onInstanceChanged must NOT fire with the stale uuid-2
      // (前置 selectInstance('uuid-1') 合法触发 uuid-1 首次选中通知,不算 TOCTOU)
      expect(onInstanceChanged).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'uuid-2' }));
    });

    // 内置代码审查(2026-12-19,high)Important-2:route() 接入生产路径后,排空上限与并发选实例第一次真正生效。
    it('排空上限可配:在途请求到点没排空时抛带 BUSY 码的错误,超时后排空标志复位', async () => {
      const inst1 = makeInstance({ id: 'uuid-1', port: 9081 });
      const inst2 = makeInstance({ id: 'uuid-2', port: 9082 });
      let resolveHang: () => void = () => {};
      const mockSend = vi.fn()
        .mockImplementationOnce(() => new Promise<void>(r => { resolveHang = r; }))
        .mockResolvedValue({ content: [] });
      const router = new InstanceRouter({ instances: [inst1, inst2], sendToInstance: mockSend, drainTimeoutMs: 30 });
      await router.selectInstance('uuid-1');
      const reqPromise = router.route('game_query', { action: 'ping' });

      await expect(router.selectInstance('uuid-2')).rejects.toMatchObject({ code: 'BUSY', message: expect.stringContaining('timed out') });
      // 超时后排空标志已复位:新的路由调用不再被「切换进行中」挡住
      expect(await router.route('game_query', { action: 'ping' })).toEqual({ content: [] });
      resolveHang();
      await reqPromise;
    });

    it('并发两次选实例:都等到在途请求排空,不互相覆盖等待', async () => {
      const inst1 = makeInstance({ id: 'uuid-1', port: 9081 });
      const inst2 = makeInstance({ id: 'uuid-2', port: 9082 });
      let resolveSend: () => void = () => {};
      const mockSend = vi.fn().mockImplementation(() => new Promise<void>(r => { resolveSend = r; }));
      const router = new InstanceRouter({ instances: [inst1, inst2], sendToInstance: mockSend, drainTimeoutMs: 300 });
      await router.selectInstance('uuid-1');
      const reqPromise = router.route('game_query', { action: 'ping' });
      const first = router.selectInstance('uuid-2');
      const second = router.selectInstance('uuid-2');

      resolveSend();
      await reqPromise;
      await Promise.all([first, second]);
      expect(router.getSelectedId()).toBe('uuid-2');
    });

  });

  // 2026-12-19:resolvePort() 及其用例已删(带回退链的端口解析,生产从未使用;见 instance-router-diagnosis.test.ts
  // 里的选择状态诊断与报文测试)。
});
