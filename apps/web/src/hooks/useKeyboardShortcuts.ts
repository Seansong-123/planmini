/**
 * 键盘快捷键（主文档 2.6 / 12.4 M3-4）。
 * Enter 新增同级；Tab/Shift+Tab 降级/升级（多选态作用于整组，D-79）；Ctrl+Enter 新增子任务；
 * F2 重命名；Delete 删除（有子任务时由编辑页弹确认）；Ctrl+Z / Ctrl+Shift+Z 撤销重做；
 * Ctrl+S 立即保存；空格折叠/展开摘要；↑↓ 移动选中行（并清多选，D-79）；Ctrl+C/V 复制粘贴子树。
 * 输入框聚焦时不触发任何编辑类快捷键；确认弹窗打开时全部跳过。
 * 注：Enter 的双语义冲突按 D-39 以「新增同级任务」执行（行内编辑入口为双击/F2）。
 */
import { useEffect } from 'react';
import { computeVisibleRows, filterVisibleIds } from '../lib/wbsRows';
import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';
import type { WbsStructureApi } from './useWbsStructure';

export interface KeyboardShortcutOptions {
  /** 删除请求（编辑页决定是否弹二次确认） */
  onRequestDelete(taskId: string): void;
  /** 确认弹窗等模态打开时禁用快捷键 */
  isModalOpen(): boolean;
}

function isFormTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function moveSelection(key: string): void {
  const store = useProjectStore.getState();
  const schedule = store.schedule;
  const current = store.selectedTaskId;
  if (!schedule) return;
  const rows = computeVisibleRows(schedule.tasks);
  if (rows.length === 0) return;
  const index = current === null ? -1 : rows.findIndex((row) => row.id === current);
  const nextIndex =
    key === 'ArrowDown' ? Math.min(index + 1, rows.length - 1) : Math.max(index - 1, 0);
  const next = rows[nextIndex < 0 ? 0 : nextIndex];
  if (next) {
    store.selectTask(next.id);
    // 多选态下 ↑↓ 移动主选并清多选（需求变更 12 / D-79）
    useUiStore.getState().setSelectedTaskIds([]);
  }
}

export function useKeyboardShortcuts(
  structure: WbsStructureApi,
  options: KeyboardShortcutOptions,
): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isFormTarget(event.target) || options.isModalOpen()) return;
      const store = useProjectStore.getState();
      const ui = useUiStore.getState();
      const selectedId = store.selectedTaskId;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key;

      if (mod && key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if (mod && key.toLowerCase() === 's') {
        event.preventDefault();
        void store.saveNow();
        return;
      }
      if (mod && key === 'Enter') {
        event.preventDefault();
        if (selectedId) structure.addChild(selectedId);
        return;
      }
      if (mod && key.toLowerCase() === 'c') {
        if (selectedId) {
          event.preventDefault();
          structure.copyTask(selectedId);
        }
        return;
      }
      if (mod && key.toLowerCase() === 'v') {
        event.preventDefault();
        structure.pasteTask(selectedId);
        return;
      }

      switch (key) {
        case 'Enter':
          event.preventDefault();
          structure.addTaskAfter(selectedId);
          break;
        case 'Tab': {
          event.preventDefault();
          // 多选态（可见多选 ≥2 行）：Tab/Shift+Tab 作用于整组，一条历史（D-79）
          const multiIds = store.schedule
            ? filterVisibleIds(store.schedule.tasks, ui.selectedTaskIds)
            : [];
          if (multiIds.length >= 2) {
            if (event.shiftKey) structure.outdentBatch(multiIds);
            else structure.indentBatch(multiIds);
            break;
          }
          if (!selectedId) break;
          if (event.shiftKey) structure.outdent(selectedId);
          else structure.indent(selectedId);
          break;
        }
        case 'F2':
          event.preventDefault();
          if (selectedId) ui.beginEdit({ taskId: selectedId, field: 'name' });
          break;
        case 'Delete': {
          // 依赖箭头选中时优先删除依赖（M5-3，直接删但可撤销）
          const depId = ui.selectedDependencyId;
          if (depId) {
            event.preventDefault();
            store.updateProject((draft) => {
              draft.dependencies = draft.dependencies.filter((dep) => dep.id !== depId);
            }, '删除依赖');
            ui.selectDependency(null);
            break;
          }
          if (selectedId) options.onRequestDelete(selectedId);
          break;
        }
        case ' ': {
          event.preventDefault();
          if (!selectedId) break;
          const task = store.schedule?.byId[selectedId];
          if (task?.isSummary) store.toggleCollapse(selectedId);
          break;
        }
        case 'ArrowUp':
        case 'ArrowDown':
          event.preventDefault();
          moveSelection(key);
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [options, structure]);
}
