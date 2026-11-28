/**
 * 底部状态栏（主文档 2.1 / 2.6）。
 * 任务数 / 总工期（工作日）/ 项目起止 / 关键任务数；
 * 选中任务时显示任务名 / 起止日期 / 工期 / 总浮时（12.6 M5-1）。
 */
import { countWorkingDaysInclusive, parseDateOnly } from '@planmini/core';
import { useMemo } from 'react';
import { useProjectStore } from '../../store/projectStore';
import { useUiStore } from '../../store/uiStore';
import { filterVisibleIds } from '../../lib/wbsRows';

export function StatusBar() {
  const project = useProjectStore((state) => state.project);
  const schedule = useProjectStore((state) => state.schedule);
  const selectedTaskId = useProjectStore((state) => state.selectedTaskId);
  const selectedTaskIds = useUiStore((state) => state.selectedTaskIds);

  const taskCount = project?.tasks.length ?? 0;
  const criticalCount = schedule?.tasks.filter((task) => task.isCritical).length ?? 0;
  const selected = selectedTaskId !== null ? schedule?.byId[selectedTaskId] : undefined;
  // 多选态（需求变更 12 / D-79）：按可见行计，≥2 行时显示「已选 N 项」
  const multiCount = useMemo(
    () => (schedule ? filterVisibleIds(schedule.tasks, selectedTaskIds).length : 0),
    [schedule, selectedTaskIds],
  );

  let durationText = '—';
  let rangeText = '—';
  if (schedule && schedule.ok && taskCount > 0 && project) {
    try {
      const days = countWorkingDaysInclusive(
        parseDateOnly(schedule.projectStart),
        parseDateOnly(schedule.projectFinish),
        project.calendar,
      );
      durationText = `${days} 工作日`;
    } catch {
      durationText = '—';
    }
    rangeText = `${schedule.projectStart} → ${schedule.projectFinish}`;
  }

  return (
    <footer
      className="flex items-center gap-6 border-t border-slate-200 bg-white px-4 py-1.5 text-xs text-slate-600"
      data-testid="statusbar"
    >
      <span data-testid="statusbar-tasks">任务 {taskCount}</span>
      <span data-testid="statusbar-duration">总工期 {durationText}</span>
      <span data-testid="statusbar-range">{rangeText}</span>
      <span data-testid="statusbar-critical">关键 {criticalCount}</span>
      {multiCount >= 2 ? (
        <span data-testid="statusbar-selection">已选 {multiCount} 项</span>
      ) : null}
      {selected ? (
        <>
          <span className="ml-auto font-medium text-slate-800" data-testid="statusbar-task-name">
            {selected.name}
          </span>
          <span data-testid="statusbar-task-range">
            {selected.start} → {selected.finish}
          </span>
          <span data-testid="statusbar-task-duration">工期 {selected.duration} 工作日</span>
          <span data-testid="statusbar-task-float">浮时 {selected.totalFloat} 工作日</span>
        </>
      ) : null}
    </footer>
  );
}
