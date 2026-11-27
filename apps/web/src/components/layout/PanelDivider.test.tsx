/**
 * 分隔条拖拽与面板宽度钳制测试（主文档 2.4.1：左侧面板可拖 480–900px）。
 * jsdom 无 PointerEvent：用带 clientX 的合成 Event 触发（React 按事件类型匹配监听）。
 */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PANEL_DEFAULT_WIDTH, PANEL_MAX_WIDTH, PANEL_MIN_WIDTH } from './layoutConstants';
import { PanelDivider } from './PanelDivider';
import { resetUiStoreForTests, useUiStore } from '../../store/uiStore';

beforeEach(() => {
  resetUiStoreForTests();
});

afterEach(() => {
  resetUiStoreForTests();
});

/** jsdom 无 PointerEvent，手工构造带 clientX 的事件（bubbles 使 React 根代理可捕获） */
function firePointer(
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  target: EventTarget,
  clientX: number,
): void {
  const event = new Event(type, { bubbles: true });
  Object.defineProperty(event, 'clientX', { value: clientX });
  target.dispatchEvent(event);
}

describe('uiStore.setLeftPanelWidth 钳制', () => {
  it('低于 480 取 480，高于 900 取 900，区间内原样保留', () => {
    useUiStore.getState().setLeftPanelWidth(200);
    expect(useUiStore.getState().leftPanelWidth).toBe(PANEL_MIN_WIDTH);
    useUiStore.getState().setLeftPanelWidth(1200);
    expect(useUiStore.getState().leftPanelWidth).toBe(PANEL_MAX_WIDTH);
    useUiStore.getState().setLeftPanelWidth(700);
    expect(useUiStore.getState().leftPanelWidth).toBe(700);
    expect(PANEL_DEFAULT_WIDTH).toBe(640);
  });
});

describe('PanelDivider 拖拽', () => {
  function setup(width: number): { resized: number[] } {
    const resized: number[] = [];
    render(<PanelDivider width={width} onResize={(w) => resized.push(w)} />);
    return { resized };
  }

  it('pointerdown 后水平拖拽更新宽度（600 起拖 +300）', () => {
    const { resized } = setup(600);
    const divider = screen.getByTestId('panel-divider');
    firePointer('pointerdown', divider, 100);
    firePointer('pointermove', window, 400);
    expect(resized).toEqual([900]);
    firePointer('pointerup', window, 400);
    // 松手后不再响应移动
    firePointer('pointermove', window, 800);
    expect(resized).toEqual([900]);
  });

  it('拖拽超出边界时钳制到 480–900', () => {
    const { resized } = setup(640);
    const divider = screen.getByTestId('panel-divider');
    firePointer('pointerdown', divider, 0);
    firePointer('pointermove', window, -500);
    expect(resized[resized.length - 1]).toBe(PANEL_MIN_WIDTH);
    firePointer('pointermove', window, 2000);
    expect(resized[resized.length - 1]).toBe(PANEL_MAX_WIDTH);
    firePointer('pointerup', window, 2000);
  });

  it('拖拽期间禁用文本选择，松手恢复', () => {
    setup(640);
    const divider = screen.getByTestId('panel-divider');
    firePointer('pointerdown', divider, 0);
    expect(document.body.style.userSelect).toBe('none');
    firePointer('pointerup', window, 0);
    expect(document.body.style.userSelect).toBe('');
  });
});

describe('PanelDivider 防御性（回调引用稳定）', () => {
  it('onResize 变更后拖拽仍使用最新回调', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<PanelDivider width={600} onResize={first} />);
    const divider = screen.getByTestId('panel-divider');
    firePointer('pointerdown', divider, 0);
    rerender(<PanelDivider width={600} onResize={second} />);
    firePointer('pointermove', window, 50);
    expect(second).toHaveBeenCalledWith(650);
    expect(first).not.toHaveBeenCalled();
    firePointer('pointerup', window, 50);
  });
});
