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
    const inserted = useProjectStore.getState().project?.tasks.find((t) => t.id === newId);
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

describe('useWbsStructure 批量升降级（需求变更 12 / D-79）', () => {
  it('indentBatch：3 行选 [2,3] 连续降级 → 1/1.1/1.2，一次操作一条历史', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
        { id: 'c', name: '任务三', order: 2 },
      ],
    });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.indentBatch(['b', 'c']))).toBe(true);
    const schedule = useProjectStore.getState().schedule;
    expect(schedule?.byId['a']?.wbs).toBe('1');
    expect(schedule?.byId['b']?.wbs).toBe('1.1');
    expect(schedule?.byId['c']?.wbs).toBe('1.2');
    // 一次操作一条历史，label「批量降级」
    expect(useProjectStore.getState().history.undo).toHaveLength(1);
    expect(useProjectStore.getState().history.undo[0]?.label).toBe('批量降级');
    // 撤销一步恢复原结构
    act(() => useProjectStore.getState().undo());
    expect(useProjectStore.getState().schedule?.byId['c']?.wbs).toBe('3');
    // 重做再现
    act(() => useProjectStore.getState().redo());
    expect(useProjectStore.getState().schedule?.byId['c']?.wbs).toBe('1.2');
  });

  it('outdentBatch：同父两行提升保持相对顺序，label「批量升级」可一步撤销', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'a1', name: '子一', parentId: 'a' },
        { id: 'a2', name: '子二', parentId: 'a', order: 1 },
      ],
    });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.outdentBatch(['a1', 'a2']))).toBe(true);
    const schedule = useProjectStore.getState().schedule;
    expect(schedule?.byId['a1']?.wbs).toBe('2');
    expect(schedule?.byId['a2']?.wbs).toBe('3');
    expect(useProjectStore.getState().history.undo[0]?.label).toBe('批量升级');
    act(() => useProjectStore.getState().undo());
    expect(useProjectStore.getState().schedule?.byId['a2']?.wbs).toBe('1.2');
  });

  it('含摘要子树的批量升级：摘要及后代整体提升', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 's', name: '摘要', parentId: 'a' },
        { id: 's1', name: '子任务', parentId: 's' },
        { id: 'a2', name: '尾任务', parentId: 'a', order: 1 },
      ],
    });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.outdentBatch(['s', 'a2']))).toBe(true);
    const schedule = useProjectStore.getState().schedule;
    expect(schedule?.byId['s']?.wbs).toBe('2');
    expect(schedule?.byId['s1']?.wbs).toBe('2.1');
    expect(schedule?.byId['a2']?.wbs).toBe('3');
  });

  it('批量降级超 10 层：整批拒绝并提示，不写入', async () => {
    // 链 c1..c8（c8 第 8 层）；pad/x/y 为 c8 子行（第 9 层）；x1 第 10 层；
    // 块 [x, y] 整体降一级后 x1 到第 11 层 → 整批拒绝
    const tasks: Array<{ id: string; name?: string; parentId?: string; order?: number }> = [
      { id: 'c1' },
      { id: 'pad', parentId: 'c8' },
      { id: 'x', parentId: 'c8', order: 1 },
      { id: 'x1', parentId: 'x' },
      { id: 'y', parentId: 'c8', order: 2 },
    ];
    for (let i = 2; i <= 8; i++) tasks.splice(i - 1, 0, { id: `c${i}`, parentId: `c${i - 1}` });
    await load({ tasks: tasks.map((s) => ({ name: s.id, ...s })) });
    const { result } = renderHook(() => useWbsStructure());
    const wbsBeforeX1 = useProjectStore.getState().schedule?.byId['x1']?.wbs;
    const wbsBeforeX = useProjectStore.getState().schedule?.byId['x']?.wbs;
    // x1 应在第 10 层（编码含 10 段）
    expect(wbsBeforeX1?.split('.')).toHaveLength(10);
    expect(actCall(() => result.current.indentBatch(['x', 'y']))).toBe(false);
    expect(useUiStore.getState().notice).toBe('批量降级后超过最大层级 10');
    expect(useProjectStore.getState().schedule?.byId['x1']?.wbs).toBe(wbsBeforeX1);
    expect(useProjectStore.getState().schedule?.byId['x']?.wbs).toBe(wbsBeforeX);
    expect(useProjectStore.getState().history.undo).toHaveLength(0);
  });

  it('批量降级块首为根级首行：整批拒绝并提示，不写入', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
      ],
    });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.indentBatch(['a', 'b']))).toBe(false);
    expect(useUiStore.getState().notice).toBe('批量降级被拒绝：首个选中行前没有同级任务');
    expect(useProjectStore.getState().schedule?.byId['b']?.wbs).toBe('2');
  });

  it('批量升级含根级任务：整批拒绝并提示，不写入', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'a1', name: '子任务', parentId: 'a' },
        { id: 'b', name: '任务二', order: 1 },
      ],
    });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.outdentBatch(['a1', 'b']))).toBe(false);
    expect(useUiStore.getState().notice).toBe('批量升级被拒绝：选中包含顶级任务');
    expect(useProjectStore.getState().schedule?.byId['a1']?.wbs).toBe('1.1');
    expect(useProjectStore.getState().history.undo).toHaveLength(0);
  });

  it('批量操作后选中集与主选跟随原任务 id 不变', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
        { id: 'c', name: '任务三', order: 2 },
      ],
    });
    useProjectStore.getState().selectTask('b');
    useUiStore.getState().setSelectedTaskIds(['b', 'c']);
    const { result } = renderHook(() => useWbsStructure());
    actCall(() => result.current.indentBatch(['b', 'c']));
    // 任务 id 稳定：主选与多选集原样保留，WBS 编码已刷新
    expect(useProjectStore.getState().selectedTaskId).toBe('b');
    expect(useUiStore.getState().selectedTaskIds).toEqual(['b', 'c']);
    expect(useProjectStore.getState().schedule?.byId['b']?.wbs).toBe('1.1');
  });
});

describe('useWbsStructure 摘要端点依赖守卫（D-85 缺口修复）', () => {
  /** a 携带前置依赖（x→a）；把别的行降级/加子/移入 a 会让 a 变摘要 → 必须整批拒绝 */
  it('indent：前一任务带依赖将被变摘要，拒绝写入并提示', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
        { id: 'x', name: '上游', order: 2 },
      ],
      deps: [{ predecessorId: 'x', successorId: 'a' }],
    });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.indent('b'))).toBe(false);
    expect(useUiStore.getState().notice).toContain('降级被拒绝');
    expect(useUiStore.getState().notice).toContain('任务一');
    expect(useProjectStore.getState().schedule?.byId['b']?.wbs).toBe('2');
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(1);
    expect(useProjectStore.getState().history.undo).toHaveLength(0);
  });

  it('indent：依赖不触及新摘要任务时降级成功（正向对照）', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
        { id: 'x', name: '下游', order: 2 },
      ],
      deps: [{ predecessorId: 'b', successorId: 'x' }],
    });
    const { result } = renderHook(() => useWbsStructure());
    // a 变摘要但 b→x 与 a 无关，降级放行
    expect(actCall(() => result.current.indent('b'))).toBe(true);
    expect(useProjectStore.getState().schedule?.byId['b']?.wbs).toBe('1.1');
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(1);
  });

  it('indentBatch：块顶前一任务带依赖被变摘要，整批拒绝', async () => {
    await load({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
        { id: 'c', name: '任务三', order: 2 },
      ],
      deps: [{ predecessorId: 'a', successorId: 'c' }],
    });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.indentBatch(['b', 'c']))).toBe(false);
    expect(useUiStore.getState().notice).toContain('批量降级被拒绝');
    expect(useProjectStore.getState().schedule?.byId['c']?.wbs).toBe('3');
    expect(useProjectStore.getState().history.undo).toHaveLength(0);
  });

  it('addChild：父任务带依赖时拒绝新增子任务', async () => {
    await load({
      tasks: [
        { id: 'p', name: '父任务' },
        { id: 'x', name: '下游', order: 1 },
      ],
      deps: [{ predecessorId: 'p', successorId: 'x' }],
    });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.addChild('p'))).toBeNull();
    expect(useUiStore.getState().notice).toContain('新增子任务被拒绝');
    expect(useProjectStore.getState().project?.tasks).toHaveLength(2);
  });

  it('moveByDrag：拖入的目标带依赖被变摘要，拒绝移动', async () => {
    await load({
      tasks: [
        { id: 'p', name: '父' },
        { id: 'x', name: '游离', order: 1 },
        { id: 'z', name: '上游', order: 2 },
      ],
      deps: [{ predecessorId: 'z', successorId: 'p' }],
    });
    const { result } = renderHook(() => useWbsStructure());
    expect(actCall(() => result.current.moveByDrag('x', 'p', 'inside'))).toBe(false);
    expect(useUiStore.getState().notice).toContain('移动被拒绝');
    const tasks = useProjectStore.getState().project?.tasks ?? [];
    expect(tasks.find((t) => t.id === 'x')?.parentId).toBeNull();
  });

  it('paste：剪贴板子树内含摘要端点依赖时拒绝写入（坏数据经导入可存在）', async () => {
    // 摘要 a 上挂内部依赖 a→a2（只有导入坏数据才可能出现；seed 直写 DB 模拟）
    await load({
      tasks: [
        { id: 'a', name: '阶段' },
        { id: 'a1', name: '子一', parentId: 'a' },
        { id: 'a2', name: '子二', parentId: 'a', order: 1 },
        { id: 'b', name: '目标行', order: 1 },
      ],
      deps: [{ predecessorId: 'a', successorId: 'a2' }],
    });
    const { result } = renderHook(() => useWbsStructure());
    actCall(() => result.current.copyTask('a'));
    expect(actCall(() => result.current.pasteTask('b'))).toBe(false);
    expect(useUiStore.getState().notice).toContain('粘贴被拒绝');
    expect(useProjectStore.getState().project?.tasks).toHaveLength(4);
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

  it('删除叶子任务无二次确认直接删除（主文档 2.3.2）', async () => {
    await setupEditor({ tasks: [{ id: 'a', name: '任务一' }] });
    fireEvent.click(screen.getByTestId('wbs-row-1'));
    fireEvent.click(screen.getByTestId('toolbar-delete'));
    // 叶子任务无子任务，直接删除不弹确认
    expect(screen.queryByTestId('delete-confirm-text')).toBeNull();
    expect(useProjectStore.getState().project?.tasks).toHaveLength(0);
  });
});
