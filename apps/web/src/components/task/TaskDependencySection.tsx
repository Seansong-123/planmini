/**
 * 任务详情抽屉·依赖分组（主文档 2.5 / 12.6 M5-1）。
 * 前置任务：可增（按 WBS 编码）/ 删 / 改类型与 lag，非法输入红字提示且不写库；
 * 后继任务：只读列表。摘要任务整体只读。
 * 每次增删改各走一次 updateProject（独立历史）。
 */
import { useState } from 'react';
import type { Project, ScheduledTask } from '@planmini/core';
import { useProjectStore } from '../../store/projectStore';
import { validateNewDependency } from '../../lib/dependencyOps';
import { newId } from '../../lib/id';

const TYPE_OPTIONS = ['FS', 'SS', 'FF', 'SF'] as const;

function summaryIdsOf(tasks: ScheduledTask[]): Set<string> {
  return new Set(tasks.filter((task) => task.isSummary).map((task) => task.id));
}

function TaskName({ id, byId }: { id: string; byId: Record<string, ScheduledTask> }) {
  const task = byId[id];
  return <span className="truncate">{task ? `${task.wbs} ${task.name}` : id}</span>;
}

export function TaskDependencySection({ task }: { task: ScheduledTask }) {
  const schedule = useProjectStore((state) => state.schedule);
  const dependencies = useProjectStore((state) => state.project?.dependencies) ?? [];
  const [addWbs, setAddWbs] = useState('');
  const [error, setError] = useState<string | null>(null);
  const byId = schedule?.byId ?? {};
  const summaryMode = task.isSummary;

  const update = (mutator: (draft: Project) => void): void => {
    useProjectStore.getState().updateProject(mutator, '编辑前置依赖');
  };

  const predecessors = dependencies.filter((dep) => dep.successorId === task.id);
  const successors = dependencies.filter((dep) => dep.predecessorId === task.id);

  const changeType = (depId: string, type: string): void => {
    update((draft) => {
      const dep = draft.dependencies.find((d) => d.id === depId);
      if (!dep) return;
      dep.type = type as typeof dep.type;
    });
  };

  const changeLag = (depId: string, raw: string): void => {
    const value = Number(raw);
    if (!Number.isInteger(value)) return;
    update((draft) => {
      const dep = draft.dependencies.find((d) => d.id === depId);
      if (!dep) return;
      dep.lag = value;
    });
  };

  const removeDep = (depId: string): void => {
    update((draft) => {
      draft.dependencies = draft.dependencies.filter((d) => d.id !== depId);
    });
  };

  const addPredecessor = (): void => {
    const wbs = addWbs.trim();
    setError(null);
    if (!schedule || wbs === '') return;
    const predecessor = schedule.tasks.find((t) => t.wbs === wbs);
    if (!predecessor) {
      setError(`找不到 WBS 编码 ${wbs}`);
      return;
    }
    const reason = validateNewDependency(
      dependencies,
      { predecessorId: predecessor.id, successorId: task.id },
      summaryIdsOf(schedule.tasks),
    );
    if (reason) {
      setError(reason);
      return;
    }
    update((draft) => {
      draft.dependencies.push({
        id: newId(),
        predecessorId: predecessor.id,
        successorId: task.id,
        type: 'FS',
        lag: 0,
      });
    });
    setAddWbs('');
  };

  return (
    <section data-testid="detail-section-deps" className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-900">依赖</h3>
      <div>
        <span className="block text-xs text-slate-500">前置任务</span>
        <ul className="mt-1 space-y-1.5" data-testid="detail-predecessor-list">
          {predecessors.length === 0 ? (
            <li className="text-xs text-slate-400">无前置任务</li>
          ) : (
            predecessors.map((dep) => (
              <li
                key={dep.id}
                className="flex items-center gap-2 text-sm text-slate-700"
                data-testid={`detail-dep-row-${dep.id}`}
              >
                <span className="w-28 shrink-0 truncate" title={byId[dep.predecessorId]?.name}>
                  <TaskName id={dep.predecessorId} byId={byId} />
                </span>
                <select
                  aria-label="依赖类型"
                  className="rounded border border-slate-300 px-1 py-1 text-xs disabled:bg-slate-100"
                  value={dep.type}
                  disabled={summaryMode}
                  onChange={(event) => changeType(dep.id, event.target.value)}
                  data-testid={`detail-dep-type-${dep.id}`}
                >
                  {TYPE_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  aria-label="滞后（工作日）"
                  className="w-16 rounded border border-slate-300 px-1 py-1 text-xs disabled:bg-slate-100"
                  value={dep.lag}
                  disabled={summaryMode}
                  onChange={(event) => changeLag(dep.id, event.target.value)}
                  data-testid={`detail-dep-lag-${dep.id}`}
                />
                {!summaryMode ? (
                  <button
                    type="button"
                    className="text-xs text-red-600 hover:underline"
                    onClick={() => removeDep(dep.id)}
                    data-testid={`detail-dep-delete-${dep.id}`}
                  >
                    删除
                  </button>
                ) : null}
              </li>
            ))
          )}
        </ul>
      </div>
      {!summaryMode ? (
        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="前置 WBS 编码，如 1.2"
            className="w-40 rounded border border-slate-300 px-2 py-1 text-xs focus:border-blue-500 focus:outline-none"
            value={addWbs}
            onChange={(event) => setAddWbs(event.target.value)}
            data-testid="detail-dep-add-wbs"
          />
          <button
            type="button"
            className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
            onClick={addPredecessor}
            data-testid="detail-dep-add"
          >
            添加前置
          </button>
        </div>
      ) : null}
      {error ? (
        <p className="text-xs text-red-600" data-testid="detail-dep-error">
          {error}
        </p>
      ) : null}
      <div>
        <span className="block text-xs text-slate-500">后继任务（只读）</span>
        <ul className="mt-1 space-y-1" data-testid="detail-successor-list">
          {successors.length === 0 ? (
            <li className="text-xs text-slate-400">无后继任务</li>
          ) : (
            successors.map((dep) => (
              <li
                key={dep.id}
                className="flex items-center gap-2 text-sm text-slate-700"
                data-testid={`detail-successor-${dep.successorId}`}
              >
                <span className="truncate">
                  <TaskName id={dep.successorId} byId={byId} />
                </span>
                <span className="text-xs text-slate-500">
                  {dep.type}
                  {dep.lag !== 0 ? ` ${dep.lag > 0 ? '+' : ''}${dep.lag}` : ''}
                </span>
              </li>
            ))
          )}
        </ul>
      </div>
    </section>
  );
}
