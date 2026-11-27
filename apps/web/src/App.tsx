import { Route, Routes } from 'react-router-dom';
import { ProjectListPage } from './pages/ProjectListPage';
import { ProjectEditorPage } from './pages/ProjectEditorPage';

/**
 * 应用路由（M2-3）。
 * / 项目列表；/project/:id 项目编辑页。
 */
export default function App() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-800">
      <Routes>
        <Route path="/" element={<ProjectListPage />} />
        <Route path="/project/:id" element={<ProjectEditorPage />} />
      </Routes>
    </main>
  );
}
