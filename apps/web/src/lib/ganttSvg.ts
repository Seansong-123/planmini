/**
 * 甘特图 SVG 导出（需求变更 6 / D-72）。
 *
 * 按 project/schedule 重排版生成独立 SVG 文档（全量任务行，非当前视口）：
 * 标题 + 图例 + 两级时间轴表头（复用 buildTimeline 纯函数）+ 非工作日/节假日阴影 +
 * 今日线 + 任务条/摘要括号/里程碑菱形/进度填充/条上任务名（窄条外移规则同 UI，
 * 需求 3）+ 依赖箭头（四类端点，两端均关键才红）+ flagged 橙★。
 * 所有样式以内联属性书写（无 <style>、无外部引用），系统字体栈；
 * 纯字符串拼接、不依赖 DOM，jsdom 可测。
 */
import type { Dependency, ISODate, Project, ScheduleResult, ScheduledTask } from '@planmini/core';
import { formatDateOnly, isWorkingDay, parseDateOnly } from '@planmini/core';
import {
  addCalendarDays,
  barRect,
  buildTimeline,
  dayWidthAt,
  milestoneCenterX,
  xForDate,
  type GanttTimeline,
} from '../components/gantt/timeline';
import {
  COLOR_BAR_CRITICAL,
  COLOR_BAR_NORMAL,
  COLOR_FLAG_STAR,
  COLOR_GRID_LINE,
  COLOR_GRID_LINE_MAJOR,
  COLOR_HOLIDAY,
  COLOR_LINK_CRITICAL,
  COLOR_LINK_NORMAL,
  COLOR_MILESTONE_NORMAL,
  COLOR_NON_WORKING,
  COLOR_PROGRESS_OVERLAY,
  COLOR_SUMMARY,
  COLOR_TODAY,
  GANTT_BAR_RADIUS,
  GANTT_MILESTONE_SIZE,
  GANTT_SUMMARY_HEIGHT,
  LINK_STROKE_WIDTH,
} from '../components/gantt/ganttConstants';
import type { GanttZoom } from './ganttZoom';

export interface GanttSvgExportOptions {
  /** 时间轴刻度语义沿用当前缩放级别（日/周/月/季） */
  zoom: GanttZoom;
  /** 左侧窄列渲染 WBS+任务名（默认 true，宽度自适应最长任务名，上限 260px） */
  includeTaskNames?: boolean;
  /** 注入「今天」（ISODate，缺省取系统当前日期）；D-73 导出轴永远并入今天，测试注入保证确定性 */
  today?: ISODate;
}

export const GANTT_SVG_FONT_FAMILY =
  "'PingFang SC', 'Microsoft YaHei', 'Hiragino Sans GB', sans-serif";
export const GANTT_SVG_NAME_COLUMN_MIN = 120;
export const GANTT_SVG_NAME_COLUMN_MAX = 260;
/** 条内名称最小宽度（约 3 个 11px 字符，与 GanttBar 的 UI 规则一致） */
const LABEL_INLINE_MIN_WIDTH = 36;
const ROW_HEIGHT = 32;
const HEADER_HEIGHT = 56;
const HEADER_TIER_HEIGHT = 28;
const MARGIN = 16;
const TITLE_HEIGHT = 48;
const BAR_TOP = (ROW_HEIGHT - 18) / 2;
const SUMMARY_TOP = (ROW_HEIGHT - GANTT_SUMMARY_HEIGHT) / 2;
const COLOR_EXTERNAL_LABEL = '#475569';
const COLOR_ROW_TEXT = '#334155';
/** 名字宽度估算：CJK 字符按 fontSize 全宽，其余按 0.6 倍宽 */
const CJK = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function textWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const char of text) width += CJK.test(char) ? fontSize : fontSize * 0.6;
  return width;
}

/** 按 px 宽度截断文本（超出补省略号；SVG 无自动 truncate） */
function truncateToWidth(text: string, maxWidth: number, fontSize: number): string {
  if (textWidth(text, fontSize) <= maxWidth) return text;
  let out = '';
  for (const char of text) {
    if (textWidth(out + char + '…', fontSize) > maxWidth) return `${out}…`;
    out += char;
  }
  return `${out}…`;
}

export function formatGanttRange(minStart: string, maxFinish: string): string {
  return `${minStart} → ${maxFinish}`;
}

/**
 * 导出日期范围（D-73）：min(最早开始, 今天) 前 1 天 → max(最晚完成, 今天) 后 1 天。
 * 今天永远落在轴范围内 → 今日线必画（D-72 旧口径不含今天，today 在项目周期外时今日线丢失）。
 */
export function ganttExportRange(
  project: Project,
  schedule: ScheduleResult,
  today: ISODate,
): { rangeStart: ISODate; rangeEnd: ISODate } {
  let min = project.startDate;
  let max = schedule.projectFinish || project.startDate;
  for (const task of schedule.tasks) {
    if (task.start < min) min = task.start;
    if (task.finish > max) max = task.finish;
  }
  if (today < min) min = today;
  if (today > max) max = today;
  return { rangeStart: addCalendarDays(min, -1), rangeEnd: addCalendarDays(max, 1) };
}

/** 左侧名称列宽：最长「WBS + 任务名」（含层级缩进）自适应，钳制 120–260px */
export function nameColumnWidth(tasks: ScheduledTask[]): number {
  let max = 0;
  for (const task of tasks) {
    const width = textWidth(`${task.wbs} ${task.name}`, 11) + task.level * 16 + 8;
    if (width > max) max = width;
  }
  return Math.round(Math.min(Math.max(max, GANTT_SVG_NAME_COLUMN_MIN), GANTT_SVG_NAME_COLUMN_MAX));
}

/** 图例（普通/关键/里程碑/摘要/★手动标记），形状按当前游标逐项定位 */
function renderLegend(x: number, y: number): string {
  const items: { draw: (px: number) => string; label: string; width: number }[] = [
    {
      draw: (px) =>
        `<rect x="${px}" y="${y - 5}" width="20" height="10" rx="3" fill="${COLOR_BAR_NORMAL}"/>`,
      label: '普通',
      width: 20,
    },
    {
      draw: (px) =>
        `<rect x="${px}" y="${y - 5}" width="20" height="10" rx="3" fill="${COLOR_BAR_CRITICAL}"/>`,
      label: '关键',
      width: 20,
    },
    {
      draw: (px) =>
        `<rect x="${px + 3}" y="${y - 9}" width="12" height="12" transform="rotate(45 ${px + 9} ${y - 3})" fill="${COLOR_MILESTONE_NORMAL}"/>`,
      label: '里程碑',
      width: 18,
    },
    {
      draw: (px) =>
        `<path d="M ${px} ${y - 5} H ${px + 20}" stroke="${COLOR_SUMMARY}" stroke-width="2"/><path d="M ${px} ${y - 5} l 4 5 M ${px + 20} ${y - 5} l -4 5" stroke="${COLOR_SUMMARY}" stroke-width="2"/>`,
      label: '摘要',
      width: 20,
    },
    {
      draw: (px) =>
        `<text x="${px + 5}" y="${y + 5}" font-size="12" fill="${COLOR_FLAG_STAR}">★</text>`,
      label: '手动标记',
      width: 14,
    },
  ];
  let cursor = x;
  const parts: string[] = [];
  for (const item of items) {
    parts.push(item.draw(cursor));
    cursor += item.width + 4;
    parts.push(
      `<text x="${cursor}" y="${y + 4}" font-size="11" fill="${COLOR_EXTERNAL_LABEL}">${esc(item.label)}</text>`,
    );
    cursor += textWidth(item.label, 11) + 14;
  }
  return parts.join('');
}

/** 两级时间轴表头（上层月/季、下层日/周，单元与标签语义同 UI 表头） */
function renderHeader(timeline: GanttTimeline, chartX: number, y: number): string {
  const tier = (
    cells: typeof timeline.upperUnits,
    tierY: number,
    height: number,
    borderColor: string,
    fontSize: number,
  ): string => {
    const parts: string[] = [
      `<rect x="${chartX}" y="${tierY}" width="${timeline.totalWidth}" height="${height}" fill="#F1F5F9"/>`,
    ];
    for (const cell of cells) {
      const x = chartX + cell.x;
      parts.push(
        `<rect x="${x}" y="${tierY}" width="${cell.width}" height="${height}" fill="none" stroke="${borderColor}" stroke-width="0.5"/>`,
      );
      if (cell.label) {
        const maxText = Math.max(cell.width - 4, 0);
        parts.push(
          `<text x="${x + 2}" y="${tierY + height / 2 + fontSize / 2 - 1}" font-size="${fontSize}" fill="#475569">${esc(truncateToWidth(cell.label, maxText, fontSize))}</text>`,
        );
      }
    }
    return parts.join('');
  };
  return (
    tier(timeline.upperUnits, y, HEADER_TIER_HEIGHT, COLOR_GRID_LINE_MAJOR, 12) +
    tier(
      timeline.lowerUnits,
      y + HEADER_TIER_HEIGHT,
      HEADER_HEIGHT - HEADER_TIER_HEIGHT,
      COLOR_GRID_LINE,
      10,
    )
  );
}

/** 非工作日/节假日阴影 + 横向行分隔线 */
function renderGrid(
  timeline: GanttTimeline,
  chartX: number,
  yRows: number,
  rowCount: number,
  calendar: Project['calendar'],
): string {
  const parts: string[] = [];
  for (let i = 0; i < timeline.dayCount; i++) {
    const date = addCalendarDays(timeline.axisStart, i);
    if (isWorkingDay(parseDateOnly(date), calendar)) continue;
    const width = dayWidthAt(timeline, i);
    const fill = calendar.holidays.includes(date) ? COLOR_HOLIDAY : COLOR_NON_WORKING;
    parts.push(
      `<rect x="${chartX + (timeline.dayOffsets[i] ?? 0)}" y="${yRows}" width="${width}" height="${rowCount * ROW_HEIGHT}" fill="${fill}"/>`,
    );
  }
  const gridHeight = rowCount * ROW_HEIGHT;
  for (let i = 1; i < rowCount; i++) {
    parts.push(
      `<line x1="${chartX}" y1="${yRows + i * ROW_HEIGHT}" x2="${chartX + timeline.totalWidth}" y2="${yRows + i * ROW_HEIGHT}" stroke="${COLOR_GRID_LINE}" stroke-width="0.5"/>`,
    );
  }
  parts.push(
    `<line x1="${chartX}" y1="${yRows}" x2="${chartX}" y2="${yRows + gridHeight}" stroke="${COLOR_GRID_LINE}" stroke-width="1"/>`,
  );
  return parts.join('');
}

/** 今日线（today 由调用方注入，D-73；在轴范围内才画）：红虚线 + 顶部「今天」标注 */
function renderToday(
  timeline: GanttTimeline,
  chartX: number,
  yRows: number,
  rowCount: number,
  today: ISODate,
): string {
  if (today < timeline.axisStart || today > timeline.axisEnd) return '';
  const index = dayIndexOf(timeline, today);
  const x = chartX + (timeline.dayOffsets[index] ?? 0) + dayWidthAt(timeline, index) / 2;
  return (
    `<line x1="${x}" y1="${yRows}" x2="${x}" y2="${yRows + rowCount * ROW_HEIGHT}" stroke="${COLOR_TODAY}" stroke-width="2" stroke-dasharray="4 3"/>` +
    `<text x="${x + 3}" y="${yRows + 10}" font-size="10" fill="${COLOR_TODAY}">今天</text>`
  );
}

function dayIndexOf(timeline: GanttTimeline, date: ISODate): number {
  const diff =
    (parseDateOnly(date).getTime() - parseDateOnly(timeline.axisStart).getTime()) / 86400000;
  return Math.min(Math.max(Math.round(diff), 0), timeline.dayCount - 1);
}

function renderTaskRow(
  task: ScheduledTask,
  timeline: GanttTimeline,
  chartX: number,
  yTop: number,
  showNames: boolean,
  nameColWidth: number,
): string {
  const parts: string[] = [`<g data-gantt-task-id="${esc(task.id)}">`];
  if (showNames) {
    const indent = task.level * 16;
    const label = truncateToWidth(`${task.wbs} ${task.name}`, nameColWidth - indent - 4, 11);
    parts.push(
      `<text x="${MARGIN + indent}" y="${yTop + ROW_HEIGHT / 2 + 4}" font-size="11" fill="${COLOR_ROW_TEXT}"${task.isSummary ? ' font-weight="600"' : ''}>${esc(label)}</text>`,
    );
  }
  if (task.isSummary) {
    const rect = barRect(timeline, task.start, task.finish);
    const x0 = chartX + rect.x;
    const x1 = x0 + Math.max(rect.width, 8);
    parts.push(
      `<path d="M ${x0} ${yTop + SUMMARY_TOP + 1} H ${x1}" stroke="${COLOR_SUMMARY}" stroke-width="2"/>` +
        `<path d="M ${x0} ${yTop + SUMMARY_TOP + 1} l 4 6 M ${x1} ${yTop + SUMMARY_TOP + 1} l -4 6" stroke="${COLOR_SUMMARY}" stroke-width="2"/>`,
    );
    return `${parts.join('')}</g>`;
  }
  if (task.type === 'milestone') {
    const cx = chartX + milestoneCenterX(timeline, task.start);
    const half = GANTT_MILESTONE_SIZE / 2;
    const fill = task.isCritical ? COLOR_BAR_CRITICAL : COLOR_MILESTONE_NORMAL;
    parts.push(
      `<rect x="${cx - half}" y="${yTop + BAR_TOP}" width="${GANTT_MILESTONE_SIZE}" height="${GANTT_MILESTONE_SIZE}" fill="${fill}" transform="rotate(45 ${cx} ${yTop + BAR_TOP + half})"/>`,
    );
    parts.push(
      `<text x="${cx + half + 4}" y="${yTop + BAR_TOP + 9}" font-size="11" fill="${COLOR_EXTERNAL_LABEL}">${esc(truncateToWidth(task.name, 160, 11))}</text>`,
    );
    if (task.flagged) {
      parts.push(
        `<text x="${cx - 5}" y="${yTop + BAR_TOP + 13}" font-size="12" fill="${COLOR_FLAG_STAR}">★</text>`,
      );
    }
    return `${parts.join('')}</g>`;
  }
  const rect = barRect(timeline, task.start, task.finish);
  const barX = chartX + rect.x;
  const barWidth = Math.max(rect.width, 2);
  const fill = task.isCritical ? COLOR_BAR_CRITICAL : COLOR_BAR_NORMAL;
  parts.push(
    `<rect x="${barX}" y="${yTop + BAR_TOP}" width="${barWidth}" height="18" rx="${GANTT_BAR_RADIUS}" fill="${fill}"/>`,
  );
  if (task.progress > 0) {
    parts.push(
      `<rect x="${barX}" y="${yTop + BAR_TOP}" width="${(barWidth * task.progress) / 100}" height="18" fill="${COLOR_PROGRESS_OVERLAY}" rx="${GANTT_BAR_RADIUS}"/>`,
    );
  }
  if (task.flagged) {
    parts.push(
      `<text x="${barX + 1}" y="${yTop + BAR_TOP + 12}" font-size="11" fill="${COLOR_FLAG_STAR}">★</text>`,
    );
  }
  const inline = barWidth >= LABEL_INLINE_MIN_WIDTH;
  const maxWidth = inline ? barWidth - 8 : 160;
  const label = truncateToWidth(task.name, maxWidth, 11);
  if (inline) {
    parts.push(
      `<text x="${barX + 6}" y="${yTop + BAR_TOP + 13}" font-size="11" fill="#ffffff">${esc(label)}</text>`,
    );
  } else {
    parts.push(
      `<text x="${barX + barWidth + 4}" y="${yTop + BAR_TOP + 13}" font-size="11" fill="${COLOR_EXTERNAL_LABEL}">${esc(label)}</text>`,
    );
  }
  return `${parts.join('')}</g>`;
}

/** 依赖箭头：四类端点的正交折线（两端均关键才红）；marker-end 三角箭头 */
function renderDependencies(
  dependencies: Dependency[],
  byId: Map<string, ScheduledTask>,
  timeline: GanttTimeline,
  chartX: number,
  yRows: number,
  rowByTaskId: Map<string, number>,
): string {
  const point = (
    task: ScheduledTask,
    kind: 'start' | 'finish',
  ): { x: number; y: number } | null => {
    const row = rowByTaskId.get(task.id);
    if (row === undefined) return null;
    const y = yRows + row * ROW_HEIGHT + ROW_HEIGHT / 2;
    const x =
      chartX +
      (kind === 'start'
        ? xForDate(timeline, task.start)
        : xForDate(timeline, task.finish) +
          dayWidthAt(timeline, Math.min(dayIndexOf(timeline, task.finish), timeline.dayCount - 1)));
    return { x, y };
  };
  const parts: string[] = [];
  for (const dep of dependencies) {
    const pred = byId.get(dep.predecessorId);
    const succ = byId.get(dep.successorId);
    if (!pred || !succ) continue;
    const from = point(pred, dep.type === 'SS' || dep.type === 'SF' ? 'start' : 'finish');
    const to = point(succ, dep.type === 'FS' || dep.type === 'SS' ? 'start' : 'finish');
    if (!from || !to) continue;
    const critical = pred.isCritical && succ.isCritical;
    const color = critical ? COLOR_LINK_CRITICAL : COLOR_LINK_NORMAL;
    const gap = dep.type === 'FS' || dep.type === 'SS' ? -8 : 8;
    const mid = Math.max(to.x + gap, from.x + (gap < 0 ? 4 : -4));
    const path = `M ${from.x} ${from.y} H ${mid} V ${to.y} H ${to.x}`;
    const marker = critical ? 'gantt-arrow-critical' : 'gantt-arrow';
    parts.push(
      `<path d="${path}" stroke="${color}" stroke-width="${LINK_STROKE_WIDTH}" fill="none" marker-end="url(#${marker})"/>`,
    );
  }
  return parts.join('');
}

/** 生成独立 SVG 文档字符串（全量任务行；schedule 失败或无任务时抛错） */
export function buildGanttSvg(
  project: Project,
  schedule: ScheduleResult,
  options: GanttSvgExportOptions,
): string {
  if (!schedule.ok) {
    throw new Error('项目排期未通过校验，无法导出甘特图');
  }
  if (schedule.tasks.length === 0) {
    throw new Error('项目没有任务，无法导出甘特图');
  }
  const includeTaskNames = options.includeTaskNames ?? true;
  const today = options.today ?? formatDateOnly(new Date());
  const { rangeStart, rangeEnd } = ganttExportRange(project, schedule, today);
  const timeline = buildTimeline(rangeStart, rangeEnd, options.zoom);
  const nameCol = includeTaskNames ? nameColumnWidth(schedule.tasks) : 0;
  const chartX = MARGIN + nameCol + (includeTaskNames ? 8 : 0);
  const width = Math.ceil(chartX + timeline.totalWidth + MARGIN);
  const yHeader = MARGIN + TITLE_HEIGHT;
  const yRows = yHeader + HEADER_HEIGHT;
  const rowCount = schedule.tasks.length;
  const height = Math.ceil(yRows + rowCount * ROW_HEIGHT + MARGIN);

  const rowByTaskId = new Map(schedule.tasks.map((task, index) => [task.id, index] as const));
  const byId = new Map(schedule.tasks.map((task) => [task.id, task] as const));

  const rows = schedule.tasks
    .map((task, index) =>
      renderTaskRow(task, timeline, chartX, yRows + index * ROW_HEIGHT, includeTaskNames, nameCol),
    )
    .join('');
  const deps = renderDependencies(project.dependencies, byId, timeline, chartX, yRows, rowByTaskId);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${GANTT_SVG_FONT_FAMILY}" data-range="${rangeStart}..${rangeEnd}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`,
    `<text x="${MARGIN}" y="${MARGIN + 16}" font-size="16" font-weight="700" fill="#0f172a">${esc(project.name)}</text>`,
    `<text x="${MARGIN + textWidth(project.name, 16) + 12}" y="${MARGIN + 16}" font-size="12" fill="${COLOR_EXTERNAL_LABEL}">${esc(formatGanttRange(schedule.projectStart, schedule.projectFinish))}</text>`,
    renderLegend(MARGIN, MARGIN + 34),
    renderHeader(timeline, chartX, yHeader),
    renderGrid(timeline, chartX, yRows, rowCount, project.calendar),
    rows,
    deps,
    renderToday(timeline, chartX, yRows, rowCount, today),
    `<defs><marker id="gantt-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M 0 0 L 6 3 L 0 6 z" fill="${COLOR_LINK_NORMAL}"/></marker><marker id="gantt-arrow-critical" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M 0 0 L 6 3 L 0 6 z" fill="${COLOR_LINK_CRITICAL}"/></marker></defs>`,
    '</svg>',
  ].join('');
}
