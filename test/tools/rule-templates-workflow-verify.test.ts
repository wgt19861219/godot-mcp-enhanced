import { describe, it, expect } from 'vitest';
import { DETAILED_RULE_TEMPLATES } from '../../src/tools/rule-templates.js';

// 2026-12-19(五仓库借鉴点定向深挖 第 19 条):workflow-verify 的「常见偏离」补两条——汇报时逐类披露失败、
// 返回值写观测到的而不是请求的。钉住措辞,防止以后同步双副本时被改没(先例:rule-templates-engine-quirks.test.ts)。
describe('workflow-verify 模板的错误披露与观测值两条(2026-12-19)', () => {
  const tpl = DETAILED_RULE_TEMPLATES['godot-mcp-workflow-verify.md']!;
  const section = tpl.slice(tpl.indexOf('**常见偏离**'));

  it('常见偏离里有一条:汇报时把每一种可能的失败各写一行,不合并成「已验证」', () => {
    expect(section).toContain('每一种可能的失败');
    expect(section).toContain('不合并成「已验证」');
  });

  it('常见偏离里有一条:返回值写读回到的值,不写请求的值', () => {
    expect(section).toContain('读回到的值');
    expect(section).toContain('不写请求的值');
  });
});
