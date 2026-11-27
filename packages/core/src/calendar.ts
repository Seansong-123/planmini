/**
 * 日期与工作日历工具（主文档 4.2）。
 *
 * 规则：
 * 1. 业务日期一律用 YYYY-MM-DD 字符串表示，不带时区；
 * 2. 内部计算使用「本地时间中午 12:00」的 Date 对象，避免 DST 切换导致日期偏移；
 * 3. 禁止 new Date('YYYY-MM-DD')（按 UTC 解析，东八区外可能变成前一天）；
 * 4. 所有日期转换必须经由 parseDateOnly / formatDateOnly。
 */
import type { ISODate, WorkCalendar } from './types';

const NOON_HOUR = 12;
/** 找工作日的迭代上限（约 100 年），防御极端日历导致的死循环 */
const MAX_SCAN_DAYS = 36500;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatDateOnly(date: Date): ISODate {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateOnly(iso: ISODate): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match || match[1] === undefined || match[2] === undefined || match[3] === undefined) {
    throw new Error(`无效日期格式：${iso}（应为 YYYY-MM-DD）`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, NOON_HOUR, 0, 0, 0);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    Number.isNaN(date.getTime())
  ) {
    throw new Error(`无效日期：${iso}`);
  }
  return date;
}

function copy(date: Date): Date {
  return new Date(date.getTime());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, NOON_HOUR, 0, 0, 0);
}

function assertHasWorkingDay(calendar: WorkCalendar): void {
  if (calendar.workdays.length === 0) {
    throw new Error('工作日历未配置任何工作日（workdays 为空），无法进行排期计算');
  }
}

export function isWorkingDay(date: Date, calendar: WorkCalendar): boolean {
  if (calendar.holidays.includes(formatDateOnly(date))) {
    return false;
  }
  return calendar.workdays.includes(date.getDay());
}

function findNextWorkingDay(date: Date, calendar: WorkCalendar): Date {
  assertHasWorkingDay(calendar);
  let current = copy(date);
  for (let i = 0; i < MAX_SCAN_DAYS; i++) {
    if (isWorkingDay(current, calendar)) return current;
    current = addDays(current, 1);
  }
  throw new Error(`未能在 ${MAX_SCAN_DAYS} 天内找到工作日，请检查日历配置`);
}

function findPreviousWorkingDay(date: Date, calendar: WorkCalendar): Date {
  assertHasWorkingDay(calendar);
  let current = copy(date);
  for (let i = 0; i < MAX_SCAN_DAYS; i++) {
    if (isWorkingDay(current, calendar)) return current;
    current = addDays(current, -1);
  }
  throw new Error(`未能在 ${MAX_SCAN_DAYS} 天内找到工作日，请检查日历配置`);
}

export function nextWorkingDay(date: Date, calendar: WorkCalendar): Date {
  if (isWorkingDay(date, calendar)) return copy(date);
  return findNextWorkingDay(date, calendar);
}

export function previousWorkingDay(date: Date, calendar: WorkCalendar): Date {
  if (isWorkingDay(date, calendar)) return copy(date);
  return findPreviousWorkingDay(date, calendar);
}

/**
 * 从 date 起按工作日偏移 n 天（date 本身不算在内）。
 * n=0 返回 date（若 date 非工作日则先顺延到下一个工作日）。
 * n>0 向后找第 n 个工作日；n<0 向前找第 |n| 个工作日。
 */
export function shiftWorkingDays(date: Date, n: number, calendar: WorkCalendar): Date {
  if (n === 0) {
    return isWorkingDay(date, calendar) ? copy(date) : findNextWorkingDay(date, calendar);
  }
  assertHasWorkingDay(calendar);
  const direction = n > 0 ? 1 : -1;
  let current = copy(date);
  let remaining = Math.abs(n);
  for (let i = 0; i < MAX_SCAN_DAYS && remaining > 0; i++) {
    current = addDays(current, direction);
    if (isWorkingDay(current, calendar)) {
      remaining--;
    }
  }
  if (remaining > 0) {
    throw new Error(`未能在 ${MAX_SCAN_DAYS} 天内偏移 ${n} 个工作日，请检查日历配置`);
  }
  return current;
}

/**
 * 统计 [start, finish] 闭区间内的工作日数量。
 * 若 finish < start，返回负值（用于有符号浮时计算）。
 */
export function countWorkingDaysInclusive(
  start: Date,
  finish: Date,
  calendar: WorkCalendar,
): number {
  const forward = start.getTime() <= finish.getTime();
  const from = forward ? start : finish;
  const to = forward ? finish : start;
  let count = 0;
  let current = copy(from);
  while (current.getTime() <= to.getTime()) {
    if (isWorkingDay(current, calendar)) {
      count++;
    }
    current = addDays(current, 1);
  }
  return forward ? count : -count;
}

/** 工期转完成日期：duration=1 时 finish=start；duration=0（里程碑）时 finish=start */
export function finishDateFromDuration(
  start: Date,
  duration: number,
  calendar: WorkCalendar,
): Date {
  if (duration <= 0) {
    return copy(start);
  }
  return shiftWorkingDays(start, duration - 1, calendar);
}

/** 完成日期反推开始日期：duration=1 时 start=finish；duration=0 时 start=finish */
export function startDateFromFinish(finish: Date, duration: number, calendar: WorkCalendar): Date {
  if (duration <= 0) {
    return copy(finish);
  }
  return shiftWorkingDays(finish, -(duration - 1), calendar);
}

/**
 * 两个工作日之间的有符号工作日差：同一天=0；to 晚于 from 为正；to 早于 from 为负。
 * 与 shiftWorkingDays 互为逆运算：shiftWorkingDays(from, diff) === to。
 */
export function workingDayDifference(from: Date, to: Date, calendar: WorkCalendar): number {
  if (to.getTime() >= from.getTime()) {
    return countWorkingDaysInclusive(from, to, calendar) - 1;
  }
  return -(countWorkingDaysInclusive(to, from, calendar) - 1);
}
