import { describe, expect, it } from 'vitest';
import type ExcelJSModule from 'exceljs';
import {
  detectTemplateMapping,
  importExcelWorkbook,
  normalizeExcelDate,
  parsePredecessorText,
} from './excelImport';

async function loadExcelJS(): Promise<typeof ExcelJSModule> {
  return import('exceljs');
}

/**
 * 在测试里现场生成 PlanMini 模板 Excel（主文档 7.2 列结构），
 * 数据与 MS Project XML fixture 完全同构，便于交叉验证。
 */
async function buildTemplateWorkbook(): Promise<ArrayBuffer> {
  const ExcelJS = await loadExcelJS();
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('任务清单');
  sheet.addRow([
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
  ]);
  const rows: (string | number | Date)[][] = [
    [
      '1',
      1,
      '需求分析',
      '任务',
      3,
      new Date(2026, 0, 5, 12),
      new Date(2026, 0, 7, 12),
      '',
      '张三',
      50,
      '否',
      '',
    ],
    [
      '1.1',
      2,
      '方案设计',
      '任务',
      2,
      new Date(2026, 0, 8, 12),
      new Date(2026, 0, 9, 12),
      '1FS+1d',
      '李四',
      0,
      '是',
      '',
    ],
    [
      '1.2',
      2,
      '需求冻结（里程碑）',
      '里程碑',
      0,
      new Date(2026, 0, 12, 12),
      new Date(2026, 0, 12, 12),
      '2FS',
      '',
      0,
      '是',
      '',
    ],
    [
      '2',
      1,
      '阶段二',
      '任务',
      0,
      new Date(2026, 0, 5, 12),
      new Date(2026, 0, 7, 12),
      '',
      '',
      0,
      '否',
      '',
    ],
    [
      '2.1',
      2,
      '开发',
      '任务',
      0,
      new Date(2026, 0, 5, 12),
      new Date(2026, 0, 7, 12),
      '',
      '',
      0,
      '否',
      '',
    ],
    [
      '2.1.1',
      3,
      '前端开发',
      '任务',
      2,
      new Date(2026, 0, 5, 12),
      new Date(2026, 0, 6, 12),
      '',
      '王五',
      20,
      '否',
      '联调窗口',
    ],
    [
      '2.1.2',
      3,
      '后端开发',
      '任务',
      3,
      new Date(2026, 0, 5, 12),
      new Date(2026, 0, 7, 12),
      '1SS',
      '赵六',
      0,
      '是',
      '',
    ],
    [
      '2.2',
      2,
      '集成测试',
      '任务',
      3,
      new Date(2026, 0, 5, 12),
      new Date(2026, 0, 7, 12),
      '7FF',
      '',
      0,
      '是',
      '',
    ],
    [
      '3',
      1,
      '文档归档',
      '任务',
      1,
      new Date(2026, 0, 26, 12),
      new Date(2026, 0, 26, 12),
      '6SF',
      '',
      0,
      '否',
      '',
    ],
  ];
  for (const row of rows) {
    sheet.addRow(row);
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return buffer as ArrayBuffer;
}

describe('normalizeExcelDate', () => {
  it('Date 对象按本地时区取日期', () => {
    expect(normalizeExcelDate(new Date(2026, 0, 5, 12))).toBe('2026-01-05');
  });

  it('字符串截取日期部分', () => {
    expect(normalizeExcelDate('2026-01-05T08:00:00')).toBe('2026-01-05');
    expect(normalizeExcelDate('2026-1-5')).toBeNull();
    expect(normalizeExcelDate('')).toBeNull();
  });

  it('Excel 序列号换算（25569 = 1970-01-01，46027 = 2026-01-05）', () => {
    expect(normalizeExcelDate(25569)).toBe('1970-01-01');
    expect(normalizeExcelDate(46027)).toBe('2026-01-05');
  });
});

describe('parsePredecessorText', () => {
  it('解析 FS/SS/FF/SF 与滞后', () => {
    expect(parsePredecessorText('1')).toEqual([{ ref: 1, type: 'FS', lag: 0 }]);
    expect(parsePredecessorText('1FS+0')).toEqual([{ ref: 1, type: 'FS', lag: 0 }]);
    expect(parsePredecessorText('2SS+1d')).toEqual([{ ref: 2, type: 'SS', lag: 1 }]);
    expect(parsePredecessorText('3FS-2')).toEqual([{ ref: 3, type: 'FS', lag: -2 }]);
    expect(parsePredecessorText('1FS; 2SS+1')).toEqual([
      { ref: 1, type: 'FS', lag: 0 },
      { ref: 2, type: 'SS', lag: 1 },
    ]);
  });

  it('空文本为空数组；非法文本返回 null', () => {
    expect(parsePredecessorText('')).toEqual([]);
    expect(parsePredecessorText('abc')).toBeNull();
    expect(parsePredecessorText('1XX+1')).toBeNull();
  });
});

describe('detectTemplateMapping', () => {
  it('识别 PlanMini 标准模板表头', () => {
    const mapping = detectTemplateMapping([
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
    ]);
    expect(mapping).not.toBeNull();
    expect(mapping?.name).toBe(2);
    expect(mapping?.level).toBe(1);
    expect(mapping?.duration).toBe(4);
    expect(mapping?.predecessors).toBe(7);
    expect(mapping?.headerRowCount).toBe(1);
  });

  it('缺任务名称列返回 null', () => {
    expect(detectTemplateMapping(['A', 'B'])).toBeNull();
  });
});

describe('importExcelWorkbook（模板导入）', () => {
  it('导入 9 行数据：名称/工期/前置/进度/负责人完整，里程碑正确', async () => {
    const buffer = await buildTemplateWorkbook();
    const result = await importExcelWorkbook(buffer);
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.tasks).toHaveLength(9);

    const byName = new Map(result.tasks.map((task) => [task.name, task]));
    const requirement = byName.get('需求分析');
    expect(requirement).toMatchObject({ duration: 3, progress: 50, owner: '张三' });
    expect(requirement?.importedStart).toBe('2026-01-05');
    const milestone = byName.get('需求冻结（里程碑）');
    expect(milestone?.type).toBe('milestone');
    expect(milestone?.duration).toBe(0);
    expect(byName.get('前端开发')?.notes).toBe('联调窗口');
    expect(byName.get('前端开发')?.owner).toBe('王五');
    expect(result.tasks.filter((task) => task.type === 'milestone')).toHaveLength(1);
  });

  it('层级列重建父子关系；前置任务按数据行序号解析为依赖', async () => {
    const buffer = await buildTemplateWorkbook();
    const result = await importExcelWorkbook(buffer);
    const byName = new Map(result.tasks.map((task) => [task.name, task]));
    const keyByName = new Map(result.tasks.map((task) => [task.name, task.sourceKey]));
    expect(byName.get('前端开发')?.parentId).toBe(keyByName.get('开发'));
    expect(byName.get('文档归档')?.parentId).toBeNull();

    const bySuccessor = new Map(result.dependencies.map((dep) => [dep.successorKey, dep]));
    expect(bySuccessor.get(keyByName.get('方案设计') ?? '')).toMatchObject({
      predecessorKey: keyByName.get('需求分析'),
      type: 'FS',
      lag: 1,
    });
    expect(bySuccessor.get(keyByName.get('集成测试') ?? '')).toMatchObject({
      predecessorKey: keyByName.get('后端开发'),
      type: 'FF',
      lag: 0,
    });
    expect(bySuccessor.get(keyByName.get('文档归档') ?? '')).toMatchObject({
      predecessorKey: keyByName.get('前端开发'),
      type: 'SF',
      lag: 0,
    });
    expect(result.dependencies).toHaveLength(5);
  });

  it('不存在的模板表头 + 手动映射也能导入', async () => {
    const ExcelJS = await loadExcelJS();
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('数据');
    sheet.addRow(['MyTask', 'MyDuration', 'MyLevel']);
    sheet.addRow(['任务一', 2, 1]);
    sheet.addRow(['子任务', 1, 2]);
    const buffer = (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
    const result = await importExcelWorkbook(buffer, {
      projectName: '手动映射',
      mapping: {
        name: 0,
        level: 2,
        duration: 1,
        taskType: null,
        start: null,
        finish: null,
        predecessors: null,
        owner: null,
        progress: null,
        notes: null,
        headerRowCount: 1,
      },
    });
    expect(result.ok).toBe(true);
    expect(result.projectName).toBe('手动映射');
    expect(result.tasks).toHaveLength(2);
    expect(result.tasks[1]?.parentId).toBe(result.tasks[0]?.sourceKey);
    expect(result.tasks[0]?.duration).toBe(2);
  });

  it('损坏的文件内容返回 FILE_CORRUPT', async () => {
    const buffer = new TextEncoder().encode('not an excel file').buffer as ArrayBuffer;
    const result = await importExcelWorkbook(buffer);
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.code).toBe('FILE_CORRUPT');
  });

  it('工期小数四舍五入并警告；前置序号不存在跳过并警告', async () => {
    const ExcelJS = await loadExcelJS();
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('任务清单');
    sheet.addRow(['任务名称', '工期(工作日)', '前置任务']);
    sheet.addRow(['任务A', 2.5, '']);
    sheet.addRow(['任务B', 1, '9FS']);
    const buffer = (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
    const result = await importExcelWorkbook(buffer);
    expect(result.tasks[0]?.duration).toBe(3);
    expect(result.warnings.some((w) => w.code === 'DURATION_ROUNDED')).toBe(true);
    expect(result.tasks[1]?.parentId).toBeNull();
    expect(result.warnings.some((w) => w.code === 'DEPENDENCY_SKIPPED')).toBe(true);
  });
});
