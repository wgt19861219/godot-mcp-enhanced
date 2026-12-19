import { describe, it, expect } from 'vitest';
import { sessionStartBytes, THRESHOLDS } from '../../scripts/check-token-budget.mjs';

// 2026-12-19(五仓库借鉴点定向深挖 第 1 条):体积门禁多一项「会话开始占用」。
describe('sessionStartBytes(2026-12-19)', () => {
  it('alwaysLoad 工具计整个定义,其余工具只计名字', () => {
    const caps = [
      { name: 'a', group: 'core', size: { descBytes: 600, schemaBytes: 400, totalBytes: 1000 } },
      { name: 'bbbb', group: 'core', size: { descBytes: 1500, schemaBytes: 500, totalBytes: 2000 } },
    ];
    expect(sessionStartBytes(caps, new Set(['a']))).toBe(1000 + Buffer.byteLength(JSON.stringify({ name: 'bbbb' })) + 1);
    // 两个都是 alwaysLoad:名字不再另计
    expect(sessionStartBytes(caps, new Set(['a', 'bbbb']))).toBe(3000);
  });

  it('阈值:warn 5120 / error 10240(首录实测 3621B,见脚本注释)', () => {
    expect(THRESHOLDS.sessionStart).toEqual({ warn: 5120, error: 10240 });
  });
});
