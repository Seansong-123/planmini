/**
 * 排期校验错误条测试（D-85）：无错误不渲染；错误明细（错误码中文化 + 任务名）；
 * 任务名点击定位选中；CYCLE/SUMMARY_DEPENDENCY 给出依赖区自愈引导；未知任务回退 message。
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ScheduleError, ScheduleResult } from '@planmini/core';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { makeScheduled } from '../../test-helpers/scheduled';
import { ScheduleErrorBanner } from './ScheduleErrorBanner';

function seedErrors(errors: ScheduleError[]): void {
  const schedule = {
    ok: false,
    byId: {
      t1: makeScheduled({ id: 't1', name: '编码', wbs: '1.1' }),
      t2: makeScheduled({ id: 't2', name: '测试', wbs: '1.2' }),
    },
  } as unknown as ScheduleResult;
  useProjectStore.setState({ scheduleErrors: errors, schedule });
}

beforeEach(() => {
  resetProjectStoreForTests();
});

afterEach(() => {
  resetProjectStoreForTests();
});

describe('ScheduleErrorBanner', () => {
  it('无错误时不渲染', () => {
    render(<ScheduleErrorBanner />);
    expect(screen.queryByTestId('schedule-error-banner')).toBeNull();
  });

  it('CYCLE 错误展示中文明码 + 任务名环链 + 依赖区引导', () => {
    seedErrors([{ code: 'CYCLE', message: '任务依赖存在环：t1 → t2 → t1', taskIds: ['t1', 't2'] }]);
    render(<ScheduleErrorBanner />);
    expect(screen.getByTestId('schedule-error-count').textContent).toContain('1 项');
    const item = screen.getByTestId('schedule-error-item');
    expect(item.textContent).toContain('循环依赖');
    expect(item.textContent).toContain('1.1 编码');
    expect(item.textContent).toContain('1.2 测试');
    expect(screen.getByTestId('schedule-error-hint').textContent).toContain('依赖');
  });

  it('任务名可点击定位选中', () => {
    seedErrors([{ code: 'SUMMARY_DEPENDENCY', message: '摘要任务不能设置依赖', taskIds: ['t2'] }]);
    render(<ScheduleErrorBanner />);
    expect(useProjectStore.getState().selectedTaskId).toBeNull();
    fireEvent.click(screen.getByTestId('schedule-error-task'));
    expect(useProjectStore.getState().selectedTaskId).toBe('t2');
    expect(screen.getByTestId('schedule-error-item').textContent).toContain('摘要任务不能设置依赖');
    expect(screen.getByTestId('schedule-error-hint')).toBeTruthy();
  });

  it('任务不可解析时回退展示 core message', () => {
    seedErrors([
      { code: 'INVALID_DEPENDENCY', message: '依赖 d9 引用了不存在的任务', taskIds: ['ghost'] },
    ]);
    render(<ScheduleErrorBanner />);
    expect(screen.getByTestId('schedule-error-item').textContent).toContain(
      '依赖 d9 引用了不存在的任务',
    );
    expect(screen.queryByTestId('schedule-error-hint')).toBeNull();
  });
});
