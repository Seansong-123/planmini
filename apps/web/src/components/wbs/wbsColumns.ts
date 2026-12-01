/**
 * WBS 树表列定义（主文档 2.3.1；总浮时列见需求变更 16 / D-84；自定义列见 D-86）。
 * 宽度与可编辑性以主文档为准；主文档 12 列合计 1280px，D-84 增总浮时 88px 后合计 1368px，对应最小视口宽度。
 */
import type { CustomColumnType } from '@planmini/core';

export type WbsColumnField =
  | 'wbs'
  | 'name'
  | 'type'
  | 'duration'
  | 'start'
  | 'finish'
  | 'predecessors'
  | 'owner'
  | 'progress'
  | 'critical'
  | 'totalFloat'
  | 'notes';

export interface WbsColumnMeta {
  field: WbsColumnField;
  label: string;
  width: number;
  /** 摘要行是否允许编辑（M3-2 行内编辑使用） */
  editableOnSummary: boolean;
  /** 叶子行是否允许编辑 */
  editableOnLeaf: boolean;
  /** 列头 tooltip 说明（可选） */
  hint?: string;
}

export const WBS_COLUMNS: WbsColumnMeta[] = [
  { field: 'wbs', label: 'WBS', width: 72, editableOnSummary: false, editableOnLeaf: false },
  { field: 'name', label: '任务名称', width: 280, editableOnSummary: true, editableOnLeaf: true },
  { field: 'type', label: '任务类型', width: 88, editableOnSummary: false, editableOnLeaf: true },
  {
    field: 'duration',
    label: '工期(工作日)',
    width: 88,
    editableOnSummary: false,
    editableOnLeaf: true,
  },
  {
    field: 'start',
    label: '开始',
    width: 104,
    editableOnSummary: false,
    editableOnLeaf: true,
    hint: '双击编辑开始日期（写入 SNET 约束，依赖更晚时以依赖为准）',
  },
  {
    field: 'finish',
    label: '完成',
    width: 104,
    editableOnSummary: false,
    editableOnLeaf: true,
    hint: '双击编辑完成日期（保持开始不变，反算工期）',
  },
  {
    field: 'predecessors',
    label: '前置任务',
    width: 160,
    editableOnSummary: false,
    editableOnLeaf: true,
  },
  { field: 'owner', label: '负责人', width: 96, editableOnSummary: false, editableOnLeaf: true },
  { field: 'progress', label: '进度', width: 72, editableOnSummary: false, editableOnLeaf: true },
  {
    field: 'critical',
    label: '关键',
    width: 56,
    editableOnSummary: false,
    editableOnLeaf: false,
    hint: '★ = 手动重点关注',
  },
  {
    field: 'totalFloat',
    label: '总浮时',
    width: 88,
    editableOnSummary: false,
    editableOnLeaf: false,
    hint: '总浮时（工作日）：任务可延迟而不影响项目完工的缓冲；0=关键',
  },
  { field: 'notes', label: '备注', width: 160, editableOnSummary: false, editableOnLeaf: true },
];

/** 表格最小宽度 = 各列宽之和（主文档 12 列合计 1280 + D-84 总浮时 88 = 1368；默认列宽下的值，实际宽度见 uiStore.columnWidths） */
export const WBS_TABLE_MIN_WIDTH = WBS_COLUMNS.reduce((sum, col) => sum + col.width, 0);

export const WBS_ROW_HEIGHT = 32;
/**
 * 吸顶表头高度（56px）。
 * 主文档 2.4.1 规定甘特图两级表头 56px；左右面板行要一一对齐，
 * WBS 表头必须与甘特表头等高（D-43）。
 */
export const WBS_HEADER_HEIGHT = 56;

/**
 * 列宽拖拽调整（需求变更 4 / D-70）。
 * 每列最小宽度：文本列（名称/前置/备注）≥80px，窄列 ≥40px，
 * 日期列 ≥64px 保证 YYYY-MM-DD 完整可读；上限统一 600px。
 * 主文档 2.3.1 的列宽为默认值与双击恢复的基准。
 */
const TEXT_COLUMN_MIN_WIDTH = 80;
const NARROW_COLUMN_MIN_WIDTH = 40;
const DATE_COLUMN_MIN_WIDTH = 64;
export const WBS_COLUMN_MAX_WIDTH = 600;

const WBS_COLUMN_MIN_WIDTHS: Record<WbsColumnField, number> = {
  wbs: NARROW_COLUMN_MIN_WIDTH,
  name: TEXT_COLUMN_MIN_WIDTH,
  type: NARROW_COLUMN_MIN_WIDTH,
  duration: NARROW_COLUMN_MIN_WIDTH,
  start: DATE_COLUMN_MIN_WIDTH,
  finish: DATE_COLUMN_MIN_WIDTH,
  predecessors: TEXT_COLUMN_MIN_WIDTH,
  owner: NARROW_COLUMN_MIN_WIDTH,
  progress: NARROW_COLUMN_MIN_WIDTH,
  critical: NARROW_COLUMN_MIN_WIDTH,
  totalFloat: NARROW_COLUMN_MIN_WIDTH,
  notes: TEXT_COLUMN_MIN_WIDTH,
};

export function defaultColumnWidth(field: WbsColumnField): number {
  const col = WBS_COLUMNS.find((c) => c.field === field);
  return col?.width ?? NARROW_COLUMN_MIN_WIDTH;
}

export function clampColumnWidth(field: WbsColumnField, width: number): number {
  const min = WBS_COLUMN_MIN_WIDTHS[field];
  return Math.min(Math.max(Math.round(width), min), WBS_COLUMN_MAX_WIDTH);
}

export function defaultColumnWidths(): Record<WbsColumnField, number> {
  return Object.fromEntries(WBS_COLUMNS.map((col) => [col.field, col.width])) as Record<
    WbsColumnField,
    number
  >;
}

/* ---------------------------------------------------------------------------
 * 自定义列（需求变更 17 / D-86）
 * 列定义存 Project.customColumns；列宽仍按字符串键存 uiStore/localStorage，
 * 内置列用 field、自定义列用列 id。默认宽：文本 120、日期 104、数字 88。
 * ------------------------------------------------------------------------- */

export const CUSTOM_COLUMN_DEFAULT_WIDTHS: Record<CustomColumnType, number> = {
  text: 120,
  date: 104,
  number: 88,
};

const CUSTOM_COLUMN_MIN_WIDTHS: Record<CustomColumnType, number> = {
  text: TEXT_COLUMN_MIN_WIDTH,
  date: DATE_COLUMN_MIN_WIDTH,
  number: NARROW_COLUMN_MIN_WIDTH,
};

/** 是否内置列字段（决定列宽钳制与默认值来源） */
export function isWbsColumnField(key: string): key is WbsColumnField {
  return WBS_COLUMNS.some((col) => col.field === key);
}

/** 按列键取默认宽度：内置列查 WBS_COLUMNS，自定义列按类型（未知类型退化为窄列） */
export function defaultWidthForKey(key: string, type?: CustomColumnType): number {
  if (isWbsColumnField(key)) return defaultColumnWidth(key);
  return type ? CUSTOM_COLUMN_DEFAULT_WIDTHS[type] : CUSTOM_COLUMN_DEFAULT_WIDTHS.number;
}

/** 按列键钳制宽度：内置列既有规则；自定义列按类型最小宽（文本 80 / 日期 64 / 数字 40），上限 600 */
export function clampWidthForKey(key: string, width: number, type?: CustomColumnType): number {
  if (isWbsColumnField(key)) return clampColumnWidth(key, width);
  const min = type ? CUSTOM_COLUMN_MIN_WIDTHS[type] : NARROW_COLUMN_MIN_WIDTH;
  return Math.min(Math.max(Math.round(width), min), WBS_COLUMN_MAX_WIDTH);
}

/**
 * 近关键阈值（需求变更 16 / D-84 追加，工作日）：
 * deadline 驱动的项目里 CPM 关键路径会退化为单项，准关键链靠「0 < 总浮时 ≤ 阈值」判定。
 * 阈值是 UI 展示偏好：存 uiStore 会话内有效，不进 Project 数据、不持久化、不产历史。
 */
export const NEAR_CRITICAL_DEFAULT_THRESHOLD = 5;
export const NEAR_CRITICAL_MIN_THRESHOLD = 1;
export const NEAR_CRITICAL_MAX_THRESHOLD = 20;

export function clampNearCriticalThreshold(value: number): number {
  if (!Number.isFinite(value)) return NEAR_CRITICAL_DEFAULT_THRESHOLD;
  return Math.min(
    Math.max(Math.round(value), NEAR_CRITICAL_MIN_THRESHOLD),
    NEAR_CRITICAL_MAX_THRESHOLD,
  );
}

/** 近关键判定：非关键任务且 0 < totalFloat ≤ 阈值（关键任务 float=0 不算近关键） */
export function isNearCritical(
  task: { totalFloat: number; isCritical: boolean },
  threshold: number,
): boolean {
  return !task.isCritical && task.totalFloat > 0 && task.totalFloat <= threshold;
}

/** 近关键提示色（橙）：WBS 浮时数值文字用；白底对比 5.3:1 满足 axe AA */
export const COLOR_NEAR_CRITICAL_TEXT = '#B45309';
