/**
 * 项目编辑页（M2 骨架）。
 * 顶部栏（返回/项目名/保存状态/撤销重做/导入导出/项目设置）+ WBS 占位；M3 接入树表。
 */
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { closeProject, useProjectStore } from '../store/projectStore';
import { useAutosave } from '../hooks/useAutosave';
import { TopBar } from '../components/layout/TopBar';
import { ProjectSettingsDrawer } from '../components/settings/ProjectSettingsDrawer';
import { ImportWizard } from '../components/import/ImportWizard';

export function ProjectEditorPage() {
  const { id } = useParams<{ id: string }>();
  const loadStatus = useProjectStore((state) => state.loadStatus);
  const projectName = useProjectStore((state) => state.project?.name ?? null);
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
    <div className="flex min-h-screen flex-col">
      <TopBar
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenImport={() => setImportOpen(true)}
      />
      <p className="px-6 py-8 text-sm text-slate-500" data-testid="editor-placeholder">
        WBS 树表将在后续里程碑提供，当前可使用顶部「导出 JSON」备份项目。
      </p>
      <ProjectSettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ImportWizard open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
