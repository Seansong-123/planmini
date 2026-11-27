/**
 * 左右面板分隔条（主文档 2.4.1：左侧 WBS 面板默认 640px，可拖拽 480–900px）。
 * Pointer Events 拖拽（window 级监听，稳定标识注册/注销）；宽度经 uiStore 更新
 * （UI 状态，不进撤销历史）；拖拽期间禁用文本选择。
 */
import { useCallback, useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { PANEL_MAX_WIDTH, PANEL_MIN_WIDTH } from './layoutConstants';

interface PanelDividerProps {
  /** 拖拽开始时的面板宽度（计算起点） */
  width: number;
  onResize(width: number): void;
}

export function PanelDivider({ width, onResize }: PanelDividerProps) {
  const dragStart = useRef<{ x: number; width: number } | null>(null);
  const onResizeRef = useRef(onResize);

  useEffect(() => {
    onResizeRef.current = onResize;
  }, [onResize]);

  const handleMove = useCallback((event: PointerEvent): void => {
    const start = dragStart.current;
    if (!start) return;
    const next = start.width + (event.clientX - start.x);
    onResizeRef.current(Math.min(Math.max(next, PANEL_MIN_WIDTH), PANEL_MAX_WIDTH));
  }, []);

  const handleUp = useCallback((): void => {
    dragStart.current = null;
    document.body.style.userSelect = '';
    window.removeEventListener('pointermove', handleMove);
    window.removeEventListener('pointerup', handleUp);
    window.removeEventListener('pointercancel', handleUp);
  }, [handleMove]);

  const startDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      event.preventDefault();
      dragStart.current = { x: event.clientX, width };
      document.body.style.userSelect = 'none';
      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleUp);
    },
    [width, handleMove, handleUp],
  );

  // 卸载兜底清理
  useEffect(() => handleUp, [handleUp]);

  return (
    <div
      data-testid="panel-divider"
      role="separator"
      aria-orientation="vertical"
      title="拖拽调整左侧面板宽度"
      className="w-1 shrink-0 cursor-col-resize bg-slate-200 transition-colors hover:bg-blue-300"
      onPointerDown={startDrag}
    />
  );
}
