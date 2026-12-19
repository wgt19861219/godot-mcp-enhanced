// Error handling and result construction utilities.

import type { ExecuteGdscriptResult } from '../../gdscript-executor.js';
import { textResult, errorResult } from '../../types.js';
import type { ToolResult } from '../../types.js';
import { ERROR_CODES, warnIfUnregisteredCode } from '../error-codes.js';

/** Common error codes shared across tool modules. */
export const COMMON_ERROR_CODES = {
  INVALID_PARAMS: 'INVALID_PARAMS',
  NODE_NOT_FOUND: 'NODE_NOT_FOUND',
  SCRIPT_EXEC_FAILED: 'SCRIPT_EXEC_FAILED',
  INVALID_TYPE: 'INVALID_TYPE',
  INVALID_VALUE: 'INVALID_VALUE',
} as const;

export const NON_PERSIST = '运行时操作，仅影响当前执行上下文。如需持久化，请编辑 .tscn 文件。';

export function opsSuccess(data: unknown, warnings: string[] = []) {
  return { success: true, data, warnings };
}

/** 结构化下一步(B8,2026-12-19,借鉴 godot-ai 的 next_call):错误结果里直接给出「下一条可以原样发出的调用」。
 *  约定:只推荐只读或自诊断工具;只在下一步无歧义时给——要调用者在几个候选里选时不给,
 *  改用文本 suggestion 逐个列出。与 suggestion 并存:suggestion 给人读,next_call 给客户端直接执行。 */
export interface NextCall {
  /** 工具名(须在当前 tools/list 里可见,否则调用者发不出去) */
  tool: string;
  /** 可以原样发出的调用参数 */
  arguments?: Record<string, unknown>;
  /** 一句话:为什么是这一条 */
  reason: string;
}

/** opsError / opsErrorResult 的可选字段。 */
export interface OpsErrorOptions {
  suggestion?: string;
  retryable?: boolean;
  errorCategory?: string;
  traceId?: string;
  /** 结构化下一步;传了才输出键 next_call */
  nextCall?: NextCall;
}

export function opsError(
  errorCode: string,
  message: string,
  opts?: OpsErrorOptions,
) {
  // 竞品综述建议⑤(2026-11-13 批 A/A1): opts.retryable/errorCategory 未显式传时按
  // ERROR_CODES 注册表(src/core/error-codes.ts)补全——显式传参优先(已带 retryable 的
  // 调用点行为零变化);未登记码保守 retryable=false 并 warn 一次(不拒调用)。
  const spec = ERROR_CODES[errorCode];
  let retryable = opts?.retryable;
  if (retryable === undefined) {
    if (spec) retryable = spec.retryable;
    else {
      retryable = false;
      warnIfUnregisteredCode(errorCode);
    }
  }
  const errorCategory = opts?.errorCategory ?? spec?.category;
  return {
    success: false,
    error: message,
    error_code: errorCode,
    warnings: [] as string[],
    ...(opts?.suggestion ? { suggestion: opts.suggestion } : {}),
    ...(opts?.nextCall ? { next_call: opts.nextCall } : {}),
    // G2: 结构化错误三元组(借鉴 xulek _err)。errorCategory 是结构化枚举(非 err.message 文本),
    // 无 PII 外传风险 — 见 tool-errors.ts PII 护栏。
    ...(retryable !== undefined ? { retryable } : {}),
    ...(errorCategory ? { error_category: errorCategory } : {}),
    ...(opts?.traceId ? { trace_id: opts.traceId } : {}),
  };
}

export function opsErrorResult(
  errorCode: string,
  message: string,
  opts?: OpsErrorOptions,
): ToolResult {
  return errorResult(JSON.stringify(opsError(errorCode, message, opts)));
}

/**
 * Task D4 (2026-11-12): 把 executor 解析出的引擎错误行（result.errors，error-analyzer
 * 从 stderr 解析的结构化 ParsedError）拼进错误消息——此前 parseGdscriptResult 只透传
 * compile_error/run_error/entry.value，errors 整组丢弃，场景绑脚本编译失败时调用方
 * 只剩裸 "Failed to load scene"，引擎原始错误行（哪个 .gd 哪行什么错）不可见。
 * 上限 5 行防刷屏，超出附溢出计数；空/缺省数组返回空串（消息保持原样，不拼空段——
 * 兼容测试/调用方不传 errors 的极简对象形态）。
 */
function formatEngineErrorLines(errors: ExecuteGdscriptResult['errors'] | undefined, max = 5): string {
  if (!Array.isArray(errors) || errors.length === 0) return '';
  const lines = errors.slice(0, max).map((e) => {
    const loc = e.file ? `${e.file}${e.line !== undefined ? `:${e.line}` : ''}` : '';
    return loc ? `${loc}: ${e.message}` : e.message;
  });
  const overflow = errors.length > max ? `\n  (+${errors.length - max} more)` : '';
  return `\nEngine error output (first ${lines.length} line(s), parsed from stderr):\n  ${lines.join('\n  ')}${overflow}`;
}

export function parseGdscriptResult(
  result: ExecuteGdscriptResult,
  paramWarnings: string[] = [],
  errorMapper: (errorMsg: string) => string = () => 'SCRIPT_EXEC_FAILED',
  errorOpts?: { suggestion?: string },
): ToolResult {
  // Task D4: 三个失败分支统一拼引擎错误行（compile/run/errorMapper——如 LOAD_FAILED）
  const engineLines = formatEngineErrorLines(result.errors);
  // 内存治理一期 Task 5:看门狗杀归因优先——executor close 命中 wasMemKilled 时结果带
  // mem_budget_exceeded 标志,此处改报 MEM_BUDGET_EXCEEDED(报文自带峰值/声明档位/上调
  // 指引),优先于 SCRIPT_EXEC_FAILED 两分支:超预算非脚本自身失败,原样重试必再被杀
  // (注册表 retryable:false + category resource)。
  if (result.mem_budget_exceeded) {
    return opsErrorResult('MEM_BUDGET_EXCEEDED', result.run_error + engineLines, errorOpts);
  }
  if (!result.compile_success) {
    return opsErrorResult('SCRIPT_EXEC_FAILED', result.compile_error + engineLines, errorOpts);
  }
  if (!result.run_success) {
    return opsErrorResult('SCRIPT_EXEC_FAILED', result.run_error + engineLines, errorOpts);
  }

  const data: Record<string, unknown> = {};
  const warnings: string[] = [];
  for (const entry of result.outputs) {
    if (entry.key === 'warning') {
      warnings.push(String(entry.value));
    } else if (entry.key === 'error') {
      const errCode = errorMapper(String(entry.value));
      return opsErrorResult(errCode, String(entry.value) + engineLines, errCode === 'NODE_NOT_FOUND' ? errorOpts : undefined);
    } else {
      try {
        data[entry.key] = JSON.parse(entry.value);
      } catch {
        warnings.push(`Output key "${entry.key}" is not valid JSON, stored as raw string`);
        data[entry.key] = entry.value;
      }
    }
  }

  return textResult(JSON.stringify(opsSuccess(data, [...paramWarnings, ...warnings])));
}
