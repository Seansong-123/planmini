import { describe, expect, it } from 'vitest';
import type { Dependency, Project, Task } from '@planmini/core';
import {
  buildProjectFile,
  parseProjectFile,
  ProjectFileError,
  reassignProjectIds,
  serializeProjectFile,
} from './projectFile';

function makeTask(id: string, name: string, parentId: string | null = null): Task {
  return {
    id,
    parentId,
    order: 0,
    name,
    type: 'task',
    duration: 2,
    constraint: { type: 'ASAP' },
    progress: 0,
    owner: '张三',
    notes: '',
  };
}

function makeProject(): Project {
  const summary = makeTask('s1', '阶段一');
  const child = makeTask('c1', '需求分析', 's1');
  const leaf = makeTask('t1', '开发');
  const deps: Dependency[] = [
    { id: 'd1', predecessorId: 'c1', successorId: 't1', type: 'FS', lag: 1 },
  ];
  return {
    schemaVersion: 1,
    id: 'p_src',
    name: '样例项目',
    startDate: '2026-01-05',
    calendar: { workdays: [1, 2, 3, 4, 5], holidays: ['2026-01-01'], hoursPerDay: 8 },
    tasks: [summary, child, leaf],
    dependencies: deps,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  };
}

describe('projectFile', () => {
  it('buildProjectFile 产出 format/formatVersion/exportedAt/project 结构', () => {
    const file = buildProjectFile(makeProject());
    expect(file.format).toBe('planmini');
    expect(file.formatVersion).toBe(1);
    expect(new Date(file.exportedAt).getTime()).not.toBeNaN();
    expect(file.project.name).toBe('样例项目');
  });

  it('serialize → parse 往返保留内容并重分配全部 ID', () => {
    const text = serializeProjectFile(makeProject());
    const parsed = parseProjectFile(text);
    expect(parsed.name).toBe('样例项目');
    expect(parsed.id).not.toBe('p_src');
    expect(parsed.tasks.map((t) => t.name)).toEqual(['阶段一', '需求分析', '开发']);
    // 父子引用随 ID 重映射保持一致
    const parent = parsed.tasks[0];
    const child = parsed.tasks[1];
    expect(child?.parentId).toBe(parent?.id);
    expect(parent?.id).not.toBe('s1');
    // 依赖引用重建为新 ID
    const dep = parsed.dependencies[0];
    expect(dep?.predecessorId).toBe(child?.id);
    expect(dep?.successorId).toBe(parsed.tasks[2]?.id);
    expect(dep?.type).toBe('FS');
    expect(dep?.lag).toBe(1);
    expect(parsed.calendar.holidays).toEqual(['2026-01-01']);
  });

  it('flagged 字段往返保留；旧 JSON 无该字段时导入后视为 false（需求变更 2 / D-68）', () => {
    const project = makeProject();
    project.tasks[0]!.flagged = true;
    const parsed = parseProjectFile(serializeProjectFile(project));
    expect(parsed.tasks[0]?.flagged).toBe(true);
    expect(parsed.tasks[1]?.flagged).toBeUndefined();
    // 直接构造旧格式 JSON（无 flagged 字段）→ 导入成功不报错
    const legacy = JSON.parse(serializeProjectFile(makeProject())) as {
      project: { tasks: Record<string, unknown>[] };
    };
    for (const task of legacy.project.tasks) delete task['flagged'];
    const reparsed = parseProjectFile(JSON.stringify(legacy));
    expect(reparsed.tasks.every((t) => t.flagged === undefined)).toBe(true);
  });

  it('parse 拒绝非 JSON 文件', () => {
    expect(() => parseProjectFile('not json{')).toThrowError(ProjectFileError);
    try {
      parseProjectFile('not json{');
    } catch (error) {
      expect((error as ProjectFileError).code).toBe('BAD_JSON');
    }
  });

  it('parse 拒绝 format 不是 planmini 的文件', () => {
    const bad = JSON.stringify({ format: 'other', formatVersion: 1, project: {} });
    expect(() => parseProjectFile(bad)).toThrowError(ProjectFileError);
  });

  it('parse 拒绝 formatVersion > 1 的文件', () => {
    const file = { ...buildProjectFile(makeProject()), formatVersion: 2 };
    expect(() => parseProjectFile(JSON.stringify(file))).toThrowError(ProjectFileError);
  });

  it('parse 拒绝 schemaVersion ≠ 1 的项目', () => {
    const file = buildProjectFile({ ...makeProject(), schemaVersion: 2 as unknown as 1 });
    expect(() => parseProjectFile(JSON.stringify(file))).toThrowError(ProjectFileError);
  });

  it('parse 拒绝缺少 tasks 的项目并给出原因', () => {
    const file = buildProjectFile(makeProject());
    const broken = { ...file, project: { ...file.project, tasks: undefined } };
    try {
      parseProjectFile(JSON.stringify(broken));
      expect.unreachable('应当抛出错误');
    } catch (error) {
      expect(error).toBeInstanceOf(ProjectFileError);
      expect((error as ProjectFileError).code).toBe('BAD_STRUCTURE');
      expect((error as ProjectFileError).message).toContain('tasks');
    }
  });

  it('parse 丢弃引用缺失任务的依赖', () => {
    const project = makeProject();
    project.dependencies.push({
      id: 'd2',
      predecessorId: 'ghost',
      successorId: 't1',
      type: 'SS',
      lag: 0,
    });
    const text = serializeProjectFile(project);
    const parsed = parseProjectFile(text);
    expect(parsed.dependencies).toHaveLength(1);
  });

  it('reassignProjectIds 对三层父子链重映射', () => {
    const project = makeProject();
    project.tasks.push(makeTask('g1', '孙任务', 'c1'));
    const result = reassignProjectIds(project);
    const byOldName = new Map(result.tasks.map((task) => [task.name, task]));
    const grandchild = byOldName.get('孙任务');
    const child = byOldName.get('需求分析');
    expect(grandchild?.parentId).toBe(child?.id);
    expect(grandchild?.id).not.toBe('g1');
  });
  // ---- D-85：依赖图语义校验（写入前整体拒绝坏依赖） ----

  function expectRejected(text: string, messagePart: string): void {
    try {
      parseProjectFile(text);
      expect.unreachable('应当抛出错误');
    } catch (error) {
      expect(error).toBeInstanceOf(ProjectFileError);
      expect((error as ProjectFileError).code).toBe('BAD_STRUCTURE');
      expect((error as ProjectFileError).message).toContain(messagePart);
    }
  }

  it('parse 拒绝成环依赖（A→B→A）并给出任务名', () => {
    const project = makeProject();
    // c1→t1 既有，补 t1→c1 成环
    project.dependencies.push({
      id: 'd_cycle',
      predecessorId: 't1',
      successorId: 'c1',
      type: 'FS',
      lag: 0,
    });
    expectRejected(serializeProjectFile(project), '依赖形成环');
  });

  it('parse 拒绝摘要任务端点依赖', () => {
    const project = makeProject();
    // s1 是摘要（有子任务 c1）
    project.dependencies.push({
      id: 'd_summary',
      predecessorId: 't1',
      successorId: 's1',
      type: 'FS',
      lag: 0,
    });
    expectRejected(serializeProjectFile(project), '摘要任务不能设置依赖');
  });

  it('parse 拒绝自依赖与重复依赖', () => {
    const project = makeProject();
    project.dependencies = [
      { id: 'd_self', predecessorId: 't1', successorId: 't1', type: 'FS', lag: 0 },
    ];
    expectRejected(serializeProjectFile(project), '指向自己');
    const dup = makeProject();
    dup.dependencies.push({
      id: 'd_dup',
      predecessorId: 'c1',
      successorId: 't1',
      type: 'FS',
      lag: 0,
    });
    expectRejected(serializeProjectFile(dup), '重复依赖');
  });
});
