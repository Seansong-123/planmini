import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectRepository } from '../db/projectRepository';
import { serializeProjectFile } from '../lib/projectFile';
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

function renderEditor(id: string): { unmount(): void } {
  return render(
    <MemoryRouter initialEntries={[`/project/${id}`]}>
      <Routes>
        <Route path="/project/:id" element={<ProjectEditorPage />} />
        <Route path="/" element={<p>列表页</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function createAndRenderEditor(name: string): Promise<string> {
  const id = await useProjectStore.getState().createProject({
    name,
    startDate: '2026-01-05',
    calendarTemplate: '5x8',
  });
  resetProjectStoreForTests();
  renderEditor(id);
  return id;
}

describe('ProjectEditorPage', () => {
  it('加载项目并显示顶部栏骨架；空项目显示三步引导', async () => {
    await createAndRenderEditor('编辑页项目');
    expect(await screen.findByTestId('topbar-project-name')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId('topbar-project-name').textContent).toBe('编辑页项目');
    });
    // 空项目：三步引导 + 工具栏；右侧为甘特图（M4），底部状态栏
    expect(screen.getByTestId('empty-guide')).toBeTruthy();
    expect(screen.getByTestId('wbs-toolbar')).toBeTruthy();
    expect(screen.getByTestId('gantt-chart')).toBeTruthy();
    expect(screen.getByTestId('panel-divider')).toBeTruthy();
    expect(screen.getByTestId('statusbar')).toBeTruthy();
    expect(screen.getByTestId('topbar-back')).toBeTruthy();
    expect(screen.getByTestId('topbar-save-status').textContent).toBe('已保存');
    // M6-3：导出 Excel 已可用，点击展开标准/飞书兼容下拉菜单
    expect((screen.getByTestId('topbar-export-excel') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId('topbar-export-excel'));
    expect(screen.getByTestId('export-excel-standard')).toBeTruthy();
    expect(screen.getByTestId('export-excel-feishu')).toBeTruthy();
  });

  it('项目不存在时显示未找到', async () => {
    renderEditor('missing_project');
    expect(await screen.findByTestId('project-not-found')).toBeTruthy();
  });

  it('顶部「导入项目」按钮打开导入向导', async () => {
    await createAndRenderEditor('编辑页项目');
    fireEvent.click(await screen.findByTestId('topbar-import-project'));
    expect(await screen.findByTestId('import-file-input')).toBeTruthy();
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
    await screen.findByTestId('empty-guide');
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

  it('重挂载后旧卸载清理不得清空新一次加载（M7 E2E 发现的 dev 白屏回归）', async () => {
    const created = await projectRepository.create({
      name: '重挂载项目',
      startDate: '2026-01-05',
      calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 },
    });
    const id = created.id;
    resetProjectStoreForTests();
    const { unmount } = renderEditor(id);
    await screen.findByTestId('empty-guide'); // 第一次挂载加载完成，store 持有项目
    const gate: { release: () => void } = { release: () => undefined };
    const writeGate = new Promise<void>((resolve) => {
      gate.release = resolve;
    });
    const updateSpy = vi.spyOn(projectRepository, 'update').mockImplementation(async () => {
      await writeGate;
    });
    unmount(); // 卸载清理：saveNow 卡在被闸住的写盘上
    renderEditor(id); // 重挂载（StrictMode dev 等价场景）：重新加载同一项目
    await screen.findByTestId('empty-guide'); // 新加载完成
    gate.release(); // 放行旧清理的写盘，让 closeProject 守卫在新加载之后落地
    await waitFor(() => {
      // 修复前：旧守卫看到「store 仍持有本项目」而 closeProject，页面永远停在加载中
      expect(useProjectStore.getState().loadStatus).toBe('ready');
      expect(useProjectStore.getState().project?.id).toBe(id);
    });
    expect(screen.getByTestId('topbar-project-name').textContent).toBe('重挂载项目');
    updateSpy.mockRestore();
  });

  it('真实卸载仍清空 store（closeProject 语义保持）', async () => {
    const created = await projectRepository.create({
      name: '卸载清理项目',
      startDate: '2026-01-05',
      calendar: { workdays: [1, 2, 3, 4, 5], holidays: [], hoursPerDay: 8 },
    });
    const id = created.id;
    resetProjectStoreForTests();
    const { unmount } = renderEditor(id);
    await screen.findByTestId('empty-guide');
    unmount();
    await waitFor(() => expect(useProjectStore.getState().project).toBeNull());
    expect(useProjectStore.getState().loadStatus).toBe('idle');
  });
});

describe('TopBar（经编辑页渲染）', () => {
  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:mock'),
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(),
      configurable: true,
      writable: true,
    });
  });

  it('撤销/重做随历史启用与禁用', async () => {
    await createAndRenderEditor('顶部栏项目');
    await screen.findByTestId('topbar-undo');
    const undo = () => screen.getByTestId('topbar-undo') as HTMLButtonElement;
    const redo = () => screen.getByTestId('topbar-redo') as HTMLButtonElement;
    expect(undo().disabled).toBe(true);
    useProjectStore.getState().updateProject((draft) => {
      draft.name = '改名一';
    }, '改名');
    await waitFor(() => expect(undo().disabled).toBe(false));
    fireEvent.click(undo());
    expect(useProjectStore.getState().project?.name).toBe('顶部栏项目');
    expect(redo().disabled).toBe(false);
    fireEvent.click(redo());
    expect(useProjectStore.getState().project?.name).toBe('改名一');
  });

  it('导出 JSON 触发下载', async () => {
    await createAndRenderEditor('顶部栏项目');
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    fireEvent.click(await screen.findByTestId('topbar-export-json'));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(1));
    clickSpy.mockRestore();
  });

  it('导入 JSON 创建新项目并跳转', async () => {
    const sourceId = await useProjectStore.getState().createProject({
      name: '导入源',
      startDate: '2026-01-05',
      calendarTemplate: '5x8',
    });
    const source = await projectRepository.get(sourceId);
    resetProjectStoreForTests();
    await createAndRenderEditor('顶部栏项目');
    await screen.findByTestId('topbar-import-json-input');
    const file = new File([serializeProjectFile(source!)], 'backup.planmini.json', {
      type: 'application/json',
    });
    const input = screen.getByTestId('topbar-import-json-input') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    // 导入后跳转到新项目编辑页，顶部栏显示导入的项目名
    await waitFor(() => {
      expect(screen.getByTestId('topbar-project-name').textContent).toBe('导入源');
    });
    // 导入为新项目：种子 2 个（导入源 + 顶部栏项目）+ 导入副本 = 3 个
    const list = await projectRepository.list();
    expect(list).toHaveLength(3);
    const imported = list.find((p) => p.name === '导入源' && p.id !== sourceId);
    expect(imported).toBeTruthy();
    expect(useProjectStore.getState().project?.id).toBe(imported?.id);
  });

  it('导入非法 JSON 显示错误信息', async () => {
    await createAndRenderEditor('顶部栏项目');
    await screen.findByTestId('topbar-import-json-input');
    const file = new File(['{"format":"other"}'], 'bad.planmini.json', {
      type: 'application/json',
    });
    const input = screen.getByTestId('topbar-import-json-input') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    const banner = await screen.findByTestId('topbar-import-error');
    expect(banner.textContent).toContain('导入失败');
    expect(banner.textContent).toContain('format');
    // 库中只有原种子项目，未创建半成品
    expect(await projectRepository.list()).toHaveLength(1);
  });
});

describe('OPT-1 需求 5 回归：状态栏独立布局行', () => {
  it('状态栏不与 WBS 滚动区叠印：位于滚动容器外的同级布局行（2026-11-28 用户实测缺陷）', async () => {
    await createAndRenderEditor('布局回归项目');
    await screen.findByTestId('statusbar');
    // 空项目没有表格；加一个任务让 WbsTable/滚动容器出现
    fireEvent.click(screen.getByTestId('toolbar-add-task'));
    await screen.findByTestId('wbs-scroll');
    const statusbar = screen.getByTestId('statusbar');
    const editor = screen.getByTestId('wbs-editor');
    const scroll = screen.getByTestId('wbs-scroll');
    // 1) 状态栏不在表格滚动容器内（不随内容滚动/叠印）
    expect(scroll.contains(statusbar)).toBe(false);
    // 2) 状态栏与主工作区是同一 flex column 容器的相邻子级 = 独立布局行
    const leftPanel = editor.parentElement;
    const mainArea = leftPanel?.parentElement;
    expect(mainArea).toBeTruthy();
    expect(statusbar.parentElement).toBe(mainArea?.parentElement);
    // 3) 根因修复结构钉：编辑器根节点可收缩（min-h-0），滚动区 min-h-0 + overflow-auto
    //    —— flexbox min-height:auto 缺失会让编辑器按内容撑开、越过状态栏（jsdom 无布局，
    //    按类名钉住该结构约束）
    expect(editor.className).toContain('min-h-0');
    expect(scroll.className).toContain('min-h-0');
    expect(scroll.className).toContain('overflow-auto');
    // 4) 右面板甘特图同一主工作区：根节点 flex-1 + 内部滚动区独立（底部不叠印）
    const gantt = screen.getByTestId('gantt-chart');
    expect(gantt.className).toContain('flex-1');
    expect(gantt.querySelector('[data-testid=gantt-scroll]')).toBeTruthy();
    expect(gantt.querySelector('[data-testid=gantt-scroll]')?.className).toContain('min-h-0');
  });
});
