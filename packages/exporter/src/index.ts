/**
 * @planmini/exporter 公共 API：Excel 导出（M6）。
 * 浏览器端用 Blob 触发下载；Node 端可直接写文件后用 ExcelJS 读回校验。
 */
export {
  DEPENDENCY_HEADERS,
  SHEET_CALENDAR,
  SHEET_DEPENDENCIES,
  SHEET_GANTT_MATRIX,
  SHEET_NOTES,
  SHEET_TASKS,
  TASK_HEADERS,
  exportProjectToExcel,
  type ExcelExportOptions,
} from './excel';
export const EXPORTER_VERSION = '0.1.0';
