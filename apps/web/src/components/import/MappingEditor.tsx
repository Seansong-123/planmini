/**
 * Excel 手动列映射编辑器（导入向导第 2 步）。
 * 模板表头识别失败时，用户把「第 N 列」映射到任务字段后重新解析。
 */
import type { ExcelColumnMapping } from '@planmini/importer';
import { MAPPING_FIELDS } from './mappingFields';

interface MappingEditorProps {
  mapping: ExcelColumnMapping;
  columnCount: number;
  onChange(next: ExcelColumnMapping): void;
}

const COLUMN_LABEL = (index: number): string => `第 ${index + 1} 列`;

export function MappingEditor({ mapping, columnCount, onChange }: MappingEditorProps) {
  const setField = (
    key: keyof Omit<ExcelColumnMapping, 'headerRowCount'>,
    value: number | null,
  ): void => {
    onChange({ ...mapping, [key]: value });
  };

  return (
    <div data-testid="mapping-editor">
      <p className="text-xs text-slate-500">
        未自动识别出「任务名称」列，请手动指定各字段对应的列；无表头时取消勾选「首行是表头」。
      </p>
      <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={mapping.headerRowCount === 1}
          onChange={(event) =>
            onChange({ ...mapping, headerRowCount: event.target.checked ? 1 : 0 })
          }
          data-testid="mapping-header-row"
        />
        首行是表头
      </label>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {MAPPING_FIELDS.map((field) => (
          <label key={field.key} className="block text-sm text-slate-700">
            {field.label}
            {field.required ? <span className="text-red-500"> *</span> : null}
            <select
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
              value={mapping[field.key] ?? ''}
              onChange={(event) => {
                const value = event.target.value;
                setField(field.key, value === '' ? null : Number(value));
              }}
              data-testid={`mapping-${field.key}`}
            >
              <option value="">不导入</option>
              {Array.from({ length: columnCount }, (_, index) => (
                <option key={index} value={index}>
                  {COLUMN_LABEL(index)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </div>
  );
}
