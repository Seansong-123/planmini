/**
 * MV3 扩展产物断言测试（D-77）：走 scripts vitest 配置（pnpm verify:excel）。
 * 用合成产物验证断言逻辑；真实 manifest.json 模板做结构钉子。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertArtifactFiles,
  assertManifestReferences,
  findAbsoluteAssetRefs,
  ManifestError,
  parseManifest,
} from './lib/extension-artifact.ts';

/** 真实 manifest 模板路径（apps/web/extension/manifest.json） */
const MANIFEST_PATH = join(import.meta.dirname, '..', 'apps', 'web', 'extension', 'manifest.json');

/** 合成产物文件清单（与 build-extension.ts 实际产出结构一致） */
function syntheticPaths(): string[] {
  return [
    'manifest.json',
    'index.html',
    'assets/index-abc123.js',
    'assets/exporter-def456.chunk.js',
    'assets/index-abc123.css',
    'icons/extension-16.png',
    'icons/extension-32.png',
    'icons/extension-48.png',
    'icons/extension-128.png',
    'icons/pwa-192.png',
  ];
}

describe('manifest.json 模板结构（D-77）', () => {
  it('真实模板解析通过且关键字段钉死', () => {
    const manifest = parseManifest(readFileSync(MANIFEST_PATH, 'utf8'));
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.name).toBe('PlanMini 项目管理');
    expect(manifest.version).toBe('1.0.0');
    expect(manifest.permissions).toEqual([]);
    expect(manifest.action.default_popup).toBe('index.html');
    expect(manifest.icons['128']).toBe('icons/extension-128.png');
  });

  it('引用的 icons 与 popup 在合成产物中全部存在', () => {
    const manifest = parseManifest(readFileSync(MANIFEST_PATH, 'utf8'));
    expect(() => assertManifestReferences(manifest, syntheticPaths())).not.toThrow();
  });

  it('引用的图标缺失时抛错', () => {
    const manifest = parseManifest(readFileSync(MANIFEST_PATH, 'utf8'));
    expect(() => assertManifestReferences(manifest, ['index.html'])).toThrow(
      /manifest\.icons 引用的文件不在产物中/,
    );
  });
});

describe('manifest 结构守卫', () => {
  const base = {
    manifest_version: 3,
    name: 'PlanMini 项目管理',
    description: 'desc',
    version: '1.0.0',
    icons: { '128': 'icons/extension-128.png' },
    action: { default_title: 'PlanMini 项目管理', default_popup: 'index.html' },
    permissions: [],
  };

  it('manifest_version 2 拒绝', () => {
    expect(() => parseManifest(JSON.stringify({ ...base, manifest_version: 2 }))).toThrow(
      ManifestError,
    );
  });

  it('出现 permissions 权限（storage/tabs 等）拒绝', () => {
    expect(() => parseManifest(JSON.stringify({ ...base, permissions: ['storage'] }))).toThrow(
      /最小集/,
    );
  });

  it('出现 background / host_permissions 键拒绝', () => {
    expect(() =>
      parseManifest(JSON.stringify({ ...base, background: { service_worker: 'sw.js' } })),
    ).toThrow(/纯页面扩展/);
    expect(() =>
      parseManifest(JSON.stringify({ ...base, host_permissions: ['https://*/*'] })),
    ).toThrow(ManifestError);
  });

  it('非法 version 拒绝', () => {
    expect(() => parseManifest(JSON.stringify({ ...base, version: '1.0.0.0.0' }))).toThrow(
      /点分整数/,
    );
  });

  it('icons 缺 128 键或非 icons/ 路径拒绝', () => {
    const noIcon128 = { ...base, icons: { '48': 'icons/extension-48.png' } };
    expect(() => parseManifest(JSON.stringify(noIcon128))).toThrow(/128 键/);
    const absoluteIcon = { ...base, icons: { '128': '/icons/extension-128.png' } };
    expect(() => parseManifest(JSON.stringify(absoluteIcon))).toThrow(/icons\/ 下的相对路径/);
  });
});

describe('产物文件清单', () => {
  it('合成产物通过（manifest/index/js/css/icons 齐全、无 SW）', () => {
    expect(() => assertArtifactFiles(syntheticPaths())).not.toThrow();
  });

  it('缺 CSS 或含 Service Worker 文件时抛错', () => {
    const noCss = syntheticPaths().filter((p) => !p.endsWith('.css'));
    expect(() => assertArtifactFiles(noCss)).toThrow(/assets\/\*\.css/);
    expect(() => assertArtifactFiles([...syntheticPaths(), 'registerSW-abc.js'])).toThrow(
      /Service Worker/,
    );
  });
});

describe('绝对路径资源引用扫描', () => {
  it('index.html / JS 内以 / 开头的资源引用被抓出', () => {
    const violations = findAbsoluteAssetRefs(
      new Map([
        ['index.html', '<script src="/assets/index-abc123.js"></script>'],
        ['assets/index.js', 'import("./chunk.js");fetch("/api/x");const a="/assets/x.css";'],
      ]),
    );
    expect(violations.map((v) => v.file).sort()).toEqual(['assets/index.js', 'index.html']);
  });

  it('相对路径与协议相对 URL 不误报', () => {
    const violations = findAbsoluteAssetRefs(
      new Map([
        ['index.html', '<script src="./assets/index-abc123.js"></script>'],
        ['assets/chunk.js', 'import("./exporter-def456.chunk.js")'],
        ['assets/x.js', '// https://example.com 说明注释\nconst cdn="//cdn.example.com/lib.js";'],
      ]),
    );
    expect(violations).toEqual([]);
  });

  it('普通字符串与正则不误报', () => {
    const violations = findAbsoluteAssetRefs(
      new Map([
        ['assets/app.js', 'const re = /[/*]?/g; const s = "a/b/c.json"; const t = `x/y.js`;'],
      ]),
    );
    expect(violations).toEqual([]);
  });
});
