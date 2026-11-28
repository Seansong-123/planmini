/**
 * 内置模板数据守卫（D-75）。
 *
 * 模板 JSON 与 Project 的 tasks/dependencies 结构一致，但不带项目级
 * id/createdAt/updatedAt。守卫在模块加载期校验结构（非法模板开发期即抛错），
 * 并输出严格类型化的 tasks/dependencies：
 * - 任务约束必须为 ASAP（无日期），进度必须为 0，禁止 flagged/collapsed；
 * - 依赖只允许连接叶子任务（任务/里程碑），引用必须存在于模板内；
 * - 同一父节点下 order 必须从 0 连续递增。
 */
import type { Dependency, Task, TaskType } from '@planmini/core';

export interface ProjectTemplateData {
  tasks: Task[];
  dependencies: Dependency[];
}

export class TemplateSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TemplateSchemaError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown, field: string, allowEmpty = false): string {
  if (typeof value !== 'string' || (!allowEmpty && value.trim() === '')) {
    throw new TemplateSchemaError(`模板字段 ${field} 必须为非空字符串`);
  }
  return value;
}

function num(value: unknown, field: string): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new TemplateSchemaError(`模板字段 ${field} 必须为数字`);
  }
  return value;
}

function checkTaskShape(value: unknown, index: number): Task {
  if (!isRecord(value)) throw new TemplateSchemaError(`tasks[${index}] 必须为对象`);
  if ('flagged' in value || 'collapsed' in value) {
    throw new TemplateSchemaError(`tasks[${index}] 模板任务不允许 flagged/collapsed`);
  }
  const constraint = value['constraint'];
  if (
    !isRecord(constraint) ||
    constraint['type'] !== 'ASAP' ||
    'date' in constraint ||
    Object.keys(constraint).length !== 1
  ) {
    throw new TemplateSchemaError(`tasks[${index}] constraint 必须为 { type: 'ASAP' }`);
  }
  const progress = num(value['progress'], `tasks[${index}].progress`);
  if (progress !== 0) {
    throw new TemplateSchemaError(`tasks[${index}].progress 必须为 0`);
  }
  const type = str(value['type'], `tasks[${index}].type`);
  if (type !== 'task' && type !== 'milestone') {
    throw new TemplateSchemaError(`tasks[${index}].type 非法：${type}`);
  }
  const duration = num(value['duration'], `tasks[${index}].duration`);
  if (duration < 0) throw new TemplateSchemaError(`tasks[${index}].duration 不能为负`);
  return {
    id: str(value['id'], `tasks[${index}].id`),
    parentId:
      value['parentId'] === null ? null : str(value['parentId'], `tasks[${index}].parentId`),
    order: num(value['order'], `tasks[${index}].order`),
    name: str(value['name'], `tasks[${index}].name`),
    type: type as TaskType,
    duration,
    constraint: { type: 'ASAP' },
    progress: 0,
    owner: str(value['owner'] ?? '', `tasks[${index}].owner`, true),
    notes: str(value['notes'] ?? '', `tasks[${index}].notes`, true),
  };
}

function checkTaskTree(tasks: Task[]): void {
  const ids = new Set<string>();
  const parents = new Map<string, number>();
  for (const task of tasks) {
    if (ids.has(task.id)) throw new TemplateSchemaError(`任务 id 重复：${task.id}`);
    ids.add(task.id);
    if (task.parentId !== null) {
      parents.set(task.parentId, (parents.get(task.parentId) ?? 0) + 1);
    }
  }
  for (const task of tasks) {
    if (task.parentId !== null && !ids.has(task.parentId)) {
      throw new TemplateSchemaError(`任务 ${task.id} 的 parentId 不存在：${task.parentId}`);
    }
    if (task.parentId === task.id) {
      throw new TemplateSchemaError(`任务 ${task.id} 不能以自身为父节点`);
    }
    const isSummary = parents.has(task.id);
    if (isSummary && task.duration !== 0) {
      throw new TemplateSchemaError(`摘要任务 ${task.id} 的 duration 必须为 0`);
    }
    if (!isSummary && task.type === 'task' && task.duration < 1) {
      throw new TemplateSchemaError(`叶子任务 ${task.id} 的 duration 必须 ≥ 1`);
    }
    if (!isSummary && task.type === 'milestone' && task.duration !== 0) {
      throw new TemplateSchemaError(`里程碑 ${task.id} 的 duration 必须为 0`);
    }
  }
  checkParentChains(tasks);
  checkSiblingOrders(tasks);
}

/** 父链不得成环：从每个任务向上追溯到根，路过已验证节点即停 */
function checkParentChains(tasks: Task[]): void {
  const byId = new Map(tasks.map((task) => [task.id, task] as const));
  const verified = new Set<string>();
  for (const task of tasks) {
    const visited = new Set<string>();
    let current: Task | undefined = task;
    while (current && current.parentId !== null && !verified.has(current.id)) {
      if (visited.has(current.id)) {
        throw new TemplateSchemaError(`任务父链成环：${task.id}`);
      }
      visited.add(current.id);
      current = byId.get(current.parentId ?? '');
    }
    for (const id of visited) verified.add(id);
  }
}

/** 同一父节点下 order 必须从 0 连续递增 */
function checkSiblingOrders(tasks: Task[]): void {
  const groups = new Map<string, number[]>();
  for (const task of tasks) {
    const key = task.parentId ?? '';
    const orders = groups.get(key) ?? [];
    orders.push(task.order);
    groups.set(key, orders);
  }
  for (const [key, orders] of groups) {
    orders.sort((a, b) => a - b);
    const label = key === '' ? '根级' : `父节点 ${key}`;
    orders.forEach((order, index) => {
      if (order !== index) {
        throw new TemplateSchemaError(`${label} 的 order 不连续（应为 0..${orders.length - 1}）`);
      }
    });
  }
}

function checkDependencyShape(value: unknown, index: number, leafIds: Set<string>): Dependency {
  if (!isRecord(value)) throw new TemplateSchemaError(`dependencies[${index}] 必须为对象`);
  const type = str(value['type'], `dependencies[${index}].type`);
  if (type !== 'FS' && type !== 'SS' && type !== 'FF' && type !== 'SF') {
    throw new TemplateSchemaError(`dependencies[${index}].type 非法：${type}`);
  }
  const predecessorId = str(value['predecessorId'], `dependencies[${index}].predecessorId`);
  const successorId = str(value['successorId'], `dependencies[${index}].successorId`);
  if (!leafIds.has(predecessorId) || !leafIds.has(successorId)) {
    throw new TemplateSchemaError(
      `dependencies[${index}] 引用了不存在的任务或摘要任务：${predecessorId} → ${successorId}`,
    );
  }
  if (predecessorId === successorId) {
    throw new TemplateSchemaError(`dependencies[${index}] 不能自环`);
  }
  const lag = num(value['lag'] ?? 0, `dependencies[${index}].lag`);
  return {
    id: str(value['id'], `dependencies[${index}].id`),
    predecessorId,
    successorId,
    type,
    lag,
  };
}

/** 校验并类型化模板数据；非法数据抛 TemplateSchemaError（开发期即失败） */
export function parseTemplateData(value: unknown): ProjectTemplateData {
  if (!isRecord(value)) throw new TemplateSchemaError('模板数据必须为对象');
  if (!Array.isArray(value['tasks'])) throw new TemplateSchemaError('模板缺少 tasks 数组');
  if (!Array.isArray(value['dependencies'])) {
    throw new TemplateSchemaError('模板缺少 dependencies 数组');
  }
  if (value['tasks'].length === 0) throw new TemplateSchemaError('模板 tasks 不能为空');
  const tasks: Task[] = value['tasks'].map((task, index) => checkTaskShape(task, index));
  checkTaskTree(tasks);
  // 依赖只允许连接叶子（非任何任务的父节点）：摘要 id 不在 leafIds 中
  const leafIds = new Set(
    tasks.filter((task) => !hasChildren(tasks, task.id)).map((task) => task.id),
  );
  const dependencies: Dependency[] = value['dependencies'].map((dep, index) =>
    checkDependencyShape(dep, index, leafIds),
  );
  const depIds = new Set<string>();
  for (const dep of dependencies) {
    if (depIds.has(dep.id)) throw new TemplateSchemaError(`依赖 id 重复：${dep.id}`);
    depIds.add(dep.id);
  }
  return { tasks, dependencies };
}

function hasChildren(tasks: Task[], id: string): boolean {
  return tasks.some((task) => task.parentId === id);
}
