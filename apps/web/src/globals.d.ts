/**
 * 扩展构建（D-77）注入的环境变量类型（vite.client 风格 augmentation）。
 * vite.extension.config.ts define 注入 VITE_PLANMINI_ROUTER='hash' 时切 HashRouter；
 * 主构建 / dev / e2e 未定义该变量，恒走 BrowserRouter。
 */
interface ImportMetaEnv {
  readonly VITE_PLANMINI_ROUTER?: 'hash';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
