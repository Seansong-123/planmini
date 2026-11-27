/**
 * 依赖箭头路由测试（12.5 M4-3：四种依赖箭头端点按主文档 6.4 表）。
 */
import { describe, expect, it } from 'vitest';
import type { Dependency } from '@planmini/core';
import { computeLinkGeometries, type LinkEndpointBox, type LinkInput } from './linkRouting';

function box(startX: number, endX: number, midY: number, isCritical = false): LinkEndpointBox {
  return { startX, endX, midY, isCritical };
}

function dep(id: string, pred: string, succ: string, type: Dependency['type'] = 'FS'): Dependency {
  return { id, predecessorId: pred, successorId: succ, type, lag: 0 };
}

const FROM = box(100, 200, 16, true);
const TO = box(300, 400, 48, true);

function input(type: Dependency['type'], from = FROM, to = TO, id = 'd1'): LinkInput {
  return { dep: dep(id, from === FROM ? 'a' : 'x', to === TO ? 'b' : 'y', type), from, to };
}

describe('computeLinkGeometries 端点与折线', () => {
  it('FS：前驱右端 → 右出 16px → 垂直 → 进入后继左端', () => {
    const [g] = computeLinkGeometries([input('FS')], false);
    expect(g?.points).toBe('200,16 216,16 216,48 300,48');
  });

  it('SS：前驱左端出（左出 16px 镜像路由），进入后继左端', () => {
    const [g] = computeLinkGeometries([input('SS')], false);
    expect(g?.points).toBe('100,16 84,16 84,48 300,48');
  });

  it('FF：前驱右端出，从右侧进入后继右端（经中间通道绕行）', () => {
    const [g] = computeLinkGeometries([input('FF')], false);
    expect(g?.points).toBe('200,16 216,16 216,32 416,32 416,48 400,48');
  });

  it('SF：前驱左端出，从右侧进入后继右端', () => {
    const [g] = computeLinkGeometries([input('SF')], false);
    expect(g?.points).toBe('100,16 84,16 84,32 416,32 416,48 400,48');
  });

  it('同一前驱两条 FS 出边：第二条错开 4px', () => {
    const other = box(100, 200, 80);
    const geoms = computeLinkGeometries(
      [input('FS', FROM, TO, 'd1'), input('FS', FROM, other, 'd2')],
      false,
    );
    expect(geoms[0]?.points).toContain('200,16 216,16');
    expect(geoms[1]?.points).toContain('200,16 220,16');
  });

  it('同一行 FS 紧邻：水平直连', () => {
    const sameRow = box(300, 400, 16);
    const [g] = computeLinkGeometries([input('FS', FROM, sameRow, 'd3')], false);
    expect(g?.points).toBe('200,16 216,16 300,16');
  });

  it('后继早于前驱结束（FS 反向）：经中间通道绕行后从左侧进入', () => {
    const early = box(40, 90, 48);
    const [g] = computeLinkGeometries([input('FS', FROM, early, 'd4')], false);
    // x1 = 216 > x2 = 40 - 16 = 24 → 通道 y = 32
    expect(g?.points).toBe('200,16 216,16 216,32 24,32 24,48 40,48');
  });
});

describe('computeLinkGeometries 关键路径着色', () => {
  it('两端均关键 → critical；任一端非关键 → 普通', () => {
    const nonCritical = box(100, 200, 80, false);
    const geoms = computeLinkGeometries(
      [input('FS', FROM, TO, 'd1'), input('FS', FROM, nonCritical, 'd2')],
      true,
    );
    expect(geoms[0]?.critical).toBe(true);
    expect(geoms[1]?.critical).toBe(false);
  });

  it('关键路径开关关闭 → 全部普通', () => {
    const [g] = computeLinkGeometries([input('FS')], false);
    expect(g?.critical).toBe(false);
  });
});
