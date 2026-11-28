/**
 * 导出 Excel 下拉菜单（主文档 12.7 M6-3）。
 * 菜单项：标准导出（真实日期单元格）/ 飞书兼容导出（日期输出文本）；
 * 导出期间按钮 loading 态（导出中…并禁用）；Ctrl/Cmd+E 触发标准导出（主文档 2.6）。
 * D-85：schedule 校验失败时拦截导出并展示错误明细（错误码中文化 + 涉及任务），
 * 与文件生成异常（非校验类）的文案区分开。
 * 实际生成与下载在 lib/excelExport（exporter 包按需动态加载）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useProjectStore } from '../../store/projectStore';
import { exportProjectExcel, type ExcelExportMode } from '../../lib/excelExport';
import { formatScheduleError } from '../../lib/scheduleErrorText';

const EXPORT_GENERATION_ERROR = '导出失败：文件生成异常，请重试';
const EXPORT_VALIDATION_TITLE = '数据未通过排期校验，已阻止导出';

type ExportError =
  { kind: 'generation'; detail: string | null } | { kind: 'validation'; lines: string[] };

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
  const [error, setError] = useState<ExportError | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const exportingRef = useRef<ExcelExportMode | null>(null);

  const runExport = useCallback(async (mode: ExcelExportMode): Promise<void> => {
    if (exportingRef.current) return;
    const { project, schedule, scheduleErrors } = useProjectStore.getState();
    if (!project) return;
    // D-85：schedule 校验失败（ok=false 时 store 保留上次有效 schedule + errors）
    // 在导出前拦截并给出明细，不再笼统报「文件生成异常」
    if (scheduleErrors.length > 0 || !schedule) {
      const byId = schedule?.byId ?? {};
      setError({
        kind: 'validation',
        lines: scheduleErrors.map((item) => formatScheduleError(item, byId)),
      });
      setMenuOpen(false);
      return;
    }
    exportingRef.current = mode;
    setExporting(mode);
    setError(null);
    setMenuOpen(false);
    try {
      await exportProjectExcel(project, schedule, mode);
    } catch (cause) {
      // D-85：生成异常与校验拦截区分开，并透出底层原因供下一步排查
      // （2026-11-28 现场：用户数据 schedule 双 ok，导出失败落在生成环节）
      setError({
        kind: 'generation',
        detail: cause instanceof Error ? cause.message : null,
      });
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
        <div
          className="absolute top-full right-0 z-20 mt-1 max-w-100 rounded bg-red-50 px-3 py-1.5 text-xs text-red-600"
          data-testid="export-excel-error"
        >
          {error.kind === 'generation' ? (
            <p>
              {EXPORT_GENERATION_ERROR}
              {error.detail ? (
                <span className="mt-0.5 block" data-testid="export-generation-detail">
                  原因：{error.detail}
                </span>
              ) : null}
            </p>
          ) : (
            <>
              <p>{EXPORT_VALIDATION_TITLE}</p>
              <ul className="mt-1 list-disc pl-4" data-testid="export-error-detail">
                {error.lines.map((line) => (
                  <li key={line} className="whitespace-nowrap">
                    {line}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
