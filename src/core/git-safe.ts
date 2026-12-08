// src/core/git-safe.ts
// 不可信项目目录内执行只读 git 命令时的安全配置覆盖参数(2026-12-08,对照官方 servers/src/git HARDENED_CONFIG)。
//
// 当目标项目目录可能带有不可信 .git/config 时,仅靠只读子命令(如 git status / git log)仍可能被
// 仓库配置里的 core.fsmonitor / core.hooksPath / submodule.recurse 等键触发外部程序执行。
// 通过命令行级 `-c` 覆盖钉死高危配置键(命令行作用域优先于仓库 .git/config),避免从只读诊断被提权。

const NULL_DEVICE = process.platform === 'win32' ? 'NUL' : '/dev/null';

/** 只读 git 调用前置的命令行级安全配置覆盖参数。 */
export const SAFE_GIT_CONFIG_ARGS: readonly string[] = Object.freeze([
  '-c', 'core.fsmonitor=false',
  '-c', `core.hooksPath=${NULL_DEVICE}`,
  '-c', 'core.pager=cat',
  '-c', 'submodule.recurse=false',
  '-c', 'status.submoduleSummary=false',
  '-c', 'core.untrackedCache=false',
]);

/** 将安全配置覆盖前置到 git 子命令参数列表。 */
export function safeGitArgs(args: readonly string[]): string[] {
  return [...SAFE_GIT_CONFIG_ARGS, ...args];
}
