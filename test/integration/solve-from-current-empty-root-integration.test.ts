// 2026-12-20(第四轮审查 L-4):solve_from_current 在空根 + viewport 下把带锚点的一级子按视口求解——
// 真引擎一侧的 0 容差闭环。空根页面(根节点没有布局行)自己量是塌 0 的;真实使用形态是被宿主场景
// 以全锚摆进视口,所以量的是「宿主 + 页面实例」:求解写盘前后各量一遍,页面里的节点矩形逐值相同。
// 放开前带锚点的一级子会被写出塌掉 / 为负的锚点(顶栏右边 = 0),写盘后这里必红。
// 没有 GODOT_PATH 时整组跳过(沿用仓库里真引擎测试的 describe.skipIf 模式)。

import { describe, it, expect, afterAll } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { handleTool } from '../../src/tools/ui/index.js';
import { genUiMeasureScript } from '../../src/tools/ui/ui-measure.js';
import { executeGdscriptTrusted } from '../../src/gdscript-executor.js';
import type { MeasuredNode } from '../../src/tools/ui/layout-diff.js';
import type { ToolContext } from '../../src/types.js';

const GODOT_PATH = process.env.GODOT_PATH || '';
const hasGodot = GODOT_PATH !== '' && existsSync(GODOT_PATH);

// 根节点没有任何布局行(anchors / offsets 全缺省 0):空根
const PAGE = `[gd_scene format=3]

[node name="Page" type="Control"]

[node name="TopBar" type="Panel" parent="."]
anchors_preset = 10
anchor_right = 1.0
offset_bottom = 40.0

[node name="Title" type="Label" parent="TopBar"]
offset_left = 12.0
offset_top = 8.0
offset_right = 200.0
offset_bottom = 32.0

[node name="CornerBtn" type="Button" parent="."]
anchors_preset = 2
anchor_left = 1.0
anchor_top = 1.0
anchor_right = 1.0
anchor_bottom = 1.0
offset_left = -96.0
offset_top = -40.0

[node name="Center" type="Panel" parent="."]
anchors_preset = 8
anchor_left = 0.5
anchor_top = 0.5
anchor_right = 0.5
anchor_bottom = 0.5
offset_left = -150.0
offset_top = -100.0
offset_right = 150.0
offset_bottom = 100.0
`;

// 宿主:全铺视口的根,把页面实例以全锚摆进去(页面自己的根在它的文件里仍是空根)
const HOST = `[gd_scene format=3]

[ext_resource type="PackedScene" path="res://page.tscn" id="1"]

[node name="Host" type="Control"]
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2

[node name="Page" parent="." instance=ExtResource("1")]
layout_mode = 1
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
`;

const PATHS = ['Page/TopBar', 'Page/TopBar/Title', 'Page/CornerBtn', 'Page/Center'];

describe.skipIf(!hasGodot)(`solve_from_current 空根 + viewport 的真引擎闭环(GODOT_PATH=${hasGodot ? 'set' : 'unset'})`, () => {
  const made: string[] = [];
  afterAll(() => {
    for (const p of made) rmSync(p, { recursive: true, force: true });
  });

  /** 用工具自己的测量脚本量宿主场景,返回 path → 节点。headless 下根窗口尺寸不可信,
   *  走测量脚本的视口覆写通道(场景实例挂进 800×480 的 SubViewport)。 */
  async function measure(project: string): Promise<Map<string, MeasuredNode>> {
    const res = await executeGdscriptTrusted({
      godotPath: GODOT_PATH, projectPath: project, timeout: 60, loadAutoloads: false,
      code: genUiMeasureScript(join(project, 'host.tscn'), undefined, 16, undefined, { viewport: { w: 800, h: 480 } }),
    });
    expect(res.compile_success, res.compile_error).toBe(true);
    expect(res.run_success, res.run_error).toBe(true);
    const raw = res.outputs.find((o) => o.key === 'measure');
    expect(raw, 'measure 输出存在').toBeDefined();
    const nodes = (JSON.parse(String(raw!.value)) as { nodes: MeasuredNode[] }).nodes;
    return new Map(nodes.map((n) => [n.path, n]));
  }

  it('空根页面被宿主摆进 800×480:求解写盘前后,四个节点与顶栏的子节点矩形逐值相同', async () => {
    const proj = join(tmpdir(), `solve-empty-root-${process.pid}-${Date.now()}`);
    made.push(proj);
    mkdirSync(proj, { recursive: true });
    writeFileSync(join(proj, 'project.godot'), [
      'config_version=5', '',
      '[display]', 'window/size/viewport_width=800', 'window/size/viewport_height=480', '',
    ].join('\n'), 'utf-8');
    writeFileSync(join(proj, 'page.tscn'), PAGE, 'utf-8');
    writeFileSync(join(proj, 'host.tscn'), HOST, 'utf-8');

    const before = await measure(proj);
    for (const p of PATHS) expect(before.has(p), `基线里应有 ${p}(实有:${[...before.keys()].join(', ')})`).toBe(true);
    // 基线自证:宿主确实把页面摆成了视口尺寸(顶栏全宽 40 高),否则下面的对照没有意义
    const bar = before.get('Page/TopBar')!.rect;
    expect([bar.x, bar.y, bar.w, bar.h]).toEqual([0, 0, 800, 40]);

    const r = await handleTool('ui', {
      action: 'solve_from_current', project_path: proj, scene_path: 'res://page.tscn',
      dry_run: false, viewport: { w: 800, h: 480 },
    }, {} as ToolContext);
    expect(r?.isError).toBeFalsy();
    const body = JSON.parse((r!.content?.[0] as { text?: string }).text ?? '{}') as {
      success: boolean; data: { written: number; skippedUnresolvedParent: string[] };
    };
    expect(body.success).toBe(true);
    expect(body.data.skippedUnresolvedParent).toEqual([]);
    expect(body.data.written).toBe(PATHS.length);

    const after = await measure(proj);
    for (const p of PATHS) {
      expect(after.get(p)?.rect, `${p} 的矩形在求解写盘后变了`).toEqual(before.get(p)!.rect);
    }
  }, 180_000);
});
