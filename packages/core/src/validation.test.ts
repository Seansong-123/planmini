import { describe, expect, it } from 'vitest';
import { makeDep, makeProject, makeTask } from './testing';
import { validateProject } from './validation';

function errorCodes(errors: { code: string }[]): string[] {
  return errors.map((e) => e.code);
}

describe('validateProject：合法项目', () => {
  it('空项目（无任务）通过校验', () => {
    const result = validateProject(makeProject([]));
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('树形任务与依赖齐全的项目通过校验', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0 }),
      makeTask({ id: 't1', parentId: 's1', order: 0 }),
      makeTask({ id: 't2', parentId: 's1', order: 1, duration: 3 }),
      makeTask({ id: 'm1', order: 1, type: 'milestone', duration: 0 }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2' })];
    const result = validateProject(makeProject(tasks, deps));
    expect(result.ok).toBe(true);
  });
});

describe('validateProject：任务结构', () => {
  it('ID 重复报 DUPLICATE_ID', () => {
    const tasks = [makeTask({ id: 't1' }), makeTask({ id: 't1', name: '重名任务', order: 1 })];
    const result = validateProject(makeProject(tasks));
    expect(result.ok).toBe(false);
    expect(errorCodes(result.errors)).toContain('DUPLICATE_ID');
  });

  it('parentId 指向不存在的任务报 MISSING_PARENT', () => {
    const tasks = [makeTask({ id: 't1', parentId: 'ghost' })];
    const result = validateProject(makeProject(tasks));
    expect(result.ok).toBe(false);
    expect(errorCodes(result.errors)).toContain('MISSING_PARENT');
  });

  it('父子环（A 的父是 B、B 的父是 A）报 PARENT_CYCLE', () => {
    const tasks = [makeTask({ id: 'a', parentId: 'b' }), makeTask({ id: 'b', parentId: 'a' })];
    const result = validateProject(makeProject(tasks));
    expect(result.ok).toBe(false);
    const issue = result.errors.find((e) => e.code === 'PARENT_CYCLE');
    expect(issue).toBeDefined();
    expect(issue?.taskIds.sort()).toEqual(['a', 'b']);
  });

  it('自己作为自己的父任务报 PARENT_CYCLE', () => {
    const tasks = [makeTask({ id: 'a', parentId: 'a' })];
    const result = validateProject(makeProject(tasks));
    expect(errorCodes(result.errors)).toContain('PARENT_CYCLE');
  });

  it('深层父子环（孙指向祖父）报 PARENT_CYCLE', () => {
    const tasks = [
      makeTask({ id: 'a', parentId: 'b' }),
      makeTask({ id: 'b', parentId: 'c' }),
      makeTask({ id: 'c', parentId: 'a' }),
    ];
    const result = validateProject(makeProject(tasks));
    expect(errorCodes(result.errors)).toContain('PARENT_CYCLE');
  });
});

describe('validateProject：字段合法性', () => {
  it.each([
    [-1, '工期为负'],
    [1.5, '工期非整数'],
    [3651, '工期超过上限'],
  ])('duration=%i 报 INVALID_DURATION', (duration) => {
    const result = validateProject(makeProject([makeTask({ id: 't1', duration })]));
    expect(errorCodes(result.errors)).toContain('INVALID_DURATION');
  });

  it('里程碑工期不为 0 报 MILESTONE_DURATION', () => {
    const tasks = [makeTask({ id: 'm1', type: 'milestone', duration: 2 })];
    const result = validateProject(makeProject(tasks));
    expect(errorCodes(result.errors)).toContain('MILESTONE_DURATION');
  });

  it.each([[-1], [101], [33.3]])('progress=%s 越界或非整数报 INVALID_PROGRESS', (progress) => {
    const result = validateProject(makeProject([makeTask({ id: 't1', progress })]));
    expect(errorCodes(result.errors)).toContain('INVALID_PROGRESS');
  });
});

describe('validateProject：依赖合法性', () => {
  it('依赖引用不存在的任务报 DEPENDENCY_MISSING_TASK', () => {
    const tasks = [makeTask({ id: 't1' })];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 'ghost' })];
    const result = validateProject(makeProject(tasks, deps));
    expect(errorCodes(result.errors)).toContain('DEPENDENCY_MISSING_TASK');
  });

  it('自依赖报 SELF_DEPENDENCY', () => {
    const tasks = [makeTask({ id: 't1' })];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't1' })];
    const result = validateProject(makeProject(tasks, deps));
    expect(errorCodes(result.errors)).toContain('SELF_DEPENDENCY');
  });

  it('同对任务重复依赖报 DUPLICATE_DEPENDENCY', () => {
    const tasks = [makeTask({ id: 't1' }), makeTask({ id: 't2', order: 1 })];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2' }),
      makeDep({ id: 'd2', predecessorId: 't1', successorId: 't2', type: 'SS' }),
    ];
    const result = validateProject(makeProject(tasks, deps));
    expect(errorCodes(result.errors)).toContain('DUPLICATE_DEPENDENCY');
  });

  it('摘要任务作为前驱报 SUMMARY_DEPENDENCY', () => {
    const tasks = [
      makeTask({ id: 's1' }),
      makeTask({ id: 't1', parentId: 's1' }),
      makeTask({ id: 't2', order: 1 }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 's1', successorId: 't2' })];
    const result = validateProject(makeProject(tasks, deps));
    expect(errorCodes(result.errors)).toContain('SUMMARY_DEPENDENCY');
  });

  it('摘要任务作为后继报 SUMMARY_DEPENDENCY', () => {
    const tasks = [
      makeTask({ id: 's1' }),
      makeTask({ id: 't1', parentId: 's1' }),
      makeTask({ id: 't2', order: 1 }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 't2', successorId: 's1' })];
    const result = validateProject(makeProject(tasks, deps));
    expect(errorCodes(result.errors)).toContain('SUMMARY_DEPENDENCY');
  });
});
