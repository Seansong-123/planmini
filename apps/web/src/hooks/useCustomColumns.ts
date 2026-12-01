/**
 * WBS 自定义列定义维护（需求变更 17 / D-86）。
 * 增列 / 改名 / 删列全部走 projectStore.updateProject：
 * 一次操作一条历史、可撤销；校验失败返回中文错误信息（调用方内联提示，不写库）。
 * 列值存 Task.customFields，删列时一并清除所有任务的该列值（同一历史）。
 */
import { MAX_CUSTOM_COLUMNS, type CustomColumn, type CustomColumnType } from '@planmini/core';
import { useCallback } from 'react';
import { newId } from '../lib/id';
import { useProjectStore } from '../store/projectStore';

/** 列名归一化：去首尾空白 */
export function normalizeColumnLabel(raw: string): string {
  return raw.trim();
}

/**
 * 列名校验：非空、去重（excludeId 用于改名时排除自身）。
 * 返回中文错误信息或 null。
 */
export function validateCustomColumnLabel(
  label: string,
  columns: CustomColumn[],
  excludeId?: string,
): string | null {
  if (label === '') return '列名不能为空';
  if (columns.some((column) => column.id !== excludeId && column.label.trim() === label)) {
    return `列名「${label}」已存在`;
  }
  return null;
}

export interface CustomColumnsApi {
  /** 新增列：成功返回 null，校验失败返回错误信息（不写库） */
  addColumn(label: string, type: CustomColumnType): string | null;
  /** 重命名列：成功返回 null，校验失败返回错误信息（不写库） */
  renameColumn(id: string, label: string): string | null;
  /** 删除列并清除所有任务的该列值（一次撤销） */
  removeColumn(id: string): void;
}

export function useCustomColumns(): CustomColumnsApi {
  const addColumn = useCallback((label: string, type: CustomColumnType): string | null => {
    const state = useProjectStore.getState();
    const columns = state.project?.customColumns ?? [];
    if (columns.length >= MAX_CUSTOM_COLUMNS) {
      return `自定义列最多 ${MAX_CUSTOM_COLUMNS} 列`;
    }
    const normalized = normalizeColumnLabel(label);
    const error = validateCustomColumnLabel(normalized, columns);
    if (error !== null) return error;
    state.updateProject((draft) => {
      draft.customColumns = [
        ...(draft.customColumns ?? []),
        { id: newId(), label: normalized, type },
      ];
    }, '新增自定义列');
    return null;
  }, []);

  const renameColumn = useCallback((id: string, label: string): string | null => {
    const state = useProjectStore.getState();
    const columns = state.project?.customColumns ?? [];
    const target = columns.find((column) => column.id === id);
    if (!target) return '自定义列不存在';
    const normalized = normalizeColumnLabel(label);
    const error = validateCustomColumnLabel(normalized, columns, id);
    if (error !== null) return error;
    if (normalized === target.label) return null; // 无改动不产历史
    state.updateProject((draft) => {
      const column = draft.customColumns?.find((item) => item.id === id);
      if (column) column.label = normalized;
    }, '重命名自定义列');
    return null;
  }, []);

  const removeColumn = useCallback((id: string): void => {
    const state = useProjectStore.getState();
    const project = state.project;
    if (!project?.customColumns?.some((column) => column.id === id)) return;
    state.updateProject((draft) => {
      draft.customColumns = (draft.customColumns ?? []).filter((column) => column.id !== id);
      for (const task of draft.tasks) {
        if (task.customFields && id in task.customFields) {
          delete task.customFields[id];
          if (Object.keys(task.customFields).length === 0) delete task.customFields;
        }
      }
    }, '删除自定义列');
  }, []);

  return { addColumn, renameColumn, removeColumn };
}
