/** doctor 命令 — 环境诊断
 *
 * 领域壳合法例外（AGENTS.md「分层约束与全局状态规则」）：Rules distribution 段复用
 * tools/project.ts 的 inspectRulesDistribution 巡检（与 server 分发同源判定），
 * 先例 cli/qa.ts 之于 tools/qa/。CLI 每次新起进程,读到的模板/版本恒为磁盘最新
 * （免疫 MCP 旧进程毒化）。
 */
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'fs';
import { createHash } from 'crypto';
import { join, dirname, relative, sep } from 'path';
import { fileURLToPath } from 'url';
import { findGodot, detectGodotVersion, readGodotPathsConfig } from '../core/godot-finder.js';
import { safeRealPath } from '../core/path-utils.js';
import { PKG_VERSION } from '../core/update-checker.js';
import { inspectRulesDistribution, type RulesDistInfo } from '../tools/project.js';
import { ALL_ADAPTERS } from './clients/index.js';
import { readJsonForCheck } from './clients/json-config.js';
// 内存治理(一期 Task 5 两行 → 二期 Task 5 面板行):doctor / godot_get_context 共享
// buildMemoryPanel 单源(快照/租约/pressure/RSS 采样聚合,防两处漂移)。四期 Task 7:sampling
// 行的开关/文件路径取 memSampleEnabled/sampleFilePath(与 memSample 写盘通道同源)
import { buildMemoryPanel, memSampleEnabled, sampleFilePath } from '../core/memory-guard.js';

function status(ok: boolean, msg: string): string {
  return ok ? `  ✓ ${msg}` : `  ✗ ${msg}`;
}

// warn 标记(审查 Nit #2):OUT OF SYNC 是 non-blocking 提示,用 ! 而非 ✗(✗ 暗示 error 但 exit 0)
function warn(msg: string): string {
  return `  ! ${msg}`;
}

// 易用性批4 (2026-09-19):「不适用」中性标记(⊘ 对齐 setup.ts 用词)——未安装的客户端/
// 非 Godot 目录里的项目结构检查,此前用 ✗ 误导用户以为环境出错(且 exit 0 加深困惑)
function na(msg: string): string {
  return `  ⊘ ${msg}`;
}

// ─── Addons 同步检查纯函数(可单测,对齐 check-gdscript.ts listGd 模式) ───

/** 递归列 addons 目录下所有文件(非仅 .gd,含 plugin.cfg/.tscn)。
 *  跳过 symlink 目录(check-gdscript B6 防逃逸,防 symlink 跳出 root)。 */
export function listAddonFiles(root: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(root, { withFileTypes: true })) {
    if (e.isSymbolicLink()) continue;  // B6:不跟随 symlink(防逃逸出 root)
    const p = join(root, e.name);
    if (e.isDirectory()) out.push(...listAddonFiles(p));
    else out.push(p);
  }
  return out;
}

export interface AddonSyncResult {
  inSync: boolean;
  fileCount: number;    // 上游文件数(基准)
  missing: string[];    // 上游有目标无(相对路径)
  differing: string[];  // 两边有但内容不同(相对路径)
  extra: string[];      // 目标有上游无(信息项,不报为不同步)
}

/** 对比上游 vs 目标 addons 目录。内容对比用 readFileSync + ===(addons 文件小无需 hash)。 */
export function compareAddons(upstream: string, target: string): AddonSyncResult {
  const upstreamFiles = listAddonFiles(upstream).map(f => relative(upstream, f).replace(/\\/g, '/'));
  const targetFiles = listAddonFiles(target).map(f => relative(target, f).replace(/\\/g, '/'));
  const upstreamSet = new Set(upstreamFiles);
  const targetSet = new Set(targetFiles);

  const missing = upstreamFiles.filter(f => !targetSet.has(f));
  const extra = targetFiles.filter(f => !upstreamSet.has(f));
  const differing: string[] = [];
  for (const f of upstreamFiles) {
    if (!targetSet.has(f)) continue;  // 已在 missing
    // 行尾归一(审查 Nit #1):仓库 .gitattributes 强制 LF,但目标项目不受管辖,
    // Windows 用户 cp/编辑器写回可能 CRLF。字节级 === 会误报,先统一 \r\n → \n。
    const upContent = readFileSync(join(upstream, f), 'utf-8').replace(/\r\n/g, '\n');
    const tgtContent = readFileSync(join(target, f), 'utf-8').replace(/\r\n/g, '\n');
    if (upContent !== tgtContent) differing.push(f);
  }
  // differing 排序保证输出稳定(测试可断言顺序)
  differing.sort();
  return {
    inSync: missing.length === 0 && differing.length === 0,
    fileCount: upstreamFiles.length,
    missing, differing, extra,
  };
}

// A-09: 区分"未配置"和"配置损坏"两种状态
async function checkClientConfig(adapter: { name: string; isConfigured(projectDir: string): Promise<boolean> }, projectDir: string): Promise<{ ok: boolean; detail: string }> {
  try {
    const ok = await adapter.isConfigured(projectDir);
    return { ok, detail: ok ? 'configured' : 'not configured' };
  } catch {
    return { ok: false, detail: 'config parse error (file may be corrupted)' };
  }
}

// ─── Rules distribution 报告行纯函数(2026-10-24 可靠性批,可单测) ─────────────

/** 由 RulesDistInfo 生成报告行。mark 语义与 runDoctor 标记惯例对齐:
 *  ok=✓(正常) / warn=!(non-blocking 提示) / na=⊘(不适用)。 */
export function formatRulesDist(
  dist: RulesDistInfo,
  currentVersion: string,
): { mark: 'ok' | 'warn' | 'na'; line: string } {
  if (dist.status === 'current') {
    return { mark: 'ok', line: `rules distribution current (v${dist.installed_version ?? '?'}, ${dist.files} files)` };
  }
  if (dist.status === 'stale') {
    return {
      mark: 'warn',
      line: `rules STALE (installed ${dist.installed_version ?? '?'}, current ${currentVersion}) — 修复: npx godot-mcp-enhanced rules --paths <项目> 或 AI 会话 setup_project_rules(rules_mode=update)`,
    };
  }
  if (dist.status === 'content-drift') {
    return {
      mark: 'warn',
      line: `rules CONTENT-DRIFT (版本行 ${dist.installed_version ?? '?'} 但内容与模板指纹不符 — 疑似旧进程毒化写入) — 修复: AI 会话 setup_project_rules(rules_mode=update)`,
    };
  }
  return { mark: 'na', line: `rules not distributed (${dist.detail ?? '未分发'}) — AI 会话 setup_project_rules 可生成` };
}

// ─── Bridge 脚本指纹检查纯函数(批次3 2026-10-04,可单测) ──────────────────────

export interface BridgeScriptCheckResult {
  /** absent=项目未装;bundled-missing=包内 bundled 不可读(dev 模式等);in-sync=字节一致;
   *  eol-only=仅行尾差异(CRLF 转换);modified=内容真实不同(手改/损坏/旧版) */
  status: 'absent' | 'bundled-missing' | 'in-sync' | 'eol-only' | 'modified';
  projectSha256: string | null;
  bundledSha256: string | null;
}

/** 对比项目根 mcp_bridge.gd 与包内 bundled 的字节级 SHA-256(与运行时 ping 指纹比对同源:
 *  GD 侧 FileAccess 字节读 + hex_encode,TS 侧 createHash——字节级一致性就是运行时语义)。
 *  字节不一致时回退行尾归一比对区分 eol-only/modified,给用户可操作的差异化文案。 */
export function compareBridgeScript(projectScript: string, bundledScript: string): BridgeScriptCheckResult {
  const sha256 = (p: string): string | null => {
    try {
      return createHash('sha256').update(readFileSync(p)).digest('hex');
    } catch { return null; }
  };
  const projectSha256 = sha256(projectScript);
  const bundledSha256 = sha256(bundledScript);
  if (projectSha256 === null) return { status: 'absent', projectSha256: null, bundledSha256 };
  if (bundledSha256 === null) return { status: 'bundled-missing', projectSha256, bundledSha256: null };
  if (projectSha256 === bundledSha256) return { status: 'in-sync', projectSha256, bundledSha256 };
  try {
    const norm = (p: string) => readFileSync(p, 'utf-8').replace(/\r\n/g, '\n');
    return norm(projectScript) === norm(bundledScript)
      ? { status: 'eol-only', projectSha256, bundledSha256 }
      : { status: 'modified', projectSha256, bundledSha256 };
  } catch {
    return { status: 'modified', projectSha256, bundledSha256 };  // 归一比对读失败按 modified 保守报
  }
}

/** 时间戳 → 相对时长展示(「2m ago」);面板 pressure 进入时长与实例「最后交互」共用。 */
function fmtAgo(ts: number): string {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

// ─── Memory guard 段 sampling 可见性行(四期 Task 7,N6:用户遇「数据不足」可自证采样在跑) ───

/** 采样文件尾部读取上限:采样文件 8MB/代轮转,doctor 只读末尾 64KB 取最后一条事件,
 *  不整读(诊断命令不得重 IO;最新事件必在尾部)。 */
const SAMPLE_TAIL_BYTES = 64 * 1024;

/** 字节数 → 人类可读(B / KB / MB,KB 起 1 位小数);采样文件 8MB/代封顶,MB 档足够。 */
function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

/** 读文件末尾至多 SAMPLE_TAIL_BYTES 字节(UTF-8 文本)。循环读到窗口满或 EOF(readSync
 *  不保证一次读满);fd 恒关闭。 */
function readTailText(filePath: string, size: number): string {
  const len = Math.min(size, SAMPLE_TAIL_BYTES);
  const buf = Buffer.allocUnsafe(len);
  const fd = openSync(filePath, 'r');
  try {
    let read = 0;
    while (read < len) {
      const n = readSync(fd, buf, read, len - read, size - len + read);
      if (n <= 0) break;
      read += n;
    }
    return buf.toString('utf8', 0, read);
  } finally {
    closeSync(fd);
  }
}

/** 采样 JSONL 尾部文本 → 最后一条完整可解析行的 ts(epoch 毫秒);无则 null。
 *  只认以 \n 终止的行:末尾无 \n 的片段是并发写入中的半行(JSON 合法与否均不算完整),
 *  整体丢弃;其余行从后往前试解析,坏行(非 JSON / ts 非有限数值)跳过。 */
function lastSampleTs(tail: string): number | null {
  const terminated = tail.slice(0, tail.lastIndexOf('\n') + 1);
  const lines = terminated.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line) continue;
    let row: unknown;
    try {
      row = JSON.parse(line);
    } catch {
      continue;
    }
    const ts = typeof row === 'object' && row !== null ? (row as { ts?: unknown }).ts : undefined;
    if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  }
  return null;
}

/** sampling 行(四期 Task 7)——有效采样态 = 守卫开 && GODOT_MCP_MEM_SAMPLE 开(与 memSample
 *  双开关短路同源:任一关则零写盘,如实显示 off 并点名原因,不读文件)。开时四态:文件不存在
 *  → no data yet;文件存在即恒带大小——空文件 no data yet / 非空却无可解析完整行 no readable
 *  event(异常态:文件损坏或路径指向别的文件,不得与「还没数据」同文案)/ 有数据附最后一条
 *  事件年龄(fmtAgo,与相邻 entered/poked 行同风格)。恒不 fail:读/解析出错降级为 ⊘ 一行,
 *  不影响 exit code。前缀:有数据与 off ✓(off 对齐上方「memory-guard: disabled」)/ 空态与
 *  降级 ⊘(对齐「memory instances: none」)/ 读不出事件 !(对齐快照降级)。 */
function formatSamplingLine(guard: boolean): string {
  if (!guard) return status(true, 'sampling: off (memory-guard disabled)');
  if (!memSampleEnabled()) return status(true, 'sampling: off (GODOT_MCP_MEM_SAMPLE disabled)');
  try {
    const filePath = sampleFilePath();
    if (!existsSync(filePath)) return na('sampling: on, no data yet');
    const size = statSync(filePath).size;
    if (size === 0) return na(`sampling: on, file ${fmtBytes(size)}, no data yet`);
    const tail = readTailText(filePath, size);
    // 窗口起点落在行中(文件大于窗口)→ 首个残片丢弃,免得被当成一行
    const lastTs = lastSampleTs(size > SAMPLE_TAIL_BYTES ? tail.slice(tail.indexOf('\n') + 1) : tail);
    if (lastTs === null) return warn(`sampling: on, file ${fmtBytes(size)}, no readable event`);
    return status(true, `sampling: on, file ${fmtBytes(size)}, last event ${fmtAgo(lastTs)}`);
  } catch (e) {
    return na(`sampling check skipped (${e instanceof Error ? e.message : String(e)})`);
  }
}

// ─── 反馈批次 C1 (2026-11-12): godot-paths.json 命中判定纯函数(可单测) ──────────

/** 判定候选路径是否命中白名单条目——与 godot-finder.isGodotPathAllowed 的匹配语义
 *  同源(realpath 归一,失败回落原串;本身相等或目录边界子路径),但不读 env/json:
 *  条目由调用方传入,便于 doctor 展示「当前发现结果是否在 godot-paths.json 里」。 */
export function godotWhitelistHit(candidatePath: string, allowed: string[]): boolean {
  let realCandidate: string;
  try { realCandidate = safeRealPath(candidatePath); } catch { realCandidate = candidatePath; }
  return allowed.some(a => {
    let realA: string;
    try { realA = safeRealPath(a); } catch { realA = a; }
    return realCandidate === realA || realCandidate.startsWith(realA + sep) || realCandidate.startsWith(realA + '/');
  });
}

export async function runDoctor(_args: string[]): Promise<void> {
  let hasError = false;

  // 上游 addon 定位:从 build/cli/doctor.js 回溯到包根(对齐 router.ts:6 __rootDir 模式)
  const __cliDir = dirname(fileURLToPath(import.meta.url));
  const __pkgRoot = join(__cliDir, '..', '..');
  const UPSTREAM_ADDON = join(__pkgRoot, 'addons', 'godot_mcp_server');

  // 1. Node.js 版本
  const nodeVersion = process.version;
  const nodeMajor = parseInt(nodeVersion.slice(1).split('.')[0]!, 10);
  console.log(status(nodeMajor >= 20, `Node.js ${nodeVersion}${nodeMajor >= 20 ? '' : ' (requires >= 20, 对齐 package.json engines)'}`));
  if (nodeMajor < 20) hasError = true;

  // 2. Godot 发现 + 版本兼容
  // 易用性批4 (2026-09-19):版本不查时,装 Godot 3.x 的用户 doctor 全绿但工具全挂
  // (本项目支持 4.5–4.8)。detectGodotVersion 会 throw(白名单拒/--version 失败),须 try-catch。
  // 0.41.6 (2026-12-18): Godot 4.8 列为正式支持范围,支持上限由 4.7 提到 4.8(第二轮独立审查 IMP-1:
  // 声明改成 4.5–4.8 时这里漏改,4.8 用户会被提示「未验证兼容」)。
  const projectDir = process.cwd();
  // 反馈批次 C1: 记录本节发现结果,供 2.7b 的 godot-paths.json 命中判定消费
  // (findGodot 抛错时回落 GODOT_PATH env 值——反馈场景:json 白名单拒了显式 env 配置)
  let discoveredGodot: string | null = null;
  try {
    const godotPath = await findGodot();
    discoveredGodot = godotPath;
    console.log(status(true, `Godot found: ${godotPath}`));
    try {
      const ver = await detectGodotVersion(godotPath);  // 如 "4.7.2.stable"
      const m = /^(\d+)\.(\d+)/.exec(ver);
      const major = m ? parseInt(m[1]!, 10) : 0;
      const minor = m ? parseInt(m[2]!, 10) : 0;
      if (major === 4 && minor >= 5 && minor <= 8) {
        console.log(status(true, `Godot version ${ver} (supported 4.5–4.8)`));
      } else if (major === 4 && minor > 8) {
        console.log(warn(`Godot version ${ver} > 4.8 — 未验证兼容,遇异常可回退 4.8.x`));
      } else {
        console.log(status(false, `Godot version ${ver} unsupported (requires 4.5–4.8)`));
        hasError = true;
      }
    } catch {
      console.log(warn('Godot version check skipped (--version 调用失败或路径被白名单拒)'));
    }
  } catch (err) {
    // B-7③ (2026-10-03): findGodot 对「显式 GODOT_PATH 校验失败」带 stage 消息 throw
    // (PII-safe 无路径)——透出具体原因,不再一律显示"没设 GODOT_PATH"误导用户。
    const reason = err instanceof Error && err.message
      ? err.message
      : 'Godot not found (set GODOT_PATH 或运行 `install` 自动安装)';
    console.log(status(false, reason));
    hasError = true;
  }

  // 2.7 ALLOWED_PROJECT_PATHS 可见性(易用性批4)
  // 未设是合法默认(deny-by-default 限 cwd)——warn 不 fail;多项目用户易踩
  // "路径越界 forbidden",提前给出配置方式
  const allowedRoots = process.env.ALLOWED_PROJECT_PATHS;
  if (allowedRoots) {
    console.log(status(true, `ALLOWED_PROJECT_PATHS set (${allowedRoots.split(';').length} root(s))`));
  } else {
    console.log(warn('ALLOWED_PROJECT_PATHS not set — deny-by-default(仅当前工作目录可访问)。多项目使用时在 MCP 配置 env 设置:ALLOWED_PROJECT_PATHS="D:/proj/A;D:/proj/B"'));
  }

  // 2.7b GODOT_MCP_ALLOWED_GODOT_PATHS / godot-paths.json 可见性
  // (2026-09-19 安全加固 D2 裁决 (a) 组成;反馈批次 C1 2026-11-12 补 json 接管可见性)
  // 白名单优先级链(与 godot-finder.isGodotPathAllowed 同源):env > ~/.godot-mcp/
  // godot-paths.json(CLI install 登记生成,非空即接管 whitelist)> 双空 back-compat
  // 放行(签名校验兜底)。此前 doctor 只读 env 不读 json——json 生效且不命中时用户
  // 只看到"env 未设"的误导文案,机制完全不可见(2026-11-12 反馈)。
  const allowedGodot = process.env.GODOT_MCP_ALLOWED_GODOT_PATHS;
  const godotPathsJson = readGodotPathsConfig();
  if (allowedGodot && allowedGodot.trim() !== '') {
    console.log(status(true, `GODOT_MCP_ALLOWED_GODOT_PATHS set (${allowedGodot.split(';').length} path(s))`));
    if (godotPathsJson.length > 0) {
      console.log(warn(`godot-paths.json ignored (env takes precedence) — ~/.godot-mcp/godot-paths.json has ${godotPathsJson.length} entries but env GODOT_MCP_ALLOWED_GODOT_PATHS overrides it`));
    }
  } else if (godotPathsJson.length > 0) {
    console.log(status(true, `godot-paths.json active (${godotPathsJson.length} entries) — env not set, ~/.godot-mcp/godot-paths.json (CLI install 登记) takes over the godot whitelist`));
    const discovered = discoveredGodot ?? process.env.GODOT_PATH ?? null;
    if (discovered && godotWhitelistHit(discovered, godotPathsJson)) {
      console.log(status(true, `discovered Godot is whitelisted by godot-paths.json: ${discovered}`));
    } else if (discovered) {
      // ✗ 不重复置 hasError:该候选已被第 2 节 findGodot 校验/报错过(json 拒绝显式
      // GODOT_PATH 时 findGodot 已带 stage 消息置 ✗)——此处 ✗ 是机制解释,非新增错误
      console.log(status(false, `discovered Godot is NOT in godot-paths.json: ${discovered} — add the executable or its parent directory to the "paths" array in ~/.godot-mcp/godot-paths.json, e.g. {"version":1,"paths":["C:/Godot/Godot_v4.7.exe","C:/Godot"]}`));
    } else {
      console.log(warn('godot-paths.json active but no Godot discovered — add the executable or its parent directory to the "paths" array in ~/.godot-mcp/godot-paths.json, or set GODOT_PATH'));
    }
  } else {
    console.log(warn('GODOT_MCP_ALLOWED_GODOT_PATHS not set — back-compat 放行(签名校验兜底)。收紧 godot 二进制白名单可设置:GODOT_MCP_ALLOWED_GODOT_PATHS="C:/Program Files/Godot;D:/godot"'));
  }

  // 2.5. 项目级 Godot 覆盖
  const mcpConfigPath = join(projectDir, '.godot', 'mcp-godot.json');
  const config = readJsonForCheck(mcpConfigPath) as { godot_path?: string } | null;
  if (config?.godot_path) {
    console.log(status(existsSync(config.godot_path), `Project Godot override: ${config.godot_path}`));
  }

  // 3. AI 客户端
  console.log('\nAI Clients:');
  for (const adapter of ALL_ADAPTERS) {
    const installed = await adapter.detect();
    if (!installed) {
      console.log(na(`${adapter.name} (${adapter.scope}): not installed`));
      continue;
    }
    // A-09: 区分配置状态;易用性批4:not configured 补修复指引
    const { ok, detail } = await checkClientConfig(adapter, projectDir);
    console.log(ok
      ? status(true, `${adapter.name} (${adapter.scope}): ${detail}`)
      : status(false, `${adapter.name} (${adapter.scope}): ${detail} — 修复: npx godot-mcp-enhanced setup 或 configure ${adapter.name.toLowerCase().replace(/\s+/g, '-')}`));
  }

  // 4. 项目结构(易用性批4:非 Godot 目录里这两项用 ⊘ 中性标记而非 ✗)
  console.log('\nProject:');
  const hasProject = existsSync(join(projectDir, 'project.godot'));
  console.log(hasProject
    ? status(true, 'project.godot found')
    : na('project.godot not found — 非 Godot 项目目录(在项目根运行 doctor 检查项目结构)'));

  const hasClaudeMd = existsSync(join(projectDir, 'CLAUDE.md'));
  console.log(hasClaudeMd
    ? status(true, 'CLAUDE.md found')
    : na('CLAUDE.md not found — AI 客户端连接项目后运行 setup_project_rules 可生成'));

  // 5. Addons 同步(上游包 vs 目标项目)— 项目待办 :150
  // warn 不 fail:同步漂移是"可能的问题提示"非环境错误,用户改 addon 后理应手动 cp,不阻断 doctor
  console.log('\nAddons sync:');
  const targetAddon = join(projectDir, 'addons', 'godot_mcp_server');
  if (!existsSync(targetAddon)) {
    console.log(status(true, 'addons/godot_mcp_server not in project (skip sync check)'));
  } else if (!existsSync(UPSTREAM_ADDON)) {
    console.log(status(true, 'upstream addon not accessible (dev mode without package root, skip)'));
  } else {
    const result = compareAddons(UPSTREAM_ADDON, targetAddon);
    if (result.inSync) {
      console.log(status(true, `addons/godot_mcp_server in sync (${result.fileCount} files)`));
    } else {
      // warn 非 fail(审查 Nit #2):用 ! 标记 non-blocking,hasError 不置 true
      console.log(warn(`addons/godot_mcp_server OUT OF SYNC (${result.missing.length} missing, ${result.differing.length} modified, ${result.extra.length} extra) — non-blocking`));
      for (const f of result.missing) console.log(`      - ${f} (missing in project)`);
      for (const f of result.differing) console.log(`      ~ ${f} (content differs from upstream)`);
    }
  }

  // 5.5 Bridge 脚本指纹(批次3 2026-10-04)——项目根 mcp_bridge.gd 与包内 bundled 的字节级
  // 比对,与运行时 ping 的 scriptFingerprint 同源。版本号比对的盲区(手改/损坏但版本串未动)
  // 在此可见;warn 不 fail(同 Addons sync 语义)。
  console.log('\nBridge script:');
  const projectBridge = join(projectDir, 'mcp_bridge.gd');
  const bundledBridge = join(__pkgRoot, 'scripts', 'mcp_bridge.gd');
  const bridgeCheck = compareBridgeScript(projectBridge, bundledBridge);
  if (bridgeCheck.status === 'absent') {
    console.log(na('mcp_bridge.gd not in project root (未装 bridge autoload,skip)'));
  } else if (bridgeCheck.status === 'bundled-missing') {
    console.log(na('bundled mcp_bridge.gd not accessible (dev mode without package root, skip)'));
  } else if (bridgeCheck.status === 'in-sync') {
    console.log(status(true, `mcp_bridge.gd byte-identical to bundled (sha256=${String(bridgeCheck.projectSha256).slice(0, 12)}…)`));
  } else if (bridgeCheck.status === 'eol-only') {
    console.log(warn('mcp_bridge.gd differs from bundled only by line endings (CRLF) — 解析无影响,但运行时 ping 指纹比对会报 fingerprintWarning;game_bridge_install force: true 可恢复字节一致'));
  } else {
    console.log(warn(`mcp_bridge.gd MODIFIED vs bundled (project sha256=${String(bridgeCheck.projectSha256).slice(0, 12)}…, bundled ${String(bridgeCheck.bundledSha256).slice(0, 12)}…) — 手改/损坏/旧版;game_bridge_install force: true + 重启游戏恢复发行版`));
  }

  // 5.7 Rules distribution(2026-10-24 可靠性批)——CLI 进程新起(读磁盘最新模板,
  // 免疫 MCP 旧进程毒化),三态 + content-drift 毒化检测。warn 不 fail(对齐 Addons
  // sync 语义:分发漂移是修复提示,非环境错误)。
  console.log('\nRules distribution:');
  try {
    const dist = inspectRulesDistribution(projectDir);
    const f = formatRulesDist(dist, PKG_VERSION);
    console.log(f.mark === 'ok' ? status(true, f.line) : f.mark === 'warn' ? warn(f.line) : na(f.line));
  } catch (e) {
    console.log(na(`rules distribution check skipped (${e instanceof Error ? e.message : String(e)})`));
  }

  // 5.8 Memory guard(一期 Task 5 两行 → 二期 Task 5 面板行)——doctor / godot_get_context
  // 共享 buildMemoryPanel 单源(防两处漂移)。第一行开关+阈值+租约计数,第二行机器快照
  // (物理/commit/Godot 进程计数),随后二期面板行:pressure 状态/预算与已占用/活跃实例表。
  // 快照降级(非 Windows/PowerShell 失败)用 ! 标记并注明原因,恒不 fail——诊断信息缺失
  // 非环境错误(对齐 Rules distribution 语义);guard=0 面板照常显示(只读观测不吃总开关)。
  // 面板聚合抛错(理论不抛,防御未来改动)→ ⊘ 跳过本段,doctor 后续段照常(对齐 Rules
  // distribution 的 try-catch 先例——诊断命令自身不得中断)。
  // 四期 Task 7:段末补 sampling 行(采样开关/文件大小/最后事件年龄),自带防护。
  console.log('\nMemory guard:');
  try {
    const panel = buildMemoryPanel();
    // 三期 Task 2:驱逐豁免组可见性——enabled 且非空才附(固定序逗号连接)。disabled 不附:
    // guard=0 时看门狗整体旁路,env 豁免无从生效,附了会暗示豁免在生效(误导诊断)。
    const exemptSuffix = panel.guard && panel.watchdogExempt.length > 0
      ? ` — exempt ${panel.watchdogExempt.join(',')}`
      : '';
    console.log(status(true, `memory-guard: ${panel.guard ? 'enabled' : 'disabled'} (budget ${panel.budget.pct}%, leases ${panel.budget.leaseCount}, watermark ${panel.watermarkMB}MB)${exemptSuffix}`));
    const memSnap = panel.machine;
    const fmtGBv = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(1)} GB`;
    const fmtGBnum = (bytes: number): string => (bytes / 1024 ** 3).toFixed(1);
    const physUsedPct = memSnap.totalPhysBytes > 0
      ? Math.round((1 - memSnap.freePhysBytes / memSnap.totalPhysBytes) * 100)
      : 0;
    const commitStr = memSnap.commitAvailBytes !== null ? `commit avail ${fmtGBv(memSnap.commitAvailBytes)}` : 'commit n/a';
    const memLine = `machine memory: physical ${fmtGBnum(memSnap.freePhysBytes)}/${fmtGBnum(memSnap.totalPhysBytes)} GB free (${physUsedPct}% used), ${commitStr}, godot procs ${memSnap.godotProcCount}`
      + (memSnap.degraded ? ` (degraded: ${memSnap.degraded})` : '');
    console.log(memSnap.degraded ? warn(memLine) : status(true, memLine));
    // pressure 行:非 normal 附进入时长(相对时间,人工读盘友好)。
    // pressure 是运行状态非环境错误——对齐快照降级判例用 ! 前缀 warn,
    // 不影响 exit code(✗ 前缀语义留给真环境错误)。
    const pressureLine = panel.pressure.state === 'normal' || panel.pressure.enteredAt === null
      ? `memory pressure: ${panel.pressure.state}`
      : `memory pressure: ${panel.pressure.state} (entered ${fmtAgo(panel.pressure.enteredAt)})`;
    console.log(panel.pressure.state === 'normal' ? status(true, pressureLine) : warn(pressureLine));
    // budget 行:预算上限与已占用(Σ max(声明,实测),与准入判定同源口径)
    const fmtMBasGB = (mb: number): string => `${(mb / 1024).toFixed(1)} GB`;
    console.log(status(true, `memory budget: ${panel.budget.pct}% = ${fmtMBasGB(panel.budget.budgetMB)}, used ${fmtMBasGB(panel.budget.usedMB)} (${panel.budget.leaseCount} leases)`));
    // 实例表:每行 pid/kind/声明/实测 RSS/最后交互/项目/来源(registry-only 行无租约字段显示 '-')
    if (panel.instances.length === 0) {
      console.log(na('memory instances: none'));
    } else {
      console.log(status(true, `memory instances (${panel.instances.length}):`));
      for (const inst of panel.instances) {
        const slots = [
          `pid ${inst.pid ?? '-'}`,
          `kind ${inst.kind ?? '-'}`,
          `declared ${inst.declaredMB !== null ? `${inst.declaredMB}MB` : '-'}`,
          `rss ${inst.rssMB !== null ? `${inst.rssMB}MB` : '-'}`,
          `poked ${inst.lastPokeAt !== null ? fmtAgo(inst.lastPokeAt) : '-'}`,
          `project ${inst.project}`,
          `(${inst.source})`,
        ].join('  ');
        console.log(`      ${slots}`);
      }
    }
    // sampling 行放段末、自带 try-catch(formatSamplingLine 内):读/解析出错降级 ⊘ 一行,
    // 不触发外层 catch 的「panel skipped」误导文案(上方面板行已输出,不受影响)。
    console.log(formatSamplingLine(panel.guard));
  } catch (e) {
    console.log(na(`memory panel skipped (${e instanceof Error ? e.message : String(e)})`));
  }

  // 易用性批4:结尾一行下一步(两出口共享,弥补此前"满屏 ✗ 却不知道怎么办")
  console.log('\nNext steps: 配置客户端 `npx godot-mcp-enhanced setup` / 定向 `configure <客户端>`;验证链路:AI 客户端内调用 get_godot_version。');

  if (hasError) process.exit(1);
}
