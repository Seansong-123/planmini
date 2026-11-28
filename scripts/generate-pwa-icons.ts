/**
 * M8-1 PWA 图标生成：纯 Node（zlib deflate + 手写 CRC32），不引入新依赖、不出网。
 *
 * 用法：pnpm gen:icons。输出三张确定性 PNG（相同输入字节级一致）：
 * - apps/web/public/icons/pwa-192.png   （manifest icon 192x192, purpose any）
 * - apps/web/public/icons/pwa-512.png   （manifest icon 512x512, purpose any）
 * - apps/web/public/icons/pwa-maskable-512.png（purpose maskable，全出血底色 + 安全区内绘制）
 *
 * 图案：indigo 圆角底 + 三条白色甘特任务条（右端错位，示意不同工期）。
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT_DIR = join(import.meta.dirname, '..', 'apps', 'web', 'public', 'icons');

/** indigo-600（与 UI 主题一致）与 slate-50（任务条） */
const BG = [79, 70, 229, 255] as const;
const BAR = [248, 250, 252, 255] as const;

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  r: number;
}

/** 圆角矩形命中测试：横/竖直边带内直接算内部，四角用圆心距离判定 */
function inRoundedRect(px: number, py: number, { x0, y0, x1, y1, r }: Rect): boolean {
  if (px < x0 || px > x1 || py < y0 || py > y1) return false;
  const ix0 = x0 + r;
  const ix1 = x1 - r;
  const iy0 = y0 + r;
  const iy1 = y1 - r;
  if ((px >= ix0 && px <= ix1) || (py >= iy0 && py <= iy1)) return true;
  const cx = px < ix0 ? ix0 : ix1;
  const cy = py < iy0 ? iy0 : iy1;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= r * r;
}

/** 三条任务条：以 512 为基准的归一化坐标，maskable 版整体缩进安全区（约 78%） */
function bars(maskable: boolean): Rect[] {
  const s = maskable ? 0.78 : 1;
  const c = maskable ? 0.11 : 0; // 安全区居中偏移
  const base: Array<[number, number, number]> = [
    [0.211, 0.273, 0.586], // x0, y0, x1（高度 0.086）
    [0.211, 0.438, 0.742],
    [0.211, 0.602, 0.461],
  ];
  const h = 0.086;
  return base.map(([x0, y0, x1]) => ({
    x0: c + x0 * s,
    y0: c + y0 * s,
    x1: c + x1 * s,
    y1: c + (y0 + h) * s,
    r: (h * s) / 2,
  }));
}

interface Pixel {
  a: number;
  /** 0=背景色 1=任务条色 */
  fg: number;
}

/** 2x2 超采样绘制单像素（边缘平滑），返回 RGBA 四元组 */
function drawPixel(
  size: number,
  x: number,
  y: number,
  maskable: boolean,
): [number, number, number, number] {
  let alpha = 0;
  let fgCount = 0;
  for (let sy = 0; sy < 2; sy += 1) {
    for (let sx = 0; sx < 2; sx += 1) {
      const px = (x + 0.25 + sx * 0.5) / size;
      const py = (y + 0.25 + sy * 0.5) / size;
      if (!maskable && !inRoundedRect(px, py, { x0: 0, y0: 0, x1: 1, y1: 1, r: 0.1875 })) continue;
      alpha += 1;
      if (bars(maskable).some((rect) => inRoundedRect(px, py, rect))) fgCount += 1;
    }
  }
  const pixel: Pixel = { a: alpha / 4, fg: fgCount >= 2 ? 1 : 0 };
  const color = pixel.fg === 1 ? BAR : BG;
  return [color[0], color[1], color[2], Math.round(255 * pixel.a)];
}

/** CRC32（PNG chunk 校验必需；Node zlib.crc32 需较新版本，手写保证兼容） */
const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) {
    // noUncheckedIndexedAccess：下标恒在 0..255，表恒有 256 项，?? 0 仅为类型收窄
    c = ((CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8)) >>> 0;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(data, 8);
  const body = out.subarray(4, 8 + data.length);
  view.setUint32(8 + data.length, crc32(body));
  return out;
}

/** RGBA 像素矩阵 → PNG 文件字节（filter 0 逐行，zlib deflate） */
function encodePng(size: number, rgba: Uint8Array): Uint8Array {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, size);
  view.setUint32(4, size);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const stride = size * 4;
  const raw = new Uint8Array((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0; // filter type None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Uint8Array.from([
    ...signature,
    ...chunk('IHDR', ihdr),
    ...chunk('IDAT', deflateSync(raw, { level: 9 })),
    ...chunk('IEND', new Uint8Array(0)),
  ]);
}

/** 渲染一张图标 PNG（导出供 build-extension.ts 复用生成 16/32/48/128 扩展图标，D-77） */
export function renderIcon(size: number, maskable: boolean): Uint8Array {
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      rgba.set(drawPixel(size, x, y, maskable), (y * size + x) * 4);
    }
  }
  return encodePng(size, rgba);
}

function main(): void {
  mkdirSync(OUT_DIR, { recursive: true });
  const outputs: Array<[string, number, boolean]> = [
    ['pwa-192.png', 192, false],
    ['pwa-512.png', 512, false],
    ['pwa-maskable-512.png', 512, true],
  ];
  for (const [name, size, maskable] of outputs) {
    const png = renderIcon(size, maskable);
    writeFileSync(join(OUT_DIR, name), png);
    console.info(`已生成 ${name}（${size}x${size}，${png.length} 字节）`);
  }
}

// 直接运行（pnpm gen:icons）才生成 PWA 图标；被 build-extension.ts import 时不执行（D-77）
if (import.meta.main) {
  main();
}
