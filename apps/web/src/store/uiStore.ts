/**
 * UI 状态 Store（主文档 5.1：选中态属于 UI 状态，不进入撤销历史）。
 * 行内编辑目标、关键路径开关、临时提示信息。
 * 复制剪贴板见 clipboard.ts（模块级，不进 store）。
 */
import { create } from 'zustand';

/** 行内可编辑字段（与 wbsColumns 的 editable 标记配合） */
export type EditableField =
  | 'name'
  | 'type'
  | 'duration'
  | 'owner'
  | 'progress'
  | 'notes'
  | 'predecessors';

export interface EditingCell {
  taskId: string;
  field: EditableField;
}

const NOTICE_DURATION_MS = 4000;

interface UiStoreState {
  editingCell: EditingCell | null;
  showCritical: boolean;
  notice: string | null;
  beginEdit(cell: EditingCell): void;
  endEdit(): void;
  toggleShowCritical(): void;
  /** 显示临时提示（如粘贴丢弃依赖），4 秒后自动清除 */
  showNotice(message: string): void;
  clearNotice(): void;
}

let noticeTimer: ReturnType<typeof setTimeout> | null = null;

export const useUiStore = create<UiStoreState>()((set) => ({
  editingCell: null,
  showCritical: true,
  notice: null,

  beginEdit: (cell) => set({ editingCell: cell }),
  endEdit: () => set({ editingCell: null }),

  toggleShowCritical: () =>
    set((state) => ({ showCritical: !state.showCritical })),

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
  useUiStore.setState({ editingCell: null, showCritical: true, notice: null });
}
