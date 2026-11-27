import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildExcelFileName, downloadExcel, downloadJson, sanitizeFileName } from './download';

beforeEach(() => {
  const createObjectURL = vi.fn(() => 'blob:mock');
  const revokeObjectURL = vi.fn();
  Object.defineProperty(URL, 'createObjectURL', {
    value: createObjectURL,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: revokeObjectURL,
    configurable: true,
    writable: true,
  });
});

describe('download', () => {
  it('downloadJson 触发浏览器下载', () => {
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    downloadJson('test.json', { hello: 1 });
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  it('sanitizeFileName 去除非法字符', () => {
    expect(sanitizeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe('abcdefghij');
    expect(sanitizeFileName('  项目 A  ')).toBe('项目 A');
    expect(sanitizeFileName('///')).toBe('project');
  });

  it('buildExcelFileName：{项目名}_项目计划_{YYYYMMDD}.xlsx', () => {
    const now = new Date(2026, 10, 28);
    expect(buildExcelFileName('界面项目', now)).toBe('界面项目_项目计划_20261128.xlsx');
  });

  it('buildExcelFileName：非法文件字符替换为 _（主文档 7.1）', () => {
    const now = new Date(2026, 10, 28);
    // 9 个非法字符 / < > \ : * ? " | 各替换为一个 _
    expect(buildExcelFileName('A/B<C>\\D:E*F?G"H|I', now)).toBe(
      'A_B_C__D_E_F_G_H_I_项目计划_20261128.xlsx',
    );
    expect(buildExcelFileName('   ', now)).toBe('project_项目计划_20261128.xlsx');
  });

  it('downloadExcel 以 xlsx MIME 触发下载', () => {
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    let createdBlob: Blob | undefined;
    vi.mocked(URL.createObjectURL).mockImplementation((blob: Blob | MediaSource) => {
      createdBlob = blob as Blob;
      return 'blob:mock';
    });
    downloadExcel('测试_项目计划_20261128.xlsx', new Uint8Array([1, 2, 3]));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(createdBlob?.type).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(createdBlob?.size).toBe(3);
    clickSpy.mockRestore();
  });
});
