/**
 * WBS 结构操作（主文档 2.3.2 / 12.4 M3-3）。
 * 新增同级/子任务/里程碑、删除（级联 + 依赖清理）、降级/升级、拖拽移动、复制粘贴。
 * 全部变更走 updateProject（可撤销）；失败时 showNotice 提示，不写入。
 */
import { useCallback } from 'react';
import type { Dependency, Task, TaskType } from '@planmini/core';
import { getDescendantIds } from '@planmini/core';
import {
  copySubtree,
  indentTask,
  indentTasks,
  insertChild,
  insertSiblingAfter,
  moveSubtree,
  outdentTask,
  outdentTasks,
  pasteSubtree,
  removeDependenciesFor,
  removeSubtree,
  type DropPosition,
} from '../lib/taskTreeOps';
import { summaryDependencyConflicts } from '../lib/dependencyOps';
import { getClipboard, setClipboard } from '../store/clipboard';
import { newId } from '../lib/id';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

const DEFAULT_TASK_NAME = '新任务';

export interface WbsStructureApi {
  /** 在 afterId 之后新增同级任务；afterId 为 null 时追加根级末尾。返回新任务 ID */
  addTaskAfter(afterId: string | null, type?: TaskType): string | null;
  /** 新增子任务并自动展开父节点 */
  addChild(parentId: string): string | null;
  /** 级联删除任务及其子任务与相关依赖 */
  deleteTask(taskId: string): void;
  indent(taskId: string): boolean;
  outdent(taskId: string): boolean;
  /**
   * 批量降级多选集（需求变更 12 / D-79）：一次 updateProject 一条历史，
   * 可撤销可重做；整批拒绝时 showNotice 不写入。
   */
  indentBatch(taskIds: string[]): boolean;
  /** 批量升级多选集（语义同上，label「批量升级」） */
  outdentBatch(taskIds: string[]): boolean;
  moveByDrag(sourceId: string, targetId: string, position: DropPosition): boolean;
  copyTask(taskId: string): boolean;
  pasteTask(afterId: string | null): boolean;
  /** 切换手动标记重点关注（flagged，需求变更 2 / D-68；可撤销） */
  toggleFlagged(taskId: string): void;
}

/** 删除后选中相邻任务：先取被删节点后第一个保留的行，否则向前找 */
function pickNeighborAfterDelete(
  flat: Array<{ id: string }>,
  removedId: string,
  removedIds: Set<string>,
): string | null {
  const index = flat.findIndex((task) => task.id === removedId);
  for (let i = index + 1; i < flat.length; i++) {
    const id = flat[i]?.id;
    if (id && !removedIds.has(id)) return id;
  }
  for (let i = index - 1; i >= 0; i--) {
    const id = flat[i]?.id;
    if (id && !removedIds.has(id)) return id;
  }
  return null;
}

/**
 * 浅克隆任务对象：纯函数结果数组会复用上一状态中已被 Immer 冻结的对象，
 * 直接赋入 draft 后再经 draft 修改会抛「object is not extensible」。
 * 写入前逐个浅克隆，保证 draft 内对象可写。
 */
function toWritableDraft(tasks: Task[]): Task[] {
  return tasks.map((task) => ({ ...task }));
}

/**
 * 结构变更依赖守卫（D-85 缺口修复）：变更后若有任务将成为摘要任务
 * 且其上仍有依赖，整批拒绝并提示——摘要端点依赖会被 core 排期拒绝
 * （SUMMARY_DEPENDENCY），不能等写入后让导出失败。
 * 返回 true = 可写入；false = 已 showNotice 并拒绝。
 */
function useSummaryDependencyGuard(): (
  label: string,
  nextTasks: Task[],
  dependencies?: Dependency[],
) => boolean {
  const showNotice = useUiStore((state) => state.showNotice);
  return useCallback(
    (label, nextTasks, dependencies) => {
      const deps = dependencies ?? useProjectStore.getState().project?.dependencies ?? [];
      const conflicts = summaryDependencyConflicts(nextTasks, deps);
      if (conflicts.length === 0) return true;
      const names = conflicts.map((task) => `「${task.name}」`).join('、');
      showNotice(
        `${label}被拒绝：任务${names}将成为摘要任务，但摘要任务不能设置依赖，请先删除其相关依赖`,
      );
      return false;
    },
    [showNotice],
  );
}

function buildTask(type: TaskType): Task {
  return {
    id: newId(),
    parentId: null,
    order: 0,
    name: DEFAULT_TASK_NAME,
    type,
    duration: type === 'milestone' ? 0 : 1,
    constraint: { type: 'ASAP' },
    progress: 0,
    owner: '',
    notes: '',
  };
}

export function useWbsStructure(): WbsStructureApi {
  const showNotice = useUiStore((state) => state.showNotice);
  const endEdit = useUiStore((state) => state.endEdit);
  const guardSummaryDeps = useSummaryDependencyGuard();

  const addTaskAfter = useCallback(
    (afterId: string | null, type: TaskType = 'task'): string | null => {
      const state = useProjectStore.getState();
      const project = state.project;
      if (!project) return null;
      const after = afterId === null ? null : project.tasks.find((t) => t.id === afterId);
      const newTask = buildTask(type);
      const parentId = after ? after.parentId : null;
      const tasks = insertSiblingAfter(project.tasks, afterId, {
        ...newTask,
        parentId,
      });
      const label = type === 'milestone' ? '新增里程碑' : '新增任务';
      state.updateProject((draft) => {
        draft.tasks = toWritableDraft(tasks);
      }, label);
      state.selectTask(newTask.id);
      endEdit();
      return newTask.id;
    },
    [endEdit],
  );

  const addChild = useCallback(
    (parentId: string): string | null => {
      const state = useProjectStore.getState();
      const project = state.project;
      if (!project) return null;
      if (!project.tasks.some((task) => task.id === parentId)) return null;
      const newTask = buildTask('task');
      const tasks = insertChild(project.tasks, parentId, newTask);
      if (!guardSummaryDeps('新增子任务', tasks)) return null;
      state.updateProject((draft) => {
        draft.tasks = toWritableDraft(tasks);
        const parent = draft.tasks.find((task) => task.id === parentId);
        if (parent) parent.collapsed = false; // 自动展开
      }, '新增子任务');
      state.selectTask(newTask.id);
      endEdit();
      return newTask.id;
    },
    [endEdit, guardSummaryDeps],
  );

  const deleteTask = useCallback(
    (taskId: string): void => {
      const state = useProjectStore.getState();
      const project = state.project;
      if (!project || !project.tasks.some((task) => task.id === taskId)) return;
      const flat = state.schedule?.tasks ?? [];
      const removedIds = new Set([taskId, ...getDescendantIds(project.tasks, taskId)]);
      const neighbor = pickNeighborAfterDelete(flat, taskId, removedIds);
      const pruned = removeSubtree(project.tasks, taskId);
      state.updateProject((draft) => {
        draft.tasks = toWritableDraft(pruned.tasks);
        draft.dependencies = removeDependenciesFor(draft.dependencies, pruned.removedIds);
      }, '删除任务');
      state.selectTask(neighbor);
      endEdit();
    },
    [endEdit],
  );

  const indent = useCallback(
    (taskId: string): boolean => {
      const state = useProjectStore.getState();
      const project = state.project;
      if (!project) return false;
      const result = indentTask(project.tasks, taskId);
      if (!result.ok) {
        showNotice(result.error);
        return false;
      }
      if (!guardSummaryDeps('降级', result.value)) return false;
      state.updateProject((draft) => {
        draft.tasks = toWritableDraft(result.value);
      }, '降级任务');
      endEdit();
      return true;
    },
    [endEdit, guardSummaryDeps, showNotice],
  );

  const outdent = useCallback(
    (taskId: string): boolean => {
      const state = useProjectStore.getState();
      const project = state.project;
      if (!project) return false;
      const result = outdentTask(project.tasks, taskId);
      if (!result.ok) {
        showNotice(result.error);
        return false;
      }
      state.updateProject((draft) => {
        draft.tasks = toWritableDraft(result.value);
      }, '升级任务');
      endEdit();
      return true;
    },
    [endEdit, showNotice],
  );

  const indentBatch = useCallback(
    (taskIds: string[]): boolean => {
      const state = useProjectStore.getState();
      const project = state.project;
      if (!project) return false;
      const result = indentTasks(project.tasks, taskIds);
      if (!result.ok) {
        showNotice(result.error);
        return false;
      }
      if (!guardSummaryDeps('批量降级', result.value)) return false;
      state.updateProject((draft) => {
        draft.tasks = toWritableDraft(result.value);
      }, '批量降级');
      endEdit();
      return true;
    },
    [endEdit, guardSummaryDeps, showNotice],
  );

  const outdentBatch = useCallback(
    (taskIds: string[]): boolean => {
      const state = useProjectStore.getState();
      const project = state.project;
      if (!project) return false;
      const result = outdentTasks(project.tasks, taskIds);
      if (!result.ok) {
        showNotice(result.error);
        return false;
      }
      state.updateProject((draft) => {
        draft.tasks = toWritableDraft(result.value);
      }, '批量升级');
      endEdit();
      return true;
    },
    [endEdit, showNotice],
  );

  const moveByDrag = useCallback(
    (sourceId: string, targetId: string, position: DropPosition): boolean => {
      const state = useProjectStore.getState();
      const project = state.project;
      if (!project) return false;
      const result = moveSubtree(project.tasks, sourceId, targetId, position);
      if (!result.ok) {
        showNotice(result.error);
        return false;
      }
      if (!guardSummaryDeps('移动', result.value)) return false;
      state.updateProject((draft) => {
        draft.tasks = toWritableDraft(result.value);
      }, '移动任务');
      state.selectTask(sourceId);
      endEdit();
      return true;
    },
    [endEdit, guardSummaryDeps, showNotice],
  );

  const copyTask = useCallback((taskId: string): boolean => {
    const project = useProjectStore.getState().project;
    if (!project) return false;
    const copied = copySubtree(project.tasks, taskId);
    if (!copied) return false;
    setClipboard(copied);
    return true;
  }, []);

  const pasteTask = useCallback(
    (afterId: string | null): boolean => {
      const state = useProjectStore.getState();
      const project = state.project;
      const clipboard = getClipboard();
      if (!project || !clipboard) return false;
      const after = afterId === null ? null : project.tasks.find((t) => t.id === afterId);
      const result = pasteSubtree(
        project.tasks,
        project.dependencies,
        clipboard,
        after ? after.id : null,
        newId,
      );
      if (!result) return false;
      if (!guardSummaryDeps('粘贴', result.tasks, result.dependencies)) return false;
      state.updateProject((draft) => {
        draft.tasks = toWritableDraft(result.tasks);
        draft.dependencies = result.dependencies.map((dep) => ({ ...dep }));
      }, '粘贴任务');
      state.selectTask(result.pastedRootId);
      if (result.droppedDependencies > 0) {
        showNotice(`已丢弃 ${result.droppedDependencies} 条指向子树外的依赖`);
      }
      return true;
    },
    [guardSummaryDeps, showNotice],
  );

  const toggleFlagged = useCallback((taskId: string): void => {
    const state = useProjectStore.getState();
    const project = state.project;
    if (!project) return;
    if (!project.tasks.some((task) => task.id === taskId)) return;
    state.updateProject((draft) => {
      const task = draft.tasks.find((t) => t.id === taskId);
      if (task) task.flagged = !task.flagged;
    }, '切换重点关注标记');
  }, []);

  return {
    addTaskAfter,
    addChild,
    deleteTask,
    indent,
    outdent,
    indentBatch,
    outdentBatch,
    moveByDrag,
    copyTask,
    pasteTask,
    toggleFlagged,
  };
}
