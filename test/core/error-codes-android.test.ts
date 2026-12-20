// 2026-12-20(第四轮审查 L-1 关联):android 一族的错误码全部登记进全局注册表。
// 未登记的码在运行时每码 warn 一行,并落兜底 retryable:false——此前整族 11 个码只登记了 GODOT_NOT_FOUND。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ERROR_CODES } from '../../src/core/error-codes.js';

describe('android 一族错误码 ↔ 全局注册表', () => {
  it('src/tools/android.ts 的 ERROR_CODES 每个码都已登记(带 retryable / category / meaning)', () => {
    const src = readFileSync(new URL('../../src/tools/android.ts', import.meta.url), 'utf8');
    const start = src.indexOf('const ERROR_CODES = {');
    expect(start).toBeGreaterThan(-1);
    const block = src.slice(start, src.indexOf('} as const;', start));
    const codes = [...block.matchAll(/^\s+([A-Z_]+): '/gm)].map((m) => m[1]!);
    expect(codes.length).toBeGreaterThan(5);
    for (const code of codes) {
      expect(ERROR_CODES[code], `${code} 未在 src/core/error-codes.ts 登记`).toBeDefined();
      expect(ERROR_CODES[code]!.meaning.length).toBeGreaterThan(0);
    }
  });
});
