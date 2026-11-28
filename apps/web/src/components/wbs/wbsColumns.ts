/**
 * WBS 树表列定义（主文档 2.3.1）。
 * 宽度与可编辑性以主文档为准；合计 1280px，对应最小视口宽度。
 */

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
  { field: 'notes', label: '备注', width: 160, editableOnSummary: false, editableOnLeaf: true },
];

/** 表格最小宽度 = 各列宽之和（主文档列宽合计恰为 1280） */
export const WBS_TABLE_MIN_WIDTH = WBS_COLUMNS.reduce((sum, col) => sum + col.width, 0);

export const WBS_ROW_HEIGHT = 32;
/**
 * 吸顶表头高度（56px）。
 * 主文档 2.4.1 规定甘特图两级表头 56px；左右面板行要一一对齐，
 * WBS 表头必须与甘特表头等高（D-43）。
 */
export const WBS_HEADER_HEIGHT = 56;
