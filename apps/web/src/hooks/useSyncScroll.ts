/**
 * 左右面板垂直滚动同步（主文档 6.1 / 12.5 M4-4）。
 * 双向监听 scroll，requestAnimationFrame 节流；isSyncing 标志防止程序化
 * 滚动触发的事件回环；误差 ≤1px 视为已同步不重复写入。
 * 注意：不设依赖数组——左侧滚动容器可能晚于右侧挂载（空项目引导 → 添加任务），
 * 每次渲染后重新检查并重挂监听。
 */
import { useEffect } from 'react';
import type { RefObject } from 'react';

export const SCROLL_SYNC_TOLERANCE_PX = 1;

function requestFrame(cb: () => void): number {
  if (typeof requestAnimationFrame === 'function') {
    return requestAnimationFrame(cb);
  }
  return setTimeout(cb, 16) as unknown as number;
}

function cancelFrame(handle: number): void {
  if (typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(handle);
  } else {
    clearTimeout(handle);
  }
}

export function useSyncScroll(
  aRef: RefObject<HTMLElement | null>,
  bRef: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    const a = aRef.current;
    const b = bRef.current;
    if (!a || !b || a === b) return;

    let syncing = false;
    let frame: number | null = null;

    const syncTo = (dst: HTMLElement, value: number): void => {
      if (Math.abs(dst.scrollTop - value) <= SCROLL_SYNC_TOLERANCE_PX) return;
      syncing = true;
      dst.scrollTop = value;
      requestFrame(() => {
        syncing = false;
      });
    };

    const schedule = (src: HTMLElement, dst: HTMLElement): void => {
      if (syncing) return;
      if (frame !== null) cancelFrame(frame);
      frame = requestFrame(() => {
        frame = null;
        syncTo(dst, src.scrollTop);
      });
    };

    const onAScroll = (): void => schedule(a, b);
    const onBScroll = (): void => schedule(b, a);
    a.addEventListener('scroll', onAScroll);
    b.addEventListener('scroll', onBScroll);
    return () => {
      if (frame !== null) cancelFrame(frame);
      a.removeEventListener('scroll', onAScroll);
      b.removeEventListener('scroll', onBScroll);
    };
  });
}
