/**
 * 甘特图 PNG/SVG 导出编排（需求变更 6 / D-72）。
 * SVG 字符串由 ganttSvg.ts 生成；PNG 用浏览器 Image + canvas 光栅化
 * （scale 2x 白底），不引入任何截屏库。canvas 不可用（如 jsdom）时抛
 * GanttImageExportError（降级分支可测）。
 */
import type { Project, ScheduleResult } from '@planmini/core';
import { downloadBlob, sanitizeFileName } from './download';
import { buildGanttSvg, type GanttSvgExportOptions } from './ganttSvg';

/** 浏览器 canvas 单边上限（Chrome/Firefox ≈16384px；Safari 略低，取同一保守值） */
export const PNG_MAX_SIDE = 16384;
export const PNG_DEFAULT_SCALE = 2;

export type GanttImageErrorCode = 'CANVAS_UNAVAILABLE' | 'EXPORT_FAILED';

export class GanttImageExportError extends Error {
  readonly code: GanttImageErrorCode;

  constructor(code: GanttImageErrorCode, message: string) {
    super(message);
    this.name = 'GanttImageExportError';
    this.code = code;
  }
}

export type GanttImageFormat = 'png' | 'svg';

/**
 * PNG 光栅化 scale：默认 2x；任一边 ×scale 超过 maxSide 时降到刚好容纳的值
 * （可能为小数，保证 canvas 边长 ≤ maxSide）。
 */
export function computePngScale(
  width: number,
  height: number,
  scale = PNG_DEFAULT_SCALE,
  maxSide = PNG_MAX_SIDE,
): number {
  const longest = Math.max(width, height, 1);
  if (longest * scale <= maxSide) return scale;
  return Math.max(Math.min(maxSide / longest, scale), 1 / longest);
}

/** 文件名：{项目名}_甘特图_{YYYYMMDD}.{ext}（复用 sanitizeFileName） */
export function buildGanttImageFileName(
  projectName: string,
  ext: 'svg' | 'png',
  now: Date = new Date(),
): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  return `${sanitizeFileName(projectName)}_甘特图_${date}.${ext}`;
}

/** SVG 文本 → PNG Blob（白底光栅化）；canvas 不可用抛 CANVAS_UNAVAILABLE */
export async function rasterizeGanttPng(
  svg: string,
  width: number,
  height: number,
  scale: number,
): Promise<{ blob: Blob; scale: number }> {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context || typeof Image === 'undefined') {
    throw new GanttImageExportError('CANVAS_UNAVAILABLE', '当前环境不支持 Canvas，无法导出 PNG');
  }
  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  try {
    const image = await loadImage(svgUrl);
    canvas.width = Math.max(Math.ceil(width * scale), 1);
    canvas.height = Math.max(Math.ceil(height * scale), 1);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = true;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToBlob(canvas);
    if (!blob) {
      throw new GanttImageExportError('EXPORT_FAILED', 'PNG 编码失败（canvas.toBlob 返回空）');
    }
    return { blob, scale };
  } catch (error) {
    if (error instanceof GanttImageExportError) throw error;
    throw new GanttImageExportError('EXPORT_FAILED', 'PNG 光栅化失败（图片加载异常）');
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image load failed'));
    image.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

/**
 * 导出甘特图并触发下载。
 * - svg：直接以 image/svg+xml 下载；
 * - png：光栅化后下载；scale < 默认值（自动降分辨率）时通过 onNotice 提示。
 */
export async function exportGanttImage(
  project: Project,
  schedule: ScheduleResult,
  format: GanttImageFormat,
  options: GanttSvgExportOptions,
  now: Date = new Date(),
): Promise<{ fileName: string; scale: number; downscaled: boolean }> {
  const svg = buildGanttSvg(project, schedule, options);
  const width = readSvgNumber(svg, 'width');
  const height = readSvgNumber(svg, 'height');
  const fileName = buildGanttImageFileName(project.name, format, now);
  if (format === 'svg') {
    downloadBlob(fileName, new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    return { fileName, scale: 1, downscaled: false };
  }
  const scale = computePngScale(width, height);
  const { blob } = await rasterizeGanttPng(svg, width, height, scale);
  downloadBlob(fileName, blob);
  return { fileName, scale, downscaled: scale < PNG_DEFAULT_SCALE };
}

function readSvgNumber(svg: string, attr: 'width' | 'height'): number {
  const match = new RegExp(`<svg[^>]*\\s${attr}="(\\d+)"`).exec(svg);
  return match?.[1] ? Number(match[1]) : 0;
}
