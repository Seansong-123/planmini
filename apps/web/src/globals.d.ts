/**
 * 构建注入的环境变量类型（vite.client 风格 augmentation）。
 * - VITE_PLANMINI_ROUTER（D-77）：vite.extension.config.ts define 注入 'hash' 时切
 *   HashRouter；主构建 / dev / e2e 未定义该变量，恒走 BrowserRouter。
 * - VITE_PLANMINI_APP_VERSION（D-82）：主构建与扩展构建均由 vite.config define 注入
 *   CHANGELOG.md 顶部版本（版本真值源），设置抽屉底部「PlanMini v{版本}」展示；
 *   单测环境（vitest.config.ts 不注入）为 undefined，appVersion 回退占位。
 */
interface ImportMetaEnv {
  readonly VITE_PLANMINI_ROUTER?: 'hash';
  readonly VITE_PLANMINI_APP_VERSION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
