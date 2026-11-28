/**
 * 拖拽几何纯函数测试（主文档 6.5 / 12.6 M5-2 / D-76）。
 * deltaDays 换算、SNET 新开始（非工作日顺延）、改工期反算、热区判定、
 * 进度换算与进度热区几何（工期热区优先）。
 */
import { describe, expect, it } from 'vitest';
import type { WorkCalendar } from '@planmini/core';
import { buildTimeline, viewportRange } from './timeline';
import {
  barHotZone,
  computeDeltaDays,
  computeProgressFromX,
  progressHandleZone,
  pxPerDayOf,
  resolveMovedStart,
  resolveResizeDuration,
} from './dragGeometry';

const CALENDAR: WorkCalendar = { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 };

describe('pxPerDayOf', () => {
  it('日缩放 32px/天；周缩放 8px/天', () => {
    const dayView = viewportRange('2026-01-05', '2026-02-09');
    expect(pxPerDayOf(buildTimeline(dayView.viewStart, dayView.viewEnd, 'day'))).toBe(32);
    const weekView = viewportRange('2026-01-05', '2026-02-09');
    expect(pxPerDayOf(buildTimeline(weekView.viewStart, weekView.viewEnd, 'week'))).toBe(8);
  });

  it('月缩放取总宽 ÷ 总天数（D-44 口径）', () => {
    const view = viewportRange('2026-01-05', '2026-02-09');
    const timeline = buildTimeline(view.viewStart, view.viewEnd, 'month');
    expect(pxPerDayOf(timeline)).toBeCloseTo(timeline.totalWidth / timeline.dayCount, 6);
  });
});

describe('computeDeltaDays', () => {
  it('dx / pxPerDay 四舍五入（96px/32 = +3 天）', () => {
    expect(computeDeltaDays(96, 32)).toBe(3);
    expect(computeDeltaDays(-64, 32)).toBe(-2);
    expect(computeDeltaDays(50, 32)).toBe(2);
    expect(computeDeltaDays(15, 32)).toBe(0);
  });
});

describe('resolveMovedStart（SNET 顺延）', () => {
  it('日历日移动后落在工作日直接返回', () => {
    expect(resolveMovedStart('2026-01-05', 3, CALENDAR)).toBe('2026-01-08');
  });

  it('落在非工作日顺延到下一工作日（01-17 周六 → 01-19 周一）', () => {
    expect(resolveMovedStart('2026-01-15', 2, CALENDAR)).toBe('2026-01-19');
  });

  it('负向移动同样顺延（01-11 周日 → 01-12 周一）', () => {
    expect(resolveMovedStart('2026-01-12', -1, CALENDAR)).toBe('2026-01-12');
    expect(resolveMovedStart('2026-01-13', -2, CALENDAR)).toBe('2026-01-12');
  });
});

describe('resolveResizeDuration（拖右端改工期）', () => {
  it('newFinish = originalFinish + deltaDays（日历日），duration = 起止间工作日', () => {
    // 01-05(一) 起，01-09(五) 完成；+4 日历日 → 01-13(二)，工期 7
    expect(resolveResizeDuration('2026-01-05', '2026-01-09', 4, CALENDAR)).toBe(7);
  });

  it('完成日拖进周末时按工作日计数（不膨胀工期）', () => {
    // 01-09(五) + 2 日历日 → 01-11(日)，工作日计数仍为 5
    expect(resolveResizeDuration('2026-01-05', '2026-01-09', 2, CALENDAR)).toBe(5);
  });

  it('拖到开始日之前（工期 < 1）返回 null 取消', () => {
    expect(resolveResizeDuration('2026-01-05', '2026-01-09', -5, CALENDAR)).toBeNull();
    expect(resolveResizeDuration('2026-01-05', '2026-01-09', -9, CALENDAR)).toBeNull();
  });
});

describe('barHotZone（热区判定，主文档 6.5）', () => {
  it('宽条：左 0–10 接收依赖、右 0–6 改工期、右 6–14 拖出依赖、其余主体', () => {
    expect(barHotZone(100, 0)).toBe('link-in');
    expect(barHotZone(100, 9)).toBe('link-in');
    expect(barHotZone(100, 10)).toBe('body');
    expect(barHotZone(100, 85)).toBe('body');
    expect(barHotZone(100, 86)).toBe('link-out');
    expect(barHotZone(100, 93)).toBe('link-out');
    expect(barHotZone(100, 94)).toBe('resize');
    expect(barHotZone(100, 99)).toBe('resize');
  });

  it('窄条退化：右 6px 仍为改工期，左端保底可拖动主体', () => {
    // 8px 条（周缩放 1 天任务）：offset 2–7 改工期，0–1 主体
    expect(barHotZone(8, 0)).toBe('body');
    expect(barHotZone(8, 3)).toBe('resize');
    expect(barHotZone(8, 7)).toBe('resize');
    // 20px 条：左 10 link-in、右 6 resize、中间主体，无 link-out
    expect(barHotZone(20, 5)).toBe('link-in');
    expect(barHotZone(20, 12)).toBe('body');
    expect(barHotZone(20, 18)).toBe('resize');
  });
});

describe('computeProgressFromX（进度换算，D-76）', () => {
  const BAR_LEFT = 200;
  const BAR_WIDTH = 160;

  it('50% 位置 → 50（条中点按下）', () => {
    expect(computeProgressFromX(BAR_LEFT + BAR_WIDTH / 2, BAR_LEFT, BAR_WIDTH)).toBe(50);
  });

  it('按条宽比例四舍五入（25% → 25，31.25% → 31）', () => {
    expect(computeProgressFromX(BAR_LEFT + BAR_WIDTH * 0.25, BAR_LEFT, BAR_WIDTH)).toBe(25);
    expect(computeProgressFromX(BAR_LEFT + 50, BAR_LEFT, BAR_WIDTH)).toBe(31);
  });

  it('拖出条左缘钳制 0、拖出条右缘钳制 100', () => {
    expect(computeProgressFromX(BAR_LEFT - 500, BAR_LEFT, BAR_WIDTH)).toBe(0);
    expect(computeProgressFromX(BAR_LEFT, BAR_LEFT, BAR_WIDTH)).toBe(0);
    expect(computeProgressFromX(BAR_LEFT + BAR_WIDTH, BAR_LEFT, BAR_WIDTH)).toBe(100);
    expect(computeProgressFromX(BAR_LEFT + BAR_WIDTH + 500, BAR_LEFT, BAR_WIDTH)).toBe(100);
  });
});

describe('progressHandleZone（进度热区几何，D-76）', () => {
  const BAR_WIDTH = 160;

  it('中间进度：填充右缘 ±5px（宽 10px 居中于填充边）', () => {
    // 40%：edge = 64 → [59, 69]
    expect(progressHandleZone(BAR_WIDTH, 40)).toEqual({ left: 59, width: 10, edgeOffset: 5 });
    expect(progressHandleZone(BAR_WIDTH, 50)).toEqual({ left: 75, width: 10, edgeOffset: 5 });
  });

  it('进度 0%：热区退化为条左端 5px（从左端拖出即 >0）', () => {
    expect(progressHandleZone(BAR_WIDTH, 0)).toEqual({ left: 0, width: 5, edgeOffset: 0 });
  });

  it('进度 100%：右端 0–6px 归工期热区，进度热区退到填充内侧（右 6–10px）', () => {
    const zone = progressHandleZone(BAR_WIDTH, 100);
    // 填充右缘 = 条右缘 160；工期热区占 [154, 160]，进度热区只能退到 [150, 154]
    expect(zone).toEqual({ left: 150, width: 4, edgeOffset: 10 });
    expect(zone && zone.left + zone.width).toBe(BAR_WIDTH - 6);
  });

  it('优先级钉死：任意进度下热区右界 ≤ 条宽-6（与工期热区不重叠）', () => {
    for (let progress = 0; progress <= 100; progress += 1) {
      const zone = progressHandleZone(BAR_WIDTH, progress);
      if (!zone) continue;
      expect(zone.left + zone.width).toBeLessThanOrEqual(BAR_WIDTH - 6);
    }
  });

  it('高进度热区被工期热区压缩时向填充内侧延伸，保持 ≥4px 可抓', () => {
    // 95%：edge = 152，右界压到 154 → 左界延伸到 150 前，仍留 [147, 154] 中可抓部分
    const zone = progressHandleZone(BAR_WIDTH, 95);
    expect(zone && zone.width).toBeGreaterThanOrEqual(4);
    expect(progressHandleZone(BAR_WIDTH, 97)?.left).toBe(150);
  });

  it('窄条退化与极窄条不渲染', () => {
    // 8px 条（周缩放 1 天任务）50%：避让右 6px 后退化为 [0, 2]
    expect(progressHandleZone(8, 50)).toEqual({ left: 0, width: 2, edgeOffset: 4 });
    // 2px 条避让后无可抓宽度 → 不渲染
    expect(progressHandleZone(2, 50)).toBeNull();
    expect(progressHandleZone(0, 50)).toBeNull();
  });
});
