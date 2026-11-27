/**
 * 撤销/重做历史栈（主文档 5.2）。
 *
 * 规则：
 * - undo 栈保存「变更前」的项目快照，最多 100 步；
 * - 同 label 且间隔 ≤ 300ms 的连续修改合并为一条历史；
 * - 新操作清空 redo 栈；历史不持久化。
 * 本模块为纯函数，快照使用 structuredClone 深拷贝。
 */
import type { Project } from '@planmini/core';

export interface HistoryEntry {
  /** 变更前（undo 栈）/被撤销时当前（redo 栈）的项目快照 */
  project: Project;
  label: string;
  at: number;
}

export interface HistoryStacks {
  undo: HistoryEntry[];
  redo: HistoryEntry[];
}

export const MAX_HISTORY = 100;
export const MERGE_WINDOW_MS = 300;

export function emptyHistory(): HistoryStacks {
  return { undo: [], redo: [] };
}

function cloneProject(project: Project): Project {
  return structuredClone(project);
}

/**
 * 压入一条历史。若与栈顶同 label 且在合并窗口内，仅刷新栈顶时间戳
 * （保留最初的「变更前」快照，使连续输入可一次撤销）。
 */
export function pushHistory(
  stacks: HistoryStacks,
  before: Project,
  label: string,
  at: number,
): HistoryStacks {
  const top = stacks.undo[stacks.undo.length - 1];
  const mergeable =
    top !== undefined && top.label === label && at - top.at <= MERGE_WINDOW_MS && at >= top.at;
  if (mergeable && top) {
    const undo = [...stacks.undo.slice(0, -1), { ...top, at }];
    return { undo, redo: [] };
  }
  const entry: HistoryEntry = { project: cloneProject(before), label, at };
  const undo = [...stacks.undo, entry];
  if (undo.length > MAX_HISTORY) {
    undo.splice(0, undo.length - MAX_HISTORY);
  }
  return { undo, redo: [] };
}

export function canUndo(stacks: HistoryStacks): boolean {
  return stacks.undo.length > 0;
}

export function canRedo(stacks: HistoryStacks): boolean {
  return stacks.redo.length > 0;
}

/** 撤销：返回回退后的项目与新栈；栈空返回 null */
export function undoHistory(
  stacks: HistoryStacks,
  current: Project,
): { stacks: HistoryStacks; project: Project } | null {
  const entry = stacks.undo[stacks.undo.length - 1];
  if (!entry) return null;
  const redoEntry: HistoryEntry = {
    project: cloneProject(current),
    label: entry.label,
    at: entry.at,
  };
  return {
    stacks: {
      undo: stacks.undo.slice(0, -1),
      redo: [...stacks.redo, redoEntry],
    },
    project: cloneProject(entry.project),
  };
}

/** 重做：返回恢复后的项目与新栈；栈空返回 null */
export function redoHistory(
  stacks: HistoryStacks,
  current: Project,
): { stacks: HistoryStacks; project: Project } | null {
  const entry = stacks.redo[stacks.redo.length - 1];
  if (!entry) return null;
  const undoEntry: HistoryEntry = {
    project: cloneProject(current),
    label: entry.label,
    at: entry.at,
  };
  return {
    stacks: {
      undo: [...stacks.undo, undoEntry],
      redo: stacks.redo.slice(0, -1),
    },
    project: cloneProject(entry.project),
  };
}
