/**
 * 日历模板（D-02 / D-03 / D-34）。
 * 5x8=周一~五、6x8=周一~六、7x8=周一~日，均 8 小时/天。
 */
import { formatDateOnly, nextWorkingDay, parseDateOnly } from '@planmini/core';
import type { ISODate, WorkCalendar } from '@planmini/core';

export type CalendarTemplateId = '5x8' | '6x8' | '7x8';

export interface CalendarTemplate {
  id: CalendarTemplateId;
  label: string;
  calendar: WorkCalendar;
}

export const CALENDAR_TEMPLATES: CalendarTemplate[] = [
  {
    id: '5x8',
    label: '5×8（周一至周五）',
    calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 },
  },
  {
    id: '6x8',
    label: '6×8（周一至周六）',
    calendar: { workdays: [1, 2, 3, 4, 5, 6], holidays: [], hoursPerDay: 8 },
  },
  {
    id: '7x8',
    label: '7×8（周一至周日）',
    calendar: { workdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], hoursPerDay: 8 },
  },
];

export function getTemplate(id: CalendarTemplateId): CalendarTemplate {
  const found = CALENDAR_TEMPLATES.find((tpl) => tpl.id === id);
  if (!found) {
    throw new Error(`未知日历模板：${id}`);
  }
  return found;
}

/** 新建项目默认开始日期：今天；若今天非工作日顺延到下一个工作日（D-03） */
export function defaultStartDate(calendar: WorkCalendar, now: Date = new Date()): ISODate {
  const today = formatDateOnly(now);
  return formatDateOnly(nextWorkingDay(parseDateOnly(today), calendar));
}
