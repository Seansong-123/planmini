/**
 * 逆推、总浮时、关键路径与环检测测试（主文档 4.5、4.9 CP-01~02 / CON-04 / ERR-01）。
 */
import { describe, expect, it } from 'vitest';
import { schedule } from './schedule';
import { makeDep, makeProject, makeTask } from './testing';

function idOf(result: ReturnType<typeof schedule>, id: string) {
  return result.byId[id];
}

describe('关键路径', () => {
  it('CP-01：单链任务全部关键，criticalPath 按开始日期升序', () => {
    const tasks = [
      makeTask({ id: 'a', order: 0, duration: 5 }),
      makeTask({ id: 'b', order: 1, duration: 3 }),
      makeTask({ id: 'c', order: 2, duration: 2 }),
    ];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 'a', successorId: 'b' }),
      makeDep({ id: 'd2', predecessorId: 'b', successorId: 'c' }),
    ];
    const result = schedule(makeProject(tasks, deps));
    expect(result.ok).toBe(true);
    for (const id of ['a', 'b', 'c']) {
      expect(idOf(result, id)?.isCritical).toBe(true);
      expect(idOf(result, id)?.totalFloat).toBe(0);
    }
    expect(result.criticalPath).toEqual(['a', 'b', 'c']);
    // a: 01-05..01-09, b: 01-12..01-14, c: 01-15..01-16
    expect(result.projectFinish).toBe('2026-01-16');
  });

  it('逆推日期正确：前驱 LF/LS 与后继 LS 对齐', () => {
    const tasks = [
      makeTask({ id: 'a', order: 0, duration: 5 }),
      makeTask({ id: 'b', order: 1, duration: 3 }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 'a', successorId: 'b' })];
    const result = schedule(makeProject(tasks, deps));
    // b: 01-12..01-14；a: LF=shift(LS(b),-1)=01-09，LS=01-05
    expect(idOf(result, 'a')?.lateFinish).toBe('2026-01-09');
    expect(idOf(result, 'a')?.lateStart).toBe('2026-01-05');
    expect(idOf(result, 'b')?.lateStart).toBe('2026-01-12');
    expect(idOf(result, 'b')?.lateFinish).toBe('2026-01-14');
  });

  it('CP-02：并行分支仅最长分支关键，短分支有正浮时', () => {
    const tasks = [
      makeTask({ id: 'a', order: 0, duration: 5 }),
      makeTask({ id: 'b', order: 1, duration: 3 }),
      makeTask({ id: 'c', order: 2, duration: 1 }),
    ];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 'a', successorId: 'b' }),
      makeDep({ id: 'd2', predecessorId: 'a', successorId: 'c' }),
    ];
    const result = schedule(makeProject(tasks, deps));
    expect(idOf(result, 'a')?.isCritical).toBe(true);
    expect(idOf(result, 'b')?.isCritical).toBe(true);
    expect(idOf(result, 'c')?.isCritical).toBe(false);
    expect(idOf(result, 'c')?.totalFloat).toBe(2);
    expect(idOf(result, 'c')?.lateStart).toBe('2026-01-14');
    expect(result.criticalPath).toEqual(['a', 'b']);
  });

  it('多后继时前驱 LF 取最小值，保持 LS/LF 一致', () => {
    const tasks = [
      makeTask({ id: 'p', order: 0, duration: 5 }),
      makeTask({ id: 's1', order: 1, duration: 2 }),
      makeTask({ id: 's2', order: 2, duration: 10 }),
    ];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 'p', successorId: 's1' }),
      makeDep({ id: 'd2', predecessorId: 'p', successorId: 's2' }),
    ];
    const result = schedule(makeProject(tasks, deps));
    // projectFinish=01-23；s2 关键；p 的 LF 受 s2 约束（01-09），不受 s1（01-21）放宽影响
    expect(result.projectFinish).toBe('2026-01-23');
    expect(idOf(result, 's2')?.isCritical).toBe(true);
    expect(idOf(result, 's1')?.isCritical).toBe(false);
    expect(idOf(result, 's1')?.totalFloat).toBe(8);
    expect(idOf(result, 'p')?.isCritical).toBe(true);
    expect(idOf(result, 'p')?.totalFloat).toBe(0);
    expect(idOf(result, 'p')?.lateFinish).toBe('2026-01-09');
    // LS/LF 保持一致：LS(p) = startDateFromFinish(01-09, 5) = 01-05
    expect(idOf(result, 'p')?.lateStart).toBe('2026-01-05');
  });

  it('CON-04：MSO 硬约束任务浮时为 0 且被标记为关键', () => {
    const tasks = [
      makeTask({ id: 'a', order: 0, duration: 10 }),
      makeTask({ id: 'b', order: 1, duration: 3, constraint: { type: 'MSO', date: '2026-01-05' } }),
    ];
    const result = schedule(makeProject(tasks));
    // b 无依赖，MSO 01-05，ES=01-05；若按逆推 LF=projectFinish=01-16、LS=01-14、浮时 7
    // MSO 强制 LS=ES、LF=EF → 浮时 0、关键
    expect(idOf(result, 'b')?.totalFloat).toBe(0);
    expect(idOf(result, 'b')?.isCritical).toBe(true);
    expect(idOf(result, 'b')?.lateStart).toBe('2026-01-05');
    expect(idOf(result, 'b')?.lateFinish).toBe('2026-01-07');
    // a 不受影响，仍是关键
    expect(idOf(result, 'a')?.isCritical).toBe(true);
    expect(result.projectFinish).toBe('2026-01-16');
  });
});

describe('环检测', () => {
  it('ERR-01：A→B→A 环返回 ok=false、CYCLE 错误且路径含 A/B', () => {
    const tasks = [
      makeTask({ id: 'a', order: 0, duration: 1 }),
      makeTask({ id: 'b', order: 1, duration: 1 }),
    ];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 'a', successorId: 'b' }),
      makeDep({ id: 'd2', predecessorId: 'b', successorId: 'a' }),
    ];
    const result = schedule(makeProject(tasks, deps));
    expect(result.ok).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.code).toBe('CYCLE');
    expect(result.errors[0]?.taskIds.sort()).toEqual(['a', 'b']);
    expect(result.errors[0]?.message).toContain('a');
    expect(result.errors[0]?.message).toContain('b');
    expect(result.tasks).toHaveLength(0);
  });

  it('三节点环同样被检出', () => {
    const tasks = [
      makeTask({ id: 'a', order: 0 }),
      makeTask({ id: 'b', order: 1 }),
      makeTask({ id: 'c', order: 2 }),
    ];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 'a', successorId: 'b' }),
      makeDep({ id: 'd2', predecessorId: 'b', successorId: 'c' }),
      makeDep({ id: 'd3', predecessorId: 'c', successorId: 'a' }),
    ];
    const result = schedule(makeProject(tasks, deps));
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.taskIds.sort()).toEqual(['a', 'b', 'c']);
  });

  it('环下游任务也随环一起报告失败', () => {
    const tasks = [
      makeTask({ id: 'a', order: 0 }),
      makeTask({ id: 'b', order: 1 }),
      makeTask({ id: 'c', order: 2, duration: 2 }),
    ];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 'a', successorId: 'b' }),
      makeDep({ id: 'd2', predecessorId: 'b', successorId: 'a' }),
      makeDep({ id: 'd3', predecessorId: 'b', successorId: 'c' }),
    ];
    const result = schedule(makeProject(tasks, deps));
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.code).toBe('CYCLE');
    expect(result.errors[0]?.taskIds.sort()).toEqual(['a', 'b']);
  });
});

describe('校验错误映射（ERR-02~04 走 schedule 入口）', () => {
  it('ERR-02：自依赖报 INVALID_DEPENDENCY', () => {
    const tasks = [makeTask({ id: 't1' })];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't1' })];
    const result = schedule(makeProject(tasks, deps));
    expect(result.ok).toBe(false);
    expect(result.errors.map((e) => e.code)).toContain('INVALID_DEPENDENCY');
  });

  it('ERR-03：摘要任务作为依赖端点报 SUMMARY_DEPENDENCY', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0 }),
      makeTask({ id: 't1', parentId: 's1' }),
      makeTask({ id: 't2', order: 1 }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 's1', successorId: 't2' })];
    const result = schedule(makeProject(tasks, deps));
    expect(result.ok).toBe(false);
    expect(result.errors.map((e) => e.code)).toContain('SUMMARY_DEPENDENCY');
  });

  it('ERR-04：重复依赖报 INVALID_DEPENDENCY', () => {
    const tasks = [makeTask({ id: 't1' }), makeTask({ id: 't2', order: 1 })];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2' }),
      makeDep({ id: 'd2', predecessorId: 't1', successorId: 't2' }),
    ];
    const result = schedule(makeProject(tasks, deps));
    expect(result.ok).toBe(false);
    expect(result.errors.map((e) => e.code)).toContain('INVALID_DEPENDENCY');
  });
});
