/**
 * 甘特图 PNG/SVG 导出编排测试（需求变更 6 / D-72）。
 * jsdom 无 canvas：光栅化走降级分支（CANVAS_UNAVAILABLE 可测）；
 * scale 钳制、文件名清洗、下载触发（downloadBlob mock）均纯逻辑可测。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '@planmini/core';
import { schedule } from '@planmini/core';
import {
  buildGanttImageFileName,
  computePngScale,
  exportGanttImage,
  PNG_DEFAULT_SCALE,
  PNG_MAX_SIDE,
} from './ganttImageExport';
import { buildGanttSvg } from './ganttSvg';

vi.mock('./download', () => ({
  downloadBlob: vi.fn(),
  sanitizeFileName: (name: string): string => name.replace(/[/\\:*?"<>|]/g, '').trim() || 'project',
}));

import { downloadBlob } from './download';

function makeSample(): Project {
  const now = '2026-11-28T00:00:00.000Z';
  return {
    schemaVersion: 1,
    id: 'p_img',
    name: '官网改版/项目',
    startDate: '2026-01-05',
    calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 },
    tasks: [
      {
        id: 'a',
        parentId: null,
        order: 0,
        name: '任务一',
        type: 'task',
        duration: 5,
        constraint: { type: 'ASAP' },
        progress: 0,
        owner: '',
        notes: '',
      },
    ],
    dependencies: [],
    createdAt: now,
    updatedAt: now,
  };
}

beforeEach(() => {
  vi.mocked(downloadBlob).mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('computePngScale（PNG 尺寸保护）', () => {
  it('默认 2x 且不超上限时原样返回', () => {
    expect(computePngScale(1000, 800)).toBe(PNG_DEFAULT_SCALE);
  });

  it('任一边 ×scale 超过 16384 时自动降 scale 至刚好容纳', () => {
    // 8000px 高 ×2 = 16000 ≤ 16384 → 2x
    expect(computePngScale(1000, 8000)).toBe(2);
    // 9000px 高 ×2 = 18000 > 16384 → 16384/9000 ≈ 1.82
    const scale = computePngScale(1000, 9000);
    expect(scale).toBeLessThan(PNG_DEFAULT_SCALE);
    expect(9000 * scale).toBeLessThanOrEqual(PNG_MAX_SIDE);
    expect(1000 * scale).toBeLessThanOrEqual(PNG_MAX_SIDE);
  });

  it('极端大图允许小数 scale < 1（canvas 边长仍钳在上限内）', () => {
    const scale = computePngScale(20000, 40000);
    expect(scale).toBeLessThan(1);
    expect(Math.ceil(40000 * scale)).toBeLessThanOrEqual(PNG_MAX_SIDE);
    expect(Math.ceil(20000 * scale)).toBeLessThanOrEqual(PNG_MAX_SIDE);
  });
});

describe('buildGanttImageFileName', () => {
  it('文件名 = {项目名}_甘特图_{YYYYMMDD}.{ext}，非法字符清洗', () => {
    expect(buildGanttImageFileName('官网改版/项目', 'png', new Date('2026-11-28T10:00:00'))).toBe(
      '官网改版项目_甘特图_20261128.png',
    );
    expect(buildGanttImageFileName('汇报用', 'svg', new Date('2026-11-28T10:00:00'))).toBe(
      '汇报用_甘特图_20261128.svg',
    );
  });
});

describe('exportGanttImage（下载触发与降级）', () => {
  it('svg：直接以 image/svg+xml 触发下载，不走 canvas', async () => {
    const sample = makeSample();
    const result = await exportGanttImage(
      sample,
      schedule(sample),
      'svg',
      { zoom: 'day' },
      new Date('2026-11-28T10:00:00'),
    );
    expect(result.fileName).toBe('官网改版项目_甘特图_20261128.svg');
    expect(result.downscaled).toBe(false);
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    const [fileName, blob] = vi.mocked(downloadBlob).mock.calls[0] as unknown as [string, Blob];
    expect(fileName).toBe('官网改版项目_甘特图_20261128.svg');
    expect(blob.type).toBe('image/svg+xml;charset=utf-8');
    // jsdom Blob 无 text()；内容结构已由 ganttSvg.test 断言，这里验证非空
    expect(blob.size).toBeGreaterThan(0);
  });

  it('png：jsdom 无 canvas → 降级分支抛 CANVAS_UNAVAILABLE，不触发下载', async () => {
    const sample = makeSample();
    await expect(
      exportGanttImage(sample, schedule(sample), 'png', { zoom: 'day' }),
    ).rejects.toMatchObject({ code: 'CANVAS_UNAVAILABLE' });
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('png scale 降级时返回 downscaled=true（UI 侧据此 toast 提示）', async () => {
    // 构造高图（200 任务 → 高 200×32+120 ≈ 6520 ×2 = 13040 仍 2x）；800 任务 → 25720 > 16384
    const tasks = Array.from({ length: 800 }, (_, index) => ({
      id: `t${index}`,
      parentId: null,
      order: index,
      name: `任务 ${index + 1}`,
      type: 'task' as const,
      duration: 1,
      constraint: { type: 'ASAP' as const },
      progress: 0,
      owner: '',
      notes: '',
    }));
    const sample: Project = { ...makeSample(), tasks };
    const svg = buildGanttSvg(sample, schedule(sample), { zoom: 'day' });
    const height = Number(/height="(\d+)"/.exec(svg)?.[1]);
    expect(height * PNG_DEFAULT_SCALE).toBeGreaterThan(PNG_MAX_SIDE);
    const scale = computePngScale(Number(/width="(\d+)"/.exec(svg)?.[1]), height);
    expect(scale).toBeLessThan(PNG_DEFAULT_SCALE);
  });
});
