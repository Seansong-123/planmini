import { useEffect, type ReactNode } from 'react';

interface DialogProps {
  open: boolean;
  title: string;
  onClose(): void;
  children: ReactNode;
  footer?: ReactNode;
  /** 加宽（导入向导等复杂内容用） */
  wide?: boolean;
}

/** 通用模态对话框：遮罩点击与 ESC 关闭 */
export function Dialog({ open, title, onClose, children, footer, wide }: DialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40"
      data-testid="dialog-backdrop"
      onClick={onClose}
    >
      <div
        className={`max-w-[92vw] rounded-lg bg-white p-6 shadow-xl ${wide ? 'w-[680px]' : 'w-[480px]'}`}
        role="dialog"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
        <div className="mt-4">{children}</div>
        {footer ? <div className="mt-6 flex justify-end gap-3">{footer}</div> : null}
      </div>
    </div>
  );
}
