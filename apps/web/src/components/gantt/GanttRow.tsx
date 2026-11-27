/**
 * 甘特行容器（主文档 2.4.1 / 6.3 第 2、3 层）。
 * 行高 32px 与左侧 WBS 行一一对齐；选中行高亮 #EAF0FF，悬停浅色；
 * 行内包含任务条/摘要括号/里程碑。点击行同步选中任务，双击行打开任务详情抽屉（M5-1）。
 */
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { ScheduledTask } from '@planmini/core';
import { COLOR_ROW_LINK_TARGET, COLOR_ROW_SELECTED, GANTT_ROW_HEIGHT } from './ganttConstants';
import { GanttBar } from './GanttBar';
import type { DragZone, GanttDragPreview } from './useGanttDrag';
import type { GanttTimeline } from './timeline';

interface GanttRowProps {
  task: ScheduledTask;
  selected: boolean;
  timeline: GanttTimeline;
  criticalVisible: boolean;
  /** 虚拟滚动定位（translateY） */
  style: CSSProperties;
  onSelect(taskId: string): void;
  /** 双击打开任务详情抽屉（M5-1） */
  onOpenDetail(taskId: string): void;
  /** 本任务拖拽预览（M5-2）；null = 无 */
  dragPreview?: GanttDragPreview | null;
  /** 任务条拖拽按下（M5-2） */
  onBarPointerDown?(
    task: ScheduledTask,
    zone: DragZone,
    event: ReactPointerEvent<HTMLDivElement>,
  ): void;
  /** 右端连接点按下开始建依赖（M5-3） */
  onLinkPointerDown?(task: ScheduledTask, event: ReactPointerEvent<HTMLDivElement>): void;
  /** 建依赖拖拽悬停的目标行（M5-3，高亮） */
  linkTarget?: boolean;
}

export function GanttRow({
  task,
  selected,
  timeline,
  criticalVisible,
  style,
  onSelect,
  onOpenDetail,
  dragPreview = null,
  onBarPointerDown,
  onLinkPointerDown,
  linkTarget = false,
}: GanttRowProps) {
  return (
    <div
      data-testid={`gantt-row-${task.wbs}`}
      data-task-id={task.id}
      className={`absolute left-0 w-full border-b border-slate-100 ${selected ? '' : 'hover:bg-slate-50'}`}
      style={{
        height: GANTT_ROW_HEIGHT,
        cursor: 'pointer',
        ...(selected ? { backgroundColor: COLOR_ROW_SELECTED } : {}),
        ...(linkTarget && !selected ? { backgroundColor: COLOR_ROW_LINK_TARGET } : {}),
        ...style,
      }}
      onClick={() => onSelect(task.id)}
      onDoubleClick={() => onOpenDetail(task.id)}
    >
      <GanttBar
        task={task}
        timeline={timeline}
        selected={selected}
        criticalVisible={criticalVisible}
        dragPreview={dragPreview ?? null}
        {...(onBarPointerDown ? { onBarPointerDown } : {})}
        {...(onLinkPointerDown ? { onLinkPointerDown } : {})}
      />
    </div>
  );
}
