// test/bridge-utf8-chunked-decode.test.ts
// 2026-12-20(第四轮审查 L-4):bridge-client 的五个收包处理器原先逐块 data.toString() 解码 UTF-8,
// 多字节字符跨 TCP 块时被解成替换符——响应里的中文节点名 / 错误串偶发乱码(JSON 结构不受影响,
// 所以不报错、只是内容花掉)。修法:连接上 setEncoding('utf8'),半个字符由解码器自己拼。
//
// mock 策略同 test/bridge-auth-proof.test.ts:真实 TCP server 按 mcp_bridge.gd 协议应答
// challenge-response,比纯替身强(锁真实 socket 的分块时序),比 e2e 轻(无 Godot 进程)。
// 带中文的一行 JSON 拆成两段写出,断点落在第一个汉字的第 1、2 字节之间,两段之间隔一会儿——
// 同一 tick 里连续两次 write 可能被合成一段,拆不开就测不到跨块。

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { createServer, type Server, type Socket, type AddressInfo } from 'node:net';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SECRET = 'bridge-utf8-test-secret-0123456789abcdef';
const CHALLENGE = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const TEXT = '英雄名称';  // 每个汉字 UTF-8 占 3 字节
const CHUNK_GAP_MS = 20;
/** 为真时带中文的那一行拆成两段写出;为假时整行一次写出(mock 协议自证用)。 */
let splitLines = true;

/** 写出一行消息。拆分时断点取在第一个汉字的第 1、2 字节之间(首段末尾不是完整字符);
 *  不含中文的行整行写出。 */
function writeLine(sock: Socket, msg: unknown): Promise<void> {
  const bytes = Buffer.from(JSON.stringify(msg) + '\n', 'utf8');
  const cut = splitLines ? bytes.indexOf(Buffer.from(TEXT, 'utf8')) + 1 : 0;
  if (cut <= 0) {
    sock.write(bytes);
    return Promise.resolve();
  }
  sock.setNoDelay(true);
  sock.write(bytes.subarray(0, cut));
  return new Promise<void>((resolve) => {
    setTimeout(() => {
      if (!sock.destroyed) sock.write(bytes.subarray(cut));
      resolve();
    }, CHUNK_GAP_MS);
  });
}

describe('bridge 收包:多字节字符跨 TCP 块不乱码', () => {
  let server: Server;
  let tmpProj: string;
  let clientSockets: Socket[];
  let registryDir: string;
  let port: number;

  beforeAll(async () => {
    // registry 重定向到空临时目录(防测试机真实实例 registry 干扰);端口走 override 正门,
    // 动态端口出 scanSecretWindow 的固定窗口 9081-9090(同 test/bridge-auth-proof.test.ts)
    registryDir = mkdtempSync(join(tmpdir(), 'gme-utf8-reg-'));
    vi.stubEnv('GODOT_MCP_BRIDGE_REGISTRY_DIR', registryDir);
    server = createServer();
    server.on('connection', (sock) => {
      clientSockets.push(sock);
      let buf = '';
      sock.setEncoding('utf8');
      sock.on('data', (chunk: string) => {
        buf += chunk;
        const lines: string[] = [];
        let idx: number;
        while ((idx = buf.indexOf('\n')) !== -1) {
          lines.push(buf.substring(0, idx).trim());
          buf = buf.substring(idx + 1);
        }
        for (const line of lines) {
          if (!line) continue;
          const msg = JSON.parse(line) as { id?: number; method?: string };
          if (msg.method === 'auth_begin') {
            sock.write(JSON.stringify({ id: msg.id, result: { challenge: CHALLENGE } }) + '\n');
          } else if (msg.method === 'auth_proof') {
            sock.write(JSON.stringify({ id: msg.id, result: { authenticated: true } }) + '\n');
          } else if (msg.method === 'arm_push') {
            // 先推一条带中文的 bridge/event,写完再回响应(两行不能同时拆,否则字节交错)
            writeLine(sock, { method: 'bridge/event', params: { type: 'test', label: TEXT } })
              .then(() => writeLine(sock, { id: msg.id, result: { ok: true } }));
          } else {
            writeLine(sock, { id: msg.id, result: { ok: true, name: TEXT } });
          }
        }
      });
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    port = (server.address() as AddressInfo).port;
    vi.stubEnv('GODOT_MCP_BRIDGE_PORT_OVERRIDE', String(port));
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(registryDir, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    clientSockets = [];
    splitLines = true;
    // 临时项目:autoload 预检(project.godot 含 MCPBridge)+ 指定端口 secret 文件
    tmpProj = mkdtempSync(join(tmpdir(), 'gme-utf8-proj-'));
    mkdirSync(join(tmpProj, '.godot'), { recursive: true });
    writeFileSync(join(tmpProj, 'project.godot'), '[autoload]\n\nMCPBridge="*res://addons/mcp_bridge.gd"\n', 'utf-8');
    writeFileSync(join(tmpProj, '.godot', `mcp_bridge_${port}.secret`), SECRET, 'utf-8');
  });

  afterEach(async () => {
    const { resetBridgeState, setBridgeProjectDir, registerBridgePushHandler } = await import('../src/core/bridge-client.js');
    resetBridgeState();
    setBridgeProjectDir(null);
    registerBridgePushHandler(null);
    for (const s of clientSockets) s.destroy();
    rmSync(tmpProj, { recursive: true, force: true });
  });

  it('响应 result 里的中文字段逐字还原(断点落在汉字中间)', async () => {
    const { setBridgeProjectDir, sendToBridge } = await import('../src/core/bridge-client.js');
    setBridgeProjectDir(tmpProj);
    const res = await sendToBridge('query', {}, 5000) as { result?: { ok?: boolean; name?: string } };
    expect(res.result?.ok).toBe(true);
    expect(res.result?.name).toBe(TEXT);
    expect(res.result?.name).not.toContain('�');
  }, 10_000);

  it('推送消息 params 里的中文字段逐字还原', async () => {
    const { setBridgeProjectDir, sendToBridge, registerBridgePushHandler } = await import('../src/core/bridge-client.js');
    setBridgeProjectDir(tmpProj);
    const pushes: Record<string, unknown>[] = [];
    registerBridgePushHandler((params) => { pushes.push(params); });
    await sendToBridge('arm_push', {}, 5000);
    expect(pushes).toEqual([{ type: 'test', label: TEXT }]);
  }, 10_000);

  it('整行一次到达时同样正确(mock 协议自证)', async () => {
    splitLines = false;
    const { setBridgeProjectDir, sendToBridge } = await import('../src/core/bridge-client.js');
    setBridgeProjectDir(tmpProj);
    const res = await sendToBridge('query', {}, 5000) as { result?: { ok?: boolean; name?: string } };
    expect(res.result?.name).toBe(TEXT);
  }, 10_000);
});
