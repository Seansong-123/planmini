/**
 * WBS 列宽拖拽调整测试（需求变更 4 / D-70）。
 * 拖拽实时预览并钳制到最小/最大宽度；双击恢复默认；localStorage 持久化；
 * 列宽为 UI 偏好：不产生撤销历史、不进 updateProject。
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests } from '../../store/uiStore';
import { seedAndLoad } from '../../test-helpers/projects';
import { COLUMN_WIDTHS_STORAGE_KEY } from '../../lib/columnWidthStorage';
import { WbsTable } from './WbsTable';

const DEFAULT_NAME_WIDTH = 280;
const NAME_MIN_WIDTH = 80;
const NAME_MAX_WIDTH = 600;
const WBS_MIN_WIDTH = 40;
const DURATION_DEFAULT_WIDTH = 88;

beforeEach(() => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  window.localStorage.removeItem(COLUMN_WIDTHS_STORAGE_KEY);
  resetUiStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  window.localStorage.removeItem(COLUMN_WIDTHS_STORAGE_KEY);
  await projectRepository.database.projects.clear();
});

async function setup(): Promise<{ unmount: () => void }> {
  await seedAndLoad({ tasks: [{ id: 'a', name: '需求分析', duration: 3 }] });
  const rendered = render(<WbsTable />);
  return { unmount: rendered.unmount };
}

function headerCell(field: string): HTMLElement {
  const headers = screen.getAllByTestId('wbs-header-cell');
  const labels = [
    'wbs',
    'name',
    'type',
    'duration',
    'start',
    'finish',
    'predecessors',
    'owner',
    'progress',
    'critical',
    'notes',
  ];
  return headers[labels.indexOf(field)]!;
}

function dragResizer(field: string, fromX: number, toX: number): void {
  const resizer = screen.getByTestId(`column-resizer-${field}`);
  fireEvent.mouseDown(resizer, { clientX: fromX, button: 0 });
  fireEvent(window, new MouseEvent('mousemove', { clientX: toX, bubbles: true }));
  fireEvent(window, new MouseEvent('mouseup', { clientX: toX, bubbles: true }));
}

describe('WBS 列宽拖拽（需求变更 4 / D-70）', () => {
  it('拖拽右缘分隔线：列宽实时变化并落盘 localStorage', async () => {
    await setup();
    const before = headerCell('name').style.width;
    expect(before).toBe(`${DEFAULT_NAME_WIDTH}px`);
    dragResizer('name', 400, 500);
    expect(headerCell('name').style.width).toBe('380px');
    // 行单元格同步生效
    expect(screen.getByTestId('wbs-cell-name-1').style.width).toBe('380px');
    // localStorage 已写入
    const saved = JSON.parse(
      window.localStorage.getItem(COLUMN_WIDTHS_STORAGE_KEY) ?? '{}',
    ) as Record<string, number>;
    expect(saved['name']).toBe(380);
  });

  it('钳制：拖到极小 → 文本列最小 80px；拖到极大 → 上限 600px', async () => {
    await setup();
    dragResizer('name', 400, 0);
    expect(headerCell('name').style.width).toBe(`${NAME_MIN_WIDTH}px`);
    dragResizer('name', 400, 2000);
    expect(headerCell('name').style.width).toBe(`${NAME_MAX_WIDTH}px`);
    // 窄列最小 40px（WBS 列默认 72px）
    dragResizer('wbs', 60, 0);
    expect(headerCell('wbs').style.width).toBe(`${WBS_MIN_WIDTH}px`);
  });

  it('双击分隔线恢复该列默认宽度', async () => {
    await setup();
    dragResizer('name', 400, 500);
    expect(headerCell('name').style.width).toBe('380px');
    fireEvent.doubleClick(screen.getByTestId('column-resizer-name'));
    expect(headerCell('name').style.width).toBe(`${DEFAULT_NAME_WIDTH}px`);
  });

  it('刷新（重挂载）后列宽保留', async () => {
    const { unmount } = await setup();
    dragResizer('duration', 400, 440);
    expect(headerCell('duration').style.width).toBe(`${DURATION_DEFAULT_WIDTH + 40}px`);
    // 模拟刷新：卸载 + 重置 store（重新读 localStorage）+ 重挂载
    unmount();
    resetUiStoreForTests();
    render(<WbsTable />);
    expect(headerCell('duration').style.width).toBe(`${DURATION_DEFAULT_WIDTH + 40}px`);
  });

  it('拖拽列宽不产生撤销历史（不进 updateProject）', async () => {
    await setup();
    dragResizer('name', 400, 500);
    expect(useProjectStore.getState().canUndo).toBe(false);
    expect(useProjectStore.getState().history.undo).toHaveLength(0);
    const project = useProjectStore.getState().project;
    expect(project?.updatedAt).toBeDefined();
    // 任务数据未被列宽操作触碰（updatedAt 由 seed 写入后不变）
    expect(screen.getByTestId('wbs-cell-name-1').textContent).toBe('需求分析');
  });

  it('拖拽期间 body user-select:none，松手恢复', async () => {
    await setup();
    const resizer = screen.getByTestId('column-resizer-name');
    fireEvent.mouseDown(resizer, { clientX: 400, button: 0 });
    expect(document.body.style.userSelect).toBe('none');
    fireEvent(window, new MouseEvent('mouseup', { clientX: 450, bubbles: true }));
    expect(document.body.style.userSelect).toBe('');
  });

  it('拖拽不干扰行选中与双击编辑（热区只在列头边缘）', async () => {
    await setup();
    const row = screen.getByTestId('wbs-row-1');
    fireEvent.click(row);
    expect(useProjectStore.getState().selectedTaskId).toBe('a');
    fireEvent.doubleClick(within(row).getByTestId('wbs-cell-name-1'));
    expect(screen.getByTestId('wbs-editor-name')).toBeTruthy();
  });
});

describe('列宽拖拽热区（P2 缺陷回归）', () => {
  it('热区完全落在列头内部：right 非负，不被 overflow-hidden 裁剪', async () => {
    await setup();
    // 修复前 resizer right:-3 外伸列头右缘，被容器 overflow-hidden 裁掉，
    // 实际可命中只剩内侧 3px；修复后热区 right-0 全在容器内（jsdom 无布局，
    // 用「right 偏移非负 + 父容器 overflow-hidden」结构断言钉住该约束）
    const fields = [
      'wbs',
      'name',
      'type',
      'duration',
      'start',
      'finish',
      'predecessors',
      'owner',
      'progress',
      'critical',
      'notes',
    ];
    for (const field of fields) {
      const resizer = screen.getByTestId(`column-resizer-${field}`);
      const right = parseFloat(resizer.style.right) || 0;
      expect(right, `${field} 列 resizer right 偏移`).toBeGreaterThanOrEqual(0);
      expect(resizer.parentElement?.className).toContain('overflow-hidden');
    }
    // 热区宽度拉到 8px（w-2），覆盖右内边距全宽
    expect(screen.getByTestId('column-resizer-name').className).toContain('w-2');
  });
});
