/**
 * Excel 导出测试支撑：测试专用领域对象工厂 + ExcelJS 读回工具。
 * 仅测试代码使用（core 的 testing.ts 未从包入口导出，这里本地实现）。
 */
import type {
  Dependency,
  DependencyType,
  Project,
  Task,
  TaskType,
  WorkCalendar,
} from '@planmini/core';
import { schedule } from '@planmini/core';
import type ExcelJS from 'exceljs';

export const FIVE_BY_EIGHT: WorkCalendar = {
  workdays: [1, 2, 3, 4, 5],
  holidays: [],
  hoursPerDay: 8,
};

export interface TaskOverrides {
  id: string;
  parentId?: string | null;
  order?: number;
  name?: string;
  type?: TaskType;
  duration?: number;
  progress?: number;
  owner?: string;
  notes?: string;
  flagged?: boolean;
}

export function makeTask(o: TaskOverrides): Task {
  return {
    id: o.id,
    parentId: o.parentId ?? null,
    order: o.order ?? 0,
    name: o.name ?? `任务 ${o.id}`,
    type: o.type ?? 'task',
    duration: o.duration ?? 1,
    constraint: { type: 'ASAP' },
    progress: o.progress ?? 0,
    owner: o.owner ?? '',
    notes: o.notes ?? '',
    ...(o.flagged !== undefined ? { flagged: o.flagged } : {}),
  };
}

export interface DepOverrides {
  predecessorId: string;
  successorId: string;
  type?: DependencyType;
  lag?: number;
}

export function makeDep(o: DepOverrides): Dependency {
  return {
    id: `dep_${o.predecessorId}_${o.successorId}_${o.type ?? 'FS'}_${o.lag ?? 0}`,
    predecessorId: o.predecessorId,
    successorId: o.successorId,
    type: o.type ?? 'FS',
    lag: o.lag ?? 0,
  };
}

export function makeProject(
  tasks: Task[],
  dependencies: Dependency[] = [],
  overrides: { name?: string; startDate?: string; calendar?: WorkCalendar } = {},
): Project {
  const now = '2026-11-28T00:00:00.000Z';
  return {
    schemaVersion: 1,
    id: 'p_export_test',
    name: overrides.name ?? '导出测试项目',
    startDate: overrides.startDate ?? '2026-01-05',
    calendar: overrides.calendar ?? FIVE_BY_EIGHT,
    tasks,
    dependencies,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 读回断言的日期格式化：ExcelJS 的日期序列号按 UTC epoch 换算
 * （25569 + getTime()/86400000），读回的 Date 用 UTC 方法格式化才与
 * 写入侧的本地日期逐字一致，与本机时区无关。
 */
export function formatUtcDate(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export async function readWorkbook(bytes: Uint8Array): Promise<ExcelJS.Workbook> {
  const mod = await import('exceljs');
  const ExcelJS: typeof mod =
    typeof mod.Workbook === 'function' ? mod : (mod as unknown as { default: typeof mod }).default;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes.buffer as ArrayBuffer);
  return workbook;
}

/** 生成 → 导出 → 读回 的常用组合 */
export async function exportAndRead(
  project: Project,
  options?: { dateAsText?: boolean; includeGanttMatrix?: boolean },
): Promise<ExcelJS.Workbook> {
  const { exportProjectToExcel } = await import('./excel');
  const bytes = await exportProjectToExcel(project, schedule(project), options);
  return readWorkbook(bytes);
}
