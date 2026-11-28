/**
 * 行内单元格编辑器（主文档 2.3.2 + 需求变更 1 / D-67）。
 * 双击进入；Enter/blur 提交（非法值红框不写入，blur 时放弃）；Esc 取消。
 * 任务类型用下拉；开始/完成用日期输入框（type=date）；其余为单行输入框。
 */
import { useEffect, useRef, useState } from 'react';
import type { EditableField } from '../../store/uiStore';

interface WbsCellEditorProps {
  field: EditableField;
  initialValue: string;
  /** 提交编辑值；返回错误信息则保持编辑并红框 */
  commit(raw: string): string | null;
  onCancel(): void;
}

const INPUT_CLASS = 'h-6 w-full rounded border px-1 text-sm leading-none outline-none';

const DATE_FIELDS: ReadonlySet<string> = new Set(['start', 'finish']);

export function WbsCellEditor({ field, initialValue, commit, onCancel }: WbsCellEditorProps) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const committedRef = useRef(false);

  useEffect(() => {
    const input = inputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, []);

  const handleCommit = (): void => {
    const commitError = commit(value);
    if (commitError === null) {
      committedRef.current = true;
      return; // 成功时 hook 内已 endEdit，组件随之卸载
    }
    setError(commitError);
  };

  const handleBlur = (): void => {
    if (committedRef.current) return;
    if (error !== null) {
      // 非法值：放弃写入，直接关闭
      onCancel();
      return;
    }
    handleCommit();
  };

  if (field === 'type') {
    return (
      <select
        data-testid="wbs-editor-type"
        className={INPUT_CLASS}
        value={initialValue === '里程碑' ? 'milestone' : 'task'}
        onChange={(event) => commit(event.target.value)}
        onBlur={onCancel}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCancel();
        }}
        autoFocus
      >
        <option value="task">任务</option>
        <option value="milestone">里程碑</option>
      </select>
    );
  }

  return (
    <div className="relative w-full">
      <input
        ref={inputRef}
        data-testid={`wbs-editor-${field}`}
        type={DATE_FIELDS.has(field) ? 'date' : 'text'}
        className={`${INPUT_CLASS} ${error ? 'border-red-500 bg-red-50' : 'border-blue-400'}`}
        value={value}
        title={error ?? undefined}
        aria-invalid={error !== null}
        onChange={(event) => {
          setValue(event.target.value);
          if (error !== null) setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            handleCommit();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            onCancel();
          }
        }}
        onBlur={handleBlur}
      />
      {error ? (
        <p
          data-testid="wbs-editor-error"
          className="absolute top-full left-0 z-20 mt-0.5 max-w-60 rounded bg-red-50 px-1 py-0.5 text-xs text-red-600 shadow"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
