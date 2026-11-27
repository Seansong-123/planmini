/**
 * 底部状态栏（主文档 2.1 / 2.6）。
 * 任务数 / 总工期（工作日）/ 项目起止 / 关键任务数。
 */
import { countWorkingDaysInclusive, parseDateOnly } from '@planmini/core';
import { useProjectStore } from '../../store/projectStore';

export function StatusBar() {
  const project = useProjectStore((state) => state.project);
  const schedule = useProjectStore((state) => state.schedule);

  const taskCount = project?.tasks.length ?? 0;
  const criticalCount = schedule?.tasks.filter((task) => task.isCritical).length ?? 0;

  let durationText = '—';
  let rangeText = '—';
  if (schedule && schedule.ok && taskCount > 0) {
    try {
      const days = countWorkingDaysInclusive(
        parseDateOnly(schedule.projectStart),
        parseDateOnly(schedule.projectFinish),
        project!.calendar,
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
    </footer>
  );
}
