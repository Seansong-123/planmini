/**
 * Task.flagged（手动标记重点关注，需求变更 2 / D-68）兼容性测试。
 * 红线：CPM 引擎（isCritical/totalFloat/关键路径）零改动——
 * flagged 只是需要透传到调度结果的可选持久化字段，不参与任何排期计算。
 */
import { describe, expect, it } from 'vitest';
import { schedule } from './schedule';
import { makeDep, makeProject, makeTask } from './testing';

describe('Task.flagged 字段兼容（D-68）', () => {
  it('旧数据无 flagged 字段：调度通过且结果不携带 flagged（视为 false）', () => {
    const project = makeProject([makeTask({ id: 'a', order: 0, duration: 2 })]);
    const result = schedule(project);
    expect(result.ok).toBe(true);
    expect(result.tasks[0]?.flagged).toBeUndefined();
  });

  it('flagged: true 透传到 ScheduledTask；显式 false 同样透传', () => {
    const project = makeProject([
      makeTask({ id: 'a', order: 0, duration: 2, flagged: true }),
      makeTask({ id: 'b', order: 1, duration: 2, flagged: false }),
    ]);
    const result = schedule(project);
    expect(result.ok).toBe(true);
    expect(result.tasks[0]?.flagged).toBe(true);
    expect(result.tasks[1]?.flagged).toBe(false);
    expect(result.byId['a']?.flagged).toBe(true);
  });

  it('flagged 不影响 CPM：flagged 非关键任务仍非关键，关键任务仍关键', () => {
    const tasks = [
      makeTask({ id: 'a', order: 0, duration: 5, flagged: true }),
      makeTask({ id: 'b', order: 1, duration: 1 }),
    ];
    const flagged = schedule(makeProject(tasks));
    expect(flagged.byId['a']?.isCritical).toBe(true);
    expect(flagged.byId['b']?.isCritical).toBe(false);
    expect(flagged.criticalPath).toContain('a');
    expect(flagged.criticalPath).not.toContain('b');
    expect(flagged.byId['b']?.totalFloat).toBe(4);
  });

  it('同一项目开/关 flagged：排期结果逐字段一致（引擎零改动回归）', () => {
    const tasks = [
      makeTask({ id: 'a', order: 0, duration: 3 }),
      makeTask({ id: 'b', order: 1, duration: 2 }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 'a', successorId: 'b' })];
    const off = schedule(makeProject(tasks, deps));
    const on = schedule(
      makeProject(
        tasks.map((t) => ({ ...t, flagged: true })),
        deps,
      ),
    );
    const pick = (r: typeof on) => ({
      ok: r.ok,
      projectFinish: r.projectFinish,
      criticalPath: r.criticalPath,
      dates: r.tasks.map((t) => [t.id, t.start, t.finish, t.totalFloat, t.isCritical]),
    });
    expect(pick(on)).toEqual(pick(off));
  });
});
