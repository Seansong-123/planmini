// Vitest 全局测试设置：
// - fake-indexeddb（M2 持久化测试）
// - React Testing Library 每个用例后自动 cleanup
// - ResizeObserver 桩（jsdom 缺失；@tanstack/react-virtual 挂载时需要，
//   桩不触发回调，组件回退到 initialRect 计算可视窗口）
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

afterEach(() => {
  cleanup();
});
