/**
 * 日期与工作日历工具测试。
 * 覆盖主文档 4.2 关键语义表（CAL-01~05）与全部导出函数。
 * 本文件必须在 TZ=Asia/Shanghai 与 TZ=America/Los_Angeles 下都通过。
 */
import { describe, expect, it } from 'vitest';
import {
  countWorkingDaysInclusive,
  finishDateFromDuration,
  formatDateOnly,
  isWorkingDay,
  nextWorkingDay,
  parseDateOnly,
  previousWorkingDay,
  shiftWorkingDays,
  startDateFromFinish,
  workingDayDifference,
} from './calendar';
import { FIVE_BY_EIGHT, calendarOf } from './testing';
import type { WorkCalendar } from './types';

/** 本地中午构造（与实现一致的安全构造方式，禁止字符串解析） */
function d(y: number, m: number, day: number): Date {
  return new Date(y, m - 1, day, 12, 0, 0, 0);
}

function iso(date: Date): string {
  return formatDateOnly(date);
}

describe('parseDateOnly / formatDateOnly', () => {
  it('parseDateOnly 返回本地中午 12 点', () => {
    const date = parseDateOnly('2026-01-05');
    expect(date.getHours()).toBe(12);
    expect(date.getMinutes()).toBe(0);
    expect(iso(date)).toBe('2026-01-05');
  });

  it('往返转换无损', () => {
    for (const value of ['2026-01-01', '2026-02-28', '2026-12-31', '2027-06-15']) {
      expect(iso(parseDateOnly(value))).toBe(value);
    }
  });

  it('拒绝非法格式与不存在的日期', () => {
    expect(() => parseDateOnly('2026/01/05')).toThrow();
    expect(() => parseDateOnly('2026-1-5')).toThrow();
    expect(() => parseDateOnly('2026-02-30')).toThrow();
    expect(() => parseDateOnly('2026-13-01')).toThrow();
    expect(() => parseDateOnly('')).toThrow();
  });

  it('formatDateOnly 输出补零的本地日期', () => {
    expect(iso(d(2026, 1, 5))).toBe('2026-01-05');
    expect(iso(d(2026, 11, 27))).toBe('2026-11-27');
  });
});

describe('isWorkingDay', () => {
  it('周一至周五为工作日（2026-01-05 是周一）', () => {
    expect(isWorkingDay(d(2026, 1, 5), FIVE_BY_EIGHT)).toBe(true);
    expect(isWorkingDay(d(2026, 1, 9), FIVE_BY_EIGHT)).toBe(true);
  });

  it('周六周日不是工作日（2026-01-10 是周六）', () => {
    expect(isWorkingDay(d(2026, 1, 10), FIVE_BY_EIGHT)).toBe(false);
    expect(isWorkingDay(d(2026, 1, 11), FIVE_BY_EIGHT)).toBe(false);
  });

  it('节假日优先于 workdays：工作日被列为节假日则不工作', () => {
    const cal = calendarOf([1, 2, 3, 4, 5], ['2026-01-07']);
    // 2026-01-07 是周三
    expect(isWorkingDay(d(2026, 1, 7), cal)).toBe(false);
  });

  it('7 天日历下周末也是工作日', () => {
    const cal = calendarOf([0, 1, 2, 3, 4, 5, 6]);
    expect(isWorkingDay(d(2026, 1, 10), cal)).toBe(true);
  });
});

describe('nextWorkingDay / previousWorkingDay', () => {
  it('工作日返回同一天', () => {
    expect(iso(nextWorkingDay(d(2026, 1, 5), FIVE_BY_EIGHT))).toBe('2026-01-05');
    expect(iso(previousWorkingDay(d(2026, 1, 5), FIVE_BY_EIGHT))).toBe('2026-01-05');
  });

  it('周六顺延到周一 / 回退到周五', () => {
    expect(iso(nextWorkingDay(d(2026, 1, 10), FIVE_BY_EIGHT))).toBe('2026-01-12');
    expect(iso(previousWorkingDay(d(2026, 1, 10), FIVE_BY_EIGHT))).toBe('2026-01-09');
  });

  it('连续节假日时跳过所有节假日', () => {
    const cal = calendarOf([1, 2, 3, 4, 5], ['2026-01-12', '2026-01-13']);
    // 01-10 周六 → 跳过周六日和 01-12/13 两个节假日 → 01-14
    expect(iso(nextWorkingDay(d(2026, 1, 10), cal))).toBe('2026-01-14');
    // 01-13（节假日）回退 → 跳过 01-12、周末 → 01-09
    expect(iso(previousWorkingDay(d(2026, 1, 13), cal))).toBe('2026-01-09');
  });

  it('不修改传入的 Date 对象', () => {
    const input = d(2026, 1, 10);
    nextWorkingDay(input, FIVE_BY_EIGHT);
    expect(iso(input)).toBe('2026-01-10');
  });
});

describe('shiftWorkingDays', () => {
  it('n=0 返回同一天；非工作日顺延到下一个工作日', () => {
    expect(iso(shiftWorkingDays(d(2026, 1, 5), 0, FIVE_BY_EIGHT))).toBe('2026-01-05');
    expect(iso(shiftWorkingDays(d(2026, 1, 10), 0, FIVE_BY_EIGHT))).toBe('2026-01-12');
  });

  it('向后偏移 n 个工作日（date 本身不计）', () => {
    expect(iso(shiftWorkingDays(d(2026, 1, 5), 1, FIVE_BY_EIGHT))).toBe('2026-01-06');
    expect(iso(shiftWorkingDays(d(2026, 1, 5), 4, FIVE_BY_EIGHT))).toBe('2026-01-09');
    expect(iso(shiftWorkingDays(d(2026, 1, 9), 1, FIVE_BY_EIGHT))).toBe('2026-01-12');
  });

  it('向前偏移 |n| 个工作日', () => {
    expect(iso(shiftWorkingDays(d(2026, 1, 9), -1, FIVE_BY_EIGHT))).toBe('2026-01-08');
    expect(iso(shiftWorkingDays(d(2026, 1, 12), -1, FIVE_BY_EIGHT))).toBe('2026-01-09');
    expect(iso(shiftWorkingDays(d(2026, 1, 12), -4, FIVE_BY_EIGHT))).toBe('2026-01-06');
  });

  it('跳过节假日（主文档 4.2：01-05 起 3 天遇 01-07 节假日，完成 01-08）', () => {
    const cal = calendarOf([1, 2, 3, 4, 5], ['2026-01-07']);
    expect(iso(shiftWorkingDays(d(2026, 1, 5), 2, cal))).toBe('2026-01-08');
  });

  it('FS+2 语义：前驱周五完成，中间空 2 个完整工作日，后继周三开始', () => {
    // EF=01-09(周五)，FS+2 → shift(EF, 3) → 01-14(周三)，中间 01-12、01-13
    expect(iso(shiftWorkingDays(d(2026, 1, 9), 3, FIVE_BY_EIGHT))).toBe('2026-01-14');
  });

  it('跨年偏移', () => {
    expect(iso(shiftWorkingDays(d(2025, 12, 31), 1, FIVE_BY_EIGHT))).toBe('2026-01-01');
    expect(iso(shiftWorkingDays(d(2026, 1, 1), -1, FIVE_BY_EIGHT))).toBe('2025-12-31');
  });

  it('大跨度偏移（200 个工作日 = 40 整周）', () => {
    const result = shiftWorkingDays(d(2026, 1, 5), 200, FIVE_BY_EIGHT);
    expect(iso(result)).toBe('2026-10-12');
  });
});

describe('countWorkingDaysInclusive', () => {
  it('同一天：工作日为 1，非工作日为 0', () => {
    expect(countWorkingDaysInclusive(d(2026, 1, 5), d(2026, 1, 5), FIVE_BY_EIGHT)).toBe(1);
    expect(countWorkingDaysInclusive(d(2026, 1, 10), d(2026, 1, 10), FIVE_BY_EIGHT)).toBe(0);
  });

  it('闭区间统计工作日：周一到周五为 5', () => {
    expect(countWorkingDaysInclusive(d(2026, 1, 5), d(2026, 1, 9), FIVE_BY_EIGHT)).toBe(5);
  });

  it('跨周末：两个工作日', () => {
    expect(countWorkingDaysInclusive(d(2026, 1, 9), d(2026, 1, 12), FIVE_BY_EIGHT)).toBe(2);
  });

  it('finish 早于 start 返回负值', () => {
    expect(countWorkingDaysInclusive(d(2026, 1, 12), d(2026, 1, 9), FIVE_BY_EIGHT)).toBe(-2);
    expect(countWorkingDaysInclusive(d(2026, 1, 9), d(2026, 1, 5), FIVE_BY_EIGHT)).toBe(-5);
  });

  it('标准算例摘要跨度：2026-01-05 至 2026-01-14 为 8 个工作日', () => {
    expect(countWorkingDaysInclusive(d(2026, 1, 5), d(2026, 1, 14), FIVE_BY_EIGHT)).toBe(8);
  });
});

describe('finishDateFromDuration / startDateFromFinish（CAL-01~04）', () => {
  it('CAL-01：周一 1 天任务，开始=完成', () => {
    expect(iso(finishDateFromDuration(d(2026, 1, 5), 1, FIVE_BY_EIGHT))).toBe('2026-01-05');
  });

  it('CAL-02：周一 5 天任务，周五完成', () => {
    expect(iso(finishDateFromDuration(d(2026, 1, 5), 5, FIVE_BY_EIGHT))).toBe('2026-01-09');
  });

  it('CAL-03：周五 2 天任务，下周一完成；反推开始回到周五', () => {
    expect(iso(finishDateFromDuration(d(2026, 1, 9), 2, FIVE_BY_EIGHT))).toBe('2026-01-12');
    expect(iso(startDateFromFinish(d(2026, 1, 12), 2, FIVE_BY_EIGHT))).toBe('2026-01-09');
  });

  it('CAL-04：节假日跳过，01-05 起 3 天完成 01-08', () => {
    const cal = calendarOf([1, 2, 3, 4, 5], ['2026-01-07']);
    expect(iso(finishDateFromDuration(d(2026, 1, 5), 3, cal))).toBe('2026-01-08');
    expect(iso(startDateFromFinish(d(2026, 1, 8), 3, cal))).toBe('2026-01-05');
  });

  it('里程碑（0 工期）：开始=完成，反推开始=完成', () => {
    expect(iso(finishDateFromDuration(d(2026, 1, 5), 0, FIVE_BY_EIGHT))).toBe('2026-01-05');
    expect(iso(startDateFromFinish(d(2026, 1, 5), 0, FIVE_BY_EIGHT))).toBe('2026-01-05');
  });

  it('完成日为周末时反推开始落在工作日', () => {
    // duration=5 完成 01-09（周五）→ 开始 01-05
    expect(iso(startDateFromFinish(d(2026, 1, 9), 5, FIVE_BY_EIGHT))).toBe('2026-01-05');
  });
});

describe('workingDayDifference', () => {
  it('同一天为 0', () => {
    expect(workingDayDifference(d(2026, 1, 5), d(2026, 1, 5), FIVE_BY_EIGHT)).toBe(0);
  });

  it('to 晚于 from 为正（按工作日计）', () => {
    expect(workingDayDifference(d(2026, 1, 5), d(2026, 1, 6), FIVE_BY_EIGHT)).toBe(1);
    expect(workingDayDifference(d(2026, 1, 5), d(2026, 1, 9), FIVE_BY_EIGHT)).toBe(4);
    // 跨周末：周五到下周一为 1 个工作日
    expect(workingDayDifference(d(2026, 1, 9), d(2026, 1, 12), FIVE_BY_EIGHT)).toBe(1);
  });

  it('to 早于 from 为负', () => {
    expect(workingDayDifference(d(2026, 1, 6), d(2026, 1, 5), FIVE_BY_EIGHT)).toBe(-1);
    // 周一回退到上周一：中间隔 5 个工作日（周二至周五 + 本周一之前的 4 天）
    expect(workingDayDifference(d(2026, 1, 12), d(2026, 1, 5), FIVE_BY_EIGHT)).toBe(-5);
  });

  it('与 shiftWorkingDays 互为逆运算', () => {
    const from = d(2026, 1, 5);
    const to = shiftWorkingDays(from, 13, FIVE_BY_EIGHT);
    expect(workingDayDifference(from, to, FIVE_BY_EIGHT)).toBe(13);
    expect(
      iso(shiftWorkingDays(from, workingDayDifference(from, to, FIVE_BY_EIGHT), FIVE_BY_EIGHT)),
    ).toBe(iso(to));
  });

  it('浮时场景：01-22 与 02-04 相差 9 个工作日', () => {
    expect(workingDayDifference(d(2026, 1, 22), d(2026, 2, 4), FIVE_BY_EIGHT)).toBe(9);
  });
});

describe('CAL-05：极端日历不死循环', () => {
  it('workdays 为空时明确抛错', () => {
    const cal = calendarOf([]);
    expect(() => nextWorkingDay(d(2026, 1, 5), cal)).toThrow(/工作日/);
    expect(() => shiftWorkingDays(d(2026, 1, 5), 1, cal)).toThrow(/工作日/);
    expect(() => previousWorkingDay(d(2026, 1, 5), cal)).toThrow(/工作日/);
  });

  it('workdays 为空时工期换算同样抛错', () => {
    const cal = calendarOf([]);
    expect(() => finishDateFromDuration(d(2026, 1, 5), 2, cal)).toThrow(/工作日/);
  });

  it('整年节假日按 7 天日历仍能在有限步内找到工作日', () => {
    const holidays: string[] = [];
    for (let month = 1; month <= 12; month++) {
      for (let day = 1; day <= 28; day++) {
        holidays.push(`2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
      }
    }
    const cal = calendarOf([0, 1, 2, 3, 4, 5, 6], holidays);
    // 每月 1–28 日都是节假日，首个可用工作日是 2026-01-29（周四）
    expect(iso(nextWorkingDay(d(2026, 1, 1), cal))).toBe('2026-01-29');
  });
});

describe('夏令时边界（DST）', () => {
  it('美国夏令时切换日（2026-03-08 周日）不影响周一任务', () => {
    expect(iso(finishDateFromDuration(d(2026, 3, 9), 1, FIVE_BY_EIGHT))).toBe('2026-03-09');
    // 周五 03-06 起 2 天 → 下周一 03-09（跨过切换日）
    expect(iso(finishDateFromDuration(d(2026, 3, 6), 2, FIVE_BY_EIGHT))).toBe('2026-03-09');
  });

  it('美国冬令时切换日（2026-11-01 周日）不影响周五任务', () => {
    expect(iso(finishDateFromDuration(d(2026, 10, 30), 2, FIVE_BY_EIGHT))).toBe('2026-11-02');
  });

  it('跨夏令时的 10 天任务不产生 ±1 天偏移', () => {
    // 03-02（周一）起 10 个工作日 → 03-02..03-06、03-09..03-13，完成 03-13
    expect(iso(finishDateFromDuration(d(2026, 3, 2), 10, FIVE_BY_EIGHT))).toBe('2026-03-13');
  });
});

describe('WorkCalendar 类型引用', () => {
  it('日历对象可自由构造（类型回归）', () => {
    const cal: WorkCalendar = { workdays: [1], holidays: ['2026-05-01'], hoursPerDay: 4 };
    expect(cal.hoursPerDay).toBe(4);
  });
});
