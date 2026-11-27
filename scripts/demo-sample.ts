/**
 * M7-1 演示脚本：用种子 Profile 打开应用，样例项目直接呈现。
 *
 * 用法：pnpm demo:sample（会弹出浏览器窗口，属用户主动运行的演示入口）。
 * 前置：先跑过一次 pnpm seed:sample（同一 Profile + 同一端口 5199，IndexedDB 才可见）。
 */
import { chromium } from '@playwright/test';
import { DEMO_BASE_URL, SEED_PROFILE_DIR, startAppServer } from './lib/localServer.ts';

const SAMPLE_PROJECT_URL = `${DEMO_BASE_URL}/project/p_sample_official`;

async function main(): Promise<void> {
  const server = await startAppServer();
  const context = await chromium.launchPersistentContext(SEED_PROFILE_DIR, {
    headless: false,
    viewport: { width: 1440, height: 900 },
  });
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(SAMPLE_PROJECT_URL);
  console.info(`演示已打开：${SAMPLE_PROJECT_URL}（关闭浏览器窗口即可退出演示）。`);
  // 保持进程随浏览器窗口存活；用户关窗后 context/page 发出 close
  await new Promise<void>((resolve) => {
    context.on('close', () => resolve());
    for (const openPage of context.pages()) openPage.on('close', () => resolve());
  });
  await context.close();
  await server.close();
}

main().catch((error: unknown) => {
  console.error('[demo:sample] 失败：', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
