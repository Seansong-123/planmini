/**
 * 导入结果模型与项目装配（docs/本地文件导入方案.md 第 3、4 节）。
 *
 * ImportResult 是解析器的统一输出；buildProjectFromImport 把它装配成
 * PlanMini Project（重新分配 ID、重建依赖），并按模式生成日期差异报告：
 * - 按依赖重新排期（默认）：日期由 CPM 重算，输出「导入 vs 重算」差异；
 * - 保留导入日期：对与重算不一致的任务写 SNET 约束，保持原计划外观。
 */
import {
  formatDateOnly,
  nextWorkingDay,
  parseDateOnly,
  schedule,
  workingDayDifference,
} from '@planmini/core';
import type {
  Dependency,
  DependencyType,
  ISODate,
  Project,
  ScheduleResult,
  Task,
  WorkCalendar,
} from '@planmini/core';
import { newId } from './id';

export type ImportWarningCode =
  | 'FILE_CORRUPT'
  | 'NO_TASKS'
  | 'CYCLE'
  | 'SCHEDULE_FAILED'
  | 'DURATION_ROUNDED'
  | 'CONSTRAINT_MAPPED'
  | 'DEPENDENCY_SKIPPED'
  | 'LAG_SKIPPED'
  | 'SUMMARY_IGNORED'
  | 'NAME_EMPTY'
  | 'STRUCTURE_WARNING'
  | 'CALENDAR_FALLBACK';

export interface ImportWarning {
  code: ImportWarningCode;
  message: string;
  /** 定位：任务名 / WBS / Excel 行号 */
  source?: string;
}

/** 解析出的任务：Task 字段 + 源文件定位与原始日期 */
export interface ImportTask extends Task {
  /** 源文件唯一键：XML UID / Excel 行号 */
  sourceKey: string;
  /** 源文件原始开始日期（用于差异报告） */
  importedStart?: ISODate | undefined;
  /** 源文件原始完成日期（用于差异报告） */
  importedFinish?: ISODate | undefined;
}

export interface ImportDependency {
  predecessorKey: string;
  successorKey: string;
  type: DependencyType;
  lag: number;
}

export interface ImportResult {
  ok: boolean;
  errors: ImportWarning[];
  projectName: string;
  /** XML 项目开始日期（参考）；Excel 无 */
  startDate?: ISODate | undefined;
  tasks: ImportTask[];
  dependencies: ImportDependency[];
  /** XML 日历映射；Excel 无 */
  calendar?: Partial<WorkCalendar> | undefined;
  warnings: ImportWarning[];
  /** 未导入内容说明（资源、成本、基线等） */
  ignored: string[];
}

export interface ImportDateDiff {
  taskName: string;
  importedStart?: ISODate | undefined;
  importedFinish?: ISODate | undefined;
  recalculatedStart: ISODate;
  recalculatedFinish: ISODate;
  /** 正数 = 重算比导入更晚（工作日） */
  startDelta: number;
  finishDelta: number;
}

export interface ImportBuildOptions {
  projectName?: string;
  startDate?: ISODate | undefined;
  calendar?: WorkCalendar | undefined;
  keepImportedDates?: boolean;
}

export interface ImportBuildResult {
  ok: boolean;
  project: Project;
  schedule: ScheduleResult | null;
  dateDiffs: ImportDateDiff[];
  errors: ImportWarning[];
}

function stripImportFields(task: ImportTask): Task {
  const { sourceKey: _k, importedStart: _s, importedFinish: _f, ...rest } = task;
  return { ...rest };
}

/**
 * 装配任务数组：重新分配 ID（sourceKey → 新 ID）、清空摘要/里程碑工期。
 * 返回 tasks 顺序与 result.tasks 一一对应。
 */
function buildTasks(result: ImportResult): {
  tasks: Task[];
  byKey: Map<string, string>;
  summaryKeys: Set<string>;
} {
  const summaryKeys = new Set(
    result.tasks.map((t) => t.parentId).filter((p): p is string => p !== null),
  );
  const byKey = new Map<string, string>();
  for (const task of result.tasks) {
    byKey.set(task.sourceKey, newId());
  }
  const tasks: Task[] = result.tasks.map((task) => {
    const base = stripImportFields(task);
    base.id = byKey.get(task.sourceKey) ?? newId();
    base.parentId = base.parentId === null ? null : (byKey.get(base.parentId) ?? null);
    if (summaryKeys.has(task.sourceKey) || base.type === 'milestone') {
      base.duration = 0;
    }
    if (summaryKeys.has(task.sourceKey)) {
      base.constraint = { type: 'ASAP' };
    }
    return base;
  });
  return { tasks, byKey, summaryKeys };
}

function buildDependencies(
  result: ImportResult,
  byKey: Map<string, string>,
  summaryKeys: Set<string>,
): { dependencies: Dependency[]; warnings: ImportWarning[] } {
  const warnings: ImportWarning[] = [];
  const seenPairs = new Set<string>();
  const dependencies: Dependency[] = [];
  for (const dep of result.dependencies) {
    const predecessorId = byKey.get(dep.predecessorKey);
    const successorId = byKey.get(dep.successorKey);
    if (!predecessorId || !successorId) {
      warnings.push({
        code: 'DEPENDENCY_SKIPPED',
        message: `依赖引用的任务不存在，已跳过：${dep.predecessorKey} → ${dep.successorKey}`,
      });
      continue;
    }
    if (summaryKeys.has(dep.predecessorKey) || summaryKeys.has(dep.successorKey)) {
      warnings.push({
        code: 'SUMMARY_IGNORED',
        message: `摘要任务不能设置依赖，已跳过：${dep.predecessorKey} → ${dep.successorKey}`,
      });
      continue;
    }
    const pairKey = `${predecessorId}->${successorId}`;
    if (predecessorId === successorId || seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);
    dependencies.push({ id: newId(), predecessorId, successorId, type: dep.type, lag: dep.lag });
  }
  return { dependencies, warnings };
}

/** 导入日期（顺延到工作日后）与重算日期差（工作日） */
function dateDelta(
  imported: ISODate | undefined,
  recalculated: ISODate,
  calendar: WorkCalendar,
): number {
  if (!imported || !/^\d{4}-\d{2}-\d{2}$/.test(imported)) return 0;
  const rolled = nextWorkingDay(parseDateOnly(imported), calendar);
  return workingDayDifference(rolled, parseDateOnly(recalculated), calendar);
}

function computeDateDiffs(
  result: ImportResult,
  scheduleResult: ScheduleResult,
  byKey: Map<string, string>,
  calendar: WorkCalendar,
): ImportDateDiff[] {
  const diffs: ImportDateDiff[] = [];
  for (const task of result.tasks) {
    const id = byKey.get(task.sourceKey);
    const scheduled = id ? scheduleResult.byId[id] : undefined;
    if (!scheduled) continue;
    const startDelta = dateDelta(task.importedStart, scheduled.start, calendar);
    const finishDelta = dateDelta(task.importedFinish, scheduled.finish, calendar);
    if (startDelta === 0 && finishDelta === 0) continue;
    diffs.push({
      taskName: task.name,
      importedStart: task.importedStart,
      importedFinish: task.importedFinish,
      recalculatedStart: scheduled.start,
      recalculatedFinish: scheduled.finish,
      startDelta,
      finishDelta,
    });
  }
  return diffs;
}

/** 保留导入日期模式：对与重算开始不一致的叶子任务写 SNET（按行对齐） */
function withSnetConstraints(
  project: Project,
  result: ImportResult,
  firstSchedule: ScheduleResult,
  calendar: WorkCalendar,
): Project {
  const tasks = project.tasks.map((task, index) => {
    const source = result.tasks[index];
    if (!source || !source.importedStart || task.type === 'milestone') return task;
    const scheduled = firstSchedule.byId[task.id];
    if (!scheduled || scheduled.start === source.importedStart) return task;
    const rolled = formatDateOnly(nextWorkingDay(parseDateOnly(source.importedStart), calendar));
    return { ...task, constraint: { type: 'SNET' as const, date: rolled } };
  });
  return { ...project, tasks };
}

export function buildProjectFromImport(
  result: ImportResult,
  options: ImportBuildOptions = {},
): ImportBuildResult {
  const calendar: WorkCalendar = options.calendar ?? {
    workdays: result.calendar?.workdays ?? [1, 2, 3, 4, 5],
    holidays: result.calendar?.holidays ?? [],
    hoursPerDay: result.calendar?.hoursPerDay ?? 8,
  };
  const built = buildTasks(result);
  const deps = buildDependencies(result, built.byKey, built.summaryKeys);
  const project: Project = {
    schemaVersion: 1,
    id: newId(),
    name: options.projectName ?? `${result.projectName}（导入）`,
    startDate: options.startDate ?? result.startDate ?? '2026-01-05',
    calendar,
    tasks: built.tasks,
    dependencies: deps.dependencies,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const firstSchedule = schedule(project);
  if (!firstSchedule.ok) {
    return {
      ok: false,
      project,
      schedule: null,
      dateDiffs: [],
      errors: firstSchedule.errors.map((error) => ({
        code: error.code === 'CYCLE' ? ('CYCLE' as const) : ('SCHEDULE_FAILED' as const),
        message: error.message,
      })),
    };
  }
  let finalProject = project;
  let finalSchedule = firstSchedule;
  if (options.keepImportedDates) {
    finalProject = withSnetConstraints(project, result, firstSchedule, calendar);
    const secondSchedule = schedule(finalProject);
    if (secondSchedule.ok) {
      finalSchedule = secondSchedule;
    }
  }
  return {
    ok: true,
    project: finalProject,
    schedule: finalSchedule,
    dateDiffs: computeDateDiffs(result, finalSchedule, built.byKey, calendar),
    errors: deps.warnings,
  };
}
