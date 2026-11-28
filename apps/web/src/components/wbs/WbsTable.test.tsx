import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeVisibleRows } from '../../lib/wbsRows';
import { formatPredecessorText } from '../../lib/predecessorText';
import type { ScheduledTask } from '@planmini/core';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests, useUiStore } from '../../store/uiStore';
import { seedAndLoad } from '../../test-helpers/projects';
import { WbsTable } from './WbsTable';

// 视口模拟（clientWidth/Height）与 ResizeObserver 桩在 test-setup.ts 全局提供

beforeEach(() => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  await projectRepository.database.projects.clear();
});

async function setup(spec: Parameters<typeof seedAndLoad>[0]): Promise<string> {
  const id = await seedAndLoad(spec);
  render(<WbsTable />);
  return id;
}

function row(wbs: string): HTMLElement {
  return screen.getByTestId(`wbs-row-${wbs}`);
}

describe('WbsTable 列与只读渲染（M3-1）', () => {
  it('滚动容器可键盘聚焦（tabIndex=0，axe scrollable-region-focusable，M7-4 回归）', async () => {
    await setup({ tasks: [{ id: 'a', name: '需求分析', duration: 3 }] });
    const scroll = screen.getByTestId('wbs-scroll');
    expect(scroll.getAttribute('tabindex')).toBe('0');
    expect(scroll.getAttribute('aria-label')).toBe('WBS 任务列表');
  });

  it('渲染 11 列表头，列名与顺序符合主文档 2.3.1', async () => {
    await setup({ tasks: [{ id: 'a', name: '需求分析', duration: 3 }] });
    const header = screen.getByTestId('wbs-header');
    const labels = within(header)
      .getAllByTestId('wbs-header-cell')
      .map((cell) => cell.textContent);
    expect(labels).toEqual([
      'WBS',
      '任务名称',
      '任务类型',
      '工期(工作日)',
      '开始',
      '完成',
      '前置任务',
      '负责人',
      '进度',
      '关键',
      '备注',
    ]);
  });

  it('根级任务行渲染 WBS 编码、名称、类型、工期、开始、完成', async () => {
    await setup({ tasks: [{ id: 'a', name: '需求分析', duration: 3 }] });
    const r = row('1');
    expect(r.textContent).toContain('需求分析');
    expect(within(r).getByTestId('wbs-cell-wbs-1').textContent).toBe('1');
    expect(within(r).getByTestId('wbs-cell-type-1').textContent).toBe('任务');
    expect(within(r).getByTestId('wbs-cell-duration-1').textContent).toBe('3');
    // 开始/完成来自 schedule：2026-01-05（周一）起 3 个工作日
    expect(within(r).getByTestId('wbs-cell-start-1').textContent).toBe('2026-01-05');
    expect(within(r).getByTestId('wbs-cell-finish-1').textContent).toBe('2026-01-07');
  });

  it('工期修改经 schedule 重算后开始/完成列自动更新', async () => {
    await setup({ tasks: [{ id: 'a', name: '需求分析', duration: 3 }] });
    expect(within(row('1')).getByTestId('wbs-cell-finish-1').textContent).toBe('2026-01-07');
    act(() => {
      useProjectStore.getState().updateProject((draft) => {
        const task = draft.tasks.find((t) => t.id === 'a');
        if (task) task.duration = 5;
      }, '改工期');
    });
    expect(within(row('1')).getByTestId('wbs-cell-finish-1').textContent).toBe('2026-01-09');
  });

  it('里程碑行类型显示「里程碑」、工期 0；依赖文本显示为 WBS+类型+滞后', async () => {
    await setup({
      tasks: [
        { id: 'a', name: '开发', duration: 2 },
        { id: 'm', name: '上线', type: 'milestone', duration: 0, order: 1 },
      ],
      deps: [{ predecessorId: 'a', successorId: 'm', type: 'FS', lag: 0 }],
    });
    expect(within(row('2')).getByTestId('wbs-cell-type-2').textContent).toBe('里程碑');
    expect(within(row('2')).getByTestId('wbs-cell-duration-2').textContent).toBe('0');
    // D-83：前置格含 hover ⚙ 抽屉入口按钮，文本断言只看展示 span
    const predCell = within(row('2')).getByTestId('wbs-cell-predecessors-2');
    expect(predCell.querySelector('span')?.textContent).toBe('1FS+0');
  });

  it('摘要行加粗浅灰底，子任务显示 WBS 子编码', async () => {
    await setup({
      tasks: [
        { id: 's', name: '开发阶段', parentId: null, order: 0 },
        { id: 'c1', name: '编码', parentId: 's', order: 0, duration: 2 },
      ],
    });
    const summary = row('1');
    expect(summary.className).toContain('font-semibold');
    expect(within(summary).getByTestId('wbs-cell-wbs-1').textContent).toBe('1');
    expect(within(row('1.1')).getByTestId('wbs-cell-name-1.1').textContent).toBe('编码');
    // 摘要行工期来自汇总
    expect(within(summary).getByTestId('wbs-cell-duration-1').textContent).toBe('2');
  });

  it('点击三角折叠隐藏子任务，再点展开；折叠状态持久化到 Task.collapsed', async () => {
    const id = await setup({
      tasks: [
        { id: 's', name: '开发阶段', parentId: null, order: 0 },
        { id: 'c1', name: '编码', parentId: 's', order: 0, duration: 2 },
      ],
    });
    expect(screen.getByTestId('wbs-row-1.1')).toBeTruthy();
    fireEvent.click(screen.getByTestId('wbs-toggle-1'));
    expect(screen.queryByTestId('wbs-row-1.1')).toBeNull();
    expect(within(row('1')).getByTestId('wbs-toggle-1').textContent).toBe('▶');
    await useProjectStore.getState().saveNow();
    const persisted = await projectRepository.get(id);
    expect(persisted?.tasks.find((t) => t.id === 's')?.collapsed).toBe(true);
    fireEvent.click(screen.getByTestId('wbs-toggle-1'));
    expect(screen.getByTestId('wbs-row-1.1')).toBeTruthy();
  });

  it('关键任务行显示红色圆点，非关键任务不显示', async () => {
    await setup({
      tasks: [
        { id: 'a', name: '主链', duration: 5 },
        { id: 'b', name: '并行短任务', duration: 1, order: 1 },
        { id: 'c', name: '汇合', duration: 1, order: 2 },
      ],
      deps: [
        { predecessorId: 'a', successorId: 'c' },
        { predecessorId: 'b', successorId: 'c' },
      ],
    });
    // 主链与汇合在关键路径上；并行短任务有 4 个工作日浮时
    expect(screen.getByTestId('wbs-critical-1')).toBeTruthy();
    expect(screen.getByTestId('wbs-critical-3')).toBeTruthy();
    expect(screen.queryByTestId('wbs-critical-2')).toBeNull();
  });

  it('关键路径开关关闭时红点隐藏，「是/否」仍为调度真实判定', async () => {
    await setup({
      tasks: [
        { id: 'a', name: '主链', duration: 5 },
        { id: 'b', name: '并行短任务', duration: 1, order: 1 },
        { id: 'c', name: '汇合', duration: 1, order: 2 },
      ],
      deps: [
        { predecessorId: 'a', successorId: 'c' },
        { predecessorId: 'b', successorId: 'c' },
      ],
    });
    act(() => useUiStore.getState().toggleShowCritical());
    // 开关关闭：红点（视觉强调）隐藏，文本值不变——与 Excel 导出的真实 isCritical 一致
    expect(screen.queryByTestId('wbs-critical-1')).toBeNull();
    expect(screen.queryByTestId('wbs-critical-3')).toBeNull();
    expect(within(row('1')).getByTestId('wbs-critical-value-1').textContent).toBe('是');
    expect(within(row('2')).getByTestId('wbs-critical-value-2').textContent).toBe('否');
    expect(within(row('3')).getByTestId('wbs-critical-value-3').textContent).toBe('是');
    // 格子 title 说明红点与文本语义
    expect(within(row('1')).getByTestId('wbs-cell-critical-1').getAttribute('title')).toContain(
      '红点随「关键路径」开关显隐；是/否始终为调度结果',
    );
    // 开关恢复开启：红点恢复显示
    act(() => useUiStore.getState().toggleShowCritical());
    expect(screen.getByTestId('wbs-critical-1')).toBeTruthy();
    expect(screen.getByTestId('wbs-critical-3')).toBeTruthy();
  });

  it('flagged 任务显示橙色★，未标记显示「否」（需求变更 2 / D-68）', async () => {
    await setup({
      tasks: [
        { id: 'a', name: '主链', duration: 5, flagged: true },
        { id: 'b', name: '并行短任务', duration: 1, order: 1, flagged: true },
        { id: 'c', name: '汇合', duration: 1, order: 2 },
      ],
      deps: [
        { predecessorId: 'a', successorId: 'c' },
        { predecessorId: 'b', successorId: 'c' },
      ],
    });
    // 主链（关键）+★；并行短任务（非关键，有浮时）+★；汇合未标记
    expect(within(row('1')).getByTestId('wbs-critical-value-1').textContent).toBe('是');
    expect(within(row('2')).getByTestId('wbs-critical-value-2').textContent).toBe('否');
    expect(within(row('1')).getByTestId('wbs-flag-1').textContent).toBe('★');
    expect(within(row('2')).getByTestId('wbs-flag-2').textContent).toBe('★');
    expect(within(row('3')).queryByTestId('wbs-flag-3')).toBeNull();
  });

  it('计算关键 + flagged 同时显示「是 + ★」', async () => {
    await setup({
      tasks: [
        { id: 'a', name: '主链', duration: 5, flagged: true },
        { id: 'b', name: '并行短任务', duration: 1, order: 1 },
      ],
      deps: [{ predecessorId: 'a', successorId: 'b' }],
    });
    expect(screen.getByTestId('wbs-critical-1')).toBeTruthy();
    expect(within(row('1')).getByTestId('wbs-critical-value-1').textContent).toBe('是');
    expect(within(row('1')).getByTestId('wbs-flag-1')).toBeTruthy();
  });

  it('单击关键列格子切换 flagged（否格子点开、★点掉），可撤销', async () => {
    await setup({
      tasks: [{ id: 'a', name: '任务', duration: 1 }],
    });
    // 单击处理挂在整个格子（★ 为装饰层 pointer-events-none），点星标 = 点格子
    const cell = within(row('1')).getByTestId('wbs-cell-critical-1');
    fireEvent.click(cell);
    expect(useProjectStore.getState().project?.tasks[0]?.flagged).toBe(true);
    // 可撤销：撤销本次标记（同标签 300ms 合并窗口内连续两次点击合并为一步）
    act(() => useProjectStore.getState().undo());
    expect(useProjectStore.getState().project?.tasks[0]?.flagged).toBeUndefined();
    act(() => useProjectStore.getState().redo());
    expect(useProjectStore.getState().project?.tasks[0]?.flagged).toBe(true);
    // 点★（冒泡到格子）切换为关闭
    fireEvent.click(within(row('1')).getByTestId('wbs-flag-1'));
    expect(useProjectStore.getState().project?.tasks[0]?.flagged).toBe(false);
  });

  it('关键列表头说明「★ = 手动重点关注」', async () => {
    await setup({ tasks: [{ id: 'a', name: '任务', duration: 1 }] });
    const headers = screen.getAllByTestId('wbs-header-cell');
    const criticalHeader = headers[headers.length - 2]; // 备注前一位 = 关键列
    expect(criticalHeader?.getAttribute('title')).toBe('★ = 手动重点关注');
  });

  it('负责人/进度/备注列渲染持久化字段', async () => {
    await setup({
      tasks: [
        {
          id: 'a',
          name: '需求分析',
          duration: 3,
          owner: '张三',
          progress: 40,
          notes: '本周评审',
        },
      ],
    });
    const r = row('1');
    expect(within(r).getByTestId('wbs-cell-owner-1').textContent).toBe('张三');
    expect(within(r).getByTestId('wbs-cell-progress-1').textContent).toBe('40%');
    expect(within(r).getByTestId('wbs-cell-notes-1').textContent).toBe('本周评审');
  });

  it('点击行选中，选中行高亮；点击其他行切换选中', async () => {
    await setup({
      tasks: [
        { id: 'a', name: '任务一', duration: 1 },
        { id: 'b', name: '任务二', duration: 1, order: 1 },
      ],
    });
    fireEvent.click(row('1'));
    expect(useProjectStore.getState().selectedTaskId).toBe('a');
    expect(row('1').className).toContain('bg-blue-50');
    fireEvent.click(row('2'));
    expect(useProjectStore.getState().selectedTaskId).toBe('b');
    expect(row('1').className).not.toContain('bg-blue-50');
  });
});

describe('多选与批量选择（需求变更 12 / D-79）', () => {
  async function setupThree(): Promise<void> {
    await setup({
      tasks: [
        { id: 'a', name: '任务一', duration: 1 },
        { id: 'b', name: '任务二', duration: 1, order: 1 },
        { id: 'c', name: '任务三', duration: 1, order: 2 },
      ],
    });
  }

  it('Shift+点击：主选锚点到点击行的所有可见行按顺序加入多选集，主选不变', async () => {
    await setupThree();
    fireEvent.click(row('1')); // 锚点 = a
    fireEvent.click(row('3'), { shiftKey: true });
    const ids = useUiStore.getState().selectedTaskIds;
    expect(ids).toEqual(['a', 'b', 'c']); // 选择顺序 = 可见行顺序
    expect(useProjectStore.getState().selectedTaskId).toBe('a'); // 主选（锚点）不变
    // 三行高亮，主选行带 data-primary-selected
    expect(row('1').getAttribute('data-selected')).toBe('true');
    expect(row('2').getAttribute('data-selected')).toBe('true');
    expect(row('3').getAttribute('data-selected')).toBe('true');
    expect(row('1').getAttribute('data-primary-selected')).toBe('true');
    expect(row('2').getAttribute('data-primary-selected')).toBeNull();
    // 主选加强描边、多选行仅浅蓝底
    expect(row('1').className).toContain('outline-blue-500');
    expect(row('2').className).not.toContain('outline-blue-500');
    expect(row('2').className).toContain('bg-blue-50');
  });

  it('Shift+点击向上区间：点击行在锚点之前同样成立', async () => {
    await setupThree();
    fireEvent.click(row('3'));
    fireEvent.click(row('1'), { shiftKey: true });
    expect(useUiStore.getState().selectedTaskIds).toEqual(['a', 'b', 'c']);
  });

  it('Ctrl/Cmd+点击 toggle 加入/移出多选集，主选不变', async () => {
    await setupThree();
    fireEvent.click(row('2'));
    fireEvent.click(row('1'), { metaKey: true });
    fireEvent.click(row('3'), { ctrlKey: true });
    expect(useUiStore.getState().selectedTaskIds).toEqual(['a', 'c']);
    expect(useProjectStore.getState().selectedTaskId).toBe('b'); // 主选不变
    fireEvent.click(row('1'), { metaKey: true }); // 再点移出
    expect(useUiStore.getState().selectedTaskIds).toEqual(['c']);
  });

  it('单击（无修饰键）回到单选：清多选集并设主选（既有行为兼容）', async () => {
    await setupThree();
    fireEvent.click(row('1'));
    fireEvent.click(row('3'), { shiftKey: true });
    expect(useUiStore.getState().selectedTaskIds).toHaveLength(3);
    fireEvent.click(row('2'));
    expect(useUiStore.getState().selectedTaskIds).toEqual([]);
    expect(useProjectStore.getState().selectedTaskId).toBe('b');
    expect(row('1').getAttribute('data-selected')).toBeNull();
    expect(row('2').getAttribute('data-selected')).toBe('true');
  });

  it('无主选时 Shift+点击退化为单选', async () => {
    await setupThree();
    fireEvent.click(row('2'), { shiftKey: true });
    expect(useUiStore.getState().selectedTaskIds).toEqual([]);
    expect(useProjectStore.getState().selectedTaskId).toBe('b');
  });

  it('折叠摘要的后代不进选择集（只按可见行计）', async () => {
    await setup({
      tasks: [
        { id: 'p', name: '摘要' },
        { id: 'c1', name: '子一', parentId: 'p' },
        { id: 'z', name: '尾任务', order: 1 },
      ],
    });
    fireEvent.click(screen.getByTestId('wbs-toggle-1')); // 折叠摘要 p，隐藏 1.1
    fireEvent.click(row('1'));
    fireEvent.click(row('2'), { shiftKey: true }); // 可见行 1 → 2（原第 3 行）
    const ids = useUiStore.getState().selectedTaskIds;
    expect(ids).toEqual(['p', 'z']);
    expect(ids).not.toContain('c1');
    expect(screen.queryByTestId('wbs-row-1.1')).toBeNull();
  });

  it('多选行数据标记可用 [data-testid][data-selected=true] 查询（等价标记）', async () => {
    await setupThree();
    fireEvent.click(row('1'));
    fireEvent.click(row('2'), { shiftKey: true });
    const selectedRows = screen
      .getAllByTestId(/^wbs-row-/)
      .filter((el) => el.getAttribute('data-selected') === 'true');
    expect(selectedRows.map((el) => el.getAttribute('data-testid'))).toEqual([
      'wbs-row-1',
      'wbs-row-2',
    ]);
  });
});

describe('虚拟滚动（M3-1）', () => {
  it('1,000 行只渲染可视窗口行数，远小于总数', async () => {
    const tasks = Array.from({ length: 1000 }, (_, i) => ({
      id: `t${i}`,
      name: `任务 ${i + 1}`,
      duration: 1,
    }));
    await setup({ tasks });
    const rendered = screen.getAllByTestId(/^wbs-row-/).length;
    expect(rendered).toBeLessThan(60);
    expect(screen.getByTestId('wbs-row-1')).toBeTruthy();
    expect(screen.getByTestId('wbs-table').textContent).toContain('任务 1');
  });

  it('computeVisibleRows 过滤折叠祖先的后代', () => {
    const mk = (over: Partial<ScheduledTask> & { id: string }): ScheduledTask =>
      ({
        parentId: null,
        order: 0,
        name: over.id,
        type: 'task',
        duration: 1,
        constraint: { type: 'ASAP' },
        progress: 0,
        owner: '',
        notes: '',
        wbs: '0',
        level: 0,
        isSummary: false,
        childIds: [],
        start: '2026-01-05',
        finish: '2026-01-05',
        earlyStart: '2026-01-05',
        earlyFinish: '2026-01-05',
        lateStart: '2026-01-05',
        lateFinish: '2026-01-05',
        totalFloat: 0,
        isCritical: false,
        warnings: [],
        ...over,
      }) as ScheduledTask;
    const tasks = [
      mk({ id: 's', wbs: '1', collapsed: true }),
      mk({ id: 'c1', parentId: 's', wbs: '1.1' }),
      mk({ id: 'g1', parentId: 'c1', wbs: '1.1.1' }),
      mk({ id: 'b', wbs: '2' }),
    ];
    const rows = computeVisibleRows(tasks);
    expect(rows.map((r) => r.id)).toEqual(['s', 'b']);
  });
});

describe('formatPredecessorText', () => {
  it('多条依赖按顺序拼接，lag 为 0 也显式输出', () => {
    const text = formatPredecessorText(
      'm',
      [
        { id: 'd1', predecessorId: 'a', successorId: 'm', type: 'FS', lag: 0 },
        { id: 'd2', predecessorId: 'b', successorId: 'm', type: 'SS', lag: 1 },
      ],
      new Map([
        ['a', '1'],
        ['b', '2'],
      ]),
    );
    expect(text).toBe('1FS+0; 2SS+1');
  });
});
