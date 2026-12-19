// src/core/routed-path-params.ts
// editor 路由路径参数校验器(2026-12-01 符号链接对照测试的修复,任务 1/2 的第 1 层)。
//
// 缺口:editor 模式转发给插件的路径参数不经真实路径校验,经 junction/符号链接
// 能读到项目外的文件(显式路径参数 + 嵌在 properties 等容器里的 res:// 值)。
// headless 侧只有显式路径参数经 resolveWithinRoot 校验;嵌在属性里的 res:// 值(两侧)都没有这道防线。
//
// 两个入口(接线在任务 2):
// - validateRoutedPathParams:入口用,按 editor-method-map 路由表的 pathParams 声明校验。
// - validateEditorForwardArgs:编辑器转发前用,先按声明校验;没登记的转发
//   (动态工具名 / 未知工具名)做保守递归扫描。
//
// 判法(方案 2.3):res:// 去前缀后走 resolveWithinRoot(真实路径解析,链接指外必拒);
// 其他协议前缀(user:// 等)拒;非协议字符串按绝对/相对路径走 resolveWithinRoot。
// 两类字符串不是本地文件位置,遍历时不取候选(2026-12-19 推送后审查修复):网络地址
// (http/https/ws/wss),以及保守扫描里键名含 node 的 Godot 绝对节点路径 /root/…。
// 拒绝说明不回显路径原值(入口既有防泄漏约定),只写参数名(含嵌套位置)与原因。

import { isAbsolute } from 'node:path';
import { resolveWithinRoot, isPathInAllowedRoots, resolveProjectPath } from './path-utils.js';
import { resolveEditorMethod } from './editor-method-map.js';
import { getToolMeta } from './tool-registry.js';
import { opsErrorResult } from './shared/errors.js';
import type { ToolResult } from '../types.js';

export interface PathParamSpec {
  readonly key: string;
  readonly mode: 'path' | 'resource-values';
}

export interface PathParamViolation {
  /** 到该字符串的位置:顶层键名,或 properties.material、items[2].material 这样的路径 */
  readonly key: string;
  readonly reason: 'outside-project' | 'unsupported-scheme';
}

/** 协议前缀:res:// user:// 等任意 scheme:// 开头(方案 2.3 第 2 条)。 */
const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;

/** 网络地址的协议名白名单。resource-values 与保守扫描取的是任意字符串,Label 文本、
 *  链接、元数据以网址开头并不表示要读写本地文件;此前一律按 unsupported-scheme 拒
 *  (把 Label 文本设成 https://… 即 PATH_NOT_ALLOWED)。用白名单而非黑名单:file://、
 *  user:// 与未登记的协议照旧拒。声明为 path 模式的键不走这里,传网址仍然拒。 */
const NETWORK_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'ws', 'wss']);

/** 网络地址(协议名不分大小写)→ 不是本地路径。 */
function isNetworkUrl(text: string): boolean {
  const m = /^[a-zA-Z][a-zA-Z0-9+.-]*(?=:\/\/)/.exec(text);
  return m !== null && NETWORK_SCHEMES.has(m[0].toLowerCase());
}

/** Godot 绝对节点路径的形状:/root/ 加若干段合法节点名(节点名不含 . : @ / " %)。
 *  保守扫描按 isAbsolute 把它当项目外文件路径拒,Windows 与 POSIX 都一样。
 *  只对键名含 node 的参数豁免:未登记工具的 path / file / source 这类键仍按文件路径查,
 *  /root/.ssh/id_rsa 这种带点段的也不是节点路径。 */
const GODOT_ABS_NODE_PATH_RE = /^\/root\/[^.:%@"\\/]+(?:\/[^.:%@"\\]+)*$/;
/** 键名匹配有意放宽为子串匹配:插件里所有含 node 的参数都是节点路径、名称或类型
 *  (2026-12-19 独立审查逐一核对过)。将来若新增含 node 的文件路径参数,须同步收紧。 */
const NODE_PATH_KEY_RE = /node/i;

/** 保守扫描的取候选规则:协议前缀字符串或绝对路径字符串才算,网络地址与节点路径
 *  键下的 Godot 绝对节点路径除外。 */
function isForwardCandidate(key: string, text: string): boolean {
  if (!SCHEME_RE.test(text) && !isAbsolute(text)) return false;
  if (isNetworkUrl(text)) return false;
  return !(NODE_PATH_KEY_RE.test(key) && GODOT_ABS_NODE_PATH_RE.test(text));
}

/** 保守扫描固定跳过的键(方案 2.3 第 6 条):project_path 是根不是候选,godot_path 是
 *  二进制覆盖,action 是分派键(正常文本里可能出现 "res://" 字样,不该被当路径判)。 */
const FORWARD_SCAN_SKIP_KEYS: ReadonlySet<string> = new Set(['project_path', 'godot_path', 'action']);

const RES_PREFIX = 'res://';

// ─── 判一个字符串(两个遍历器共用) ────────────────────────────────────────────

/** 对单个候选字符串判内/外。抛 PathError 即拒,原因记 outside-project。
 *  res:// 去前缀后按项目内相对语义解析;裸字符串(绝对/相对路径)原样解析。 */
function judgeString(text: string, projectRoot: string, key: string): PathParamViolation | null {
  const candidate = text.startsWith(RES_PREFIX) ? text.slice(RES_PREFIX.length) : text;
  try {
    resolveWithinRoot(projectRoot, candidate);
    return null;
  } catch {
    return { key, reason: 'outside-project' };
  }
}

/** 其他协议前缀(user:// 等)→ unsupported-scheme;res:// 与裸路径 → 走 judgeString。 */
function judgeCandidate(text: string, projectRoot: string, key: string): PathParamViolation | null {
  if (!text.startsWith(RES_PREFIX) && SCHEME_RE.test(text)) {
    return { key, reason: 'unsupported-scheme' };
  }
  return judgeString(text, projectRoot, key);
}

// ─── 候选遍历器(声明式 pathParams 用) ────────────────────────────────────────

interface Candidate {
  readonly key: string;
  readonly text: string;
}

/** path 模式:该键的值是字符串,或数组里的字符串(方案 2.3 第 2 条)。
 *  违规报顶层键名(整个键就是路径参数,数组元素不另加下标)。 */
function* pathModeCandidates(value: unknown, topKey: string): Generator<Candidate> {
  if (typeof value === 'string') {
    yield { key: topKey, text: value };
  } else if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string') yield { key: topKey, text: item };
    }
  }
}

/** resource-values 模式:递归遍历对象与数组(任意深度),只取协议前缀开头的字符串
 *  (网络地址不是资源路径,不取)。 */
function* resourceValueCandidates(value: unknown, keyPath: string): Generator<Candidate> {
  if (typeof value === 'string') {
    if (SCHEME_RE.test(value) && !isNetworkUrl(value)) yield { key: keyPath, text: value };
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      yield* resourceValueCandidates(value[i], `${keyPath}[${i}]`);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      yield* resourceValueCandidates(v, keyPath ? `${keyPath}.${k}` : k);
    }
  }
}

function* specCandidates(spec: PathParamSpec, value: unknown): Generator<Candidate> {
  if (spec.mode === 'path') yield* pathModeCandidates(value, spec.key);
  else yield* resourceValueCandidates(value, spec.key);
}

// ─── 保守扫描遍历器(未登记的转发用) ──────────────────────────────────────────

/** 候选 = 协议前缀字符串或绝对路径字符串;对象/数组任意深度;顶层跳过 skipKeys。 */
function* escapingCandidates(value: unknown, skipKeys: ReadonlySet<string>): Generator<Candidate> {
  yield* escapingScan(value, '', skipKeys, true);
}

function* escapingScan(
  value: unknown, keyPath: string, skipKeys: ReadonlySet<string>, isRoot: boolean,
): Generator<Candidate> {
  if (value === null || typeof value !== 'object') return;
  for (const [k, v] of Object.entries(value)) {
    if (isRoot && skipKeys.has(k)) continue;
    const childPath = keyPath ? `${keyPath}.${k}` : k;
    if (typeof v === 'string') {
      if (isForwardCandidate(k, v)) yield { key: childPath, text: v };
    } else if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) {
        const item = v[i];
        if (typeof item === 'string') {
          if (isForwardCandidate(k, item)) yield { key: `${childPath}[${i}]`, text: item };
        } else {
          yield* escapingScan(item, `${childPath}[${i}]`, skipKeys, false);
        }
      }
    } else {
      yield* escapingScan(v, childPath, skipKeys, false);
    }
  }
}

// ─── 公共导出(方案 Interfaces 节的四个签名) ─────────────────────────────────

export function findPathParamViolation(
  specs: readonly PathParamSpec[], args: Record<string, unknown>, projectRoot: string,
): PathParamViolation | null {
  for (const spec of specs) {
    const value = args[spec.key];
    if (value === undefined) continue;
    for (const candidate of specCandidates(spec, value)) {
      const violation = judgeCandidate(candidate.text, projectRoot, candidate.key);
      if (violation) return violation;
    }
  }
  return null;
}

export function findEscapingPathString(
  value: unknown, projectRoot: string, skipKeys: ReadonlySet<string>,
): PathParamViolation | null {
  for (const candidate of escapingCandidates(value, skipKeys)) {
    const violation = judgeCandidate(candidate.text, projectRoot, candidate.key);
    if (violation) return violation;
  }
  return null;
}

// ─── 项目根与拒绝响应 ────────────────────────────────────────────────────────

/** args.project_path 是字符串且在 ALLOWED_PROJECT_PATHS 内 → 用它;否则视为没有项目根。
 *  回落(2026-12-01 整体审查修复 1):args.project_path 缺失时回落到 resolveProjectPath()
 *  ——与入口第 0.5 步(ToolDispatcher 默认 project_path 注入)同源(GODOT_PROJECT_PATH 环境变量,
 *  或从服务端当前目录向上找 project.godot)。不收 project_path 的工具(如 NO_PROJECT_PATH_TOOLS
 *  里的 debug,入口不注入、schema 不声明)此前拿不到项目根,带路径参数的调用必然被拒;
 *  回落得到的路径同样要过 isPathInAllowedRoots。**显式传了 project_path 但不在白名单里时
 *  仍然返回 null,不回落**(显式值不可信,不得被默认解析掩盖)。 */
function extractProjectRoot(args: Record<string, unknown>): string | null {
  const p = args.project_path;
  if (typeof p === 'string' && p.length > 0) {
    return isPathInAllowedRoots(p) ? p : null;
  }
  const fallback = resolveProjectPath();
  if (fallback !== undefined && isPathInAllowedRoots(fallback)) return fallback;
  return null;
}

const NO_ROOT_MESSAGE =
  'project_path is required and must be in ALLOWED_PROJECT_PATHS when path parameters are present. ' +
  'Set GODOT_PROJECT_PATH, run from a Godot project directory, or pass project_path explicitly.';

function violationMessage(violation: PathParamViolation): string {
  if (violation.reason === 'unsupported-scheme') {
    return `${violation.key} uses an unsupported path scheme; only res:// paths and absolute paths inside the project are allowed.`;
  }
  return `${violation.key} resolves outside the project. Symlinks or junctions pointing outside the project, '..' segments and paths outside ALLOWED_PROJECT_PATHS are not allowed.`;
}

function violationToResult(violation: PathParamViolation): ToolResult {
  return opsErrorResult('PATH_NOT_ALLOWED', violationMessage(violation), { errorCategory: 'path' });
}

/** 生成器里是否存在至少一个候选(取第一个即知)。 */
function hasAnyCandidate(candidates: Generator<Candidate>): boolean {
  return !candidates.next().done;
}

/** 入口用:按路由表的声明校验。未登记的 (tool, action) 返回 null。 */
export function validateRoutedPathParams(toolName: string, args: Record<string, unknown>): ToolResult | null {
  // 与现有路径校验同一语义:unrestricted 放行(必须在碰路径工具之前返回,既有 mock 不受影响)
  if (process.env.GODOT_MCP_UNRESTRICTED === 'true') return null;
  const entry = resolveEditorMethod(toolName, args);
  const specs = entry?.pathParams;
  if (!specs || specs.length === 0) return null;
  const projectRoot = extractProjectRoot(args);
  if (projectRoot === null) {
    // 没有项目根而参数里确有候选路径 → 拒(方案 2.3 第 4 条)
    for (const spec of specs) {
      const value = args[spec.key];
      if (value === undefined) continue;
      if (hasAnyCandidate(specCandidates(spec, value))) {
        return opsErrorResult('PATH_NOT_ALLOWED', NO_ROOT_MESSAGE, { errorCategory: 'path' });
      }
    }
    return null;
  }
  const violation = findPathParamViolation(specs, args, projectRoot);
  return violation ? violationToResult(violation) : null;
}

/** 编辑器转发前用:先按声明校验;没登记的转发做保守扫描。 */
export function validateEditorForwardArgs(toolName: string, args: Record<string, unknown>): ToolResult | null {
  if (process.env.GODOT_MCP_UNRESTRICTED === 'true') return null;
  const declared = validateRoutedPathParams(toolName, args);
  if (declared) return declared;
  // 已登记的静态路由(未声明 pathParams):转发是登记过的映射,不扫描
  if (resolveEditorMethod(toolName, args)) return null;
  // 已注册的静态工具(如 script):转发后插件返 -32601,由 dispatcher 回退 headless,
  // handler 自己会校验(方案 2.2 第 3 层)。getToolMeta 对动态工具名返回 undefined。
  if (getToolMeta(toolName) !== undefined) return null;
  // 动态工具名 / 未知工具名:保守递归扫描
  const projectRoot = extractProjectRoot(args);
  if (projectRoot === null) {
    if (hasAnyCandidate(escapingCandidates(args, FORWARD_SCAN_SKIP_KEYS))) {
      return opsErrorResult('PATH_NOT_ALLOWED', NO_ROOT_MESSAGE, { errorCategory: 'path' });
    }
    return null;
  }
  const violation = findEscapingPathString(args, projectRoot, FORWARD_SCAN_SKIP_KEYS);
  return violation ? violationToResult(violation) : null;
}
