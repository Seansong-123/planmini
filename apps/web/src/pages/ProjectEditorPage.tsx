/**
 * 项目编辑页（M2 骨架）。
 * 加载项目；顶部栏与 WBS 表格在 M2-4 / M3 逐步接入。
 */
import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { closeProject, useProjectStore } from '../store/projectStore';

export function ProjectEditorPage() {
  const { id } = useParams<{ id: string }>();
  const loadStatus = useProjectStore((state) => state.loadStatus);
  const projectName = useProjectStore((state) => state.project?.name ?? null);

  useEffect(() => {
    if (!id) return;
    void useProjectStore.getState().loadProject(id);
    return () => {
      // 卸载前把未落盘的修改强制保存，再清空 store
      void useProjectStore.getState().saveNow().then(() => closeProject());
    };
  }, [id]);

  if (loadStatus === 'loading' || loadStatus === 'idle') {
    return (
      <div className="mx-auto max-w-6xl px-6 py-8">
        <p className="text-sm text-slate-500">加载中…</p>
      </div>
    );
  }

  if (loadStatus === 'error' || projectName === null) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-8">
        <p className="text-sm text-red-600" data-testid="project-not-found">
          未找到该项目，可能已被删除。
        </p>
        <Link to="/" className="mt-4 inline-block text-sm text-blue-600 hover:underline">
          返回项目列表
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <header className="flex items-center gap-4">
        <Link to="/" className="text-sm text-blue-600 hover:underline" data-testid="back-to-list">
          返回
        </Link>
        <h1 className="text-xl font-semibold text-slate-900" data-testid="editor-project-name">
          {projectName}
        </h1>
      </header>
      <p className="mt-8 text-sm text-slate-500" data-testid="editor-placeholder">
        WBS 树表将在后续里程碑提供，当前可使用顶部「导出 JSON」备份项目。
      </p>
    </div>
  );
}
