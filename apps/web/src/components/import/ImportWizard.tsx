/**
 * 本地项目文件导入向导（主文档 7.7 / docs/本地文件导入方案.md）。
 * 三步：选择文件 → 预览/列映射/警告 → 创建新项目。
 * .mpp 走本地转换器流程（D-80，MppConvertFlow）；每次导入创建新项目，绝不覆盖现有项目。
 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ISODate } from '@planmini/core';
import {
  buildProjectFromImport,
  detectImportFileKind,
  importExcelWorkbook,
  parseMppXml,
  type ExcelColumnMapping,
  type ImportResult,
} from '@planmini/importer';
import { projectRepository } from '../../db/projectRepository';
import { defaultStartDate, getTemplate } from '../../lib/calendarTemplates';
import { readFileArrayBuffer, readFileText } from '../../lib/fileReader';
import { parseProjectFile, ProjectFileError } from '../../lib/projectFile';
import { Dialog } from '../common/Dialog';
import { MppConvertFlow } from './MppConvertFlow';
import { ImportPreviewStep, buildCalendar, type ImportMode } from './ImportPreviewStep';

export type ImportWizardStep = 'file' | 'preview' | 'confirm';

interface ImportWizardProps {
  open: boolean;
  onClose(): void;
}

const STEP_LABEL: Record<ImportWizardStep, string> = {
  file: '第 1 步：选择文件',
  preview: '第 2 步：预览与列映射',
  confirm: '第 3 步：创建新项目',
};

export function ImportWizard({ open, onClose }: ImportWizardProps) {
  const navigate = useNavigate();
  const [step, setStep] = useState<ImportWizardStep>('file');
  const [fileName, setFileName] = useState('');
  const [excelBuffer, setExcelBuffer] = useState<ArrayBuffer | null>(null);
  const [needsMapping, setNeedsMapping] = useState(false);
  const [mapping, setMapping] = useState<ExcelColumnMapping | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [mode, setMode] = useState<ImportMode>('recalc');
  const [startDate, setStartDate] = useState<ISODate>('');
  const [projectName, setProjectName] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [creating, setCreating] = useState(false);
  /** .mpp 走本地转换器流程（D-80）：持有文件交给 MppConvertFlow */
  const [mppFile, setMppFile] = useState<File | null>(null);

  const built = useMemo(() => {
    if (!result || needsMapping) return null;
    return buildProjectFromImport(result, {
      projectName,
      startDate,
      calendar: buildCalendar(result),
      keepImportedDates: mode === 'keep',
    });
  }, [result, needsMapping, projectName, startDate, mode]);

  const reset = (): void => {
    setStep('file');
    setFileName('');
    setExcelBuffer(null);
    setNeedsMapping(false);
    setMapping(null);
    setResult(null);
    setMode('recalc');
    setStartDate('');
    setProjectName('');
    setFileError(null);
    setParsing(false);
    setCreating(false);
    setMppFile(null);
  };

  const applyResult = (parsed: ImportResult, name: string): void => {
    setResult(parsed);
    setFileName(name);
    setStartDate(parsed.startDate ?? defaultStartDate(getTemplate('5x8').calendar));
    setProjectName(`${parsed.projectName}（导入）`);
    setFileError(null);
    setStep('preview');
  };

  const handleFile = async (file: File): Promise<void> => {
    setFileError(null);
    setParsing(true);
    try {
      const kind = detectImportFileKind(file.name);
      if (kind === 'mpp') {
        // D-80：不再直接拒绝，交给本地转换器流程（探测 sidecar → 转换 → 引导）
        setMppFile(file);
        return;
      }
      if (kind === 'planminiJson') {
        setFileError('PlanMini JSON 备份请使用顶部「导入 JSON」按钮导入');
        return;
      }
      if (kind === 'unknown') {
        setFileError('不支持的文件类型，请选择 .xml 或 .xlsx 文件');
        return;
      }
      if (kind === 'xml') {
        const text = await readFileText(file);
        const parsed = parseMppXml(text);
        if (!parsed.ok) {
          setFileError(parsed.errors.map((item) => item.message).join('；'));
          return;
        }
        applyResult(parsed, file.name);
        return;
      }
      const buffer = await readFileArrayBuffer(file);
      const parsed = await importExcelWorkbook(buffer);
      if (!parsed.ok && parsed.errors.some((item) => item.message.includes('列映射'))) {
        setExcelBuffer(buffer);
        setNeedsMapping(true);
        setMapping(freshMapping());
        applyResult(parsed, file.name);
        return;
      }
      if (!parsed.ok) {
        setFileError(parsed.errors.map((item) => item.message).join('；'));
        return;
      }
      applyResult(parsed, file.name);
    } catch {
      setFileError('文件读取失败，请重试');
    } finally {
      setParsing(false);
    }
  };

  const handleRemap = async (next: ExcelColumnMapping): Promise<void> => {
    if (!excelBuffer) return;
    setMapping(next);
    const parsed = await importExcelWorkbook(excelBuffer, { mapping: next });
    if (parsed.ok) {
      setNeedsMapping(false);
      setResult(parsed);
      setProjectName(`${parsed.projectName}（导入）`);
      setFileError(null);
    } else {
      setFileError(parsed.errors.map((item) => item.message).join('；'));
    }
  };

  const handleCreate = async (): Promise<void> => {
    if (!built || !built.ok || creating) return;
    setCreating(true);
    try {
      const imported = await projectRepository.importProject(built.project);
      onClose();
      navigate(`/project/${imported.id}`);
    } finally {
      setCreating(false);
    }
  };

  /** .mpp 本地转换完成（D-80）：PlanMiniFile JSON 走现有 JSON 导入链路创建新项目；
   *  D-85：parseProjectFile 含依赖图语义校验，坏依赖抛错时在向导内提示而非未捕获 */
  const handleMppImport = async (fileText: string): Promise<void> => {
    try {
      const project = parseProjectFile(fileText);
      const imported = await projectRepository.importProject(project);
      onClose();
      navigate(`/project/${imported.id}`);
    } catch (error) {
      setFileError(
        error instanceof ProjectFileError ? `导入失败：${error.message}` : '导入失败：文件无法解析',
      );
    }
  };

  return (
    <Dialog
      open={open}
      title="导入项目"
      onClose={() => {
        onClose();
        reset();
      }}
      wide
    >
      <p className="text-xs text-slate-500">{STEP_LABEL[step]}</p>
      {step === 'file' && mppFile ? (
        <MppConvertFlow
          file={mppFile}
          onImport={handleMppImport}
          onCancel={() => setMppFile(null)}
        />
      ) : null}

      {step === 'file' && !mppFile ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-slate-600">
            支持 MS Project XML（.xml，推荐）与 Excel（.xlsx）。原生 .mpp
            需安装本地转换器后一键导入（数据不出本机，见 docs/MPP-CONVERTER.md）。
          </p>
          <input
            type="file"
            accept=".xml,.xlsx,.xlsm,.mpp"
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void handleFile(file);
            }}
            data-testid="import-file-input"
          />
          {parsing ? <p className="text-sm text-slate-500">解析中…</p> : null}
          {fileError ? (
            <p
              className="rounded bg-red-50 px-3 py-2 text-sm text-red-600"
              data-testid="import-file-error"
            >
              {fileError}
            </p>
          ) : null}
        </div>
      ) : null}

      {step === 'preview' && result ? (
        <ImportPreviewStep
          result={result}
          fileName={fileName}
          needsMapping={needsMapping}
          mapping={mapping}
          mode={mode}
          startDate={startDate}
          built={built}
          onRemap={handleRemap}
          onModeChange={setMode}
          onStartDateChange={setStartDate}
          onNext={() => setStep('confirm')}
        />
      ) : null}

      {step === 'confirm' && built ? (
        <div className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="import-project-name"
              className="block text-sm font-medium text-slate-700"
            >
              新项目名称
            </label>
            <input
              id="import-project-name"
              type="text"
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              data-testid="import-project-name"
            />
          </div>
          <p className="text-sm text-slate-600" data-testid="import-summary">
            将创建新项目：{built.project.tasks.length} 个任务、
            {built.project.dependencies.length} 条依赖； 排期模式：
            {mode === 'recalc' ? '按依赖重新排期' : '保留导入日期'}。 导入不会覆盖现有项目。
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              className="rounded border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              onClick={() => setStep('preview')}
              data-testid="import-back"
            >
              上一步
            </button>
            <button
              type="button"
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => void handleCreate()}
              disabled={creating || projectName.trim() === ''}
              data-testid="import-create"
            >
              创建新项目
            </button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}

function freshMapping(): ExcelColumnMapping {
  return {
    name: null,
    level: null,
    taskType: null,
    duration: null,
    start: null,
    finish: null,
    predecessors: null,
    owner: null,
    progress: null,
    notes: null,
    headerRowCount: 1,
  };
}
