/**
 * 导入向导第 2 步：预览任务/依赖/里程碑数量、警告与差异报告、
 * Excel 列映射（模板识别失败时）、重排期模式与开始日期。
 */
import type { ISODate, WorkCalendar } from '@planmini/core';
import type { ExcelColumnMapping, ImportBuildResult, ImportResult } from '@planmini/importer';
import { MappingEditor } from './MappingEditor';

export type ImportMode = 'recalc' | 'keep';

interface ImportPreviewStepProps {
  result: ImportResult;
  fileName: string;
  needsMapping: boolean;
  mapping: ExcelColumnMapping | null;
  mode: ImportMode;
  startDate: ISODate;
  built: ImportBuildResult | null;
  onRemap(mapping: ExcelColumnMapping): Promise<void>;
  onModeChange(mode: ImportMode): void;
  onStartDateChange(date: ISODate): void;
  onNext(): void;
}

const WARNING_COLOR: Record<string, string> = {
  CYCLE: 'text-red-600',
  SCHEDULE_FAILED: 'text-red-600',
};

export function ImportPreviewStep({
  result,
  fileName,
  needsMapping,
  mapping,
  mode,
  startDate,
  built,
  onRemap,
  onModeChange,
  onStartDateChange,
  onNext,
}: ImportPreviewStepProps) {
  const milestoneCount = result.tasks.filter((task) => task.type === 'milestone').length;
  const summaryCount = new Set(
    result.tasks.map((task) => task.parentId).filter((p): p is string => p !== null),
  ).size;
  const canProceed = !needsMapping && built !== null && built.ok;

  return (
    <div className="mt-4 space-y-4">
      <p className="text-sm text-slate-600">
        文件：<span data-testid="import-file-name">{fileName}</span>
      </p>
      <div className="flex gap-6 text-sm text-slate-700" data-testid="import-counts">
        <span>任务 {result.tasks.length}</span>
        <span>里程碑 {milestoneCount}</span>
        <span>摘要 {summaryCount}</span>
        <span>依赖 {result.dependencies.length}</span>
        <span>警告 {result.warnings.length}</span>
      </div>

      {needsMapping && mapping ? (
        <div className="rounded border border-amber-300 bg-amber-50 p-4">
          <MappingEditor
            mapping={mapping}
            columnCount={32}
            onChange={(next) => void onRemap(next)}
          />
        </div>
      ) : null}

      {result.warnings.length > 0 ? (
        <div
          className="rounded border border-amber-300 bg-amber-50 p-3"
          data-testid="import-warnings"
        >
          <h4 className="text-sm font-medium text-slate-800">
            警告（共 {result.warnings.length} 条）
          </h4>
          <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-slate-600">
            {result.warnings.slice(0, 20).map((warning, index) => (
              <li key={index} className={WARNING_COLOR[warning.code] ?? ''}>
                {warning.source ? `[${warning.source}] ` : ''}
                {warning.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {result.ignored.length > 0 ? (
        <div
          className="rounded border border-slate-200 bg-slate-50 p-3"
          data-testid="import-ignored"
        >
          <h4 className="text-sm font-medium text-slate-800">未导入内容</h4>
          <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-slate-500">
            {result.ignored.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div>
        <label className="block text-sm font-medium text-slate-700" htmlFor="import-start-date">
          项目开始日期
        </label>
        <input
          id="import-start-date"
          type="date"
          className="mt-1 w-56 rounded border border-slate-300 px-3 py-2 text-sm"
          value={startDate}
          onChange={(event) => {
            const value = event.target.value;
            if (value) onStartDateChange(value);
          }}
          data-testid="import-start-date"
        />
      </div>

      <fieldset>
        <legend className="text-sm font-medium text-slate-700">排期模式</legend>
        <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
          <input
            type="radio"
            name="import-mode"
            checked={mode === 'recalc'}
            onChange={() => onModeChange('recalc')}
            data-testid="import-mode-recalc"
          />
          按依赖重新排期（默认，显示日期差异）
        </label>
        <label className="mt-1 flex items-center gap-2 text-sm text-slate-700">
          <input
            type="radio"
            name="import-mode"
            checked={mode === 'keep'}
            onChange={() => onModeChange('keep')}
            data-testid="import-mode-keep"
          />
          保留导入日期（对不一致的任务写 SNET 约束）
        </label>
      </fieldset>

      {built && built.ok && built.dateDiffs.length > 0 ? (
        <div
          className="rounded border border-blue-300 bg-blue-50 p-3"
          data-testid="import-date-diffs"
        >
          <h4 className="text-sm font-medium text-slate-800">
            导入日期 vs 重算日期差异（共 {built.dateDiffs.length} 条）
          </h4>
          <table className="mt-2 w-full text-xs text-slate-600">
            <thead>
              <tr className="text-left">
                <th className="py-1">任务</th>
                <th className="py-1">导入开始</th>
                <th className="py-1">重算开始</th>
                <th className="py-1">差异(工作日)</th>
              </tr>
            </thead>
            <tbody>
              {built.dateDiffs.slice(0, 20).map((diff, index) => (
                <tr key={index}>
                  <td className="py-1">{diff.taskName}</td>
                  <td className="py-1">{diff.importedStart ?? '-'}</td>
                  <td className="py-1">{diff.recalculatedStart}</td>
                  <td className="py-1">{diff.startDelta}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {built && !built.ok ? (
        <div
          className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-600"
          data-testid="import-build-error"
        >
          {built.errors.map((item, index) => (
            <p key={index}>{item.message}</p>
          ))}
        </div>
      ) : null}

      <div className="flex justify-end gap-3">
        <button
          type="button"
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          onClick={onNext}
          disabled={!canProceed}
          data-testid="import-next"
        >
          下一步
        </button>
      </div>
    </div>
  );
}

/** 由导入结果推导装配日历（XML 日历或默认 5x8） */
export function buildCalendar(result: ImportResult): WorkCalendar {
  return {
    workdays: result.calendar?.workdays ?? [1, 2, 3, 4, 5],
    holidays: result.calendar?.holidays ?? [],
    hoursPerDay: result.calendar?.hoursPerDay ?? 8,
  };
}
