/**
 * WBS 工具栏（主文档 2.3.2 / 12.4 M3-4 / 2.4.2 M4）。
 * 添加任务 / 添加子任务 / 添加里程碑 / 删除 / 升级 / 降级；
 * 链接（M5）为占位禁用按钮；缩放（日/周/月/季）控制右侧甘特图；
 * 关键路径开关控制红点列与甘特红色高亮。
 */
import { useMemo } from 'react';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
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
