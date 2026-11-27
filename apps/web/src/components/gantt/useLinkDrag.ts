/**
 * 拖拽建依赖会话 hook（主文档 2.4.2 / 6.5 / 12.6 M5-3）。
 * 从任务条右端「拖出依赖」连接点按下 → window pointermove 计算悬停目标行 →
 * pointerup 弹出类型/lag 选择浮层（默认 FS+0）→ confirmLink 校验后一次性写入。
 * 阻止：自依赖 / 摘要端点 / 重复依赖 / 成环（复用 validateNewDependency，返回原因）。
 * 悬停行 y → 行号换算基于 gantt-rows 容器（行高 32px，与虚拟滚动定位一致）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { DependencyType, ScheduledTask } from '@planmini/core';
import { useProjectStore } from '../../store/projectStore';
import { validateNewDependency } from '../../lib/dependencyOps';
import { newId } from '../../lib/id';
import type { DragPointerLike } from './useGanttDrag';
import type { GanttTimeline } from './timeline';

export interface LinkDragState {
  sourceId: string;
  /** 指针位置（相对 gantt-rows 容器左上角，px） */
  x: number;
  y: number;
  /** 悬停的合法目标行任务 ID（摘要/自身/行外为 null） */
  targetId: string | null;
}

/** 松手后待确认的依赖（弹层输入，确认才写库） */
export interface PendingLink {
  sourceId: string;
  targetId: string;
  /** 弹层锚点（容器坐标） */
  x: number;
  y: number;
}

const GANTT_ROW_HEIGHT_PX = 32;

export interface UseLinkDragParams {
  timeline: GanttTimeline | null;
  /** 可视行列表（computeVisibleRows，行 i 的 y = i × 32） */
  rows: ScheduledTask[];
  /** gantt-rows 容器引用（坐标换算基准） */
  containerRef: RefObject<HTMLDivElement>;
}

interface LinkSession {
  sourceId: string;
}

export function useLinkDrag({ timeline, rows, containerRef }: UseLinkDragParams) {
  const [linkDrag, setLinkDrag] = useState<LinkDragState | null>(null);
  const [pendingLink, setPendingLink] = useState<PendingLink | null>(null);
  const sessionRef = useRef<LinkSession | null>(null);
  const detachRef = useRef<(() => void) | null>(null);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const detach = useCallback((): void => {
    detachRef.current?.();
    detachRef.current = null;
  }, []);

  const endLinkDrag = useCallback(
    (pointer: { x: number; y: number; targetId: string | null } | null): void => {
      const session = sessionRef.current;
      sessionRef.current = null;
      detach();
      document.body.style.userSelect = '';
      setLinkDrag(null);
      if (!session || !pointer) return;
      if (pointer.targetId) {
        setPendingLink({
          sourceId: session.sourceId,
          targetId: pointer.targetId,
          x: pointer.x,
          y: pointer.y,
        });
      }
    },
    [detach],
  );

  const beginLinkDrag = useCallback(
    (task: ScheduledTask, event: DragPointerLike): void => {
      if (!timeline || task.isSummary || sessionRef.current !== null) return;
      sessionRef.current = { sourceId: task.id };
      document.body.style.userSelect = 'none';
      const rect = containerRef.current?.getBoundingClientRect();
      const originX = event.clientX - (rect?.left ?? 0);
      const originY = event.clientY - (rect?.top ?? 0);
      setLinkDrag({ sourceId: task.id, x: originX, y: originY, targetId: null });
      try {
        const el = event.currentTarget as HTMLElement | null;
        el?.setPointerCapture?.(event.pointerId);
      } catch {
        // jsdom 无 pointer capture；window 监听兜底
      }
      const onMove = (moveEvent: PointerEvent): void => {
        const session = sessionRef.current;
        if (!session) return;
        const containerRect = containerRef.current?.getBoundingClientRect();
        const x = moveEvent.clientX - (containerRect?.left ?? 0);
        const y = moveEvent.clientY - (containerRect?.top ?? 0);
        const rowIndex = Math.floor(y / GANTT_ROW_HEIGHT_PX);
        const target = rowsRef.current[rowIndex];
        const valid =
          target && !target.isSummary && target.id !== session.sourceId ? target.id : null;
        setLinkDrag({ sourceId: session.sourceId, x, y, targetId: valid });
      };
      const onUp = (upEvent: PointerEvent): void => {
        const containerRect = containerRef.current?.getBoundingClientRect();
        const x = upEvent.clientX - (containerRect?.left ?? 0);
        const y = upEvent.clientY - (containerRect?.top ?? 0);
        const rowIndex = Math.floor(y / GANTT_ROW_HEIGHT_PX);
        const target = rowsRef.current[rowIndex];
        const valid =
          target && !target.isSummary && target.id !== sessionRef.current?.sourceId
            ? target.id
            : null;
        endLinkDrag({ x, y, targetId: valid });
      };
      const onCancel = (): void => endLinkDrag(null);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      detachRef.current = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      };
    },
    [containerRef, endLinkDrag, timeline],
  );

  /** 弹层确认：非法返回原因（弹层保留），合法写库并关闭 */
  const confirmLink = useCallback((type: DependencyType, lag: number): string | null => {
    const pending = pendingLinkRef.current;
    if (!pending) return null;
    const store = useProjectStore.getState();
    const schedule = store.schedule;
    const dependencies = store.project?.dependencies ?? [];
    if (!schedule) return '项目未加载';
    const summaryIds = new Set(
      schedule.tasks.filter((task) => task.isSummary).map((task) => task.id),
    );
    const reason = validateNewDependency(
      dependencies,
      { predecessorId: pending.sourceId, successorId: pending.targetId },
      summaryIds,
    );
    if (reason) return reason;
    store.updateProject((draft) => {
      draft.dependencies.push({
        id: newId(),
        predecessorId: pending.sourceId,
        successorId: pending.targetId,
        type,
        lag,
      });
    }, '创建依赖');
    pendingLinkRef.current = null;
    setPendingLink(null);
    return null;
  }, []);

  const cancelLink = useCallback((): void => {
    pendingLinkRef.current = null;
    setPendingLink(null);
  }, []);

  const pendingLinkRef = useRef<PendingLink | null>(null);
  pendingLinkRef.current = pendingLink;

  useEffect(() => {
    return () => {
      sessionRef.current = null;
      detach();
      document.body.style.userSelect = '';
    };
  }, [detach]);

  return { linkDrag, pendingLink, beginLinkDrag, confirmLink, cancelLink };
}
