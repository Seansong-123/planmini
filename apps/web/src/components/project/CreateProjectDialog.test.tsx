import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { defaultStartDate, getTemplate } from '../../lib/calendarTemplates';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { getProjectTemplate, PROJECT_TEMPLATES } from '../../templates';
import { CreateProjectDialog } from './CreateProjectDialog';

beforeEach(async () => {
  await projectRepository.database.projects.clear();
  resetProjectStoreForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  await projectRepository.database.projects.clear();
});

describe('CreateProjectDialog', () => {
  it('打开时默认开始日期为今天顺延后的工作日（5x8）', () => {
    render(<CreateProjectDialog open onClose={vi.fn()} onCreated={vi.fn()} />);
    const input = screen.getByTestId('create-start-date') as HTMLInputElement;
    expect(input.value).toBe(defaultStartDate(getTemplate('5x8').calendar));
  });

  it('切换 6x8 模板后按新模板顺延开始日期', () => {
    render(<CreateProjectDialog open onClose={vi.fn()} onCreated={vi.fn()} />);
    fireEvent.click(screen.getByTestId('template-6x8'));
    const input = screen.getByTestId('create-start-date') as HTMLInputElement;
    expect(input.value).toBe(defaultStartDate(getTemplate('6x8').calendar));
  });

  it('填写名称创建项目并回调 onCreated', async () => {
    const onCreated = vi.fn();
    render(<CreateProjectDialog open onClose={vi.fn()} onCreated={onCreated} />);
    fireEvent.change(screen.getByTestId('create-name'), { target: { value: '新车型计划' } });
    fireEvent.click(screen.getByTestId('template-6x8'));
    fireEvent.click(screen.getByTestId('create-submit'));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    const id = onCreated.mock.calls[0]?.[0] as string;
    const persisted = await projectRepository.get(id);
    expect(persisted?.name).toBe('新车型计划');
    expect(persisted?.calendar.workdays).toEqual([1, 2, 3, 4, 5, 6]);
    expect(useProjectStore.getState().project?.id).toBe(id);
  });

  it('名称为空时不能创建', async () => {
    const onCreated = vi.fn();
    render(<CreateProjectDialog open onClose={vi.fn()} onCreated={onCreated} />);
    const submit = screen.getByTestId('create-submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(submit);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(onCreated).not.toHaveBeenCalled();
    expect(await projectRepository.list()).toHaveLength(0);
  });
});

describe('CreateProjectDialog 从模板开始（D-75）', () => {
  it('渲染模板选择区：默认勾选空白项目，4 张模板卡片含名称与任务数', () => {
    render(<CreateProjectDialog open onClose={vi.fn()} onCreated={vi.fn()} />);
    const blank = screen.getByTestId('create-template-blank') as HTMLInputElement;
    expect(blank.checked).toBe(true);
    for (const template of PROJECT_TEMPLATES) {
      const card = screen.getByTestId(`create-template-${template.id}`) as HTMLInputElement;
      expect(card.checked).toBe(false);
      expect(screen.getByText(template.name)).toBeTruthy();
      expect(screen.getByText(`${template.taskCount} 个任务`)).toBeTruthy();
    }
  });

  it('选中模板后名称自动预填「{模板名}副本」且可修改', () => {
    render(<CreateProjectDialog open onClose={vi.fn()} onCreated={vi.fn()} />);
    fireEvent.click(screen.getByTestId('create-template-software-dev'));
    const nameInput = screen.getByTestId('create-name') as HTMLInputElement;
    expect(nameInput.value).toBe('软件研发项目副本');
    fireEvent.change(nameInput, { target: { value: '我的研发计划' } });
    expect(nameInput.value).toBe('我的研发计划');
    // 切换空白项目不覆盖用户已填名称
    fireEvent.click(screen.getByTestId('create-template-blank'));
    expect((screen.getByTestId('create-name') as HTMLInputElement).value).toBe('我的研发计划');
  });

  it('从模板创建：进入编辑页且任务数与依赖数正确', async () => {
    const onCreated = vi.fn();
    render(<CreateProjectDialog open onClose={vi.fn()} onCreated={onCreated} />);
    fireEvent.click(screen.getByTestId('create-template-software-dev'));
    fireEvent.change(screen.getByTestId('create-start-date'), {
      target: { value: '2026-03-02' },
    });
    fireEvent.click(screen.getByTestId('create-submit'));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    const id = onCreated.mock.calls[0]?.[0] as string;
    const template = getProjectTemplate('software-dev');
    const persisted = await projectRepository.get(id);
    expect(persisted?.name).toBe('软件研发项目副本');
    expect(persisted?.tasks).toHaveLength(template.data.tasks.length);
    expect(persisted?.dependencies).toHaveLength(template.data.dependencies.length);
    // 编辑页（store）持有该项目且排期就绪
    expect(useProjectStore.getState().project?.id).toBe(id);
    expect(useProjectStore.getState().schedule?.ok).toBe(true);
    // 进度全部归 0
    for (const task of useProjectStore.getState().project?.tasks ?? []) {
      expect(task.progress).toBe(0);
    }
  });

  it('空白项目路径行为不变：创建后无任务', async () => {
    const onCreated = vi.fn();
    render(<CreateProjectDialog open onClose={vi.fn()} onCreated={onCreated} />);
    fireEvent.change(screen.getByTestId('create-name'), { target: { value: '空白计划' } });
    fireEvent.click(screen.getByTestId('create-submit'));
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    const persisted = await projectRepository.get(onCreated.mock.calls[0]?.[0] as string);
    expect(persisted?.tasks).toHaveLength(0);
    expect(useProjectStore.getState().schedule?.ok).toBe(true);
  });
});
