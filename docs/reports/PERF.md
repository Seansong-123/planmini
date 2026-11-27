# M7-3 性能基准报告（1,000 任务）

测量时间：2026-11-28；脚本：`scripts/perf-benchmark.ts`（`pnpm perf`，Node 23.11 原生 TS，Playwright Chromium 无头）；fixture：`fixtures/large-project-1000.json`（100 组 × (1 摘要 + 9 叶子) = 1,000 任务 / 800 依赖，跨度约 2 年）。

## 机器环境

| 项 | 值 |
|---|---|
| 机型/CPU | Intel(R) Core(TM) i5-7267U @ 3.10GHz（x64） |
| 内存 | 8 GB |
| 系统 | macOS 13.7.8（Build 22H730，darwin 22.6.0） |
| Node / pnpm | v23.11.1 / 9.15.4 |
| 浏览器 | Chromium 131.0.6778.33（Playwright build v1148，无头） |

## 指标结果（目标 vs 实测）

| 指标 | 目标（主文档 15.4） | 实测 | 结论 |
|---|---|---|---|
| 首屏加载（1,000 任务） | < 2s | 冷加载 3 次：1093 / 1007 / 934ms，中位 **1007ms** | ✅ 达标 |
| 调度计算（1,000 任务 / 5,000 依赖） | < 200ms | **37.7ms**（core 基准 3 次取最优） | ✅ 达标 |
| 甘特图滚动帧率 | ≥ 50fps | **59.4fps**（rAF 采样 3 秒往返滚动） | ✅ 达标 |

## 测量口径

1. **首屏加载（冷）**：`pnpm build` 生产构建 → vite preview（端口 5210）→ 全新浏览器 context（空缓存）→ 访问应用 origin 前用原始 IndexedDB 冷注入种子（按 Dexie version(1)→IDB v10 的 schema 复刻建库）→ 直接 `goto /project/p_large_1000` 墙钟计时，至 WBS 首行、甘特任务条、状态栏全部渲染完成。domContentLoaded 均 <70ms，主要耗时在 JS 解析/执行 + Dexie 读 1,000 任务 + schedule + 虚拟化首帧。
2. **调度计算**：引用 `packages/core/src/schedule.perf.test.ts`（主文档 4.10 的 CI 门禁，1,000 任务 / 5,000 依赖，预热后 3 次取最优，阈值 200ms）本次实测 37.7ms；与 M1 收口记录（非插桩 ~40ms）一致。
3. **滚动帧率**：编辑页加载完成后，先滚动一次预热（排除首次布局/JIT 干扰），再对 `[data-testid=gantt-scroll]` 做 3 秒下→上往返滚动，`requestAnimationFrame` 计数换算 fps。滚动为逐帧改 `scrollTop`，左右面板经 useSyncScroll（rAF 节流）同步。

## 说明与已知边界

- 加载计时为 Node 侧墙钟（含 goto 导航 + 渲染等待），比「页面可交互」口径略保守；未使用浏览器内 Performance API 长任务分解（如需可后续加 performance.mark）。
- 滚动 fps 在无头渲染下测得；有头窗口因浏览器合成器差异可能略有不同，本环境无法开有头窗口验证（只做无头）。
- 主文档 15.4 的「Excel 导出 < 3s / 内存 < 300MB」两项不属于 M7-3 指令范围（本里程碑只测加载/排期/滚动三项），未测量；ExcelJS chunk 938KB 按需动态加载，仅在点击导出时下载。
- 复现命令：`pnpm build && pnpm perf`（输出 JSON 摘要见下）。

```json
{
  "loadRunsMs": [1093, 1007, 934],
  "loadMedianMs": 1007,
  "scheduleBestMs": 37.7,
  "scrollFps": 59.4
}
```
