/**
 * 公共 API 冒烟：确认主文档 14.3 要求导出的四个入口均可从包根导入。
 */
import { describe, expect, it } from 'vitest';
import { buildTree, computeWbsCodes, schedule, validateProject } from './index';
import { makeDep, makeProject, makeTask } from './testing';

describe('公共 API 导出', () => {
  it('schedule / validateProject / buildTree / computeWbsCodes 均为函数', () => {
    expect(typeof schedule).toBe('function');
    expect(typeof validateProject).toBe('function');
    expect(typeof buildTree).toBe('function');
    expect(typeof computeWbsCodes).toBe('function');
  });

  it('端到端：构造 → 校验 → 排期 → WBS', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'child', parentId: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'a', order: 1, duration: 2 }),
      makeTask({ id: 'b', order: 2, duration: 0, type: 'milestone' }),
    ];
    const project = makeProject(tasks, [
      makeDep({ id: 'd1', predecessorId: 'a', successorId: 'b' }),
    ]);
    const validation = validateProject(project);
    expect(validation.ok).toBe(true);
    const result = schedule(project);
    expect(result.ok).toBe(true);
    expect(result.criticalPath).toEqual(['a', 'b']);
    const codes = computeWbsCodes(tasks);
    expect(codes.get('child')).toBe('1.1');
    expect(buildTree(tasks)).toHaveLength(3);
  });
});
