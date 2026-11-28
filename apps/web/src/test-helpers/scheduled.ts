/**
 * 测试辅助：ScheduledTask 工厂（web 侧甘特组件单测用）。
 * 默认值对应标准算例任务 1（2026-01-05 起 5 个工作日，非关键）。
 */
import type { ScheduledTask, TaskType } from '@planmini/core';

export interface ScheduledOverrides {
  id?: string;
  parentId?: string | null;
  order?: number;
  name?: string;
  type?: TaskType;
  duration?: number;
  progress?: number;
  wbs?: string;
  level?: number;
  isSummary?: boolean;
  childIds?: string[];
  start?: string;
  finish?: string;
  isCritical?: boolean;
  totalFloat?: number;
  collapsed?: boolean;
  flagged?: boolean;
}

export function makeScheduled(o: ScheduledOverrides = {}): ScheduledTask {
  const start = o.start ?? '2026-01-05';
  const finish = o.finish ?? '2026-01-09';
  return {
    id: o.id ?? 't1',
    parentId: o.parentId ?? null,
    order: o.order ?? 0,
    name: o.name ?? '需求分析',
    type: o.type ?? 'task',
    duration: o.duration ?? 5,
    constraint: { type: 'ASAP' },
    progress: o.progress ?? 0,
    owner: '',
    notes: '',
    ...(o.flagged !== undefined ? { flagged: o.flagged } : {}),
    wbs: o.wbs ?? '1',
    level: o.level ?? 0,
    isSummary: o.isSummary ?? false,
    childIds: o.childIds ?? [],
    start,
    finish,
    earlyStart: start,
    earlyFinish: finish,
    lateStart: start,
    lateFinish: finish,
    totalFloat: o.totalFloat ?? 0,
    isCritical: o.isCritical ?? false,
    warnings: [],
    ...(o.collapsed !== undefined ? { collapsed: o.collapsed } : {}),
  };
}
