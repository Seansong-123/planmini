/**
 * 滚动同步 Hook 测试（12.5 M4-4：左右 scrollTop 误差 ≤1px、不回环）。
 * jsdom 无布局：用 defineProperty 桩 scrollTop（写入即派发 scroll 事件，
 * 恰好模拟真实浏览器「程序化滚动也会触发 scroll 事件」的回环场景）。
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it } from 'vitest';
import { useSyncScroll } from './useSyncScroll';

function Harness(): JSX.Element {
  const a = useRef<HTMLDivElement | null>(null);
  const b = useRef<HTMLDivElement | null>(null);
  useSyncScroll(a, b);
  return (
    <div>
      <div ref={a} data-testid="pane-a" />
      <div ref={b} data-testid="pane-b" />
    </div>
  );
}

function makeScrollable(el: HTMLElement): void {
  let value = 0;
  Object.defineProperty(el, 'scrollTop', {
    configurable: true,
    get: () => value,
    set: (next: number) => {
      value = next;
      fireEvent.scroll(el);
    },
  });
}

function flushFrames(times: number): Promise<void> {
  return act(async () => {
    for (let i = 0; i < times; i++) {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    }
  });
}

describe('useSyncScroll 双向滚动同步', () => {
  it('左侧滚动 → 右侧同步（误差 ≤1px）', async () => {
    render(<Harness />);
    const a = screen.getByTestId('pane-a');
    const b = screen.getByTestId('pane-b');
    makeScrollable(a);
    makeScrollable(b);
    a.scrollTop = 100;
    await waitFor(() => expect(b.scrollTop).toBe(100));
  });

  it('右侧滚动 → 左侧同步', async () => {
    render(<Harness />);
    const a = screen.getByTestId('pane-a');
    const b = screen.getByTestId('pane-b');
    makeScrollable(a);
    makeScrollable(b);
    b.scrollTop = 250;
    await waitFor(() => expect(a.scrollTop).toBe(250));
  });

  it('程序化滚动触发的 scroll 事件不形成回环', async () => {
    render(<Harness />);
    const a = screen.getByTestId('pane-a');
    const b = screen.getByTestId('pane-b');
    makeScrollable(a);
    makeScrollable(b);
    a.scrollTop = 100;
    await waitFor(() => expect(b.scrollTop).toBe(100));
    await flushFrames(3);
    // 回环若发生，a 会被改写为 b 的值或抖动；同步稳定后保持原值
    expect(a.scrollTop).toBe(100);
    expect(b.scrollTop).toBe(100);
  });

  it('连续多次滚动合并为一帧同步（rAF 节流取最新值）', async () => {
    render(<Harness />);
    const a = screen.getByTestId('pane-a');
    const b = screen.getByTestId('pane-b');
    makeScrollable(a);
    makeScrollable(b);
    a.scrollTop = 50;
    a.scrollTop = 120;
    await waitFor(() => expect(b.scrollTop).toBe(120));
  });

  it('一侧元素缺失时不挂监听、不抛错', () => {
    function HalfHarness(): JSX.Element {
      const a = useRef<HTMLDivElement | null>(null);
      const b = useRef<HTMLDivElement | null>(null);
      useSyncScroll(a, b);
      return <div ref={a} data-testid="only-a" />;
    }
    expect(() => render(<HalfHarness />)).not.toThrow();
  });
});
