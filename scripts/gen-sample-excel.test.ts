/**
 * gen:sample 测试壳（M8-3）：pnpm gen:sample 通过
 * `vitest run --config scripts/vitest.gen-sample.config.ts` 执行本文件。
 * 引擎在 scripts/lib/sampleExport.ts（import @planmini/core/exporter——core 包内
 * 无扩展名导入 Node 原生 TS 无法加载，D-53 同因，故经 vitest 运行器执行，D-65）。
 * 产物：docs/samples/官网改版项目_项目计划_YYYYMMDD.xlsx（已存在则跳过重写）。
 */
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ensureSampleExport } from './lib/sampleExport';

it('样例项目导出 Excel 已生成且内容非空', async () => {
  const fileName = await ensureSampleExport();
  const target = join(import.meta.dirname, '..', 'docs', 'samples', fileName);
  expect(existsSync(target), `${fileName} 应存在`).toBe(true);
  const size = statSync(target).size;
  expect(size).toBeGreaterThan(3000); // 四张工作表的空壳也不止 3KB
  expect(fileName).toMatch(/^官网改版项目_项目计划_\d{8}\.xlsx$/);
  console.log(`样例导出就绪：docs/samples/${fileName}（${size} 字节）`);
});
