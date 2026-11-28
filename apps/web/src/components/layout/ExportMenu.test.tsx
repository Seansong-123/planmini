/**
 * 导出 Excel 菜单测试（M6-3）：菜单展开、两种导出模式、loading 态、
 * 失败提示、Ctrl/Cmd+E 快捷键、Escape/外部点击关闭。
 * @planmini/exporter 打桩避免 jsdom 加载 ExcelJS；下载侧 mock URL.createObjectURL。
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project, ScheduleResult } from '@planmini/core';
import { schedule } from '@planmini/core';
import { ExportMenu } from './ExportMenu';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';

const exportMock = vi.hoisted(() => vi.fn());

vi.mock('@planmini/exporter', () => ({
  exportProjectToExcel: exportMock,
}));

function makeProject(name: string): Project {
  return {
    schemaVersion: 1,
    id: 'p_export_ui',
    name,
    startDate: '2026-01-05',
    calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 },
    tasks: [
      {
        id: 't1',
        parentId: null,
        order: 0,
        name: '需求分析',
        type: 'task',
        duration: 5,
        constraint: { type: 'ASAP' },
        progress: 40,
        owner: '',
        notes: '',
      },
    ],
    dependencies: [],
    createdAt: '2026-11-28T00:00:00.000Z',
    updatedAt: '2026-11-28T00:00:00.000Z',
  };
}

let lastAnchorDownload: string | null = null;

beforeEach(() => {
  exportMock.mockReset();
  exportMock.mockResolvedValue(new Uint8Array([1, 2, 3]));
  lastAnchorDownload = null;
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:mock'),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: vi.fn(),
    configurable: true,
    writable: true,
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    lastAnchorDownload = this.download;
  });
  const project = makeProject('界面项目');
  useProjectStore.setState({ project, schedule: schedule(project) as ScheduleResult });
});

afterEach(() => {
  resetProjectStoreForTests();
  vi.restoreAllMocks();
});

function getExportButton(): HTMLButtonElement {
  return screen.getByTestId('topbar-export-excel') as HTMLButtonElement;
}

/** 与 buildExcelFileName 同口径计算期望文件名（导出走 new Date() 默认值） */
function expectedFileName(name: string): string {
  const now = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${name}_项目计划_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}.xlsx`;
}

async function openMenu(): Promise<void> {
  fireEvent.click(getExportButton());
  expect(await screen.findByTestId('export-excel-menu')).toBeTruthy();
}

describe('ExportMenu', () => {
  it('点击导出 Excel 展开下拉菜单，含标准导出与飞书兼容导出', async () => {
    render(<ExportMenu />);
    await openMenu();
    expect(screen.getByTestId('export-excel-standard').textContent).toBe('标准导出');
    expect(screen.getByTestId('export-excel-feishu').textContent).toBe('飞书兼容导出');
  });

  it('标准导出：无 dateAsText 选项，下载 {项目名}_项目计划_{YYYYMMDD}.xlsx', async () => {
    render(<ExportMenu />);
    await openMenu();
    fireEvent.click(screen.getByTestId('export-excel-standard'));
    await waitFor(() => {
      expect(exportMock).toHaveBeenCalledTimes(1);
    });
    expect(exportMock.mock.calls[0]?.[2]).toBeUndefined();
    await waitFor(() => {
      expect(lastAnchorDownload).toBe(expectedFileName('界面项目'));
    });
  });

  it('飞书兼容导出：传入 dateAsText 选项', async () => {
    render(<ExportMenu />);
    await openMenu();
    fireEvent.click(screen.getByTestId('export-excel-feishu'));
    await waitFor(() => {
      expect(exportMock).toHaveBeenCalledTimes(1);
    });
    expect(exportMock.mock.calls[0]?.[2]).toEqual({ dateAsText: true });
  });

  it('导出期间按钮 loading 态（导出中…并禁用），完成后恢复', async () => {
    let resolveExport: ((value: Uint8Array) => void) | undefined;
    exportMock.mockImplementation(
      () =>
        new Promise<Uint8Array>((resolve) => {
          resolveExport = resolve;
        }),
    );
    render(<ExportMenu />);
    await openMenu();
    fireEvent.click(screen.getByTestId('export-excel-standard'));
    await waitFor(() => {
      expect(getExportButton().textContent).toBe('导出中…');
    });
    expect(getExportButton().disabled).toBe(true);
    resolveExport!(new Uint8Array([1]));
    await waitFor(() => {
      expect(getExportButton().textContent).toBe('导出 Excel');
    });
    expect(getExportButton().disabled).toBe(false);
  });

  it('导出失败时显示错误提示', async () => {
    exportMock.mockRejectedValue(new Error('项目排期未通过校验，无法导出 Excel'));
    render(<ExportMenu />);
    await openMenu();
    fireEvent.click(screen.getByTestId('export-excel-standard'));
    expect(await screen.findByTestId('export-excel-error')).toBeTruthy();
    expect(screen.getByTestId('export-excel-error').textContent).toContain('导出失败');
  });

  it('D-85：schedule 校验失败时展示明细并拦截导出（不调用 exporter）', async () => {
    useProjectStore.setState({
      scheduleErrors: [{ code: 'CYCLE', message: '任务依赖存在环：t1 → t1', taskIds: ['t1'] }],
    });
    render(<ExportMenu />);
    await openMenu();
    fireEvent.click(screen.getByTestId('export-excel-standard'));
    expect(await screen.findByTestId('export-error-detail')).toBeTruthy();
    const text = screen.getByTestId('export-excel-error').textContent ?? '';
    expect(text).toContain('数据未通过排期校验，已阻止导出');
    expect(text).toContain('循环依赖');
    expect(text).toContain('需求分析');
    expect(exportMock).not.toHaveBeenCalled();
  });

  it('D-85：文件生成异常与校验拦截区分，并透出底层原因', async () => {
    exportMock.mockRejectedValue(new Error('ExcelJS 写入失败'));
    render(<ExportMenu />);
    await openMenu();
    fireEvent.click(screen.getByTestId('export-excel-standard'));
    expect(await screen.findByTestId('export-excel-error')).toBeTruthy();
    const text = screen.getByTestId('export-excel-error').textContent ?? '';
    expect(text).toContain('导出失败：文件生成异常');
    expect(text).toContain('ExcelJS 写入失败');
    expect(screen.queryByTestId('export-error-detail')).toBeNull();
  });

  it('Ctrl/Cmd+E 触发标准导出（主文档 2.6）', async () => {
    render(<ExportMenu />);
    fireEvent.keyDown(window, { key: 'e', ctrlKey: true });
    await waitFor(() => {
      expect(exportMock).toHaveBeenCalledTimes(1);
    });
    expect(exportMock.mock.calls[0]?.[2]).toBeUndefined();
  });

  it('输入框聚焦时 Ctrl+E 不触发导出（与全局快捷键纪律一致）', async () => {
    render(
      <div>
        <input data-testid="plain-input" />
        <ExportMenu />
      </div>,
    );
    const input = screen.getByTestId('plain-input');
    fireEvent.keyDown(input, { key: 'e', ctrlKey: true });
    expect(exportMock).not.toHaveBeenCalled();
  });

  it('Escape 或点击菜单外部关闭下拉菜单', async () => {
    render(<ExportMenu />);
    await openMenu();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('export-excel-menu')).toBeNull();
    });
    fireEvent.click(getExportButton());
    expect(screen.getByTestId('export-excel-menu')).toBeTruthy();
    fireEvent.pointerDown(document.body);
    await waitFor(() => {
      expect(screen.queryByTestId('export-excel-menu')).toBeNull();
    });
  });
});
