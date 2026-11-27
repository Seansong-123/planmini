/**
 * 任务树与 WBS 编码测试（主文档 12.2 M1-3）。
 */
import { describe, expect, it } from 'vitest';
import { buildTree, computeWbsCodes, flattenPreOrder, getDescendantIds } from './tree';
import { makeTask } from './testing';
import type { Task } from './types';

function sampleTasks(): Task[] {
  return [
    makeTask({ id: 't1', order: 0 }),
    makeTask({ id: 't1-1', parentId: 't1', order: 0 }),
    makeTask({ id: 't1-2', parentId: 't1', order: 1 }),
    makeTask({ id: 't1-2-1', parentId: 't1-2', order: 0 }),
    makeTask({ id: 't2', order: 1 }),
    makeTask({ id: 't2-1', parentId: 't2', order: 0 }),
  ];
}

describe('buildTree', () => {
  it('按 parentId 分组、按 order 排序构建树', () => {
    const tree = buildTree(sampleTasks());
    expect(tree.map((node) => node.task.id)).toEqual(['t1', 't2']);
    expect(tree[0]?.children.map((n) => n.task.id)).toEqual(['t1-1', 't1-2']);
    const t12 = tree[0]?.children[1];
    expect(t12?.children.map((n) => n.task.id)).toEqual(['t1-2-1']);
  });

  it('根级节点 level=0，子节点逐层加一', () => {
    const tree = buildTree(sampleTasks());
    expect(tree[0]?.level).toBe(0);
    expect(tree[0]?.children[0]?.level).toBe(1);
    expect(tree[0]?.children[1]?.children[0]?.level).toBe(2);
  });

  it('空任务列表返回空树', () => {
    expect(buildTree([])).toEqual([]);
  });

  it('parentId 指向不存在任务时按根级处理（校验层负责报错）', () => {
    const tasks = [makeTask({ id: 'a' }), makeTask({ id: 'b', parentId: 'ghost', order: 1 })];
    const tree = buildTree(tasks);
    expect(tree.map((n) => n.task.id)).toEqual(['a', 'b']);
  });

  it('同层乱序输入按 order 排序', () => {
    const tasks = [
      makeTask({ id: 'b', order: 1 }),
      makeTask({ id: 'a', order: 0 }),
      makeTask({ id: 'c', order: 2 }),
    ];
    const tree = buildTree(tasks);
    expect(tree.map((n) => n.task.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('flattenPreOrder', () => {
  it('先序展开：父在前、子随其后、再进入下一个根', () => {
    const flat = flattenPreOrder(buildTree(sampleTasks()));
    expect(flat.map((n) => n.task.id)).toEqual(['t1', 't1-1', 't1-2', 't1-2-1', 't2', 't2-1']);
  });

  it('先序结果的 level 逐层递增', () => {
    const flat = flattenPreOrder(buildTree(sampleTasks()));
    expect(flat.map((n) => n.level)).toEqual([0, 1, 1, 2, 0, 1]);
  });

  it('空树返回空列表', () => {
    expect(flattenPreOrder([])).toEqual([]);
  });
});

describe('getDescendantIds', () => {
  it('返回全部后代（含子与孙），先序排列', () => {
    expect(getDescendantIds(sampleTasks(), 't1')).toEqual(['t1-1', 't1-2', 't1-2-1']);
  });

  it('叶子任务无后代，返回空数组', () => {
    expect(getDescendantIds(sampleTasks(), 't1-1')).toEqual([]);
  });

  it('未知任务 ID 返回空数组', () => {
    expect(getDescendantIds(sampleTasks(), 'ghost')).toEqual([]);
  });

  it('单层子任务', () => {
    expect(getDescendantIds(sampleTasks(), 't2')).toEqual(['t2-1']);
  });
});

describe('computeWbsCodes', () => {
  it('生成 1 / 1.1 / 1.2.1 形式的编码', () => {
    const codes = computeWbsCodes(sampleTasks());
    expect(codes.get('t1')).toBe('1');
    expect(codes.get('t1-1')).toBe('1.1');
    expect(codes.get('t1-2')).toBe('1.2');
    expect(codes.get('t1-2-1')).toBe('1.2.1');
    expect(codes.get('t2')).toBe('2');
    expect(codes.get('t2-1')).toBe('2.1');
  });

  it('顶层按 order 连续编号', () => {
    const tasks = [
      makeTask({ id: 'x', order: 5 }),
      makeTask({ id: 'y', order: 9 }),
      makeTask({ id: 'z', order: 7 }),
    ];
    const codes = computeWbsCodes(tasks);
    expect(codes.get('x')).toBe('1');
    expect(codes.get('z')).toBe('2');
    expect(codes.get('y')).toBe('3');
  });

  it('覆盖所有任务（含三层嵌套）', () => {
    const tasks = sampleTasks();
    const codes = computeWbsCodes(tasks);
    expect(codes.size).toBe(tasks.length);
  });

  it('移动任务后重新编号（子树整体平移）', () => {
    // 把 t1-2-1 从 t1-2 下移除，挂到 t1 下（模拟移动）
    const tasks = sampleTasks().map((t) =>
      t.id === 't1-2-1' ? makeTask({ ...structuredClone(t), parentId: 't1', order: 2 }) : t,
    );
    const codes = computeWbsCodes(tasks);
    expect(codes.get('t1-2-1')).toBe('1.3');
    expect(codes.get('t2')).toBe('2');
  });
});
