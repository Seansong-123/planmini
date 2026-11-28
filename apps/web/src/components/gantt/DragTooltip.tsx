/**
 * 拖拽日期 tooltip（主文档 6.5 / 12.6 M5-2 / D-76）。
 * 拖动过程显示目标开始（move，含顺延）、完成/工期（resize）或进度百分比（progress）；
 * 纯展示，不拦截指针。
 */
import type { ScheduledTask, WorkCalendar } from '@planmini/core';
import { addCalendarDays } from './timeline';
import { pxPerDayOf, resolveMovedStart, resolveResizeDuration } from './dragGeometry';
import { barRect, milestoneCenterX, type GanttTimeline } from './timeline';
import { GANTT_ROW_HEIGHT } from './ganttConstants';
import type { GanttDragPreview } from './useGanttDrag';

interface DragTooltipProps {
  preview: GanttDragPreview;
  timeline: GanttTimeline;
  calendar: WorkCalendar;
  /** 可视行列表（computeVisibleRows 结果，与行 y 定位一致） */
  rows: ScheduledTask[];
  /** 全量任务索引（预览任务可能来自 rows，但按 id 查更稳） */
  taskById: Record<string, ScheduledTask>;
}

export function DragTooltip({ preview, timeline, calendar, rows, taskById }: DragTooltipProps) {
  const task = taskById[preview.taskId];
  if (!task) return null;
  const pxPerDay = pxPerDayOf(timeline);
  const rowIndex = rows.findIndex((row) => row.id === task.id);
  if (preview.mode === 'progress') {
    const progress = preview.progress ?? 0;
    const rect = barRect(timeline, task.start, task.finish);
    return (
      <DragTooltipBubble
        text={`${progress}%`}
        left={rect.x + (rect.width * progress) / 100}
        top={rowIndex * GANTT_ROW_HEIGHT - TOOLTIP_LIFT}
      />
    );
  }
  const baseX =
    task.type === 'milestone'
      ? milestoneCenterX(timeline, task.start) - GANTT_MILESTONE_HALF
      : barRect(timeline, task.start, task.finish).x;
  let text: string;
  if (preview.mode === 'move') {
    text = `开始 ${resolveMovedStart(task.start, preview.deltaDays, calendar)}`;
  } else {
    const duration = resolveResizeDuration(task.start, task.finish, preview.deltaDays, calendar);
    text =
      duration === null
        ? '工期不足 1 天，松手取消'
        : `完成 ${addCalendarDays(task.finish, preview.deltaDays)} · 工期 ${duration} 天`;
  }
  return (
    <DragTooltipBubble
      text={text}
      left={baseX + preview.deltaDays * pxPerDay}
      top={rowIndex * GANTT_ROW_HEIGHT - TOOLTIP_LIFT}
    />
  );
}

function DragTooltipBubble({ text, left, top }: { text: string; left: number; top: number }) {
  return (
    <div
      data-testid="gantt-drag-tooltip"
      className="pointer-events-none absolute z-20 whitespace-nowrap rounded bg-slate-800 px-2 py-0.5 text-[11px] leading-4 text-white"
      style={{ left, top, transform: 'translateX(-50%)' }}
    >
      {text}
    </div>
  );
}

const GANTT_MILESTONE_HALF = 9;
const TOOLTIP_LIFT = 22;
