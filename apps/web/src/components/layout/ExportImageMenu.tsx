/**
 * 导出图片下拉菜单（需求变更 6 / D-72）。
 * 菜单项：导出 PNG（高清，scale 2x）/ 导出 SVG（矢量）；导出中 loading；
 * 无任务时禁用并提示；PNG 自动降分辨率时 toast 提示。
 * 实际生成与下载在 lib/ganttImageExport（纯浏览器 API，零新增依赖）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { exportGanttImage, type GanttImageFormat } from '../../lib/ganttImageExport';

const EXPORT_ERROR_MESSAGE = '导出失败：项目排期未通过校验或文件生成异常';

const MENU_BUTTON_CLASS =
  'rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40';
const MENU_ITEM_CLASS =
  'block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40';

export function ExportImageMenu() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [exporting, setExporting] = useState<GanttImageFormat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const exportingRef = useRef<GanttImageFormat | null>(null);
  const taskCount = useProjectStore((state) => state.project?.tasks.length ?? 0);
  const zoomLevel = useUiStore((state) => state.zoomLevel);
  const disabled = taskCount === 0;

  const runExport = useCallback(
    async (format: GanttImageFormat): Promise<void> => {
      if (exportingRef.current) return;
      const { project, schedule } = useProjectStore.getState();
      if (!project || !schedule) return;
      exportingRef.current = format;
      setExporting(format);
      setError(null);
      setMenuOpen(false);
      try {
        const result = await exportGanttImage(project, schedule, format, { zoom: zoomLevel });
        if (result.downscaled) {
          useUiStore
            .getState()
            .showNotice(
              `任务较多，已自动降低导出分辨率至 ${result.scale.toFixed(2)}x 以符合浏览器上限`,
            );
        }
      } catch {
        setError(EXPORT_ERROR_MESSAGE);
      } finally {
        exportingRef.current = null;
        setExporting(null);
      }
    },
    [zoomLevel],
  );

  // 菜单打开时：点击菜单外或按 Escape 关闭（与导出 Excel 菜单一致）
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className={MENU_BUTTON_CLASS}
        onClick={() => setMenuOpen((open) => !open)}
        disabled={disabled || exporting !== null}
        title={disabled ? '项目没有任务，无法导出甘特图' : undefined}
        data-testid="topbar-export-image"
      >
        {exporting ? '导出中…' : '导出图片'}
      </button>
      {menuOpen ? (
        <div
          className="absolute right-0 top-full z-20 mt-1 w-48 rounded-md border border-slate-200 bg-white py-1 shadow-lg"
          data-testid="export-image-menu"
        >
          <button
            type="button"
            className={MENU_ITEM_CLASS}
            onClick={() => void runExport('png')}
            title="高清位图（2x 光栅化，适合插入 PPT）"
            data-testid="export-image-png"
          >
            导出 PNG（高清）
          </button>
          <button
            type="button"
            className={MENU_ITEM_CLASS}
            onClick={() => void runExport('svg')}
            title="矢量图，无限放大不失真"
            data-testid="export-image-svg"
          >
            导出 SVG（矢量）
          </button>
        </div>
      ) : null}
      {error ? (
        <p
          className="absolute top-full right-0 mt-1 rounded bg-red-50 px-3 py-1.5 text-xs whitespace-nowrap text-red-600"
          data-testid="export-image-error"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
