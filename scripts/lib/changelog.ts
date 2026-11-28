/**
 * CHANGELOG.md 版本解析与发布段插入（D-82）：纯函数零 IO。
 * 共用方：scripts/build-extension.ts（构建时把顶部版本注入产物 manifest）、
 * scripts/release-extension.ts（发布：顶部插入新版本段）、
 * apps/web/vite.config.ts / vite.extension.config.ts（define 注入版本显示）。
 *
 * 版本规则（见 CHANGELOG.md 头部）：minor（x.Y.0）= 新功能 / 需求迭代；
 * patch（x.y.Z）= 缺陷修复。顶部首个「## [x.y.z] - YYYY-MM-DD」即当前发布版本，
 * 扩展与网页版的应用版本号一律以它为准（保持两边同步）。
 */

export class ChangelogError extends Error {}

export type ReleaseType = 'minor' | 'patch';

/** 版本段标题：## [1.9.0] - 2026-11-28（三段数字版本 + ISO 日期） */
const VERSION_HEADING =
  /^## \[(?<major>\d+)\.(?<minor>\d+)\.(?<patch>\d+)\] - (?<date>\d{4}-\d{2}-\d{2})\s*$/;

/**
 * 版本段候选：任何二级标题（Keep-a-Changelog 约定 H2 只用于版本段）。
 * 顶部首个「## 」行若不符合完整版本段格式（如 ## [Unreleased]、## 1.9.0 缺方括号）
 * 直接按格式非法报错——比「跳过继续找」更防呆，避免版本注入静默取错版本。
 */
const HEADING_PREFIX = /^## /;

const SEMVER_PATTERN = /^(?<major>\d+)\.(?<minor>\d+)\.(?<patch>\d+)$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 解析顶部（首个）版本段的版本号。
 * 防呆（D-82）：没有版本段、或顶部出现「## [」却不符合格式 → 抛 ChangelogError，
 * 构建与发布直接失败，不允许静默回退到 manifest 模板里的旧版本。
 */
export function parseLatestVersion(raw: string): string {
  for (const line of raw.split('\n')) {
    if (!HEADING_PREFIX.test(line)) continue;
    const match = VERSION_HEADING.exec(line);
    const groups = match?.groups;
    if (!groups) {
      throw new ChangelogError(
        `CHANGELOG 版本段格式非法：「${line.trim()}」。` +
          '要求「## [x.y.z] - YYYY-MM-DD」（三段数字版本 + ISO 日期）',
      );
    }
    return `${groups.major}.${groups.minor}.${groups.patch}`;
  }
  throw new ChangelogError(
    'CHANGELOG.md 里没有版本段：需要至少一个「## [x.y.z] - YYYY-MM-DD」小节' +
      '（扩展构建版本号取自顶部版本，缺失即构建失败）',
  );
}

/** 按 release 类型递增版本：minor 抬中段归零补丁位，patch 只抬补丁位 */
export function bumpVersion(version: string, type: ReleaseType): string {
  const groups = SEMVER_PATTERN.exec(version)?.groups;
  if (!groups) {
    throw new ChangelogError(`版本号非法：「${version}」，要求 x.y.z 三段数字`);
  }
  const minor = Number(groups.minor);
  const patch = Number(groups.patch);
  return type === 'minor'
    ? `${groups.major}.${minor + 1}.0`
    : `${groups.major}.${minor}.${patch + 1}`;
}

/**
 * 在顶部版本段之前插入新版本段（minor→### Added、patch→### Fixed，正文即 note）。
 * 版本号已存在、无既有版本段、版本号/日期非法 → 抛 ChangelogError（调用方不落盘）。
 */
export function insertVersionSection(
  raw: string,
  version: string,
  date: string,
  note: string,
  type: ReleaseType,
): string {
  if (!SEMVER_PATTERN.test(version)) {
    throw new ChangelogError(`新版本号非法：「${version}」，要求 x.y.z 三段数字`);
  }
  if (!ISO_DATE_PATTERN.test(date)) {
    throw new ChangelogError(`发布日期非法：「${date}」，要求 YYYY-MM-DD`);
  }
  if (note.trim() === '') {
    throw new ChangelogError('发布说明（note）不能为空');
  }
  if (raw.includes(`## [${version}]`)) {
    throw new ChangelogError(
      `版本 ${version} 已存在于 CHANGELOG.md：先 commit 上一次发布，再发下一个版本`,
    );
  }
  const lines = raw.split('\n');
  const headingIndex = lines.findIndex((line) => HEADING_PREFIX.test(line));
  if (headingIndex < 0) {
    throw new ChangelogError(
      'CHANGELOG.md 里没有版本段，无法插入新版本（先回填 1.0.0 起的版本史）',
    );
  }
  // 收掉旧版本段前的连续空行（连同删除），由插入段统一控制间距：
  // preamble、空行、新版本段、空行、旧版本段——两侧恰好各一个空行
  let cut = headingIndex;
  while (cut > 0 && lines[cut - 1] === '') cut -= 1;
  const section = [
    ...(cut > 0 ? [''] : []),
    `## [${version}] - ${date}`,
    `### ${type === 'minor' ? 'Added' : 'Fixed'}`,
    `- ${note.trim()}`,
    '',
  ];
  lines.splice(cut, headingIndex - cut, ...section);
  return lines.join('\n');
}
