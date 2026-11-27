/**
 * 拖拽几何纯函数（主文档 6.5 / 12.6 M5-2）。
 * deltaDays 换算、拖动新开始（SNET 顺延）、拖右端改工期反算、热区判定。
 * 与 React/Store 解耦，便于 jsdom 纯函数测试。
 */
import { countWorkingDaysInclusive, nextWorkingDay, parseDateOnly } from '@planmini/core';
import type { ISODate, WorkCalendar } from '@planmini/core';
import { addCalendarDays, type GanttTimeline } from './timeline';

/** 平均每日像素宽度（月/季缩放下按总宽 ÷ 总天数，D-44 口径） */
export function pxPerDayOf(timeline: GanttTimeline): number {
  return timeline.totalWidth / timeline.dayCount;
}

/** 拖拽位移 → 日历日数（四舍五入） */
export function computeDeltaDays(dx: number, pxPerDay: number): number {
  return Math.round(dx / pxPerDay);
}

/** 拖动后的新开始日期：原开始 + delta 日历日；非工作日顺延到下一工作日（主文档 6.5） */
export function resolveMovedStart(
  originalStart: ISODate,
  deltaDays: number,
  calendar: WorkCalendar,
): ISODate {
  const moved = addCalendarDays(originalStart, deltaDays);
  return formatDate(nextWorkingDay(parseDateOnly(moved), calendar));
}

function formatDate(date: Date): ISODate {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * 拖右端后的新工期：newFinish = 原完成 + delta 日历日；
 * duration = [start, newFinish] 闭区间工作日数；<1 返回 null（取消，主文档 6.5）。
 */
export function resolveResizeDuration(
  start: ISODate,
  originalFinish: ISODate,
  deltaDays: number,
  calendar: WorkCalendar,
): number | null {
  const newFinish = addCalendarDays(originalFinish, deltaDays);
  const duration = countWorkingDaysInclusive(
    parseDateOnly(start),
    parseDateOnly(newFinish),
    calendar,
  );
  if (duration < 1) return null;
  return duration;
}

export type BarHotZone = 'resize' | 'link-out' | 'link-in' | 'body';

/**
 * 任务条热区判定（主文档 6.5）：
 * 右端 0–6px 改工期、右端 6–14px 拖出依赖、左端 0–10px 接收依赖、其余主体。
 * 窄条退化：右端 6px 恒为改工期；≤10px 宽左侧保主体供拖动；≤24px 宽不设 link-out
 * （保证至少留有一段可拖动主体）。
 */
export function barHotZone(barWidth: number, offsetX: number): BarHotZone {
  const fromRight = barWidth - offsetX;
  const fromLeft = offsetX;
  if (fromRight <= 6) return 'resize';
  if (barWidth > 10 && fromLeft < 10) return 'link-in';
  if (barWidth > 24 && fromRight <= 14) return 'link-out';
  return 'body';
}
