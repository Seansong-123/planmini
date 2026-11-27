/**
 * 两级表头测试（12.5 M4-1）。
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildTimeline, viewportRange } from './timeline';
import { GanttHeader } from './GanttHeader';

const VIEW = viewportRange('2026-01-05', '2026-02-09');

describe('GanttHeader 两级表头', () => {
  it('日缩放：上层 4 个月格、下层 73 个日格，总高 56px', () => {
    const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');
    render(<GanttHeader timeline={t} />);
    const header = screen.getByTestId('gantt-header');
    expect(header.style.height).toBe('56px');
    expect(header.style.width).toBe(`${t.totalWidth}px`);
    expect(screen.getByTestId('gantt-header-upper').style.height).toBe('28px');
    expect(screen.getAllByTestId('gantt-header-upper-cell')).toHaveLength(4);
    expect(screen.getAllByTestId('gantt-header-lower-cell')).toHaveLength(73);
    // 首个日格：2025-12-29，宽 32px
    const firstDay = screen.getAllByTestId('gantt-header-lower-cell')[0]!;
    expect(firstDay.dataset.start).toBe('2025-12-29');
    expect(firstDay.style.left).toBe('0px');
    expect(firstDay.style.width).toBe('32px');
  });

  it('日缩放：2026-01-05 日格左缘 x=224（7 天 × 32px）', () => {
    const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');
    render(<GanttHeader timeline={t} />);
    const cell = screen
      .getAllByTestId('gantt-header-lower-cell')
      .find((el) => el.dataset.start === '2026-01-05');
    expect(cell?.style.left).toBe(`${xOf(t, '2026-01-05')}px`);
  });

  it('周缩放：下层为周格（56px），上层为月格', () => {
    const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'week');
    render(<GanttHeader timeline={t} />);
    const weeks = screen.getAllByTestId('gantt-header-lower-cell');
    expect(weeks[0]?.dataset.start).toBe('2025-12-29');
    expect(weeks[0]?.style.width).toBe('56px');
    const months = screen.getAllByTestId('gantt-header-upper-cell');
    expect(months).toHaveLength(4);
    expect(months[1]?.dataset.start).toBe('2026-01-01');
  });

  it('月缩放：上层为季格（首格被轴截断仅 12 月 → Q4），下层为无标签周格', () => {
    const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'month');
    render(<GanttHeader timeline={t} />);
    const uppers = screen.getAllByTestId('gantt-header-upper-cell');
    expect(uppers.map((c) => c.textContent)).toEqual(['Q4', '2026年Q1']);
    const lowers = screen.getAllByTestId('gantt-header-lower-cell');
    expect(lowers.length).toBeGreaterThan(10);
    expect(lowers.every((c) => c.textContent === '')).toBe(true);
  });

  it('季缩放：上层为 Q1–Q4 窄格，下层为月份数字格', () => {
    const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'quarter');
    render(<GanttHeader timeline={t} />);
    const uppers = screen.getAllByTestId('gantt-header-upper-cell');
    expect(uppers[0]?.textContent).toBe('Q4');
    // 浮点累加允许 ≤1px 误差（12.5 M4-1 验收口径）
    expect(Math.abs(parseFloat(uppers[0]!.style.width) - 32)).toBeLessThanOrEqual(1);
    const lowers = screen.getAllByTestId('gantt-header-lower-cell');
    expect(lowers[0]?.textContent).toBe('10');
  });
});

/** 测试内重算 x（与 timeline 模块同一公式，用于交叉核对 DOM 定位） */
function xOf(t: ReturnType<typeof buildTimeline>, date: string): number {
  const idx = Math.max(
    0,
    Math.min(
      Math.round(
        (Date.parse(`${date}T12:00:00Z`) - Date.parse(`${t.axisStart}T12:00:00Z`)) / 86400000,
      ),
      t.dayCount,
    ),
  );
  return t.dayOffsets[idx] ?? 0;
}
