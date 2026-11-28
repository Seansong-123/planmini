/**
 * Excel 工作簿生成测试（M6-1，主文档 7.2）。
 * 生成 xlsx 后用 ExcelJS 读回，断言工作表/表头/行数/日期/依赖条数等数据正确性。
 */
import standardExampleJson from '../../../fixtures/standard-example.json';
import { schedule } from '@planmini/core';
import type { Project } from '@planmini/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type ExcelJS from 'exceljs';
import {
  DEPENDENCY_HEADERS,
  SHEET_CALENDAR,
  SHEET_DEPENDENCIES,
  SHEET_GANTT_MATRIX,
  SHEET_NOTES,
  SHEET_TASKS,
  TASK_HEADERS,
  exportProjectToExcel,
} from './excel';
import { exportAndRead, formatUtcDate, makeDep, makeProject, makeTask } from './excelTestSupport';

const standardExample = standardExampleJson as unknown as Project;

let workbook: ExcelJS.Workbook | null = null;

async function readStandardExample(options?: {
  dateAsText?: boolean;
  includeGanttMatrix?: boolean;
}): Promise<ExcelJS.Workbook> {
  workbook = await exportAndRead(standardExample, options);
  return workbook;
}

afterEach(() => {
  workbook = null;
});

describe('M6-1 工作表结构与数据（标准算例 fixture）', () => {
  it('生成四张工作表，名称与顺序为 任务清单/依赖关系/项目日历/导出说明', async () => {
    const wb = await readStandardExample();
    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      SHEET_TASKS,
      SHEET_DEPENDENCIES,
      SHEET_CALENDAR,
      SHEET_NOTES,
    ]);
  });

  it('任务清单表头 12 列完全匹配（A–L）', async () => {
    const wb = await readStandardExample();
    const ws = wb.getWorksheet(SHEET_TASKS);
    expect(ws).toBeDefined();
    const header = ws!.getRow(1);
    expect(header.cellCount).toBe(12);
    TASK_HEADERS.forEach((text, index) => {
      expect(header.getCell(index + 1).value).toBe(text);
    });
  });

  it('行数 = 任务数 + 表头（6+1），WBS/层级/类型/工期逐行正确', async () => {
    const wb = await readStandardExample();
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    expect(ws.rowCount).toBe(6 + 1);
    const expected = [
      ['1', 1, '需求分析', '任务', 5],
      ['2', 1, '方案设计', '任务', 3],
      ['3', 1, '开发', '任务', 10],
      ['4', 1, '测试', '任务', 5],
      ['5', 1, '上线里程碑', '里程碑', 0],
      ['6', 1, '培训材料', '任务', 4],
    ];
    expected.forEach(([wbs, level, name, type, duration], rowIndex) => {
      const row = ws.getRow(rowIndex + 2);
      expect(row.getCell(1).value).toBe(wbs);
      expect(row.getCell(2).value).toBe(level);
      expect(row.getCell(3).value).toBe(name);
      expect(row.getCell(4).value).toBe(type);
      expect(row.getCell(5).value).toBe(duration);
    });
  });

  it('日期单元格 instanceof Date，格式化后等于调度结果（t1 01-05→01-09、t5 02-09）', async () => {
    const wb = await readStandardExample();
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    const cases: { row: number; start: string; finish: string }[] = [
      { row: 2, start: '2026-01-05', finish: '2026-01-09' },
      { row: 3, start: '2026-01-12', finish: '2026-01-14' },
      { row: 4, start: '2026-01-15', finish: '2026-01-28' },
      { row: 5, start: '2026-02-02', finish: '2026-02-06' },
      { row: 6, start: '2026-02-09', finish: '2026-02-09' },
      { row: 7, start: '2026-01-22', finish: '2026-01-27' },
    ];
    for (const { row, start, finish } of cases) {
      const startCell = ws.getRow(row).getCell(6);
      const finishCell = ws.getRow(row).getCell(7);
      expect(startCell.value, `第 ${row} 行开始日期`).toBeInstanceOf(Date);
      expect(finishCell.value, `第 ${row} 行完成日期`).toBeInstanceOf(Date);
      expect(formatUtcDate(startCell.value as Date)).toBe(start);
      expect(formatUtcDate(finishCell.value as Date)).toBe(finish);
    }
  });

  it('前置任务列文本为 `WBS类型+滞后`，多条分号分隔', async () => {
    const wb = await readStandardExample();
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    expect(ws.getRow(2).getCell(8).value).toBe('');
    expect(ws.getRow(3).getCell(8).value).toBe('1FS+0');
    expect(ws.getRow(4).getCell(8).value).toBe('2FS+0');
    expect(ws.getRow(5).getCell(8).value).toBe('3FS+2');
    expect(ws.getRow(6).getCell(8).value).toBe('4FS+0');
    expect(ws.getRow(7).getCell(8).value).toBe('3SS+5');
  });

  it('负责人/进度/关键路径/备注按字段映射（长任务关键，短任务非关键）', async () => {
    const project = makeProject([
      makeTask({
        id: 'a',
        order: 0,
        duration: 5,
        progress: 40,
        owner: '张三',
        notes: '依赖第三方接口',
      }),
      makeTask({ id: 'c', order: 1, duration: 1 }),
    ]);
    const wb = await exportAndRead(project);
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    expect(ws.getRow(2).getCell(9).value).toBe('张三');
    expect(ws.getRow(2).getCell(10).value).toBe(40);
    expect(ws.getRow(2).getCell(11).value).toBe('是');
    expect(ws.getRow(2).getCell(12).value).toBe('依赖第三方接口');
    expect(ws.getRow(3).getCell(11).value).toBe('否');
  });

  it('关键路径列 flagged 规则（需求变更 2 / D-68）：计算关键=是、flagged=是(手动)、双有=是(手动)、双无=否', async () => {
    const project = makeProject(
      [
        // 关键长任务且 flagged → 是(手动)（手动优先展示来源）
        makeTask({ id: 'a', order: 0, duration: 5, flagged: true }),
        // 关键短任务（a 的后继，必在关键路径）→ 是
        makeTask({ id: 'b', order: 1, duration: 1 }),
        // 非关键且 flagged → 是(手动)
        makeTask({ id: 'c', order: 2, duration: 1, flagged: true }),
        // 非关键未标记 → 否
        makeTask({ id: 'd', order: 3, duration: 1 }),
      ],
      [makeDep({ predecessorId: 'a', successorId: 'b' })],
    );
    const wb = await exportAndRead(project);
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    expect(ws.getRow(2).getCell(11).value).toBe('是(手动)');
    expect(ws.getRow(3).getCell(11).value).toBe('是');
    expect(ws.getRow(4).getCell(11).value).toBe('是(手动)');
    expect(ws.getRow(5).getCell(11).value).toBe('否');
  });

  it('旧数据无 flagged 字段：关键路径列输出不受影响', async () => {
    const wb = await readStandardExample();
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    // 标准算例：t1..t4 + 里程碑为关键，t6（培训材料）非关键
    expect(ws.getRow(2).getCell(11).value).toBe('是');
    expect(ws.getRow(7).getCell(11).value).toBe('否');
  });

  it('负滞后前置任务文本输出 `WBS类型-滞后`（1SS-1）', async () => {
    const project = makeProject(
      [makeTask({ id: 'a', order: 0, duration: 2 }), makeTask({ id: 'b', order: 1, duration: 2 })],
      [makeDep({ predecessorId: 'a', successorId: 'b', type: 'SS', lag: -1 })],
    );
    const wb = await exportAndRead(project);
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    expect(ws.getRow(3).getCell(8).value).toBe('1SS-1');
  });

  it('依赖关系表头 6 列，行数 = 依赖数（5），WBS/名称/类型/滞后逐行正确', async () => {
    const wb = await readStandardExample();
    const ws = wb.getWorksheet(SHEET_DEPENDENCIES)!;
    DEPENDENCY_HEADERS.forEach((text, index) => {
      expect(ws.getRow(1).getCell(index + 1).value).toBe(text);
    });
    expect(ws.rowCount).toBe(5 + 1);
    const expected = [
      ['1', '需求分析', '2', '方案设计', 'FS', 0],
      ['2', '方案设计', '3', '开发', 'FS', 0],
      ['3', '开发', '4', '测试', 'FS', 2],
      ['4', '测试', '5', '上线里程碑', 'FS', 0],
      ['3', '开发', '6', '培训材料', 'SS', 5],
    ];
    expected.forEach((cells, rowIndex) => {
      cells.forEach((value, columnIndex) => {
        expect(ws.getRow(rowIndex + 2).getCell(columnIndex + 1).value).toBe(value);
      });
    });
  });

  it('项目日历：A1:B4 键值与工作日列表正确，节假日为空时 A7 为空', async () => {
    const wb = await readStandardExample();
    const ws = wb.getWorksheet(SHEET_CALENDAR)!;
    expect(ws.getCell('A1').value).toBe('项目名称');
    expect(ws.getCell('B1').value).toBe('标准算例（主文档 4.8）');
    expect(ws.getCell('A2').value).toBe('项目开始日期');
    expect(ws.getCell('B2').value).toBeInstanceOf(Date);
    expect(formatUtcDate(ws.getCell('B2').value as Date)).toBe('2026-01-05');
    expect(ws.getCell('A3').value).toBe('工作日');
    expect(ws.getCell('B3').value).toBe('周一、周二、周三、周四、周五');
    expect(ws.getCell('A4').value).toBe('每日工时');
    expect(ws.getCell('B4').value).toBe(8);
    expect(ws.getCell('A6').value).toBe('节假日列表（每行一个）');
    expect(ws.getCell('A7').value ?? '').toBe('');
  });

  it('项目日历：节假日每行一个（日期单元格）', async () => {
    const project = makeProject([makeTask({ id: 'a', order: 0 })], [], {
      calendar: {
        workdays: [1, 2, 3, 4, 5],
        holidays: ['2026-01-01', '2026-02-17'],
        hoursPerDay: 8,
      },
    });
    const wb = await exportAndRead(project);
    const ws = wb.getWorksheet(SHEET_CALENDAR)!;
    expect(ws.getCell('A7').value).toBeInstanceOf(Date);
    expect(formatUtcDate(ws.getCell('A7').value as Date)).toBe('2026-01-01');
    expect(formatUtcDate(ws.getCell('A8').value as Date)).toBe('2026-02-17');
    expect(ws.getCell('A9').value ?? '').toBe('');
  });

  it('导出说明：固定文案逐行 + 末行导出时间', async () => {
    const wb = await readStandardExample();
    const ws = wb.getWorksheet(SHEET_NOTES)!;
    expect(ws.getCell('A1').value).toBe('本文件由 PlanMini 导出，可直接导入飞书云文档。');
    expect(ws.getCell('A2').value).toBe('导入方式：');
    expect(ws.getCell('A3').value).toBe(
      '1. 飞书 → 云空间 → 上传 → 选择本 .xlsx 文件 → 导入为表格；',
    );
    expect(ws.getCell('A4').value).toBe('2. 或在飞书表格中：新建 → 导入 → 选择本文件；');
    expect(ws.getCell('A5').value).toBe(
      '3. 如需甘特视图：将“任务清单”导入飞书多维表格，把“开始日期/完成日期”设为日期字段，再添加“甘特视图”。',
    );
    expect(ws.getCell('A6').value).toBe('本文件不含宏、外部链接或公式，所有数据均为静态值。');
    const exportTime = String(ws.getCell('A7').value);
    expect(exportTime.startsWith('导出时间：')).toBe(true);
    expect(/^导出时间：\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(exportTime)).toBe(true);
  });

  it('schedule 失败（依赖成环）时抛错，不产出文件', async () => {
    const project = makeProject(
      [makeTask({ id: 'a', order: 0 }), makeTask({ id: 'b', order: 1 })],
      [
        makeDep({ predecessorId: 'a', successorId: 'b' }),
        makeDep({ predecessorId: 'b', successorId: 'a' }),
      ],
    );
    const failed = schedule(project);
    expect(failed.ok).toBe(false);
    await expect(exportProjectToExcel(project, failed)).rejects.toThrow(
      '项目排期未通过校验，无法导出 Excel',
    );
  });

  it('含摘要任务时先序展开：层级 = level + 1，摘要工期为汇总值', async () => {
    const project = makeProject([
      makeTask({ id: 's1', order: 0, duration: 1 }),
      makeTask({ id: 'a', parentId: 's1', order: 0, duration: 5 }),
      makeTask({ id: 'b', parentId: 's1', order: 1, duration: 3 }),
      makeTask({ id: 'c', order: 1, duration: 2 }),
    ]);
    const wb = await exportAndRead(project);
    const ws = wb.getWorksheet(SHEET_TASKS)!;
    expect(ws.rowCount).toBe(4 + 1);
    expect(ws.getRow(2).getCell(1).value).toBe('1');
    expect(ws.getRow(2).getCell(2).value).toBe(1);
    expect(ws.getRow(2).getCell(4).value).toBe('摘要');
    // 摘要工期 = 汇总跨度（01-05..01-09 = 5 个工作日），非子任务工期之和
    expect(ws.getRow(2).getCell(5).value).toBe(5);
    expect(ws.getRow(3).getCell(1).value).toBe('1.1');
    expect(ws.getRow(3).getCell(2).value).toBe(2);
    expect(ws.getRow(3).getCell(4).value).toBe('任务');
    expect(ws.getRow(5).getCell(1).value).toBe('2');
    expect(ws.getRow(5).getCell(2).value).toBe(1);
  });

  it('includeGanttMatrix：追加甘特图数据表，覆盖日填 ■', async () => {
    const wb = await readStandardExample({ includeGanttMatrix: true });
    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      SHEET_TASKS,
      SHEET_DEPENDENCIES,
      SHEET_CALENDAR,
      SHEET_NOTES,
      SHEET_GANTT_MATRIX,
    ]);
    const ws = wb.getWorksheet(SHEET_GANTT_MATRIX)!;
    // 表头：5 固定列 + 项目跨度逐日（2026-01-05..2026-02-09 = 36 天）
    expect(ws.getRow(1).getCell(1).value).toBe('WBS编码');
    expect(ws.getRow(1).getCell(5).value).toBe('工期');
    expect(ws.getRow(1).getCell(6).value).toBe('2026-01-05');
    expect(ws.getRow(1).getCell(41).value).toBe('2026-02-09');
    // t1（第 2 行）覆盖 2026-01-05..01-09：■×5 后为空
    expect(ws.getRow(2).getCell(6).value).toBe('■');
    expect(ws.getRow(2).getCell(10).value).toBe('■');
    expect(ws.getRow(2).getCell(11).value).toBe('');
    // 里程碑 t5（第 6 行）仅在 2026-02-09 填 ■（第 41 列）
    expect(ws.getRow(6).getCell(40).value).toBe('');
    expect(ws.getRow(6).getCell(41).value).toBe('■');
  });
});

beforeEach(() => {
  // 确保标准算例调度成功，防止 fixture 漂移导致所有用例空转
  expect(schedule(standardExample).ok).toBe(true);
});
