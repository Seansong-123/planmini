/**
 * Excel 导出样式（主文档 7.3 样式规范 + 7.4 飞书兼容红线）。
 *
 * 红线：数据区不合并单元格、不用条件格式/图片/批注/透视表/宏/公式；
 * AutoFilter 用普通 Range（不创建 ListObject / Excel Table 对象）。
 */
import type { Cell, Row, Worksheet } from 'exceljs';

/** 表头深蓝 #1F4E79（ExcelJS 需要 ARGB 前缀 FF） */
export const HEADER_BG = 'FF1F4E79';
/** 表头白字加粗 */
export const HEADER_FONT_COLOR = 'FFFFFFFF';
/** 数据行细灰边框 #D9D9D9 */
export const BORDER_COLOR = 'FFD9D9D9';
/** 摘要行浅灰底 #F2F2F2 */
export const SUMMARY_BG = 'FFF2F2F2';
/** 关键任务红字 #C00000 */
export const CRITICAL_COLOR = 'FFC00000';

export const HEADER_ROW_HEIGHT = 24;
export const DATA_ROW_HEIGHT = 20;

/** 任务清单 12 列列宽（主文档 7.3：A 10、B 6、C 32、D 10、E 12、F 12、G 12、H 24、I 12、J 10、K 10、L 30） */
export const TASK_COLUMN_WIDTHS = [10, 6, 32, 10, 12, 12, 12, 24, 12, 10, 10, 30] as const;

/** 日期格式 yyyy-mm-dd（真实日期单元格） */
export const DATE_NUM_FORMAT = 'yyyy-mm-dd';
/** 进度列数字格式 0（40 显示 40，不是 0.4） */
export const PROGRESS_NUM_FORMAT = '0';

const thinBorder = { style: 'thin' as const, color: { argb: BORDER_COLOR } };

const cellFrame = {
  top: thinBorder,
  left: thinBorder,
  bottom: thinBorder,
  right: thinBorder,
};

function applyHeaderCellStyle(cell: Cell): void {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_BG } };
  cell.font = { bold: true, color: { argb: HEADER_FONT_COLOR } };
  cell.alignment = { horizontal: 'center', vertical: 'middle' };
  cell.border = cellFrame;
}

/** 表头行：深蓝底白字加粗居中 + 行高 24 + 细灰边框 */
export function applyHeaderRowStyle(worksheet: Worksheet, columnCount: number): void {
  const header = worksheet.getRow(1);
  header.height = HEADER_ROW_HEIGHT;
  for (let column = 1; column <= columnCount; column++) {
    applyHeaderCellStyle(header.getCell(column));
  }
}

/** 数据行行高 20 + 细灰边框（不含表头） */
function applyDataRowFrame(worksheet: Worksheet, lastRow: number, columnCount: number): void {
  for (let row = 2; row <= lastRow; row++) {
    const dataRow = worksheet.getRow(row);
    dataRow.height = DATA_ROW_HEIGHT;
    for (let column = 1; column <= columnCount; column++) {
      dataRow.getCell(column).border = cellFrame;
    }
  }
}

function setColumnWidths(worksheet: Worksheet, widths: readonly number[]): void {
  widths.forEach((width, index) => {
    worksheet.getColumn(index + 1).width = width;
  });
}

/** 摘要行（任务类型列 = 摘要）：浅灰底 + 整行加粗 */
function applySummaryRowStyle(row: Row, columnCount: number): void {
  for (let column = 1; column <= columnCount; column++) {
    const cell = row.getCell(column);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUMMARY_BG } };
    cell.font = { bold: true };
  }
}

/** 关键任务 K 列「是」红字（不用条件格式，避免飞书丢失）；摘要行保持加粗 */
function applyCriticalCellStyle(cell: Cell): void {
  const bold = cell.font?.bold === true;
  cell.font = { bold, color: { argb: CRITICAL_COLOR } };
}

/**
 * 任务清单表完整样式（主文档 7.3）：
 * 表头样式、列宽、行高、边框、摘要行、关键红字、日期/进度数字格式、
 * 冻结首行（A2）、普通 Range AutoFilter。
 */
export function applyTaskSheetStyles(worksheet: Worksheet, lastRow: number): void {
  applyHeaderRowStyle(worksheet, TASK_COLUMN_WIDTHS.length);
  setColumnWidths(worksheet, TASK_COLUMN_WIDTHS);
  applyDataRowFrame(worksheet, lastRow, TASK_COLUMN_WIDTHS.length);

  for (let row = 2; row <= lastRow; row++) {
    const dataRow = worksheet.getRow(row);
    if (dataRow.getCell(4).value === '摘要') {
      applySummaryRowStyle(dataRow, TASK_COLUMN_WIDTHS.length);
    }
    const criticalCell = dataRow.getCell(11);
    if (criticalCell.value === '是') applyCriticalCellStyle(criticalCell);

    // 日期列（F/G）仅在真实 Date 单元格上设格式；dateAsText 模式为文本不设
    for (const column of [6, 7]) {
      const cell = dataRow.getCell(column);
      if (cell.value instanceof Date) cell.numFmt = DATE_NUM_FORMAT;
    }
    dataRow.getCell(10).numFmt = PROGRESS_NUM_FORMAT;
  }

  // 冻结首行（视图冻结在第 2 行上方，即 A2 处）；普通 Range 自动筛选，不用 Excel Table
  worksheet.views = [{ state: 'frozen', ySplit: 1 }];
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(lastRow, 1), column: TASK_COLUMN_WIDTHS.length },
  };
}

/** 依赖关系表样式：表头样式 + 列宽 + 数据行边框（规范未单列，沿用同一视觉） */
export function applyDependencySheetStyles(worksheet: Worksheet, lastRow: number): void {
  applyHeaderRowStyle(worksheet, 6);
  setColumnWidths(worksheet, [12, 20, 12, 20, 10, 12]);
  applyDataRowFrame(worksheet, lastRow, 6);
}
