/**
 * CPM 调度引擎主编排（主文档 4.3）。
 *
 * 输入 Project，输出 ScheduleResult；纯函数、无副作用、无 DOM 依赖。
 * 流程：校验 → 构树 → 叶子依赖图（Kahn 拓扑 + 环检测）→ 正推 → 逆推 →
 * 摘要自底向上汇总 → 装配先序扁平结果。
 *
 * 实现拆分为 scheduleUtils / scheduleForward / scheduleBackward / scheduleRollup
 * 内部模块，以满足单文件 ≤ 400 行的工程约束。
 */
import { formatDateOnly, workingDayDifference } from './calendar';
import { applyMsoAdjustment, backwardPass, computeCriticalLeaves } from './scheduleBackward';
import { forwardPass } from './scheduleForward';
import { rollupTree } from './scheduleRollup';
import {
  buildPredsOf,
  collectLeafIds,
  failureResult,
  findCyclePath,
  maxDate,
  rollProjectStart,
  toScheduleError,
  topologicalSort,
} from './scheduleUtils';
import { buildTree, computeWbsCodes, flattenPreOrder } from './tree';
import type {
  Project,
  ScheduledTask,
  ScheduleResult,
  ScheduleWarning,
  Task,
  TaskNode,
  WorkCalendar,
} from './types';
import { validateProject } from './validation';

interface EarlyDatesLike {
  es: Date;
  ef: Date;
  warnings: ScheduleWarning[];
}

interface LateDatesLike {
  ls: Date;
  lf: Date;
}

interface SummaryLike {
  start: Date;
  finish: Date;
  duration: number;
  progress: number;
  critical: boolean;
}

export function schedule(project: Project): ScheduleResult {
  const warnings: ScheduleWarning[] = [];
  let effectiveStart: Date;
  try {
    effectiveStart = rollProjectStart(project, warnings);
  } catch {
    return failureResult(
      [
        {
          code: 'INVALID_PROJECT',
          message: `项目开始日期格式无效：${project.startDate}`,
          taskIds: [],
        },
      ],
      warnings,
      project.startDate,
    );
  }
  const validation = validateProject(project);
  if (!validation.ok) {
    warnings.push(...validation.warnings);
    return failureResult(
      validation.errors.map(toScheduleError),
      warnings,
      formatDateOnly(effectiveStart),
    );
  }

  const tree = buildTree(project.tasks);
  const flat = flattenPreOrder(tree);
  const calendar = project.calendar;
  const leafIds = collectLeafIds(flat);
  const leafById = collectLeafMap(flat);
  const predsOf = buildPredsOf(project.dependencies, leafIds);
  const { order, remaining } = topologicalSort(leafIds, predsOf);
  if (remaining.length > 0) {
    return cycleFailure(findCyclePath(remaining, predsOf), warnings, effectiveStart);
  }

  const early = forwardPass(order, leafById, predsOf, effectiveStart, calendar);
  const projectFinish = computeProjectFinish(leafIds, early, effectiveStart);
  const late = backwardPass([...order].reverse(), leafById, predsOf, projectFinish, calendar);
  applyMsoAdjustment(leafIds, leafById, early, late, calendar);
  const criticalLeaves = computeCriticalLeaves(leafIds, early, late, calendar);
  const rollups = rollupTree(tree, early, criticalLeaves, calendar);
  return assembleResult(
    flat,
    early,
    late,
    criticalLeaves,
    rollups,
    warnings,
    effectiveStart,
    projectFinish,
    calendar,
  );
}

function collectLeafMap(flat: TaskNode[]): Map<string, Task> {
  const leafById = new Map<string, Task>();
  for (const node of flat) {
    if (node.children.length === 0) leafById.set(node.task.id, node.task);
  }
  return leafById;
}

function computeProjectFinish(
  leafIds: string[],
  early: Map<string, EarlyDatesLike>,
  effectiveStart: Date,
): Date {
  return leafIds.reduce<Date>((max, id) => {
    const dates = early.get(id);
    return dates ? maxDate(max, dates.ef) : max;
  }, effectiveStart);
}

function cycleFailure(
  cycle: string[],
  warnings: ScheduleWarning[],
  effectiveStart: Date,
): ScheduleResult {
  return failureResult(
    [
      {
        code: 'CYCLE',
        message: `任务依赖存在环：${[...cycle, cycle[0] ?? ''].join(' → ')}`,
        taskIds: cycle,
      },
    ],
    warnings,
    formatDateOnly(effectiveStart),
  );
}

function assembleResult(
  flat: TaskNode[],
  early: Map<string, EarlyDatesLike>,
  late: Map<string, LateDatesLike>,
  criticalLeaves: Set<string>,
  rollups: Map<string, SummaryLike>,
  warnings: ScheduleWarning[],
  effectiveStart: Date,
  projectFinish: Date,
  calendar: WorkCalendar,
): ScheduleResult {
  const wbsMap = computeWbsCodes(flat.map((node) => node.task));
  const tasks: ScheduledTask[] = [];
  const byId: Record<string, ScheduledTask> = {};
  for (const node of flat) {
    const scheduled = buildScheduledTask(
      node,
      early,
      late,
      criticalLeaves,
      rollups,
      wbsMap,
      calendar,
    );
    if (!scheduled) continue;
    tasks.push(scheduled);
    byId[scheduled.id] = scheduled;
  }
  for (const id of collectLeafIds(flat)) {
    const dates = early.get(id);
    if (dates) warnings.push(...dates.warnings);
  }
  const criticalPath = collectLeafIds(flat)
    .filter((id) => criticalLeaves.has(id))
    .sort((a, b) => {
      const ea = early.get(a);
      const eb = early.get(b);
      return (ea?.es.getTime() ?? 0) - (eb?.es.getTime() ?? 0);
    });
  return {
    ok: true,
    tasks,
    byId,
    projectStart: formatDateOnly(effectiveStart),
    projectFinish: formatDateOnly(projectFinish),
    criticalPath,
    warnings,
    errors: [],
  };
}

function buildScheduledTask(
  node: TaskNode,
  early: Map<string, EarlyDatesLike>,
  late: Map<string, LateDatesLike>,
  criticalLeaves: Set<string>,
  rollups: Map<string, SummaryLike>,
  wbsMap: Map<string, string>,
  calendar: WorkCalendar,
): ScheduledTask | null {
  const task = node.task;
  const isSummary = node.children.length > 0;
  const rollup = rollups.get(task.id);
  const earlyDates = early.get(task.id);
  const lateDates = late.get(task.id);
  let dates: {
    start: Date;
    finish: Date;
    lateStart: Date;
    lateFinish: Date;
    totalFloat: number;
    isCritical: boolean;
    duration: number;
    progress: number;
    warnings: ScheduleWarning[];
    constraint: typeof task.constraint;
  } | null = null;
  if (isSummary && rollup) {
    dates = {
      start: rollup.start,
      finish: rollup.finish,
      lateStart: rollup.start,
      lateFinish: rollup.finish,
      totalFloat: 0,
      isCritical: rollup.critical,
      duration: rollup.duration,
      progress: rollup.progress,
      warnings: [],
      constraint: { type: 'ASAP' },
    };
  } else if (!isSummary && earlyDates && lateDates) {
    dates = {
      start: earlyDates.es,
      finish: earlyDates.ef,
      lateStart: lateDates.ls,
      lateFinish: lateDates.lf,
      totalFloat: workingDayDifference(earlyDates.es, lateDates.ls, calendar),
      isCritical: criticalLeaves.has(task.id),
      duration: task.duration,
      progress: task.progress,
      warnings: earlyDates.warnings,
      constraint: task.constraint,
    };
  }
  if (!dates) return null;
  return {
    ...task,
    duration: dates.duration,
    progress: dates.progress,
    constraint: dates.constraint,
    wbs: wbsMap.get(task.id) ?? '',
    level: node.level,
    isSummary,
    childIds: node.children.map((child) => child.task.id),
    start: formatDateOnly(dates.start),
    finish: formatDateOnly(dates.finish),
    earlyStart: formatDateOnly(dates.start),
    earlyFinish: formatDateOnly(dates.finish),
    lateStart: formatDateOnly(dates.lateStart),
    lateFinish: formatDateOnly(dates.lateFinish),
    totalFloat: dates.totalFloat,
    isCritical: dates.isCritical,
    warnings: dates.warnings,
  };
}
