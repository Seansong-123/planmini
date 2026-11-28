/**
 * 任务条/摘要/里程碑/进度测试（12.5 M4-2）。
 * 坐标断言用 style/SVG 属性而非像素截图（执行纪律）。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeScheduled } from '../../test-helpers/scheduled';
import { resetUiStoreForTests, useUiStore } from '../../store/uiStore';
import { buildTimeline, viewportRange } from './timeline';
import { GanttBar } from './GanttBar';
import { GanttRow } from './GanttRow';

const VIEW = viewportRange('2026-01-05', '2026-02-09');
const timeline = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');

/** jsdom 颜色规范化 */
const RGB_NORMAL = 'rgb(47, 107, 255)';
const RGB_CRITICAL = 'rgb(229, 72, 77)';
const RGB_SELECTED_BORDER = 'rgb(29, 78, 216)';
const RGB_MILESTONE = 'rgb(55, 65, 81)';
const RGB_NEAR_CRITICAL_STROKE = 'rgb(245, 158, 11)'; // #F59E0B 橙描边（D-84）

beforeEach(() => {
  resetUiStoreForTests();
});

describe('GanttBar 普通任务条', () => {
  it('颜色 #2F6BFF、圆角 3px、高 18px、x/宽与日期一致', () => {
    render(
      <GanttBar task={makeScheduled()} timeline={timeline} selected={false} criticalVisible />,
    );
    const bar = screen.getByTestId('gantt-bar-t1');
    expect(bar.style.left).toBe('224px'); // 2026-01-05 = 轴起 + 7 天 × 32
    expect(bar.style.width).toBe('160px'); // 5 个日历日（01-05..01-09）
    expect(bar.style.backgroundColor).toBe(RGB_NORMAL);
    expect(bar.style.height).toBe('18px');
    expect(bar.style.borderRadius).toBe('3px');
    expect(bar.style.top).toBe('7px');
  });

  it('关键任务 #E5484D；关键路径开关关闭时按普通色', () => {
    const critical = makeScheduled({ id: 'c1', isCritical: true });
    const { rerender } = render(
      <GanttBar task={critical} timeline={timeline} selected={false} criticalVisible />,
    );
    expect(screen.getByTestId('gantt-bar-c1').style.backgroundColor).toBe(RGB_CRITICAL);
    rerender(
      <GanttBar task={critical} timeline={timeline} selected={false} criticalVisible={false} />,
    );
    expect(screen.getByTestId('gantt-bar-c1').style.backgroundColor).toBe(RGB_NORMAL);
  });

  it('选中任务条描边 2px #1D4ED8', () => {
    render(
      <GanttBar task={makeScheduled()} timeline={timeline} selected criticalVisible={false} />,
    );
    expect(screen.getByTestId('gantt-bar-t1').style.border).toContain(RGB_SELECTED_BORDER);
    expect(screen.getByTestId('gantt-bar-t1').style.border).toContain('2px');
  });

  it('进度填充宽度 = 进度百分比', () => {
    render(
      <GanttBar
        task={makeScheduled({ progress: 40 })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
      />,
    );
    expect(screen.getByTestId('gantt-progress-t1').style.width).toBe('40%');
  });

  it('进度 0 不渲染填充层', () => {
    render(
      <GanttBar
        task={makeScheduled()}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
      />,
    );
    expect(screen.queryByTestId('gantt-progress-t1')).toBeNull();
  });
});

describe('GanttBar 任务名称标签（需求变更 3 / D-69）', () => {
  const monthTimeline = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'month');

  it('宽条内显示任务名称，白字 ≤11px，pointer-events 不挡热区', () => {
    render(
      <GanttBar
        task={makeScheduled({ name: '需求分析' })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
      />,
    );
    const label = screen.getByTestId('gantt-bar-label-t1');
    expect(label.textContent).toBe('需求分析');
    expect(label.className).toContain('text-white');
    expect(label.className).toContain('text-[11px]');
    expect(label.className).toContain('pointer-events-none');
  });

  it('极窄条（月缩放 <3 字符）名称外移条右侧，深灰小字', () => {
    render(
      <GanttBar
        task={makeScheduled({ name: '需求分析' })}
        timeline={monthTimeline}
        selected={false}
        criticalVisible={false}
      />,
    );
    const label = screen.getByTestId('gantt-bar-label-t1');
    expect(label.textContent).toBe('需求分析');
    expect(label.className).not.toContain('text-white');
    expect(label.className).toContain('text-slate-600');
    const bar = screen.getByTestId('gantt-bar-t1');
    // 外移标签 left = 条右缘 + 间距，不再叠在条内
    expect(parseFloat(label.style.left)).toBeGreaterThan(parseFloat(bar.style.left));
  });

  it('日缩放 1 天任务条（32px < 36px）同样外移', () => {
    render(
      <GanttBar
        task={makeScheduled({
          id: 'short',
          duration: 1,
          start: '2026-01-05',
          finish: '2026-01-05',
        })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
      />,
    );
    const label = screen.getByTestId('gantt-bar-label-short');
    expect(label.className).toContain('text-slate-600');
  });

  it('里程碑任务名显示菱形右侧深灰小字', () => {
    render(
      <GanttBar
        task={makeScheduled({
          id: 'm1',
          name: '上线里程碑',
          type: 'milestone',
          duration: 0,
          start: '2026-02-09',
          finish: '2026-02-09',
        })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
      />,
    );
    const label = screen.getByTestId('gantt-bar-label-m1');
    expect(label.textContent).toBe('上线里程碑');
    expect(label.className).toContain('text-slate-600');
    const diamond = screen.getByTestId('gantt-milestone-m1');
    expect(parseFloat(label.style.left)).toBeGreaterThan(parseFloat(diamond.style.left));
  });

  it('摘要括号条不渲染名称标签（保持现状）', () => {
    render(
      <GanttBar
        task={makeScheduled({ id: 's1', name: '阶段', isSummary: true })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
      />,
    );
    expect(screen.queryByTestId('gantt-bar-label-s1')).toBeNull();
  });
});

describe('GanttBar flagged 星标（需求变更 2 / D-68）', () => {
  it('flagged 任务条叠加橙色★，未标记不渲染', () => {
    const { rerender } = render(
      <GanttBar
        task={makeScheduled({ flagged: true })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
      />,
    );
    const star = screen.getByTestId('gantt-flag-t1');
    expect(star.textContent).toBe('★');
    // 条色语义不变：flagged 非关键仍是普通蓝
    expect(screen.getByTestId('gantt-bar-t1').style.backgroundColor).toBe(RGB_NORMAL);
    rerender(
      <GanttBar
        task={makeScheduled()}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
      />,
    );
    expect(screen.queryByTestId('gantt-flag-t1')).toBeNull();
  });

  it('flagged 关键任务条仍为红色，星标叠加', () => {
    render(
      <GanttBar
        task={makeScheduled({ id: 'c1', isCritical: true, flagged: true })}
        timeline={timeline}
        selected={false}
        criticalVisible
      />,
    );
    expect(screen.getByTestId('gantt-bar-c1').style.backgroundColor).toBe(RGB_CRITICAL);
    expect(screen.getByTestId('gantt-flag-c1')).toBeTruthy();
  });

  it('flagged 里程碑叠加★；摘要括号条不渲染星标', () => {
    const { rerender } = render(
      <GanttBar
        task={makeScheduled({ id: 'm1', type: 'milestone', duration: 0, flagged: true })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
      />,
    );
    expect(screen.getByTestId('gantt-flag-m1')).toBeTruthy();
    rerender(
      <GanttBar
        task={makeScheduled({ id: 's1', isSummary: true, flagged: true })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
      />,
    );
    expect(screen.queryByTestId('gantt-flag-s1')).toBeNull();
  });
});

describe('GanttBar 摘要括号条', () => {
  it('黑色括号形：高 8px、含顶线与两端向下三角', () => {
    const summary = makeScheduled({
      id: 's1',
      isSummary: true,
      start: '2026-01-05',
      finish: '2026-01-14',
    });
    render(
      <GanttBar task={summary} timeline={timeline} selected={false} criticalVisible={false} />,
    );
    const bar = screen.getByTestId('gantt-bar-s1');
    expect(bar.style.height).toBe('8px');
    expect(bar.style.top).toBe('12px');
    expect(bar.style.left).toBe('224px');
    expect(bar.style.width).toBe('320px'); // 01-05..01-14 = 10 个日历日
    // 三角：borderTop 有色 + 左右透明 → 向下小三角
    const triangles = Array.from(bar.children) as HTMLElement[];
    expect(triangles.length).toBe(3);
    expect(triangles[0]!.style.backgroundColor).toBe('rgb(17, 24, 39)');
    expect(triangles[1]!.style.borderTop).toContain('6px solid');
    expect(triangles[1]!.style.borderLeft).toContain('transparent');
    expect(triangles[2]!.style.borderRight).toContain('transparent');
  });
});

describe('GanttBar 里程碑菱形', () => {
  it('18×18、旋转 45°、普通深灰 / 关键红', () => {
    const { rerender } = render(
      <GanttBar
        task={makeScheduled({
          id: 'm1',
          type: 'milestone',
          duration: 0,
          start: '2026-02-09',
          finish: '2026-02-09',
        })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
      />,
    );
    const diamond = screen.getByTestId('gantt-milestone-m1');
    expect(diamond.style.width).toBe('18px');
    expect(diamond.style.height).toBe('18px');
    expect(diamond.style.transform).toBe('rotate(45deg)');
    expect(diamond.style.backgroundColor).toBe(RGB_MILESTONE);
    // 2026-02-09 中心 = 轴起 + 42 天 × 32 + 16
    expect(diamond.style.left).toBe(`${42 * 32 + 16 - 9}px`);
    rerender(
      <GanttBar
        task={makeScheduled({
          id: 'm2',
          type: 'milestone',
          duration: 0,
          start: '2026-02-09',
          finish: '2026-02-09',
          isCritical: true,
        })}
        timeline={timeline}
        selected={false}
        criticalVisible
      />,
    );
    expect(screen.getByTestId('gantt-milestone-m2').style.backgroundColor).toBe(RGB_CRITICAL);
  });

  it('里程碑选中描边', () => {
    render(
      <GanttBar
        task={makeScheduled({ id: 'm3', type: 'milestone', duration: 0 })}
        timeline={timeline}
        selected
        criticalVisible={false}
      />,
    );
    expect(screen.getByTestId('gantt-milestone-m3').style.border).toContain(RGB_SELECTED_BORDER);
  });
});

describe('GanttRow 行容器', () => {
  it('行高 32px；选中背景 #EAF0FF；点击回调 taskId', () => {
    let clicked: string | null = null;
    const { rerender } = render(
      <GanttRow
        task={makeScheduled()}
        selected={false}
        timeline={timeline}
        criticalVisible={false}
        style={{ transform: 'translateY(0px)' }}
        onSelect={(id) => {
          clicked = id;
        }}
        onOpenDetail={() => undefined}
      />,
    );
    const row = screen.getByTestId('gantt-row-1');
    expect(row.style.height).toBe('32px');
    row.click();
    expect(clicked).toBe('t1');
    rerender(
      <GanttRow
        task={makeScheduled()}
        selected
        timeline={timeline}
        criticalVisible={false}
        style={{ transform: 'translateY(0px)' }}
        onSelect={() => undefined}
        onOpenDetail={() => undefined}
      />,
    );
    const selectedRow = screen.getByTestId('gantt-row-1') as HTMLElement;
    // #EAF0FF → rgb(234, 240, 255)
    expect(selectedRow.style.backgroundColor).toBe('rgb(234, 240, 255)');
  });
});

describe('GanttBar 拖拽预览与热区（M5-2）', () => {
  const mouseDown = (el: Element, clientX: number): void => {
    fireEvent(el, new MouseEvent('pointerdown', { clientX, bubbles: true }));
  };

  it('move 预览：transform translateX = deltaDays × pxPerDay，不改动 left', () => {
    render(
      <GanttBar
        task={makeScheduled()}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        dragPreview={{ taskId: 't1', mode: 'move', deltaDays: 3 }}
      />,
    );
    const bar = screen.getByTestId('gantt-bar-t1');
    expect(bar.style.transform).toBe('translateX(96px)');
    expect(bar.style.left).toBe('224px');
  });

  it('resize 预览：宽度 = 原宽 + deltaDays × pxPerDay', () => {
    render(
      <GanttBar
        task={makeScheduled()}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        dragPreview={{ taskId: 't1', mode: 'resize', deltaDays: 2 }}
      />,
    );
    expect(screen.getByTestId('gantt-bar-t1').style.width).toBe('224px');
  });

  it('无预览时无 transform；其他任务的预览不影响本条', () => {
    render(
      <GanttBar
        task={makeScheduled()}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        dragPreview={{ taskId: 'other', mode: 'move', deltaDays: 5 }}
      />,
    );
    expect(screen.getByTestId('gantt-bar-t1').style.transform).toBe('');
  });

  it('叶子任务渲染左右热区；按下右端热区回调 resize、主体回调 body', () => {
    const pressed: string[] = [];
    render(
      <GanttBar
        task={makeScheduled()}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        onBarPointerDown={(_task, zone) => pressed.push(zone)}
      />,
    );
    const bar = screen.getByTestId('gantt-bar-t1');
    mouseDown(bar, 0);
    expect(pressed).toEqual(['body']);
    mouseDown(screen.getByTestId('gantt-hot-resize-t1'), 0);
    expect(pressed).toEqual(['body', 'resize']);
    mouseDown(screen.getByTestId('gantt-hot-link-in-t1'), 0);
    expect(pressed).toEqual(['body', 'resize', 'body']);
  });

  it('摘要不渲染热区；里程碑整体按下为 body', () => {
    const pressed: string[] = [];
    const { rerender } = render(
      <GanttBar
        task={makeScheduled({ id: 's1', isSummary: true })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        onBarPointerDown={(_task, zone) => pressed.push(zone)}
      />,
    );
    expect(screen.queryByTestId('gantt-hot-resize-s1')).toBeNull();
    rerender(
      <GanttBar
        task={makeScheduled({ id: 'm1', type: 'milestone', duration: 0 })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        onBarPointerDown={(_task, zone) => pressed.push(zone)}
      />,
    );
    mouseDown(screen.getByTestId('gantt-milestone-m1'), 0);
    expect(pressed).toEqual(['body']);
  });
});

describe('GanttBar 进度拖拽热区（D-76）', () => {
  /** 标准条：left 224、宽 160（01-05..01-09，5 天 × 32px） */
  const BAR_WIDTH = 160;
  const mouseDown = (el: Element, clientX: number): void => {
    fireEvent(el, new MouseEvent('pointerdown', { clientX, bubbles: true }));
  };

  it('中间进度：热区居填充右缘 ±5px，cursor col-resize，hover 手柄线装饰', () => {
    render(
      <GanttBar
        task={makeScheduled({ progress: 40 })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        onBarPointerDown={() => undefined}
      />,
    );
    const handle = screen.getByTestId('gantt-progress-handle-t1');
    // 40%：edge = 64 → 热区 [59, 69]
    expect(handle.style.left).toBe('59px');
    expect(handle.style.width).toBe('10px');
    expect(handle.style.cursor).toBe('col-resize');
    expect(handle.className).toContain('group');
    const line = handle.firstElementChild as HTMLElement;
    expect(line.className).toContain('pointer-events-none');
    expect(line.className).toContain('group-hover:opacity-100');
    // 手柄线标示填充右缘：line 中心（条坐标）= zone 左缘 + line 偏移 + 1 = 64
    expect(parseFloat(handle.style.left) + parseFloat(line.style.left) + 1).toBe(64);
  });

  it('进度 0%：热区退化为条左端 5px（从左端拖出即 >0）', () => {
    render(
      <GanttBar
        task={makeScheduled()}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        onBarPointerDown={() => undefined}
      />,
    );
    const handle = screen.getByTestId('gantt-progress-handle-t1');
    expect(handle.style.left).toBe('0px');
    expect(handle.style.width).toBe('5px');
  });

  it('进度 100%：右端 0–6px 仍归工期热区（几何不重叠），进度从填充内侧右 6–10px 进入', () => {
    const pressed: string[] = [];
    render(
      <GanttBar
        task={makeScheduled({ progress: 100 })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        onBarPointerDown={(_task, zone) => pressed.push(zone)}
      />,
    );
    const handle = screen.getByTestId('gantt-progress-handle-t1');
    // 热区 [150, 154] = 右 6–10px，填充内侧；右界 = 条宽-6，与工期热区（右 0–6px）不重叠
    expect(handle.style.left).toBe('150px');
    expect(handle.style.width).toBe('4px');
    expect(parseFloat(handle.style.left) + parseFloat(handle.style.width)).toBe(BAR_WIDTH - 6);
    const resize = screen.getByTestId('gantt-hot-resize-t1');
    expect(resize.style.width).toBe('6px');
    // 右端按下仍是工期热区；内侧按下是进度热区
    mouseDown(resize, 0);
    mouseDown(handle, 0);
    expect(pressed).toEqual(['resize', 'progress']);
  });

  it('摘要与里程碑不渲染进度热区', () => {
    const { rerender } = render(
      <GanttBar
        task={makeScheduled({ id: 's1', isSummary: true })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        onBarPointerDown={() => undefined}
      />,
    );
    expect(screen.queryByTestId('gantt-progress-handle-s1')).toBeNull();
    rerender(
      <GanttBar
        task={makeScheduled({ id: 'm1', type: 'milestone', duration: 0 })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        onBarPointerDown={() => undefined}
      />,
    );
    expect(screen.queryByTestId('gantt-progress-handle-m1')).toBeNull();
  });

  it('progress 预览：填充宽度实时变，条位置/宽度不动，无 fill 时 0% 隐藏填充层', () => {
    const { rerender } = render(
      <GanttBar
        task={makeScheduled({ progress: 40 })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        dragPreview={{ taskId: 't1', mode: 'progress', deltaDays: 0, progress: 60 }}
      />,
    );
    expect(screen.getByTestId('gantt-progress-t1').style.width).toBe('60%');
    const bar = screen.getByTestId('gantt-bar-t1');
    expect(bar.style.width).toBe('160px');
    expect(bar.style.transform).toBe('');
    rerender(
      <GanttBar
        task={makeScheduled({ progress: 40 })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        dragPreview={{ taskId: 't1', mode: 'progress', deltaDays: 0, progress: 0 }}
      />,
    );
    expect(screen.queryByTestId('gantt-progress-t1')).toBeNull();
    // 其他任务的进度预览不影响本条
    rerender(
      <GanttBar
        task={makeScheduled({ progress: 40 })}
        timeline={timeline}
        selected={false}
        criticalVisible={false}
        dragPreview={{ taskId: 'other', mode: 'progress', deltaDays: 0, progress: 90 }}
      />,
    );
    expect(screen.getByTestId('gantt-progress-t1').style.width).toBe('40%');
  });
});

describe('GanttBar 近关键橙描边（D-84 追加）', () => {
  /** 近关键 = 非关键且 0 < totalFloat ≤ 阈值（默认 5，uiStore 可改即时生效） */
  it('非关键且浮时 ≤ 阈值：任务条渲染橙描边标记（1.5px #F59E0B）', () => {
    render(
      <GanttBar
        task={makeScheduled({ id: 'nc1', totalFloat: 3 })}
        timeline={timeline}
        selected={false}
        criticalVisible
      />,
    );
    const marker = screen.getByTestId('near-critical-marker-nc1');
    expect(marker.style.border).toContain('1.5px');
    expect(marker.style.border).toContain(RGB_NEAR_CRITICAL_STROKE);
    // 标记是装饰层，不截获拖拽热区
    expect(marker.className).toContain('pointer-events-none');
  });

  it('关键任务（float=0）与浮时 > 阈值的任务不渲染橙描边', () => {
    const { unmount } = render(
      <GanttBar
        task={makeScheduled({ id: 'c9', totalFloat: 0, isCritical: true })}
        timeline={timeline}
        selected={false}
        criticalVisible
      />,
    );
    expect(screen.queryByTestId('near-critical-marker-c9')).toBeNull();
    unmount();
    render(
      <GanttBar
        task={makeScheduled({ id: 'f9', totalFloat: 9 })}
        timeline={timeline}
        selected={false}
        criticalVisible
      />,
    );
    expect(screen.queryByTestId('near-critical-marker-f9')).toBeNull();
  });

  it('阈值修改即时生效：float=6 默认不描边，阈值改 6 后描边', () => {
    const props = {
      task: makeScheduled({ id: 'f6', totalFloat: 6 }),
      timeline,
      selected: false,
      criticalVisible: true as const,
    };
    const { rerender } = render(<GanttBar {...props} />);
    expect(screen.queryByTestId('near-critical-marker-f6')).toBeNull();
    act(() => useUiStore.getState().setNearCriticalThreshold(6));
    rerender(<GanttBar {...props} />);
    expect(screen.getByTestId('near-critical-marker-f6')).toBeTruthy();
  });

  it('摘要括号条与里程碑菱形不渲染橙描边（近关键只作用于任务条）', () => {
    render(
      <GanttBar
        task={makeScheduled({
          id: 's1',
          isSummary: true,
          childIds: ['c1'],
          totalFloat: 3,
        })}
        timeline={timeline}
        selected={false}
        criticalVisible
      />,
    );
    expect(screen.queryByTestId('near-critical-marker-s1')).toBeNull();
    const { unmount } = render(
      <GanttBar
        task={makeScheduled({
          id: 'm1',
          type: 'milestone',
          duration: 0,
          totalFloat: 3,
        })}
        timeline={timeline}
        selected={false}
        criticalVisible
      />,
    );
    expect(screen.queryByTestId('near-critical-marker-m1')).toBeNull();
    unmount();
  });
});
