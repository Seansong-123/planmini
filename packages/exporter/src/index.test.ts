import { describe, expect, it } from 'vitest';
import {
  DEPENDENCY_HEADERS,
  SHEET_TASKS,
  TASK_HEADERS,
  EXPORTER_VERSION,
  exportProjectToExcel,
} from './index';

describe('@planmini/exporter 公共 API', () => {
  it('导出版本常量', () => {
    expect(EXPORTER_VERSION).toBe('0.1.0');
  });

  it('导出 exportProjectToExcel 函数与表头常量', () => {
    expect(typeof exportProjectToExcel).toBe('function');
    expect(TASK_HEADERS.length).toBe(12);
    expect(DEPENDENCY_HEADERS.length).toBe(6);
    expect(SHEET_TASKS).toBe('任务清单');
  });
});
