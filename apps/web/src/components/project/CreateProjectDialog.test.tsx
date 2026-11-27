import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { defaultStartDate, getTemplate } from '../../lib/calendarTemplates';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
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
