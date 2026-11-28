/**
 * WBS 编辑工作区（主文档 2.3.2 / 2.7 / 12.4 M3-4）。
 * 工具栏 + 树表 + 删除二次确认 + 操作提示 + 空项目三步引导 + 键盘快捷键。
 * M4：外层可传入 scrollRef（转交 WbsTable），供左右面板滚动同步使用。
 */
import { useCallback, useState } from 'react';
import type { RefObject } from 'react';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { useWbsStructure } from '../../hooks/useWbsStructure';
import { Dialog } from '../common/Dialog';
import { TOOLBAR_HEIGHT } from '../layout/layoutConstants';
import { EmptyProjectGuide } from './EmptyProjectGuide';
import { WbsTable } from './WbsTable';
import { WbsToolbar } from './WbsToolbar';

export interface WbsEditorProps {
  /** WBS 滚动容器引用（与右侧甘特图同步 scrollTop） */
  scrollRef?: RefObject<HTMLDivElement> | undefined;
}

export function WbsEditor({ scrollRef }: WbsEditorProps) {
  const structure = useWbsStructure();
  const projectTasks = useProjectStore((state) => state.project?.tasks);
  const notice = useUiStore((state) => state.notice);
  const clearNotice = useUiStore((state) => state.clearNotice);
  const detailOpen = useUiStore((state) => state.detailTaskId !== null);
  const editingCell = useUiStore((state) => state.editingCell);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const tasks = projectTasks ?? [];
  const confirmTask = confirmDeleteId
    ? tasks.find((task) => task.id === confirmDeleteId)
    : undefined;
  const childCount = confirmTask
    ? tasks.filter((task) => task.parentId === confirmTask.id).length
    : 0;

  const handleRequestDelete = useCallback(
    (taskId: string): void => {
      const hasChildren = tasks.some((task) => task.parentId === taskId);
      if (hasChildren) {
        setConfirmDeleteId(taskId); // 二次确认（主文档 2.3.3 / D-09）
      } else {
        structure.deleteTask(taskId);
      }
    },
    [structure, tasks],
  );

  // 编辑中（含 D-83 勾选面板）同样跳过全局快捷键：面板焦点可能落在按钮/checkbox
  // 上（非表单控件），Enter/Tab 等不得触发新增任务、升降级等结构操作
  const isModalOpen = useCallback(
    () => confirmDeleteId !== null || detailOpen || editingCell !== null,
    [confirmDeleteId, detailOpen, editingCell],
  );

  useKeyboardShortcuts(structure, { onRequestDelete: handleRequestDelete, isModalOpen });

  // min-h-0（需求变更 5 缺陷修复，2026-11-28）：flex-1 缺少 min-h-0 时 min-height:auto
  // 按内容撑开，编辑器整体溢出父容器并与底部状态栏叠印（最后一行被状态栏文字盖住）
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col" data-testid="wbs-editor">
      <WbsToolbar structure={structure} onRequestDelete={handleRequestDelete} />
      {notice ? (
        <div
          className="absolute left-0 right-0 z-20 flex items-center justify-between bg-amber-50 px-4 py-1.5 text-xs text-amber-700 shadow-sm"
          style={{ top: TOOLBAR_HEIGHT }}
          data-testid="wbs-notice"
        >
          <span>{notice}</span>
          <button type="button" className="text-amber-600 hover:underline" onClick={clearNotice}>
            关闭
          </button>
        </div>
      ) : null}
      {tasks.length === 0 ? (
        <EmptyProjectGuide onAddFirstTask={() => structure.addTaskAfter(null)} />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <WbsTable outerScrollRef={scrollRef} />
        </div>
      )}
      <Dialog
        open={confirmTask !== undefined}
        title="删除任务"
        onClose={() => setConfirmDeleteId(null)}
        footer={
          <>
            <button
              type="button"
              className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
              onClick={() => setConfirmDeleteId(null)}
              data-testid="delete-cancel"
            >
              取消
            </button>
            <button
              type="button"
              className="rounded bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-700"
              onClick={() => {
                if (confirmDeleteId) structure.deleteTask(confirmDeleteId);
                setConfirmDeleteId(null);
              }}
              data-testid="delete-confirm"
            >
              删除
            </button>
          </>
        }
      >
        {confirmTask ? (
          <p className="text-sm text-slate-700" data-testid="delete-confirm-text">
            {childCount > 0
              ? `确定删除「${confirmTask.name}」吗？将同时删除 ${childCount} 个子任务。`
              : `确定删除「${confirmTask.name}」吗？`}
          </p>
        ) : null}
      </Dialog>
    </div>
  );
}
