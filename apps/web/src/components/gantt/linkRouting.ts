/**
 * 依赖箭头正交路由（主文档 6.4 / 12.5 M4-3）。
 *
 * 端点按依赖类型：
 * | 类型 | 起点             | 终点             |
 * | FS   | 前驱右端中点     | 后继左端中点     |
 * | SS   | 前驱左端中点     | 后继左端中点     |
 * | FF   | 前驱右端中点     | 后继右端中点     |
 * | SF   | 前驱左端中点     | 后继右端中点     |
 *
 * 路径：右出 → 水平 16px → 垂直 → 水平进入；同一前驱同侧多条出边按 4px 错开；
 * 退出通道与进入通道冲突时经过两行中间的通道绕行（MVP 不做全局避让）。
 */
import type { Dependency, DependencyType } from '@planmini/core';
import { LINK_EXIT_GAP, LINK_OVERLAP_OFFSET } from './ganttConstants';

export interface LinkEndpointBox {
  /** 任务条左缘 x（里程碑为菱形中心） */
  startX: number;
  /** 任务条右缘 x（里程碑为菱形中心） */
  endX: number;
  /** 行中心 y */
  midY: number;
  isCritical: boolean;
}

export interface LinkInput {
  dep: Dependency;
  from: LinkEndpointBox;
  to: LinkEndpointBox;
}

export interface LinkGeometry {
  id: string;
  /** SVG polyline points 字符串 */
  points: string;
  critical: boolean;
}

interface Pt {
  x: number;
  y: number;
}

/** FS/FF 从右端出，SS/SF 从左端出（主文档 6.4 表） */
function exitIsRight(type: DependencyType): boolean {
  return type === 'FS' || type === 'FF';
}

/** FS/SS 从左端进入后继，FF/SF 从右端进入 */
function enterFromLeft(type: DependencyType): boolean {
  return type === 'FS' || type === 'SS';
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function routeOrthogonal(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  exitRight: boolean,
  entryFromLeft: boolean,
  overlap: number,
): Pt[] {
  const dir = exitRight ? 1 : -1;
  const x1 = sx + dir * (LINK_EXIT_GAP + overlap);
  const points: Pt[] = [
    { x: sx, y: sy },
    { x: x1, y: sy },
  ];
  if (sy === ey) {
    // 同一行：水平直连（前驱与后继紧邻的标准场景）
    points.push({ x: ex, y: ey });
    return points;
  }
  const x2 = ex + (entryFromLeft ? -LINK_EXIT_GAP : LINK_EXIT_GAP);
  const sameSide = entryFromLeft ? x1 <= x2 : x1 >= x2;
  if (sameSide) {
    points.push({ x: x1, y: ey });
  } else {
    const midY = (sy + ey) / 2;
    points.push({ x: x1, y: midY }, { x: x2, y: midY }, { x: x2, y: ey });
  }
  points.push({ x: ex, y: ey });
  return points;
}

/** 计算多条依赖的正交折线；同前驱同侧出边依次错开 4px */
export function computeLinkGeometries(
  links: LinkInput[],
  criticalVisible: boolean,
): LinkGeometry[] {
  const counters = new Map<string, number>();
  return links.map((link) => {
    const exitRight = exitIsRight(link.dep.type);
    const entryLeft = enterFromLeft(link.dep.type);
    const key = `${link.dep.predecessorId}-${exitRight ? 'R' : 'L'}`;
    const overlap = (counters.get(key) ?? 0) * LINK_OVERLAP_OFFSET;
    counters.set(key, (counters.get(key) ?? 0) + 1);

    const sx = exitRight ? link.from.endX : link.from.startX;
    const sy = link.from.midY;
    const ex = entryLeft ? link.to.startX : link.to.endX;
    const ey = link.to.midY;
    const pts = routeOrthogonal(sx, sy, ex, ey, exitRight, entryLeft, overlap);
    return {
      id: link.dep.id,
      points: pts.map((p) => `${round(p.x)},${round(p.y)}`).join(' '),
      critical: criticalVisible && link.from.isCritical && link.to.isCritical,
    };
  });
}
