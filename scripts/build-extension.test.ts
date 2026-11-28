/**
 * MV3 扩展产物断言测试（D-77 建 立 / D-78 改 background 形态）：
 * 走 scripts vitest 配置（pnpm verify:excel）。
 * 用合成产物验证断言逻辑；真实 manifest.json 模板做结构钉子。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseLatestVersion } from './lib/changelog.ts';
import {
  applyManifestVersion,
  assertArtifactFiles,
  assertManifestReferences,
  findAbsoluteAssetRefs,
  ManifestError,
  parseManifest,
} from './lib/extension-artifact.ts';

/** 真实 manifest 模板路径（apps/web/extension/manifest.json） */
const MANIFEST_PATH = join(import.meta.dirname, '..', 'apps', 'web', 'extension', 'manifest.json');
/** 真实仓库 CHANGELOG（构建版本号的真值源，D-82） */
const CHANGELOG_PATH = join(import.meta.dirname, '..', 'CHANGELOG.md');

/** 合成产物文件清单（与 build-extension.ts 实际产出结构一致） */
function syntheticPaths(): string[] {
  return [
    'manifest.json',
    'index.html',
    'background.js',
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

describe('manifest.json 模板结构（D-78）', () => {
  it('真实模板解析通过且关键字段钉死', () => {
    const manifest = parseManifest(readFileSync(MANIFEST_PATH, 'utf8'));
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.name).toBe('PlanMini 项目管理');
    expect(manifest.version).toBe('1.0.0');
    expect(manifest.permissions).toEqual([]);
    // D-80：本地 .mpp 转换器 origin 是唯一的 host_permission
    expect(manifest.host_permissions).toEqual(['http://127.0.0.1:8377/*']);
    expect(manifest.action.default_title).toBe('PlanMini 项目管理');
    expect(manifest.background.service_worker).toBe('background.js');
    expect(manifest.icons['128']).toBe('icons/extension-128.png');
    // popup 形态必须已移除（D-78）：原始模板里不得再有 default_popup 键
    const raw = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as {
      action: Record<string, unknown>;
    };
    expect('default_popup' in raw.action).toBe(false);
  });

  it('引用的 icons 与 background.service_worker 在合成产物中全部存在', () => {
    const manifest = parseManifest(readFileSync(MANIFEST_PATH, 'utf8'));
    expect(() => assertManifestReferences(manifest, syntheticPaths())).not.toThrow();
  });

  it('引用的图标缺失时抛错', () => {
    const manifest = parseManifest(readFileSync(MANIFEST_PATH, 'utf8'));
    expect(() => assertManifestReferences(manifest, ['index.html'])).toThrow(
      /manifest\.icons 引用的文件不在产物中/,
    );
  });

  it('background.js 缺失时抛错', () => {
    const manifest = parseManifest(readFileSync(MANIFEST_PATH, 'utf8'));
    expect(() =>
      assertManifestReferences(
        manifest,
        syntheticPaths().filter((p) => p !== 'background.js'),
      ),
    ).toThrow(/manifest\.background\.service_worker 不在产物中/);
  });
});

describe('manifest 结构守卫', () => {
  const base = {
    manifest_version: 3,
    name: 'PlanMini 项目管理',
    description: 'desc',
    version: '1.0.0',
    icons: { '128': 'icons/extension-128.png' },
    action: { default_title: 'PlanMini 项目管理' },
    background: { service_worker: 'background.js' },
    permissions: [],
    host_permissions: ['http://127.0.0.1:8377/*'],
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

  it('host_permissions 白名单条目通过、白名单外拒绝（D-80：仅本地转换器 origin）', () => {
    expect(() => parseManifest(JSON.stringify(base))).not.toThrow();
    expect(() =>
      parseManifest(JSON.stringify({ ...base, host_permissions: ['https://*/*'] })),
    ).toThrow(/host_permissions 含白名单外条目/);
    expect(() =>
      parseManifest(
        JSON.stringify({
          ...base,
          host_permissions: ['http://127.0.0.1:8377/*', 'https://evil.example/*'],
        }),
      ),
    ).toThrow(/host_permissions 含白名单外条目/);
  });

  it('出现 default_popup 键拒绝（D-78：改走 action.onClicked 开新标签页）', () => {
    expect(() =>
      parseManifest(
        JSON.stringify({ ...base, action: { ...base.action, default_popup: 'index.html' } }),
      ),
    ).toThrow(/default_popup 不允许出现/);
  });

  it('background 缺失 / service_worker 不符 / 绝对路径拒绝', () => {
    const { background: _drop, ...noBackground } = base;
    expect(() => parseManifest(JSON.stringify(noBackground))).toThrow(
      /manifest\.background 必须是对象/,
    );
    expect(() =>
      parseManifest(JSON.stringify({ ...base, background: { service_worker: 'sw.js' } })),
    ).toThrow(/必须是 'background\.js'/);
    expect(() =>
      parseManifest(JSON.stringify({ ...base, background: { service_worker: '/background.js' } })),
    ).toThrow(/必须是 'background\.js'/);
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
  it('合成产物通过（manifest/index/background/js/css/icons 齐全、无 PWA SW 残留）', () => {
    expect(() => assertArtifactFiles(syntheticPaths())).not.toThrow();
  });

  it('缺 background.js / 缺 CSS / 含 PWA Service Worker 文件时抛错', () => {
    const noBackground = syntheticPaths().filter((p) => p !== 'background.js');
    expect(() => assertArtifactFiles(noBackground)).toThrow(/background\.js/);
    const noCss = syntheticPaths().filter((p) => !p.endsWith('.css'));
    expect(() => assertArtifactFiles(noCss)).toThrow(/assets\/\*\.css/);
    expect(() => assertArtifactFiles([...syntheticPaths(), 'registerSW-abc.js'])).toThrow(
      /Service Worker/,
    );
  });
});

describe('版本注入（D-82：产物 manifest.version = CHANGELOG 顶部版本）', () => {
  it('applyManifestVersion 覆盖版本且不改入参', () => {
    const template = parseManifest(readFileSync(MANIFEST_PATH, 'utf8'));
    const injected = applyManifestVersion(template, '9.9.9');
    expect(injected.version).toBe('9.9.9');
    expect(template.version).toBe('1.0.0'); // 模板占位版本不被原地修改
  });

  it('注入产物可再经 parseManifest 结构校验（写盘前防呆等价）', () => {
    const template = parseManifest(readFileSync(MANIFEST_PATH, 'utf8'));
    const version = parseLatestVersion(readFileSync(CHANGELOG_PATH, 'utf8'));
    const roundTrip = parseManifest(JSON.stringify(applyManifestVersion(template, version)));
    expect(roundTrip.version).toBe(version);
    expect(roundTrip.name).toBe('PlanMini 项目管理');
    expect(roundTrip.host_permissions).toEqual(['http://127.0.0.1:8377/*']);
  });

  it('注入非法版本拒绝（CHANGELOG 版本先经 parseLatestVersion 保证三段数字）', () => {
    const template = parseManifest(readFileSync(MANIFEST_PATH, 'utf8'));
    expect(() => applyManifestVersion(template, '1.0.0.0.0')).toThrow(/注入版本非法/);
    expect(() => applyManifestVersion(template, 'not-a-version')).toThrow(/注入版本非法/);
  });

  it('真实 CHANGELOG 顶部版本与模板占位版本不同也必须可注入（版本真值源已移交）', () => {
    const template = parseManifest(readFileSync(MANIFEST_PATH, 'utf8'));
    const version = parseLatestVersion(readFileSync(CHANGELOG_PATH, 'utf8'));
    // 模板 version 是占位（构建必被覆盖），不应成为任何一次发布的实际版本约束
    expect(() => applyManifestVersion(template, version)).not.toThrow();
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
