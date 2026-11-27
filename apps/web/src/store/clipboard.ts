/**
 * 复制粘贴剪贴板（主文档 2.3.2）。
 * 会话内模块级状态：复制任务子树（保留原始 ID），粘贴时分配新 ID。
 * 不持久化、不进撤销历史。
 */
import type { Task } from '@planmini/core';

let clipboardTasks: Task[] | null = null;

export function getClipboard(): Task[] | null {
  return clipboardTasks;
}

export function setClipboard(tasks: Task[]): void {
  clipboardTasks = tasks;
}

export function clearClipboard(): void {
  clipboardTasks = null;
}

/** 测试用 */
export function resetClipboardForTests(): void {
  clipboardTasks = null;
}
