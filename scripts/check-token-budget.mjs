#!/usr/bin/env node
// scripts/check-token-budget.mjs
// MCP 工具 description/inputSchema 体积门禁（warn-only 基线）。
// 读 docs/capability-matrix.json（build-matrix 产出的 committed 快照，非实时），
// 按分层阈值 warn（提醒）/ error（exit 1）。size 不进 diff-matrix drift，由本脚本独立把关。
//
// 用法：node scripts/check-token-budget.mjs
// 退出码：0=无 error（可能有 warn），1=有 error

import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const THRESHOLDS = {
  perToolDesc:   { warn: 800,        error: 2000 },
  // perToolSchema error 线校准首录(2026-11-17, Refero 批3 首任务):ui schema 实测 11992B
  // 距旧 error 线 12000B 仅余 8B——构成是批1(solve_from_current 四参数 + viewport 多分句 +
  // theme_path 挂载语义扩展)与批2(挂节后处理)的正当增量累积。裁定"校准不瘦身":批 A
  // (2026-10-26)已留「结构形状不可砍,继续压伤描述可用性」结论,再压只能动 description
  // 断言测试换无结构收益。error 12000→13000;批3 tokens 层预计增量 ~340B,校准后余量 ~670B。
  // perToolSchema/perToolTotal error 线二次校准(2026-11-17, Refero 批4 首任务):ui schema 实测
  // 12656B / total 13504B,距批3 首录校准线 13000/14000 仅余 344B/496B——构成是批3 Task4 的
  // 正当增量(token_set/token_list 的 token_name/token_value 参数 + enum +2 + description 扩写;
  // 批4 计划 v1 沿用 T3 时点旧数 12285 是口径债,已由计划外部审查 B1 抓出)。批4 periphery 预计
  // 增量 ~300B(detail 参数 + draft_path + enum +2 + 描述扩写),error 13000→13600、14000→14400,
  // 校准后余量 ~640B/~600B。本条是批3 首录(同日)后的二次校准——批3 首录后同日二录,理由同批3:
  // 批 A(2026-10-26)已证 schema 结构形状不可砍,继续压只能伤描述可用性。warn 线全部不动;
  // ui desc 848B ≥ warn 800 是既有有意义瘦身提醒,只记录不调。error 硬线回弹语义保留。
  // perToolSchema/perToolTotal error 线三次校准(2026-12-20, 第五轮审查 L-3):ui schema 实测 13306B /
  // total 14341B,距批4 二录校准线 13600/14400 仅余 294B/59B。构成是二录之后几批正当增量的累积
  // (11-18/11-24 的 ui 修复与反馈批, 12-20 审查遗留批的 solve_from_current 空根求解),期间没有随批
  // 校准,下一次动 ui 的参数或描述就会踩 error。同前例"校准不瘦身":批 A(2026-10-26)"结构形状不可砍,
  // 继续压伤描述可用性"的结论仍成立。error 13600→14336(14KiB), 14400→15360(15KiB),校准后余量
  // ~1030B/~1019B(按审查建议留 1KiB 级的可预见增量)。warn 线不动;error 硬线回弹语义保留。
  perToolSchema: { warn: 6000,       error: 14336 },
  perToolTotal:  { warn: 7000,       error: 15360 },
  // totalSum warn 基线校准(2026-08-16 原型翻译层审查遗留⑤):实测 86412B,超旧线 80KB 5.5%,
  // 按项目"覆盖率阈值持续超 4% 应上调"惯例(vitest.config.ts 先例)上调至 90KB,消除长期
  // 恒 warn 噪声;error 120KB 硬线不动。单工具 desc warn(engine/game/ui 3 条)是有意义的
  // 瘦身提醒(P2-11/blender generic 化历史批次均由它驱动),不随本批调整。
  // P4-1 (2026-09-11) game 描述瘦身(schema 8198→~5.2KB,总 -3.5KB)后全量 ~94KB,且明确
  // 边界结论:scene/workflow 的 schema 膨胀是结构形状信息不可砍——warn 调至 95KB(瘦身后
  // 转绿,回弹 >1KB 即警,error 线不动)。
  // P4 (2026-09-11) 曾定"回弹即警"(当时瘦身后 ~90KB);P8(热加载+SSOT 描述)与 P9(新增 dap 工具
  // 3.4KB)两批正当增量推到 ~103.9KB 越此 warn 线(审查 N-5 记录,2026-09-12)——接受当前水位,
  // warn 线校准至 105KB 给 ~1KB 余量;error 线 120KB 不变。回弹语义保留:越过 105KB 仍应警。
  // 易用性批 1 (2026-09-19) 23 工具 action 描述补全+project_path 统一+5 工具英译中(审查 A-1/2/3,
  // 报告 docs/reviews/2026-09-19-易用性审查-用户界面三层.md)正当增量 ~4.7KB 推到 111019B(~108.4KiB)——同前例
  // 接受水位,warn 线校准至 112KB 给 ~1.2KB 余量;error 120KB 硬线不动。回弹语义保留。
  // B1 (2026-10-19) find_ui_elements 加 role/match 参数(game schema +521B)正当增量推到 115174B——
  // 同前例接受水位,warn 线校准至 116*1024=118784B(余量 3610B,二进制口径——注释里的
  // KB 一律按 1024 换算,防十进制误读);B4 outputSchema(+1350B,extract 口径含 outputSchema
  // 后实测 116524B)同批并入此水位。error 硬线不动。回弹语义保留。
  // 批 A (2026-10-26, 竞品综述建议1): 描述压缩治理(全库 3 通用句式 61 处 + ui/game/qa/runtime/
  // script/scene/workflow/validation/profiler/cpp/screenshot/animation/load-skill/data-import 等
  // 顶层描述与 action 枚举导航瘦身,深层语义归规则文档)116975B→111923B(-5052B);剩余体积大头为
  // schema 结构形状(enum/嵌套 properties,SSOT 防线不可砍)。warn 校准至 112*1024(余量 2765B,
  // 沿瘦身即校准惯例;plan 验收线 105KB 未达,偏差原因即上述 SSOT 结构占比——继续压伤描述可用性);
  // error 120KB 硬线不动。回弹语义保留。
  // Refero 批3 首任务 (2026-11-17):批1/批2 增量后全量实测 114376B,批3 tokens 层再 +~340B
  // 预计 ~114.7KB 越 112 旧线(余量仅 312B)——同前例接受水位,warn 线校准至 113*1024;
  // error 120KiB 硬线不动。回弹语义保留。
  // totalSum warn 线再校准(2026-12-20, 第五轮审查 L-3):全量实测 117286B(~114.5KiB),越 113KiB 旧线
  // 1574B。构成同上,二录之后几批正当增量累积,期间没有随批校准,成了长期恒 warn。同前例接受水位,warn 线
  // 校准至 116*1024=118784B(余量 1498B);error 120KiB 硬线不动(余量 5594B)。回弹语义保留。
  totalSum:      { warn: 116 * 1024, error: 120 * 1024 },
  // 会话开始占用(2026-12-19,五仓库借鉴点定向深挖 第 1 条):带 anthropic/alwaysLoad 的工具定义不经
  // 工具检索直接进上下文,其余工具在支持工具检索的客户端里以名字占位。首录实测 3621B
  // (godot_get_context 2703B + 其余 45 个工具名 918B),按「实测向上取整到 KiB 再加 1KiB」给 warn
  // 5120B;error 10240B。回弹语义同上:越过 warn 即警。口径见 sessionStartBytes。
  sessionStart:  { warn: 5120,        error: 10240 },
};

/** @typedef {{name:string,size:{descBytes:number,schemaBytes:number,totalBytes:number}}} CapLike */

/**
 * @param {CapLike[]} caps
 * @returns {{warnings:string[],errors:string[],sum:number}} */
export function checkBudget(caps) {
  const warnings = [];
  const errors = [];
  let sum = 0;

  const checkDim = (cap, bytes, dim, label) => {
    const t = THRESHOLDS[dim];
    if (bytes >= t.error) errors.push(`${cap.name} ${label} ${bytes}B ≥ error ${t.error}B`);
    else if (bytes >= t.warn) warnings.push(`${cap.name} ${label} ${bytes}B ≥ warn ${t.warn}B`);
  };

  for (const cap of caps) {
    const s = cap.size;
    sum += s.totalBytes;
    checkDim(cap, s.descBytes, 'perToolDesc', 'desc');
    checkDim(cap, s.schemaBytes, 'perToolSchema', 'schema');
    checkDim(cap, s.totalBytes, 'perToolTotal', 'total');
  }

  if (sum >= THRESHOLDS.totalSum.error) errors.push(`total ${sum}B ≥ error ${THRESHOLDS.totalSum.error}B`);
  else if (sum >= THRESHOLDS.totalSum.warn) warnings.push(`total ${sum}B ≥ warn ${THRESHOLDS.totalSum.warn}B`);

  return { warnings, errors, sum };
}

/**
 * 会话开始占用:带 alwaysLoad 的工具定义字节数(totalBytes 之和)+ 其余每个工具名字占的字节数
 * (紧凑 JSON `{"name":"…"}` 的字节数加 1 个分隔符)。caps 为能力矩阵里的工具,alwaysLoaded 为
 * 其中带 alwaysLoad 的工具名集合。
 * @param {CapLike[]} caps
 * @param {Set<string>} alwaysLoaded
 * @returns {number}
 */
export function sessionStartBytes(caps, alwaysLoaded) {
  let bytes = 0;
  for (const cap of caps) {
    bytes += alwaysLoaded.has(cap.name)
      ? cap.size.totalBytes
      : Buffer.byteLength(JSON.stringify({ name: cap.name })) + 1;
  }
  return bytes;
}

async function main() {
  const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
  const matrixPath = join(projectRoot, 'docs', 'capability-matrix.json');
  const { tools } = JSON.parse(readFileSync(matrixPath, 'utf8'));
  const { warnings, errors, sum } = checkBudget(tools);

  // 体积报告（始终打印）
  const top5 = [...tools].sort((a, b) => b.size.totalBytes - a.size.totalBytes).slice(0, 5);
  console.log('[token-budget] 总量 %dB (~%d tokens)', sum, Math.round(sum / 4));
  console.log('[token-budget] TOP5:');
  for (const t of top5) {
    console.log('  %s: desc %dB / schema %dB / total %dB', t.name, t.size.descBytes, t.size.schemaBytes, t.size.totalBytes);
  }
  // 审查 Nit-3 清偿:await 而非 fire-and-forget——error 路径的 process.exit(1) 可能先于
  // dynamic import 完成,per-profile 输出会被截断丢失。main 由此改 async,尾部顶层 await。
  const maxSessionStart = await printProfileExposure(projectRoot, tools);
  if (maxSessionStart !== null) {
    if (maxSessionStart >= THRESHOLDS.sessionStart.error) errors.push(`session-start ${maxSessionStart}B ≥ error ${THRESHOLDS.sessionStart.error}B`);
    else if (maxSessionStart >= THRESHOLDS.sessionStart.warn) warnings.push(`session-start ${maxSessionStart}B ≥ warn ${THRESHOLDS.sessionStart.warn}B`);
  }

  for (const w of warnings) console.warn('[token-budget] WARN: ' + w);
  for (const e of errors) console.error('[token-budget] ERROR: ' + e);

  if (errors.length > 0) {
    console.error(`[token-budget] %d error(s), %d warning(s) — 阻塞`, errors.length, warnings.length);
    process.exit(1);
  }
  console.log('[token-budget] %d warning(s), 0 error — 通过', warnings.length);
}

/**
 * 批 A (2026-10-26): per-profile 暴露量统计——按 PROFILES 展开组得到各 profile 实际暴露的
 * tools/list 字节数(默认会话上下文成本可见)。**口径说明(审查 Nit-4)**:与 manage_tools
 * profilePriceTags() 的差异——本统计按 capability-matrix 源定义口径(descBytes+schemaBytes,
 * 不含 slim 变换后差异),工具集口径一致(组展开);manage_tools/testing/csv_to_resources 等
 * 3 个不归组的 ALWAYS_ALLOWED 注册工具(共 ~4.1KB)不在任何 profile 统计内,内联推送的
 * confirm_and_execute 亦不在 matrix,均按 0B 计。build 产物缺失时降级提示(先 npm run build)。
 */
async function printProfileExposure(projectRoot, tools) {
  let registry;
  try {
    registry = await import(`file://${join(projectRoot, 'build', 'core', 'tool-registry.js').replace(/\\/g, '/')}`);
  } catch {
    console.log('[token-budget] per-profile: 跳过(build/core/tool-registry.js 不存在,先 npm run build)');
    return null;
  }
  const byName = new Map(tools.map(t => [t.name, t.size.totalBytes]));
  // 会话开始占用(2026-12-19):alwaysLoad 工具定义 + 其余工具名;清单取自 build 产物的 SESSION_START_TOOLS。
  const alwaysLoaded = new Set(registry.SESSION_START_TOOLS ?? []);
  let maxSessionStart = 0;
  console.log('[token-budget] per-profile 暴露量(仅注册模块工具,内联工具按 0B):');
  for (const [profile, groups] of Object.entries(registry.PROFILES)) {
    const toolNames = registry.expandGroups(groups);
    let bytes = 0;
    for (const n of toolNames) bytes += byName.get(n) ?? 0;
    const known = [...toolNames].filter(n => byName.has(n)).length;
    console.log('  %s %dB (~%d tokens), %d 工具(组: %s)', profile.padEnd(10), bytes, Math.round(bytes / 4), known, groups.join(','));
    // 只有进了该 profile 的 alwaysLoad 工具才按定义计,不在该 profile 里的工具不进 tools/list,不占会话开始的上下文,不计
    const inProfile = tools.filter(t => toolNames.has(t.name));
    const start = sessionStartBytes(inProfile, new Set([...toolNames].filter(n => alwaysLoaded.has(n))));
    maxSessionStart = Math.max(maxSessionStart, start);
    console.log('  %s 会话开始占用 %dB (~%d tokens)', profile.padEnd(10), start, Math.round(start / 4));
  }
  return maxSessionStart;
}

await main();
