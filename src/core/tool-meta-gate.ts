// src/core/tool-meta-gate.ts
/**
 * 工具定义上 `anthropic/` 前缀 meta 的版本门(2026-12-19,五仓库借鉴点定向深挖 第 1 条 = 12-17 综述 6.3 的 C)。
 *
 * `godot_get_context` 带 `_meta["anthropic/alwaysLoad"]: true`:支持它的客户端(Claude Code)会让它
 * 不经工具检索直接可调——此前它和另外 25 个工具一起被放进延迟加载的清单,不先检索就调不到。
 * 只加 Anthropic 这一个键:context7 的注释记过一个反例——提示预算很紧时,Antigravity 会把带
 * `alwaysLoad` 的工具从两处都挤出去,导致根本调不到,所以它也只给 Anthropic 的客户端标注。
 *
 * 线上字段 `_meta` 自协议 2025-06-18 起存在于工具定义上。协商到的版本更旧(或无从得知)时
 * 剥掉这些键——旧客户端拿到的 tools/list 与不加时一致。
 */
import { PROTOCOL_VERSION_META_KEY } from '@modelcontextprotocol/server';

export const ANTHROPIC_META_PREFIX = 'anthropic/';
export const ANTHROPIC_META_MIN_PROTOCOL = '2025-06-18';

type WithMeta = { name: string; _meta?: Record<string, unknown> };

/**
 * 协商到的协议版本低于 ANTHROPIC_META_MIN_PROTOCOL(或未知)时,剥掉每个工具 `_meta` 里所有
 * `anthropic/` 键;剥空则连 `_meta` 一起删。够新时原样返回(同一个数组引用)。
 * 版本号是 `YYYY-MM-DD` 形式,按字符串比较即按时间先后;不是这个形状的按未知处理。
 */
const PROTOCOL_DATE_SHAPE = /^\d{4}-\d{2}-\d{2}$/;

export function gateAnthropicToolMeta<T extends WithMeta>(tools: T[], protocolVersion: string | undefined): T[] {
  // 请求信封里的版本值由客户端自报('latest' 之类靠字符串比较会蒙混过去),所以先验形状。
  if (protocolVersion !== undefined && PROTOCOL_DATE_SHAPE.test(protocolVersion) && protocolVersion >= ANTHROPIC_META_MIN_PROTOCOL) return tools;
  return tools.map(tool => {
    const meta = tool._meta;
    if (!meta || !Object.keys(meta).some(k => k.startsWith(ANTHROPIC_META_PREFIX))) return tool;
    const rest: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(meta)) {
      if (!k.startsWith(ANTHROPIC_META_PREFIX)) rest[k] = v;
    }
    if (Object.keys(rest).length > 0) return { ...tool, _meta: rest };
    const withoutMeta: Partial<T> = { ...tool };
    delete (withoutMeta as { _meta?: unknown })._meta;
    return withoutMeta as T;
  });
}

/**
 * 这次请求适用的协议版本:新式时代(2026-07-28 起)每个请求的 `_meta` 信封自带;旧式连接回落到
 * `initialize` 协商到的版本。两者都没有(没握手的连接、测试直调)返回 undefined。
 */
export function resolveRequestProtocolVersion(
  server: { getNegotiatedProtocolVersion(): string | undefined },
  ctx: { mcpReq?: { envelope?: unknown } } | undefined,
): string | undefined {
  const envelope = ctx?.mcpReq?.envelope;
  if (envelope && typeof envelope === 'object' && PROTOCOL_VERSION_META_KEY in envelope) {
    const v = (envelope as Record<string, unknown>)[PROTOCOL_VERSION_META_KEY];
    if (typeof v === 'string' && v) return v;
  }
  // 没有这个方法的替身(测试直接调 handler 时传入的 server 对象)按「协商不到」处理。
  return typeof server.getNegotiatedProtocolVersion === 'function' ? server.getNegotiatedProtocolVersion() : undefined;
}
