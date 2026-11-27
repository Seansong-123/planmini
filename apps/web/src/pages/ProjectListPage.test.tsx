import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Project } from '@planmini/core';
import { projectRepository } from '../db/projectRepository';
import { ProjectListPage } from './ProjectListPage';

function seedProject(name: string, taskCount: number): Project {
  return {
    schemaVersion: 1,
    id: `seed_${name}`,
    name,
    startDate: '2026-01-05',
    calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 },
    tasks: Array.from({ length: taskCount }, (_, i) => ({
      id: `t${i}`,
      parentId: null,
      order: i,
      name: `任务${i}`,
      type: 'task' as const,
      duration: 1,
      constraint: { type: 'ASAP' as const },
      progress: 0,
      owner: '',
      notes: '',
    })),
    dependencies: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

beforeEach(async () => {
  await projectRepository.database.projects.clear();
});

afterEach(async () => {
  await projectRepository.database.projects.clear();
});

function renderListPage(): void {
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<ProjectListPage />} />
        <Route path="/project/:id" element={<p>编辑页占位</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ProjectListPage', () => {
  it('空库显示空状态', async () => {
    renderListPage();
    expect(await screen.findByTestId('empty-projects')).toBeTruthy();
  });

  it('项目卡片显示名称/更新时间/任务数，按 updatedAt 倒序', async () => {
    const database = projectRepository.database;
    await database.projects.put({ ...seedProject('早期项目', 3) });
    await database.projects.put({
      ...seedProject('最新项目', 5),
      id: 'seed_latest',
      updatedAt: '2026-02-01T00:00:00.000Z',
    });
    renderListPage();
    const cards = await screen.findAllByTestId('project-card');
    expect(cards).toHaveLength(2);
    expect(cards[0]?.textContent).toContain('最新项目');
    expect(cards[0]?.textContent).toContain('5 个任务');
    expect(cards[1]?.textContent).toContain('早期项目');
    expect(cards[1]?.textContent).toContain('3 个任务');
  });

  it('点击打开跳转到项目编辑页', async () => {
    await projectRepository.database.projects.put(seedProject('导航项目', 1));
    renderListPage();
    fireEvent.click(await screen.findByTestId('open-project'));
    expect(await screen.findByText('编辑页占位')).toBeTruthy();
  });

  it('删除需要二次确认，确认后从列表移除', async () => {
    await projectRepository.database.projects.put(seedProject('待删除项目', 1));
    renderListPage();
    fireEvent.click(await screen.findByTestId('delete-project'));
    expect(await screen.findByTestId('delete-warning')).toBeTruthy();
    // 取消不删除
    fireEvent.click(screen.getByTestId('cancel-delete'));
    await waitFor(async () => {
      expect(await projectRepository.list()).toHaveLength(1);
    });
    // 再次删除并确认
    fireEvent.click(screen.getByTestId('delete-project'));
    fireEvent.click(await screen.findByTestId('confirm-delete'));
    await waitFor(async () => {
      expect(await projectRepository.list()).toHaveLength(0);
    });
    expect(await screen.findByTestId('empty-projects')).toBeTruthy();
  });

  it('新建项目按钮打开创建对话框', async () => {
    renderListPage();
    fireEvent.click(await screen.findByTestId('create-project'));
    expect(screen.getByTestId('create-name')).toBeTruthy();
    expect(screen.getByTestId('create-submit')).toBeTruthy();
  });
});
