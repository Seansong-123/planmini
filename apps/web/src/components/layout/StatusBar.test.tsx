/**
 * 状态栏测试（主文档 2.1 / 12.6 M5-1）。
 * 选中任务时显示任务名/日期/工期/浮时；无选中时显示项目汇总。
 */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests } from '../../store/uiStore';
import { seedAndLoad, type SeedProjectSpec } from '../../test-helpers/projects';
import { StatusBar } from './StatusBar';

const SPEC: SeedProjectSpec = {
  startDate: '2026-01-05',
  tasks: [
    { id: 't1', name: '需求分析', duration: 5 },
    { id: 't2', name: '方案设计', duration: 3 },
  ],
  deps: [{ predecessorId: 't1', successorId: 't2', lag: 2 }],
};

beforeEach(() => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  await projectRepository.database.projects.clear();
});

describe('StatusBar 选中任务信息（M5-1）', () => {
  it('选中任务显示名称/起止/工期/浮时', async () => {
    await seedAndLoad(SPEC);
    useProjectStore.getState().selectTask('t2');
    render(<StatusBar />);
    expect(screen.getByTestId('statusbar-task-name').textContent).toBe('方案设计');
    expect(screen.getByTestId('statusbar-task-range').textContent).toBe('2026-01-14 → 2026-01-16');
    expect(screen.getByTestId('statusbar-task-duration').textContent).toContain('3');
    expect(screen.getByTestId('statusbar-task-float').textContent).toContain('0');
  });

  it('未选中任务时不显示任务信息', async () => {
    await seedAndLoad(SPEC);
    render(<StatusBar />);
    expect(screen.queryByTestId('statusbar-task-name')).toBeNull();
    expect(screen.getByTestId('statusbar-tasks')).toBeTruthy();
  });
});
