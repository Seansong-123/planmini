import 'fake-indexeddb/auto';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectRepository } from '../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../store/projectStore';
import { useAutosave } from './useAutosave';

beforeEach(async () => {
  await projectRepository.database.projects.clear();
  resetProjectStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  await projectRepository.database.projects.clear();
});

function setHidden(value: 'hidden' | 'visible'): void {
  Object.defineProperty(document, 'visibilityState', { value, configurable: true });
}

async function createLoadedProject(): Promise<string> {
  const id = await useProjectStore.getState().createProject({
    name: '自动保存项目',
    startDate: '2026-01-05',
    calendarTemplate: '5x8',
  });
  return id;
}

describe('useAutosave', () => {
  it('页面隐藏时强制落盘（不等 500ms 防抖）', async () => {
    const id = await createLoadedProject();
    renderHook(() => useAutosave());
    useProjectStore.getState().updateProject((draft) => {
      draft.tasks.push({
        id: 't1',
        parentId: null,
        order: 0,
        name: '任务A',
        type: 'task',
        duration: 1,
        constraint: { type: 'ASAP' },
        progress: 0,
        owner: '',
        notes: '',
      });
    }, '新增任务');
    setHidden('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((resolve) => setImmediate(resolve));
    const persisted = await projectRepository.get(id);
    expect(persisted?.tasks).toHaveLength(1);
    setHidden('visible');
  });

  it('beforeunload 时强制落盘', async () => {
    const id = await createLoadedProject();
    renderHook(() => useAutosave());
    useProjectStore.getState().updateProject((draft) => {
      draft.name = '关闭前名称';
    }, '改名');
    window.dispatchEvent(new Event('beforeunload'));
    await new Promise((resolve) => setImmediate(resolve));
    const persisted = await projectRepository.get(id);
    expect(persisted?.name).toBe('关闭前名称');
  });
});
