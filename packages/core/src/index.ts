/**
 * @planmini/core 公共 API。
 * M1 按任务逐步补全：schedule / validateProject / buildTree / computeWbsCodes。
 */
export type {
  ConstraintType,
  CustomColumn,
  CustomColumnType,
  Dependency,
  DependencyType,
  GanttViewModel,
  ISODate,
  Project,
  ScheduleError,
  ScheduleResult,
  ScheduleWarning,
  ScheduledTask,
  Task,
  TaskConstraint,
  TaskNode,
  TaskType,
  ValidationIssue,
  ValidationResult,
  WorkCalendar,
} from './types';
export {
  countWorkingDaysInclusive,
  finishDateFromDuration,
  formatDateOnly,
  isWorkingDay,
  nextWorkingDay,
  parseDateOnly,
  previousWorkingDay,
  shiftWorkingDays,
  startDateFromFinish,
  workingDayDifference,
} from './calendar';
export { schedule } from './schedule';
export { buildTree, computeWbsCodes, flattenPreOrder, getDescendantIds } from './tree';
export { validateProject } from './validation';
export { MAX_CUSTOM_COLUMNS } from './validation';
export const CORE_VERSION = '0.1.0';
