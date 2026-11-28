import { defineConfig } from 'vitest/config';

/** verify:excel 专用配置：跑 scripts/ 下的 Node 环境测试（Excel 读回校验 + 扩展产物断言 D-77 + CHANGELOG 版本解析 D-82） */
export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'scripts/verify-excel.test.ts',
      'scripts/build-extension.test.ts',
      'scripts/lib/changelog.test.ts',
    ],
  },
});
