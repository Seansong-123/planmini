import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '@planmini/core';
import { projectRepository } from '../db/projectRepository';
import { getProjectTemplate } from '../templates';
import { AUTOSAVE_DELAY_MS, resetProjectStoreForTests, useProjectStore } from './projectStore';

function makeTask(id: string, name: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    parentId: null,
    order: 0,
    name,
    type: 'task',
    duration: 1,
    constraint: { type: 'ASAP' },
    progress: 0,
    owner: '',
    notes: '',
    ...overrides,
  };
}

function flushIndexedDb(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

async function setupProject(): Promise<string> {
  return useProjectStore.getState().createProject({
    name: '测试项目',
    startDate: '2026-01-05',
    calendarTemplate: '5x8',
  });
}

beforeEach(async () => {
  await projectRepository.database.projects.clear();
  resetProjectStoreForTests();
});

afterEach(async () => {
  vi.useRealTimers();
  resetProjectStoreForTests();
  await projectRepository.database.projects.clear();
});

describe('projectStore', () => {
  it('createProject 创建项目、写入 IndexedDB、schedule 就绪', async () => {
    const id = await setupProject();
    const state = useProjectStore.getState();
    expect(state.loadStatus).toBe('ready');
    expect(state.saveStatus).toBe('saved');
    expect(state.project?.calendar).toEqual({
      workdays: [1, 2, 3, 4, 5],
      holidays: [],
      hoursPerDay: 8,
    });
    expect(state.schedule?.ok).toBe(true);
    expect(state.canUndo).toBe(false);
    const persisted = await projectRepository.get(id);
    expect(persisted?.name).toBe('测试项目');
  });

  it('loadProject 从 IndexedDB 恢复项目（刷新后数据仍在）', async () => {
    const id = await setupProject();
    useProjectStore.getState().updateProject((draft) => {
      draft.tasks.push(makeTask('t1', '需求分析'));
    }, '新增任务');
    await useProjectStore.getState().saveNow();
    resetProjectStoreForTests();
    expect(useProjectStore.getState().project).toBeNull();
    await useProjectStore.getState().loadProject(id);
    const state = useProjectStore.getState();
    expect(state.loadStatus).toBe('ready');
    expect(state.project?.tasks).toHaveLength(1);
    expect(state.schedule?.tasks[0]?.name).toBe('需求分析');
    expect(state.canUndo).toBe(false);
    expect(state.saveStatus).toBe('saved');
  });

  it('loadProject 不存在的项目置为 error', async () => {
    await useProjectStore.getState().loadProject('missing_id');
    expect(useProjectStore.getState().loadStatus).toBe('error');
  });

  it('updateProject 重算 schedule 并触发 500ms 防抖自动保存', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const id = await setupProject();
    useProjectStore.getState().updateProject((draft) => {
      draft.tasks.push(makeTask('t1', '需求分析', { duration: 3 }));
    }, '新增任务');
    const after = useProjectStore.getState();
    expect(after.schedule?.tasks[0]?.finish).toBe('2026-01-07');
    expect(after.saveStatus).toBe('saved');

    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS - 100);
    expect((await projectRepository.get(id))?.tasks ?? []).toHaveLength(0);

    vi.advanceTimersByTime(100);
    await flushIndexedDb();
    const persisted = await projectRepository.get(id);
    expect(persisted?.tasks).toHaveLength(1);
    expect(useProjectStore.getState().saveStatus).toBe('saved');
  });

  it('saveNow 不等防抖立即落盘', async () => {
    const id = await setupProject();
    useProjectStore.getState().updateProject((draft) => {
      draft.tasks.push(makeTask('t1', '设计'));
    }, '新增任务');
    await useProjectStore.getState().saveNow();
    const persisted = await projectRepository.get(id);
    expect(persisted?.tasks).toHaveLength(1);
  });

  it('撤销/重做恢复完整项目与 schedule', async () => {
    await setupProject();
    const store = () => useProjectStore.getState();
    store().updateProject((draft) => {
      draft.tasks.push(makeTask('t1', '任务A'));
    }, '新增A');
    store().updateProject((draft) => {
      draft.tasks.push(makeTask('t2', '任务B', { duration: 2 }));
    }, '新增B');
    expect(store().project?.tasks).toHaveLength(2);

    store().undo();
    expect(store().project?.tasks.map((t) => t.name)).toEqual(['任务A']);
    expect(store().schedule?.tasks).toHaveLength(1);
    expect(store().canRedo).toBe(true);

    store().undo();
    expect(store().project?.tasks).toHaveLength(0);
    expect(store().canUndo).toBe(false);

    store().redo();
    expect(store().project?.tasks.map((t) => t.name)).toEqual(['任务A']);
    store().redo();
    expect(store().project?.tasks.map((t) => t.name)).toEqual(['任务A', '任务B']);
    expect(store().schedule?.tasks[1]?.finish).toBe('2026-01-06');
    expect(store().canRedo).toBe(false);
  });

  it('新操作清空 redo 栈', async () => {
    await setupProject();
    const store = () => useProjectStore.getState();
    store().updateProject((draft) => {
      draft.tasks.push(makeTask('t1', '任务A'));
    }, '新增A');
    store().undo();
    expect(store().canRedo).toBe(true);
    store().updateProject((draft) => {
      draft.tasks.push(makeTask('t2', '任务C'));
    }, '新增C');
    expect(store().canRedo).toBe(false);
    store().redo();
    expect(store().project?.tasks.map((t) => t.name)).toEqual(['任务C']);
  });

  it('同 label 300ms 内连续修改合并为一条历史', async () => {
    await setupProject();
    const store = () => useProjectStore.getState();
    store().updateProject((draft) => {
      draft.tasks.push(makeTask('t1', '任务A'));
    }, '新增任务');
    store().updateProject((draft) => {
      if (draft.tasks[0]) draft.tasks[0].duration = 2;
    }, '改工期');
    store().updateProject((draft) => {
      if (draft.tasks[0]) draft.tasks[0].duration = 3;
    }, '改工期');
    expect(store().project?.tasks[0]?.duration).toBe(3);
    store().undo();
    expect(store().project?.tasks[0]?.duration).toBe(1);
    expect(store().canUndo).toBe(true);
    store().undo();
    expect(store().project?.tasks).toHaveLength(0);
    expect(store().canUndo).toBe(false);
  });

  it('同 label 超过合并窗口不合并', async () => {
    await setupProject();
    const store = () => useProjectStore.getState();
    store().updateProject((draft) => {
      draft.tasks.push(makeTask('t1', '任务A'));
    }, '新增任务');
    store().updateProject((draft) => {
      if (draft.tasks[0]) draft.tasks[0].duration = 2;
    }, '改工期');
    await new Promise((resolve) => setTimeout(resolve, 320));
    store().updateProject((draft) => {
      if (draft.tasks[0]) draft.tasks[0].duration = 3;
    }, '改工期');
    store().undo();
    expect(store().project?.tasks[0]?.duration).toBe(2);
    store().undo();
    expect(store().project?.tasks[0]?.duration).toBe(1);
  });

  it('撤销历史上限 100 步', async () => {
    await setupProject();
    const store = () => useProjectStore.getState();
    for (let i = 0; i < 101; i++) {
      store().updateProject((draft) => {
        draft.tasks.push(makeTask(`t${i}`, `任务${i}`));
      }, `新增任务${i}`);
    }
    expect(store().project?.tasks).toHaveLength(101);
    let steps = 0;
    while (store().canUndo) {
      store().undo();
      steps++;
      expect(steps).toBeLessThanOrEqual(100);
    }
    expect(steps).toBe(100);
    expect(store().project?.tasks).toHaveLength(1);
  });

  it('schedule 校验失败时保留上次有效 schedule 并暴露错误', async () => {
    await setupProject();
    const store = () => useProjectStore.getState();
    store().updateProject((draft) => {
      draft.tasks.push(makeTask('t1', '正常任务', { duration: 2 }));
    }, '新增任务');
    const validSchedule = store().schedule;
    expect(validSchedule?.ok).toBe(true);

    store().updateProject((draft) => {
      draft.tasks.push(makeTask('t2', '非法工期', { duration: -5 }));
    }, '新增非法任务');
    expect(store().schedule).toBe(validSchedule);
    expect(store().scheduleErrors.length).toBeGreaterThan(0);
    // core 将校验错误统一映射为 INVALID_PROJECT（DECISIONS D-28 既有行为）
    expect(store().scheduleErrors[0]?.code).toBe('INVALID_PROJECT');

    store().undo();
    expect(store().scheduleErrors).toHaveLength(0);
    expect(store().schedule?.ok).toBe(true);
  });

  it('schedule 校验失败错误包含原因信息', async () => {
    await setupProject();
    const store = () => useProjectStore.getState();
    store().updateProject((draft) => {
      draft.tasks.push(makeTask('t2', '非法工期', { duration: -5 }));
    }, '新增非法任务');
    const errors = store().scheduleErrors;
    expect(errors.length).toBeGreaterThan(0);
    expect(JSON.stringify(errors)).toContain('工期');
  });

  it('toggleCollapse 修改折叠状态', async () => {
    await setupProject();
    const store = () => useProjectStore.getState();
    store().updateProject((draft) => {
      draft.tasks.push(makeTask('t1', '任务A'));
    }, '新增任务');
    store().toggleCollapse('t1');
    expect(store().project?.tasks[0]?.collapsed).toBe(true);
    store().toggleCollapse('t1');
    expect(store().project?.tasks[0]?.collapsed).toBe(false);
  });

  it('selectTask 属于 UI 状态，不进入撤销历史', async () => {
    await setupProject();
    const store = () => useProjectStore.getState();
    store().updateProject((draft) => {
      draft.tasks.push(makeTask('t1', '任务A'));
    }, '新增任务');
    store().selectTask('t1');
    store().updateProject((draft) => {
      draft.tasks.push(makeTask('t2', '任务B'));
    }, '新增任务B');
    store().undo();
    // 任务A 仍存在，选中态保留
    expect(store().selectedTaskId).toBe('t1');
    store().undo();
    // 任务不存在时清空选中态
    expect(store().selectedTaskId).toBeNull();
    expect(store().canUndo).toBe(false);
    store().selectTask(null);
    expect(store().selectedTaskId).toBeNull();
  });

  it('updateProject 刷新 updatedAt', async () => {
    const id = await setupProject();
    const before = useProjectStore.getState().project?.updatedAt;
    await new Promise((resolve) => setTimeout(resolve, 5));
    useProjectStore.getState().updateProject((draft) => {
      draft.name = '新名称';
    }, '改名');
    const after = useProjectStore.getState().project;
    expect(after?.name).toBe('新名称');
    expect(after && before && after.updatedAt > before).toBe(true);
    await useProjectStore.getState().saveNow();
    expect((await projectRepository.get(id))?.name).toBe('新名称');
  });
});

describe('createProject 从内置模板创建（D-75）', () => {
  it('按模板创建：任务数正确、id 全新、父引用与依赖重建、进度归 0、约束 ASAP', async () => {
    const template = getProjectTemplate('software-dev');
    const placeholderIds = new Set(template.data.tasks.map((task) => task.id));
    const id = await useProjectStore.getState().createProject({
      name: '软件研发项目副本',
      startDate: '2026-01-05',
      calendarTemplate: '5x8',
      template: template.data,
    });
    const state = useProjectStore.getState();
    expect(state.loadStatus).toBe('ready');
    expect(state.canUndo).toBe(false);
    expect(state.project?.id).toBe(id);
    expect(state.project?.name).toBe('软件研发项目副本');
    expect(state.project?.tasks).toHaveLength(template.data.tasks.length);

    const tasks = state.project?.tasks ?? [];
    const newIds = new Set(tasks.map((task) => task.id));
    for (const task of tasks) {
      expect(placeholderIds.has(task.id)).toBe(false);
      expect(task.progress).toBe(0);
      expect(task.constraint).toEqual({ type: 'ASAP' });
      expect(task.flagged).toBeUndefined();
      if (task.parentId !== null) {
        expect(newIds.has(task.parentId)).toBe(true);
        expect(placeholderIds.has(task.parentId)).toBe(false);
      }
    }
    const dependencies = state.project?.dependencies ?? [];
    expect(dependencies).toHaveLength(template.data.dependencies.length);
    for (const dep of dependencies) {
      expect(newIds.has(dep.predecessorId)).toBe(true);
      expect(newIds.has(dep.successorId)).toBe(true);
    }
    const persisted = await projectRepository.get(id);
    expect(persisted?.tasks).toHaveLength(template.data.tasks.length);
    expect(persisted?.dependencies).toHaveLength(template.data.dependencies.length);
  });

  it('模板创建后按传入开始日期重排：无前置的首任务从 startDate 起算', async () => {
    const template = getProjectTemplate('software-dev');
    await useProjectStore.getState().createProject({
      name: '排期测试',
      startDate: '2026-03-02',
      calendarTemplate: '5x8',
      template: template.data,
    });
    const state = useProjectStore.getState();
    expect(state.schedule?.ok).toBe(true);
    const firstRootTask = state.schedule?.tasks.find((task) => task.parentId === null);
    expect(firstRootTask?.name).toBe('立项');
    expect(firstRootTask?.start).toBe('2026-03-02');
    // 里程碑收口：项目完成日 = 正式发布里程碑日期
    const milestone = state.schedule?.tasks.find((task) => task.type === 'milestone');
    expect(milestone?.name).toBe('正式发布');
    expect(state.schedule?.projectFinish).toBe(milestone?.finish);
  });

  it('不传 template 时仍创建空白项目（行为不变）', async () => {
    const id = await useProjectStore.getState().createProject({
      name: '空白项目',
      startDate: '2026-01-05',
      calendarTemplate: '5x8',
    });
    const state = useProjectStore.getState();
    expect(state.project?.tasks).toHaveLength(0);
    expect(state.project?.dependencies).toHaveLength(0);
    expect((await projectRepository.get(id))?.tasks).toHaveLength(0);
  });
});
