/**
 * 中国法定节假日数据 + 节假日集合纯函数（需求变更 12，2026-11-28；D-81）。
 *
 * 数据查证于 2026-11-28，来源：国务院办公厅通知原文（WebSearch 逐字核对 gov.cn）：
 * - 2026 年：《国务院办公厅关于2026年部分节假日安排的通知》
 *   （国办发明电〔2025〕7号，2025-11-04 发布，
 *   http://www.gov.cn/zhengce/content/202511/content_7047090.htm）
 * - 2027 年：《国务院办公厅关于2027年部分节假日安排的通知》
 *   （国办发明电〔2026〕10号，2026-11-05 发布，
 *   http://www.gov.cn/zhengce/content/202611/content_7085101.htm；
 *   人民日报 2026-11-06 第02版刊文交叉核对一致）
 *
 * 只收录经官方原文查证的年份；查不到权威来源的年份绝不编造，
 * 待通知发布后按同一结构补充并通过数据守卫测试（legalHolidaysCN.test.ts）。
 *
 * adjustedWorkdays 是「调休需要上班的周末日」，仅作展示参考：当前日历模型
 * （workdays=固定周几 + holidays 列表）无法把某个周末单独标记为工作日，
 * 调休上班日暂不支持标记为工作日；涉及调休的项目请用范围添加或手动补齐工期
 * （按日历感知调休记 P1 模型增强，见 DECISIONS D-81 与 docs/USER-GUIDE.md 第 13 节）。
 */
import type { ISODate } from '@planmini/core';
import { formatDateOnly, parseDateOnly } from '@planmini/core';

export interface LegalHolidayRange {
  /** 节日名称，如「春节」 */
  name: string;
  startDate: ISODate;
  endDate: ISODate;
}

/** 调休上班的周末日（当前模型无法标记为工作日，仅展示参考） */
export interface LegalAdjustedWorkday {
  date: ISODate;
  /** 关联的节日名称 */
  name: string;
}

export interface LegalHolidayYear {
  year: number;
  /** 通知名称 + 文号 + 发布日期，必须可溯源 */
  source: string;
  holidays: LegalHolidayRange[];
  adjustedWorkdays: LegalAdjustedWorkday[];
}

export const LEGAL_HOLIDAYS_CN: readonly LegalHolidayYear[] = [
  {
    year: 2026,
    source:
      '《国务院办公厅关于2026年部分节假日安排的通知》（国办发明电〔2025〕7号，2025-11-04 发布）',
    holidays: [
      { name: '元旦', startDate: '2026-01-01', endDate: '2026-01-03' },
      { name: '春节', startDate: '2026-02-15', endDate: '2026-02-23' },
      { name: '清明节', startDate: '2026-04-04', endDate: '2026-04-06' },
      { name: '劳动节', startDate: '2026-05-01', endDate: '2026-05-05' },
      { name: '端午节', startDate: '2026-06-19', endDate: '2026-06-21' },
      { name: '中秋节', startDate: '2026-09-25', endDate: '2026-09-27' },
      { name: '国庆节', startDate: '2026-10-01', endDate: '2026-10-07' },
    ],
    adjustedWorkdays: [
      { date: '2026-01-04', name: '元旦' },
      { date: '2026-02-14', name: '春节' },
      { date: '2026-02-28', name: '春节' },
      { date: '2026-05-09', name: '劳动节' },
      { date: '2026-09-20', name: '国庆节' },
      { date: '2026-10-10', name: '国庆节' },
    ],
  },
  {
    year: 2027,
    source:
      '《国务院办公厅关于2027年部分节假日安排的通知》（国办发明电〔2026〕10号，2026-11-05 发布）',
    holidays: [
      { name: '元旦', startDate: '2027-01-01', endDate: '2027-01-03' },
      { name: '春节', startDate: '2027-02-05', endDate: '2027-02-13' },
      { name: '清明节', startDate: '2027-04-03', endDate: '2027-04-05' },
      { name: '劳动节', startDate: '2027-05-01', endDate: '2027-05-05' },
      { name: '端午节', startDate: '2027-06-09', endDate: '2027-06-09' },
      { name: '中秋节', startDate: '2027-09-15', endDate: '2027-09-15' },
      { name: '国庆节', startDate: '2027-10-01', endDate: '2027-10-07' },
    ],
    adjustedWorkdays: [
      { date: '2027-01-31', name: '春节' },
      { date: '2027-02-14', name: '春节' },
      { date: '2027-05-08', name: '劳动节' },
      { date: '2027-09-26', name: '国庆节' },
      { date: '2027-10-09', name: '国庆节' },
    ],
  },
];

/** 法定节假日年份下拉候选（仅数据里已查证的年份，升序） */
export function getLegalHolidayYears(): number[] {
  return LEGAL_HOLIDAYS_CN.map((entry) => entry.year);
}

export function getLegalHolidayYear(year: number): LegalHolidayYear | undefined {
  return LEGAL_HOLIDAYS_CN.find((entry) => entry.year === year);
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
/** expandDateRange 防御上限（约 10 年），防异常输入导致超长循环 */
export const MAX_EXPAND_DAYS = 3660;

/** ISO 日期双重校验：格式合法且是真实存在的日历日（拒绝 2026-02-31 这类日期） */
function isValidISODate(date: ISODate): boolean {
  if (!ISO_DATE_PATTERN.test(date)) return false;
  try {
    parseDateOnly(date);
    return true;
  } catch {
    return false;
  }
}

/**
 * 日期范围批量添加的核心展开：[start, end] 闭区间展开为逐日 ISO 日期数组（升序）。
 * 跨年区间允许；逆区间、日期非法（含格式合法但不存在的日历日）或超过
 * MAX_EXPAND_DAYS 返回 null（调用方负责红框拦截）。
 */
export function expandDateRange(start: ISODate, end: ISODate): ISODate[] | null {
  if (!isValidISODate(start) || !isValidISODate(end)) return null;
  if (end < start) return null;
  let cursor = parseDateOnly(start);
  const dates: ISODate[] = [];
  while (formatDateOnly(cursor) <= end) {
    dates.push(formatDateOnly(cursor));
    if (dates.length > MAX_EXPAND_DAYS) return null;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 12, 0, 0, 0);
  }
  return dates;
}

/**
 * 合并节假日并规范存储不变量：升序、去重（existing 与 additions 均可无序）。
 * additions 中的非法日期（格式或日历日不存在）会被丢弃；
 * 单日添加/范围添加/法定带入统一走此函数。
 */
export function mergeHolidayDates(
  existing: readonly ISODate[],
  additions: readonly ISODate[],
): ISODate[] {
  const merged = new Set<string>(existing);
  for (const date of additions) {
    if (isValidISODate(date)) {
      merged.add(date);
    }
  }
  return [...merged].sort();
}
