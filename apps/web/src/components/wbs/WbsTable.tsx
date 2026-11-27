/**
 * WBS 树表（主文档 2.3 / 12.4 M3-1）。
 * 11 列、行高 32px、表头吸顶、@tanstack/react-virtual 虚拟滚动。
 * WBS/开始/完成/关键列只读自 schedule 结果，不读持久化字段。
 */
import { useVirtualizer } from '@tanstack/react-virtual';
import { useMemo, useRef } from 'react';
import type { Dependency } from '@planmini/core';
import { computeVisibleRows } from '../../lib/wbsRows';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { useWbsEditing } from '../../hooks/useWbsEditing';
import { WbsRow } from './WbsRow';
import { WBS_COLUMNS, WBS_HEADER_HEIGHT, WBS_ROW_HEIGHT, WBS_TABLE_MIN_WIDTH } from './wbsColumns';

/** jsdom 等无 ResizeObserver 环境下的可视窗口回退值；浏览器中由实测接管 */
const INITIAL_VIEWPORT = { width: WBS_TABLE_MIN_WIDTH, height: 512 };
const OVERSCAN = 8;
const EMPTY_DEPENDENCIES: Dependency[] = [];

export function WbsTable() {
  const schedule = useProjectStore((state) => state.schedule);
  const dependencies = useProjectStore((state) => state.project?.dependencies) ?? EMPTY_DEPENDENCIES;
  const selectedTaskId = useProjectStore((state) => state.selectedTaskId);
  const selectTask = useProjectStore((state) => state.selectTask);
  const toggleCollapse = useProjectStore((state) => state.toggleCollapse);
  const editingCell = useUiStore((state) => state.editingCell);
  const beginEdit = useUiStore((state) => state.beginEdit);
  const endEdit = useUiStore((state) => state.endEdit);
  const showCritical = useUiStore((state) => state.showCritical);
  const { commit } = useWbsEditing();
  const scrollRef = useRef<HTMLDivElement | null>(null);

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

  return (
    <div className="flex h-full flex-col overflow-hidden" data-testid="wbs-table">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto" data-testid="wbs-scroll">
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
              >
                <span className="block truncate">{col.label}</span>
              </div>
            ))}
          </div>
          <div style={{ height: virtualizer.getTotalSize() - WBS_HEADER_HEIGHT, position: 'relative' }}>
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
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualItem.start - WBS_HEADER_HEIGHT}px)`,
                  }}
                  onSelect={selectTask}
                  onToggleCollapse={toggleCollapse}
                  onBeginEdit={beginEdit}
                  onCommitEdit={commit}
                  onEndEdit={endEdit}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
