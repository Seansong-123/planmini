/**
 * 摘要任务汇总（主文档 4.6）：自底向上。
 *
 * - start/finish 取子任务跨度（min/max）；
 * - duration = countWorkingDaysInclusive(start, finish)；全部叶子为里程碑（权重 0）时 duration = 0；
 * - progress = round(Σ(叶子工期 × 叶子进度) / Σ(叶子工期))；全里程碑时取简单平均；
 * - isCritical = 任一后代叶子任务关键。
 */
import { countWorkingDaysInclusive } from './calendar';
import { maxDate, minDate } from './scheduleUtils';
import type { TaskNode, WorkCalendar } from './types';
import type { EarlyDates } from './scheduleForward';

export interface SummaryValue {
  start: Date;
  finish: Date;
  duration: number;
  progress: number;
  critical: boolean;
}

interface RollupAcc {
  start: Date;
  finish: Date;
  weightedSum: number;
  totalWeight: number;
  progressSum: number;
  leafCount: number;
  critical: boolean;
}

export function rollupTree(
  tree: TaskNode[],
  early: Map<string, EarlyDates>,
  criticalLeaves: Set<string>,
  calendar: WorkCalendar,
): Map<string, SummaryValue> {
  const out = new Map<string, SummaryValue>();
  for (const node of tree) {
    rollupNode(node, early, criticalLeaves, calendar, out);
  }
  return out;
}

function rollupNode(
  node: TaskNode,
  early: Map<string, EarlyDates>,
  criticalLeaves: Set<string>,
  calendar: WorkCalendar,
  out: Map<string, SummaryValue>,
): RollupAcc {
  if (node.children.length === 0) {
    const dates = early.get(node.task.id);
    const es = dates?.es ?? new Date(NaN);
    const ef = dates?.ef ?? es;
    return {
      start: es,
      finish: ef,
      weightedSum: node.task.duration * node.task.progress,
      totalWeight: node.task.duration,
      progressSum: node.task.progress,
      leafCount: 1,
      critical: criticalLeaves.has(node.task.id),
    };
  }
  const childResults = node.children.map((child) =>
    rollupNode(child, early, criticalLeaves, calendar, out),
  );
  const acc = mergeChildren(childResults);
  const duration =
    acc.totalWeight === 0 ? 0 : countWorkingDaysInclusive(acc.start, acc.finish, calendar);
  const progress =
    acc.totalWeight === 0
      ? Math.round(acc.progressSum / acc.leafCount)
      : Math.round(acc.weightedSum / acc.totalWeight);
  out.set(node.task.id, {
    start: acc.start,
    finish: acc.finish,
    duration,
    progress,
    critical: acc.critical,
  });
  return acc;
}

function mergeChildren(children: RollupAcc[]): RollupAcc {
  const first = children[0];
  if (!first) {
    throw new Error('摘要任务缺少子任务');
  }
  let acc: RollupAcc = { ...first };
  for (let i = 1; i < children.length; i++) {
    const child = children[i];
    if (!child) continue;
    acc = {
      start: minDate(acc.start, child.start),
      finish: maxDate(acc.finish, child.finish),
      weightedSum: acc.weightedSum + child.weightedSum,
      totalWeight: acc.totalWeight + child.totalWeight,
      progressSum: acc.progressSum + child.progressSum,
      leafCount: acc.leafCount + child.leafCount,
      critical: acc.critical || child.critical,
    };
  }
  return acc;
}
