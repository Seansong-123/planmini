/**
 * M7-4 冒烟与可访问性（Chromium/WebKit/Firefox 三浏览器 + axe 扫描）。
 * 核心流程：新建项目 → 加任务 → 改工期 → 看甘特 → 导出 Excel；
 * axe 扫描项目列表页与编辑页，断言无 serious/critical 问题。
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createProject, exportStandardExcel } from './helpers';

/** 核心冒烟：新建 → 加 2 个任务 → 改工期 → 看甘特 → 导出 */
test('冒烟：新建→加任务→改工期→看甘特→导出 Excel', async ({ page }) => {
  await page.goto('/');
  await createProject(page, '冒烟测试项目', '2026-01-05');
  await page.getByTestId('toolbar-add-task').click();
  await page.getByTestId('toolbar-add-task').click();

  // 改工期（任务 1 → 3 天）
  await page.getByTestId('wbs-cell-duration-1').dblclick();
  const durationEditor = page.getByTestId('wbs-editor-duration');
  await durationEditor.waitFor();
  await durationEditor.fill('3');
  await durationEditor.press('Enter');

  // 看甘特：任务条 2 条 + 非 WBS 日期渲染（2026-01-05 开始、3 天 → 完成 2026-01-07）
  await expect(page.getByTestId('wbs-cell-start-1')).toHaveText('2026-01-05');
  await expect(page.getByTestId('wbs-cell-finish-1')).toHaveText('2026-01-07');
  // 排除条上名称标签（gantt-bar-label-，需求变更 3 / D-69）
  await expect(
    page.locator('[data-testid^=gantt-bar-]:not([data-testid^=gantt-bar-label-])'),
  ).toHaveCount(2);

  // 导出 Excel
  const download = await exportStandardExcel(page);
  expect(download.fileName).toMatch(/^冒烟测试项目_项目计划_\d{8}\.xlsx$/);
});

/** 等待 Tailwind 工具类样式生效（dev 下 CSS 由 JS 注入，axe 需要计算样式就绪） */
async function waitForStylesReady(page: import('@playwright/test').Page): Promise<void> {
  await expect(page.locator('main')).toHaveCSS('background-color', 'rgb(248, 250, 252)');
}

/** axe 扫描：项目列表页与编辑页无 serious/critical 问题 */
test('axe：列表页与编辑页无 serious/critical 违规', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('project-list')).toBeVisible();
  await waitForStylesReady(page);

  const listViolations = await new AxeBuilder({ page }).analyze();
  const listSerious = listViolations.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(listSerious).toEqual([]);

  await createProject(page, 'axe 扫描项目', '2026-01-05');
  await page.getByTestId('toolbar-add-task').click();
  await expect(page.getByTestId('wbs-row-1')).toBeVisible();

  const editorViolations = await new AxeBuilder({ page }).analyze();
  const editorSerious = editorViolations.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(editorSerious).toEqual([]);
});
