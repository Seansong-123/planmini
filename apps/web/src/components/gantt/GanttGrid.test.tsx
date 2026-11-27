/**
 * 背景网格测试（12.5 M4-1：周末/节假日阴影正确、今日线位置误差 ≤1px）。
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { WorkCalendar } from '@planmini/core';
import { buildTimeline, viewportRange, xForDate } from './timeline';
import { GanttGrid, GanttTodayLine } from './GanttGrid';

const VIEW = viewportRange('2026-01-05', '2026-02-09');
const CALENDAR: WorkCalendar = {
  workdays: [1, 2, 3, 4, 5],
  holidays: ['2026-01-07'],
  hoursPerDay: 8,
};

/** jsdom 会把颜色规范化为 rgb() 形式 */
const RGB_NON_WORKING = 'rgb(245, 245, 245)';
const RGB_HOLIDAY = 'rgb(236, 236, 236)';
const RGB_GRID_MAJOR = 'rgb(203, 213, 225)';

describe('GanttGrid 非工作日与网格线', () => {
  it('周六周日渲染 #F5F5F5 竖条（2026-01-03/04）', () => {
    const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');
    render(<GanttGrid timeline={t} calendar={CALENDAR} height={320} />);
    const nonWorking = screen.getAllByTestId('gantt-nonworking');
    const saturday = nonWorking[0]!;
    expect(saturday.dataset.date).toBe('2026-01-03'); // 轴起点后的第一个非工作日
    expect(saturday.style.backgroundColor).toBe(RGB_NON_WORKING);
    expect(saturday.style.width).toBe('32px');
    const sunday = nonWorking.find((el) => el.dataset.date === '2026-01-04');
    expect(sunday?.style.backgroundColor).toBe(RGB_NON_WORKING);
    // 2026-01-02（周五）工作日：无竖条
    expect(nonWorking.some((el) => el.dataset.date === '2026-01-02')).toBe(false);
  });

  it('节假日渲染更深的 #ECECEC（2026-01-07 周三）', () => {
    const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');
    render(<GanttGrid timeline={t} calendar={CALENDAR} height={320} />);
    const holiday = screen
      .getAllByTestId('gantt-nonworking')
      .find((el) => el.dataset.date === '2026-01-07');
    expect(holiday?.style.backgroundColor).toBe(RGB_HOLIDAY);
  });

  it('日缩放：每月边界有加深分隔线（12/1 月边界 x=96px）', () => {
    const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');
    render(<GanttGrid timeline={t} calendar={CALENDAR} height={320} />);
    const majorLines = screen.getAllByTestId('gantt-grid-line-major');
    const janBoundary = majorLines.find((el) => el.style.left === '96px');
    expect(janBoundary?.style.backgroundColor).toBe(RGB_GRID_MAJOR);
    expect(screen.getAllByTestId('gantt-grid-line').length).toBe(t.lowerUnits.length);
  });
});

describe('GanttTodayLine 今日线', () => {
  it('2px 红虚线，位置 = 当日左缘（误差 ≤1px），顶部标「今天」', () => {
    const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');
    render(<GanttTodayLine timeline={t} today="2026-01-15" height={320} />);
    const line = screen.getByTestId('gantt-today-line');
    const expectedX = xForDate(t, '2026-01-15');
    const wrapper = line.parentElement!;
    expect(Math.abs(parseFloat(wrapper.style.left) - expectedX)).toBeLessThanOrEqual(1);
    expect(line.style.borderLeft).toContain('dashed');
    expect(screen.getByTestId('gantt-today-label').textContent).toBe('今天');
  });

  it('今天在轴范围外时不渲染', () => {
    const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');
    render(<GanttTodayLine timeline={t} today="2027-06-01" height={320} />);
    expect(screen.queryByTestId('gantt-today-line')).toBeNull();
  });
});
