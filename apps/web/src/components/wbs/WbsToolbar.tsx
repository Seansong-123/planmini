/**
 * WBS 工具栏（主文档 2.3.2 / 12.4 M3-4）。
 * 添加任务 / 添加子任务 / 添加里程碑 / 删除 / 升级 / 降级；
 * 链接（M5）与缩放（M4）为占位禁用按钮；关键路径开关控制红点列。
 */
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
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
  const showCritical = useUiStore((state) => state.showCritical);
  const toggleShowCritical = useUiStore((state) => state.toggleShowCritical);

  return (
    <div
      className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-2"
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
        disabled={!selectedTaskId}
        onClick={() => selectedTaskId && structure.outdent(selectedTaskId)}
      >
        升级
      </button>
      <button
        type="button"
        className={BUTTON_CLASS}
        data-testid="toolbar-indent"
        disabled={!selectedTaskId}
        onClick={() => selectedTaskId && structure.indent(selectedTaskId)}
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
      <button
        type="button"
        className={PLACEHOLDER_CLASS}
        disabled
        title="缩放将在 M4 提供"
        data-testid="toolbar-zoom"
      >
        缩放
      </button>
    </div>
  );
}
