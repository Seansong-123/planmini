/**
 * 前置任务列文本与领域依赖的互转与校验（主文档 2.3.1 / 2.3.3）。
 * 文本语法：`1FS+0; 2SS+1`，即 WBS 编号 + 依赖类型 + 可选滞后（工作日）。
 * 校验语义复用 core validateProject 口径：自依赖 / 摘要依赖 / 重复依赖 / 环。
 */
import type { Dependency, DependencyType } from '@planmini/core';

/** 依赖类型集合（解析大小写不敏感，输出统一大写） */
export const DEPENDENCY_TYPES: DependencyType[] = ['FS', 'SS', 'FF', 'SF'];

export interface ParsedPredecessor {
  wbs: string;
  type: DependencyType;
  lag: number;
}

const TOKEN_PATTERN = /^(\d+(?:\.\d+)*)(FS|SS|FF|SF)(?:([+-])(\d+))?$/;

/**
 * 把前置任务文本解析为条目列表；语法非法返回 null（空文本 → 空数组）。
 * D-83 容错：中文输入法高频产生的全角「；＋－」归一化为半角；
 * token 内部空白（如 `1FS + 0`）忽略——依赖语义无歧义时不再拒绝。
 */
export function parsePredecessorText(text: string): ParsedPredecessor[] | null {
  const trimmed = text.replace(/；/g, ';').replace(/＋/g, '+').replace(/－/g, '-').trim();
  if (trimmed === '') return [];
  const parts = trimmed.split(';');
  const result: ParsedPredecessor[] = [];
  for (const part of parts) {
    const token = part.replace(/\s+/g, '').toUpperCase();
    if (token === '') return null; // 空段（如 "1FS; ; 2SS"）视为语法错误
    const match = TOKEN_PATTERN.exec(token);
    if (!match || match[1] === undefined || match[2] === undefined) return null;
    const lag = match[4] !== undefined ? Number(match[4]) : 0;
    result.push({
      wbs: match[1],
      type: match[2] as DependencyType,
      lag: match[3] === '-' ? -lag : lag,
    });
  }
  return result;
}

/**
 * 把某任务的前置依赖格式化为文本：按依赖数组原顺序，`<wbs><type>+<lag>`；
 * 负滞后输出 `<wbs><type>-<lag天数>`（D-83 修复：原实现输出 `1SS+-1`，无法被解析回读）。
 */
export function formatPredecessorText(
  taskId: string,
  dependencies: Dependency[],
  wbsByTaskId: Map<string, string>,
): string {
  const parts: string[] = [];
  for (const dep of dependencies) {
    if (dep.successorId !== taskId) continue;
    const wbs = wbsByTaskId.get(dep.predecessorId);
    if (wbs === undefined) continue;
    parts.push(dep.lag < 0 ? `${wbs}${dep.type}${dep.lag}` : `${wbs}${dep.type}+${dep.lag}`);
  }
  return parts.join('; ');
}

/** 已选依赖条目序列化为文本（D-83 面板确认）；负滞后不带「+」（可回读） */
export function serializeSelectedItems(
  items: Array<{ wbs: string; type: DependencyType; lag: number }>,
): string {
  return items
    .map((item) =>
      item.lag < 0 ? `${item.wbs}${item.type}${item.lag}` : `${item.wbs}${item.type}+${item.lag}`,
    )
    .join('; ');
}

/**
 * 有向图环检测：dep.predecessorId → dep.successorId 边。
 * 返回构成环的任务 ID 路径（首尾相同）；无环返回 null。
 */
export function findDependencyCycle(deps: Dependency[]): string[] | null {
  const edges = new Map<string, string[]>();
  for (const dep of deps) {
    const list = edges.get(dep.predecessorId);
    if (list) list.push(dep.successorId);
    else edges.set(dep.predecessorId, [dep.successorId]);
  }
  const state = new Map<string, 1 | 2>();
  const path: string[] = [];
  const visit = (id: string): string[] | null => {
    const mark = state.get(id);
    if (mark === 2) return null;
    if (mark === 1) {
      const start = path.indexOf(id);
      return path.slice(start === -1 ? 0 : start);
    }
    state.set(id, 1);
    path.push(id);
    for (const next of edges.get(id) ?? []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    path.pop();
    state.set(id, 2);
    return null;
  };
  for (const dep of deps) {
    const cycle = visit(dep.predecessorId);
    if (cycle) return [...cycle, cycle[0] ?? ''];
  }
  return null;
}
