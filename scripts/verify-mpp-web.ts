/**
 * .mpp 导入前端真机 E2E（D-80 验收 3）：pnpm verify:mpp-web
 *
 * 前置：转换器包已产出（pnpm fetch:mpp）且 sidecar 已在运行（verify 脚本会自启）。
 * 流程：
 * 1) vite preview（apps/web/dist，端口 5202）；
 * 2) 便携 JDK 启动 sidecar（127.0.0.1:8377）；
 * 3) Playwright（独立临时 profile 的 headless chromium）：
 *    首页新建项目 → 编辑页「导入项目」→ 选择 .mpp fixture →
 *    断言 mpp-ready 面板（任务/里程碑/依赖计数）→ 创建新项目 →
 *    断言新项目 WBS 行数与 fixture 任务树一致、URL 进入编辑页。
 * 4) 清理：停 sidecar 与 preview，删临时 profile。
 */
import { chromium, type BrowserContext } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const PKG_DIR = join(ROOT, '.local', 'mpp-converter');
const FIXTURE = join(PKG_DIR, 'verify', 'fixture.mpp');
const PORT = 5202;
const URL = `http://localhost:${PORT}`;

function fail(message: string): never {
  throw new Error(message);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitHttp(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // not ready
    }
    await wait(500);
  }
  fail(`等待超时：${url}`);
}

interface Child {
  proc: ReturnType<typeof spawn>;
  stop(): void;
}

function startSidecar(): Child {
  const proc = spawn(join(PKG_DIR, 'jre', 'bin', 'java'), ['-jar', 'mpp-sidecar.jar'], {
    cwd: PKG_DIR,
    stdio: 'ignore',
    detached: true,
  });
  return {
    proc,
    stop: () => {
      try {
        process.kill(-proc.pid!);
      } catch {
        /* already dead */
      }
    },
  };
}

function startPreview(): Child {
  const proc = spawn('pnpm', ['exec', 'vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: join(ROOT, 'apps', 'web'),
    stdio: 'ignore',
    detached: true,
  });
  return {
    proc,
    stop: () => {
      try {
        process.kill(-proc.pid!);
      } catch {
        /* already dead */
      }
    },
  };
}

async function runFlow(context: BrowserContext): Promise<void> {
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));

  await page.goto(URL);
  await page.getByTestId('create-project').waitFor({ state: 'visible', timeout: 15000 });
  await page.getByTestId('create-project').click();
  await page.getByTestId('create-name').fill('.mpp 导入验证项目');
  await page.getByTestId('create-start-date').fill('2026-01-05');
  await page.getByTestId('create-submit').click();
  await page.getByTestId('wbs-toolbar').waitFor({ state: 'visible', timeout: 15000 });
  console.info('[verify-mpp-web] PASS 首页新建空项目并进入编辑页');

  await page.getByTestId('topbar-import-project').click();
  await page.getByTestId('import-file-input').waitFor({ state: 'visible', timeout: 10000 });
  await page.getByTestId('import-file-input').setInputFiles(FIXTURE);
  console.info('[verify-mpp-web] PASS 选择 .mpp 文件（转换器运行中 → 自动转换）');

  await page.getByTestId('mpp-ready').waitFor({ state: 'visible', timeout: 30000 });
  const counts = (await page.getByTestId('mpp-counts').textContent()) ?? '';
  if (!counts.includes('任务 8')) fail(`导入报告任务数不符：${counts}`);
  if (!counts.includes('里程碑 1')) fail(`导入报告里程碑数不符：${counts}`);
  if (!counts.includes('依赖 4')) fail(`导入报告依赖数不符：${counts}`);
  console.info(
    `[verify-mpp-web] PASS importReport 计数正确：${counts.trim().replace(/\s+/g, ' ')}`,
  );

  await page.getByTestId('mpp-create').click();
  await page.getByTestId('wbs-toolbar').waitFor({ state: 'visible', timeout: 15000 });
  const rowCount = await page.locator('[data-testid^="wbs-row-"]').count();
  if (rowCount !== 8) fail(`导入后 WBS 行数应为 8（含 2 摘要），实际：${rowCount}`);
  const milestoneText = await page
    .locator('[data-testid^="wbs-row-"]', {
      hasText: '方案确认',
    })
    .first()
    .textContent();
  if (!milestoneText?.includes('方案确认')) fail('导入后 WBS 未找到里程碑「方案确认」');
  console.info('[verify-mpp-web] PASS 新项目创建成功：WBS 8 行（3 级树 + 里程碑）');

  if (pageErrors.length > 0) {
    fail(`页面出现未捕获异常：${pageErrors.join(' | ')}`);
  }
  await page.close();
}

async function main(): Promise<void> {
  // 确保产物存在（verify:excel/e2e 之外独立跑时可能没有 dist）
  try {
    execFileSync('pnpm', ['exec', 'vite', 'build'], {
      cwd: join(ROOT, 'apps', 'web'),
      stdio: 'pipe',
    });
    console.info('[verify-mpp-web] apps/web 生产构建完成');
  } catch (error) {
    fail(`vite build 失败：${error instanceof Error ? error.message : String(error)}`);
  }

  const sidecar = startSidecar();
  const preview = startPreview();
  const profileDir = mkdtempSync(join(tmpdir(), 'planmini-mpp-web-'));
  let context: BrowserContext | null = null;
  try {
    await waitHttp(`http://127.0.0.1:8377/health`, 20000);
    await waitHttp(`${URL}`, 30000);
    context = await chromium.launchPersistentContext(profileDir, {
      channel: 'chromium',
      headless: true,
      viewport: { width: 1440, height: 900 },
    });
    await runFlow(context);
    console.info('[verify-mpp-web] 全部通过');
  } finally {
    await context?.close();
    rmSync(profileDir, { recursive: true, force: true });
    preview.stop();
    sidecar.stop();
  }
}

main().catch((error: unknown) => {
  console.error('[verify-mpp-web] 失败：', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
