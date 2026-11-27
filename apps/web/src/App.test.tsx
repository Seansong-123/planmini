import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { projectRepository } from './db/projectRepository';
import App from './App';

afterEach(() => {
  cleanup();
});

describe('App 首页', () => {
  it('显示标题与副标题', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'PlanMini 项目管理' })).toBeTruthy();
    expect(screen.getByText('WBS 计划、甘特图与关键路径，一键导出 Excel。')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: '项目列表' })).toBeTruthy();
  });

  it('显示已有项目', async () => {
    await projectRepository.database.projects.put({
      schemaVersion: 1,
      id: 'seed_home',
      name: '首页项目',
      startDate: '2026-01-05',
      calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 },
      tasks: [],
      dependencies: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText('首页项目')).toBeTruthy();
  });
});
