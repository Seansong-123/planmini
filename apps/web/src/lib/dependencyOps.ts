/**
 * 前置依赖写入校验（主文档 2.3.3）。
 * 依赖不能指向自己 / 摘要任务；同一对任务只允许一条依赖；不能形成环。
 * 解析结果映射为新的依赖集合（替换该任务全部前置依赖）。
 */
import type { Dependency } from '@planmini/core';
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
