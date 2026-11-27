/**
 * 甘特图背景网格层（主文档 6.3 第 1 层）。
 * 非工作日 #F5F5F5、节假日 #ECECEC 竖条；每日浅灰竖线；周/月分隔线加深。
 * 今日线（2px 红虚线 + 「今天」标注）单独导出，渲染在任务条与箭头之上（第 5 层）。
 */
import { isWorkingDay, parseDateOnly } from '@planmini/core';
import type { WorkCalendar } from '@planmini/core';
import { useMemo } from 'react';
import {
  COLOR_GRID_LINE,
  COLOR_GRID_LINE_MAJOR,
  COLOR_HOLIDAY,
  COLOR_NON_WORKING,
  COLOR_TODAY,
} from './ganttConstants';
import { addCalendarDays, dayWidthAt, daysBetween, xForDate, type GanttTimeline } from './timeline';

interface GanttGridProps {
  timeline: GanttTimeline;
  calendar: WorkCalendar;
  /** 行区高度（= 可见行数 × 行高） */
  height: number;
}

export function GanttGrid({ timeline, calendar, height }: GanttGridProps) {
  const holidaySet = useMemo(() => new Set(calendar.holidays), [calendar.holidays]);

  const shading = useMemo(() => {
    const items: Array<{ x: number; width: number; color: string; date: string }> = [];
    for (let i = 0; i < timeline.dayCount; i++) {
      const date = addCalendarDays(timeline.axisStart, i);
      const parsed = parseDateOnly(date);
      if (isWorkingDay(parsed, calendar)) continue;
      items.push({
        x: timeline.dayOffsets[i] ?? 0,
        width: dayWidthAt(timeline, i),
        color: holidaySet.has(date) ? COLOR_HOLIDAY : COLOR_NON_WORKING,
        date,
      });
    }
    return items;
  }, [timeline, calendar, holidaySet]);

  return (
    <div data-testid="gantt-grid" className="absolute inset-0" style={{ height }}>
      {shading.map((item) => (
        <div
          key={item.date}
          data-testid="gantt-nonworking"
          data-date={item.date}
          className="absolute top-0"
          style={{ left: item.x, width: item.width, height, backgroundColor: item.color }}
        />
      ))}
      {timeline.lowerUnits.map((cell) => (
        <div
          key={`lower-${cell.start}`}
          data-testid="gantt-grid-line"
          className="absolute top-0"
          style={{ left: cell.x, width: 1, height, backgroundColor: COLOR_GRID_LINE }}
        />
      ))}
      {timeline.upperUnits.map((cell) => (
        <div
          key={`upper-${cell.start}`}
          data-testid="gantt-grid-line-major"
          className="absolute top-0"
          style={{ left: cell.x, width: 1, height, backgroundColor: COLOR_GRID_LINE_MAJOR }}
        />
      ))}
    </div>
  );
}

interface TodayLineProps {
  timeline: GanttTimeline;
  /** 今天日期；默认由调用方传入当前日期（便于测试注入） */
  today: string;
  height: number;
}

/** 今日线：2px 红色虚线，顶部标注「今天」（主文档 2.4.1） */
export function GanttTodayLine({ timeline, today, height }: TodayLineProps) {
  const index = daysBetween(timeline.axisStart, today);
  if (index < 0 || index >= timeline.dayCount) return null;
  const x = xForDate(timeline, today);
  return (
    <div className="pointer-events-none absolute top-0 z-20" style={{ left: x, height }}>
      <div
        data-testid="gantt-today-line"
        className="h-full"
        style={{ width: 2, borderLeft: `2px dashed ${COLOR_TODAY}` }}
      />
      <span
        data-testid="gantt-today-label"
        className="absolute whitespace-nowrap text-[10px] font-medium leading-none"
        style={{ left: 4, top: 2, color: COLOR_TODAY }}
      >
        今天
      </span>
    </div>
  );
}
