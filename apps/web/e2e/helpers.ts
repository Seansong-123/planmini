/**
 * E2E 共用操作（M7-2 / M7-4）。
 * 封装 WBS 行内编辑与甘特元素定位；断言期望值一律来自主文档（15.5 / 4.8 / 2.4.1），
 * 不在用例内现推日期。
 */
import type { Locator, Page } from '@playwright/test';

/** 关键任务条颜色（ganttConstants COLOR_BAR_CRITICAL #E5484D） */
export const CRITICAL_RGB = 'rgb(229, 72, 77)';
/** 普通任务条颜色（COLOR_BAR_NORMAL #2F6BFF） */
export const NORMAL_RGB = 'rgb(47, 107, 255)';
/** 日缩放每日像素（timeline.ts DAY_ZOOM_PX） */
export const DAY_ZOOM_PX = 32;

/** 双击 WBS 单元格进入行内编辑并提交；field 为 testid 中的字段名 */
export async function editCell(
  page: Page,
  wbs: string,
  field: string,
  value: string,
): Promise<void> {
  await page.getByTestId(`wbs-cell-${field}-${wbs}`).dblclick();
  if (field === 'predecessors') {
    // D-83：双击前置任务格默认打开勾选面板；e2e 主流程按文本语法提交，
    // 先切到「文本模式」再填写
    await page.getByTestId('predecessor-text-mode-toggle').click();
  }
  const editor = page.getByTestId(`wbs-editor-${field}`);
  await editor.waitFor();
  await editor.fill(value);
  await editor.press('Enter');
}

/** 把某行任务类型切为里程碑（下拉 onChange 即提交，工期自动归 0） */
export async function convertToMilestone(page: Page, wbs: string): Promise<void> {
  await page.getByTestId(`wbs-cell-type-${wbs}`).dblclick();
  const editor = page.getByTestId('wbs-editor-type');
  await editor.waitFor();
  await editor.selectOption('milestone');
}

/** 由 WBS 行的 data-task-id 取任务 ID（甘特条 testid 依赖它） */
export async function taskIdByWbs(page: Page, wbs: string): Promise<string> {
  const row = page.getByTestId(`wbs-row-${wbs}`);
  const taskId = await row.getAttribute('data-task-id');
  if (!taskId) throw new Error(`WBS 行 ${wbs} 缺少 data-task-id`);
  return taskId;
}

/** 新建项目（名称/开始日期；日历默认 5x8）并等待进入编辑页 */
export async function createProject(page: Page, name: string, startDate: string): Promise<void> {
  await page.getByTestId('create-project').click();
  await page.getByTestId('create-name').fill(name);
  await page.getByTestId('create-start-date').fill(startDate);
  await page.getByTestId('create-submit').click();
  await page.getByTestId('wbs-toolbar').waitFor();
}

/** 点击工具栏添加 n 个根级任务 */
export async function addRootTasks(page: Page, count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    await page.getByTestId('toolbar-add-task').click();
  }
}

/** 导出 Excel（标准模式）并返回下载的临时文件路径与文件名 */
export async function exportStandardExcel(page: Page): Promise<{ fileName: string; path: string }> {
  await page.getByTestId('topbar-export-excel').click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('export-excel-standard').click();
  const download = await downloadPromise;
  return { fileName: download.suggestedFilename(), path: await download.path() };
}

/** 甘特条定位器（普通任务与摘要共用 gantt-bar- 前缀） */
export function ganttBar(page: Page, taskId: string): Locator {
  return page.getByTestId(`gantt-bar-${taskId}`);
}
