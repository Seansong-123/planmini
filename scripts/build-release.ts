/**
 * M8-3 交付包打包：release/planmini-v1.0.zip（zip 不入 git，release/ 在 .gitignore）。
 *
 * 用法：pnpm build && pnpm gen:sample（首次生成样例导出）&& node scripts/build-release.ts。
 * 内容（主文档 17 交付物清单）：
 * 1. 源码仓库（rsync 排除 node_modules/.git/dist/.local/coverage/release/日志/
 *    test-results/playwright-report）；
 * 2. apps/web/dist 静态产物（含 PWA：manifest/sw.js/图标）；
 * 3. fixtures 全部（含 20 任务样例与导入样例）；
 * 4. docs 全部文档、测试报告与 docs/samples 样例导出 xlsx。
 *
 * 注意：本脚本不 import @planmini/core——core 包内无扩展名导入 Node 原生 TS 无法
 * 加载（D-53 同因）；样例导出生成走 `pnpm gen:sample`（vitest 运行器，D-65）。
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const RELEASE_DIR = join(ROOT, 'release');
const ZIP_PATH = join(RELEASE_DIR, 'planmini-v1.0.zip');
const WEB_DIST = join(ROOT, 'apps', 'web', 'dist');
const SAMPLES_DIR = join(ROOT, 'docs', 'samples');

const STAGE_EXCLUDES = [
  'node_modules',
  '.git',
  'dist',
  '.local',
  'coverage',
  'release',
  'test-results',
  'playwright-report',
  '.DS_Store',
  '*.log',
];

/** docs/samples 下至少要有一份样例导出 xlsx（打包即交付物）；返回文件名 */
function requireSampleExport(): string {
  if (!existsSync(SAMPLES_DIR)) {
    throw new Error('缺少 docs/samples/，请先执行 pnpm gen:sample 生成样例导出');
  }
  const xlsx = readdirSync(SAMPLES_DIR).filter((f) => f.endsWith('.xlsx'));
  if (xlsx.length === 0) {
    throw new Error('docs/samples/ 下没有样例导出 xlsx，请先执行 pnpm gen:sample');
  }
  return xlsx[0] ?? '';
}

function main(): void {
  if (!existsSync(join(WEB_DIST, 'index.html'))) {
    throw new Error('缺少 apps/web/dist/index.html，请先执行 pnpm build');
  }
  const sampleName = requireSampleExport();

  const stage = mkdtempSync(join(tmpdir(), 'planmini-release-'));
  try {
    execFileSync(
      'rsync',
      ['-a', ...STAGE_EXCLUDES.map((e) => `--exclude=${e}`), `${ROOT}/`, `${stage}/`],
      { stdio: 'inherit' },
    );
    cpSync(WEB_DIST, join(stage, 'apps', 'web', 'dist'), { recursive: true });

    mkdirSync(RELEASE_DIR, { recursive: true });
    rmSync(ZIP_PATH, { force: true });
    execFileSync('zip', ['-rq', ZIP_PATH, '.'], { cwd: stage, stdio: 'inherit' });

    const topEntries = readdirSync(stage).sort();
    const sizeMb = statSync(ZIP_PATH).size / 1024 / 1024;
    console.info(`交付包完成：release/planmini-v1.0.zip（${sizeMb.toFixed(1)} MB）`);
    console.info(`样例导出：docs/samples/${sampleName}`);
    console.info(`顶层目录：\n${topEntries.map((e) => `  ${e}`).join('\n')}`);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

main();
