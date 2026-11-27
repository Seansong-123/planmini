/**
 * M7-1 种子脚本：把 fixtures/sample-project.json（官网改版项目，20 行）灌进应用。
 *
 * 用法：pnpm seed:sample（Node ≥23 原生运行 TS）。完成两件事：
 * 1. 生成 fixtures/sample-project.planmini.json（应用「导入 JSON」入口可直接导入）；
 * 2. 把样例写入仓库内持久 Chromium Profile（.local/planmini-seed-profile）的
 *    IndexedDB，并校验列表与编辑页可渲染。
 * 打开演示：pnpm demo:sample（同一 Profile + 同一端口，样例已在列表）。
 * 全程仅访问本机 vite 服务，不出网。
 *
 * 输出确定性（M7 遗留修复，见 DECISIONS D-62）：exportedAt 固定为样例首次导出
 * 时间戳、JSON 经 prettier 格式化后落盘——重复运行产出字节级一致，不再出现
 * 「跑一次种子 git diff 一片 / prettier --check 挂 / verify 退出码 1」。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEMO_BASE_URL, SEED_PROFILE_DIR, startAppServer } from './lib/localServer.ts';
import { seedProjectViaIdb, type SeedProjectRecord } from './lib/idbSeed.ts';

const FIXTURE_PATH = join(import.meta.dirname, '..', 'fixtures', 'sample-project.json');
const IMPORT_FILE_PATH = join(
  import.meta.dirname,
  '..',
  'fixtures',
  'sample-project.planmini.json',
);

/** 样例导入文件的固定 exportedAt：样例首次导出时间（D-62，保证输出确定性） */
const FIXED_EXPORTED_AT = '2026-11-27T21:06:12.025Z';

/** fixtures/sample-project.json → PlanMini 导入文件（应用 parseProjectFile 认 {format:'planmini'} 包裹） */
async function buildImportFile(sample: SeedProjectRecord): Promise<string> {
  const raw = JSON.stringify(
    {
      format: 'planmini',
      formatVersion: 1,
      exportedAt: FIXED_EXPORTED_AT,
      project: sample,
    },
    null,
    2,
  );
  // 按 .prettierrc.json 实际配置格式化（objectWrap=preserve 下以展开形式喂入，输出与仓库 lint 口径一致）；
  // JSON.stringify 单行输入会被保留成行内对象，与已提交文件不一致
  const config = await resolveConfig(join(import.meta.dirname, '..', '.prettierrc.json'));
  return format(raw, { parser: 'json', ...config });
}

function loadSample(): SeedProjectRecord {
  const raw = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as SeedProjectRecord;
  if (raw.schemaVersion !== 1 || !Array.isArray(raw.tasks)) {
    throw new Error('sample-project.json 结构不是 schemaVersion 1 的项目文件');
  }
  return raw;
}

/** 打开编辑页并确认 WBS 首行与甘特图例渲染完成（演示就绪的最低标准） */
async function verifyEditorReady(page: Page, projectName: string): Promise<void> {
  await page.getByTestId('open-project').first().click();
  await page.getByTestId('wbs-row-1').waitFor({ timeout: 15000 });
  const shownName = (await page.getByTestId('topbar-project-name').textContent()) ?? '';
  if (shownName !== projectName) {
    throw new Error(`编辑页项目名不符：期望「${projectName}」，实际「${shownName}」`);
  }
  await page.getByTestId('gantt-legend').waitFor({ timeout: 15000 });
}

async function seedPersistentProfile(sample: SeedProjectRecord): Promise<void> {
  const server = await startAppServer();
  const context = await chromium.launchPersistentContext(SEED_PROFILE_DIR, {
    headless: true,
    viewport: { width: 1440, height: 900 },
  });
  try {
    const page = await context.newPage();
    await page.goto(DEMO_BASE_URL);
    await page.getByTestId('project-list').waitFor();
    await seedProjectViaIdb(page, sample);

    await page.reload();
    const card = page.locator('[data-testid=project-card]', { hasText: sample.name });
    await card.waitFor({ timeout: 15000 });
    const cardText = (await card.textContent()) ?? '';
    if (!cardText.includes(`${sample.tasks.length} 个任务`)) {
      throw new Error(`项目卡片任务数不符：卡片文本「${cardText.trim()}」`);
    }
    console.info(
      `列表校验通过：「${sample.name}」已入库（${cardText.replace(sample.name, '').trim()}）`,
    );
    await verifyEditorReady(page, sample.name);
    console.info('编辑页校验通过：WBS 首行与甘特图例渲染完成。');
  } finally {
    await context.close();
    await server.close();
  }
}

async function verifyImportFileExists(): Promise<void> {
  writeFileSync(IMPORT_FILE_PATH, await buildImportFile(loadSample()), 'utf8');
  console.info(`已生成导入文件：fixtures/sample-project.planmini.json（内容确定性，D-62）`);
}

async function main(): Promise<void> {
  const sample = loadSample();
  console.info(
    `读取样例：${sample.name}，任务 ${sample.tasks.length} 行，依赖 ${sample.dependencies.length} 条`,
  );
  await verifyImportFileExists();
  await seedPersistentProfile(sample);
  console.info('完成。打开演示：pnpm demo:sample（样例已在项目列表）。');
  console.info(
    '或在自己常用的浏览器里：启动应用 → 导入 JSON → 选 fixtures/sample-project.planmini.json。',
  );
}

main().catch((error: unknown) => {
  console.error('[seed:sample] 失败：', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
