import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import App from './App';

afterEach(() => {
  cleanup();
});

describe('App 首页', () => {
  it('显示标题与副标题', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'PlanMini 项目管理' })).toBeTruthy();
    expect(screen.getByText('WBS 计划、甘特图与关键路径，一键导出 Excel。')).toBeTruthy();
  });

  it('显示项目列表占位区块', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 2, name: '项目列表' })).toBeTruthy();
  });
});
