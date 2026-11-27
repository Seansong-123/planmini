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
