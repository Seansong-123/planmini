/** 浏览器下载工具（主文档 5.4 降级策略：下载 Blob） */

export function downloadBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadJson(fileName: string, data: unknown): void {
  downloadBlob(fileName, new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
}

/** Excel 下载 MIME（主文档 7.1） */
const EXCEL_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** 触发 .xlsx 下载（字节流来自 @planmini/exporter） */
export function downloadExcel(fileName: string, bytes: Uint8Array): void {
  downloadBlob(fileName, new Blob([bytes], { type: EXCEL_MIME }));
}

/**
 * Excel 导出文件名：{项目名}_项目计划_{YYYYMMDD}.xlsx（主文档 7.1）。
 * 项目名中的非法文件字符替换为 _；清洗后为空回退 project。
 */
export function buildExcelFileName(projectName: string, now: Date = new Date()): string {
  const safeName = projectName.replace(/[/\\:*?"<>|]/g, '_').trim() || 'project';
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${safeName}_项目计划_${year}${month}${day}.xlsx`;
}

/** 文件名清洗：去除路径分隔符与非法字符；空结果回退为 project */
export function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[/\\:*?"<>|]/g, '').trim();
  return cleaned.length > 0 ? cleaned : 'project';
}
