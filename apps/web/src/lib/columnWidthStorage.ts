/**
 * WBS 列宽 localStorage 持久化（需求变更 4 / D-70）。
 * 列宽属于 UI 偏好：不进 Project 数据、不走 updateProject、不产生撤销历史、
 * 不进 JSON 导入导出。key 含应用版本前缀，格式变更时换前缀即弃用旧数据。
 */
import type { WbsColumnField } from '../components/wbs/wbsColumns';
import { clampColumnWidth, defaultColumnWidths, WBS_COLUMNS } from '../components/wbs/wbsColumns';

export const COLUMN_WIDTHS_STORAGE_KEY = 'planmini.v1.wbsColumnWidths';

export type ColumnWidths = Record<WbsColumnField, number>;

export function loadColumnWidths(): ColumnWidths {
  const defaults = defaultColumnWidths();
  try {
    const raw = window.localStorage.getItem(COLUMN_WIDTHS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return defaults;
    const record = parsed as Record<string, unknown>;
    const merged = { ...defaults };
    for (const col of WBS_COLUMNS) {
      const value = record[col.field];
      if (typeof value === 'number' && Number.isFinite(value)) {
        merged[col.field] = clampColumnWidth(col.field, value);
      }
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function saveColumnWidths(widths: ColumnWidths): void {
  try {
    window.localStorage.setItem(COLUMN_WIDTHS_STORAGE_KEY, JSON.stringify(widths));
  } catch {
    // 隐私模式/配额满：列宽退化为会话内有效，不阻断主流程
  }
}
