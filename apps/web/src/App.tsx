import { ProjectListPage } from './pages/ProjectListPage';

/**
 * 应用壳首页（M0）。
 * 页面导航（项目列表 ↔ 项目编辑）在 M2 接入，不引入 react-router。
 */
export default function App() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-800">
      <div className="mx-auto max-w-3xl px-6 py-16">
        <h1 className="text-3xl font-bold text-slate-900">PlanMini 项目管理</h1>
        <p className="mt-2 text-slate-500">WBS 计划、甘特图与关键路径，一键导出 Excel。</p>
        <ProjectListPage />
      </div>
    </main>
  );
}
