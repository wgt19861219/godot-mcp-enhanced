// 修复批 Task 5(2026-12-19,待实测 D 的常驻化):修复模板、架构模板与三套脚手架生成的 .gd,在真引擎里逐项 --check-only。
// 2026-12-19 实测:共 22 项,其中 20 项逐项 --check-only,在 Godot 4.6.3 / 4.7.2 / 4.8 上退出码都是 0;
// 另 2 项按源码注释跳过。这里钉住(20 项编译加 1 条清点用例,共 21 条测试),
// 模板或引擎规则再变时当场发现。口径与实测一致——没有 extends 的产物按它本来的用法包一层再编译:
// 有顶层声明(func / signal / @onready 等)的只补 `extends Node`;纯语句片段缩进进 `func _ready()`。
// 没有 GODOT_PATH 时整组跳过(沿用仓库里真引擎测试的 describe.skipIf 模式)。

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { TEMPLATES, ARCHITECTURE_TEMPLATES, getScaffoldFiles } from '../../src/tools/code-templates.js';

const GODOT_PATH = process.env.GODOT_PATH || '';
const hasGodot = GODOT_PATH !== '' && existsSync(GODOT_PATH);

/** 模板注释里点名不能独立编译的(要粘进别的文件里才成立)。id 不在了要同步删掉这条,免得跳过名单烂掉。 */
const SKIP = new Set(['T003', 'A002']);
const SCAFFOLDS = ['2d-platformer', '3d-fps', 'visual-novel'];

interface Item {
  id: string;
  kind: string;
  code: string;
}

function defaultsOf(t: { params: { name: string; default: string }[] }): Record<string, string> {
  return Object.fromEntries(t.params.map((p) => [p.name, p.default]));
}

function standalone(code: string): string {
  if (/^extends\s/m.test(code)) return code;
  if (/^(static\s+func|func|class_name|class|signal|@onready|@export|enum)\s/m.test(code)) return `extends Node\n${code}`;
  return 'extends Node\n\nfunc _ready() -> void:\n' + code.split('\n').map((l) => (l.trim() ? `\t${l}` : '')).join('\n');
}

function collectItems(): Item[] {
  const items: Item[] = [];
  for (const t of TEMPLATES) items.push({ id: t.id, kind: '修复模板', code: t.generate(defaultsOf(t)) });
  for (const t of Object.values(ARCHITECTURE_TEMPLATES)) items.push({ id: t.id, kind: '架构模板', code: t.generate(defaultsOf(t)) });
  for (const name of SCAFFOLDS) {
    for (const f of getScaffoldFiles(name, 'SB')) {
      if (f.path.endsWith('.gd')) items.push({ id: `${name}/${f.path}`, kind: '脚手架', code: f.content });
    }
  }
  return items;
}

const ITEMS = collectItems();
const COMPILED = ITEMS.filter((it) => !SKIP.has(it.id));

describe.skipIf(!hasGodot)(`模板与脚手架在真引擎里逐项编译(GODOT_PATH=${hasGodot ? 'set' : 'unset'})`, () => {
  let proj = '';

  beforeAll(() => {
    proj = join(tmpdir(), `gd-templates-compile-${process.pid}-${Date.now()}`);
    mkdirSync(join(proj, 'c'), { recursive: true });
    writeFileSync(join(proj, 'project.godot'), [
      'config_version=5', '', '[application]', '', 'config/name="gd-templates-compile"', 'run/main_scene=""', '',
    ].join('\n'), 'utf-8');
    // 先导入一次建好 .godot 缓存,免得逐项都在建
    spawnSync(GODOT_PATH, ['--headless', '--path', proj, '--import'], {
      encoding: 'utf-8', timeout: 120_000, env: { ...process.env, GODOT_TEST_MODE: '1' },
    });
  }, 180_000);

  afterAll(() => {
    rmSync(proj, { recursive: true, force: true });
  });

  it('收集到的项目与跳过名单对得上', () => {
    expect(ITEMS.length).toBeGreaterThanOrEqual(22);
    expect(COMPILED.length).toBeGreaterThanOrEqual(20);
    for (const id of SKIP) {
      expect(ITEMS.some((it) => it.id === id), `跳过名单里的 ${id} 已经不存在,请同步删除`).toBe(true);
    }
  });

  it.each(COMPILED.map((it) => [it.kind, it.id, it.code] as [string, string, string]))(
    '$kind $id',
    (_kind, id, code) => {
      const file = join(proj, 'c', `${id.replace(/[^A-Za-z0-9]+/g, '_')}.gd`);
      writeFileSync(file, standalone(code), 'utf-8');
      const r = spawnSync(GODOT_PATH, ['--headless', '--path', proj, '--check-only', '--script', file], {
        encoding: 'utf-8', timeout: 90_000, env: { ...process.env, GODOT_TEST_MODE: '1' },
      });
      const first = (r.stderr || r.stdout || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 4).join(' | ');
      expect(r.status, `${id} 的编译报错:${first}`).toBe(0);
    },
    120_000,
  );
});
