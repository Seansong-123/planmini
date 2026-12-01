/**
 * 领域模型类型定义。
 *
 * 本文件与《技术方案与Agent交接文档》3.4 节的 TypeScript 定义逐字一致
 * （仅补充注释，不改字段名与类型）。所有日期均为 YYYY-MM-DD 字符串；
 * 所有 ID 使用 nanoid(10)。
 */

export type ISODate = string; // 'YYYY-MM-DD'
export type TaskType = 'task' | 'milestone';
export type DependencyType = 'FS' | 'SS' | 'FF' | 'SF';
export type ConstraintType = 'ASAP' | 'SNET' | 'MSO' | 'FNET';

/** 自定义列值类型（需求变更 17 / D-86）：文本 / 日期（YYYY-MM-DD）/ 数字 */
export type CustomColumnType = 'text' | 'date' | 'number';

/**
 * 项目级自定义列定义（需求变更 17 / D-86）。
 * 列值存于 Task.customFields（键 = 本 id），不参与 CPM 计算。
 */
export interface CustomColumn {
  id: string;
  label: string;
  type: CustomColumnType;
}

export interface TaskConstraint {
  type: ConstraintType;
  /** SNET / MSO / FNET 必填；ASAP 时忽略 */
  date?: ISODate;
}

export interface Task {
  id: string;
  /** null 表示根级任务 */
  parentId: string | null;
  /** 同一父节点下的排序，从 0 开始连续递增 */
  order: number;
  name: string;
  type: TaskType;
  /** 工作日工期；里程碑必须为 0；摘要任务由子任务汇总，不存此字段的实际值 */
  duration: number;
  constraint: TaskConstraint;
  /** 0–100 整数 */
  progress: number;
  owner: string;
  notes: string;
  /** 摘要任务折叠状态；叶子任务忽略 */
  collapsed?: boolean;
  /**
   * 手动标记重点关注（需求变更 2，2026-11-28；D-68）。
   * 可选字段向后兼容：旧数据无该字段视为 false；不参与 CPM 计算，
   * 仅用于 WBS 关键列星标、甘特条星标与 Excel「关键路径」列的「是(手动)」输出。
   */
  flagged?: boolean;
  /**
   * 自定义列值（需求变更 17 / D-86）：键 = Project.customColumns[].id。
   * 值统一存字符串：date 存 YYYY-MM-DD、number 存数字的字符串形式、text 原样；
   * 未填 = 键不存在或空串。不参与 CPM 计算。
   */
  customFields?: Record<string, string>;
}

export interface Dependency {
  id: string;
  predecessorId: string;
  successorId: string;
  type: DependencyType;
  /** 工作日；正数为滞后，负数为提前 */
  lag: number;
}

export interface WorkCalendar {
  /** 0=周日, 1=周一 ... 6=周六 */
  workdays: number[];
  /** 节假日日期列表，优先级高于 workdays */
  holidays: ISODate[];
  /** 每日工时，仅用于展示，不参与日粒度排期 */
  hoursPerDay: number;
}

export interface Project {
  schemaVersion: 1;
  id: string;
  name: string;
  /** 项目开始日期，必须是工作日；非工作日会顺延并给出提示 */
  startDate: ISODate;
  calendar: WorkCalendar;
  tasks: Task[];
  dependencies: Dependency[];
  /**
   * 项目级自定义列（需求变更 17 / D-86）：可选，上限 20 列。
   * 列定义只影响录入与导出展示，不参与 CPM 计算。
   */
  customColumns?: CustomColumn[];
  createdAt: string; // ISO datetime
  updatedAt: string; // ISO datetime
}

export interface ScheduledTask extends Task {
  /** 自动生成的 WBS 编码，如 1 / 1.1 / 1.2.1 */
  wbs: string;
  /** 根级为 0 */
  level: number;
  /** 是否摘要任务（有子任务） */
  isSummary: boolean;
  childIds: string[];
  /** 以下均为计算值，不是持久化字段 */
  start: ISODate;
  finish: ISODate;
  earlyStart: ISODate;
  earlyFinish: ISODate;
  lateStart: ISODate;
  lateFinish: ISODate;
  /** 总浮时，单位工作日，可为负数 */
  totalFloat: number;
  isCritical: boolean;
  warnings: ScheduleWarning[];
}

export interface ScheduleWarning {
  code:
    | 'CYCLE'
    | 'CONSTRAINT_CONFLICT'
    | 'INVALID_DEPENDENCY'
    | 'SUMMARY_DEPENDENCY'
    | 'PROJECT_START_ROLLED';
  message: string;
  taskIds: string[];
}

export interface ScheduleError {
  code: 'CYCLE' | 'INVALID_PROJECT' | 'DUPLICATE_ID' | 'SUMMARY_DEPENDENCY' | 'INVALID_DEPENDENCY';
  message: string;
  taskIds: string[];
}

export interface ScheduleResult {
  ok: boolean;
  tasks: ScheduledTask[];
  byId: Record<string, ScheduledTask>;
  projectStart: ISODate;
  projectFinish: ISODate;
  /** 关键路径上的叶子任务 ID，按开始日期升序 */
  criticalPath: string[];
  warnings: ScheduleWarning[];
  errors: ScheduleError[];
}

export interface ValidationIssue {
  code: string;
  message: string;
  taskIds: string[];
}

export interface ValidationResult {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ScheduleWarning[];
}

export interface TaskNode {
  task: Task;
  children: TaskNode[];
  level: number; // 根级为 0
  wbs: string;
}

export interface GanttViewModel {
  tasks: ScheduledTask[];
  dependencies: Dependency[];
  viewStart: ISODate;
  viewEnd: ISODate;
  pxPerDay: number;
}
