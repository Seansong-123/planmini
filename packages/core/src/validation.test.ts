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

describe('validateProject：自定义列（需求变更 17 / D-86）', () => {
  function column(id: string, label: string, type: 'text' | 'date' | 'number' = 'text') {
    return { id, label, type };
  }

  it('合法定义与合法值通过校验', () => {
    const tasks = [makeTask({ id: 't1' }), makeTask({ id: 't2', order: 1 })];
    tasks[0]!.customFields = { c1: '重点客户', c2: '2026-02-01', c3: '-1.5' };
    const project = makeProject(tasks);
    project.customColumns = [
      column('c1', '客户'),
      column('c2', '评审日期', 'date'),
      column('c3', '预算(万)', 'number'),
    ];
    const result = validateProject(project);
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
    // 未填值的任务（无 customFields）同样通过
    expect(tasks[1]!.customFields).toBeUndefined();
  });

  it('超过 20 列报 TOO_MANY_CUSTOM_COLUMNS', () => {
    const project = makeProject([makeTask({ id: 't1' })]);
    project.customColumns = Array.from({ length: 21 }, (_, i) => column(`c${i}`, `列${i}`));
    const result = validateProject(project);
    expect(result.ok).toBe(false);
    expect(errorCodes(result.errors)).toContain('TOO_MANY_CUSTOM_COLUMNS');
    expect(result.errors.some((e) => e.message.includes('20'))).toBe(true);
  });

  it('列名重复报 CUSTOM_COLUMN_DUPLICATE_LABEL，文案含列名', () => {
    const project = makeProject([makeTask({ id: 't1' })]);
    project.customColumns = [column('c1', '客户'), column('c2', '客户')];
    const result = validateProject(project);
    expect(errorCodes(result.errors)).toContain('CUSTOM_COLUMN_DUPLICATE_LABEL');
    expect(result.errors.some((e) => e.message.includes('「客户」'))).toBe(true);
  });

  it('列名为空（含纯空白）报 CUSTOM_COLUMN_EMPTY_LABEL', () => {
    const project = makeProject([makeTask({ id: 't1' })]);
    project.customColumns = [column('c1', '   ')];
    const result = validateProject(project);
    expect(errorCodes(result.errors)).toContain('CUSTOM_COLUMN_EMPTY_LABEL');
  });

  it('类型非法报 CUSTOM_COLUMN_INVALID_TYPE，文案含列名', () => {
    const project = makeProject([makeTask({ id: 't1' })]);
    project.customColumns = [{ id: 'c1', label: '风险', type: 'boolean' as unknown as 'text' }];
    const result = validateProject(project);
    expect(errorCodes(result.errors)).toContain('CUSTOM_COLUMN_INVALID_TYPE');
    expect(result.errors.some((e) => e.message.includes('「风险」'))).toBe(true);
  });

  it('id 重复或为空时报对应错误', () => {
    const project = makeProject([makeTask({ id: 't1' })]);
    project.customColumns = [column('c1', '客户'), column('c1', '备注'), column('', '空 id')];
    const result = validateProject(project);
    expect(errorCodes(result.errors)).toContain('DUPLICATE_CUSTOM_COLUMN_ID');
    expect(errorCodes(result.errors)).toContain('CUSTOM_COLUMN_EMPTY_ID');
  });

  it('任务使用未定义的自定义列键报 UNDEFINED_CUSTOM_FIELD', () => {
    const tasks = [makeTask({ id: 't1' })];
    tasks[0]!.customFields = { ghost: '值' };
    const project = makeProject(tasks);
    project.customColumns = [column('c1', '客户')];
    const result = validateProject(project);
    expect(result.ok).toBe(false);
    expect(errorCodes(result.errors)).toContain('UNDEFINED_CUSTOM_FIELD');
    expect(result.errors[0]?.taskIds).toEqual(['t1']);
  });

  it('删列后遗留的 customFields 键即使无任何列定义也报错（脏数据不静默通过）', () => {
    const tasks = [makeTask({ id: 't1' })];
    tasks[0]!.customFields = { c1: '值' };
    const result = validateProject(makeProject(tasks));
    expect(errorCodes(result.errors)).toContain('UNDEFINED_CUSTOM_FIELD');
  });
});
