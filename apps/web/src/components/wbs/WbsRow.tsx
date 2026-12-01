/**
 * WBS 表行组件（主文档 2.3）。
 * 只读渲染 + 行内编辑入口：摘要行加粗浅灰底、行首三角折叠；
 * 叶子行双击进入编辑（名称/类型/工期/负责人/进度/备注/前置任务）；
 * 关键列「是/否」恒为调度结果、红点随「关键路径」开关显隐；
 * 总浮时列只读展示（叶子/里程碑=自身值，摘要=后代最小浮时，D-84）；选中高亮 bg-blue-50。
 * 自定义列（D-86）追加在「备注」之后，摘要行也可编辑（不参与计算，纯记录）。
 */
import type { CSSProperties, DragEvent, MouseEvent } from 'react';
import { Fragment } from 'react';
import { getDescendantIds } from '@planmini/core';
import type { CustomColumn, Dependency, ScheduledTask } from '@planmini/core';
import { formatPredecessorText } from '../../lib/predecessorText';
import type { DropPosition } from '../../lib/taskTreeOps';
import type { EditableField, EditingCell, TaskDetailSection } from '../../store/uiStore';
import { useUiStore } from '../../store/uiStore';
import { CustomCellEditor } from './CustomCellEditor';
import { PredecessorCellEditor } from './PredecessorCellEditor';
import { WbsCellEditor } from './WbsCellEditor';
import {
  COLOR_NEAR_CRITICAL_TEXT,
  isNearCritical,
  WBS_COLUMNS,
  WBS_ROW_HEIGHT,
  type WbsColumnField,
} from './wbsColumns';

/** 当前生效列宽（UI 偏好，D-70 列宽拖拽），键 = 内置 field 或自定义列 id → px */
export type ColumnWidthLookup = (key: string) => number;

const TYPE_LABEL = { task: '任务', milestone: '里程碑' } as const;
/** 手动重点关注星标颜色（需求变更 2 / D-68：橙色，可点击整格切换） */
const FLAG_STAR_COLOR = '#F59E0B';

const LEAF_EDITABLE: EditableField[] = [
  'name',
  'type',
  'duration',
  'owner',
  'progress',
  'notes',
  'predecessors',
];

const DROP_HINT_SHADOW: Record<'before' | 'after', string> = {
  before: 'inset 0 2px 0 #2F6BFF',
  after: 'inset 0 -2px 0 #2F6BFF',
};

interface WbsRowProps {
  task: ScheduledTask;
  /** 全量任务列表（前置任务勾选面板的候选来源，D-83） */
  allTasks: ScheduledTask[];
  selected: boolean;
  /** 在多选集内（非主选；D-79 批量选择） */
  multiSelected: boolean;
  dependencies: Dependency[];
  wbsByTaskId: Map<string, string>;
  /** 项目自定义列定义（追加在「备注」之后；D-86） */
  customColumns: CustomColumn[];
  /** 当前生效列宽（D-70 列宽拖拽） */
  columnWidth: ColumnWidthLookup;
  /** 关键路径开关关闭时隐藏红点 */
  criticalVisible: boolean;
  editingCell: EditingCell | null;
  draggable: boolean;
  isDragging: boolean;
  /** 拖拽落点提示：目标行前/后/内部 */
  dropHint: DropPosition | null;
  style?: CSSProperties;
  /** 行点击：携带修饰键供上层区分单选/区间/多选切换（D-79） */
  onSelect(taskId: string, event: MouseEvent<HTMLDivElement>): void;
  onToggleCollapse(taskId: string): void;
  /** 切换手动标记重点关注（flagged，单击关键列格子；D-68） */
  onToggleFlag(taskId: string): void;
  /** 打开任务详情抽屉（双击只读单元格；M5-1；section 用于 ⚙ 直达依赖区，D-83） */
  onOpenDetail(taskId: string, section?: TaskDetailSection): void;
  onBeginEdit(cell: EditingCell): void;
  /** 提交编辑值；返回错误信息（红框）或 null（成功关闭） */
  onCommitEdit(cell: EditingCell, raw: string): string | null;
  onEndEdit(): void;
  onDragStart(taskId: string, event: DragEvent<HTMLDivElement>): void;
  onDragOver(taskId: string, event: DragEvent<HTMLDivElement>): void;
  onDrop(taskId: string, event: DragEvent<HTMLDivElement>): void;
  onDragEnd(): void;
}

export function canEditCell(field: WbsColumnField, task: ScheduledTask): boolean {
  if (field === 'wbs' || field === 'critical' || field === 'totalFloat') {
    return false;
  }
  // 摘要行两列日期只读（ADR-006：摘要数值全部由子任务汇总）
  if (task.isSummary) return field === 'name';
  // 里程碑开始可编辑（写 SNET，与甘特拖动语义一致，2.4.3）；完成跟随开始只读
  if (field === 'start') return true;
  if (field === 'finish') return task.type !== 'milestone';
  return (LEAF_EDITABLE as string[]).includes(field);
}

export function typeLabel(task: ScheduledTask): string {
  if (task.isSummary) return '摘要';
  return TYPE_LABEL[task.type];
}

/**
 * 总浮时列显示值（需求变更 16 / D-84）：
 * 叶子任务与里程碑显示自身 totalFloat（整数工作日，可为 0 与负数，负数照实显示）；
 * 摘要任务显示其后代中最小浮时（决定摘要缓冲的关键值），不读引擎对摘要自身算出的浮时。
 */
export function displayTotalFloat(task: ScheduledTask, allTasks: ScheduledTask[]): number {
  if (!task.isSummary) return task.totalFloat;
  const descendantIds = getDescendantIds(allTasks, task.id);
  if (descendantIds.length === 0) return task.totalFloat;
  const idSet = new Set(descendantIds);
  let min = Number.POSITIVE_INFINITY;
  for (const t of allTasks) {
    if (idSet.has(t.id) && t.totalFloat < min) min = t.totalFloat;
  }
  return Number.isFinite(min) ? min : task.totalFloat;
}

function cellValue(
  field: WbsColumnField,
  task: ScheduledTask,
  allTasks: ScheduledTask[],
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
    case 'totalFloat':
      return String(displayTotalFloat(task, allTasks));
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
  allTasks,
  selected,
  multiSelected,
  dependencies,
  wbsByTaskId,
  customColumns,
  columnWidth,
  criticalVisible,
  editingCell,
  draggable,
  isDragging,
  dropHint,
  style,
  onSelect,
  onToggleCollapse,
  onToggleFlag,
  onOpenDetail,
  onBeginEdit,
  onCommitEdit,
  onEndEdit,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: WbsRowProps) {
  /** 近关键阈值（D-84 追加）：展示偏好存 uiStore，行组件直接订阅保证即时生效 */
  const nearCriticalThreshold = useUiStore((state) => state.nearCriticalThreshold);
  const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
    event.stopPropagation();
    onSelect(task.id, event);
  };

  const editingField: WbsColumnField | null =
    editingCell?.taskId === task.id ? (editingCell.field as WbsColumnField) : null;

  const dropStyle: CSSProperties =
    dropHint === 'inside'
      ? { boxShadow: undefined }
      : dropHint === 'before' || dropHint === 'after'
        ? { boxShadow: DROP_HINT_SHADOW[dropHint] }
        : {};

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

  // 关键列：「是/否」恒为调度引擎判定结果（task.isCritical，与 Excel 导出一致）；
  // 红点只是视觉强调，随「关键路径」开关显隐；★ 为手动重点关注，不受开关影响。
  const renderCriticalCell = (width: number): JSX.Element => (
    <div
      data-testid={`wbs-cell-critical-${task.wbs}`}
      className="flex cursor-pointer items-center justify-center gap-0.5"
      style={{ width, flex: '0 0 auto' }}
      title={`${
        task.flagged ? '手动重点关注（单击取消）' : '单击标记重点关注；★ = 手动重点关注'
      }；红点随「关键路径」开关显隐；是/否始终为调度结果`}
      onClick={() => onToggleFlag(task.id)}
      onDoubleClick={() => onOpenDetail(task.id)}
    >
      {criticalVisible && task.isCritical ? (
        <span
          data-testid={`wbs-critical-${task.wbs}`}
          className="h-2 w-2 rounded-full bg-red-500"
          title="关键任务"
        />
      ) : null}
      <span
        data-testid={`wbs-critical-value-${task.wbs}`}
        className="text-xs leading-none"
        aria-hidden="true"
      >
        {task.isCritical ? '是' : '否'}
      </span>
      {task.flagged ? (
        <span
          data-testid={`wbs-flag-${task.wbs}`}
          className="text-xs leading-none"
          style={{ color: FLAG_STAR_COLOR }}
          aria-label="手动重点关注"
        >
          ★
        </span>
      ) : null}
    </div>
  );

  const renderPlainCell = (field: WbsColumnField, width: number): JSX.Element => {
    const display = cellValue(field, task, allTasks, dependencies, wbsByTaskId);
    const editable = canEditCell(field, task);
    const isEditing = editingField === field;
    const isPredecessors = field === 'predecessors';
    // 总浮时列 testid 用短名 float（D-84）：wbs-cell-float-{wbs}
    const testIdField = field === 'totalFloat' ? 'float' : field;
    // 近关键（D-84 追加）：非关键且 0 < 总浮时 ≤ 阈值 → 数值橙色提示；摘要行不参与
    const nearCritical = field === 'totalFloat' && isNearCritical(task, nearCriticalThreshold);
    return (
      <div
        key={field}
        data-testid={`wbs-cell-${testIdField}-${task.wbs}`}
        // h-full：空值单元格（如前置任务为空）内容高度为 0，会让双击热区消失
        // （真实浏览器下不可见/不可点，M7 E2E 发现）；撑满 32px 行高保证可点击
        className={`relative flex h-full items-center overflow-hidden px-2 ${editable ? 'cursor-cell' : ''} ${
          isPredecessors && editable ? 'group' : ''
        }`}
        style={{ width, flex: '0 0 auto' }}
        title={display}
        onDoubleClick={
          editable && !isEditing
            ? () => onBeginEdit({ taskId: task.id, field: field as EditableField })
            : () => onOpenDetail(task.id)
        }
      >
        {isEditing ? (
          isPredecessors ? (
            // D-83：前置任务默认打开勾选面板（含文本模式切换），见 PredecessorCellEditor
            <PredecessorCellEditor
              task={task}
              tasks={allTasks}
              dependencies={dependencies}
              commit={(raw) => onCommitEdit({ taskId: task.id, field: 'predecessors' }, raw)}
              onCancel={onEndEdit}
            />
          ) : (
            <WbsCellEditor
              field={field as EditableField}
              initialValue={editorInitialValue(field as EditableField, task, display)}
              commit={(raw) =>
                onCommitEdit({ taskId: task.id, field: field as EditableField }, raw)
              }
              onCancel={onEndEdit}
            />
          )
        ) : (
          <span
            className="block truncate"
            style={nearCritical ? { color: COLOR_NEAR_CRITICAL_TEXT } : undefined}
          >
            {display}
          </span>
        )}
        {isPredecessors && editable && !isEditing ? (
          // D-83 ⚙ 快速入口：hover 显示，单击打开任务详情抽屉并定位到「依赖」区
          <button
            type="button"
            data-testid={`predecessor-drawer-link-${task.wbs}`}
            title="打开任务详情：依赖"
            aria-label="打开任务详情：依赖"
            className="absolute top-0 right-0 z-10 flex h-4 w-4 items-center justify-center rounded bg-white/85 text-[10px] text-slate-400 opacity-0 hover:text-blue-600 group-hover:opacity-100"
            onClick={(event) => {
              event.stopPropagation();
              onOpenDetail(task.id, 'deps');
            }}
          >
            ⚙
          </button>
        ) : null}
      </div>
    );
  };

  // 自定义列（D-86）：摘要行也可编辑（不参与计算，纯记录）；值存字符串
  const editingCustomId =
    editingCell?.taskId === task.id && editingCell.field.startsWith('custom:')
      ? editingCell.field.slice('custom:'.length)
      : null;

  const renderCustomCell = (column: CustomColumn, width: number): JSX.Element => {
    const value = task.customFields?.[column.id] ?? '';
    const isEditing = editingCustomId === column.id;
    return (
      <div
        key={column.id}
        data-testid={`wbs-cell-custom-${column.id}-${task.wbs}`}
        className="relative flex h-full cursor-cell items-center overflow-hidden px-2"
        style={{ width, flex: '0 0 auto' }}
        title={value}
        onDoubleClick={() => onBeginEdit({ taskId: task.id, field: `custom:${column.id}` })}
      >
        {isEditing ? (
          <CustomCellEditor
            columnId={column.id}
            type={column.type}
            initialValue={value}
            commit={(raw) => onCommitEdit({ taskId: task.id, field: `custom:${column.id}` }, raw)}
            onCancel={onEndEdit}
          />
        ) : (
          <span className="block truncate">{value}</span>
        )}
      </div>
    );
  };

  // 选中态（需求变更 12 / D-79）：主选与多选行同为浅蓝底，主选行加强描边区分；
  // data-selected = 主选 ∪ 多选（等价标记，测试用 [data-testid][data-selected=true] 查询）
  const inSelection = selected || multiSelected;
  return (
    <div
      data-testid={`wbs-row-${task.wbs}`}
      data-task-id={task.id}
      data-selected={inSelection ? 'true' : undefined}
      data-primary-selected={selected ? 'true' : undefined}
      onClick={handleClick}
      draggable={draggable}
      onDragStart={(event) => onDragStart(task.id, event)}
      onDragOver={(event) => onDragOver(task.id, event)}
      onDrop={(event) => onDrop(task.id, event)}
      onDragEnd={onDragEnd}
      className={`flex items-center border-b border-slate-100 ${
        task.isSummary ? 'bg-slate-50 font-semibold text-slate-900' : 'text-slate-700'
      } ${inSelection ? 'bg-blue-50' : ''} ${
        selected ? 'outline outline-1 -outline-offset-1 outline-blue-500' : ''
      } ${dropHint === 'inside' ? 'bg-blue-100' : ''} ${isDragging ? 'opacity-50' : ''}`}
      style={{ height: WBS_ROW_HEIGHT, minWidth: 0, ...dropStyle, ...style }}
    >
      {WBS_COLUMNS.map((col) => {
        const width = columnWidth(col.field);
        // name/critical 列渲染函数返回的元素不带 key，用 Fragment 补上
        // （消除「Each child in a list should have a unique key」警告，D-84 收口顺带）
        if (col.field === 'name')
          return <Fragment key={col.field}>{renderNameCell(width)}</Fragment>;
        if (col.field === 'critical') {
          return <Fragment key={col.field}>{renderCriticalCell(width)}</Fragment>;
        }
        return renderPlainCell(col.field, width);
      })}
      {customColumns.map((column) => renderCustomCell(column, columnWidth(column.id)))}
    </div>
  );
}
