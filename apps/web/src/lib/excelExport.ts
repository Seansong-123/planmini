/**
 * Excel 导出编排（主文档 7.1 / 12.7 M6-3）。
 * web 侧只做触发与下载：@planmini/exporter 用动态 import() 按需加载
 * （ExcelJS 的动态加载在 exporter 包内部），生成字节流后交给 downloadExcel。
 */
import type { Project, ScheduleResult } from '@planmini/core';
import { buildExcelFileName, downloadExcel } from './download';

export type ExcelExportMode = 'standard' | 'feishu';

/** 飞书兼容导出 = dateAsText（日期输出 YYYY-MM-DD 文本），标准导出用真实日期单元格 */
export function exportOptionsForMode(mode: ExcelExportMode): { dateAsText?: boolean } | undefined {
  return mode === 'feishu' ? { dateAsText: true } : undefined;
}

/** 生成并下载 .xlsx；文件名 {项目名}_项目计划_{YYYYMMDD}.xlsx */
export async function exportProjectExcel(
  project: Project,
  schedule: ScheduleResult,
  mode: ExcelExportMode,
  now: Date = new Date(),
): Promise<void> {
  const { exportProjectToExcel } = await import('@planmini/exporter');
  const bytes = await exportProjectToExcel(project, schedule, exportOptionsForMode(mode));
  downloadExcel(buildExcelFileName(project.name, now), bytes);
}
