/**
 * MV3 扩展打包（D-77）：pnpm build:extension
 *
 * 1) vite 扩展模式构建（apps/web/vite.extension.config.ts：base './' 相对路径、
 *    禁用 vite-plugin-pwa、define 注入 HashRouter 开关与版本显示）；
 * 2) 拷贝 apps/web/extension/background.js 进产物，manifest.json 由模板解析后
 *    注入 CHANGELOG.md 顶部版本再写盘（D-82：版本真值源是 CHANGELOG 顶部版本段，
 *    无版本段 / 格式非法 → 构建失败防呆，不允许静默用模板里的占位版本）；
 * 3) 生成扩展图标（16/32/48/128，复用 gen:icons 的纯 Node PNG 渲染，零新增依赖）；
 * 4) 产物断言（manifest 结构合法、文件齐全无 PWA SW 残留、全文无以 / 开头的资源引用、
 *    写盘后的 manifest.json 版本与 CHANGELOG 一致）；
 * 5) 可选 zip（系统 zip 命令，缺失时跳过并提示）→ dist-extension.zip（gitignored）。
 *
 * D-82：buildExtension / zipExtension 导出供 release-extension.ts 编排
 * （CHANGELOG 更新 → build → verify:extension → zip），自身仍可独立运行。
 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { renderIcon } from './generate-pwa-icons.ts';
import { parseLatestVersion } from './lib/changelog.ts';
import {
  applyManifestVersion,
  assertArtifactFiles,
  assertManifestReferences,
  findAbsoluteAssetRefs,
  parseManifest,
  type ExtensionManifest,
} from './lib/extension-artifact.ts';

const ROOT = join(import.meta.dirname, '..');
const WEB_DIR = join(ROOT, 'apps', 'web');
const DIST_DIR = join(WEB_DIR, 'dist-extension');
const MANIFEST_SRC = join(WEB_DIR, 'extension', 'manifest.json');
const BACKGROUND_SRC = join(WEB_DIR, 'extension', 'background.js');
const CHANGELOG_PATH = join(ROOT, 'CHANGELOG.md');
const ICON_SIZES = [16, 32, 48, 128] as const;
const TEXT_EXTENSIONS = new Set(['.html', '.js', '.cjs', '.mjs', '.css', '.json']);

interface ArtifactSnapshot {
  paths: string[];
  textFiles: Map<string, string>;
}

export interface ExtensionBuildResult {
  /** 注入产物 manifest 的版本号（= CHANGELOG 顶部版本） */
  version: string;
  /** 产物文件数 */
  fileCount: number;
  /** 是否成功产出 dist-extension.zip */
  zipped: boolean;
}

function runViteBuild(): void {
  execFileSync(
    'pnpm',
    ['--filter', '@planmini/web', 'exec', 'vite', 'build', '--config', 'vite.extension.config.ts'],
    { stdio: 'inherit', cwd: ROOT },
  );
}

/** 解析 manifest 模板并注入 CHANGELOG 顶部版本，写盘产物 manifest.json + background.js */
function writeManifest(): ExtensionManifest {
  const changelogVersion = parseLatestVersion(readFileSync(CHANGELOG_PATH, 'utf8'));
  const template = parseManifest(readFileSync(MANIFEST_SRC, 'utf8'));
  const manifest = applyManifestVersion(template, changelogVersion);
  writeFileSync(join(DIST_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  copyFileSync(BACKGROUND_SRC, join(DIST_DIR, 'background.js'));
  console.info(
    `[build-extension] manifest.version 注入 CHANGELOG 顶部版本：${changelogVersion}` +
      '（模板占位版本不再生效）',
  );
  return manifest;
}

/** 用 gen:icons 同款矢量渲染直接绘制 16/32/48/128 PNG（比 512 缩放更锐利） */
function writeExtensionIcons(): void {
  const iconsDir = join(DIST_DIR, 'icons');
  mkdirSync(iconsDir, { recursive: true });
  for (const size of ICON_SIZES) {
    writeFileSync(join(iconsDir, `extension-${size}.png`), renderIcon(size, false));
    console.info(`已生成 icons/extension-${size}.png（${size}x${size}）`);
  }
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

function collectArtifact(): ArtifactSnapshot {
  const paths: string[] = [];
  const textFiles = new Map<string, string>();
  for (const full of walk(DIST_DIR)) {
    if (!statSync(full).isFile()) continue;
    const rel = relative(DIST_DIR, full).replaceAll('\\', '/');
    paths.push(rel);
    const dot = rel.lastIndexOf('.');
    if (dot >= 0 && TEXT_EXTENSIONS.has(rel.slice(dot))) {
      textFiles.set(rel, readFileSync(full, 'utf8'));
    }
  }
  return { paths, textFiles };
}

function assertArtifact(manifest: ExtensionManifest, snapshot: ArtifactSnapshot): void {
  assertArtifactFiles(snapshot.paths);
  assertManifestReferences(manifest, snapshot.paths);
  // D-82：写盘后的 manifest.json 必须仍是合法结构且版本与注入值一致（防手滑改写）
  const onDisk = parseManifest(readFileSync(join(DIST_DIR, 'manifest.json'), 'utf8'));
  if (onDisk.version !== manifest.version) {
    throw new Error(
      `产物 manifest.json 版本 ${onDisk.version} ≠ 注入版本 ${manifest.version}（写盘后被改动）`,
    );
  }
  const violations = findAbsoluteAssetRefs(snapshot.textFiles);
  if (violations.length > 0) {
    const detail = violations
      .slice(0, 10)
      .map((v) => `  ${v.file}: ${v.match}`)
      .join('\n');
    throw new Error(
      `产物内发现 ${violations.length} 处以 / 开头的资源引用（扩展 origin 下会 404）：\n${detail}`,
    );
  }
}

/** 打包 zip（系统 zip 命令；缺失时跳过并提示） */
export function zipExtension(): boolean {
  const zipPath = join(ROOT, 'dist-extension.zip');
  try {
    execFileSync('zip', ['-r', '-q', zipPath, '.'], { cwd: DIST_DIR, stdio: 'pipe' });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      console.warn('系统未安装 zip 命令，跳过 dist-extension.zip（产物目录本身可直接加载）');
      return false;
    }
    throw error;
  }
}

export function buildExtension(options: { zip?: boolean } = {}): ExtensionBuildResult {
  const zip = options.zip ?? true;
  console.info('[build-extension] 1/5 vite 扩展模式构建（base ./ / 无 PWA / HashRouter）…');
  runViteBuild();
  console.info('[build-extension] 2/5 注入版本并写盘 manifest.json + background.js …');
  const manifest = writeManifest();
  console.info('[build-extension] 3/5 生成扩展图标 …');
  writeExtensionIcons();
  console.info('[build-extension] 4/5 产物断言 …');
  const snapshot = collectArtifact();
  assertArtifact(manifest, snapshot);
  console.info(
    `[build-extension] 断言通过：${snapshot.paths.length} 个文件，manifest.version=${manifest.version}，无绝对路径引用`,
  );
  const zipped = zip ? zipExtension() : false;
  console.info(
    zipped
      ? '[build-extension] 完成：apps/web/dist-extension/ + dist-extension.zip'
      : '[build-extension] 完成：apps/web/dist-extension/',
  );
  return { version: manifest.version, fileCount: snapshot.paths.length, zipped };
}

if (import.meta.main) {
  buildExtension();
}
