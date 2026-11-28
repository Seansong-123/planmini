/**
 * MV3 扩展真机验证（D-77）：pnpm verify:extension（先跑 pnpm build:extension）。
 *
 * Playwright 持久上下文 + --disable-extensions-except/--load-extension 真实加载
 * apps/web/dist-extension，断言：
 * 0) D-82：产物 manifest.version 与 CHANGELOG.md 顶部版本一致（静态读盘），
 *    真机 chrome.runtime.getManifest().version 再次核对；
 * 1) chrome://extensions 里扩展为 UNPACKED + ENABLED（走 chrome.developerPrivate）；
 * 2) 扩展页面 evaluate chrome.runtime.getManifest()（CDP 注入不受页面 CSP 限制）：
 *    background.service_worker === 'background.js' 且 action.default_popup 为 undefined
 *    （D-78：点工具栏图标由 action.onClicked 开新标签页，不再走 popup）；
 * 3) chrome-extension://<id>/index.html 渲染出「PlanMini 项目管理」与项目列表 UI；
 * 4) 新建项目 → 加任务 → URL 出现 #/ 路由（HashRouter 生效）；
 * 5) 刷新后任务仍在 + 回项目列表能看到项目卡片（IndexedDB 在扩展 origin 持久）。
 *
 * 无头模式依赖 Playwright 1.46+ 的 chromium channel（--headless=new 支持扩展）；
 * 环境不支持时以非零退出码结束，降级方案见 docs/EXTENSION.md（产物断言 + 人工加载）。
 */
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseLatestVersion } from './lib/changelog.ts';
import { parseManifest } from './lib/extension-artifact.ts';

const ROOT = join(import.meta.dirname, '..');
const DIST_DIR = join(ROOT, 'apps', 'web', 'dist-extension');
const CHANGELOG_PATH = join(ROOT, 'CHANGELOG.md');

/** D-82：CHANGELOG 顶部版本（版本真值源）与产物 manifest.json 读盘版本必须一致 */
function assertArtifactVersionMatchesChangelog(): string {
  const expected = parseLatestVersion(readFileSync(CHANGELOG_PATH, 'utf8'));
  const manifest = parseManifest(readFileSync(join(DIST_DIR, 'manifest.json'), 'utf8'));
  if (manifest.version !== expected) {
    fail(
      `产物 manifest.version=${manifest.version} 与 CHANGELOG 顶部版本 ${expected} 不一致` +
        '（版本真值源是 CHANGELOG 顶部版本段；先跑 pnpm build:extension 再验证）',
    );
  }
  console.info(
    `[verify-extension] PASS 产物 manifest.version=${manifest.version} 与 CHANGELOG 顶部版本一致`,
  );
  return expected;
}

interface DeveloperPrivateExtension {
  id: string;
  name: string;
  state: string;
  location: string;
}

interface ChromeDeveloperPrivateWindow {
  chrome?: {
    developerPrivate?: {
      getExtensionsInfo: (callback: (infos: DeveloperPrivateExtension[]) => void) => void;
    };
  };
}

async function launchContext(profileDir: string): Promise<BrowserContext> {
  return chromium.launchPersistentContext(profileDir, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${DIST_DIR}`, `--load-extension=${DIST_DIR}`],
  });
}

/** 打开 chrome://extensions，经 developerPrivate 读取扩展信息（不依赖 SW target 注册时序） */
async function resolveExtensionId(context: BrowserContext): Promise<string> {
  const page = await context.newPage();
  await page.goto('chrome://extensions/');
  const infos = await page.evaluate(async () => {
    const win = window as unknown as ChromeDeveloperPrivateWindow;
    const priv = win.chrome?.developerPrivate;
    if (!priv) throw new Error('chrome.developerPrivate 不可用');
    return await new Promise<DeveloperPrivateExtension[]>((resolve) => {
      priv.getExtensionsInfo((list) => resolve(list));
    });
  });
  const target = infos.find(
    (info) => info.name === 'PlanMini 项目管理' && info.location === 'UNPACKED',
  );
  if (!target) {
    throw new Error(
      `扩展未加载成功，当前列表：${JSON.stringify(infos.map((i) => ({ id: i.id, name: i.name, state: i.state })))}`,
    );
  }
  if (target.state !== 'ENABLED') {
    throw new Error(`扩展未启用：${target.state}`);
  }
  return target.id;
}

function fail(message: string): never {
  throw new Error(message);
}

/** getManifest 里只取本验证关心的字段（evaluate 传函数，不传字符串——CSP 无 eval） */
interface ManifestProbe {
  version: string | undefined;
  serviceWorker: string | undefined;
  defaultPopup: string | undefined;
}

/** 扩展页面上下文的 chrome.runtime.getManifest（Node 侧无 chrome 全局，走 window 收窄） */
interface ChromeRuntimeManifestWindow {
  chrome: {
    runtime: {
      getManifest: () => {
        version?: string;
        background?: { service_worker?: string };
        action: { default_popup?: string };
      };
    };
  };
}

/** D-78 真机 manifest 断言：SW 指向 background.js 且 popup 已移除（点图标开新标签页的前提）；D-82 增版本一致 */
async function assertExtensionManifest(
  page: Page,
  origin: string,
  expectedVersion: string,
): Promise<void> {
  await page.goto(`${origin}/index.html`);
  const probe = await page.evaluate((): ManifestProbe => {
    const win = window as unknown as ChromeRuntimeManifestWindow;
    const manifest = win.chrome.runtime.getManifest();
    return {
      version: manifest.version,
      serviceWorker: manifest.background?.service_worker,
      defaultPopup: manifest.action.default_popup,
    };
  });
  if (probe.version !== expectedVersion) {
    fail(
      `真机 getManifest().version=${String(probe.version)} 与 CHANGELOG 顶部版本 ${expectedVersion} 不一致` +
        '（扩展与 CHANGELOG 版本必须同步）',
    );
  }
  console.info(
    `[verify-extension] PASS getManifest().version=${probe.version}（= CHANGELOG 顶部版本）`,
  );
  if (probe.serviceWorker !== 'background.js') {
    fail(
      `getManifest().background.service_worker 应为 'background.js'，实际：${String(probe.serviceWorker)}` +
        '（点工具栏图标不会打开新标签页）',
    );
  }
  if (probe.defaultPopup !== undefined) {
    fail(
      `getManifest().action.default_popup 应为 undefined，实际：${probe.defaultPopup}` +
        '（应用要求 >=1280px，popup 形态体验错误）',
    );
  }
  console.info(
    '[verify-extension] PASS getManifest：background.service_worker=background.js，action.default_popup=undefined',
  );
}

async function assertRendered(page: Page, origin: string): Promise<void> {
  await page.goto(`${origin}/index.html`);
  await page.getByTestId('create-project').waitFor({ state: 'visible', timeout: 15000 });
  const title = await page.title();
  if (title !== 'PlanMini 项目管理') fail(`页面标题不符：${title}`);
  console.info('[verify-extension] PASS 页面渲染：标题「PlanMini 项目管理」+ 项目列表 UI');
}

async function assertCreateAndPersist(page: Page, origin: string): Promise<void> {
  await page.getByTestId('create-project').click();
  await page.getByTestId('create-name').fill('扩展真机验证项目');
  await page.getByTestId('create-start-date').fill('2026-12-01');
  await page.getByTestId('create-submit').click();
  await page.getByTestId('wbs-toolbar').waitFor({ state: 'visible', timeout: 15000 });
  await page.getByTestId('toolbar-add-task').click();
  await page.getByTestId('wbs-row-1').waitFor({ state: 'visible', timeout: 15000 });
  if (!page.url().includes('#/')) {
    fail(`扩展构建未启用 HashRouter（URL 无 #/ 路由）：${page.url()}`);
  }
  console.info(`[verify-extension] PASS 新建项目 + 加任务，URL=${page.url()}`);

  // 自动保存是 500ms 防抖（projectStore），等落库再刷新，避免丢最后一次改动
  await page.waitForTimeout(1200);
  await page.reload();
  await page.getByTestId('wbs-toolbar').waitFor({ state: 'visible', timeout: 15000 });
  await page.getByTestId('wbs-row-1').waitFor({ state: 'visible', timeout: 15000 });
  console.info('[verify-extension] PASS 刷新后任务仍在（IndexedDB 在扩展 origin 持久）');

  await page.goto(`${origin}/index.html#/`);
  await page.getByTestId('project-card').waitFor({ state: 'visible', timeout: 15000 });
  console.info('[verify-extension] PASS 项目列表可见新建项目（跨页面持久）');
}

async function main(): Promise<void> {
  const expectedVersion = assertArtifactVersionMatchesChangelog();
  const profileDir = mkdtempSync(join(tmpdir(), 'planmini-ext-verify-'));
  const context = await launchContext(profileDir);
  const pageErrors: string[] = [];
  try {
    const page = await context.newPage();
    page.on('pageerror', (error) => pageErrors.push(String(error)));

    const id = await resolveExtensionId(context);
    const origin = `chrome-extension://${id}`;
    console.info(`[verify-extension] 扩展已加载：${origin}`);
    await page.close();

    const appPage = await context.newPage();
    appPage.on('pageerror', (error) => pageErrors.push(String(error)));
    await assertExtensionManifest(appPage, origin, expectedVersion);
    await assertRendered(appPage, origin);
    await assertCreateAndPersist(appPage, origin);

    if (pageErrors.length > 0) {
      fail(`扩展页面出现未捕获异常：${pageErrors.join(' | ')}`);
    }
    console.info('[verify-extension] 全部通过');
  } finally {
    await context.close();
    rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error('[verify-extension] 失败：', error instanceof Error ? error.message : error);
  console.error('（若为环境不支持扩展加载，见 docs/EXTENSION.md 降级方案）');
  process.exitCode = 1;
});
