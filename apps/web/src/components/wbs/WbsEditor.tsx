/**
 * WBS 编辑工作区：工具栏 + 树表 + 删除确认弹窗 + 操作提示（主文档 2.3.2）。
 * 删除有子任务的任务时二次确认「将同时删除 N 个子任务」并级联删除。
 */
import { useState } from 'react';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { useWbsStructure } from '../../hooks/useWbsStructure';
import { Dialog } from '../common/Dialog';
import { WbsTable } from './WbsTable';
import { WbsToolbar } from './WbsToolbar';

export function WbsEditor() {
  const structure = useWbsStructure();
  const selectedTaskId = useProjectStore((state) => state.selectedTaskId);
  const projectTasks = useProjectStore((state) => state.project?.tasks);
  const notice = useUiStore((state) => state.notice);
  const clearNotice = useUiStore((state) => state.clearNotice);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const confirmTask = confirmDeleteId
    ? (projectTasks ?? []).find((task) => task.id === confirmDeleteId)
    : undefined;
  const childCount = confirmTask
    ? (projectTasks ?? []).filter((task) => task.parentId === confirmTask.id).length
    : 0;

  return (
    <div className="flex min-w-0 flex-1 flex-col" data-testid="wbs-editor">
      <WbsToolbar structure={structure} onRequestDelete={setConfirmDeleteId} />
      {notice ? (
        <div
          className="flex items-center justify-between bg-amber-50 px-4 py-1.5 text-xs text-amber-700"
          data-testid="wbs-notice"
        >
          <span>{notice}</span>
          <button type="button" className="text-amber-600 hover:underline" onClick={clearNotice}>
            关闭
          </button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1">
        <WbsTable />
      </div>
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
