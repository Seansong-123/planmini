import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Project, WorkCalendar } from '@planmini/core';
import { PlanMiniDatabase } from './database';
import { createProjectRepository } from './projectRepository';

const CALENDAR: WorkCalendar = { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 };

function makeProject(name: string, tasks: Project['tasks'] = []): Project {
  return {
    schemaVersion: 1,
    id: 'src_' + name,
    name,
    startDate: '2026-01-05',
    calendar: CALENDAR,
    tasks,
    dependencies: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('ProjectRepository', () => {
  let repository: ReturnType<typeof createProjectRepository>;

  beforeEach(async () => {
    const database = new PlanMiniDatabase();
    await database.delete();
    repository = createProjectRepository(new PlanMiniDatabase());
  });

  it('create 生成新项目：schemaVersion=1、空任务、时间戳齐备', async () => {
    const created = await repository.create({
      name: '测试项目',
      startDate: '2026-01-05',
      calendar: CALENDAR,
    });
    expect(created.schemaVersion).toBe(1);
    expect(created.name).toBe('测试项目');
    expect(created.startDate).toBe('2026-01-05');
    expect(created.tasks).toEqual([]);
    expect(created.dependencies).toEqual([]);
    expect(created.id).not.toBe('');
    expect(created.createdAt).toBe(created.updatedAt);
  });

  it('get 返回已创建项目；不存在时返回 undefined', async () => {
    const created = await repository.create({
      name: '查询项目',
      startDate: '2026-01-05',
      calendar: CALENDAR,
    });
    const found = await repository.get(created.id);
    expect(found?.name).toBe('查询项目');
    expect(await repository.get('missing')).toBeUndefined();
  });

  it('update 更新内容并刷新 updatedAt', async () => {
    const created = await repository.create({
      name: '旧名',
      startDate: '2026-01-05',
      calendar: CALENDAR,
    });
    await sleep(5);
    await repository.update({ ...created, name: '新名' });
    const updated = await repository.get(created.id);
    expect(updated?.name).toBe('新名');
    expect(updated && updated.updatedAt > created.updatedAt).toBe(true);
  });

  it('list 按 updatedAt 倒序排列', async () => {
    const first = await repository.create({
      name: '最早',
      startDate: '2026-01-05',
      calendar: CALENDAR,
    });
    await sleep(5);
    await repository.create({ name: '中间', startDate: '2026-01-05', calendar: CALENDAR });
    await sleep(5);
    await repository.update({ ...first, name: '最早-已更新' });
    const list = await repository.list();
    expect(list.map((p) => p.name)).toEqual(['最早-已更新', '中间']);
  });

  it('delete 删除项目', async () => {
    const created = await repository.create({
      name: '待删除',
      startDate: '2026-01-05',
      calendar: CALENDAR,
    });
    await repository.delete(created.id);
    expect(await repository.get(created.id)).toBeUndefined();
  });

  it('importProject 重新分配项目 ID 并刷新时间戳、保留任务', async () => {
    const source = makeProject('导入项目', [
      {
        id: 't1',
        parentId: null,
        order: 0,
        name: '任务一',
        type: 'task',
        duration: 1,
        constraint: { type: 'ASAP' },
        progress: 0,
        owner: '',
        notes: '',
      },
    ]);
    const imported = await repository.importProject(source);
    expect(imported.id).not.toBe(source.id);
    expect(imported.id).not.toBe('');
    expect(imported.tasks).toHaveLength(1);
    expect(imported.tasks[0]?.id).toBe('t1');
    expect(imported.createdAt).not.toBe('2026-01-01T00:00:00.000Z');
    const found = await repository.get(imported.id);
    expect(found?.name).toBe('导入项目');
  });

  it('schema 迁移：版本 1 打开成功且包含 id 主键与 updatedAt 索引', async () => {
    const database = repository.database;
    expect(database.verno).toBe(1);
    const schema = database.projects.schema;
    expect(schema.primKey.name).toBe('id');
    expect(schema.indexes.map((idx) => idx.name)).toContain('updatedAt');
  });
});
