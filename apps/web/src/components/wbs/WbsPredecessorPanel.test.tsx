/**
 * 前置任务勾选面板测试（需求变更 15 / D-83）。
 * 覆盖：面板渲染与搜索过滤（防抖）、勾选默认 FS+0、类型/lag 修改、
 * 文本 ↔ 面板互通、Esc/外点取消不写库、环/摘要拒绝提示、⚙ 抽屉入口定位、
 * 用户场景复现（输入任务名称得到教学式提示）。
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SeedProjectSpec } from '../../test-helpers/projects';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests, useUiStore } from '../../store/uiStore';
import { seedAndLoad } from '../../test-helpers/projects';
import { TaskDetailDrawer } from '../task/TaskDetailDrawer';
import { WbsTable } from './WbsTable';

const SPEC: SeedProjectSpec = {
  startDate: '2026-01-05',
  tasks: [
    { id: 'a', name: '奕派系统开发', duration: 2 },
    { id: 'b', name: '方案设计', duration: 2, order: 1 },
    { id: 'c', name: '测试验收', duration: 1, order: 2 },
    { id: 's', name: '开发阶段', order: 3 },
    { id: 'd', name: '阶段内任务', parentId: 's', order: 0 },
    { id: 'm', name: '上线', type: 'milestone', duration: 0, order: 4 },
  ],
};

beforeEach(() => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  await projectRepository.database.projects.clear();
});

async function setup(spec: SeedProjectSpec = SPEC, withDrawer = false): Promise<void> {
  await seedAndLoad(spec);
  render(
    <>
      <WbsTable />
      {withDrawer ? <TaskDetailDrawer /> : null}
    </>,
  );
}

function row(wbs: string): HTMLElement {
  return screen.getByTestId(`wbs-row-${wbs}`);
}

/** 双击前置格打开勾选面板（D-83 默认入口） */
function openPanel(wbs: string): HTMLElement {
  fireEvent.doubleClick(within(row(wbs)).getByTestId(`wbs-cell-predecessors-${wbs}`));
  return screen.getByTestId('predecessor-popover');
}

function candidate(wbs: string): HTMLElement {
  return screen.getByTestId(`predecessor-candidate-${wbs}`);
}

describe('勾选面板渲染与候选（D-83）', () => {
  it('双击前置格打开面板：候选含全部其他任务与里程碑，排除自身', async () => {
    await setup();
    openPanel('2');
    expect(screen.getByTestId('predecessor-candidate-1').textContent).toContain('奕派系统开发');
    expect(screen.getByTestId('predecessor-candidate-3')).toBeTruthy();
    expect(screen.getByTestId('predecessor-candidate-5')).toBeTruthy(); // 里程碑也是候选
    expect(screen.getByTestId('predecessor-candidate-4')).toBeTruthy(); // 摘要列为候选
    expect(screen.getByTestId('predecessor-candidate-4.1')).toBeTruthy();
    expect(screen.queryByTestId('predecessor-candidate-2')).toBeNull(); // 自身不在候选
  });

  it('搜索按 WBS 或名称过滤（200ms 防抖），无匹配显示占位', async () => {
    await setup();
    openPanel('2');
    const search = screen.getByTestId('predecessor-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: '奕派' } });
    await waitFor(() => {
      expect(screen.queryByTestId('predecessor-candidate-3')).toBeNull();
    });
    expect(screen.getByTestId('predecessor-candidate-1')).toBeTruthy();
    fireEvent.change(search, { target: { value: '4.1' } });
    await waitFor(() => {
      expect(screen.queryByTestId('predecessor-candidate-1')).toBeNull();
    });
    expect(screen.getByTestId('predecessor-candidate-4.1')).toBeTruthy();
    fireEvent.change(search, { target: { value: '不存在xyz' } });
    await waitFor(() => {
      expect(screen.getByText('无匹配任务')).toBeTruthy();
    });
  });

  it('摘要任务候选禁勾，点击提示「摘要任务不能设置依赖」且不加入已选', async () => {
    await setup();
    openPanel('2');
    const summaryCheckbox = within(candidate('4')).getByRole('checkbox') as HTMLInputElement;
    expect(summaryCheckbox.disabled).toBe(true);
    fireEvent.click(candidate('4'));
    expect(screen.getByTestId('predecessor-hint').textContent).toContain('摘要任务不能设置依赖');
    expect(screen.queryByTestId('predecessor-selected-item-4')).toBeNull();
  });
});

describe('勾选、修改与确认写入（D-83）', () => {
  it('勾选即加入已选列表（默认 FS+0），确认写入依赖并触发调度重算', async () => {
    await setup();
    openPanel('2');
    fireEvent.click(within(candidate('1')).getByRole('checkbox'));
    const selected = screen.getByTestId('predecessor-selected-item-1');
    const typeSelect = within(selected).getByTestId(
      'predecessor-type-select-1',
    ) as HTMLSelectElement;
    const lagInput = within(selected).getByTestId('predecessor-lag-input-1') as HTMLInputElement;
    expect(typeSelect.value).toBe('FS');
    expect(lagInput.value).toBe('0');
    fireEvent.click(screen.getByTestId('predecessor-confirm'));
    expect(screen.queryByTestId('predecessor-popover')).toBeNull();
    const deps = useProjectStore.getState().project?.dependencies ?? [];
    expect(deps).toHaveLength(1);
    expect(deps[0]).toMatchObject({ predecessorId: 'a', successorId: 'b', type: 'FS', lag: 0 });
    // 调度重算：a 完成 01-06，b 从 01-07 开始
    expect(within(row('2')).getByTestId('wbs-cell-start-2').textContent).toBe('2026-01-07');
  });

  it('类型与滞后可就地修改（含负滞后），确认后写入', async () => {
    await setup();
    openPanel('3');
    fireEvent.click(within(candidate('1')).getByRole('checkbox'));
    const selected = screen.getByTestId('predecessor-selected-item-1');
    fireEvent.change(within(selected).getByTestId('predecessor-type-select-1'), {
      target: { value: 'SS' },
    });
    fireEvent.change(within(selected).getByTestId('predecessor-lag-input-1'), {
      target: { value: '-1' },
    });
    fireEvent.keyDown(screen.getByTestId('predecessor-popover'), { key: 'Enter' });
    const deps = useProjectStore.getState().project?.dependencies ?? [];
    expect(deps).toHaveLength(1);
    expect(deps[0]).toMatchObject({ predecessorId: 'a', successorId: 'c', type: 'SS', lag: -1 });
  });

  it('勾选已选项再次点击取消勾选；移除按钮删除条目', async () => {
    await setup();
    openPanel('2');
    fireEvent.click(within(candidate('1')).getByRole('checkbox'));
    expect(screen.getByTestId('predecessor-selected-item-1')).toBeTruthy();
    fireEvent.click(screen.getByTestId('predecessor-remove-1'));
    expect(screen.queryByTestId('predecessor-selected-item-1')).toBeNull();
    expect((within(candidate('1')).getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
  });

  it('既有前置打开面板时映射为已选（改类型后确认走整体替换语义）', async () => {
    await setup({
      ...SPEC,
      deps: [{ predecessorId: 'a', successorId: 'c', type: 'FS', lag: 0 }],
    });
    openPanel('3');
    const selected = screen.getByTestId('predecessor-selected-item-1');
    fireEvent.change(within(selected).getByTestId('predecessor-type-select-1'), {
      target: { value: 'FF' },
    });
    fireEvent.click(screen.getByTestId('predecessor-confirm'));
    const deps = useProjectStore.getState().project?.dependencies ?? [];
    expect(deps).toHaveLength(1); // 整体替换，不产生第二条
    expect(deps[0]).toMatchObject({ predecessorId: 'a', successorId: 'c', type: 'FF', lag: 0 });
  });

  it('无改动确认直接关闭，不产生历史（撤销栈不变）', async () => {
    await setup({
      ...SPEC,
      deps: [{ predecessorId: 'a', successorId: 'c', type: 'FS', lag: 0 }],
    });
    const undoCountBefore = useProjectStore.getState().history.undo.length;
    openPanel('3');
    fireEvent.click(screen.getByTestId('predecessor-confirm'));
    expect(screen.queryByTestId('predecessor-popover')).toBeNull();
    expect(useProjectStore.getState().history.undo.length).toBe(undoCountBefore);
  });
});

describe('文本模式 ↔ 面板模式互通（D-83）', () => {
  it('面板勾选结果切文本模式可查看（1FS+0），再切回面板映射回勾选', async () => {
    await setup();
    openPanel('2');
    fireEvent.click(within(candidate('1')).getByRole('checkbox'));
    fireEvent.click(screen.getByTestId('predecessor-text-mode-toggle'));
    const textEditor = screen.getByTestId('wbs-editor-predecessors') as HTMLInputElement;
    expect(textEditor.value).toBe('1FS+0');
    fireEvent.click(screen.getByTestId('predecessor-panel-mode-toggle'));
    expect(screen.getByTestId('predecessor-selected-item-1')).toBeTruthy();
    expect((within(candidate('1')).getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
  });

  it('文本模式输入多条语法切回面板：类型与滞后一并映射', async () => {
    await setup();
    openPanel('2');
    fireEvent.click(screen.getByTestId('predecessor-text-mode-toggle'));
    const textEditor = screen.getByTestId('wbs-editor-predecessors') as HTMLInputElement;
    fireEvent.change(textEditor, { target: { value: '1SS+2; 3FF-1' } });
    fireEvent.click(screen.getByTestId('predecessor-panel-mode-toggle'));
    const item1 = screen.getByTestId('predecessor-selected-item-1');
    expect(
      (within(item1).getByTestId('predecessor-type-select-1') as HTMLSelectElement).value,
    ).toBe('SS');
    expect((within(item1).getByTestId('predecessor-lag-input-1') as HTMLInputElement).value).toBe(
      '2',
    );
    const item3 = screen.getByTestId('predecessor-selected-item-3');
    expect(
      (within(item3).getByTestId('predecessor-type-select-3') as HTMLSelectElement).value,
    ).toBe('FF');
    expect((within(item3).getByTestId('predecessor-lag-input-3') as HTMLInputElement).value).toBe(
      '-1',
    );
  });

  it('文本无法解析时切换被拦截并提示，保留文本模式', async () => {
    await setup();
    openPanel('2');
    fireEvent.click(screen.getByTestId('predecessor-text-mode-toggle'));
    fireEvent.change(screen.getByTestId('wbs-editor-predecessors'), {
      target: { value: '不是语法' },
    });
    fireEvent.click(screen.getByTestId('predecessor-panel-mode-toggle'));
    expect(screen.getByTestId('predecessor-error').textContent).toContain('无法解析');
    expect(screen.getByTestId('wbs-editor-predecessors')).toBeTruthy(); // 仍在文本模式
  });

  it('用户场景复现：文本模式输入任务名称 → 教学式提示指明两条出路，不写库', async () => {
    await setup();
    openPanel('2');
    fireEvent.click(screen.getByTestId('predecessor-text-mode-toggle'));
    fireEvent.change(screen.getByTestId('wbs-editor-predecessors'), {
      target: { value: '奕派系统开发' },
    });
    fireEvent.keyDown(screen.getByTestId('wbs-editor-predecessors'), { key: 'Enter' });
    const message = screen.getByTestId('predecessor-error').textContent ?? '';
    expect(message).toContain('语法非法');
    expect(message).toContain('1FS+0');
    expect(message).toContain('下拉勾选');
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(0);
    expect(screen.getByTestId('predecessor-popover')).toBeTruthy(); // 面板保持打开
  });
});

describe('取消与校验拒绝（D-83）', () => {
  it('Esc 取消不写库', async () => {
    await setup();
    openPanel('2');
    fireEvent.click(within(candidate('1')).getByRole('checkbox'));
    fireEvent.keyDown(screen.getByTestId('predecessor-popover'), { key: 'Escape' });
    expect(screen.queryByTestId('predecessor-popover')).toBeNull();
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(0);
  });

  it('面板外点击取消不写库', async () => {
    await setup();
    openPanel('2');
    fireEvent.click(within(candidate('1')).getByRole('checkbox'));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByTestId('predecessor-popover')).toBeNull();
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(0);
  });

  it('勾选造成环依赖：确认被校验链拒绝并教学提示，面板保持打开', async () => {
    await setup({
      ...SPEC,
      deps: [{ predecessorId: 'b', successorId: 'a', type: 'FS', lag: 0 }],
    });
    openPanel('2'); // 任务 a（WBS 1）已依赖 b（WBS 2）
    fireEvent.click(within(candidate('1')).getByRole('checkbox'));
    fireEvent.click(screen.getByTestId('predecessor-confirm'));
    const message = screen.getByTestId('predecessor-error').textContent ?? '';
    expect(message).toContain('不能形成环');
    expect(screen.getByTestId('predecessor-popover')).toBeTruthy();
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(1); // 未写入
  });
});

describe('⚙ 抽屉快速入口（D-83）', () => {
  it('前置格右上 ⚙ 单击打开详情抽屉并定位到「依赖」区（不开编辑器）', async () => {
    await setup(SPEC, true);
    const link = within(row('2')).getByTestId('predecessor-drawer-link-2');
    fireEvent.click(link);
    expect(screen.queryByTestId('predecessor-popover')).toBeNull(); // 未进入编辑
    expect(screen.getByTestId('task-detail-drawer')).toBeTruthy();
    expect(screen.getByTestId('detail-section-deps')).toBeTruthy();
    // 定位消费后复位：detailSection 回到 null，detailTaskId 保持
    expect(useUiStore.getState().detailTaskId).toBe('b');
    expect(useUiStore.getState().detailSection).toBeNull();
  });

  it('⚙ 入口把 detailSection 传给 store（openTaskDetail 第二参数）', async () => {
    await setup();
    act(() => {
      useUiStore.getState().openTaskDetail('a', 'deps');
    });
    expect(useUiStore.getState().detailTaskId).toBe('a');
    expect(useUiStore.getState().detailSection).toBe('deps');
    act(() => {
      useUiStore.getState().clearDetailSection();
    });
    expect(useUiStore.getState().detailSection).toBeNull();
  });
});
