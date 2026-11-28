import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import baseConfig from './vite.config';

/**
 * MV3 扩展构建配置（D-77，pnpm build:extension）。
 *
 * 引用基础配置并覆盖（基础 vite.config.ts 不动，主构建 / dev / e2e 零改动）：
 * - base './'：产物内资源引用全部改写为相对路径（chrome-extension:// origin 无服务器根）；
 * - 禁用 vite-plugin-pwa：扩展页面不注册 Service Worker（MV3 禁止页面级 SW，注入会报错），
 *   仅保留 react 插件（baseConfig 里的插件实例被丢弃、不复用）；
 * - define 注入路由开关（main.tsx 读取）：chrome-extension://<id>/index.html 下
 *   pathname=/index.html，BrowserRouter 的 / 路由不匹配会白屏，须切 HashRouter。
 *   键用 import.meta.env.VITE_PLANMINI_ROUTER 成员表达式——esbuild 0.21.5 不接受
 *   「typeof X」式 define 键（实测报 must be a valid identifier）；主构建未定义该
 *   环境变量（undefined ≠ 'hash'），运行时仍走 BrowserRouter；
 * - 版本显示（D-82）：VITE_PLANMINI_APP_VERSION 经 ...baseConfig.define 继承
 *   （基础配置从 CHANGELOG.md 顶部读取注入），与网页版同一真值源；
 * - 产物输出 dist-extension/（gitignored），由 scripts/build-extension.ts 注入
 *   CHANGELOG 版本写盘 manifest / 生成图标并断言。
 */
export default defineConfig({
  ...baseConfig,
  plugins: [react()],
  base: './',
  define: {
    ...baseConfig.define,
    'import.meta.env.VITE_PLANMINI_ROUTER': JSON.stringify('hash'),
  },
  build: {
    ...baseConfig.build,
    outDir: 'dist-extension',
    emptyOutDir: true,
  },
});
