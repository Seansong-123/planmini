/**
 * Excel 导出编排测试（M6-3）：动态加载 exporter、模式→选项映射、文件名与下载触发。
 * @planmini/exporter 与 ./download 以 vi.mock 打桩，避免在 jsdom 中加载 ExcelJS。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project, ScheduleResult } from '@planmini/core';
import { exportOptionsForMode, exportProjectExcel } from './excelExport';
import { buildExcelFileName, downloadExcel } from './download';

const exportMock = vi.hoisted(() => vi.fn());

vi.mock('@planmini/exporter', () => ({
  exportProjectToExcel: exportMock,
}));

vi.mock('./download', () => ({
  buildExcelFileName: vi.fn((name: string) => `${name}_项目计划_20261128.xlsx`),
  downloadExcel: vi.fn(),
}));

const project = {
  id: 'p1',
  name: '测试项目',
} as unknown as Project;
const scheduleResult = { ok: true } as unknown as ScheduleResult;
const fixedNow = new Date(2026, 10, 28, 12, 0, 0);

beforeEach(() => {
  exportMock.mockReset();
  vi.mocked(buildExcelFileName).mockClear();
  vi.mocked(downloadExcel).mockClear();
});

describe('exportOptionsForMode', () => {
  it('标准导出无 dateAsText（真实日期单元格）', () => {
    expect(exportOptionsForMode('standard')).toBeUndefined();
  });
  it('飞书兼容导出 dateAsText: true（文本日期）', () => {
    expect(exportOptionsForMode('feishu')).toEqual({ dateAsText: true });
  });
});

describe('exportProjectExcel', () => {
  it('动态调用 exporter 并以标准模式下载 .xlsx', async () => {
    exportMock.mockResolvedValue(new Uint8Array([1, 2, 3]));
    await exportProjectExcel(project, scheduleResult, 'standard', fixedNow);
    expect(exportMock).toHaveBeenCalledTimes(1);
    expect(exportMock).toHaveBeenCalledWith(project, scheduleResult, undefined);
    expect(buildExcelFileName).toHaveBeenCalledWith('测试项目', fixedNow);
    expect(downloadExcel).toHaveBeenCalledWith(
      '测试项目_项目计划_20261128.xlsx',
      new Uint8Array([1, 2, 3]),
    );
  });

  it('飞书兼容模式传入 dateAsText 选项', async () => {
    exportMock.mockResolvedValue(new Uint8Array([4]));
    await exportProjectExcel(project, scheduleResult, 'feishu');
    expect(exportMock).toHaveBeenCalledWith(project, scheduleResult, { dateAsText: true });
  });

  it('exporter 抛错时向上传播（由组件展示失败提示）', async () => {
    exportMock.mockRejectedValue(new Error('项目排期未通过校验，无法导出 Excel'));
    await expect(exportProjectExcel(project, scheduleResult, 'standard')).rejects.toThrow(
      '项目排期未通过校验',
    );
    expect(downloadExcel).not.toHaveBeenCalled();
  });
});
