/**
 * 项目数据校验。
 *
 * 校验范围（对应主文档 12.2 M1-1）：
 * 任务 ID 唯一、parentId 存在、父子无环、duration 整数 0–3650、
 * 里程碑 duration=0、progress 0–100 整数、依赖引用存在、无自依赖、
 * 无重复依赖、摘要任务不能作为依赖端点。
 *
 * 项目开始日期的非工作日顺延（PROJECT_START_ROLLED）由 schedule() 产出，
 * 不属于本文件职责。
 */
import type { Project, ScheduleWarning, Task, ValidationIssue, ValidationResult } from './types';

const MAX_DURATION = 3650;
const MARK_OK = 2;
const MARK_VISITING = 1;

function issue(code: string, message: string, taskIds: string[]): ValidationIssue {
  return { code, message, taskIds };
}

function checkUniqueIds(tasks: Task[], errors: ValidationIssue[]): Map<string, Task> {
  const byId = new Map<string, Task>();
  for (const task of tasks) {
    if (byId.has(task.id)) {
      errors.push(issue('DUPLICATE_ID', `任务 ID 重复：${task.id}`, [task.id]));
    } else {
      byId.set(task.id, task);
    }
  }
  return byId;
}

/**
 * 沿父链向上走，检测父子环（含自父）。用标记法保证整体 O(n)。
 */
function checkParentCycles(
  tasks: Task[],
  byId: Map<string, Task>,
  errors: ValidationIssue[],
): void {
  const mark = new Map<string, number>();
  for (const task of tasks) {
    const path: string[] = [];
    let current: string | null = task.id;
    while (current !== null) {
      const parent = byId.get(current);
      if (!parent) break;
      const state = mark.get(current) ?? 0;
      if (state === MARK_OK) break;
      if (state === MARK_VISITING) {
        const start = path.indexOf(current);
        const cycleNodes = path.slice(start === -1 ? 0 : start);
        errors.push(
          issue(
            'PARENT_CYCLE',
            `父子关系形成环：${[...cycleNodes, cycleNodes[0] ?? ''].join(' -> ')}`,
            cycleNodes,
          ),
        );
        break;
      }
      mark.set(current, MARK_VISITING);
      path.push(current);
      current = parent.parentId;
    }
    for (const id of path) {
      mark.set(id, MARK_OK);
    }
  }
}

/**
 * 返回「有至少一个子任务」的任务 ID 集合（即摘要任务候选），
 * 同时校验 parentId 存在性。
 */
function collectSummaryIds(
  tasks: Task[],
  byId: Map<string, Task>,
  errors: ValidationIssue[],
): Set<string> {
  const summaryIds = new Set<string>();
  for (const task of tasks) {
    if (task.parentId === null) continue;
    if (task.parentId === task.id) continue; // 已在 PARENT_CYCLE 中报告
    if (!byId.has(task.parentId)) {
      errors.push(
        issue('MISSING_PARENT', `任务 ${task.id} 的父任务 ${task.parentId} 不存在`, [task.id]),
      );
      continue;
    }
    summaryIds.add(task.parentId);
  }
  return summaryIds;
}

function checkTaskFields(tasks: Task[], errors: ValidationIssue[]): void {
  for (const task of tasks) {
    if (!Number.isInteger(task.duration) || task.duration < 0 || task.duration > MAX_DURATION) {
      errors.push(
        issue(
          'INVALID_DURATION',
          `任务 ${task.id} 工期必须为 0–${MAX_DURATION} 的整数，当前为 ${task.duration}`,
          [task.id],
        ),
      );
    }
    if (task.type === 'milestone' && task.duration !== 0) {
      errors.push(issue('MILESTONE_DURATION', `里程碑 ${task.id} 工期必须为 0`, [task.id]));
    }
    if (!Number.isInteger(task.progress) || task.progress < 0 || task.progress > 100) {
      errors.push(
        issue(
          'INVALID_PROGRESS',
          `任务 ${task.id} 进度必须为 0–100 的整数，当前为 ${task.progress}`,
          [task.id],
        ),
      );
    }
  }
}

function checkDependencies(
  dependencies: Project['dependencies'],
  byId: Map<string, Task>,
  summaryIds: Set<string>,
  errors: ValidationIssue[],
): void {
  const seenPairs = new Set<string>();
  for (const dep of dependencies) {
    const taskIds = [dep.predecessorId, dep.successorId];
    if (dep.predecessorId === dep.successorId) {
      errors.push(
        issue('SELF_DEPENDENCY', `依赖 ${dep.id} 的前后置是同一任务 ${dep.predecessorId}`, taskIds),
      );
    }
    if (!byId.has(dep.predecessorId) || !byId.has(dep.successorId)) {
      errors.push(issue('DEPENDENCY_MISSING_TASK', `依赖 ${dep.id} 引用了不存在的任务`, taskIds));
    }
    const pairKey = `${dep.predecessorId}->${dep.successorId}`;
    if (seenPairs.has(pairKey)) {
      errors.push(
        issue(
          'DUPLICATE_DEPENDENCY',
          `任务 ${dep.predecessorId} 与 ${dep.successorId} 之间存在重复依赖`,
          taskIds,
        ),
      );
    } else {
      seenPairs.add(pairKey);
    }
    if (summaryIds.has(dep.predecessorId) || summaryIds.has(dep.successorId)) {
      errors.push(issue('SUMMARY_DEPENDENCY', '摘要任务不能设置依赖', taskIds));
    }
  }
}

export function validateProject(project: Project): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ScheduleWarning[] = [];

  const byId = checkUniqueIds(project.tasks, errors);
  checkParentCycles(project.tasks, byId, errors);
  const summaryIds = collectSummaryIds(project.tasks, byId, errors);
  checkTaskFields(project.tasks, errors);
  checkDependencies(project.dependencies, byId, summaryIds, errors);

  return { ok: errors.length === 0, errors, warnings };
}
