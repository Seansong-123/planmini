import { defineConfig } from 'vitest/config';

/** verify:excel 专用配置：只跑 scripts/verify-excel.test.ts（Node 环境） */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['scripts/verify-excel.test.ts'],
  },
});
