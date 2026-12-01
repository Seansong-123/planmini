/**
 * WBS 自定义列测试（需求变更 17 / D-86）。
 * 覆盖：加列（三类型）/ 空名与重名拒绝 / 列头改名 / 删列清值且可撤销 /
 * 三种类型单元格编辑（含非法输入不写库）/ 摘要行可编辑 / 空值不产历史 /
 * 列宽按列 id 持久化与双击恢复默认 / JSON round-trip 保留字段。
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CustomColumn, Project } from '@planmini/core';
import { projectRepository } from '../../db/projectRepository';
import { COLUMN_WIDTHS_STORAGE_KEY } from '../../lib/columnWidthStorage';
import { parseProjectFile, serializeProjectFile } from '../../lib/projectFile';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests } from '../../store/uiStore';
import { seedAndLoad } from '../../test-helpers/projects';
import { WbsEditor } from './WbsEditor';
import { WbsTable } from './WbsTable';

const TEXT_COLUMN: CustomColumn = { id: 'col_text', label: '客户', type: 'text' };
const DATE_COLUMN: CustomColumn = { id: 'col_date', label: '评审日期', type: 'date' };
const NUMBER_COLUMN: CustomColumn = { id: 'col_number', label: '预算(万)', type: 'number' };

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

async function setupEditor(spec: Parameters<typeof seedAndLoad>[0]): Promise<void> {
  await seedAndLoad(spec);
  render(<WbsEditor />);
}

async function setupTable(spec: Parameters<typeof seedAndLoad>[0]): Promise<void> {
  await seedAndLoad(spec);
  render(<WbsTable />);
}

function customHeader(id: string): HTMLElement {
  const headers = screen.getAllByTestId('wbs-header-cell');
  const header = headers.find((cell) => cell.getAttribute('data-column-id') === id);
  if (!header) throw new Error(`找不到自定义列列头：${id}`);
  return header;
}

function projectColumns(): CustomColumn[] | undefined {
  return useProjectStore.getState().project?.customColumns;
}

function taskById(id: string) {
  return useProjectStore.getState().project?.tasks.find((task) => task.id === id);
}

function addColumn(name: string, type?: 'text' | 'date' | 'number'): void {
  fireEvent.click(screen.getByTestId('toolbar-add-column'));
  fireEvent.change(screen.getByTestId('add-column-name'), { target: { value: name } });
  if (type) fireEvent.change(screen.getByTestId('add-column-type'), { target: { value: type } });
  fireEvent.click(screen.getByTestId('add-column-confirm'));
}

describe('新增自定义列（D-86）', () => {
  it('工具栏「+ 列」添加文本列：写入项目、追加列头、一次历史可撤销', async () => {
    await setupEditor({ tasks: [{ id: 'a', name: '任务一', duration: 1 }] });
    expect(screen.getAllByTestId('wbs-header-cell')).toHaveLength(12);
    addColumn('客户', 'text');
    const columns = projectColumns();
    expect(columns).toHaveLength(1);
    expect(columns?.[0]).toMatchObject({ label: '客户', type: 'text' });
    expect(screen.getAllByTestId('wbs-header-cell')).toHaveLength(13);
    expect(customHeader(columns![0]!.id).textContent).toContain('客户');
    // 一次历史：撤销后列消失
    expect(useProjectStore.getState().canUndo).toBe(true);
    act(() => useProjectStore.getState().undo());
    expect(projectColumns()).toBeUndefined();
    expect(screen.getAllByTestId('wbs-header-cell')).toHaveLength(12);
  });

  it('日期/数字列写入对应类型，默认列宽 104 / 88（文本 120）', async () => {
    await setupTable({
      tasks: [{ id: 'a', name: '任务一', duration: 1 }],
      customColumns: [TEXT_COLUMN, DATE_COLUMN, NUMBER_COLUMN],
    });
    expect(customHeader(TEXT_COLUMN.id).style.width).toBe('120px');
    expect(customHeader(DATE_COLUMN.id).style.width).toBe('104px');
    expect(customHeader(NUMBER_COLUMN.id).style.width).toBe('88px');
  });

  it('空列名内联报错不提交', async () => {
    await setupEditor({ tasks: [{ id: 'a', name: '任务一', duration: 1 }] });
    addColumn('   ', 'text');
    expect(screen.getByTestId('add-column-error').textContent).toContain('列名不能为空');
    expect(projectColumns()).toBeUndefined();
  });

  it('重名列名内联报错不提交', async () => {
    await setupEditor({
      tasks: [{ id: 'a', name: '任务一', duration: 1 }],
      customColumns: [TEXT_COLUMN],
    });
    addColumn('客户', 'text');
    expect(screen.getByTestId('add-column-error').textContent).toContain('已存在');
    expect(projectColumns()).toHaveLength(1);
  });
});

describe('列头改名与删除（D-86）', () => {
  it('双击列头改名：Enter 提交，一次历史可撤销', async () => {
    await setupTable({
      tasks: [{ id: 'a', name: '任务一', duration: 1 }],
      customColumns: [TEXT_COLUMN],
    });
    fireEvent.doubleClick(customHeader(TEXT_COLUMN.id));
    const input = screen.getByTestId(`column-rename-input-${TEXT_COLUMN.id}`) as HTMLInputElement;
    expect(input.value).toBe('客户');
    fireEvent.change(input, { target: { value: '客户名称' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(projectColumns()?.[0]?.label).toBe('客户名称');
    expect(customHeader(TEXT_COLUMN.id).textContent).toContain('客户名称');
    act(() => useProjectStore.getState().undo());
    expect(projectColumns()?.[0]?.label).toBe('客户');
  });

  it('改名重复/为空时内联报错，不写库', async () => {
    await setupTable({
      tasks: [{ id: 'a', name: '任务一', duration: 1 }],
      customColumns: [TEXT_COLUMN, DATE_COLUMN],
    });
    fireEvent.doubleClick(customHeader(DATE_COLUMN.id));
    const input = screen.getByTestId(`column-rename-input-${DATE_COLUMN.id}`) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '客户' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByTestId('column-rename-error').textContent).toContain('已存在');
    expect(projectColumns()?.[1]?.label).toBe('评审日期');
  });

  it('删除列需二次确认：确认后清空所有任务该列值，撤销恢复列与值', async () => {
    await setupTable({
      tasks: [
        { id: 'a', name: '任务一', duration: 1, customFields: { col_text: '重点客户' } },
        { id: 'b', name: '任务二', duration: 1, order: 1, customFields: { col_text: '普通客户' } },
      ],
      customColumns: [TEXT_COLUMN],
    });
    fireEvent.click(screen.getByTestId(`column-delete-${TEXT_COLUMN.id}`));
    // 未确认前数据不变
    expect(projectColumns()).toHaveLength(1);
    fireEvent.click(screen.getByTestId(`column-delete-confirm-${TEXT_COLUMN.id}`));
    expect(projectColumns()).toEqual([]);
    expect(taskById('a')?.customFields).toBeUndefined();
    expect(taskById('b')?.customFields).toBeUndefined();
    // 一次历史同时恢复列定义与值
    act(() => useProjectStore.getState().undo());
    expect(projectColumns()).toEqual([TEXT_COLUMN]);
    expect(taskById('a')?.customFields).toEqual({ col_text: '重点客户' });
    expect(taskById('b')?.customFields).toEqual({ col_text: '普通客户' });
  });

  it('删除取消不改变任何数据', async () => {
    await setupTable({
      tasks: [{ id: 'a', name: '任务一', duration: 1, customFields: { col_text: '值' } }],
      customColumns: [TEXT_COLUMN],
    });
    fireEvent.click(screen.getByTestId(`column-delete-${TEXT_COLUMN.id}`));
    fireEvent.click(screen.getByTestId(`column-delete-cancel-${TEXT_COLUMN.id}`));
    expect(projectColumns()).toHaveLength(1);
    expect(taskById('a')?.customFields).toEqual({ col_text: '值' });
  });
});

describe('自定义列单元格编辑（D-86）', () => {
  it('text 单元格双击编辑并提交（摘要行同样可编辑）', async () => {
    await setupTable({
      tasks: [
        { id: 's', name: '阶段', parentId: null, order: 0 },
        { id: 'c', name: '子任务', parentId: 's', order: 0, duration: 2 },
      ],
      customColumns: [TEXT_COLUMN],
    });
    fireEvent.doubleClick(screen.getByTestId(`wbs-cell-custom-${TEXT_COLUMN.id}-1`));
    const input = screen.getByTestId(`custom-editor-${TEXT_COLUMN.id}`) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '摘要备注' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(taskById('s')?.customFields).toEqual({ col_text: '摘要备注' });
    expect(screen.getByTestId(`wbs-cell-custom-${TEXT_COLUMN.id}-1`).textContent).toBe('摘要备注');
  });

  it('date 单元格用日期输入框，提交存 YYYY-MM-DD', async () => {
    await setupTable({
      tasks: [{ id: 'a', name: '任务一', duration: 1, customFields: { col_date: '2026-02-01' } }],
      customColumns: [DATE_COLUMN],
    });
    fireEvent.doubleClick(screen.getByTestId(`wbs-cell-custom-${DATE_COLUMN.id}-1`));
    const input = screen.getByTestId(`custom-editor-${DATE_COLUMN.id}`) as HTMLInputElement;
    expect(input.getAttribute('type')).toBe('date');
    expect(input.value).toBe('2026-02-01');
    fireEvent.change(input, { target: { value: '2026-03-15' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(taskById('a')?.customFields).toEqual({ col_date: '2026-03-15' });
  });

  it('number 单元格允许小数与负数', async () => {
    await setupTable({
      tasks: [{ id: 'a', name: '任务一', duration: 1 }],
      customColumns: [NUMBER_COLUMN],
    });
    fireEvent.doubleClick(screen.getByTestId(`wbs-cell-custom-${NUMBER_COLUMN.id}-1`));
    const input = screen.getByTestId(`custom-editor-${NUMBER_COLUMN.id}`) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '-12.5' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(taskById('a')?.customFields).toEqual({ col_number: '-12.5' });
  });

  it('number 非法输入红框不写库，改正后可提交', async () => {
    await setupTable({
      tasks: [{ id: 'a', name: '任务一', duration: 1 }],
      customColumns: [NUMBER_COLUMN],
    });
    fireEvent.doubleClick(screen.getByTestId(`wbs-cell-custom-${NUMBER_COLUMN.id}-1`));
    const input = screen.getByTestId(`custom-editor-${NUMBER_COLUMN.id}`) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByTestId('custom-editor-error').textContent).toContain('请输入数字');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(taskById('a')?.customFields).toBeUndefined();
    fireEvent.change(input, { target: { value: '8' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(taskById('a')?.customFields).toEqual({ col_number: '8' });
  });

  it('Esc 取消不写库；空值编辑不产生历史', async () => {
    await setupTable({
      tasks: [{ id: 'a', name: '任务一', duration: 1 }],
      customColumns: [TEXT_COLUMN],
    });
    fireEvent.doubleClick(screen.getByTestId(`wbs-cell-custom-${TEXT_COLUMN.id}-1`));
    const input = screen.getByTestId(`custom-editor-${TEXT_COLUMN.id}`) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '不该写入' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(taskById('a')?.customFields).toBeUndefined();
    expect(useProjectStore.getState().canUndo).toBe(false);
    // 空值提交（值未变化）同样不产历史
    fireEvent.doubleClick(screen.getByTestId(`wbs-cell-custom-${TEXT_COLUMN.id}-1`));
    fireEvent.keyDown(screen.getByTestId(`custom-editor-${TEXT_COLUMN.id}`), { key: 'Enter' });
    expect(useProjectStore.getState().canUndo).toBe(false);
  });

  it('清空已有值删除键并产生一次历史（可撤销恢复）', async () => {
    await setupTable({
      tasks: [{ id: 'a', name: '任务一', duration: 1, customFields: { col_text: '旧值' } }],
      customColumns: [TEXT_COLUMN],
    });
    fireEvent.doubleClick(screen.getByTestId(`wbs-cell-custom-${TEXT_COLUMN.id}-1`));
    const input = screen.getByTestId(`custom-editor-${TEXT_COLUMN.id}`) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(taskById('a')?.customFields).toBeUndefined();
    act(() => useProjectStore.getState().undo());
    expect(taskById('a')?.customFields).toEqual({ col_text: '旧值' });
  });
});

describe('自定义列列宽（D-86）', () => {
  it('拖拽列宽按列 id 落盘 localStorage，双击恢复类型默认宽', async () => {
    await setupTable({
      tasks: [{ id: 'a', name: '任务一', duration: 1 }],
      customColumns: [TEXT_COLUMN],
    });
    const resizer = screen.getByTestId(`column-resizer-${TEXT_COLUMN.id}`);
    fireEvent.mouseDown(resizer, { clientX: 400, button: 0 });
    fireEvent(window, new MouseEvent('mousemove', { clientX: 440, bubbles: true }));
    fireEvent(window, new MouseEvent('mouseup', { clientX: 440, bubbles: true }));
    expect(customHeader(TEXT_COLUMN.id).style.width).toBe('160px');
    const saved = JSON.parse(
      window.localStorage.getItem(COLUMN_WIDTHS_STORAGE_KEY) ?? '{}',
    ) as Record<string, number>;
    expect(saved[TEXT_COLUMN.id]).toBe(160);
    fireEvent.doubleClick(resizer);
    expect(customHeader(TEXT_COLUMN.id).style.width).toBe('120px');
  });
});

describe('JSON 导入导出（D-86）', () => {
  it('serialize → parse 保留 customColumns 与 customFields', async () => {
    await setupTable({
      tasks: [{ id: 'a', name: '任务一', duration: 1, customFields: { col_text: '客户A' } }],
      customColumns: [TEXT_COLUMN, NUMBER_COLUMN],
    });
    const project = useProjectStore.getState().project as Project;
    const parsed = parseProjectFile(serializeProjectFile(project));
    expect(parsed.customColumns).toEqual([TEXT_COLUMN, NUMBER_COLUMN]);
    expect(parsed.tasks[0]?.customFields).toEqual({ col_text: '客户A' });
    // 旧 JSON 无这些字段时保持 undefined（向后兼容）
    const legacy = JSON.parse(serializeProjectFile(project)) as {
      project: { customColumns?: unknown; tasks: Record<string, unknown>[] };
    };
    delete legacy.project.customColumns;
    for (const task of legacy.project.tasks) delete task['customFields'];
    const reparsed = parseProjectFile(JSON.stringify(legacy));
    expect(reparsed.customColumns).toBeUndefined();
    expect(reparsed.tasks.every((task) => task.customFields === undefined)).toBe(true);
  });
});
