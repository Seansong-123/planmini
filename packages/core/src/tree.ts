/**
 * 任务树构建与 WBS 编码（主文档 12.2 M1-3）。
 *
 * 约定：
 * - 同一父节点下的子任务按 order 升序排列（order 相同按输入顺序稳定排序）；
 * - 根级任务 level=0；WBS 顶层按 order 连续编号 1、2、3…，
 *   子任务编码为「父编码.序号」，如 1 / 1.1 / 1.2.1；
 * - parentId 指向不存在任务时按根级处理（合法性由 validateProject 负责）。
 */
import type { Task, TaskNode } from './types';

interface ChildIndex {
  byParent: Map<string, Task[]>;
  roots: Task[];
}

function buildChildIndex(tasks: Task[]): ChildIndex {
  const byParent = new Map<string, Task[]>();
  const roots: Task[] = [];
  const knownIds = new Set(tasks.map((task) => task.id));
  for (const task of tasks) {
    // parentId 为 null 或指向不存在的任务时按根级处理（合法性由 validateProject 负责）
    if (task.parentId === null || !knownIds.has(task.parentId)) {
      roots.push(task);
      continue;
    }
    const siblings = byParent.get(task.parentId);
    if (siblings) {
      siblings.push(task);
    } else {
      byParent.set(task.parentId, [task]);
    }
  }
  const stableSort = (list: Task[]): Task[] =>
    list
      .map((task, i) => ({ task, i }))
      .sort((a, b) => a.task.order - b.task.order || a.i - b.i)
      .map((entry) => entry.task);
  for (const [parent, list] of byParent) {
    byParent.set(parent, stableSort(list));
  }
  return { byParent, roots: stableSort(roots) };
}

function buildNodes(tasks: Task[], level: number, wbs: string, index: ChildIndex): TaskNode[] {
  return tasks.map((task, i) => {
    const code = wbs === '' ? String(i + 1) : `${wbs}.${i + 1}`;
    return {
      task,
      level,
      wbs: code,
      children: buildNodes(index.byParent.get(task.id) ?? [], level + 1, code, index),
    };
  });
}

/**
 * 按 parentId 分组构建任务树，子节点按 order 排序。
 */
export function buildTree(tasks: Task[]): TaskNode[] {
  const index = buildChildIndex(tasks);
  return buildNodes(index.roots, 0, '', index);
}

/**
 * 树的先序展开：父节点在前，紧跟其全部子树，再进入下一个同级节点。
 */
export function flattenPreOrder(nodes: TaskNode[]): TaskNode[] {
  const result: TaskNode[] = [];
  const walk = (list: TaskNode[]): void => {
    for (const node of list) {
      result.push(node);
      walk(node.children);
    }
  };
  walk(nodes);
  return result;
}

/**
 * 返回 taskId 的全部后代 ID（先序排列）；taskId 不存在或无后代时返回空数组。
 */
export function getDescendantIds(tasks: Task[], taskId: string): string[] {
  const byParent = new Map<string, string[]>();
  for (const task of tasks) {
    if (task.parentId === null) continue;
    const siblings = byParent.get(task.parentId);
    if (siblings) {
      siblings.push(task.id);
    } else {
      byParent.set(task.parentId, [task.id]);
    }
  }
  const result: string[] = [];
  const visit = (id: string): void => {
    for (const child of byParent.get(id) ?? []) {
      result.push(child);
      visit(child);
    }
  };
  visit(taskId);
  return result;
}

/**
 * 为每个任务生成 WBS 编码（1 / 1.1 / 1.2.1），返回 taskId -> wbs 的映射。
 */
export function computeWbsCodes(tasks: Task[]): Map<string, string> {
  const codes = new Map<string, string>();
  const index = buildChildIndex(tasks);
  const visit = (list: Task[], prefix: string): void => {
    list.forEach((task, i) => {
      const code = prefix === '' ? String(i + 1) : `${prefix}.${i + 1}`;
      codes.set(task.id, code);
      visit(index.byParent.get(task.id) ?? [], code);
    });
  };
  visit(index.roots, '');
  return codes;
}
