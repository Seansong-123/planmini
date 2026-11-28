/**
 * 甘特图主组件（主文档 6 / 12.5 M4）。
 * 右面板：图例工具条 + 吸顶两级表头 + 虚拟化行区（网格 / 任务条 / 依赖箭头 / 今日线）。
 * - 左右 scrollTop 同步经 useSyncScroll（rAF 节流，误差 ≤1px，M4-4）；
 * - 折叠联动与左侧 WBS 同源：同一 computeVisibleRows + 同一 store 折叠状态；
 * - 缩放：工具栏按钮（视口中心日期锚定）与 Ctrl+滚轮（鼠标位置锚定），
 *   锚点日期在缩放前后保持同一视口偏移，保证「缩放后日期不跳」；
 * - 性能：只渲染可视行（±overscan）与可视行相关的依赖箭头（6.6）。
 */
import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import type { Dependency } from '@planmini/core';
import { formatDateOnly } from '@planmini/core';
import { useSyncScroll } from '../../hooks/useSyncScroll';
import { computeVisibleRows } from '../../lib/wbsRows';
import { GANTT_ZOOM_ORDER } from '../../lib/ganttZoom';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { TOOLBAR_HEIGHT } from '../layout/layoutConstants';
import { DependencyLayer } from './DependencyLayer';
import type { LinkEndpointBox } from './linkRouting';
import { DragTooltip } from './DragTooltip';
import { GanttGrid, GanttTodayLine } from './GanttGrid';
import { GanttHeader } from './GanttHeader';
import { LinkEditPopup } from './LinkEditPopup';
import { GanttRow } from './GanttRow';
import { useGanttDrag } from './useGanttDrag';
import { useLinkDrag } from './useLinkDrag';
import {
  COLOR_BAR_CRITICAL,
  COLOR_BAR_NEAR_CRITICAL_STROKE,
  COLOR_BAR_NORMAL,
  COLOR_MILESTONE_NORMAL,
  COLOR_SUMMARY,
  GANTT_HEADER_HEIGHT,
  GANTT_ROW_HEIGHT,
} from './ganttConstants';
import {
  barRect,
  buildTimeline,
  dateForX,
  milestoneCenterX,
  viewportRange,
  xForDate,
  type GanttTimeline,
} from './timeline';

/** jsdom 等无 ResizeObserver 环境下的可视窗口回退值（与 WbsTable 一致） */
const INITIAL_VIEWPORT = { width: 1024, height: 512 };
const OVERSCAN = 8;
const EMPTY_DEPENDENCIES: Dependency[] = [];

interface Anchor {
  date: string;
  offsetX: number;
}

export interface GanttChartProps {
  /**
   * 左侧 WBS 滚动容器引用（同步 scrollTop）。
   * 类型用 RefObject<HTMLDivElement>（见 WbsTableProps 注释：TS 5.6 对
   * RefObject<T | null> 的赋值判定异常）。
   */
  leftScrollRef: RefObject<HTMLDivElement>;
  /** 今日线日期；测试可注入，缺省取当前日期 */
  today?: string;
}

function LegendSwatch({
  testId,
  color,
  shape,
  label,
}: {
  testId: string;
  color: string;
  shape: 'bar' | 'diamond' | 'summary' | 'outline';
  label: string;
}) {
  return (
    <span data-testid={testId} className="flex items-center gap-1.5 text-xs text-slate-600">
      {shape === 'bar' ? (
        <i className="inline-block h-2.5 w-5 rounded-[3px]" style={{ backgroundColor: color }} />
      ) : null}
      {shape === 'diamond' ? (
        <i className="inline-block h-2.5 w-2.5 rotate-45" style={{ backgroundColor: color }} />
      ) : null}
      {shape === 'summary' ? (
        <i className="inline-block h-1 w-5 border-t-2" style={{ borderColor: color }} />
      ) : null}
      {shape === 'outline' ? (
        <i
          className="inline-block h-2.5 w-5 rounded-[3px] bg-white"
          style={{ border: `1.5px solid ${color}` }}
        />
      ) : null}
      {label}
    </span>
  );
}

export function GanttChart({ leftScrollRef, today }: GanttChartProps) {
  const project = useProjectStore((state) => state.project);
  const schedule = useProjectStore((state) => state.schedule);
  const selectedTaskId = useProjectStore((state) => state.selectedTaskId);
  const selectTask = useProjectStore((state) => state.selectTask);
  const openTaskDetail = useUiStore((state) => state.openTaskDetail);
  const selectedDependencyId = useUiStore((state) => state.selectedDependencyId);
  const selectDependency = useUiStore((state) => state.selectDependency);
  const showCritical = useUiStore((state) => state.showCritical);
  const zoomLevel = useUiStore((state) => state.zoomLevel);
  /** 近关键阈值（D-84 追加）：图例文案随设置抽屉修改即时更新 */
  const nearCriticalThreshold = useUiStore((state) => state.nearCriticalThreshold);

  const rightScrollRef = useRef<HTMLDivElement | null>(null);
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const pendingAnchorRef = useRef<Anchor | null>(null);
  const prevTimelineRef = useRef<GanttTimeline | null>(null);
  const prevZoomRef = useRef<string | null>(null);

  useSyncScroll(leftScrollRef, rightScrollRef);

  const rows = useMemo(() => (schedule ? computeVisibleRows(schedule.tasks) : []), [schedule]);
  const dependencies: Dependency[] = project?.dependencies ?? EMPTY_DEPENDENCIES;

  const timeline = useMemo<GanttTimeline | null>(() => {
    const start = schedule?.projectStart ?? project?.startDate;
    const finish = schedule?.projectFinish ?? project?.startDate;
    if (!start || !finish) return null;
    const view = viewportRange(start, finish);
    return buildTimeline(view.viewStart, view.viewEnd, zoomLevel);
  }, [schedule, project, zoomLevel]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => rightScrollRef.current,
    estimateSize: () => GANTT_ROW_HEIGHT,
    overscan: OVERSCAN,
    scrollMargin: GANTT_HEADER_HEIGHT,
    initialRect: INITIAL_VIEWPORT,
  });

  /** 拖拽会话（M5-2）：预览不写库，松手一次提交 */
  const ganttDrag = useGanttDrag({
    timeline,
    calendar: project?.calendar ?? null,
  });

  /** 建依赖会话（M5-3）：连接点拖拽 → 弹层确认 */
  const linkDrag = useLinkDrag({ timeline, rows, containerRef: rowsRef });

  /** 选中任务同时取消依赖箭头选中（互斥） */
  const selectTaskOnly = (taskId: string): void => {
    selectDependency(null);
    selectTask(taskId);
  };

  /**
   * 缩放后把锚点日期放回原视口位置：工具栏缩放锚点 = 视口中心（用上一个
   * timeline 反推中心日期），Ctrl+滚轮锚点 = 鼠标位置（wheel 时已记录）。
   */
  useLayoutEffect(() => {
    const zoomChanged = prevZoomRef.current !== zoomLevel;
    prevZoomRef.current = zoomLevel;
    const anchor = pendingAnchorRef.current;
    pendingAnchorRef.current = null;
    if (!zoomChanged) return;
    const el = rightScrollRef.current;
    const previous = prevTimelineRef.current;
    if (!el || !timeline || !previous) return;
    const offsetX = anchor ? anchor.offsetX : el.clientWidth / 2;
    const anchorDate = anchor
      ? anchor.date
      : dateForX(previous, el.scrollLeft + el.clientWidth / 2);
    el.scrollLeft = Math.max(0, xForDate(timeline, anchorDate) - offsetX);
  }, [timeline, zoomLevel]);

  // 布局效应读取上一帧 timeline 之后，再记录当前 timeline 供下次缩放使用
  useEffect(() => {
    prevTimelineRef.current = timeline;
  }, [timeline]);

  // Ctrl+滚轮缩放：wheel 监听必须非被动才能 preventDefault（React onWheel 是被动监听）
  const zoomLevelRef = useRef(zoomLevel);
  zoomLevelRef.current = zoomLevel;
  const timelineRef = useRef<GanttTimeline | null>(null);
  timelineRef.current = timeline;

  useEffect(() => {
    const el = rightScrollRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const current = timelineRef.current;
      if (!current) return;
      const index = GANTT_ZOOM_ORDER.indexOf(zoomLevelRef.current);
      const step = event.deltaY < 0 ? -1 : 1;
      const nextIndex = Math.min(Math.max(index + step, 0), GANTT_ZOOM_ORDER.length - 1);
      const next = GANTT_ZOOM_ORDER[nextIndex];
      if (!next || next === zoomLevelRef.current) return;
      const rect = el.getBoundingClientRect();
      const offsetX = event.clientX - rect.left;
      pendingAnchorRef.current = {
        date: dateForX(current, el.scrollLeft + offsetX),
        offsetX,
      };
      useUiStore.getState().setZoomLevel(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  /** 虚拟窗口内实际渲染的行（箭头只画可视行相关，主文档 6.3/6.6） */
  const virtualItems = virtualizer.getVirtualItems();

  /** 虚拟窗口行任务 → 箭头端点盒（里程碑取菱形中心）；两端都可见才绘制 */
  const linkBoxes = useMemo(() => {
    const map = new Map<string, LinkEndpointBox>();
    if (!timeline) return map;
    for (const item of virtualItems) {
      const task = rows[item.index];
      if (!task) continue;
      const midY = item.start - GANTT_HEADER_HEIGHT + GANTT_ROW_HEIGHT / 2;
      const critical = showCritical && task.isCritical;
      if (task.type === 'milestone') {
        const center = milestoneCenterX(timeline, task.start);
        map.set(task.id, { startX: center, endX: center, midY, isCritical: critical });
      } else {
        const rect = barRect(timeline, task.start, task.finish);
        map.set(task.id, { startX: rect.x, endX: rect.x + rect.width, midY, isCritical: critical });
      }
    }
    return map;
  }, [virtualItems, rows, timeline, showCritical]);

  /** 建依赖拖拽 ghost：源条右端 → 当前指针（源条可视时才画） */
  const ghostPoints = useMemo(() => {
    const drag = linkDrag.linkDrag;
    if (!drag) return null;
    const source = linkBoxes.get(drag.sourceId);
    if (!source) return null;
    return `${source.endX},${source.midY} ${drag.x},${drag.y}`;
  }, [linkDrag.linkDrag, linkBoxes]);

  if (!timeline || !project) {
    return <section data-testid="gantt-chart" className="min-w-0 flex-1 bg-white" />;
  }

  const todayDate = today ?? formatDateOnly(new Date());
  const rowsHeight = rows.length * GANTT_ROW_HEIGHT;

  return (
    <section data-testid="gantt-chart" className="flex min-w-0 flex-1 flex-col bg-white">
      <div
        className="flex items-center gap-4 border-b border-slate-200 bg-white px-4"
        style={{ height: TOOLBAR_HEIGHT }}
        data-testid="gantt-legend"
      >
        <LegendSwatch
          testId="gantt-legend-normal"
          color={COLOR_BAR_NORMAL}
          shape="bar"
          label="普通任务"
        />
        <LegendSwatch
          testId="gantt-legend-critical"
          color={COLOR_BAR_CRITICAL}
          shape="bar"
          label="关键任务"
        />
        <LegendSwatch
          testId="gantt-legend-near-critical"
          color={COLOR_BAR_NEAR_CRITICAL_STROKE}
          shape="outline"
          label={`近关键（浮时≤${nearCriticalThreshold}）`}
        />
        <LegendSwatch
          testId="gantt-legend-milestone"
          color={COLOR_MILESTONE_NORMAL}
          shape="diamond"
          label="里程碑"
        />
        <LegendSwatch
          testId="gantt-legend-summary"
          color={COLOR_SUMMARY}
          shape="summary"
          label="摘要"
        />
      </div>
      {/* tabIndex=0：可滚动区域必须可键盘聚焦（axe scrollable-region-focusable） */}
      <div
        ref={rightScrollRef}
        className="min-h-0 flex-1 overflow-auto"
        tabIndex={0}
        aria-label="甘特图"
        data-testid="gantt-scroll"
      >
        <div style={{ width: timeline.totalWidth }}>
          <GanttHeader timeline={timeline} />
          <div
            ref={rowsRef}
            data-testid="gantt-rows"
            className="relative"
            style={{ height: rowsHeight }}
          >
            <GanttGrid timeline={timeline} calendar={project.calendar} height={rowsHeight} />
            {virtualItems.map((virtualItem) => {
              const task = rows[virtualItem.index];
              if (!task) return null;
              return (
                <GanttRow
                  key={task.id}
                  task={task}
                  selected={task.id === selectedTaskId}
                  timeline={timeline}
                  criticalVisible={showCritical}
                  style={{ transform: `translateY(${virtualItem.start - GANTT_HEADER_HEIGHT}px)` }}
                  onSelect={selectTaskOnly}
                  onOpenDetail={openTaskDetail}
                  dragPreview={ganttDrag.preview?.taskId === task.id ? ganttDrag.preview : null}
                  onBarPointerDown={ganttDrag.beginDrag}
                  onLinkPointerDown={linkDrag.beginLinkDrag}
                  linkTarget={linkDrag.linkDrag?.targetId === task.id}
                />
              );
            })}
            {ganttDrag.preview && schedule ? (
              <DragTooltip
                preview={ganttDrag.preview}
                timeline={timeline}
                calendar={project.calendar}
                rows={rows}
                taskById={schedule.byId}
              />
            ) : null}
            <DependencyLayer
              timeline={timeline}
              height={rowsHeight}
              boxes={linkBoxes}
              dependencies={dependencies}
              showCritical={showCritical}
              selectedDependencyId={selectedDependencyId}
              onSelectDependency={selectDependency}
              ghostPoints={ghostPoints}
            />
            <GanttTodayLine timeline={timeline} today={todayDate} height={rowsHeight} />
            {linkDrag.pendingLink && project && schedule ? (
              <LinkEditPopup
                pendingLink={linkDrag.pendingLink}
                sourceName={schedule.byId[linkDrag.pendingLink.sourceId]?.name ?? ''}
                targetName={schedule.byId[linkDrag.pendingLink.targetId]?.name ?? ''}
                onConfirm={linkDrag.confirmLink}
                onCancel={linkDrag.cancelLink}
              />
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
