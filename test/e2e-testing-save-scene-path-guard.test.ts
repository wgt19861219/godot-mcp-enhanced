// test/e2e-testing-save-scene-path-guard.test.ts — save_scene 显式路径守卫 GDScript suite 经 editor 路由真跑
//
// 2026-12-01 符号链接路径校验修复(任务 3):scene_commands.gd 新增 validate_save_path 字面检查
// (拒 '..' 段、拒项目外路径),配套 testing/suites/test_save_scene_path_guard.gd 6 个纯函数测试。
// 复用 e2e-testing-undo-manager.test.ts 的 spawn + EditorToolExecutor 模式,经 testing 工具
// test_run action 真跑该 suite。套件不依赖活动场景,无 skip 分支:suite 返 error 直接失败。
//
// 前提:E2E_EDITOR=1 + GODOT_PATH + GUI editor。CI godot-matrix 跑不了(headless),
// 走 .github/workflows/editor-e2e.yml(每日 cron + 手动触发)。
// 2026-12-19 推送后审查修复:此前该 workflow 没有步骤点名本文件,vitest.config.ts 的两个池
// 清单也没收录,用例从不运行;E2E_EDITOR=1 时还会留在并行池与串行池的自 spawn e2e 互踩。
// 现已加进 godot-integration 串行池(共用 real-project / 9090 / mcp_editor.key)。
// 接线后实测:editor 打开低版本项目会升级 config/features 并重写夹具的 project.godot(等于默认值的
// 键被省略,base key file_logging/enable_file_logging=false 随之丢失)。不还原会留下工作区改动,并让
// 随后的 P0-2a 契约测试读到缺 base key 的夹具而失败——beforeAll 备份,afterAll 等 editor 退出后写回。
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { spawn, type ChildProcess } from 'child_process';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import net from 'net';
import { EditorConnection } from '../src/core/EditorConnection.js';
import { EditorToolExecutor } from '../src/core/EditorToolExecutor.js';
import { readEditorSecret } from '../src/core/editor-auth.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const GODOT_PATH = process.env.GODOT_PATH || '';
const REAL_PROJECT = resolve(__dirname, 'fixtures', 'real-project');
const EDITOR_PORT = 9090;

const hasGodot = existsSync(GODOT_PATH);
const hasProject = existsSync(REAL_PROJECT)
  && existsSync(resolve(REAL_PROJECT, 'project.godot'))
  && existsSync(resolve(REAL_PROJECT, 'addons', 'godot_mcp_server', 'plugin.cfg'));
const hasEditorFlag = !!process.env.E2E_EDITOR;
const canRun = hasGodot && hasProject && hasEditorFlag;

if (!canRun) {
  const reasons: string[] = [];
  if (!hasGodot) reasons.push(`GODOT_PATH 未设或不存在(当前: ${GODOT_PATH || '<空>'})`);
  if (!hasProject) reasons.push(`real-project fixture 不完整(需 project.godot + addons/godot_mcp_server/plugin.cfg): ${REAL_PROJECT}`);
  if (!hasEditorFlag) reasons.push('E2E_EDITOR=1 未设(需 GUI editor + 插件 + 自管 spawn)');
  process.stderr.write(`[skip] testing save_scene_path_guard suite skipped — ${reasons.join('; ')}.\n`);
}

async function isPortOpen(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    sock.setTimeout(500);
    sock.once('connect', () => { sock.destroy(); resolve(true); });
    sock.once('error', () => resolve(false));
    sock.once('timeout', () => { sock.destroy(); resolve(false); });
    sock.connect(port, host);
  });
}

describe.skipIf(!canRun)('e2e testing: save_scene_path_guard suite 经 editor test_run 真跑', { timeout: 120_000, sequential: true }, () => {
  let editor: ChildProcess | null = null;
  let conn: EditorConnection | null = null;
  let exec: EditorToolExecutor | null = null;
  let originalProjectGodot: Buffer | null = null;

  beforeAll(async () => {
    // 备份夹具的 project.godot(见文件头):须在 spawn editor 之前读
    originalProjectGodot = readFileSync(resolve(REAL_PROJECT, 'project.godot'));
    // spawn editor 非 detached(拿可 kill 的 pid)+ 等就绪(WS 9090 LISTEN)
    editor = spawn(GODOT_PATH, ['--editor', '--path', REAL_PROJECT], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GODOT_MCP_EDITOR_PERSISTENT_SECRET: 'true' },
    });
    editor.on('exit', (code) => {
      if (editor!.exitCode !== null && code !== 0) {
        process.stderr.write(`[E2E-DIAG] editor exit code=${code}\n`);
      }
    });
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      if (await isPortOpen(EDITOR_PORT, '127.0.0.1')) break;
      if (editor.exitCode !== null) throw new Error(`editor 启动后立即退出(exitCode=${editor.exitCode})`);
      await new Promise((r) => setTimeout(r, 500));
    }
    if (editor.exitCode !== null) throw new Error('editor 30s 内未就绪');

    // 等 editor secret 可读(plugin _ready 跑完生成)
    const secret = readEditorSecret(REAL_PROJECT);
    if (!secret) throw new Error(`未能从 ${REAL_PROJECT}/.godot/mcp_editor.key 读 secret`);

    conn = new EditorConnection({
      host: '127.0.0.1', port: EDITOR_PORT, secret,
      shouldReconnect: false, // 单次测试不需要重连
    });
    await conn.connect();
    exec = new EditorToolExecutor(conn);
  }, 60_000);

  afterAll(async () => {
    try { conn?.disconnect(); } catch { /* best effort */ }
    if (editor && editor.exitCode === null) {
      const proc = editor;
      const exited = new Promise<void>((done) => {
        proc.once('exit', () => done());
        setTimeout(done, 2000); // 兜底:最多等 2 秒
      });
      try { proc.kill('SIGKILL'); } catch { /* best effort */ }
      await exited;
    }
    // editor 退出后写回夹具;内容没变就不写,免得白动 mtime
    const projectGodotPath = resolve(REAL_PROJECT, 'project.godot');
    if (originalProjectGodot && !readFileSync(projectGodotPath).equals(originalProjectGodot)) {
      writeFileSync(projectGodotPath, originalProjectGodot);
    }
  }, 10_000);

  it('test_run suite=save_scene_path_guard 返测试结果(failed=0)', async () => {
    const result = await exec!.execute('testing', {
      action: 'run',
      project_path: REAL_PROJECT,
      suite: 'save_scene_path_guard',
    });
    const parsed = JSON.parse((result.content[0] as { text: string }).text);
    expect(parsed).toBeDefined();
    if (parsed.error) {
      // 套件是纯函数测试,不依赖活动场景,不存在合法 skip——error 即失败
      throw new Error(`save_scene_path_guard suite 返 error: ${parsed.error.message ?? parsed.error}`);
    }
    // 扁平契约:suites_run 含 save_scene_path_guard,至少 6 个测试,failed 必须 0
    expect(parsed.suites_run).toContain('save_scene_path_guard');
    expect(parsed.total ?? 0).toBeGreaterThanOrEqual(6);
    expect(parsed.failed ?? 0).toBe(0);
    process.stderr.write(`[save_scene_path_guard] suite 结果: ${JSON.stringify({ total: parsed.total, passed: parsed.passed, failed: parsed.failed, skipped: parsed.skipped })}\n`);
  });
});
