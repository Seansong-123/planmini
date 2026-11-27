/**
 * 创建依赖弹层（主文档 2.4.2 / 12.6 M5-3）。
 * 松手弹出：默认 FS+0，可选类型 FS/SS/FF/SF 与整数 lag；
 * 确认非法（环/重复/摘要/自依赖）时在弹层内显示原因且不写库。
 */
import { useState } from 'react';
import type { DependencyType } from '@planmini/core';
import type { PendingLink } from './useLinkDrag';

const TYPE_OPTIONS: DependencyType[] = ['FS', 'SS', 'FF', 'SF'];

interface LinkEditPopupProps {
  pendingLink: PendingLink;
  sourceName: string;
  targetName: string;
  /** 确认：成功返回 null 并关闭（由父层处理），失败返回原因 */
  onConfirm(type: DependencyType, lag: number): string | null;
  onCancel(): void;
}

export function LinkEditPopup({
  pendingLink,
  sourceName,
  targetName,
  onConfirm,
  onCancel,
}: LinkEditPopupProps) {
  const [type, setType] = useState<DependencyType>('FS');
  const [lagText, setLagText] = useState('0');
  const [error, setError] = useState<string | null>(null);

  const confirm = (): void => {
    const value = Number(lagText);
    if (!Number.isInteger(value)) {
      setError('滞后必须为整数（工作日，负数为提前）');
      return;
    }
    const reason = onConfirm(type, value);
    if (reason) {
      setError(reason);
    }
  };

  return (
    <div
      className="absolute z-30 w-60 rounded border border-slate-200 bg-white p-3 shadow-lg"
      style={{ left: pendingLink.x + 12, top: pendingLink.y - 20 }}
      data-testid="link-edit-popup"
    >
      <p className="text-xs text-slate-500">创建依赖</p>
      <p className="mt-1 truncate text-sm font-medium text-slate-800">
        {sourceName} → {targetName}
      </p>
      <div className="mt-2 flex items-center gap-2">
        <select
          aria-label="依赖类型"
          className="rounded border border-slate-300 px-1.5 py-1 text-xs"
          value={type}
          onChange={(event) => setType(event.target.value as DependencyType)}
          data-testid="link-type"
        >
          {TYPE_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <span className="text-xs text-slate-500">滞后</span>
        <input
          type="number"
          aria-label="滞后（工作日）"
          className="w-16 rounded border border-slate-300 px-1.5 py-1 text-xs"
          value={lagText}
          onChange={(event) => setLagText(event.target.value)}
          data-testid="link-lag"
        />
        <span className="text-xs text-slate-400">工作日</span>
      </div>
      {error ? (
        <p className="mt-2 text-xs text-red-600" data-testid="link-error">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          className="rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100"
          onClick={onCancel}
          data-testid="link-cancel"
        >
          取消
        </button>
        <button
          type="button"
          className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
          onClick={confirm}
          data-testid="link-confirm"
        >
          创建
        </button>
      </div>
    </div>
  );
}
