import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { ProjectSettingsDrawer } from './ProjectSettingsDrawer';

beforeEach(async () => {
  await projectRepository.database.projects.clear();
  resetProjectStoreForTests();
  await useProjectStore.getState().createProject({
    name: '设置项目',
    startDate: '2026-01-05',
    calendarTemplate: '5x8',
  });
});

afterEach(async () => {
  resetProjectStoreForTests();
  await projectRepository.database.projects.clear();
});

function renderDrawer(): void {
  render(<ProjectSettingsDrawer open onClose={() => undefined} />);
}

describe('ProjectSettingsDrawer', () => {
  it('展示项目名称、开始日期、工作日勾选与每日工时', () => {
    renderDrawer();
    expect((screen.getByTestId('settings-name') as HTMLInputElement).value).toBe('设置项目');
    expect((screen.getByTestId('settings-start-date') as HTMLInputElement).value).toBe(
      '2026-01-05',
    );
    expect(screen.getByTestId('settings-hours-per-day').textContent).toBe('8');
    expect(screen.getByTestId('workday-1')).toBeTruthy();
    expect((screen.getByTestId('workday-1') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId('workday-0') as HTMLInputElement).checked).toBe(false);
    expect(screen.getByTestId('holiday-list').textContent).toContain('暂无节假日');
  });

  it('修改项目名称写入 store', () => {
    renderDrawer();
    fireEvent.change(screen.getByTestId('settings-name'), { target: { value: '新项目名' } });
    expect(useProjectStore.getState().project?.name).toBe('新项目名');
  });

  it('修改开始日期写入 store', () => {
    renderDrawer();
    fireEvent.change(screen.getByTestId('settings-start-date'), {
      target: { value: '2026-02-02' },
    });
    expect(useProjectStore.getState().project?.startDate).toBe('2026-02-02');
  });

  it('勾选/取消工作日写入日历，且不允许清空全部工作日', () => {
    renderDrawer();
    fireEvent.click(screen.getByTestId('workday-1'));
    expect(useProjectStore.getState().project?.calendar.workdays).toEqual([2, 3, 4, 5]);
    fireEvent.click(screen.getByTestId('workday-6'));
    expect(useProjectStore.getState().project?.calendar.workdays).toEqual([2, 3, 4, 5, 6]);
    // 逐一取消到只剩最后一个：最后一个不可取消
    for (const day of [2, 3, 4, 5]) {
      fireEvent.click(screen.getByTestId(`workday-${day}`));
    }
    expect(useProjectStore.getState().project?.calendar.workdays).toEqual([6]);
    const last = screen.getByTestId('workday-6') as HTMLInputElement;
    expect(last.disabled).toBe(true);
    fireEvent.click(last);
    expect(useProjectStore.getState().project?.calendar.workdays).toEqual([6]);
  });

  it('新增与删除节假日，排期跳过节假日', async () => {
    const store = () => useProjectStore.getState();
    store().updateProject((draft) => {
      draft.tasks.push({
        id: 't1',
        parentId: null,
        order: 0,
        name: '跨周末任务',
        type: 'task',
        duration: 2,
        constraint: { type: 'ASAP' },
        progress: 0,
        owner: '',
        notes: '',
      });
    }, '新增任务');
    renderDrawer();
    fireEvent.change(screen.getByTestId('holiday-input'), { target: { value: '2026-01-06' } });
    fireEvent.click(screen.getByTestId('holiday-add'));
    await waitFor(() => {
      expect(store().project?.calendar.holidays).toEqual(['2026-01-06']);
    });
    // 任务 t1 工期 2 天：原 01-05、01-06；加了节假日后顺延为 01-05、01-07
    expect(store().schedule?.tasks[0]?.finish).toBe('2026-01-07');
    fireEvent.click(screen.getByTestId('holiday-remove-2026-01-06'));
    expect(store().project?.calendar.holidays).toEqual([]);
    expect(store().schedule?.tasks[0]?.finish).toBe('2026-01-06');
  });
});
