/**
 * 正推调度测试：FS/SS/FF/SF 依赖、lag、SNET/MSO/FNET 约束（主文档 4.4、4.9 DEP-01~07 / CON-01~03）。
 */
import { describe, expect, it } from 'vitest';
import { schedule } from './schedule';
import { makeDep, makeProject, makeTask } from './testing';

function idOf(result: ReturnType<typeof schedule>, id: string) {
  return result.byId[id];
}

describe('正推：FS 依赖', () => {
  it('DEP-01：FS+0，后继在前驱完成后下一个工作日开始', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 5 }),
      makeTask({ id: 't2', order: 1, duration: 3 }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2' })];
    const result = schedule(makeProject(tasks, deps));
    expect(result.ok).toBe(true);
    expect(idOf(result, 't1')?.start).toBe('2026-01-05');
    expect(idOf(result, 't1')?.finish).toBe('2026-01-09');
    expect(idOf(result, 't2')?.start).toBe('2026-01-12');
    expect(idOf(result, 't2')?.finish).toBe('2026-01-14');
    expect(result.projectFinish).toBe('2026-01-14');
  });

  it('DEP-02：FS+2，中间空 2 个完整工作日', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 5 }),
      makeTask({ id: 't2', order: 1, duration: 3 }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2', lag: 2 })];
    const result = schedule(makeProject(tasks, deps));
    // EF(t1)=01-09(周五)，FS+2 → shift(EF,3)：01-12、01-13 空白，01-14 开始
    expect(idOf(result, 't2')?.start).toBe('2026-01-14');
    expect(idOf(result, 't2')?.finish).toBe('2026-01-16');
  });

  it('DEP-03：FS-1（提前），后继与前驱最后一天重叠', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 5 }),
      makeTask({ id: 't2', order: 1, duration: 3 }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2', lag: -1 })];
    const result = schedule(makeProject(tasks, deps));
    // EF(t1)=01-09，FS-1 → shift(EF,0)=01-09，与前驱最后一天重叠
    expect(idOf(result, 't2')?.start).toBe('2026-01-09');
    expect(idOf(result, 't2')?.finish).toBe('2026-01-13');
  });

  it('里程碑作为前驱：FS+0 后继在里程碑次日开始', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 3 }),
      makeTask({ id: 'm1', order: 1, type: 'milestone', duration: 0 }),
      makeTask({ id: 't2', order: 2, duration: 2 }),
    ];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 't1', successorId: 'm1' }),
      makeDep({ id: 'd2', predecessorId: 'm1', successorId: 't2' }),
    ];
    const result = schedule(makeProject(tasks, deps));
    expect(idOf(result, 'm1')?.start).toBe('2026-01-08');
    expect(idOf(result, 'm1')?.finish).toBe('2026-01-08');
    expect(idOf(result, 't2')?.start).toBe('2026-01-09');
    expect(result.projectFinish).toBe('2026-01-12');
  });
});

describe('正推：SS/FF/SF 依赖', () => {
  it('DEP-04：SS+2，后继开始 = 前驱开始 + 2 工作日', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 5 }),
      makeTask({ id: 't2', order: 1, duration: 3 }),
    ];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2', type: 'SS', lag: 2 }),
    ];
    const result = schedule(makeProject(tasks, deps));
    expect(idOf(result, 't2')?.start).toBe('2026-01-07');
    expect(idOf(result, 't2')?.finish).toBe('2026-01-09');
  });

  it('DEP-05：FF+1，后继完成 = 前驱完成 + 1 工作日', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 5 }),
      makeTask({ id: 't2', order: 1, duration: 2 }),
    ];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2', type: 'FF', lag: 1 }),
    ];
    const result = schedule(makeProject(tasks, deps));
    // EF(t1)=01-09 → EF(t2)=01-12 → ES(t2)=01-09
    expect(idOf(result, 't2')?.start).toBe('2026-01-09');
    expect(idOf(result, 't2')?.finish).toBe('2026-01-12');
  });

  it('DEP-06：SF+2，后继完成 = 前驱开始 + 2 工作日', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 5 }),
      makeTask({ id: 't2', order: 1, duration: 3 }),
    ];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2', type: 'SF', lag: 2 }),
    ];
    const result = schedule(makeProject(tasks, deps));
    // ES(t1)=01-05 → EF(t2)=01-07 → ES(t2)=01-05
    expect(idOf(result, 't2')?.start).toBe('2026-01-05');
    expect(idOf(result, 't2')?.finish).toBe('2026-01-07');
  });

  it('DEP-07：多条依赖取最晚（约束最紧的一条为准）', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 5 }),
      makeTask({ id: 't2', order: 1, duration: 10 }),
      makeTask({ id: 't3', order: 2, duration: 2 }),
    ];
    const deps = [
      makeDep({ id: 'd1', predecessorId: 't1', successorId: 't3', type: 'FS' }),
      makeDep({ id: 'd2', predecessorId: 't2', successorId: 't3', type: 'FS' }),
    ];
    const result = schedule(makeProject(tasks, deps));
    // t1 FS+0 → 01-12；t2 FS+0 → 01-19；取最晚 01-19
    expect(idOf(result, 't3')?.start).toBe('2026-01-19');
  });
});

describe('正推：约束', () => {
  it('CON-01：SNET 晚于自然开始，按 SNET 开始', () => {
    const tasks = [
      makeTask({
        id: 't1',
        order: 0,
        duration: 2,
        constraint: { type: 'SNET', date: '2026-01-08' },
      }),
    ];
    const result = schedule(makeProject(tasks));
    expect(idOf(result, 't1')?.start).toBe('2026-01-08');
    expect(idOf(result, 't1')?.finish).toBe('2026-01-09');
  });

  it('CON-02：MSO 晚于依赖推导，按 MSO 开始且产生 CONSTRAINT_CONFLICT 警告', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 5 }),
      makeTask({
        id: 't2',
        order: 1,
        duration: 2,
        constraint: { type: 'MSO', date: '2026-01-15' },
      }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2' })];
    const result = schedule(makeProject(tasks, deps));
    expect(idOf(result, 't2')?.start).toBe('2026-01-15');
    expect(result.warnings.map((w) => w.code)).toContain('CONSTRAINT_CONFLICT');
    expect(idOf(result, 't2')?.warnings.map((w) => w.code)).toContain('CONSTRAINT_CONFLICT');
  });

  it('CON-02b：MSO 早于依赖要求，取更晚并给出 CONSTRAINT_CONFLICT 警告', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 5 }),
      makeTask({
        id: 't2',
        order: 1,
        duration: 2,
        constraint: { type: 'MSO', date: '2026-01-05' },
      }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2' })];
    const result = schedule(makeProject(tasks, deps));
    // 依赖要求 01-12 > MSO 01-05 → 取 01-12
    expect(idOf(result, 't2')?.start).toBe('2026-01-12');
    expect(result.warnings.map((w) => w.code)).toContain('CONSTRAINT_CONFLICT');
  });

  it('MSO 与依赖一致时不产生警告', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 5 }),
      makeTask({
        id: 't2',
        order: 1,
        duration: 2,
        constraint: { type: 'MSO', date: '2026-01-12' },
      }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2' })];
    const result = schedule(makeProject(tasks, deps));
    expect(idOf(result, 't2')?.start).toBe('2026-01-12');
    expect(result.warnings.filter((w) => w.code === 'CONSTRAINT_CONFLICT')).toHaveLength(0);
  });

  it('SNET 日期落在周末时顺延到下一个工作日', () => {
    const tasks = [
      makeTask({
        id: 't1',
        order: 0,
        duration: 1,
        constraint: { type: 'SNET', date: '2026-01-10' },
      }),
    ];
    const result = schedule(makeProject(tasks));
    expect(idOf(result, 't1')?.start).toBe('2026-01-12');
  });

  it('SNET 晚于依赖推导（未被顶回）：无 CONSTRAINT_CONFLICT 警告', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 2 }),
      makeTask({
        id: 't2',
        order: 1,
        duration: 2,
        constraint: { type: 'SNET', date: '2026-01-20' },
      }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2' })];
    const result = schedule(makeProject(tasks, deps));
    expect(idOf(result, 't2')?.start).toBe('2026-01-20');
    expect(result.warnings.filter((w) => w.code === 'CONSTRAINT_CONFLICT')).toHaveLength(0);
  });

  it('SNET 被依赖顶回（需求变更 1 / D-67）：按依赖结果排期并产生 CONSTRAINT_CONFLICT 警告', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 10 }),
      makeTask({
        id: 't2',
        order: 1,
        duration: 2,
        constraint: { type: 'SNET', date: '2026-01-08' },
      }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2' })];
    const result = schedule(makeProject(tasks, deps));
    // t1（10 工作日）完成 01-16，FS → t2 依赖要求 01-19 > SNET 01-08：以依赖为准
    expect(idOf(result, 't2')?.start).toBe('2026-01-19');
    expect(result.warnings.map((w) => w.code)).toContain('CONSTRAINT_CONFLICT');
    expect(idOf(result, 't2')?.warnings.map((w) => w.code)).toContain('CONSTRAINT_CONFLICT');
    const warning = result.warnings.find((w) => w.code === 'CONSTRAINT_CONFLICT');
    expect(warning?.message).toContain('t2');
    expect(warning?.message).toContain('2026-01-19');
    expect(warning?.message).toContain('2026-01-08');
    expect(warning?.taskIds).toEqual(['t2']);
  });

  it('SNET 与依赖要求一致：不产生警告（恰好顶满不算被顶回）', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 5 }),
      makeTask({
        id: 't2',
        order: 1,
        duration: 2,
        constraint: { type: 'SNET', date: '2026-01-12' },
      }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2' })];
    const result = schedule(makeProject(tasks, deps));
    expect(idOf(result, 't2')?.start).toBe('2026-01-12');
    expect(result.warnings.filter((w) => w.code === 'CONSTRAINT_CONFLICT')).toHaveLength(0);
  });

  it('CON-03：FNET 晚于自然完成，完成日被推后并反推开始', () => {
    const tasks = [
      makeTask({ id: 't1', order: 0, duration: 1 }),
      makeTask({
        id: 't2',
        order: 1,
        duration: 3,
        constraint: { type: 'FNET', date: '2026-01-12' },
      }),
    ];
    const deps = [makeDep({ id: 'd1', predecessorId: 't1', successorId: 't2' })];
    const result = schedule(makeProject(tasks, deps));
    // 自然 01-06..01-08，FNET 01-12 → EF=01-12，ES=01-08
    expect(idOf(result, 't2')?.start).toBe('2026-01-08');
    expect(idOf(result, 't2')?.finish).toBe('2026-01-12');
  });
});

describe('正推：项目开始与边界', () => {
  it('项目开始日期是周六时顺延到周一并给出 PROJECT_START_ROLLED 警告', () => {
    const tasks = [makeTask({ id: 't1', order: 0, duration: 1 })];
    const result = schedule(makeProject(tasks, [], { startDate: '2026-01-03' }));
    expect(result.warnings.map((w) => w.code)).toContain('PROJECT_START_ROLLED');
    expect(result.projectStart).toBe('2026-01-05');
    expect(idOf(result, 't1')?.start).toBe('2026-01-05');
  });

  it('项目开始日期是节假日时同样顺延', () => {
    const tasks = [makeTask({ id: 't1', order: 0, duration: 1 })];
    const result = schedule(
      makeProject(tasks, [], {
        startDate: '2026-01-01',
        calendar: { workdays: [1, 2, 3, 4, 5], holidays: ['2026-01-01'], hoursPerDay: 8 },
      }),
    );
    expect(result.projectStart).toBe('2026-01-02');
    expect(idOf(result, 't1')?.start).toBe('2026-01-02');
  });

  it('空项目：ok=true，起止等于顺延后的开始日期', () => {
    const result = schedule(makeProject([]));
    expect(result.ok).toBe(true);
    expect(result.tasks).toHaveLength(0);
    expect(result.projectStart).toBe('2026-01-05');
    expect(result.projectFinish).toBe('2026-01-05');
    expect(result.criticalPath).toEqual([]);
  });

  it('校验失败的项目返回 ok=false 且 errors 非空', () => {
    const tasks = [makeTask({ id: 't1' }), makeTask({ id: 't1', order: 1 })];
    const result = schedule(makeProject(tasks));
    expect(result.ok).toBe(false);
    expect(result.errors.map((e) => e.code)).toContain('DUPLICATE_ID');
  });

  it('输出按先序排列并带 wbs / level / isSummary / childIds', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0 }),
      makeTask({ id: 't1', parentId: 's1', order: 0, duration: 2 }),
      makeTask({ id: 't2', parentId: 's1', order: 1, duration: 3 }),
    ];
    const result = schedule(makeProject(tasks));
    expect(result.tasks.map((t) => t.id)).toEqual(['s1', 't1', 't2']);
    expect(idOf(result, 's1')?.wbs).toBe('1');
    expect(idOf(result, 't1')?.wbs).toBe('1.1');
    expect(idOf(result, 's1')?.level).toBe(0);
    expect(idOf(result, 't1')?.level).toBe(1);
    expect(idOf(result, 's1')?.isSummary).toBe(true);
    expect(idOf(result, 't1')?.isSummary).toBe(false);
    expect(idOf(result, 's1')?.childIds).toEqual(['t1', 't2']);
    expect(idOf(result, 's1')?.start).toBe('2026-01-05');
    expect(idOf(result, 's1')?.finish).toBe('2026-01-07');
    expect(idOf(result, 's1')?.duration).toBe(3);
  });

  it('摘要任务 constraint 强制为 ASAP', () => {
    const tasks = [
      makeTask({ id: 's1', order: 0, constraint: { type: 'SNET', date: '2026-02-02' } }),
      makeTask({ id: 't1', parentId: 's1', order: 0, duration: 2 }),
    ];
    const result = schedule(makeProject(tasks));
    expect(idOf(result, 's1')?.constraint.type).toBe('ASAP');
    expect(idOf(result, 's1')?.start).toBe('2026-01-05');
  });
});
