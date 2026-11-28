/**
 * 依赖写入统一校验入口单测（D-85）。
 * validateDependencyGraph：导入门禁全量语义（引用/自依赖/重复/摘要端点/环）；
 * summaryDependencyConflicts：结构变更前把「将带依赖成为摘要」的任务找出来；
 * validateNewDependency：A→B→A 成环拒绝（回归钉住，抽屉/甘特拖拽共用）。
 */
import { describe, expect, it } from 'vitest';
import type { Dependency, Task } from '@planmini/core';
import {
  summaryDependencyConflicts,
  validateDependencyGraph,
  validateNewDependency,
} from './dependencyOps';

function makeTask(id: string, name = id, parentId: string | null = null): Task {
  return {
    id,
    parentId,
    order: 0,
    name,
    type: 'task',
    duration: 1,
    constraint: { type: 'ASAP' },
    progress: 0,
    owner: '',
    notes: '',
  };
}

function dep(
  predecessorId: string,
  successorId: string,
  id = `${predecessorId}_${successorId}`,
): Dependency {
  return { id, predecessorId, successorId, type: 'FS', lag: 0 };
}

describe('validateDependencyGraph（D-85 导入门禁）', () => {
  const tasks = [
    makeTask('s', '阶段'),
    makeTask('a', '任务A', 's'),
    makeTask('b', '任务B', 's'),
    makeTask('c', '任务C'),
  ];

  it('合法依赖图返回 null', () => {
    expect(validateDependencyGraph(tasks, [dep('a', 'b'), dep('b', 'c')])).toBeNull();
  });

  it('成环 A→B→A 拒绝并给出任务名环链', () => {
    const error = validateDependencyGraph(tasks, [dep('a', 'b'), dep('b', 'a')]);
    expect(error).not.toBeNull();
    expect(error).toContain('依赖形成环');
    expect(error).toContain('任务A');
    expect(error).toContain('任务B');
  });

  it('摘要端点依赖拒绝（父任务 s 有子任务）', () => {
    const error = validateDependencyGraph(tasks, [dep('c', 's')]);
    expect(error).toContain('摘要任务不能设置依赖');
    expect(error).toContain('阶段');
  });

  it('自依赖拒绝', () => {
    const error = validateDependencyGraph(tasks, [dep('a', 'a')]);
    expect(error).toContain('指向自己');
  });

  it('重复依赖拒绝', () => {
    const error = validateDependencyGraph(tasks, [dep('a', 'b'), dep('a', 'b')]);
    expect(error).toContain('重复依赖');
  });

  it('引用缺失拒绝', () => {
    const error = validateDependencyGraph(tasks, [dep('a', 'ghost')]);
    expect(error).toContain('引用了不存在的任务');
  });
});

describe('summaryDependencyConflicts（D-85 结构变更守卫）', () => {
  it('有子任务且是依赖端点的任务被找出', () => {
    const tasks = [
      makeTask('p', '父'),
      makeTask('c', '子', 'p'),
      makeTask('x', '甲'),
      makeTask('y', '乙'),
    ];
    const deps = [dep('x', 'p'), dep('y', 'x')];
    const conflicts = summaryDependencyConflicts(tasks, deps);
    expect(conflicts.map((task) => task.id)).toEqual(['p']);
  });

  it('摘要无依赖时无冲突', () => {
    const tasks = [makeTask('p', '父'), makeTask('c', '子', 'p'), makeTask('x', '甲')];
    expect(summaryDependencyConflicts(tasks, [dep('x', 'c')])).toEqual([]);
  });
});

describe('validateNewDependency（抽屉与甘特拖拽共用）', () => {
  it('A→B→A 成环拒绝，返回原因不写入', () => {
    const existing = [dep('a', 'b')];
    const reason = validateNewDependency(
      existing,
      { predecessorId: 'b', successorId: 'a' },
      new Set(),
    );
    expect(reason).not.toBeNull();
    expect(reason).toContain('不能形成环');
  });
});
