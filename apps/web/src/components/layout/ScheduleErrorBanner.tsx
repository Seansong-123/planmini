/**
 * 编辑页顶部排期校验错误条（D-85）。
 * schedule ok=false 时 store 保留上次有效排期并把错误放在 scheduleErrors——
 * 此前只有 WarningBar 的警告展示，错误明细无出口，导出失败时用户无从定位。
 * 逐条展示错误（错误码中文化 + 涉及任务），任务名可点击定位选中；
 * 含 CYCLE/SUMMARY_DEPENDENCY 时给出「去依赖区检查」自愈引导（不自动改数据）。
 */
import { useProjectStore } from '../../store/projectStore';
import { scheduleErrorCodeLabel, formatTaskLabel } from '../../lib/scheduleErrorText';

export function ScheduleErrorBanner() {
  const errors = useProjectStore((state) => state.scheduleErrors);
  const byId = useProjectStore((state) => state.schedule?.byId) ?? {};
  const selectTask = useProjectStore((state) => state.selectTask);
  if (errors.length === 0) return null;
  const needsDependencyCheck = errors.some(
    (error) => error.code === 'CYCLE' || error.code === 'SUMMARY_DEPENDENCY',
  );
  return (
    <div
      className="border-b border-red-200 bg-red-50 px-4 py-1.5 text-xs text-red-700"
      data-testid="schedule-error-banner"
    >
      <span className="font-medium" data-testid="schedule-error-count">
        项目数据存在 {errors.length} 项排期校验问题（展示上次有效排期，已阻止导出）
      </span>
      <ul className="mt-1 space-y-0.5">
        {errors.map((error, index) => (
          <li key={`${error.code}-${index}`} data-testid="schedule-error-item">
            {scheduleErrorCodeLabel(error.code)}
            {'：'}
            {error.taskIds
              .map((id) => byId[id])
              .filter((task) => task !== undefined)
              .map((task, taskIndex) => (
                <span key={task.id}>
                  {taskIndex > 0 ? '、' : ''}
                  <button
                    type="button"
                    className="text-red-800 underline underline-offset-2 hover:text-red-950"
                    onClick={() => selectTask(task.id)}
                    data-testid="schedule-error-task"
                  >
                    「{formatTaskLabel(task)}」
                  </button>
                </span>
              ))}
            {error.taskIds.some((id) => byId[id] === undefined) ? error.message : ''}
          </li>
        ))}
      </ul>
      {needsDependencyCheck ? (
        <p className="mt-1" data-testid="schedule-error-hint">
          可打开相关任务的详情抽屉，在「依赖」区检查或删除非法依赖；问题修复后此提示自动消失。
        </p>
      ) : null}
    </div>
  );
}
