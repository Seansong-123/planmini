/**
 * 逆推与浮时（主文档 4.5）。
 *
 * - 统一初始化：所有叶子 LF = projectFinish，LS = startDateFromFinish(LF, D)；
 * - 按逆拓扑序处理每条依赖（P 为前驱，T 为后继），取最小值并立即同步 LS/LF：
 *   FS: LF(P) = min(LF(P), shift(LS(T), -(L+1))) 后用 LF 重算 LS
 *   SS: LS(P) = min(LS(P), shift(LS(T), -L))   后用 LS 重算 LF
 *   FF: LF(P) = min(LF(P), shift(LF(T), -L))   后用 LF 重算 LS
 *   SF: LS(P) = min(LS(P), shift(LF(T), -L))   后用 LS 重算 LF
 * - totalFloat = workingDayDifference(ES, LS)；totalFloat ≤ 0 为关键任务。
 */
import {
  finishDateFromDuration,
  shiftWorkingDays,
  startDateFromFinish,
  workingDayDifference,
} from './calendar';
import { minDate } from './scheduleUtils';
import type { Dependency, Task, WorkCalendar } from './types';
import type { EarlyDates } from './scheduleForward';

export interface LateDates {
  ls: Date;
  lf: Date;
}

export function backwardPass(
  reverseOrder: string[],
  leafById: Map<string, Task>,
  predsOf: Map<string, Dependency[]>,
  projectFinish: Date,
  calendar: WorkCalendar,
): Map<string, LateDates> {
  const late = new Map<string, LateDates>();
  for (const id of reverseOrder) {
    const task = leafById.get(id);
    if (!task) continue;
    const lf = projectFinish;
    const ls = startDateFromFinish(lf, task.duration, calendar);
    late.set(id, { ls, lf });
  }
  for (const id of reverseOrder) {
    const task = leafById.get(id);
    const own = late.get(id);
    if (!task || !own) continue;
    for (const dep of predsOf.get(id) ?? []) {
      applyDependencyConstraint(dep, leafById, late, own, calendar);
    }
  }
  return late;
}

function applyDependencyConstraint(
  dep: Dependency,
  leafById: Map<string, Task>,
  late: Map<string, LateDates>,
  own: LateDates,
  calendar: WorkCalendar,
): void {
  const pred = late.get(dep.predecessorId);
  const predTask = leafById.get(dep.predecessorId);
  if (!pred || !predTask) return;
  const duration = predTask.duration;
  if (dep.type === 'FS') {
    pred.lf = minDate(pred.lf, shiftWorkingDays(own.ls, -(dep.lag + 1), calendar));
    pred.ls = startDateFromFinish(pred.lf, duration, calendar);
  } else if (dep.type === 'SS') {
    pred.ls = minDate(pred.ls, shiftWorkingDays(own.ls, -dep.lag, calendar));
    pred.lf = finishDateFromDuration(pred.ls, duration, calendar);
  } else if (dep.type === 'FF') {
    pred.lf = minDate(pred.lf, shiftWorkingDays(own.lf, -dep.lag, calendar));
    pred.ls = startDateFromFinish(pred.lf, duration, calendar);
  } else {
    pred.ls = minDate(pred.ls, shiftWorkingDays(own.lf, -dep.lag, calendar));
    pred.lf = finishDateFromDuration(pred.ls, duration, calendar);
  }
}

/** MSO 硬约束：逆推后强制 LS = ES、LF = finishFromDuration(LS, D)，浮时为 0。 */
export function applyMsoAdjustment(
  leafIds: string[],
  leafById: Map<string, Task>,
  early: Map<string, EarlyDates>,
  late: Map<string, LateDates>,
  calendar: WorkCalendar,
): void {
  for (const id of leafIds) {
    const task = leafById.get(id);
    const dates = early.get(id);
    const lateDates = late.get(id);
    if (!task || !dates || !lateDates) continue;
    if (task.constraint.type !== 'MSO' || task.constraint.date === undefined) continue;
    lateDates.ls = dates.es;
    lateDates.lf = finishDateFromDuration(dates.es, task.duration, calendar);
  }
}

export function computeCriticalLeaves(
  leafIds: string[],
  early: Map<string, EarlyDates>,
  late: Map<string, LateDates>,
  calendar: WorkCalendar,
): Set<string> {
  const critical = new Set<string>();
  for (const id of leafIds) {
    const dates = early.get(id);
    const lateDates = late.get(id);
    if (!dates || !lateDates) continue;
    if (workingDayDifference(dates.es, lateDates.ls, calendar) <= 0) {
      critical.add(id);
    }
  }
  return critical;
}
