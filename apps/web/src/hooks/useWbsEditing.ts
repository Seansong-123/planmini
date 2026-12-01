/**
 * 行内编辑提交逻辑（主文档 2.3.2 / 2.3.3 + 需求变更 1 / D-67）。
 * 校验失败返回错误信息（编辑器红框提示、不写入）；
 * 校验通过走 updateProject（可撤销）并结束编辑。
 * 开始列：写 SNET（已有 SNET/MSO 更新日期）；被依赖顶回时 toast 提示。
 * 完成列：保持当前开始不变，按工作日数反算工期；<1 工作日拦截。
 */
import { useCallback } from 'react';
import { countWorkingDaysInclusive, parseDateOnly } from '@planmini/core';
import type { ISODate } from '@planmini/core';
import { useProjectStore } from '../store/projectStore';
import { useUiStore, type EditingCell, type EditableField } from '../store/uiStore';
import { applyPredecessors } from '../lib/dependencyOps';
import { parsePredecessorText } from '../lib/predecessorText';
import {
  MAX_DURATION,
  validateDuration,
  validateName,
  validateProgress,
} from '../lib/taskFieldValidation';
import { newId } from '../lib/id';

export interface WbsEditingApi {
  /** 提交编辑值；返回错误信息（红框），成功返回 null 并关闭编辑器 */
  commit(cell: EditingCell, raw: string): string | null;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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
  // D-83 教学式提示：指明「输入 WBS 编号语法」与「改用下拉勾选」两条出路
  if (parsed === null) {
    return '语法非法：请输入 WBS 编号+类型+滞后（如 1FS+0；多个用英文分号分隔）；或改用下拉勾选';
  }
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
    task.type = raw;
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

/** 开始列编辑（需求变更 1 / D-67）：写 SNET；已有 SNET/MSO 只更新日期 */
function commitStart(cell: EditingCell, raw: string): string | null {
  const date = raw.trim() as ISODate;
  if (!ISO_DATE_PATTERN.test(date)) return '请选择开始日期';
  const context = findTask(cell.taskId);
  if (!context) return '任务不存在';
  if (context.scheduled.isSummary) return '摘要任务的开始日期由子任务汇总，不可编辑';
  context.state.updateProject((draft) => {
    const task = draft.tasks.find((t) => t.id === cell.taskId);
    if (!task) return;
    if (task.constraint.type === 'SNET' || task.constraint.type === 'MSO') {
      task.constraint = { ...task.constraint, date };
    } else {
      task.constraint = { type: 'SNET', date };
    }
  }, '编辑开始日期');
  // 依赖顶回提醒：重算后该任务出现 CONSTRAINT_CONFLICT 警告 = 输入被依赖顶回（不许静默）
  const scheduled = useProjectStore.getState().schedule?.byId[cell.taskId];
  if (scheduled?.warnings.some((warning) => warning.code === 'CONSTRAINT_CONFLICT')) {
    useUiStore.getState().showNotice(`开始日期被前置依赖约束为 ${scheduled.start}`);
  }
  return null;
}

/** 完成列编辑（需求变更 1 / D-67）：保持当前开始不变，按工作日数反算工期 */
function commitFinish(cell: EditingCell, raw: string): string | null {
  const date = raw.trim() as ISODate;
  if (!ISO_DATE_PATTERN.test(date)) return '请选择完成日期';
  const context = findTask(cell.taskId);
  if (!context) return '任务不存在';
  if (context.scheduled.isSummary) return '摘要任务的完成日期由子任务汇总，不可编辑';
  if (context.task.type === 'milestone') return '里程碑的完成日期跟随开始日期，不可单独编辑';
  const duration = countWorkingDaysInclusive(
    parseDateOnly(context.scheduled.start),
    parseDateOnly(date),
    context.project.calendar,
  );
  if (duration < 1) {
    return '完成日期不能早于开始日期（工期至少 1 个工作日）';
  }
  if (duration > MAX_DURATION) {
    return `工期不能超过 ${MAX_DURATION} 个工作日`;
  }
  context.state.updateProject((draft) => {
    const task = draft.tasks.find((t) => t.id === cell.taskId);
    if (task) task.duration = duration;
  }, '编辑完成日期');
  return null;
}

/** 自定义列编辑字段前缀（EditingCell.field = `custom:<列 id>`） */
const CUSTOM_FIELD_PREFIX = 'custom:';
/** 数字列：允许小数与负数（如 -1.5、0.25、12） */
const NUMBER_PATTERN = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/;

/**
 * 自定义列单元格提交（需求变更 17 / D-86）：
 * text 原样；date 必须 YYYY-MM-DD；number 必须是数字（允许小数与负数）；
 * 非法值返回错误（红框，不写库）；空值 = 清除键；值无变化时不产历史。
 */
function commitCustomField(
  cell: EditingCell,
  columnId: string,
  raw: string,
  endEdit: () => void,
): string | null {
  const context = findTask(cell.taskId);
  if (!context) return '任务不存在';
  const column = context.project.customColumns?.find((item) => item.id === columnId);
  if (!column) return '自定义列不存在';
  const value = column.type === 'text' ? raw : raw.trim();
  if (column.type === 'date' && value !== '' && !ISO_DATE_PATTERN.test(value)) {
    return '日期格式应为 YYYY-MM-DD';
  }
  if (column.type === 'number' && value !== '' && !NUMBER_PATTERN.test(value)) {
    return '请输入数字（可含小数与负号）';
  }
  const current = context.task.customFields?.[columnId] ?? '';
  if (current === value) return finish(null, endEdit); // 空编辑/无改动不产历史
  context.state.updateProject((draft) => {
    const task = draft.tasks.find((t) => t.id === cell.taskId);
    if (!task) return;
    if (value === '') {
      if (task.customFields) {
        delete task.customFields[columnId];
        if (Object.keys(task.customFields).length === 0) delete task.customFields;
      }
      return;
    }
    task.customFields = { ...(task.customFields ?? {}), [columnId]: value };
  }, '编辑自定义列');
  return finish(null, endEdit);
}

export function useWbsEditing(): WbsEditingApi {
  const endEdit = useUiStore((state) => state.endEdit);

  const commit = useCallback(
    (cell: EditingCell, raw: string): string | null => {
      const field: EditableField = cell.field;
      if (field.startsWith(CUSTOM_FIELD_PREFIX)) {
        return commitCustomField(cell, field.slice(CUSTOM_FIELD_PREFIX.length), raw, endEdit);
      }
      if (field === 'predecessors') {
        return finish(commitPredecessors(cell, raw), endEdit);
      }
      if (field === 'type') {
        return finish(commitType(cell, raw), endEdit);
      }
      if (field === 'start') {
        return finish(commitStart(cell, raw), endEdit);
      }
      if (field === 'finish') {
        return finish(commitFinish(cell, raw), endEdit);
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
