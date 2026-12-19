// script 工具 project_replace action 实现（全仓批量替换 + 两阶段原子写）。
// 拆分来源：src/tools/script.ts（2026-09-20 可维护性批7，case→文件机械搬迁）。

import { existsSync, readFileSync, writeFileSync, readdirSync, statSync, renameSync, unlinkSync, copyFileSync } from 'fs';
import { join, relative } from 'path';
import type { ToolResult } from '../../types.js';
import { textResult } from '../../types.js';
import { requireProjectPath } from '../../core/args-validation.js';
import { getLogger } from '../../core/logger.js';
import { opsErrorResult } from '../shared.js';
import { pluginSelfPathGuard } from '../shared/file-guard.js';
import { scanScriptSandboxOrThrow } from './shared.js';

export async function projectReplace(args: Record<string, unknown>): Promise<ToolResult> {
  const p = requireProjectPath(args);
  const search = args.search as string;
  const replace = (args.replace as string) ?? '';
  const ALLOWED_EXTENSIONS = new Set(['.gd', '.cs', '.tscn', '.tres', '.gdshader', '.cfg', '.txt', '.md', '.json', '.xml', '.yaml', '.yml', '.toml', '.csv']);
  const HARDCODED_EXCLUDE = new Set(['.git', 'node_modules']);
  const rawExtensions: string[] = (args.extensions as string[]) || ['.gd'];
  const extensions = rawExtensions.filter(ext => ALLOWED_EXTENSIONS.has(ext));
  if (extensions.length === 0) {
    return opsErrorResult('INVALID_PARAMS', `No allowed extensions. Allowed: ${[...ALLOWED_EXTENSIONS].join(', ')}`);
  }
  const userExcludeDirs: string[] = (args.exclude_dirs as string[]) || ['.godot', '.import'];
  const excludeDirs = [...new Set([...userExcludeDirs, ...HARDCODED_EXCLUDE])];
  const dryRun = args.dry_run === true;

  if (!search) {
    return opsErrorResult('INVALID_PARAMS', 'search must be a non-empty string.');
  }

  const normalizedSearch = search.replace(/\r\n/g, '\n');
  const normalizedReplace = replace.replace(/\r\n/g, '\n');

  // Collect files
  const MAX_FILES = 500;
  const matchedFiles: string[] = [];
  const skippedDirs: string[] = [];
  function scanDir(dir: string, depth: number): void {
    if (matchedFiles.length >= MAX_FILES) return;
    if (depth > 15) return;
    try {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (matchedFiles.length >= MAX_FILES) return;
        if (entry.name.startsWith('.')) continue;
        if (excludeDirs.includes(entry.name)) continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (existsSync(join(full, '.gdignore'))) continue;
          scanDir(full, depth + 1);
        } else if (extensions.some(ext => entry.name.endsWith(ext))) {
          matchedFiles.push(full);
        }
      }
    } catch (err) {
      getLogger().debug('script', `scan dir for files: ${err instanceof Error ? err.message : err}`);
      skippedDirs.push(relative(p, dir) || dir);
    }
  }
  scanDir(p, 0);
  if (matchedFiles.length >= MAX_FILES) {
    return opsErrorResult('INVALID_PARAMS', `Too many matching files (>${MAX_FILES}). Narrow the search with more specific extensions or add directories to exclude_dirs.`);
  }

  // 审查 NIT-1(2026-12-18): 原先按 p.length + 1 截取,project_path 带尾部分隔符时会多切掉
  // 一个字符——回滚失败的恢复报文里「备份在哪」因此残缺;改用 path.relative。
  const relOf = (absPath: string) => relative(p, absPath);

  const changedFiles: string[] = [];
  const unchangedFiles: string[] = [];
  const skippedLarge: string[] = [];
  let totalReplacements = 0;
  const MAX_FILE_SIZE = 1_000_000; // 1MB

  // Phase 1: 收集所有变更到内存
  const pendingWrites: Array<{ filePath: string; finalContent: string }> = [];

  for (const filePath of matchedFiles) {
    try {
      const fileSize = statSync(filePath).size;
      if (fileSize > MAX_FILE_SIZE) {
        skippedLarge.push(relOf(filePath));
        continue;
      }
    } catch (e) { getLogger().debug('script', `stat failed for ${filePath}: ${e instanceof Error ? e.message : e}`); continue; }
    const content = readFileSync(filePath, 'utf-8');
    const hasCRLF = content.includes('\r\n');
    const normalized = content.replace(/\r\n/g, '\n');

    if (!normalized.includes(normalizedSearch)) {
      unchangedFiles.push(relOf(filePath));
      continue;
    }

    const count = normalized.split(normalizedSearch).length - 1;
    totalReplacements += count;

    if (!dryRun) {
      const newContent = normalized.replaceAll(normalizedSearch, normalizedReplace);
      const finalContent = hasCRLF ? newContent.split('\n').join('\r\n') : newContent;
      pendingWrites.push({ filePath, finalContent });
    }

    changedFiles.push(relOf(filePath));
  }

  // M-4(2026-10-22 审查): 残留清理收窄为「真实写入路径 + 工具可证命名空间」。原实现
  // 无条件扫项目根与一级子目录删 *.bak/*.mcp-tmp——dry-run 也删用户自备份(如手动
  // save.gd.bak);且写入实际产生的后缀是 .tmp(Phase 2 Step 1)与 .bak(Step 2),
  // `.mcp-tmp` 从未存在过(原注释命名空间失实)。现仅清 pendingWrites 同路径的
  // .bak/.tmp 历史残留——工具写入只会发生在 pendingWrites 上,中断残留不可能出现在
  // 其他位置;matched-but-unchanged 文件的手动备份不受牵连(审查 Nit-3 的收窄)。
  // dry-run 下 pendingWrites 恒空,天然零删除零写入。
  const cleanedResiduals: string[] = [];
  if (!dryRun) {
    for (const pw of pendingWrites) {
      for (const suffix of ['.bak', '.tmp']) {
        const residual = pw.filePath + suffix;
        if (existsSync(residual)) {
          try { unlinkSync(residual); cleanedResiduals.push(relOf(residual)); } catch { /* best effort */ }
        }
      }
    }
  }

  // P1-2 FileGuard: 拒写插件自资产——整批原子检查(任一命中全拒,保持批量原子性)
  // 全仓审查 B-1 (2026-09-12): project_replace 的批量写入曾绕过沙箱扫描——此处对每个
  // .gd 落盘内容过 scanScriptSandboxOrThrow(script/shared.ts 全仓约束:所有写 .gd 落盘前
  // 必须过此扫描)。攻击路径与 SEC-P1-1 同构:replace 注入危险 API → run_project 即执行。
  if (!dryRun && pendingWrites.length > 0) {
    for (const pw of pendingWrites) {
      const selfGuardP = pluginSelfPathGuard(pw.filePath);
      if (selfGuardP) return selfGuardP;
      const sandboxGuardP = scanScriptSandboxOrThrow(pw.finalContent, pw.filePath);
      if (sandboxGuardP) return sandboxGuardP;
    }
  }
  // Phase 2: Best-effort atomic write — backup originals, write .tmp, rename with rollback
  if (!dryRun && pendingWrites.length > 0) {
    const tmpFiles: string[] = [];
    const bakFiles: string[] = [];
    const renamedCount = { value: 0 };
    try {
      // Step 1: Write all .tmp files (safe — originals untouched)
      for (const pw of pendingWrites) {
        const tmpPath = pw.filePath + '.tmp';
        writeFileSync(tmpPath, pw.finalContent, 'utf-8');
        tmpFiles.push(tmpPath);
      }
      // Step 2: Backup originals to .bak (needed for rollback)
      for (const pw of pendingWrites) {
        const bakPath = pw.filePath + '.bak';
        copyFileSync(pw.filePath, bakPath);
        bakFiles.push(bakPath);
      }
      // Step 3: Rename .tmp → target
      for (let i = 0; i < pendingWrites.length; i++) {
        renameSync(tmpFiles[i]!, pendingWrites[i]!.filePath);
        renamedCount.value++;
      }
    } catch (writeErr) {
      // Rollback: restore .bak for already-renamed files
      // 回滚本身也可能失败(Windows 上目标被杀毒软件或编辑器占用时 rename 会抛):此时目标
      // 已经是替换后的内容,原件只剩这份 .bak——不能跟着下面的清理一起删掉。把 .bak 改名为
      // <目标>.rollback-failed.bak 保留(同名备份已存在时编号递增,不覆盖更早的那份);改名也
      // 失败则原地保留并跳过清理。两种情况都在报文里点名目标与备份路径。
      const rollbackFailed: Array<{ target: string; backup: string }> = [];
      const keepInPlace = new Set<string>();
      for (let i = 0; i < renamedCount.value; i++) {
        const target = pendingWrites[i]!.filePath;
        const bak = bakFiles[i]!;
        try {
          renameSync(bak, target);
        } catch {
          let kept = `${target}.rollback-failed.bak`;
          for (let n = 1; existsSync(kept); n++) kept = `${target}.rollback-failed.${n}.bak`;
          try {
            renameSync(bak, kept);
          } catch {
            kept = bak;
            keepInPlace.add(bak);
          }
          rollbackFailed.push({ target, backup: kept });
        }
      }
      // Cleanup .tmp and remaining .bak files
      for (const tmp of tmpFiles) {
        try { if (existsSync(tmp)) unlinkSync(tmp); } catch { /* best effort */ }
      }
      for (const bak of bakFiles) {
        if (keepInPlace.has(bak)) continue;
        try { if (existsSync(bak)) unlinkSync(bak); } catch { /* best effort */ }
      }
      const restoredCount = renamedCount.value - rollbackFailed.length;
      // 清单上限 200,超出部分写明备份命名规则(2026-12-19 推送后审查修复:原上限 20,而
      // 建议是「把列出的备份逐个拷回」——第 21 个之后没列出,用户无从定位哪些文件被替换)
      const listed = rollbackFailed.slice(0, 200);
      const unlisted = rollbackFailed.length - listed.length;
      const rollbackNote = rollbackFailed.length === 0
        ? (renamedCount.value > 0
          ? ` Rolled back ${renamedCount.value} file(s); all originals restored.`
          : ' No target file was replaced.')
        : ` Rolled back ${restoredCount} file(s); ${rollbackFailed.length} file(s) could NOT be restored (each target now holds the replaced content; the original is kept at the backup path shown):\n`
          + listed.map(f => `  ${relOf(f.target)} -> ${relOf(f.backup)}`).join('\n')
          + (unlisted > 0
            ? `\n  ... and ${unlisted} more, not listed here; each has its original kept the same way - `
              + '<target>.rollback-failed.bak (or .rollback-failed.<n>.bak when that name was taken), '
              + 'or still <target>.bak if that rename failed'
            : '');
      const suggestion = rollbackFailed.length === 0 ? undefined
        : 'Copy each listed backup over its target to restore the original before doing anything else to that file, then rerun project_replace if still needed.'
          + (keepInPlace.size > 0
            ? ' Backups still named .bak could not be renamed, and the next run of this tool on the same file deletes them - restore them first.'
            : ' Renamed backups (*.rollback-failed.bak) are not touched by later runs; delete them once the original is restored.');
      return opsErrorResult('ATOMIC_WRITE_FAILED', `Batch write failed: ${(writeErr as Error).message}.${rollbackNote}`, suggestion ? { suggestion } : undefined);
    }
    // Success: cleanup .bak files
    for (const bak of bakFiles) {
      try { if (existsSync(bak)) unlinkSync(bak); } catch { /* best effort */ }
    }
    // Cleanup .tmp (already renamed, but defensive)
    for (const tmp of tmpFiles) {
      try { if (existsSync(tmp)) unlinkSync(tmp); } catch { /* best effort */ }
    }
  }

  const prefix = dryRun ? '[DRY RUN] ' : '';
  const summary = [
    `${prefix}Batch replace complete.`,
    `Search: "${search.substring(0, 80)}${search.length > 80 ? '...' : ''}"`,
    `Replace: "${replace.substring(0, 80)}${replace.length > 80 ? '...' : ''}"`,
    `Extensions: ${extensions.join(', ')}`,
    `Scanned: ${matchedFiles.length} files`,
    `Changed: ${changedFiles.length} files (${totalReplacements} replacements)`,
    unchangedFiles.length > 0 ? `Unchanged: ${unchangedFiles.length} files` : '',
    skippedLarge.length > 0 ? `Skipped (>${MAX_FILE_SIZE / 1_000_000}MB): ${skippedLarge.length} files` : '',
    skippedDirs.length > 0 ? `Skipped dirs (unreadable): ${skippedDirs.slice(0, 10).join(', ')}${skippedDirs.length > 10 ? ` ... and ${skippedDirs.length - 10} more` : ''}` : '',
    cleanedResiduals.length > 0 ? `Cleaned residuals: ${cleanedResiduals.join(', ')}` : '',
  ].filter(Boolean).join('\n');

  const details = changedFiles.length > 0
    ? '\n\nChanged files:\n' + changedFiles.slice(0, 50).map(f => `  ${f}`).join('\n')
      + (changedFiles.length > 50 ? `\n  ... and ${changedFiles.length - 50} more` : '')
    : '\n\nNo files contained the search text.';

  return textResult(summary + details);
}
