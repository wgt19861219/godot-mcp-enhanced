// 修复批 Task 4(2026-12-19,待实测 E 记下的五条):analyzeOutput 对真实引擎报错的分类、建议与计数。
// 用例里的报错行是 Godot 4.7.2 headless 的原文(2026-12-19 实测 E;触发脚本写在每条旁边,原始日志在仓库外)。
// 五条缺口:① 未定义标识符 / 参数太少 / 类型不符都归成「检查冒号、缩进、拼写」;② null instance 与
// previously freed 没判成 null_reference;③ 越界、除零、已释放对象只有一句通用建议;④ 编译错误后面那行
// 「Failed to load script」被当成第二条错误计数;⑤ 建议里有「..」双句号。

import { describe, it, expect } from 'vitest';
import { analyzeOutput, type ParsedError } from '../../src/error-analyzer.js';

/** Godot 编译失败时的三行块:解析错误行、位置行、加载失败行(引擎原文格式)。 */
const compile = (message: string, file = 'res://x.gd', line = 5): string[] => [
  `SCRIPT ERROR: Parse Error: ${message}`,
  `   at: GDScript::reload (${file}:${line})`,
  `ERROR: Failed to load script "${file}" with error "Parse error".`,
];
/** 运行期脚本错误的两行块。 */
const runtime = (message: string, func = '_init', file = 'res://x.gd', line = 5): string[] => [
  `SCRIPT ERROR: ${message}`,
  `   at: ${func} (${file}:${line})`,
];
const first = (lines: string[]): ParsedError => analyzeOutput(lines).errors[0]!;

const GENERIC = 'Check for missing colons';
const collected: ParsedError[] = [];

describe('编译错误按报错原文给专属建议(真实引擎原文)', () => {
  it('未定义标识符: print(totl)(声明的是 total)', () => {
    const e = first(compile('Identifier "totl" not declared in the current scope.'));
    collected.push(e);
    expect(e.type).toBe('parse_error');
    expect(e.suggestion).toContain('"totl"');
    expect(e.suggestion).toContain('not declared');
    expect(e.suggestion).not.toContain(GENERIC);
  });

  it('未定义标识符是 autoload 或全局类名时:判成 headless_limitation(与运行期那条规则同口径)', () => {
    const lines = compile('Identifier "Game" not declared in the current scope.');
    const e = analyzeOutput(lines, { autoloadNames: ['Game'] }).errors[0]!;
    expect(e.type).toBe('headless_limitation');
    expect(e.suggestion).toContain('"Game"');
  });

  it('调用不存在的函数: recalculate_score()', () => {
    const e = first(compile('Function "recalculate_score()" not found in base self.'));
    collected.push(e);
    expect(e.suggestion).toContain('"recalculate_score()"');
    expect(e.suggestion).toContain('self');
    expect(e.suggestion).not.toContain(GENERIC);
  });

  it('成员不存在: Dictionary 上找 new', () => {
    const e = first(compile('Cannot find member "new" in base "Dictionary".'));
    collected.push(e);
    expect(e.suggestion).toContain('"new"');
    expect(e.suggestion).toContain('Dictionary');
  });

  it('参数太少: len()', () => {
    const e = first(compile('Too few arguments for "len()" call. Expected at least 1 but received 0.'));
    collected.push(e);
    expect(e.suggestion).toContain('"len()"');
    expect(e.suggestion).toContain('at least 1');
    expect(e.suggestion).toContain('0');
    expect(e.suggestion).not.toContain(GENERIC);
  });

  it('类型不符的赋值: var count: int = "seven"(引擎打两行,两行都判成 type_error)', () => {
    const lines = [
      ...compile('Cannot assign a value of type "String" as "int".').slice(0, 2),
      ...compile('Cannot assign a value of type String to variable "count" with specified type int.').slice(0, 2),
      'ERROR: Failed to load script "res://x.gd" with error "Parse error".',
    ];
    const result = analyzeOutput(lines);
    expect(result.errors).toHaveLength(2);
    expect(result.errors.every((e) => e.type === 'type_error')).toBe(true);
    expect(result.errors[1]!.suggestion).toContain('"count"');
    expect(result.errors[1]!.suggestion).toContain('int');
    expect(result.errors[1]!.suggestion).toContain('String');
    collected.push(...result.errors);
  });

  it('父类类型装不下子类实例: var n: Node2D = Label.new()', () => {
    const e = first(compile('Cannot assign a value of type Label to variable "n" with specified type Node2D.'));
    collected.push(e);
    expect(e.type).toBe('type_error');
    expect(e.suggestion).toContain('"n"');
    expect(e.suggestion).toContain('Node2D');
    expect(e.suggestion).toContain('Label');
  });

  it('类层级写语句: add_child(Node.new()) 直接写在类体里', () => {
    const e = first(compile('Unexpected identifier "add_child" in class body.'));
    collected.push(e);
    expect(e.suggestion).toContain('"add_child"');
    expect(e.suggestion).toContain('_ready');
  });

  it('preload 不存在的文件', () => {
    const e = first(compile('Preload file "res://does_not_exist.gd" does not exist.'));
    collected.push(e);
    expect(e.suggestion).toContain('res://does_not_exist.gd');
  });

  it('推断不出类型: var d := Dictionary.new() 连带出的那条', () => {
    const e = first(compile('Cannot infer the type of "d" variable because the value doesn\'t have a set type.'));
    collected.push(e);
    expect(e.suggestion).toContain('"d"');
  });

  it('对照表都不中时退回通用句,而且不再出现双句号', () => {
    const e = first(compile('Expected ":" after "if" condition.'));
    collected.push(e);
    expect(e.suggestion).toContain('Expected ":" after "if" condition.');
    expect(e.suggestion).toContain(GENERIC);
    expect(e.suggestion).not.toContain('..');
  });
});

describe('运行期错误按报错原文分类(真实引擎原文)', () => {
  it("取不存在的节点的属性: base object of type 'null instance'", () => {
    const e = first(runtime("Invalid access to property or key 'name' on a base object of type 'null instance'."));
    collected.push(e);
    expect(e.type).toBe('null_reference');
    expect(e.suggestion).toContain("'name'");
    expect(e.suggestion).toContain('null');
  });

  it("在 null 上调函数: Attempt to call function 'instantiate' in base 'null instance'", () => {
    const e = first(runtime("Attempt to call function 'instantiate' in base 'null instance' on a null instance."));
    collected.push(e);
    expect(e.type).toBe('null_reference');
    expect(e.suggestion).toContain("'instantiate'");
  });

  it("访问已释放的对象: base object of type 'previously freed'", () => {
    const e = first(runtime("Invalid access to property or key 'name' on a base object of type 'previously freed'."));
    collected.push(e);
    expect(e.type).toBe('null_reference');
    expect(e.suggestion).toContain('freed');
  });

  it("数组下标越界: Out of bounds get index '5'", () => {
    const e = first(runtime("Out of bounds get index '5' (on base: 'Array')."));
    collected.push(e);
    expect(e.type).toBe('runtime_error');
    expect(e.suggestion).toContain('5');
  });

  it("整数除以零: Division by zero error in operator '/'", () => {
    const e = first(runtime("Division by zero error in operator '/'."));
    collected.push(e);
    expect(e.type).toBe('runtime_error');
    expect(e.suggestion).toContain('divisor');
  });

  it('属性名拼错: label.textt = "hi"', () => {
    const e = first(runtime("Invalid assignment of property or key 'textt' with value of type 'String' on a base object of type 'Label'."));
    collected.push(e);
    expect(e.suggestion).toContain("'textt'");
    expect(e.suggestion).toContain('Label');
  });

  it('加载不存在的场景: Cannot open file / Failed loading resource', () => {
    const result = analyzeOutput([
      "ERROR: Cannot open file 'res://missing_scene.tscn'.",
      '   at: _load (core/io/resource_loader.cpp:317)',
      'ERROR: Failed loading resource: res://missing_scene.tscn.',
      '   at: load (scene/resources/resource_format_text.cpp:1442)',
    ]);
    expect(result.errors).toHaveLength(2);
    for (const e of result.errors) {
      collected.push(e);
      expect(e.suggestion).toContain('res://missing_scene.tscn');
    }
  });

  it('节点找不到: Node not found: "Missing" (relative to "Node")', () => {
    const e = first([
      'ERROR: Node not found: "Missing" (relative to "Node").',
      '   at: get_node (scene/main/node.cpp:1975)',
    ]);
    collected.push(e);
    expect(e.suggestion).toContain('"Missing"');
    expect(e.suggestion).toContain('"Node"');
  });

  it('解析坏的 JSON: Parse JSON failed', () => {
    const e = first(['ERROR: Parse JSON failed. Error at line 0: Expected key', '   at: parse (core/io/json.cpp:629)']);
    collected.push(e);
    expect(e.suggestion).toContain('JSON');
  });
});

describe('编译错误后面那行「Failed to load script」不再当成第二条错误', () => {
  it('一个脚本的一处解析错误:只计 1 条', () => {
    const result = analyzeOutput(compile('Identifier "totl" not declared in the current scope.'));
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.type).toBe('parse_error');
    expect(result.summary).toContain('1 error(s)');
  });

  it('两个脚本各一处解析错误:计 2 条,各自带文件', () => {
    const result = analyzeOutput([
      ...compile('Identifier "totl" not declared in the current scope.', 'res://a.gd', 4),
      ...compile('Unexpected identifier "x" in class body.', 'res://b.gd', 3),
    ]);
    expect(result.errors.map((e) => e.file)).toEqual(['res://a.gd', 'res://b.gd']);
  });

  it('前面没有对应的解析错误时(只截到了加载失败那行):照旧当成一条错误', () => {
    const result = analyzeOutput(['ERROR: Failed to load script "res://x.gd" with error "Parse error".']);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.type).toBe('runtime_error');
  });
});

describe('所有建议里都没有双句号', () => {
  it('上面收集到的建议逐条检查', () => {
    expect(collected.length).toBeGreaterThan(15);
    for (const e of collected) {
      expect(e.suggestion, `${e.message} → ${e.suggestion}`).not.toContain('..');
    }
  });
});
