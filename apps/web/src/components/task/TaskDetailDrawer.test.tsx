/**
 * 任务详情抽屉测试（主文档 2.5 / 12.6 M5-1）。
 * 三组字段（基本/依赖/高级）、ESC 关闭、摘要只读为主、前置可增删改类型与 lag、警告黄条。
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests, useUiStore } from '../../store/uiStore';
import { seedAndLoad, type SeedProjectSpec } from '../../test-helpers/projects';
import { WbsEditor } from '../wbs/WbsEditor';
import { TaskDetailDrawer } from './TaskDetailDrawer';

const SPEC: SeedProjectSpec = {
  startDate: '2026-01-05',
  tasks: [
    { id: 's1', name: '开发阶段', parentId: null, order: 0 },
    {
      id: 't1',
      name: '编码',
      parentId: 's1',
      order: 0,
      duration: 3,
      owner: '张三',
      progress: 40,
      notes: '备注甲',
    },
    { id: 't2', name: '测试', parentId: 's1', order: 1, duration: 2 },
    { id: 't3', name: '上线', type: 'milestone', duration: 0 },
  ],
  deps: [{ predecessorId: 't1', successorId: 't2' }],
};

/** MSO 与依赖冲突：t2 依赖 t1（完成 01-09，后继自然开始 01-12），MSO 设 01-05 */
const CONFLICT_SPEC: SeedProjectSpec = {
  startDate: '2026-01-05',
  tasks: [
    { id: 'a1', name: '需求分析', duration: 5 },
    {
      id: 'a2',
      name: '方案设计',
      duration: 1,
      constraint: { type: 'MSO', date: '2026-01-05' },
    },
  ],
  deps: [{ predecessorId: 'a1', successorId: 'a2' }],
};

function openDetail(id: string): void {
  act(() => {
    useUiStore.getState().openTaskDetail(id);
  });
}

beforeEach(() => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  await projectRepository.database.projects.clear();
});

describe('TaskDetailDrawer 基本字段（M5-1）', () => {
  it('渲染基本/依赖/高级三组字段；开始完成只读；显示 WBS 路径与任务 ID', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('t1');
    expect(screen.getByTestId('task-detail-drawer')).toBeTruthy();
    expect((screen.getByTestId('detail-name') as HTMLInputElement).value).toBe('编码');
    expect((screen.getByTestId('detail-duration') as HTMLInputElement).value).toBe('3');
    expect(screen.getByTestId('detail-start').textContent).toBe('2026-01-05');
    expect(screen.getByTestId('detail-finish').textContent).toBe('2026-01-07');
    expect((screen.getByTestId('detail-owner') as HTMLInputElement).value).toBe('张三');
    expect((screen.getByTestId('detail-progress') as HTMLInputElement).value).toBe('40');
    expect((screen.getByTestId('detail-notes') as HTMLTextAreaElement).value).toBe('备注甲');
    expect(screen.getByTestId('detail-wbs-path').textContent).toContain('开发阶段');
    expect(screen.getByTestId('detail-wbs-path').textContent).toContain('1.1');
    expect(screen.getByTestId('detail-task-id').textContent).toBe('t1');
    expect(screen.getByTestId('detail-section-basic')).toBeTruthy();
    expect(screen.getByTestId('detail-section-deps')).toBeTruthy();
    expect(screen.getByTestId('detail-section-advanced')).toBeTruthy();
  });

  it('编辑名称与工期走 updateProject 写回且进撤销历史', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('t1');
    fireEvent.change(screen.getByTestId('detail-name'), { target: { value: '编码 v2' } });
    fireEvent.change(screen.getByTestId('detail-duration'), { target: { value: '5' } });
    const project = useProjectStore.getState().project;
    const task = project?.tasks.find((t) => t.id === 't1');
    expect(task?.name).toBe('编码 v2');
    expect(task?.duration).toBe(5);
    expect(useProjectStore.getState().canUndo).toBe(true);
    expect(useProjectStore.getState().history.undo.at(-1)?.label).toBe('编辑任务详情');
  });

  it('工期非法输入显示错误且不写库', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('t1');
    fireEvent.change(screen.getByTestId('detail-duration'), { target: { value: '-3' } });
    expect(screen.getByTestId('detail-duration-error').textContent).toContain('工期');
    expect(useProjectStore.getState().project?.tasks.find((t) => t.id === 't1')?.duration).toBe(3);
  });

  it('ESC 关闭抽屉', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('t1');
    expect(screen.getByTestId('task-detail-drawer')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('task-detail-drawer')).toBeNull();
    expect(useUiStore.getState().detailTaskId).toBeNull();
  });

  it('切换类型为里程碑时工期自动置 0（D-41 反向）', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('t1');
    fireEvent.change(screen.getByTestId('detail-type'), { target: { value: 'milestone' } });
    const task = useProjectStore.getState().project?.tasks.find((t) => t.id === 't1');
    expect(task?.type).toBe('milestone');
    expect(task?.duration).toBe(0);
  });
});

describe('TaskDetailDrawer 依赖编辑（M5-1）', () => {
  it('前置行可改类型与 lag', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('t2');
    fireEvent.change(screen.getByTestId('detail-dep-type-d1'), { target: { value: 'SS' } });
    fireEvent.change(screen.getByTestId('detail-dep-lag-d1'), { target: { value: '2' } });
    const deps = useProjectStore.getState().project?.dependencies ?? [];
    expect(deps[0]?.type).toBe('SS');
    expect(deps[0]?.lag).toBe(2);
  });

  it('前置行可删除', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('t2');
    fireEvent.click(screen.getByTestId('detail-dep-delete-d1'));
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(0);
  });

  it('可按 WBS 编码添加前置；默认 FS+0', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('t3');
    fireEvent.change(screen.getByTestId('detail-dep-add-wbs'), { target: { value: '1.2' } });
    fireEvent.click(screen.getByTestId('detail-dep-add'));
    const deps = useProjectStore.getState().project?.dependencies ?? [];
    const added = deps.find((d) => d.successorId === 't3');
    expect(deps).toHaveLength(2);
    expect(added?.predecessorId).toBe('t2');
    expect(added?.type).toBe('FS');
    expect(added?.lag).toBe(0);
  });

  it('非法 WBS / 自依赖显示错误且不写库', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('t2');
    fireEvent.change(screen.getByTestId('detail-dep-add-wbs'), { target: { value: '9.9' } });
    fireEvent.click(screen.getByTestId('detail-dep-add'));
    expect(screen.getByTestId('detail-dep-error').textContent).toContain('找不到');
    fireEvent.change(screen.getByTestId('detail-dep-add-wbs'), { target: { value: '1.2' } });
    fireEvent.click(screen.getByTestId('detail-dep-add'));
    expect(screen.getByTestId('detail-dep-error').textContent).toContain('自己');
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(1);
  });

  it('D-85：抽屉添加前置成环（t2→t1 与既有 t1→t2 闭环）拒绝写入并提示', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('t1');
    // t1 的前置填 t2（WBS 1.2）：既有 t1→t2，再建 t2→t1 即成环
    fireEvent.change(screen.getByTestId('detail-dep-add-wbs'), { target: { value: '1.2' } });
    fireEvent.click(screen.getByTestId('detail-dep-add'));
    expect(screen.getByTestId('detail-dep-error').textContent).toContain('不能形成环');
    expect(useProjectStore.getState().project?.dependencies).toHaveLength(1);
    expect(useProjectStore.getState().project?.dependencies[0]?.predecessorId).toBe('t1');
  });

  it('后继列表只读（无编辑控件）', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('t1');
    expect(screen.getByTestId('detail-successor-t2').textContent).toContain('测试');
    expect(screen.queryByTestId('detail-dep-delete-d1')).toBeNull();
  });
});

describe('TaskDetailDrawer 摘要与警告（M5-1）', () => {
  it('摘要任务只读为主：工期/进度/类型/依赖/约束不可编辑', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('s1');
    expect((screen.getByTestId('detail-duration') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId('detail-progress') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId('detail-type') as HTMLSelectElement).disabled).toBe(true);
    expect(screen.queryByTestId('detail-dep-add')).toBeNull();
    expect((screen.getByTestId('detail-constraint-type') as HTMLSelectElement).disabled).toBe(true);
  });

  it('调度警告黄条展示（MSO 与依赖冲突）', async () => {
    await seedAndLoad(CONFLICT_SPEC);
    render(<TaskDetailDrawer />);
    openDetail('a2');
    const bar = screen.getByTestId('task-warning');
    expect(bar.textContent).toContain('约束');
    expect(
      useProjectStore.getState().schedule?.warnings.some((w) => w.code === 'CONSTRAINT_CONFLICT'),
    ).toBe(true);
  });
});

describe('WBS 行双击打开详情（M5-1）', () => {
  it('双击只读单元格（WBS 列）打开抽屉；名称双击仍进行内编辑不冲突', async () => {
    await seedAndLoad(SPEC);
    render(
      <>
        <WbsEditor />
        <TaskDetailDrawer />
      </>,
    );
    // 开始/完成列已开放行内编辑（需求变更 1 / D-67），详情入口改用仍只读的 WBS 列
    const cell = await screen.findByTestId('wbs-cell-wbs-1.1');
    fireEvent.doubleClick(cell);
    await waitFor(() => {
      expect(useUiStore.getState().detailTaskId).toBe('t1');
    });
    expect(screen.getByTestId('task-detail-drawer')).toBeTruthy();
  });
});

describe('约束编辑（M5-4）', () => {
  it('切换 SNET 未选日期：提示错误且不写库；补日期后写入 SNET', async () => {
    await seedAndLoad(SPEC);
    render(<TaskDetailDrawer />);
    openDetail('t1');
    fireEvent.change(screen.getByTestId('detail-constraint-type'), {
      target: { value: 'SNET' },
    });
    expect(screen.getByTestId('detail-constraint-error').textContent).toContain('日期');
    expect(
      useProjectStore.getState().project?.tasks.find((t) => t.id === 't1')?.constraint.type,
    ).toBe('ASAP');
    fireEvent.change(screen.getByTestId('detail-constraint-date'), {
      target: { value: '2026-01-20' },
    });
    const constraint = useProjectStore
      .getState()
      .project?.tasks.find((t) => t.id === 't1')?.constraint;
    expect(constraint).toEqual({ type: 'SNET', date: '2026-01-20' });
    expect(screen.queryByTestId('detail-constraint-error')).toBeNull();
  });

  it('SNET 切回 ASAP 清除日期', async () => {
    await seedAndLoad({
      startDate: '2026-01-05',
      tasks: [
        {
          id: 't1',
          name: '需求分析',
          duration: 5,
          constraint: { type: 'SNET', date: '2026-01-20' },
        },
      ],
    });
    render(<TaskDetailDrawer />);
    openDetail('t1');
    fireEvent.change(screen.getByTestId('detail-constraint-type'), { target: { value: 'ASAP' } });
    expect(useProjectStore.getState().project?.tasks[0]?.constraint).toEqual({ type: 'ASAP' });
  });
});

describe('M4 遗留：操作提示条改为覆盖层（M5-4）', () => {
  it('wbs-notice 绝对定位不占布局流，父容器 relative', async () => {
    await seedAndLoad({
      startDate: '2026-01-05',
      tasks: [{ id: 't1', name: '需求分析', duration: 5 }],
    });
    render(<WbsEditor />);
    act(() => {
      useUiStore.getState().showNotice('测试提示');
    });
    const notice = screen.getByTestId('wbs-notice');
    expect(notice.className).toContain('absolute');
    const container = notice.parentElement as HTMLElement;
    expect(container.classList.contains('relative')).toBe(true);
  });
});
