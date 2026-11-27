import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ImportResult } from './importReport';
import { buildProjectFromImport } from './importReport';
import { parseMppXml } from './mppXml';

const FIXTURE_XML = readFileSync(join(__dirname, '../fixtures/sample-project.xml'), 'utf-8');

describe('buildProjectFromImport（样例 fixture 装配）', () => {
  const parsed = parseMppXml(FIXTURE_XML);
  const built = buildProjectFromImport(parsed, {
    calendar: {
      workdays: parsed.calendar?.workdays ?? [1, 2, 3, 4, 5],
      holidays: parsed.calendar?.holidays ?? [],
      hoursPerDay: 8,
    },
  });

  it('生成 10 任务 / 5 依赖 / 1 里程碑的项目，ID 全部重新分配', () => {
    expect(built.ok).toBe(true);
    expect(built.project.tasks).toHaveLength(10);
    expect(built.project.dependencies).toHaveLength(5);
    expect(built.project.tasks.filter((t) => t.type === 'milestone')).toHaveLength(1);
    expect(built.project.name).toBe('样例 XML 项目（导入）');
    for (const task of built.project.tasks) {
      expect(task.id).not.toBe('');
      expect(task.id).toHaveLength(10);
    }
  });

  it('CPM 重算日期与 MS Project 原始日期一致（差异 ≤ 1 个工作日）', () => {
    expect(built.schedule?.ok).toBe(true);
    expect(built.dateDiffs).toEqual([]);
    const byName = new Map(built.project.tasks.map((task) => [task.name, task]));
    expect(byName.get('需求分析')).toMatchObject({ duration: 3 });
    expect(byName.get('文档归档')).toMatchObject({});
    // 关键日期抽查（与 fixture 中 MS Project 日期一致）
    const scheduled = built.schedule?.tasks ?? [];
    const scheduledByName = new Map(scheduled.map((task) => [task.name, task]));
    expect(scheduledByName.get('需求分析')?.start).toBe('2026-01-05');
    expect(scheduledByName.get('需求分析')?.finish).toBe('2026-01-07');
    expect(scheduledByName.get('方案设计')?.start).toBe('2026-01-09');
    expect(scheduledByName.get('需求冻结（里程碑）')?.start).toBe('2026-01-13');
    expect(scheduledByName.get('集成测试')?.finish).toBe('2026-01-07');
    expect(scheduledByName.get('文档归档')?.start).toBe('2026-01-26');
  });

  it('依赖引用重建正确（FS/SS/FF/SF 保持）', () => {
    const idByName = new Map(built.project.tasks.map((task) => [task.name, task.id]));
    const bySuccessor = new Map(
      built.project.dependencies.map((dep) => [dep.successorId, dep]),
    );
    expect(bySuccessor.get(idByName.get('方案设计') ?? '')?.type).toBe('FS');
    expect(bySuccessor.get(idByName.get('方案设计') ?? '')?.lag).toBe(1);
    expect(bySuccessor.get(idByName.get('后端开发') ?? '')?.type).toBe('SS');
    expect(bySuccessor.get(idByName.get('集成测试') ?? '')?.type).toBe('FF');
    expect(bySuccessor.get(idByName.get('文档归档') ?? '')?.type).toBe('SF');
  });

  it('保留导入日期模式：重算早于导入的任务写入 SNET，最终日期与导入一致', () => {
    // B 的导入开始日期（01-12）晚于依赖重算结果（01-06）→ 写 SNET 后排到 01-12
    const shifted: ImportResult = {
      ok: true,
      errors: [],
      projectName: 'SNET',
      tasks: [
        { ...makeTask('A'), importedStart: '2026-01-05', importedFinish: '2026-01-05' },
        { ...makeTask('B'), importedStart: '2026-01-12', importedFinish: '2026-01-12' },
      ],
      dependencies: [{ predecessorKey: 'A', successorKey: 'B', type: 'FS', lag: 0 }],
      warnings: [],
      ignored: [],
    };
    const built2 = buildProjectFromImport(shifted, {
      calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 },
      keepImportedDates: true,
    });
    expect(built2.ok).toBe(true);
    const snetTasks = built2.project.tasks.filter((t) => t.constraint.type === 'SNET');
    expect(snetTasks).toHaveLength(1);
    expect(snetTasks[0]?.name).toBe('B');
    expect(snetTasks[0]?.constraint).toEqual({ type: 'SNET', date: '2026-01-12' });
    const scheduledByName = new Map(built2.schedule?.tasks.map((task) => [task.name, task]));
    expect(scheduledByName.get('B')?.start).toBe('2026-01-12');
    expect(built2.dateDiffs).toEqual([]);
  });

  it('循环依赖：ok=false 且错误码 CYCLE', () => {
    const cyclic: ImportResult = {
      ok: true,
      errors: [],
      projectName: '环',
      tasks: [
        makeTask('A'),
        makeTask('B'),
      ],
      dependencies: [
        { predecessorKey: 'A', successorKey: 'B', type: 'FS', lag: 0 },
        { predecessorKey: 'B', successorKey: 'A', type: 'FS', lag: 0 },
      ],
      warnings: [],
      ignored: [],
    };
    const result = buildProjectFromImport(cyclic);
    expect(result.ok).toBe(false);
    expect(result.schedule).toBeNull();
    expect(result.errors[0]?.code).toBe('CYCLE');
  });

  it('依赖引用不存在的任务：跳过并写入报告', () => {
    const broken: ImportResult = {
      ok: true,
      errors: [],
      projectName: '断链',
      tasks: [makeTask('A'), makeTask('B')],
      dependencies: [{ predecessorKey: 'ghost', successorKey: 'B', type: 'FS', lag: 0 }],
      warnings: [],
      ignored: [],
    };
    const result = buildProjectFromImport(broken);
    expect(result.ok).toBe(true);
    expect(result.project.dependencies).toHaveLength(0);
    expect(result.errors.some((e) => e.code === 'DEPENDENCY_SKIPPED')).toBe(true);
  });

  it('导入日期与重算差异逐条列出（开始日期推迟场景）', () => {
    // 手工构造：导入日期比重算晚 2 个工作日的任务
    const shifted: ImportResult = {
      ok: true,
      errors: [],
      projectName: '差异',
      tasks: [
        { ...makeTask('A'), importedStart: '2026-01-05', importedFinish: '2026-01-05' },
        { ...makeTask('B'), importedStart: '2026-01-12', importedFinish: '2026-01-12' },
      ],
      dependencies: [{ predecessorKey: 'A', successorKey: 'B', type: 'FS', lag: 0 }],
      warnings: [],
      ignored: [],
    };
    const result = buildProjectFromImport(shifted, { calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 } });
    // B 重算开始为 01-06（A FS+0），导入日期 01-12 → 差异 -4（负数 = 重算比导入更早）
    expect(result.dateDiffs).toHaveLength(1);
    expect(result.dateDiffs[0]?.taskName).toBe('B');
    expect(result.dateDiffs[0]?.recalculatedStart).toBe('2026-01-06');
    expect(result.dateDiffs[0]?.startDelta).toBe(-4);
  });
});

function makeTask(name: string): ImportResult['tasks'][number] {
  return {
    sourceKey: name,
    id: 'src_' + name,
    parentId: null,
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
