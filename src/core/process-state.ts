/**
 * Process state management for Godot MCP Enhanced.
 *
 * C-04: Async state-mutating operations are serialized through `enqueueAsync`.
 * Reads are still direct (no queueing) since they're atomic in the Node.js
 * single-threaded model. This prevents race conditions when MCP clients
 * introduce parallel tool calls.
 */

import type { ChildProcess } from 'child_process';
import { spawn } from 'child_process';
import { resolve as pathResolve } from 'path';
import { StringDecoder } from 'string_decoder';
import { getLogger } from './logger.js';
import { killOrphanGodotProcesses as cleanupOrphanProcesses, resetOrphanScanTime } from './orphan-cleanup.js';

const isWin = process.platform === 'win32';

const MAX_OUTPUT_BUFFER_SIZE = 5000;
const MAX_SHORT_CONCURRENT = 3;

// ─── Cross-platform process termination ────────────────────────────────────

/** Kill process tree without blocking the event loop. Uses async spawn on Windows. */
export function forceKillTree(proc: ChildProcess, opts: { ignoreKilled?: boolean } = {}): void {
  // M-2(2026-10-22 审查): 兜底升级路径(ignoreKilled=true)不因 killed 标志短路——
  // SIGTERM 已发(proc.killed=true)但进程仍存活(信号被忽略/阻塞)时,必须仍能升级强杀。
  if (proc.killed && !opts.ignoreKilled) return;
  if (isWin) {
    try {
      const child = spawn('taskkill', ['/F', '/T', '/PID', String(proc.pid)], { stdio: 'ignore' });
      child.on('error', () => { proc.kill(); });
    } catch (err) {
      getLogger().debug('process-state', `taskkill failed, falling back to proc.kill: ${err}`);
      proc.kill();
    }
  } else {
    // P1.2: POSIX 对等 Windows taskkill /T — 先 pkill -P 杀直接子进程(Godot 可能
    // spawn 导入/资源工具子进程),再 kill 主进程。pkill 失败不阻断主进程 kill。
    if (proc.pid) {
      try {
        // P1: pkill may be absent (alpine w/o procps) → spawn emits an async
        // 'error' (ENOENT) that try/catch cannot intercept. Without a listener,
        // EventEmitter rethrows → uncaughtException → MCP server crash. SIGTERM
        // below is the unconditional fallback, so swallow pkill errors.
        const pk = spawn('pkill', ['-P', String(proc.pid)], { stdio: 'ignore' });
        pk.on('error', () => {});
      } catch (err) {
        getLogger().debug('process-state', `pkill failed, falling back to proc.kill: ${err}`);
      }
    }
    // M-2: 常规路径 SIGTERM;兜底升级路径(ignoreKilled)直接 SIGKILL——
    // 能走到这一步说明 SIGTERM 已被证明无效,再发一次同样信号没有意义。
    proc.kill(opts.ignoreKilled ? 'SIGKILL' : 'SIGTERM');
  }
}

/** 探测 PID 是否存活（signal 0，不发信号）。Task B3 起导出(stop_project 死实例 secret
 *  清理注入 bridge-client.cleanDeadInstanceSecrets 复用,勿另造同语义函数)。
 *  EPERM = 进程存在但无权限(≠不存在)——探活语义保守视为活,防 sweep/secret 清理把
 *  高权限存活进程误判死而清其 artifact(0.36.8 审查 Minor-1)。 */
export function isPidAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'EPERM') return true;
    return false;
  }
}

/**
 * 按 PID 杀进程树（与 forceKillTree 共享双平台语义，IMPORTANT-1）。
 * Windows taskkill /F /T 清整树；POSIX pkill -P 杀子进程 + SIGTERM 主进程
 * （Godot 可能 spawn 导入/资源子进程，对等 forceKillTree POSIX 分支）。
 * 导出仅为测试可测性（@internal）。
 */
export function killPidTree(pid: number): void {
  if (!pid) return;
  if (isWin) {
    try {
      const tk = spawn('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore' });
      tk.on('error', () => {});  // P1 先例：防 uncaughtException
    } catch { /* best effort */ }
  } else {
    try {
      const pk = spawn('pkill', ['-P', String(pid)], { stdio: 'ignore' });
      pk.on('error', () => {});  // P1 先例：pkill 缺失(alpine)防 uncaughtException
    } catch { /* best effort */ }
    try { process.kill(pid, 'SIGTERM'); } catch { /* best effort */ }
  }
}

/** Async kill: waits for 'close' event, with 5 s fallback. */
export function killProcess(proc: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    // F-5: 进程已自然退出(exitCode !== null)也立即 resolve,避免无谓等 5s timer
    if (proc.killed || proc.exitCode !== null) { resolve(); return; }
    let resolved = false;
    const done = () => { if (!resolved) { resolved = true; resolve(); } };
    const timer = setTimeout(() => {
      // M-2: 兜底升级——此时 SIGTERM 已发但进程未退,killed 标志为 true 不应阻断强杀
      forceKillTree(proc, { ignoreKilled: true });
      done();
    }, 5000);

    proc.on('close', () => {
      clearTimeout(timer);
      done();
    });
    proc.on('error', () => {
      clearTimeout(timer);
      done();
    });

    forceKillTree(proc);
  });
}

// ─── Module-level mutable state ─────────────────────────────────────────────
// Intentional design: module-scoped state accessed exclusively through the
// getter/setter functions below. This avoids class instantiation overhead
// while still providing encapsulation — consumers never touch these
// variables directly. Use resetState() for test isolation.
//
// ⚠️ CONCURRENCY / MULTI-INSTANCE LIMITATION (CR-3): The shared state below is
// shared across all callers within one MCP server process. In the default
// single-instance mode, acquireProcessSlot (serialized via enqueueAsync) plus
// the long-running lock implicitly bound cross-talk — a second run_project fails
// while the slot is busy, and short ops (query_scene_tree) are capped by
// acquireShortRunningSlot. setProjectDir / setRunningProcess are intentionally
// NOT enqueued: making them async would break all synchronous callers
// (ToolDispatcher, e2e tests). Residual risk is confined to:
//   (a) GODOT_MCP_MULTI_INSTANCE=true mixing local headless + remote instances,
//   (b) the window between long-lock release and the next setProjectDir.
// For true per-project isolation, run a separate MCP server process per project.
//
// ─── Per-project run sessions (设计 v3.1 §4.1) ──────────────────────────────
// 分桶语义:游戏进程/输出/快照/busy 按 project key 分桶存于 _sessions,兼容层
// 导出函数语义重定向到"活跃桶"。
// 活跃指针 = _projectDir(最近一次 run_project 写入;写入方收窄见设计 §4.7)。
// key='' 空桶 = 惰性兼容桶(无项目上下文时的读写落点;不进 listRunSessions、
// FIFO 可逐出;首次 setProjectDir(X) 后由惰性空桶重绑/废弃接管,设计 §4.1)。

export type RunSessionStatus = 'starting' | 'running' | 'stopping' | 'exited' | 'exited_early' | 'errored';

export interface RunSession {
  proc: ChildProcess | null;
  status: RunSessionStatus;
  outputBuffer: string[];
  lastFinishedRunOutput: string[];
  processStartTime: number;
  busy: boolean;
  busyOwner: string;
  busySince: number;
  displayPath: string;   // 显示用原始路径(key 仅供索引)
  preview: boolean;      // 内存治理二期 Task 1:preview 会话标记(用户在看的窗口,IdleTimer 空闲回收豁免;run_project 建桶处落值)
  lastPokeAt: number;    // 内存治理二期 Task 1:最近一次 bridge 交互时间戳(空闲回收计时锚;spawn 本身不算交互,建桶时初始化为起点)
}

function newSession(displayPath: string): RunSession {
  // 惰性空桶钉死语义(设计 §4.1):status='exited'——不占 MAX_SESSIONS isAlive 名额、进 FIFO 可逐出
  return { proc: null, status: 'exited', outputBuffer: [], lastFinishedRunOutput: [],
            processStartTime: 0, busy: false, busyOwner: '', busySince: 0, displayPath,
            preview: false, lastPokeAt: 0 };
}

let _sessions = new Map<string, RunSession>();
let _exitedSessionOrder: string[] = [];   // 已结束桶 FIFO(逐出最旧;登记于 setRunningProcess(null),逐出消费后续任务接入)
let _projectDir = '';                     // 语义升级:活跃项目(最近一次 run_project)

// Short-running counter: query_scene_tree / inspect_node (seconds-level operations)
let _shortRunningCount = 0;

// 仅长生命周期 / 可能挂起的 Godot 进程注册（崩溃残留或 close 时机错位需 orphan 兜底）：
//   - run_project（runtime.ts:224，长生命周期游戏进程）
//   - gdscript-executor spawn（B-T4，原 only-run-project 致挂起脚本 + close → 孤儿无兜底）
// launch_editor 不注册（detached 编辑器，用户有意长期运行）。
// Task 2 归属化(设计 §4.1):Set<number> → Map<number, projectKey>——orphan 清理链(§4.4)按
// 桶归属排除全部活进程,防周期扫描误杀非活跃窗口;projectKey 缺省 ''(未归属,兼容旧调用)。
let _spawnedGodotPids = new Map<number, string>();

/** 记录本会话 spawn 的需要 orphan 兜底的 Godot 进程 PID(可选归属 project key)。 */
export function registerSpawnedGodotPid(pid: number, projectKey?: string): void {
  if (pid && pid > 0) _spawnedGodotPids.set(pid, projectKey ?? '');
}

/** 进程正常退出时移除（主动清理，避免集合累积死 PID）。 */
export function unregisterSpawnedGodotPid(pid: number): void {
  _spawnedGodotPids.delete(pid);
}

/** 测试用：读取当前 pid 集合(兼容层:返回 pid 数组,归属信息经 orphan ctx 内部消费)。 */
export function getSpawnedGodotPids(): number[] {
  return Array.from(_spawnedGodotPids.keys());
}

// ─── Per-project key normalization & lazy session access(设计 §4.1)─────────

/** 项目 key 归一化(设计 §4.1):resolve + win 下 lowercase;仅供 Map 索引。 */
export function normalizeProjectKey(p: string): string {
  const r = pathResolve(p);
  return process.platform === 'win32' ? r.toLowerCase() : r;
}

/** 活跃桶 key:活跃指针非空时归一化,否则 ''(惰性兼容桶)。 */
export function activeKey(): string {
  return _projectDir ? normalizeProjectKey(_projectDir) : '';
}

/** 惰性获取/创建活跃桶(硬性实现要求,设计 §4.1——77 个现有用例依赖此语义)。 */
export function getOrCreateSession(key: string): RunSession {
  let s = _sessions.get(key);
  if (!s) {
    s = newSession(key ? key : _projectDir);
    if (key) s.displayPath = key;  // displayPath 首次用 key,后续 setProjectDir/setRunSessionProc 刷新
    _sessions.set(key, s);
  }
  return s;
}

// ─── Per-key run session API(设计 §4.2,Task 2)─────────────────────────────
// 跨项目路径的状态操作(供 runtime.ts 守卫总纲使用):均为 per-key 状态操作,
// 非依赖注入 setter,不违反 AGENTS.md「禁止新增模块级 setter 注入点」。

/** 谓词(设计 §4.1,Supervisor 模式):isAlive=starting/running/stopping(canSignal 同集)。
 *  导出供 Web GUI 项目面板等运行时消费方复用(Web GUI spec 2026-09-15 Task 1)。 */
export function isAliveStatus(st: RunSessionStatus): boolean {
  return st === 'starting' || st === 'running' || st === 'stopping';
}

/** 谓词:ended 态(exited/exited_early/errored)——桶保留可查,进 FIFO 可逐出。 */
function isEndedStatus(st: RunSessionStatus): boolean {
  return st === 'exited' || st === 'exited_early' || st === 'errored';
}

/** 桶转 alive 态时摘除 FIFO 残留条目(审查 I-1):ended 后重跑同 key,order 里的
 *  残留条目指向的桶已回 alive,不再是合法逐出候选——不摘除会被 shift 误删。 */
function removeFromExitedOrder(key: string): void {
  const i = _exitedSessionOrder.indexOf(key);
  if (i !== -1) _exitedSessionOrder.splice(i, 1);
}

/** 桶进入 ended 态时登记 FIFO(同 key 重复结束移到队尾,防重复条目)并按需逐出。 */
function markEndedAndEvict(key: string): void {
  removeFromExitedOrder(key);
  _exitedSessionOrder.push(key);
  evictExitedIfNeeded();
}

/** 已结束桶上限 FIFO 逐出(设计 §4.1:默认 16,GODOT_MCP_MAX_FINISHED_SESSIONS 每调用读取;
 *  活跃桶永不逐出;审查 I-1 兜底:shift 后校验目标确为 ended 态桶才 delete——alive 桶或
 *  Map 已无此桶(重绑残留 '',Task 1 交接点 1)跳过删除,不回塞数组,继续 shift 下一个
 *  直到满足上限或循环完)。 */
function evictExitedIfNeeded(): void {
  const max = Math.max(1, Number(process.env.GODOT_MCP_MAX_FINISHED_SESSIONS) || 16);
  while (_exitedSessionOrder.length > max) {
    const oldest = _exitedSessionOrder.shift();
    if (oldest === undefined || oldest === activeKey()) continue;
    const s = _sessions.get(oldest);
    if (s !== undefined && isEndedStatus(s.status)) _sessions.delete(oldest);
  }
}

/** per-key 路径的快照挪移 + 进程结束态判定(设计 §4.1):
 *  非空输出 → 挪入快照并按 2s 阈值判 exited_early/exited;无输出且曾运行(startTime>0)→ exited。
 *  已是 ended 态(markSessionExited 先行的权威判定,含 errored)不覆盖——防 close 链中
 *  markSessionExited → clearRunSession 的 errored 被 stash 冲掉。 */
function stashToSnapshot(key: string, s: RunSession): void {
  if (s.outputBuffer.length > 0) {
    if (!isEndedStatus(s.status)) {
      const early = s.processStartTime > 0 && Date.now() - s.processStartTime < 2_000;
      s.status = early ? 'exited_early' : 'exited';
      markEndedAndEvict(key);
    }
    s.lastFinishedRunOutput = s.outputBuffer.slice(-MAX_OUTPUT_BUFFER_SIZE);
    s.outputBuffer = [];
  } else if (!isEndedStatus(s.status) && s.processStartTime > 0) {
    s.status = 'exited';
    markEndedAndEvict(key);
  }
}

/** 读取指定项目桶(缺省=活跃桶);未创建/已逐出返回 undefined。 */
export function getSession(projectPath?: string): RunSession | undefined {
  const key = projectPath === undefined ? activeKey() : normalizeProjectKey(projectPath);
  return _sessions.get(key);
}

/** 会话清单(设计 §4.1:'' 空桶不进列表;pid 无进程时为 null)。 */
export function listRunSessions(): Array<{ projectPath: string; displayPath: string; status: RunSessionStatus; pid: number | null }> {
  const out: Array<{ projectPath: string; displayPath: string; status: RunSessionStatus; pid: number | null }> = [];
  for (const [key, s] of _sessions) {
    if (key === '') continue;   // '' 空桶不进列表(设计 §4.1)
    out.push({ projectPath: key, displayPath: s.displayPath, status: s.status, pid: s.proc?.pid ?? null });
  }
  return out;
}

/** 会话详单(Web GUI §3.3.2):白名单字段序列化,proc 不外泄;直接遍历 _sessions
 *  (同 listRunSessions 模式),禁止 getOrCreateSession——读路径不得建桶污染 FIFO 语义。 */
export interface RunSessionDetailed {
  projectPath: string;
  displayPath: string;
  status: RunSessionStatus;
  pid: number | null;
  processStartTime: number;
  busy: boolean;
  busyOwner: string;
  busySince: number;
  /** 两态输出行数:运行中=outputBuffer.length,已结束=lastFinishedRunOutput.length */
  outputLines: number;
}

export function listRunSessionsDetailed(): RunSessionDetailed[] {
  const out: RunSessionDetailed[] = [];
  for (const [key, s] of _sessions) {
    if (key === '') continue;   // '' 空桶不进列表(同 listRunSessions)
    const ended = isEndedStatus(s.status);
    out.push({
      projectPath: key,
      displayPath: s.displayPath,
      status: s.status,
      pid: s.proc?.pid ?? null,
      processStartTime: s.processStartTime,
      busy: s.busy,
      busyOwner: s.busyOwner,
      busySince: s.busySince,
      outputLines: ended ? s.lastFinishedRunOutput.length : s.outputBuffer.length,
    });
  }
  return out;
}

/** 指定桶的进程(守卫身份校验用:getRunSessionProc(key) === proc)。 */
export function getRunSessionProc(projectPath: string): ChildProcess | null {
  return _sessions.get(normalizeProjectKey(projectPath))?.proc ?? null;
}

/** 面板清理(2026-09-14 批准设计):移除 ended 态桶(alive 拒绝);直接操作
 *  _sessions + FIFO 摘除。activeKey 桶删除无特殊限制——活跃指针是路径字符串,
 *  桶删了下次 setProjectDir 重建。 */
export function removeRunSession(projectPath: string): { ok: boolean; reason?: 'alive' | 'not_found' } {
  const key = normalizeProjectKey(projectPath);
  const s = _sessions.get(key);
  if (!s) return { ok: false, reason: 'not_found' };
  if (isAliveStatus(s.status)) return { ok: false, reason: 'alive' };   // 不动桶
  _sessions.delete(key);
  removeFromExitedOrder(key);
  return { ok: true };
}

/** 按 key 写入 proc(设计 §4.2 C-1):forceKillTree 仅针对**该桶**旧 proc,绝不碰活跃桶
 *  或其他桶——run_project 主流程必须用本函数,不得用活跃桶语义的 setRunningProcess。 */
export function setRunSessionProc(projectPath: string, proc: ChildProcess | null, skipBusyCheck?: boolean): void {
  const key = normalizeProjectKey(projectPath);
  const s = getOrCreateSession(key);
  if (s.displayPath === key) s.displayPath = projectPath;   // Task 1 交接点 2:首次用原始写法刷新
  if (!skipBusyCheck && s.busy) {
    throw new Error('Cannot replace process while another operation is using it');
  }
  if (s.proc && !s.proc.killed && proc !== s.proc) {
    forceKillTree(s.proc);
  }
  s.proc = proc;
  if (proc) {
    s.status = 'running';
    s.processStartTime = Date.now();
    // 内存治理二期 Task 1:新一轮 run 开始,空闲钟以建桶时刻为起点(spawn 不算交互——
    // 0 交互 15min 照收;此后 bridge 交互经 pokeRunSession 刷新)。
    s.lastPokeAt = Date.now();
    removeFromExitedOrder(key);   // 审查 I-1:桶回 alive,摘除 FIFO 残留(重跑 ended 项目场景)
  } else {
    // status 仍为旧值(running/stopping 等)→ stashToSnapshot 内完整 early/exited 判定
    stashToSnapshot(key, s);
  }
}

/** 按 key 释放 busy(设计 §4.2 C-1):主流程 busy 释放显式传 key,不落活跃桶。 */
export function releaseRunSessionBusy(projectPath: string): void {
  const s = _sessions.get(normalizeProjectKey(projectPath));
  if (s) { s.busy = false; s.busyOwner = ''; s.busySince = 0; }
}

/** 刷新会话空闲钟(内存治理二期 Task 1):bridge 交互(query/input/screenshot,统一漏斗
 *  sendToBridge)成功后由 bridge-client 调用;桶不存在时 no-op(非 run_project 会话的
 *  bridge 调用,读路径不建桶)。 */
export function pokeRunSession(projectPath: string): void {
  const s = _sessions.get(normalizeProjectKey(projectPath));
  if (s) s.lastPokeAt = Date.now();
}

/** 清 X 桶的 proc/busy/快照挪移(守卫体内动作用;不杀进程——killProcess 由调用方负责,
 *  活跃指针不转移,设计 §5:被清桶保持可查询)。 */
export function clearRunSession(projectPath: string): void {
  const key = normalizeProjectKey(projectPath);
  const s = _sessions.get(key);
  if (!s) return;
  s.busy = false; s.busyOwner = ''; s.busySince = 0;
  if (s.proc) { s.proc = null; }
  stashToSnapshot(key, s);
  s.processStartTime = 0;
}

/** killProcess 前设 stopping 态(仅 running/starting 可转;ended 态不动)。 */
export function markSessionStopping(projectPath: string): void {
  const s = _sessions.get(normalizeProjectKey(projectPath));
  if (s && (s.status === 'running' || s.status === 'starting')) s.status = 'stopping';
}

/** 直接设置桶状态(spawn 失败终态 'errored' 等);转 ended 态时登记 FIFO;
 *  转 alive 态时摘除 FIFO 残留(审查 I-1)。 */
export function setSessionStatus(projectPath: string, status: RunSessionStatus): void {
  const key = normalizeProjectKey(projectPath);
  const s = getOrCreateSession(key);
  s.status = status;
  if (isAliveStatus(status)) removeFromExitedOrder(key);
  if (isEndedStatus(status)) markEndedAndEvict(key);
}

/** close 判定(设计 §4.1 状态机,权威入口):2s 内退出=exited_early 优先于 code 判定;
 *  2s 外 code≠0=errored;否则 exited。不创建桶(未知桶 no-op)。
 *  stopping 态例外(2026-10-01 真机验证 NIT-3):markSessionStopping 已置的会话是
 *  用户主动停止(面板 stop / MCP stop_project / run 定时器),被 kill 的退出码非零
 *  (Windows taskkill /F → 1)是请求的正常终点——统一归 exited,不算 errored。 */
export function markSessionExited(projectPath: string, exitCode: number | null): void {
  const key = normalizeProjectKey(projectPath);
  const s = _sessions.get(key);
  if (!s) return;
  if (s.status === 'stopping') {
    s.status = 'exited';
    markEndedAndEvict(key);
    return;
  }
  const early = s.processStartTime > 0 && Date.now() - s.processStartTime < 2_000;
  s.status = early ? 'exited_early' : (exitCode !== null && exitCode !== 0 ? 'errored' : 'exited');
  markEndedAndEvict(key);
}

/** orphan 清理链排除集合(设计 §4.4):全部桶内活进程——判据为"有管理中的 proc 对象"
 *  (未 killed 且未退出),不做系统级 pid 探测(orphan 第一层自会 isPidAlive)。 */
export function getActiveRunPids(): number[] {
  const out: number[] = [];
  for (const s of _sessions.values()) {
    const p = s.proc;
    if (p?.pid && !p.killed && p.exitCode == null) out.push(p.pid);
  }
  return out;
}

/** 杀全部桶活进程并清桶(GodotServer.close 用)。
 *  内存治理二期 Task 4(spec §L0,2026-11-22 审查 Important-3 裁定):**存活的 preview
 *  会话跳过**——回收范围收窄为「全部本 server spawn 的非 preview 会话」。preview
 *  (run_project preview=true / 面板拉起即看)是用户正在看的窗口,用户关窗即结束,
 *  由用户接管不算孤儿。这改变一期 Task 3 §5「不留孤儿」口径的边界:仅 preview 会话
 *  不再无条件回收;非 preview 会话语义不变(杀+清桶)。已退出的 preview 桶(proc 已
 *  killed/空)照常走快照收尾——豁免只针对「存活窗口」。 */
export async function killAllRunSessions(): Promise<void> {
  for (const [key, s] of _sessions) {
    if (s.preview && s.proc && !s.proc.killed) continue;   // 存活 preview:用户接管,整桶跳过
    if (s.proc && !s.proc.killed) {
      s.status = 'stopping';
      await killProcess(s.proc);
    }
    s.proc = null;
    s.busy = false; s.busyOwner = ''; s.busySince = 0;
    stashToSnapshot(key, s);
    s.processStartTime = 0;
  }
}

/** 运行中上限检查(设计 §4.1:GODOT_MCP_MAX_SESSIONS 每调用读取,默认 4;同项目覆盖
 *  不算新增名额;溢出拒绝并附在跑会话清单,提示先 stop——不自动逐出运行中进程)。 */
export function ensureSessionCapacity(projectPath: string): void {
  const max = Math.max(1, Number(process.env.GODOT_MCP_MAX_SESSIONS) || 4);
  const alive = listRunSessions().filter(x => isAliveStatus(x.status));
  const key = normalizeProjectKey(projectPath);
  const alreadyRunning = alive.some(x => x.projectPath === key);
  if (!alreadyRunning && alive.length >= max) {
    throw new Error(
      `GODOT_MCP_MAX_SESSIONS (${max}) reached. Sessions running: ${alive.map(x => x.displayPath).join(', ')}. Use stop_project first.`,
    );
  }
}

// ─── C-04: Async queue for serializing state mutations ────────────────────────
let _queueTail: Promise<void> = Promise.resolve();

/** Serialize an async state-mutating operation. Ensures only one async mutation
 *  is in-flight at a time. Supports returning a value from the serialized function. */
function enqueueAsync<T>(fn: () => (Promise<T> | T)): Promise<T> {
  let resolve!: (value: void) => void;
  const prev = _queueTail;
  _queueTail = new Promise<void>((r) => { resolve = r; });
  return prev
    .then(() => fn())
    .then(
      (result) => { resolve(); return result; },
      (err) => { resolve(); throw err; },
    );
}

// ─── Long-running process lock ──────────────────────────────────────────────

export function isProcessBusy(): boolean {
  return getOrCreateSession(activeKey()).busy;
}

/**
 * Acquire the long-running process slot through the async serialization queue.
 * Serialized via enqueueAsync to prevent race conditions when MCP clients
 * issue parallel tool calls (e.g. run_project + execute_gdscript simultaneously).
 * Returns true if acquired, false if slot is busy.
 * Task 2 加可选 projectPath(设计 §4.2):显式传参时锁**目标桶**——run_project 现状顺序是
 * acquire 先于 setProjectDir,按活跃桶锁会锁错桶;缺省仍锁活跃桶(兼容层)。
 */
export async function acquireProcessSlot(owner: string = '', projectPath?: string): Promise<boolean> {
  const key = projectPath !== undefined ? normalizeProjectKey(projectPath) : activeKey();
  return enqueueAsync(() => {
    // 临界区保持同步(禁 await,设计 §4.2 M-4);数据源=目标桶字段
    const s = getOrCreateSession(key);
    if (s.busy) {
      // I-06: 即时检查进程存活 — 仅在进程对象已注册时才检查
      if (s.proc && (s.proc.killed || s.proc.exitCode !== null)) {
        getLogger().warn('process-state', `Process slot held by "${s.busyOwner}", process dead — auto-releasing`);
        s.busy = false;
        s.busyOwner = '';
        s.busySince = 0;
      } else if (s.busySince > 0 && Date.now() - s.busySince > 300_000) {
        const processDead = !s.proc || s.proc.killed || s.proc.exitCode !== null;
        if (processDead) {
          getLogger().warn('process-state', `Process slot held by "${s.busyOwner}" for >5min, process dead — auto-releasing`);
          s.busy = false;
          s.busyOwner = '';
          s.busySince = 0;
        } else {
          getLogger().warn('process-state', `Process slot held by "${s.busyOwner}" for >5min, process still alive — not releasing`);
        }
      }
      if (s.busy) return false;
    }
    s.busy = true;
    s.busyOwner = owner;
    s.busySince = Date.now();
    return true;
  });
}

export function setProcessBusy(busy: boolean): void {
  const s = getOrCreateSession(activeKey());
  s.busy = busy;
  if (!busy) {
    s.busyOwner = '';
    s.busySince = 0;
  }
}

/** Get info about what is currently holding the long-running lock. */
export function getBusyInfo(): { owner: string; startTime: number; projectDir: string } {
  const s = getOrCreateSession(activeKey());
  return { owner: s.busyOwner, startTime: s.processStartTime, projectDir: _projectDir };
}

/** Build a user-friendly error message when the long-running slot is occupied.
 *  Task 2 加可选 targetKey(设计 §4.2 M-1):多桶同时 busy 时报**目标桶**的持锁信息
 *  (owner/时长/项目路径取自该桶);缺省报活跃桶(兼容层)。
 *  审查 M-2:错误消息构建属读路径,改 getSession 读侧不创建桶(getOrCreateSession 会把
 *  未知 key 惰性建成空桶);目标桶不存在时回落活跃桶,仍无 busy 桶 → 空串。 */
export function buildBusyErrorMessage(targetKey?: string): string {
  // 审查 M-2:错误消息构建属读路径,改 getSession 读侧不创建桶(getOrCreateSession 会把
  // 未知 key 惰性建成空桶);目标桶不存在时回落活跃桶(getSession() 缺省语义,空活跃
  // 指针下正确落到 '' 惰性桶而非 cwd),仍无 busy 桶 → 空串。
  const s = (targetKey !== undefined ? getSession(targetKey) : undefined) ?? getSession();
  if (!s || !s.busy) return '';

  const details: string[] = [];
  if (s.processStartTime > 0) {
    const elapsed = Math.round((Date.now() - s.processStartTime) / 1000);
    details.push(`running for ${elapsed}s`);
  }
  if (s.displayPath) {
    details.push(`project: ${s.displayPath}`);
  }

  let msg = 'Error: another Godot process is running';
  if (s.busyOwner) {
    msg += ` (started by ${s.busyOwner}`;
    if (details.length > 0) msg += ', ' + details.join(', ');
    msg += ')';
  } else if (details.length > 0) {
    msg += ' (' + details.join(', ') + ')';
  }
  return msg + '. Use stop_project to release it.';
}

// ─── Short-running process lock ─────────────────────────────────────────────

export function acquireShortRunningSlot(): boolean {
  if (_shortRunningCount >= MAX_SHORT_CONCURRENT) return false;
  _shortRunningCount++;
  return true;
}

export function releaseShortRunningSlot(): void {
  _shortRunningCount = Math.max(0, _shortRunningCount - 1);
}

export function getShortRunningCount(): number {
  return _shortRunningCount;
}

// ─── Running process management(兼容层:语义重定向活跃桶,签名不变)─────────

export function getRunningProcess(): ChildProcess | null {
  return getOrCreateSession(activeKey()).proc;
}

export function setRunningProcess(proc: ChildProcess | null, skipBusyCheck = false): void {
  const s = getOrCreateSession(activeKey());
  if (!skipBusyCheck && s.busy && proc !== null) {
    throw new Error('Cannot replace process while another operation is using it');
  }
  // Clearing the process always clears busy state
  if (proc === null) {
    if (s.busy) {
      getLogger().debug('process-state', `setRunningProcess(null) called while process is busy (owner: ${s.busyOwner || '(unknown)'}). This bypasses acquire/release semantics.`);
    }
    s.busy = false;
    s.busyOwner = '';
    s.busySince = 0;
  }
  // forceKillTree 段保持"活跃桶旧 proc"语义(Task 2 加 per-key API setRunSessionProc 后 runtime.ts 停用本函数)
  if (s.proc && !s.proc.killed && proc !== s.proc) {
    forceKillTree(s.proc);
  }
  s.proc = proc;
  if (!proc) {
    // 该桶运行结束:快照挪入本桶 + 登记 FIFO(设计 §4.1 已结束桶序,逐出消费后续任务接入)
    stashOutputBuffer(s);
    s.outputBuffer = [];
    s.processStartTime = 0;
    const key = activeKey();
    if (!_exitedSessionOrder.includes(key)) _exitedSessionOrder.push(key);
  }
}

export function getOutputBuffer(): string[] {
  return getOrCreateSession(activeKey()).outputBuffer;
}

export function appendOutput(lines: string[], projectKey?: string): void {
  const s = getOrCreateSession(projectKey ?? activeKey());
  s.outputBuffer.push(...lines);
  if (s.outputBuffer.length > MAX_OUTPUT_BUFFER_SIZE) {
    s.outputBuffer = s.outputBuffer.slice(-MAX_OUTPUT_BUFFER_SIZE);
  }
}

/** 子进程输出流 → 按行回调(2026-12-20,第五轮审查 L-2)。
 *
 *  runtime 此前逐块 `toString().split('\n')` 进桶:多字节字符跨块时解成替换符,一行被拆到两个块里
 *  会记成两行(报错行被截成 "SCRIPT ERROR: ...: " 一截,后半句成了普通的 print)。这里按 UTF-8 字符流
 *  解码,攒住还没收到换行的尾巴;`flush()` 把最后一行送出去(输出以换行结尾时送出的是空串,与对
 *  整段输出 `split('\n')` 的结果一致),之后重复 flush 或 push 都无效果。没收到过任何数据的流,
 *  flush 时不送任何行(逐块 split 时零块零行;否则零输出的进程结束后,快照里会多出空行)。
 *  测试替身可能直接发字符串,原样接。 */
export function createOutputLineFeeder(onLine: (line: string) => void): { push: (d: Buffer | string) => void; flush: () => void } {
  const decoder = new StringDecoder('utf8');
  let pending = '';
  let flushed = false;
  let received = false;
  const emitCompleteLines = (): void => {
    let start = 0;
    let nl = pending.indexOf('\n', start);
    if (nl === -1) return;
    while (nl !== -1) {
      onLine(pending.slice(start, nl));
      start = nl + 1;
      nl = pending.indexOf('\n', start);
    }
    pending = pending.slice(start);
  };
  return {
    push: (d) => {
      if (flushed) return;
      received = true;
      pending += typeof d === 'string' ? d : decoder.write(d);
      emitCompleteLines();
    },
    flush: () => {
      if (flushed) return;
      flushed = true;
      if (!received) return;
      pending += decoder.end();
      emitCompleteLines();
      onLine(pending);
      pending = '';
    },
  };
}

export function clearOutputBuffer(projectKey?: string): void {
  const s = getOrCreateSession(projectKey ?? activeKey());
  stashOutputBuffer(s);
  s.outputBuffer = [];
}

/** B-1 修复(2026-09-13 预览模式设计,分桶版):桶输出缓冲被清空前,非空内容
 *  挪入该桶最近结束运行快照(move 语义;空清空不覆盖旧快照——换窗时序下
 *  close handler 先存,run_project 开头的 clearOutputBuffer 时 buffer 已空,
 *  不能把刚存的快照冲掉)。@internal */
function stashOutputBuffer(s: RunSession): void {
  if (s.outputBuffer.length > 0) {
    s.lastFinishedRunOutput = s.outputBuffer.slice(-MAX_OUTPUT_BUFFER_SIZE);
  }
}

/** 最近一次已结束运行会话的输出快照(活跃桶;get_debug_output 在当前缓冲为
 *  空且无运行进程时回落读取)。 */
export function getLastFinishedRunOutput(): string[] {
  return getOrCreateSession(activeKey()).lastFinishedRunOutput;
}

export function setOutputBuffer(buf: string[], key?: string): void {
  getOrCreateSession(key ?? activeKey()).outputBuffer = buf;
}

export function getProcessStartTime(): number {
  return getOrCreateSession(activeKey()).processStartTime;
}

export function setProcessStartTime(t: number, key?: string): void {
  getOrCreateSession(key ?? activeKey()).processStartTime = t;
}

export function getProjectDir(): string {
  return _projectDir;
}

export function setProjectDir(d: string): void {
  const oldKey = activeKey();
  _projectDir = d;
  const newKey = activeKey();
  if (newKey === oldKey) {
    const existing = _sessions.get(newKey);
    if (existing) existing.displayPath = d;
    return;
  }
  const existing = _sessions.get(newKey);
  if (existing) {
    existing.displayPath = d;  // 已有桶:仅刷新显示路径,不覆盖该桶既有数据
    return;
  }
  const old = _sessions.get(oldKey);
  // 惰性空桶跟随重绑(兼容层,设计 §4.1 惰性创建的补全):单例时代 setProjectDir
  // 只换目录标签、状态全保留;分桶后,从未承载真实运行(proc=null/无输出/无快照)的
  // 惰性空桶里的状态(startTime/busy 等"无项目上下文"写入)随活跃声明归属新项目。
  // 已承载真实运行数据的桶(有 proc/输出/快照)不迁移,留在 Map 中等待 FIFO 逐出。
  if (old && old.proc === null && old.status === 'exited'
    && old.outputBuffer.length === 0 && old.lastFinishedRunOutput.length === 0) {
    _sessions.delete(oldKey);
    old.displayPath = d;
    _sessions.set(newKey, old);
  } else {
    _sessions.set(newKey, newSession(d));
  }
}

/** Reset all module-level state — for test isolation. */
export function resetState(): void {
  _sessions = new Map();
  _exitedSessionOrder = [];
  _projectDir = '';
  _shortRunningCount = 0;
  _spawnedGodotPids = new Map();
  _queueTail = Promise.resolve();
  resetOrphanScanTime();
}

// Export async queue for consumers that need serialized async operations (e.g. killProcess)
export { enqueueAsync };

// P2-4: killOrphanGodotProcesses 薄包装(逻辑移至 orphan-cleanup.ts,ctx 注入破循环)。
// importer 签名不变(仍 ps.killOrphanGodotProcesses(projectDir, options))。
// Task 2(设计 §4.4):排除集合从"活跃桶单 pid"改为 activePids=全部桶内活进程,
// 防周期 orphan 扫描误杀非活跃窗口;spawnedPids 同步为归属化 Map。
export async function killOrphanGodotProcesses(
  projectDir?: string,
  options?: { fullSystemScan?: boolean },
): Promise<number> {
  return cleanupOrphanProcesses(
    {
      spawnedPids: _spawnedGodotPids,
      activePids: getActiveRunPids(),
      isPidAlive,
      killPidTree,
    },
    projectDir,
    options,
  );
}

