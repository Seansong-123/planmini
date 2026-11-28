/**
 * 法定节假日数据守卫 + 节假日纯函数单元测试（D-81）。
 * 数据完整性：日期格式合法、同年、起止有序、source 非空；锚点断言钉住已查证的关键数据。
 */
import { describe, expect, it } from 'vitest';
import {
  LEGAL_HOLIDAYS_CN,
  MAX_EXPAND_DAYS,
  expandDateRange,
  getLegalHolidayYear,
  getLegalHolidayYears,
  mergeHolidayDates,
} from './legalHolidaysCN';

const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

describe('legalHolidaysCN 数据守卫', () => {
  it('至少包含一个已查证年份，年份升序且无重复', () => {
    expect(LEGAL_HOLIDAYS_CN.length).toBeGreaterThan(0);
    const years = LEGAL_HOLIDAYS_CN.map((entry) => entry.year);
    expect(years).toEqual([...new Set(years)].sort((a, b) => a - b));
  });

  it('每年 source 非空且含国务院文号', () => {
    for (const entry of LEGAL_HOLIDAYS_CN) {
      expect(entry.source.length).toBeGreaterThan(0);
      expect(entry.source).toContain('国办发明电');
      expect(entry.source).toContain('国务院办公厅');
    }
  });

  it('每年含 7 个法定节日，名称与起止日期合法且同年', () => {
    for (const entry of LEGAL_HOLIDAYS_CN) {
      expect(entry.holidays).toHaveLength(7);
      for (const holiday of entry.holidays) {
        expect(holiday.name.length).toBeGreaterThan(0);
        expect(ISO_PATTERN.test(holiday.startDate)).toBe(true);
        expect(ISO_PATTERN.test(holiday.endDate)).toBe(true);
        expect(holiday.startDate <= holiday.endDate).toBe(true);
        expect(holiday.startDate.startsWith(String(entry.year))).toBe(true);
        expect(holiday.endDate.startsWith(String(entry.year))).toBe(true);
      }
    }
  });

  it('调休上班日格式合法、同年、名称非空且无重复日期', () => {
    for (const entry of LEGAL_HOLIDAYS_CN) {
      const seen = new Set<string>();
      for (const adjusted of entry.adjustedWorkdays) {
        expect(ISO_PATTERN.test(adjusted.date)).toBe(true);
        expect(adjusted.date.startsWith(String(entry.year))).toBe(true);
        expect(adjusted.name.length).toBeGreaterThan(0);
        seen.add(adjusted.date);
      }
      expect(seen.size).toBe(entry.adjustedWorkdays.length);
    }
  });

  it('锚点核对：两年春节区间与官方通知一致', () => {
    const y2026 = getLegalHolidayYear(2026);
    const y2027 = getLegalHolidayYear(2027);
    expect(y2026?.holidays.find((h) => h.name === '春节')).toEqual({
      name: '春节',
      startDate: '2026-02-15',
      endDate: '2026-02-23',
    });
    expect(y2027?.holidays.find((h) => h.name === '春节')).toEqual({
      name: '春节',
      startDate: '2027-02-05',
      endDate: '2027-02-13',
    });
    expect(y2026?.adjustedWorkdays.map((a) => a.date)).toContain('2026-02-14');
    expect(y2027?.adjustedWorkdays.map((a) => a.date)).toContain('2027-01-31');
  });
});

describe('getLegalHolidayYear / getLegalHolidayYears', () => {
  it('年份下拉候选与按年取数', () => {
    const years = getLegalHolidayYears();
    expect(years).toContain(2026);
    expect(years).toContain(2027);
    expect(getLegalHolidayYear(2026)?.year).toBe(2026);
    expect(getLegalHolidayYear(9999)).toBeUndefined();
  });
});

describe('expandDateRange', () => {
  it('闭区间展开为逐日升序数组', () => {
    expect(expandDateRange('2026-01-08', '2026-01-12')).toEqual([
      '2026-01-08',
      '2026-01-09',
      '2026-01-10',
      '2026-01-11',
      '2026-01-12',
    ]);
  });

  it('单日区间返回单元素', () => {
    expect(expandDateRange('2026-06-09', '2026-06-09')).toEqual(['2026-06-09']);
  });

  it('跨年区间允许', () => {
    expect(expandDateRange('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('逆区间与非法格式返回 null', () => {
    expect(expandDateRange('2026-03-05', '2026-03-01')).toBeNull();
    expect(expandDateRange('2026-3-5', '2026-03-06')).toBeNull();
    expect(expandDateRange('2026-01-01', '2026-02-31')).toBeNull();
    expect(expandDateRange('', '')).toBeNull();
  });

  it('超过上限（10 年）防御性返回 null，上限内正常展开', () => {
    // 2026-01-01 ~ 2040-01-01 超过 14 年，超过 MAX_EXPAND_DAYS
    expect(expandDateRange('2026-01-01', '2040-01-01')).toBeNull();
    expect(MAX_EXPAND_DAYS).toBe(3660);
    // 上限之内（10 年区间）可正常展开
    const decade = expandDateRange('2026-01-01', '2035-12-31');
    expect(decade).not.toBeNull();
    expect(decade?.length ?? 0).toBeLessThanOrEqual(MAX_EXPAND_DAYS);
    expect(decade?.[0]).toBe('2026-01-01');
    expect(decade?.[decade.length - 1]).toBe('2035-12-31');
  });
});

describe('mergeHolidayDates', () => {
  it('合并去重并升序', () => {
    expect(mergeHolidayDates(['2026-01-10', '2026-01-06'], ['2026-01-08', '2026-01-06'])).toEqual([
      '2026-01-06',
      '2026-01-08',
      '2026-01-10',
    ]);
  });

  it('丢弃非法日期，空 additions 返回规范化的既有数组', () => {
    expect(mergeHolidayDates(['2026-01-06', '2026-01-10'], ['2026-13-40'])).toEqual([
      '2026-01-06',
      '2026-01-10',
    ]);
    expect(mergeHolidayDates([], [])).toEqual([]);
  });
});
