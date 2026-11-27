/**
 * 任务树结构操作（主文档 2.3.2 / 2.3.3 / D-06）。
 * 全部为纯函数：输入 Task[]（与 dependencies）返回新数组或校验失败原因。
 * 层级最大 10 层（depth 按层计数，根级任务为第 1 层）。
 * 排序约定：同一父节点下按数组顺序 order 0..n-1 连续编号（操作后统一 renumber）。
 */
import type { Dependency, Task } from '@planmini/core';

export const MAX_WBS_DEPTH = 10;

export type TreeOpResult<T = undefined> = { ok: true; value: T } | { ok: false; error: string };

/** 构建parentId → 子任务（数组顺序）索引；根级任务挂在 '__root__' */
function buildIndex(tasks: Task[]): { byParent: Map<string, Task[]>; known: Set<string> } {
  const byParent = new Map<string, Task[]>();
  const known = new Set(tasks.map((t) => t.id));
  const push = (parentId: string, task: Task): void => {
    const list = byParent.get(parentId);
    if (list) list.push(task);
    else byParent.set(parentId, [task]);
  };
  for (const task of tasks) {
    push(task.parentId !== null && known.has(task.parentId) ? task.parentId : '__root__', task);
  }
  return { byParent, known };
}

export function childrenOf(tasks: Task[], parentId: string | null): Task[] {
  const key = parentId ?? '__root__';
  return buildIndex(tasks).byParent.get(key) ?? [];
}

/** 任务在第几层（根级 = 1）；任务不存在返回 0 */
export function taskDepth(tasks: Task[], id: string): number {
  const byId = new Map(tasks.map((t) => [t.id, t] as const));
  let depth = 1;
  let current = byId.get(id);
  while (current && current.parentId !== null && byId.has(current.parentId)) {
    depth++;
    current = byId.get(current.parentId)!;
  }
  return current ? depth : 0;
}

/** 子树最大层数（根级任务自身 = 1）；不存在返回 0 */
export function maxSubtreeDepth(tasks: Task[], rootId: string): number {
  const { byParent } = buildIndex(tasks);
  const walk = (id: string): number => {
    const children = byParent.get(id) ?? [];
    if (children.length === 0) return 1;
    return 1 + Math.max(...children.map((child) => walk(child.id)));
  };
  return tasks.some((t) => t.id === rootId) ? walk(rootId) : 0;
}

export function getDescendantIdsFlat(tasks: Task[], rootId: string): string[] {
  const { byParent } = buildIndex(tasks);
  const result: string[] = [];
  const walk = (id: string): void => {
    for (const child of byParent.get(id) ?? []) {
      result.push(child.id);
      walk(child.id);
    }
  };
  walk(rootId);
  return result;
}

/** 操作后统一重编号：同父分组按数组顺序 0..n-1 */
export function renumberOrders(tasks: Task[]): Task[] {
  const counter = new Map<string, number>();
  return tasks.map((task) => {
    const key = task.parentId ?? '__root__';
    const next = counter.get(key) ?? 0;
    counter.set(key, next + 1);
    return next === task.order ? task : { ...task, order: next };
  });
}

/** 在 afterId（同级）之后插入任务；afterId 为 null 时追加到根级末尾 */
export function insertSiblingAfter(tasks: Task[], afterId: string | null, task: Task): Task[] {
  if (afterId === null) {
    return renumberOrders([...tasks, task]);
  }
  const index = tasks.findIndex((t) => t.id === afterId);
  if (index === -1) return renumberOrders([...tasks, task]);
  const next = [...tasks];
  next.splice(index + 1, 0, task);
  return renumberOrders(next);
}

/** 追加为 parentId 的最后一个子任务 */
export function insertChild(tasks: Task[], parentId: string, task: Task): Task[] {
  const siblings = childrenOf(tasks, parentId);
  const last = siblings[siblings.length - 1];
  const withParent = { ...task, parentId };
  if (!last) {
    // 无子任务：紧跟父任务之后（同父级数组顺序使其成为第一个孩子）
    return insertSiblingAfter(tasks, parentId, withParent);
  }
  return insertSiblingAfter(tasks, last.id, withParent);
}

/** 级联收集待删除 ID（含自身与全部后代） */
export function collectSubtreeIds(tasks: Task[], rootId: string): string[] {
  return [rootId, ...getDescendantIdsFlat(tasks, rootId)];
}

/** 删除子树：返回剩余任务与被删 ID 列表 */
export function removeSubtree(
  tasks: Task[],
  rootId: string,
): { tasks: Task[]; removedIds: string[] } {
  const removedIds = new Set(collectSubtreeIds(tasks, rootId));
  return {
    tasks: renumberOrders(tasks.filter((task) => !removedIds.has(task.id))),
    removedIds: [...removedIds],
  };
}

/** 删除依赖中引用了 removedIds 的条目 */
export function removeDependenciesFor(
  dependencies: Dependency[],
  removedIds: string[],
): Dependency[] {
  const ids = new Set(removedIds);
  return dependencies.filter((dep) => !ids.has(dep.predecessorId) && !ids.has(dep.successorId));
}

/** 降级：成为前一个同级节点的最后一个子节点 */
export function indentTask(tasks: Task[], id: string): TreeOpResult<Task[]> {
  const task = tasks.find((t) => t.id === id);
  if (!task) return { ok: false, error: '任务不存在' };
  const siblings = childrenOf(tasks, task.parentId);
  const index = siblings.findIndex((t) => t.id === id);
  if (index <= 0) return { ok: false, error: '第一个任务不能降级' };
  const prev = siblings[index - 1]!;
  // 降级后整棵子树加深一层：最深处 = 当前任务层 + 子树高度
  if (taskDepth(tasks, id) + maxSubtreeDepth(tasks, id) > MAX_WBS_DEPTH) {
    return { ok: false, error: `层级不能超过 ${MAX_WBS_DEPTH} 层` };
  }
  const next = insertChild(removeSubtree(tasks, id).tasks, prev.id, task);
  return { ok: true, value: next };
}

/** 升级：提升到父节点同级，插到父节点之后；根级任务不能升级 */
export function outdentTask(tasks: Task[], id: string): TreeOpResult<Task[]> {
  const task = tasks.find((t) => t.id === id);
  if (!task) return { ok: false, error: '任务不存在' };
  if (task.parentId === null) return { ok: false, error: '已经是顶级任务' };
  const oldParentId = task.parentId;
  // 新父级 = 原父级的父级（升级到父节点同级）
  const newParentId = tasks.find((t) => t.id === oldParentId)?.parentId ?? null;
  const detached = removeSubtree(tasks, id).tasks;
  const parentIndex = detached.findIndex((t) => t.id === oldParentId);
  const moved = { ...task, parentId: newParentId };
  const next = [...detached];
  if (parentIndex === -1) next.push(moved);
  else next.splice(parentIndex + 1, 0, moved);
  return { ok: true, value: renumberOrders(next) };
}

export type DropPosition = 'before' | 'after' | 'inside';

/** 按指针在行内的纵向位置计算落点：上 30% 前插、下 30% 后插、中间放入内部；无法定位时回退 inside */
export function computeDropPosition(
  clientY: number,
  rect: { top: number; height: number },
): DropPosition {
  if (rect.height <= 0 || !Number.isFinite(clientY)) return 'inside';
  const ratio = (clientY - rect.top) / rect.height;
  if (ratio < 0.3) return 'before';
  if (ratio > 0.7) return 'after';
  return 'inside';
}

/** 拖拽移动子树到目标行前/后/内部 */
export function moveSubtree(
  tasks: Task[],
  sourceId: string,
  targetId: string,
  position: DropPosition,
): TreeOpResult<Task[]> {
  if (sourceId === targetId) return { ok: false, error: '不能移动到自身' };
  const source = tasks.find((t) => t.id === sourceId);
  const target = tasks.find((t) => t.id === targetId);
  if (!source || !target) return { ok: false, error: '任务不存在' };
  const descendants = new Set(getDescendantIdsFlat(tasks, sourceId));
  if (descendants.has(targetId)) {
    return { ok: false, error: '不能移动到自己的子任务' };
  }
  const sourceHeight = maxSubtreeDepth(tasks, sourceId);
  const newParentId =
    position === 'inside' ? targetId : target.parentId;
  const targetDepth =
    position === 'inside' ? taskDepth(tasks, targetId) + 1 : taskDepth(tasks, targetId);
  // 移动后最深处 = 新落点层 + (子树高度 - 1)
  if (targetDepth + sourceHeight - 1 > MAX_WBS_DEPTH) {
    return { ok: false, error: `层级不能超过 ${MAX_WBS_DEPTH} 层` };
  }
  const detached = removeSubtree(tasks, sourceId).tasks;
  const moved = { ...source, parentId: newParentId };
  let next: Task[];
  if (position === 'inside') {
    next = [...detached, moved];
  } else {
    const index = detached.findIndex((t) => t.id === targetId);
    if (index === -1) {
      // 目标在被移动子树内已被移走（不应发生，防御性处理）
      next = [...detached, moved];
    } else {
      next = [...detached];
      next.splice(position === 'before' ? index : index + 1, 0, moved);
    }
  }
  return { ok: true, value: renumberOrders(next) };
}

/** 深拷贝子树（保留原始 ID 作为剪贴板内容） */
export function copySubtree(tasks: Task[], rootId: string): Task[] | null {
  if (!tasks.some((t) => t.id === rootId)) return null;
  const ids = new Set(collectSubtreeIds(tasks, rootId));
  return structuredClone(tasks.filter((task) => ids.has(task.id)));
}

export interface PasteResult {
  tasks: Task[];
  dependencies: Dependency[];
  /** 依赖被映射到的新 ID（供选中/展示） */
  pastedRootId: string;
  /** 因指向子树外而被丢弃的依赖数量 */
  droppedDependencies: number;
}

/** 粘贴剪贴板子树：全部分配新 ID，插到 afterId 之后（同级）；子树内依赖重映射，跨边界依赖丢弃 */
export function pasteSubtree(
  tasks: Task[],
  dependencies: Dependency[],
  clipboard: Task[],
  afterId: string | null,
  newId: () => string,
): PasteResult | null {
  const root = clipboard.find((task) => task.parentId === null);
  if (!root) return null;
  const idMap = new Map<string, string>();
  for (const task of clipboard) idMap.set(task.id, newId());
  const pastedRootId = idMap.get(root.id)!;
  const pasted = clipboard.map((task) => ({
    ...task,
    id: idMap.get(task.id)!,
    parentId: task.parentId === null ? null : (idMap.get(task.parentId) ?? null),
  }));
  const clipboardIds = new Set(clipboard.map((task) => task.id));
  const keptDeps: Dependency[] = [];
  let dropped = 0;
  for (const dep of dependencies) {
    const bothIn = clipboardIds.has(dep.predecessorId) && clipboardIds.has(dep.successorId);
    if (bothIn) {
      keptDeps.push({
        ...dep,
        id: newId(),
        predecessorId: idMap.get(dep.predecessorId)!,
        successorId: idMap.get(dep.successorId)!,
      });
    } else if (clipboardIds.has(dep.predecessorId) || clipboardIds.has(dep.successorId)) {
      dropped++;
    }
  }
  const next = [...tasks];
  if (afterId === null) {
    next.push(...pasted);
  } else {
    const index = tasks.findIndex((t) => t.id === afterId);
    if (index === -1) next.push(...pasted);
    else next.splice(index + 1, 0, ...pasted);
  }
  return {
    tasks: renumberOrders(next),
    dependencies: [...dependencies, ...keptDeps],
    pastedRootId,
    droppedDependencies: dropped,
  };
}
