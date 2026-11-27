// Vitest 全局测试设置：
// - fake-indexeddb（M2 持久化测试）
// - React Testing Library 每个用例后自动 cleanup
// - ResizeObserver 桩 + clientWidth/Height 模拟（jsdom 缺失/恒为 0；
//   @tanstack/react-virtual 依赖它们计算可视窗口，模拟出 1024x512 视口，
//   32px 行高约渲染 16 行 + overscan）
import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}

const TEST_VIEWPORT = { width: 1024, height: 512 };
Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
  configurable: true,
  get: () => TEST_VIEWPORT.width,
});
Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
  configurable: true,
  get: () => TEST_VIEWPORT.height,
});

afterEach(() => {
  cleanup();
});
