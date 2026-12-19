import { join, dirname } from 'path';
import { existsSync, readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { execFile } from 'child_process';
import { randomUUID } from 'crypto';
import { promisify } from 'util';
import type { Tool } from "@modelcontextprotocol/server";
import type { ToolContext, ToolResult } from '../types.js';
import { textResult } from '../types.js';
import { opsErrorResult, validateTimeout } from './shared.js';
import { runDotnetBuild } from './shared/validation.js';
import { requireProjectPath } from '../core/args-validation.js';
import { resolveWithinRoot, normalizeUserProjectPath, relPathOf } from '../core/path-utils.js';
import { parseMcpScriptOutput, parseGodotConfig } from '../core/config-parser.js';
import { createSpawnMarker } from '../core/spawn-marker.js';
import { checkVersionMismatch } from '../core/godot-finder.js';
import { scanFiles } from '../core/file-scanner.js';
import { analyzeOutput, type AnalysisResult, type AnalyzeOptions } from '../error-analyzer.js';
import { lintGDScript } from './gdscript-lint.js';
import { spawnGodot } from './spawn-helper.js';
import type { RiskLevel } from '../core/tool-registry.js';
import { getLogger } from '../core/logger.js';
import { handleTestAction } from './test-framework.js';
import { handleGameDesignAction } from './game-design.js';
import { handleVerifyDelivery } from './delivery.js';
import { checkImportIntegrity, formatImportIntegrity } from './import-integrity.js';

// ─── Known base class methods/properties whitelist ───────────────────────────
// The Godot headless parser cannot resolve inherited methods from base classes
// (Node, Node2D, Control, CharacterBody, etc.), so legitimate calls are
// incorrectly flagged as "not found in base self". This whitelist filters them.

export const KNOWN_BASE_METHODS: Set<string> = new Set([
  // Node 核心
  'add_child', 'remove_child', 'get_child', 'get_children', 'get_child_count',
  'get_parent', 'get_tree', 'get_node', 'find_child', 'find_children',
  'has_node', 'is_inside_tree', 'is_node_ready', 'queue_free', 'free',
  'call_deferred', 'set_deferred', 'emit_signal', 'connect', 'disconnect',
  'is_connected', 'get_name', 'set_name',
  // 生命周期
  '_ready', '_process', '_physics_process', '_input', '_unhandled_input',
  '_unhandled_key_input', '_enter_tree', '_exit_tree',
  // Node2D / Control
  'position', 'rotation', 'scale', 'visible', 'modulate', 'z_index',
  'get_global_mouse_position', 'get_viewport', 'get_viewport_rect',
  'set_process', 'set_physics_process', 'set_process_input',
  // CanvasItem 绘制
  'draw_rect', 'draw_circle', 'draw_string', 'draw_line', 'queue_redraw',
  'get_canvas_item', 'get_global_transform',
  // CharacterBody
  'move_and_slide', 'move_and_collide', 'velocity', 'floor',
  'is_on_floor', 'is_on_wall', 'is_on_ceiling',
  // PhysicsBody / RigidBody
  'linear_velocity', 'angular_velocity', 'mass',
  'gravity_scale', 'apply_impulse', 'apply_force',
  // Navigation
  'get_rid', 'get_region',
  // Shader / Material
  'set_shader_parameter', 'canvas_item',
  // Timer
  'wait_time', 'autostart', 'one_shot',
  // Resource / Object
  'get_path', 'resource_path', 'get_resource', 'duplicate',
  // Input 事件
  'is_action_pressed', 'is_action_just_pressed', 'is_action_just_released',
  'get_vector', 'get_strength', 'mouse_mode', 'set_mouse_mode',
  // Area2D / Collision
  'get_overlapping_bodies', 'get_overlapping_areas',
  'monitoring', 'monitorable', 'collision_mask', 'collision_layer',
  'set_collision_mask_value',
  // AnimationPlayer
  'play', 'stop', 'pause', 'seek',
  'get_current_animation_position', 'current_animation', 'speed_scale', 'autoplay',
  // AudioStreamPlayer
  'playing', 'volume_db', 'pitch_scale', 'stream',
  // TileMap / TileMapLayer
  'set_cell', 'get_cell', 'get_used_cells', 'map_to_local', 'local_to_map',
  // Sprite2D / Texture
  'texture', 'hframes', 'vframes', 'frame', 'region_enabled', 'region_rect',
  // Label / RichTextLabel
  'horizontal_alignment', 'vertical_alignment', 'autowrap_mode',
  'bbcode_text', 'append_text', 'scroll_to_line',
  // Timer 扩展
  'start', 'time_left', 'paused',
  // Tween
  'tween_property', 'tween_callback', 'set_parallel', 'set_trans', 'set_ease',
  // Window
  'get_window', 'set_flag', 'borderless', 'transparent',
]);

export interface BatchValidateResult {
  file: string;
  errors: string[];
  filtered_count?: number;
  /** Task D2 (2026-11-12): headless 环境限制类警告(load() 返 null 等)。
   *  不计入 errors——errors>0 会触发 edit_script(D1)回滚,而 load null 常因
   *  依赖脚本/autoload 在 headless 不可用,不代表被验证文件本身有 parse error。 */
  headless_limitations?: string[];
}

interface ExtendedAnalysisResult extends AnalysisResult {
  version_warning?: string;
  precheck_errors?: BatchValidateResult[];
  scene_tree?: unknown;
  sample_window?: { timed_out: boolean; duration_seconds: number; coverage: string };
  /** 能力 D (2026-09-21)：run_and_verify 后的 .import 完整性自检（gutted/git_modified/...） */
  import_integrity?: { scanned: number; gutted: string[]; git_modified: string[] | null };
}

const execFileAsync = promisify(execFile);

const ACTIONS = [
  'run_and_verify',
  'analyze_error',
  'validate_project',
  'validate_scripts',
  'import_resources',
  'assert', 'stress', 'export_list_presets', 'export_get_preset', 'export_build',
  'validate_gdd', 'chain_verify',
  'verify_delivery',
] as const;

// ─── False-positive error filter ────────────────────────────────────────────
// Exported for testing; used internally by batchValidateScripts.

// H-12: Pre-compiled regex to extract method/property references from error lines.
// Matches: .method_name, "method_name", method_name( — captures the identifier.
const METHOD_REF_RE = /(?:\.|"|\b)([a-z_][a-z0-9_]{0,40})(?:\(|"|\.|\s|$)/gi;

export function isErrorFalsePositive(line: string, symbols?: ProjectSymbolContext): boolean {
  const trimmedLine = line.trim();

  // await expressions in "not found in base self" context are false positives
  if (trimmedLine.includes('await ') && trimmedLine.includes('not found in base self')) return true;

  // ScriptBus internal
  if (trimmedLine.includes('not found in base self') && trimmedLine.includes('ScriptBus')) return true;
  // Godot engine noise
  if (trimmedLine.includes('Condition') && trimmedLine.includes('is true')) return true;

  // 规则 1: 已知基类方法/属性 — "not found in base self" 但方法是合法继承的
  // H-12: Extract method names via regex, then O(1) Set.has() check instead of O(n) linear scan.
  if (trimmedLine.includes('not found in base self')) {
    let match: RegExpExecArray | null;
    METHOD_REF_RE.lastIndex = 0;
    while ((match = METHOD_REF_RE.exec(trimmedLine)) !== null) {
      if (KNOWN_BASE_METHODS.has(match[1]!)) return true;
    }
  }

  // 规则 2: 虚拟方法 "not found in base self" 误报 — headless parser 无法解析 Node 基类虚拟方法
  // (_ready/_process 等)。仅过滤 "not found in base self";不再过滤 "signature"
  // (签名不匹配是真实错误,如重写 _process 时参数个数写错,必须上报)
  if (/Parse Error.*\b(_ready|_process|_physics_process|_input|_unhandled_input|_enter_tree|_exit_tree)\b/.test(trimmedLine)) {
    if (/not found in base self/.test(trimmedLine)) return true;
  }

  // 规则 3 (Task D2, 2026-11-12): autoload/class_name 误报 — headless 验证器无法实例化
  // autoload 单例、无法解析跨文件 class_name,任何对它们的引用都报
  // Identifier "X" not declared/not found。X ∈ 项目符号集(project.godot [autoload] 键 +
  // .godot/global_script_class_cache.cfg class_name)→ false positive。与 run_and_verify
  // 侧 error-analyzer 的 headless_limitation 分类同语义(不限 "not found"——headless 下
  // 对 autoload/class_name 的任何引用都会失败),batchValidateScripts 链路复用同一符号集。
  if (symbols) {
    const identMatch = trimmedLine.match(/Identifier\s+"(\w+)"/);
    if (identMatch) {
      const name = identMatch[1]!;
      if (symbols.autoloadNames.includes(name) || symbols.classNames.includes(name)) return true;
    }
  }

  return false;
}

// ─── Project symbol context (autoload / global class_name) ─────────────────

export interface ProjectSymbolContext {
  autoloadNames: string[];
  classNames: string[];
}

/** Task D2 (2026-11-12): 读取项目符号集(autoload 单例名 + 全局 class_name)。
 *  从 run_and_verify 原内联逻辑抽取(抽函数不改行为),供 batchValidateScripts 的
 *  误报过滤与 run_and_verify 的 error-analyzer 接线共用。
 *  - autoload: project.godot [autoload] 段键名
 *  - classNames: .godot/global_script_class_cache.cfg 的 "class" 字段(S3)
 *  任一文件缺失/读取失败 → 对应数组为空(不炸验证链路)。 */
export async function readProjectSymbolContext(projectPath: string): Promise<ProjectSymbolContext> {
  const autoloadNames: string[] = [];
  const classNames: string[] = [];
  try {
    const cfgPath = join(projectPath, 'project.godot');
    if (existsSync(cfgPath)) {
      const cfgContent = readFileSync(cfgPath, 'utf-8');
      const config = parseGodotConfig(cfgContent);
      const autoloadSection = config['autoload'] as Record<string, unknown> | undefined;
      if (autoloadSection) {
        autoloadNames.push(...Object.keys(autoloadSection));
      }
    }
    // S3 (2026-06-23): 读 global_script_class_cache.cfg 提取 class_name 全局类。
    // headless 跨文件 class_name 解析失败同样报 "Identifier X not found",需与 autoload
    // 同归 headless_limitation,否则干净项目被误诊为真实错误(见 review-followup S3)。
    const classCachePath = join(projectPath, '.godot', 'global_script_class_cache.cfg');
    if (existsSync(classCachePath)) {
      const cacheContent = readFileSync(classCachePath, 'utf-8');
      classNames.push(...[...cacheContent.matchAll(/"class":\s*&?"(\w+)"/g)].map(m => m[1] as string));
    }
  } catch (err) { getLogger().debug('validation', `read autoload/class config: ${err instanceof Error ? err.message : err}`); }
  return { autoloadNames, classNames };
}

// ─── Script file collection ────────────────────────────────────────────────

function collectFilesByExt(projectPath: string, extensions: string[], excludeDirs: string[] = ['.godot', '.import']): string[] {
  return scanFiles(projectPath, extensions, { skipDirs: excludeDirs });
}

/** Collect files with custom exclude paths + .gdignore awareness. */
function collectFilesWithExcludes(projectPath: string, extensions: string[], excludePaths: string[]): string[] {
  const files = scanFiles(projectPath, extensions, { skipDirs: [...excludePaths, '.godot', '.import'] });
  // Filter out files in directories containing .gdignore
  return files.filter(f => {
    const dir = dirname(f);
    return !existsSync(join(dir, '.gdignore'));
  });
}

// ─── Batch script validation ────────────────────────────────────────────────
// Used by edit_script auto-validate (script.ts) and batch_validate tool.

// 归一化两侧分隔符后再剥前缀:正斜杠形态的 project_path 下原实现(pathSep 前缀精确
// 匹配)失配,绝对路径泄漏进 res:// 列表 → load 全量 null 误报(2026-08-15 批 K,
// 历史 0404f75 引入;反斜杠门禁路径不受影响故长期潜伏)。导出仅为双形态单测。
export function stripProjectPrefix(absPath: string, projectPath: string): string {
  const prefix = projectPath.replace(/\\/g, '/').replace(/\/+$/, '') + '/';
  return absPath.replace(/\\/g, '/').replace(prefix, '');
}

export async function batchValidateScripts(
  godotPath: string,
  projectPath: string,
  scriptFiles: string[],
  globalTimeoutMs: number = 15000
): Promise<BatchValidateResult[]> {
  if (scriptFiles.length === 0) return [];

  // Task D2 (2026-11-12): 读项目符号集(autoload/class_name),供 isErrorFalsePositive
  // 过滤 headless 误报——此前符号集识别只在 run_and_verify 接线,本链路(edit_script
  // 自动验证)引用 autoload/class_name 的合法脚本被误报触发回滚。
  let symbols: ProjectSymbolContext = { autoloadNames: [], classNames: [] };
  try {
    symbols = await readProjectSymbolContext(projectPath);
  } catch (err) { getLogger().debug('validation', `read symbol context: ${err instanceof Error ? err.message : err}`); }

  let effectiveGodotPath = godotPath;
  if (process.platform === 'win32' && !godotPath.endsWith('_console.exe')) {
    const consolePath = godotPath.replace(/\.exe$/, '_console.exe');
    if (existsSync(consolePath)) {
      effectiveGodotPath = consolePath;
    }
  }

  const relOf = (absPath: string) => stripProjectPrefix(absPath, projectPath);
  const scriptRels = scriptFiles.map(relOf);
  const resPaths = scriptRels.map(rel => 'res://' + rel.replace(/\\/g, '/'));

  const tmpDir = join(tmpdir(), 'godot-mcp-exec');
  mkdirSync(tmpDir, { recursive: true });
  const listId = randomUUID().replace(/-/g, '').substring(0, 8);
  const listPath = join(tmpDir, `validate-list-${listId}.json`).replace(/\\/g, '/');
  writeFileSync(listPath, JSON.stringify(resPaths), 'utf-8');

  const gdSafePath = listPath.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '').replace(/\r/g, '');

  const validatorCode = [
    'extends SceneTree',
    '',
    'func _initialize():',
    '\tvar tmp_path: String = "' + gdSafePath + '"',
    '\tvar f := FileAccess.open(tmp_path, FileAccess.READ)',
    '\tif f == null:',
    '\t\tprint("MCP_VALIDATE_ERROR: Cannot read script list")',
    '\t\tquit()',
    '\t\treturn',
    '\tvar json_text := f.get_as_text()',
    '\tf.close()',
    '\tvar scripts = JSON.parse_string(json_text)',
    '\tif scripts == null or not scripts is Array:',
    '\t\tprint("MCP_VALIDATE_ERROR: Invalid script list JSON")',
    '\t\tquit()',
    '\t\treturn',
    '\tfor i in range(scripts.size()):',
    '\t\tvar script_path: String = scripts[i]',
    '\t\tvar res = load(script_path)',
    '\t\tif res == null:',
    '\t\t\tprint("MCP_LOAD_NULL: " + script_path)',
    '\t\t\tcontinue',
    '\tprint("MCP_VALIDATE_DONE")',
    '\tquit()',
  ].join('\n');

  const validatorPath = join(tmpDir, `validate-${listId}.gd`);
  writeFileSync(validatorPath, validatorCode, 'utf-8');

  const results = new Map<string, string[]>();
  const loadNullWarnings = new Map<string, string>();

  const spawnResult = await spawnGodot(effectiveGodotPath, [
    '--headless', '--path', projectPath, '--script', validatorPath,
  ], { timeoutMs: globalTimeoutMs });

  // C-1(2026-11-26):Godot 的 SCRIPT ERROR / Parse Error 全部写在 stderr(A-04 起 stderr 单独返回),
  // 只读 stdout 一条都归因不到(6177ddfc 回归,validate_scripts 因此对真实语法错误恒报 0 errors)。
  // 两路都读(同 run_and_verify 与 gdscript-executor 的做法,写法各异:前者按行数组拼,后者按字符串拼);
  // 补换行兜住 stdout 末尾无换行时的行粘连(Parse Error 行与其 at: 行同在 stderr,拼接不影响归因)。
  const output = spawnResult.exitCode === -1 && !spawnResult.timedOut && spawnResult.stdout.startsWith('SPAWN_FAILED:')
    ? 'SPAWN_ERROR: ' + spawnResult.stdout.replace('SPAWN_FAILED: ', '')
    : spawnResult.stdout + '\n' + spawnResult.stderr;

  if (output.startsWith('SPAWN_ERROR:')) {
    try { rmSync(listPath, { force: true }); } catch (e) { getLogger().debug('validation', `cleanup list file: ${e instanceof Error ? e.message : e}`); }
    try { rmSync(validatorPath, { force: true }); } catch (e) { getLogger().debug('validation', `cleanup validator file: ${e instanceof Error ? e.message : e}`); }
    return [{ file: '<validator:spawn>', errors: [output] }];
  }

  let filteredCount = 0;

  try {
    const outputLines = output.split('\n');

    const infraErrors = outputLines.filter(l => l.includes('MCP_VALIDATE_ERROR:'));
    if (infraErrors.length > 0) {
      results.set('<validator>', infraErrors.map(l => l.trim()));
    }

    // Task D2 (2026-11-12): MCP_LOAD_NULL 从 errors 降级为警告(headless_limitations)。
    // load() 返 null 的任何原因(依赖脚本/autoload 在 headless 不可用、循环依赖等非典型
    // 加载失败)此前都被归到被验证文件名下计入 errors——edit_script(D1)的 errors>0 回滚
    // 条件随之误触发,正确编辑被回滚。降级后不进 errors(不回滚),归警告通道引导复核;
    // 文件已有真实 Parse Error 时不覆盖(errors 优先)。
    const loadNullLines = outputLines.filter(l => l.includes('MCP_LOAD_NULL:'));
    for (const ln of loadNullLines) {
      const m = ln.match(/MCP_LOAD_NULL:\s*(res:\/\/.+)/);
      if (!m) continue;
      const nullResPath = m[1]!.trim();
      for (const rel of scriptRels) {
        const normalizedRel = rel.replace(/\\/g, '/');
        if (nullResPath === 'res://' + normalizedRel) {
          const existing = results.get(rel);
          if (!existing || existing.length === 0) {
            loadNullWarnings.set(rel, 'load() returned null — 可能因依赖脚本/autoload 在 headless 不可用，编辑已保留，请用 check:gdscript 或带窗口模式复核: ' + nullResPath);
          }
          break;
        }
      }
    }

    const validatorCompleted = outputLines.some(l => l.includes('MCP_VALIDATE_DONE'));
    if (!validatorCompleted && infraErrors.length === 0) {
      results.set('<validator>', ['Validator process did not complete (likely timed out). Results may be incomplete.']);
    }

    let lastParseError = '';
    for (const line of outputLines) {
      const trimmed = line.trim();
      if (trimmed.includes('Parse Error:')) {
        if (isErrorFalsePositive(trimmed, symbols)) {
          filteredCount++;
          lastParseError = '';
        } else {
          lastParseError = trimmed;
        }
      } else if (trimmed.startsWith('at:') && trimmed.includes('res://') && lastParseError) {
        for (const rel of scriptRels) {
          const normalizedRel = rel.replace(/\\/g, '/');
          if (trimmed.includes('res://' + normalizedRel + ':')) {
            if (!results.has(rel)) results.set(rel, []);
            const errors = results.get(rel)!;
            if (!errors.includes(lastParseError)) {
              errors.push(lastParseError);
            }
            break;
          }
        }
        lastParseError = '';
      }
    }
  } finally {
    try { rmSync(listPath, { force: true }); } catch (e) { getLogger().debug('validation', `cleanup list file (finally): ${e instanceof Error ? e.message : e}`); }
    try { rmSync(validatorPath, { force: true }); } catch (e) { getLogger().debug('validation', `cleanup validator file (finally): ${e instanceof Error ? e.message : e}`); }
  }

  // Task D2: 组装 finalResults 时合并 headless_limitations 警告——results(errors)中没有
  // 条目但存在 load-null 警告的文件也要出现(诚实暴露),否则警告静默丢失。
  const finalResults: BatchValidateResult[] = [];
  for (const [file, errors] of results.entries()) {
    const entry: BatchValidateResult = { file, errors };
    // errors 优先:同一脚本已归因到 Parse Error 时不再挂 load-null 警告(其文案「编辑已保留」只适用于无错
    // 脚本)。原先在上方按「当时是否已有 errors」判断,但归因在其后进行,那个守卫从未生效。
    const warning = errors.length === 0 ? loadNullWarnings.get(file) : undefined;
    if (warning) entry.headless_limitations = [warning];
    finalResults.push(entry);
  }
  for (const [file, warning] of loadNullWarnings) {
    if (!finalResults.some(r => r.file === file)) {
      finalResults.push({ file, errors: [], headless_limitations: [warning] });
    }
  }
  if (filteredCount > 0) {
    if (finalResults.length > 0) {
      finalResults[0]!.filtered_count = filteredCount;
    } else {
      finalResults.push({ file: '<filtered>', errors: [], filtered_count: filteredCount });
    }
  }
  return finalResults;
}

// ─── Common API pitfall scanner ─────────────────────────────────────────────

interface PitfallRule {
  pattern: RegExp;
  message: string;
  condition?: (content: string) => boolean;
}

const API_PITFALL_RULES: PitfallRule[] = [
  // Vector3 required (Godot 4.x ParticleProcessMaterial)
  {
    pattern: /\.(direction|gravity|emission_box_extents)\s*=\s*Vector2\s*\(/,
    message: 'Property requires Vector3, not Vector2. In Godot 4.x, ParticleProcessMaterial.direction/gravity/emission_box_extents all take Vector3.',
  },
  // GradientTexture1D required for color_ramp
  {
    pattern: /\.color_ramp\s*=\s*Gradient\.new\s*\(\s*\)/,
    message: 'color_ramp requires GradientTexture1D, not a bare Gradient. Wrap it: var tex := GradientTexture1D.new(); tex.gradient = grad; mat.color_ramp = tex',
  },
  // RefCounted cannot add_child (only flag if file also uses scene tree APIs)
  {
    pattern: /extends\s+RefCounted/,
    message: 'RefCounted cannot call add_child(). If you need SubViewport or child nodes, use "extends Node" instead.',
    condition: (content) => /SubViewport|add_child|get_texture|get_image|queue_free/.test(content),
  },
  // seed() global pollution
  {
    pattern: /^\s*seed\s*\(\s*\d+\s*\)/m,
    message: 'seed() affects ALL subsequent random calls globally. Consider using RandomNumberGenerator with .seed = value instead to isolate randomness.',
  },
  // queue_free called twice within 3 lines (allows blank lines/comments between)
  {
    pattern: /\.queue_free\s*\(\s*\)\s*(?:\r?\n[^\n]*){0,2}\r?\n[^\n]*\.queue_free\s*\(\s*\)/,
    message: 'queue_free() appears to be called twice on the same object (likely a copy-paste error).',
  },
  // Emission shape constant does not exist
  {
    pattern: /EMISSION_SHAPE_RECTANGLE/,
    message: 'EMISSION_SHAPE_RECTANGLE does not exist in Godot 4.x. Use EMISSION_SHAPE_BOX for 3D box emission.',
  },
];

function scanForCommonPitfalls(content: string): string[] {
  // Strip comment lines to avoid false positives on documented code
  const codeOnly = content.split(/\r?\n/).filter(l => !l.trimStart().startsWith('#')).join('\n');
  const warnings: string[] = [];
  for (const rule of API_PITFALL_RULES) {
    if (rule.pattern.test(codeOnly)) {
      if (rule.condition && !rule.condition(codeOnly)) continue;
      warnings.push(rule.message);
    }
  }
  return warnings;
}

// ─── Shader file validation ────────────────────────────────────────────────

function validateShaderFile(filePath: string, relPath: string): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  let content: string;
  try {
    content = readFileSync(filePath, 'utf-8');
  } catch {
    return { errors: [`Cannot read shader file: ${relPath}`], warnings: [] };
  }

  const lines = content.split('\n');

  // Must have shader_type declaration
  const hasShaderType = lines.some(l => /^\s*shader_type\s+\w+\s*;/.test(l));
  if (!hasShaderType) {
    errors.push('Missing shader_type declaration (e.g. "shader_type canvas_item;" or "shader_type spatial;")');
  }

  // Check for common syntax issues
  const varyings: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    const lineNum = i + 1;

    // uniform without type (just "uniform name;")
    if (/^uniform\s+\w+\s*;\s*$/.test(line)) {
      errors.push(`Line ${lineNum}: uniform missing type (e.g. "uniform float name;")`);
    }

    // duplicate varying declarations
    const vm = line.match(/^varying\s+\w+\s+(\w+)/);
    if (vm) {
      if (varyings.includes(vm[1]!)) {
        errors.push(`Line ${lineNum}: Duplicate varying declaration: ${vm[1]!}`);
      }
      varyings.push(vm[1]!);
    }
  }

  return { errors, warnings };
}

// ─── .tscn/.tres structural validation ──────────────────────────────────────

export function validateSceneFile(
  content: string,
  relPath: string,
  _projectPath: string,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!content.trim()) {
    return { errors: ['Empty scene/resource file'], warnings: [] };
  }

  // 1. Check for valid header
  if (!/^\[gd_(scene|resource)\b/m.test(content)) {
    errors.push(`Missing [gd_scene] or [gd_resource] header in ${relPath}`);
  }

  // 2. Check for duplicate ext_resource ids
  const extIds = new Set<string>();
  const extRegex = /\[ext_resource[^[]*id="([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = extRegex.exec(content)) !== null) {
    const id = match[1]!;
    if (extIds.has(id)) {
      errors.push(`Duplicate ext_resource id: ${id} in ${relPath}`);
    } else {
      extIds.add(id);
    }
  }

  // 3. Check for duplicate sub_resource ids
  const subIds = new Set<string>();
  const subRegex = /\[sub_resource[^[]*id="([^"]+)"/g;
  while ((match = subRegex.exec(content)) !== null) {
    const id = match[1]!;
    if (subIds.has(id)) {
      errors.push(`Duplicate sub_resource id: ${id} in ${relPath}`);
    } else {
      subIds.add(id);
    }
  }

  return { errors, warnings };
}

// ─── Tool definitions ──────────────────────────────────────────────────────

export function getToolDefinitions(): Tool[] {
  return [
    {
      name: 'validation',
      description: '运行验证、分析错误、验证项目/脚本、导入资源、导出、交付门禁(verify_delivery)。headless 域需 GODOT_PATH(或项目级 .godot/mcp-godot.json)。详见 help 工具。',
      inputSchema: {
        type: 'object' as const,
        properties: {
          action: {
            type: 'string',
            enum: ['run_and_verify', 'analyze_error', 'validate_project', 'validate_scripts', 'import_resources',
              // ── merged actions (v0.18.0) ──
              'assert', 'stress', 'export_list_presets', 'export_get_preset', 'export_build',
              'validate_gdd', 'chain_verify', 'verify_delivery'],
            description: '操作类型。validate_project/scripts/import_resources=验证导入, run_and_verify=运行+错误分析, analyze_error=错误分析, assert/stress=断言/压测, export_*=导出三连, validate_gdd=验证 GDD, chain_verify=链式验证, verify_delivery=交付门禁',
          },
          project_path: { type: 'string', description: '项目目录（默认 GODOT_PROJECT_PATH 或当前目录）；analyze_error 可选，传了会附上出错行的源码片段' },
          scope: {
            type: 'string',
            enum: ['scene', 'script', 'full'],
            description: '验证范围(verify_delivery 必填): scene/script/full。其他 action 忽略',
          },
          scene_path: { type: 'string', description: '场景路径(scope=scene,相对项目,verify_delivery)' },
          script_path: { type: 'string', description: '脚本路径(scope=script,相对项目,verify_delivery)' },
          scene: { type: 'string', description: '可选场景文件路径（run_and_verify）' },
          timeout: { type: 'number', description: '超时秒数（默认 20）', default: 20 },
          capture_tree: { type: 'boolean', description: '同时捕获场景树快照（默认 false）', default: false },
          output: { type: 'string', description: 'Godot 运行时输出全文（analyze_error）' },
          check_resources: { type: 'boolean', description: '检查缺失资源文件（默认 true）', default: true },
          check_scripts: { type: 'boolean', description: '检查断裂脚本引用（默认 true）', default: true },
          check_scenes: { type: 'boolean', description: '验证场景文件结构（默认 true）', default: true },
          exclude_paths: {
            type: 'array',
            items: { type: 'string' },
            description: '排除的目录路径（相对项目根）。默认排除：.godot, .import',
            default: ['.godot', '.import'],
          },
          scripts: {
            type: 'array',
            items: { type: 'string' },
            description: '要验证的脚本路径数组（相对项目）。省略则扫描全部 .gd 文件',
          },
          directory: { type: 'string', description: '扫描目录（相对项目，如 "assets/ui"）' },
          extensions: {
            type: 'array',
            items: { type: 'string' },
            description: '导入文件扩展名（默认常见图片/音频/字体类型）',
            default: ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.mp3', '.ogg', '.wav', '.ttf', '.otf', '.glb', '.gltf'],
          },
          recursive: { type: 'boolean', description: '递归扫描子目录（默认 true）', default: true },
          godot_path: { type: 'string', description: 'Godot 路径覆盖（可选，优先于配置/env）' },
        },
        required: ['action'],
      },
    },
  ];
}

// ─── Tool handler ───────────────────────────────────────────────────────────

export async function handleTool(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult | null> {
  if (name !== 'validation') return null;
  const action = args.action as string;
  if (!(ACTIONS as readonly string[]).includes(action)) return opsErrorResult('UNKNOWN_ACTION', `Unknown action: ${action}`);

  switch (action) {
    case 'run_and_verify': {
      const projectPath = requireProjectPath(args);
      const timeout = validateTimeout(args.timeout, 5, 120, 20);
      const scene = args.scene as string | undefined;
      const captureTree = args.capture_tree === true;

      // A2: scene 越权防护（防 ../ 读项目外 .tscn）。resolveWithinRoot 仅校验,
      // safeScene 传 normalize 后的相对路径（godot CLI 与 query_scene_tree.gd 均期望相对路径）。
      // I1 fix(2026-07-23 final review): 不用 resolveWithinRoot 返回值（绝对路径）——
      // 会让 godot CLI 收到项目绝对路径而非项目内相对路径，功能性回归。对齐 A7 模式
      // （scene/index.ts:227 resolveWithinRoot 仅校验，传 normalize 后相对 sp）。
      let safeScene: string | undefined;
      if (scene) {
        const normalized = normalizeUserProjectPath(scene);
        resolveWithinRoot(projectPath, normalized);  // 仅校验, throw if 越界
        safeScene = normalized;  // 传 normalize 后相对路径（godot CLI / query_scene_tree.gd 期望相对）
      }

      const godot = await ctx.findGodot();
      const cmdArgs = ['--headless', '--path', projectPath];
      if (safeScene) cmdArgs.push(safeScene);

      const versionWarning = await checkVersionMismatch(projectPath, godot);

      const precheckErrors: BatchValidateResult[] = [];
      try {
        const allScripts = collectFilesByExt(projectPath, ['.gd']);
        const scriptsToCheck = allScripts.slice(0, 10);
        if (scriptsToCheck.length > 0) {
          const batchResults = await batchValidateScripts(godot, projectPath, scriptsToCheck, 15000);
          precheckErrors.push(...batchResults);
        }
      } catch (err) { getLogger().debug('validation', `precheck scripts: ${err instanceof Error ? err.message : err}`); }

      // V-01 fix → §4.7 裁决收窄(2026-09-13):不再调 ctx.setProjectDir——活跃指针写入方
      // 仅限 run_project 与显式切换点,validate_scripts 不得切桶(否则 getRunningProcess() 变
      // null、游戏输出写错桶)。orphan 兜底语义(stop_project 无参时需知项目)由 runtime 侧
      // 读活跃桶(ctx.projectDir)覆盖;本链路仅消费局部 projectPath,不写活跃指针。

      const result = await spawnGodot(godot, cmdArgs, { timeoutMs: timeout * 1000 });
      const allOutput = [...result.stdout.split('\n'), ...result.stderr.split('\n')];

      // Read autoload singleton names from project.godot for better error classification
      // Task D2 (2026-11-12): 抽取为 readProjectSymbolContext(batchValidateScripts 复用),
      // 行为不变——仅在符号集非空时设置 analyzeOpts 字段。
      const analyzeOpts: AnalyzeOptions = { projectPath };
      try {
        const symbols = await readProjectSymbolContext(projectPath);
        if (symbols.autoloadNames.length > 0) analyzeOpts.autoloadNames = symbols.autoloadNames;
        if (symbols.classNames.length > 0) analyzeOpts.classNames = symbols.classNames;
      } catch (err) { getLogger().debug('validation', `read autoload/class config: ${err instanceof Error ? err.message : err}`); }

      const analysis = analyzeOutput(allOutput, analyzeOpts);

      if (versionWarning) (analysis as ExtendedAnalysisResult).version_warning = versionWarning;
      if (precheckErrors.length > 0) (analysis as ExtendedAnalysisResult).precheck_errors = precheckErrors;

      if (result.timedOut) {
        (analysis as ExtendedAnalysisResult).summary += '\nNote: Process timed out (killed) after ' + timeout + 's — normal for interactive projects. hasErrors/analysis reflect ALL stdout/stderr captured during the full [0, ' + timeout + 's] run window, not just startup.';
      } else if (result.exitCode !== 0 && result.exitCode !== null) {
        (analysis as ExtendedAnalysisResult).summary += '\nNote: Process exited with code ' + result.exitCode + '. hasErrors/analysis reflect ALL stdout/stderr captured during the run.';
      }
      (analysis as ExtendedAnalysisResult).sample_window = {
        timed_out: result.timedOut,
        duration_seconds: timeout,
        coverage: 'full run window — all stdout/stderr analyzed',
      };

      if (captureTree && safeScene) {
        try {
          const scriptsDir = dirname(ctx.opsScript);
          const treeScript = join(scriptsDir, 'query_scene_tree.gd');
          if (existsSync(treeScript)) {
            // 2026-12-19 待实测 B:与 scene 工具同口径——标记每次调用随机生成,只认带令牌的结果行
            const treeMarker = createSpawnMarker();
            const treeSpawnResult = await spawnGodot(godot, [
                '--headless', '--path', projectPath,
                '--script', treeScript,
                JSON.stringify({ scene_path: safeScene, max_depth: 3 }),
              ], { timeoutMs: 30_000, spawnMarker: treeMarker.token });
            const treeResult = treeSpawnResult.stdout;
            if (treeResult) {
              (analysis as ExtendedAnalysisResult).scene_tree = parseMcpScriptOutput(treeResult, 0, treeMarker.resultMarker, treeMarker.errorMarker);
            }
          }
        } catch (err) { getLogger().debug('validation', `capture scene tree: ${err instanceof Error ? err.message : err}`); }
      }

      // 能力 D (2026-09-21)：顺手做 .import 完整性自检（纯文本扫描+git 增强；数百
      // .import 量级实测毫秒级,数千级 NTFS 项目为百 ms 量级同步阻塞——审查 N-3 已
      // 知限制,run_and_verify 本身是秒级 spawn Godot 重操作,占比可接受）。
      // run_and_verify 不跑 --import，但 headless 启动链（含此前 execute 的自动 warmup）
      // 可能已触发导入——在此给用户一个显式诊断点。检测失败不影响验证结果。
      try {
        const integrity = checkImportIntegrity(projectPath);
        (analysis as ExtendedAnalysisResult).import_integrity = {
          scanned: integrity.scanned,
          gutted: integrity.gutted,
          git_modified: integrity.gitModified,
        };
        const integrityText = formatImportIntegrity(integrity);
        if (integrityText) {
          (analysis as ExtendedAnalysisResult).summary += '\nWarning: .import integrity issues detected — see import_integrity field.';
        }
      } catch (err) { getLogger().debug('validation', `import integrity check: ${err instanceof Error ? err.message : err}`); }

      return textResult(JSON.stringify(analysis, null, 2));
    }

    case 'analyze_error': {
      // analyze_error: 默认没有项目上下文,不做 autoload 过滤。
      // 2026-12-19(五仓库借鉴点定向深挖 第 16 条小改):project_path 可选——传了就把出错行的源码片段
      // 附到 ParsedError.snippet(分析器本来就有这个能力,此前只是没把参数传进去);空白串按没传处理。
      const outputText = args.output as string;
      if (!outputText || !outputText.trim()) {
        return opsErrorResult('INVALID_PARAMS', '"output" parameter is required and must not be empty.');
      }
      const projectPath = typeof args.project_path === 'string' && args.project_path.trim() ? args.project_path : undefined;
      const lines = outputText.split('\n');
      const analysis = analyzeOutput(lines, projectPath ? { projectPath } : undefined);
      return textResult(JSON.stringify(analysis, null, 2));
    }

    case 'validate_project': {
      const p = requireProjectPath(args);
      const checkResources = args.check_resources !== false;
      const checkScripts = args.check_scripts !== false;
      const checkScenes = args.check_scenes !== false;
      const excludePaths: string[] = (Array.isArray(args.exclude_paths) && args.exclude_paths.every((s: unknown) => typeof s === 'string') ? args.exclude_paths as string[] : null) || ['.godot', '.import'];

      const issues: Array<{ severity: string; category: string; message: string; file?: string }> = [];

      // A-11: Replaced inline collectFiles/shouldSkipDir with shared collectFilesWithExcludes
      const collectProjectFiles = (exts: string[]) => collectFilesWithExcludes(p, exts, excludePaths);

      if (!existsSync(join(p, 'project.godot'))) {
        issues.push({ severity: 'critical', category: 'project', message: 'project.godot not found' });
        return textResult(JSON.stringify({ valid: false, issue_count: issues.length, issues }, null, 2));
      }

      if (checkScenes) {
        const sceneFiles = collectProjectFiles(['.tscn']);
        for (const sceneFile of sceneFiles) {
          const rel = relPathOf(sceneFile, p);
          try {
            const content = readFileSync(sceneFile, 'utf-8');
            const extResRegex = /\[ext_resource[^[]*path="([^"]+)"/g;
            let match;
            while ((match = extResRegex.exec(content)) !== null) {
              const resPath = match[1]!;
              if (!resPath.startsWith('res://')) continue;
              const absPath = resolveWithinRoot(p, resPath.replace('res://', ''));
              if (!existsSync(absPath)) {
                issues.push({
                  severity: 'error',
                  category: 'missing_resource',
                  message: `Referenced resource not found: ${resPath}`,
                  file: rel,
                });
              }
            }

            // Shader 引用检查：shader = "res://xxx.gdshader" (A-09: skip comment lines)
            const shaderRegex = /^[^;]*shader\s*=\s*"([^"]+\.gdshader)"/gm;
            while ((match = shaderRegex.exec(content)) !== null) {
              const shaderPath = match[1]!;
              if (!shaderPath.startsWith('res://')) continue;
              const absPath = resolveWithinRoot(p, shaderPath.replace('res://', ''));
              if (!existsSync(absPath)) {
                issues.push({
                  severity: 'error',
                  category: 'missing_resource',
                  message: `Referenced shader not found: ${shaderPath}`,
                  file: rel,
                });
              }
            }

            // Texture 引用检查：texture = ExtResource("xxx") 确保引用 ID 在上方定义 (A-09: skip comment lines)
            const texRefRegex = /^[^;]*texture\s*=\s*ExtResource\("([^"]+)"\)/gm;
            while ((match = texRefRegex.exec(content)) !== null) {
              const refId = match[1];
              const defRegex = new RegExp(`\\[ext_resource[^\\]]*id="${refId}"`, 's');
              if (!defRegex.test(content)) {
                issues.push({
                  severity: 'error',
                  category: 'missing_resource',
                  message: `Texture references undefined ext_resource id: "${refId}"`,
                  file: rel,
                });
              }
            }
          } catch (e) {
            issues.push({
              severity: 'warning',
              category: 'scene_read',
              message: `Cannot read scene file: ${(e as Error).message}`,
              file: rel,
            });
          }
        }
      }

      if (checkScripts) {
        const scriptFiles = collectProjectFiles(['.gd']);
        for (const scriptFile of scriptFiles) {
          const rel = relPathOf(scriptFile, p);
          try {
            const content = readFileSync(scriptFile, 'utf-8');
            const preloadRegex = /preload\(["']([^"']+)["']\)/g;
            let match;
            while ((match = preloadRegex.exec(content)) !== null) {
              const resPath = match[1]!;
              if (!resPath.startsWith('res://')) continue;
              const absPath = resolveWithinRoot(p, resPath.replace('res://', ''));
              if (!existsSync(absPath)) {
                issues.push({
                  severity: 'error',
                  category: 'missing_preload',
                  message: `preload() resource not found: ${resPath}`,
                  file: rel,
                });
              }
            }
            const loadRegex = /(?:^|\s)load\(["']([^"']+)["']\)/g;
            while ((match = loadRegex.exec(content)) !== null) {
              const resPath = match[1]!;
              if (!resPath.startsWith('res://')) continue;
              const absPath = resolveWithinRoot(p, resPath.replace('res://', ''));
              if (!existsSync(absPath)) {
                issues.push({
                  severity: 'warning',
                  category: 'missing_load',
                  message: `load() resource not found: ${resPath}`,
                  file: rel,
                });
              }
            }
          } catch {
            issues.push({ severity: 'warning', category: 'script_read', message: 'Cannot read script file', file: rel });
          }
        }
      }

      if (checkResources) {
        const importFiles = collectProjectFiles(['.import']);
        for (const importFile of importFiles) {
          const sourceFile = importFile.replace('.import', '');
          if (!existsSync(sourceFile)) {
            const rel = relPathOf(importFile, p);
            issues.push({
              severity: 'info',
              category: 'orphaned_import',
              message: `Orphaned .import file (source asset deleted)`,
              file: rel,
            });
          }
        }
      }

      const summary = {
        valid: issues.filter(i => i.severity === 'critical' || i.severity === 'error').length === 0,
        issue_count: issues.length,
        critical: issues.filter(i => i.severity === 'critical').length,
        errors: issues.filter(i => i.severity === 'error').length,
        warnings: issues.filter(i => i.severity === 'warning').length,
        info: issues.filter(i => i.severity === 'info').length,
        issues: issues.slice(0, 100),
      };

      return textResult(JSON.stringify(summary, null, 2));
    }

    case 'validate_scripts': {
      const p = requireProjectPath(args);
      const perScriptTimeout = validateTimeout(args.timeout, 5, 60, 10);
      const godot = await ctx.findGodot();

      let scriptsToValidate: string[];
      if (args.scripts && Array.isArray(args.scripts) && args.scripts.length > 0 && args.scripts.every((s: unknown) => typeof s === 'string')) {
        scriptsToValidate = (args.scripts as string[]).map(s => resolveWithinRoot(p, s));
      } else {
        scriptsToValidate = collectFilesByExt(p, ['.gd']);
      }
      const totalFound = scriptsToValidate.length;
      if (scriptsToValidate.length > 50) {
        scriptsToValidate = scriptsToValidate.slice(0, 50);
      }

      const relOf = (f: string) => relPathOf(f, p);

      // Batch Godot parser validation
      const BATCH_SIZE = 20;
      const allBatchResults: BatchValidateResult[] = [];
      // C-2(2026-11-26):<validator…> 条目 = 这一批的校验器没拉起 / 没跑完,批内脚本等于没校验。
      // 下方组装输出只遍历脚本清单,此前这两类条目被静默丢弃,报成「found 0 errors」。
      const validatorFailures: Array<{ file: string; errors: string[]; not_validated: string[] }> = [];
      for (let i = 0; i < scriptsToValidate.length; i += BATCH_SIZE) {
        const batch = scriptsToValidate.slice(i, i + BATCH_SIZE);
        const batchResults = await batchValidateScripts(godot, p, batch, Math.min(perScriptTimeout * Math.max(batch.length, 5), 60) * 1000);
        for (const r of batchResults) {
          if (r.file.startsWith('<validator')) {
            validatorFailures.push({ file: r.file, errors: r.errors, not_validated: batch.map(relOf) });
          }
        }
        allBatchResults.push(...batchResults);
      }

      // 键归一(审查 B-1,2026-11-26):batchValidateScripts 的结果键恒正斜杠(stripProjectPrefix),
      // 而 win32 上 relOf(relPathOf)恒反斜杠——两侧不归一时,Windows 上子目录脚本的错误在输出层查不到。
      const normKey = (s: string) => s.replace(/\\/g, '/');
      const notValidatedKeys = new Set(validatorFailures.flatMap(f => f.not_validated.map(normKey)));
      const errorMap = new Map(allBatchResults.map(r => [normKey(r.file), r.errors]));
      // Task D2 (2026-11-12): headless_limitations(load-null 警告)并入 warnings 呈现——
      // 降级出 errors 后若不透传,validate_scripts 用户将完全看不到 load null 信号(静默丢失)。
      const limitMap = new Map(
        allBatchResults.filter(r => r.headless_limitations && r.headless_limitations.length > 0)
          .map(r => [normKey(r.file), r.headless_limitations!])
      );
      const results: Array<{ file: string; has_errors: boolean; errors: string[]; warnings?: string[]; validated?: boolean }> = [];
      let totalErrors = 0;
      let totalWarnings = 0;
      let totalFiltered = 0;
      for (const r of allBatchResults) {
        if (r.filtered_count) totalFiltered += r.filtered_count;
      }
      for (const sf of scriptsToValidate) {
        const rel = relOf(sf);
        const errs = errorMap.get(normKey(rel)) || [];
        totalErrors += errs.length;

        // API pitfall scan
        const loadNullWarnings = limitMap.get(normKey(rel)) ?? [];
        let warnings: string[] = [...loadNullWarnings];
        totalWarnings += loadNullWarnings.length;
        let hasLintErrors = false;
        try {
          const content = readFileSync(sf, 'utf-8');
          const pitfallWarnings = scanForCommonPitfalls(content);
          warnings = [...warnings, ...pitfallWarnings];
          totalWarnings += pitfallWarnings.length;

          // Lint framework: call-order rules, deprecated API patterns, etc.
          const lintOutput = lintGDScript(content);
          hasLintErrors = lintOutput.errors.length > 0;
          if (lintOutput.errors.length > 0 || lintOutput.warnings.length > 0) {
            // IMPORTANT-3: 直接使用结构化 lint 数据，跳过序列化→解析
            const allLintItems = [...lintOutput.errors, ...lintOutput.warnings];
            for (const item of allLintItems) {
              let msg = item.rule + " (line " + item.line + "): " + item.message;
              if (item.suggestion) msg += " → " + item.suggestion.split("\n")[0];
              warnings.push(msg);
            }
            totalWarnings += lintOutput.warnings.length;
          }
        } catch (err) { getLogger().debug('validation', `scan for pitfalls: ${err instanceof Error ? err.message : err}`); }

        const unvalidated = notValidatedKeys.has(normKey(rel));
        results.push({ file: rel, has_errors: errs.length > 0 || hasLintErrors, errors: errs, warnings: warnings.length > 0 ? warnings : undefined, ...(unvalidated ? { validated: false } : {}) });
      }

      // Shader validation
      const shaderFiles = collectFilesByExt(p, ['.gdshader']);
      const shaderResults: Array<{ file: string; has_errors: boolean; errors: string[]; warnings?: string[] }> = [];
      for (const sf of shaderFiles) {
        const rel = relOf(sf);
        const { errors: sErrors, warnings: sWarnings } = validateShaderFile(sf, rel);
        totalErrors += sErrors.length;
        totalWarnings += sWarnings.length;
        if (sErrors.length > 0 || sWarnings.length > 0) {
          shaderResults.push({ file: rel, has_errors: sErrors.length > 0, errors: sErrors, warnings: sWarnings.length > 0 ? sWarnings : undefined });
        }
      }

      // C-2(2026-11-26):校验器失败的批次 = 批内脚本没被校验。summary 置顶标注 INCOMPLETE,validated 只数
      // 真正校验过的脚本;校验器错误单独成句并计入 total_errors(不得再报 0 errors)。
      const validatorErrorCount = validatorFailures.reduce((n, f) => n + f.errors.length, 0);
      const notValidatedCount = notValidatedKeys.size;
      const incompletePrefix = validatorFailures.length > 0
        ? `VALIDATION INCOMPLETE: the validator failed for ${validatorFailures.length} batch(es), so ${notValidatedCount} script(s) were NOT validated (see validator_failures). `
        : '';
      let summaryMsg = incompletePrefix + `Validated ${scriptsToValidate.length - notValidatedCount} scripts, found ${totalErrors} errors in ${results.filter(r => r.has_errors).length} files.`;
      if (validatorFailures.length > 0) {
        summaryMsg += ` Plus ${validatorErrorCount} validator failure(s).`;
        totalErrors += validatorErrorCount;
      }
      if (totalWarnings > 0) {
        summaryMsg += ` ${totalWarnings} API warning(s) detected.`;
      }
      if (shaderResults.length > 0) {
        summaryMsg += ` Validated ${shaderFiles.length} shader(s), ${shaderResults.filter(r => r.has_errors).length} with errors.`;
      }
      if (totalFound > 50) {
        summaryMsg += ` (${totalFound - 50} scripts skipped — specify scripts parameter to validate more)`;
      }

      const scriptsSummary: Record<string, unknown> = {
        validated: scriptsToValidate.length - notValidatedCount,
        total_scanned: totalFound,
        total_errors: totalErrors,
        scripts_with_errors: results.filter(r => r.has_errors).length,
        scripts: results,
        summary: summaryMsg,
      };

      if (totalFiltered > 0) {
        scriptsSummary.filtered_count = totalFiltered;
      }

      if (validatorFailures.length > 0) {
        scriptsSummary.validator_failures = validatorFailures;
        scriptsSummary.incomplete = true;
      }

      if (shaderResults.length > 0) {
        scriptsSummary.shaders = shaderResults;
        scriptsSummary.shaders_validated = shaderFiles.length;
      }

      // C# 文件检测：尝试 dotnet build
      const csFiles = collectFilesByExt(p, ['.cs']);
      if (csFiles.length > 0) {
        const csResults: Array<{ file: string; status: string; engine: string; error?: string; warning?: string }> = [];
        const csprojFiles = collectFilesByExt(p, ['.csproj']);
        if (csprojFiles.length === 0) {
          csResults.push({ file: `${csFiles.length} .cs files`, status: 'skipped', engine: 'dotnet', warning: 'No .csproj found, C# validation skipped' });
        } else {
          // 2026-08-07 审查 NIT-1：对齐 script/edit.ts csharpValidateAndRevert 的 action-gate opt-in 校验。
          // dotnet build 执行任意 MSBuild <Target> = 任意代码执行面（与 execute_gdscript 同级），
          // 默认拒（无 GODOT_MCP_PRIVILEGED_GROUPS=code-execution 时 skip）。
          const privilegedGroups = process.env.GODOT_MCP_PRIVILEGED_GROUPS;
          const codeExecAllowed = privilegedGroups === 'all'
            || (privilegedGroups ?? '').split(',').map(s => s.trim()).includes('code-execution');
          if (!codeExecAllowed) {
            csResults.push({
              file: `${csFiles.length} .cs files`,
              status: 'skipped',
              engine: 'dotnet',
              warning: "C# dotnet build skipped: GODOT_MCP_PRIVILEGED_GROUPS lacks 'code-execution' (MSBuild targets can execute arbitrary code — set opt-in to enable)",
            });
          } else {
            // 2026-08-06 审查 P2：改用公共 runDotnetBuild helper（消除与 script.ts 的漂移）
            const buildResult = await runDotnetBuild(p, execFileAsync as unknown as (cmd: string, args: string[], opts: Record<string, unknown>) => Promise<unknown>);
            if (buildResult.ok && 'skipped' in buildResult) {
              csResults.push({ file: `${csFiles.length} .cs files`, status: 'skipped', engine: 'dotnet', warning: buildResult.skipReason });
            } else if (buildResult.ok) {
              csResults.push({ file: `${csFiles.length} .cs files`, status: 'valid', engine: 'dotnet' });
            } else {
              csResults.push({ file: `${csFiles.length} .cs files`, status: 'error', engine: 'dotnet', error: buildResult.output.substring(0, 2000) });
            }
          }
        }
        scriptsSummary.csharp = csResults;
        scriptsSummary.csharp_files_scanned = csFiles.length;
      }

      // Scene/resource file structural validation (.tscn/.tres)
      const sceneFiles = [...collectFilesByExt(p, ['.tscn']), ...collectFilesByExt(p, ['.tres'])];
      const sceneResults: Array<{ file: string; has_errors: boolean; errors: string[]; warnings?: string[] }> = [];
      let sceneTotalErrors = 0;
      for (const sf of sceneFiles) {
        const rel = relOf(sf);
        try {
          const content = readFileSync(sf, 'utf-8');
          const { errors: sErrors, warnings: sWarnings } = validateSceneFile(content, rel, p);
          sceneTotalErrors += sErrors.length;
          if (sErrors.length > 0 || sWarnings.length > 0) {
            sceneResults.push({ file: rel, has_errors: sErrors.length > 0, errors: sErrors, warnings: sWarnings.length > 0 ? sWarnings : undefined });
          }
        } catch {
          sceneResults.push({ file: rel, has_errors: true, errors: [`Cannot read file: ${rel}`] });
          sceneTotalErrors++;
        }
      }
      if (sceneResults.length > 0) {
        scriptsSummary.scenes = sceneResults;
        scriptsSummary.scenes_validated = sceneFiles.length;
        scriptsSummary.scene_errors = sceneTotalErrors;
        summaryMsg += ` Validated ${sceneFiles.length} scene/resource file(s), ${sceneResults.filter(r => r.has_errors).length} with errors.`;
        scriptsSummary.summary = summaryMsg;
      }

      const vWarn = await checkVersionMismatch(p, godot);
      if (vWarn) scriptsSummary.version_warning = vWarn;

      return textResult(JSON.stringify(scriptsSummary, null, 2));
    }

    case 'import_resources': {
      const p = requireProjectPath(args);
      const directoryRaw = args.directory as string;
      const normalizedDir = normalizeUserProjectPath(directoryRaw);

      if (!normalizedDir) {
        return opsErrorResult('INVALID_PARAMS', 'directory must be a non-empty path inside project.');
      }

      const defaultExts = ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.mp3', '.ogg', '.wav', '.ttf', '.otf', '.glb', '.gltf'];
      const extensions = (args.extensions as string[]) || defaultExts;
      const recursive = args.recursive !== false;

      const targetDir = resolveWithinRoot(p, normalizedDir);
      if (!existsSync(targetDir)) {
        // P2-17(2026-08-21 七维度审核): 不回显 resolveWithinRoot 产出的绝对路径,
        // 回显用户原始输入即可定位
        return opsErrorResult('NOT_FOUND', `Directory not found: ${normalizedDir}`);
      }

      const importedFiles: string[] = [];
      const skippedFiles: string[] = [];

      function scanDir(dir: string, depth: number): void {
        if (depth > 15) return;
        try {
          for (const entry of readdirSync(dir, { withFileTypes: true })) {
            if (entry.name.startsWith('.') || entry.name === '.import') continue;
            const fullPath = join(dir, entry.name);
            if (entry.isDirectory()) {
              if (recursive) scanDir(fullPath, depth + 1);
            } else {
              const ext = '.' + entry.name.split('.').pop()!.toLowerCase();
              if (!extensions.includes(ext)) continue;
              const importPath = fullPath + '.import';
              if (existsSync(importPath)) {
                skippedFiles.push(relPathOf(fullPath, p));
                continue;
              }
              const uid = 'uid://' + Buffer.from(fullPath.replace(p, '').replace(/\\/g, '/')).toString('base64url').substring(0, 24);
              const importerMap: Record<string, string> = {
                '.png': 'texture', '.jpg': 'texture', '.jpeg': 'texture', '.webp': 'texture', '.svg': 'texture',
                '.mp3': 'ogg_vorbis', '.ogg': 'ogg_vorbis', '.wav': 'wav',
                '.ttf': 'dynamic_font', '.otf': 'dynamic_font',
                '.glb': 'scene', '.gltf': 'scene',
              };
              const typeMap: Record<string, string> = {
                '.png': 'CompressedTexture2D', '.jpg': 'CompressedTexture2D', '.jpeg': 'CompressedTexture2D',
                '.webp': 'CompressedTexture2D', '.svg': 'CompressedTexture2D',
                '.mp3': 'AudioStreamOggVorbis', '.ogg': 'AudioStreamOggVorbis', '.wav': 'AudioStreamWAV',
                '.ttf': 'FontFile', '.otf': 'FontFile',
                '.glb': 'PackedScene', '.gltf': 'PackedScene',
              };
              const importer = importerMap[ext] || 'any';
              const resourceType = typeMap[ext] || 'Resource';
              const extSuffix = ext === '.wav' ? '.wav' : ext === '.ogg' || ext === '.mp3' ? '.ogg' : '.ctex';
              const importContent = [
                `[remap]`,
                ``,
                `importer="${importer}"`,
                `type="${resourceType}"`,
                `uid="${uid}"`,
                `path="res://.godot/imported/${entry.name}-${uid.substring(5, 13)}${extSuffix}"`,
                `metadata={`,
                `"vram_texture": false`,
                `}`,
                ``,
                `[deps]`,
                ``,
                `source_file="res://${relPathOf(fullPath, p).replace(/\\/g, '/')}"`,
                ``,
                `[params]`,
                ``,
                `compress/mode=0`,
                `compress/high_quality=false`,
                `compress/lossy_quality=0.7`,
                ``,
              ].join('\n');
              writeFileSync(importPath, importContent, 'utf-8');
              importedFiles.push(relPathOf(fullPath, p));
            }
          }
        } catch (err) { getLogger().debug('validation', `import resources scan: ${err instanceof Error ? err.message : err}`); }
      }

      scanDir(targetDir, 0);

      // 能力 D (2026-09-21)：同目录既有 .import 完整性自检——本工具不跑引擎导入，
      // 但它逐个接触 .import，顺手暴露历史砍残文件（含 git 项目 M 状态增强）。
      let integrityNote = '';
      try {
        integrityNote = formatImportIntegrity(checkImportIntegrity(p, [normalizedDir]));
      } catch (err) { getLogger().debug('validation', `import integrity check: ${err instanceof Error ? err.message : err}`); }

      return textResult(
        `Import scan complete.\n\n` +
        `Directory: ${normalizedDir}\n` +
        `New imports: ${importedFiles.length}\n` +
        `Already imported (skipped): ${skippedFiles.length}\n` +
        `Extensions: ${extensions.join(', ')}\n\n` +
        (importedFiles.length > 0 ? `Newly imported:\n${importedFiles.slice(0, 50).map(f => '  ' + f).join('\n')}${importedFiles.length > 50 ? `\n  ... and ${importedFiles.length - 50} more` : ''}\n\n` : '') +
        (integrityNote ? `${integrityNote}\n\n` : '') +
        `⚠️ EXPERIMENTAL: Generated .import files use approximate uid values that may differ from Godot's internal algorithm. ` +
        `Open the project in Godot editor to let it reconcile imports — Godot will regenerate correct uid values automatically.`
      );
    }

    // ── Absorbed actions ──
    case 'assert':
    case 'stress':
    case 'export_list_presets':
    case 'export_get_preset':
    case 'export_build':
      return handleTestAction(action, args, ctx);

    case 'validate_gdd':
    case 'chain_verify':
      return handleGameDesignAction(action, args, ctx);

    case 'verify_delivery':
      return handleVerifyDelivery(args, ctx);

    default:
      return opsErrorResult('UNKNOWN_ACTION', `Unknown action: ${action}`);
  }
}

export const TOOL_META: Record<string, { readonly: boolean; long_running: boolean; actionRisks?: Record<string, RiskLevel> }> = {
  validation: {
    readonly: false,
    long_running: true,
    actionRisks: {
      run_and_verify: 'read',
      analyze_error: 'read',
      validate_project: 'read',
      validate_scripts: 'read',
      // R1-tools(2026-10-14 审查): 实际批量 writeFileSync 生成 .import 文件(可上百个),
      // 定级 'read' 绕过确认令牌门(guard: risk!=='read' 才确认)——零确认直接落盘。
      // 对照同写盘语义的 create_files('write')。改标后首调用会要求确认,符合预期。
      import_resources: 'write',
      export_list_presets: 'read',
      export_get_preset: 'read',
      validate_gdd: 'read',
      chain_verify: 'read',
      verify_delivery: 'read',
      export_build: 'process',
      assert: 'process',
      stress: 'process',
    } satisfies Record<typeof ACTIONS[number], RiskLevel>,
  },
  // 旧工具名 test/game_design/verify_delivery 的 TOOL_META 条目已删(2026-08-21 七维度
  // 审核 P3):v0.18 合并后残留使 getAllToolNames() 返回 49 而非 45,污染 isKnownTool/动态
  // 注册判定;旧名映射职责在 tool-registry 的 LEGACY_TOOL_MAP。工具本体的 action 风险在
  // 上方 actionRisks 表(assert/stress/verify_delivery 等)不受影响。
};
