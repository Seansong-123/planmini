/**
 * 前置任务面板的两类窗格（需求变更 15 / D-83 的展示层拆分，受 400 行约束）。
 * PredecessorPanelPane：勾选面板——搜索 + 候选勾选（摘要禁勾提示）+ 已选列表
 * （类型/滞后/移除）+ 底部「文本模式」切换与「确定」。
 * PredecessorTextPane：文本模式——WBS 编号语法输入 + 「勾选模式」切换与「确定」。
 * 纯展示组件：状态与校验链都在 PredecessorCellEditor。
 */
import type { DependencyType, ScheduledTask } from '@planmini/core';

export const TYPE_OPTIONS: DependencyType[] = ['FS', 'SS', 'FF', 'SF'];

/** 已选依赖条目（面板模式的结构化数据；确认时序列化为文本走既有校验链） */
export interface SelectedDependency {
  taskId: string;
  wbs: string;
  name: string;
  type: DependencyType;
  lag: number;
}

interface PanelPaneProps {
  query: string;
  candidates: ScheduledTask[];
  selectedWbsSet: Set<string>;
  items: SelectedDependency[];
  onQueryChange(value: string): void;
  onToggle(candidate: ScheduledTask): void;
  onChangeType(wbs: string, value: string): void;
  onChangeLag(wbs: string, raw: string): void;
  onRemove(wbs: string): void;
  onSwitchToText(): void;
  onConfirm(): void;
}

interface TextPaneProps {
  text: string;
  onTextChange(value: string): void;
  onSubmit(): void;
  onSwitchToPanel(): void;
}

export function PredecessorPanelPane({
  query,
  candidates,
  selectedWbsSet,
  items,
  onQueryChange,
  onToggle,
  onChangeType,
  onChangeLag,
  onRemove,
  onSwitchToText,
  onConfirm,
}: PanelPaneProps) {
  return (
    <>
      <div className="border-b border-slate-100 p-2">
        <input
          type="text"
          data-testid="predecessor-search"
          aria-label="搜索任务（按 WBS 或名称）"
          placeholder="搜索 WBS / 名称"
          className="h-7 w-full rounded border border-slate-300 px-2 text-xs outline-none focus:border-blue-500"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          autoFocus
        />
      </div>
      <ul className="max-h-40 overflow-y-auto" data-testid="predecessor-candidates">
        {candidates.map((candidate) => (
          <li key={candidate.id}>
            <label
              data-testid={`predecessor-candidate-${candidate.wbs}`}
              className={`flex items-center gap-2 px-2 py-1 hover:bg-blue-50 ${
                candidate.isSummary
                  ? 'cursor-not-allowed text-slate-400'
                  : 'cursor-pointer text-slate-700'
              }`}
              onClick={() => {
                if (candidate.isSummary) onToggle(candidate);
              }}
            >
              <input
                type="checkbox"
                className="h-3 w-3 shrink-0"
                checked={selectedWbsSet.has(candidate.wbs)}
                disabled={candidate.isSummary}
                onChange={() => onToggle(candidate)}
              />
              <span className="truncate" title={`${candidate.wbs} ${candidate.name}`}>
                [{candidate.wbs}] {candidate.name}
              </span>
            </label>
          </li>
        ))}
        {candidates.length === 0 ? <li className="px-2 py-2 text-slate-400">无匹配任务</li> : null}
      </ul>
      <div className="border-t border-slate-100">
        <span className="block px-2 pt-1 text-slate-400">已选前置（默认 FS+0）</span>
        <ul className="max-h-36 overflow-y-auto px-2 pb-1" data-testid="predecessor-selected">
          {items.length === 0 ? (
            <li className="py-1 text-slate-400">未选择前置任务</li>
          ) : (
            items.map((item) => (
              <li
                key={item.wbs}
                data-testid={`predecessor-selected-item-${item.wbs}`}
                className="flex items-center gap-1 py-0.5"
              >
                <span className="w-24 shrink-0 truncate" title={item.name}>
                  [{item.wbs}] {item.name}
                </span>
                <select
                  data-testid={`predecessor-type-select-${item.wbs}`}
                  aria-label={`${item.name} 依赖类型`}
                  className="h-6 rounded border border-slate-300 px-0.5"
                  value={item.type}
                  onChange={(event) => onChangeType(item.wbs, event.target.value)}
                >
                  {TYPE_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  data-testid={`predecessor-lag-input-${item.wbs}`}
                  aria-label={`${item.name} 滞后（工作日，可为负）`}
                  className="h-6 w-14 rounded border border-slate-300 px-1"
                  value={item.lag}
                  onChange={(event) => onChangeLag(item.wbs, event.target.value)}
                />
                <button
                  type="button"
                  data-testid={`predecessor-remove-${item.wbs}`}
                  aria-label={`移除 ${item.name}`}
                  className="px-1 text-red-500 hover:underline"
                  onClick={() => onRemove(item.wbs)}
                >
                  移除
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
      <div className="flex items-center justify-between border-t border-slate-100 px-2 py-1.5">
        <button
          type="button"
          data-testid="predecessor-text-mode-toggle"
          className="text-blue-600 hover:underline"
          onClick={onSwitchToText}
        >
          文本模式
        </button>
        <span className="text-slate-400">Enter / 确定 确认，Esc 取消</span>
        <button
          type="button"
          data-testid="predecessor-confirm"
          className="rounded bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-700"
          onClick={onConfirm}
        >
          确定
        </button>
      </div>
    </>
  );
}

export function PredecessorTextPane({
  text,
  onTextChange,
  onSubmit,
  onSwitchToPanel,
}: TextPaneProps) {
  return (
    <>
      <div className="p-2">
        <input
          type="text"
          data-testid="wbs-editor-predecessors"
          aria-label="前置任务（文本模式）"
          className="h-7 w-full rounded border border-blue-400 px-2 text-xs outline-none"
          value={text}
          autoFocus
          onChange={(event) => onTextChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            event.stopPropagation(); // 不冒泡到面板级 Enter 处理
            onSubmit();
          }}
        />
        <p className="mt-1 text-slate-400">
          语法：WBS 编号+类型+滞后，如 1FS+0；2SS+1（多个用英文分号分隔）
        </p>
      </div>
      <div className="flex items-center justify-between border-t border-slate-100 px-2 py-1.5">
        <button
          type="button"
          data-testid="predecessor-panel-mode-toggle"
          className="text-blue-600 hover:underline"
          onClick={onSwitchToPanel}
        >
          勾选模式
        </button>
        <button
          type="button"
          data-testid="predecessor-confirm"
          className="rounded bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-700"
          onClick={onSubmit}
        >
          确定
        </button>
      </div>
    </>
  );
}
