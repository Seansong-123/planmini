/**
 * M8-1 PWA 离线验证：vite preview + Chromium context.setOffline(true) 后刷新。
 *
 * 用法：pnpm check:offline。前置：pnpm build 已产出 apps/web/dist。
 * 步骤：
 * 1. 起 vite preview（生产构建 + SW 生效的口径，端口 5210）；
 * 2. 在线打开首页，等待 Service Worker 就绪（预缓存完成）；
 * 3. context.setOffline(true) → page.reload() → 断言项目列表壳页渲染；
 * 4. setOffline(false) 还原并退出。退出码 0 = 离线可用。
 * 证据输出（PASS/FAIL 行）供 docs/reports/M8-offline.txt 留档。
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const WEB_DIR = join(import.meta.dirname, '..', 'apps', 'web');
const DIST_INDEX = join(WEB_DIR, 'dist', 'index.html');
const PORT = 5210;
const BASE_URL = `http://localhost:${PORT}`;

function log(line: string): void {
  console.info(line);
}

async function startPreview(): Promise<ChildProcess> {
  const child = spawn('pnpm', ['exec', 'vite', 'preview', '--port', String(PORT), '--strictPort'], {
    cwd: WEB_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise<void>((resolve, reject) => {
    const onData = (chunk: Buffer): void => {
      if (chunk.toString().includes(String(PORT))) {
        cleanup();
        resolve();
      }
    };
    const onError = (error: Error): void => {
      cleanup();
      reject(error);
    };
    const cleanup = (): void => {
      child.stdout?.off('data', onData);
      child.stderr?.off('data', onData);
      child.off('error', onError);
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.on('error', onError);
    child.on('exit', (code) => {
      cleanup();
      reject(new Error(`vite preview 提前退出（code=${String(code)}）`));
    });
  });
  return child;
}

async function checkOffline(): Promise<void> {
  if (!existsSync(DIST_INDEX)) {
    throw new Error('缺少 apps/web/dist/index.html，请先执行 pnpm build');
  }
  const server = await startPreview();
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    // 1) 在线首访：渲染 + 等待 SW 控制页面（预缓存完成）
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.getByTestId('project-list').waitFor({ timeout: 15000 });
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await navigator.serviceWorker.getRegistration(registration.scope);
    });
    // ready 只代表注册完成，再等一拍确保 precache 全量写入
    await page.waitForTimeout(1000);
    log('PASS 在线首访：project-list 渲染，Service Worker 就绪');

    // 2) 断网刷新：壳页 + 应用脚本均来自预缓存
    await context.setOffline(true);
    await page.reload({ waitUntil: 'load' });
    await page.getByTestId('project-list').waitFor({ timeout: 15000 });
    log('PASS 离线刷新：断网后 reload 仍渲染项目列表（PWA 预缓存生效）');

    // 3) 深链离线回退：navigateFallback=index.html 兜住 BrowserRouter 路由
    await page.goto(`${BASE_URL}/project/not-exist-id`, { waitUntil: 'load' });
    await page.locator('main').waitFor({ timeout: 15000 });
    log('PASS 离线深链：/project/:id 离线直达由 navigateFallback 回退壳页');

    await context.setOffline(false);
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

checkOffline()
  .then(() => {
    log('RESULT: PASS（离线三项全部通过）');
    process.exitCode = 0;
  })
  .catch((error: unknown) => {
    log(`FAIL ${error instanceof Error ? error.message : String(error)}`);
    log('RESULT: FAIL');
    process.exitCode = 1;
  });
