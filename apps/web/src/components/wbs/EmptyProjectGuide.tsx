/**
 * 空项目三步引导（主文档 2.7）。
 * 空项目时显示「添加第一个任务」与 3 步引导：加任务 → 缩进 → 设依赖。
 */
interface EmptyProjectGuideProps {
  onAddFirstTask(): void;
}

const STEPS = [
  { title: '1. 加任务', desc: '点击「添加第一个任务」，或按工具栏「+任务」' },
  { title: '2. 缩进', desc: '选中任务后按 Tab 降级为子任务，Shift+Tab 升级' },
  { title: '3. 设依赖', desc: '双击「前置任务」列输入 1FS+0 等依赖关系' },
];

export function EmptyProjectGuide({ onAddFirstTask }: EmptyProjectGuideProps) {
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-6 py-16"
      data-testid="empty-guide"
    >
      <h2 className="text-lg font-semibold text-slate-900">添加第一个任务</h2>
      <button
        type="button"
        className="rounded bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700"
        onClick={onAddFirstTask}
        data-testid="empty-add-task"
      >
        添加第一个任务
      </button>
      <ol className="flex gap-8" data-testid="empty-guide-steps">
        {STEPS.map((step) => (
          <li
            key={step.title}
            className="w-56 rounded border border-slate-200 bg-white p-4 text-center"
          >
            <p className="text-sm font-medium text-slate-800">{step.title}</p>
            <p className="mt-1 text-xs text-slate-500">{step.desc}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
