/**
 * 项目编辑页（M3 表 + M4 甘特图）。
 * 顶部栏 + 主工作区（左 WBS 树表 / 可拖拽分隔条 / 右甘特图）+ 底部状态栏。
 * 左面板默认 640px（可拖 480–900px）；左右滚动同步由 GanttChart 内部处理。
 */
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { closeProject, useProjectStore } from '../store/projectStore';
import { useAutosave } from '../hooks/useAutosave';
import { useUiStore } from '../store/uiStore';
import { TopBar } from '../components/layout/TopBar';
import { StatusBar } from '../components/layout/StatusBar';
import { WarningBanner } from '../components/layout/WarningBanner';
import { ScheduleErrorBanner } from '../components/layout/ScheduleErrorBanner';
import { PanelDivider } from '../components/layout/PanelDivider';
import { ProjectSettingsDrawer } from '../components/settings/ProjectSettingsDrawer';
import { ImportWizard } from '../components/import/ImportWizard';
import { TaskDetailDrawer } from '../components/task/TaskDetailDrawer';
import { WbsEditor } from '../components/wbs/WbsEditor';
import { GanttChart } from '../components/gantt/GanttChart';

/**
 * 编辑页发起加载的代数（模块级，跨 StrictMode 重挂载共享）：
 * 旧卸载清理只有在「此后没有新加载启动」时才允许 closeProject。
 */
let editorLoadEpoch = 0;

export function ProjectEditorPage() {
  const { id } = useParams<{ id: string }>();
  const loadStatus = useProjectStore((state) => state.loadStatus);
  const projectName = useProjectStore((state) => state.project?.name ?? null);
  const leftPanelWidth = useUiStore((state) => state.leftPanelWidth);
  const setLeftPanelWidth = useUiStore((state) => state.setLeftPanelWidth);
  const leftScrollRef = useRef<HTMLDivElement | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    const epoch = ++editorLoadEpoch;
    void useProjectStore.getState().loadProject(id);
    return () => {
      // 卸载前把未落盘的修改强制保存；仅当「store 仍持有本项目」且「此后没有
      // 新的加载启动」时才清空。只有 id 判断不够：StrictMode 重挂载/快速切换时，
      // 旧清理的 saveNow 写盘完成后 store 恰好又被同一 id 加载，直接 closeProject
      // 会把新加载清掉（页面永远停留在「加载中…」，dev 模式必现，M7 E2E 发现）
      void useProjectStore
        .getState()
        .saveNow()
        .then(() => {
          if (editorLoadEpoch === epoch && useProjectStore.getState().project?.id === id) {
            closeProject();
          }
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
      <ScheduleErrorBanner />
      <WarningBanner />
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-col" style={{ width: leftPanelWidth, flex: '0 0 auto' }}>
          <WbsEditor scrollRef={leftScrollRef} />
        </div>
        <PanelDivider width={leftPanelWidth} onResize={setLeftPanelWidth} />
        <GanttChart leftScrollRef={leftScrollRef} />
      </div>
      <StatusBar />
      <ProjectSettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ImportWizard open={importOpen} onClose={() => setImportOpen(false)} />
      <TaskDetailDrawer />
    </div>
  );
}
