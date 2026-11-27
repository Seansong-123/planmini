/**
 * 甘特任务条（主文档 2.4.1 / 12.5 M4-2）。
 * 普通 #2F6BFF、关键 #E5484D，圆角 3px 高 18px；进度深色填充按百分比；
 * 摘要为黑色括号形条（高 8px、两端向下小三角）；里程碑 18×18 菱形；
 * 选中任务条描边 2px #1D4ED8。关键路径开关关闭时全部按普通样式渲染。
 */
import type { ScheduledTask } from '@planmini/core';
import {
  COLOR_BAR_CRITICAL,
  COLOR_BAR_NORMAL,
  COLOR_BAR_SELECTED,
  COLOR_MILESTONE_NORMAL,
  COLOR_PROGRESS_OVERLAY,
  COLOR_SUMMARY,
  GANTT_BAR_HEIGHT,
  GANTT_BAR_RADIUS,
  GANTT_MILESTONE_SIZE,
  GANTT_SUMMARY_HEIGHT,
} from './ganttConstants';
import { barRect, milestoneCenterX, type GanttTimeline } from './timeline';

/** 行内垂直居中：条高 18 → top 7；摘要高 8 → top 12 */
const BAR_TOP = (32 - GANTT_BAR_HEIGHT) / 2;
const SUMMARY_TOP = (32 - GANTT_SUMMARY_HEIGHT) / 2;

interface GanttBarProps {
  task: ScheduledTask;
  timeline: GanttTimeline;
  selected: boolean;
  /** 关键路径开关（关闭时关键任务也按普通样式渲染，主文档 2.4.2） */
  criticalVisible: boolean;
}

function SummaryBracket({ task, timeline }: Pick<GanttBarProps, 'task' | 'timeline'>) {
  const rect = barRect(timeline, task.start, task.finish);
  const triangle = {
    top: 0,
    width: 0,
    height: 0,
    borderLeft: '4px solid transparent',
    borderRight: '4px solid transparent',
    borderTop: `6px solid ${COLOR_SUMMARY}`,
  } as const;
  return (
    <div
      data-testid={`gantt-bar-${task.id}`}
      data-task-id={task.id}
      title={task.name}
      className="absolute"
      style={{
        left: rect.x,
        width: Math.max(rect.width, 8),
        top: SUMMARY_TOP,
        height: GANTT_SUMMARY_HEIGHT,
      }}
    >
      <div
        className="absolute left-0 right-0 top-0"
        style={{ height: 2, backgroundColor: COLOR_SUMMARY }}
      />
      <div className="absolute left-0" style={triangle} />
      <div className="absolute right-0" style={triangle} />
    </div>
  );
}

function Milestone({ task, timeline, selected, criticalVisible }: GanttBarProps) {
  const center = milestoneCenterX(timeline, task.start);
  const criticalShown = criticalVisible && task.isCritical;
  return (
    <div
      data-testid={`gantt-milestone-${task.id}`}
      data-task-id={task.id}
      title={task.name}
      className="absolute"
      style={{
        left: center - GANTT_MILESTONE_SIZE / 2,
        top: BAR_TOP,
        width: GANTT_MILESTONE_SIZE,
        height: GANTT_MILESTONE_SIZE,
        transform: 'rotate(45deg)',
        backgroundColor: criticalShown ? COLOR_BAR_CRITICAL : COLOR_MILESTONE_NORMAL,
        boxSizing: 'border-box',
        ...(selected ? { border: `2px solid ${COLOR_BAR_SELECTED}` } : {}),
      }}
    />
  );
}

function TaskBar({ task, timeline, selected, criticalVisible }: GanttBarProps) {
  const rect = barRect(timeline, task.start, task.finish);
  const criticalShown = criticalVisible && task.isCritical;
  return (
    <div
      data-testid={`gantt-bar-${task.id}`}
      data-task-id={task.id}
      title={task.name}
      className="absolute"
      style={{
        left: rect.x,
        width: rect.width,
        top: BAR_TOP,
        height: GANTT_BAR_HEIGHT,
        borderRadius: GANTT_BAR_RADIUS,
        backgroundColor: criticalShown ? COLOR_BAR_CRITICAL : COLOR_BAR_NORMAL,
        boxSizing: 'border-box',
        ...(selected ? { border: `2px solid ${COLOR_BAR_SELECTED}` } : {}),
      }}
    >
      {task.progress > 0 ? (
        <div
          data-testid={`gantt-progress-${task.id}`}
          className="absolute left-0 top-0 h-full"
          style={{
            width: `${task.progress}%`,
            backgroundColor: COLOR_PROGRESS_OVERLAY,
            borderRadius: `${GANTT_BAR_RADIUS}px 0 0 ${GANTT_BAR_RADIUS}px`,
          }}
        />
      ) : null}
    </div>
  );
}

export function GanttBar(props: GanttBarProps) {
  const { task } = props;
  if (task.isSummary) return <SummaryBracket task={task} timeline={props.timeline} />;
  if (task.type === 'milestone') {
    return <Milestone {...props} />;
  }
  return <TaskBar {...props} />;
}
