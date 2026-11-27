/**
 * 甘特图时间轴几何（主文档 6.2 / 2.4.1 / 12.5 M4-1）。
 *
 * - X 轴单位是日历日（不是工作日）；daysBetween 用 UTC 中午计算，避免 DST 干扰；
 * - 四种缩放：日 32px/天、周 56px/周、月 40px/月、季 32px/季；
 * - 月/季缩放下「每天宽度 = 单元宽度 ÷ 单元天数」，任务条坐标与表头分格严格对齐；
 * - 视口范围 = 项目最早开始前 7 天 到 最晚完成后 30 天；
 * - 轴起点对齐到缩放单元（月/季缩放对齐到当月/当季第一天），表头与网格按单元遍历。
 */
import { formatDateOnly, parseDateOnly } from '@planmini/core';
import type { ISODate } from '@planmini/core';
import type { GanttZoom } from '../../lib/ganttZoom';

const MS_PER_DAY = 86400000;
/** 本地解析后的中午时刻（与 core/calendar 一致，避开 DST） */
const NOON = 12;

export const DAY_ZOOM_PX = 32;
export const WEEK_ZOOM_PX = 56;
export const MONTH_ZOOM_PX = 40;
export const QUARTER_ZOOM_PX = 32;

/** 表头分格粒度：上层「月/季」、下层「日/周」按缩放级别切换 */
export type UnitGranularity = 'day' | 'week' | 'month' | 'quarter';

export interface GanttUnitCell {
  /** 单元第一天（可能是轴外的自然单元起点，用于取标签） */
  start: ISODate;
  /** 单元左边缘 x（px，相对轴起点） */
  x: number;
  /** 单元宽度（px；被轴边界截断时为可见部分宽度） */
  width: number;
  label: string;
}

export interface GanttTimeline {
  zoom: GanttZoom;
  viewStart: ISODate;
  viewEnd: ISODate;
  /** 轴起点（对齐缩放单元） */
  axisStart: ISODate;
  /** 轴最后一天（闭区间） */
  axisEnd: ISODate;
  dayCount: number;
  totalWidth: number;
  /** dayOffsets[i] = 第 i 天左边缘 x；最后一项 = totalWidth */
  dayOffsets: number[];
  upperUnits: GanttUnitCell[];
  lowerUnits: GanttUnitCell[];
}

function utcNoon(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), NOON);
}

/** 两个日历日之间的天数（UTC 中午计算，主文档 6.2） */
export function daysBetween(from: ISODate, to: ISODate): number {
  return Math.round((utcNoon(parseDateOnly(to)) - utcNoon(parseDateOnly(from))) / MS_PER_DAY);
}

/** 日历日加减 n 天 */
export function addCalendarDays(date: ISODate, days: number): ISODate {
  const d = parseDateOnly(date);
  return formatDateOnly(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, NOON));
}

/** 视口范围：项目最早开始前 7 天 到 最晚完成后 30 天 */
export function viewportRange(
  projectStart: ISODate,
  projectFinish: ISODate,
): { viewStart: ISODate; viewEnd: ISODate } {
  return {
    viewStart: addCalendarDays(projectStart, -7),
    viewEnd: addCalendarDays(projectFinish, 30),
  };
}

function daysInMonth(y: number, m0: number): number {
  return new Date(y, m0 + 1, 0).getDate();
}

/** 单元起始日：day=当天；week=周一；month=当月 1 日；quarter=当季首日 */
function startOfUnit(g: UnitGranularity, date: ISODate): ISODate {
  const d = parseDateOnly(date);
  if (g === 'day') return date;
  if (g === 'week') {
    const offset = (d.getDay() + 6) % 7; // 周一为一周开始
    return formatDateOnly(new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset, NOON));
  }
  if (g === 'month') {
    return formatDateOnly(new Date(d.getFullYear(), d.getMonth(), 1, NOON));
  }
  return formatDateOnly(new Date(d.getFullYear(), d.getMonth() - (d.getMonth() % 3), 1, NOON));
}

/** 单元结束后的第一天（= 下一单元起点） */
function nextUnit(g: UnitGranularity, unitStart: ISODate): ISODate {
  const d = parseDateOnly(unitStart);
  switch (g) {
    case 'day':
      return formatDateOnly(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, NOON));
    case 'week':
      return formatDateOnly(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7, NOON));
    case 'month':
      return formatDateOnly(new Date(d.getFullYear(), d.getMonth() + 1, 1, NOON));
    case 'quarter':
      return formatDateOnly(new Date(d.getFullYear(), d.getMonth() + 3, 1, NOON));
  }
}

/** 单元覆盖的日历日数量 */
function daysInUnit(g: UnitGranularity, unitStart: ISODate): number {
  const d = parseDateOnly(unitStart);
  switch (g) {
    case 'day':
      return 1;
    case 'week':
      return 7;
    case 'month':
      return daysInMonth(d.getFullYear(), d.getMonth());
    case 'quarter': {
      // 必须锚定到季度首月（12 月不属于「12/1/2 月」窗口，而属于 Q4）
      const quarterStart = d.getMonth() - (d.getMonth() % 3);
      let total = 0;
      for (let i = 0; i < 3; i++) {
        total += daysInMonth(d.getFullYear(), quarterStart + i);
      }
      return total;
    }
  }
}

function zoomUnitWidth(zoom: GanttZoom): number {
  switch (zoom) {
    case 'day':
      return DAY_ZOOM_PX;
    case 'week':
      return WEEK_ZOOM_PX;
    case 'month':
      return MONTH_ZOOM_PX;
    case 'quarter':
      return QUARTER_ZOOM_PX;
  }
}

/** 表头上层粒度：日/周缩放用月，月/季缩放用季 */
function upperGranularity(zoom: GanttZoom): UnitGranularity {
  return zoom === 'day' || zoom === 'week' ? 'month' : 'quarter';
}

/** 表头下层粒度：日缩放用日，其余用周（季缩放下层用月） */
function lowerGranularity(zoom: GanttZoom): UnitGranularity {
  switch (zoom) {
    case 'day':
      return 'day';
    case 'week':
    case 'month':
      return 'week';
    case 'quarter':
      return 'month';
  }
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function unitLabel(g: UnitGranularity, unitStart: ISODate, width: number): string {
  const d = parseDateOnly(unitStart);
  switch (g) {
    case 'day':
      return String(d.getDate());
    case 'week':
      // 月/季缩放下周单元仅约 9px，放不下标签
      return width >= 24 ? `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` : '';
    case 'month':
      // 季缩放下层月单元仅约 10px：退化为月份数字；周缩放截断月用「N月」
      if (width >= 40) return `${d.getFullYear()}年${d.getMonth() + 1}月`;
      return width >= 14 ? `${d.getMonth() + 1}月` : String(d.getMonth() + 1);
    case 'quarter':
      // 季缩放上层单元仅 32px 宽，放不下年份
      return width >= 80
        ? `${d.getFullYear()}年Q${Math.floor(d.getMonth() / 3) + 1}`
        : `Q${Math.floor(d.getMonth() / 3) + 1}`;
  }
}

/** 遍历 [axisStart, 轴末] 覆盖的单元；首个/末个单元按轴边界截断 */
function unitCells(
  g: UnitGranularity,
  axisStart: ISODate,
  dayCount: number,
  dayOffsets: number[],
): GanttUnitCell[] {
  const cells: GanttUnitCell[] = [];
  let unit = startOfUnit(g, axisStart);
  while (daysBetween(axisStart, unit) < dayCount) {
    const d0 = daysBetween(axisStart, unit);
    // 首个单元可能早于轴起点（如轴起点对齐周而上层按月）：截去轴前部分
    const from = Math.max(d0, 0);
    const visibleEnd = Math.min(d0 + daysInUnit(g, unit), dayCount);
    const span = visibleEnd - from;
    if (span <= 0) {
      unit = nextUnit(g, unit);
      continue;
    }
    const x0 = dayOffsets[from] ?? 0;
    const x1 = dayOffsets[visibleEnd] ?? 0;
    cells.push({ start: unit, x: x0, width: x1 - x0, label: unitLabel(g, unit, x1 - x0) });
    unit = nextUnit(g, unit);
  }
  return cells;
}

function computeDayOffsets(axisStart: ISODate, dayCount: number, zoom: GanttZoom): number[] {
  const offsets = new Array<number>(dayCount + 1);
  const unitWidth = zoomUnitWidth(zoom);
  let x = 0;
  let cursor = axisStart;
  for (let i = 0; i < dayCount; i++) {
    offsets[i] = x;
    x += unitWidth / daysInUnit(zoom, cursor);
    cursor = addCalendarDays(cursor, 1);
  }
  offsets[dayCount] = x;
  return offsets;
}

/** 构建时间轴（纯函数；月/季缩放的轴起点对齐到当月/当季第一天） */
export function buildTimeline(
  viewStart: ISODate,
  viewEnd: ISODate,
  zoom: GanttZoom,
): GanttTimeline {
  const axisStart = startOfUnit(zoom, viewStart);
  const afterEnd = nextUnit(zoom, startOfUnit(zoom, viewEnd));
  const dayCount = Math.max(daysBetween(axisStart, afterEnd), 1);
  const dayOffsets = computeDayOffsets(axisStart, dayCount, zoom);
  const totalWidth = dayOffsets[dayCount] ?? 0;
  return {
    zoom,
    viewStart,
    viewEnd,
    axisStart,
    axisEnd: addCalendarDays(axisStart, dayCount - 1),
    dayCount,
    totalWidth,
    dayOffsets,
    upperUnits: unitCells(upperGranularity(zoom), axisStart, dayCount, dayOffsets),
    lowerUnits: unitCells(lowerGranularity(zoom), axisStart, dayCount, dayOffsets),
  };
}

function dayIndex(t: GanttTimeline, date: ISODate): number {
  return Math.min(Math.max(daysBetween(t.axisStart, date), 0), t.dayCount);
}

/** 日期 → x 坐标（px；轴外日期钳制到轴两端，误差 ≤1px 的前提是同一 timeline 内计算） */
export function xForDate(t: GanttTimeline, date: ISODate): number {
  return t.dayOffsets[dayIndex(t, date)] ?? t.totalWidth;
}

/** x 坐标 → 日期（取该 x 落入的那一天；用于 Ctrl+滚轮缩放锚点） */
export function dateForX(t: GanttTimeline, x: number): ISODate {
  const clamped = Math.min(Math.max(x, 0), Math.max(t.totalWidth - 1, 0));
  let index = 0;
  while (index < t.dayCount - 1 && (t.dayOffsets[index + 1] ?? 0) <= clamped) {
    index++;
  }
  return addCalendarDays(t.axisStart, index);
}

/** 第 i 天的宽度（px） */
export function dayWidthAt(t: GanttTimeline, index: number): number {
  const i = Math.min(Math.max(index, 0), t.dayCount - 1);
  return (t.dayOffsets[i + 1] ?? 0) - (t.dayOffsets[i] ?? 0);
}

export interface BarRect {
  x: number;
  width: number;
}

/** 任务/摘要条矩形：从开始日左缘到完成日次日开始前（日历日跨度） */
export function barRect(t: GanttTimeline, start: ISODate, finish: ISODate): BarRect {
  const x0 = xForDate(t, start);
  const x1 = xForDate(t, addCalendarDays(finish, 1));
  return { x: x0, width: Math.max(x1 - x0, 0) };
}

/** 里程碑中心 x（所在日中心） */
export function milestoneCenterX(t: GanttTimeline, date: ISODate): number {
  const index = dayIndex(t, date);
  return xForDate(t, date) + dayWidthAt(t, index) / 2;
}
