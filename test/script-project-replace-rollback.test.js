import { expect, it, beforeEach, afterEach, describe, vi } from 'vitest';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { mockSuccessResult } from './helpers/mock-results.js';

// Mock the executor — hoisted to top by Vitest
// SEC-P1-1: 用 importOriginal 保留 scanGdscriptSandbox 真实实现
vi.mock('../src/gdscript-executor.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    executeGdscript: vi.fn(() => Promise.resolve(mockSuccessResult())),
    parseMcpMarkers: vi.fn((raw) => ({
      parsed: null,
      logLines: raw.split('\n').map((l) => l.trim()).filter(Boolean),
    })),
  };
});

vi.mock('../src/tools/validation.js', async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    batchValidateScripts: vi.fn(() => Promise.resolve([
      { file: 'scripts/main.gd', errors: [], warnings: [] },
    ])),
  };
});

// 关键：mock 'fs' 模块的 renameSync，使用 hoisted 变量
let _renameMock = null;

// 放行部分改名用的真实 renameSync：vi.mock 工厂的执行早于本文件顶层语句，
// 模块级变量此时还在暂时性死区，须经 vi.hoisted 中转
const _fsReal = vi.hoisted(() => ({ renameSync: null }));

vi.mock('fs', async (importOriginal) => {
  const original = await importOriginal();
  _fsReal.renameSync = original.renameSync;
  return {
    ...original,
    get renameSync() {
      return _renameMock ?? original.renameSync;
    },
  };
});

import * as script from '../src/tools/script.js';
import { createToolContext, createTempProject } from './helpers/tool-context.js';

describe('project_replace rollback on rename failure', () => {
  const dirRef = { path: null };
  let ctx;

  afterEach(() => {
    _renameMock = null;
    if (dirRef.path) {
      try { rmSync(dirRef.path, { recursive: true, force: true }); } catch {}
      dirRef.path = null;
    }
  });

  beforeEach(() => {
    _renameMock = null;
    dirRef.path = createTempProject({
      'project.godot': '; Engine config\n[application]\nconfig/name="Test"\n',
      'scripts/a.gd': 'extends Node\n\nfunc foo():\n\told_name()\n',
      'scripts/b.gd': 'extends Node\n\nvar x = old_name\n',
    });
    ctx = createToolContext(dirRef.path);
  });

  // 故障注入：放行 .tmp(a.gd) → a.gd；b.gd 换入失败（触发回滚）；a.gd 的回滚也失败
  // （Windows 上目标被杀毒/编辑器占用时的形态）；其余改名走真实实现。
  // blockBackupRename=true 时连 .bak 的改名也失败。
  const failRollbackOfA = (blockBackupRename) => {
    const norm = (p) => String(p).replace(/\\/g, '/').toLowerCase();
    _renameMock = (src, dest) => {
      const from = norm(src);
      const to = norm(dest);
      if (from.endsWith('/scripts/b.gd.tmp') && to.endsWith('/scripts/b.gd')) {
        throw new Error('Simulated rename failure');
      }
      if (from.endsWith('/scripts/a.gd.bak') && to.endsWith('/scripts/a.gd')) {
        throw new Error('Simulated rollback failure');
      }
      if (blockBackupRename && from.endsWith('/scripts/a.gd.bak')) {
        throw new Error('Simulated backup rename failure');
      }
      _fsReal.renameSync(src, dest);
    };
  };

  const runReplace = (search, replace, projectPath = dirRef.path) => script.handleTool('script', {
    project_path: projectPath,
    action: 'project_replace',
    search,
    replace,
    extensions: ['.gd'],
    dry_run: false,
  }, ctx);

  it('returns ATOMIC_WRITE_FAILED and cleans up .tmp files on rename failure', async () => {
    // 让 renameSync 在第一次调用时抛异常
    let callCount = 0;
    _renameMock = () => {
      callCount++;
      throw new Error('Simulated rename failure');
    };

    const result = await script.handleTool('script', {
      project_path: dirRef.path,
      action: 'project_replace',
      search: 'old_name',
      replace: 'new_name',
      extensions: ['.gd'],
      dry_run: false,
    }, ctx);

    expect(result).toBeTruthy();
    expect(result.isError).toBe(true);
    const text = result.content?.[0]?.text ?? '';
    expect(text).toContain('ATOMIC_WRITE_FAILED');
    expect(text).toContain('Simulated rename failure');
    // 第一次改名就失败：一个目标都没换入
    expect(JSON.parse(text).error).toContain('No target file was replaced.');

    // 确认没有残留 .tmp 文件
    const tmpFiles = readdirSync(join(dirRef.path, 'scripts')).filter(f => f.endsWith('.tmp'));
    expect(tmpFiles).toHaveLength(0);
  });

  it('keeps the backup and names it in the error when rollback itself fails', async () => {
    failRollbackOfA(false);

    const result = await runReplace('old_name', 'new_name');

    expect(result).toBeTruthy();
    expect(result.isError).toBe(true);
    const text = result.content?.[0]?.text ?? '';
    expect(text).toContain('ATOMIC_WRITE_FAILED');
    // 报文点名：几个文件没还原、原件留在哪个备份
    const parsed = JSON.parse(text);
    expect(parsed.error_code).toBe('ATOMIC_WRITE_FAILED');
    expect(parsed.error).toContain('Simulated rename failure');
    expect(parsed.error).toContain('1 file(s) could NOT be restored');
    expect(parsed.error).toContain(join('scripts', 'a.gd'));
    expect(parsed.error).toContain(join('scripts', 'a.gd') + '.rollback-failed.bak');
    expect(typeof parsed.suggestion).toBe('string');
    expect(parsed.suggestion.length).toBeGreaterThan(0);

    const scriptsDir = join(dirRef.path, 'scripts');
    const aGd = join(scriptsDir, 'a.gd');
    const keptBackup = aGd + '.rollback-failed.bak';
    // a.gd 此刻是替换后的内容，原件只剩保留下来的备份这一份
    expect(readFileSync(aGd, 'utf-8')).toContain('new_name()');
    expect(existsSync(keptBackup)).toBe(true);
    expect(readFileSync(keptBackup, 'utf-8')).toContain('old_name()');
    // 没换入的 b.gd 原样；普通 .bak 与 .tmp 全部清掉
    expect(readFileSync(join(scriptsDir, 'b.gd'), 'utf-8')).toContain('old_name');
    expect(existsSync(aGd + '.bak')).toBe(false);
    expect(existsSync(join(scriptsDir, 'b.gd.bak'))).toBe(false);
    expect(readdirSync(scriptsDir).filter(f => f.endsWith('.tmp'))).toHaveLength(0);

    // 保留下来的备份不在工具自己的 .bak/.tmp 命名空间里，
    // 下一次改写同一文件时的残留清理不会把它删掉
    _renameMock = null;
    const again = await runReplace('new_name', 'final_name');
    expect(again.isError).toBeFalsy();
    expect(readFileSync(aGd, 'utf-8')).toContain('final_name()');
    expect(readFileSync(keptBackup, 'utf-8')).toContain('old_name()');
  });

  it('keeps an unrenamable .bak in place instead of deleting it', async () => {
    // 连备份都改不了名（目录被锁）：.bak 原地保留——它是唯一的一份原件，不能被清理删除
    failRollbackOfA(true);

    const result = await runReplace('old_name', 'new_name');

    const parsed = JSON.parse(result.content?.[0]?.text ?? '');
    const scriptsDir = join(dirRef.path, 'scripts');
    expect(existsSync(join(scriptsDir, 'a.gd.bak'))).toBe(true);
    expect(readFileSync(join(scriptsDir, 'a.gd.bak'), 'utf-8')).toContain('old_name()');
    expect(readFileSync(join(scriptsDir, 'a.gd'), 'utf-8')).toContain('new_name()');
    expect(existsSync(join(scriptsDir, 'b.gd.bak'))).toBe(false);
    expect(parsed.error).toContain('1 file(s) could NOT be restored');
    expect(parsed.error).toContain(join('scripts', 'a.gd.bak'));
    expect(parsed.suggestion).toContain('restore them first');
  });

  it('numbers the preserved backup instead of overwriting an earlier one', async () => {
    // 上一次失败留下的同名备份里才是真正的原件，这次回滚失败产生的备份编号递增
    const scriptsDir = join(dirRef.path, 'scripts');
    const earlier = join(scriptsDir, 'a.gd.rollback-failed.bak');
    writeFileSync(earlier, 'EARLIER ORIGINAL\n');
    failRollbackOfA(false);

    const result = await runReplace('old_name', 'new_name');

    const parsed = JSON.parse(result.content?.[0]?.text ?? '');
    expect(readFileSync(earlier, 'utf-8')).toBe('EARLIER ORIGINAL\n');
    expect(readFileSync(join(scriptsDir, 'a.gd.rollback-failed.1.bak'), 'utf-8')).toContain('old_name()');
    expect(parsed.error).toContain(join('scripts', 'a.gd') + '.rollback-failed.1.bak');
  });

  it('reports that all originals were restored when rollback succeeds', async () => {
    // a.gd 换入成功、b.gd 换入失败触发回滚；回滚本身走真实 renameSync
    const norm = (p) => String(p).replace(/\\/g, '/').toLowerCase();
    _renameMock = (src, dest) => {
      if (norm(src).endsWith('/scripts/b.gd.tmp') && norm(dest).endsWith('/scripts/b.gd')) {
        throw new Error('Simulated rename failure');
      }
      _fsReal.renameSync(src, dest);
    };

    const result = await runReplace('old_name', 'new_name');

    const parsed = JSON.parse(result.content?.[0]?.text ?? '');
    const scriptsDir = join(dirRef.path, 'scripts');
    expect(parsed.error).toContain('Rolled back 1 file(s); all originals restored.');
    expect(parsed.suggestion).toBeUndefined();
    expect(readFileSync(join(scriptsDir, 'a.gd'), 'utf-8')).toContain('old_name()');
    expect(existsSync(join(scriptsDir, 'a.gd.bak'))).toBe(false);
    expect(existsSync(join(scriptsDir, 'a.gd.rollback-failed.bak'))).toBe(false);
  });

  it('keeps full relative paths when project_path ends with a separator', async () => {
    failRollbackOfA(false);
    const withSeparator = dirRef.path + sep;

    const result = await runReplace('old_name', 'new_name', withSeparator);

    // 尾部分隔符不能让相对路径少一个字符：这是「把备份拷回哪里」的恢复依据
    // （断言连同行首缩进一起比：正确的 scripts\a.gd 本身包含 cripts\a.gd，否定断言比不出来）
    const parsed = JSON.parse(result.content?.[0]?.text ?? '');
    const aGd = join('scripts', 'a.gd');
    expect(parsed.error).toContain(`\n  ${aGd} -> ${aGd}.rollback-failed.bak`);

    // 成功路径的改动清单同理
    _renameMock = null;
    const again = await runReplace('new_name', 'final_name', withSeparator);
    const text = again.content?.[0]?.text ?? '';
    expect(text).toContain(`\n  ${aGd}`);
  });

  it('lists at most 20 unrestored files and counts the rest', async () => {
    // 25 个文件：放行前 22 个换入，第 23 个换入失败触发回滚；已换入的 22 个回滚全部失败
    rmSync(dirRef.path, { recursive: true, force: true });
    const files = {};
    for (let i = 0; i < 25; i++) files[`scripts/f${i}.gd`] = 'extends Node\n\nvar x = old_name\n';
    dirRef.path = createTempProject(files);
    ctx = createToolContext(dirRef.path);
    let renamed = 0;
    const norm = (p) => String(p).replace(/\\/g, '/').toLowerCase();
    _renameMock = (src, dest) => {
      const from = norm(src);
      const to = norm(dest);
      if (from.endsWith('.tmp')) {
        renamed++;
        if (renamed === 23) throw new Error('Simulated rename failure');
      } else if (!to.includes('.rollback-failed')) {
        throw new Error('Simulated rollback failure');
      }
      _fsReal.renameSync(src, dest);
    };

    const result = await runReplace('old_name', 'new_name');

    const parsed = JSON.parse(result.content?.[0]?.text ?? '');
    expect(parsed.error).toContain('22 file(s) could NOT be restored');
    expect(parsed.error).toContain('... and 2 more');
    expect(parsed.error.match(/\.rollback-failed\.bak/g)).toHaveLength(20);
    // 没列出来的那 2 个，备份同样保留在磁盘上
    const kept = readdirSync(join(dirRef.path, 'scripts')).filter(f => f.endsWith('.rollback-failed.bak'));
    expect(kept).toHaveLength(22);
  });
});
