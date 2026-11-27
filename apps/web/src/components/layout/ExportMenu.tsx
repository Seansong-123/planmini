/**
 * 导出 Excel 下拉菜单（主文档 12.7 M6-3）。
 * 菜单项：标准导出（真实日期单元格）/ 飞书兼容导出（日期输出文本）；
 * 导出期间按钮 loading 态（导出中…并禁用）；Ctrl/Cmd+E 触发标准导出（主文档 2.6）。
 * 实际生成与下载在 lib/excelExport（exporter 包按需动态加载）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useProjectStore } from '../../store/projectStore';
import { exportProjectExcel, type ExcelExportMode } from '../../lib/excelExport';

const EXPORT_ERROR_MESSAGE = '导出失败：项目排期未通过校验或文件生成异常';

function isFormTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

const MENU_BUTTON_CLASS =
  'rounded border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40';
const MENU_ITEM_CLASS =
  'block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40';

export function ExportMenu() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [exporting, setExporting] = useState<ExcelExportMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const exportingRef = useRef<ExcelExportMode | null>(null);

  const runExport = useCallback(async (mode: ExcelExportMode): Promise<void> => {
    if (exportingRef.current) return;
    const { project, schedule } = useProjectStore.getState();
    if (!project || !schedule) return;
    exportingRef.current = mode;
    setExporting(mode);
    setError(null);
    setMenuOpen(false);
    try {
      await exportProjectExcel(project, schedule, mode);
    } catch {
      setError(EXPORT_ERROR_MESSAGE);
    } finally {
      exportingRef.current = null;
      setExporting(null);
    }
  }, []);

  // Ctrl/Cmd+E 触发标准导出（主文档 2.6）；与全局快捷键一致：输入框聚焦时不触发
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod || event.key.toLowerCase() !== 'e') return;
      if (isFormTarget(event.target)) return;
      event.preventDefault();
      void runExport('standard');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [runExport]);

  // 菜单打开时：点击菜单外或按 Escape 关闭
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
        disabled={exporting !== null}
        data-testid="topbar-export-excel"
      >
        {exporting ? '导出中…' : '导出 Excel'}
      </button>
      {menuOpen ? (
        <div
          className="absolute right-0 top-full z-20 mt-1 w-48 rounded-md border border-slate-200 bg-white py-1 shadow-lg"
          data-testid="export-excel-menu"
        >
          <button
            type="button"
            className={MENU_ITEM_CLASS}
            onClick={() => void runExport('standard')}
            title="日期列输出真实日期单元格（推荐）"
            data-testid="export-excel-standard"
          >
            标准导出
          </button>
          <button
            type="button"
            className={MENU_ITEM_CLASS}
            onClick={() => void runExport('feishu')}
            title="日期列输出 YYYY-MM-DD 文本，用于日期识别异常的飞书场景"
            data-testid="export-excel-feishu"
          >
            飞书兼容导出
          </button>
        </div>
      ) : null}
      {error ? (
        <p
          className="absolute top-full right-0 mt-1 rounded bg-red-50 px-3 py-1.5 text-xs whitespace-nowrap text-red-600"
          data-testid="export-excel-error"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
