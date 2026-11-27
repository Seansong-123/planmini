/**
 * 项目列表页（主文档 12.3 M2-3）。
 * 卡片：名称 / 更新时间 / 任务数；按 updatedAt 倒序；打开 / 删除（二次确认）。
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Project } from '@planmini/core';
import { projectRepository } from '../db/projectRepository';
import { formatDateTime } from '../lib/dateFormat';
import { Dialog } from '../components/common/Dialog';
import { CreateProjectDialog } from '../components/project/CreateProjectDialog';

export function ProjectListPage() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleting, setDeleting] = useState<Project | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    setProjects(await projectRepository.list());
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const confirmDelete = async (): Promise<void> => {
    if (!deleting) return;
    await projectRepository.delete(deleting.id);
    setDeleting(null);
    await reload();
  };

  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-bold text-slate-900">PlanMini 项目管理</h1>
      <p className="mt-2 text-slate-500">WBS 计划、甘特图与关键路径，一键导出 Excel。</p>
      <section
        className="mt-10 rounded-lg border border-slate-200 bg-white p-6"
        data-testid="project-list"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">项目列表</h2>
          <button
            type="button"
            className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            onClick={() => setCreateOpen(true)}
            data-testid="create-project"
          >
            新建项目
          </button>
        </div>
        {projects === null ? (
          <p className="mt-6 text-sm text-slate-500">加载中…</p>
        ) : projects.length === 0 ? (
          <p className="mt-6 text-sm text-slate-500" data-testid="empty-projects">
            还没有项目，点击「新建项目」开始。
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {projects.map((project) => (
              <li
                key={project.id}
                className="flex items-center justify-between rounded border border-slate-200 px-4 py-3"
                data-testid="project-card"
              >
                <div>
                  <h3 className="font-medium text-slate-900">{project.name}</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    更新于 {formatDateTime(project.updatedAt)} · {project.tasks.length} 个任务
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="rounded border border-blue-600 px-3 py-1.5 text-sm text-blue-600 hover:bg-blue-50"
                    onClick={() => navigate(`/project/${project.id}`)}
                    data-testid="open-project"
                  >
                    打开
                  </button>
                  <button
                    type="button"
                    className="rounded border border-red-500 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50"
                    onClick={() => setDeleting(project)}
                    data-testid="delete-project"
                  >
                    删除
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CreateProjectDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => navigate(`/project/${id}`)}
      />

      <Dialog
        open={deleting !== null}
        title="删除项目"
        onClose={() => setDeleting(null)}
        footer={
          <>
            <button
              type="button"
              className="rounded border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              onClick={() => setDeleting(null)}
              data-testid="cancel-delete"
            >
              取消
            </button>
            <button
              type="button"
              className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              onClick={() => void confirmDelete()}
              data-testid="confirm-delete"
            >
              删除
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600" data-testid="delete-warning">
          确认删除项目「{deleting?.name ?? ''}」？删除后不可恢复。
        </p>
      </Dialog>
    </div>
  );
}
