// 2026-12-07 明文降级前对端归属核验——真实环境集成(默认跳过,设 GODOT_MCP_E2E_PEER_OWNER=1 才跑)。
// 不替身 port-listener-owner:真的去查本机端口监听进程的归属(Windows 起 PowerShell,实测约 2s;
// Linux/macOS 用 ss / lsof)。对端是本进程内起的"旧版插件 / 旧版 bridge"形态(auth_begin 回
// JSON-RPC error),证明"监听进程属于本人 → 照旧明文降级"这条兼容路径在真实环境里走得通。
// "不是本人 / 核验不了 → 拒绝"这条路径无法在本机造出真实的他人监听,由替身用例覆盖:
// test/editor-connection.test.js、test/bridge-legacy-peer-owner.test.ts。
import { describe, it, expect, vi } from 'vitest';
import { WebSocketServer } from 'ws';
import { createServer, type Server, type Socket, type AddressInfo } from 'node:net';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EditorConnection } from '../src/core/EditorConnection.js';

describe.skipIf(!process.env.GODOT_MCP_E2E_PEER_OWNER)('明文降级归属核验(真实环境,需 GODOT_MCP_E2E_PEER_OWNER=1)', () => {
  it('editor:监听进程是本进程(本人)→ 照旧明文降级,连上并完成认证', { timeout: 30_000 }, async () => {
    const methods: string[] = [];
    const wss = new WebSocketServer({ port: 0 });
    wss.on('connection', (ws) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString()) as { id: number; method?: string };
        methods.push(String(msg.method));
        if (msg.method === 'auth_begin') {
          ws.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32001, message: 'Authentication required' } }));
          return;
        }
        ws.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { status: 'ok' } }));
      });
    });
    await new Promise<void>((resolve) => wss.on('listening', () => resolve()));
    const port = (wss.address() as AddressInfo).port;
    const conn = new EditorConnection({ port, reconnect: false, secret: 'e2e-real-editor-secret' });
    try {
      await conn.connect();
      expect(methods).toEqual(['auth_begin', 'auth']);
      expect((conn as unknown as { _useLegacyAuth: boolean })._useLegacyAuth).toBe(true);
    } finally {
      conn.disconnect();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    }
  });

  it('editor(纯 IPv6 ::1):监听进程是本进程(本人)→ TCPv6 核验通过并完成明文降级认证', { timeout: 30_000 }, async () => {
    const methods: string[] = [];
    const wss6 = new WebSocketServer({ host: '::1', port: 0 });
    wss6.on('connection', (ws) => {
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString()) as { id: number; method?: string };
        methods.push(String(msg.method));
        if (msg.method === 'auth_begin') {
          ws.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32001, message: 'Authentication required' } }));
          return;
        }
        ws.send(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { status: 'ok' } }));
      });
    });
    await new Promise<void>((resolve) => wss6.on('listening', () => resolve()));
    const port6 = (wss6.address() as AddressInfo).port;
    const conn = new EditorConnection({ host: '::1', port: port6, reconnect: false, secret: 'e2e-real-editor-ipv6-secret' });
    try {
      await conn.connect();
      expect(methods).toEqual(['auth_begin', 'auth']);
      expect((conn as unknown as { _useLegacyAuth: boolean })._useLegacyAuth).toBe(true);
    } finally {
      conn.disconnect();
      await new Promise<void>((resolve) => wss6.close(() => resolve()));
    }
  });

  it('bridge:监听进程是本进程(本人)→ 照旧明文降级,sendToBridge 成功', { timeout: 30_000 }, async () => {
    const SECRET = 'e2e-real-bridge-secret-0123456789abcdef';
    const registryDir = mkdtempSync(join(tmpdir(), 'gme-e2e-peer-reg-'));
    const tmpProj = mkdtempSync(join(tmpdir(), 'gme-e2e-peer-proj-'));
    const clientSockets: Socket[] = [];
    const methods: string[] = [];
    const server: Server = createServer();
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
          methods.push(String(msg.method));
          if (msg.method === 'auth_begin') {
            sock.write(JSON.stringify({ id: msg.id, error: { code: -32001, message: 'Authentication required' } }) + '\n');
          } else if (msg.method === 'auth') {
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
    const port = (server.address() as AddressInfo).port;
    vi.stubEnv('GODOT_MCP_BRIDGE_REGISTRY_DIR', registryDir);
    vi.stubEnv('GODOT_MCP_BRIDGE_PORT_OVERRIDE', String(port));
    mkdirSync(join(tmpProj, '.godot'), { recursive: true });
    writeFileSync(join(tmpProj, 'project.godot'), '[autoload]\n\nMCPBridge="*res://addons/mcp_bridge.gd"\n', 'utf-8');
    writeFileSync(join(tmpProj, '.godot', `mcp_bridge_${port}.secret`), SECRET, 'utf-8');
    try {
      const { setBridgeProjectDir, sendToBridge, resetBridgeState } = await import('../src/core/bridge-client.js');
      setBridgeProjectDir(tmpProj);
      const res = await sendToBridge('ping', {}, 10_000);
      expect((res as { result?: { ok?: boolean } }).result?.ok).toBe(true);
      expect(methods).toEqual(['auth_begin', 'auth', 'ping']);
      resetBridgeState();
      setBridgeProjectDir(null);
    } finally {
      vi.unstubAllEnvs();
      for (const s of clientSockets) s.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      rmSync(tmpProj, { recursive: true, force: true });
      rmSync(registryDir, { recursive: true, force: true });
    }
  });
});
