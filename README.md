# PlanMini

[English](README.en.md) | [简体中文](README.md)

MS Project 核心功能最小化复刻：**WBS 计划 + 甘特图 + CPM 自动排期 + Excel 导出**。
纯前端本地应用——数据只存浏览器 IndexedDB，无后端、无登录、无云同步；支持导入
MS Project XML / Excel 接管在 MS Project 里做了一半的计划，导出兼容飞书表格。

## 功能清单（P0）

- 单项目管理：新建（名称 / 开始日期 / 5x8、6x8、7x8 日历模板；内置 4 套经典模板
  一键套用——软件研发 / 产品发布 / 营销活动 / 网站改版，套用后改排期与内容再重
  命名，详见 `docs/TEMPLATES.md`）、自动保存、项目 JSON 导入/导出（备份与恢复）；
- WBS 树表：任务/子任务/里程碑、行内编辑（名称、工期、开始、完成、前置任务、
  负责人、进度、备注）、列宽拖拽调整（localStorage 记忆）、缩进/降级、拖拽排序、
  复制粘贴、手动重点关注标记（★）、虚拟滚动（5,000 任务量级）；
- 自动排期：FS/SS/FF/SF 四种依赖 + 正负滞后（工作日）、ASAP/SNET/MSO/FNET 约束、
  CPM 正推/逆推、关键路径红点与高亮、总浮时、非工作日顺延、循环依赖拦截；
  开始列编辑写 SNET 约束，被前置依赖顶回时显式提示；完成列编辑按工作日反算工期；
- 甘特图：日/周/月/季缩放、任务条/摘要条/里程碑/进度填充、条上任务名称、依赖箭头、
  今日线、非工作日阴影、左右面板同步滚动与折叠联动；
- 甘特拖拽：移动任务条（写 SNET 约束）、拖右端改工期、拖连线建依赖、点选箭头删除；
- 本地文件导入：MS Project XML（推荐）/ Excel（.xlsx/.xlsm）→ 新项目，含列映射
  与「按依赖重排期 / 保留导入日期」两种模式；原生 .mpp 支持一键本地转换导入
  （可选转换器包，一次性安装 `pnpm fetch:mpp`，转换跑在本机 127.0.0.1:8377，
  数据不出本机，见 `docs/MPP-CONVERTER.md`）；
- Excel 导出：任务清单、依赖关系、项目日历、导出说明四张工作表，标准导出（真实
  日期单元格）与飞书兼容导出（日期文本）；「关键路径」列区分手动标记「是(手动)」
  与计算关键「是」；
- 甘特图图片导出：全项目甘特图一键导出 PNG（高清 2x）与 SVG（矢量），含标题、
  图例、时间轴、任务行、依赖箭头与手动标记，可直接插入 PPT（纯浏览器 API，
  零新增依赖）；
- PWA：首次在线访问后全部静态资源预缓存，断网刷新可用，可安装到桌面；
- 撤销/重做、键盘快捷键、可访问性（axe 扫描无 serious/critical）。

不做（P1/P2 路线图）：资源管理、基线、打印/PDF、多项目、多人协作、云同步
（.mpp 已通过可选本地转换器支持，见功能清单）。

## 10 分钟跑起来

环境要求：Node ≥ 23（scripts 目录用 Node 原生 TS 运行）、pnpm 9（`corepack enable`
或 `npm i -g pnpm`）。

```bash
pnpm install          # 安装依赖
pnpm dev              # 启动开发服务器（默认 http://localhost:5173）
```

生产构建与本地预览：

```bash
pnpm build            # 构建 packages + apps/web/dist（含 PWA 产物）
pnpm --filter @planmini/web exec vite preview   # 本地预览生产构建
```

导入 `fixtures/sample-project.planmini.json`（项目列表页 → 导入 JSON）即可看到
20 任务的示例项目；或用种子脚本把样例灌进专用浏览器 Profile：

```bash
pnpm seed:sample      # 样例写入持久 Chromium Profile + 生成导入文件
pnpm demo:sample      # 用同一 Profile 打开演示（样例已在列表）
```

## 日常使用（免终端）

不想开终端时，在 Finder 双击仓库根目录的脚本即可（macOS）：

- **启动**：双击 `启动PlanMini.command`。首次运行会自动安装依赖并构建（约
  2-3 分钟，只需一次）；之后自动后台启动本地服务并打开浏览器
  （http://localhost:4173）。服务已在运行时不会重复启动，直接打开浏览器。
  关闭弹出的终端窗口不影响服务；停止请双击 `停止PlanMini.command`
  （只停 4173 端口，不动其他进程）。运行日志在 `.local/preview.log`。
- **更省事**：浏览器打开后把 PlanMini 安装为 PWA 到桌面——Chrome / Edge 在
  地址栏右侧找「安装」图标（没有则在右上角菜单里选「安装应用」/「将此站点
  作为应用安装」）。安装后双击桌面图标即可离线使用，无需启动任何服务。
- **零服务（浏览器扩展）**：`pnpm build:extension` 可把 PlanMini 打包成
  Chrome / Edge MV3 扩展，公司电脑开开发者模式加载后点工具栏图标即在新标签页
  打开应用，不需要任何本地服务；数据与网页版互相独立，迁移走「导出 JSON → 导入」。
  打包与部署步骤见 `docs/EXTENSION.md`。需求迭代发版走
  `pnpm release:ext --type=minor|patch --note="D-8x 摘要"`（版本记 CHANGELOG.md，
  扩展与网页版版本同源注入）。

## 常用命令

| 命令 | 作用 |
|---|---|
| `pnpm dev` | 开发服务器（apps/web） |
| `pnpm build` | 全仓构建，产出 `apps/web/dist` |
| `pnpm test` | 单元测试（core / importer / exporter / web） |
| `pnpm verify` | lint + typecheck + test + build 一键质量门禁 |
| `pnpm verify:excel` | Excel 导出读回校验（40 项断言） |
| `pnpm e2e` | Playwright 主流程 E2E（Chromium/WebKit/Firefox） |
| `pnpm perf` | 1,000 任务性能基准（首屏/排期/滚动 fps） |
| `pnpm seed:sample` / `pnpm demo:sample` | 写入 / 打开 20 任务样例演示 |
| `pnpm check:offline` | PWA 离线验证（preview + setOffline 三断言） |
| `pnpm gen:icons` | 重新生成 PWA 图标（确定性输出） |
| `pnpm format` | Prettier 格式化 |

E2E 首次运行前需安装浏览器：`pnpm --filter @planmini/web exec playwright install
chromium webkit firefox`。

## 技术架构

pnpm workspace 单仓三包：`packages/core`（纯 TS 领域层——日历、任务树、CPM 调度
引擎，零 DOM 依赖，覆盖率 ≥90%）；`packages/importer`（MS Project XML / Excel 解析）
与 `packages/exporter`（ExcelJS 工作簿生成）围绕 core 类型工作；`apps/web`（React 18 +
Vite + Tailwind + Zustand/Immer + Dexie + react-router）承载 WBS 树表（@tanstack/react-
virtual 虚拟滚动）与自研 SVG 甘特图（分层渲染：网格 → 任务条 → 依赖箭头，按虚拟窗口
裁剪）。状态层所有修改走 `projectStore.updateProject()`，排期失败保留上一次有效结果；
持久化用 Dexie（IndexedDB）+ 自动保存；ExcelJS 在导出时动态 import，不进主包。测试
Vitest（双时区跑两遍）+ Playwright；构建产物为纯静态文件（`apps/web/dist`），以
vite-plugin-pwa 预缓存。全部依赖在主文档白名单内，无商业授权库。

## 文档索引

| 文档 | 内容 |
|---|---|
| `docs/USER-GUIDE.md` | 用户手册：新建项目 → 录任务 → 甘特拖拽 → 导入导出 → 备份恢复 |
| `docs/FEISHU-IMPORT.md` | 导出 Excel 后导入飞书（表格/多维表格）步骤与人工检查表 |
| `docs/本地文件导入方案.md` | MS Project XML / Excel 导入规则与 .mpp 迁移路径 |
| `docs/TEST-PLAN.md` | 测试计划与覆盖口径 |
| `docs/技术方案与Agent交接文档.md` | 需求、调度算法、架构与里程碑的完整技术方案 |
| `docs/reports/` | 各里程碑验收报告（M0~M8）、性能基准（PERF.md）、离线验证 |
| `DECISIONS.md` | 实施决策与偏差记录（D-23 起） |

## 交付包

`release/planmini-v1.0.zip`（不入 git）按当前源码 + 构建产物打包：

```bash
pnpm build            # 先产出 apps/web/dist
node scripts/build-release.ts
# 产物：release/planmini-v1.0.zip（源码 + dist + fixtures + docs + 示例导出）
```

打包脚本同时会用样例项目生成 `docs/samples/官网改版项目_项目计划_YYYYMMDD.xlsx`
（如该文件不存在）。

## 桌面壳（Tauri，未随本次交付构建）

本次交付 Web + PWA 版。如需桌面壳，按以下指引自建（要求 Rust 工具链 `cargo ≥ 1.80`
与平台 WebView）：

1. `pnpm add -D @tauri-apps/cli -w` 安装 Tauri CLI；
2. 在 `apps/desktop` 初始化 Tauri 2 项目，`frontendDist` 指向 `../web/dist`，
   窗口 1280x800（最小 1024x700），插件 dialog/fs/shell；
3. macOS：`pnpm tauri build` 产出 `.app`/`.dmg`（未签名，首次打开需右键「打开」）；
4. Windows：在 Windows 机器或 GitHub Actions Windows runner 上构建，产出
   `.msi`/`.exe`（NSIS）。

不做代码签名、公证与自动更新。
