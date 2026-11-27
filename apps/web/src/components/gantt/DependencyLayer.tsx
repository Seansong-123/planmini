/**
 * 依赖箭头层（主文档 6.3 第 4 层 / 6.4）。
 * 单个绝对定位 SVG 覆盖整个行区；只绘制可视行相关的箭头；
 * 箭头 6×6 SVG marker；关键路径箭头红色、普通灰色；不响应指针（M5 再加选中交互）。
 */
import type { Dependency } from '@planmini/core';
import { useMemo } from 'react';
import {
  COLOR_LINK_CRITICAL,
  COLOR_LINK_NORMAL,
  LINK_MARKER_SIZE,
  LINK_STROKE_WIDTH,
} from './ganttConstants';
import { computeLinkGeometries, type LinkEndpointBox } from './linkRouting';
import type { GanttTimeline } from './timeline';

interface DependencyLayerProps {
  timeline: GanttTimeline;
  /** 行区高度 */
  height: number;
  /** 可视行任务端点盒（key = taskId）；依赖两端都可视才绘制（主文档 6.3） */
  boxes: Map<string, LinkEndpointBox>;
  dependencies: Dependency[];
  /** 关键路径开关 */
  showCritical: boolean;
}

export function DependencyLayer({
  timeline,
  height,
  boxes,
  dependencies,
  showCritical,
}: DependencyLayerProps) {
  const geometries = useMemo(() => {
    const links = [];
    for (const dep of dependencies) {
      const from = boxes.get(dep.predecessorId);
      const to = boxes.get(dep.successorId);
      if (!from || !to) continue;
      links.push({ dep, from, to });
    }
    return computeLinkGeometries(links, showCritical);
  }, [boxes, dependencies, showCritical]);

  return (
    <svg
      data-testid="gantt-dependency-layer"
      className="pointer-events-none absolute left-0 top-0"
      width={timeline.totalWidth}
      height={height}
    >
      <defs>
        <marker
          id="gantt-arrow-normal"
          markerWidth={LINK_MARKER_SIZE}
          markerHeight={LINK_MARKER_SIZE}
          refX={5}
          refY={3}
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M0,0 L6,3 L0,6 Z" fill={COLOR_LINK_NORMAL} />
        </marker>
        <marker
          id="gantt-arrow-critical"
          markerWidth={LINK_MARKER_SIZE}
          markerHeight={LINK_MARKER_SIZE}
          refX={5}
          refY={3}
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M0,0 L6,3 L0,6 Z" fill={COLOR_LINK_CRITICAL} />
        </marker>
      </defs>
      {geometries.map((g) => (
        <polyline
          key={g.id}
          data-testid={`gantt-link-${g.id}`}
          data-critical={g.critical ? 'true' : undefined}
          points={g.points}
          fill="none"
          stroke={g.critical ? COLOR_LINK_CRITICAL : COLOR_LINK_NORMAL}
          strokeWidth={LINK_STROKE_WIDTH}
          markerEnd={`url(#${g.critical ? 'gantt-arrow-critical' : 'gantt-arrow-normal'})`}
        />
      ))}
    </svg>
  );
}
