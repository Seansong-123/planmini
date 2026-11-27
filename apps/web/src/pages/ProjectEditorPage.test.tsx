import 'fake-indexeddb/auto';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectRepository } from '../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../store/projectStore';
import { ProjectEditorPage } from './ProjectEditorPage';

beforeEach(async () => {
  await projectRepository.database.projects.clear();
  resetProjectStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  await projectRepository.database.projects.clear();
});

function renderEditor(id: string): void {
  render(
    <MemoryRouter initialEntries={[`/project/${id}`]}>
      <Routes>
        <Route path="/project/:id" element={<ProjectEditorPage />} />
        <Route path="/" element={<p>列表页</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ProjectEditorPage', () => {
  it('加载项目并显示顶部栏骨架', async () => {
    const id = await useProjectStore.getState().createProject({
      name: '编辑页项目',
      startDate: '2026-01-05',
      calendarTemplate: '5x8',
    });
    resetProjectStoreForTests();
    renderEditor(id);
    expect(await screen.findByTestId('topbar-project-name')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId('topbar-project-name').textContent).toBe('编辑页项目');
    });
    expect(screen.getByTestId('editor-placeholder')).toBeTruthy();
    expect(screen.getByTestId('topbar-back')).toBeTruthy();
    expect(screen.getByTestId('topbar-save-status').textContent).toBe('已保存');
  });

  it('项目不存在时显示未找到', async () => {
    renderEditor('missing_project');
    expect(await screen.findByTestId('project-not-found')).toBeTruthy();
  });

  it('修改后自动保存写回 IndexedDB', async () => {
    const id = await useProjectStore.getState().createProject({
      name: '自动保存项目',
      startDate: '2026-01-05',
      calendarTemplate: '5x8',
    });
    resetProjectStoreForTests();
    renderEditor(id);
    // 等编辑页就绪（loadProject 完成后再修改，避免覆盖竞态）
    await screen.findByTestId('editor-placeholder');
    useProjectStore.getState().updateProject((draft) => {
      draft.name = '已改名项目';
    }, '改名');
    // 直接轮询 IndexedDB，避免保存状态瞬时通过竞态
    await waitFor(
      async () => {
        const persisted = await projectRepository.get(id);
        expect(persisted?.name).toBe('已改名项目');
      },
      { timeout: 2000 },
    );
    expect(screen.getByTestId('topbar-save-status').textContent).toBe('已保存');
  });
});
