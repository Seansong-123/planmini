/**
 * M7-2 Playwright E2E 主流程（主文档 15.5，逐条实现）。
 * 场景：官网改版项目——新建 → 5 根级任务（不建摘要）→ 依赖链 1FS+0→2、2FS+0→3、
 * 3FS+2→4、4FS+0→5 → 断言日期 → 甘特条/里程碑计数与关键红色 → 拖动任务 1 右移
 * 2 个工作日 → 断言顺延 → 撤销恢复 → 导出 Excel 并用 ExcelJS 读回断言。
 * 全部期望日期以主文档 15.5 与 4.8 为准；按 14.9 约定仅在 Chromium 执行。
 */
import { expect, test } from '@playwright/test';
import exceljsImport from 'exceljs';
import {
  addRootTasks,
  convertToMilestone,
  createProject,
  CRITICAL_RGB,
  DAY_ZOOM_PX,
  editCell,
  exportStandardExcel,
  ganttBar,
  taskIdByWbs,
} from './helpers';

test.skip(({ browserName }) => browserName !== 'chromium', '主流程按 14.9 仅在 Chromium 执行');

/** ExcelJS 双构建形态归一（同 packages/exporter loadExcelJS 口径） */
function loadExcelJS(): typeof import('exceljs') {
  const mod = exceljsImport as unknown as typeof import('exceljs') & {
    default?: typeof import('exceljs');
  };
  if (typeof mod.Workbook === 'function') return mod;
  const fallback = mod.default;
  if (fallback && typeof fallback.Workbook === 'function') return fallback;
  throw new Error('ExcelJS 模块加载失败');
}

test('15.5 主流程：官网改版项目全链路', async ({ page }) => {
  // 1. 新建项目：名称、开始 2026-01-05、日历 5x8（默认选中）
  await page.goto('/');
  await createProject(page, '官网改版项目', '2026-01-05');

  // 2. 添加 5 个根级任务（不建摘要），命名 + 工期；任务 5 为里程碑（工期自动 0）
  await addRootTasks(page, 5);
  await editCell(page, '1', 'name', '需求分析');
  await editCell(page, '2', 'name', '方案设计');
  await editCell(page, '3', 'name', '开发');
  await editCell(page, '4', 'name', '测试');
  await editCell(page, '5', 'name', '上线里程碑');
  await editCell(page, '1', 'duration', '5');
  await editCell(page, '2', 'duration', '3');
  await editCell(page, '3', 'duration', '10');
  await editCell(page, '4', 'duration', '5');
  await convertToMilestone(page, '5');
  await expect(page.getByTestId('wbs-cell-duration-5')).toHaveText('0');

  // 3. 依赖链：1FS+0→2、2FS+0→3、3FS+2→4、4FS+0→5（与 4.8 一致）
  await editCell(page, '2', 'predecessors', '1FS+0');
  await editCell(page, '3', 'predecessors', '2FS+0');
  await editCell(page, '4', 'predecessors', '3FS+2');
  await editCell(page, '5', 'predecessors', '4FS+0');

  // 4. 断言日期（主文档 15.5 / 4.8）
  await expect(page.getByTestId('wbs-cell-start-1')).toHaveText('2026-01-05');
  await expect(page.getByTestId('wbs-cell-finish-1')).toHaveText('2026-01-09');
  await expect(page.getByTestId('wbs-cell-finish-5')).toHaveText('2026-02-09');

  // 5. 甘特图：任务条 + 里程碑总数 = 5；关键路径任务全部红色（#E5484D）
  // 排除条上名称标签（gantt-bar-label-，需求变更 3 / D-69）
  const barCount = await page
    .locator('[data-testid^=gantt-bar-]:not([data-testid^=gantt-bar-label-])')
    .count();
  const milestoneCount = await page.locator('[data-testid^=gantt-milestone-]').count();
  expect(barCount).toBe(4);
  expect(milestoneCount).toBe(1);
  for (const wbs of ['1', '2', '3', '4']) {
    const taskId = await taskIdByWbs(page, wbs);
    await expect(ganttBar(page, taskId)).toHaveCSS('background-color', CRITICAL_RGB);
  }
  const milestoneId = await taskIdByWbs(page, '5');
  await expect(page.getByTestId(`gantt-milestone-${milestoneId}`)).toHaveCSS(
    'background-color',
    CRITICAL_RGB,
  );

  // 6. 拖动任务 1 右移 2 个工作日（日缩放 32px/天）→ 开始 2026-01-07，后继顺延
  const dragTaskId = await taskIdByWbs(page, '1');
  const bar = ganttBar(page, dragTaskId);
  const box = await bar.boundingBox();
  if (!box) throw new Error('任务 1 甘特条无 boundingBox');
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;
  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(centerX + DAY_ZOOM_PX * 2, centerY, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId('wbs-cell-start-1')).toHaveText('2026-01-07');
  await expect(page.getByTestId('wbs-cell-finish-1')).toHaveText('2026-01-13');
  await expect(page.getByTestId('wbs-cell-start-2')).toHaveText('2026-01-14');
  await expect(page.getByTestId('wbs-cell-finish-5')).toHaveText('2026-02-11');

  // 7. Ctrl/Cmd+Z 撤销，断言日期恢复
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByTestId('wbs-cell-start-1')).toHaveText('2026-01-05');
  await expect(page.getByTestId('wbs-cell-finish-1')).toHaveText('2026-01-09');
  await expect(page.getByTestId('wbs-cell-start-2')).toHaveText('2026-01-12');
  await expect(page.getByTestId('wbs-cell-finish-5')).toHaveText('2026-02-09');

  // 8. 导出 Excel：文件名匹配 {项目名}_项目计划_{YYYYMMDD}.xlsx
  const download = await exportStandardExcel(page);
  expect(download.fileName).toMatch(/^官网改版项目_项目计划_\d{8}\.xlsx$/);

  // 9. ExcelJS 读回：任务清单数据行数 = 5、总行数 = 6（含表头）
  const exceljs = loadExcelJS();
  const workbook = new exceljs.Workbook();
  await workbook.xlsx.readFile(download.path);
  const sheet = workbook.getWorksheet('任务清单');
  expect(sheet, '任务清单工作表存在').toBeDefined();
  expect(sheet?.rowCount).toBe(6);
  const dataRows: string[] = [];
  for (let row = 2; row <= 6; row += 1) {
    dataRows.push(String(sheet?.getRow(row).getCell(3).value ?? ''));
  }
  expect(dataRows).toEqual(['需求分析', '方案设计', '开发', '测试', '上线里程碑']);
});
