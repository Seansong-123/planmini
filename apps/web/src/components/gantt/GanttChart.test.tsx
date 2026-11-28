/**
 * 甘特图集成测试（12.5 M4 / 14.6 验收）。
 * 标准算例（主文档 4.8）作为数据基线：日期 → 坐标、四种缩放、
 * 折叠联动、左右滚动同步、缩放锚点日期不跳。
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { RefObject } from 'react';
import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { seedAndLoad, type SeedProjectSpec } from '../../test-helpers/projects';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests, useUiStore } from '../../store/uiStore';
import { WbsEditor } from '../wbs/WbsEditor';
import { GanttChart } from './GanttChart';
import { buildTimeline, dateForX, viewportRange, xForDate } from './timeline';
import { COLOR_LINK_CRITICAL, COLOR_LINK_NORMAL } from './ganttConstants';

/** 标准算例：2026-01-05 起，2026-02-09 完成（主文档 4.8） */
const STANDARD: SeedProjectSpec = {
  startDate: '2026-01-05',
  tasks: [
    { id: 't1', name: '需求分析', duration: 5 },
    { id: 't2', name: '方案设计', duration: 3 },
    { id: 't3', name: '开发', duration: 10 },
    { id: 't4', name: '测试', duration: 5 },
    { id: 't5', name: '上线', type: 'milestone', duration: 0 },
    { id: 't6', name: '培训材料', duration: 4 },
  ],
  deps: [
    { predecessorId: 't1', successorId: 't2' },
    { predecessorId: 't2', successorId: 't3' },
    { predecessorId: 't3', successorId: 't4', lag: 2 },
    { predecessorId: 't4', successorId: 't5' },
    { predecessorId: 't3', successorId: 't6', type: 'SS', lag: 5 },
  ],
};

const VIEW = viewportRange('2026-01-05', '2026-02-09');
const RGB_CRITICAL = 'rgb(229, 72, 77)';
const RGB_NORMAL = 'rgb(47, 107, 255)';

beforeEach(() => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  await projectRepository.database.projects.clear();
});

function stubScroll(el: HTMLElement): { get: () => number; set: (v: number) => void } {
  let value = 0;
  Object.defineProperty(el, 'scrollTop', {
    configurable: true,
    get: () => value,
    set: (next: number) => {
      value = next;
      fireEvent.scroll(el);
    },
  });
  return {
    get: () => value,
    set: (next: number) => {
      value = next;
    },
  };
}

function stubScrollLeft(el: HTMLElement, initial: number): { get: () => number } {
  let value = initial;
  Object.defineProperty(el, 'scrollLeft', {
    configurable: true,
    get: () => value,
    set: (next: number) => {
      value = next;
    },
  });
  return { get: () => value };
}

describe('GanttChart 标准算例渲染（M4-2/M4-3）', () => {
  it('滚动容器可键盘聚焦（tabIndex=0，axe scrollable-region-focusable，M7-4 回归）', async () => {
    await seedAndLoad(STANDARD);
    render(<GanttChart leftScrollRef={{ current: null }} today="2026-01-15" />);
    const scroll = await screen.findByTestId('gantt-scroll');
    expect(scroll.getAttribute('tabindex')).toBe('0');
    expect(scroll.getAttribute('aria-label')).toBe('甘特图');
  });

  it('关键任务红条、非关键蓝条、里程碑菱形、依赖箭头着色正确', async () => {
    await seedAndLoad(STANDARD);
    render(<GanttChart leftScrollRef={{ current: null }} today="2026-01-15" />);
    // 等待 schedule 加载
    await screen.findByTestId('gantt-bar-t1');
    expect(screen.getByTestId('gantt-bar-t1').style.backgroundColor).toBe(RGB_CRITICAL);
    expect(screen.getByTestId('gantt-bar-t6').style.backgroundColor).toBe(RGB_NORMAL);
    expect(screen.getByTestId('gantt-milestone-t5')).toBeTruthy();
    expect(screen.getByTestId('gantt-link-d1').getAttribute('stroke')).toBe(COLOR_LINK_CRITICAL);
    // d5: t3(关键) → t6(非关键) → 普通灰
    expect(screen.getByTestId('gantt-link-d5').getAttribute('stroke')).toBe(COLOR_LINK_NORMAL);
    expect(screen.getByTestId('gantt-today-line')).toBeTruthy();
    expect(screen.getByTestId('gantt-header')).toBeTruthy();
  });

  it('点击甘特行同步选中（与左侧 store 选中态一致）', async () => {
    await seedAndLoad(STANDARD);
    render(<GanttChart leftScrollRef={{ current: null }} today="2026-01-15" />);
    await screen.findByTestId('gantt-row-3');
    fireEvent.click(screen.getByTestId('gantt-row-3'));
    expect(useProjectStore.getState().selectedTaskId).toBe('t3');
  });

  it('图例包含普通任务/关键任务/里程碑/摘要/近关键（浮时≤N，阈值联动，D-84）', async () => {
    await seedAndLoad(STANDARD);
    render(<GanttChart leftScrollRef={{ current: null }} today="2026-01-15" />);
    await screen.findByTestId('gantt-legend');
    expect(screen.getByTestId('gantt-legend-normal').textContent).toContain('普通任务');
    expect(screen.getByTestId('gantt-legend-critical').textContent).toContain('关键任务');
    expect(screen.getByTestId('gantt-legend-milestone').textContent).toContain('里程碑');
    expect(screen.getByTestId('gantt-legend-summary').textContent).toContain('摘要');
    // 近关键图例：默认阈值 5，标注当前阈值
    expect(screen.getByTestId('gantt-legend-near-critical').textContent).toContain(
      '近关键（浮时≤5）',
    );
    // 阈值修改即时反映到图例文案
    act(() => useUiStore.getState().setNearCriticalThreshold(6));
    expect(screen.getByTestId('gantt-legend-near-critical').textContent).toContain(
      '近关键（浮时≤6）',
    );
  });
});

describe('GanttChart 四种缩放（M4-1 验收：x 坐标误差 ≤1px）', () => {
  const EXPECTED_T1 = {
    day: { left: 7 * 32, width: 5 * 32 },
    week: { left: 7 * 8, width: 5 * 8 },
    month: { left: 40 + (4 * 40) / 31, width: (5 * 40) / 31 },
    quarter: { left: 32 + (4 * 32) / 90, width: (5 * 32) / 90 },
  } as const;

  it.each(['day', 'week', 'month', 'quarter'] as const)(
    '%s 缩放：任务条 t1 左缘与宽度按公式对齐',
    async (zoom) => {
      await seedAndLoad(STANDARD);
      render(<GanttChart leftScrollRef={{ current: null }} today="2026-01-15" />);
      await screen.findByTestId('gantt-bar-t1');
      act(() => {
        useUiStore.getState().setZoomLevel(zoom);
      });
      const bar = screen.getByTestId('gantt-bar-t1');
      const expected = EXPECTED_T1[zoom];
      expect(Math.abs(parseFloat(bar.style.left) - expected.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(parseFloat(bar.style.width) - expected.width)).toBeLessThanOrEqual(1);
    },
  );
});

describe('GanttChart 折叠联动与滚动同步（M4-4）', () => {
  const SUMMARY_SPEC: SeedProjectSpec = {
    startDate: '2026-01-05',
    tasks: [
      { id: 'g', name: '阶段一' },
      { id: 'a', parentId: 'g', name: '需求分析', duration: 5 },
      { id: 'b', parentId: 'g', name: '方案设计', duration: 3 },
      { id: 'c', name: '独立任务', duration: 2 },
    ],
    deps: [{ predecessorId: 'a', successorId: 'b' }],
  };

  function renderBothPanels(): RefObject<HTMLDivElement | null> {
    const leftRef: RefObject<HTMLDivElement> = { current: null };
    render(
      <div style={{ display: 'flex', height: 400 }}>
        <WbsEditor scrollRef={leftRef} />
        <GanttChart leftScrollRef={leftRef} today="2026-01-15" />
      </div>,
    );
    return leftRef;
  }

  it('折叠摘要：左右两侧行同步隐藏且行数一致', async () => {
    await seedAndLoad(SUMMARY_SPEC);
    renderBothPanels();
    await screen.findByTestId('gantt-row-1.1');
    const wbsRows = () => screen.getAllByTestId(/^wbs-row-/).length;
    const ganttRows = () => screen.getAllByTestId(/^gantt-row-/).length;
    expect(wbsRows()).toBe(4);
    expect(ganttRows()).toBe(4);
    act(() => {
      useProjectStore.getState().toggleCollapse('g');
    });
    await waitFor(() => {
      expect(screen.queryByTestId('gantt-row-1.1')).toBeNull();
      expect(screen.queryByTestId('wbs-row-1.1')).toBeNull();
    });
    expect(wbsRows()).toBe(2);
    expect(ganttRows()).toBe(2);
    // 摘要行本身保留
    expect(screen.getByTestId('gantt-row-1')).toBeTruthy();
  });

  it('左滚 → 右同步；右滚 → 左同步（scrollTop 误差 ≤1px）', async () => {
    await seedAndLoad(SUMMARY_SPEC);
    renderBothPanels();
    await screen.findByTestId('gantt-row-1.1');
    const wbsScroll = screen.getByTestId('wbs-scroll');
    const ganttScroll = screen.getByTestId('gantt-scroll');
    const wbsTop = stubScroll(wbsScroll);
    const ganttTop = stubScroll(ganttScroll);
    wbsTop.set(120);
    fireEvent.scroll(wbsScroll);
    await waitFor(() => expect(ganttTop.get()).toBe(120));
    ganttTop.set(200);
    fireEvent.scroll(ganttScroll);
    await waitFor(() => expect(wbsTop.get()).toBe(200));
  });
});

describe('GanttChart 缩放锚点（Ctrl+滚轮日期不跳）', () => {
  it('Ctrl+滚轮以鼠标位置为锚：缩放前后鼠标下的日期一致', async () => {
    await seedAndLoad(STANDARD);
    render(<GanttChart leftScrollRef={{ current: null }} today="2026-01-15" />);
    await screen.findByTestId('gantt-bar-t1');
    const ganttScroll = screen.getByTestId('gantt-scroll');
    const scrollTopStub = stubScroll(ganttScroll);
    void scrollTopStub;
    const scrollLeftStub = stubScrollLeft(ganttScroll, 80);
    ganttScroll.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 1024,
        bottom: 512,
        width: 1024,
        height: 512,
        x: 0,
        y: 0,
        toJSON: () => undefined,
      }) as DOMRect;

    act(() => {
      useUiStore.getState().setZoomLevel('week');
    });
    fireEvent.wheel(ganttScroll, { ctrlKey: true, deltaY: -100, clientX: 212, clientY: 10 });

    expect(useUiStore.getState().zoomLevel).toBe('day');
    // 期望值独立按公式重算：锚点日期 = 周缩放下 x=212 处的日期
    const weekT = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'week');
    const dayT = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');
    const anchorDate = dateForX(weekT, 212);
    expect(scrollLeftStub.get()).toBe(Math.max(0, xForDate(dayT, anchorDate) - 212));
  });

  it('工具栏缩放按钮以视口中心为锚（中心日期不跳）', async () => {
    await seedAndLoad(STANDARD);
    const leftRef: RefObject<HTMLDivElement> = { current: null };
    render(
      <div style={{ display: 'flex', height: 400 }}>
        <WbsEditor scrollRef={leftRef} />
        <GanttChart leftScrollRef={leftRef} today="2026-01-15" />
      </div>,
    );
    await screen.findByTestId('gantt-bar-t1');
    const ganttScroll = screen.getByTestId('gantt-scroll');
    const scrollLeftStub = stubScrollLeft(ganttScroll, 2000);
    fireEvent.click(screen.getByTestId('toolbar-zoom-week'));
    expect(useUiStore.getState().zoomLevel).toBe('week');
    // 期望值独立按公式重算：中心日期 = 日缩放下 x=2000+512 处的日期
    const dayT = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');
    const weekT = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'week');
    const centerDate = dateForX(dayT, 2000 + 1024 / 2);
    await waitFor(() => {
      expect(scrollLeftStub.get()).toBe(Math.max(0, xForDate(weekT, centerDate) - 1024 / 2));
    });
  });
});

describe('GanttChart 拖拽移动集成（M5-2）', () => {
  it('条上按下 → window move/up：写 SNET、tooltip 显示新开始、一次历史', async () => {
    await seedAndLoad(STANDARD);
    render(<GanttChart leftScrollRef={{ current: null }} today="2026-01-15" />);
    await screen.findByTestId('gantt-bar-t2');
    const bar = screen.getByTestId('gantt-bar-t2');
    fireEvent(bar, new MouseEvent('pointerdown', { clientX: 100, bubbles: true }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 100 + 5 * 32, bubbles: true }));
    expect(screen.getByTestId('gantt-drag-tooltip').textContent).toContain('2026-01-19');
    fireEvent(window, new MouseEvent('pointerup', { clientX: 100 + 5 * 32, bubbles: true }));
    const store = useProjectStore.getState();
    const written = store.project?.tasks.find((t) => t.id === 't2');
    expect(written?.constraint).toEqual({ type: 'SNET', date: '2026-01-19' });
    expect(store.history.undo).toHaveLength(1);
    expect(screen.queryByTestId('gantt-drag-tooltip')).toBeNull();
  });

  it('拖右端热区改工期：+4 日历日 → 工期 7', async () => {
    await seedAndLoad(STANDARD);
    render(<GanttChart leftScrollRef={{ current: null }} today="2026-01-15" />);
    await screen.findByTestId('gantt-bar-t1');
    const resize = screen.getByTestId('gantt-hot-resize-t1');
    fireEvent(resize, new MouseEvent('pointerdown', { clientX: 500, bubbles: true }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 500 + 4 * 32, bubbles: true }));
    fireEvent(window, new MouseEvent('pointerup', { clientX: 500 + 4 * 32, bubbles: true }));
    const store = useProjectStore.getState();
    expect(store.project?.tasks.find((t) => t.id === 't1')?.duration).toBe(7);
    expect(store.history.undo[0]?.label).toBe('调整工期');
  });

  it('拖进度填充右缘：tooltip 显示 NN%，松手一次提交 + 撤销恢复（D-76）', async () => {
    await seedAndLoad(STANDARD);
    render(<GanttChart leftScrollRef={{ current: null }} today="2026-01-15" />);
    await screen.findByTestId('gantt-bar-t1');
    // jsdom 无布局：给条元素桩一个矩形（左缘 100、宽 160 = 01-05..01-09 5 天 × 32px）
    const bar = screen.getByTestId('gantt-bar-t1');
    bar.getBoundingClientRect = () => ({ left: 100, width: 160, top: 0, height: 18 }) as DOMRect;
    const handle = screen.getByTestId('gantt-progress-handle-t1');
    fireEvent(handle, new MouseEvent('pointerdown', { clientX: 102, bubbles: true }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 100 + 80, bubbles: true }));
    // 预览态：tooltip 显示 50%，填充宽度实时变，但不写库
    expect(screen.getByTestId('gantt-drag-tooltip').textContent).toBe('50%');
    expect(screen.getByTestId('gantt-progress-t1').style.width).toBe('50%');
    expect(useProjectStore.getState().project?.tasks.find((t) => t.id === 't1')?.progress).toBe(0);
    fireEvent(window, new MouseEvent('pointerup', { clientX: 100 + 80, bubbles: true }));
    const store = useProjectStore.getState();
    expect(store.project?.tasks.find((t) => t.id === 't1')?.progress).toBe(50);
    expect(store.history.undo).toHaveLength(1);
    expect(store.history.undo[0]?.label).toBe('更新进度');
    expect(screen.queryByTestId('gantt-drag-tooltip')).toBeNull();
    act(() => {
      useProjectStore.getState().undo();
    });
    expect(useProjectStore.getState().project?.tasks.find((t) => t.id === 't1')?.progress).toBe(0);
  });
});

describe('GanttChart 拖拽建依赖与删除（M5-3）', () => {
  it('t1 连接点拖到 t3 行松手弹层 → 确认 FS+0 写入并重算', async () => {
    await seedAndLoad(STANDARD);
    render(<GanttChart leftScrollRef={{ current: null }} today="2026-01-15" />);
    await screen.findByTestId('gantt-bar-t1');
    fireEvent(
      screen.getByTestId('gantt-hot-link-out-t1'),
      new MouseEvent('pointerdown', { clientX: 500, clientY: 16, bubbles: true }),
    );
    fireEvent(window, new MouseEvent('pointermove', { clientX: 600, clientY: 80, bubbles: true }));
    expect(screen.getByTestId('gantt-link-ghost')).toBeTruthy();
    fireEvent(window, new MouseEvent('pointerup', { clientX: 600, clientY: 80, bubbles: true }));
    expect(screen.getByTestId('link-edit-popup')).toBeTruthy();
    fireEvent.change(screen.getByTestId('link-type'), { target: { value: 'SS' } });
    fireEvent.change(screen.getByTestId('link-lag'), { target: { value: '2' } });
    fireEvent.click(screen.getByTestId('link-confirm'));
    const deps = useProjectStore.getState().project?.dependencies ?? [];
    const created = deps.find((dep) => dep.predecessorId === 't1' && dep.successorId === 't3');
    expect(created?.type).toBe('SS');
    expect(created?.lag).toBe(2);
    expect(screen.queryByTestId('link-edit-popup')).toBeNull();
    expect(useProjectStore.getState().history.undo[0]?.label).toBe('创建依赖');
    // 后继重算：t3 原开始 01-15（t2 FS）→ SS+2 要求开始 = t1 开始 + 2 工作日 = 01-07，取更晚仍 01-15
    expect(useProjectStore.getState().schedule?.byId.t3?.start).toBe('2026-01-15');
  });

  it('成环（t3 拖到 t1）确认被阻止：弹层显示原因、依赖未写入', async () => {
    await seedAndLoad(STANDARD);
    render(<GanttChart leftScrollRef={{ current: null }} today="2026-01-15" />);
    await screen.findByTestId('gantt-bar-t3');
    fireEvent(
      screen.getByTestId('gantt-hot-link-out-t3'),
      new MouseEvent('pointerdown', { clientX: 500, clientY: 80, bubbles: true }),
    );
    fireEvent(window, new MouseEvent('pointermove', { clientX: 600, clientY: 16, bubbles: true }));
    fireEvent(window, new MouseEvent('pointerup', { clientX: 600, clientY: 16, bubbles: true }));
    expect(screen.getByTestId('link-edit-popup')).toBeTruthy();
    fireEvent.click(screen.getByTestId('link-confirm'));
    expect(screen.getByTestId('link-error').textContent).toContain('环');
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(5);
  });

  it('点击箭头选中 → Delete 删除依赖', async () => {
    await seedAndLoad(STANDARD);
    const leftRef: RefObject<HTMLDivElement> = { current: null };
    render(
      <div style={{ display: 'flex', height: 400 }}>
        <WbsEditor scrollRef={leftRef} />
        <GanttChart leftScrollRef={leftRef} today="2026-01-15" />
      </div>,
    );
    await screen.findByTestId('gantt-link-d1');
    const depId = useProjectStore.getState().project?.dependencies[0]?.id as string;
    fireEvent.pointerDown(screen.getByTestId(`gantt-link-hit-${depId}`));
    expect(useUiStore.getState().selectedDependencyId).toBe(depId);
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(4);
    expect(useUiStore.getState().selectedDependencyId).toBeNull();
  });
});
