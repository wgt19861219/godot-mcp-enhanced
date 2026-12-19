/**
 * FLAKY-010(2026-12-19):in-flight 记录写盘被瞬态错误拒绝时的有限重试与失败上报。
 *
 * 机理:src/core/inflight.ts 的 writeOwn 是「写临时文件 + 改名」。Windows 上刚写出的文件
 * 可能被别的程序短暂占住,写入或改名被拒;此前整个吞掉,那一次登记静默丢失——全量负载高时
 * test/p4-batch.test.ts 的 INF-L13 因此偶发数出 9 条。这里用 vi.mock('fs') 确定性地制造
 * 失败,不依赖机器负载(见 docs/flaky-watchlist.md 的 FLAKY-010)。
 *
 * 用 vi.mock 而不是 vi.spyOn:inflight.ts 经具名导入调用这两个函数,内建模块的导出不可
 * 配置,spy 会抛「Module namespace is not configurable in ESM」。
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return {
    ...actual,
    renameSync: vi.fn(actual.renameSync),
    writeFileSync: vi.fn(actual.writeFileSync),
  };
});

import * as fs from 'fs';
import { markInflight, clearAllInflight } from '../src/core/inflight.js';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
// 与 p4-batch 的 .tmp-inflight-test 分开:两个文件并发时共用目录会互删
const tmpDir = resolve(__dirname, '..', '.tmp-inflight-retry-test');
const file = join(tmpDir, `inflight-${process.pid}.json`);
const tmpFile = `${file}.${process.pid}.tmp`;
const rename = vi.mocked(fs.renameSync);
const writeFile = vi.mocked(fs.writeFileSync);

/** 文件被别的程序占住时写入/改名被拒的错误(Windows 上的常见形态) */
function rejected(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`${code}: operation not permitted, rename '${tmpFile}' -> '${file}'`), { code });
}

function toolsOnDisk(): string[] {
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as { entries: { tool: string }[] };
  return parsed.entries.map(e => e.tool);
}

/** 手工替换 process.stderr.write 收集输出,跑完恢复(与 p4-batch 的 INF-b 同一写法) */
function captureStderr(fn: () => void): string {
  const chunks: string[] = [];
  const origWrite = process.stderr.write.bind(process.stderr);
  (process.stderr as { write: unknown }).write = ((chunk: unknown) => {
    chunks.push(String(chunk));
    return true;
  }) as typeof process.stderr.write;
  try {
    fn();
  } finally {
    (process.stderr as { write: unknown }).write = origWrite;
  }
  return chunks.join('');
}

describe('FLAKY-010: in-flight 记录写盘被瞬态错误拒绝时的有限重试', () => {
  beforeEach(async () => {
    rmSync(tmpDir, { recursive: true, force: true });
    mkdirSync(tmpDir, { recursive: true });
    process.env.GODOT_MCP_INFLIGHT_DIR = tmpDir;
    // 替身默认透传真实实现;mockReset 会清掉实现,所以每次重设
    const real = await vi.importActual<typeof import('fs')>('fs');
    rename.mockReset();
    rename.mockImplementation(real.renameSync);
    writeFile.mockReset();
    writeFile.mockImplementation(real.writeFileSync);
  });

  afterEach(() => {
    clearAllInflight();
    delete process.env.GODOT_MCP_INFLIGHT_DIR;
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('改名被拒一次 → 重试后落盘,条目完整,不报错', () => {
    rename.mockImplementationOnce(() => { throw rejected('EPERM'); });
    let stderr = '';
    expect(() => { stderr = captureStderr(() => markInflight('ping')); }).not.toThrow();
    expect(rename.mock.calls.length).toBe(2);
    expect(toolsOnDisk()).toEqual(['ping']);
    expect(existsSync(tmpFile), '落盘后无 .tmp 残留').toBe(false);
    expect(stderr).toBe('');
  });

  it('写临时文件被拒一次 → 同样重试,落盘的是完整内容', () => {
    writeFile.mockImplementationOnce(() => { throw rejected('EACCES'); });
    let stderr = '';
    expect(() => { stderr = captureStderr(() => markInflight('ping')); }).not.toThrow();
    expect(writeFile.mock.calls.length).toBe(2);
    expect(rename.mock.calls.length).toBe(1);
    expect(toolsOnDisk()).toEqual(['ping']);
    expect(stderr).toBe('');
  });

  it('连续被拒超过重试次数 → 放弃,往 stderr 报一行,不抛', () => {
    rename.mockImplementation(() => { throw rejected('EBUSY'); });
    let stderr = '';
    expect(() => { stderr = captureStderr(() => markInflight('ping')); }).not.toThrow();
    expect(rename.mock.calls.length, '首次加 2 次重试').toBe(3);
    expect(existsSync(file), '放弃后主文件不存在').toBe(false);
    const lines = stderr.split('\n').filter(l => l !== '');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('in-flight 记录写盘失败');
    expect(lines[0]).toContain('EBUSY');
  });

  it('不是瞬态错误 → 不重试,直接上报', () => {
    rename.mockImplementationOnce(() => {
      throw Object.assign(new Error("ENOENT: no such file or directory, rename 'a' -> 'b'"), { code: 'ENOENT' });
    });
    let stderr = '';
    expect(() => { stderr = captureStderr(() => markInflight('ping')); }).not.toThrow();
    expect(rename.mock.calls.length).toBe(1);
    expect(stderr).toContain('in-flight 记录写盘失败');
    expect(stderr).toContain('ENOENT');
  });
});
