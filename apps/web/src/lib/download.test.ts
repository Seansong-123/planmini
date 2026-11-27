import { beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadJson, sanitizeFileName } from './download';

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
});
