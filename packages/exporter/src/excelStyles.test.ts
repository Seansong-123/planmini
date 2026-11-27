/**
 * Excel 样式与飞书兼容模式测试（M6-2，主文档 7.3/7.4）。
 * 读回断言：表头样式、行高边框、摘要行、关键红字、冻结、筛选、列宽、
 * 数字格式、dateAsText 文本日期、无合并/无公式/无外部链接。
 * 注：ExcelJS 读回后的 autoFilter 为 'A1:L4' 字符串、views 含完整解析字段。
 */
import { afterEach, describe, expect, it } from 'vitest';
import type ExcelJS from 'exceljs';
import { ValueType } from 'exceljs';
import { SHEET_CALENDAR, SHEET_DEPENDENCIES, SHEET_NOTES, SHEET_TASKS } from './excel';
import {
  BORDER_COLOR,
  CRITICAL_COLOR,
  DATA_ROW_HEIGHT,
  DATE_NUM_FORMAT,
  HEADER_BG,
  HEADER_FONT_COLOR,
  HEADER_ROW_HEIGHT,
  PROGRESS_NUM_FORMAT,
  SUMMARY_BG,
  TASK_COLUMN_WIDTHS,
} from './excelStyles';
import { exportAndRead, makeProject, makeTask } from './excelTestSupport';

/** 含摘要与关键任务的最小项目：s1(摘要,关键) > a(关键叶子)；b 独立非关键 */
function summaryProject(): ReturnType<typeof makeProject> {
  return makeProject([
    makeTask({ id: 's1', order: 0, duration: 1, name: '阶段一' }),
    makeTask({ id: 'a', parentId: 's1', order: 0, duration: 5, name: '关键任务' }),
    makeTask({ id: 'b', order: 1, duration: 3, name: '普通任务', progress: 40 }),
  ]);
}

let currentWb: ExcelJS.Workbook | null = null;

async function readSummaryProject(): Promise<ExcelJS.Workbook> {
  currentWb = await exportAndRead(summaryProject());
  return currentWb;
}

afterEach(() => {
  currentWb = null;
});

function argbOf(fill: ExcelJS.Fill | undefined): string | undefined {
  if (!fill || fill.type !== 'pattern') return undefined;
  return fill.fgColor?.argb;
}

describe('M6-2 表头与数据区样式', () => {
  it('表头：深蓝 #1F4E79 底、白色加粗、水平居中、行高 24', async () => {
    const wb = await readSummaryProject();
    const header = wb.getWorksheet(SHEET_TASKS)!.getRow(1);
    expect(argbOf(header.getCell(1).fill)).toBe(HEADER_BG);
    expect(header.getCell(1).font?.color?.argb).toBe(HEADER_FONT_COLOR);
    expect(header.getCell(1).font?.bold).toBe(true);
    expect(header.getCell(1).alignment?.horizontal).toBe('center');
    expect(header.height).toBe(HEADER_ROW_HEIGHT);
  });

  it('数据行：行高 20、细灰 #D9D9D9 边框（四边）', async () => {
    const wb = await readSummaryProject();
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    for (let row = 2; row <= 4; row++) {
      expect(ws.getRow(row).height).toBe(DATA_ROW_HEIGHT);
      for (let column = 1; column <= 12; column++) {
        const border = ws.getRow(row).getCell(column).border;
        expect(border?.top?.style).toBe('thin');
        expect(border?.top?.color?.argb).toBe(BORDER_COLOR);
        expect(border?.bottom?.style).toBe('thin');
        expect(border?.right?.style).toBe('thin');
        expect(border?.left?.style).toBe('thin');
      }
    }
  });

  it('摘要行：浅灰 #F2F2F2 底 + 整行加粗', async () => {
    const wb = await readSummaryProject();
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    const summaryRow = ws.getRow(2); // s1
    for (let column = 1; column <= 12; column++) {
      expect(argbOf(summaryRow.getCell(column).fill)).toBe(SUMMARY_BG);
      expect(summaryRow.getCell(column).font?.bold).toBe(true);
    }
    // 非摘要行不受影响
    expect(argbOf(ws.getRow(3).getCell(3).fill)).toBeUndefined();
    expect(ws.getRow(3).getCell(3).font?.bold).toBeFalsy();
  });

  it('关键任务 K 列「是」红字 #C00000；非关键为普通「否」', async () => {
    const wb = await readSummaryProject();
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    expect(ws.getRow(2).getCell(11).value).toBe('是'); // 摘要且关键
    expect(ws.getRow(2).getCell(11).font?.color?.argb).toBe(CRITICAL_COLOR);
    expect(ws.getRow(2).getCell(11).font?.bold).toBe(true); // 摘要加粗保留
    expect(ws.getRow(3).getCell(11).value).toBe('是'); // a 为关键叶子
    expect(ws.getRow(3).getCell(11).font?.color?.argb).toBe(CRITICAL_COLOR);
    expect(ws.getRow(4).getCell(11).value).toBe('否');
    expect(ws.getRow(4).getCell(11).font?.color?.argb).toBeUndefined();
  });

  it('列宽 12 列与规范一致（A10 B6 C32 D10 E12 F12 G12 H24 I12 J10 K10 L30）', async () => {
    const wb = await readSummaryProject();
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    TASK_COLUMN_WIDTHS.forEach((width, index) => {
      expect(ws.getColumn(index + 1).width, `第 ${index + 1} 列宽度`).toBe(width);
    });
  });

  it('日期列 numFmt yyyy-mm-dd，进度列 numFmt 0（40 显示 40）', async () => {
    const wb = await readSummaryProject();
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    expect(ws.getRow(3).getCell(6).numFmt).toBe(DATE_NUM_FORMAT);
    expect(ws.getRow(3).getCell(7).numFmt).toBe(DATE_NUM_FORMAT);
    expect(ws.getRow(4).getCell(10).numFmt).toBe(PROGRESS_NUM_FORMAT);
    expect(ws.getRow(4).getCell(10).value).toBe(40);
  });

  it('冻结首行（ySplit=1，视图起点 A2）+ 普通 Range AutoFilter（A1:L4）', async () => {
    const wb = await readSummaryProject();
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    const view = ws.views[0] as { state?: string; ySplit?: number; topLeftCell?: string };
    expect(view?.state).toBe('frozen');
    expect(view?.ySplit).toBe(1);
    expect(view?.topLeftCell).toBe('A2');
    expect(ws.autoFilter).toBe('A1:L4');
  });

  it('依赖关系表头同样式（深蓝 + 行高 24）', async () => {
    const wb = await readSummaryProject();
    const header = wb.getWorksheet(SHEET_DEPENDENCIES)!.getRow(1);
    expect(argbOf(header.getCell(1).fill)).toBe(HEADER_BG);
    expect(header.height).toBe(HEADER_ROW_HEIGHT);
  });
});

describe('M6-2 dateAsText 飞书兼容模式', () => {
  it('日期列输出 YYYY-MM-DD 文本，且不再是 Date 实例', async () => {
    currentWb = await exportAndRead(summaryProject(), { dateAsText: true });
    const ws = currentWb.getWorksheet(SHEET_TASKS)!;
    const startCell = ws.getRow(3).getCell(6);
    expect(typeof startCell.value).toBe('string');
    expect(startCell.value).toBe('2026-01-05');
    expect(startCell.value).not.toBeInstanceOf(Date);
    expect(startCell.numFmt).toBeUndefined(); // 文本单元格不设日期格式
    expect(ws.getRow(3).getCell(7).value).toBe('2026-01-09');
  });

  it('dateAsText 模式下日历表 B2 与节假日同样输出文本', async () => {
    const project = makeProject([makeTask({ id: 'a', order: 0 })], [], {
      calendar: { workdays: [1, 2, 3, 4, 5], holidays: ['2026-01-01'], hoursPerDay: 8 },
    });
    currentWb = await exportAndRead(project, { dateAsText: true });
    const ws = currentWb.getWorksheet(SHEET_CALENDAR)!;
    expect(ws.getCell('B2').value).toBe('2026-01-05');
    expect(ws.getCell('B2').value).not.toBeInstanceOf(Date);
    expect(ws.getCell('A7').value).toBe('2026-01-01');
  });

  it('标准模式（不传 options）输出真实 Date——两种模式互不影响', async () => {
    const wb = await readSummaryProject();
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    expect(ws.getRow(3).getCell(6).value).toBeInstanceOf(Date);
  });
});

describe('M6-2 飞书兼容红线（结构层）', () => {
  it('全部工作表无合并单元格、无 Excel Table（ListObject）', async () => {
    const wb = await readSummaryProject();
    for (const ws of wb.worksheets) {
      const model = ws.model as { merges?: string[]; tables?: Record<string, unknown> };
      expect(model.merges ?? [], `工作表「${ws.name}」合并区域`).toEqual([]);
      expect(model.tables ?? [], `${ws.name} 不应包含 Excel Table 对象`).toEqual([]);
    }
  });

  it('全部单元格无公式（type 不为 formula）、无外部链接、无宏', async () => {
    const wb = await readSummaryProject();
    for (const ws of wb.worksheets) {
      ws.eachRow((row) => {
        row.eachCell((cell) => {
          expect(cell.type, `${ws.name}!${cell.address}`).not.toBe(ValueType.Formula);
        });
      });
    }
    const workbookModel = wb.model as { externalLinks?: unknown[]; vbaProject?: unknown };
    expect(workbookModel.externalLinks ?? []).toEqual([]);
    expect(workbookModel.vbaProject).toBeUndefined();
  });

  it('导出说明/项目日历表不含样式化表头（无冻结、无筛选）', async () => {
    const wb = await readSummaryProject();
    for (const name of [SHEET_NOTES, SHEET_CALENDAR]) {
      const ws = wb.getWorksheet(name)!;
      const views = (ws.views ?? []) as { state?: string }[];
      expect(views.length === 0 || views[0]?.state === 'normal').toBe(true);
      expect(ws.autoFilter ?? null).toBeFalsy();
    }
  });
});
