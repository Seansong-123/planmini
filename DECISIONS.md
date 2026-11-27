# DECISIONS

> 记录实施中的关键决策与偏差。格式：日期 | 编号 | 决策 | 理由。

| 日期 | 编号 | 决策 | 理由 |
|---|---|---|---|
| 2026-11-27 | D-23 | M0 不引入 react-router：首页静态渲染，页面导航在 M2 用最小方案实现 | 依赖白名单未包含 react-router；M0-2 验收仅需首页可打开 |
| 2026-11-27 | D-24 | core 双时区验证通过包级 `test` 脚本以 TZ 环境变量连跑两遍（`TZ=Asia/Shanghai` + `TZ=America/Los_Angeles`，POSIX env 前缀） | 满足 14.3 双时区验收；执行环境为 macOS，sh 支持 env 前缀 |
| 2026-11-27 | D-25 | 共享开发工具链（TS/Vite/Vitest/ESLint/Prettier/测试库）统一放根 package.json devDependencies | pnpm 脚本 PATH 含根 node_modules/.bin，按包重复声明只会制造版本漂移风险 |
| 2026-11-27 | D-26 | Prettier 检查排除 docs/、*.md、*.txt；lint 脚本 = `eslint . && prettier --check .` | 交接文档为唯一需求基线，不做格式化改写；报告类文本非代码 |
