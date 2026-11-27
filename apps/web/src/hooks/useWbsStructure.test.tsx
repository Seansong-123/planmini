import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectRepository } from '../db/projectRepository';
import { WbsEditor } from '../components/wbs/WbsEditor';
import { resetProjectStoreForTests, useProjectStore } from '../store/projectStore';
import { resetUiStoreForTests, useUiStore } from '../store/uiStore';
import { resetClipboardForTests, getClipboard } from '../store/clipboard';
import { seedAndLoad } from '../test-helpers/projects';
import { useWbsStructure } from './useWbsStructure';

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

function actCall<T>(fn: () => T): T {
  let value!: T;
  act(() => {
    value = fn();
  });
  return value;
}

async function load(spec: Parameters<typeof seedAndLoad>[0]): Promise<void> {
  await seedAndLoad(spec);
}

describe('useWbsStructure 新增', () => {
  it('addTaskAfter 在选中行后插入「新任务」工期 1 并选中', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
      ],
    });
    useProjectStore.getState().selectTask('a');
    const { result } = renderHook(() => useWbsStructure());
    const newId = actCall(() => result.current.addTaskAfter('a'));
    expect(newId).not.toBeNull();
    const tasks = useProjectStore.getState().project?.tasks ?? [];
    expect(tasks.map((t) => t.id)).toEqual(['a', newId, 'b']);
    const inserted = tasks.find((t) => t.id === newId);
    expect(inserted?.name).toBe('新任务');
    expect(inserted?.duration).toBe(1);
    expect(inserted?.parentId).toBeNull();
    expect(useProjectStore.getState().selectedTaskId).toBe(newId);
  });

  it('addChild 成为最后一个子任务并自动展开折叠的父节点', async () => {
    await load({
      tasks: [
        { id: 'p', name: '摘要', collapsed: true },
        { id: 'c1', name: '子一', parentId: 'p' },
      ],
    });
    const { result } = renderHook(() => useWbsStructure());
    const newId = actCall(() => result.current.addChild('p'));
    const tasks = useProjectStore.getState().project?.tasks ?? [];
    const inserted = tasks.find((t) => t.id === newId);
    expect(inserted?.parentId).toBe('p');
    expect(tasks.find((t) => t.id === 'p')?.collapsed).toBe(false);
    expect(useProjectStore.getState().selectedTaskId).toBe(newId);
  });

  it('addMilestone：类型里程碑工期 0', async () => {
    await load({ tasks: [{ id: 'a', name: '任务一' }] });
    const { result } = renderHook(() => useWbsStructure());
    const newId = actCall(() => result.current.addTaskAfter('a', 'milestone'));
    const inserted = useProjectStore
      .getState()
      .project?.tasks.find((t) => t.id === newId);
    expect(inserted?.type).toBe('milestone');
    expect(inserted?.duration).toBe(0);
  });
});

describe('useWbsStructure 删除', () => {
  it('级联删除子任务并清理相关依赖，选中相邻任务', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 's', name: '摘要', order: 1 },
        { id: 'c1', name: '子一', parentId: 's' },
        { id: 'c2', name: '子二', parentId: 's', order: 1 },
        { id: 'z', name: '尾任务', order: 2 },
      ],
      deps: [
        { predecessorId: 'a', successorId: 'c1' },
        { predecessorId: 'c2', successorId: 'z' },
      ],
    });
    useProjectStore.getState().selectTask('s');
    const { result } = renderHook(() => useWbsStructure());
    act(() => result.current.deleteTask('s'));
    const state = useProjectStore.getState();
    expect(state.project?.tasks.map((t) => t.id)).toEqual(['a', 'z']);
    expect(state.project?.dependencies).toEqual([]);
    expect(state.selectedTaskId).toBe('z');
  });

  it('删除中间行后选中下一行', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
        { id: 'c', name: '任务三', order: 2 },
      ],
    });
    useProjectStore.getState().selectTask('b');
    const { result } = renderHook(() => useWbsStructure());
    act(() => result.current.deleteTask('b'));
    expect(useProjectStore.getState().selectedTaskId).toBe('c');
  });
});

describe('useWbsStructure 升级/降级', () => {
  it('indent：WBS 1/1/1 → 1/1.1/2（验收场景）', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
        { id: 'c', name: '任务三', order: 2 },
      ],
    });
    useProjectStore.getState().selectTask('b');
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.indent('b'))).toBe(true);
    const schedule = useProjectStore.getState().schedule;
    expect(schedule?.byId['a']?.wbs).toBe('1');
    expect(schedule?.byId['b']?.wbs).toBe('1.1');
    expect(schedule?.byId['c']?.wbs).toBe('2');
  });

  it('outdent：恢复为根级并插到原父节点之后', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', parentId: 'a' },
        { id: 'c', name: '任务三', parentId: 'a', order: 1 },
      ],
    });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.outdent('b'))).toBe(true);
    const schedule = useProjectStore.getState().schedule;
    expect(schedule?.byId['b']?.wbs).toBe('2');
    expect(schedule?.byId['c']?.wbs).toBe('1.1');
  });

  it('首行降级失败并提示，不写入', async () => {
    await load({ tasks: [{ id: 'a', name: '任务一' }] });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.indent('a'))).toBe(false);
    expect(useUiStore.getState().notice).toBe('第一个任务不能降级');
    expect(useProjectStore.getState().project?.tasks).toHaveLength(1);
  });
});

describe('useWbsStructure 拖拽移动', () => {
  it('moveByDrag 落到目标内部成为子任务', async () => {
    await load({
      tasks: [
        { id: 'p', name: '父' },
        { id: 'x', name: '游离', order: 1 },
      ],
    });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.moveByDrag('x', 'p', 'inside'))).toBe(true);
    const tasks = useProjectStore.getState().project?.tasks ?? [];
    expect(tasks.find((t) => t.id === 'x')?.parentId).toBe('p');
  });

  it('移动到自己的后代被拒绝并提示', async () => {
    await load({
      tasks: [
        { id: 'a', name: '父' },
        { id: 'b', name: '子', parentId: 'a' },
      ],
    });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.moveByDrag('a', 'b', 'inside'))).toBe(false);
    expect(useUiStore.getState().notice).toBe('不能移动到自己的子任务');
  });
});

describe('useWbsStructure 复制粘贴', () => {
  it('复制子树粘贴为同级：新 ID、结构一致、子树内依赖保留', async () => {
    await load({
      tasks: [
        { id: 'a', name: '阶段' },
        { id: 'a1', name: '子一', parentId: 'a' },
        { id: 'a2', name: '子二', parentId: 'a', order: 1 },
        { id: 'b', name: '任务B', order: 1 },
      ],
      deps: [{ predecessorId: 'a1', successorId: 'a2' }],
    });
    const { result } = renderHook(() => useWbsStructure());
    useProjectStore.getState().selectTask('a');
    expect(actCall(() => result.current.copyTask('a'))).toBe(true);
    expect(getClipboard()).toHaveLength(3);
    expect(actCall(() => result.current.pasteTask('b'))).toBe(true);
    const state = useProjectStore.getState();
    const tasks = state.project?.tasks ?? [];
    expect(tasks).toHaveLength(7);
    const pastedRoot = tasks.find((t) => t.id === state.selectedTaskId);
    expect(pastedRoot?.parentId).toBeNull();
    // 子树内依赖被复制到新 ID 上
    const originalIds = new Set(['a', 'a1', 'a2', 'b']);
    const copiedDeps = (state.project?.dependencies ?? []).filter(
      (dep) => !originalIds.has(dep.predecessorId) && !originalIds.has(dep.successorId),
    );
    expect(copiedDeps).toHaveLength(1);
    expect(useUiStore.getState().notice).toBeNull();
  });

  it('粘贴含跨边界依赖时丢弃并提示', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务A' },
        { id: 'b', name: '任务B', order: 1 },
      ],
      deps: [{ predecessorId: 'a', successorId: 'b' }],
    });
    const { result } = renderHook(() => useWbsStructure());
    act(() => result.current.copyTask('a'));
    act(() => result.current.pasteTask('b'));
    expect(useUiStore.getState().notice).toBe('已丢弃 1 条指向子树外的依赖');
    // 原依赖不受影响
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(1);
  });

  it('未复制直接粘贴返回 false', async () => {
    await load({ tasks: [{ id: 'a', name: '任务A' }] });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.pasteTask('a'))).toBe(false);
  });
});

describe('结构操作可撤销', () => {
  it('降级后撤销恢复，重做再现', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
      ],
    });
    const { result } = renderHook(() => useWbsStructure());
    act(() => result.current.indent('b'));
    act(() => useProjectStore.getState().undo());
    expect(useProjectStore.getState().project?.tasks[1]?.parentId).toBeNull();
    act(() => useProjectStore.getState().redo());
    expect(useProjectStore.getState().project?.tasks[1]?.parentId).toBe('a');
  });
});

describe('WbsEditor 工具栏与删除确认弹窗', () => {
  async function setupEditor(spec: Parameters<typeof seedAndLoad>[0]): Promise<void> {
    await load(spec);
    render(<WbsEditor />);
  }

  it('工具栏「+任务」在选中行后插入新行', async () => {
    await setupEditor({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
      ],
    });
    fireEvent.click(screen.getByTestId('wbs-row-1'));
    fireEvent.click(screen.getByTestId('toolbar-add-task'));
    const state = useProjectStore.getState();
    expect(state.project?.tasks).toHaveLength(3);
    expect(state.selectedTaskId).not.toBe('a');
  });

  it('删除摘要任务弹出确认「将同时删除 N 个子任务」，确认后级联删除', async () => {
    await setupEditor({
      tasks: [
        { id: 's', name: '摘要' },
        { id: 'c1', name: '子一', parentId: 's' },
        { id: 'c2', name: '子二', parentId: 's', order: 1 },
      ],
    });
    fireEvent.click(screen.getByTestId('wbs-row-1'));
    fireEvent.click(screen.getByTestId('toolbar-delete'));
    expect(screen.getByTestId('delete-confirm-text').textContent).toContain('2 个子任务');
    fireEvent.click(screen.getByTestId('delete-cancel'));
    expect(useProjectStore.getState().project?.tasks).toHaveLength(3);
    fireEvent.click(screen.getByTestId('toolbar-delete'));
    fireEvent.click(screen.getByTestId('delete-confirm'));
    expect(useProjectStore.getState().project?.tasks).toHaveLength(0);
  });

  it('删除叶子任务直接确认文案无子任务数', async () => {
    await setupEditor({ tasks: [{ id: 'a', name: '任务一' }] });
    fireEvent.click(screen.getByTestId('wbs-row-1'));
    fireEvent.click(screen.getByTestId('toolbar-delete'));
    expect(screen.getByTestId('delete-confirm-text').textContent).toBe('确定删除「任务一」吗？');
    fireEvent.click(screen.getByTestId('delete-confirm'));
    expect(useProjectStore.getState().project?.tasks).toHaveLength(0);
  });
});
