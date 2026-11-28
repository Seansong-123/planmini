/**
 * 任务详情抽屉（主文档 2.5 / 12.6 M5-1）。
 * 右侧滑出，三组字段：基本（名称/类型/工期/开始完成只读/负责人/进度/备注）、
 * 依赖（前置可增删改类型与 lag，后继只读，见 TaskDependencySection）、
 * 高级（约束类型/约束日期、WBS 路径、任务 ID 只读）。
 * 调度警告黄色提示条；ESC 关闭；摘要任务只读为主（工期/依赖/约束不可编辑）。
 * 所有修改走 updateProject（进撤销历史）。
 */
import { useEffect, useState } from 'react';
import type { Project, ScheduledTask } from '@planmini/core';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { TaskDependencySection } from './TaskDependencySection';

const CONSTRAINT_LABELS: Record<string, string> = {
  ASAP: 'ASAP（尽早开始）',
  SNET: 'SNET（不早于开始）',
  MSO: 'MSO（必须开始于）',
  FNET: 'FNET（不早于完成）',
};

/** 约束类型需要日期时返回 true */
function constraintNeedsDate(type: string): boolean {
  return type === 'SNET' || type === 'MSO' || type === 'FNET';
}

/** 编辑器：统一走 updateProject（进撤销历史），标签「编辑任务详情」 */
function makeTaskMutator() {
  return (mutator: (draft: Project) => void): void => {
    useProjectStore.getState().updateProject(mutator, '编辑任务详情');
  };
}

function BasicSection({ task, summary }: { task: ScheduledTask; summary: boolean }) {
  const mutate = makeTaskMutator();
  const [durationError, setDurationError] = useState<string | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);
  const patchTask = (
    patch: Partial<
      Pick<Project['tasks'][number], 'name' | 'owner' | 'notes' | 'progress' | 'duration' | 'type'>
    >,
  ): void => {
    mutate((draft) => {
      const target = draft.tasks.find((t) => t.id === task.id);
      if (!target) return;
      Object.assign(target, patch);
    });
  };

  const changeType = (value: string): void => {
    if (value !== 'task' && value !== 'milestone') return;
    // 里程碑工期必须为 0；里程碑切回任务且工期为 0 时自动改 1（D-41）
    const duration = value === 'milestone' ? 0 : task.duration === 0 ? 1 : task.duration;
    patchTask({ type: value, duration });
  };

  const changeDuration = (raw: string): void => {
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > 3650) {
      setDurationError('工期必须为 0–3650 的整数');
      return;
    }
    setDurationError(null);
    patchTask({ duration: value });
  };

  const changeProgress = (raw: string): void => {
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > 100) {
      setProgressError('进度必须为 0–100 的整数');
      return;
    }
    setProgressError(null);
    patchTask({ progress: value });
  };

  return (
    <section data-testid="detail-section-basic" className="space-y-3">
      <h3 className="text-sm font-semibold text-slate-900">基本</h3>
      <div>
        <label htmlFor="detail-name" className="block text-xs text-slate-500">
          任务名称
        </label>
        <input
          id="detail-name"
          type="text"
          className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
          value={task.name}
          autoFocus
          onChange={(event) => patchTask({ name: event.target.value })}
          data-testid="detail-name"
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="detail-type" className="block text-xs text-slate-500">
            类型
          </label>
          <select
            id="detail-type"
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
            value={task.type}
            disabled={summary}
            onChange={(event) => changeType(event.target.value)}
            data-testid="detail-type"
          >
            <option value="task">任务</option>
            <option value="milestone">里程碑</option>
          </select>
        </div>
        <div>
          <label htmlFor="detail-duration" className="block text-xs text-slate-500">
            工期（工作日）
          </label>
          <input
            id="detail-duration"
            type="number"
            min={0}
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
            value={task.type === 'milestone' ? 0 : task.duration}
            disabled={summary || task.type === 'milestone'}
            onChange={(event) => changeDuration(event.target.value)}
            data-testid="detail-duration"
          />
          {durationError ? (
            <p className="mt-1 text-xs text-red-600" data-testid="detail-duration-error">
              {durationError}
            </p>
          ) : null}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <span className="block text-xs text-slate-500">开始（只读）</span>
          <span className="mt-1 block text-sm text-slate-700" data-testid="detail-start">
            {task.start}
          </span>
        </div>
        <div>
          <span className="block text-xs text-slate-500">完成（只读）</span>
          <span className="mt-1 block text-sm text-slate-700" data-testid="detail-finish">
            {task.finish}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="detail-owner" className="block text-xs text-slate-500">
            负责人
          </label>
          <input
            id="detail-owner"
            type="text"
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
            value={task.owner}
            onChange={(event) => patchTask({ owner: event.target.value })}
            data-testid="detail-owner"
          />
        </div>
        <div>
          <label htmlFor="detail-progress" className="block text-xs text-slate-500">
            进度（%）
          </label>
          <input
            id="detail-progress"
            type="number"
            min={0}
            max={100}
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
            value={task.progress}
            disabled={summary}
            onChange={(event) => changeProgress(event.target.value)}
            data-testid="detail-progress"
          />
          {progressError ? (
            <p className="mt-1 text-xs text-red-600" data-testid="detail-progress-error">
              {progressError}
            </p>
          ) : null}
        </div>
      </div>
      <div>
        <label htmlFor="detail-notes" className="block text-xs text-slate-500">
          备注
        </label>
        <textarea
          id="detail-notes"
          rows={2}
          className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
          value={task.notes}
          onChange={(event) => patchTask({ notes: event.target.value })}
          data-testid="detail-notes"
        />
      </div>
    </section>
  );
}

function AdvancedSection({ task, summary }: { task: ScheduledTask; summary: boolean }) {
  const mutate = makeTaskMutator();
  const constraint = task.constraint;
  const [constraintError, setConstraintError] = useState<string | null>(null);
  // 类型先选、日期后补：未带日期的类型选择先存草稿，选完日期一次性提交
  const [draftType, setDraftType] = useState<string | null>(null);
  const effectiveType = draftType ?? constraint.type;
  const needsDate = constraintNeedsDate(effectiveType);

  const commitConstraint = (type: string, date: string | undefined): void => {
    mutate((draft) => {
      const target = draft.tasks.find((t) => t.id === task.id);
      if (!target) return;
      if (constraintNeedsDate(type) && date) {
        target.constraint = { type: type as typeof target.constraint.type, date };
      } else {
        target.constraint = { type: type as typeof target.constraint.type };
      }
    });
  };

  const changeConstraintType = (value: string): void => {
    if (constraintNeedsDate(value) && !constraint.date) {
      setDraftType(value);
      setConstraintError('请先选择约束日期');
      return; // 日期缺失时不写库
    }
    setDraftType(null);
    setConstraintError(null);
    commitConstraint(value, constraint.date);
  };

  const changeConstraintDate = (raw: string): void => {
    const date = raw || undefined;
    const type = draftType ?? constraint.type;
    if (!date && constraintNeedsDate(type)) {
      setConstraintError('请先选择约束日期');
      return;
    }
    setDraftType(null);
    setConstraintError(null);
    commitConstraint(type, date);
  };

  return (
    <section data-testid="detail-section-advanced" className="space-y-3">
      <h3 className="text-sm font-semibold text-slate-900">高级</h3>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="detail-constraint-type" className="block text-xs text-slate-500">
            约束类型
          </label>
          <select
            id="detail-constraint-type"
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
            value={effectiveType}
            disabled={summary}
            onChange={(event) => changeConstraintType(event.target.value)}
            data-testid="detail-constraint-type"
          >
            {Object.entries(CONSTRAINT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="detail-constraint-date" className="block text-xs text-slate-500">
            约束日期
          </label>
          <input
            id="detail-constraint-date"
            type="date"
            className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
            value={constraint.date ?? ''}
            disabled={summary || !needsDate}
            onChange={(event) => changeConstraintDate(event.target.value)}
            data-testid="detail-constraint-date"
          />
        </div>
      </div>
      {constraintError ? (
        <p className="text-xs text-red-600" data-testid="detail-constraint-error">
          {constraintError}
        </p>
      ) : null}
      <div>
        <span className="block text-xs text-slate-500">WBS 路径</span>
        <span className="mt-1 block text-sm text-slate-700" data-testid="detail-wbs-path">
          {wbsPathOf(task)}
        </span>
      </div>
      <div>
        <span className="block text-xs text-slate-500">任务 ID（只读）</span>
        <span className="mt-1 block text-sm text-slate-700" data-testid="detail-task-id">
          {task.id}
        </span>
      </div>
    </section>
  );
}

/** WBS 路径：祖先名称链 + 自身编码，如「开发阶段 / 编码（1.1）」 */
function wbsPathOf(task: ScheduledTask): string {
  const store = useProjectStore.getState();
  const byId = store.schedule?.byId;
  if (!byId) return task.wbs;
  const names: string[] = [];
  let cursor: string | null = task.parentId;
  while (cursor !== null) {
    const parent = byId[cursor];
    if (!parent) break;
    names.unshift(parent.name);
    cursor = parent.parentId;
  }
  const prefix = names.length > 0 ? `${names.join(' / ')} / ` : '';
  return `${prefix}${task.name}（${task.wbs}）`;
}

function WarningBar({ task }: { task: ScheduledTask }) {
  if (task.warnings.length === 0) return null;
  return (
    <div className="space-y-1" data-testid="task-warning">
      {task.warnings.map((warning) => (
        <div
          key={warning.code + warning.message}
          className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-700"
          data-testid={`task-warning-${warning.code}`}
        >
          {warning.message}
        </div>
      ))}
    </div>
  );
}

export function TaskDetailDrawer() {
  const detailTaskId = useUiStore((state) => state.detailTaskId);
  const detailSection = useUiStore((state) => state.detailSection);
  const clearDetailSection = useUiStore((state) => state.clearDetailSection);
  const closeTaskDetail = useUiStore((state) => state.closeTaskDetail);
  const project = useProjectStore((state) => state.project);
  const schedule = useProjectStore((state) => state.schedule);

  useEffect(() => {
    if (!detailTaskId) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') closeTaskDetail();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailTaskId, closeTaskDetail]);

  // ⚙ 快速入口（D-83）：打开抽屉时定位到指定分组（如「依赖」区），定位后复位
  useEffect(() => {
    if (!detailTaskId || detailSection === null) return;
    const selector =
      detailSection === 'deps'
        ? '[data-testid="detail-section-deps"]'
        : detailSection === 'basic'
          ? '[data-testid="detail-section-basic"]'
          : '[data-testid="detail-section-advanced"]';
    const target = document.querySelector<HTMLElement>(selector);
    // jsdom 无 scrollIntoView 实现，存在才调用
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ block: 'start' });
    }
    clearDetailSection();
  }, [detailTaskId, detailSection, clearDetailSection]);

  // 任务被删除后自动关闭，避免残留失效抽屉
  useEffect(() => {
    if (detailTaskId && schedule && schedule.byId[detailTaskId] === undefined) {
      closeTaskDetail();
    }
  }, [detailTaskId, schedule, closeTaskDetail]);

  if (!detailTaskId || !project || !schedule) return null;
  const task = schedule.byId[detailTaskId];
  if (!task) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/40"
      data-testid="task-detail-backdrop"
      onClick={closeTaskDetail}
    >
      <aside
        className="h-full w-[460px] max-w-[92vw] overflow-y-auto bg-white p-6"
        role="dialog"
        aria-label="任务详情"
        data-testid="task-detail-drawer"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="truncate pr-4 text-lg font-semibold text-slate-900">{task.name}</h2>
          <button
            type="button"
            className="shrink-0 text-sm text-slate-500 hover:text-slate-800"
            onClick={closeTaskDetail}
            data-testid="detail-close"
          >
            关闭
          </button>
        </div>
        <div className="space-y-6">
          <WarningBar task={task} />
          <BasicSection task={task} summary={task.isSummary} />
          <TaskDependencySection task={task} />
          <AdvancedSection task={task} summary={task.isSummary} />
        </div>
      </aside>
    </div>
  );
}
