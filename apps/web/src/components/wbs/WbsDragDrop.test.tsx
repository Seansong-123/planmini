import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectRepository } from '../../db/projectRepository';
import { resetProjectStoreForTests, useProjectStore } from '../../store/projectStore';
import { resetUiStoreForTests, useUiStore } from '../../store/uiStore';
import { resetClipboardForTests } from '../../store/clipboard';
import { seedAndLoad } from '../../test-helpers/projects';
import { WbsEditor } from './WbsEditor';

beforeEach(() => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  resetClipboardForTests();
});

afterEach(async () => {
  resetProjectStoreForTests();
  resetUiStoreForTests();
  resetClipboardForTests();
  await projectRepository.database.projects.clear();
});

const dataTransfer = (): DataTransferStub => ({
  setData: vi.fn(),
  getData: vi.fn(),
  dropEffect: 'none',
  effectAllowed: 'all',
});
interface DataTransferStub {
  setData: (type: string, value: string) => void;
  getData: (type: string) => string;
  dropEffect: string;
  effectAllowed: string;
}

function rowRect(el: HTMLElement, top: number, height = 32): void {
  el.getBoundingClientRect = () =>
    ({
      top,
      bottom: top + height,
      height,
      width: 1280,
      left: 0,
      right: 1280,
      x: 0,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;
}

/** RTL 的 fireEvent.dragOver 不透传 clientY（jsdom 无 DragEvent），改用原生 MouseEvent 派发 */
function dragOverAt(el: HTMLElement, clientY: number): void {
  fireEvent(el, new MouseEvent('dragover', { bubbles: true, cancelable: true, clientY }));
}

function row(wbs: string): HTMLElement {
  return screen.getByTestId(`wbs-row-${wbs}`);
}

async function setupEditor(spec: Parameters<typeof seedAndLoad>[0]): Promise<void> {
  await seedAndLoad(spec);
  render(<WbsEditor />);
}

describe('拖拽排序（M3-3）', () => {
  it('拖拽预览显示插入线但不写库；落点合法才提交', async () => {
    await setupEditor({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
        { id: 'c', name: '任务三', order: 2 },
      ],
    });
    fireEvent.dragStart(row('1'), { dataTransfer: dataTransfer() });
    rowRect(row('3'), 64);
    dragOverAt(row('3'), 64 + 3);
    // 插入线（行顶 2px 蓝色内阴影）
    expect(row('3').style.boxShadow).toBe('inset 0 2px 0 #2F6BFF');
    // 预览阶段不写库
    expect(useProjectStore.getState().project?.tasks.map((t) => t.id)).toEqual(['a', 'b', 'c']);
    fireEvent.drop(row('3'), { dataTransfer: dataTransfer() });
    expect(useProjectStore.getState().project?.tasks.map((t) => t.id)).toEqual(['b', 'a', 'c']);
    // 松手后插入线消失
    expect(row('2').style.boxShadow).not.toContain('2F6BFF');
  });

  it('放到目标行下方（after）', async () => {
    await setupEditor({
      tasks: [
        { id: 'a', name: '任务一' },
        { id: 'b', name: '任务二', order: 1 },
        { id: 'c', name: '任务三', order: 2 },
      ],
    });
    fireEvent.dragStart(row('1'), { dataTransfer: dataTransfer() });
    rowRect(row('2'), 32);
    dragOverAt(row('2'), 32 + 29);
    fireEvent.drop(row('2'), { dataTransfer: dataTransfer() });
    expect(useProjectStore.getState().project?.tasks.map((t) => t.id)).toEqual(['b', 'a', 'c']);
  });

  it('放到目标内部成为最后一个子任务，行高亮', async () => {
    await setupEditor({
      tasks: [
        { id: 'p', name: '父任务' },
        { id: 'x', name: '游离任务', order: 1 },
      ],
    });
    fireEvent.dragStart(row('2'), { dataTransfer: dataTransfer() });
    rowRect(row('1'), 0);
    dragOverAt(row('1'), 16);
    expect(row('1').className).toContain('bg-blue-100');
    fireEvent.drop(row('1'), { dataTransfer: dataTransfer() });
    const tasks = useProjectStore.getState().project?.tasks ?? [];
    expect(tasks.find((t) => t.id === 'x')?.parentId).toBe('p');
    expect(tasks.find((t) => t.id === 'x')?.order).toBe(0);
  });

  it('拖到自己的子任务：不提交并提示', async () => {
    await setupEditor({
      tasks: [
        { id: 'a', name: '父任务' },
        { id: 'b', name: '子任务', parentId: 'a' },
      ],
    });
    fireEvent.dragStart(row('1'), { dataTransfer: dataTransfer() });
    rowRect(row('1.1'), 32);
    dragOverAt(row('1.1'), 35);
    fireEvent.drop(row('1.1'), { dataTransfer: dataTransfer() });
    const tasks = useProjectStore.getState().project?.tasks ?? [];
    expect(tasks.find((t) => t.id === 'a')?.parentId).toBeNull();
    expect(useUiStore.getState().notice).toBe('不能移动到自己的子任务');
  });

  it('悬停折叠摘要 400ms 自动展开', async () => {
    // 先用真实定时器完成异步播种与渲染，再切 fake timers 推进悬停计时
    // （fake timers 下 Dexie/fake-indexeddb 的内部调度会被冻结，不能覆盖异步设置阶段）
    await setupEditor({
      tasks: [
        { id: 'p', name: '摘要', collapsed: true },
        { id: 'c', name: '子任务', parentId: 'p' },
      ],
    });
    expect(screen.queryByTestId('wbs-row-1.1')).toBeNull();
    vi.useFakeTimers();
    try {
      rowRect(row('1'), 0);
      // dragStart 与 dragOver 必须分属两个 act：同一 act 内批量提交前
      // dragSourceId 尚未生效，dragOver 会因守卫提前返回
      act(() => {
        fireEvent.dragStart(row('1'), { dataTransfer: dataTransfer() });
      });
      act(() => {
        dragOverAt(row('1'), 16);
      });
      act(() => {
        vi.advanceTimersByTime(450);
      });
      expect(screen.getByTestId('wbs-row-1.1')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('关键路径开关隐藏关键列红点，「是/否」文本保持调度真实判定', async () => {
    await setupEditor({
      tasks: [{ id: 'a', name: '主链', duration: 5 }],
    });
    expect(screen.getByTestId('wbs-critical-1')).toBeTruthy();
    expect(within(row('1')).getByTestId('wbs-critical-value-1').textContent).toBe('是');
    fireEvent.click(screen.getByTestId('toolbar-critical'));
    expect(screen.queryByTestId('wbs-critical-1')).toBeNull();
    // 开关关闭只隐藏红点（视觉强调），文本值仍是调度引擎判定结果
    expect(within(row('1')).getByTestId('wbs-critical-value-1').textContent).toBe('是');
    fireEvent.click(screen.getByTestId('toolbar-critical'));
    expect(screen.getByTestId('wbs-critical-1')).toBeTruthy();
    expect(within(row('1')).getByTestId('wbs-critical-value-1').textContent).toBe('是');
  });
});
