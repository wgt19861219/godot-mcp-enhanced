// src/tools/instance-tools.ts
/**
 * Instance tools — godot_list_instances + godot_select_instance (Phase 2b)
 *
 * Tools for discovering and selecting Godot instances in multi-instance mode.
 * Belongs to the 'multi_instance' group. Only available when GODOT_MCP_MULTI_INSTANCE=true.
 */
import type { Tool } from "@modelcontextprotocol/server";

// src/tools/instance-tools.ts
import type { ToolContext, ToolResult } from '../types.js';
import { textResult, structuredResult, getErrorMessage } from '../types.js';
import { opsSuccess, opsError } from './shared.js';
import type { InstanceManager } from '../core/instance-manager.js';
import type { InstanceRouter } from '../core/instance-router.js';
import { RouterDrainTimeoutError } from '../core/instance-router.js';

// ─── Module-level state (set by GodotServer during initialization) ──────────

let _manager: InstanceManager | null = null;
let _router: InstanceRouter | null = null;

export function setInstanceManager(manager: InstanceManager | null): void {
  _manager = manager;
}

export function setInstanceRouter(router: InstanceRouter | null): void {
  _router = router;
}

// ─── Tool definitions ───────────────────────────────────────────────────────

export function getToolDefinitions(): Tool[] {
  return [
    {
      name: 'godot_list_instances',
      description: '列出所有发现的 Godot 实例（id/项目/端口/状态）。需要 GODOT_MCP_MULTI_INSTANCE=true。',
      inputSchema: {
        type: 'object' as const,
        properties: {},
      },
      // B4 (2026-10-19): typed outputs 试点(单形态 JSON 工具,工具级 schema 可如实声明)
      outputSchema: {
        type: 'object' as const,
        properties: {
          success: { type: 'boolean' },
          data: {
            type: 'object',
            properties: {
              instances: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    projectPath: { type: 'string' },
                    projectName: { type: ['string', 'null'] },
                    port: { type: 'number' },
                    status: { type: 'string' },
                    godotVersion: { type: ['string', 'null'] },
                  },
                  required: ['id', 'projectPath', 'port', 'status'],
                },
              },
              selectedInstanceId: { type: ['string', 'null'] },
              total: { type: 'number' },
            },
            required: ['instances', 'total'],
          },
          warnings: { type: 'array', items: { type: 'string' } },
        },
        required: ['success', 'data'],
      },
    },
    {
      name: 'godot_select_instance',
      description: '选择 Godot 实例（id 或 project_path），后续调用路由到该实例。需要 GODOT_MCP_MULTI_INSTANCE=true。',
      inputSchema: {
        type: 'object' as const,
        properties: {
          instance_id: {
            type: 'string',
            description: '实例 ID（从 godot_list_instances 获取）',
          },
          project_path: {
            type: 'string',
            description: '项目路径（二选一，优先 instance_id）',
          },
        },
        required: [],
      },
    },
  ];
}

// ─── Handler ────────────────────────────────────────────────────────────────

export async function handleTool(
  toolName: string,
  args: Record<string, unknown>,
  _ctx: ToolContext,
): Promise<ToolResult | null> {
  if (toolName === 'godot_list_instances') return handleListInstances();
  if (toolName === 'godot_select_instance') return handleSelectInstance(args);
  return null;
}

/**
 * 读注册表;已选实例不在这一次读到的清单里时再读一次。
 * 注册表条目是写临时文件后改名替换的(mcp_bridge.gd 的 _write_registry_entry),替换过程中目标文件可能
 * 短暂不存在或读不完整,读不完整的条目会被整条跳过。只凭一次读就同步路由器,会让一次恰好撞上的
 * 列表调用把仍然活着的已选实例清掉。第二次读仍然不在,才当它真的消失。
 */
async function loadRegistrySettled(
  manager: InstanceManager,
  router: InstanceRouter | null,
): Promise<Awaited<ReturnType<InstanceManager['loadFromRegistry']>>> {
  const instances = await manager.loadFromRegistry();
  const selectedId = router?.getSelectedId();
  if (selectedId && !instances.some((inst) => inst.id === selectedId)) {
    return manager.loadFromRegistry();
  }
  return instances;
}

async function handleListInstances(): Promise<ToolResult> {
  if (!_manager) {
    return textResult(JSON.stringify(opsError('NOT_INITIALIZED', 'InstanceManager not initialized. Set GODOT_MCP_MULTI_INSTANCE=true.')));
  }

  const instances = await loadRegistrySettled(_manager, _router);
  // 审查 Minor-3(2026-12-19 小件批次):注册表刷新后同步路由器的实例清单——此前只有选实例时才同步,
  // 实例消失后路由仍把它当「已选中」,「原实例已不在清单里」的报文在生产上几乎不会出现。
  _router?.updateInstances(_manager.getAllInstances());
  const list = instances.map(inst => ({
    id: inst.id,
    projectPath: inst.projectPath,
    projectName: inst.projectName,
    port: inst.port,
    status: _manager!.getStatus(inst),
    godotVersion: inst.godotVersion,
  }));

  const selectedId = _router?.getSelectedId() ?? null;

  return structuredResult(opsSuccess({
    instances: list,
    selectedInstanceId: selectedId,
    total: list.length,
  }) as Record<string, unknown>);
}

async function handleSelectInstance(args: Record<string, unknown>): Promise<ToolResult> {
  if (!_router || !_manager) {
    return textResult(JSON.stringify(opsError('NOT_INITIALIZED', 'InstanceManager/Router not initialized. Set GODOT_MCP_MULTI_INSTANCE=true.')));
  }

  const instanceId = args.instance_id as string | undefined;
  const projectPath = args.project_path as string | undefined;

  if (!instanceId && !projectPath) {
    return textResult(JSON.stringify(opsError('MISSING_PARAMS', 'instance_id or project_path is required')));
  }

  // Refresh instances before selection
  await _manager.loadFromRegistry();
  const instances = _manager.getAllInstances();

  let targetId = instanceId;

  // Fallback to project_path match
  if (!targetId && projectPath) {
    const match = instances.find(i => i.projectPath === projectPath);
    if (match) targetId = match.id;
  }

  if (!targetId || !instances.find(i => i.id === targetId)) {
    return textResult(JSON.stringify(opsError('INSTANCE_NOT_FOUND', `Instance not found: ${targetId ?? '<projectPath redacted>'}`)));
  }

  try {
    // IM-2: loadFromRegistry 刷新了 manager,但 router 的 instanceMap 不同步。
    // 同步 router 的实例列表,避免"列表看得见但选不中"。
    _router.updateInstances(_manager.getAllInstances());
    await _router.selectInstance(targetId);
    const instance = _manager.getInstance(targetId)!;
    return textResult(JSON.stringify(opsSuccess({
      selected: {
        id: instance.id,
        projectName: instance.projectName,
        port: instance.port,
      },
    })));
  } catch (err) {
    // 排空超时是「稍后重试就好」:报已登记的 BUSY(可重试)。实例不存在在走到这里之前就已拒绝(INSTANCE_NOT_FOUND);
    // 走到这里还没排空以外的失败(如等排空期间目标实例被移除)仍报 SELECT_FAILED。
    return textResult(JSON.stringify(opsError(err instanceof RouterDrainTimeoutError ? 'BUSY' : 'SELECT_FAILED', getErrorMessage(err))));
  }
}

export const TOOL_META = {
  godot_list_instances: { readonly: true, long_running: false },
  godot_select_instance: { readonly: true, long_running: false },
};
