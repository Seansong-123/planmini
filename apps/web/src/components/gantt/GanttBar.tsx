/**
 * 甘特任务条（主文档 2.4.1 / 12.5 M4-2 / 12.6 M5-2）。
 * 普通 #2F6BFF、关键 #E5484D，圆角 3px 高 18px；进度深色填充按百分比；
 * 摘要为黑色括号形条（高 8px、两端向下小三角）；里程碑 18×18 菱形；
 * 选中任务条描边 2px #1D4ED8。关键路径开关关闭时全部按普通样式渲染。
 * D-84 追加：近关键任务条（非关键且 0 < 总浮时 ≤ 阈值）叠加 1.5px 橙描边标记。
 * M5-2：拖拽预览用 CSS transform/宽度（不写库）；主体/右端热区触发拖拽回调。
 * D-76：进度填充右缘 ±5px 进度拖拽热区（预览松手提交），右端 0–6px 工期热区优先。
 */
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ScheduledTask } from '@planmini/core';
import { useUiStore } from '../../store/uiStore';
import { isNearCritical } from '../wbs/wbsColumns';
import {
  COLOR_BAR_CRITICAL,
  COLOR_BAR_NEAR_CRITICAL_STROKE,
  COLOR_BAR_NORMAL,
  COLOR_BAR_SELECTED,
  COLOR_FLAG_STAR,
  COLOR_MILESTONE_NORMAL,
  COLOR_PROGRESS_HANDLE,
  COLOR_PROGRESS_OVERLAY,
  COLOR_SUMMARY,
  GANTT_BAR_HEIGHT,
  GANTT_BAR_RADIUS,
  GANTT_MILESTONE_SIZE,
  GANTT_SUMMARY_HEIGHT,
  NEAR_CRITICAL_STROKE_WIDTH,
} from './ganttConstants';
import { pxPerDayOf, progressHandleZone } from './dragGeometry';
import { barRect, milestoneCenterX, type GanttTimeline } from './timeline';
import type { GanttDragPreview, DragZone } from './useGanttDrag';

/** 行内垂直居中：条高 18 → top 7；摘要高 8 → top 12 */
const BAR_TOP = (32 - GANTT_BAR_HEIGHT) / 2;
const SUMMARY_TOP = (32 - GANTT_SUMMARY_HEIGHT) / 2;

/** 热区宽度（主文档 6.5）：左 10px 接收依赖、右 6px 改工期、右 6–14px 拖出依赖 */
const LINK_IN_ZONE_PX = 10;
const RESIZE_ZONE_PX = 6;
const LINK_OUT_ZONE_PX = 8;
/** link-out 热区最小条宽（与 barHotZone 退化规则一致：≤24px 不设，保证有主体可拖） */
const LINK_OUT_MIN_BAR_WIDTH = 24;

interface GanttBarProps {
  task: ScheduledTask;
  timeline: GanttTimeline;
  selected: boolean;
  /** 关键路径开关（关闭时关键任务也按普通样式渲染，主文档 2.4.2） */
  criticalVisible: boolean;
  /** 本任务的拖拽预览（M5-2）；null = 未拖拽 */
  dragPreview?: GanttDragPreview | null;
  /** 任务条主体/右端热区按下（M5-2）；摘要不回调 */
  onBarPointerDown?(
    task: ScheduledTask,
    zone: DragZone,
    event: ReactPointerEvent<HTMLDivElement>,
  ): void;
  /** 右端「拖出依赖」连接点按下（M5-3）；摘要/窄条不渲染 */
  onLinkPointerDown?(task: ScheduledTask, event: ReactPointerEvent<HTMLDivElement>): void;
}

type BarPointerHandler = NonNullable<GanttBarProps['onBarPointerDown']>;

/** flagged 手动重点关注星标（D-68）：叠加在条/菱形上，装饰层不截获指针 */
function FlagStar({
  taskId,
  left,
  top,
}: {
  taskId: string;
  left: number;
  top: number;
}): JSX.Element {
  return (
    <span
      data-testid={`gantt-flag-${taskId}`}
      className="pointer-events-none absolute z-10 text-[10px] leading-none"
      style={{ color: COLOR_FLAG_STAR, left, top }}
      title="手动重点关注"
      aria-label="手动重点关注"
    >
      ★
    </span>
  );
}

/**
 * 近关键橙描边标记（D-84 追加）：非关键且 0 < 总浮时 ≤ 阈值的任务条描 1.5px 橙边，
 * 区别于关键红色填充与普通蓝条。描边挂在条内标记层上（选中态的 2px 蓝描边仍归
 * 条本体 border，互不覆盖）；装饰层不截获拖拽热区。
 */
function NearCriticalMarker({ taskId }: { taskId: string }): JSX.Element {
  return (
    <span
      data-testid={`near-critical-marker-${taskId}`}
      className="pointer-events-none absolute inset-0 z-[5]"
      style={{
        border: `${NEAR_CRITICAL_STROKE_WIDTH}px solid ${COLOR_BAR_NEAR_CRITICAL_STROKE}`,
        borderRadius: GANTT_BAR_RADIUS,
      }}
      title="近关键：浮时不超过阈值，延迟传导风险高"
      aria-label="近关键任务"
    />
  );
}

/** 预览位移：move → translateX；resize → 宽度增量（px）；progress → 零位移（仅填充变宽） */
function previewOffsets(
  task: ScheduledTask,
  timeline: GanttTimeline,
  dragPreview: GanttDragPreview | null | undefined,
): { moveOffset: number; widthDelta: number } {
  if (!dragPreview || dragPreview.taskId !== task.id) return { moveOffset: 0, widthDelta: 0 };
  if (dragPreview.mode === 'progress') return { moveOffset: 0, widthDelta: 0 };
  const dx = dragPreview.deltaDays * pxPerDayOf(timeline);
  if (dragPreview.mode === 'move') return { moveOffset: dx, widthDelta: 0 };
  return { moveOffset: 0, widthDelta: dx };
}

function HotZones({
  task,
  barWidth,
  progress,
  onBarPointerDown,
  onLinkPointerDown,
}: {
  task: ScheduledTask;
  barWidth: number;
  progress: number;
  onBarPointerDown: BarPointerHandler;
  onLinkPointerDown?: NonNullable<GanttBarProps['onLinkPointerDown']> | undefined;
}) {
  const zoneDown =
    (zone: DragZone) =>
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      event.stopPropagation();
      onBarPointerDown(task, zone, event);
    };
  const linkOut =
    (handler: NonNullable<GanttBarProps['onLinkPointerDown']>) =>
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      event.stopPropagation();
      handler(task, event);
    };
  // 进度热区（D-76）：填充右缘 ±5px；工期热区优先 → 几何上不进入右端 0–6px
  const progressZone = progressHandleZone(barWidth, progress);
  return (
    <>
      <div
        data-testid={`gantt-hot-link-in-${task.id}`}
        className="absolute left-0 top-0 h-full"
        style={{ width: LINK_IN_ZONE_PX, cursor: 'copy', touchAction: 'none' }}
        onPointerDown={zoneDown('body')}
      />
      {barWidth > LINK_OUT_MIN_BAR_WIDTH && onLinkPointerDown ? (
        <div
          data-testid={`gantt-hot-link-out-${task.id}`}
          className="absolute top-0 h-full"
          style={{
            right: RESIZE_ZONE_PX,
            width: LINK_OUT_ZONE_PX,
            cursor: 'crosshair',
            touchAction: 'none',
          }}
          onPointerDown={linkOut(onLinkPointerDown)}
        />
      ) : null}
      {progressZone ? (
        <div
          data-testid={`gantt-progress-handle-${task.id}`}
          className="group absolute top-0 h-full"
          style={{
            left: progressZone.left,
            width: progressZone.width,
            cursor: 'col-resize',
            touchAction: 'none',
          }}
          onPointerDown={zoneDown('progress')}
        >
          {/* hover 手柄线：标示填充右缘，纯装饰不截获指针 */}
          <span
            className="pointer-events-none absolute inset-y-0 w-0.5 opacity-0 group-hover:opacity-100"
            style={{
              left: progressZone.edgeOffset - 1,
              backgroundColor: COLOR_PROGRESS_HANDLE,
            }}
          />
        </div>
      ) : null}
      <div
        data-testid={`gantt-hot-resize-${task.id}`}
        className="absolute right-0 top-0 h-full"
        style={{ width: RESIZE_ZONE_PX, cursor: 'ew-resize', touchAction: 'none' }}
        onPointerDown={zoneDown('resize')}
      />
    </>
  );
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

/** 条内可容纳文本的最小宽度（约 3 个 11px 字符，需求变更 3 / D-69） */
const BAR_LABEL_INLINE_MIN_WIDTH = 36;

/**
 * 任务名称标签（需求变更 3 / D-69）。
 * inline=true：条内白字（左右留 6px，truncate 截断）；false：条外右侧深灰小字。
 * 装饰层 pointer-events-none，不截获拖拽热区；行高与条一致做垂直居中。
 */
function BarLabel({
  taskId,
  name,
  left,
  inline,
}: {
  taskId: string;
  name: string;
  left: number;
  inline: boolean;
}) {
  return (
    <span
      data-testid={`gantt-bar-label-${taskId}`}
      className={`pointer-events-none absolute text-[11px] leading-[18px] ${
        inline
          ? 'inset-y-0 left-1.5 right-1.5 truncate text-white'
          : // slate-600：选中行浅蓝底（#EAF0FF）上仍满足 axe AA ≥4.5:1（slate-500 仅 4.17）
            'whitespace-nowrap text-slate-600'
      }`}
      style={inline ? undefined : { left, top: BAR_TOP }}
      aria-hidden="true"
    >
      {name}
    </span>
  );
}

function Milestone({
  task,
  timeline,
  selected,
  criticalVisible,
  dragPreview,
  onBarPointerDown,
}: GanttBarProps) {
  const center = milestoneCenterX(timeline, task.start);
  const criticalShown = criticalVisible && task.isCritical;
  const { moveOffset } = previewOffsets(task, timeline, dragPreview);
  // 星标叠加在菱形中心（菱形旋转 45° 后四角视觉留白，居中最不遮挡）
  const starLeft = center - 5 + (moveOffset || 0);
  return (
    <>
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
          // 平移在前、旋转在后：保证预览位移是屏幕水平方向
          transform: moveOffset ? `translateX(${moveOffset}px) rotate(45deg)` : 'rotate(45deg)',
          backgroundColor: criticalShown ? COLOR_BAR_CRITICAL : COLOR_MILESTONE_NORMAL,
          boxSizing: 'border-box',
          cursor: onBarPointerDown ? 'grab' : undefined,
          touchAction: 'none',
          ...(selected ? { border: `2px solid ${COLOR_BAR_SELECTED}` } : {}),
        }}
        onPointerDown={
          onBarPointerDown ? (event) => onBarPointerDown(task, 'body', event) : undefined
        }
      />
      {task.flagged ? <FlagStar taskId={task.id} left={starLeft} top={BAR_TOP + 4} /> : null}
      <BarLabel
        taskId={task.id}
        name={task.name}
        inline={false}
        left={center + GANTT_MILESTONE_SIZE / 2 + 4 + (moveOffset || 0)}
      />
    </>
  );
}

function TaskBar({
  task,
  timeline,
  selected,
  criticalVisible,
  dragPreview,
  onBarPointerDown,
  onLinkPointerDown,
}: GanttBarProps) {
  const rect = barRect(timeline, task.start, task.finish);
  const criticalShown = criticalVisible && task.isCritical;
  const { moveOffset, widthDelta } = previewOffsets(task, timeline, dragPreview);
  const barWidth = Math.max(rect.width + widthDelta, 2);
  const labelInline = barWidth >= BAR_LABEL_INLINE_MIN_WIDTH;
  // 近关键（D-84 追加）：阈值从 uiStore 订阅，项目设置抽屉修改即时生效
  const nearCriticalThreshold = useUiStore((state) => state.nearCriticalThreshold);
  const nearCritical = isNearCritical(task, nearCriticalThreshold);
  // 进度预览（D-76）：progress 会话实时改填充宽度，不写库
  const progressPercent =
    dragPreview && dragPreview.taskId === task.id && dragPreview.mode === 'progress'
      ? (dragPreview.progress ?? task.progress)
      : task.progress;
  return (
    <>
      <div
        data-testid={`gantt-bar-${task.id}`}
        data-task-id={task.id}
        title={task.name}
        className="absolute"
        style={{
          left: rect.x,
          width: barWidth,
          top: BAR_TOP,
          height: GANTT_BAR_HEIGHT,
          borderRadius: GANTT_BAR_RADIUS,
          backgroundColor: criticalShown ? COLOR_BAR_CRITICAL : COLOR_BAR_NORMAL,
          boxSizing: 'border-box',
          cursor: onBarPointerDown ? 'grab' : undefined,
          touchAction: 'none',
          transform: moveOffset ? `translateX(${moveOffset}px)` : undefined,
          ...(selected ? { border: `2px solid ${COLOR_BAR_SELECTED}` } : {}),
        }}
        onPointerDown={
          onBarPointerDown ? (event) => onBarPointerDown(task, 'body', event) : undefined
        }
      >
        {task.flagged ? <FlagStar taskId={task.id} left={1} top={4} /> : null}
        {labelInline ? <BarLabel taskId={task.id} name={task.name} inline left={0} /> : null}
        {progressPercent > 0 ? (
          <div
            data-testid={`gantt-progress-${task.id}`}
            className="absolute left-0 top-0 h-full"
            style={{
              width: `${progressPercent}%`,
              backgroundColor: COLOR_PROGRESS_OVERLAY,
              borderRadius: `${GANTT_BAR_RADIUS}px 0 0 ${GANTT_BAR_RADIUS}px`,
            }}
          />
        ) : null}
        {nearCritical ? <NearCriticalMarker taskId={task.id} /> : null}
        {onBarPointerDown ? (
          <HotZones
            task={task}
            barWidth={rect.width}
            progress={task.progress}
            onBarPointerDown={onBarPointerDown}
            onLinkPointerDown={onLinkPointerDown}
          />
        ) : null}
      </div>
      {!labelInline ? (
        <BarLabel
          taskId={task.id}
          name={task.name}
          inline={false}
          left={rect.x + barWidth + 4 + moveOffset}
        />
      ) : null}
    </>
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
