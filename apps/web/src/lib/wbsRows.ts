/**
 * WBS 表可见行计算：schedule 先序任务序列按折叠状态过滤。
 * 折叠状态来自 Task.collapsed（持久化字段）；WBS/日期/关键均来自 schedule 结果。
 */
import { getDescendantIds } from '@planmini/core';
import type { ScheduledTask } from '@planmini/core';

/** 折叠祖先之下的后代行隐藏；其余按先序展示 */
export function computeVisibleRows(tasks: ScheduledTask[]): ScheduledTask[] {
  const hidden = new Set<string>();
  const result: ScheduledTask[] = [];
  for (const task of tasks) {
    if (hidden.has(task.id)) continue;
    result.push(task);
    if (task.collapsed === true) {
      for (const id of getDescendantIds(tasks, task.id)) {
        hidden.add(id);
      }
    }
  }
  return result;
}

/**
 * 多选集按可见行过滤并按先序（可见顺序）排序（需求变更 12 / D-79）：
 * 折叠摘要的后代不进选择集，避免不可见操作；返回顺序即批量操作的作用顺序。
 */
export function filterVisibleIds(tasks: ScheduledTask[], ids: string[]): string[] {
  if (ids.length === 0) return [];
  const idSet = new Set(ids);
  return computeVisibleRows(tasks)
    .filter((row) => idSet.has(row.id))
    .map((row) => row.id);
}
