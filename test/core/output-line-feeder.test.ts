import { describe, it, expect } from 'vitest';
import { PassThrough } from 'node:stream';
import { createOutputLineFeeder } from '../../src/core/process-state.js';

/** 把 text 的 UTF-8 字节在 char 的第 offset 个字节之后切成两块(offset=1 即第 1、2 个字节之间)。 */
function cutInside(text: string, char: string, offset: number): { head: Buffer; rest: Buffer } {
  const bytes = Buffer.from(text, 'utf8');
  const cut = bytes.indexOf(Buffer.from(char, 'utf8')) + offset;
  return { head: bytes.subarray(0, cut), rest: bytes.subarray(cut) };
}

describe('createOutputLineFeeder — 子进程输出按行回调(2026-12-20 第五轮审查 L-2)', () => {
  it('多字节字符被拆到两个块里仍是原字', () => {
    const lines: string[] = [];
    const feeder = createOutputLineFeeder((line) => lines.push(line));
    const { head, rest } = cutInside('Godot Engine 中文输出\n', '中', 1);
    feeder.push(head);
    feeder.push(rest);
    expect(lines).toEqual(['Godot Engine 中文输出']);
  });

  it('4 字节字符(代理对)被拆到两个块里仍是原字', () => {
    const lines: string[] = [];
    const feeder = createOutputLineFeeder((line) => lines.push(line));
    const { head, rest } = cutInside('进度 100% 😀 完成\n', '😀', 3);
    feeder.push(head);
    feeder.push(rest);
    expect(lines).toEqual(['进度 100% 😀 完成']);
  });

  it('一行被拆到两个块里只回调一次,空行照旧', () => {
    const lines: string[] = [];
    const feeder = createOutputLineFeeder((line) => lines.push(line));
    feeder.push(Buffer.from('SCRIPT ERROR: Parse Error: '));
    expect(lines).toEqual([]);
    feeder.push(Buffer.from('unexpected token\n\nnext\n'));
    expect(lines).toEqual(['SCRIPT ERROR: Parse Error: unexpected token', '', 'next']);
  });

  it('flush 送出没等到换行的最后一行,重复调用与之后的 push 都无效果', () => {
    const lines: string[] = [];
    const feeder = createOutputLineFeeder((line) => lines.push(line));
    feeder.push(Buffer.from('tail'));
    feeder.flush();
    feeder.flush();
    feeder.push(Buffer.from('late'));
    expect(lines).toEqual(['tail']);
  });

  it('没收到过任何数据的流,flush 时不送任何行', () => {
    const lines: string[] = [];
    const feeder = createOutputLineFeeder((line) => lines.push(line));
    feeder.flush();
    expect(lines).toEqual([]);
  });

  it('输出以换行结尾时 flush 送出空串(与对整段输出 split 的结果一致)', () => {
    const lines: string[] = [];
    const feeder = createOutputLineFeeder((line) => lines.push(line));
    feeder.push(Buffer.from('done\n'));
    feeder.flush();
    expect(lines).toEqual(['done', '']);
  });

  it('替身直接发字符串时原样接', () => {
    const lines: string[] = [];
    const feeder = createOutputLineFeeder((line) => lines.push(line));
    feeder.push('hello');
    feeder.push(' world\n');
    feeder.flush();
    expect(lines).toEqual(['hello world', '']);
  });

  it('接在真实流上:流结束前攒着尾巴,end 时补送', async () => {
    const src = new PassThrough();
    const lines: string[] = [];
    const feeder = createOutputLineFeeder((line) => lines.push(line));
    src.on('data', feeder.push);
    src.on('end', feeder.flush);
    const { head, rest } = cutInside('第一行\n第二行没有换行', '二', 2);
    src.write(head);
    src.write(rest);
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(lines).toEqual(['第一行']);
    src.end();
    await new Promise<void>((resolve) => src.on('close', resolve));
    expect(lines).toEqual(['第一行', '第二行没有换行']);
  });
});
