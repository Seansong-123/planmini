/**
 * 甘特图缩放级别定义（主文档 2.4.1）。
 * 放在 lib 层供 uiStore / WbsToolbar / gantt 组件共用，避免 store 依赖组件目录。
 */

export type GanttZoom = 'day' | 'week' | 'month' | 'quarter';

/** 缩放顺序：day 最细，quarter 最粗（Ctrl+滚轮按此步进） */
export const GANTT_ZOOM_ORDER: GanttZoom[] = ['day', 'week', 'month', 'quarter'];

export const GANTT_ZOOM_LABELS: Record<GanttZoom, string> = {
  day: '日',
  week: '周',
  month: '月',
  quarter: '季',
};
