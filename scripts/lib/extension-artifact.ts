/**
 * MV3 扩展产物断言（D-77）：纯函数零 IO。
 * 供 scripts/build-extension.ts（真实产物）与 build-extension.test.ts（合成产物，
 * 走 scripts vitest 配置）共用；严格 no any——JSON 一律 unknown 收窄。
 */

/**
 * manifest 不允许出现的键（D-77 最小权限面：无注入脚本 / 自定义 CSP / 任意主机权限）。
 * background 例外：D-78 起必须有 background.service_worker=background.js
 * （action.onClicked 开新标签页，见 requireBackground），故不在禁止清单里。
 * host_permissions 例外：D-80 允许且仅允许本机转换器 origin（见 ALLOWED_HOST_PERMISSIONS）。
 */
const FORBIDDEN_MANIFEST_KEYS = [
  'content_scripts',
  'content_security_policy',
  'web_accessible_resources',
] as const;

/** D-80：host_permissions 白名单——本地 .mpp 转换 sidecar，仅本机回环 */
const ALLOWED_HOST_PERMISSIONS = ['http://127.0.0.1:8377/*'] as const;

/** MV3 version：1~4 段点分整数 */
const VERSION_PATTERN = /^\d+(?:\.\d+){0,3}$/;

/** 产物文本中以 / 开头的静态资源引用（引号/括号包裹 + 资源扩展名）——扩展 origin 下会 404 */
const ABSOLUTE_ASSET_REF =
  /["'(]\/(?!\/)[^"'()\s<>]*\.(?:js|mjs|cjs|css|png|jpe?g|svg|webp|ico|json|webmanifest|woff2?)(?:["')\s<>]|$)/g;

export class ManifestError extends Error {}

export interface ExtensionManifest {
  manifest_version: number;
  name: string;
  description: string;
  version: string;
  icons: Record<string, string>;
  action: { default_title: string };
  background: { service_worker: string };
  permissions: string[];
  host_permissions: string[];
}

function requireString(m: Record<string, unknown>, key: string): string {
  const value = m[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ManifestError(`manifest.${key} 必须是非空字符串`);
  }
  return value;
}

function requireIcons(m: Record<string, unknown>): Record<string, string> {
  const value = m['icons'];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ManifestError('manifest.icons 必须是对象');
  }
  const icons = value as Record<string, unknown>;
  if (!('128' in icons)) {
    throw new ManifestError('manifest.icons 必须包含 128 键（MV3 推荐，工具栏/商店用）');
  }
  const out: Record<string, string> = {};
  for (const [key, path] of Object.entries(icons)) {
    if (typeof path !== 'string' || !path.startsWith('icons/')) {
      throw new ManifestError(`manifest.icons.${key} 必须是 icons/ 下的相对路径`);
    }
    out[key] = path;
  }
  return out;
}

function requireAction(m: Record<string, unknown>): { default_title: string } {
  const value = m['action'];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ManifestError('manifest.action 必须是对象');
  }
  const action = value as Record<string, unknown>;
  const title = action['default_title'];
  if (typeof title !== 'string' || title.trim() === '') {
    throw new ManifestError('manifest.action.default_title 必须是非空字符串');
  }
  if ('default_popup' in action) {
    throw new ManifestError(
      'manifest.action.default_popup 不允许出现（应用布局要求 >=1280px，popup 形态体验错误；' +
        '点击图标由 background.js 的 action.onClicked 开新标签页）',
    );
  }
  return { default_title: title };
}

/** D-78：必须有 background.service_worker=background.js（点击图标开新标签页的 SW） */
function requireBackground(m: Record<string, unknown>): { service_worker: string } {
  const value = m['background'];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ManifestError(
      'manifest.background 必须是对象（service_worker=background.js，否则点工具栏图标无动作）',
    );
  }
  const background = value as Record<string, unknown>;
  const worker = background['service_worker'];
  if (worker !== 'background.js') {
    throw new ManifestError(
      `manifest.background.service_worker 必须是 'background.js'，实际：${String(worker)}`,
    );
  }
  return { service_worker: worker };
}

function requirePermissions(m: Record<string, unknown>): string[] {
  const value = m['permissions'];
  if (value !== undefined && !Array.isArray(value)) {
    throw new ManifestError('manifest.permissions 必须是数组');
  }
  const list = value ?? [];
  if (list.some((item) => typeof item !== 'string')) {
    throw new ManifestError('manifest.permissions 必须全是字符串');
  }
  if (list.length > 0) {
    throw new ManifestError(
      `manifest.permissions 必须为空数组（D-77 最小集，本应用无特殊 API 需求），实际：${JSON.stringify(list)}`,
    );
  }
  return [];
}

/** D-80：host_permissions 只允许本地转换器 origin，其余一律拒绝 */
function requireHostPermissions(m: Record<string, unknown>): string[] {
  const value = m['host_permissions'];
  if (value !== undefined && !Array.isArray(value)) {
    throw new ManifestError('manifest.host_permissions 必须是数组');
  }
  const list = value ?? [];
  if (list.some((item) => typeof item !== 'string')) {
    throw new ManifestError('manifest.host_permissions 必须全是字符串');
  }
  const allowed = ALLOWED_HOST_PERMISSIONS as readonly string[];
  for (const pattern of list) {
    if (!allowed.includes(pattern)) {
      throw new ManifestError(
        `manifest.host_permissions 含白名单外条目：${pattern}` +
          '（D-80 仅允许本地 .mpp 转换器 http://127.0.0.1:8377/*）',
      );
    }
  }
  return list;
}

/**
 * D-82：构建时把 CHANGELOG.md 顶部版本写入 manifest（返回新对象，不改入参）。
 * manifest 模板的 version 字段自 D-82 起不再是版本真值源——真值源是 CHANGELOG 顶部版本段，
 * 模板里的值仅为占位（构建必被此函数覆盖）。
 */
export function applyManifestVersion(
  manifest: ExtensionManifest,
  version: string,
): ExtensionManifest {
  if (!VERSION_PATTERN.test(version)) {
    throw new ManifestError(`注入版本非法：「${version}」（须为 1~4 段点分整数）`);
  }
  return { ...manifest, version };
}

/** 解析并收窄 manifest.json 文本；任何结构违规抛 ManifestError */
export function parseManifest(raw: string): ExtensionManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch (error) {
    throw new ManifestError(`manifest.json 不是合法 JSON：${String(error)}`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new ManifestError('manifest.json 顶层必须是对象');
  }
  const m = parsed as Record<string, unknown>;
  const manifestVersion = m['manifest_version'];
  if (manifestVersion !== 3) {
    throw new ManifestError(`manifest.manifest_version 必须是 3，实际：${String(manifestVersion)}`);
  }
  for (const key of FORBIDDEN_MANIFEST_KEYS) {
    if (key in m) {
      throw new ManifestError(
        `manifest.${key} 不允许出现（D-77 纯页面扩展，无 SW / 注入 / 自定义 CSP）`,
      );
    }
  }
  const version = requireString(m, 'version');
  if (!VERSION_PATTERN.test(version)) {
    throw new ManifestError(`manifest.version 必须是 1~4 段点分整数，实际：${version}`);
  }
  return {
    manifest_version: 3,
    name: requireString(m, 'name'),
    description: requireString(m, 'description'),
    version,
    icons: requireIcons(m),
    action: requireAction(m),
    background: requireBackground(m),
    permissions: requirePermissions(m),
    host_permissions: requireHostPermissions(m),
  };
}

/** manifest 引用的文件（icons + background.service_worker）必须存在于产物文件清单 */
export function assertManifestReferences(
  manifest: ExtensionManifest,
  paths: readonly string[],
): void {
  const set = new Set(paths);
  for (const path of Object.values(manifest.icons)) {
    if (!set.has(path)) {
      throw new ManifestError(`manifest.icons 引用的文件不在产物中：${path}`);
    }
  }
  if (!set.has(manifest.background.service_worker)) {
    throw new ManifestError(
      `manifest.background.service_worker 不在产物中：${manifest.background.service_worker}`,
    );
  }
}

/** 产物文件清单必须齐全且无 Service Worker 残留（PWA 必须禁用） */
export function assertArtifactFiles(paths: readonly string[]): void {
  const mustHave = (predicate: (p: string) => boolean, label: string): string => {
    const hit = paths.find(predicate);
    if (hit === undefined) throw new Error(`扩展产物缺少 ${label}`);
    return hit;
  };
  mustHave((p) => p === 'manifest.json', 'manifest.json');
  mustHave((p) => p === 'index.html', 'index.html');
  mustHave((p) => p === 'background.js', 'background.js（action.onClicked 开新标签页 SW）');
  mustHave((p) => /^assets\/[^/]+\.js$/.test(p), 'assets/*.js（主 chunk）');
  mustHave((p) => /^assets\/[^/]+\.css$/.test(p), 'assets/*.css');
  for (const size of [16, 32, 48, 128]) {
    mustHave((p) => p === `icons/extension-${size}.png`, `icons/extension-${size}.png`);
  }
  mustHave((p) => p === 'icons/pwa-192.png', 'icons/pwa-192.png（index.html favicon）');
  const sw = paths.find((p) => /(?:^|\/)(?:sw|registerSW|service-worker)[\w.-]*\.js$/.test(p));
  if (sw !== undefined) {
    throw new Error(`扩展产物不应包含 Service Worker 文件：${sw}（vite-plugin-pwa 必须禁用）`);
  }
}

export interface AssetRefViolation {
  file: string;
  match: string;
}

/** 扫描产物文本文件，找出以 / 开头的资源引用（产物内必须全部相对路径） */
export function findAbsoluteAssetRefs(textFiles: ReadonlyMap<string, string>): AssetRefViolation[] {
  const violations: AssetRefViolation[] = [];
  for (const [file, content] of textFiles) {
    for (const match of content.matchAll(ABSOLUTE_ASSET_REF)) {
      violations.push({ file, match: match[0] ?? '' });
    }
  }
  return violations;
}
