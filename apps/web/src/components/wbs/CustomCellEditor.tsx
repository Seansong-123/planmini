/**
 * 自定义列行内编辑器（需求变更 17 / D-86）。
 * 双击进入；Enter/blur 提交（校验失败红框不写入，blur 时放弃）；Esc 取消。
 * text → 单行文本；date → 日期输入框（存 YYYY-MM-DD）；number → 数字输入（允许小数与负数）。
 */
import { useEffect, useRef, useState } from 'react';
import type { CustomColumnType } from '@planmini/core';

interface CustomCellEditorProps {
  columnId: string;
  type: CustomColumnType;
  initialValue: string;
  /** 提交编辑值；返回错误信息则保持编辑并红框 */
  commit(raw: string): string | null;
  onCancel(): void;
}

const INPUT_CLASS = 'h-6 w-full rounded border px-1 text-sm leading-none outline-none';

export function CustomCellEditor({
  columnId,
  type,
  initialValue,
  commit,
  onCancel,
}: CustomCellEditorProps) {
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
      onCancel();
      return;
    }
    handleCommit();
  };

  return (
    <div className="relative w-full">
      <input
        ref={inputRef}
        data-testid={`custom-editor-${columnId}`}
        type={type === 'date' ? 'date' : 'text'}
        inputMode={type === 'number' ? 'decimal' : undefined}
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
          data-testid="custom-editor-error"
          className="absolute top-full left-0 z-20 mt-0.5 max-w-60 rounded bg-red-50 px-1 py-0.5 text-xs text-red-600 shadow"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
