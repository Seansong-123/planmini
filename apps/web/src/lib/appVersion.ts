/**
 * 应用版本显示（D-82）：扩展与网页版共用同一真值源——仓库根 CHANGELOG.md 顶部版本段。
 * 主构建与扩展构建由 vite define 注入 `import.meta.env.VITE_PLANMINI_APP_VERSION`
 * （apps/web/vite.config.ts / vite.extension.config.ts，CHANGELOG 缺版本或格式非法时
 * 构建失败防呆）；单测环境不注入，回退占位版本（可用 vi.stubEnv 钉住显示逻辑）。
 */
export function getAppVersion(): string {
  return import.meta.env.VITE_PLANMINI_APP_VERSION ?? '0.0.0-dev';
}
