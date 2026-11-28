/**
 * 前置依赖写入校验（主文档 2.3.3）。
 * 依赖不能指向自己 / 摘要任务；同一对任务只允许一条依赖；不能形成环。
 * 解析结果映射为新的依赖集合（替换该任务全部前置依赖）。
 * D-85：本文件是依赖合法性的唯一校验入口——除新增/编辑前置的四个 UI 入口外，
 * 结构变更（升降级/加子/移动/粘贴）与文件导入也经此处提炼的纯函数校验。
 */
import type { Dependency, Task } from '@planmini/core';
import { findDependencyCycle, type ParsedPredecessor } from './predecessorText';

export type DependencyValidationResult =
  { ok: true; dependencies: Dependency[] } | { ok: false; error: string };

export interface ApplyPredecessorsParams {
  taskId: string;
  parsed: ParsedPredecessor[];
  /** 全量 WBS → taskId 映射（来自 schedule） */
  wbsToId: Map<string, string>;
  /** 摘要任务 ID 集合（来自 schedule.isSummary） */
  summaryIds: Set<string>;
  /** 项目当前全部依赖 */
  existingDependencies: Dependency[];
  /** 新依赖 ID 生成器 */
  newId(): string;
}

export function applyPredecessors(params: ApplyPredecessorsParams): DependencyValidationResult {
  const { taskId, parsed, wbsToId, summaryIds, existingDependencies, newId } = params;

  const mapped: Dependency[] = [];
  for (const item of parsed) {
    const predecessorId = wbsToId.get(item.wbs);
    if (predecessorId === undefined) {
      // D-83 教学式提示：指明「输入 WBS 编号语法」与「改用下拉勾选」两条出路
      return {
        ok: false,
        error: `未找到编号 ${item.wbs}——请输入 WBS 编号（如 1FS+0；多个用英文分号分隔）；或改用下拉勾选`,
      };
    }
    if (predecessorId === taskId) {
      return { ok: false, error: '依赖不能指向自己' };
    }
    if (summaryIds.has(predecessorId)) {
      return { ok: false, error: '摘要任务不能设置依赖' };
    }
    mapped.push({
      id: newId(),
      predecessorId,
      successorId: taskId,
      type: item.type,
      lag: item.lag,
    });
  }

  // 其余任务的前置关系不变；本任务的前置依赖整体替换
  const others = existingDependencies.filter((dep) => dep.successorId !== taskId);
  const merged = [...others, ...mapped];

  const pairSeen = new Set<string>();
  for (const dep of merged) {
    const key = `${dep.predecessorId}->${dep.successorId}`;
    if (pairSeen.has(key)) {
      return { ok: false, error: '已存在依赖，请编辑原依赖' };
    }
    pairSeen.add(key);
  }

  const cycle = findDependencyCycle(merged);
  if (cycle) {
    return { ok: false, error: `不能形成环：${cycle.join(' → ')}` };
  }
  return { ok: true, dependencies: merged };
}

export interface NewDependencyCandidate {
  predecessorId: string;
  successorId: string;
}

/**
 * 单条新增依赖合法性（主文档 13.8 D-07/D-08 + 环）：
 * 自依赖 / 摘要端点 / 重复依赖 / 成环。合法返回 null，非法返回原因。
 * 供任务详情抽屉与甘特图拖拽建依赖共用。
 */
export function validateNewDependency(
  existing: Dependency[],
  candidate: NewDependencyCandidate,
  summaryIds: Set<string>,
): string | null {
  if (candidate.predecessorId === candidate.successorId) {
    return '依赖不能指向自己';
  }
  if (summaryIds.has(candidate.predecessorId) || summaryIds.has(candidate.successorId)) {
    return '摘要任务不能设置依赖';
  }
  const duplicated = existing.some(
    (dep) =>
      dep.predecessorId === candidate.predecessorId && dep.successorId === candidate.successorId,
  );
  if (duplicated) {
    return '已存在依赖，请编辑原依赖';
  }
  const cycle = findDependencyCycle([
    ...existing,
    { id: '__candidate__', ...candidate, type: 'FS', lag: 0 },
  ]);
  if (cycle) {
    return `不能形成环：${cycle.join(' → ')}`;
  }
  return null;
}

/**
 * 结构变更预检（D-85 缺口修复）：在 resultingTasks 下哪些任务会成为摘要任务
 * （有子任务）且仍是依赖端点。这类结构变更会把合法依赖变成 core 拒绝的
 * SUMMARY_DEPENDENCY，必须在写入前整批拒绝。
 * 返回违规的摘要任务（去重，按 tasks 顺序）。
 */
export function summaryDependencyConflicts(tasks: Task[], dependencies: Dependency[]): Task[] {
  const summaryIds = new Set(
    tasks.filter((task) => task.parentId !== null).map((task) => task.parentId),
  );
  const offenders = new Set<string>();
  for (const dep of dependencies) {
    if (summaryIds.has(dep.predecessorId)) offenders.add(dep.predecessorId);
    if (summaryIds.has(dep.successorId)) offenders.add(dep.successorId);
  }
  return tasks.filter((task) => offenders.has(task.id));
}

/**
 * 全量依赖图合法性校验（D-85 导入门禁；与 core validateProject 同口径）：
 * 引用存在 / 自依赖 / 重复依赖 / 摘要端点 / 成环。
 * 合法返回 null，非法返回中文原因（带任务名或依赖序号，可直接展示）。
 * 供 .planmini.json 导入链路（parseProjectFile）使用，坏依赖在写入前整体拒绝。
 */
export function validateDependencyGraph(tasks: Task[], dependencies: Dependency[]): string | null {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const summaryIds = new Set(
    tasks.filter((task) => task.parentId !== null).map((task) => task.parentId),
  );
  const nameOf = (id: string): string => {
    const task = byId.get(id);
    return task ? `「${task.name}」` : '未知任务';
  };
  const seenPairs = new Set<string>();
  for (let index = 0; index < dependencies.length; index++) {
    const dep = dependencies[index]!;
    const label = `第 ${index + 1} 条依赖`;
    if (dep.predecessorId === dep.successorId) {
      return `${label}：任务${nameOf(dep.predecessorId)}的依赖指向自己`;
    }
    if (!byId.has(dep.predecessorId) || !byId.has(dep.successorId)) {
      return `${label}引用了不存在的任务`;
    }
    const pairKey = `${dep.predecessorId}->${dep.successorId}`;
    if (seenPairs.has(pairKey)) {
      return `${label}：任务${nameOf(dep.predecessorId)}与${nameOf(dep.successorId)}之间存在重复依赖`;
    }
    seenPairs.add(pairKey);
    if (summaryIds.has(dep.predecessorId) || summaryIds.has(dep.successorId)) {
      const summaryId = summaryIds.has(dep.predecessorId) ? dep.predecessorId : dep.successorId;
      return `${label}：摘要任务不能设置依赖（任务${nameOf(summaryId)}）`;
    }
  }
  const cycle = findDependencyCycle(dependencies);
  if (cycle) {
    return `依赖形成环：${cycle.map(nameOf).join(' → ')}`;
  }
  return null;
}
