/**
 * 甘特图 SVG 导出测试（需求变更 6 / D-72 + 需求变更 7 / D-73）。
 * 断言 SVG 字符串结构：xmlns 根节点、任务元素数 = 任务数、任务名文本存在、
 * 无外部 href/image 引用、日期范围正确、关键红色、依赖箭头、flagged ★、今日线。
 * D-73：today 经 options 注入（测试确定性）；轴范围必含今天（今日线必画）；
 * 标题日期为项目真实起止，data-range 保留轴范围。
 */
import { describe, expect, it } from 'vitest';
import type { Dependency, Project, Task } from '@planmini/core';
import { schedule } from '@planmini/core';
import { buildGanttSvg, formatGanttRange, ganttExportRange, nameColumnWidth } from './ganttSvg';

function task(overrides: Partial<Task> & { id: string }): Task {
  return {
    parentId: null,
    order: 0,
    name: `任务 ${overrides.id}`,
    type: 'task',
    duration: 1,
    constraint: { type: 'ASAP' },
    progress: 0,
    owner: '',
    notes: '',
    ...overrides,
  } as Task;
}

function dep(predecessorId: string, successorId: string): Dependency {
  return {
    id: `d_${predecessorId}_${successorId}`,
    predecessorId,
    successorId,
    type: 'FS',
    lag: 0,
  };
}

function project(
  tasks: Task[],
  dependencies: Dependency[] = [],
  startDate = '2026-01-05',
): Project {
  const now = '2026-11-28T00:00:00.000Z';
  return {
    schemaVersion: 1,
    id: 'p_gantt_test',
    name: '导出测试项目',
    startDate,
    calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 },
    tasks,
    dependencies,
    createdAt: now,
    updatedAt: now,
  };
}

function sampleProject(): Project {
  return project(
    [
      task({ id: 'a', order: 0, name: '需求分析', duration: 5, progress: 40 }),
      task({ id: 'b', order: 1, name: '开发', duration: 10 }),
      task({ id: 'm', order: 2, name: '上线里程碑', type: 'milestone', duration: 0 }),
      task({ id: 'c', order: 3, name: '培训材料', duration: 4, flagged: true }),
    ],
    [dep('a', 'b'), dep('b', 'm')],
  );
}

function parse(svg: string): Document {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(doc.querySelector('parsererror')).toBeNull();
  return doc;
}

/** 注入「今天」（项目周期 2026-01-05..01-26 内），保证既有断言与 D-72 口径一致且确定 */
const TODAY_MID = '2026-01-15';

describe('buildGanttSvg 结构断言（需求 6 / D-72）', () => {
  it('根节点 xmlns 合法且可被 DOMParser 解析，含尺寸与日期范围', () => {
    const sample = sampleProject();
    const svg = buildGanttSvg(sample, schedule(sample), { zoom: 'day', today: TODAY_MID });
    const doc = parse(svg);
    const root = doc.documentElement;
    expect(root.tagName).toBe('svg');
    expect(root.getAttribute('xmlns')).toBe('http://www.w3.org/2000/svg');
    expect(root.getAttribute('font-family')).toContain('PingFang SC');
    expect(Number(root.getAttribute('width'))).toBeGreaterThan(0);
    expect(Number(root.getAttribute('height'))).toBeGreaterThan(0);
    // 日期范围 = 最早开始前 1 天 → 最晚完成后 1 天（01-05 起 → 01-26 止）
    expect(root.getAttribute('data-range')).toBe('2026-01-04..2026-01-27');
  });

  it('每个任务渲染一个任务元素（data-gantt-task-id 数量 = 任务数）', () => {
    const sample = sampleProject();
    const svg = buildGanttSvg(sample, schedule(sample), { zoom: 'day', today: TODAY_MID });
    const doc = parse(svg);
    expect(doc.querySelectorAll('[data-gantt-task-id]').length).toBe(4);
  });

  it('includeTaskNames 默认渲染 WBS+任务名窄列；false 时窄列不渲染（条上名称保留）', () => {
    const sample = sampleProject();
    const withNames = buildGanttSvg(sample, schedule(sample), { zoom: 'day', today: TODAY_MID });
    expect(withNames).toContain('1 需求分析');
    expect(withNames).toContain('3 上线里程碑');
    const withoutNames = buildGanttSvg(sample, schedule(sample), {
      zoom: 'day',
      today: TODAY_MID,
      includeTaskNames: false,
    });
    expect(withoutNames).not.toContain('1 需求分析');
    // 条上名称仍保留（需求 3 语义，无 WBS 前缀）
    expect(withoutNames).toContain('>需求分析</text>');
  });

  it('无外部引用：不含 href / xlink / <image / <style；http 仅出现于 xmlns 声明', () => {
    const sample = sampleProject();
    const svg = buildGanttSvg(sample, schedule(sample), { zoom: 'day', today: TODAY_MID });
    expect(svg).not.toMatch(/href/i);
    expect(svg).not.toContain('<image');
    expect(svg).not.toContain('<style');
    // 唯一的 http 出现 = xmlns 命名空间（必须项），其余不得引用任何外部资源
    expect(svg.match(/https?:\/\//g)).toHaveLength(1);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it('关键红条、普通蓝条、进度填充、里程碑菱形、flagged ★ 均存在', () => {
    const sample = sampleProject();
    const svg = buildGanttSvg(sample, schedule(sample), { zoom: 'day', today: TODAY_MID });
    expect(svg).toContain('fill="#E5484D"'); // 关键条
    expect(svg).toContain('fill="#2F6BFF"'); // 普通条
    expect(svg).toContain('fill="rgba(0, 0, 0, 0.3)"'); // 进度填充
    expect(svg).toContain('rotate(45'); // 里程碑菱形
    expect(svg).toContain('>★</text>'); // flagged 手动标记
    expect(svg).toContain('fill="#F59E0B"');
  });

  it('依赖箭头数量 = 依赖数；marker 内联 defs；两端均关键为红色箭头', () => {
    const sample = sampleProject();
    const svg = buildGanttSvg(sample, schedule(sample), { zoom: 'day', today: TODAY_MID });
    const doc = parse(svg);
    expect(doc.querySelectorAll('[marker-end]').length).toBe(2);
    // a→b、b→m 两端均关键 → 红色 marker；普通（灰）marker 同文档定义可用
    expect(svg).toContain('marker-end="url(#gantt-arrow-critical)"');
    expect(svg).toContain('id="gantt-arrow"');
    expect(svg).toContain('<defs>');
  });

  it('非工作日阴影与两级表头（上=月、下=日）渲染；今日线随轴并入今天必画（D-73）', () => {
    const sample = sampleProject();
    const svg = buildGanttSvg(sample, schedule(sample), { zoom: 'day', today: TODAY_MID });
    expect(svg).toContain('fill="#F5F5F5"'); // 周末阴影
    expect(svg).toContain('2026年1月'); // 上层单元标签
    expect(svg).toContain('>5</text>'); // 下层日号
    // D-73：轴范围并入 today=2026-01-15 → 今日线必画（红虚线 + 今天标注）
    expect(svg).toContain('stroke-dasharray="4 3"');
    expect(svg).toContain('>今天</text>');
  });

  it('today 经 options 注入（确定性测试），在轴范围内渲染今日线', () => {
    const sample = sampleProject();
    // today=2026-11-28 晚于项目周期（2026-01-05..01-26）→ 轴右端扩展，今日线仍必画
    const svg = buildGanttSvg(sample, schedule(sample), { zoom: 'day', today: '2026-11-28' });
    expect(svg).toContain('stroke-dasharray="4 3"');
    expect(svg).toContain('>今天</text>');
    const doc = parse(svg);
    expect(doc.documentElement.getAttribute('data-range')).toBe('2026-01-04..2026-11-29');
  });

  it('摘要任务渲染黑色括号条；1 天窄条名称外移（深灰小字）', () => {
    const sample = project([
      task({ id: 's', order: 0, name: '阶段一' }),
      task({ id: 'c1', order: 1, name: '子任务', parentId: 's' }),
      task({ id: 'long', order: 2, name: '超长任务名称测试文本', duration: 1 }),
    ]);
    const svg = buildGanttSvg(sample, schedule(sample), { zoom: 'day', today: TODAY_MID });
    expect(svg).toContain('stroke="#111827"'); // 摘要黑色括号
    // 1 天任务条 32px < 36px → 名称外移到条右侧（非白色）
    expect(svg).toContain('fill="#475569"');
  });

  it('无任务或排期失败时抛错（UI 侧按钮禁用兜底）', () => {
    const empty = project([]);
    expect(() => buildGanttSvg(empty, schedule(empty), { zoom: 'day' })).toThrow('没有任务');
    const cycle = project(
      [task({ id: 'a', order: 0 }), task({ id: 'b', order: 1 })],
      [dep('a', 'b'), dep('b', 'a')],
    );
    const failed = schedule(cycle);
    expect(failed.ok).toBe(false);
    expect(() => buildGanttSvg(cycle, failed, { zoom: 'day' })).toThrow('未通过校验');
  });
});

describe('ganttExportRange / nameColumnWidth', () => {
  it('范围取最早开始前 1 天、最晚完成后 1 天（含里程碑与项目起止；today 注入在周期内）', () => {
    const sample = sampleProject();
    const result = schedule(sample);
    expect(result.ok).toBe(true);
    const range = ganttExportRange(sample, result, TODAY_MID);
    expect(range.rangeStart).toBe('2026-01-04');
    expect(range.rangeEnd).toBe('2026-01-27');
  });

  it('D-73：today 晚于项目 → rangeEnd 并入今天+1 天，导出 SVG 今日线必画', () => {
    const sample = sampleProject();
    const result = schedule(sample);
    expect(result.ok).toBe(true);
    // 用户案例：项目 2026-01-05..01-26，today=2026-11-28 在外 → 轴右端扩展
    const range = ganttExportRange(sample, result, '2026-11-28');
    expect(range.rangeStart).toBe('2026-01-04');
    expect(range.rangeEnd).toBe('2026-11-29');
    const svg = buildGanttSvg(sample, result, { zoom: 'day', today: '2026-11-28' });
    expect(svg).toContain('stroke-dasharray="4 3"'); // 红虚线今日线
    expect(svg).toContain('>今天</text>'); // 「今天」标注
    const doc = parse(svg);
    expect(doc.documentElement.getAttribute('data-range')).toBe('2026-01-04..2026-11-29');
  });

  it('D-73：today 早于项目（项目未来才开始）→ rangeStart 并入今天-1 天，今日线画在左侧空白区', () => {
    const future = project(
      [task({ id: 'a', order: 0, name: '未来任务', duration: 1 })],
      [],
      '2026-03-02',
    );
    const result = schedule(future);
    expect(result.ok).toBe(true);
    const range = ganttExportRange(future, result, '2026-01-28');
    expect(range.rangeStart).toBe('2026-01-27');
    expect(range.rangeEnd).toBe('2026-03-03'); // max(项目完成 03-02, today)+1 天，today 不影响右端
    const svg = buildGanttSvg(future, result, { zoom: 'day', today: '2026-01-28' });
    expect(svg).toContain('stroke-dasharray="4 3"');
    expect(svg).toContain('>今天</text>');
  });

  it('D-73：today 在项目周期内 → 范围与 D-72 口径一致（max/min 自然处理，不额外扩展）', () => {
    const sample = sampleProject();
    const range = ganttExportRange(sample, schedule(sample), '2026-01-15');
    expect(range.rangeStart).toBe('2026-01-04');
    expect(range.rangeEnd).toBe('2026-01-27');
  });

  it('D-73：标题日期为项目真实起止（projectStart→projectFinish），data-range 保留轴范围', () => {
    const sample = sampleProject();
    const result = schedule(sample);
    const svg = buildGanttSvg(sample, result, { zoom: 'day', today: '2026-11-28' });
    // 标题 = 项目真实起止 2026-01-05 → 2026-01-26（不随轴扩展到今天）
    expect(svg).toContain(formatGanttRange(result.projectStart, result.projectFinish));
    expect(svg).toContain('2026-01-05 → 2026-01-26');
    // data-range = 轴范围（含今天），与标题不同
    expect(svg).toContain('data-range="2026-01-04..2026-11-29"');
  });

  it('名称列宽自适应最长任务名，钳制 120–260px', () => {
    const sample = sampleProject();
    const widths = schedule(sample).tasks;
    expect(nameColumnWidth(widths)).toBeGreaterThanOrEqual(120);
    expect(nameColumnWidth(widths)).toBeLessThanOrEqual(260);
    const tiny = project([task({ id: 'a', order: 0, name: 'a', duration: 1 })]);
    expect(nameColumnWidth(schedule(tiny).tasks)).toBe(120);
    const huge = project([
      task({
        id: 'a',
        order: 0,
        name: '这是一个特别特别特别特别特别特别特别特别长的任务名称',
        duration: 1,
      }),
    ]);
    expect(nameColumnWidth(schedule(huge).tasks)).toBe(260);
  });
});
