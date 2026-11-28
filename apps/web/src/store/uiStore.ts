/**
 * UI 状态 Store（主文档 5.1：选中态属于 UI 状态，不进入撤销历史）。
 * 行内编辑目标、关键路径开关、临时提示信息、甘特缩放级别、左侧面板宽度。
 * 复制剪贴板见 clipboard.ts（模块级，不进 store）。
 */
import { create } from 'zustand';
import {
  PANEL_DEFAULT_WIDTH,
  PANEL_MAX_WIDTH,
  PANEL_MIN_WIDTH,
} from '../components/layout/layoutConstants';
import type { GanttZoom } from '../lib/ganttZoom';

/** 行内可编辑字段（与 wbsColumns 的 editable 标记配合；start/finish 为需求变更 1 / D-67 新增） */
export type EditableField =
  | 'name'
  | 'type'
  | 'duration'
  | 'start'
  | 'finish'
  | 'owner'
  | 'progress'
  | 'notes'
  | 'predecessors';

export interface EditingCell {
  taskId: string;
  field: EditableField;
}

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
  /** 当前选中的依赖箭头 ID（null = 无；Delete 删除依赖用） */
  selectedDependencyId: string | null;
  beginEdit(cell: EditingCell): void;
  endEdit(): void;
  toggleShowCritical(): void;
  setZoomLevel(zoom: GanttZoom): void;
  setLeftPanelWidth(width: number): void;
  /** 打开任务详情抽屉 */
  openTaskDetail(taskId: string): void;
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
  selectedDependencyId: null,

  beginEdit: (cell) => set({ editingCell: cell }),
  endEdit: () => set({ editingCell: null }),

  toggleShowCritical: () => set((state) => ({ showCritical: !state.showCritical })),

  setZoomLevel: (zoom) => set({ zoomLevel: zoom }),

  setLeftPanelWidth: (width) => set({ leftPanelWidth: clampPanelWidth(width) }),

  openTaskDetail: (taskId) => set({ detailTaskId: taskId }),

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

/** 测试用：重置 UI store */
export function resetUiStoreForTests(): void {
  useUiStore.setState({
    editingCell: null,
    showCritical: true,
    notice: null,
    zoomLevel: 'day',
    leftPanelWidth: PANEL_DEFAULT_WIDTH,
    detailTaskId: null,
    selectedDependencyId: null,
  });
}
