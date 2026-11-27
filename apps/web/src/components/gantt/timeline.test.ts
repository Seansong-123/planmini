/**
 * 时间轴几何测试（12.5 M4-1：四种缩放下 x 坐标与期望日期误差 ≤1px）。
 * 期望值按主文档 2.4.1 缩放宽度手工推算（标准算例 2026-01-05 起）。
 */
import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  barRect,
  buildTimeline,
  dateForX,
  daysBetween,
  milestoneCenterX,
  viewportRange,
  xForDate,
} from './timeline';

/** 标准算例：项目 2026-01-05（周一）开始，2026-02-09 完成 */
const VIEW = viewportRange('2026-01-05', '2026-02-09');

describe('daysBetween / addCalendarDays（UTC 中午，主文档 6.2）', () => {
  it('跨月跨年天数正确', () => {
    expect(daysBetween('2025-12-29', '2026-01-15')).toBe(17);
    expect(daysBetween('2026-01-01', '2026-01-01')).toBe(0);
    expect(daysBetween('2026-01-15', '2025-12-29')).toBe(-17);
  });

  it('美国 DST 切换日（2026-03-08）不偏移', () => {
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2);
  });

  it('addCalendarDays 跨月边界', () => {
    expect(addCalendarDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addCalendarDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addCalendarDays('2026-02-28', 1)).toBe('2026-03-01');
  });
});

describe('viewportRange（最早开始前 7 天 / 最晚完成后 30 天）', () => {
  it('标准算例视口范围', () => {
    expect(VIEW.viewStart).toBe('2025-12-29');
    expect(VIEW.viewEnd).toBe('2026-03-11');
  });
});

describe('日缩放（32px/天）', () => {
  const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');

  it('轴起点 = 视口起点；总宽 = 天数 × 32', () => {
    expect(t.axisStart).toBe('2025-12-29');
    expect(t.dayCount).toBe(73);
    expect(t.totalWidth).toBe(73 * 32);
  });

  it('任务条 x 坐标与日期一致（2026-01-05 起 → 7 天 × 32 = 224）', () => {
    expect(xForDate(t, '2026-01-05')).toBe(224);
    expect(xForDate(t, '2026-01-15')).toBe(17 * 32);
    expect(xForDate(t, '2026-02-09')).toBe(42 * 32);
  });

  it('任务条宽度 = 日历日跨度 × 32', () => {
    const rect = barRect(t, '2026-01-05', '2026-01-09');
    expect(rect.x).toBe(224);
    expect(rect.width).toBe(160);
  });

  it('里程碑中心 = 所在日中心', () => {
    expect(milestoneCenterX(t, '2026-01-05')).toBe(224 + 16);
  });

  it('dateForX 与 xForDate 互逆；轴外钳制', () => {
    expect(dateForX(t, 224)).toBe('2026-01-05');
    expect(dateForX(t, 543)).toBe('2026-01-14');
    expect(dateForX(t, 544)).toBe('2026-01-15');
    expect(dateForX(t, -10)).toBe('2025-12-29');
    expect(dateForX(t, t.totalWidth + 100)).toBe(t.axisEnd);
  });
});

describe('周缩放（56px/周 → 8px/天）', () => {
  const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'week');

  it('轴起点对齐周一（2025-12-29 即周一）', () => {
    expect(t.axisStart).toBe('2025-12-29');
    expect(xForDate(t, '2026-01-05')).toBe(56);
    expect(xForDate(t, '2026-01-15')).toBe(136);
  });

  it('下层单元 = 周，宽 56px', () => {
    expect(t.lowerUnits[0]?.width).toBe(56);
    expect(t.lowerUnits[0]?.label).toBe('12-29');
    expect(t.lowerUnits[1]?.label).toBe('01-05');
  });

  it('上层单元 = 月（12 月仅 3 天 → 24px，窄格退化为「N月」）', () => {
    expect(t.upperUnits[0]?.label).toBe('12月');
    expect(t.upperUnits[0]?.width).toBe(24);
    expect(t.upperUnits[1]?.width).toBe(31 * 8);
    expect(t.upperUnits[1]?.label).toBe('2026年1月');
  });
});

describe('月缩放（40px/月，每天宽度 = 40/当月天数）', () => {
  const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'month');

  it('轴起点对齐当月 1 日', () => {
    expect(t.axisStart).toBe('2025-12-01');
  });

  it('x(2026-01-15) = 12 月整月 40 + 14 天 × 40/31（误差 ≤1px）', () => {
    const expected = 40 + (14 * 40) / 31;
    expect(xForDate(t, '2026-01-15')).toBeCloseTo(expected, 3);
    expect(Math.abs(xForDate(t, '2026-01-15') - expected)).toBeLessThanOrEqual(1);
  });

  it('x(2026-01-05) = 40 + 4 × 40/31；任务条宽 = 5 × 40/31', () => {
    expect(xForDate(t, '2026-01-05')).toBeCloseTo(40 + (4 * 40) / 31, 3);
    const rect = barRect(t, '2026-01-05', '2026-01-09');
    expect(rect.width).toBeCloseTo((5 * 40) / 31, 3);
  });

  it('上层单元 = 季度，1 月所在季宽 120px', () => {
    expect(t.upperUnits[1]?.label).toBe('2026年Q1');
    expect(t.upperUnits[1]?.width).toBeCloseTo(31 * (40 / 31) + 28 * (40 / 28) + 31 * (40 / 31), 3);
  });

  it('下层单元 = 周（无标签），首格宽 ≈ 7 × 40/31', () => {
    expect(t.lowerUnits[0]?.label).toBe('');
    expect(t.lowerUnits[0]?.width).toBeCloseTo((7 * 40) / 31, 3);
  });
});

describe('季缩放（32px/季，每天宽度 = 32/当季天数）', () => {
  const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'quarter');

  it('轴起点对齐当季首日 2025-10-01（Q4 2025 共 92 天）', () => {
    expect(t.axisStart).toBe('2025-10-01');
    expect(xForDate(t, '2025-10-01')).toBe(0);
    // 2025-12-29 距轴起点 89 天，每天 32/92
    expect(xForDate(t, '2025-12-29')).toBeCloseTo((89 * 32) / 92, 3);
  });

  it('x(2026-01-15) = Q4 整季 32 + 14 × 32/90（误差 ≤1px）', () => {
    const expected = 32 + (14 * 32) / 90;
    expect(xForDate(t, '2026-01-15')).toBeCloseTo(expected, 3);
    expect(Math.abs(xForDate(t, '2026-01-15') - expected)).toBeLessThanOrEqual(1);
  });

  it('上层单元为季：首格 Q4 宽 32px；下层单元为月', () => {
    expect(t.upperUnits[0]?.label).toBe('Q4');
    expect(t.upperUnits[0]?.width).toBeCloseTo(32, 3);
    expect(t.lowerUnits[0]?.label).toBe('10');
    expect(t.lowerUnits.length).toBeGreaterThan(4);
  });
});

describe('dateForX 月缩放互逆', () => {
  it('鼠标锚点日期往返一致', () => {
    const t = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'month');
    const date = dateForX(t, 60);
    expect(xForDate(t, date)).toBeLessThanOrEqual(60);
    expect(xForDate(t, addCalendarDays(date, 1))).toBeGreaterThan(60);
  });
});
