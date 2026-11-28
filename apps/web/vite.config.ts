import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { parseLatestVersion } from '../../scripts/lib/changelog';

/**
 * D-82 应用版本显示：主构建与扩展构建（vite.extension.config.ts 继承本 define）的
 * 版本号统一取自仓库根 CHANGELOG.md 顶部版本段（版本规则 minor=功能、patch=修复），
 * 经 define 注入 import.meta.env.VITE_PLANMINI_APP_VERSION，设置抽屉底部
 * 「PlanMini v{版本}」展示；CHANGELOG 无版本段 / 格式非法时构建直接失败（防呆），
 * 保证扩展与网页版版本永远同步。
 */
const APP_VERSION = parseLatestVersion(
  readFileSync(fileURLToPath(new URL('../../CHANGELOG.md', import.meta.url)), 'utf8'),
);

/**
 * M8-1 PWA：vite-plugin-pwa（主文档 8.1）。
 * - 生产构建生成 manifest.webmanifest + Service Worker（generateSW，workbox），
 *   预缓存全部静态资源，断网刷新可用；autoUpdate：新版本下载后下次刷新生效；
 * - dev 模式默认不启用 SW（devOptions 未开），本地开发与 e2e（vite dev）不受影响；
 * - navigateFallback=index.html：BrowserRouter 深链（/project/:id）离线刷新回退壳页；
 * - 图标由 scripts/generate-pwa-icons.ts 确定性生成（pnpm gen:icons）。
 */
export default defineConfig({
  define: {
    'import.meta.env.VITE_PLANMINI_APP_VERSION': JSON.stringify(APP_VERSION),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/pwa-192.png', 'icons/pwa-512.png', 'icons/pwa-maskable-512.png'],
      manifest: {
        name: 'PlanMini 项目管理',
        short_name: 'PlanMini',
        description: 'WBS 计划、甘特图、关键路径与 Excel 导出（本地离线优先）',
        lang: 'zh-CN',
        display: 'standalone',
        start_url: '/',
        background_color: '#f8fafc',
        theme_color: '#4f46e5',
        icons: [
          { src: 'icons/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/pwa-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/pwa-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        navigateFallback: 'index.html',
      },
    }),
  ],
});
