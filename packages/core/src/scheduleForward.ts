/**
 * 正推（主文档 4.4）：按拓扑序计算每个叶子任务的最早开始/完成。
 *
 * 公式（L 为 lag，工作日）：
 * - FS：ES(T) = max(ES(T), shift(EF(P), L + 1))，即后继在前驱完成后下一个工作日开始（FS+0 = shift(EF, 1)）
 * - SS：ES(T) = max(ES(T), shift(ES(P), L))
 * - FF：EF(T) = max(EF(T), shift(EF(P), L))，再反推 ES(T) = startDateFromFinish(EF(T), D)
 * - SF：EF(T) = max(EF(T), shift(ES(P), L))，再反推 ES(T)
 * - SNET：ES = max(ES, nextWorkingDay(date))；MSO：ES = nextWorkingDay(date)（硬约束）
 * - FNET：EF = max(EF, nextWorkingDay(date))，再反推 ES
 */
import {
  finishDateFromDuration,
  formatDateOnly,
  nextWorkingDay,
  parseDateOnly,
  shiftWorkingDays,
  startDateFromFinish,
} from './calendar';
import { maxDate } from './scheduleUtils';
import type { Dependency, ScheduleWarning, Task, WorkCalendar } from './types';

export interface EarlyDates {
  es: Date;
  ef: Date;
  warnings: ScheduleWarning[];
}

export function forwardPass(
  order: string[],
  leafById: Map<string, Task>,
  predsOf: Map<string, Dependency[]>,
  effectiveStart: Date,
  calendar: WorkCalendar,
): Map<string, EarlyDates> {
  const early = new Map<string, EarlyDates>();
  for (const id of order) {
    const task = leafById.get(id);
    if (!task) continue;
    const result = computeEarlyDates(task, predsOf.get(id) ?? [], early, effectiveStart, calendar);
    early.set(id, result);
  }
  return early;
}

function computeEarlyDates(
  task: Task,
  deps: Dependency[],
  early: Map<string, EarlyDates>,
  effectiveStart: Date,
  calendar: WorkCalendar,
): EarlyDates {
  const constraint = task.constraint;
  const hasDeps = deps.length > 0;
  let es: Date;
  let esDep: Date;
  if (constraint.type === 'MSO' && constraint.date) {
    es = nextWorkingDay(parseDateOnly(constraint.date), calendar);
    esDep = effectiveStart;
  } else {
    es = effectiveStart;
    if (constraint.type === 'SNET' && constraint.date) {
      es = maxDate(es, nextWorkingDay(parseDateOnly(constraint.date), calendar));
    }
    esDep = es;
  }
  let efFloor: Date | null = null;
  for (const dep of deps) {
    const pred = early.get(dep.predecessorId);
    if (!pred) continue;
    if (dep.type === 'FS') {
      es = maxDate(es, shiftWorkingDays(pred.ef, dep.lag + 1, calendar));
      esDep = maxDate(esDep, shiftWorkingDays(pred.ef, dep.lag + 1, calendar));
    } else if (dep.type === 'SS') {
      es = maxDate(es, shiftWorkingDays(pred.es, dep.lag, calendar));
      esDep = maxDate(esDep, shiftWorkingDays(pred.es, dep.lag, calendar));
    } else if (dep.type === 'FF') {
      const candidate = shiftWorkingDays(pred.ef, dep.lag, calendar);
      efFloor = efFloor === null ? candidate : maxDate(efFloor, candidate);
    } else {
      const candidate = shiftWorkingDays(pred.es, dep.lag, calendar);
      efFloor = efFloor === null ? candidate : maxDate(efFloor, candidate);
    }
  }
  let ef = finishDateFromDuration(es, task.duration, calendar);
  if (efFloor !== null && efFloor.getTime() > ef.getTime()) {
    ef = efFloor;
    es = startDateFromFinish(ef, task.duration, calendar);
  }
  if (constraint.type === 'FNET' && constraint.date) {
    const fnet = nextWorkingDay(parseDateOnly(constraint.date), calendar);
    if (fnet.getTime() > ef.getTime()) {
      ef = fnet;
      es = startDateFromFinish(ef, task.duration, calendar);
    }
  }
  const warnings = constraintWarnings(
    task,
    constraint.type,
    constraint.date,
    hasDeps,
    es,
    esDep,
    msoDate(constraint.date, calendar, constraint.type),
    calendar,
  );
  return { es, ef, warnings };
}

function msoDate(date: string | undefined, calendar: WorkCalendar, type: string): Date | null {
  if (type !== 'MSO' || date === undefined) return null;
  return nextWorkingDay(parseDateOnly(date), calendar);
}

function constraintWarnings(
  task: Task,
  type: string,
  date: string | undefined,
  hasDeps: boolean,
  es: Date,
  esDep: Date,
  mso: Date | null,
  calendar: WorkCalendar,
): ScheduleWarning[] {
  if (type === 'MSO' && hasDeps && mso !== null) {
    const depMovedIt = es.getTime() !== mso.getTime();
    const constraintMovedIt = esDep.getTime() !== mso.getTime();
    if (!depMovedIt && !constraintMovedIt) return [];
    return [
      {
        code: 'CONSTRAINT_CONFLICT',
        message: `任务「${task.name}」的 MSO 约束（${date ?? ''}）与依赖推导的开始日期不一致，已按更晚日期排期`,
        taskIds: [task.id],
      },
    ];
  }
  // SNET 被依赖顶回（需求变更 1 / D-67）：用户设置的开始日期早于前置依赖要求时，
  // 以依赖结果为准（max 语义），但必须显式警告，不允许静默吞掉用户输入。
  if (type === 'SNET' && hasDeps && date !== undefined) {
    const snet = nextWorkingDay(parseDateOnly(date), calendar);
    if (es.getTime() > snet.getTime()) {
      return [
        {
          code: 'CONSTRAINT_CONFLICT',
          message: `任务「${task.name}」设置的开始日期（${date}）被前置依赖约束为 ${formatDateOnly(es)}，已按依赖结果排期`,
          taskIds: [task.id],
        },
      ];
    }
  }
  return [];
}
