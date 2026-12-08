// 2026-12-07 对端归属核验模块的单元测试:纯解析函数 + 注入命令执行的判定逻辑。
// 不依赖本机有没有 PowerShell / lsof / ss / ps(平台与命令结果全部注入)。
// 真实环境冒烟默认跳过,设 GODOT_MCP_E2E_PEER_OWNER=1 才跑(见文件末尾)。
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createServer, type AddressInfo } from 'node:net';
import {
  probeListenerOwner,
  probePosix,
  buildWindowsProbeArgs,
  parseWindowsVerdict,
  parsePidList,
  parseSsPids,
  parseProcStatusUid,
  parsePsUid,
  type CommandOutcome,
  type CommandRunner,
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

  it('buildWindowsProbeArgs:端口以整数进入脚本;监听套接字按外部地址识别,不依赖本地化的状态列', () => {
    const args = buildWindowsProbeArgs(9090);
    expect(args.slice(0, 3)).toEqual(['-NoProfile', '-NonInteractive', '-Command']);
    expect(args[3]).toContain("(':9090$')");
    expect(args[3]).toContain('netstat -ano -p TCP');
    expect(args[3]).toContain(String.raw`^(\[::\]|0\.0\.0\.0):0$`);  // 0.0.0.0:0 / [::]:0 = 监听套接字,IPv4 与 IPv6 两半边都要在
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

describe('probePosix(注入命令执行与 uid 读取)', () => {
  it('macOS(lsof):监听 pid 属于本人 → self;属于别的 uid(如 root)→ other', async () => {
    stubPlatform('darwin', () => 1000);
    const seen: string[] = [];
    const run: CommandRunner = async (file, args) => {
      seen.push(`${file} ${args.join(' ')}`);
      return file === 'lsof' ? ok('4242\n') : fail();
    };
    const readUid = vi.fn<UidReader>(async () => 1000);
    expect(await probePosix(9090, 1000, run, { useSs: false, readUid })).toBe('self');
    expect(seen).toEqual(['lsof -t -nP -iTCP:9090 -sTCP:LISTEN']);

    readUid.mockResolvedValueOnce(0);
    expect(await probePosix(9090, 1000, run, { useSs: false, readUid })).toBe('other');
  });

  it('macOS:lsof 不可用,或看得到监听却查不出 pid → unknown,且不去猜', async () => {
    stubPlatform('darwin', () => 1000);
    const readUid = vi.fn<UidReader>(async () => 1000);
    expect(await probePosix(9090, 1000, async () => fail(), { useSs: false, readUid })).toBe('unknown');  // 非 root 看不到别人的监听
    expect(await probePosix(9090, 1000, async () => ok(''), { useSs: false, readUid })).toBe('unknown');
    expect(readUid).not.toHaveBeenCalled();
  });

  it('Linux:先用 ss;ss 没给出 pid 再回落 lsof', async () => {
    stubPlatform('linux', () => 1000);
    const order: string[] = [];
    const viaSs: CommandRunner = async (file) => {
      order.push(file);
      return file === 'ss' ? ok('users:(("godot",pid=4242,fd=3))\n') : fail();
    };
    expect(await probePosix(9090, 1000, viaSs, { useSs: true, readUid: async () => 1000 })).toBe('self');
    expect(order).toEqual(['ss']);

    order.length = 0;
    const viaLsof: CommandRunner = async (file) => {
      order.push(file);
      return file === 'ss' ? ok('LISTEN 0 128 0.0.0.0:9090 0.0.0.0:*\n') : ok('4242\n');
    };
    expect(await probePosix(9090, 1000, viaLsof, { useSs: true, readUid: async () => 1000 })).toBe('self');
    expect(order).toEqual(['ss', 'lsof']);
  });

  it('取不到当前 uid,或进程在查询间隙退出 → unknown', async () => {
    stubPlatform('linux', () => 1000);
    expect(await probePosix(9090, undefined, async () => ok('4242\n'), { useSs: false, readUid: async () => 1000 })).toBe('unknown');
    expect(await probePosix(9090, 1000, async () => ok('4242\n'), { useSs: false, readUid: async () => null })).toBe('unknown');
  });
});

// 真实环境冒烟(默认跳过):对本机真实监听跑一次生产实现(真起 PowerShell / lsof / ss)。
// Windows 11 非管理员实测(2026-12-07):本进程监听 → self;系统服务占用的 135 / 445 → unknown
// (查属主被拒,返回码 2);无人监听 → unknown。单次查询约 2s。
describe.skipIf(!process.env.GODOT_MCP_E2E_PEER_OWNER)('probeListenerOwner(真实环境,需 GODOT_MCP_E2E_PEER_OWNER=1)', () => {
  it('本进程监听的端口判 self;无人监听的端口不判 self', async () => {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const own = (server.address() as AddressInfo).port;
    try {
      expect(await probeListenerOwner(own)).toBe('self');
      expect(await probeListenerOwner(1)).not.toBe('self');
    } finally {
      server.close();
    }
  }, 30_000);
});
