// src/core/instance-router.ts
/**
 * InstanceRouter — request routing with switch lock (Phase 2b)
 *
 * Routes tool requests to the currently selected Godot instance.
 * Instance switching is atomic: in-flight requests complete before the switch.
 *
 * 2026-12-19(五仓库借鉴点定向深挖 第 10 条):
 *  - route() 接入生产路径(GodotServer 的动态路由 sender 经它发送)。此前 sender 绕过 route()
 *    直接取选中实例发请求,这里维护的在途计数与切换排空在生产里是空的。
 *  - 删掉只有测试在调的 autoSelect()(单实例时自动选中,与「当前指针从不被隐式移动」相悖)
 *    与 resolvePort()(带回退链的端口解析,生产从未使用)。
 *  - 记住「选中的实例已消失」,没选上时能区分两种情形(getSelectionDiagnosis);报文带
 *    实例清单与一条可直接发出的下一步(buildNoSelectionResult)。
 */

import type { InstanceInfo } from './instance-manager.js';
import type { ToolResult } from '../types.js';
import { errorResult } from '../types.js';
import { opsError, type NextCall } from './shared/errors.js';

export interface RouterDependencies {
  instances: InstanceInfo[];
  sendToInstance: (instance: InstanceInfo, toolName: string, args: Record<string, unknown>) => Promise<ToolResult>;
  onInstanceChanged?: (instance: InstanceInfo | null) => void;
  /** 选实例时等在途请求排空的上限(ms)。默认 10s;生产上传「转发超时 + 余量」——在途的动态路由最长要跑一个
   *  转发超时,等得比它短就必然超时(2026-12-19 内置代码审查 Important-2)。 */
  drainTimeoutMs?: number;
}

/** 当前选择的状态:从没选过 / 选中的实例已从清单消失(附其信息) / 已选中。 */
export type SelectionDiagnosis =
  | { state: 'none' }
  | { state: 'lost'; lost: InstanceInfo }
  | { state: 'selected' };

/** 选实例时在途请求到点没排空:稍后重试即可,与「实例不存在」等确定性失败分开报(code 对应已登记的 BUSY)。 */
export class RouterDrainTimeoutError extends Error {
  readonly code = 'BUSY' as const;
  constructor(message: string) {
    super(message);
    this.name = 'RouterDrainTimeoutError';
  }
}

/** 排空等待的默认上限;生产上由 GodotServer 传「转发超时 + 余量」(见 RouterDependencies.drainTimeoutMs)。 */
const DEFAULT_DRAIN_TIMEOUT_MS = 10_000;

export class InstanceRouter {
  private deps: RouterDependencies;
  /** H-01: O(1) lookup cache, rebuilt on updateInstances() */
  private instanceMap = new Map<string, InstanceInfo>();
  private selectedId: string | null = null;
  /** 选中的实例从清单里消失后记住它,直到重新选中(只用于诊断,不参与路由)。 */
  private lostSelection: InstanceInfo | null = null;
  private inflightCount = 0;
  /** 等在途请求排空的 selectInstance 调用(可并发多个,各等各的)。 */
  private inflightZeroWaiters = new Set<() => void>();
  /** 正在等排空的 selectInstance 调用数:都结束了才放开 draining。 */
  private drainWaiters = 0;
  /** I-11: Draining flag — blocks new route() calls while selectInstance waits for in-flight to drain. */
  private draining = false;

  constructor(deps: RouterDependencies) {
    this.deps = deps;
    this.rebuildMap();
  }

  /** Rebuild the Map from the current instances array (copy-on-write). */
  private rebuildMap(): void {
    this.instanceMap = new Map(this.deps.instances.map(i => [i.id, i]));
  }

  /** Get currently selected instance id. */
  getSelectedId(): string | null {
    return this.selectedId;
  }

  /** Get the currently selected InstanceInfo, or null. */
  getSelectedInstance(): InstanceInfo | null {
    if (!this.selectedId) return null;
    return this.instanceMap.get(this.selectedId) ?? null;
  }

  /** 当前选择的状态:从没选过 / 选中的实例已消失 / 已选中(2026-12-19)。 */
  getSelectionDiagnosis(): SelectionDiagnosis {
    if (this.selectedId && this.instanceMap.has(this.selectedId)) return { state: 'selected' };
    if (this.lostSelection) return { state: 'lost', lost: this.lostSelection };
    return { state: 'none' };
  }

  /** Select instance by id. Throws if not found. */
  async selectInstance(id: string): Promise<void> {
    const inst = this.instanceMap.get(id);
    if (!inst) throw new Error(`Instance not found: ${id}`);

    // I-11: Set draining to block new route() calls during switch
    this.draining = true;
    this.drainWaiters++;
    try {
      // Wait for all in-flight requests to complete (with timeout)
      if (this.inflightCount > 0) {
        await this.waitForInflightDrain();
      }

      // CR-4: await inflight drain 窗口期间 updateInstances 可能移除目标实例,
      // 重新校验避免用过期 inst 触发 onInstanceChanged + 写入失效 selectedId(TOCTOU)。
      const current = this.instanceMap.get(id);
      if (!current) {
        this.selectedId = null;
        throw new Error(`Instance removed during select: ${id}`);
      }
      const prev = this.selectedId;
      this.selectedId = id;
      this.lostSelection = null;
      if (prev !== id) {
        this.deps.onInstanceChanged?.(current);
      }
    } finally {
      if (--this.drainWaiters === 0) this.draining = false;
    }
  }

  /** 等在途请求排空:到点没排空抛 RouterDrainTimeoutError(code BUSY)。并发的 selectInstance 各等各的,互不覆盖。 */
  private waitForInflightDrain(): Promise<void> {
    const timeoutMs = this.deps.drainTimeoutMs ?? DEFAULT_DRAIN_TIMEOUT_MS;
    return new Promise<void>((resolve, reject) => {
      let done: () => void = () => {};
      const timer = setTimeout(() => {
        this.inflightZeroWaiters.delete(done);
        reject(new RouterDrainTimeoutError(
          `selectInstance timed out: ${this.inflightCount} in-flight requests still pending after ${Math.round(timeoutMs / 1000)}s`,
        ));
      }, timeoutMs);
      done = () => {
        clearTimeout(timer);
        this.inflightZeroWaiters.delete(done);
        resolve();
      };
      this.inflightZeroWaiters.add(done);
    });
  }

  /** Select instance by project path. Returns selected id or null.
   *  Only safe during initialization (no concurrent route() calls).
   *  Throws if draining is active (instance switch in progress). */
  selectInstanceByProject(projectPath: string): string | null {
    if (this.draining) {
      throw new Error('Instance switch in progress. Cannot select by project path right now.');
    }
    const inst = this.deps.instances.find(i => i.projectPath === projectPath);
    if (!inst) return null;
    const prev = this.selectedId;
    this.selectedId = inst.id;
    this.lostSelection = null;
    if (prev !== inst.id) {
      this.deps.onInstanceChanged?.(inst);
    }
    return inst.id;
  }

  /** Route a tool request to the selected instance. Returns error string if no selection. */
  async route(toolName: string, args: Record<string, unknown>): Promise<ToolResult | string> {
    if (this.draining) {
      return 'Instance switch in progress. Please retry after the switch completes.';
    }
    if (!this.selectedId) {
      // 选中的实例已从清单消失(updateInstances 清空选择时记下)与从没选过,提示不同。
      return this.lostSelection
        ? 'Selected instance no longer available. Use godot_list_instances to discover.'
        : 'No instance selected. Use godot_select_instance first.';
    }
    const instance = this.instanceMap.get(this.selectedId);
    if (!instance) {
      this.selectedId = null;
      return 'Selected instance no longer available. Use godot_list_instances to discover.';
    }

    this.inflightCount++;
    try {
      return await this.deps.sendToInstance(instance, toolName, args);
    } finally {
      this.inflightCount--;
      if (this.inflightCount === 0 && this.inflightZeroWaiters.size > 0) {
        const waiters = [...this.inflightZeroWaiters];
        this.inflightZeroWaiters.clear();
        for (const w of waiters) w();
      }
    }
  }

  /** Update the available instances list (e.g. after rediscovery). */
  updateInstances(instances: InstanceInfo[]): void {
    // 先记住被选中的那个(若它即将从清单里消失),供 getSelectionDiagnosis 区分「从没选过」。
    const gone = this.selectedId ? this.instanceMap.get(this.selectedId) ?? null : null;
    this.deps.instances = instances;
    this.rebuildMap();
    // If selected instance is gone, clear selection
    if (this.selectedId && !this.instanceMap.has(this.selectedId)) {
      this.selectedId = null;
      this.lostSelection = gone;
    }
  }
}

/** 报文里的实例条目:只带调用者选实例用得到的字段(pid、lastSeen 等内部信息不带)。 */
function brief(i: InstanceInfo): { id: string; projectName: string; projectPath: string; port: number } {
  return { id: i.id, projectName: i.projectName, projectPath: i.projectPath, port: i.port };
}

/** 路径比较用的归一:分隔符统一成正斜杠、去尾部分隔符;Windows 下不分大小写。 */
function normPath(p: string): string {
  const s = p.replace(/[\\/]+/g, '/').replace(/\/+$/, '');
  return process.platform === 'win32' ? s.toLowerCase() : s;
}

function samePath(a: string, b: string): boolean {
  return normPath(a) === normPath(b);
}

/** 没选上实例时的报文(2026-12-19,五仓库借鉴点定向深挖 第 10 条)。
 *
 * 此前线上只有一句 "No instance selected for dynamic routing."——没有实例清单,也没有下一步。
 * 现在区分两种情形并给出可执行的下一步:
 *  - `instances`:当前在册的实例(id、项目名、项目路径、端口);
 *  - `next_call`:只在候选唯一时给——① 原实例消失后同项目的新实例;② 调用参数里的
 *    `project_path` 唯一命中的实例;③ 从没选过且只有一个实例。候选不唯一时不猜(当前指针从不被
 *    隐式移动),改在 `suggestion` 里让调用者按清单选。
 *  - `godot_select_instance` 不在当前工具清单里时(`multi_instance` 组未启用,默认档位就是如此),
 *    `next_call` 改为先启用该组的 `manage_tools` 调用——否则推荐了一条调用者发不出去的调用。 */
export function buildNoSelectionResult(
  diagnosis: Exclude<SelectionDiagnosis, { state: 'selected' }>,
  instances: InstanceInfo[],
  opts: { selectVisible: boolean; toolArgs: Record<string, unknown> },
): ToolResult {
  const list = instances.map(brief);
  const message = diagnosis.state === 'lost'
    ? `Selected instance "${diagnosis.lost.projectName}" (${diagnosis.lost.id}) is no longer available.`
    : 'No instance selected.';

  let candidate: InstanceInfo | undefined;
  if (diagnosis.state === 'lost') {
    // 同项目的新实例只有唯一一个时才当候选;同项目起了多个时不替调用者选(与下面按 project_path 找的规则同口径)。
    const hits = instances.filter(i => samePath(i.projectPath, diagnosis.lost.projectPath));
    if (hits.length === 1) candidate = hits[0];
  }
  const requested = typeof opts.toolArgs.project_path === 'string' ? opts.toolArgs.project_path.trim() : '';
  if (!candidate && requested) {
    const hits = instances.filter(i => samePath(i.projectPath, requested));
    if (hits.length === 1) candidate = hits[0];
  }
  if (!candidate && diagnosis.state === 'none' && instances.length === 1) candidate = instances[0];

  let nextCall: NextCall | undefined;
  let suggestion: string;
  const roster = list.map(i => `${i.projectName}(id=${i.id})`).join('、');
  if (!candidate && list.length === 0) {
    suggestion = '没有已登记的实例。先启动另一个开了 GODOT_MCP_MULTI_INSTANCE=true 的 server 实例,或改用本地工具。';
  } else if (!candidate && !opts.selectVisible) {
    // 候选不唯一时同样要看 godot_select_instance 调不调得到:不在当前工具清单里就先启用 multi_instance 组,
    // 不能给一条调用方发不出去的下一步(2026-12-19 内置代码审查 Important-1)。
    nextCall = {
      tool: 'manage_tools',
      arguments: { action: 'activate', groups: ['multi_instance'] },
      reason: 'godot_select_instance 不在当前工具清单里(multi_instance 组未启用),先启用才能选实例。',
    };
    suggestion = `下一步:manage_tools(action="activate", groups=["multi_instance"]),再按项目选一个:godot_select_instance(instance_id="<id>")。可选:${roster}。`;
  } else if (!candidate) {
    suggestion = diagnosis.state === 'lost'
      ? `原实例已不在清单里。按项目重新选一个:godot_select_instance(instance_id="<id>")。可选:${roster}。`
      : `有 ${list.length} 个实例,按项目选一个:godot_select_instance(instance_id="<id>")。可选:${roster}。`;
  } else if (opts.selectVisible) {
    nextCall = {
      tool: 'godot_select_instance',
      arguments: { instance_id: candidate.id },
      reason: `选中 "${candidate.projectName}",再把刚才的调用重发一次。`,
    };
    suggestion = `下一步:godot_select_instance(instance_id="${candidate.id}")。`;
  } else {
    nextCall = {
      tool: 'manage_tools',
      arguments: { action: 'activate', groups: ['multi_instance'] },
      reason: 'godot_select_instance 不在当前工具清单里(multi_instance 组未启用),先启用才能选实例。',
    };
    suggestion = '下一步:manage_tools(action="activate", groups=["multi_instance"]),再 godot_select_instance。';
  }

  const payload = { ...opsError('INSTANCE_NOT_SELECTED', message, { suggestion, nextCall }), instances: list };
  return errorResult(JSON.stringify(payload, null, 2));
}

/** 实例切换进行中(route() 因排空保护没转发):瞬态错误,按契约带 retryable,提示稍后重发同一条调用。 */
export function buildSwitchInProgressResult(): ToolResult {
  return errorResult(JSON.stringify(opsError('BUSY', 'Instance switch in progress. The call was not forwarded.', {
    suggestion: '实例切换进行中(等在途请求排空,至多一个转发超时),稍后重发同一条调用即可;不用改参数。',
  })));
}
