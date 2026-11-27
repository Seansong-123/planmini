/**
 * M7-3 性能基准：1,000 任务（fixtures/large-project-1000.json）。
 *
 * 用法：pnpm perf（Node ≥23 原生运行 TS，需先安装 Playwright chromium）。
 * 指标与口径（主文档 15.4）：
 * - 首屏加载 < 2s：生产构建 + vite preview，全新 context（冷缓存 + 冷注入 IndexedDB
 *   种子）直接打开 /project/{id}，墙钟计时到 WBS 行与甘特任务条渲染完成，跑 3 次取中位；
 * - 排期计算 < 200ms：引用 packages/core schedule.perf.test.ts（1,000 任务 / 5,000 依赖，
 *   3 次取最优）的实测输出；
 * - 甘特滚动 ≥ 50fps：编辑页对 gantt-scroll 往返滚动 3 秒，rAF 采样计数。
 * 全程本地运行，不出网。结果打印为 JSON 行，供 docs/reports/PERF.md 汇总。
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import type { Browser, BrowserContext } from '@playwright/test';
import { preview } from 'vite';
import { REPO_ROOT } from './lib/localServer.ts';
import { seedProjectCold, type SeedProjectRecord } from './lib/idbSeed.ts';

const FIXTURE_PATH = join(REPO_ROOT, 'fixtures', 'large-project-1000.json');
const PREVIEW_PORT = 5210;
const BASE_URL = `http://localhost:${PREVIEW_PORT}`;
const LARGE_PROJECT_URL = `${BASE_URL}/project/p_large_1000`;
const LOAD_RUNS = 3;
const SCROLL_DURATION_MS = 3000;

interface LoadResult {
  loadMs: number;
  domContentLoadedMs: number;
}

function buildWebApp(): void {
  console.info('[perf] 构建生产包（pnpm build）…');
  const result = spawnSync('pnpm', ['build'], { cwd: REPO_ROOT, stdio: 'inherit', shell: true });
  if (result.status !== 0) throw new Error('pnpm build 失败，无法进行性能测量');
}

async function waitForRendered(page: import('@playwright/test').Page): Promise<void> {
  await page.getByTestId('wbs-row-1').waitFor({ timeout: 30000 });
  await page.locator('[data-testid^=gantt-bar-]').first().waitFor({ timeout: 30000 });
  await page.getByTestId('statusbar').waitFor({ timeout: 30000 });
}

/** 冷加载一次：全新 context → 冷注入种子 → 直接打开项目页计时 */
async function measureColdLoad(browser: Browser, project: SeedProjectRecord): Promise<LoadResult> {
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 1600, height: 900 },
  });
  try {
    const page = await context.newPage();
    await page.goto(BASE_URL); // 空列表页（不加载项目），仅用于建立 origin
    await seedProjectCold(page, project);
    const navigationStart = Date.now();
    await page.goto(LARGE_PROJECT_URL, { waitUntil: 'domcontentloaded' });
    const domContentLoadedMs = Date.now() - navigationStart;
    await waitForRendered(page);
    return { loadMs: Date.now() - navigationStart, domContentLoadedMs };
  } finally {
    await context.close();
  }
}

/** rAF 采样滚动帧率：3 秒往返滚动 gantt-scroll */
async function measureScrollFps(page: import('@playwright/test').Page): Promise<number> {
  return page.evaluate(
    (durationMs) =>
      new Promise<number>((resolve) => {
        const element = document.querySelector('[data-testid=gantt-scroll]');
        if (!element) {
          resolve(0);
          return;
        }
        const total = element.scrollHeight - element.clientHeight;
        if (total <= 0) {
          resolve(0);
          return;
        }
        const startedAt = performance.now();
        let frames = 0;
        const step = (now: number): void => {
          frames += 1;
          const elapsed = now - startedAt;
          if (elapsed >= durationMs) {
            resolve((frames / elapsed) * 1000);
            return;
          }
          const progress = elapsed / durationMs;
          const triangle = progress < 0.5 ? progress * 2 : 2 - progress * 2; // 下→上往返
          element.scrollTop = Math.max(0, Math.min(1, triangle)) * total;
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    SCROLL_DURATION_MS,
  );
}

/** core 排期基准：跑 schedule.perf.test.ts 并解析 best=…ms */
function measureCoreSchedule(): number {
  console.info('[perf] 运行 core 排期基准（vitest schedule.perf）…');
  const result = spawnSync(
    'pnpm',
    ['--filter', '@planmini/core', 'exec', 'vitest', 'run', 'src/schedule.perf.test.ts'],
    { cwd: REPO_ROOT, encoding: 'utf8', shell: true },
  );
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const match = /best=(\d+(?:\.\d+)?)ms/.exec(output);
  if (!match) {
    console.error(output.slice(-2000));
    throw new Error('未解析到 core 排期基准输出（best=…ms）');
  }
  return Number(match[1]);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

async function main(): Promise<void> {
  const project = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as SeedProjectRecord;
  console.info(
    `[perf] fixture：${project.name}，任务 ${project.tasks.length}，依赖 ${project.dependencies.length}`,
  );
  buildWebApp();

  process.chdir(join(REPO_ROOT, 'apps', 'web')); // 与 vite 配置解析一致
  const server = await preview({ preview: { port: PREVIEW_PORT, strictPort: true } });
  const browser = await chromium.launch();
  try {
    const loads: LoadResult[] = [];
    for (let index = 0; index < LOAD_RUNS; index += 1) {
      const result = await measureColdLoad(browser, project);
      loads.push(result);
      console.info(
        `[perf] 冷加载 #${index + 1}: ${result.loadMs}ms（domContentLoaded ${result.domContentLoadedMs}ms）`,
      );
    }
    const medianLoad = median(loads.map((item) => item.loadMs));

    // 滚动帧率：复用最后一次加载后的 context（已关），重开一个热 context
    const scrollContext = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const scrollPage = await scrollContext.newPage();
    await scrollPage.goto(BASE_URL);
    await seedProjectCold(scrollPage, project);
    await scrollPage.goto(LARGE_PROJECT_URL);
    await waitForRendered(scrollPage);
    // 预热一次滚动（排除首次布局/JIT 干扰），随后正式采样
    await scrollPage.evaluate(() => {
      const element = document.querySelector('[data-testid=gantt-scroll]');
      if (element) element.scrollTop = element.scrollHeight / 4;
    });
    const fps = await measureScrollFps(scrollPage);
    await scrollContext.close();

    const scheduleMs = measureCoreSchedule();
    console.info(
      JSON.stringify(
        {
          loadRunsMs: loads.map((item) => item.loadMs),
          loadMedianMs: medianLoad,
          scheduleBestMs: scheduleMs,
          scrollFps: Number(fps.toFixed(1)),
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
    await new Promise<void>((resolve) => server.httpServer.close(() => resolve()));
  }
}

main().catch((error: unknown) => {
  console.error('[perf] 失败：', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
