/**
 * 标准算例测试（主文档 4.8，fixture 驱动）。
 * 每个日期必须与主文档表格逐项一致；覆盖摘要归组变体。
 */
import { describe, expect, it } from 'vitest';
import standardExampleJson from '../../../fixtures/standard-example.json';
import { schedule } from './schedule';
import { makeProject, makeTask } from './testing';
import { validateProject } from './validation';
import type { ISODate, Project, Task } from './types';

const standardExample = standardExampleJson as unknown as Project;

describe('标准算例（主文档 4.8）', () => {
  it('fixture 本身通过项目校验', () => {
    const result = validateProject(standardExample);
    expect(result.ok).toBe(true);
  });

  it('六个任务的开始/完成与主文档表格逐项一致', () => {
    const result = schedule(standardExample);
    expect(result.ok).toBe(true);
    const expected: Record<string, [ISODate, ISODate]> = {
      t1: ['2026-01-05', '2026-01-09'],
      t2: ['2026-01-12', '2026-01-14'],
      t3: ['2026-01-15', '2026-01-28'],
      t4: ['2026-02-02', '2026-02-06'],
      t5: ['2026-02-09', '2026-02-09'],
      t6: ['2026-01-22', '2026-01-27'],
    };
    for (const [id, [start, finish]] of Object.entries(expected)) {
      const task = result.byId[id];
      expect(task, `任务 ${id} 存在`).toBeDefined();
      expect(task?.start, `${id} 开始`).toBe(start);
      expect(task?.finish, `${id} 完成`).toBe(finish);
    }
  });

  it('项目完成 2026-02-09，关键路径 1→2→3→4→5', () => {
    const result = schedule(standardExample);
    expect(result.projectStart).toBe('2026-01-05');
    expect(result.projectFinish).toBe('2026-02-09');
    expect(result.criticalPath).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(result.byId['t5']?.isCritical).toBe(true);
  });

  it('任务 6（SS+5）浮时为 9，非关键', () => {
    const result = schedule(standardExample);
    const t6 = result.byId['t6'];
    expect(t6?.totalFloat).toBe(9);
    expect(t6?.isCritical).toBe(false);
  });

  it('里程碑 WBS 为 5 且工期 0', () => {
    const result = schedule(standardExample);
    expect(result.byId['t5']?.type).toBe('milestone');
    expect(result.byId['t5']?.duration).toBe(0);
    expect(result.byId['t5']?.wbs).toBe('5');
    expect(result.tasks.map((t) => t.wbs)).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  it('若 t1/t2 归入摘要：摘要 01-05..01-14、工期 8 个工作日、进度加权', () => {
    const tasks: Task[] = [
      makeTask({ id: 's1', order: 0, duration: 1, progress: 0 }),
      makeTask({
        ...structuredClone(standardExample.tasks[0]!),
        parentId: 's1',
        order: 0,
        progress: 100,
      }),
      makeTask({
        ...structuredClone(standardExample.tasks[1]!),
        parentId: 's1',
        order: 1,
        progress: 50,
      }),
      makeTask({ ...structuredClone(standardExample.tasks[2]!), order: 1 }),
      makeTask({ ...structuredClone(standardExample.tasks[3]!), order: 2 }),
      makeTask({ ...structuredClone(standardExample.tasks[4]!), order: 3 }),
      makeTask({ ...structuredClone(standardExample.tasks[5]!), order: 4 }),
    ];
    const project = makeProject(tasks, standardExample.dependencies, {
      startDate: standardExample.startDate,
      calendar: standardExample.calendar,
      id: standardExample.id,
      name: standardExample.name,
    });
    const result = schedule(project);
    expect(result.ok).toBe(true);
    const s1 = result.byId['s1'];
    expect(s1?.isSummary).toBe(true);
    expect(s1?.wbs).toBe('1');
    expect(s1?.start).toBe('2026-01-05');
    expect(s1?.finish).toBe('2026-01-14');
    expect(s1?.duration).toBe(8);
    expect(s1?.progress).toBe(81); // (5×100 + 3×50) / 8 = 81.25 → 81
    expect(s1?.isCritical).toBe(true);
  });
});
