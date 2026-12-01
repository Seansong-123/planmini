/**
 * WBS 工具栏（主文档 2.3.2 / 12.4 M3-4 / 2.4.2 M4）。
 * 添加任务 / 添加子任务 / 添加里程碑 / 删除 / 升级 / 降级；
 * 链接（M5）为占位禁用按钮；缩放（日/周/月/季）控制右侧甘特图；
 * 关键路径开关控制红点列与甘特红色高亮。
 * 自定义列（需求变更 17 / D-86）：「+ 列」打开小弹层（列名 + 类型三选）。
 */
import { useMemo, useState } from 'react';
import type { CustomColumnType } from '@planmini/core';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { useCustomColumns } from '../../hooks/useCustomColumns';
import { GANTT_ZOOM_LABELS, GANTT_ZOOM_ORDER } from '../../lib/ganttZoom';
import { filterVisibleIds } from '../../lib/wbsRows';
import { TOOLBAR_HEIGHT } from '../layout/layoutConstants';
import type { WbsStructureApi } from '../../hooks/useWbsStructure';

interface WbsToolbarProps {
  structure: WbsStructureApi;
  onRequestDelete(taskId: string): void;
}

const BUTTON_CLASS =
  'rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40';

const PLACEHOLDER_CLASS =
  'cursor-not-allowed rounded border border-slate-200 px-3 py-1.5 text-sm text-slate-400';

export function WbsToolbar({ structure, onRequestDelete }: WbsToolbarProps) {
  const selectedTaskId = useProjectStore((state) => state.selectedTaskId);
  const schedule = useProjectStore((state) => state.schedule);
  const selectedTaskIds = useUiStore((state) => state.selectedTaskIds);
  const showCritical = useUiStore((state) => state.showCritical);
  const toggleShowCritical = useUiStore((state) => state.toggleShowCritical);
  const zoomLevel = useUiStore((state) => state.zoomLevel);
  const setZoomLevel = useUiStore((state) => state.setZoomLevel);

  // 自定义列（D-86）：「+ 列」小弹层
  const { addColumn } = useCustomColumns();
  const [addColumnOpen, setAddColumnOpen] = useState(false);
  const [columnName, setColumnName] = useState('');
  const [columnType, setColumnType] = useState<CustomColumnType>('text');
  const [columnError, setColumnError] = useState<string | null>(null);

  const closeAddColumn = (): void => {
    setAddColumnOpen(false);
    setColumnName('');
    setColumnType('text');
    setColumnError(null);
  };

  const submitAddColumn = (): void => {
    const error = addColumn(columnName, columnType);
    if (error !== null) {
      setColumnError(error);
      return;
    }
    closeAddColumn();
  };

  // 多选态（需求变更 12 / D-79）：可见多选 ≥2 行时升降级作用于整组
  const multiIds = useMemo(
    () => (schedule ? filterVisibleIds(schedule.tasks, selectedTaskIds) : []),
    [schedule, selectedTaskIds],
  );
  const isMulti = multiIds.length >= 2;
  const hasSelection = selectedTaskId !== null || multiIds.length > 0;
  const outdentTitle = isMulti
    ? `批量升级：作用于选中的 ${multiIds.length} 行（一次撤销）`
    : '升级选中行（Shift+Tab）';
  const indentTitle = isMulti
    ? `批量降级：作用于选中的 ${multiIds.length} 行（一次撤销）`
    : '降级选中行（Tab）';

  return (
    <div
      className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-2"
      style={{ height: TOOLBAR_HEIGHT }}
      data-testid="wbs-toolbar"
    >
      <button
        type="button"
        className={BUTTON_CLASS}
        data-testid="toolbar-add-task"
        onClick={() => structure.addTaskAfter(selectedTaskId)}
      >
        +任务
      </button>
      <button
        type="button"
        className={BUTTON_CLASS}
        data-testid="toolbar-add-subtask"
        disabled={!selectedTaskId}
        onClick={() => selectedTaskId && structure.addChild(selectedTaskId)}
      >
        +子任务
      </button>
      <button
        type="button"
        className={BUTTON_CLASS}
        data-testid="toolbar-add-milestone"
        onClick={() => structure.addTaskAfter(selectedTaskId, 'milestone')}
      >
        +里程碑
      </button>
      <div className="relative">
        <button
          type="button"
          className={BUTTON_CLASS}
          data-testid="toolbar-add-column"
          onClick={() => {
            setAddColumnOpen((open) => !open);
            setColumnError(null);
          }}
        >
          + 列
        </button>
        {addColumnOpen ? (
          <div
            data-testid="add-column-popover"
            className="absolute top-full left-0 z-30 mt-1 w-56 rounded border border-slate-200 bg-white p-3 text-sm shadow-lg"
          >
            <label className="block text-xs text-slate-600">
              列名
              <input
                data-testid="add-column-name"
                className={`mt-1 h-7 w-full rounded border px-2 text-sm outline-none ${
                  columnError ? 'border-red-500' : 'border-slate-300'
                }`}
                value={columnName}
                autoFocus
                onChange={(event) => {
                  setColumnName(event.target.value);
                  if (columnError !== null) setColumnError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    submitAddColumn();
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    closeAddColumn();
                  }
                }}
              />
            </label>
            <label className="mt-2 block text-xs text-slate-600">
              类型
              <select
                data-testid="add-column-type"
                className="mt-1 h-7 w-full rounded border border-slate-300 px-1 text-sm"
                value={columnType}
                onChange={(event) => setColumnType(event.target.value as CustomColumnType)}
              >
                <option value="text">文本</option>
                <option value="date">日期</option>
                <option value="number">数字</option>
              </select>
            </label>
            {columnError ? (
              <p data-testid="add-column-error" className="mt-1 text-xs text-red-600">
                {columnError}
              </p>
            ) : null}
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                data-testid="add-column-confirm"
                className="rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700"
                onClick={submitAddColumn}
              >
                确定
              </button>
              <button
                type="button"
                data-testid="add-column-cancel"
                className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                onClick={closeAddColumn}
              >
                取消
              </button>
            </div>
          </div>
        ) : null}
      </div>
      <button
        type="button"
        className={BUTTON_CLASS}
        data-testid="toolbar-delete"
        disabled={!selectedTaskId}
        onClick={() => selectedTaskId && onRequestDelete(selectedTaskId)}
      >
        删除
      </button>
      <button
        type="button"
        className={BUTTON_CLASS}
        data-testid="toolbar-outdent"
        title={outdentTitle}
        disabled={!hasSelection}
        onClick={() => {
          if (isMulti) structure.outdentBatch(multiIds);
          else if (selectedTaskId) structure.outdent(selectedTaskId);
        }}
      >
        升级
      </button>
      <button
        type="button"
        className={BUTTON_CLASS}
        data-testid="toolbar-indent"
        title={indentTitle}
        disabled={!hasSelection}
        onClick={() => {
          if (isMulti) structure.indentBatch(multiIds);
          else if (selectedTaskId) structure.indent(selectedTaskId);
        }}
      >
        降级
      </button>
      <button
        type="button"
        className={PLACEHOLDER_CLASS}
        disabled
        title="拖拽建立依赖将在 M5 提供"
        data-testid="toolbar-link"
      >
        链接
      </button>
      <button
        type="button"
        className={`${BUTTON_CLASS} ${showCritical ? 'bg-blue-50' : ''}`}
        data-testid="toolbar-critical"
        onClick={toggleShowCritical}
      >
        关键路径
      </button>
      <div className="flex items-center gap-1" data-testid="toolbar-zoom">
        {GANTT_ZOOM_ORDER.map((zoom) => (
          <button
            key={zoom}
            type="button"
            className={`rounded border px-2 py-1.5 text-sm ${
              zoomLevel === zoom
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
            data-testid={`toolbar-zoom-${zoom}`}
            onClick={() => setZoomLevel(zoom)}
          >
            {GANTT_ZOOM_LABELS[zoom]}
          </button>
        ))}
      </div>
    </div>
  );
}
