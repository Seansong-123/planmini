/**
 * 拖拽建依赖 hook 测试（主文档 6.5 / 12.6 M5-3）。
 * jsdom 直驱 pointer 序列：悬停目标行判定、松手弹出 pendingLink、
 * 确认写入 FS+0、环/自依赖/摘要端点阻止、取消不写库。
 * 坐标换算依赖容器 getBoundingClientRect（jsdom 全 0 → clientY 即行区 y）。
 */
import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RefObject } from 'react';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { seedAndLoad, type SeedProjectSpec } from '../../test-helpers/projects';
import { computeVisibleRows } from '../../lib/wbsRows';
import { buildTimeline, viewportRange } from './timeline';
import { useLinkDrag } from './useLinkDrag';

const SPEC: SeedProjectSpec = {
  startDate: '2026-01-05',
  tasks: [
    { id: 't1', name: '需求分析', duration: 5 },
    { id: 't2', name: '方案设计', duration: 3 },
    { id: 't3', name: '开发', duration: 10 },
  ],
};

const VIEW = viewportRange('2026-01-05', '2026-01-28');

function makeContainer(): RefObject<HTMLDivElement> {
  return {
    current: {
      getBoundingClientRect: () => ({ top: 0, left: 0, width: 800, height: 96 }),
    } as unknown as HTMLDivElement,
  };
}

function fireMove(clientX: number, clientY: number): void {
  fireEvent(window, new MouseEvent('pointermove', { clientX, clientY, bubbles: true }));
}

function fireUp(clientX: number, clientY: number): void {
  fireEvent(window, new MouseEvent('pointerup', { clientX, clientY, bubbles: true }));
}

function pointer(clientX: number, clientY: number): React.PointerEvent {
  return { clientX, clientY, pointerId: 1, currentTarget: null } as unknown as React.PointerEvent;
}

interface Harness {
  result: { current: ReturnType<typeof useLinkDrag> };
}

async function setup(spec: SeedProjectSpec = SPEC): Promise<Harness> {
  await seedAndLoad(spec);
  const rows = computeVisibleRows(useProjectStore.getState().schedule?.tasks ?? []);
  const { result } = renderHook(() =>
    useLinkDrag({
      timeline: buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day'),
      rows,
      containerRef: makeContainer(),
    }),
  );
  return { result };
}

beforeEach(() => {
  resetProjectStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  await projectRepository.database.projects.clear();
});

describe('拖拽建依赖（M5-3）', () => {
  it('从 t1 连接点拖到 t3 行松手 → pendingLink（默认 FS+0），确认后写入', async () => {
    const { result } = await setup();
    const t1 = useProjectStore.getState().schedule?.byId.t1;
    act(() => {
      result.current.beginLinkDrag(t1!, pointer(200, 16));
    });
    act(() => {
      fireMove(300, 80); // 行 2 = t3
    });
    expect(result.current.linkDrag?.targetId).toBe('t3');
    act(() => {
      fireUp(300, 80);
    });
    expect(result.current.linkDrag).toBeNull();
    expect(result.current.pendingLink).toEqual({
      sourceId: 't1',
      targetId: 't3',
      x: 300,
      y: 80,
    });
    let error: string | null = '未调用';
    act(() => {
      error = result.current.confirmLink('FS', 0);
    });
    expect(error).toBeNull();
    const deps = useProjectStore.getState().project?.dependencies ?? [];
    expect(deps).toHaveLength(1);
    expect(deps[0]?.predecessorId).toBe('t1');
    expect(deps[0]?.successorId).toBe('t3');
    expect(deps[0]?.type).toBe('FS');
    expect(deps[0]?.lag).toBe(0);
    expect(result.current.pendingLink).toBeNull();
    expect(useProjectStore.getState().history.undo[0]?.label).toBe('创建依赖');
  });

  it('成环（t3→t1 已存在）确认被阻止并返回原因，依赖未写入', async () => {
    const CYCLE: SeedProjectSpec = {
      startDate: '2026-01-05',
      tasks: SPEC.tasks,
      deps: [{ predecessorId: 't3', successorId: 't1' }],
    };
    const { result } = await setup(CYCLE);
    const t1 = useProjectStore.getState().schedule?.byId.t1;
    act(() => {
      result.current.beginLinkDrag(t1!, pointer(200, 16));
    });
    act(() => {
      fireMove(300, 80);
    });
    act(() => {
      fireUp(300, 80);
    });
    let error: string | null = null;
    act(() => {
      error = result.current.confirmLink('FS', 0);
    });
    expect(error).toContain('环');
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(1);
    expect(result.current.pendingLink).not.toBeNull(); // 弹层保留供改类型重试
  });

  it('悬停摘要行/自身行 targetId 为 null；无目标松手取消且不写库', async () => {
    const WITH_SUMMARY: SeedProjectSpec = {
      startDate: '2026-01-05',
      tasks: [
        { id: 's1', name: '阶段', parentId: null, order: 0 },
        { id: 't1', name: '需求分析', parentId: 's1', order: 0, duration: 5 },
        { id: 't2', name: '方案设计', parentId: 's1', order: 1, duration: 3 },
      ],
    };
    const { result } = await setup(WITH_SUMMARY);
    const t1 = useProjectStore.getState().schedule?.byId.t1;
    act(() => {
      result.current.beginLinkDrag(t1!, pointer(200, 32));
    });
    act(() => {
      fireMove(300, 0); // 行 0 = 摘要 s1
    });
    expect(result.current.linkDrag?.targetId).toBeNull();
    act(() => {
      fireMove(300, 32); // 行 1 = 自身 t1
    });
    expect(result.current.linkDrag?.targetId).toBeNull();
    act(() => {
      fireUp(300, 32);
    });
    expect(result.current.pendingLink).toBeNull();
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(0);
    expect(useProjectStore.getState().history.undo).toHaveLength(0);
  });

  it('cancelLink 关闭弹层；重复依赖确认返回原因', async () => {
    const DUP: SeedProjectSpec = {
      startDate: '2026-01-05',
      tasks: SPEC.tasks,
      deps: [{ predecessorId: 't1', successorId: 't3' }],
    };
    const { result } = await setup(DUP);
    const t1 = useProjectStore.getState().schedule?.byId.t1;
    act(() => {
      result.current.beginLinkDrag(t1!, pointer(200, 16));
    });
    act(() => {
      fireMove(300, 48); // 行 1 = t2（合法目标）
    });
    act(() => {
      fireUp(300, 48);
    });
    expect(result.current.pendingLink?.targetId).toBe('t2');
    act(() => {
      result.current.cancelLink();
    });
    expect(result.current.pendingLink).toBeNull();
    expect(useProjectStore.getState().history.undo).toHaveLength(0);
    // 再次拖到 t3（已有 t1→t3）→ 确认报重复
    act(() => {
      result.current.beginLinkDrag(t1!, pointer(200, 16));
    });
    act(() => {
      fireMove(300, 80);
    });
    act(() => {
      fireUp(300, 80);
    });
    let error: string | null = null;
    act(() => {
      error = result.current.confirmLink('SS', 2);
    });
    expect(error).toContain('已存在');
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(1);
  });

  it('摘要任务不能作为拖出端（beginLinkDrag 忽略）', async () => {
    const WITH_SUMMARY: SeedProjectSpec = {
      startDate: '2026-01-05',
      tasks: [
        { id: 's1', name: '阶段', parentId: null, order: 0 },
        { id: 't1', name: '编码', parentId: 's1', order: 0, duration: 3 },
      ],
    };
    const { result } = await setup(WITH_SUMMARY);
    const s1 = useProjectStore.getState().schedule?.byId.s1;
    act(() => {
      result.current.beginLinkDrag(s1!, pointer(200, 0));
    });
    expect(result.current.linkDrag).toBeNull();
  });
});
