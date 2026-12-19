// 修复批 Task 1(2026-12-19,待实测 B):独立 spawn 脚本(inspect_node.gd / query_scene_tree.gd)的结果标记
// 每次调用随机生成。
//
// executeGdscript 通道早就把模板里的固定常量换成每次随机的标记(gdscript-executor 里的 replaceAll);
// 这两个脚本不经过那条通道,此前一直按固定标记输出与解析——项目 autoload 打印一行同前缀的假结果,
// 解析时「后出现的那行胜出」,返回值就被替换了(2026-12-19 实测,Godot 4.6.3 / 4.7.2 / 4.8 一致)。
//
// 令牌经子进程环境变量 GODOT_MCP_SPAWN_MARKER 传入(buildSafeEnv 的窄口子,只多这一个键);脚本在 _init()
// 的第一条语句读完即擦——autoload 等 project code 这时还不存在——再用「固定标记 + 令牌」打印结果。
// 不传令牌(有人照脚本头部注释手工运行)时,脚本退回固定标记。

import { randomBytes } from 'crypto';

export const SPAWN_MARKER_ENV = 'GODOT_MCP_SPAWN_MARKER';

const TOKEN_PATTERN = /^[0-9a-f]{24}$/;

export interface SpawnMarker {
  /** 24 位小写十六进制 */
  token: string;
  resultMarker: string;
  errorMarker: string;
}

/** 每次调用生成一组新的标记。 */
export function createSpawnMarker(): SpawnMarker {
  const token = randomBytes(12).toString('hex');
  return { token, resultMarker: `___MCP_RESULT_${token}___`, errorMarker: `___MCP_ERROR_${token}___` };
}

/** 由令牌拼出两个标记;令牌不是 24 位小写十六进制时返回 null(与脚本侧 _adopt_spawn_marker 的校验同口径)。 */
export function markersFromToken(token: string): SpawnMarker | null {
  if (!TOKEN_PATTERN.test(token)) return null;
  return { token, resultMarker: `___MCP_RESULT_${token}___`, errorMarker: `___MCP_ERROR_${token}___` };
}
