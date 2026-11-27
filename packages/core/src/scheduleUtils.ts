/**
 * 调度引擎内部共享工具：日期极值、错误映射、失败结果、依赖图与拓扑排序。
 * 仅供 schedule.ts 与各 pass 模块使用。
 */
import type {
  Dependency,
  ISODate,
  Project,
  ScheduleError,
  ScheduleResult,
  ScheduleWarning,
  TaskNode,
  ValidationIssue,
} from './types';
import { isWorkingDay, nextWorkingDay, parseDateOnly, formatDateOnly } from './calendar';

export function maxDate(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b;
}

export function minDate(a: Date, b: Date): Date {
  return a.getTime() <= b.getTime() ? a : b;
}

export function toScheduleError(issue: ValidationIssue): ScheduleError {
  let code: ScheduleError['code'] = 'INVALID_PROJECT';
  if (issue.code === 'DUPLICATE_ID') {
    code = 'DUPLICATE_ID';
  } else if (issue.code === 'SUMMARY_DEPENDENCY') {
    code = 'SUMMARY_DEPENDENCY';
  } else if (
    issue.code === 'SELF_DEPENDENCY' ||
    issue.code === 'DUPLICATE_DEPENDENCY' ||
    issue.code === 'DEPENDENCY_MISSING_TASK'
  ) {
    code = 'INVALID_DEPENDENCY';
  }
  return { code, message: issue.message, taskIds: issue.taskIds };
}

export function failureResult(
  errors: ScheduleError[],
  warnings: ScheduleWarning[],
  projectStart: ISODate,
): ScheduleResult {
  return {
    ok: false,
    tasks: [],
    byId: {},
    projectStart,
    projectFinish: projectStart,
    criticalPath: [],
    warnings,
    errors,
  };
}

/** 项目开始日期顺延：非工作日滚到下一个工作日并记 PROJECT_START_ROLLED 警告。 */
export function rollProjectStart(project: Project, warnings: ScheduleWarning[]): Date {
  const start = parseDateOnly(project.startDate);
  if (isWorkingDay(start, project.calendar)) {
    return start;
  }
  const rolled = nextWorkingDay(start, project.calendar);
  warnings.push({
    code: 'PROJECT_START_ROLLED',
    message: `项目开始日期 ${project.startDate} 不是工作日，已顺延到 ${formatDateOnly(rolled)}`,
    taskIds: [],
  });
  return rolled;
}

export function collectLeafIds(flat: TaskNode[]): string[] {
  return flat.filter((node) => node.children.length === 0).map((node) => node.task.id);
}

/** 邻接表：successorId -> 以其为后继的依赖列表（仅叶子任务）。 */
export function buildPredsOf(
  dependencies: Dependency[],
  leafIds: string[],
): Map<string, Dependency[]> {
  const leafSet = new Set(leafIds);
  const predsOf = new Map<string, Dependency[]>();
  for (const dep of dependencies) {
    if (!leafSet.has(dep.predecessorId) || !leafSet.has(dep.successorId)) continue;
    const list = predsOf.get(dep.successorId);
    if (list) {
      list.push(dep);
    } else {
      predsOf.set(dep.successorId, [dep]);
    }
  }
  return predsOf;
}

/** Kahn 拓扑排序；remaining 非空说明存在环。 */
export function topologicalSort(
  leafIds: string[],
  predsOf: Map<string, Dependency[]>,
): { order: string[]; remaining: string[] } {
  const indegree = new Map<string, number>();
  const succAdj = new Map<string, string[]>();
  for (const id of leafIds) indegree.set(id, 0);
  for (const [succId, deps] of predsOf) {
    for (const dep of deps) {
      const list = succAdj.get(dep.predecessorId);
      if (list) {
        list.push(succId);
      } else {
        succAdj.set(dep.predecessorId, [succId]);
      }
      indegree.set(succId, (indegree.get(succId) ?? 0) + 1);
    }
  }
  const queue = leafIds.filter((id) => (indegree.get(id) ?? 0) === 0);
  const order: string[] = [];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (id === undefined) continue;
    order.push(id);
    for (const succ of succAdj.get(id) ?? []) {
      const next = (indegree.get(succ) ?? 0) - 1;
      indegree.set(succ, next);
      if (next === 0) queue.push(succ);
    }
  }
  const ordered = new Set(order);
  const remaining = leafIds.filter((id) => !ordered.has(id));
  return { order, remaining };
}

/** 在未排序子图中沿「后继 → 前驱」方向行走，提取一条具体的环路径。 */
export function findCyclePath(remaining: string[], predsOf: Map<string, Dependency[]>): string[] {
  const remainingSet = new Set(remaining);
  const predAdj = new Map<string, string[]>();
  for (const [succId, deps] of predsOf) {
    if (!remainingSet.has(succId)) continue;
    for (const dep of deps) {
      if (!remainingSet.has(dep.predecessorId)) continue;
      const list = predAdj.get(succId);
      if (list) {
        list.push(dep.predecessorId);
      } else {
        predAdj.set(succId, [dep.predecessorId]);
      }
    }
  }
  const start = remaining[0];
  if (start === undefined) return [];
  const path: string[] = [];
  const position = new Map<string, number>();
  let current: string | undefined = start;
  while (current !== undefined) {
    const pos = position.get(current);
    if (pos !== undefined) {
      return path.slice(pos);
    }
    position.set(current, path.length);
    path.push(current);
    current = (predAdj.get(current) ?? [])[0];
  }
  return path;
}
