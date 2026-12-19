import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleTool } from '../../src/tools/validation.js';
import type { ToolContext, ToolResult } from '../../src/types.js';

// 2026-12-19(五仓库借鉴点定向深挖 第 16 条小改):analyze_error 此前不带项目上下文调用分析器,
// 所以附不上出错行的源码片段。现在可选传 project_path;不传时行为不变。
describe('validation.analyze_error 可选 project_path(2026-12-19)', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'gme-analyze-error-'));
    writeFileSync(join(dir, 'player.gd'), 'extends Node\n\nfunc _ready() -> void:\n\tvar speed = missing_symbol\n\tprint(speed)\n');
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const output = [
    'SCRIPT ERROR: Parse Error: Identifier "missing_symbol" not found in the current scope.',
    '          at: res://player.gd:4',
    '',
  ].join('\n');

  async function run(extra: Record<string, unknown>): Promise<{ errors: Array<{ file?: string; line?: number; snippet?: string }> }> {
    const result = (await handleTool('validation', { action: 'analyze_error', output, ...extra }, {} as unknown as ToolContext)) as ToolResult;
    const text = result.content.map(c => (c.type === 'text' ? c.text : '')).join('');
    return JSON.parse(text) as { errors: Array<{ file?: string; line?: number; snippet?: string }> };
  }

  it('传了 project_path:出错行附源码片段', async () => {
    const { errors } = await run({ project_path: dir });
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]!.file).toBe('res://player.gd');
    expect(errors[0]!.line).toBe(4);
    expect(errors[0]!.snippet).toContain('var speed = missing_symbol');
  });

  it('不传 project_path:行为不变,不附片段', async () => {
    const { errors } = await run({});
    expect(errors.length).toBeGreaterThan(0);
    for (const e of errors) expect(e.snippet).toBeUndefined();
  });

  it('project_path 为空白字符串:按没传处理', async () => {
    const { errors } = await run({ project_path: '   ' });
    for (const e of errors) expect(e.snippet).toBeUndefined();
  });
});

// 2026-12-19 实测补:上面用的位置行 `at: res://player.gd:4` 是手写的,真引擎不这么输出。
// Godot 4.7.2 的位置行带函数上下文——解析错误是 `at: GDScript::reload (res://x.gd:行)`,
// 运行期脚本错误是 `at: _init (res://x.gd:行)`,引擎自身的错误是 `at: get_node (scene/main/node.cpp:行)`。
// 此前解析器不认这种写法:整段被当成文件名、行号为空,片段附不上。下面三条用真实输出原样钉住。
describe('validation.analyze_error 按真实引擎的位置行写法解析(2026-12-19)', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'gme-analyze-error-real-'));
    writeFileSync(
      join(dir, 'player.gd'),
      ['extends Node', '', 'func _ready() -> void:', '\tvar total: int = 0', '\tprint(totl)', '\tprint(total)', ''].join('\n'),
    );
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  type Row = { type: string; file?: string; line?: number; function?: string; snippet?: string };
  async function analyze(output: string): Promise<Row[]> {
    const result = (await handleTool('validation', { action: 'analyze_error', output, project_path: dir }, {} as unknown as ToolContext)) as ToolResult;
    const text = result.content.map(c => (c.type === 'text' ? c.text : '')).join('');
    return (JSON.parse(text) as { errors: Row[] }).errors;
  }

  it('解析错误:at: GDScript::reload (res://player.gd:4) → 文件、行号、片段', async () => {
    const errors = await analyze(
      [
        'SCRIPT ERROR: Parse Error: Identifier "totl" not declared in the current scope.',
        '         at: GDScript::reload (res://player.gd:4)',
        'ERROR: Failed to load script "res://player.gd" with error "Parse error".',
        '',
      ].join('\n'),
    );
    expect(errors[0]!.type).toBe('parse_error');
    expect(errors[0]!.file).toBe('res://player.gd');
    expect(errors[0]!.line).toBe(4);
    expect(errors[0]!.function).toBe('reload');
    expect(errors[0]!.snippet).toContain('var total: int = 0');
  });

  it('运行期脚本错误:at: _init (res://player.gd:5) → 文件、行号、片段', async () => {
    const errors = await analyze(
      ['SCRIPT ERROR: Out of bounds get index \'5\' (on base: \'Array\')', '         at: _init (res://player.gd:5)', ''].join('\n'),
    );
    expect(errors[0]!.file).toBe('res://player.gd');
    expect(errors[0]!.line).toBe(5);
    expect(errors[0]!.function).toBe('_init');
    expect(errors[0]!.snippet).toContain('print(totl)');
  });

  it('引擎自身的错误:at: get_node (scene/main/node.cpp:1975) → 记位置,不附片段', async () => {
    const errors = await analyze(
      ['ERROR: Node not found: "Missing" (relative to "Node").', '   at: get_node (scene/main/node.cpp:1975)', ''].join('\n'),
    );
    expect(errors[0]!.file).toBe('scene/main/node.cpp');
    expect(errors[0]!.line).toBe(1975);
    expect(errors[0]!.function).toBe('get_node');
    expect(errors[0]!.snippet).toBeUndefined();
  });

  // 内置代码审查(2026-12-19,high):lambda 帧的函数名是 <anonymous lambda>,带空格,不是一个词。
  it('lambda 帧:at: <anonymous lambda> (res://player.gd:5) → 照样解析', async () => {
    const errors = await analyze(
      ['SCRIPT ERROR: Out of bounds get index \'5\' (on base: \'Array\')', '         at: <anonymous lambda> (res://player.gd:5)', ''].join('\n'),
    );
    expect(errors[0]!.file).toBe('res://player.gd');
    expect(errors[0]!.line).toBe(5);
    expect(errors[0]!.function).toBe('<anonymous lambda>');
    expect(errors[0]!.snippet).toContain('print(totl)');
  });
});
