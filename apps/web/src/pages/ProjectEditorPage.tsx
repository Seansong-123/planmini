/**
 * 项目编辑页（M3）。
 * 顶部栏 + 主工作区（左 WBS 树表 / 右甘特占位面板）+ 底部状态栏。
 * 甘特图在 M4 渲染；占位面板展示当前选中任务（左右选中态同步）。
 */
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { closeProject, useProjectStore } from '../store/projectStore';
import { useAutosave } from '../hooks/useAutosave';
import { TopBar } from '../components/layout/TopBar';
import { StatusBar } from '../components/layout/StatusBar';
import { ProjectSettingsDrawer } from '../components/settings/ProjectSettingsDrawer';
import { ImportWizard } from '../components/import/ImportWizard';
import { WbsEditor } from '../components/wbs/WbsEditor';

export function ProjectEditorPage() {
  const { id } = useParams<{ id: string }>();
  const loadStatus = useProjectStore((state) => state.loadStatus);
  const projectName = useProjectStore((state) => state.project?.name ?? null);
  const selectedTask = useProjectStore((state) => {
    const id0 = state.selectedTaskId;
    return id0 ? (state.schedule?.byId[id0] ?? null) : null;
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    void useProjectStore.getState().loadProject(id);
    return () => {
      // 卸载前把未落盘的修改强制保存；仅当 store 仍持有本项目时才清空，
      // 避免快速切换页面时误清下一个已加载的项目
      void useProjectStore
        .getState()
        .saveNow()
        .then(() => {
          if (useProjectStore.getState().project?.id === id) closeProject();
        });
    };
  }, [id]);

  useAutosave();

  if (loadStatus === 'loading' || loadStatus === 'idle') {
    return <p className="px-6 py-8 text-sm text-slate-500">加载中…</p>;
  }

  if (loadStatus === 'error' || projectName === null) {
    return (
      <div className="px-6 py-8">
        <p className="text-sm text-red-600" data-testid="project-not-found">
          未找到该项目，可能已被删除。
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col">
      <TopBar
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenImport={() => setImportOpen(true)}
      />
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <WbsEditor />
        </div>
        <aside
          className="flex w-80 shrink-0 flex-col items-center justify-center gap-2 border-l border-slate-200 bg-white text-sm text-slate-400"
          data-testid="gantt-placeholder"
        >
          <span>甘特图将在 M4 提供</span>
          <span className="text-xs text-slate-500" data-testid="gantt-selected">
            {selectedTask ? `当前选中：${selectedTask.wbs} ${selectedTask.name}` : '未选中任务'}
          </span>
        </aside>
      </div>
      <StatusBar />
      <ProjectSettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ImportWizard open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
