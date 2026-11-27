/**
 * verify:excel 测试壳（主文档 7.6 / 12.7 M6-4）。
 * 引擎在 scripts/verify-excel.ts；pnpm verify:excel 通过
 * `vitest run --config scripts/vitest.config.ts` 执行本文件。
 * 任一读回断言失败 → 本测试失败 → vitest 退出码 1（CI 断言语义）。
 */
import { describe, expect, it } from 'vitest';
import { runVerifyExcel } from './verify-excel';

describe('verify-excel 读回断言（标准算例 fixture）', () => {
  it('标准模式 + 摘要样式变体 + dateAsText 模式全部断言通过', async () => {
    const report = await runVerifyExcel();
    const failed = report.checks.filter((check) => !check.ok);
    console.log(JSON.stringify(report, null, 2));
    expect(
      report.ok,
      `失败项：${failed.map((check) => `${check.name}${check.detail ? ` — ${check.detail}` : ''}`).join('; ') || '无'}`,
    ).toBe(true);
    expect(report.checks.length).toBeGreaterThan(0);
  }, 120000);
});
