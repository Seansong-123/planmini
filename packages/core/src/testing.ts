/**
 * 测试构造器：为各测试文件提供确定性、可读的 Task / Dependency / Project 工厂。
 * 仅测试代码使用。
 */
import type {
  Dependency,
  DependencyType,
  Project,
  Task,
  TaskConstraint,
  TaskType,
  WorkCalendar,
} from './types';

export const FIVE_BY_EIGHT: WorkCalendar = {
  workdays: [1, 2, 3, 4, 5],
  holidays: [],
  hoursPerDay: 8,
};

export function calendarOf(workdays: number[], holidays: string[] = []): WorkCalendar {
  return { workdays, holidays, hoursPerDay: 8 };
}

export interface TaskOverrides {
  id: string;
  parentId?: string | null;
  order?: number;
  name?: string;
  type?: TaskType;
  duration?: number;
  constraint?: TaskConstraint;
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
    constraint: o.constraint ?? { type: 'ASAP' },
    progress: o.progress ?? 0,
    owner: o.owner ?? '',
    notes: o.notes ?? '',
    ...(o.flagged !== undefined ? { flagged: o.flagged } : {}),
  };
}

export interface DependencyOverrides {
  id: string;
  predecessorId: string;
  successorId: string;
  type?: DependencyType;
  lag?: number;
}

export function makeDep(o: DependencyOverrides): Dependency {
  return {
    id: o.id,
    predecessorId: o.predecessorId,
    successorId: o.successorId,
    type: o.type ?? 'FS',
    lag: o.lag ?? 0,
  };
}

export interface ProjectOverrides {
  id?: string;
  name?: string;
  startDate?: string;
  calendar?: WorkCalendar;
}

export function makeProject(
  tasks: Task[],
  dependencies: Dependency[] = [],
  overrides: ProjectOverrides = {},
): Project {
  const now = '2026-11-27T00:00:00.000Z';
  return {
    schemaVersion: 1,
    id: overrides.id ?? 'p_test',
    name: overrides.name ?? '测试项目',
    startDate: overrides.startDate ?? '2026-01-05',
    calendar: overrides.calendar ?? FIVE_BY_EIGHT,
    tasks,
    dependencies,
    createdAt: now,
    updatedAt: now,
  };
}
