/**
 * 甘特拖拽会话 hook（主文档 6.5 / 12.6 M5-2 / D-76）。
 * Pointer Events：pointerdown 记录会话 → window pointermove 更新预览（不写库）→
 * pointerup 一次性提交 updateProject（一次拖拽一条历史）。
 * - 拖条主体（move）：写 constraint={type:'SNET', date:新开始}，非工作日顺延，工期不变；
 * - 拖右端（resize）：按 newFinish 反算工作日工期，<1 取消；
 * - 拖进度填充右缘（progress）：按指针相对条左缘位置换算 0–100 并钳制，
 *   点击（无进度变化）不写库不产历史；
 * - 里程碑整体拖动（resize 热区强制转 move）；里程碑与摘要无进度语义，progress 忽略；
 * - setPointerCapture 失败（jsdom）不影响 window 监听兜底。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScheduledTask, WorkCalendar } from '@planmini/core';
import { useProjectStore } from '../../store/projectStore';
import {
  computeDeltaDays,
  computeProgressFromX,
  pxPerDayOf,
  resolveMovedStart,
  resolveResizeDuration,
} from './dragGeometry';
import type { GanttTimeline } from './timeline';

export type DragMode = 'move' | 'resize' | 'progress';
export type DragZone = 'body' | 'resize' | 'progress';

export interface GanttDragPreview {
  taskId: string;
  mode: DragMode;
  deltaDays: number;
  /** progress 模式专用：预览进度 0–100（move/resize 不带） */
  progress?: number;
}

/** 最小指针事件面（React.PointerEvent 与测试合成对象都满足） */
export interface DragPointerLike {
  clientX: number;
  clientY: number;
  pointerId: number;
  currentTarget: EventTarget | null;
}

interface DragSession {
  taskId: string;
  mode: DragMode;
  startClientX: number;
  deltaDays: number;
  originalStart: string;
  originalFinish: string;
  pxPerDay: number;
  /** progress 会话专用：条左缘 clientX、条宽、按下时进度与当前预览进度 */
  barLeft?: number;
  barWidth?: number;
  originalProgress?: number;
  progress?: number;
}

/**
 * 读条几何：进度热区 div 的父节点即条 div（border-box 宽 = 条宽）。
 * 选中条 2px 描边含在矩形内，填充 % 按内容盒解析 → 换算与填充缘最多偏差 4px，接受。
 */
function readBarRect(event: DragPointerLike): { left: number; width: number } | null {
  const bar = (event.currentTarget as HTMLElement | null)?.parentElement ?? null;
  const rect = bar?.getBoundingClientRect?.();
  if (!rect || rect.width < 1) return null;
  return { left: rect.left, width: rect.width };
}

export interface UseGanttDragParams {
  timeline: GanttTimeline | null;
  calendar: WorkCalendar | null;
}

export function useGanttDrag({ timeline, calendar }: UseGanttDragParams) {
  const [preview, setPreview] = useState<GanttDragPreview | null>(null);
  const sessionRef = useRef<DragSession | null>(null);
  const detachRef = useRef<(() => void) | null>(null);
  const calendarRef = useRef(calendar);
  calendarRef.current = calendar;

  const detach = useCallback((): void => {
    detachRef.current?.();
    detachRef.current = null;
  }, []);

  const endDrag = useCallback(
    (commit: boolean): void => {
      const session = sessionRef.current;
      sessionRef.current = null;
      detach();
      document.body.style.userSelect = '';
      setPreview(null);
      if (!session || !commit) return;
      // 进度会话：进度未变化（点击无位移/拖回原值）不写库不产历史（D-76）
      if (session.mode === 'progress') {
        if (session.progress === undefined || session.progress === session.originalProgress) {
          return;
        }
        commitProgress(session);
        return;
      }
      if (session.deltaDays === 0) return;
      commitDrag(session, calendarRef.current);
    },
    [detach],
  );

  const beginDrag = useCallback(
    (task: ScheduledTask, zone: DragZone, event: DragPointerLike): void => {
      if (!timeline || task.isSummary || sessionRef.current !== null) return;
      // 里程碑无进度条语义（D-76）：progress 热区按下直接忽略
      if (zone === 'progress' && task.type === 'milestone') return;
      const pxPerDay = pxPerDayOf(timeline);
      const mode: DragMode = task.type === 'milestone' ? 'move' : zone === 'body' ? 'move' : zone;
      const progressRect = zone === 'progress' ? readBarRect(event) : null;
      if (zone === 'progress' && !progressRect) return;
      const session: DragSession = {
        taskId: task.id,
        mode,
        startClientX: event.clientX,
        deltaDays: 0,
        originalStart: task.start,
        originalFinish: task.finish,
        pxPerDay,
        ...(progressRect
          ? {
              barLeft: progressRect.left,
              barWidth: progressRect.width,
              originalProgress: task.progress,
              progress: task.progress,
            }
          : {}),
      };
      sessionRef.current = session;
      document.body.style.userSelect = 'none';
      try {
        const el = event.currentTarget as HTMLElement | null;
        el?.setPointerCapture?.(event.pointerId);
      } catch {
        // jsdom 未实现 pointer capture；window 监听兜底
      }
      const onMove = (moveEvent: PointerEvent): void => {
        const current = sessionRef.current;
        if (!current) return;
        if (current.mode === 'progress') {
          if (current.barLeft === undefined || current.barWidth === undefined) return;
          const progress = computeProgressFromX(
            moveEvent.clientX,
            current.barLeft,
            current.barWidth,
          );
          if (progress === current.progress) return;
          current.progress = progress;
          setPreview({ taskId: current.taskId, mode: 'progress', deltaDays: 0, progress });
          return;
        }
        const deltaDays = computeDeltaDays(
          moveEvent.clientX - current.startClientX,
          current.pxPerDay,
        );
        if (deltaDays === current.deltaDays) return;
        current.deltaDays = deltaDays;
        setPreview({ taskId: current.taskId, mode: current.mode, deltaDays });
      };
      const onUp = (): void => endDrag(true);
      const onCancel = (): void => endDrag(false);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      detachRef.current = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      };
      setPreview({
        taskId: session.taskId,
        mode,
        deltaDays: 0,
        ...(mode === 'progress' && session.progress !== undefined
          ? { progress: session.progress }
          : {}),
      });
    },
    [endDrag, timeline],
  );

  // 卸载兜底：结束会话并还原全局样式
  useEffect(() => {
    return () => {
      sessionRef.current = null;
      detach();
      document.body.style.userSelect = '';
    };
  }, [detach]);

  return { preview, beginDrag, endDrag: () => endDrag(false) };
}

/** 松手提交：move → SNET（顺延）；resize → 反算工期（<1 取消） */
function commitDrag(session: DragSession, calendar: WorkCalendar | null): void {
  if (!calendar) return;
  const store = useProjectStore.getState();
  if (session.mode === 'move') {
    const newStart = resolveMovedStart(session.originalStart, session.deltaDays, calendar);
    store.updateProject((draft) => {
      const task = draft.tasks.find((t) => t.id === session.taskId);
      if (task) task.constraint = { type: 'SNET', date: newStart };
    }, '拖动任务');
    return;
  }
  const duration = resolveResizeDuration(
    session.originalStart,
    session.originalFinish,
    session.deltaDays,
    calendar,
  );
  if (duration === null) return; // 工期 <1 取消（主文档 6.5）
  store.updateProject((draft) => {
    const task = draft.tasks.find((t) => t.id === session.taskId);
    if (task) task.duration = duration;
  }, '调整工期');
}

/** 松手提交（progress，D-76）：写 task.progress，schedule 重算联动摘要加权；一次一条历史 */
function commitProgress(session: DragSession): void {
  const progress = session.progress;
  if (progress === undefined) return;
  useProjectStore.getState().updateProject((draft) => {
    const task = draft.tasks.find((t) => t.id === session.taskId);
    if (task) task.progress = progress;
  }, '更新进度');
}
