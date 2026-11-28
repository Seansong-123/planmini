import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import App from './App';
import './styles.css';

/**
 * 路由器开关（D-77 扩展打包，类型见 globals.d.ts）：由 vite.extension.config.ts define 注入。
 * - 扩展构建：VITE_PLANMINI_ROUTER='hash'——chrome-extension://<id>/index.html 下
 *   pathname=/index.html，BrowserRouter 的 / 路由不匹配会白屏，须走 HashRouter；
 * - 主构建 / dev / e2e：该环境变量未定义（undefined ≠ 'hash'），恒走 BrowserRouter，零改动。
 */
const useHashRouter = import.meta.env.VITE_PLANMINI_ROUTER === 'hash';

const container = document.getElementById('root');
if (!container) {
  throw new Error('未找到 #root 挂载点');
}

const app = useHashRouter ? (
  <HashRouter>
    <App />
  </HashRouter>
) : (
  <BrowserRouter>
    <App />
  </BrowserRouter>
);

createRoot(container).render(<StrictMode>{app}</StrictMode>);
