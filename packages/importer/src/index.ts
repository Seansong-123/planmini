/**
 * @planmini/importer 公共 API。
 * MS Project XML 解析、Excel 导入、导入报告与项目装配。
 */
export type {
  ImportBuildOptions,
  ImportBuildResult,
  ImportDateDiff,
  ImportDependency,
  ImportResult,
  ImportTask,
  ImportWarning,
  ImportWarningCode,
} from './importReport';
export { buildProjectFromImport } from './importReport';
export type { ExcelColumnMapping, ExcelImportOptions } from './excelImport';
export {
  detectTemplateMapping,
  importExcelWorkbook,
  normalizeExcelDate,
  parsePredecessorText,
} from './excelImport';
export type { MppXmlParseOptions } from './mppXml';
export { parseMppXml } from './mppXml';

/** 支持的导入文件类型 */
export type ImportFileKind = 'xml' | 'xlsx' | 'planminiJson' | 'mpp' | 'unknown';

/** .mpp 明确拒绝文案（docs/本地文件导入方案.md 第 1 节） */
export const MPP_REJECT_MESSAGE =
  '原生 .mpp 文件无法直接导入，请先在 MS Project（或 ProjectLibre）中另存为 XML 或 Excel 格式，再导入';

/** 按扩展名识别导入文件类型 */
export function detectImportFileKind(fileName: string): ImportFileKind {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.mpp')) return 'mpp';
  if (lower.endsWith('.xml')) return 'xml';
  if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) return 'xlsx';
  if (lower.endsWith('.planmini.json') || lower.endsWith('.json')) return 'planminiJson';
  return 'unknown';
}

export const IMPORTER_VERSION = '0.1.0';
