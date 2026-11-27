/**
 * Playwright 配置（M7-2 / M7-4）。
 * webServer 起 vite dev（端口 5200，与 seed:sample 的 5199 分开，避免 IndexedDB 同源串数据）。
 * 项目：chromium（主流程 + 冒烟）、webkit/firefox（M7-4 冒烟）；仅本地运行，不出网。
 */
import { defineConfig, devices } from '@playwright/test';

const PORT = 5200;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: true,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1600, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `pnpm exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
});
