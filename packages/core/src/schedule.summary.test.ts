/**
 * 摘要任务汇总测试（主文档 4.6、4.9 SUM-01~03）。
 */
import { describe, expect, it } from 'vitest';
import { schedule } from './schedule';
import { makeDep, makeProject, makeTask } from './testing';

function idOf(result: ReturnType<typeof schedule>, id: string) {
  return result.byId[id];
}

describe('SUM-01：摘要日期 = 子任务跨度', () => {
  it('单层摘要：start=min、finish=max、duration=闭区间工作日', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'a', parentId: 's1', order: 0, duration: 3 }),
      makeTask({ id: 'b', parentId: 's1', order: 1, duration: 5 }),
    ];
    const result = schedule(makeProject(tasks));
    expect(idOf(result, 's1')?.start).toBe('2026-01-05');
    expect(idOf(result, 's1')?.finish).toBe('2026-01-09');
    expect(idOf(result, 's1')?.duration).toBe(5);
    expect(idOf(result, 's1')?.earlyStart).toBe('2026-01-05');
    expect(idOf(result, 's1')?.earlyFinish).toBe('2026-01-09');
  });

  it('嵌套摘要自底向上汇总', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({ id: 's2', parentId: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'a', parentId: 's2', order: 0, duration: 2 }),
      makeTask({ id: 'c', parentId: 's1', order: 1, duration: 4 }),
    ];
    const result = schedule(makeProject(tasks));
    expect(idOf(result, 's2')?.start).toBe('2026-01-05');
    expect(idOf(result, 's2')?.finish).toBe('2026-01-06');
    expect(idOf(result, 's2')?.duration).toBe(2);
    expect(idOf(result, 's1')?.start).toBe('2026-01-05');
    expect(idOf(result, 's1')?.finish).toBe('2026-01-08');
    expect(idOf(result, 's1')?.duration).toBe(4);
    expect(result.projectFinish).toBe('2026-01-08');
  });

  it('摘要跨度跨周末：duration 只计工作日', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'a', parentId: 's1', order: 0, duration: 2 }),
      makeTask({
        id: 'b',
        parentId: 's1',
        order: 1,
        duration: 1,
        constraint: { type: 'SNET', date: '2026-01-12' },
      }),
    ];
    const result = schedule(makeProject(tasks));
    // a: 01-05..01-06；b: 01-12..01-12 → 摘要 01-05..01-12，工作日 6 天
    expect(idOf(result, 's1')?.start).toBe('2026-01-05');
    expect(idOf(result, 's1')?.finish).toBe('2026-01-12');
    expect(idOf(result, 's1')?.duration).toBe(6);
  });
});

describe('SUM-02：摘要进度按叶子工期加权', () => {
  it('加权平均并四舍五入（200/3 → 67）', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'a', parentId: 's1', order: 0, duration: 2, progress: 100 }),
      makeTask({ id: 'b', parentId: 's1', order: 1, duration: 1, progress: 0 }),
    ];
    const result = schedule(makeProject(tasks));
    expect(idOf(result, 's1')?.progress).toBe(67);
  });

  it('等权加权（40 与 80 → 60）', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'a', parentId: 's1', order: 0, duration: 5, progress: 40 }),
      makeTask({ id: 'b', parentId: 's1', order: 1, duration: 5, progress: 80 }),
    ];
    const result = schedule(makeProject(tasks));
    expect(idOf(result, 's1')?.progress).toBe(60);
  });

  it('里程碑权重为 0：普通任务决定加权结果', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'a', parentId: 's1', order: 0, duration: 4, progress: 50 }),
      makeTask({
        id: 'm',
        parentId: 's1',
        order: 1,
        type: 'milestone',
        duration: 0,
        progress: 100,
      }),
    ];
    const result = schedule(makeProject(tasks));
    expect(idOf(result, 's1')?.progress).toBe(50);
    expect(idOf(result, 's1')?.duration).toBe(4);
  });
});

describe('SUM-03：全里程碑摘要', () => {
  it('duration=0，进度取简单平均', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({
        id: 'm1',
        parentId: 's1',
        order: 0,
        type: 'milestone',
        duration: 0,
        progress: 100,
      }),
      makeTask({ id: 'm2', parentId: 's1', order: 1, type: 'milestone', duration: 0, progress: 0 }),
    ];
    const result = schedule(makeProject(tasks));
    expect(idOf(result, 's1')?.duration).toBe(0);
    expect(idOf(result, 's1')?.progress).toBe(50);
    expect(idOf(result, 's1')?.start).toBe('2026-01-05');
    expect(idOf(result, 's1')?.finish).toBe('2026-01-05');
  });

  it('全里程碑不同日期：duration 仍为 0', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'm1', parentId: 's1', order: 0, type: 'milestone', duration: 0 }),
      makeTask({
        id: 'm2',
        parentId: 's1',
        order: 1,
        type: 'milestone',
        duration: 0,
        constraint: { type: 'SNET', date: '2026-01-13' },
      }),
    ];
    const result = schedule(makeProject(tasks));
    expect(idOf(result, 'm2')?.start).toBe('2026-01-13');
    expect(idOf(result, 's1')?.finish).toBe('2026-01-13');
    expect(idOf(result, 's1')?.duration).toBe(0);
  });
});

describe('摘要关键路径传播', () => {
  it('任一后代叶子关键则摘要关键', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({ id: 's2', parentId: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'a', parentId: 's2', order: 0, duration: 2 }),
      makeTask({ id: 'b', parentId: 's2', order: 1, duration: 6 }),
      makeTask({ id: 'c', parentId: 's1', order: 1, duration: 1 }),
    ];
    const result = schedule(makeProject(tasks));
    // b（6 天）比 c 长 → s2 内 b 关键 → s2、s1 均关键；c 非关键
    expect(idOf(result, 'b')?.isCritical).toBe(true);
    expect(idOf(result, 'a')?.isCritical).toBe(false);
    expect(idOf(result, 'c')?.isCritical).toBe(false);
    expect(idOf(result, 's2')?.isCritical).toBe(true);
    expect(idOf(result, 's1')?.isCritical).toBe(true);
    expect(result.criticalPath).toEqual(['b']);
  });

  it('全非关键叶子时摘要不关键', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({
        id: 'a',
        parentId: 's1',
        order: 0,
        duration: 1,
        constraint: { type: 'SNET', date: '2026-01-05' },
      }),
      makeTask({
        id: 'b',
        parentId: 's1',
        order: 1,
        duration: 1,
        constraint: { type: 'SNET', date: '2026-01-12' },
      }),
      makeTask({ id: 'c', order: 1, duration: 20 }),
    ];
    const result = schedule(makeProject(tasks));
    // c 20 天是唯一关键链；s1 内 a/b 都有浮时
    expect(idOf(result, 'a')?.isCritical).toBe(false);
    expect(idOf(result, 'b')?.isCritical).toBe(false);
    expect(idOf(result, 's1')?.isCritical).toBe(false);
    expect(idOf(result, 'c')?.isCritical).toBe(true);
  });

  it('摘要任务的浮时字段为 0 且不进入 criticalPath', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'a', parentId: 's1', order: 0, duration: 2 }),
      makeTask({ id: 'b', order: 1, duration: 1 }),
    ];
    const result = schedule(makeProject(tasks));
    expect(idOf(result, 's1')?.totalFloat).toBe(0);
    expect(result.criticalPath).not.toContain('s1');
    expect(result.criticalPath).toEqual(['a']);
  });

  it('依赖可以跨越摘要层级作用于叶子', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'a', parentId: 's1', order: 0, duration: 2 }),
      makeTask({ id: 'b', parentId: 's1', order: 1, duration: 3 }),
      makeTask({ id: 't', order: 1, duration: 1 }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 'a', successorId: 't' })];
    const result = schedule(makeProject(tasks, deps));
    expect(idOf(result, 't')?.start).toBe('2026-01-07');
    expect(idOf(result, 't')?.isCritical).toBe(true);
    expect(idOf(result, 'a')?.isCritical).toBe(true);
  });
});
