/**
 * UI 状态 Store（主文档 5.1：选中态属于 UI 状态，不进入撤销历史）。
 * 行内编辑目标、关键路径开关、临时提示信息、甘特缩放级别、左侧面板宽度。
 * 复制剪贴板见 clipboard.ts（模块级，不进 store）。
 */
import type { CustomColumnType } from '@planmini/core';
import { create } from 'zustand';
import {
  PANEL_DEFAULT_WIDTH,
  PANEL_MAX_WIDTH,
  PANEL_MIN_WIDTH,
} from '../components/layout/layoutConstants';
import {
  clampNearCriticalThreshold,
  clampWidthForKey,
  defaultWidthForKey,
  NEAR_CRITICAL_DEFAULT_THRESHOLD,
} from '../components/wbs/wbsColumns';
import type { GanttZoom } from '../lib/ganttZoom';
import { loadColumnWidths, saveColumnWidths } from '../lib/columnWidthStorage';

/**
 * 行内可编辑字段（与 wbsColumns 的 editable 标记配合；start/finish 为需求变更 1 / D-67 新增）。
 * 自定义列用 `custom:<列 id>`（需求变更 17 / D-86）。
 */
export type EditableField =
  | 'name'
  | 'type'
  | 'duration'
  | 'start'
  | 'finish'
  | 'owner'
  | 'progress'
  | 'notes'
  | 'predecessors'
  | `custom:${string}`;

export interface EditingCell {
  taskId: string;
  field: EditableField;
}

/** 任务详情抽屉的目标分组（D-83 ⚙ 快速入口：前置任务格直达「依赖」区） */
export type TaskDetailSection = 'basic' | 'deps' | 'advanced';

const NOTICE_DURATION_MS = 4000;

function clampPanelWidth(width: number): number {
  return Math.min(Math.max(width, PANEL_MIN_WIDTH), PANEL_MAX_WIDTH);
}

interface UiStoreState {
  editingCell: EditingCell | null;
  showCritical: boolean;
  notice: string | null;
  /** 甘特缩放级别（主文档 2.4.1：日/周/月/季） */
  zoomLevel: GanttZoom;
  /** 左侧 WBS 面板宽度（可拖拽 480–900px） */
  leftPanelWidth: number;
  /** 任务详情抽屉当前任务 ID（null = 关闭；UI 状态不进撤销历史） */
  detailTaskId: string | null;
  /** 打开抽屉时要求定位到的分组（null = 顶部默认；定位消费后由 clearDetailSection 复位） */
  detailSection: TaskDetailSection | null;
  /** 当前选中的依赖箭头 ID（null = 无；Delete 删除依赖用） */
  selectedDependencyId: string | null;
  /**
   * WBS 多选集（保持选择顺序；需求变更 12 / D-79）。
   * 空数组 = 未多选（单选行为完全兼容）；主选 selectedTaskId 仍在 projectStore
   * 单独保留，详情抽屉/状态栏/左右同步沿用主选语义。UI 状态不进撤销历史；
   * 消费侧按可见行过滤（折叠摘要的后代不进选择集）。
   */
  selectedTaskIds: string[];
  /** 整组替换多选集（Shift+点击区间选择） */
  setSelectedTaskIds(ids: string[]): void;
  /** toggle 一行加入/移出多选集（Ctrl/Cmd+点击） */
  toggleSelectedTaskId(taskId: string): void;
  /** WBS 列宽（UI 偏好，localStorage 持久化，D-70；键 = 内置 field 或自定义列 id，D-86） */
  columnWidths: Record<string, number>;
  /**
   * 近关键阈值（工作日，1–20，默认 5；D-84 追加）。
   * 会话内有效的展示偏好：不进 Project 数据、不持久化到 IndexedDB、不产撤销历史。
   */
  nearCriticalThreshold: number;
  /** 设置近关键阈值（钳制 1–20，四舍五入取整；项目设置抽屉即时生效） */
  setNearCriticalThreshold(value: number): void;
  beginEdit(cell: EditingCell): void;
  endEdit(): void;
  toggleShowCritical(): void;
  setZoomLevel(zoom: GanttZoom): void;
  setLeftPanelWidth(width: number): void;
  /** 拖拽中实时预览列宽（钳制到最小/最大）；松手时调用 saveColumnWidths 落盘 */
  setColumnWidth(key: string, width: number, type?: CustomColumnType): void;
  /** 双击分隔线恢复该列默认宽度并落盘（自定义列按类型默认宽） */
  resetColumnWidth(key: string, type?: CustomColumnType): void;
  /** 把当前列宽写入 localStorage（拖拽松手时调用） */
  persistColumnWidths(): void;
  /** 打开任务详情抽屉（section 可选：定位到指定分组，如 ⚙ 入口直达「依赖」区） */
  openTaskDetail(taskId: string, section?: TaskDetailSection | null): void;
  /** 抽屉完成定位后复位 detailSection（下次打开回到顶部默认） */
  clearDetailSection(): void;
  closeTaskDetail(): void;
  /** 选中/取消选中依赖箭头 */
  selectDependency(depId: string | null): void;
  /** 显示临时提示（如粘贴丢弃依赖），4 秒后自动清除 */
  showNotice(message: string): void;
  clearNotice(): void;
}

let noticeTimer: ReturnType<typeof setTimeout> | null = null;

export const useUiStore = create<UiStoreState>()((set) => ({
  editingCell: null,
  showCritical: true,
  notice: null,
  zoomLevel: 'day',
  leftPanelWidth: PANEL_DEFAULT_WIDTH,
  detailTaskId: null,
  detailSection: null,
  selectedDependencyId: null,
  selectedTaskIds: [],
  columnWidths: loadColumnWidths(),
  nearCriticalThreshold: NEAR_CRITICAL_DEFAULT_THRESHOLD,

  setSelectedTaskIds: (ids) => set({ selectedTaskIds: ids }),

  setNearCriticalThreshold: (value) =>
    set({ nearCriticalThreshold: clampNearCriticalThreshold(value) }),

  toggleSelectedTaskId: (taskId) =>
    set((state) => ({
      selectedTaskIds: state.selectedTaskIds.includes(taskId)
        ? state.selectedTaskIds.filter((id) => id !== taskId)
        : [...state.selectedTaskIds, taskId],
    })),

  beginEdit: (cell) => set({ editingCell: cell }),
  endEdit: () => set({ editingCell: null }),

  toggleShowCritical: () => set((state) => ({ showCritical: !state.showCritical })),

  setZoomLevel: (zoom) => set({ zoomLevel: zoom }),

  setLeftPanelWidth: (width) => set({ leftPanelWidth: clampPanelWidth(width) }),

  setColumnWidth: (key, width, type) =>
    set((state) => ({
      columnWidths: { ...state.columnWidths, [key]: clampWidthForKey(key, width, type) },
    })),

  resetColumnWidth: (key, type) => {
    set((state) => ({
      columnWidths: { ...state.columnWidths, [key]: defaultWidthForKey(key, type) },
    }));
    saveColumnWidths(useUiStore.getState().columnWidths);
  },

  persistColumnWidths: () => saveColumnWidths(useUiStore.getState().columnWidths),

  openTaskDetail: (taskId, section = null) =>
    set({ detailTaskId: taskId, detailSection: section ?? null }),

  clearDetailSection: () => set({ detailSection: null }),

  closeTaskDetail: () => set({ detailTaskId: null }),

  selectDependency: (depId) => set({ selectedDependencyId: depId }),

  showNotice: (message) => {
    if (noticeTimer !== null) clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      noticeTimer = null;
      set((state) => (state.notice === message ? { notice: null } : {}));
    }, NOTICE_DURATION_MS);
    set({ notice: message });
  },

  clearNotice: () => {
    if (noticeTimer !== null) {
      clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    set({ notice: null });
  },
}));

/** 测试用：重置 UI store（列宽重新读 localStorage，模拟刷新后重挂载） */
export function resetUiStoreForTests(): void {
  useUiStore.setState({
    editingCell: null,
    showCritical: true,
    notice: null,
    zoomLevel: 'day',
    leftPanelWidth: PANEL_DEFAULT_WIDTH,
    detailTaskId: null,
    detailSection: null,
    selectedDependencyId: null,
    selectedTaskIds: [],
    columnWidths: loadColumnWidths(),
    nearCriticalThreshold: NEAR_CRITICAL_DEFAULT_THRESHOLD,
  });
}
