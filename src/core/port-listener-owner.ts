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
// 局限(如实声明):同一用户下的其他工具(比如别的 MCP bridge 占了 9090)仍会通过核验;这里收窄的
// 是"其他用户的本机进程"这一面。要彻底关闭明文降级,用 GODOT_MCP_EDITOR_REQUIRE_CR_AUTH /
// GODOT_MCP_BRIDGE_REQUIRE_CR_AUTH=true。
//
// 查询走子进程,只产出三态结论,不抛错。与 src/web-gui/server.ts 的端口归属探测同类但各自独立:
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
const PROBE_TIMEOUT_MS = 8_000;

const execCommand: CommandRunner = (file, args, timeoutMs) =>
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
 * 1) netstat -ano -p TCP 取"监听在本端口"的 pid(约 0.1s;Get-NetTCPConnection 查同样信息要 1.8s)。
 *    只认外部地址为 0.0.0.0:0 / [::]:0 的行——这是监听套接字独有的形态,且是纯数字格式。
 *    不能按列数解析,也不能匹配 LISTENING:非英文系统上状态列是本地化文字(中文为"侦听")。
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
    `$p=@(netstat -ano -p TCP | ForEach-Object { $f=$_.Trim() -split '\\s+'; `
      + `if($f.Count -ge 5 -and $f[1] -match (':${port}$') -and $f[2] -match '^(\\[::\\]|0\\.0\\.0\\.0):0$' `
      + `-and $f[-1] -match '^[1-9][0-9]*$'){ [int]$f[-1] } } | Select-Object -Unique)`,
    "if(-not $me -or $p.Count -eq 0){'unknown';exit}",
    '$v=@(foreach($i in $p){'
      + "$o=Get-CimInstance Win32_Process -Filter ('ProcessId='+$i) | Invoke-CimMethod -MethodName GetOwnerSid;"
      + "if($null -eq $o -or $o.ReturnValue -ne 0 -or -not $o.Sid){'unknown'}elseif($o.Sid -eq $me){'self'}else{'other'}})",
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
  const r = await run('ps', ['-o', 'uid=', '-p', String(pid)], PROBE_TIMEOUT_MS);
  return r.ok ? parsePsUid(r.stdout) : null;
};

/**
 * POSIX 判定。me = 当前用户 uid;useSs = 是否先试 ss(Linux 有 iproute2,macOS 没有)。
 * 单独导出并收齐平台相关依赖,是为了能在任何平台上用注入的命令结果测试这条路径。
 * 非 root 时 ss / lsof 只看得到自己的进程:别人的监听者查不出 pid → unknown(同样拒绝降级)。
 */
export async function probePosix(
  port: number,
  me: number | undefined,
  run: CommandRunner,
  opts: { useSs: boolean; readUid: UidReader },
): Promise<ListenerOwner> {
  if (me === undefined) return 'unknown';
  let pids: number[] = [];
  if (opts.useSs) {
    const ss = await run('ss', ['-tlnpH', `sport = :${port}`], PROBE_TIMEOUT_MS);
    if (ss.ok) pids = parseSsPids(ss.stdout);
  }
  if (pids.length === 0) {
    // lsof 无匹配时退出码为 1;不可用或看不到监听者都落到 unknown
    const lsof = await run('lsof', ['-t', '-nP', `-iTCP:${port}`, '-sTCP:LISTEN'], PROBE_TIMEOUT_MS);
    if (!lsof.ok) return 'unknown';
    pids = parsePidList(lsof.stdout);
  }
  if (pids.length === 0) return 'unknown';
  for (const pid of pids) {
    const uid = await opts.readUid(pid, run);
    if (uid === null) return 'unknown';
    if (uid !== me) return 'other';
  }
  return 'self';
}

// ─── 入口 ───────────────────────────────────────────────────────────────────

/** 端口 port 上的监听进程是否属于当前 OS 用户。永不 reject;查不清就是 unknown。 */
export async function probeListenerOwner(port: number, run: CommandRunner = execCommand): Promise<ListenerOwner> {
  if (!isValidPort(port)) return 'unknown';
  try {
    if (process.platform === 'win32') {
      const r = await run(windowsPowerShellPath(), buildWindowsProbeArgs(port), PROBE_TIMEOUT_MS);
      return r.ok ? parseWindowsVerdict(r.stdout) : 'unknown';
    }
    const me = typeof process.getuid === 'function' ? process.getuid() : undefined;
    return await probePosix(port, me, run, { useSs: process.platform === 'linux', readUid: readUidDefault });
  } catch {
    return 'unknown';
  }
}
