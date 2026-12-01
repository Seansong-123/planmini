/**
 * Excel 导出读回校验（主文档 7.6 / 12.7 M6-4）。
 *
 * 用 fixtures/standard-example.json 生成 xlsx 写入临时目录，ExcelJS 读回断言：
 * 工作表名称与数量、任务清单表头 12 列、行数 = 任务数 + 1、摘要行样式（脚本内
 * 构造含摘要变体，标准算例本身无摘要）、日期单元格 instanceof Date 且格式化
 * 后等于期望、依赖关系行数 = fixture 依赖数、无合并单元格 / 无公式 / 无外部
 * 链接 / 无宏 / 无 Excel Table；dateAsText 模式同样跑一遍文本日期断言。
 *
 * 输出 JSON 报告（stdout），任一断言失败 report.ok = false。
 * 运行：pnpm verify:excel（vitest 以本文件为引擎跑 verify-excel.test.ts；
 * Node 原生执行 TS 无法解析包内无扩展名相对导入，故以 vitest 为运行器）。
 * 读回日期用 UTC 方法格式化：ExcelJS 序列号按 UTC epoch 换算。
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { schedule } from '@planmini/core';
import type { CustomColumn, Project, Task } from '@planmini/core';
import {
  DEPENDENCY_HEADERS,
  SHEET_CALENDAR,
  SHEET_DEPENDENCIES,
  SHEET_NOTES,
  SHEET_TASKS,
  TASK_HEADERS,
  exportProjectToExcel,
} from '@planmini/exporter';
import { ValueType } from 'exceljs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = join(SCRIPT_DIR, '..', 'fixtures', 'standard-example.json');
const SUMMARY_BG = 'FFF2F2F2';
const EXPECTED_SHEETS = [SHEET_TASKS, SHEET_DEPENDENCIES, SHEET_CALENDAR, SHEET_NOTES];

export interface Check {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface VerifyExcelReport {
  ok: boolean;
  checks: Check[];
  modes: string[];
}

const checks: Check[] = [];

function record(name: string, ok: boolean, detail = ''): void {
  const check: Check = { name, ok };
  if (!ok) check.detail = detail;
  checks.push(check);
}

function formatUtcDate(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

interface WorkbookLike {
  worksheets: import('exceljs').Worksheet[];
  model: { externalLinks?: unknown[]; vbaProject?: unknown };
}

async function loadWorkbook(bytes: Uint8Array): Promise<WorkbookLike> {
  const mod = await import('exceljs');
  const workbook = new mod.Workbook();
  await workbook.xlsx.load(bytes.buffer as ArrayBuffer);
  return workbook as unknown as WorkbookLike;
}

/** 调度 → 导出 → 落临时目录 → 读回字节（临时目录即建即删，文件只作中间产物） */
async function exportProject(
  project: Project,
  options?: { dateAsText?: boolean },
): Promise<Uint8Array> {
  const result = schedule(project);
  if (!result.ok) {
    throw new Error(`fixture 调度失败：${result.errors.map((e) => e.message).join('; ')}`);
  }
  const bytes = await exportProjectToExcel(project, result, options);
  const dir = mkdtempSync(join(tmpdir(), 'planmini-excel-verify-'));
  writeFileSync(join(dir, 'planmini-export.xlsx'), bytes);
  rmSync(dir, { recursive: true, force: true });
  return bytes;
}

function expectSheets(wb: WorkbookLike): void {
  const names = wb.worksheets.map((ws) => ws.name);
  record('工作表数量 = 4', wb.worksheets.length === 4, `实际 ${wb.worksheets.length}`);
  record(
    '工作表名称与顺序一致（任务清单/依赖关系/项目日历/导出说明）',
    JSON.stringify(names) === JSON.stringify(EXPECTED_SHEETS),
    `实际 ${names.join(' / ')}`,
  );
}

function readHeader(ws: import('exceljs').Worksheet, columns: number): string[] {
  const header: string[] = [];
  for (let column = 1; column <= columns; column++) {
    header.push(String(ws.getRow(1).getCell(column).value ?? ''));
  }
  return header;
}

function expectHeaders(wb: WorkbookLike): void {
  const taskHeader = readHeader(wb.worksheets[0]!, 12);
  record(
    '任务清单表头 12 列完全匹配',
    JSON.stringify(taskHeader) === JSON.stringify([...TASK_HEADERS]),
    `实际 ${taskHeader.join(' | ')}`,
  );
  const depHeader = readHeader(wb.worksheets[1]!, 6);
  record(
    '依赖关系表头 6 列完全匹配',
    JSON.stringify(depHeader) === JSON.stringify([...DEPENDENCY_HEADERS]),
    `实际 ${depHeader.join(' | ')}`,
  );
}

function expectTaskRows(wb: WorkbookLike, taskCount: number): void {
  const ws = wb.worksheets[0]!;
  record(
    `任务清单行数 = 任务数 ${taskCount} + 表头 1`,
    ws.rowCount === taskCount + 1,
    `实际 rowCount ${ws.rowCount}`,
  );
}

function expectRealDates(wb: WorkbookLike): void {
  const ws = wb.worksheets[0]!;
  const expectations: { row: number; column: 6 | 7; expected: string }[] = [
    { row: 2, column: 6, expected: '2026-01-05' },
    { row: 2, column: 7, expected: '2026-01-09' },
    { row: 6, column: 6, expected: '2026-02-09' },
    { row: 6, column: 7, expected: '2026-02-09' },
  ];
  for (const { row, column, expected } of expectations) {
    const cell = ws.getRow(row).getCell(column);
    const isDate = cell.value instanceof Date;
    record(
      `标准模式 r${row}c${column} instanceof Date 且格式化 = ${expected}`,
      isDate && formatUtcDate(cell.value as Date) === expected,
      isDate ? `实际 ${formatUtcDate(cell.value as Date)}` : `实际类型 ${typeof cell.value}`,
    );
  }
}

function expectDependencies(wb: WorkbookLike, dependencyCount: number): void {
  const ws = wb.worksheets[1]!;
  record(
    `依赖关系行数 = ${dependencyCount} + 表头 1`,
    ws.rowCount === dependencyCount + 1,
    `实际 rowCount ${ws.rowCount}`,
  );
}

function expectFeishuRedLines(wb: WorkbookLike): void {
  const merges: string[] = [];
  const formulas: string[] = [];
  let tables = 0;
  for (const ws of wb.worksheets) {
    const model = ws.model as { merges?: string[]; tables?: unknown[] };
    merges.push(...(model.merges ?? []));
    tables += (model.tables ?? []).length;
    ws.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.type === ValueType.Formula) {
          formulas.push(`${ws.name}!${cell.address}`);
        }
      });
    });
  }
  record('全部工作表无合并单元格', merges.length === 0, merges.join(', '));
  record('全部工作表无 Excel Table（ListObject）', tables === 0, `发现 ${tables}`);
  record('全部单元格无公式', formulas.length === 0, formulas.join(', '));
  record('无外部链接', (wb.model.externalLinks ?? []).length === 0);
  record('无宏（vbaProject）', wb.model.vbaProject === undefined);
}

function expectTaskContentExtras(wb: WorkbookLike): void {
  const ws = wb.worksheets[0]!;
  const t1Row = ws.getRow(2);
  const t6Row = ws.getRow(7);
  record('t1 前置任务为空', t1Row.getCell(8).value === '');
  record(
    't6 前置任务文本 = 3SS+5',
    t6Row.getCell(8).value === '3SS+5',
    `实际 ${String(t6Row.getCell(8).value)}`,
  );
  record('t6 关键路径列 = 否（非关键）', t6Row.getCell(11).value === '否');
  record(
    '进度列数字直出且格式为 0',
    t6Row.getCell(10).value === 0 && t1Row.getCell(10).numFmt === '0',
    `J2 numFmt ${String(t1Row.getCell(10).numFmt)}`,
  );
}

/** 摘要行样式：标准算例 6 个平铺任务无摘要行，脚本内构造含摘要变体覆盖该断言 */
function buildSummaryVariant(base: Project): Project {
  const tasks: Task[] = base.tasks.map((task) => ({ ...task }));
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const summary: Task = {
    id: 's1',
    parentId: null,
    order: 0,
    name: '第一阶段',
    type: 'task',
    duration: 1,
    constraint: { type: 'ASAP' },
    progress: 0,
    owner: '',
    notes: '',
  };
  const t1 = byId.get('t1')!;
  const t2 = byId.get('t2')!;
  t1.parentId = 's1';
  t1.order = 0;
  t2.parentId = 's1';
  t2.order = 1;
  ['t3', 't4', 't5', 't6'].forEach((id, index) => {
    byId.get(id)!.order = index + 1;
  });
  return { ...base, tasks: [summary, ...tasks] };
}

async function expectSummaryStyle(): Promise<void> {
  const variant = buildSummaryVariant(readFixture());
  const wb = await loadWorkbook(await exportProject(variant));
  const ws = wb.worksheets[0]!;
  record('摘要变体行数 = 7 任务 + 表头 1', ws.rowCount === 8, `实际 rowCount ${ws.rowCount}`);
  const summaryRow = ws.getRow(2);
  const fill = summaryRow.getCell(3).fill;
  const fillArgb = fill.type === 'pattern' ? fill.fgColor?.argb : undefined;
  record('摘要行浅灰底 #F2F2F2', fillArgb === SUMMARY_BG, `实际 ${fillArgb ?? String(fill.type)}`);
  record(
    '摘要行整行加粗',
    [1, 3, 5].every((column) => summaryRow.getCell(column).font?.bold === true),
  );
  record(
    '摘要行任务类型 = 摘要',
    summaryRow.getCell(4).value === '摘要',
    `实际 ${String(summaryRow.getCell(4).value)}`,
  );
}

function readFixture(): Project {
  const raw = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as unknown;
  return raw as Project;
}

/** flagged 场景（需求变更 2 / D-68）：脚本内构造带 flagged 的变体（参考 D-54 摘要变体做法） */
function buildFlaggedVariant(base: Project): Project {
  const tasks: Task[] = base.tasks.map((task) =>
    task.id === 't1'
      ? { ...task, flagged: true } // 计算关键 + flagged → 是(手动)
      : task.id === 't6'
        ? { ...task, flagged: true } // 非关键 + flagged → 是(手动)
        : { ...task },
  );
  return { ...base, tasks };
}

async function expectFlaggedColumn(): Promise<void> {
  const variant = buildFlaggedVariant(readFixture());
  const wb = await loadWorkbook(await exportProject(variant));
  const ws = wb.worksheets[0]!;
  const expected: { row: number; wbs: string; value: string }[] = [
    { row: 2, wbs: '1', value: '是(手动)' },
    { row: 3, wbs: '2', value: '是' },
    { row: 7, wbs: '6', value: '是(手动)' },
  ];
  for (const { row, wbs, value } of expected) {
    const cell = ws.getRow(row).getCell(11);
    record(
      `flagged 变体 r${row}(WBS ${wbs}) 关键路径列 = ${value}`,
      cell.value === value,
      `实际 ${String(cell.value)}`,
    );
  }
}

async function runStandardMode(): Promise<void> {
  const project = readFixture();
  const wb = await loadWorkbook(await exportProject(project));
  expectSheets(wb);
  expectHeaders(wb);
  expectTaskRows(wb, project.tasks.length);
  expectRealDates(wb);
  expectDependencies(wb, project.dependencies.length);
  expectTaskContentExtras(wb);
  expectFeishuRedLines(wb);
}

async function runDateAsTextMode(): Promise<void> {
  const project = readFixture();
  const wb = await loadWorkbook(await exportProject(project, { dateAsText: true }));
  expectSheets(wb);
  expectHeaders(wb);
  expectTaskRows(wb, project.tasks.length);
  const ws = wb.worksheets[0]!;
  const expectations: { row: number; column: 6 | 7; expected: string }[] = [
    { row: 2, column: 6, expected: '2026-01-05' },
    { row: 2, column: 7, expected: '2026-01-09' },
    { row: 6, column: 6, expected: '2026-02-09' },
  ];
  for (const { row, column, expected } of expectations) {
    const cell = ws.getRow(row).getCell(column);
    record(
      `dateAsText r${row}c${column} 文本日期 = ${expected}`,
      cell.value === expected && typeof cell.value === 'string',
      `实际 ${JSON.stringify(cell.value)}`,
    );
  }
  expectDependencies(wb, project.dependencies.length);
  expectFeishuRedLines(wb);
}

/**
 * 自定义列场景（需求变更 17 / D-86）：脚本内构造三类型列变体
 * （text / date / number，t1 有值、t2 空值），断言追加顺序、单元格类型、
 * 日期格式、空值留空与 dateAsText 文本日期。
 */
const CUSTOM_COLUMNS: CustomColumn[] = [
  { id: 'cc_text', label: '客户', type: 'text' },
  { id: 'cc_date', label: '评审日期', type: 'date' },
  { id: 'cc_number', label: '预算(万)', type: 'number' },
];

function buildCustomColumnVariant(base: Project): Project {
  const tasks: Task[] = base.tasks.map((task) => {
    if (task.id !== 't1') return { ...task };
    return {
      ...task,
      customFields: {
        cc_text: '重点客户',
        cc_date: '2026-02-10',
        cc_number: '12.5',
      },
    };
  });
  return { ...base, tasks, customColumns: CUSTOM_COLUMNS };
}

async function expectCustomColumns(dateAsText: boolean): Promise<void> {
  const variant = buildCustomColumnVariant(readFixture());
  const wb = await loadWorkbook(await exportProject(variant, { dateAsText }));
  const ws = wb.worksheets[0]!;
  const mode = dateAsText ? 'dateAsText' : '标准模式';

  // 表头：12 列之后按定义顺序追加（label 即表头）
  const header = readHeader(ws, TASK_HEADERS.length + CUSTOM_COLUMNS.length);
  record(
    `${mode} 任务清单表头 = 12 列 + 3 个自定义列（追加顺序一致）`,
    JSON.stringify(header) ===
      JSON.stringify([...TASK_HEADERS, ...CUSTOM_COLUMNS.map((column) => column.label)]),
    `实际 ${header.join(' | ')}`,
  );
  record(
    `${mode} 自定义列不改变任务行数`,
    ws.rowCount === variant.tasks.length + 1,
    `实际 rowCount ${ws.rowCount}`,
  );

  // text：原样文本
  const textCell = ws.getRow(2).getCell(13);
  record(
    `${mode} text 单元格 = 重点客户`,
    textCell.value === '重点客户',
    `实际 ${JSON.stringify(textCell.value)}`,
  );

  // number：number 类型
  const numberCell = ws.getRow(2).getCell(15);
  record(
    `${mode} number 单元格为 number 12.5`,
    typeof numberCell.value === 'number' && numberCell.value === 12.5,
    `实际 ${String(numberCell.value)}（${typeof numberCell.value}）`,
  );

  // date：标准模式真实 Date + yyyy-mm-dd；dateAsText 模式文本
  const dateCell = ws.getRow(2).getCell(14);
  if (dateAsText) {
    record(
      `${mode} 自定义日期单元格为 YYYY-MM-DD 文本`,
      dateCell.value === '2026-02-10' && typeof dateCell.value === 'string',
      `实际 ${JSON.stringify(dateCell.value)}`,
    );
  } else {
    record(
      `${mode} 自定义日期单元格 instanceof Date 且 = 2026-02-10`,
      dateCell.value instanceof Date && formatUtcDate(dateCell.value) === '2026-02-10',
      `实际 ${dateCell.value instanceof Date ? formatUtcDate(dateCell.value) : typeof dateCell.value}`,
    );
    record(
      `${mode} 自定义日期单元格格式 = yyyy-mm-dd`,
      dateCell.numFmt === 'yyyy-mm-dd',
      `实际 ${String(dateCell.numFmt)}`,
    );
  }

  // 空值：t2 未填 → 留空（不写空字符串占位）
  const emptyCell = ws.getRow(3).getCell(13);
  record(
    `${mode} 空值单元格留空（null/undefined，非空字符串）`,
    emptyCell.value === null || emptyCell.value === undefined,
    `实际 ${JSON.stringify(emptyCell.value)}（${typeof emptyCell.value}）`,
  );
  expectFeishuRedLines(wb);
}

/** 主流程：标准模式 + 摘要样式变体 + flagged 变体 + dateAsText 模式 + 自定义列变体；返回 JSON 报告 */
export async function runVerifyExcel(): Promise<VerifyExcelReport> {
  checks.length = 0;
  await runStandardMode();
  await expectSummaryStyle();
  await expectFlaggedColumn();
  await runDateAsTextMode();
  await expectCustomColumns(false);
  await expectCustomColumns(true);
  const failed = checks.filter((check) => !check.ok);
  return {
    ok: failed.length === 0,
    checks: [...checks],
    modes: [
      'standard',
      'summary-variant',
      'flagged-variant',
      'dateAsText',
      'custom-columns',
      'custom-columns-dateAsText',
    ],
  };
}
