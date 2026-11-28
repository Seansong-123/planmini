/**
 * MV3 扩展打包（D-77）：pnpm build:extension
 *
 * 1) vite 扩展模式构建（apps/web/vite.extension.config.ts：base './' 相对路径、
 *    禁用 vite-plugin-pwa、define 注入 HashRouter 开关）；
 * 2) 拷贝 apps/web/extension/manifest.json 与 background.js 进产物
 *    （D-78：background.js 是 MV3 service worker，action.onClicked 点图标开新标签页，
 *    取代 D-77 的 default_popup=index.html popup 形态）；
 * 3) 生成扩展图标（16/32/48/128，复用 gen:icons 的纯 Node PNG 渲染，零新增依赖）；
 * 4) 产物断言（manifest 结构合法、文件齐全无 PWA SW 残留、全文无以 / 开头的资源引用）；
 * 5) 可选 zip（系统 zip 命令，缺失时跳过并提示）→ dist-extension.zip（gitignored）。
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
import {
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
const ICON_SIZES = [16, 32, 48, 128] as const;
const TEXT_EXTENSIONS = new Set(['.html', '.js', '.cjs', '.mjs', '.css', '.json']);

interface ArtifactSnapshot {
  paths: string[];
  textFiles: Map<string, string>;
}

function runViteBuild(): void {
  execFileSync(
    'pnpm',
    ['--filter', '@planmini/web', 'exec', 'vite', 'build', '--config', 'vite.extension.config.ts'],
    { stdio: 'inherit', cwd: ROOT },
  );
}

function copyManifest(): ExtensionManifest {
  const manifest = parseManifest(readFileSync(MANIFEST_SRC, 'utf8'));
  copyFileSync(MANIFEST_SRC, join(DIST_DIR, 'manifest.json'));
  copyFileSync(BACKGROUND_SRC, join(DIST_DIR, 'background.js'));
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

function makeZip(): boolean {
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

function main(): void {
  console.info('[build-extension] 1/5 vite 扩展模式构建（base ./ / 无 PWA / HashRouter）…');
  runViteBuild();
  console.info('[build-extension] 2/5 拷贝 manifest.json + background.js …');
  const manifest = copyManifest();
  console.info('[build-extension] 3/5 生成扩展图标 …');
  writeExtensionIcons();
  console.info('[build-extension] 4/5 产物断言 …');
  const snapshot = collectArtifact();
  assertArtifact(manifest, snapshot);
  console.info(`[build-extension] 断言通过：${snapshot.paths.length} 个文件，无绝对路径引用`);
  console.info('[build-extension] 5/5 打包 zip …');
  const zipped = makeZip();
  console.info(
    zipped
      ? '[build-extension] 完成：apps/web/dist-extension/ + dist-extension.zip'
      : '[build-extension] 完成：apps/web/dist-extension/',
  );
}

main();
