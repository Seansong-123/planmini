/**
 * 甘特图两级表头（主文档 6.1 / 2.4.1）。
 * 上层为月/季度、下层为日/周，按缩放级别切换；总高 56px。
 * sticky top 吸顶，宽度 = 时间轴总宽，随横向滚动移动。
 */
import { COLOR_GRID_LINE, COLOR_GRID_LINE_MAJOR } from './ganttConstants';
import { GANTT_HEADER_HEIGHT, GANTT_HEADER_TIER_HEIGHT } from './ganttConstants';
import type { GanttTimeline, GanttUnitCell } from './timeline';

interface TierProps {
  cells: GanttUnitCell[];
  height: number;
  testId: string;
  cellTestId: string;
  borderColor: string;
}

function HeaderTier({ cells, height, testId, cellTestId, borderColor }: TierProps) {
  return (
    <div data-testid={testId} className="relative" style={{ height }}>
      {cells.map((cell) => (
        <div
          key={cell.start}
          data-testid={cellTestId}
          data-start={cell.start}
          title={cell.label || undefined}
          className="absolute top-0 flex h-full items-center overflow-hidden border-r"
          style={{ left: cell.x, width: cell.width, borderColor }}
        >
          {cell.label ? (
            <span className="whitespace-nowrap px-1 leading-none">{cell.label}</span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function GanttHeader({ timeline }: { timeline: GanttTimeline }) {
  return (
    <div
      data-testid="gantt-header"
      data-axis-start={timeline.axisStart}
      className="sticky top-0 z-10 bg-slate-100"
      style={{ height: GANTT_HEADER_HEIGHT, width: timeline.totalWidth }}
    >
      <HeaderTier
        cells={timeline.upperUnits}
        height={GANTT_HEADER_TIER_HEIGHT}
        testId="gantt-header-upper"
        cellTestId="gantt-header-upper-cell"
        borderColor={COLOR_GRID_LINE_MAJOR}
      />
      <HeaderTier
        cells={timeline.lowerUnits}
        height={GANTT_HEADER_HEIGHT - GANTT_HEADER_TIER_HEIGHT}
        testId="gantt-header-lower"
        cellTestId="gantt-header-lower-cell"
        borderColor={COLOR_GRID_LINE}
      />
    </div>
  );
}
