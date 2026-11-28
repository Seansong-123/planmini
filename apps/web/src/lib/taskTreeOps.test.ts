import { describe, expect, it } from 'vitest';
import type { Task } from '@planmini/core';
import {
  childrenOf,
  collectSubtreeIds,
  computeDropPosition,
  copySubtree,
  indentTask,
  insertChild,
  insertSiblingAfter,
  maxSubtreeDepth,
  moveSubtree,
  outdentTask,
  pasteSubtree,
  removeSubtree,
  renumberOrders,
  taskDepth,
} from './taskTreeOps';

describe('computeDropPosition', () => {
  const rect = { top: 100, height: 32 };
  it('上 30% 为 before', () => {
    expect(computeDropPosition(103, rect)).toBe('before');
  });
  it('下 30% 为 after', () => {
    expect(computeDropPosition(129, rect)).toBe('after');
  });
  it('中间为 inside', () => {
    expect(computeDropPosition(116, rect)).toBe('inside');
  });
  it('高度为 0 时回退为 inside', () => {
    expect(computeDropPosition(0, { top: 0, height: 0 })).toBe('inside');
  });
  it('clientY 无法定位（NaN）时回退为 inside', () => {
    expect(computeDropPosition(Number.NaN, rect)).toBe('inside');
  });
});

let seq = 0;
function task(over: Partial<Task> & { id: string }): Task {
  seq++;
  return {
    parentId: null,
    order: over.order ?? seq - 1,
    name: over.name ?? over.id,
    type: 'task',
    duration: 1,
    constraint: { type: 'ASAP' },
    progress: 0,
    owner: '',
    notes: '',
    ...over,
  };
}

/** 构造树：specs 顺序即数组顺序 */
function makeTasks(specs: Array<Partial<Task> & { id: string }>): Task[] {
  return specs.map((spec) => task(spec));
}

describe('insertSiblingAfter / insertChild', () => {
  it('插入到目标同级之后并重编号', () => {
    const tasks = makeTasks([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    const next = insertSiblingAfter(tasks, 'a', task({ id: 'x' }));
    expect(next.map((t) => t.id)).toEqual(['a', 'x', 'b', 'c']);
    expect(next.find((t) => t.id === 'x')?.order).toBe(1);
    expect(next.find((t) => t.id === 'b')?.order).toBe(2);
  });

  it('afterId 为 null 时追加到根级末尾', () => {
    const tasks = makeTasks([{ id: 'a' }, { id: 'b', parentId: 'a' }]);
    const next = insertSiblingAfter(tasks, null, task({ id: 'x' }));
    expect(next.map((t) => t.id)).toEqual(['a', 'b', 'x']);
    expect(next.find((t) => t.id === 'x')?.parentId).toBeNull();
  });

  it('insertChild 追加为最后一个子任务', () => {
    const tasks = makeTasks([
      { id: 'p' },
      { id: 'c1', parentId: 'p' },
      { id: 'c2', parentId: 'p' },
    ]);
    const next = insertChild(tasks, 'p', task({ id: 'x' }));
    expect(childrenOf(next, 'p').map((t) => t.id)).toEqual(['c1', 'c2', 'x']);
    expect(next.find((t) => t.id === 'x')?.parentId).toBe('p');
  });

  it('insertChild 对无子任务的父节点插入为第一个孩子', () => {
    const tasks = makeTasks([{ id: 'p' }, { id: 'q' }]);
    const next = insertChild(tasks, 'p', task({ id: 'x' }));
    expect(childrenOf(next, 'p').map((t) => t.id)).toEqual(['x']);
    expect(childrenOf(next, null).map((t) => t.id)).toEqual(['p', 'q']);
  });
});

describe('层级深度', () => {
  it('taskDepth 根级为 1，逐级递增', () => {
    const tasks = makeTasks([{ id: 'a' }, { id: 'b', parentId: 'a' }, { id: 'c', parentId: 'b' }]);
    expect(taskDepth(tasks, 'a')).toBe(1);
    expect(taskDepth(tasks, 'b')).toBe(2);
    expect(taskDepth(tasks, 'c')).toBe(3);
    expect(maxSubtreeDepth(tasks, 'a')).toBe(3);
    expect(maxSubtreeDepth(tasks, 'b')).toBe(2);
    expect(maxSubtreeDepth(tasks, 'c')).toBe(1);
  });
});

describe('indent / outdent', () => {
  const tree = (): Task[] => makeTasks([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);

  it('Tab 降级：第 2 个任务成为第 1 个的子节点，WBS 变 1/1.1/2', () => {
    const result = indentTask(tree(), 'b');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(result.value.find((t) => t.id === 'b')?.parentId).toBe('a');
    expect(result.value.find((t) => t.id === 'b')?.order).toBe(0);
    expect(result.value.find((t) => t.id === 'c')?.parentId).toBeNull();
  });

  it('首个任务不能降级', () => {
    expect(indentTask(tree(), 'a')).toEqual({ ok: false, error: '第一个任务不能降级' });
  });

  it('超过 10 层禁止降级（子树最深处超过上限）', () => {
    // 链 a1..a8（第 8 层）；a9、sib 为第 9 层，各带一个第 10 层孩子；
    // sib 降级会使其孩子到第 11 层 → 禁止
    const specs: Array<Partial<Task> & { id: string }> = [{ id: 'a1' }];
    for (let i = 2; i <= 8; i++) {
      specs.push({ id: `a${i}`, parentId: `a${i - 1}` });
    }
    specs.push({ id: 'a9', parentId: 'a8' });
    specs.push({ id: 'a10', parentId: 'a9' });
    specs.push({ id: 'sib', parentId: 'a8' });
    specs.push({ id: 'sib-c', parentId: 'sib' });
    const tasks = makeTasks(specs);
    expect(taskDepth(tasks, 'sib')).toBe(9);
    expect(taskDepth(tasks, 'sib-c')).toBe(10);
    const result = indentTask(tasks, 'sib');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('10');
  });

  it('子树整体降级校验最深节点（第 10 层边界允许）', () => {
    // 链 a1..a8；pad、sib 同为第 9 层；sib（叶子）降级 → 第 10 层，允许
    const specs: Array<Partial<Task> & { id: string }> = [{ id: 'a1' }];
    for (let i = 2; i <= 8; i++) {
      specs.push({ id: `a${i}`, parentId: `a${i - 1}` });
    }
    specs.push({ id: 'pad', parentId: 'a8' });
    specs.push({ id: 'sib', parentId: 'a8' });
    const tasks = makeTasks(specs);
    const result = indentTask(tasks, 'sib');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(taskDepth(result.value, 'sib')).toBe(10);
  });

  it('Shift+Tab 升级：插到父节点之后', () => {
    const tasks = makeTasks([{ id: 'a' }, { id: 'b', parentId: 'a' }, { id: 'c', parentId: 'a' }]);
    const result = outdentTask(tasks, 'b');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(result.value.find((t) => t.id === 'b')?.parentId).toBeNull();
    expect(result.value.find((t) => t.id === 'c')?.parentId).toBe('a');
  });

  it('根级任务不能升级', () => {
    expect(outdentTask(tree(), 'a')).toEqual({ ok: false, error: '已经是顶级任务' });
  });

  it('降级后再升级恢复原结构', () => {
    const original = tree();
    const indented = indentTask(original, 'b');
    if (!indented.ok) throw new Error('降级失败');
    const restored = outdentTask(indented.value, 'b');
    if (!restored.ok) throw new Error('升级失败');
    const normalize = (list: Task[]): Array<[string, string | null, number]> =>
      list.map((t) => [t.id, t.parentId, t.order]);
    // 测试工厂的全局 seq 使 order 非连续，先规范化再比较
    expect(normalize(restored.value)).toEqual(normalize(renumberOrders(original)));
  });
});

describe('删除子树', () => {
  it('级联收集并删除后代', () => {
    const tasks = makeTasks([
      { id: 'a' },
      { id: 'b', parentId: 'a' },
      { id: 'c', parentId: 'b' },
      { id: 'd' },
    ]);
    expect(collectSubtreeIds(tasks, 'a')).toEqual(['a', 'b', 'c']);
    const result = removeSubtree(tasks, 'a');
    expect(result.tasks.map((t) => t.id)).toEqual(['d']);
    expect(result.removedIds).toEqual(['a', 'b', 'c']);
  });
});

describe('拖拽移动', () => {
  it('放到目标行之前', () => {
    const tasks = makeTasks([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    const result = moveSubtree(tasks, 'c', 'a', 'before');
    if (!result.ok) throw new Error(result.error);
    expect(result.value.map((t) => t.id)).toEqual(['c', 'a', 'b']);
  });

  it('放到目标行之后', () => {
    const tasks = makeTasks([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    const result = moveSubtree(tasks, 'a', 'b', 'after');
    if (!result.ok) throw new Error(result.error);
    expect(result.value.map((t) => t.id)).toEqual(['b', 'a', 'c']);
  });

  it('放到目标内部成为最后一个子任务', () => {
    const tasks = makeTasks([{ id: 'p' }, { id: 'c1', parentId: 'p' }, { id: 'x' }]);
    const result = moveSubtree(tasks, 'x', 'p', 'inside');
    if (!result.ok) throw new Error(result.error);
    expect(childrenOf(result.value, 'p').map((t) => t.id)).toEqual(['c1', 'x']);
  });

  it('不能移动到自己的后代', () => {
    const tasks = makeTasks([{ id: 'a' }, { id: 'b', parentId: 'a' }]);
    expect(moveSubtree(tasks, 'a', 'b', 'inside').ok).toBe(false);
    expect(moveSubtree(tasks, 'a', 'b', 'before').ok).toBe(false);
  });

  it('不能移动到自身', () => {
    const tasks = makeTasks([{ id: 'a' }]);
    expect(moveSubtree(tasks, 'a', 'a', 'inside').ok).toBe(false);
  });

  it('移动子树超过 10 层禁止', () => {
    const specs: Array<Partial<Task> & { id: string }> = [{ id: 'top' }];
    for (let i = 2; i <= 9; i++) {
      specs.push({ id: `n${i}`, parentId: i === 2 ? 'top' : `n${i - 1}` });
    }
    // top 链深 9；把根级 deep(自带 2 层子树) inside n9 会到 11 层
    specs.push({ id: 'deep' });
    specs.push({ id: 'deep-child', parentId: 'deep' });
    const tasks = makeTasks(specs);
    expect(taskDepth(tasks, 'n9')).toBe(9);
    const result = moveSubtree(tasks, 'deep', 'n9', 'inside');
    expect(result.ok).toBe(false);
  });
});

describe('复制与粘贴', () => {
  const tasks = makeTasks([
    { id: 'a' },
    { id: 'a1', parentId: 'a' },
    { id: 'a2', parentId: 'a' },
    { id: 'b' },
  ]);
  const deps = [
    { id: 'd1', predecessorId: 'a1', successorId: 'a2', type: 'FS' as const, lag: 0 }, // 子树内保留
    { id: 'd2', predecessorId: 'a', successorId: 'b', type: 'FS' as const, lag: 0 }, // 跨边界丢弃
    { id: 'd3', predecessorId: 'b', successorId: 'a', type: 'FS' as const, lag: 0 }, // 跨边界丢弃
  ];

  it('copySubtree 深拷贝保留结构', () => {
    const clipboard = copySubtree(tasks, 'a');
    if (!clipboard) throw new Error('copy 失败');
    expect(clipboard.map((t) => t.id)).toEqual(['a', 'a1', 'a2']);
    clipboard[0]!.name = '修改后';
    expect(tasks.find((t) => t.id === 'a')?.name).not.toBe('修改后');
  });

  it('pasteSubtree 分配新 ID、粘贴为同级、保留子树内依赖', () => {
    const clipboard = copySubtree(tasks, 'a')!;
    const result = pasteSubtree(tasks, deps, clipboard, 'b', () => `id${Math.random()}`);
    if (!result) throw new Error('paste 失败');
    expect(result.droppedDependencies).toBe(2);
    const pastedRoot = result.tasks.find((t) => t.id === result.pastedRootId);
    expect(pastedRoot?.parentId).toBeNull();
    const indexB = result.tasks.findIndex((t) => t.id === 'b');
    const indexPasted = result.tasks.findIndex((t) => t.id === result.pastedRootId);
    expect(indexPasted).toBe(indexB + 1);
    // 子树内依赖被重映射到新 ID
    const originalIds = new Set(tasks.map((t) => t.id));
    const pastedIds = new Set(result.tasks.filter((t) => !originalIds.has(t.id)).map((t) => t.id));
    const mapped = result.dependencies.filter((dep) => !['d1', 'd2', 'd3'].includes(dep.id));
    expect(mapped).toHaveLength(1);
    expect(pastedIds.has(mapped[0]!.predecessorId)).toBe(true);
    expect(pastedIds.has(mapped[0]!.successorId)).toBe(true);
  });

  it('粘贴到无选中时追加到根级末尾', () => {
    const clipboard = copySubtree(tasks, 'a')!;
    const result = pasteSubtree(tasks, deps, clipboard, null, () => `id${Math.random()}`);
    if (!result) throw new Error('paste 失败');
    const indexB = result.tasks.findIndex((t) => t.id === 'b');
    const indexPastedRoot = result.tasks.findIndex((t) => t.id === result.pastedRootId);
    expect(indexPastedRoot).toBe(indexB + 1);
    expect(result.tasks[indexPastedRoot]?.parentId).toBeNull();
  });

  it('复制粘贴保留 flagged 手动标记（需求变更 2 / D-68）', () => {
    const flaggedTasks: Task[] = tasks.map((t) => (t.id === 'a' ? { ...t, flagged: true } : t));
    const clipboard = copySubtree(flaggedTasks, 'a')!;
    expect(clipboard.find((t) => t.id === 'a')?.flagged).toBe(true);
    const result = pasteSubtree(flaggedTasks, deps, clipboard, 'b', () => `id${Math.random()}`);
    if (!result) throw new Error('paste 失败');
    const pastedRoot = result.tasks.find((t) => t.id === result.pastedRootId);
    expect(pastedRoot?.flagged).toBe(true);
    // 未标记的任务粘贴后仍无 flagged
    const pastedChild = result.tasks.find(
      (t) => t.id !== result.pastedRootId && t.parentId !== null && t.flagged !== undefined,
    );
    expect(pastedChild).toBeUndefined();
  });
});
