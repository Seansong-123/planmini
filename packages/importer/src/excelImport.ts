/**
 * Excel（.xlsx）导入（docs/本地文件导入方案.md 第 1、3 节；主文档 7.2 模板列）。
 *
 * - 支持 PlanMini 标准模板：首行表头自动识别列（任务清单工作表）；
 * - 支持任意任务表：由向导提供手动列映射（ExcelColumnMapping）；
 * - 日期单元格用本地时间构造/读取，禁止 new Date('YYYY-MM-DD') 字符串解析。
 */
import type { ISODate } from '@planmini/core';
import type { ImportDependency, ImportResult, ImportTask, ImportWarning } from './importReport';
import { newId } from './id';

export interface ExcelColumnMapping {
  /** 各目标字段对应的列号（0 起）；null = 不导入 */
  name: number | null;
  level: number | null;
  taskType: number | null;
  duration: number | null;
  start: number | null;
  finish: number | null;
  predecessors: number | null;
  owner: number | null;
  progress: number | null;
  notes: number | null;
  /** 表头行数（0 或 1） */
  headerRowCount: number;
}

interface MinimalCell {
  value: unknown;
}

interface MinimalRow {
  rowNumber: number;
  getCell: (col: number) => MinimalCell;
}

interface MinimalSheet {
  name: string;
  rowCount: number;
  getRow: (rowNumber: number) => MinimalRow | undefined;
}

const HEADER_ALIASES: { field: LevelField; names: string[] }[] = [
  { field: 'name', names: ['任务名称', '任务名', '名称'] },
  { field: 'level', names: ['层级', '大纲层级'] },
  { field: 'taskType', names: ['任务类型', '类型'] },
  { field: 'duration', names: ['工期(工作日)', '工期（工作日）', '工期'] },
  { field: 'start', names: ['开始日期', '开始'] },
  { field: 'finish', names: ['完成日期', '完成'] },
  { field: 'predecessors', names: ['前置任务', '前置'] },
  { field: 'owner', names: ['负责人'] },
  { field: 'progress', names: ['进度(%)', '进度（%）', '进度'] },
  { field: 'notes', names: ['备注'] },
];

type LevelField =
  | 'name'
  | 'level'
  | 'taskType'
  | 'duration'
  | 'start'
  | 'finish'
  | 'predecessors'
  | 'owner'
  | 'progress'
  | 'notes';

/** 按表头文本自动识别模板列映射；缺「任务名称」列时返回 null */
export function detectTemplateMapping(headers: string[]): ExcelColumnMapping | null {
  const normalized = headers.map((header) =>
    String(header ?? '')
      .trim()
      .toLowerCase(),
  );
  const find = (names: string[]): number | null => {
    for (const name of names) {
      const index = normalized.indexOf(name.toLowerCase());
      if (index >= 0) return index;
    }
    return null;
  };
  const nameColumn = find(['任务名称', '任务名', '名称']);
  if (nameColumn === null) return null;
  const mapping = {
    name: nameColumn,
    level: null,
    taskType: null,
    duration: null,
    start: null,
    finish: null,
    predecessors: null,
    owner: null,
    progress: null,
    notes: null,
    headerRowCount: 1,
  } as ExcelColumnMapping;
  for (const { field, names } of HEADER_ALIASES) {
    if (field === 'name') continue;
    mapping[field] = find(names);
  }
  return mapping;
}

/** 日期单元格归一化：Date/字符串/Excel 序列号 → ISODate；仅本地时区构造 */
export function normalizeExcelDate(value: unknown): ISODate | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const pad = (v: number): string => String(v).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
    return null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Excel 序列号：1899-12-30 起算；用 UTC 分解避免时区偏移
    const ms = Math.round((value - 25569) * 86400 * 1000);
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return null;
    const pad = (v: number): string => String(v).padStart(2, '0');
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  }
  return null;
}

export interface ParsedPredecessor {
  /** 数据行序号（1 起，不含表头） */
  ref: number;
  type: 'FS' | 'SS' | 'FF' | 'SF';
  lag: number;
}

/** 解析前置任务文本（如 "1FS+0; 2SS+1d"）；整体无法解析返回 null */
export function parsePredecessorText(text: string): ParsedPredecessor[] | null {
  if (!text.trim()) return [];
  const tokens = text
    .split(/[;；,，]/)
    .map((token) => token.trim())
    .filter(Boolean);
  const result: ParsedPredecessor[] = [];
  for (const token of tokens) {
    const match = /^(\d+)\s*(FS|SS|FF|SF)?\s*(?:([+-])\s*(\d+(?:\.\d+)?)\s*d?日?)?$/i.exec(token);
    if (!match) return null;
    const type = (match[2]?.toUpperCase() ?? 'FS') as ParsedPredecessor['type'];
    const sign = match[3] === '-' ? -1 : 1;
    const lag = match[4] ? Math.round(Number(match[4])) * sign : 0;
    result.push({ ref: Number(match[1]), type, lag });
  }
  return result;
}

function cellValue(row: MinimalRow, col: number | null): unknown {
  if (col === null) return null;
  return row.getCell(col + 1).value;
}

function cellText(row: MinimalRow, col: number | null): string {
  const value = cellValue(row, col);
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (value instanceof Date) return normalizeExcelDate(value) ?? '';
  if (typeof value === 'object') {
    const rich = value as Record<string, unknown>;
    if (typeof rich['text'] === 'string') return rich['text'];
    if (rich['result'] !== undefined && rich['result'] !== null) return String(rich['result']);
    return '';
  }
  return String(value);
}

function cellNumber(row: MinimalRow, col: number | null): number | null {
  const value = cellValue(row, col);
  if (typeof value === 'number') return value;
  const text = cellText(row, col).replace(/[,，\s]/g, '');
  if (!text || !/^-?\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
}

async function loadWorkbook(buffer: ArrayBuffer): Promise<MinimalSheet[]> {
  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheets: MinimalSheet[] = workbook.worksheets.map((ws) => ({
    name: ws.name,
    rowCount: ws.rowCount,
    getRow: (rowNumber: number) => {
      const row = ws.getRow(rowNumber);
      if (!row) return undefined;
      return { rowNumber, getCell: (col: number) => ({ value: row.getCell(col).value }) };
    },
  }));
  return sheets;
}

export interface ExcelImportOptions {
  mapping?: ExcelColumnMapping;
  projectName?: string;
}

function failure(
  message: string,
  warnings: ImportWarning[],
  ignored: string[],
  projectName: string,
): ImportResult {
  return {
    ok: false,
    errors: [{ code: 'FILE_CORRUPT', message }],
    projectName,
    tasks: [],
    dependencies: [],
    warnings,
    ignored,
  };
}

/** 解析 Excel 任务表；mapping 缺省时先按模板表头自动识别 */
export async function importExcelWorkbook(
  buffer: ArrayBuffer,
  options: ExcelImportOptions = {},
): Promise<ImportResult> {
  const warnings: ImportWarning[] = [];
  const ignored = ['关键路径（由 PlanMini 重算）', 'WBS 编码（由 PlanMini 自动重新编号）'];
  const defaultName = options.projectName ?? 'Excel 导入项目';
  let sheets: MinimalSheet[];
  try {
    sheets = await loadWorkbook(buffer);
  } catch {
    return failure(
      'Excel 文件无法解析，请确认是 .xlsx 文件且未损坏',
      warnings,
      ignored,
      defaultName,
    );
  }
  const sheet = sheets.find((ws) => ws.name === '任务清单') ?? sheets[0];
  if (!sheet) {
    return failure('Excel 中没有工作表', warnings, ignored, defaultName);
  }
  const mapping = options.mapping ?? detectTemplateMapping(readHeaders(sheet));
  if (!mapping || mapping.name === null) {
    return failure(
      '未识别到「任务名称」列，请在预览步骤手动完成列映射',
      warnings,
      ignored,
      defaultName,
    );
  }
  return parseSheet(sheet, mapping, defaultName, warnings, ignored);
}

function readHeaders(sheet: MinimalSheet): string[] {
  const firstRow = sheet.getRow(1);
  if (!firstRow) return [];
  const headers: string[] = [];
  for (let c = 1; c <= 32; c++) {
    headers.push(cellText(firstRow, c - 1));
  }
  return headers;
}

function readDataRows(sheet: MinimalSheet, mapping: ExcelColumnMapping): MinimalRow[] {
  const rows: MinimalRow[] = [];
  const startRow = mapping.headerRowCount + 1;
  const maxRow = Math.max(sheet.rowCount, startRow);
  for (let r = startRow; r <= maxRow; r++) {
    const row = sheet.getRow(r);
    if (!row) continue;
    if (cellText(row, mapping.name).trim() === '') continue;
    rows.push(row);
  }
  return rows;
}

const ROOT_KEY = '__root__';

function buildTaskFromRow(
  row: MinimalRow,
  mapping: ExcelColumnMapping,
  stack: (string | null)[],
  orderCount: Map<string, number>,
  warnings: ImportWarning[],
): ImportTask {
  const sourceKey = `r${row.rowNumber}`;
  const levelValue = cellNumber(row, mapping.level);
  const level = Math.max(1, Math.round(levelValue ?? 1));
  const parentId = level > 1 ? (stack[level - 2] ?? null) : null;
  if (level > 1 && stack[level - 2] === undefined) {
    warnings.push({
      code: 'STRUCTURE_WARNING',
      message: `第 ${row.rowNumber} 行层级跳跃（缺少上级），已按根级处理`,
      source: `第 ${row.rowNumber} 行`,
    });
  }
  const orderKey = parentId ?? ROOT_KEY;
  const order = orderCount.get(orderKey) ?? 0;
  orderCount.set(orderKey, order + 1);
  stack[level - 1] = sourceKey;
  stack.length = level;

  const name = cellText(row, mapping.name).trim();
  const isMilestone = cellText(row, mapping.taskType).trim() === '里程碑';
  const durationValue = cellNumber(row, mapping.duration);
  let duration = 1;
  if (durationValue !== null && Number.isFinite(durationValue)) {
    const rounded = Math.round(durationValue);
    if (Math.abs(durationValue - rounded) > 1e-9) {
      warnings.push({
        code: 'DURATION_ROUNDED',
        message: `第 ${row.rowNumber} 行工期 ${durationValue} 折算为 ${rounded} 个工作日`,
        source: `第 ${row.rowNumber} 行`,
      });
    }
    duration = Math.max(0, rounded);
  }
  const progressValue = cellNumber(row, mapping.progress);
  const progress =
    progressValue === null ? 0 : Math.min(100, Math.max(0, Math.round(progressValue)));
  return {
    sourceKey,
    id: newId(),
    parentId,
    order,
    name,
    type: isMilestone ? 'milestone' : 'task',
    duration: isMilestone ? 0 : duration,
    constraint: { type: 'ASAP' },
    progress,
    owner: cellText(row, mapping.owner).trim(),
    notes: cellText(row, mapping.notes).trim(),
    importedStart: normalizeExcelDate(cellValue(row, mapping.start)) ?? undefined,
    importedFinish: normalizeExcelDate(cellValue(row, mapping.finish)) ?? undefined,
  };
}

function collectDependencies(
  tasks: ImportTask[],
  dataRows: MinimalRow[],
  mapping: ExcelColumnMapping,
  keyByIndex: Map<number, string>,
  warnings: ImportWarning[],
): ImportDependency[] {
  const summaryKeys = new Set(tasks.map((t) => t.parentId).filter((p): p is string => p !== null));
  const dependencies: ImportDependency[] = [];
  tasks.forEach((task, index) => {
    if (summaryKeys.has(task.sourceKey)) return;
    const row = dataRows[index];
    if (!row) return;
    const text = cellText(row, mapping.predecessors);
    const parsed = parsePredecessorText(text);
    if (parsed === null) {
      warnings.push({
        code: 'DEPENDENCY_SKIPPED',
        message: `第 ${row.rowNumber} 行前置任务格式无法解析（${text}），已跳过`,
        source: `第 ${row.rowNumber} 行`,
      });
      return;
    }
    for (const item of parsed) {
      const predecessorKey = keyByIndex.get(item.ref);
      if (!predecessorKey) {
        warnings.push({
          code: 'DEPENDENCY_SKIPPED',
          message: `第 ${row.rowNumber} 行前置任务序号 ${item.ref} 不存在，已跳过`,
          source: `第 ${row.rowNumber} 行`,
        });
        continue;
      }
      dependencies.push({
        predecessorKey,
        successorKey: task.sourceKey,
        type: item.type,
        lag: item.lag,
      });
    }
  });
  return dependencies;
}

function parseSheet(
  sheet: MinimalSheet,
  mapping: ExcelColumnMapping,
  projectName: string,
  warnings: ImportWarning[],
  ignored: string[],
): ImportResult {
  const dataRows = readDataRows(sheet, mapping);
  const stack: (string | null)[] = [];
  const orderCount = new Map<string, number>();
  const keyByIndex = new Map<number, string>();
  dataRows.forEach((row, index) => {
    keyByIndex.set(index + 1, `r${row.rowNumber}`);
  });
  const tasks = dataRows.map((row) => buildTaskFromRow(row, mapping, stack, orderCount, warnings));
  const dependencies = collectDependencies(tasks, dataRows, mapping, keyByIndex, warnings);
  return {
    ok: true,
    errors: [],
    projectName,
    tasks,
    dependencies,
    warnings,
    ignored,
  };
}
