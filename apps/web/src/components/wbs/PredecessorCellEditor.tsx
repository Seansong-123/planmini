/**
 * 前置任务单元格编辑器（需求变更 15 / D-83，2026-11-28 用户实测反馈）。
 * 双击前置任务格 → 默认「勾选面板」：搜索过滤（200ms 防抖）+ checkbox 勾选
 * （默认 FS+0）+ 类型/滞后就地修改；底部可切「文本模式」（WBS 编号语法，高级
 * 用法），两模式数据互通（面板结果可切文本微调，文本可解析时切回面板映射回勾选）。
 * 确认（Enter / 确定）复用 useWbsEditing → applyPredecessors 既有校验链
 * （自依赖 / 重复 / 摘要端点 / 环），一次 updateProject 一条历史，可撤销；
 * Esc / 点击面板与单元格外 → 取消，不写库。
 * 面板 portal 到 body、fixed 定位锚定单元格：虚拟滚动与横向滚动下跟随单元格
 * （滚动即重算），越界时水平钳制 / 垂直翻转（简单 clamp）。
 * 摘要任务列为候选但禁勾，勾选提示沿用 core 校验语义「摘要任务不能设置依赖」。
 * 窗格展示层拆分见 PredecessorPanelPanes.tsx（400 行约束）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Dependency, DependencyType, ScheduledTask } from '@planmini/core';
import {
  formatPredecessorText,
  parsePredecessorText,
  serializeSelectedItems,
} from '../../lib/predecessorText';
import {
  PredecessorPanelPane,
  PredecessorTextPane,
  TYPE_OPTIONS,
  type SelectedDependency,
} from './PredecessorPanelPanes';

const POPOVER_WIDTH = 360;
/** 仅用于首次翻转判断的估算高度；挂载后按实际 offsetHeight 重算 */
const POPOVER_HEIGHT_ESTIMATE = 420;
const SEARCH_DEBOUNCE_MS = 200;
const VIEWPORT_MARGIN = 8;

export interface PredecessorCellEditorProps {
  task: ScheduledTask;
  /** 全量任务列表（候选来源 + WBS/ID 映射；schedule.tasks 先序 = WBS 序） */
  tasks: ScheduledTask[];
  dependencies: Dependency[];
  /** 提交文本（既有校验链）；成功返回 null 且编辑器随 endEdit 卸载，失败返回错误文案 */
  commit(raw: string): string | null;
  /** 取消编辑（Esc / 外点），不写库 */
  onCancel(): void;
}

function itemsFromDependencies(
  task: ScheduledTask,
  dependencies: Dependency[],
  tasks: ScheduledTask[],
): SelectedDependency[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const result: SelectedDependency[] = [];
  for (const dep of dependencies) {
    if (dep.successorId !== task.id) continue;
    const source = byId.get(dep.predecessorId);
    if (!source) continue;
    result.push({
      taskId: source.id,
      wbs: source.wbs,
      name: source.name,
      type: dep.type,
      lag: dep.lag,
    });
  }
  return result;
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export function PredecessorCellEditor({
  task,
  tasks,
  dependencies,
  commit,
  onCancel,
}: PredecessorCellEditorProps) {
  const [mode, setMode] = useState<'panel' | 'text'>('panel');
  const [items, setItems] = useState<SelectedDependency[]>(() =>
    itemsFromDependencies(task, dependencies, tasks),
  );
  const [text, setText] = useState(() =>
    formatPredecessorText(task.id, dependencies, new Map(tasks.map((t) => [t.id, t.wbs]))),
  );
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const wbsById = useMemo(() => new Map(tasks.map((t) => [t.id, t.wbs])), [tasks]);
  const displayText = useMemo(
    () => formatPredecessorText(task.id, dependencies, wbsById),
    [task.id, dependencies, wbsById],
  );
  const selectedWbsSet = useMemo(() => new Set(items.map((item) => item.wbs)), [items]);
  const candidates = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return tasks
      .filter((t) => t.id !== task.id)
      .filter(
        (t) => q === '' || t.wbs.toLowerCase().includes(q) || t.name.toLowerCase().includes(q),
      );
  }, [tasks, task.id, debouncedQuery]);

  // 定位：锚定单元格（getBoundingClientRect + fixed），滚动/缩放/内容增减时重算；
  // 水平越界钳制到视口内，下方放不下且上方有余量时翻转到单元格上方（简单 clamp）
  useEffect(() => {
    const update = (): void => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = popoverRef.current?.offsetWidth ?? POPOVER_WIDTH;
      const height = popoverRef.current?.offsetHeight ?? POPOVER_HEIGHT_ESTIMATE;
      let left = rect.left;
      if (left + width > window.innerWidth - VIEWPORT_MARGIN) {
        left = Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN);
      }
      let top = rect.bottom + 2;
      if (
        top + height > window.innerHeight - VIEWPORT_MARGIN &&
        rect.top - height > VIEWPORT_MARGIN
      ) {
        top = Math.max(VIEWPORT_MARGIN, rect.top - height - 2);
      }
      setPos((prev) =>
        prev !== null && prev.left === left && prev.top === top ? prev : { left, top },
      );
    };
    update();
    window.addEventListener('resize', update);
    document.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      document.removeEventListener('scroll', update, true);
    };
  }, [items.length, mode]);

  // Esc 取消（window 捕获阶段：优先于全局快捷键与抽屉）
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onCancel();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onCancel]);

  // 外点取消（面板与锚定单元格之外的 mousedown），不写库
  useEffect(() => {
    const onMouseDown = (event: MouseEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (anchorRef.current?.contains(target) === true) return;
      if (popoverRef.current?.contains(target) === true) return;
      onCancel();
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [onCancel]);

  const submit = (raw: string): void => {
    setError(null);
    const commitError = commit(raw);
    if (commitError === null) return; // 成功：hook 已 endEdit，组件随之卸载
    setError(commitError); // 校验拒绝（如环）：面板保持打开并教学式提示
  };

  const confirmPanel = (): void => {
    const raw = serializeSelectedItems(items);
    if (raw === displayText) {
      onCancel(); // 无改动：直接关闭，不写库不产历史
      return;
    }
    submit(raw);
  };

  const toggle = (candidate: ScheduledTask): void => {
    setHint(null);
    if (candidate.isSummary) {
      setHint('摘要任务不能设置依赖'); // 沿用 core 校验语义
      return;
    }
    setItems((prev) => {
      if (prev.some((item) => item.wbs === candidate.wbs)) {
        return prev.filter((item) => item.wbs !== candidate.wbs);
      }
      return [
        ...prev,
        { taskId: candidate.id, wbs: candidate.wbs, name: candidate.name, type: 'FS', lag: 0 },
      ];
    });
  };

  const changeType = (wbs: string, value: string): void => {
    if (!(TYPE_OPTIONS as string[]).includes(value)) return;
    setItems((prev) =>
      prev.map((item) => (item.wbs === wbs ? { ...item, type: value as DependencyType } : item)),
    );
  };

  const changeLag = (wbs: string, raw: string): void => {
    const value = Number(raw);
    if (!Number.isInteger(value)) return;
    setItems((prev) => prev.map((item) => (item.wbs === wbs ? { ...item, lag: value } : item)));
  };

  const removeItem = (wbs: string): void => {
    setItems((prev) => prev.filter((item) => item.wbs !== wbs));
  };

  const switchToText = (): void => {
    setError(null);
    setHint(null);
    setText(serializeSelectedItems(items));
    setMode('text');
  };

  /** 文本 → 面板：解析并映射回勾选；无法映射的条目（编号不存在/摘要/自身）忽略并提示 */
  const switchToPanel = (): void => {
    setError(null);
    setHint(null);
    const parsed = parsePredecessorText(text);
    if (parsed === null) {
      setError('当前文本无法解析为依赖清单，请检查格式（如 1FS+0；2SS+1）后再切换勾选模式');
      return;
    }
    const byWbs = new Map(tasks.map((t) => [t.wbs, t]));
    const mapped = new Map<string, SelectedDependency>();
    let skipped = 0;
    for (const entry of parsed) {
      const source = byWbs.get(entry.wbs);
      if (!source || source.id === task.id || source.isSummary) {
        skipped += 1;
        continue;
      }
      mapped.set(source.wbs, {
        taskId: source.id,
        wbs: source.wbs,
        name: source.name,
        type: entry.type,
        lag: entry.lag,
      });
    }
    setItems([...mapped.values()]);
    if (skipped > 0) setHint(`已忽略 ${skipped} 个无法映射的条目（编号不存在 / 摘要任务 / 自身）`);
    setMode('panel');
  };

  // Enter 确认（面板模式；按钮/下拉/checkbox 交给原生行为，文本输入框自行处理）
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Enter') return;
    const target = event.target;
    if (target instanceof HTMLButtonElement || target instanceof HTMLSelectElement) return;
    if (target instanceof HTMLInputElement && target.type === 'checkbox') return;
    event.preventDefault();
    confirmPanel();
  };

  return (
    <>
      <span
        ref={anchorRef}
        data-testid={`predecessor-anchor-${task.wbs}`}
        className="block w-full truncate rounded-sm border border-blue-400 px-0.5 leading-6"
        title={displayText}
      >
        {displayText || '（勾选前置任务）'}
      </span>
      {createPortal(
        <div
          ref={popoverRef}
          data-testid="predecessor-popover"
          role="dialog"
          aria-label="前置任务选择"
          className="fixed z-50 flex flex-col rounded-md border border-slate-200 bg-white text-xs shadow-lg"
          style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: POPOVER_WIDTH }}
          onKeyDown={handleKeyDown}
        >
          {mode === 'panel' ? (
            <PredecessorPanelPane
              query={query}
              candidates={candidates}
              selectedWbsSet={selectedWbsSet}
              items={items}
              onQueryChange={setQuery}
              onToggle={toggle}
              onChangeType={changeType}
              onChangeLag={changeLag}
              onRemove={removeItem}
              onSwitchToText={switchToText}
              onConfirm={confirmPanel}
            />
          ) : (
            <PredecessorTextPane
              text={text}
              onTextChange={(value) => {
                setText(value);
                if (error !== null) setError(null);
              }}
              onSubmit={() => submit(text.trim())}
              onSwitchToPanel={switchToPanel}
            />
          )}
          {error ? (
            <p
              data-testid="predecessor-error"
              className="border-t border-red-100 bg-red-50 px-2 py-1 text-red-600"
            >
              {error}
            </p>
          ) : null}
          {hint ? (
            <p
              data-testid="predecessor-hint"
              className="border-t border-amber-100 bg-amber-50 px-2 py-1 text-amber-700"
            >
              {hint}
            </p>
          ) : null}
        </div>,
        document.body,
      )}
    </>
  );
}
