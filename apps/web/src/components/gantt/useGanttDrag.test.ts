/**
 * 拖拽会话 hook 测试（主文档 6.5 / 12.6 M5-2）。
 * jsdom 下直接驱动 pointerdown/move/up 序列：SNET 写入、后继顺延、
 * 改工期、<1 取消、里程碑整体拖动、摘要不可拖、一次拖拽一条历史、撤销恢复。
 */
import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ScheduledTask } from '@planmini/core';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { seedAndLoad, type SeedProjectSpec } from '../../test-helpers/projects';
import { buildTimeline, viewportRange } from './timeline';
import { useGanttDrag } from './useGanttDrag';

const SPEC: SeedProjectSpec = {
  startDate: '2026-01-05',
  tasks: [
    { id: 't1', name: '需求分析', duration: 5 },
    { id: 't2', name: '方案设计', duration: 3 },
    { id: 't3', name: '开发', duration: 2 },
  ],
  deps: [
    { predecessorId: 't1', successorId: 't2' },
    { predecessorId: 't2', successorId: 't3' },
  ],
};

/** 标准排期：t1 01-05..01-09，t2 01-12..01-14，t3 01-15..01-16 */
const VIEW = viewportRange('2026-01-05', '2026-01-16');

function makePointer(clientX: number, pointerId = 1): React.PointerEvent {
  return {
    clientX,
    pointerId,
    pointerType: 'mouse',
    isPrimary: true,
    currentTarget: null,
  } as unknown as React.PointerEvent;
}

/** jsdom 无 PointerEvent：用 MouseEvent 携带 clientX 派发到 window */
function firePointerMove(clientX: number): void {
  fireEvent(window, new MouseEvent('pointermove', { clientX, bubbles: true }));
}

function firePointerUp(clientX: number): void {
  fireEvent(window, new MouseEvent('pointerup', { clientX, bubbles: true }));
}

interface Harness {
  result: { current: ReturnType<typeof useGanttDrag> };
}

async function setupDrag(spec: SeedProjectSpec = SPEC): Promise<Harness> {
  await seedAndLoad(spec);
  const timeline = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');
  const { result } = renderHook(() =>
    useGanttDrag({
      timeline,
      calendar: useProjectStore.getState().project?.calendar ?? null,
    }),
  );
  return { result };
}

function taskOf(id: string): ScheduledTask {
  const task = useProjectStore.getState().schedule?.byId[id];
  if (!task) throw new Error(`任务 ${id} 不存在`);
  return task;
}

beforeEach(() => {
  resetProjectStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  await projectRepository.database.projects.clear();
});

describe('拖拽移动（M5-2）', () => {
  it('拖动 +5 天（跨周末）：写 SNET=01-19（周六顺延周一），工期不变，后继顺延到 01-22', async () => {
    const { result } = await setupDrag();
    const t2 = taskOf('t2'); // 原开始 01-12（周一）；+5 日历日 → 01-17 周六 → 顺延 01-19 周一
    act(() => {
      result.current.beginDrag(t2, 'body', makePointer(100));
    });
    expect(result.current.preview).not.toBeNull();
    act(() => {
      firePointerMove(100 + 5 * 32);
    });
    expect(result.current.preview).toEqual({ taskId: 't2', mode: 'move', deltaDays: 5 });
    act(() => {
      firePointerUp(100 + 5 * 32);
    });
    expect(result.current.preview).toBeNull();
    const store = useProjectStore.getState();
    const written = store.project?.tasks.find((t) => t.id === 't2');
    expect(written?.constraint).toEqual({ type: 'SNET', date: '2026-01-19' });
    expect(written?.duration).toBe(3);
    // 后继顺延：t2 新完成 01-21（周三）→ t3 开始 01-22
    expect(store.schedule?.byId.t3?.start).toBe('2026-01-22');
    // 前置不动
    expect(store.schedule?.byId.t1?.start).toBe('2026-01-05');
    // 一次拖拽一条历史
    expect(store.history.undo).toHaveLength(1);
    expect(store.history.undo[0]?.label).toBe('拖动任务');
  });

  it('deltaDays=0 原地松手：不写历史、不写库', async () => {
    const { result } = await setupDrag();
    act(() => {
      result.current.beginDrag(taskOf('t2'), 'body', makePointer(100));
    });
    act(() => {
      firePointerMove(100);
    });
    act(() => {
      firePointerUp(100);
    });
    const store = useProjectStore.getState();
    expect(store.history.undo).toHaveLength(0);
    expect(store.project?.tasks.find((t) => t.id === 't2')?.constraint.type).toBe('ASAP');
  });

  it('撤销后日期与约束恢复，重做恢复拖动结果', async () => {
    const { result } = await setupDrag();
    act(() => {
      result.current.beginDrag(taskOf('t2'), 'body', makePointer(100));
    });
    act(() => {
      firePointerMove(132); // +1 天
    });
    act(() => {
      firePointerUp(132);
    });
    expect(useProjectStore.getState().schedule?.byId.t2?.start).toBe('2026-01-13');
    act(() => {
      useProjectStore.getState().undo();
    });
    const undone = useProjectStore.getState();
    expect(undone.schedule?.byId.t2?.start).toBe('2026-01-12');
    expect(undone.project?.tasks.find((t) => t.id === 't2')?.constraint.type).toBe('ASAP');
    act(() => {
      useProjectStore.getState().redo();
    });
    expect(useProjectStore.getState().schedule?.byId.t2?.start).toBe('2026-01-13');
    expect(
      useProjectStore.getState().project?.tasks.find((t) => t.id === 't2')?.constraint,
    ).toEqual({ type: 'SNET', date: '2026-01-13' });
  });
});

describe('拖右端改工期（M5-2）', () => {
  it('+4 日历日 → 工期 7，完成 01-13，后继顺延', async () => {
    const { result } = await setupDrag();
    act(() => {
      result.current.beginDrag(taskOf('t1'), 'resize', makePointer(200));
    });
    act(() => {
      firePointerMove(200 + 4 * 32);
    });
    expect(result.current.preview).toEqual({ taskId: 't1', mode: 'resize', deltaDays: 4 });
    act(() => {
      firePointerUp(200 + 4 * 32);
    });
    const store = useProjectStore.getState();
    expect(store.project?.tasks.find((t) => t.id === 't1')?.duration).toBe(7);
    expect(store.schedule?.byId.t1?.finish).toBe('2026-01-13');
    expect(store.history.undo[0]?.label).toBe('调整工期');
    expect(store.history.undo).toHaveLength(1);
  });

  it('拖到开始日之前（工期 < 1）取消：不写库、无历史', async () => {
    const { result } = await setupDrag();
    act(() => {
      result.current.beginDrag(taskOf('t1'), 'resize', makePointer(200));
    });
    act(() => {
      firePointerMove(200 - 5 * 32);
    });
    act(() => {
      firePointerUp(200 - 5 * 32);
    });
    const store = useProjectStore.getState();
    expect(store.project?.tasks.find((t) => t.id === 't1')?.duration).toBe(5);
    expect(store.history.undo).toHaveLength(0);
  });
});

describe('里程碑与摘要（M5-2）', () => {
  const MILESTONE_SPEC: SeedProjectSpec = {
    startDate: '2026-01-05',
    tasks: [
      { id: 't1', name: '需求分析', duration: 5 },
      { id: 'm1', name: '上线', type: 'milestone', duration: 0 },
    ],
    deps: [{ predecessorId: 't1', successorId: 'm1' }],
  };

  it('里程碑即使按 resize 热区按下也整体拖动（写 SNET，工期保持 0）', async () => {
    const { result } = await setupDrag(MILESTONE_SPEC);
    act(() => {
      result.current.beginDrag(taskOf('m1'), 'resize', makePointer(100));
    });
    expect(result.current.preview?.mode).toBe('move');
    act(() => {
      firePointerMove(132);
    });
    act(() => {
      firePointerUp(132);
    });
    const store = useProjectStore.getState();
    const written = store.project?.tasks.find((t) => t.id === 'm1');
    expect(written?.duration).toBe(0);
    expect(written?.constraint).toEqual({ type: 'SNET', date: '2026-01-13' });
    expect(store.history.undo).toHaveLength(1);
  });

  it('摘要任务不可拖：beginDrag 直接忽略', async () => {
    const SUMMARY_SPEC: SeedProjectSpec = {
      startDate: '2026-01-05',
      tasks: [
        { id: 's1', name: '阶段', parentId: null, order: 0 },
        { id: 't1', name: '编码', parentId: 's1', order: 0, duration: 3 },
      ],
    };
    const { result } = await setupDrag(SUMMARY_SPEC);
    act(() => {
      result.current.beginDrag(taskOf('s1'), 'body', makePointer(100));
    });
    expect(result.current.preview).toBeNull();
    expect(useProjectStore.getState().history.undo).toHaveLength(0);
  });
});
