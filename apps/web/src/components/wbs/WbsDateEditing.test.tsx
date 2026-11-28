/**
 * 开始/完成列行内编辑测试（需求变更 1 / D-67）。
 * 语义：开始 → 写 SNET（已有 SNET/MSO 更新日期）；完成 → 保持开始反算工期；
 * <1 工作日拦截红框；里程碑完成只读；摘要两列只读；依赖顶回 toast 提示。
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests, useUiStore } from '../../store/uiStore';
import { seedAndLoad } from '../../test-helpers/projects';
import { WbsTable } from './WbsTable';

beforeEach(() => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  await projectRepository.database.projects.clear();
});

async function setup(spec: Parameters<typeof seedAndLoad>[0]): Promise<void> {
  await seedAndLoad(spec);
  render(<WbsTable />);
}

function row(wbs: string): HTMLElement {
  return screen.getByTestId(`wbs-row-${wbs}`);
}

function editor(field: string): HTMLInputElement {
  return screen.getByTestId(`wbs-editor-${field}`) as HTMLInputElement;
}

describe('开始列编辑（需求变更 1 / D-67）', () => {
  it('双击开始列进入日期编辑器，初始值为当前开始日期', async () => {
    await setup({ tasks: [{ id: 'a', name: '任务一', duration: 2 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-start-1'));
    const input = editor('start');
    expect(input.getAttribute('type')).toBe('date');
    expect(input.value).toBe('2026-01-05');
  });

  it('输入新日期 Enter 提交：写 SNET 约束并重算排期', async () => {
    await setup({ tasks: [{ id: 'a', name: '任务一', duration: 2 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-start-1'));
    fireEvent.change(editor('start'), { target: { value: '2026-01-20' } });
    fireEvent.keyDown(editor('start'), { key: 'Enter' });
    const task = useProjectStore.getState().project?.tasks[0];
    expect(task?.constraint).toEqual({ type: 'SNET', date: '2026-01-20' });
    expect(within(row('1')).getByTestId('wbs-cell-start-1').textContent).toBe('2026-01-20');
    expect(within(row('1')).getByTestId('wbs-cell-finish-1').textContent).toBe('2026-01-21');
  });

  it('已有 SNET 约束时更新日期（不改变类型）；ASAP 任务覆写为 SNET', async () => {
    await setup({
      tasks: [
        {
          id: 'a',
          name: 'SNET 任务',
          duration: 1,
          constraint: { type: 'SNET', date: '2026-01-08' },
        },
        { id: 'b', name: 'ASAP 任务', duration: 1, order: 1 },
      ],
    });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-start-1'));
    fireEvent.change(editor('start'), { target: { value: '2026-01-15' } });
    fireEvent.keyDown(editor('start'), { key: 'Enter' });
    expect(useProjectStore.getState().project?.tasks[0]?.constraint).toEqual({
      type: 'SNET',
      date: '2026-01-15',
    });
    fireEvent.doubleClick(within(row('2')).getByTestId('wbs-cell-start-2'));
    fireEvent.change(editor('start'), { target: { value: '2026-01-15' } });
    fireEvent.keyDown(editor('start'), { key: 'Enter' });
    expect(useProjectStore.getState().project?.tasks[1]?.constraint).toEqual({
      type: 'SNET',
      date: '2026-01-15',
    });
  });

  it('已有 MSO 约束时只更新日期，类型保持 MSO', async () => {
    await setup({
      tasks: [
        { id: 'a', name: 'MSO 任务', duration: 1, constraint: { type: 'MSO', date: '2026-01-08' } },
      ],
    });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-start-1'));
    fireEvent.change(editor('start'), { target: { value: '2026-01-15' } });
    fireEvent.keyDown(editor('start'), { key: 'Enter' });
    expect(useProjectStore.getState().project?.tasks[0]?.constraint).toEqual({
      type: 'MSO',
      date: '2026-01-15',
    });
  });

  it('开始早于前置依赖要求：以依赖为准排期，toast 提示被顶回（不静默）', async () => {
    await setup({
      tasks: [
        { id: 'a', name: '前置', duration: 5 },
        { id: 'b', name: '后继', duration: 2, order: 1 },
      ],
      deps: [{ predecessorId: 'a', successorId: 'b' }],
    });
    // b 依赖要求 01-12；输入 01-06 → 被顶回
    fireEvent.doubleClick(within(row('2')).getByTestId('wbs-cell-start-2'));
    fireEvent.change(editor('start'), { target: { value: '2026-01-06' } });
    fireEvent.keyDown(editor('start'), { key: 'Enter' });
    // 写入了 SNET 但排期以依赖为准
    expect(useProjectStore.getState().project?.tasks[1]?.constraint).toEqual({
      type: 'SNET',
      date: '2026-01-06',
    });
    expect(within(row('2')).getByTestId('wbs-cell-start-2').textContent).toBe('2026-01-12');
    // toast 提示（uiStore notice，WbsEditor 渲染为行内提示条）
    expect(useUiStore.getState().notice).toContain('开始日期被前置依赖约束为 2026-01-12');
    // 持久警告（黄色警告条数据源）
    expect(
      useProjectStore
        .getState()
        .schedule?.warnings.some((warning) => warning.code === 'CONSTRAINT_CONFLICT'),
    ).toBe(true);
  });

  it('清除日期（空值）红框不写入；Esc 取消', async () => {
    await setup({ tasks: [{ id: 'a', name: '任务一', duration: 2 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-start-1'));
    fireEvent.change(editor('start'), { target: { value: '' } });
    fireEvent.keyDown(editor('start'), { key: 'Enter' });
    expect(screen.getByTestId('wbs-editor-error').textContent).toContain('请选择开始日期');
    expect(useProjectStore.getState().project?.tasks[0]?.constraint.type).toBe('ASAP');
    fireEvent.keyDown(editor('start'), { key: 'Escape' });
    expect(screen.queryByTestId('wbs-editor-start')).toBeNull();
    expect(useProjectStore.getState().project?.tasks[0]?.constraint.type).toBe('ASAP');
  });

  it('开始编辑可撤销', async () => {
    await setup({ tasks: [{ id: 'a', name: '任务一', duration: 2 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-start-1'));
    fireEvent.change(editor('start'), { target: { value: '2026-01-20' } });
    fireEvent.keyDown(editor('start'), { key: 'Enter' });
    act(() => useProjectStore.getState().undo());
    expect(useProjectStore.getState().project?.tasks[0]?.constraint.type).toBe('ASAP');
    act(() => useProjectStore.getState().redo());
    expect(useProjectStore.getState().project?.tasks[0]?.constraint).toEqual({
      type: 'SNET',
      date: '2026-01-20',
    });
  });

  it('里程碑开始可编辑（写 SNET）', async () => {
    await setup({ tasks: [{ id: 'm', name: '节点', type: 'milestone', duration: 0 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-start-1'));
    fireEvent.change(editor('start'), { target: { value: '2026-01-20' } });
    fireEvent.keyDown(editor('start'), { key: 'Enter' });
    expect(useProjectStore.getState().project?.tasks[0]?.constraint).toEqual({
      type: 'SNET',
      date: '2026-01-20',
    });
    expect(within(row('1')).getByTestId('wbs-cell-finish-1').textContent).toBe('2026-01-20');
  });
});

describe('完成列编辑（需求变更 1 / D-67）', () => {
  it('双击完成列输入新日期：保持开始不变，反算工期', async () => {
    await setup({ tasks: [{ id: 'a', name: '任务一', duration: 5 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-finish-1'));
    fireEvent.change(editor('finish'), { target: { value: '2026-01-07' } });
    fireEvent.keyDown(editor('finish'), { key: 'Enter' });
    const task = useProjectStore.getState().project?.tasks[0];
    expect(task?.duration).toBe(3);
    expect(within(row('1')).getByTestId('wbs-cell-start-1').textContent).toBe('2026-01-05');
    expect(within(row('1')).getByTestId('wbs-cell-finish-1').textContent).toBe('2026-01-07');
  });

  it('完成早于开始：红框拦截不写入', async () => {
    await setup({ tasks: [{ id: 'a', name: '任务一', duration: 5 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-finish-1'));
    fireEvent.change(editor('finish'), { target: { value: '2026-01-02' } });
    fireEvent.keyDown(editor('finish'), { key: 'Enter' });
    expect(screen.getByTestId('wbs-editor-error').textContent).toContain('不能早于开始日期');
    expect(useProjectStore.getState().project?.tasks[0]?.duration).toBe(5);
    fireEvent.blur(editor('finish'));
    expect(screen.queryByTestId('wbs-editor-finish')).toBeNull();
    expect(useProjectStore.getState().project?.tasks[0]?.duration).toBe(5);
  });

  it('完成编辑可撤销且后继依赖随工期重算', async () => {
    await setup({
      tasks: [
        { id: 'a', name: '前置', duration: 2 },
        { id: 'b', name: '后继', duration: 1, order: 1 },
      ],
      deps: [{ predecessorId: 'a', successorId: 'b' }],
    });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-finish-1'));
    fireEvent.change(editor('finish'), { target: { value: '2026-01-09' } });
    fireEvent.keyDown(editor('finish'), { key: 'Enter' });
    // a 工期 2 → 5（01-05..01-09），b 顺延到 01-12
    expect(useProjectStore.getState().project?.tasks[0]?.duration).toBe(5);
    expect(within(row('2')).getByTestId('wbs-cell-start-2').textContent).toBe('2026-01-12');
    act(() => useProjectStore.getState().undo());
    expect(useProjectStore.getState().project?.tasks[0]?.duration).toBe(2);
    expect(within(row('2')).getByTestId('wbs-cell-start-2').textContent).toBe('2026-01-07');
  });

  it('里程碑完成列只读（双击打开详情不进编辑）', async () => {
    await setup({ tasks: [{ id: 'm', name: '节点', type: 'milestone', duration: 0 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-finish-1'));
    expect(screen.queryByTestId('wbs-editor-finish')).toBeNull();
    expect(useUiStore.getState().detailTaskId).toBe('m');
  });

  it('摘要任务开始/完成列只读（双击打开详情，ADR-006）', async () => {
    await setup({
      tasks: [
        { id: 's', name: '阶段', parentId: null, order: 0 },
        { id: 'c', name: '子任务', parentId: 's', order: 0, duration: 2 },
      ],
    });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-start-1'));
    expect(screen.queryByTestId('wbs-editor-start')).toBeNull();
    expect(useUiStore.getState().detailTaskId).toBe('s');
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-finish-1'));
    expect(screen.queryByTestId('wbs-editor-finish')).toBeNull();
    expect(useUiStore.getState().detailTaskId).toBe('s');
  });
});
