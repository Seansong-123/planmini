/**
 * WBS 树表（主文档 2.3 / 12.4 M3-1/M3-3）。
 * 12 列（主文档 11 列 + D-84 总浮时）+ 项目自定义列（D-86，追加在备注之后）、
 * 行高 32px、表头吸顶、@tanstack/react-virtual 虚拟滚动、拖拽排序（插入线）。
 * 列宽可拖拽调整（需求变更 4 / D-70）：列头右缘分隔线拖拽 + 双击恢复默认，
 * localStorage 持久化（UI 偏好，不进撤销历史）。自定义列列宽按列 id 存储。
 * 自定义列列头：双击改名（内联校验）、hover ✕ 删除（二次确认，删列同时清值）。
 * M4：外层可传入 scrollRef，供左右面板滚动同步（GanttChart）使用。
 */
import { useVirtualizer } from '@tanstack/react-virtual';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent, MouseEvent as ReactMouseEvent, RefObject } from 'react';
import type { CustomColumn, CustomColumnType, Dependency } from '@planmini/core';
import { computeDropPosition, type DropPosition } from '../../lib/taskTreeOps';
import { computeVisibleRows, filterVisibleIds } from '../../lib/wbsRows';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { useCustomColumns } from '../../hooks/useCustomColumns';
import { useWbsEditing } from '../../hooks/useWbsEditing';
import { useWbsStructure } from '../../hooks/useWbsStructure';
import { WbsRow } from './WbsRow';
import {
  defaultWidthForKey,
  WBS_COLUMNS,
  WBS_HEADER_HEIGHT,
  WBS_ROW_HEIGHT,
  WBS_TABLE_MIN_WIDTH,
} from './wbsColumns';

/** jsdom 等无 ResizeObserver 环境下的可视窗口回退值；浏览器中由实测接管 */
const INITIAL_VIEWPORT = { width: WBS_TABLE_MIN_WIDTH, height: 512 };
const OVERSCAN = 8;
const EXPAND_DELAY_MS = 400;
const EMPTY_DEPENDENCIES: Dependency[] = [];
const EMPTY_CUSTOM: CustomColumn[] = [];

interface DropTarget {
  taskId: string;
  position: DropPosition;
}

interface ColumnResizeState {
  /** 内置列 field 或自定义列 id */
  key: string;
  /** 自定义列类型（决定钳制下限与默认宽；内置列为 undefined） */
  type: CustomColumnType | undefined;
  startX: number;
  startWidth: number;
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
  const selectedTaskIds = useUiStore((state) => state.selectedTaskIds);
  const setSelectedTaskIds = useUiStore((state) => state.setSelectedTaskIds);
  const toggleSelectedTaskId = useUiStore((state) => state.toggleSelectedTaskId);
  const openTaskDetail = useUiStore((state) => state.openTaskDetail);
  const editingCell = useUiStore((state) => state.editingCell);
  const beginEdit = useUiStore((state) => state.beginEdit);
  const endEdit = useUiStore((state) => state.endEdit);
  const showCritical = useUiStore((state) => state.showCritical);
  const columnWidths = useUiStore((state) => state.columnWidths);
  const setColumnWidth = useUiStore((state) => state.setColumnWidth);
  const resetColumnWidth = useUiStore((state) => state.resetColumnWidth);
  const persistColumnWidths = useUiStore((state) => state.persistColumnWidths);
  const customColumns = useProjectStore((state) => state.project?.customColumns) ?? EMPTY_CUSTOM;
  const { commit } = useWbsEditing();
  const { renameColumn, removeColumn } = useCustomColumns();
  const structure = useWbsStructure();
  const fallbackRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = outerScrollRef ?? fallbackRef;

  const [dragSourceId, setDragSourceId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const expandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [columnResize, setColumnResize] = useState<ColumnResizeState | null>(null);
  /** 自定义列改名（双击列头）：id + 草稿 + 内联错误 */
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  /** 自定义列删除二次确认 */
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const rows = useMemo(() => (schedule ? computeVisibleRows(schedule.tasks) : []), [schedule]);
  /** 多选集（D-79）：store 里的集合按可见行过滤（折叠摘要的后代不参与高亮与批量操作） */
  const multiSelectedIds = useMemo(
    () => (schedule ? filterVisibleIds(schedule.tasks, selectedTaskIds) : []),
    [schedule, selectedTaskIds],
  );
  const multiSelectedSet = useMemo(() => new Set(multiSelectedIds), [multiSelectedIds]);
  const wbsByTaskId = useMemo(() => {
    const map = new Map<string, string>();
    for (const task of schedule?.tasks ?? []) map.set(task.id, task.wbs);
    return map;
  }, [schedule]);
  const customColumnById = useMemo(
    () => new Map(customColumns.map((column) => [column.id, column])),
    [customColumns],
  );

  /** 当前生效列宽查找（D-70；自定义列无存储值时按类型默认宽，D-86） */
  const columnWidth = useCallback(
    (key: string): number =>
      columnWidths[key] ?? defaultWidthForKey(key, customColumnById.get(key)?.type),
    [columnWidths, customColumnById],
  );
  /** 实际表宽 = 当前各列宽之和（含自定义列；拖拽中随预览变化，超出面板出现横向滚动） */
  const tableWidth = useMemo(
    () =>
      WBS_COLUMNS.reduce((sum, col) => sum + columnWidth(col.field), 0) +
      customColumns.reduce((sum, column) => sum + columnWidth(column.id), 0),
    [columnWidth, customColumns],
  );

  // 列宽拖拽（D-70）：mousemove 实时预览（store 内钳制），mouseup 落盘；
  // 拖拽期间 user-select:none 防止选中文字，与行内编辑互不影响（热区只在列头边缘）
  useEffect(() => {
    if (!columnResize) return;
    const { key, type, startX, startWidth } = columnResize;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    const onMove = (event: MouseEvent): void => {
      setColumnWidth(key, startWidth + (event.clientX - startX), type);
    };
    const onUp = (): void => {
      document.body.style.userSelect = previousUserSelect;
      persistColumnWidths();
      setColumnResize(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.userSelect = previousUserSelect;
    };
  }, [columnResize, persistColumnWidths, setColumnWidth]);

  const beginColumnResize = useCallback(
    (
      key: string,
      type: CustomColumnType | undefined,
      event: ReactMouseEvent<HTMLDivElement>,
    ): void => {
      event.preventDefault();
      event.stopPropagation();
      setColumnResize({ key, type, startX: event.clientX, startWidth: columnWidth(key) });
    },
    [columnWidth],
  );

  const startRename = useCallback((column: CustomColumn): void => {
    setRenamingId(column.id);
    setRenameDraft(column.label);
    setRenameError(null);
    setDeletingId(null);
  }, []);

  const finishRename = useCallback(
    (id: string): void => {
      const error = renameColumn(id, renameDraft);
      if (error !== null) {
        setRenameError(error);
        return;
      }
      setRenamingId(null);
      setRenameError(null);
    },
    [renameColumn, renameDraft],
  );

  /**
   * 行点击选择（需求变更 12 / D-79）：
   * - Shift+点击：从主选（锚点）到点击行的所有可见行按顺序加入多选集，主选不变；
   * - Ctrl/Cmd+点击：toggle 该行加入/移出多选集，主选不变（锚点语义，M3/M5 沿用主选）；
   * - 单击（无修饰键）：回到单选（清多选集 + 设主选，既有行为）。
   */
  const handleRowSelect = useCallback(
    (taskId: string, event: ReactMouseEvent<HTMLDivElement>): void => {
      const visibleIds = rows.map((row) => row.id);
      if (event.shiftKey) {
        const anchorIndex = selectedTaskId === null ? -1 : visibleIds.indexOf(selectedTaskId);
        const targetIndex = visibleIds.indexOf(taskId);
        if (anchorIndex === -1 || targetIndex === -1) {
          // 无有效主选锚点时退化为单选
          setSelectedTaskIds([]);
          selectTask(taskId);
          return;
        }
        const [from, to] =
          anchorIndex <= targetIndex ? [anchorIndex, targetIndex] : [targetIndex, anchorIndex];
        setSelectedTaskIds(visibleIds.slice(from, to + 1));
        return;
      }
      if (event.ctrlKey || event.metaKey) {
        toggleSelectedTaskId(taskId);
        return;
      }
      setSelectedTaskIds([]);
      selectTask(taskId);
    },
    [rows, selectTask, selectedTaskId, setSelectedTaskIds, toggleSelectedTaskId],
  );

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
        <div style={{ width: tableWidth }}>
          <div
            data-testid="wbs-header"
            className="sticky top-0 z-10 flex items-center border-b border-slate-200 bg-slate-100 text-xs font-medium text-slate-600"
            style={{ height: WBS_HEADER_HEIGHT }}
          >
            {WBS_COLUMNS.map((col) => (
              <div
                key={col.field}
                data-testid="wbs-header-cell"
                className="relative overflow-hidden px-2"
                style={{ width: columnWidth(col.field), flex: '0 0 auto' }}
                title={col.hint}
              >
                <span className="block truncate">{col.label}</span>
                {/* 列宽拖拽分隔线（需求变更 4 / D-70）：热区 8px（w-2=px-2 内边距宽）
                    完全在列头内侧 —— 曾用 right:-3 外伸 3px，被 overflow-hidden 裁掉
                    后热区只剩 3px（P2 缺陷）；w-2 恰覆盖右内边距，不遮挡列名文本 */}
                <div
                  data-testid={`column-resizer-${col.field}`}
                  className="absolute top-0 right-0 z-10 h-full w-2 cursor-col-resize hover:bg-blue-200"
                  onMouseDown={(event) => beginColumnResize(col.field, undefined, event)}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    resetColumnWidth(col.field);
                  }}
                />
              </div>
            ))}
            {/* 自定义列列头（D-86）：双击改名、hover ✕ 删除（二次确认）、列宽拖拽复用既有机制 */}
            {customColumns.map((column) => (
              <div
                key={column.id}
                data-testid="wbs-header-cell"
                data-column-id={column.id}
                className="group relative overflow-hidden px-2"
                style={{ width: columnWidth(column.id), flex: '0 0 auto' }}
                title={column.label}
                onDoubleClick={(event) => {
                  event.stopPropagation();
                  startRename(column);
                }}
              >
                {renamingId === column.id ? (
                  <div className="flex h-full flex-col justify-center">
                    <input
                      data-testid={`column-rename-input-${column.id}`}
                      className={`h-5 w-full rounded border px-1 text-xs leading-none outline-none ${
                        renameError ? 'border-red-500 bg-red-50' : 'border-blue-400'
                      }`}
                      value={renameDraft}
                      aria-invalid={renameError !== null}
                      autoFocus
                      onChange={(event) => {
                        setRenameDraft(event.target.value);
                        if (renameError !== null) setRenameError(null);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          finishRename(column.id);
                        } else if (event.key === 'Escape') {
                          event.preventDefault();
                          setRenamingId(null);
                          setRenameError(null);
                        }
                      }}
                      onBlur={() => {
                        setRenamingId(null);
                        setRenameError(null);
                      }}
                    />
                    {renameError ? (
                      <span
                        data-testid="column-rename-error"
                        className="mt-0.5 truncate text-[10px] text-red-600"
                        title={renameError}
                      >
                        {renameError}
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <span className="block truncate pr-4">{column.label}</span>
                )}
                {renamingId !== column.id && deletingId !== column.id ? (
                  <button
                    type="button"
                    data-testid={`column-delete-${column.id}`}
                    title="删除列（同时清除所有任务该列的值）"
                    aria-label={`删除列 ${column.label}`}
                    className="absolute top-0 right-2 z-10 flex h-4 w-4 items-center justify-center rounded text-[10px] text-slate-400 opacity-0 hover:bg-red-100 hover:text-red-600 group-hover:opacity-100"
                    onClick={(event) => {
                      event.stopPropagation();
                      setDeletingId(column.id);
                    }}
                  >
                    ✕
                  </button>
                ) : null}
                {deletingId === column.id ? (
                  <div className="absolute inset-0 z-20 flex items-center gap-1 bg-slate-100 px-1">
                    <span className="truncate text-[10px]" title={`删除「${column.label}」？`}>
                      删除?
                    </span>
                    <button
                      type="button"
                      data-testid={`column-delete-confirm-${column.id}`}
                      className="rounded bg-red-600 px-1 text-[10px] text-white hover:bg-red-700"
                      onClick={(event) => {
                        event.stopPropagation();
                        removeColumn(column.id);
                        setDeletingId(null);
                      }}
                    >
                      删
                    </button>
                    <button
                      type="button"
                      data-testid={`column-delete-cancel-${column.id}`}
                      className="rounded border border-slate-300 px-1 text-[10px] text-slate-600"
                      onClick={(event) => {
                        event.stopPropagation();
                        setDeletingId(null);
                      }}
                    >
                      取消
                    </button>
                  </div>
                ) : null}
                <div
                  data-testid={`column-resizer-${column.id}`}
                  className="absolute top-0 right-0 z-10 h-full w-2 cursor-col-resize hover:bg-blue-200"
                  onMouseDown={(event) => beginColumnResize(column.id, column.type, event)}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    resetColumnWidth(column.id, column.type);
                  }}
                />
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
                  allTasks={schedule?.tasks ?? []}
                  selected={task.id === selectedTaskId}
                  multiSelected={multiSelectedSet.has(task.id)}
                  dependencies={dependencies}
                  wbsByTaskId={wbsByTaskId}
                  customColumns={customColumns}
                  columnWidth={columnWidth}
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
                  onSelect={handleRowSelect}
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
