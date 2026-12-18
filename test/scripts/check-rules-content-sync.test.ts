import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

// scripts/check-rules-content-sync.mjs 的回归测试(2026-12-18)。
// 规则副本分居 .claude/rules/ 与 docs/rules/ 之后,对账脚本多了「两目录并集 + 重名」逻辑;
// 门禁在被测树上一致时恒绿,坏了也没人知道——这里用临时夹具 + 桩模块走真实 CLI 入口,
// 验证每种失配都能红。真实仓库的一致性由 CI 的 `STRICT=1 npm run check:rules-sync` 端到端验证。

const SCRIPT = fileURLToPath(new URL('../../scripts/check-rules-content-sync.mjs', import.meta.url));

let root: string;

const CORE_FILE = '# core\n\n> 适用于 godot-mcp-enhanced v0.41.0+\n\ncore 正文\n';
const UI_FILE = '# ui\n\n> 适用于 godot-mcp-enhanced v0.41.0+\n\nscene(action="read")\n';
/** 模板侧:版本行是分发占位,经脚本归一化后应与规则副本的 v0.41.0+ 相等 */
const asTemplate = (file: string): string => file.replace('v0.41.0+', '{{MCP_VERSION}}+');

function write(rel: string, content: string): void {
  mkdirSync(join(root, rel, '..'), { recursive: true });
  writeFileSync(join(root, rel), content);
}

function writeTemplates(core: string, ui: string): void {
  write(
    'build/tools/rule-templates.js',
    `export const DETAILED_RULE_TEMPLATES = ${JSON.stringify({ 'godot-mcp-core.md': core, 'godot-mcp-ui.md': ui })};`,
  );
}

/** 最小夹具:core 在 .claude/rules/、ui 在 docs/rules/(2026-12-17 起的布局),与模板逐字一致 */
function makeFixture(): void {
  root = mkdtempSync(join(tmpdir(), 'rules-sync-'));
  // 夹具里的桩模块是 ESM,需要 package.json 声明 type(与真实仓库一致)
  write('package.json', '{"type":"module"}');
  writeTemplates(asTemplate(CORE_FILE), asTemplate(UI_FILE));
  // 事实对账层的桩:只有一个工具 scene,action enum 只有 read
  write('build/module-loader.js', 'export function registerAllModules() {}');
  write(
    'build/core/tool-registry.js',
    "export function getAllToolDefinitions() { return [{ name: 'scene', inputSchema: { properties: { action: { enum: ['read'] } } } }]; }",
  );
  // GD 端口常量(脚本用正则从源文件提取)
  write('addons/godot_mcp_server/websocket_server.gd', 'var _base_port := 9090\nvar _max_port := 9095\n');
  write('src/scripts/mcp_bridge.gd', 'const PORT_DEFAULT := 9081\nconst PORT_ATTEMPTS := 3\n');
  write('.claude/rules/godot-mcp-core.md', CORE_FILE);
  write('docs/rules/godot-mcp-ui.md', UI_FILE);
}

interface RunResult {
  status: number;
  stdout: string;
  stderr: string;
}

/** 走真实 CLI 入口(strict=true 即 CI 的 STRICT=1 口径);advisory 模式 exit 0 也会写 stderr,故用 spawnSync 两侧都收 */
function run(strict = true): RunResult {
  const r = spawnSync(process.execPath, [SCRIPT, '--root', root], {
    env: { ...process.env, STRICT: strict ? '1' : '0' },
    encoding: 'utf-8',
  });
  return { status: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

beforeEach(makeFixture);
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('check-rules-content-sync(规则副本对账门禁)', () => {
  it('规则分居两目录且与模板一致时通过', () => {
    const r = run();
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/OK: 2 个模板与规则副本\(\.claude\/rules\/、docs\/rules\/\)双向对账一致/);
  });

  it('两目录出现同名副本时红——靠前的会掩盖靠后者的 drift', () => {
    write('docs/rules/godot-mcp-core.md', CORE_FILE);
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/规则副本重名.*godot-mcp-core\.md/);
  });

  it('规则副本与模板内容漂移时红,并指出首个差异行', () => {
    write('docs/rules/godot-mcp-ui.md', `${UI_FILE}多出来的一行\n`);
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/godot-mcp-ui\.md 内容不一致\(归一化后\): 首个差异在第 6 行/);
  });

  it('模板有键而两个目录都没有对应文件时红', () => {
    rmSync(join(root, 'docs/rules/godot-mcp-ui.md'));
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/缺文件: godot-mcp-ui\.md/);
  });

  it('规则引用了运行时 enum 里没有的 action 时红——两份一致地错靠事实对账层拦', () => {
    const wrong = UI_FILE.replace('action="read"', 'action="delete"');
    writeTemplates(asTemplate(CORE_FILE), asTemplate(wrong));
    write('docs/rules/godot-mcp-ui.md', wrong);
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/\[factual\] godot-mcp-ui\.md: `scene\(action="delete"\)` 不在运行时 enum/);
  });

  it('非 STRICT(advisory)模式下有 drift 也 exit 0,只在 stderr 提示', () => {
    write('docs/rules/godot-mcp-ui.md', `${UI_FILE}多出来的一行\n`);
    const r = run(false);
    expect(r.status).toBe(0);
    expect(r.stderr).toMatch(/advisory: 1 处不一致\/失实/);
  });

  it('build 产物缺失时直接红并提示先构建', () => {
    rmSync(join(root, 'build/tools/rule-templates.js'));
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/请先 npm run build/);
  });
});
