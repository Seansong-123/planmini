/**
 * 依赖箭头层测试（12.5 M4-3：箭头端点、关键路径红色、只画可视行相关箭头）。
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Dependency } from '@planmini/core';
import { buildTimeline, viewportRange } from './timeline';
import { DependencyLayer } from './DependencyLayer';
import type { LinkEndpointBox } from './linkRouting';

const VIEW = viewportRange('2026-01-05', '2026-02-09');
const timeline = buildTimeline(VIEW.viewStart, VIEW.viewEnd, 'day');

/** SVG 属性色不经 jsdom 规范化，直接用十六进制常量断言 */
const HEX_CRITICAL = '#E5484D';
const HEX_NORMAL = '#9CA3AF';

function box(startX: number, endX: number, midY: number, isCritical: boolean): LinkEndpointBox {
  return { startX, endX, midY, isCritical };
}

function dep(id: string, pred: string, succ: string, type: Dependency['type'] = 'FS'): Dependency {
  return { id, predecessorId: pred, successorId: succ, type, lag: 0 };
}

function setup(deps: Dependency[], showCritical = true): void {
  const boxes = new Map<string, LinkEndpointBox>([
    ['a', box(100, 200, 16, true)],
    ['b', box(300, 400, 48, true)],
    ['c', box(100, 200, 80, false)],
  ]);
  render(
    <DependencyLayer
      timeline={timeline}
      height={160}
      boxes={boxes}
      dependencies={deps}
      showCritical={showCritical}
    />,
  );
}

describe('DependencyLayer', () => {
  it('FS 箭头端点按公式计算（前驱右端 → 后继左端，右出 16px）', () => {
    setup([dep('d1', 'a', 'b')]);
    const link = screen.getByTestId('gantt-link-d1');
    expect(link.getAttribute('points')).toBe('200,16 216,16 216,48 300,48');
  });

  it('关键路径箭头红色 marker；普通箭头灰色', () => {
    setup([dep('d1', 'a', 'b'), dep('d2', 'a', 'c')]);
    expect(screen.getByTestId('gantt-link-d1').getAttribute('stroke')).toBe(HEX_CRITICAL);
    expect(screen.getByTestId('gantt-link-d1').getAttribute('marker-end')).toBe(
      'url(#gantt-arrow-critical)',
    );
    expect(screen.getByTestId('gantt-link-d2').getAttribute('stroke')).toBe(HEX_NORMAL);
    expect(screen.getByTestId('gantt-link-d2').getAttribute('marker-end')).toBe(
      'url(#gantt-arrow-normal)',
    );
  });

  it('关键路径开关关闭：两端关键也画灰色', () => {
    setup([dep('d1', 'a', 'b')], false);
    const link = screen.getByTestId('gantt-link-d1');
    expect(link.getAttribute('stroke')).toBe(HEX_NORMAL);
    expect(link.hasAttribute('data-critical')).toBe(false);
  });

  it('依赖端点不在可视行时不绘制', () => {
    setup([dep('d1', 'a', 'missing')]);
    expect(screen.queryByTestId('gantt-link-d1')).toBeNull();
    expect(screen.getByTestId('gantt-dependency-layer')).toBeTruthy();
  });

  it('SVG 覆盖整个行区：宽 = 时间轴总宽、高 = 行区高', () => {
    setup([]);
    const svg = screen.getByTestId('gantt-dependency-layer');
    expect(svg.getAttribute('width')).toBe(String(timeline.totalWidth));
    expect(svg.getAttribute('height')).toBe('160');
    expect(screen.queryByTestId('gantt-link-marker-missing')).toBeNull();
    // marker 定义存在
    expect(document.getElementById('gantt-arrow-normal')).toBeTruthy();
    expect(document.getElementById('gantt-arrow-critical')).toBeTruthy();
  });
});

describe('DependencyLayer 交互（M5-3）', () => {
  function setupInteractive(
    deps: Dependency[],
    props: {
      selectedDependencyId?: string | null;
      onSelectDependency?: (id: string) => void;
      ghostPoints?: string | null;
    },
  ): void {
    const boxes = new Map<string, LinkEndpointBox>([
      ['a', box(100, 200, 16, true)],
      ['b', box(300, 400, 48, true)],
    ]);
    render(
      <DependencyLayer
        timeline={timeline}
        height={160}
        boxes={boxes}
        dependencies={deps}
        showCritical
        {...props}
      />,
    );
  }

  it('点击命中线回调 onSelectDependency；选中箭头高亮蓝且加粗', () => {
    const selected: string[] = [];
    const first = render(
      <DependencyLayer
        timeline={timeline}
        height={160}
        boxes={
          new Map([
            ['a', box(100, 200, 16, true)],
            ['b', box(300, 400, 48, true)],
          ])
        }
        dependencies={[dep('d1', 'a', 'b')]}
        showCritical
        onSelectDependency={(id) => selected.push(id)}
      />,
    );
    fireEvent.pointerDown(screen.getByTestId('gantt-link-hit-d1'));
    expect(selected).toEqual(['d1']);
    first.unmount();
    // 重新渲染为选中态
    setupInteractive([dep('d1', 'a', 'b')], { selectedDependencyId: 'd1' });
    const link = screen.getByTestId('gantt-link-d1');
    expect(link.getAttribute('stroke')).toBe('#1D4ED8');
    expect(link.getAttribute('data-selected')).toBe('true');
    expect(link.getAttribute('stroke-width')).toBe('2.5');
  });

  it('未传 onSelectDependency 时不渲染命中线（M4 行为不变）', () => {
    setupInteractive([dep('d1', 'a', 'b')], {});
    expect(screen.queryByTestId('gantt-link-hit-d1')).toBeNull();
  });

  it('ghostPoints 渲染虚线拖拽预览', () => {
    setupInteractive([dep('d1', 'a', 'b')], { ghostPoints: '200,16 320,48' });
    const ghost = screen.getByTestId('gantt-link-ghost');
    expect(ghost.getAttribute('points')).toBe('200,16 320,48');
    expect(ghost.getAttribute('stroke-dasharray')).toBe('4 3');
  });
});
