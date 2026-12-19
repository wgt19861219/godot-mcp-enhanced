import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getToolDefinitions,
  handleTool,
  setInstanceManager,
  setInstanceRouter,
} from '../../src/tools/instance-tools.js';
import type { InstanceManager } from '../../src/core/instance-manager.js';
import type { InstanceRouter } from '../../src/core/instance-router.js';
import type { ToolContext } from '../../src/types.js';

const mockCtx = {} as ToolContext;

function makeManager(instances: any[] = []): InstanceManager {
  return {
    loadFromRegistry: vi.fn().mockResolvedValue(instances),
    getInstance: vi.fn((id: string) => instances.find((i: any) => i.id === id)),
    getAllInstances: vi.fn().mockReturnValue(instances),
    getStatus: vi.fn().mockReturnValue('alive'),
    portRange: [9081, 9090] as [number, number],
  } as unknown as InstanceManager;
}

function makeRouter(selected: string | null = null): InstanceRouter {
  return {
    getSelectedId: vi.fn().mockReturnValue(selected),
    getSelectedInstance: vi.fn().mockReturnValue(null),
    selectInstance: vi.fn().mockResolvedValue(undefined),
    selectInstanceByProject: vi.fn().mockReturnValue(selected),
    autoSelect: vi.fn().mockReturnValue(null),
    route: vi.fn(),
    updateInstances: vi.fn(),
  } as unknown as InstanceRouter;
}

const testInstance = {
  id: 'uuid-1',
  projectPath: 'D:/game',
  projectName: 'game',
  port: 9081,
  pid: 100,
  lastSeen: new Date().toISOString(),
  godotVersion: '4.4',
  capabilities: [],
};

describe('instance-tools', () => {
  beforeEach(() => {
    setInstanceManager(null);
    setInstanceRouter(null);
  });

  describe('getToolDefinitions', () => {
    it('returns 2 tool definitions', () => {
      const defs = getToolDefinitions();
      expect(defs).toHaveLength(2);
      expect(defs.map(d => d.name)).toContain('godot_list_instances');
      expect(defs.map(d => d.name)).toContain('godot_select_instance');
    });

    it('godot_list_instances has correct input schema', () => {
      const defs = getToolDefinitions();
      const listDef = defs.find(d => d.name === 'godot_list_instances');
      expect(listDef?.inputSchema).toBeDefined();
      // Tags are injected at registration time by module-loader.injectTags(),
      // not declared in the raw tool definition.
      expect(listDef?.annotations).toBeUndefined();
    });

    it('godot_select_instance requires instance_id', () => {
      const defs = getToolDefinitions();
      const selectDef = defs.find(d => d.name === 'godot_select_instance');
      expect((selectDef?.inputSchema as any)?.required).toEqual([]);
    });
  });

  describe('handleTool', () => {
    it('returns null for unknown tool', async () => {
      const result = await handleTool('unknown_tool', {}, mockCtx);
      expect(result).toBeNull();
    });

    it('godot_list_instances returns instance list', async () => {
      const manager = makeManager([testInstance]);
      setInstanceManager(manager);
      setInstanceRouter(makeRouter('uuid-1'));

      const result = await handleTool('godot_list_instances', {}, mockCtx);
      expect(result).not.toBeNull();
      const text = (result?.content?.[0] as any)?.text;
      const parsed = JSON.parse(text);
      expect(parsed.success).toBe(true);
      expect(parsed.data.instances).toHaveLength(1);
    });

    it('godot_list_instances returns error when not initialized', async () => {
      const result = await handleTool('godot_list_instances', {}, mockCtx);
      const text = (result?.content?.[0] as any)?.text;
      const parsed = JSON.parse(text);
      expect(parsed.success).toBe(false);
      expect(parsed.error_code).toBe('NOT_INITIALIZED');
    });

    it('godot_select_instance selects by id', async () => {
      const manager = makeManager([testInstance]);
      const router = makeRouter(null);
      setInstanceManager(manager);
      setInstanceRouter(router);

      const result = await handleTool('godot_select_instance', { instance_id: 'uuid-1' }, mockCtx);
      expect(result).not.toBeNull();
      const text = (result?.content?.[0] as any)?.text;
      const parsed = JSON.parse(text);
      expect(parsed.success).toBe(true);
    });

    it('godot_select_instance rejects unknown id', async () => {
      setInstanceManager(makeManager([]));
      setInstanceRouter(makeRouter(null));

      const result = await handleTool('godot_select_instance', { instance_id: 'nonexistent' }, mockCtx);
      expect(result).not.toBeNull();
      const text = (result?.content?.[0] as any)?.text;
      const parsed = JSON.parse(text);
      expect(parsed.success).toBe(false);
    });

    it('godot_select_instance syncs router instanceMap before select (IM-2)', async () => {
      // IM-2: handleSelectInstance 调 loadFromRegistry 刷新 manager,但 router 的
      // instanceMap 不同步 → "列表看得见但选不中"。修复后须在 selectInstance 前
      // 把 manager 的最新实例同步到 router。
      const manager = makeManager([testInstance]);
      const router = makeRouter(null);
      setInstanceManager(manager);
      setInstanceRouter(router);

      const result = await handleTool('godot_select_instance', { instance_id: 'uuid-1' }, mockCtx);
      const parsed = JSON.parse((result?.content?.[0] as any)?.text);

      expect(router.updateInstances).toHaveBeenCalledWith([testInstance]);
      expect(router.selectInstance).toHaveBeenCalledWith('uuid-1');
      // M-2: 验证同步顺序——updateInstances 必须在 selectInstance 之前调用,
      // 否则 selectInstance 用的是过期 instanceMap,修复失效。
      expect(router.updateInstances).toHaveBeenCalledBefore(router.selectInstance);
      expect(parsed.success).toBe(true);
    });

    // 内置代码审查(2026-12-19,high)Important-2:排空超时是「稍后重试就好」,与「实例不存在」分开报。
    it('选实例时在途请求没排空:报 BUSY(可重试)', async () => {
      setInstanceManager(makeManager([testInstance]));
      const { RouterDrainTimeoutError } = await import('../../src/core/instance-router.js');
      const router = makeRouter(null);
      const selectMock = router.selectInstance as unknown as ReturnType<typeof vi.fn>;
      selectMock.mockRejectedValueOnce(
        new RouterDrainTimeoutError('selectInstance timed out: 1 in-flight requests still pending after 31s'),
      );
      setInstanceRouter(router);

      const result = await handleTool('godot_select_instance', { instance_id: 'uuid-1' }, mockCtx);
      const parsed = JSON.parse((result?.content?.[0] as { text?: string } | undefined)?.text);
      expect(parsed.success).toBe(false);
      expect(parsed.error_code).toBe('BUSY');
      expect(parsed.retryable).toBe(true);
    });

    it('选实例期间目标被移除:仍报 SELECT_FAILED,不可重试', async () => {
      setInstanceManager(makeManager([testInstance]));
      const router = makeRouter(null);
      (router.selectInstance as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('Instance removed during select: uuid-1'));
      setInstanceRouter(router);

      const result = await handleTool('godot_select_instance', { instance_id: 'uuid-1' }, mockCtx);
      const parsed = JSON.parse((result?.content?.[0] as { text?: string } | undefined)?.text);
      expect(parsed.error_code).toBe('SELECT_FAILED');
      expect(parsed.retryable).toBe(false);
    });
  });
});

// 审查 Minor-3(2026-12-19 小件批次):实例列表工具刷新了管理器的清单却没同步路由器,
// 实例消失后路由仍把它当「已选中」,「原实例已不在清单里」的报文在生产上几乎不会出现。
describe('godot_list_instances 顺手刷新路由(审查 Minor-3)', () => {
  it('所选实例从清单消失后:调一次 godot_list_instances,路由的诊断就是「原实例已不在清单里」', async () => {
    const { InstanceRouter: RealRouter } = await import('../../src/core/instance-router.js');
    const router = new RealRouter({ instances: [testInstance], sendToInstance: async () => ({ content: [] }) });
    await router.selectInstance('uuid-1');
    expect(router.getSelectionDiagnosis().state).toBe('selected');

    // 注册表刷新后这个实例没了
    setInstanceManager(makeManager([]));
    setInstanceRouter(router as unknown as InstanceRouter);

    const result = await handleTool('godot_list_instances', {}, mockCtx);
    expect(JSON.stringify(result)).toContain('"total":0');
    expect(router.getSelectionDiagnosis()).toMatchObject({ state: 'lost' });
    expect(router.getSelectedId()).toBeNull();
  });

  it('清单没变时:选中状态保持不变', async () => {
    const { InstanceRouter: RealRouter } = await import('../../src/core/instance-router.js');
    const router = new RealRouter({ instances: [testInstance], sendToInstance: async () => ({ content: [] }) });
    await router.selectInstance('uuid-1');
    setInstanceManager(makeManager([testInstance]));
    setInstanceRouter(router as unknown as InstanceRouter);

    await handleTool('godot_list_instances', {}, mockCtx);

    expect(router.getSelectionDiagnosis().state).toBe('selected');
    expect(router.getSelectedId()).toBe('uuid-1');
  });

  // 修复批独立审查次要 4 的复核:注册表条目是写临时文件后改名替换的,单次读可能恰好漏掉仍然活着的实例。
  // 列表工具每次都同步路由器之后,这一漏会把已选实例清掉——修复前列表工具不碰路由器,选中是粘住的。
  it('所选实例只是这一次没读到:再读一次,选中状态保持不变', async () => {
    const { InstanceRouter: RealRouter } = await import('../../src/core/instance-router.js');
    const router = new RealRouter({ instances: [testInstance], sendToInstance: async () => ({ content: [] }) });
    await router.selectInstance('uuid-1');
    const manager = makeManager([testInstance]);
    (manager.loadFromRegistry as unknown as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([testInstance]);
    setInstanceManager(manager);
    setInstanceRouter(router as unknown as InstanceRouter);

    const result = await handleTool('godot_list_instances', {}, mockCtx);

    expect(manager.loadFromRegistry).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(result)).toContain('"total":1');
    expect(router.getSelectionDiagnosis()).toMatchObject({ state: 'selected' });
    expect(router.getSelectedId()).toBe('uuid-1');
  });

  it('清单里确实没有已选实例时:再读一次也读不到,选中才清掉', async () => {
    const { InstanceRouter: RealRouter } = await import('../../src/core/instance-router.js');
    const router = new RealRouter({ instances: [testInstance], sendToInstance: async () => ({ content: [] }) });
    await router.selectInstance('uuid-1');
    const manager = makeManager([]);
    setInstanceManager(manager);
    setInstanceRouter(router as unknown as InstanceRouter);

    await handleTool('godot_list_instances', {}, mockCtx);

    expect(manager.loadFromRegistry).toHaveBeenCalledTimes(2);
    expect(router.getSelectionDiagnosis()).toMatchObject({ state: 'lost' });
  });

  it('清单完整时只读一次', async () => {
    const { InstanceRouter: RealRouter } = await import('../../src/core/instance-router.js');
    const router = new RealRouter({ instances: [testInstance], sendToInstance: async () => ({ content: [] }) });
    await router.selectInstance('uuid-1');
    const manager = makeManager([testInstance]);
    setInstanceManager(manager);
    setInstanceRouter(router as unknown as InstanceRouter);

    await handleTool('godot_list_instances', {}, mockCtx);

    expect(manager.loadFromRegistry).toHaveBeenCalledTimes(1);
  });
});
