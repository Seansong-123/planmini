# AGENTS.md

## 项目
PlanMini：MS Project 核心功能最小化复刻（WBS + 甘特图 + CPM + Excel 导出）。

## 必读（按顺序）
1. docs/技术方案与Agent交接文档.md
2. TASKS.md
3. DECISIONS.md

## 技术栈
React 18+ / TypeScript strict / Vite / Tailwind / Zustand + Immer / Dexie / ExcelJS / Vitest / Playwright / pnpm workspace。

## 常用命令
- pnpm install
- pnpm dev
- pnpm test
- pnpm typecheck
- pnpm lint
- pnpm build
- pnpm verify        # lint + typecheck + test + build
- pnpm e2e
- pnpm verify:excel

## 代码规范
- TypeScript strict，禁止 any（确需时写 unknown + 类型守卫）。
- 单文件不超过 400 行；函数不超过 80 行。
- 所有日期使用 YYYY-MM-DD 字符串；禁止 new Date('YYYY-MM-DD')。
- 领域逻辑只放 packages/core，不依赖 React/DOM。
- 所有项目修改必须走 projectStore.updateProject()。
- UI 文案中文；代码标识英文。

## 禁止
- 商业授权库（DHTMLX/Bryntum/Syncfusion）。
- GPL 代码复制。
- 后端、登录、云同步、埋点。
- 删除/跳过测试来通过。
- 修改需求文档。

## 完成任务
更新 TASKS.md -> git commit -> 按主文档 13.5 格式汇报。
需求收口发布（D-82）：涉及产品功能/缺陷修复的需求收口后，必须运行
`pnpm release:ext --type=minor|patch --note="D-8x 摘要"`（版本规则：minor=功能、patch=修复）
更新 CHANGELOG 与扩展产物，再把 CHANGELOG 与代码一起 commit；release 命令不自动 commit。
