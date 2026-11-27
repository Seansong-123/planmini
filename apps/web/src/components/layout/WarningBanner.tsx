/**
 * 顶部调度警告条（主文档 12.6 M5-4 / 5.1）。
 * 汇总展示 schedule.warnings（约束冲突、非工作日顺延等）；
 * schedule 错误（ok=false 保留上次有效结果）由 store.scheduleErrors 单独呈现。
 */
import { useProjectStore } from '../../store/projectStore';

export function WarningBanner() {
  const warnings = useProjectStore((state) => state.schedule?.warnings) ?? [];
  if (warnings.length === 0) return null;
  return (
    <div
      className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-700"
      data-testid="warning-banner"
    >
      <span className="font-medium" data-testid="warning-banner-count">
        {warnings.length} 条调度警告
      </span>
      <ul className="mt-1 space-y-0.5">
        {warnings.map((warning) => (
          <li key={`${warning.code}-${warning.message}`} data-testid="warning-banner-item">
            {warning.message}
          </li>
        ))}
      </ul>
    </div>
  );
}
