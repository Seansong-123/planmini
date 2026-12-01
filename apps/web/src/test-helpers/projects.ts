/**
 * 测试辅助：构造带任务的项目写入 Dexie，并加载进 projectStore。
 * 仅测试代码使用（对应 core/src/testing.ts 的 web 侧工厂）。
 */
import type {
  CustomColumn,
  Dependency,
  DependencyType,
  Task,
  TaskConstraint,
  TaskType,
} from '@planmini/core';
import { projectRepository } from '../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../store/projectStore';

export interface SeedTaskSpec {
  id: string;
  name?: string;
  parentId?: string | null;
  order?: number;
  type?: TaskType;
  duration?: number;
  progress?: number;
  owner?: string;
  notes?: string;
  constraint?: TaskConstraint;
  collapsed?: boolean;
  flagged?: boolean;
  customFields?: Record<string, string>;
}

export interface SeedDepSpec {
  predecessorId: string;
  successorId: string;
  type?: DependencyType;
  lag?: number;
}

export interface SeedProjectSpec {
  name?: string;
  startDate?: string;
  tasks: SeedTaskSpec[];
  deps?: SeedDepSpec[];
  customColumns?: CustomColumn[];
}

function buildTask(spec: SeedTaskSpec, index: number): Task {
  return {
    id: spec.id,
    parentId: spec.parentId ?? null,
    order: spec.order ?? index,
    name: spec.name ?? spec.id,
    type: spec.type ?? 'task',
    duration: spec.duration ?? 1,
    constraint: spec.constraint ?? { type: 'ASAP' },
    progress: spec.progress ?? 0,
    owner: spec.owner ?? '',
    notes: spec.notes ?? '',
    ...(spec.collapsed !== undefined ? { collapsed: spec.collapsed } : {}),
    ...(spec.flagged !== undefined ? { flagged: spec.flagged } : {}),
    ...(spec.customFields !== undefined ? { customFields: spec.customFields } : {}),
  };
}

function buildDependencies(deps: SeedDepSpec[]): Dependency[] {
  return deps.map((dep, i) => ({
    id: `d${i + 1}`,
    predecessorId: dep.predecessorId,
    successorId: dep.successorId,
    type: dep.type ?? 'FS',
    lag: dep.lag ?? 0,
  }));
}

/** 创建项目并写入任务/依赖，返回项目 ID（不加载进 store） */
export async function seedProject(spec: SeedProjectSpec): Promise<string> {
  const created = await projectRepository.create({
    name: spec.name ?? '测试项目',
    startDate: spec.startDate ?? '2026-01-05',
    calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 },
  });
  const tasks = spec.tasks.map(buildTask);
  const dependencies = buildDependencies(spec.deps ?? []);
  const full = {
    ...created,
    tasks,
    dependencies,
    ...(spec.customColumns !== undefined ? { customColumns: spec.customColumns } : {}),
  };
  await projectRepository.update(full);
  return created.id;
}

/** 创建并加载进 store，供组件测试直接渲染 */
export async function seedAndLoad(spec: SeedProjectSpec): Promise<string> {
  const id = await seedProject(spec);
  resetProjectStoreForTests();
  await useProjectStore.getState().loadProject(id);
  return id;
}
