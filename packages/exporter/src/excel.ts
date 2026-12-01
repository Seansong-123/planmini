/**
 * Excel 导出（主文档 7.1/7.2 + 需求变更 17 / D-86）。
 *
 * 四张工作表：任务清单（12 列 + 项目自定义列）/ 依赖关系（6 列）/ 项目日历 / 导出说明；
 * 可选甘特图数据（includeGanttMatrix）。飞书兼容红线见 excelStyles.ts。
 * 日期单元格用真实 Date（本地中午构造，parseDateOnly）；dateAsText 模式输出
 * YYYY-MM-DD 文本。全部静态值：无公式、无合并、无宏、无外部链接。
 * 无自定义列时任务清单与既有 12 列导出逐字节同构（样式应用范围也不变）。
 */
import type {
  CustomColumn,
  Project,
  ScheduleResult,
  ScheduledTask,
  WorkCalendar,
} from '@planmini/core';
import { formatDateOnly, parseDateOnly } from '@planmini/core';
import type { Worksheet } from 'exceljs';
import { applyDependencySheetStyles, applyTaskSheetStyles } from './excelStyles';

export interface ExcelExportOptions {
  /** true 时日期列输出为 YYYY-MM-DD 文本，适配对日期识别不稳的飞书场景 */
  dateAsText?: boolean;
  /** 是否附加“甘特图数据”工作表（任务 × 日期矩阵，默认 false） */
  includeGanttMatrix?: boolean;
}

export const SHEET_TASKS = '任务清单';
export const SHEET_DEPENDENCIES = '依赖关系';
export const SHEET_CALENDAR = '项目日历';
export const SHEET_NOTES = '导出说明';
export const SHEET_GANTT_MATRIX = '甘特图数据';

/** 任务清单 12 列表头（顺序即 A–L） */
export const TASK_HEADERS = [
  'WBS编码',
  '层级',
  '任务名称',
  '任务类型',
  '工期(工作日)',
  '开始日期',
  '完成日期',
  '前置任务',
  '负责人',
  '进度(%)',
  '关键路径',
  '备注',
] as const;

/**
 * 自定义列单元格值（需求变更 17 / D-86）：
 * date → 标准模式真实 Date、dateAsText 模式 YYYY-MM-DD 文本；
 * number → number；text → 文本；空值 → null（留空，不写空字符串占位）。
 */
function customCellValue(
  column: CustomColumn,
  raw: string | undefined,
  dateAsText: boolean,
): string | number | Date | null {
  if (raw === undefined || raw === '') return null;
  if (column.type === 'date') {
    if (dateAsText) return raw;
    try {
      return parseDateOnly(raw);
    } catch {
      return raw; // 脏数据防御：非法日期按文本输出，不中断导出
    }
  }
  if (column.type === 'number') {
    const value = Number(raw);
    return Number.isFinite(value) ? value : raw;
  }
  return raw;
}

/** 依赖关系 6 列表头 */
export const DEPENDENCY_HEADERS = [
  '前置任务WBS',
  '前置任务名称',
  '后续任务WBS',
  '后续任务名称',
  '依赖类型',
  '滞后(工作日)',
] as const;

/** 导出说明固定文案（主文档 7.2 Sheet 4，末行追加导出时间） */
const NOTES_LINES = [
  '本文件由 PlanMini 导出，可直接导入飞书云文档。',
  '导入方式：',
  '1. 飞书 → 云空间 → 上传 → 选择本 .xlsx 文件 → 导入为表格；',
  '2. 或在飞书表格中：新建 → 导入 → 选择本文件；',
  '3. 如需甘特视图：将“任务清单”导入飞书多维表格，把“开始日期/完成日期”设为日期字段，再添加“甘特视图”。',
  '本文件不含宏、外部链接或公式，所有数据均为静态值。',
];

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;
const TASK_TYPE_NAMES = { task: '任务', milestone: '里程碑', summary: '摘要' } as const;
const MAX_MATRIX_DAYS = 2000;

type ExcelJSModule = typeof import('exceljs');

/**
 * ExcelJS 同时存在 Node CJS 构建与浏览器 UMD 构建（package.json browser 字段），
 * 动态导入在两种环境下 namespace/default 形态不同，这里统一归一。
 */
async function loadExcelJS(): Promise<ExcelJSModule> {
  const mod: ExcelJSModule = await import('exceljs');
  if (typeof mod.Workbook === 'function') return mod;
  const fallback = (mod as unknown as { default?: ExcelJSModule }).default;
  if (fallback && typeof fallback.Workbook === 'function') return fallback;
  throw new Error('ExcelJS 模块加载失败');
}

/** 导出主入口：project + schedule → .xlsx 字节流（ExcelJS） */
export async function exportProjectToExcel(
  project: Project,
  schedule: ScheduleResult,
  options?: ExcelExportOptions,
): Promise<Uint8Array> {
  if (!schedule.ok) {
    throw new Error('项目排期未通过校验，无法导出 Excel');
  }
  const { dateAsText = false, includeGanttMatrix = false } = options ?? {};
  const customColumns = project.customColumns ?? [];
  const ExcelJS = await loadExcelJS();
  const workbook = new ExcelJS.Workbook();
  buildTaskSheet(
    workbook.addWorksheet(SHEET_TASKS),
    schedule,
    project.dependencies,
    customColumns,
    dateAsText,
  );
  buildDependencySheet(workbook.addWorksheet(SHEET_DEPENDENCIES), schedule, project.dependencies);
  buildCalendarSheet(workbook.addWorksheet(SHEET_CALENDAR), project, dateAsText);
  buildNotesSheet(workbook.addWorksheet(SHEET_NOTES));
  if (includeGanttMatrix) {
    buildGanttMatrixSheet(workbook.addWorksheet(SHEET_GANTT_MATRIX), schedule, dateAsText);
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

function taskTypeName(task: ScheduledTask): string {
  return task.isSummary ? TASK_TYPE_NAMES.summary : TASK_TYPE_NAMES[task.type];
}

/** 前置任务文本：`1FS+0; 2SS+1`；负滞后输出 `1FS-2`（与导入解析语法一致） */
function formatPredecessorTexts(
  dependencies: Project['dependencies'],
  wbsById: Map<string, string>,
): Map<string, string> {
  const texts = new Map<string, string>();
  for (const dep of dependencies) {
    const predecessorWbs = wbsById.get(dep.predecessorId);
    if (!predecessorWbs) continue;
    const sign = dep.lag < 0 ? '-' : '+';
    const token = `${predecessorWbs}${dep.type}${sign}${Math.abs(dep.lag)}`;
    const existing = texts.get(dep.successorId);
    texts.set(dep.successorId, existing ? `${existing}; ${token}` : token);
  }
  return texts;
}

/** 日期单元格值：dateAsText → YYYY-MM-DD 文本；否则本地中午 Date */
function dateCellValue(isoDate: string, dateAsText: boolean): string | Date {
  return dateAsText ? isoDate : parseDateOnly(isoDate);
}

/**
 * 关键路径列输出（需求变更 2 / D-68）：
 * 计算关键 →「是」；flagged（手动重点关注）→「是(手动)」；两者都无 →「否」。
 * flagged 且计算关键 →「是(手动)」：手动优先展示来源。
 */
export function criticalColumnValue(task: ScheduledTask): string {
  if (task.flagged) return '是(手动)';
  return task.isCritical ? '是' : '否';
}

function taskRow(
  task: ScheduledTask,
  predecessorTexts: Map<string, string>,
  dateAsText: boolean,
  customColumns: CustomColumn[],
): (string | number | Date | null)[] {
  return [
    task.wbs,
    task.level + 1,
    task.name,
    taskTypeName(task),
    task.duration,
    dateCellValue(task.start, dateAsText),
    dateCellValue(task.finish, dateAsText),
    predecessorTexts.get(task.id) ?? '',
    task.owner,
    task.progress,
    criticalColumnValue(task),
    task.notes,
    ...customColumns.map((column) =>
      customCellValue(column, task.customFields?.[column.id], dateAsText),
    ),
  ];
}

/** Sheet 1：任务清单（12 列 + 全部自定义列，行数 = 任务数 + 表头；先序，含摘要） */
function buildTaskSheet(
  worksheet: Worksheet,
  schedule: ScheduleResult,
  dependencies: Project['dependencies'],
  customColumns: CustomColumn[],
  dateAsText: boolean,
): void {
  worksheet.addRow([...TASK_HEADERS, ...customColumns.map((column) => column.label)]);
  const wbsById = new Map(schedule.tasks.map((task) => [task.id, task.wbs]));
  const predecessorTexts = formatPredecessorTexts(dependencies, wbsById);
  for (const task of schedule.tasks) {
    worksheet.addRow(taskRow(task, predecessorTexts, dateAsText, customColumns));
  }
  applyTaskSheetStyles(worksheet, schedule.tasks.length + 1, customColumns);
}

/** Sheet 2：依赖关系（6 列，行数 = 依赖数） */
function buildDependencySheet(
  worksheet: Worksheet,
  schedule: ScheduleResult,
  dependencies: Project['dependencies'],
): void {
  worksheet.addRow(DEPENDENCY_HEADERS);
  const nameById = new Map(schedule.tasks.map((task) => [task.id, task.name]));
  const wbsById = new Map(schedule.tasks.map((task) => [task.id, task.wbs]));
  for (const dep of dependencies) {
    worksheet.addRow([
      wbsById.get(dep.predecessorId) ?? '',
      nameById.get(dep.predecessorId) ?? '',
      wbsById.get(dep.successorId) ?? '',
      nameById.get(dep.successorId) ?? '',
      dep.type,
      dep.lag,
    ]);
  }
  applyDependencySheetStyles(worksheet, dependencies.length + 1);
}

/** 工作日中文顿号列表（按 workdays 数值升序） */
function workdayNames(calendar: WorkCalendar): string {
  return [...calendar.workdays]
    .sort((a, b) => a - b)
    .map((day) => WEEKDAY_NAMES[day] ?? '')
    .join('、');
}

/** Sheet 3：项目日历（A1:B4 键值 + A6 起节假日每行一个） */
function buildCalendarSheet(worksheet: Worksheet, project: Project, dateAsText: boolean): void {
  worksheet.getCell('A1').value = '项目名称';
  worksheet.getCell('B1').value = project.name;
  worksheet.getCell('A2').value = '项目开始日期';
  worksheet.getCell('B2').value = dateCellValue(project.startDate, dateAsText);
  if (!dateAsText) worksheet.getCell('B2').numFmt = 'yyyy-mm-dd';
  worksheet.getCell('A3').value = '工作日';
  worksheet.getCell('B3').value = workdayNames(project.calendar);
  worksheet.getCell('A4').value = '每日工时';
  worksheet.getCell('B4').value = project.calendar.hoursPerDay;
  worksheet.getCell('A6').value = '节假日列表（每行一个）';
  project.calendar.holidays.forEach((holiday, index) => {
    const cell = worksheet.getCell(index + 7, 1);
    cell.value = dateCellValue(holiday, dateAsText);
    if (!dateAsText) cell.numFmt = 'yyyy-mm-dd';
  });
}

/** 导出时间：YYYY-MM-DD HH:mm（本地时间） */
function formatExportTime(now: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/** Sheet 4：导出说明（主文档 7.2 固定文案 + 导出时间） */
function buildNotesSheet(worksheet: Worksheet): void {
  NOTES_LINES.forEach((line, index) => {
    worksheet.getCell(index + 1, 1).value = line;
  });
  worksheet.getCell(NOTES_LINES.length + 1, 1).value = `导出时间：${formatExportTime(new Date())}`;
}

/** 任务在某日是否覆盖（闭区间，ISO 字符串可直接比较） */
function coversDay(task: ScheduledTask, day: string): boolean {
  return task.start <= day && day <= task.finish;
}

/** Sheet 5（可选）：甘特图数据（任务 × 日期矩阵，■ 表示覆盖；主文档 7.2 Sheet 5） */
function buildGanttMatrixSheet(
  worksheet: Worksheet,
  schedule: ScheduleResult,
  dateAsText: boolean,
): void {
  const days = listMatrixDays(schedule.projectStart, schedule.projectFinish);
  worksheet.addRow(['WBS编码', '任务名称', '开始日期', '完成日期', '工期', ...days]);
  for (const task of schedule.tasks) {
    worksheet.addRow([
      task.wbs,
      task.name,
      dateCellValue(task.start, dateAsText),
      dateCellValue(task.finish, dateAsText),
      task.duration,
      ...days.map((day) => (coversDay(task, day) ? '■' : '')),
    ]);
  }
}

/** 项目跨度内逐日 ISO 列表（含首尾；防御性上限 MAX_MATRIX_DAYS） */
function listMatrixDays(projectStart: string, projectFinish: string): string[] {
  const days: string[] = [];
  let cursor = parseDateOnly(projectStart);
  const finish = parseDateOnly(projectFinish);
  while (cursor.getTime() <= finish.getTime() && days.length < MAX_MATRIX_DAYS) {
    days.push(formatDateOnly(cursor));
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 12, 0, 0, 0);
  }
  return days;
}
