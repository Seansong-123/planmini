import { defineConfig } from 'vitest/config';

/** gen:sample 专用配置：只跑 scripts/gen-sample-excel.test.ts（Node 环境，D-65） */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['scripts/gen-sample-excel.test.ts'],
  },
});
