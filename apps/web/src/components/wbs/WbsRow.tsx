/**
 * WBS 表行组件（主文档 2.3）。
 * M3-1：只读渲染；摘要行加粗浅灰底、行首三角折叠；关键列红点。
 * 选中高亮 bg-blue-50（主文档 2.4.1 选中态）。
 */
import type { CSSProperties, MouseEvent } from 'react';
import type { Dependency, ScheduledTask } from '@planmini/core';
import { formatPredecessorText } from '../../lib/predecessorText';
import { WBS_COLUMNS, WBS_ROW_HEIGHT, type WbsColumnField } from './wbsColumns';

const TYPE_LABEL = { task: '任务', milestone: '里程碑' } as const;

interface WbsRowProps {
  task: ScheduledTask;
  selected: boolean;
  dependencies: Dependency[];
  wbsByTaskId: Map<string, string>;
  /** 关键路径开关关闭时隐藏红点（M3-4 接入） */
  criticalVisible: boolean;
  style?: CSSProperties;
  onSelect(taskId: string): void;
  onToggleCollapse(taskId: string): void;
}

function typeLabel(task: ScheduledTask): string {
  if (task.isSummary) return '摘要';
  return TYPE_LABEL[task.type];
}

function cellValue(
  field: WbsColumnField,
  task: ScheduledTask,
  dependencies: Dependency[],
  wbsByTaskId: Map<string, string>,
): string {
  switch (field) {
    case 'wbs':
      return task.wbs;
    case 'name':
      return task.name;
    case 'type':
      return typeLabel(task);
    case 'duration':
      return String(task.duration);
    case 'start':
      return task.start;
    case 'finish':
      return task.finish;
    case 'predecessors':
      return task.isSummary ? '' : formatPredecessorText(task.id, dependencies, wbsByTaskId);
    case 'owner':
      return task.owner;
    case 'progress':
      return `${task.progress}%`;
    case 'critical':
      return '';
    case 'notes':
      return task.notes;
  }
}

export function WbsRow({
  task,
  selected,
  dependencies,
  wbsByTaskId,
  criticalVisible,
  style,
  onSelect,
  onToggleCollapse,
}: WbsRowProps) {
  const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
    event.stopPropagation();
    onSelect(task.id);
  };

  return (
    <div
      data-testid={`wbs-row-${task.wbs}`}
      data-task-id={task.id}
      onClick={handleClick}
      className={`flex items-center border-b border-slate-100 ${
        task.isSummary ? 'bg-slate-50 font-semibold text-slate-900' : 'text-slate-700'
      } ${selected ? 'bg-blue-50' : ''}`}
      style={{ height: WBS_ROW_HEIGHT, minWidth: 0, ...style }}
    >
      {WBS_COLUMNS.map((col) => {
        if (col.field === 'name') {
          return (
            <div
              key={col.field}
              data-testid={`wbs-cell-name-${task.wbs}`}
              className="flex items-center overflow-hidden px-2"
              style={{ width: col.width, flex: '0 0 auto' }}
              title={task.name}
            >
              {task.isSummary ? (
                <button
                  type="button"
                  data-testid={`wbs-toggle-${task.wbs}`}
                  className="mr-1 w-4 shrink-0 text-left text-xs text-slate-500"
                  aria-label={task.collapsed ? '展开' : '折叠'}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleCollapse(task.id);
                  }}
                >
                  {task.collapsed ? '▶' : '▼'}
                </button>
              ) : (
                <span className="mr-1 w-4 shrink-0" />
              )}
              <span className="truncate" style={{ paddingLeft: task.level * 16 }}>
                {task.name}
              </span>
            </div>
          );
        }
        if (col.field === 'critical') {
          return (
            <div
              key={col.field}
              data-testid={`wbs-cell-critical-${task.wbs}`}
              className="flex items-center justify-center"
              style={{ width: col.width, flex: '0 0 auto' }}
            >
              {criticalVisible && task.isCritical ? (
                <span
                  data-testid={`wbs-critical-${task.wbs}`}
                  className="h-2 w-2 rounded-full bg-red-500"
                  title="关键任务"
                />
              ) : null}
            </div>
          );
        }
        return (
          <div
            key={col.field}
            data-testid={`wbs-cell-${col.field}-${task.wbs}`}
            className="overflow-hidden px-2"
            style={{ width: col.width, flex: '0 0 auto' }}
            title={cellValue(col.field, task, dependencies, wbsByTaskId)}
          >
            <span className="block truncate">{cellValue(col.field, task, dependencies, wbsByTaskId)}</span>
          </div>
        );
      })}
    </div>
  );
}
