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
