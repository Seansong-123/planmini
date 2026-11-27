/**
 * WBS 表行组件（主文档 2.3）。
 * 只读渲染 + 行内编辑入口：摘要行加粗浅灰底、行首三角折叠；
 * 叶子行双击进入编辑（名称/类型/工期/负责人/进度/备注/前置任务）；
 * 关键列红点；选中高亮 bg-blue-50。
 */
import type { CSSProperties, MouseEvent } from 'react';
import type { Dependency, ScheduledTask } from '@planmini/core';
import { formatPredecessorText } from '../../lib/predecessorText';
import type { EditableField, EditingCell } from '../../store/uiStore';
import { WbsCellEditor } from './WbsCellEditor';
import { WBS_COLUMNS, WBS_ROW_HEIGHT, type WbsColumnField } from './wbsColumns';

const TYPE_LABEL = { task: '任务', milestone: '里程碑' } as const;

const LEAF_EDITABLE: EditableField[] = [
  'name',
  'type',
  'duration',
  'owner',
  'progress',
  'notes',
  'predecessors',
];

interface WbsRowProps {
  task: ScheduledTask;
  selected: boolean;
  dependencies: Dependency[];
  wbsByTaskId: Map<string, string>;
  /** 关键路径开关关闭时隐藏红点 */
  criticalVisible: boolean;
  editingCell: EditingCell | null;
  style?: CSSProperties;
  onSelect(taskId: string): void;
  onToggleCollapse(taskId: string): void;
  onBeginEdit(cell: EditingCell): void;
  /** 提交编辑值；返回错误信息（红框）或 null（成功关闭） */
  onCommitEdit(cell: EditingCell, raw: string): string | null;
  onEndEdit(): void;
}

export function canEditCell(field: WbsColumnField, task: ScheduledTask): boolean {
  if (field === 'wbs' || field === 'start' || field === 'finish' || field === 'critical') {
    return false;
  }
  if (task.isSummary) return field === 'name';
  return (LEAF_EDITABLE as string[]).includes(field);
}

export function typeLabel(task: ScheduledTask): string {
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

function editorInitialValue(field: EditableField, task: ScheduledTask, display: string): string {
  if (field === 'progress') return String(task.progress);
  if (field === 'type') return typeLabel(task);
  if (field === 'duration') return String(task.duration);
  if (field === 'name') return task.name;
  return display;
}

export function WbsRow({
  task,
  selected,
  dependencies,
  wbsByTaskId,
  criticalVisible,
  editingCell,
  style,
  onSelect,
  onToggleCollapse,
  onBeginEdit,
  onCommitEdit,
  onEndEdit,
}: WbsRowProps) {
  const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
    event.stopPropagation();
    onSelect(task.id);
  };

  const editingField: WbsColumnField | null = editingCell?.taskId === task.id
    ? (editingCell.field as WbsColumnField)
    : null;

  const renderNameCell = (width: number): JSX.Element => (
    <div
      data-testid={`wbs-cell-name-${task.wbs}`}
      className="flex items-center overflow-hidden px-2"
      style={{ width, flex: '0 0 auto' }}
      title={task.name}
      onDoubleClick={() => onBeginEdit({ taskId: task.id, field: 'name' })}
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
      {editingField === 'name' ? (
        <WbsCellEditor
          field="name"
          initialValue={task.name}
          commit={(raw) => onCommitEdit({ taskId: task.id, field: 'name' }, raw)}
          onCancel={onEndEdit}
        />
      ) : (
        <span className="truncate" style={{ paddingLeft: task.level * 16 }}>
          {task.name}
        </span>
      )}
    </div>
  );

  const renderCriticalCell = (width: number): JSX.Element => (
    <div
      data-testid={`wbs-cell-critical-${task.wbs}`}
      className="flex items-center justify-center"
      style={{ width, flex: '0 0 auto' }}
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

  const renderPlainCell = (field: WbsColumnField, width: number): JSX.Element => {
    const display = cellValue(field, task, dependencies, wbsByTaskId);
    const editable = canEditCell(field, task);
    const isEditing = editingField === field;
    return (
      <div
        key={field}
        data-testid={`wbs-cell-${field}-${task.wbs}`}
        className={`overflow-hidden px-2 ${editable ? 'cursor-cell' : ''}`}
        style={{ width, flex: '0 0 auto' }}
        title={display}
        onDoubleClick={
          editable && !isEditing
            ? () => onBeginEdit({ taskId: task.id, field: field as EditableField })
            : undefined
        }
      >
        {isEditing ? (
          <WbsCellEditor
            field={field as EditableField}
            initialValue={editorInitialValue(field as EditableField, task, display)}
            commit={(raw) => onCommitEdit({ taskId: task.id, field: field as EditableField }, raw)}
            onCancel={onEndEdit}
          />
        ) : (
          <span className="block truncate">{display}</span>
        )}
      </div>
    );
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
        if (col.field === 'name') return renderNameCell(col.width);
        if (col.field === 'critical') return renderCriticalCell(col.width);
        return renderPlainCell(col.field, col.width);
      })}
    </div>
  );
}
