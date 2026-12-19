// src/core/port-listener-owner.ts
// 明文降级前的对端归属核验(2026-12-07)。
//
// editor / bridge 握手为兼容旧版插件保留了"明文 auth"降级通道:对端只要对 auth_begin 回一个
// JSON-RPC error(或回不含 challenge 的 result),TS 侧就改发明文 secret——两处握手注释自述的
// [已知残余面]。本模块在"决定发明文"之前回答一个问题:端口上的监听进程是否属于当前 OS 用户。
//
//   self    确认是当前用户的进程 → 允许降级(旧插件兼容不受影响)
//   other   监听进程属于别的用户 → 拒绝降级
//   unknown 查不到 / 工具缺失 / 超时 / 输出不认识 → 一律按"不可核验"处理(fail-closed)
//
// 局限(如实声明):
// 1) 同一用户下的其他工具(比如别的 MCP bridge 占了 9090)仍会通过核验;这里收窄的是"其他用户的
//    本机进程"这一面。要彻底关闭明文降级,用 GODOT_MCP_EDITOR_REQUIRE_CR_AUTH /
//    GODOT_MCP_BRIDGE_REQUIRE_CR_AUTH=true。
// 2) macOS 非 root 下 `lsof -Fpun` 只看得到当前用户进程,因此要求至少有一条监听记录精确绑定在
//    127.0.0.1:<port> 或 [::1]:<port>(无 SO_REUSEPORT 时其他用户无法重复绑定同一精确回环地址);
//    仅绑定通配地址(*:<port> / 0.0.0.0:<port>)时保守判 unknown(防他用户抢绑精确回环地址)。
//
// 只产出三态结论,不抛错。与 src/web-gui/server.ts 的端口归属探测同类但各自独立:
// 那边只取 pid 供 kill 前比对,这边要的是"属主是不是我"。

import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** 拒绝明文降级时挂在错误上的 code(EditorConnection 与 bridge-client 共用)。 */
export const PEER_UNVERIFIED = 'PEER_UNVERIFIED';

export type ListenerOwner = 'self' | 'other' | 'unknown';

/** 子进程执行结果:失败(报错/超时/工具缺失)统一 ok=false,不抛错。 */
export interface CommandOutcome {
  ok: boolean;
  stdout: string;
}

export type CommandRunner = (file: string, args: string[], timeoutMs: number) => Promise<CommandOutcome>;

/** 单次查询的上限。只在降级决策点调用(每次握手至多一次),不频繁。 */
const DEFAULT_PROBE_TIMEOUT_MS = 8_000;

/** 探测超时的上限。归属核验发生在明文降级路径上,建连与认证超时都不管它(EditorConnection 在 ws 打开时
 *  就清掉了连接定时器,bridge-client 在建连之前 await 核验),这里不留封顶的话,环境变量误设一个很大的值
 *  会让单次查询等到没有边际——封顶的是单次查询而不是整条连接——Linux 回落路径是 ss 一次加每个 pid 一次 ps 合计可达数倍。 */
const MAX_PROBE_TIMEOUT_MS = 60_000;

/** 探测超时:GODOT_MCP_PEER_OWNER_PROBE_TIMEOUT_MS(正整数毫秒)优先,未设或非法回落默认、超过上限按上限;每次调用时读。
 *  空闲的 Windows 上一次探测约 2~3 秒,默认值余量不到 3 倍;机器重负载时 PowerShell 冷启动加 CIM 查询可能
 *  超过 8 秒——超时按 unknown 处理(fail-closed),旧版插件 / bridge 的明文降级随之被拒(PEER_UNVERIFIED)。 */
function probeTimeoutMs(): number {
  const n = Number(process.env.GODOT_MCP_PEER_OWNER_PROBE_TIMEOUT_MS);
  if (!Number.isInteger(n) || n <= 0) return DEFAULT_PROBE_TIMEOUT_MS;
  return Math.min(n, MAX_PROBE_TIMEOUT_MS);
}

/** probeListenerOwner 不注入 runner 时用的默认通道。导出仅供测试(2026-12-19 推送后审查补测)。 */
export const execCommand: CommandRunner = (file, args, timeoutMs) =>
  new Promise((resolve) => {
    try {
      execFile(file, args, { timeout: timeoutMs, windowsHide: true, encoding: 'utf-8' }, (err, stdout) => {
        resolve({ ok: !err, stdout: String(stdout ?? '') });
      });
    } catch {
      resolve({ ok: false, stdout: '' });
    }
  });

/** 端口来自配置/注册表,不当作可信输入:先校验是整数再进命令行。 */
function isValidPort(port: number): boolean {
  return Number.isInteger(port) && port > 0 && port <= 65535;
}

// ─── Windows ────────────────────────────────────────────────────────────────

/** 走系统目录的绝对路径,不经 PATH 解析。 */
function windowsPowerShellPath(): string {
  const root = process.env.SystemRoot ?? process.env.windir;
  return root ? join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : 'powershell.exe';
}

/**
 * 一条 PowerShell 判完,只输出一行 self/other/unknown:
 * 1) 合并 `netstat -ano -p TCP` 与 `netstat -ano -p TCPv6` 取"监听在本端口"的 pid(约 0.1s;
 *    Get-NetTCPConnection 查同样信息要 1.8s)。Windows 下 `-p TCP` 仅返回 IPv4(0 行 IPv6),
 *    必须同时合并 `-p TCPv6`,否则纯 IPv6 监听会被漏检、双栈劫持场景也会漏掉 IPv6 监听者。
 *    只认外部地址为 0.0.0.0:0 / [::]:0 的行——这是监听套接字独有的形态,且是纯数字格式。
 *    不能按列数解析,也不能匹配 LISTENING:非英文系统上状态列是本地化文字(中文为"侦听")。
 *    PID=0(内核/无属主可核的监听行)不静默丢弃,保留进入循环并归为 unknown(fail-closed)。
 * 2) CIM 查各 pid 的属主 SID(Win32_Process.GetOwnerSid),与当前用户 SID 比对。按 SID 而非
 *    用户名比对,不受系统语言和跨域重名影响。非管理员查不了系统进程的属主(返回码 2),归 unknown。
 * 多个监听者(IPv4/IPv6 各一个)时只要有一个不是本人就判 other;任一个查不出属主则 unknown。
 * port 已是校验过的整数,拼进正则无注入面;execFile 数组形式,无 shell。
 */
export function buildWindowsProbeArgs(port: number): string[] {
  const script = [
    "$ErrorActionPreference='SilentlyContinue'",
    "$ProgressPreference='SilentlyContinue'",
    '$me=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
    `$p=@((@(netstat -ano -p TCP)+@(netstat -ano -p TCPv6)) | ForEach-Object { $f=$_.Trim() -split '\\s+'; `
      + `if($f.Count -ge 5 -and $f[1] -match (':${port}$') -and $f[2] -match '^(\\[::\\]|0\\.0\\.0\\.0):0$' `
      + `-and $f[-1] -match '^[0-9]+$'){ [int]$f[-1] } } | Select-Object -Unique)`,
    "if(-not $me -or $p.Count -eq 0){'unknown';exit}",
    '$v=@(foreach($i in $p){'
      + "if($i -eq 0){'unknown'}else{"
      + "$o=Get-CimInstance Win32_Process -Filter ('ProcessId='+$i) | Invoke-CimMethod -MethodName GetOwnerSid;"
      + "if($null -eq $o -or $o.ReturnValue -ne 0 -or -not $o.Sid){'unknown'}elseif($o.Sid -eq $me){'self'}else{'other'}}})",
    "if($v -contains 'other'){'other'}elseif($v -contains 'unknown'){'unknown'}else{'self'}",
  ].join(';');
  return ['-NoProfile', '-NonInteractive', '-Command', script];
}

/** 只认输出的最后一个非空行,且只认三个结论词;其余(报错文本/空输出/残留噪声)一律 unknown。 */
export function parseWindowsVerdict(stdout: string): ListenerOwner {
  const lines = stdout.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const last = lines[lines.length - 1];
  return last === 'self' || last === 'other' ? last : 'unknown';
}

// ─── POSIX ──────────────────────────────────────────────────────────────────

/** `lsof -t` 输出:每行一个 pid。 */
export function parsePidList(stdout: string): number[] {
  const out: number[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const n = Number.parseInt(line.trim(), 10);
    if (Number.isInteger(n) && n > 0 && !out.includes(n)) out.push(n);
  }
  return out;
}

/** `ss -tlnpH` 输出里的 pid=NNN(一个 socket 可能带多个,去重)。 */
export function parseSsPids(stdout: string): number[] {
  const out: number[] = [];
  for (const m of stdout.matchAll(/pid=(\d+)/g)) {
    const n = Number.parseInt(m[1] ?? '', 10);
    if (Number.isInteger(n) && n > 0 && !out.includes(n)) out.push(n);
  }
  return out;
}

/**
 * 按行解析 `ss -tlnpH` 监听输出:
 * Linux 非 root 执行 `ss -tlnpH` 时,其他用户的监听套接字仍会输出 LISTEN 行但不带 `pid=`。
 * 若同端口同时存在他用户的无 `pid=` 监听行与本用户的带 `pid=` 监听行,仅抽 `pid=` 会静默漏掉
 * 他用户监听者并误判 self。因此逐行检查:只要存在任一非空行抽不到正整数 pid,就置
 * `hasUnattributed=true`,调用方必须 fail-closed 返回 unknown。
 */
export function parseSsListeners(stdout: string): { pids: number[]; hasUnattributed: boolean } {
  const pids: number[] = [];
  let hasUnattributed = false;
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const linePids = parseSsPids(line);
    if (linePids.length === 0) {
      hasUnattributed = true;
      continue;
    }
    for (const pid of linePids) {
      if (!pids.includes(pid)) pids.push(pid);
    }
  }
  return { pids, hasUnattributed };
}

/** Linux `/proc/<pid>/status` 的 Uid 行:四个数依次是 real/effective/saved/fs,取 real。 */
export function parseProcStatusUid(text: string): number | null {
  const m = /^Uid:\s+(\d+)/m.exec(text);
  if (!m) return null;
  const n = Number.parseInt(m[1] ?? '', 10);
  return Number.isInteger(n) ? n : null;
}

/** `ps -o uid= -p <pid>` 输出:一个 uid。 */
export function parsePsUid(stdout: string): number | null {
  const trimmed = stdout.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return Number.parseInt(trimmed, 10);
}

export type UidReader = (pid: number, run: CommandRunner) => Promise<number | null>;

/** Linux 走 /proc(必有、不依赖外部工具、任何用户的进程都读得到);其余(macOS)走 BSD ps。 */
const readUidDefault: UidReader = async (pid, run) => {
  if (existsSync('/proc/self/status')) {
    try {
      return parseProcStatusUid(readFileSync(`/proc/${pid}/status`, 'utf-8'));
    } catch {
      return null; // 进程已退出
    }
  }
  const r = await run('ps', ['-o', 'uid=', '-p', String(pid)], probeTimeoutMs());
  return r.ok ? parsePsUid(r.stdout) : null;
};

/**
 * 解析 Linux `/proc/net/tcp` 或 `/proc/net/tcp6` 内容,提取目标端口上所有处于
 * `0A`(TCP_LISTEN)状态的套接字 uid。
 *
 * 内核表格列序: `sl local_address rem_address st tx:rx tr:tm retrnsmt uid ...`
 * - `local_address` 冒号后为 4 位十六进制主机端口(IPv4 与 IPv6 相同,均按 base-16 解析);
 * - `st` 为 `0A` 表示监听态;
 * - `uid`(第 8 列,索引 7)由内核直接给出,非 root 进程同样可读且列出机器上全部用户的监听套接字。
 */
export function parseProcNetTcpListeners(text: string, port: number): { uids: number[]; hasInvalid: boolean } {
  const uids: number[] = [];
  let hasInvalid = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const fields = line.split(/\s+/);
    // 跳过表头行(如 "sl local_address ...");数据行首列恒为 "<slot>:"
    if (!/^\d+:$/.test(fields[0] ?? '')) continue;
    if ((fields[3] ?? '').toUpperCase() !== '0A') continue;
    const localAddr = fields[1] ?? '';
    const colon = localAddr.lastIndexOf(':');
    if (colon < 0) {
      hasInvalid = true;
      continue;
    }
    const hexPort = localAddr.slice(colon + 1);
    if (!/^[0-9a-fA-F]+$/.test(hexPort)) {
      hasInvalid = true;
      continue;
    }
    if (Number.parseInt(hexPort, 16) !== port) continue;
    const rawUid = fields[7] ?? '';
    if (!/^\d+$/.test(rawUid)) {
      hasInvalid = true;
      continue;
    }
    uids.push(Number.parseInt(rawUid, 10));
  }
  return { uids, hasInvalid };
}

export interface ProcNetSnapshot {
  /** `/proc/net/tcp` 可读(true 时由 /proc/net 独立裁决,不再回落子进程) */
  available: boolean;
  /** `/proc/net/tcp6` 存在但读取失败等半残状态 → 必须 fail-closed 返回 unknown */
  partialError?: boolean;
  tcp: string;
  tcp6: string;
}

export type ProcNetReader = () => ProcNetSnapshot;

const readProcNetDefault: ProcNetReader = () => {
  if (!existsSync('/proc/net/tcp')) {
    return { available: false, tcp: '', tcp6: '' };
  }
  let tcp = '';
  try {
    tcp = readFileSync('/proc/net/tcp', 'utf-8');
  } catch {
    return { available: false, tcp: '', tcp6: '' };
  }
  let tcp6 = '';
  if (existsSync('/proc/net/tcp6')) {
    try {
      tcp6 = readFileSync('/proc/net/tcp6', 'utf-8');
    } catch {
      return { available: true, partialError: true, tcp, tcp6: '' };
    }
  }
  return { available: true, tcp, tcp6 };
};

/**
 * 解析 `lsof -nP -iTCP:<port> -sTCP:LISTEN -Fpun` 机器可读输出:
 * - `p<pid>`: 开启一条进程记录(复位当前 uid,防止串条)
 * - `u<uid>`: 该进程的十进制 UID
 * - `n<addr>`: 该进程在此端口上的监听地址(如 `127.0.0.1:9090`、`[::1]:9090`、`*:9090`)
 *
 * 保守语义:
 * 1) 任一监听条目的 uid 与当前用户不同 → `other`(优先级最高,other > unknown > self);
 * 2) 任一条目缺 uid / uid 非法 → `unknown`;
 * 3) 非 root 下 lsof 仅展示当前用户进程,因此必须至少有一条精确绑定在回环地址
 *    (`127.0.0.1:<port>` 或 `[::1]:<port>`),防当前用户绑 `*:port` 而他用户抢绑 `127.0.0.1:port`
 *    的同端口双绑劫持;只见通配地址或零记录 → `unknown`。
 */
export function parseLsofListeners(stdout: string, port: number, me: number): ListenerOwner {
  const loopbackV4 = `127.0.0.1:${port}`;
  const loopbackV6 = `[::1]:${port}`;
  let currentUid: number | null = null;
  let listeners = 0;
  let onLoopback = false;
  let sawOther = false;
  let sawUnknown = false;

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const tag = line[0];
    const value = line.slice(1);
    if (tag === 'p') {
      currentUid = null;
    } else if (tag === 'u') {
      currentUid = /^\d+$/.test(value) ? Number.parseInt(value, 10) : null;
    } else if (tag === 'n') {
      listeners++;
      if (currentUid === null) {
        sawUnknown = true;
      } else if (currentUid !== me) {
        sawOther = true;
      } else if (value === loopbackV4 || value === loopbackV6) {
        onLoopback = true;
      }
    }
  }

  if (sawOther) return 'other';
  if (sawUnknown || listeners === 0 || !onLoopback) return 'unknown';
  return 'self';
}

/**
 * POSIX 判定。me = 当前用户 uid。
 * 单独导出并收齐平台相关依赖,是为了能在任何平台上用注入的命令/文件结果测试完整路径。
 * - 阶段 1(Linux 优先,opts.readProcNet):直读 `/proc/net/tcp` 与 `/proc/net/tcp6`,零子进程、
 *   无需 root 即可看见机器上全部用户的 IPv4/IPv6 监听套接字与内核 uid;
 * - 阶段 2(Linux `/proc/net` 不可用时回落,opts.useSs):`ss -tlnpH` 按行检验,任一监听行缺 pid=
 *   直接 unknown,不回落 lsof 以免掩盖他用户套接字;
 * - 阶段 3(macOS 主路径,或 Linux `/proc/net` 与 `ss` 均不可用):`lsof -nP -iTCP:<port> -sTCP:LISTEN -Fpun`
 *   一次性拿 uid 与监听地址,要求精确回环绑定且全部监听者属当前用户。
 * - 全路径多监听者保守优先级与 Windows 对齐:other > unknown > self。
 */
export async function probePosix(
  port: number,
  me: number | undefined,
  run: CommandRunner,
  opts: { useSs: boolean; readUid: UidReader; readProcNet?: ProcNetReader },
): Promise<ListenerOwner> {
  if (me === undefined) return 'unknown';
  if (opts.readProcNet) {
    const snap = opts.readProcNet();
    if (snap.available) {
      if (snap.partialError) return 'unknown';
      const v4 = parseProcNetTcpListeners(snap.tcp, port);
      const v6 = parseProcNetTcpListeners(snap.tcp6, port);
      const allUids = [...v4.uids, ...v6.uids];
      if (allUids.some((uid) => uid !== me)) return 'other';
      if (v4.hasInvalid || v6.hasInvalid || allUids.length === 0) return 'unknown';
      return 'self';
    }
  }
  if (opts.useSs) {
    const ss = await run('ss', ['-tlnpH', `sport = :${port}`], probeTimeoutMs());
    if (ss.ok) {
      const parsed = parseSsListeners(ss.stdout);
      if (parsed.hasUnattributed || parsed.pids.length === 0) return 'unknown';
      let sawUnknown = false;
      for (const pid of parsed.pids) {
        const uid = await opts.readUid(pid, run);
        if (uid === null) sawUnknown = true;
        else if (uid !== me) return 'other';
      }
      return sawUnknown ? 'unknown' : 'self';
    }
  }
  // macOS 主路径(或 Linux /proc/net 与 ss 均不可用):一次 lsof -Fpun 同时取 uid 与监听地址
  const lsof = await run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpun'], probeTimeoutMs());
  if (!lsof.ok) return 'unknown';
  return parseLsofListeners(lsof.stdout, port, me);
}

// ─── 入口 ───────────────────────────────────────────────────────────────────

/** 端口 port 上的监听进程是否属于当前 OS 用户。永不 reject;查不清就是 unknown。 */
export async function probeListenerOwner(port: number, run: CommandRunner = execCommand): Promise<ListenerOwner> {
  if (!isValidPort(port)) return 'unknown';
  try {
    if (process.platform === 'win32') {
      const r = await run(windowsPowerShellPath(), buildWindowsProbeArgs(port), probeTimeoutMs());
      return r.ok ? parseWindowsVerdict(r.stdout) : 'unknown';
    }
    const me = typeof process.getuid === 'function' ? process.getuid() : undefined;
    return await probePosix(port, me, run, {
      useSs: process.platform === 'linux',
      readUid: readUidDefault,
      readProcNet: process.platform === 'linux' ? readProcNetDefault : undefined,
    });
  } catch {
    return 'unknown';
  }
}
