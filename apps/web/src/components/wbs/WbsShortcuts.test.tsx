import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests, useUiStore } from '../../store/uiStore';
import { resetClipboardForTests } from '../../store/clipboard';
import { seedAndLoad } from '../../test-helpers/projects';
import { StatusBar } from '../layout/StatusBar';
import { WbsEditor } from './WbsEditor';

beforeEach(() => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  resetClipboardForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  resetClipboardForTests();
  await projectRepository.database.projects.clear();
});

async function setupEditor(spec: Parameters<typeof seedAndLoad>[0]): Promise<void> {
  await seedAndLoad(spec);
  render(<WbsEditor />);
}

function row(wbs: string): HTMLElement {
  return screen.getByTestId(`wbs-row-${wbs}`);
}

function key(
  keyName: string,
  mods: { ctrl?: boolean; shift?: boolean; meta?: boolean } = {},
): void {
  fireEvent.keyDown(window, {
    key: keyName,
    ctrlKey: mods.ctrl ?? false,
    metaKey: mods.meta ?? false,
    shiftKey: mods.shift ?? false,
  });
}

const mod = { ctrl: true };
const modShift = { ctrl: true, shift: true };
const meta = { meta: true };

async function setupThreeTasks(): Promise<void> {
  await setupEditor({
    tasks: [
      { id: 'a', name: '任务一' },
      { id: 'b', name: '任务二', order: 1 },
      { id: 'c', name: '任务三', order: 2 },
    ],
  });
}

describe('快捷键（M3-4）', () => {
  it('Tab 降级：WBS 1/1.1/2（验收场景）；Shift+Tab 升级恢复', async () => {
    await setupThreeTasks();
    fireEvent.click(row('1'));
    expect(screen.queryByTestId('wbs-row-1')).toBeTruthy();
    fireEvent.click(row('2'));
    key('Tab');
    const schedule = useProjectStore.getState().schedule;
    expect(schedule?.byId['a']?.wbs).toBe('1');
    expect(schedule?.byId['b']?.wbs).toBe('1.1');
    expect(schedule?.byId['c']?.wbs).toBe('2');
    key('Tab', { shift: true });
    const restored = useProjectStore.getState().schedule;
    expect(restored?.byId['b']?.wbs).toBe('2');
    expect(restored?.byId['c']?.wbs).toBe('3');
  });

  it('Enter 新增同级「新任务」；Ctrl+Enter 新增子任务', async () => {
    await setupThreeTasks();
    fireEvent.click(row('1'));
    key('Enter');
    let tasks = useProjectStore.getState().project?.tasks ?? [];
    expect(tasks).toHaveLength(4);
    expect(tasks[1]?.name).toBe('新任务');
    expect(tasks[1]?.parentId).toBeNull();
    // 选中新任务后 Ctrl+Enter 成为其最后一个子任务
    const selectedAfterEnter = useProjectStore.getState().selectedTaskId;
    expect(selectedAfterEnter).toBe(tasks[1]?.id);
    key('Enter', mod);
    tasks = useProjectStore.getState().project?.tasks ?? [];
    expect(tasks).toHaveLength(5);
    const selectedAfterChild = useProjectStore.getState().selectedTaskId;
    const child = tasks.find((t) => t.id === selectedAfterChild);
    expect(child?.parentId).toBe(tasks[1]?.id);
    expect(child?.name).toBe('新任务');
  });

  it('F2 进入重命名，Enter 提交；Esc 取消', async () => {
    await setupThreeTasks();
    fireEvent.click(row('1'));
    key('F2');
    const input = screen.getByTestId('wbs-editor-name') as HTMLInputElement;
    expect(input.value).toBe('任务一');
    fireEvent.change(input, { target: { value: '需求分析' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(useProjectStore.getState().project?.tasks[0]?.name).toBe('需求分析');
    key('F2');
    const input2 = screen.getByTestId('wbs-editor-name') as HTMLInputElement;
    fireEvent.change(input2, { target: { value: '不该写入' } });
    fireEvent.keyDown(input2, { key: 'Escape' });
    expect(useProjectStore.getState().project?.tasks[0]?.name).toBe('需求分析');
  });

  it('Delete 删除叶子任务；摘要任务弹二次确认；确认弹窗打开时快捷键跳过', async () => {
    await setupEditor({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 's', name: '摘要', order: 1 },
        { id: 'c1', name: '子一', parentId: 's' },
      ],
    });
    fireEvent.click(row('1'));
    key('Delete');
    expect(useProjectStore.getState().project?.tasks.map((t) => t.id)).toEqual(['s', 'c1']);
    // a 删除后摘要变 WBS 1
    fireEvent.click(row('1'));
    key('Delete');
    expect(screen.getByTestId('delete-confirm-text').textContent).toContain('1 个子任务');
    // 弹窗打开期间重复 Delete 被守卫跳过（不误删）
    key('Delete');
    expect(screen.getAllByTestId('delete-confirm-text')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('delete-confirm'));
    expect(useProjectStore.getState().project?.tasks).toHaveLength(0);
  });

  it('空格折叠/展开选中摘要任务', async () => {
    await setupEditor({
      tasks: [
        { id: 'p', name: '摘要' },
        { id: 'c', name: '子任务', parentId: 'p' },
      ],
    });
    fireEvent.click(row('1'));
    key(' ');
    expect(screen.queryByTestId('wbs-row-1.1')).toBeNull();
    key(' ');
    expect(screen.getByTestId('wbs-row-1.1')).toBeTruthy();
  });

  it('↑↓ 在可见行间移动选中，边界停止', async () => {
    await setupEditor({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
        { id: 'c', name: '任务三', order: 2 },
      ],
    });
    fireEvent.click(row('1'));
    key('ArrowDown');
    expect(useProjectStore.getState().selectedTaskId).toBe('b');
    key('ArrowDown');
    expect(useProjectStore.getState().selectedTaskId).toBe('c');
    key('ArrowDown');
    expect(useProjectStore.getState().selectedTaskId).toBe('c');
    key('ArrowUp');
    key('ArrowUp');
    expect(useProjectStore.getState().selectedTaskId).toBe('a');
    key('ArrowUp');
    expect(useProjectStore.getState().selectedTaskId).toBe('a');
  });

  it('↑↓ 跳过折叠隐藏的行', async () => {
    await setupEditor({
      tasks: [
        { id: 'p', name: '摘要' },
        { id: 'c1', name: '子一', parentId: 'p' },
        { id: 'z', name: '尾任务', order: 1 },
      ],
    });
    fireEvent.click(row('2'));
    // 折叠摘要 p
    useProjectStore.getState().updateProject((draft) => {
      const task = draft.tasks.find((t) => t.id === 'p');
      if (task) task.collapsed = true;
    }, '折叠');
    key('ArrowUp');
    // 1.1 被折叠隐藏，应直接跳到 1
    expect(useProjectStore.getState().selectedTaskId).toBe('p');
    key('ArrowDown');
    expect(useProjectStore.getState().selectedTaskId).toBe('z');
  });

  it('Ctrl+Z 撤销、Ctrl+Shift+Z 重做（含 Cmd 别名）', async () => {
    await setupThreeTasks();
    fireEvent.click(row('2'));
    key('Tab');
    expect(useProjectStore.getState().schedule?.byId['b']?.wbs).toBe('1.1');
    key('Z', mod);
    expect(useProjectStore.getState().schedule?.byId['b']?.wbs).toBe('2');
    key('Z', modShift);
    expect(useProjectStore.getState().schedule?.byId['b']?.wbs).toBe('1.1');
    // Cmd+Z（macOS）
    key('Z', meta);
    expect(useProjectStore.getState().schedule?.byId['b']?.wbs).toBe('2');
  });

  it('Ctrl+S 立即保存写回 IndexedDB', async () => {
    await setupThreeTasks();
    fireEvent.click(row('1'));
    key('F2');
    const input = screen.getByTestId('wbs-editor-name') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '强制保存' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    key('S', mod);
    const id = useProjectStore.getState().project?.id;
    await waitFor(async () => {
      const persisted = await projectRepository.get(id!);
      expect(persisted?.tasks[0]?.name).toBe('强制保存');
    });
  });

  it('Ctrl+C / Ctrl+V 复制粘贴子树', async () => {
    await setupEditor({
      tasks: [
        { id: 'p', name: '阶段' },
        { id: 'c1', name: '子一', parentId: 'p' },
        { id: 'z', name: '尾任务', order: 1 },
      ],
    });
    fireEvent.click(row('1'));
    key('C', mod);
    fireEvent.click(row('2'));
    key('V', mod);
    const tasks = useProjectStore.getState().project?.tasks ?? [];
    expect(tasks).toHaveLength(5);
    const pastedRoot = tasks.find((t) => t.id === useProjectStore.getState().selectedTaskId);
    expect(pastedRoot?.parentId).toBeNull();
    const indexZ = tasks.findIndex((t) => t.id === 'z');
    const indexPasted = tasks.findIndex((t) => t.id === pastedRoot?.id);
    expect(indexPasted).toBe(indexZ + 1);
    expect(pastedRoot?.name).toBe('阶段');
  });

  it('输入框聚焦时快捷键不触发编辑类操作', async () => {
    await setupThreeTasks();
    fireEvent.click(row('1'));
    key('F2');
    const input = screen.getByTestId('wbs-editor-name') as HTMLInputElement;
    // 焦点在输入框内：Tab 不降级、Delete 不删除（输入框内 Enter 为提交行为，见编辑用例）
    fireEvent.keyDown(input, { key: 'Tab' });
    fireEvent.keyDown(input, { key: 'Delete' });
    expect(screen.getByTestId('wbs-editor-name')).toBeTruthy();
    expect(useProjectStore.getState().project?.tasks).toHaveLength(3);
    expect(useProjectStore.getState().project?.tasks[1]?.parentId).toBeNull();
  });

  it('选中行切换后焦点仍在表格内（行点击后 Tab 生效）', async () => {
    await setupThreeTasks();
    fireEvent.click(row('1'));
    fireEvent.click(row('2'));
    key('Tab');
    expect(useProjectStore.getState().schedule?.byId['b']?.wbs).toBe('1.1');
  });
});

describe('状态栏（M3-4）', () => {
  it('渲染任务数/总工期/项目起止/关键任务数', async () => {
    await seedAndLoad({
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
    render(<StatusBar />);
    expect(screen.getByTestId('statusbar-tasks').textContent).toBe('任务 3');
    // 主链 5 天 + 汇合 1 天：01-05..01-09 与 01-12，共 6 个工作日
    expect(screen.getByTestId('statusbar-duration').textContent).toBe('总工期 6 工作日');
    expect(screen.getByTestId('statusbar-range').textContent).toBe('2026-01-05 → 2026-01-12');
    expect(screen.getByTestId('statusbar-critical').textContent).toBe('关键 2');
  });

  it('空项目显示占位', async () => {
    await seedAndLoad({ tasks: [] });
    render(<StatusBar />);
    expect(screen.getByTestId('statusbar-tasks').textContent).toBe('任务 0');
    expect(screen.getByTestId('statusbar-range').textContent).toBe('—');
  });
});

describe('空项目三步引导（M3-4）', () => {
  it('空项目显示引导与「添加第一个任务」按钮', async () => {
    await setupEditor({ tasks: [] });
    expect(screen.getByTestId('empty-guide')).toBeTruthy();
    const steps = screen.getByTestId('empty-guide-steps');
    expect(steps.children).toHaveLength(3);
    expect(steps.textContent).toContain('缩进');
  });

  it('点击「添加第一个任务」创建任务并选中', async () => {
    await setupEditor({ tasks: [] });
    fireEvent.click(screen.getByTestId('empty-add-task'));
    const tasks = useProjectStore.getState().project?.tasks ?? [];
    expect(tasks).toHaveLength(1);
    expect(tasks[0]?.name).toBe('新任务');
    expect(useProjectStore.getState().selectedTaskId).toBe(tasks[0]?.id);
    // 引导消失，表格出现
    expect(screen.queryByTestId('empty-guide')).toBeNull();
    expect(screen.getByTestId('wbs-table')).toBeTruthy();
  });
});

describe('多选态快捷键与工具栏（需求变更 12 / D-79）', () => {
  it('多选 Tab 作用于整组：3 行选 [2,3] 降级为一条历史，撤销一步恢复', async () => {
    await setupThreeTasks();
    fireEvent.click(row('2'));
    fireEvent.click(row('3'), { shiftKey: true });
    expect(useUiStore.getState().selectedTaskIds).toEqual(['b', 'c']);
    key('Tab');
    const schedule = useProjectStore.getState().schedule;
    expect(schedule?.byId['a']?.wbs).toBe('1');
    expect(schedule?.byId['b']?.wbs).toBe('1.1');
    expect(schedule?.byId['c']?.wbs).toBe('1.2');
    expect(useProjectStore.getState().history.undo).toHaveLength(1);
    expect(useProjectStore.getState().history.undo[0]?.label).toBe('批量降级');
    key('Z', mod); // 一步撤销
    expect(useProjectStore.getState().schedule?.byId['c']?.wbs).toBe('3');
  });

  it('多选 Shift+Tab 批量升级为一条历史（label「批量升级」）', async () => {
    await setupEditor({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'a1', name: '子一', parentId: 'a' },
        { id: 'a2', name: '子二', parentId: 'a', order: 1 },
      ],
    });
    fireEvent.click(row('1.1')); // 主选锚点 = a1
    fireEvent.click(row('1.2'), { shiftKey: true }); // 区选 [a1, a2]
    expect(useUiStore.getState().selectedTaskIds).toEqual(['a1', 'a2']);
    key('Tab', { shift: true });
    const schedule = useProjectStore.getState().schedule;
    expect(schedule?.byId['a1']?.wbs).toBe('2');
    expect(schedule?.byId['a2']?.wbs).toBe('3');
    expect(useProjectStore.getState().history.undo[0]?.label).toBe('批量升级');
    key('Z', mod);
    expect(useProjectStore.getState().schedule?.byId['a2']?.wbs).toBe('1.2');
  });

  it('单选（无多选）Tab 仍是单行降级（既有行为不回归）', async () => {
    await setupThreeTasks();
    fireEvent.click(row('2'));
    key('Tab');
    expect(useProjectStore.getState().schedule?.byId['b']?.wbs).toBe('1.1');
    expect(useProjectStore.getState().schedule?.byId['c']?.wbs).toBe('2');
    expect(useProjectStore.getState().history.undo[0]?.label).toBe('降级任务');
  });

  it('多选态 ↑↓ 移动主选并清多选', async () => {
    await setupThreeTasks();
    fireEvent.click(row('1'));
    fireEvent.click(row('3'), { shiftKey: true });
    expect(useUiStore.getState().selectedTaskIds).toHaveLength(3);
    key('ArrowDown'); // 主选（锚点 a）下移到 b
    expect(useProjectStore.getState().selectedTaskId).toBe('b');
    expect(useUiStore.getState().selectedTaskIds).toEqual([]);
  });

  it('工具栏「降级」多选态作用于整组，tooltip 标明行数', async () => {
    await setupThreeTasks();
    fireEvent.click(row('2'));
    fireEvent.click(row('3'), { shiftKey: true });
    const indentButton = screen.getByTestId('toolbar-indent');
    expect(indentButton.getAttribute('title')).toContain('选中的 2 行');
    fireEvent.click(indentButton);
    const schedule = useProjectStore.getState().schedule;
    expect(schedule?.byId['b']?.wbs).toBe('1.1');
    expect(schedule?.byId['c']?.wbs).toBe('1.2');
    expect(useProjectStore.getState().history.undo[0]?.label).toBe('批量降级');
  });

  it('状态栏多选态显示「已选 N 项」（按可见行计）', async () => {
    await seedAndLoad({
      tasks: [
        { id: 'p', name: '摘要' },
        { id: 'c1', name: '子一', parentId: 'p' },
        { id: 'z', name: '尾任务', order: 1 },
      ],
    });
    render(<StatusBar />);
    act(() => {
      useUiStore.getState().setSelectedTaskIds(['p', 'c1', 'z']);
    });
    // c1 可见 → 已选 3 项
    expect(screen.getByTestId('statusbar-selection').textContent).toBe('已选 3 项');
    act(() => {
      useProjectStore.getState().toggleCollapse('p'); // c1 折叠隐藏
    });
    // 只按可见行计：p、z → 已选 2 项
    expect(screen.getByTestId('statusbar-selection').textContent).toBe('已选 2 项');
    act(() => {
      useUiStore.getState().setSelectedTaskIds(['z']);
    });
    expect(screen.queryByTestId('statusbar-selection')).toBeNull();
  });

  it('多选不破坏主选语义：状态栏仍显示主选任务（左右同步不回归）', async () => {
    await setupThreeTasks();
    fireEvent.click(row('2'));
    fireEvent.click(row('3'), { shiftKey: true });
    expect(useUiStore.getState().selectedTaskIds).toEqual(['b', 'c']);
    // 主选保持锚点 b；甘特左右同步沿用 selectedTaskId（D-79 主选语义不变）
    expect(useProjectStore.getState().selectedTaskId).toBe('b');
  });
});

describe('依赖箭头删除（M5-3）', () => {
  it('选中依赖箭头后按 Delete 直接删除依赖（可撤销），不影响任务', async () => {
    await setupEditor({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
      ],
      deps: [{ predecessorId: 'a', successorId: 'b' }],
    });
    const depId = useProjectStore.getState().project?.dependencies[0]?.id;
    expect(depId).toBeTruthy();
    useUiStore.getState().selectDependency(depId!);
    key('Delete');
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(0);
    expect(useUiStore.getState().selectedDependencyId).toBeNull();
    expect(useProjectStore.getState().project?.tasks).toHaveLength(2);
    expect(useProjectStore.getState().history.undo[0]?.label).toBe('删除依赖');
    // 撤销恢复依赖
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(1);
  });

  it('未选中依赖时 Delete 仍删除任务', async () => {
    await setupThreeTasks();
    fireEvent.click(row('1'));
    key('Delete');
    expect(useProjectStore.getState().project?.tasks).toHaveLength(2);
  });
});
