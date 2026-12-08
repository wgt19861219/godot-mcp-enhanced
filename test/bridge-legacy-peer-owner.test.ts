// 2026-12-07 对端归属核验(bridge 侧):明文降级前确认端口监听进程属于当前 OS 用户。
// mock 设施对齐 bridge-legacy-auth-reset.test.ts(auth_begin 回 JSON-RPC error -32001 → 降级明文)。
// 归属查询一律替身;真实环境的冒烟见 test/core/port-listener-owner.test.ts(默认跳过)。
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { createServer, type Server, type Socket, type AddressInfo } from 'node:net';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { mockProbeOwner } = vi.hoisted(() => ({
  mockProbeOwner: vi.fn<(port: number) => Promise<'self' | 'other' | 'unknown'>>(async () => 'self'),
}));
vi.mock('../src/core/port-listener-owner.js', () => ({
  probeListenerOwner: mockProbeOwner,
  PEER_UNVERIFIED: 'PEER_UNVERIFIED',
}));

const SECRET = 'bridge-peer-owner-secret-0123456789abcdef';
let PORT = 0;

describe('bridge 明文降级前的对端归属核验(2026-12-07)', () => {
  let server: Server;
  let tmpProj: string;
  let clientSockets: Socket[];
  let registryDir: string;
  /** 本用例里服务端收到的每个请求(method + 原始报文),用来证明 secret 有没有上线路。 */
  let received: { method: string; raw: string }[];

  beforeAll(async () => {
    registryDir = mkdtempSync(join(tmpdir(), 'gme-peer-reg-'));
    vi.stubEnv('GODOT_MCP_BRIDGE_REGISTRY_DIR', registryDir);
    vi.stubEnv('GODOT_MCP_REQUIRE_CR_AUTH', '');
    vi.stubEnv('GODOT_MCP_BRIDGE_REQUIRE_CR_AUTH', '');

    server = createServer();
    server.on('connection', (sock) => {
      clientSockets.push(sock);
      let buf = '';
      sock.on('data', (data) => {
        buf += data.toString();
        let idx: number;
        while ((idx = buf.indexOf('\n')) !== -1) {
          const line = buf.substring(0, idx).trim();
          buf = buf.substring(idx + 1);
          if (!line) continue;
          const msg = JSON.parse(line) as { id?: number; method?: string };
          received.push({ method: String(msg.method), raw: line });
          if (msg.method === 'auth_begin') {
            // 旧 bridge 形态:JSON-RPC error → TS 侧记忆降级并重连明文
            sock.write(JSON.stringify({ id: msg.id, error: { code: -32001, message: 'Authentication required' } }) + '\n');
          } else if (msg.method === 'auth') {
            // legacy 明文认证:authenticated truthy 即成功
            sock.write(JSON.stringify({ id: msg.id, result: { authenticated: true } }) + '\n');
          } else {
            sock.write(JSON.stringify({ id: msg.id, result: { ok: true } }) + '\n');
          }
        }
      });
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    PORT = (server.address() as AddressInfo).port;
    vi.stubEnv('GODOT_MCP_BRIDGE_PORT_OVERRIDE', String(PORT));
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(registryDir, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    mockProbeOwner.mockClear();
    mockProbeOwner.mockResolvedValue('self');
    clientSockets = [];
    received = [];
    tmpProj = mkdtempSync(join(tmpdir(), 'gme-peer-proj-'));
    mkdirSync(join(tmpProj, '.godot'), { recursive: true });
    writeFileSync(join(tmpProj, 'project.godot'),
      '[autoload]\n\nMCPBridge="*res://addons/mcp_bridge.gd"\n', 'utf-8');
    writeFileSync(join(tmpProj, '.godot', `mcp_bridge_${PORT}.secret`), SECRET, 'utf-8');
  });

  afterEach(async () => {
    const { resetBridgeState, setBridgeProjectDir } = await import('../src/core/bridge-client.js');
    resetBridgeState();
    setBridgeProjectDir(null);
    for (const s of clientSockets) s.destroy();
    rmSync(tmpProj, { recursive: true, force: true });
  });

  const leaked = (): boolean => received.some((m) => m.raw.includes(SECRET));
  const methods = (): string[] => received.map((m) => m.method);

  it('owner=self:旧 bridge 照旧降级——明文 auth 发出并认证成功,降级记忆置位', { timeout: 10_000 }, async () => {
    const { setBridgeProjectDir, sendToBridge, _testBridgeCacheState } = await import('../src/core/bridge-client.js');
    setBridgeProjectDir(tmpProj);
    const res = await sendToBridge('ping', {}, 5000);
    expect((res as { result?: { ok?: boolean } }).result?.ok).toBe(true);
    expect(methods()).toEqual(['auth_begin', 'auth', 'ping']);
    expect(_testBridgeCacheState().bridgeLegacyAuth).toBe(true);
    expect(mockProbeOwner).toHaveBeenCalledWith(PORT);
  });

  it.each(['other', 'unknown'] as const)('owner=%s:拒绝降级——明文 secret 从未上线,降级记忆不置位', { timeout: 10_000 }, async (owner) => {
    mockProbeOwner.mockResolvedValue(owner);
    const { setBridgeProjectDir, sendToBridge, _testBridgeCacheState } = await import('../src/core/bridge-client.js');
    setBridgeProjectDir(tmpProj);
    await expect(sendToBridge('ping', {}, 5000)).rejects.toThrow(/PEER_UNVERIFIED/);
    // 核心断言:只发过 auth_begin;带 secret 的明文 auth 从未发出
    expect(methods()).toEqual(['auth_begin']);
    expect(leaked()).toBe(false);
    expect(_testBridgeCacheState().bridgeLegacyAuth).toBe(false);
  });

  it('TTL 记忆分支同样过核验:记忆已置位后监听进程变为他人,断线重连不再发明文', { timeout: 10_000 }, async () => {
    const { setBridgeProjectDir, sendToBridge, _testBridgeCacheState } = await import('../src/core/bridge-client.js');
    setBridgeProjectDir(tmpProj);
    // 第一轮:self → 完成一次降级,记忆置位
    await sendToBridge('ping', {}, 5000);
    expect(_testBridgeCacheState().bridgeLegacyAuth).toBe(true);
    expect(methods().filter((m) => m === 'auth')).toHaveLength(1);
    // 服务端断开 → 下一次请求必须重连,走 TTL 记忆分支(直接明文,不探测)
    for (const s of clientSockets) s.destroy();
    await new Promise((r) => setTimeout(r, 100));
    mockProbeOwner.mockResolvedValue('other');

    await expect(sendToBridge('ping', {}, 5000)).rejects.toThrow(/PEER_UNVERIFIED/);
    expect(methods().filter((m) => m === 'auth')).toHaveLength(1);  // 没有新的明文 auth
    expect(mockProbeOwner).toHaveBeenLastCalledWith(PORT);
  });

  it('就绪探测(isBridgeReady)的降级分支同样过核验:owner=other → not ready 且明文 secret 从未上线', { timeout: 10_000 }, async () => {
    mockProbeOwner.mockResolvedValue('other');
    const { isBridgeReady } = await import('../src/core/bridge-client.js');
    const r = await isBridgeReady(tmpProj, 1500);
    expect(r.ready).toBe(false);
    expect(methods().length).toBeGreaterThan(0);  // 探测本身发出过 auth_begin
    expect(methods().every((m) => m === 'auth_begin')).toBe(true);
    expect(leaked()).toBe(false);
  });

  it('就绪探测:owner=self → 旧 bridge 经明文降级判 ready(兼容不受影响)', { timeout: 10_000 }, async () => {
    const { isBridgeReady } = await import('../src/core/bridge-client.js');
    const r = await isBridgeReady(tmpProj, 3000);
    expect(r.ready).toBe(true);
    expect(mockProbeOwner).toHaveBeenCalledWith(PORT);
  });

  it('GODOT_MCP_REQUIRE_CR_AUTH=true:硬锁优先——不降级,也不去查询归属', { timeout: 10_000 }, async () => {
    const prev = process.env.GODOT_MCP_REQUIRE_CR_AUTH;
    process.env.GODOT_MCP_REQUIRE_CR_AUTH = 'true';
    try {
      const { setBridgeProjectDir, sendToBridge, _testBridgeCacheState } = await import('../src/core/bridge-client.js');
      setBridgeProjectDir(tmpProj);
      await expect(sendToBridge('ping', {}, 5000)).rejects.toThrow();
      expect(methods()).toEqual(['auth_begin']);
      expect(leaked()).toBe(false);
      expect(_testBridgeCacheState().bridgeLegacyAuth).toBe(false);
      expect(mockProbeOwner).not.toHaveBeenCalled();
    } finally {
      if (prev === undefined) delete process.env.GODOT_MCP_REQUIRE_CR_AUTH;
      else process.env.GODOT_MCP_REQUIRE_CR_AUTH = prev;
    }
  });
});
