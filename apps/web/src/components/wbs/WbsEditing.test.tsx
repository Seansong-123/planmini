import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests } from '../../store/uiStore';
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

describe('行内编辑进入与提交（M3-2）', () => {
  it('双击名称进入编辑，Enter 提交写回任务名', async () => {
    await setup({ tasks: [{ id: 'a', name: '旧名称', duration: 1 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-name-1'));
    expect(editor('name').value).toBe('旧名称');
    fireEvent.change(editor('name'), { target: { value: '需求分析' } });
    fireEvent.keyDown(editor('name'), { key: 'Enter' });
    expect(screen.queryByTestId('wbs-editor-name')).toBeNull();
    expect(useProjectStore.getState().project?.tasks[0]?.name).toBe('需求分析');
    expect(within(row('1')).getByTestId('wbs-cell-name-1').textContent).toBe('需求分析');
  });

  it('Esc 取消编辑不写入', async () => {
    await setup({ tasks: [{ id: 'a', name: '旧名称', duration: 1 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-name-1'));
    fireEvent.change(editor('name'), { target: { value: '不该写入' } });
    fireEvent.keyDown(editor('name'), { key: 'Escape' });
    expect(screen.queryByTestId('wbs-editor-name')).toBeNull();
    expect(useProjectStore.getState().project?.tasks[0]?.name).toBe('旧名称');
  });

  it('blur 提交；名称为空自动填「新任务」', async () => {
    await setup({ tasks: [{ id: 'a', name: '旧名称', duration: 1 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-name-1'));
    fireEvent.change(editor('name'), { target: { value: '   ' } });
    fireEvent.blur(editor('name'));
    expect(screen.queryByTestId('wbs-editor-name')).toBeNull();
    expect(useProjectStore.getState().project?.tasks[0]?.name).toBe('新任务');
  });

  it('结构操作可撤销：重命名后 Ctrl+Z 恢复', async () => {
    await setup({ tasks: [{ id: 'a', name: '旧名称', duration: 1 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-name-1'));
    fireEvent.change(editor('name'), { target: { value: '改名' } });
    fireEvent.keyDown(editor('name'), { key: 'Enter' });
    act(() => useProjectStore.getState().undo());
    expect(useProjectStore.getState().project?.tasks[0]?.name).toBe('旧名称');
    act(() => useProjectStore.getState().redo());
    expect(useProjectStore.getState().project?.tasks[0]?.name).toBe('改名');
  });

  it('空值单元格撑满行高（前置任务为空时双击热区不塌陷，M7 E2E 回归）', async () => {
    await setup({ tasks: [{ id: 'a', name: '无前置任务', duration: 1 }] });
    const cell = within(row('1')).getByTestId('wbs-cell-predecessors-1');
    // 值为空时内容高度为 0；单元格必须 h-full 撑满 32px 行，否则真实浏览器
    // 下不可见不可点（jsdom 无布局，用类名回归钉住该约束）
    expect(cell.className).toContain('h-full');
    expect(cell.className).toContain('items-center');
  });
});

describe('字段校验（M3-2）', () => {
  it('工期非法值红框提示不写入，Enter 后仍可改正', async () => {
    await setup({ tasks: [{ id: 'a', name: '任务', duration: 2 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-duration-1'));
    fireEvent.change(editor('duration'), { target: { value: 'abc' } });
    fireEvent.keyDown(editor('duration'), { key: 'Enter' });
    expect(editor('duration').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByTestId('wbs-editor-error').textContent).toContain('整数');
    expect(useProjectStore.getState().project?.tasks[0]?.duration).toBe(2);
    // 编辑器仍打开，改正后提交成功
    fireEvent.change(editor('duration'), { target: { value: '4' } });
    fireEvent.keyDown(editor('duration'), { key: 'Enter' });
    expect(screen.queryByTestId('wbs-editor-duration')).toBeNull();
    expect(useProjectStore.getState().project?.tasks[0]?.duration).toBe(4);
  });

  it('工期超上限 3650 红框；非法值 blur 放弃写入', async () => {
    await setup({ tasks: [{ id: 'a', name: '任务', duration: 2 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-duration-1'));
    fireEvent.change(editor('duration'), { target: { value: '3651' } });
    fireEvent.keyDown(editor('duration'), { key: 'Enter' });
    expect(screen.getByTestId('wbs-editor-error').textContent).toContain('3650');
    fireEvent.blur(editor('duration'));
    expect(screen.queryByTestId('wbs-editor-duration')).toBeNull();
    expect(useProjectStore.getState().project?.tasks[0]?.duration).toBe(2);
  });

  it('任务类型下拉切换为里程碑：类型与工期同步为里程碑/0', async () => {
    await setup({ tasks: [{ id: 'a', name: '任务', duration: 3 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-type-1'));
    const select = screen.getByTestId('wbs-editor-type') as HTMLSelectElement;
    expect(select.value).toBe('task');
    fireEvent.change(select, { target: { value: 'milestone' } });
    expect(screen.queryByTestId('wbs-editor-type')).toBeNull();
    const task = useProjectStore.getState().project?.tasks[0];
    expect(task?.type).toBe('milestone');
    expect(task?.duration).toBe(0);
    expect(within(row('1')).getByTestId('wbs-cell-type-1').textContent).toBe('里程碑');
  });

  it('里程碑切换回任务：工期恢复默认 1', async () => {
    await setup({ tasks: [{ id: 'a', name: '节点', type: 'milestone', duration: 0 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-type-1'));
    fireEvent.change(screen.getByTestId('wbs-editor-type'), { target: { value: 'task' } });
    const task = useProjectStore.getState().project?.tasks[0];
    expect(task?.type).toBe('task');
    expect(task?.duration).toBe(1);
  });

  it('里程碑工期输入非 0 红框不写入', async () => {
    await setup({ tasks: [{ id: 'a', name: '节点', type: 'milestone', duration: 0 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-duration-1'));
    fireEvent.change(editor('duration'), { target: { value: '3' } });
    fireEvent.keyDown(editor('duration'), { key: 'Enter' });
    expect(screen.getByTestId('wbs-editor-error').textContent).toContain('里程碑');
    expect(useProjectStore.getState().project?.tasks[0]?.duration).toBe(0);
  });

  it('进度 0–100 整数校验并写回', async () => {
    await setup({ tasks: [{ id: 'a', name: '任务', duration: 2, progress: 10 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-progress-1'));
    fireEvent.change(editor('progress'), { target: { value: '120' } });
    fireEvent.keyDown(editor('progress'), { key: 'Enter' });
    expect(screen.getByTestId('wbs-editor-error').textContent).toContain('100');
    fireEvent.change(editor('progress'), { target: { value: '55' } });
    fireEvent.keyDown(editor('progress'), { key: 'Enter' });
    expect(useProjectStore.getState().project?.tasks[0]?.progress).toBe(55);
    expect(within(row('1')).getByTestId('wbs-cell-progress-1').textContent).toBe('55%');
  });

  it('负责人与备注可编辑写回', async () => {
    await setup({ tasks: [{ id: 'a', name: '任务', duration: 2 }] });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-owner-1'));
    fireEvent.change(editor('owner'), { target: { value: '张三' } });
    fireEvent.keyDown(editor('owner'), { key: 'Enter' });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-notes-1'));
    fireEvent.change(editor('notes'), { target: { value: '待评审' } });
    fireEvent.keyDown(editor('notes'), { key: 'Enter' });
    const task = useProjectStore.getState().project?.tasks[0];
    expect(task?.owner).toBe('张三');
    expect(task?.notes).toBe('待评审');
  });
});

describe('前置任务编辑（M3-2 + D-83 双模式）', () => {
  /** D-83：双击前置格默认打开勾选面板，切到文本模式按语法提交 */
  function openPredTextEditor(wbs: string): void {
    fireEvent.doubleClick(within(row(wbs)).getByTestId(`wbs-cell-predecessors-${wbs}`));
    fireEvent.click(screen.getByTestId('predecessor-text-mode-toggle'));
  }

  it('合法文本写入依赖并按 WBS 显示', async () => {
    await setup({
      tasks: [
        { id: 'a', name: '任务一', duration: 2 },
        { id: 'b', name: '任务二', duration: 2, order: 1 },
      ],
    });
    openPredTextEditor('2');
    fireEvent.change(editor('predecessors'), { target: { value: '1FS+0' } });
    fireEvent.keyDown(editor('predecessors'), { key: 'Enter' });
    const deps = useProjectStore.getState().project?.dependencies ?? [];
    expect(deps).toHaveLength(1);
    expect(deps[0]).toMatchObject({
      predecessorId: 'a',
      successorId: 'b',
      type: 'FS',
      lag: 0,
    });
    // D-83：单元格里还有 hover ⚙ 抽屉入口按钮，文本断言只看展示 span
    const cellText = within(row('2')).getByTestId('wbs-cell-predecessors-2').querySelector('span');
    expect(cellText?.textContent).toBe('1FS+0');
    // 调度重算：FS+0 → b 在 a 完成（01-06）后次个工作日开始
    expect(within(row('2')).getByTestId('wbs-cell-start-2').textContent).toBe('2026-01-07');
  });

  it('语法非法（教学式提示）不写入', async () => {
    await setup({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
      ],
    });
    openPredTextEditor('2');
    fireEvent.change(editor('predecessors'), { target: { value: '1XX' } });
    fireEvent.keyDown(editor('predecessors'), { key: 'Enter' });
    // D-83 教学式：语法出路 + 下拉勾选出路
    const message = screen.getByTestId('predecessor-error').textContent ?? '';
    expect(message).toContain('语法非法');
    expect(message).toContain('下拉勾选');
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(0);
  });

  it('自依赖与环依赖不写入', async () => {
    await setup({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
      ],
      deps: [{ predecessorId: 'a', successorId: 'b' }],
    });
    // a 的前置填 b（b 又依赖 a）→ 环
    openPredTextEditor('1');
    fireEvent.change(editor('predecessors'), { target: { value: '2FS' } });
    fireEvent.keyDown(editor('predecessors'), { key: 'Enter' });
    expect(screen.getByTestId('predecessor-error').textContent).toContain('不能形成环');
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(1);
  });

  it('指向摘要任务不写入', async () => {
    await setup({
      tasks: [
        { id: 's', name: '摘要' },
        { id: 'c', name: '子任务', parentId: 's', order: 0 },
      ],
    });
    openPredTextEditor('1.1');
    fireEvent.change(editor('predecessors'), { target: { value: '1FS' } });
    fireEvent.keyDown(editor('predecessors'), { key: 'Enter' });
    expect(screen.getByTestId('predecessor-error').textContent).toContain('摘要任务不能设置依赖');
  });
});

describe('摘要行编辑限制（M3-2）', () => {
  it('摘要行双击名称可编辑，双击其他列不进入编辑', async () => {
    await setup({
      tasks: [
        { id: 's', name: '开发阶段', parentId: null, order: 0 },
        { id: 'c1', name: '编码', parentId: 's', order: 0, duration: 2 },
      ],
    });
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-duration-1'));
    expect(screen.queryByTestId('wbs-editor-duration')).toBeNull();
    fireEvent.doubleClick(within(row('1')).getByTestId('wbs-cell-name-1'));
    fireEvent.change(editor('name'), { target: { value: '新阶段名' } });
    fireEvent.keyDown(editor('name'), { key: 'Enter' });
    expect(useProjectStore.getState().project?.tasks[0]?.name).toBe('新阶段名');
    // 摘要工期仍来自汇总
    expect(within(row('1')).getByTestId('wbs-cell-duration-1').textContent).toBe('2');
  });
});
