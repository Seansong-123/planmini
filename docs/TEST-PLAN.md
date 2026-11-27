# TEST-PLAN（M7-4 冒烟与可访问性）

测量时间：2026-11-28。E2E 框架：Playwright 1.49.1（配置 `apps/web/playwright.config.ts`，webServer = vite dev :5200，仅本地运行）。
执行命令：`pnpm e2e`（= `pnpm --filter @planmini/web e2e`）。浏览器安装：`npx playwright install chromium webkit firefox`（Chromium 131 / WebKit 18.x / Firefox 132，Playwright 官方构建 v1148/v1466）。

## 1. 用例清单

| 用例 | 文件 | 浏览器 | 内容 |
|---|---|---|---|
| 15.5 主流程 | `e2e/main-flow.spec.ts` | Chromium（按主文档 14.9 口径仅 Chromium） | 新建项目 → 5 根级任务 → 依赖链 → 日期断言 → 甘特条/里程碑计数与关键红色 → 拖拽 +2 工作日 → 撤销 → 导出 Excel → ExcelJS 读回 |
| 冒烟（核心流程） | `e2e/smoke.spec.ts` | Chromium / WebKit / Firefox | 新建 → 加 2 任务 → 改工期 → 看甘特（日期/条数）→ 导出 Excel 下载 |
| axe 扫描 | `e2e/smoke.spec.ts` | Chromium / WebKit / Firefox | 项目列表页 + 编辑页全页扫描，无 serious/critical 违规 |

## 2. 结果（2026-11-28，本机 Intel i5-7267U / macOS 13.7.8）

| 用例 | Chromium | WebKit | Firefox |
|---|---|---|---|
| 主流程（15.5） | ✅ 5.7s | ⏭ 按口径跳过 | ⏭ 按口径跳过 |
| 冒烟 | ✅ | ✅ | ✅ |
| axe 无 serious/critical | ✅ | ✅ | ✅ |

`pnpm e2e` 全绿：7 passed / 2 skipped（跳过原因 = 主流程按 14.9 仅 Chromium 执行，非失败）。

## 3. axe 扫描明细

- 项目列表页：无违规（既有 UI 全部通过）。
- 编辑页修复前 2 项 serious：
  1. `color-contrast`：保存状态「已保存」用 `text-green-600`（白底 3.3:1）→ 改 `text-green-800`（5.6:1，WCAG AA）；
  2. `scrollable-region-focusable`：WBS 与甘特两个滚动容器不可键盘聚焦 → 加 `tabIndex=0` + `aria-label`（「WBS 任务列表」/「甘特图」）。
- 修复后三浏览器扫描均无 serious/critical；组件测试已钉住滚动容器可聚焦（WbsTable/GanttChart 各 1 条回归用例）。
- 剩余非 serious/critical 提示（如 moderate 及以下）不阻塞验收，见「已知小问题」。

## 4. 已知小问题（不阻塞验收）

1. axe moderate 级提示：表格类布局（WBS 树表自绘 div）存在少量 `landmark-unique` / `region` 类建议性提示；核心操作均有原生按钮/输入与 label，键盘走查可用（工具栏按钮 Tab 可达，Enter 新增、F2 重命名、Ctrl+Z 撤销等快捷键见主文档 2.6）。
2. dev 模式 CSS 由 JS 注入，axe 需等样式就绪：测试用 `main` 元素背景色 = slate-50 作就绪门；曾观察到并行三浏览器压冷 dev server 时列表页出现大面积误报 contrast（样式未就绪所致），加门后消除。
3. WebKit/Firefox 仅冒烟级覆盖（不跑主流程完整断言），与主文档 14.9 口径一致。

## 5. 修复记录（本里程碑随 M7 引入）

- TopBar 保存状态对比度（ accessibility 修复）。
- WbsTable / GanttChart 滚动容器键盘可聚焦（accessibility 修复）。
- 以上两处均为 axe serious 违规修复，不属于功能范围扩大。

## 6. 覆盖边界与人工项

- 浏览器矩阵为 macOS 本机 Playwright 官方构建；Win10/11 + Chrome/Edge/True Safari 17（F-28）按主文档属人工 UAT，不在本自动化范围。
- 真机飞书导入（F-23）按 docs/FEISHU-IMPORT.md 由用户 UAT。
