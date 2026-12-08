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
// 2) macOS 非 root 下 `lsof -t` 只列出当前用户进程且不带绑定地址——若同端口当前用户绑定通配地址
//    (如 0.0.0.0/[::])而另一用户精准绑定 127.0.0.1,非 root lsof 看不到他人套接字。这是无特权
//    macOS 进程的固有边界。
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
  const r = await run('ps', ['-o', 'uid=', '-p', String(pid)], PROBE_TIMEOUT_MS);
  return r.ok ? parsePsUid(r.stdout) : null;
};

/**
 * POSIX 判定。me = 当前用户 uid;useSs = 是否先试 ss(Linux 有 iproute2,macOS 没有)。
 * 单独导出并收齐平台相关依赖,是为了能在任何平台上用注入的命令结果测试这条路径。
 * - Linux (`useSs=true`): `ss -tlnpH` 成功时按行检验——只要有任一监听行缺失 pid(非 root 看到
 *   的他用户套接字),直接 unknown,不回落 lsof 以免非 root lsof 掩盖他人套接字;仅当 `ss` 命令
 *   本身不可用/失败时才回落 lsof。
 * - 多监听者保守优先级与 Windows 对齐:other > unknown > self。
 */
export async function probePosix(
  port: number,
  me: number | undefined,
  run: CommandRunner,
  opts: { useSs: boolean; readUid: UidReader },
): Promise<ListenerOwner> {
  if (me === undefined) return 'unknown';
  let pids: number[] = [];
  let resolvedBySs = false;
  if (opts.useSs) {
    const ss = await run('ss', ['-tlnpH', `sport = :${port}`], PROBE_TIMEOUT_MS);
    if (ss.ok) {
      resolvedBySs = true;
      const parsed = parseSsListeners(ss.stdout);
      if (parsed.hasUnattributed) return 'unknown';
      pids = parsed.pids;
    }
  }
  if (!resolvedBySs) {
    // lsof 无匹配时退出码为 1;不可用或看不到监听者都落到 unknown
    const lsof = await run('lsof', ['-t', '-nP', `-iTCP:${port}`, '-sTCP:LISTEN'], PROBE_TIMEOUT_MS);
    if (!lsof.ok) return 'unknown';
    pids = parsePidList(lsof.stdout);
  }
  if (pids.length === 0) return 'unknown';
  let sawUnknown = false;
  for (const pid of pids) {
    const uid = await opts.readUid(pid, run);
    if (uid === null) {
      sawUnknown = true;
    } else if (uid !== me) {
      return 'other';
    }
  }
  return sawUnknown ? 'unknown' : 'self';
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
