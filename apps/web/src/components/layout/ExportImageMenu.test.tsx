/**
 * 导出图片菜单测试（需求变更 6 / D-72）。
 * 组件级：菜单展开、PNG/SVG 两项、无任务禁用、loading、失败提示、降分辨率 toast、
 * Escape/外部点击关闭。lib 级（真实下载文件名/光栅化降级）见 ganttImageExport.test。
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project, ScheduleResult } from '@planmini/core';
import { schedule } from '@planmini/core';
import { ExportImageMenu } from './ExportImageMenu';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests, useUiStore } from '../../store/uiStore';

const exportImageMock = vi.hoisted(() => vi.fn());

vi.mock('../../lib/ganttImageExport', () => ({
  exportGanttImage: exportImageMock,
  GanttImageExportError: class extends Error {},
}));

function makeProject(name: string, withTask: boolean): Project {
  return {
    schemaVersion: 1,
    id: 'p_export_img',
    name,
    startDate: '2026-01-05',
    calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 },
    tasks: withTask
      ? [
          {
            id: 't1',
            parentId: null,
            order: 0,
            name: '需求分析',
            type: 'task',
            duration: 5,
            constraint: { type: 'ASAP' },
            progress: 40,
            owner: '',
            notes: '',
          },
        ]
      : [],
    dependencies: [],
    createdAt: '2026-11-28T00:00:00.000Z',
    updatedAt: '2026-11-28T00:00:00.000Z',
  };
}

beforeEach(() => {
  exportImageMock.mockReset();
  exportImageMock.mockResolvedValue({
    fileName: '界面项目_甘特图_20261128.png',
    scale: 2,
    downscaled: false,
  });
  const project = makeProject('界面项目', true);
  useProjectStore.setState({ project, schedule: schedule(project) as ScheduleResult });
  resetUiStoreForTests();
});

afterEach(() => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  vi.restoreAllMocks();
});

function getButton(): HTMLButtonElement {
  return screen.getByTestId('topbar-export-image') as HTMLButtonElement;
}

async function openMenu(): Promise<void> {
  fireEvent.click(getButton());
  expect(await screen.findByTestId('export-image-menu')).toBeTruthy();
}

describe('ExportImageMenu（需求 6 / D-72）', () => {
  it('点击导出图片展开下拉菜单，含 PNG（高清）与 SVG（矢量）两项', async () => {
    render(<ExportImageMenu />);
    await openMenu();
    expect(screen.getByTestId('export-image-png').textContent).toBe('导出 PNG（高清）');
    expect(screen.getByTestId('export-image-svg').textContent).toBe('导出 SVG（矢量）');
  });

  it('SVG 导出：以当前缩放级别调用导出编排', async () => {
    render(<ExportImageMenu />);
    await openMenu();
    fireEvent.click(screen.getByTestId('export-image-svg'));
    await waitFor(() => {
      expect(exportImageMock).toHaveBeenCalledTimes(1);
    });
    const [project, , format, options] = exportImageMock.mock.calls[0] as unknown as [
      Project,
      ScheduleResult,
      string,
      { zoom: string },
    ];
    expect(format).toBe('svg');
    expect(options.zoom).toBe('day');
    expect(project.id).toBe('p_export_img');
  });

  it('PNG 导出成功且降分辨率时 toast 提示', async () => {
    exportImageMock.mockResolvedValue({
      fileName: '界面项目_甘特图_20261128.png',
      scale: 0.8,
      downscaled: true,
    });
    render(<ExportImageMenu />);
    await openMenu();
    fireEvent.click(screen.getByTestId('export-image-png'));
    await waitFor(() => {
      expect(useUiStore.getState().notice).toContain('降低导出分辨率');
    });
  });

  it('无任务时按钮禁用（任务数 0 不允许导出）', async () => {
    const empty = makeProject('空项目', false);
    useProjectStore.setState({ project: empty, schedule: schedule(empty) as ScheduleResult });
    render(<ExportImageMenu />);
    expect(getButton().disabled).toBe(true);
    fireEvent.click(getButton());
    expect(screen.queryByTestId('export-image-menu')).toBeNull();
  });

  it('导出失败显示错误提示；导出期间按钮 loading', async () => {
    exportImageMock.mockRejectedValue(new Error('canvas unavailable'));
    render(<ExportImageMenu />);
    await openMenu();
    fireEvent.click(screen.getByTestId('export-image-png'));
    expect(getButton().textContent).toBe('导出中…');
    expect(await screen.findByTestId('export-image-error')).toBeTruthy();
    await waitFor(() => {
      expect(getButton().textContent).toBe('导出图片');
    });
  });

  it('Escape 关闭菜单；外部点击关闭', async () => {
    render(<ExportImageMenu />);
    await openMenu();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('export-image-menu')).toBeNull();
    });
    fireEvent.click(getButton());
    expect(await screen.findByTestId('export-image-menu')).toBeTruthy();
    fireEvent.pointerDown(document.body);
    await waitFor(() => {
      expect(screen.queryByTestId('export-image-menu')).toBeNull();
    });
  });
});
