/**
 * 行内编辑提交逻辑（主文档 2.3.2 / 2.3.3）。
 * 校验失败返回错误信息（编辑器红框提示、不写入）；
 * 校验通过走 updateProject（可撤销）并结束编辑。
 */
import { useCallback } from 'react';
import type { TaskType } from '@planmini/core';
import { useProjectStore } from '../store/projectStore';
import { useUiStore, type EditingCell, type EditableField } from '../store/uiStore';
import { applyPredecessors } from '../lib/dependencyOps';
import { parsePredecessorText } from '../lib/predecessorText';
import { validateDuration, validateName, validateProgress } from '../lib/taskFieldValidation';
import { newId } from '../lib/id';

export interface WbsEditingApi {
  /** 提交编辑值；返回错误信息（红框），成功返回 null 并关闭编辑器 */
  commit(cell: EditingCell, raw: string): string | null;
}

function findTask(taskId: string) {
  const state = useProjectStore.getState();
  const task = state.project?.tasks.find((t) => t.id === taskId);
  const scheduled = state.schedule?.byId[taskId];
  if (!state.project || !state.schedule || !task || !scheduled) return null;
  const { project, schedule } = state;
  return { state, project, schedule, task, scheduled };
}

function commitPredecessors(cell: EditingCell, raw: string): string | null {
  const context = findTask(cell.taskId);
  if (!context) return '任务不存在';
  const parsed = parsePredecessorText(raw);
  if (parsed === null) return '语法非法，应为 WBS+类型+滞后，如 1FS+0; 2SS+1';
  const wbsToId = new Map<string, string>();
  const summaryIds = new Set<string>();
  for (const scheduled of context.schedule.tasks) {
    wbsToId.set(scheduled.wbs, scheduled.id);
    if (scheduled.isSummary) summaryIds.add(scheduled.id);
  }
  const result = applyPredecessors({
    taskId: cell.taskId,
    parsed,
    wbsToId,
    summaryIds,
    existingDependencies: context.project.dependencies,
    newId,
  });
  if (!result.ok) return result.error;
  context.state.updateProject((draft) => {
    draft.dependencies = result.dependencies;
  }, '编辑前置任务');
  return null;
}

function commitType(cell: EditingCell, raw: string): string | null {
  if (raw !== 'task' && raw !== 'milestone') return '任务类型非法';
  const context = findTask(cell.taskId);
  if (!context) return '任务不存在';
  context.state.updateProject((draft) => {
    const task = draft.tasks.find((t) => t.id === cell.taskId);
    if (!task) return;
    task.type = raw as TaskType;
    if (raw === 'milestone') {
      // 里程碑强制工期 0（主文档 2.3.3）
      task.duration = 0;
    } else if (task.duration === 0) {
      // 里程碑转回任务：0 工期无意义，按新任务默认工期 1（D-04）
      task.duration = 1;
    }
  }, '修改任务类型');
  return null;
}

export function useWbsEditing(): WbsEditingApi {
  const endEdit = useUiStore((state) => state.endEdit);

  const commit = useCallback(
    (cell: EditingCell, raw: string): string | null => {
      const field: EditableField = cell.field;
      if (field === 'predecessors') {
        return finish(commitPredecessors(cell, raw), endEdit);
      }
      if (field === 'type') {
        return finish(commitType(cell, raw), endEdit);
      }
      const context = findTask(cell.taskId);
      if (!context) return '任务不存在';
      const isMilestone = context.task.type === 'milestone';
      if (field === 'name') {
        const result = validateName(raw);
        context.state.updateProject((draft) => {
          const task = draft.tasks.find((t) => t.id === cell.taskId);
          if (task) task.name = result.value;
        }, '重命名任务');
        return finish(null, endEdit);
      }
      if (field === 'owner') {
        context.state.updateProject((draft) => {
          const task = draft.tasks.find((t) => t.id === cell.taskId);
          if (task) task.owner = raw;
        }, '修改负责人');
        return finish(null, endEdit);
      }
      if (field === 'notes') {
        context.state.updateProject((draft) => {
          const task = draft.tasks.find((t) => t.id === cell.taskId);
          if (task) task.notes = raw;
        }, '修改备注');
        return finish(null, endEdit);
      }
      if (field === 'duration') {
        const result = validateDuration(raw, isMilestone);
        if (!result.ok) return result.error;
        context.state.updateProject((draft) => {
          const task = draft.tasks.find((t) => t.id === cell.taskId);
          if (task) task.duration = result.value;
        }, '修改工期');
        return finish(null, endEdit);
      }
      // progress
      const progressResult = validateProgress(raw);
      if (!progressResult.ok) return progressResult.error;
      context.state.updateProject((draft) => {
        const task = draft.tasks.find((t) => t.id === cell.taskId);
        if (task) task.progress = progressResult.value;
      }, '修改进度');
      return finish(null, endEdit);
    },
    [endEdit],
  );

  return { commit };
}

function finish(error: string | null, endEdit: () => void): string | null {
  if (error === null) endEdit();
  return error;
}
