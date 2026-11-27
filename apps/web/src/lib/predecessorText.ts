/**
 * 前置任务列文本与领域依赖的互转（主文档 2.3.1）。
 * 文本语法：`1FS+0; 2SS+1`，即 WBS 编号 + 依赖类型 + 可选滞后（工作日）。
 */
import type { Dependency, DependencyType } from '@planmini/core';

/** 依赖类型显示顺序固定，解析大小写不敏感 */
export const DEPENDENCY_TYPES: DependencyType[] = ['FS', 'SS', 'FF', 'SF'];

/**
 * 把某任务的前置依赖格式化为文本：按依赖数组原顺序，`<wbs><type>+<lag>`。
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
    parts.push(`${wbs}${dep.type}+${dep.lag}`);
  }
  return parts.join('; ');
}
