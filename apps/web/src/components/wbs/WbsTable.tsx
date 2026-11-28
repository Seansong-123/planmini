/**
 * WBS 树表（主文档 2.3 / 12.4 M3-1/M3-3）。
 * 11 列、行高 32px、表头吸顶、@tanstack/react-virtual 虚拟滚动、拖拽排序（插入线）。
 * WBS/开始/完成/关键列只读自 schedule 结果，不读持久化字段。
 * M4：外层可传入 scrollRef，供左右面板滚动同步（GanttChart）使用。
 */
import { useVirtualizer } from '@tanstack/react-virtual';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { DragEvent, RefObject } from 'react';
import type { Dependency } from '@planmini/core';
import { computeDropPosition, type DropPosition } from '../../lib/taskTreeOps';
import { computeVisibleRows } from '../../lib/wbsRows';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { useWbsEditing } from '../../hooks/useWbsEditing';
import { useWbsStructure } from '../../hooks/useWbsStructure';
import { WbsRow } from './WbsRow';
import { WBS_COLUMNS, WBS_HEADER_HEIGHT, WBS_ROW_HEIGHT, WBS_TABLE_MIN_WIDTH } from './wbsColumns';

/** jsdom 等无 ResizeObserver 环境下的可视窗口回退值；浏览器中由实测接管 */
const INITIAL_VIEWPORT = { width: WBS_TABLE_MIN_WIDTH, height: 512 };
const OVERSCAN = 8;
const EXPAND_DELAY_MS = 400;
const EMPTY_DEPENDENCIES: Dependency[] = [];

interface DropTarget {
  taskId: string;
  position: DropPosition;
}

export interface WbsTableProps {
  /**
   * 外部滚动容器引用：与右侧甘特图做 scrollTop 同步（M4-4）。
   * 类型用 RefObject<HTMLDivElement> 而非 RefObject<HTMLDivElement | null>：
   * TS 5.6 strictNullChecks 下后者与前者结构相同却判不可赋值（useRef<HTMLDivElement|null>
   * 产出的 MutableRefObject 可正常赋给本类型）。
   */
  outerScrollRef?: RefObject<HTMLDivElement> | undefined;
}

export function WbsTable({ outerScrollRef }: WbsTableProps) {
  const schedule = useProjectStore((state) => state.schedule);
  const dependencies =
    useProjectStore((state) => state.project?.dependencies) ?? EMPTY_DEPENDENCIES;
  const selectedTaskId = useProjectStore((state) => state.selectedTaskId);
  const selectTask = useProjectStore((state) => state.selectTask);
  const toggleCollapse = useProjectStore((state) => state.toggleCollapse);
  const openTaskDetail = useUiStore((state) => state.openTaskDetail);
  const editingCell = useUiStore((state) => state.editingCell);
  const beginEdit = useUiStore((state) => state.beginEdit);
  const endEdit = useUiStore((state) => state.endEdit);
  const showCritical = useUiStore((state) => state.showCritical);
  const { commit } = useWbsEditing();
  const structure = useWbsStructure();
  const fallbackRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = outerScrollRef ?? fallbackRef;

  const [dragSourceId, setDragSourceId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const expandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const rows = useMemo(() => (schedule ? computeVisibleRows(schedule.tasks) : []), [schedule]);
  const wbsByTaskId = useMemo(() => {
    const map = new Map<string, string>();
    for (const task of schedule?.tasks ?? []) map.set(task.id, task.wbs);
    return map;
  }, [schedule]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => WBS_ROW_HEIGHT,
    overscan: OVERSCAN,
    scrollMargin: WBS_HEADER_HEIGHT,
    initialRect: INITIAL_VIEWPORT,
  });

  const clearExpandTimer = useCallback((): void => {
    if (expandTimerRef.current !== null) {
      clearTimeout(expandTimerRef.current);
      expandTimerRef.current = null;
    }
  }, []);

  const clearDragState = useCallback((): void => {
    setDragSourceId(null);
    setDropTarget(null);
    clearExpandTimer();
  }, [clearExpandTimer]);

  const handleDragStart = useCallback((taskId: string, event: DragEvent<HTMLDivElement>) => {
    event.dataTransfer?.setData('text/plain', taskId);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    setDragSourceId(taskId);
  }, []);

  const handleDragOver = useCallback(
    (taskId: string, event: DragEvent<HTMLDivElement>): void => {
      if (!dragSourceId) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      const rect = event.currentTarget.getBoundingClientRect();
      const position = computeDropPosition(event.clientY, rect);
      setDropTarget((prev) =>
        prev?.taskId === taskId && prev.position === position ? prev : { taskId, position },
      );
      clearExpandTimer();
      const task = schedule?.byId[taskId];
      if (task?.isSummary && task.collapsed === true && position === 'inside') {
        // 悬停 400ms 自动展开（主文档 2.3.2）
        expandTimerRef.current = setTimeout(() => {
          expandTimerRef.current = null;
          toggleCollapse(taskId);
        }, EXPAND_DELAY_MS);
      }
    },
    [clearExpandTimer, dragSourceId, schedule, toggleCollapse],
  );

  const handleDrop = useCallback(
    (taskId: string, event: DragEvent<HTMLDivElement>): void => {
      event.preventDefault();
      if (dragSourceId && dropTarget?.taskId === taskId) {
        structure.moveByDrag(dragSourceId, dropTarget.taskId, dropTarget.position);
      }
      clearDragState();
    },
    [clearDragState, dragSourceId, dropTarget, structure],
  );

  return (
    <div className="flex h-full flex-col overflow-hidden" data-testid="wbs-table">
      {/* tabIndex=0：可滚动区域必须可键盘聚焦（axe scrollable-region-focusable） */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-auto"
        tabIndex={0}
        aria-label="WBS 任务列表"
        data-testid="wbs-scroll"
      >
        <div style={{ width: WBS_TABLE_MIN_WIDTH }}>
          <div
            data-testid="wbs-header"
            className="sticky top-0 z-10 flex items-center border-b border-slate-200 bg-slate-100 text-xs font-medium text-slate-600"
            style={{ height: WBS_HEADER_HEIGHT }}
          >
            {WBS_COLUMNS.map((col) => (
              <div
                key={col.field}
                data-testid="wbs-header-cell"
                className="overflow-hidden px-2"
                style={{ width: col.width, flex: '0 0 auto' }}
                title={col.hint}
              >
                <span className="block truncate">{col.label}</span>
              </div>
            ))}
          </div>
          <div
            style={{ height: virtualizer.getTotalSize() - WBS_HEADER_HEIGHT, position: 'relative' }}
          >
            {virtualizer.getVirtualItems().map((virtualItem) => {
              const task = rows[virtualItem.index];
              if (!task) return null;
              return (
                <WbsRow
                  key={task.id}
                  task={task}
                  selected={task.id === selectedTaskId}
                  dependencies={dependencies}
                  wbsByTaskId={wbsByTaskId}
                  criticalVisible={showCritical}
                  editingCell={editingCell}
                  draggable={!editingCell}
                  isDragging={dragSourceId === task.id}
                  dropHint={dropTarget?.taskId === task.id ? dropTarget.position : null}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualItem.start - WBS_HEADER_HEIGHT}px)`,
                  }}
                  onSelect={selectTask}
                  onToggleCollapse={toggleCollapse}
                  onToggleFlag={structure.toggleFlagged}
                  onOpenDetail={openTaskDetail}
                  onBeginEdit={beginEdit}
                  onCommitEdit={commit}
                  onEndEdit={endEdit}
                  onDragStart={handleDragStart}
                  onDragOver={handleDragOver}
                  onDrop={handleDrop}
                  onDragEnd={clearDragState}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
