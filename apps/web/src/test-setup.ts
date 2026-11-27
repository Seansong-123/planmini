// Vitest 全局测试设置：
// - fake-indexeddb（M2 持久化测试）
// - React Testing Library 每个用例后自动 cleanup
import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
