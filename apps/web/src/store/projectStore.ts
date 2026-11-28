/**
 * 项目状态 Store（主文档 5.1/5.2/5.3）。
 *
 * 关键规则：
 * - 所有修改必须走 updateProject(mutator, label)：Immer 生成新状态 → 重算 schedule
 *   → 压历史 → 触发 500ms 防抖自动保存；
 * - schedule 是派生状态不持久化；ok=false 时保留上次有效 schedule 并暴露 scheduleErrors；
 * - 撤销/重做 100 步，label + 300ms 合并窗口，新操作清空 redo 栈；
 * - 保存状态 saved/saving/error；saveNow 强制落盘。
 */
import { produce } from 'immer';
import { schedule } from '@planmini/core';
import type { ISODate, Project, ScheduleError, ScheduleResult, WorkCalendar } from '@planmini/core';
import { create } from 'zustand';
import { projectRepository } from '../db/projectRepository';
import { getTemplate, type CalendarTemplateId } from '../lib/calendarTemplates';
import { buildProjectFromTemplate, type ProjectTemplateData } from '../templates';
import { emptyHistory, pushHistory, redoHistory, undoHistory, type HistoryStacks } from './history';

export const AUTOSAVE_DELAY_MS = 500;

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';
export type SaveStatus = 'saved' | 'saving' | 'error';

export interface CreateProjectInput {
  name: string;
  startDate: ISODate;
  calendarTemplate: CalendarTemplateId;
  /** 内置模板数据（D-75）：提供时按模板任务树创建，否则创建空白项目 */
  template?: ProjectTemplateData;
}

interface ProjectStoreState {
  project: Project | null;
  schedule: ScheduleResult | null;
  scheduleErrors: ScheduleError[];
  loadStatus: LoadStatus;
  saveStatus: SaveStatus;
  selectedTaskId: string | null;
  history: HistoryStacks;
  canUndo: boolean;
  canRedo: boolean;

  loadProject(id: string): Promise<void>;
  createProject(input: CreateProjectInput): Promise<string>;
  updateProject(mutator: (draft: Project) => void, label: string): void;
  undo(): void;
  redo(): void;
  selectTask(id: string | null): void;
  toggleCollapse(id: string): void;
  saveNow(): Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** 串行化写队列，避免两次保存交错导致旧数据覆盖新数据 */
let writeQueue: Promise<unknown> = Promise.resolve();

function cancelScheduledSave(): void {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
}

function historyState(
  history: HistoryStacks,
): Pick<ProjectStoreState, 'history' | 'canUndo' | 'canRedo'> {
  return {
    history,
    canUndo: history.undo.length > 0,
    canRedo: history.redo.length > 0,
  };
}

function computeSchedule(
  project: Project,
  previous: ScheduleResult | null,
): {
  schedule: ScheduleResult | null;
  errors: ScheduleError[];
} {
  const result = schedule(project);
  if (result.ok) {
    return { schedule: result, errors: [] };
  }
  return { schedule: previous, errors: result.errors };
}

/** 清空当前加载的项目（返回列表页时用），并取消待执行的自动保存 */
export function closeProject(): void {
  cancelScheduledSave();
  useProjectStore.setState({
    project: null,
    schedule: null,
    scheduleErrors: [],
    loadStatus: 'idle',
    saveStatus: 'saved',
    selectedTaskId: null,
    ...historyState(emptyHistory()),
  });
}

/** 测试用：重置 store 单例并取消待执行的自动保存 */
export function resetProjectStoreForTests(): void {
  closeProject();
}

export const useProjectStore = create<ProjectStoreState>()((set, get) => {
  const scheduleAutosave = (): void => {
    cancelScheduledSave();
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void get().saveNow();
    }, AUTOSAVE_DELAY_MS);
  };

  const saveNow = async (): Promise<void> => {
    const project = get().project;
    cancelScheduledSave();
    if (!project) return;
    set({ saveStatus: 'saving' });
    const write = writeQueue.then(() => projectRepository.update(project));
    writeQueue = write.catch(() => undefined);
    try {
      await write;
      if (get().project !== project) {
        // 保存期间又有修改：再排一次防抖保存
        scheduleAutosave();
      } else {
        set({ saveStatus: 'saved' });
      }
    } catch {
      set({ saveStatus: 'error' });
    }
  };

  /** 应用新项目状态：重算 schedule、同步 undo/redo 可用性、触发自动保存 */
  const applyProject = (project: Project, history: HistoryStacks): void => {
    const previous = get().schedule;
    const { schedule: nextSchedule, errors } = computeSchedule(project, previous);
    const selected = get().selectedTaskId;
    const selectionValid = selected === null || nextSchedule?.byId[selected] !== undefined;
    set({
      project,
      schedule: nextSchedule,
      scheduleErrors: errors,
      selectedTaskId: selectionValid ? selected : null,
      ...historyState(history),
    });
    scheduleAutosave();
  };

  return {
    project: null,
    schedule: null,
    scheduleErrors: [],
    loadStatus: 'idle',
    saveStatus: 'saved',
    selectedTaskId: null,
    ...historyState(emptyHistory()),

    async loadProject(id) {
      set({ loadStatus: 'loading' });
      try {
        const project = await projectRepository.get(id);
        if (!project) {
          set({ loadStatus: 'error' });
          return;
        }
        const { schedule: nextSchedule, errors } = computeSchedule(project, null);
        cancelScheduledSave();
        set({
          project,
          schedule: nextSchedule,
          scheduleErrors: errors,
          loadStatus: 'ready',
          saveStatus: 'saved',
          selectedTaskId: null,
          ...historyState(emptyHistory()),
        });
      } catch {
        set({ loadStatus: 'error' });
      }
    },

    async createProject(input) {
      const calendar: WorkCalendar = getTemplate(input.calendarTemplate).calendar;
      let project: Project;
      if (input.template) {
        // 模板创建（D-75）：复用导入链路的 remap 重分配全部 id 并重建依赖引用，
        // 进度归 0、约束统一 ASAP、丢弃 flagged；importProject 刷新项目 id 与时间戳
        const prepared = buildProjectFromTemplate(input.template, {
          name: input.name,
          startDate: input.startDate,
          calendar,
        });
        project = await projectRepository.importProject(prepared);
      } else {
        project = await projectRepository.create({
          name: input.name,
          startDate: input.startDate,
          calendar,
        });
      }
      const { schedule: nextSchedule, errors } = computeSchedule(project, null);
      cancelScheduledSave();
      set({
        project,
        schedule: nextSchedule,
        scheduleErrors: errors,
        loadStatus: 'ready',
        saveStatus: 'saved',
        selectedTaskId: null,
        ...historyState(emptyHistory()),
      });
      return project.id;
    },

    updateProject(mutator, label) {
      const before = get().project;
      if (!before) return;
      const next = produce(before, (draft) => {
        mutator(draft);
        draft.updatedAt = new Date().toISOString();
      });
      const history = pushHistory(get().history, before, label, Date.now());
      applyProject(next, history);
    },

    undo() {
      const current = get().project;
      if (!current) return;
      const result = undoHistory(get().history, current);
      if (!result) return;
      applyProject(result.project, result.stacks);
    },

    redo() {
      const current = get().project;
      if (!current) return;
      const result = redoHistory(get().history, current);
      if (!result) return;
      applyProject(result.project, result.stacks);
    },

    selectTask(id) {
      set({ selectedTaskId: id });
    },

    toggleCollapse(id) {
      get().updateProject((draft) => {
        const task = draft.tasks.find((t) => t.id === id);
        if (task) {
          task.collapsed = !task.collapsed;
        }
      }, '折叠任务');
    },

    saveNow,
  };
});
