// 修复批 Task 4(独立审查次要 2、6):analyze_error 对着真引擎的完整原始输出回归。
// 夹具 test/fixtures/analyze-error/*.txt 是 Godot 4.7.2 的原始输出——文件头注明引擎版本、触发脚本、
// 命令与退出码,2026-12-19 由仓库外的采集脚本重跑待实测 E 的 15 个样本得到,勿手改;
// project/ 下是对应的触发脚本,供源码片段功能读取。
// test/tools/error-analyzer-real-messages.test.ts 逐条看单行报错;这里看整段:后果行有没有被重复计数、
// 多条错误的先后、位置与片段、每条建议都没有双句号。不依赖 GODOT_PATH——跑的是分析器,不是引擎。

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { analyzeOutput, type ParsedError } from '../../src/error-analyzer.js';

const FIXTURES = resolve(import.meta.dirname, '..', 'fixtures', 'analyze-error');
const IDS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8'];

interface Fixture {
  id: string;
  header: string[];
  /** 引擎原始输出(标准输出在前、错误输出在后),一行一个元素——就是 analyzeOutput 收到的形态。 */
  lines: string[];
}

function loadFixture(id: string): Fixture {
  const raw = readFileSync(join(FIXTURES, `${id}.txt`), 'utf-8').replace(/\r\n/g, '\n');
  const cut = raw.indexOf('\n---\n');
  expect(cut, `${id}.txt 缺少文件头与正文之间的分隔行`).toBeGreaterThan(0);
  return {
    id,
    header: raw.slice(0, cut).split('\n').filter((l) => l.startsWith('# ')),
    lines: raw.slice(cut + '\n---\n'.length).split('\n'),
  };
}

/** 一条错误的预期。suggest 是建议里必须出现的关键片段。 */
interface ExpectedError {
  type: ParsedError['type'];
  suggest: string;
  /** 出错位置在项目脚本里:应解析出 file / line 并附上源码片段。 */
  script?: { file: string; line: number };
  /** 出错位置在引擎自己的源码里:file 以 .cpp 结尾,没有源码片段。 */
  engineSource?: boolean;
}

interface ExpectedSample {
  errors: ExpectedError[];
  /** 原始输出里必须原样出现的行——夹具要保留上下文(比如后果行),这些逻辑才有东西可测。 */
  rawContains: string[];
}

const COMPILE = 'ERROR: Failed to load script "res://%s" with error "Parse error".';
const EXPECTED: Record<string, ExpectedSample> = {
  c1: {
    errors: [{ type: 'parse_error', suggest: '"totl" is not declared in the current scope', script: { file: 'res://c1.gd', line: 5 } }],
    rawContains: [COMPILE.replace('%s', 'c1.gd')],
  },
  c2: {
    errors: [{ type: 'parse_error', suggest: '"recalculate_score()" does not exist on self', script: { file: 'res://c2.gd', line: 4 } }],
    rawContains: [COMPILE.replace('%s', 'c2.gd')],
  },
  c3: {
    errors: [{ type: 'parse_error', suggest: 'passes 0 argument(s) but expects at least 1', script: { file: 'res://c3.gd', line: 4 } }],
    rawContains: [COMPILE.replace('%s', 'c3.gd')],
  },
  c4: {
    errors: [
      { type: 'type_error', suggest: 'A value of type "String" is assigned where "int" is expected', script: { file: 'res://c4.gd', line: 4 } },
      { type: 'type_error', suggest: 'Variable "count" is declared as int but the assigned value is of type String', script: { file: 'res://c4.gd', line: 4 } },
    ],
    rawContains: [COMPILE.replace('%s', 'c4.gd')],
  },
  c5: {
    errors: [{ type: 'parse_error', suggest: "can't be written directly in the class body", script: { file: 'res://c5.gd', line: 3 } }],
    rawContains: [COMPILE.replace('%s', 'c5.gd')],
  },
  c6: {
    errors: [{ type: 'parse_error', suggest: 'Preload file "res://does_not_exist.gd" does not exist', script: { file: 'res://c6.gd', line: 3 } }],
    rawContains: [COMPILE.replace('%s', 'c6.gd')],
  },
  c7: {
    errors: [{ type: 'type_error', suggest: 'Variable "n" is declared as Node2D but the assigned value is of type Label', script: { file: 'res://c7.gd', line: 4 } }],
    rawContains: [COMPILE.replace('%s', 'c7.gd')],
  },
  r1: {
    errors: [
      { type: 'script_error', suggest: 'Node "Missing" was not found relative to "Node"', engineSource: true },
      { type: 'null_reference', suggest: "'name' was used on an object that is null", script: { file: 'res://r1.gd', line: 5 } },
    ],
    rawContains: ['ERROR: Node not found: "Missing" (relative to "Node").'],
  },
  r2: {
    errors: [{ type: 'runtime_error', suggest: 'index 5 is outside the valid range', script: { file: 'res://r2.gd', line: 5 } }],
    rawContains: ["SCRIPT ERROR: Out of bounds get index '5' (on base: 'Array')"],
  },
  r3: {
    errors: [{ type: 'null_reference', suggest: "The object was freed (free() / queue_free()) before 'name' was used", script: { file: 'res://r3.gd', line: 6 } }],
    rawContains: ["SCRIPT ERROR: Invalid access to property or key 'name' on a base object of type 'previously freed'."],
  },
  r4: {
    errors: [{ type: 'runtime_error', suggest: 'Integer division by zero', script: { file: 'res://r4.gd', line: 6 } }],
    rawContains: ["SCRIPT ERROR: Division by zero error in operator '/'."],
  },
  r5: {
    errors: [{ type: 'runtime_error', suggest: 'JSON.parse_string() got invalid JSON', engineSource: true }],
    rawContains: ['ERROR: Parse JSON failed. Error at line 0: Expected key'],
  },
  r6: {
    errors: [
      { type: 'runtime_error', suggest: 'File/resource not found: res://missing_scene.tscn', engineSource: true },
      { type: 'runtime_error', suggest: 'File/resource not found: res://missing_scene.tscn', engineSource: true },
      { type: 'null_reference', suggest: "'instantiate' was used on an object that is null", script: { file: 'res://r6.gd', line: 5 } },
    ],
    rawContains: ["ERROR: Cannot open file 'res://missing_scene.tscn'."],
  },
  r7: {
    errors: [{ type: 'type_error', suggest: "Property 'textt' can't be set on Label", script: { file: 'res://r7.gd', line: 5 } }],
    rawContains: ["SCRIPT ERROR: Invalid assignment of property or key 'textt' with value of type 'String' on a base object of type 'Label'."],
  },
  r8: {
    errors: [
      { type: 'parse_error', suggest: '"new" does not exist on Dictionary', script: { file: 'res://r8.gd', line: 4 } },
      { type: 'parse_error', suggest: '"new()" does not exist on Dictionary', script: { file: 'res://r8.gd', line: 4 } },
      { type: 'parse_error', suggest: "can't be inferred from its initial value", script: { file: 'res://r8.gd', line: 4 } },
    ],
    rawContains: [COMPILE.replace('%s', 'r8.gd')],
  },
};

describe('analyze_error 对真引擎的完整原始输出(test/fixtures/analyze-error)', () => {
  it('15 个样本的夹具齐全,文件头写明采集自 Godot 4.7.2', () => {
    for (const id of IDS) {
      const fixture = loadFixture(id);
      expect(fixture.header.join('\n'), `${id}.txt 的文件头`).toContain('v4.7.2');
      expect(fixture.header.join('\n'), `${id}.txt 的文件头要写明触发脚本`).toContain(`project/${id}.gd`);
      expect(existsSync(join(FIXTURES, 'project', `${id}.gd`)), `project/${id}.gd 要在`).toBe(true);
      expect(Object.keys(EXPECTED).sort(), '预期表与夹具一一对应').toEqual([...IDS].sort());
    }
  });

  it.each(IDS)('%s:错误条数、类型顺序、位置、片段与建议都符合预期', (id) => {
    const fixture = loadFixture(id);
    const expected = EXPECTED[id]!;
    for (const mustHave of expected.rawContains) {
      expect(fixture.lines.some((l) => l.trim() === mustHave), `${id} 的原始输出里应有这一行:${mustHave}`).toBe(true);
    }

    const result = analyzeOutput(fixture.lines, { projectPath: join(FIXTURES, 'project') });

    expect(result.hasErrors).toBe(true);
    const errors = result.errors;
    expect(errors.map((e) => e.type), `${id} 的错误类型顺序`).toEqual(expected.errors.map((e) => e.type));
    errors.forEach((error, index) => {
      const want = expected.errors[index]!;
      const label = `${id} 第 ${index + 1} 条错误(${error.message.slice(0, 60)})`;
      expect(error.suggestion, `${label} 的建议`).toContain(want.suggest);
      if (want.script) {
        expect(error.file, `${label} 的文件`).toBe(want.script.file);
        expect(error.line, `${label} 的行号`).toBe(want.script.line);
        expect(error.snippet, `${label} 应附源码片段`).toContain('>');
      }
      if (want.engineSource) {
        expect(error.file ?? '', `${label} 的文件是引擎源码`).toMatch(/\.cpp$/);
        expect(error.snippet, `${label} 不应有项目源码片段`).toBeUndefined();
      }
    });
  });

  it('15 个样本合计 21 条错误,其中 17 条带源码片段', () => {
    const all = IDS.flatMap((id) => analyzeOutput(loadFixture(id).lines, { projectPath: join(FIXTURES, 'project') }).errors);
    expect(all).toHaveLength(21);
    expect(all.filter((e) => e.snippet)).toHaveLength(17);
  });

  it('所有建议里都没有双句号', () => {
    const suggestions = IDS.flatMap((id) => analyzeOutput(loadFixture(id).lines).suggestions);
    expect(suggestions.length).toBeGreaterThan(15);
    for (const text of suggestions) expect(text, `双句号:${text}`).not.toContain('..');
  });
});
