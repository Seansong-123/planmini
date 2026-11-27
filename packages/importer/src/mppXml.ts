/**
 * MS Project XML（.xml）解析（docs/本地文件导入方案.md 第 3 节字段映射）。
 *
 * 用浏览器原生 DOMParser，无第三方 XML 库；纯函数输出 ImportResult。
 * 关键映射：
 * - UID → sourceKey；OutlineLevel → 父子栈（1 级为根）；
 * - Milestone → type=milestone（工期 0）；Summary → 摘要（工期/依赖由子任务汇总）；
 * - Duration ISO8601（PT..H..M..S）→ 按 hoursPerDay 折算工作日，不能整除四舍五入并警告；
 * - ConstraintType 0..7 → ASAP/SNET/MSO/FNET，其余映射并警告；
 * - PredecessorLink Type 0..3 → FF/FS/SF/SS；LinkLag 为十分之一分钟，折算工作日；
 * - Calendar/WeekDays DayType 1..7（周日..周六）→ workdays；Exceptions → holidays。
 */
import type { ConstraintType, DependencyType, ISODate, Task } from '@planmini/core';
import type { ImportDependency, ImportResult, ImportTask, ImportWarning } from './importReport';
import { newId } from './id';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}/;

export interface MppXmlParseOptions {
  /** 折算工作日的每日工时（XML 不含工时信息），默认 8 */
  hoursPerDay?: number;
}

interface XmlLike {
  localName: string;
  textContent: string | null;
  children: XmlLike[];
}

function toXmlLike(element: Element): XmlLike {
  return {
    localName: element.localName,
    textContent: element.textContent,
    children: Array.from(element.children).map(toXmlLike),
  };
}

function childrenByName(parent: XmlLike, name: string): XmlLike[] {
  return parent.children.filter((child) => child.localName === name);
}

function firstChild(parent: XmlLike, name: string): XmlLike | undefined {
  return childrenByName(parent, name)[0];
}

function textOf(parent: XmlLike, name: string): string {
  return (firstChild(parent, name)?.textContent ?? '').trim();
}

function parseIsoDateText(value: string): ISODate | undefined {
  if (!ISO_DATE_PATTERN.test(value)) return undefined;
  return value.slice(0, 10);
}

function pushWarning(warnings: ImportWarning[], warning: ImportWarning): void {
  warnings.push(warning);
}

/** ISO8601 时长（PT..H..M..S）→ 工作日（四舍五入，不能整除时警告） */
function parseDurationWorkdays(
  text: string,
  hoursPerDay: number,
  source: string,
  warnings: ImportWarning[],
): number {
  const match = /^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(text);
  if (!match) {
    pushWarning(warnings, {
      code: 'DURATION_ROUNDED',
      message: `工期格式无法解析（${text}），按 0 处理`,
      source,
    });
    return 0;
  }
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = match[2] ? Number(match[2]) : 0;
  const seconds = match[3] ? Number(match[3]) : 0;
  const totalHours = hours + minutes / 60 + seconds / 3600;
  const exact = totalHours / hoursPerDay;
  const rounded = Math.round(exact);
  if (Math.abs(exact - rounded) > 1e-9) {
    pushWarning(warnings, {
      code: 'DURATION_ROUNDED',
      message: `工期 ${text} 折算 ${exact.toFixed(2)} 个工作日，已四舍五入为 ${rounded}`,
      source,
    });
  }
  return Math.max(0, rounded);
}

/** MSPDI ConstraintType 0..7 映射 */
function mapConstraintType(
  code: number,
  date: ISODate | undefined,
  source: string,
  warnings: ImportWarning[],
): Task['constraint'] {
  const direct: Record<number, ConstraintType> = { 0: 'ASAP', 2: 'SNET', 4: 'FNET', 6: 'MSO' };
  const fallback: Record<number, ConstraintType> = { 1: 'ASAP', 3: 'SNET', 5: 'SNET', 7: 'ASAP' };
  const label: Record<number, string> = {
    1: 'ALAP（越晚越好）',
    3: 'SNLT（开始不晚于）',
    5: 'FNLT（完成不晚于）',
    7: 'MFO（必须完成于）',
  };
  const directType = direct[code];
  if (directType) {
    return date ? { type: directType, date } : { type: directType };
  }
  const fallbackType = fallback[code] ?? 'ASAP';
  if (label[code]) {
    pushWarning(warnings, {
      code: 'CONSTRAINT_MAPPED',
      message: `约束类型 ${label[code]} 不受支持，已映射为 ${fallbackType}`,
      source,
    });
  }
  return date ? { type: fallbackType, date } : { type: fallbackType };
}

/** MSPDI PredecessorLink Type 0..3：0=FF 1=FS 2=SF 3=SS */
function mapDependencyType(
  code: number,
  source: string,
  warnings: ImportWarning[],
): DependencyType {
  const mapping: Record<number, DependencyType> = { 0: 'FF', 1: 'FS', 2: 'SF', 3: 'SS' };
  const type = mapping[code];
  if (!type) {
    pushWarning(warnings, {
      code: 'DEPENDENCY_SKIPPED',
      message: `依赖类型代码 ${code} 无法识别，该依赖已跳过`,
      source,
    });
    return 'FS';
  }
  return type;
}

/** LinkLag：十分之一分钟 → 工作日（四舍五入，非整除时警告） */
function mapLag(
  linkLag: number,
  hoursPerDay: number,
  source: string,
  warnings: ImportWarning[],
): number {
  if (linkLag === 0) return 0;
  const minutes = linkLag / 10;
  const exact = minutes / (hoursPerDay * 60);
  const rounded = Math.round(exact);
  if (Math.abs(exact - rounded) > 1e-9) {
    pushWarning(warnings, {
      code: 'LAG_SKIPPED',
      message: `滞后量 ${linkLag} 折算 ${exact.toFixed(2)} 个工作日，已四舍五入为 ${rounded}`,
      source,
    });
  }
  return rounded;
}

export function parseMppXml(xmlText: string, options: MppXmlParseOptions = {}): ImportResult {
  const warnings: ImportWarning[] = [];
  const errors: ImportWarning[] = [];
  const ignored: string[] = [
    '资源、成本、基线、自定义字段（不在 MVP 范围）',
    'WBS 编码（由 PlanMini 自动重新编号）',
  ];
  const hoursPerDay = options.hoursPerDay ?? 8;

  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const parseError = doc.getElementsByTagName('parsererror')[0];
  if (parseError) {
    return {
      ok: false,
      errors: [{ code: 'FILE_CORRUPT', message: 'XML 文件格式损坏，无法解析（DOMParser 报错）' }],
      projectName: '未命名项目',
      tasks: [],
      dependencies: [],
      warnings,
      ignored,
    };
  }
  const root = toXmlLike(doc.documentElement);
  if (root.localName !== 'Project') {
    return {
      ok: false,
      errors: [
        {
          code: 'FILE_CORRUPT',
          message: `这不是 MS Project XML 文件（根节点为 ${root.localName}）`,
        },
      ],
      projectName: '未命名项目',
      tasks: [],
      dependencies: [],
      warnings,
      ignored,
    };
  }
  const projectName = textOf(root, 'Name') || '未命名项目';
  const startDate = parseIsoDateText(textOf(root, 'StartDate'));
  const calendar = parseCalendar(root, warnings);

  const tasks: ImportTask[] = [];
  const dependencies: ImportDependency[] = [];
  const tasksNode = firstChild(root, 'Tasks');
  parseTasks(
    tasksNode ? childrenByName(tasksNode, 'Task') : [],
    hoursPerDay,
    tasks,
    dependencies,
    warnings,
  );

  return {
    ok: errors.length === 0,
    errors,
    projectName,
    startDate,
    tasks,
    dependencies,
    calendar,
    warnings,
    ignored,
  };
}

function parseCalendar(root: XmlLike, warnings: ImportWarning[]): ImportResult['calendar'] {
  const calendars = firstChild(root, 'Calendars');
  const calendar = calendars ? firstChild(calendars, 'Calendar') : undefined;
  if (!calendar) return undefined;
  const workdays: number[] = [];
  const weekDays = firstChild(calendar, 'WeekDays');
  if (weekDays) {
    for (const weekDay of childrenByName(weekDays, 'WeekDay')) {
      const dayType = Number(textOf(weekDay, 'DayType'));
      const dayWorking = textOf(weekDay, 'DayWorking');
      // DayType 1=周日 … 7=周六 → PlanMini 索引 = DayType - 1
      if (dayType >= 1 && dayType <= 7 && dayWorking === '1') {
        workdays.push(dayType - 1);
      }
    }
  }
  const holidays: ISODate[] = [];
  const exceptions = firstChild(calendar, 'Exceptions');
  if (exceptions) {
    for (const exception of childrenByName(exceptions, 'Exception')) {
      const period = firstChild(exception, 'TimePeriod');
      if (!period) continue;
      const from = parseIsoDateText(textOf(period, 'From'));
      const to = parseIsoDateText(textOf(period, 'To'));
      if (!from || !to) continue;
      for (let i = 0; i < 3650 && addDays(from, i) <= to; i++) {
        const current = addDays(from, i);
        if (!holidays.includes(current)) holidays.push(current);
      }
    }
  }
  if (workdays.length === 0) {
    pushWarning(warnings, {
      code: 'CALENDAR_FALLBACK',
      message: 'XML 日历未提供有效工作日，使用默认周一至周五',
    });
    return { holidays };
  }
  return { workdays, holidays };
}

/** 日期 +n 天（YYYY-MM-DD 字符串运算，不经 Date 解析） */
function addDays(iso: ISODate, n: number): ISODate {
  const parts = iso.split('-').map(Number);
  const year = parts[0] ?? 1970;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  const date = new Date(year, month - 1, day + n, 12);
  const pad = (v: number): string => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseTasks(
  taskNodes: XmlLike[],
  hoursPerDay: number,
  tasks: ImportTask[],
  dependencies: ImportDependency[],
  warnings: ImportWarning[],
): void {
  // 父子栈：stack[level-1] = 当前层最近一个 sourceKey
  const stack: (string | null)[] = [];
  let autoUid = 0;
  for (const node of taskNodes) {
    const outlineLevel = Number(textOf(node, 'OutlineLevel') || '1');
    if (outlineLevel === 0) continue; // 项目壳任务
    const uid = textOf(node, 'UID') || `auto_${++autoUid}`;
    const name = textOf(node, 'Name');
    const source = `WBS ${textOf(node, 'WBS') || uid}`;
    parseOneTask(
      node,
      uid,
      name,
      outlineLevel,
      stack,
      hoursPerDay,
      source,
      tasks,
      dependencies,
      warnings,
    );
  }
}

function parseOneTask(
  node: XmlLike,
  uid: string,
  name: string,
  outlineLevel: number,
  stack: (string | null)[],
  hoursPerDay: number,
  source: string,
  tasks: ImportTask[],
  dependencies: ImportDependency[],
  warnings: ImportWarning[],
): void {
  const isMilestone = textOf(node, 'Milestone') === '1';
  const durationText = textOf(node, 'Duration');
  const duration = isMilestone
    ? 0
    : parseDurationWorkdays(durationText || 'PT0H0M0S', hoursPerDay, source, warnings);
  const parentId = outlineLevel > 1 ? (stack[outlineLevel - 2] ?? null) : null;
  if (outlineLevel > 1 && stack[outlineLevel - 2] === undefined) {
    pushWarning(warnings, {
      code: 'STRUCTURE_WARNING',
      message: `大纲层级跳跃（${outlineLevel} 级缺少父级），已按根级处理`,
      source,
    });
  }
  const taskName = name || '未命名任务';
  if (!name) {
    pushWarning(warnings, {
      code: 'NAME_EMPTY',
      message: '任务名称为空，已补「未命名任务」',
      source,
    });
  }
  const isSummary = textOf(node, 'Summary') === '1';
  let progress = Math.round(Number(textOf(node, 'PercentComplete') || '0'));
  if (!Number.isFinite(progress)) progress = 0;
  progress = Math.min(100, Math.max(0, progress));

  const task: ImportTask = {
    sourceKey: uid,
    id: newId(),
    parentId,
    order: tasks.filter((t) => t.parentId === parentId).length,
    name: taskName,
    type: isMilestone ? 'milestone' : 'task',
    duration: isSummary ? 0 : duration,
    constraint: mapConstraintType(
      Number(textOf(node, 'ConstraintType') || '0'),
      parseIsoDateText(textOf(node, 'ConstraintDate')),
      source,
      warnings,
    ),
    progress,
    owner: '',
    notes: '',
    importedStart: parseIsoDateText(textOf(node, 'Start')),
    importedFinish: parseIsoDateText(textOf(node, 'Finish')),
  };
  tasks.push(task);
  stack[outlineLevel - 1] = uid;
  stack.length = outlineLevel;

  if (isSummary) {
    if (durationText && duration > 0) {
      pushWarning(warnings, {
        code: 'SUMMARY_IGNORED',
        message: `摘要任务「${taskName}」的工期由子任务汇总，导入时忽略`,
        source,
      });
    }
    return;
  }
  for (const link of childrenByName(node, 'PredecessorLink')) {
    const predecessorUid = textOf(link, 'PredecessorUID');
    if (!predecessorUid) continue;
    dependencies.push({
      predecessorKey: predecessorUid,
      successorKey: uid,
      type: mapDependencyType(Number(textOf(link, 'Type') || '1'), source, warnings),
      lag: mapLag(Number(textOf(link, 'LinkLag') || '0'), hoursPerDay, source, warnings),
    });
  }
}
