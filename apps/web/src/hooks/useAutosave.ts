/**
 * 自动保存兜底（主文档 5.3）：
 * 页面隐藏（visibilitychange）或关闭（beforeunload）时强制落盘。
 * 500ms 防抖调度在 projectStore 内实现。
 */
import { useEffect } from 'react';
import { useProjectStore } from '../store/projectStore';

export function useAutosave(): void {
  useEffect(() => {
    const flush = (): void => {
      void useProjectStore.getState().saveNow();
    };
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('beforeunload', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('beforeunload', flush);
    };
  }, []);
}
