/**
 * 发布扩展（D-82）：pnpm release:ext --type=minor|patch --note="D-8x 摘要"
 *
 * 编排（版本真值源 = CHANGELOG.md 顶部版本段，版本规则 minor=功能 / patch=修复）：
 *   1) CHANGELOG 顶部版本按 --type 递增，在顶部插入新版本段
 *      （minor→### Added、patch→### Fixed，正文即 --note）；
 *   2) build:extension——产物 manifest.version 注入 CHANGELOG 顶部版本
 *      （CHANGELOG 无版本段 / 格式非法时构建失败防呆）；
 *   3) verify:extension——Playwright 真机加载扩展 + 产物 manifest.version 与
 *      CHANGELOG 一致断言；
 *   4) 重打包 zip（保证 dist-extension.zip 与通过验证的产物一致）；
 *   5) 输出版本与产物摘要。
 *
 * 不自动 commit：CHANGELOG 与代码变更由执行者随需求一起 commit。
 * 原子性：步骤 2/3 失败时还原 CHANGELOG.md 原文，不留半截发布状态；
 * 重复发布同一版本会被 insertVersionSection 拒绝（先 commit 上一次发布）。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { buildExtension, zipExtension } from './build-extension.ts';
import {
  bumpVersion,
  ChangelogError,
  insertVersionSection,
  parseLatestVersion,
  type ReleaseType,
} from './lib/changelog.ts';

const ROOT = join(import.meta.dirname, '..');
const CHANGELOG_PATH = join(ROOT, 'CHANGELOG.md');
const VERIFY_SCRIPT = join(import.meta.dirname, 'verify-extension.ts');

/** 发布段日期：本机时区 YYYY-MM-DD（动态取当天，不硬编码） */
function todayLocal(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function parseReleaseArgs(): { type: ReleaseType; note: string } {
  const { values } = parseArgs({
    options: {
      type: { type: 'string' },
      note: { type: 'string' },
    },
  });
  const type = values['type'];
  if (type !== 'minor' && type !== 'patch') {
    throw new ChangelogError(
      '--type 必须是 minor 或 patch（版本规则：minor=功能、patch=修复）。' +
        '用法：pnpm release:ext --type=minor --note="D-8x 摘要"',
    );
  }
  const note = (values['note'] ?? '').trim();
  if (note === '') {
    throw new ChangelogError('缺少 --note="D-8x 摘要"：发布段正文不能为空');
  }
  return { type, note };
}

function runVerifyExtension(): void {
  execFileSync(process.execPath, [VERIFY_SCRIPT], { stdio: 'inherit', cwd: ROOT });
}

function main(): void {
  const { type, note } = parseReleaseArgs();
  const original = readFileSync(CHANGELOG_PATH, 'utf8');
  const current = parseLatestVersion(original);
  const next = bumpVersion(current, type);
  const updated = insertVersionSection(original, next, todayLocal(), note, type);

  writeFileSync(CHANGELOG_PATH, updated);
  console.info(`[release:ext] 1/4 CHANGELOG 顶部版本 ${current} → ${next}（type=${type}）`);
  try {
    console.info('[release:ext] 2/4 build:extension（版本从 CHANGELOG 注入）…');
    const result = buildExtension({ zip: false });
    if (result.version !== next) {
      throw new ChangelogError(`构建注入版本 ${result.version} ≠ 预期 ${next}`);
    }
    console.info('[release:ext] 3/4 verify:extension（真机加载 + 版本一致断言）…');
    runVerifyExtension();
    console.info('[release:ext] 4/4 重打包 zip（与通过验证的产物一致）…');
    const zipped = zipExtension();
    console.info('[release:ext] 发布完成：');
    console.info(`  版本：${next}（CHANGELOG 顶部版本段）`);
    console.info('  产物：apps/web/dist-extension/');
    console.info(
      zipped
        ? '  zip：dist-extension.zip（仓库根，gitignored）'
        : '  zip：未生成（系统缺 zip 命令，产物目录本身可直接加载）',
    );
    console.info(
      '  下一步：把 CHANGELOG.md 与代码一起 commit（release 命令不自动 commit）；' +
        '部署把 zip 拷去公司电脑解压覆盖，并在 chrome://extensions 点「重新加载」。',
    );
  } catch (error) {
    writeFileSync(CHANGELOG_PATH, original);
    console.error('[release:ext] 失败，已还原 CHANGELOG.md 原文（发布是原子的，未留半截状态）。');
    throw error;
  }
}

main();
