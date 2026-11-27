/**
 * 本地演示服务与种子 Profile 常量（M7-1 / M7-3 脚本共用）。
 * IndexedDB 按 origin（协议+域名+端口）隔离，种子与演示必须使用同一端口。
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type ViteDevServer } from 'vite';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = join(SCRIPT_DIR, '..', '..');

/** 种子/演示共用端口：换端口等于换 origin，IndexedDB 数据不可见 */
export const DEMO_PORT = 5199;
export const DEMO_BASE_URL = `http://localhost:${DEMO_PORT}`;

/** 种子写入的持久 Chromium Profile（相对仓库根，gitignored） */
export const SEED_PROFILE_DIR = join(REPO_ROOT, '.local', 'planmini-seed-profile');

/** 起 vite dev 服务（供种子脚本与演示脚本使用）。调用后进程 cwd 停留在 apps/web */
export async function startAppServer(): Promise<ViteDevServer> {
  const webRoot = join(REPO_ROOT, 'apps', 'web');
  // Tailwind 的 postcss 插件在请求期（transform styles.css 时）按 process.cwd()
  // 解析 tailwind.config.ts；与 pnpm dev（cwd=apps/web）保持一致，否则工具类 CSS
  // 不生成。脚本内路径全部用绝对路径，cwd 停留不会影响其余逻辑。
  process.chdir(webRoot);
  const server = await createServer({
    root: webRoot,
    server: { port: DEMO_PORT, strictPort: true },
    logLevel: 'error',
  });
  await server.listen();
  return server;
}
