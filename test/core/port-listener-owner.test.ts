// 2026-12-07 对端归属核验模块的单元测试:纯解析函数 + 注入命令执行的判定逻辑。
// 不依赖本机有没有 PowerShell / lsof / ss / ps(平台与命令结果全部注入)。
// 真实环境冒烟默认跳过,设 GODOT_MCP_E2E_PEER_OWNER=1 才跑(见文件末尾)。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  probeListenerOwner,
  probePosix,
  execCommand,
  buildWindowsProbeArgs,
  parseWindowsVerdict,
  parsePidList,
  parseSsPids,
  parseSsListeners,
  parseProcNetTcpListeners,
  parseLsofListeners,
  parseProcStatusUid,
  parsePsUid,
  type CommandOutcome,
  type CommandRunner,
  type ProcNetReader,
  type UidReader,
} from '../../src/core/port-listener-owner.js';

const ok = (stdout: string): CommandOutcome => ({ ok: true, stdout });
const fail = (): CommandOutcome => ({ ok: false, stdout: '' });

describe('port-listener-owner: 纯解析函数', () => {
  it('parseWindowsVerdict:只认最后一个非空行的 self/other,其余一律 unknown', () => {
    expect(parseWindowsVerdict('self\r\n')).toBe('self');
    expect(parseWindowsVerdict('self\n')).toBe('self');
    expect(parseWindowsVerdict('\n  other  \n')).toBe('other');
    expect(parseWindowsVerdict('noise\nself\n')).toBe('self');  // 噪声行在结论之前
    expect(parseWindowsVerdict('self\nnoise')).toBe('unknown');  // 结论之后还有输出 → 不认
    expect(parseWindowsVerdict('SELF')).toBe('unknown');
    expect(parseWindowsVerdict('unknown')).toBe('unknown');
    expect(parseWindowsVerdict('')).toBe('unknown');
    expect(parseWindowsVerdict('Get-CimInstance : Access denied')).toBe('unknown');
  });

  it('parsePidList / parseSsPids / parseProcStatusUid / parsePsUid', () => {
    expect(parsePidList('4242\n99\n4242\n\nabc\n0\n-1\n')).toEqual([4242, 99]);
    expect(parseSsPids('LISTEN 0 128 [::]:9090 [::]:0 users:(("godot",pid=4242,fd=3))\n')).toEqual([4242]);
    expect(parseSsPids('users:(("a",pid=1,fd=3),("b",pid=2,fd=4))\n')).toEqual([1, 2]);
    // 非 root 时 ss 对别人的监听套接字不给 pid → 空集,调用方回落 lsof
    expect(parseSsPids('LISTEN 0 128 0.0.0.0:9090 0.0.0.0:*\n')).toEqual([]);
    expect(parseProcStatusUid('Name:\tgodot\nUid:\t1000\t1000\t1000\t1000\nGid:\t1000\t1000\t1000\t1000\n')).toBe(1000);
    expect(parseProcStatusUid('Name:\tgodot\n')).toBeNull();
    expect(parsePsUid('  1000\n')).toBe(1000);
    expect(parsePsUid('UID\n')).toBeNull();
    expect(parsePsUid('')).toBeNull();
  });

  it('parseSsListeners:任意非空监听行缺 pid= 均标 hasUnattributed=true(防非 root 混行漏判)', () => {
    expect(parseSsListeners('LISTEN 0 128 [::]:9090 [::]:* users:(("godot",pid=4242,fd=3))\n'))
      .toEqual({ pids: [4242], hasUnattributed: false });
    // 同端口双监听:第 1 行为他用户(无 pid=),第 2 行为本用户(有 pid=4242)→ 必须标 hasUnattributed
    expect(parseSsListeners(
      'LISTEN 0 128 127.0.0.1:9090 0.0.0.0:*\n' +
      'LISTEN 0 128 [::]:9090 [::]:* users:(("godot",pid=4242,fd=3))\n',
    )).toEqual({ pids: [4242], hasUnattributed: true });
    expect(parseSsListeners('')).toEqual({ pids: [], hasUnattributed: false });
  });

  it('parseProcNetTcpListeners:解析 IPv4/IPv6 的 0A 监听行 uid,忽略非监听态与非目标端口', () => {
    // 9090 = 0x2382; 8080 = 0x1F90; 0A = TCP_LISTEN; 01 = ESTABLISHED
    const tcp = [
      '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode',
      '   0: 0100007F:2382 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 12345',
      '   1: 0100007F:2382 0100007F:C350 01 00000000:00000000 00:00000000 00000000     0        0 12346',
      '   2: 00000000:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 12347',
    ].join('\n');
    expect(parseProcNetTcpListeners(tcp, 9090)).toEqual({ uids: [1000], hasInvalid: false });

    const tcp6 = [
      '  sl  local_address                         remote_address                        st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode',
      '   0: 00000000000000000000000001000000:2382 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 99999',
    ].join('\n');
    expect(parseProcNetTcpListeners(tcp6, 9090)).toEqual({ uids: [0], hasInvalid: false });

    // uid 列损坏 → hasInvalid=true(fail-closed)
    const malformed = '   0: 0100007F:2382 00000000:0000 0A 00000000:00000000 00:00000000 00000000  baduid    0 12345\n';
    expect(parseProcNetTcpListeners(malformed, 9090)).toEqual({ uids: [], hasInvalid: true });
  });

  it('parseLsofListeners:要求精确回环地址(127.0.0.1 或 [::1])且全部属当前用户,防通配双绑绕过', () => {
    expect(parseLsofListeners('p4242\nu1000\nn127.0.0.1:9090\n', 9090, 1000)).toBe('self');
    expect(parseLsofListeners('p4242\nu1000\nn[::1]:9090\n', 9090, 1000)).toBe('self');
    // 只看到通配 *:9090(非精确回环,无法排除他用户抢绑 127.0.0.1:9090)→ 保守 unknown
    expect(parseLsofListeners('p4242\nu1000\nn*:9090\n', 9090, 1000)).toBe('unknown');
    expect(parseLsofListeners('p4242\nu1000\nn0.0.0.0:9090\n', 9090, 1000)).toBe('unknown');
    // 同端口存在他用户监听 → other(优先级高于 unknown 与 self)
    expect(parseLsofListeners('p4242\nu1000\nn127.0.0.1:9090\np9999\nu0\nn*:9090\n', 9090, 1000)).toBe('other');
    // 缺 uid 行(p 后直接 n)→ unknown
    expect(parseLsofListeners('p4242\nn127.0.0.1:9090\n', 9090, 1000)).toBe('unknown');
    expect(parseLsofListeners('', 9090, 1000)).toBe('unknown');
  });

  it('buildWindowsProbeArgs:端口以整数进入脚本;同时查 TCP 与 TCPv6、保留 PID=0 判 unknown,不依赖本地化状态列', () => {
    const args = buildWindowsProbeArgs(9090);
    expect(args.slice(0, 3)).toEqual(['-NoProfile', '-NonInteractive', '-Command']);
    expect(args[3]).toContain("(':9090$')");
    expect(args[3]).toContain('netstat -ano -p TCP');
    expect(args[3]).toContain('netstat -ano -p TCPv6'); // Windows 下 -p TCP 仅输出 IPv4,必须合并 TCPv6
    expect(args[3]).toContain(String.raw`^(\[::\]|0\.0\.0\.0):0$`);  // 0.0.0.0:0 / [::]:0 = 监听套接字,IPv4 与 IPv6 两半边都要在
    expect(args[3]).toContain('^[0-9]+$');             // 不静默丢弃 PID=0 监听行
    expect(args[3]).toContain("if($i -eq 0){'unknown'}");
    expect(args[3]).not.toContain('LISTENING');       // 中文系统上状态列是"侦听",不能拿它匹配
    expect(args[3]).toContain('GetOwnerSid');          // 按 SID 比对,不按用户名
    expect(buildWindowsProbeArgs(65535)[3]).toContain("(':65535$')");
  });
});

// ── 平台相关入口:stub process.platform / process.getuid,命令执行与 uid 读取全部注入 ──
const origPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
const origGetuid = Object.getOwnPropertyDescriptor(process, 'getuid');

function stubPlatform(value: string, getuid?: () => number): void {
  Object.defineProperty(process, 'platform', { value, configurable: true });
  if (getuid) Object.defineProperty(process, 'getuid', { value: getuid, configurable: true });
}

afterEach(() => {
  if (origPlatform) Object.defineProperty(process, 'platform', origPlatform);
  if (origGetuid) Object.defineProperty(process, 'getuid', origGetuid);
  else delete (process as Partial<NodeJS.Process>).getuid;
});

describe('probeListenerOwner(Windows 分支,注入命令执行)', () => {
  it('结论行 self / other → 原样返回;执行失败、输出不认识、命令抛错 → unknown', async () => {
    stubPlatform('win32');
    const run = vi.fn<CommandRunner>(async () => ok('self\n'));
    expect(await probeListenerOwner(9090, run)).toBe('self');

    const first = run.mock.calls[0];
    expect(first?.[0]).toMatch(/powershell\.exe$/);
    expect(first?.[1]).toEqual(buildWindowsProbeArgs(9090));

    run.mockResolvedValueOnce(ok('other\r\n'));
    expect(await probeListenerOwner(9090, run)).toBe('other');
    run.mockResolvedValueOnce(fail());  // 超时 / PowerShell 起不来
    expect(await probeListenerOwner(9090, run)).toBe('unknown');
    run.mockResolvedValueOnce(ok('something went wrong'));
    expect(await probeListenerOwner(9090, run)).toBe('unknown');
    run.mockRejectedValueOnce(new Error('boom'));
    expect(await probeListenerOwner(9090, run)).toBe('unknown');
  });

  it('非法端口:不执行任何命令,直接 unknown', async () => {
    stubPlatform('win32');
    const run = vi.fn<CommandRunner>(async () => ok('self'));
    for (const bad of [0, -1, 65536, 9090.5, Number.NaN]) {
      expect(await probeListenerOwner(bad, run)).toBe('unknown');
    }
    expect(run).not.toHaveBeenCalled();
  });
});

// 探测超时覆盖(2026-12-19 全维度审查 M-1):默认 8 秒在机器重负载下不够用,留一个 env 出口。
// 断言的是「传给命令通道的超时」,不起任何子进程。
describe('probeListenerOwner 探测超时(GODOT_MCP_PEER_OWNER_PROBE_TIMEOUT_MS)', () => {
  const ENV = 'GODOT_MCP_PEER_OWNER_PROBE_TIMEOUT_MS';
  let saved: string | undefined;

  beforeEach(() => { saved = process.env[ENV]; });
  afterEach(() => {
    if (saved === undefined) delete process.env[ENV];
    else process.env[ENV] = saved;
  });

  /** 走一次 Windows 分支,返回传给命令通道的超时(毫秒)。 */
  async function timeoutPassed(): Promise<number | undefined> {
    stubPlatform('win32');
    const run = vi.fn<CommandRunner>(async () => ok('self'));
    await probeListenerOwner(9090, run);
    return run.mock.calls[0]?.[2];
  }

  it('未设 → 默认 8000;设了正整数 → 用它;空串 / 非数字 / 零 / 负数 / 小数 → 回落默认、超过上限 → 按 60000', async () => {
    delete process.env[ENV];
    expect(await timeoutPassed()).toBe(8_000);
    process.env[ENV] = '20000';
    expect(await timeoutPassed()).toBe(20_000);
    for (const bad of ['', 'abc', '0', '-5', '1.5']) {
      process.env[ENV] = bad;
      expect(await timeoutPassed(), `env=${JSON.stringify(bad)}`).toBe(8_000);
    }
    process.env[ENV] = '60000';
    expect(await timeoutPassed()).toBe(60_000);
    process.env[ENV] = '3600000';
    expect(await timeoutPassed()).toBe(60_000);
  });
});

describe('probePosix(注入 /proc/net 与命令执行)', () => {
  const LSOF_SELF_LOOPBACK = 'p4242\nu1000\nn127.0.0.1:9090\n';
  const LSOF_OTHER_LOOPBACK = 'p4242\nu0\nn127.0.0.1:9090\n';
  const LSOF_WILDCARD_ONLY = 'p4242\nu1000\nn*:9090\n';
  const PROC_TCP_SELF = '   0: 0100007F:2382 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 12345\n';
  const PROC_TCP6_OTHER = '   0: 00000000000000000000000001000000:2382 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 99999\n';

  it('Linux(/proc/net/tcp{,6} 优先):零子进程直读双栈 uid,双栈混有他用户立即判 other,tcp6 半残判 unknown', async () => {
    stubPlatform('linux', () => 1000);
    const run = vi.fn<CommandRunner>(async () => fail());
    const readUid = vi.fn<UidReader>(async () => 1000);

    // 仅本用户在 IPv4 监听 → self,且零子进程调用
    expect(await probePosix(9090, 1000, run, {
      useSs: true,
      readUid,
      readProcNet: () => ({ available: true, tcp: PROC_TCP_SELF, tcp6: '' }),
    })).toBe('self');
    expect(run).not.toHaveBeenCalled();

    // 本用户占 IPv4 + 他用户占 IPv6 → other(优先级高于 self/unknown)
    expect(await probePosix(9090, 1000, run, {
      useSs: true,
      readUid,
      readProcNet: () => ({ available: true, tcp: PROC_TCP_SELF, tcp6: PROC_TCP6_OTHER }),
    })).toBe('other');

    // tcp6 存在但读取失败(partialError)→ 保守 unknown,不盲信 IPv4 一半
    expect(await probePosix(9090, 1000, run, {
      useSs: true,
      readUid,
      readProcNet: () => ({ available: true, partialError: true, tcp: PROC_TCP_SELF, tcp6: '' }),
    })).toBe('unknown');

    // 无人监听 → unknown
    expect(await probePosix(9090, 1000, run, {
      useSs: true,
      readUid,
      readProcNet: () => ({ available: true, tcp: '', tcp6: '' }),
    })).toBe('unknown');
    expect(run).not.toHaveBeenCalled();
  });

  it('macOS(lsof -Fpun):精确回环且属本人 → self;属他用户 → other;仅通配绑定 → unknown', async () => {
    stubPlatform('darwin', () => 1000);
    const seen: string[] = [];
    const runSelf: CommandRunner = async (file, args) => {
      seen.push(`${file} ${args.join(' ')}`);
      return file === 'lsof' ? ok(LSOF_SELF_LOOPBACK) : fail();
    };
    const readUid = vi.fn<UidReader>(async () => 1000);
    expect(await probePosix(9090, 1000, runSelf, { useSs: false, readUid })).toBe('self');
    expect(seen).toEqual(['lsof -nP -iTCP:9090 -sTCP:LISTEN -Fpun']);
    expect(readUid).not.toHaveBeenCalled(); // -Fpun 直接携带 uid,无需二次 ps

    expect(await probePosix(9090, 1000, async () => ok(LSOF_OTHER_LOOPBACK), { useSs: false, readUid })).toBe('other');
    expect(await probePosix(9090, 1000, async () => ok(LSOF_WILDCARD_ONLY), { useSs: false, readUid })).toBe('unknown');
  });

  it('macOS:lsof 不可用或空输出 → unknown', async () => {
    stubPlatform('darwin', () => 1000);
    const readUid = vi.fn<UidReader>(async () => 1000);
    expect(await probePosix(9090, 1000, async () => fail(), { useSs: false, readUid })).toBe('unknown');
    expect(await probePosix(9090, 1000, async () => ok(''), { useSs: false, readUid })).toBe('unknown');
    expect(readUid).not.toHaveBeenCalled();
  });

  it('Linux(/proc/net 不可用时):回落 ss;仅 ss 失败才回落 lsof;ss 存在无 pid 监听行时直接 unknown(不绕过)', async () => {
    stubPlatform('linux', () => 1000);
    const unavailableProc: ProcNetReader = () => ({ available: false, tcp: '', tcp6: '' });
    const order: string[] = [];
    const viaSs: CommandRunner = async (file) => {
      order.push(file);
      return file === 'ss' ? ok('LISTEN 0 128 [::]:9090 [::]:* users:(("godot",pid=4242,fd=3))\n') : fail();
    };
    expect(await probePosix(9090, 1000, viaSs, { useSs: true, readUid: async () => 1000, readProcNet: unavailableProc })).toBe('self');
    expect(order).toEqual(['ss']);

    // ss 不可用/执行失败 → 回落 lsof -Fpun
    order.length = 0;
    const ssMissing: CommandRunner = async (file) => {
      order.push(file);
      return file === 'ss' ? fail() : ok(LSOF_SELF_LOOPBACK);
    };
    expect(await probePosix(9090, 1000, ssMissing, { useSs: true, readUid: async () => 1000, readProcNet: unavailableProc })).toBe('self');
    expect(order).toEqual(['ss', 'lsof']);

    // ss 成功但输出含无 pid= 的他用户监听行(单行或与本用户混行)→ 直接 unknown,绝不放行也不回落 lsof
    order.length = 0;
    const ssMixed: CommandRunner = async (file) => {
      order.push(file);
      return file === 'ss'
        ? ok('LISTEN 0 128 127.0.0.1:9090 0.0.0.0:*\nLISTEN 0 128 [::]:9090 [::]:* users:(("godot",pid=4242,fd=3))\n')
        : ok(LSOF_SELF_LOOPBACK);
    };
    expect(await probePosix(9090, 1000, ssMixed, { useSs: true, readUid: async () => 1000, readProcNet: unavailableProc })).toBe('unknown');
    expect(order).toEqual(['ss']);

    order.length = 0;
    const ssOnlyOther: CommandRunner = async (file) => {
      order.push(file);
      return file === 'ss' ? ok('LISTEN 0 128 0.0.0.0:9090 0.0.0.0:*\n') : ok(LSOF_SELF_LOOPBACK);
    };
    expect(await probePosix(9090, 1000, ssOnlyOther, { useSs: true, readUid: async () => 1000, readProcNet: unavailableProc })).toBe('unknown');
    expect(order).toEqual(['ss']);
  });

  it('POSIX 多监听者优先级与 Windows 对齐(ss 路径):other > unknown > self', async () => {
    stubPlatform('linux', () => 1000);
    const ssTwoPids: CommandRunner = async () => ok(
      'LISTEN 0 128 127.0.0.1:9090 0.0.0.0:* users:(("a",pid=101,fd=3))\n' +
      'LISTEN 0 128 [::1]:9090 [::]:* users:(("b",pid=202,fd=4))\n',
    );
    // 第 1 个 pid 查不到 uid(null),第 2 个 pid 属于他用户(0)→ 应返回 other 而非被 null 短路成 unknown
    const readUid: UidReader = async (pid) => (pid === 101 ? null : 0);
    expect(await probePosix(9090, 1000, ssTwoPids, { useSs: true, readUid })).toBe('other');
    // 一个 null 一个 self → unknown
    const readUid2: UidReader = async (pid) => (pid === 101 ? null : 1000);
    expect(await probePosix(9090, 1000, ssTwoPids, { useSs: true, readUid: readUid2 })).toBe('unknown');
  });

  it('取不到当前 uid,或进程在查询间隙退出 → unknown', async () => {
    stubPlatform('linux', () => 1000);
    expect(await probePosix(9090, undefined, async () => ok(LSOF_SELF_LOOPBACK), { useSs: false, readUid: async () => 1000 })).toBe('unknown');
    expect(await probePosix(9090, 1000, async () => ok('LISTEN 0 128 127.0.0.1:9090 0.0.0.0:* users:(("a",pid=4242,fd=3))\n'), { useSs: true, readUid: async () => null })).toBe('unknown');
  });
});

// 默认命令通道(2026-12-19 推送后审查补测):probeListenerOwner 不注入 runner 时走的就是它,
// 此前只有默认跳过的真实环境冒烟会经过。用 Node 自身当无害命令,不起 PowerShell / lsof / ss。
describe('execCommand(默认命令通道:真起子进程,不注入)', () => {
  it('成功 → ok=true 带 stdout;非零退出 / 可执行文件不存在 → ok=false;一律不抛错', async () => {
    const good = await execCommand(process.execPath, ['-e', 'process.stdout.write("self\\n")'], 10_000);
    expect(good).toEqual({ ok: true, stdout: 'self\n' });
    const nonZero = await execCommand(process.execPath, ['-e', 'process.exit(3)'], 10_000);
    expect(nonZero.ok).toBe(false);
    const missing = await execCommand(join(tmpdir(), 'no-such-probe-binary', 'missing.exe'), [], 10_000);
    expect(missing).toEqual({ ok: false, stdout: '' });
  }, 30_000);

  it('超时 → ok=false(子进程被终止,回调拿到错误)', async () => {
    const r = await execCommand(process.execPath, ['-e', 'setTimeout(() => {}, 10_000)'], 300);
    expect(r.ok).toBe(false);
  }, 30_000);
});

// 真实环境冒烟(默认跳过):对本机真实监听跑一次生产实现(真起 PowerShell / lsof / ss)。
// Windows 11 非管理员实测(2026-12-08):本进程 IPv4 与纯 IPv6(::1)监听 → 均判 self;
// 系统服务占用的 135 / 445 → unknown(查属主被拒,返回码 2);无人监听 → unknown。单次查询约 2s。
describe.skipIf(!process.env.GODOT_MCP_E2E_PEER_OWNER)('probeListenerOwner(真实环境,需 GODOT_MCP_E2E_PEER_OWNER=1)', () => {
  it('本进程 IPv4 与纯 IPv6(::1)监听的端口均判 self;无人监听的端口不判 self', async () => {
    const server4 = createServer();
    await new Promise<void>((resolve) => server4.listen(0, '127.0.0.1', () => resolve()));
    const own4 = (server4.address() as AddressInfo).port;
    const server6 = createServer();
    await new Promise<void>((resolve) => server6.listen(0, '::1', () => resolve()));
    const own6 = (server6.address() as AddressInfo).port;
    try {
      expect(await probeListenerOwner(own4)).toBe('self');
      expect(await probeListenerOwner(own6)).toBe('self');
      expect(await probeListenerOwner(1)).not.toBe('self');
    } finally {
      server4.close();
      server6.close();
    }
  }, 30_000);
});
