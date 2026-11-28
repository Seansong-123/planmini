/**
 * CHANGELOG 版本解析/递增/插入测试（D-82）：走 scripts vitest 配置（pnpm verify:excel）。
 * 防呆是核心语义：无版本段 / 格式非法 / 重复版本一律抛 ChangelogError，构建与发布不静默。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  bumpVersion,
  ChangelogError,
  insertVersionSection,
  parseLatestVersion,
} from './changelog.ts';

/** 真实仓库 CHANGELOG（回填后的 1.0.0~1.8.0 + 后续发布段） */
const REPO_CHANGELOG = join(import.meta.dirname, '..', '..', 'CHANGELOG.md');

const PREAMBLE = ['# Changelog', '', '> 版本规则：minor = 功能、patch = 修复。'].join('\n');

const TOP_SECTION = ['## [1.8.0] - 2026-11-28', '### Added', '- D-81 节假日增强。'].join('\n');

const OLDER_SECTION = ['## [1.7.0] - 2026-11-28', '### Added', '- D-80 mpp 转换器。'].join('\n');

describe('parseLatestVersion', () => {
  it('取顶部（首个）版本段版本号，preamble 不影响', () => {
    const raw = `${PREAMBLE}\n\n${TOP_SECTION}\n\n${OLDER_SECTION}`;
    expect(parseLatestVersion(raw)).toBe('1.8.0');
  });

  it('多个版本段只取首个（倒序文件语义）', () => {
    const raw = `${TOP_SECTION}\n\n${OLDER_SECTION}\n\n## [1.0.0] - 2026-11-27`;
    expect(parseLatestVersion(raw)).toBe('1.8.0');
  });

  it('空字符串抛错（没有版本段）', () => {
    expect(() => parseLatestVersion('')).toThrow(ChangelogError);
    expect(() => parseLatestVersion('')).toThrow(/没有版本段/);
  });

  it('只有标题与说明、无版本段抛错', () => {
    expect(() => parseLatestVersion(`${PREAMBLE}\n`)).toThrow(/没有版本段/);
  });

  it('缺方括号的版本行按格式非法抛错', () => {
    const raw = `# Changelog\n\n## 1.9.0 - 2026-11-28\n`;
    expect(() => parseLatestVersion(raw)).toThrow(ChangelogError);
    expect(() => parseLatestVersion(raw)).toThrow(/格式非法/);
  });

  it('两段版本号拒绝', () => {
    const raw = `# Changelog\n\n## [1.9] - 2026-11-28\n`;
    expect(() => parseLatestVersion(raw)).toThrow(/格式非法/);
  });

  it('缺日期横杠分隔拒绝', () => {
    const raw = `# Changelog\n\n## [1.9.0] 2026-11-28\n`;
    expect(() => parseLatestVersion(raw)).toThrow(/格式非法/);
  });

  it('非 ISO 日期格式拒绝', () => {
    const raw = `# Changelog\n\n## [1.9.0] - 2026/11/28\n`;
    expect(() => parseLatestVersion(raw)).toThrow(/格式非法/);
  });

  it('真实仓库 CHANGELOG 可解析且为三段数字（构建防呆守卫）', () => {
    const version = parseLatestVersion(readFileSync(REPO_CHANGELOG, 'utf8'));
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('bumpVersion', () => {
  it('minor 抬中段、补丁位归零', () => {
    expect(bumpVersion('1.8.0', 'minor')).toBe('1.9.0');
    expect(bumpVersion('1.9.9', 'minor')).toBe('1.10.0');
    expect(bumpVersion('2.19.7', 'minor')).toBe('2.20.0');
  });

  it('patch 只抬补丁位', () => {
    expect(bumpVersion('1.8.0', 'patch')).toBe('1.8.1');
    expect(bumpVersion('1.9.9', 'patch')).toBe('1.9.10');
  });

  it('非法版本号拒绝', () => {
    expect(() => bumpVersion('1.8', 'minor')).toThrow(/非法/);
    expect(() => bumpVersion('v1.8.0', 'minor')).toThrow(/非法/);
    expect(() => bumpVersion('', 'patch')).toThrow(/非法/);
  });
});

describe('insertVersionSection', () => {
  it('minor 在顶部版本段前插入 Added 段，preamble 与间距正确', () => {
    const raw = `${PREAMBLE}\n\n${TOP_SECTION}\n\n${OLDER_SECTION}`;
    const updated = insertVersionSection(raw, '1.9.0', '2026-11-28', 'D-82 发布机制。', 'minor');
    const lines = updated.split('\n');
    const headingIndex = lines.indexOf('## [1.9.0] - 2026-11-28');
    expect(headingIndex).toBeGreaterThan(0);
    // preamble 保留在插入段之前，且恰好一个空行分隔
    expect(lines[headingIndex - 1]).toBe('');
    expect(lines[headingIndex - 2]).toBe('> 版本规则：minor = 功能、patch = 修复。');
    expect(lines.slice(headingIndex, headingIndex + 3)).toEqual([
      '## [1.9.0] - 2026-11-28',
      '### Added',
      '- D-82 发布机制。',
    ]);
    // 新段与旧顶部段之间恰好一个空行
    expect(lines[headingIndex + 3]).toBe('');
    expect(lines[headingIndex + 4]).toBe('## [1.8.0] - 2026-11-28');
    // 其余内容逐字保留
    expect(updated).toContain(TOP_SECTION);
    expect(updated).toContain(OLDER_SECTION);
    // 插入后顶部版本变为新版本
    expect(parseLatestVersion(updated)).toBe('1.9.0');
  });

  it('patch 插入 Fixed 段', () => {
    const updated = insertVersionSection(
      TOP_SECTION,
      '1.8.1',
      '2026-11-28',
      '修复某缺陷。',
      'patch',
    );
    // 只看新插入的 1.8.1 段（旧 1.8.0 段本就含 ### Added，不参与断言）
    const newBlock = updated.split('## [1.8.0] - 2026-11-28')[0] ?? '';
    expect(newBlock).toContain('## [1.8.1] - 2026-11-28');
    expect(newBlock).toContain('### Fixed');
    expect(newBlock).not.toContain('### Added');
    expect(parseLatestVersion(updated)).toBe('1.8.1');
  });

  it('重复版本号拒绝（先 commit 上一次发布）', () => {
    const raw = `${TOP_SECTION}\n\n${OLDER_SECTION}`;
    expect(() => insertVersionSection(raw, '1.8.0', '2026-11-28', '重复发布', 'minor')).toThrow(
      /已存在于 CHANGELOG/,
    );
  });

  it('无版本段的空文件拒绝插入', () => {
    expect(() => insertVersionSection(PREAMBLE, '1.9.0', '2026-11-28', 'x', 'minor')).toThrow(
      /没有版本段/,
    );
  });

  it('非法版本号 / 日期 / 空 note 拒绝', () => {
    const raw = TOP_SECTION;
    expect(() => insertVersionSection(raw, '1.9', '2026-11-28', 'x', 'minor')).toThrow(
      /版本号非法/,
    );
    expect(() => insertVersionSection(raw, '1.9.0', '2026-11-28 ', 'x', 'minor')).toThrow(
      /发布日期非法/,
    );
    expect(() => insertVersionSection(raw, '1.9.0', '2026-11-28', '   ', 'minor')).toThrow(
      /note.*不能为空/,
    );
  });
});
