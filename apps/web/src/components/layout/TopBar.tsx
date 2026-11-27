/**
 * 项目编辑页顶部栏（主文档 12.3 M2-4 / 2.2）。
 * 返回、项目名、保存状态、撤销/重做、导入 JSON、导出 JSON、导出 Excel 占位。
 * 导入 JSON 与导出均按「导入为新项目 / 导出完整 Project」实现。
 */
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { SaveStatus } from '../../store/projectStore';
import { useProjectStore } from '../../store/projectStore';
import { projectRepository } from '../../db/projectRepository';
import { downloadJson, sanitizeFileName } from '../../lib/download';
import { readFileText } from '../../lib/fileReader';
import { buildProjectFile, parseProjectFile, ProjectFileError } from '../../lib/projectFile';

const SAVE_STATUS_LABEL: Record<SaveStatus, string> = {
  saved: '已保存',
  saving: '保存中',
  error: '保存失败',
};

const SAVE_STATUS_CLASS: Record<SaveStatus, string> = {
  saved: 'text-green-600',
  saving: 'text-slate-500',
  error: 'text-red-600',
};

interface TopBarProps {
  onOpenSettings?(): void;
  onOpenImport?(): void;
}

export function TopBar({ onOpenSettings, onOpenImport }: TopBarProps) {
  const navigate = useNavigate();
  const projectName = useProjectStore((state) => state.project?.name ?? '');
  const saveStatus = useProjectStore((state) => state.saveStatus);
  const canUndo = useProjectStore((state) => state.canUndo);
  const canRedo = useProjectStore((state) => state.canRedo);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExport = (): void => {
    const project = useProjectStore.getState().project;
    if (!project) return;
    downloadJson(`${sanitizeFileName(project.name)}.planmini.json`, buildProjectFile(project));
  };

  const handleImportFile = async (file: File): Promise<void> => {
    setImportError(null);
    try {
      const text = await readFileText(file);
      const project = parseProjectFile(text);
      const imported = await projectRepository.importProject(project);
      navigate(`/project/${imported.id}`);
    } catch (error) {
      setImportError(
        error instanceof ProjectFileError
          ? `导入失败：${error.message}`
          : '导入失败：文件无法解析',
      );
    }
  };

  return (
    <header className="relative flex items-center gap-4 border-b border-slate-200 bg-white px-6 py-3">
      <Link
        to="/"
        className="text-sm text-blue-600 hover:underline"
        data-testid="topbar-back"
      >
        返回
      </Link>
      <h1 className="text-lg font-semibold text-slate-900" data-testid="topbar-project-name">
        {projectName}
      </h1>
      <span className={`text-sm ${SAVE_STATUS_CLASS[saveStatus]}`} data-testid="topbar-save-status">
        {SAVE_STATUS_LABEL[saveStatus]}
      </span>
      <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => useProjectStore.getState().undo()}
          disabled={!canUndo}
          data-testid="topbar-undo"
        >
          撤销
        </button>
        <button
          type="button"
          className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => useProjectStore.getState().redo()}
          disabled={!canRedo}
          data-testid="topbar-redo"
        >
          重做
        </button>
        <button
          type="button"
          className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          onClick={() => fileInputRef.current?.click()}
          data-testid="topbar-import-json"
        >
          导入 JSON
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".planmini.json,application/json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void handleImportFile(file);
          }}
          data-testid="topbar-import-json-input"
        />
        <button
          type="button"
          className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          onClick={handleExport}
          data-testid="topbar-export-json"
        >
          导出 JSON
        </button>
        <button
          type="button"
          className="cursor-not-allowed rounded border border-slate-200 px-3 py-1.5 text-sm text-slate-400"
          disabled
          title="导出 Excel 将在 M6 提供"
          data-testid="topbar-export-excel"
        >
          导出 Excel
        </button>
        {onOpenImport ? (
          <button
            type="button"
            className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
            onClick={onOpenImport}
            data-testid="topbar-import-project"
          >
            导入项目
          </button>
        ) : null}
        {onOpenSettings ? (
          <button
            type="button"
            className="rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
            onClick={onOpenSettings}
            data-testid="topbar-settings"
          >
            项目设置
          </button>
        ) : null}
      </div>
      {importError ? (
        <p className="absolute top-14 right-6 rounded bg-red-50 px-3 py-2 text-xs text-red-600" data-testid="topbar-import-error">
          {importError}
        </p>
      ) : null}
    </header>
  );
}
