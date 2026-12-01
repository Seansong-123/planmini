/**
 * PlanMini 项目文件（.planmini.json）导入/导出（主文档 3.5）。
 *
 * 导入规则：
 * 1. 校验 format === 'planmini' 且 formatVersion <= 1；
 * 2. 校验 project.schemaVersion === 1；
 * 3. 重新分配所有 id（含任务/依赖）并重建依赖引用；引用缺失的依赖沿用既有
 *    行为静默丢弃（有测试钉住）；
 * 4. 依赖图语义校验（D-85）：成环 / 摘要端点 / 自依赖 / 重复在写入前整体
 *    拒绝——与 core validateProject 同口径，统一走 dependencyOps；
 * 5. 导入为新项目，不覆盖现有项目。
 */
import type {
  CustomColumn,
  CustomColumnType,
  Dependency,
  ISODate,
  Project,
  Task,
} from '@planmini/core';
import { validateDependencyGraph } from './dependencyOps';
import { newId } from './id';

export interface PlanMiniFile {
  format: 'planmini';
  formatVersion: 1;
  exportedAt: string;
  project: Project;
}

export type ProjectFileErrorCode =
  'BAD_JSON' | 'BAD_FORMAT' | 'BAD_FORMAT_VERSION' | 'BAD_SCHEMA_VERSION' | 'BAD_STRUCTURE';

export class ProjectFileError extends Error {
  readonly code: ProjectFileErrorCode;

  constructor(code: ProjectFileErrorCode, message: string) {
    super(message);
    this.name = 'ProjectFileError';
    this.code = code;
  }
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function buildProjectFile(project: Project): PlanMiniFile {
  return {
    format: 'planmini',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    project: structuredClone(project),
  };
}

export function serializeProjectFile(project: Project): string {
  return JSON.stringify(buildProjectFile(project), null, 2);
}

function fail(code: ProjectFileErrorCode, message: string): never {
  throw new ProjectFileError(code, message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertString(value: unknown, field: string): string {
  if (typeof value !== 'string') fail('BAD_STRUCTURE', `字段 ${field} 必须为字符串`);
  return value;
}

function assertNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || Number.isNaN(value))
    fail('BAD_STRUCTURE', `字段 ${field} 必须为数字`);
  return value;
}

function assertIsoDate(value: unknown, field: string): ISODate {
  const text = assertString(value, field);
  if (!ISO_DATE_PATTERN.test(text)) fail('BAD_STRUCTURE', `字段 ${field} 必须为 YYYY-MM-DD 日期`);
  return text;
}

function checkCalendar(value: unknown): Project['calendar'] {
  if (!isRecord(value)) fail('BAD_STRUCTURE', '字段 calendar 必须为对象');
  const workdays = value['workdays'];
  if (
    !Array.isArray(workdays) ||
    workdays.length === 0 ||
    workdays.some((d) => typeof d !== 'number')
  ) {
    fail('BAD_STRUCTURE', '字段 calendar.workdays 必须为非空数字数组');
  }
  const holidays = value['holidays'];
  if (!Array.isArray(holidays) || holidays.some((d) => typeof d !== 'string')) {
    fail('BAD_STRUCTURE', '字段 calendar.holidays 必须为字符串数组');
  }
  return {
    workdays: workdays as number[],
    holidays: holidays as string[],
    hoursPerDay: assertNumber(value['hoursPerDay'], 'calendar.hoursPerDay'),
  };
}

function checkTask(value: unknown): Task {
  if (!isRecord(value)) fail('BAD_STRUCTURE', 'tasks 元素必须为对象');
  const constraint = value['constraint'];
  if (!isRecord(constraint) || typeof constraint['type'] !== 'string') {
    fail('BAD_STRUCTURE', '任务缺少 constraint.type');
  }
  const type = assertString(value['type'], 'task.type');
  if (type !== 'task' && type !== 'milestone') {
    fail('BAD_STRUCTURE', `task.type 非法：${type}`);
  }
  const constraintType = constraint['type'] as Task['constraint']['type'];
  const constraintDate = constraint['date'];
  const customFields = checkCustomFields(value['customFields']);
  return {
    id: assertString(value['id'], 'task.id'),
    parentId: value['parentId'] === null ? null : assertString(value['parentId'], 'task.parentId'),
    order: assertNumber(value['order'], 'task.order'),
    name: assertString(value['name'], 'task.name'),
    type,
    duration: assertNumber(value['duration'], 'task.duration'),
    constraint:
      typeof constraintDate === 'string'
        ? { type: constraintType, date: constraintDate as ISODate }
        : { type: constraintType },
    progress: assertNumber(value['progress'], 'task.progress'),
    owner: assertString(value['owner'] ?? '', 'task.owner'),
    notes: assertString(value['notes'] ?? '', 'task.notes'),
    // flagged 为可选字段（D-68）：存在才透传，旧 JSON 无该字段视为 false
    ...(value['flagged'] === true ? { flagged: true } : {}),
    // customFields 为可选字段（D-86）：存在才透传（键 = 自定义列 id，值统一字符串）
    ...(customFields !== undefined ? { customFields } : {}),
  };
}

/** 自定义列值映射（D-86）：对象且值均为字符串；缺省字段返回 undefined */
function checkCustomFields(value: unknown): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) fail('BAD_STRUCTURE', 'task.customFields 必须为对象');
  const fields: Record<string, string> = {};
  for (const [key, fieldValue] of Object.entries(value)) {
    if (typeof fieldValue !== 'string') {
      fail('BAD_STRUCTURE', `task.customFields.${key} 必须为字符串`);
    }
    fields[key] = fieldValue;
  }
  return fields;
}

/** 自定义列定义（D-86）：数组，元素含 id/label/type；缺省返回 undefined */
function checkCustomColumns(value: unknown): CustomColumn[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) fail('BAD_STRUCTURE', 'customColumns 必须为数组');
  return value.map((item, index) => {
    if (!isRecord(item)) fail('BAD_STRUCTURE', `customColumns[${index}] 必须为对象`);
    const type = assertString(item['type'], `customColumns[${index}].type`);
    if (type !== 'text' && type !== 'date' && type !== 'number') {
      fail('BAD_STRUCTURE', `customColumns[${index}].type 非法：${type}`);
    }
    return {
      id: assertString(item['id'], `customColumns[${index}].id`),
      label: assertString(item['label'], `customColumns[${index}].label`),
      type: type as CustomColumnType,
    };
  });
}

function checkDependency(value: unknown): Dependency {
  if (!isRecord(value)) fail('BAD_STRUCTURE', 'dependencies 元素必须为对象');
  const type = assertString(value['type'], 'dependency.type');
  if (type !== 'FS' && type !== 'SS' && type !== 'FF' && type !== 'SF') {
    fail('BAD_STRUCTURE', `dependency.type 非法：${type}`);
  }
  return {
    id: assertString(value['id'], 'dependency.id'),
    predecessorId: assertString(value['predecessorId'], 'dependency.predecessorId'),
    successorId: assertString(value['successorId'], 'dependency.successorId'),
    type,
    lag: assertNumber(value['lag'] ?? 0, 'dependency.lag'),
  };
}

function checkProjectShape(value: unknown): Project {
  if (!isRecord(value)) fail('BAD_STRUCTURE', 'project 必须为对象');
  if (value['schemaVersion'] !== 1) fail('BAD_SCHEMA_VERSION', 'project.schemaVersion 必须为 1');
  if (!Array.isArray(value['tasks'])) fail('BAD_STRUCTURE', '缺少 tasks 数组');
  if (!Array.isArray(value['dependencies'])) fail('BAD_STRUCTURE', '缺少 dependencies 数组');
  const customColumns = checkCustomColumns(value['customColumns']);
  return {
    schemaVersion: 1,
    id: assertString(value['id'], 'project.id'),
    name: assertString(value['name'], 'project.name'),
    startDate: assertIsoDate(value['startDate'], 'project.startDate'),
    calendar: checkCalendar(value['calendar']),
    tasks: (value['tasks'] as unknown[]).map(checkTask),
    dependencies: (value['dependencies'] as unknown[]).map(checkDependency),
    // customColumns 为可选字段（D-86）：存在才透传，旧 JSON 无该字段保持 undefined
    ...(customColumns !== undefined ? { customColumns } : {}),
    createdAt: assertString(value['createdAt'] ?? '', 'project.createdAt'),
    updatedAt: assertString(value['updatedAt'] ?? '', 'project.updatedAt'),
  };
}

/**
 * 解析并校验 .planmini.json 文本；通过后重分配全部 ID。
 */
export function parseProjectFile(text: string): Project {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    fail('BAD_JSON', '文件不是合法的 JSON');
  }
  if (!isRecord(parsed)) fail('BAD_FORMAT', '文件结构不是 PlanMini 项目文件');
  if (parsed['format'] !== 'planmini') fail('BAD_FORMAT', 'format 必须为 planmini');
  const formatVersion = parsed['formatVersion'];
  if (typeof formatVersion !== 'number' || formatVersion < 1 || formatVersion > 1) {
    fail('BAD_FORMAT_VERSION', `不支持的 formatVersion：${String(formatVersion)}（仅支持 1）`);
  }
  const project = checkProjectShape(parsed['project']);
  // 重分配 ID（引用缺失的依赖在此静默丢弃——既有行为，测试钉住）
  const normalized = reassignProjectIds(project);
  // D-85：坏依赖（环/摘要端点/自依赖/重复）在写入前整体拒绝
  const dependencyError = validateDependencyGraph(normalized.tasks, normalized.dependencies);
  if (dependencyError) fail('BAD_STRUCTURE', dependencyError);
  return normalized;
}

/** 重新分配项目/任务/依赖全部 ID，并重建父子与依赖引用 */
export function reassignProjectIds(project: Project): Project {
  const idMap = new Map<string, string>();
  for (const task of project.tasks) {
    idMap.set(task.id, newId());
  }
  const tasks: Task[] = project.tasks.map((task) => ({
    ...task,
    id: idMap.get(task.id) ?? newId(),
    parentId: task.parentId === null ? null : (idMap.get(task.parentId) ?? null),
  }));
  const dependencies: Dependency[] = project.dependencies
    .filter((dep) => idMap.has(dep.predecessorId) && idMap.has(dep.successorId))
    .map((dep) => ({
      ...dep,
      id: newId(),
      predecessorId: idMap.get(dep.predecessorId) ?? dep.predecessorId,
      successorId: idMap.get(dep.successorId) ?? dep.successorId,
    }));
  return { ...project, id: newId(), tasks, dependencies };
}
