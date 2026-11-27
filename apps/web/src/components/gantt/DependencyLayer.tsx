/**
 * 依赖箭头层（主文档 6.3 第 4 层 / 6.4 / 12.6 M5-3）。
 * 单个绝对定位 SVG 覆盖整个行区；只绘制可视行相关的箭头；
 * 箭头 6×6 SVG marker；关键路径箭头红色、普通灰色。
 * M5-3：每条箭头带透明加宽命中线（可点击选中）；选中高亮蓝；
 * 拖拽建依赖过程中渲染虚线 ghost。
 */
import type { Dependency } from '@planmini/core';
import { useMemo } from 'react';
import {
  COLOR_BAR_SELECTED,
  COLOR_LINK_CRITICAL,
  COLOR_LINK_NORMAL,
  LINK_MARKER_SIZE,
  LINK_STROKE_WIDTH,
} from './ganttConstants';
import { computeLinkGeometries, type LinkEndpointBox, type LinkGeometry } from './linkRouting';
import type { GanttTimeline } from './timeline';

/** 命中线宽度（透明，便于点选） */
const LINK_HIT_WIDTH = 8;
const GHOST_COLOR = '#9CA3AF';

interface DependencyLayerProps {
  timeline: GanttTimeline;
  /** 行区高度 */
  height: number;
  /** 可视行任务端点盒（key = taskId）；依赖两端都可视才绘制（主文档 6.3） */
  boxes: Map<string, LinkEndpointBox>;
  dependencies: Dependency[];
  /** 关键路径开关 */
  showCritical: boolean;
  /** 当前选中的依赖 ID（M5-3，高亮） */
  selectedDependencyId?: string | null;
  /** 点击箭头选中（M5-3） */
  onSelectDependency?: (depId: string) => void;
  /** 拖拽建依赖 ghost 折线 points（M5-3；null = 无） */
  ghostPoints?: string | null;
}

export function DependencyLayer({
  timeline,
  height,
  boxes,
  dependencies,
  showCritical,
  selectedDependencyId = null,
  onSelectDependency,
  ghostPoints = null,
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
        <LinkLine
          key={g.id}
          geometry={g}
          selected={selectedDependencyId !== null && g.id === selectedDependencyId}
          onSelectDependency={onSelectDependency}
        />
      ))}
      {ghostPoints ? (
        <polyline
          data-testid="gantt-link-ghost"
          points={ghostPoints}
          fill="none"
          stroke={GHOST_COLOR}
          strokeWidth={LINK_STROKE_WIDTH}
          strokeDasharray="4 3"
        />
      ) : null}
    </svg>
  );
}

function LinkLine({
  geometry,
  selected,
  onSelectDependency,
}: {
  geometry: LinkGeometry;
  selected: boolean;
  onSelectDependency?: ((depId: string) => void) | undefined;
}) {
  const stroke = selected
    ? COLOR_BAR_SELECTED
    : geometry.critical
      ? COLOR_LINK_CRITICAL
      : COLOR_LINK_NORMAL;
  return (
    <g>
      {onSelectDependency ? (
        <polyline
          data-testid={`gantt-link-hit-${geometry.id}`}
          points={geometry.points}
          fill="none"
          stroke="transparent"
          strokeWidth={LINK_HIT_WIDTH}
          style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
          onPointerDown={() => onSelectDependency(geometry.id)}
        />
      ) : null}
      <polyline
        data-testid={`gantt-link-${geometry.id}`}
        data-selected={selected ? 'true' : undefined}
        points={geometry.points}
        fill="none"
        stroke={stroke}
        strokeWidth={selected ? LINK_STROKE_WIDTH + 1 : LINK_STROKE_WIDTH}
        markerEnd={`url(#${geometry.critical ? 'gantt-arrow-critical' : 'gantt-arrow-normal'})`}
      />
    </g>
  );
}
