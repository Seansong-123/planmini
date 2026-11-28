import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { getAppVersion } from '../../lib/appVersion';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests, useUiStore } from '../../store/uiStore';
import { ProjectSettingsDrawer } from './ProjectSettingsDrawer';

beforeEach(async () => {
  await projectRepository.database.projects.clear();
  resetProjectStoreForTests();
  resetUiStoreForTests();
  await useProjectStore.getState().createProject({
    name: '设置项目',
    startDate: '2026-01-05',
    calendarTemplate: '5x8',
  });
});

afterEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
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

describe('ProjectSettingsDrawer 按范围添加节假日（D-81）', () => {
  it('展开闭区间为逐日并升序合并，一次添加一条历史可撤销', () => {
    const store = () => useProjectStore.getState();
    expect(store().canUndo).toBe(false);
    renderDrawer();
    fireEvent.change(screen.getByTestId('holiday-range-start'), {
      target: { value: '2026-01-08' },
    });
    fireEvent.change(screen.getByTestId('holiday-range-end'), { target: { value: '2026-01-12' } });
    fireEvent.click(screen.getByTestId('holiday-range-add'));
    expect(store().project?.calendar.holidays).toEqual([
      '2026-01-08',
      '2026-01-09',
      '2026-01-10',
      '2026-01-11',
      '2026-01-12',
    ]);
    // 一步撤销回到空列表，证明 5 天只产生一条历史
    store().undo();
    expect(store().project?.calendar.holidays).toEqual([]);
    expect(store().canUndo).toBe(false);
  });

  it('过滤已存在日期，重复的不重复添加', () => {
    const store = () => useProjectStore.getState();
    store().updateProject((draft) => {
      draft.calendar.holidays = ['2026-01-09'];
    }, '预置节假日');
    renderDrawer();
    fireEvent.change(screen.getByTestId('holiday-range-start'), {
      target: { value: '2026-01-08' },
    });
    fireEvent.change(screen.getByTestId('holiday-range-end'), { target: { value: '2026-01-10' } });
    fireEvent.click(screen.getByTestId('holiday-range-add'));
    expect(store().project?.calendar.holidays).toEqual(['2026-01-08', '2026-01-09', '2026-01-10']);
  });

  it('跨年区间允许且整体升序', () => {
    const store = () => useProjectStore.getState();
    renderDrawer();
    fireEvent.change(screen.getByTestId('holiday-range-start'), {
      target: { value: '2026-12-30' },
    });
    fireEvent.change(screen.getByTestId('holiday-range-end'), { target: { value: '2027-01-02' } });
    fireEvent.click(screen.getByTestId('holiday-range-add'));
    expect(store().project?.calendar.holidays).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('结束早于开始：红框拦截、按钮禁用、不写入不产历史', () => {
    const store = () => useProjectStore.getState();
    renderDrawer();
    fireEvent.change(screen.getByTestId('holiday-range-start'), {
      target: { value: '2026-03-05' },
    });
    fireEvent.change(screen.getByTestId('holiday-range-end'), { target: { value: '2026-03-01' } });
    expect((screen.getByTestId('holiday-range-end') as HTMLInputElement).className).toContain(
      'border-red-500',
    );
    expect(screen.getByTestId('holiday-range-error').textContent).toContain('结束日期早于开始日期');
    const addButton = screen.getByTestId('holiday-range-add') as HTMLButtonElement;
    expect(addButton.disabled).toBe(true);
    fireEvent.click(addButton);
    expect(store().project?.calendar.holidays).toEqual([]);
    expect(store().canUndo).toBe(false);
  });

  it('区间超过 60 天：先弹确认，取消不写入，确认后一次写入可撤销', () => {
    const store = () => useProjectStore.getState();
    renderDrawer();
    // 2026-01-01 ~ 2026-03-15 = 31 + 28 + 15 = 74 天
    fireEvent.change(screen.getByTestId('holiday-range-start'), {
      target: { value: '2026-01-01' },
    });
    fireEvent.change(screen.getByTestId('holiday-range-end'), { target: { value: '2026-03-15' } });
    fireEvent.click(screen.getByTestId('holiday-range-add'));
    expect(screen.getByTestId('range-confirm-text').textContent).toContain('将添加 74 天');
    expect(store().project?.calendar.holidays).toEqual([]);
    fireEvent.click(screen.getByTestId('range-confirm-cancel'));
    expect(screen.queryByTestId('range-confirm-text')).toBeNull();
    expect(store().project?.calendar.holidays).toEqual([]);
    expect(store().canUndo).toBe(false);
    fireEvent.click(screen.getByTestId('holiday-range-add'));
    fireEvent.click(screen.getByTestId('range-confirm-ok'));
    expect(store().project?.calendar.holidays).toHaveLength(74);
    expect(store().canUndo).toBe(true);
    store().undo();
    expect(store().project?.calendar.holidays).toEqual([]);
    expect(store().canUndo).toBe(false);
  });

  it('区间全部已存在时不产生历史', () => {
    const store = () => useProjectStore.getState();
    store().updateProject((draft) => {
      draft.calendar.holidays = ['2026-01-08', '2026-01-09'];
    }, '预置节假日');
    renderDrawer();
    fireEvent.change(screen.getByTestId('holiday-range-start'), {
      target: { value: '2026-01-08' },
    });
    fireEvent.change(screen.getByTestId('holiday-range-end'), { target: { value: '2026-01-09' } });
    fireEvent.click(screen.getByTestId('holiday-range-add'));
    // 若产生过历史，这里一步撤销只会弹出「无变化」条目而 holidays 仍为预置值
    store().undo();
    expect(store().project?.calendar.holidays).toEqual([]);
    expect(store().canUndo).toBe(false);
  });
});

describe('ProjectSettingsDrawer 带入法定节假日（D-81）', () => {
  function openLegalDialog(): HTMLSelectElement {
    fireEvent.click(screen.getByTestId('legal-holiday-button'));
    return screen.getByTestId('legal-holiday-year') as HTMLSelectElement;
  }

  it('年份下拉列出已查证年份，确认后一次写入整年（一条历史可撤销）', () => {
    const store = () => useProjectStore.getState();
    expect(store().canUndo).toBe(false);
    renderDrawer();
    const select = openLegalDialog();
    expect(Array.from(select.options).map((option) => option.value)).toEqual(['2026', '2027']);
    expect(screen.getByTestId('legal-holiday-list').textContent).toContain('春节');
    expect(screen.getByTestId('legal-holiday-count').textContent).toContain('将添加 33 个节假日');
    fireEvent.click(screen.getByTestId('legal-holiday-confirm'));
    const holidays = store().project?.calendar.holidays ?? [];
    expect(holidays).toHaveLength(33);
    expect(holidays[0]).toBe('2026-01-01');
    expect(holidays[holidays.length - 1]).toBe('2026-10-07');
    expect(store().canUndo).toBe(true);
    store().undo();
    expect(store().project?.calendar.holidays).toEqual([]);
    expect(store().canUndo).toBe(false);
  });

  it('切换年份更新假期列表与新增数（2027 年含单日端午/中秋）', () => {
    renderDrawer();
    const select = openLegalDialog();
    fireEvent.change(select, { target: { value: '2027' } });
    expect(screen.getByTestId('legal-holiday-count').textContent).toContain('将添加 29 个节假日');
    const listText = screen.getByTestId('legal-holiday-list').textContent;
    expect(listText).toContain('端午节');
    expect(listText).toContain('2027-06-09');
  });

  it('排除与现有节假日重复的日期，同一日期只保留一个', () => {
    const store = () => useProjectStore.getState();
    store().updateProject((draft) => {
      draft.calendar.holidays = ['2026-01-01'];
    }, '预置节假日');
    renderDrawer();
    openLegalDialog();
    const countText = screen.getByTestId('legal-holiday-count').textContent ?? '';
    expect(countText).toContain('将添加 32 个节假日');
    expect(countText).toContain('1 个与现有节假日重复');
    fireEvent.click(screen.getByTestId('legal-holiday-confirm'));
    const holidays = store().project?.calendar.holidays ?? [];
    expect(holidays).toHaveLength(33);
    expect(holidays.filter((date) => date === '2026-01-01')).toHaveLength(1);
  });

  it('确认弹窗明确调休上班日边界说明', () => {
    renderDrawer();
    openLegalDialog();
    const note = screen.getByTestId('legal-holiday-adjusted-note').textContent ?? '';
    expect(note).toContain('暂不支持标记为工作日');
    expect(note).toContain('2026-02-14');
    expect(note).toContain('手动补齐工期');
  });
});

describe('ProjectSettingsDrawer 版本显示（D-82）', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('底部显示构建注入的版本号（真值源 CHANGELOG 顶部版本，define 注入）', () => {
    vi.stubEnv('VITE_PLANMINI_APP_VERSION', '9.9.9');
    renderDrawer();
    const version = screen.getByTestId('app-version');
    expect(version.textContent).toBe('PlanMini v9.9.9');
  });

  it('未注入时回退占位版本（单测环境不注入，主构建/扩展构建恒有真值）', () => {
    expect(getAppVersion()).toBe('0.0.0-dev');
    renderDrawer();
    expect(screen.getByTestId('app-version').textContent).toBe('PlanMini v0.0.0-dev');
  });
});

describe('ProjectSettingsDrawer 近关键阈值（D-84）', () => {
  it('默认 5；修改即时写入 uiStore 并钳制 1–20；UI 偏好不进项目数据', () => {
    renderDrawer();
    const input = screen.getByTestId('near-critical-threshold') as HTMLInputElement;
    expect(input.value).toBe('5');
    fireEvent.change(input, { target: { value: '7' } });
    expect(useUiStore.getState().nearCriticalThreshold).toBe(7);
    fireEvent.change(input, { target: { value: '0' } });
    expect(useUiStore.getState().nearCriticalThreshold).toBe(1);
    fireEvent.change(input, { target: { value: '25' } });
    expect(useUiStore.getState().nearCriticalThreshold).toBe(20);
    // 不走 updateProject：不产生撤销历史（近关键是展示偏好，不进 Project 数据）
    expect(useProjectStore.getState().canUndo).toBe(false);
    expect(useProjectStore.getState().history.undo).toHaveLength(0);
  });
});
