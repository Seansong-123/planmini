/**
 * 项目列表页占位（M0）。
 * M2-3 实现新建项目、最近项目卡片与导入入口。
 */
export function ProjectListPage() {
  return (
    <section
      className="mt-10 rounded-lg border border-slate-200 bg-white p-6"
      data-testid="project-list"
    >
      <h2 className="text-lg font-semibold text-slate-900">项目列表</h2>
      <p className="mt-1 text-sm text-slate-500">项目持久化将在 M2 里程碑接入。</p>
    </section>
  );
}
