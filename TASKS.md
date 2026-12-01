# TASKS

## M0 工程脚手架
- [x] M0-0 仓库初始化与交接物料落位
- [x] M0-1 初始化 pnpm workspace + Vite React TS + packages
- [x] M0-2 应用壳、路由、Tailwind
- [x] M0-3 质量脚本与协作文档

## M1 领域模型与调度引擎
- [x] M1-1 类型定义与项目校验
- [x] M1-2 日期与工作日历工具
- [x] M1-3 任务树与 WBS 编码
- [x] M1-4 正推：依赖与约束
- [x] M1-5 逆推、浮时、摘要汇总、关键路径
- [x] M1-6 Fixture 与覆盖率收口

## M2 状态、持久化与项目列表
- [x] M2-1 Dexie 数据库与项目仓储
- [x] M2-2 Zustand Store + 撤销重做
- [x] M2-3 项目列表页与新建项目
- [x] M2-4 自动保存 + JSON 导入/导出
- [x] M2-5 项目设置抽屉（日历编辑）
- [x] M2-6 本地项目文件导入（MS Project XML / Excel）

## M3 WBS 树表编辑
- [x] M3-1 WBS 表只读渲染 + 虚拟滚动
- [x] M3-2 行内编辑与字段校验
- [x] M3-3 结构操作
- [x] M3-4 工具栏、选中态、快捷键

## M4 甘特图渲染
- [x] M4-1 时间轴几何、表头、网格、非工作日
- [x] M4-2 任务条、摘要条、里程碑、进度
- [x] M4-3 依赖箭头与关键路径
- [x] M4-4 左右滚动同步、缩放、折叠联动

## M5 甘特图交互与任务详情
- [x] M5-1 选中同步 + 任务详情抽屉
- [x] M5-2 拖拽移动与拖右端改工期
- [x] M5-3 拖拽建依赖 + 删除依赖
- [x] M5-4 约束编辑与警告展示

## M6 Excel 导出与飞书适配
- [x] M6-1 Excel 工作簿生成
- [x] M6-2 样式、冻结、筛选、飞书兼容模式
- [x] M6-3 导出 UI
- [x] M6-4 Excel 校验脚本与飞书 UAT 清单

## M7 样例、E2E、性能与兼容性
- [x] M7-1 20 任务样例项目
- [x] M7-2 Playwright E2E 主流程
- [x] M7-3 1,000 任务性能基准
- [x] M7-4 浏览器冒烟与可访问性

## M8 可选增强与交付
- [x] M8-1 PWA 离线支持
- [ ] M8-2 Tauri 桌面壳（可选）——按任务约定默认跳过（D-64：cargo 1.99.1 存在但不在默认 PATH，未发起构建）；README 提供「桌面壳构建指引」
- [x] M8-3 README、使用手册、交付包

### M8 附带
- [x] M7 遗留修复：seed 输出确定性（exportedAt 固定 + prettier 格式化，D-62）

## OPT-1 需求变更（2026-11-28 用户提出，D-67~D-72）
- [x] OPT-1 开始/完成列行内编辑：开始写 SNET（SNET/MSO 更新日期）、依赖顶回警告 + toast、完成反算工期、<1 工作日拦截、里程碑完成只读、摘要两列只读（D-67）
- [x] OPT-2 关键路径手动标记重点关注（flagged）：WBS 关键列 ★ 切换、甘特条星标、Excel「是(手动)」、复制粘贴/JSON 导入导出/撤销/自动保存全链路（D-68）
- [x] OPT-3 甘特任务条显示任务名称：条内白字/窄条外移/里程碑右侧、摘要不变、虚拟化不变（D-69）
- [x] OPT-4 WBS 列宽拖拽调整：分隔线拖拽 + 双击恢复 + localStorage 持久化（D-70）
- [x] OPT-5 缺陷修复：状态栏与 WBS 最后一行叠印（WbsEditor 根节点缺 min-h-0，D-71）；P2 修复：列宽拖拽热区被 overflow-hidden 裁剪
- [x] OPT-6 甘特图导出 PNG/SVG：全项目重排版独立 SVG + 浏览器 canvas 光栅化（2x 降 scale 保护），零新增依赖（D-72）

## OPT-4 浏览器扩展打包（2026-11-28 用户提出，D-77）
- [x] MV3 扩展打包：`pnpm build:extension` 一条命令产出 apps/web/dist-extension/
  （独立 vite.extension.config.ts：base './' 相对路径、禁用 vite-plugin-pwa、
  define 注入 VITE_PLANMINI_ROUTER='hash' 切 HashRouter，主构建/e2e 零改动）；
  manifest 模板 apps/web/extension/manifest.json（permissions=[]、无 SW）、
  纯 Node 生成 16/32/48/128 图标、产物断言 + 系统 zip（D-77）
- [x] 真机验证 `pnpm verify:extension`（Playwright --load-extension）：加载 → 渲染 →
  新建项目+加任务 → 刷新持久（扩展 origin IndexedDB）全过；
  产物断言测试 scripts/build-extension.test.ts 入 verify:excel；
  文档 docs/EXTENSION.md + README 日常使用节

## OPT-6 本地 .mpp 转换器（2026-11-28 用户拍板，D-80）
- [x] sidecar（apps/sidecar-mpp/）：JDK HttpServer 127.0.0.1:8377，/health + /convert，
  MPXJ 16.11.0 → PlanMiniFile JSON 映射（父子树/工期/依赖/约束/日历/进度），importReport；
  仅本机回环、无写盘、日志无任务内容、CORS + OPTIONS 预检、20MB 上限
- [x] 转换器包脚本 scripts/fetch-mpp-converter.py：Adoptium 便携 JDK 17（不装系统 Java）
  + Maven Central 递归拉 mpxj 及传递依赖（parent 链/属性插值/BOM import）+
  javac 编译 thin jar + .command/.bat 启动脚本 + /health 自检，幂等（pnpm fetch:mpp）
- [x] 前端集成：mppBridge.ts + MppConvertFlow（在线自动转换→报告→创建新项目；
  离线引导面板 + 轮询上线自动继续），ImportWizard .mpp 不再拒绝（D-80）
- [x] 扩展：manifest host_permissions 加本机转换器 origin（唯一放行项），
  断言库改白名单制，build:extension + verify:extension 全过
- [x] 验证：verify-mpp-converter.py round-trip 35 项断言全绿（含真实 MS Project
  二进制样本冒烟）+ verify-mpp-web.ts Playwright 全流程（选 .mpp→报告→新项目 8 行）
- [x] 文档：docs/MPP-CONVERTER.md（安装/启动/Windows/安全/排障）、README、
  EXTENSION.md、DECISIONS D-80、验收报告 docs/reports/OPT-6-verify.txt

## 迭代补记 D-73~D-85（2026-11-28 当日批次，v1.1.0 → v1.11.0）
- [x] D-73 甘特导出 PNG/SVG 轴范围并入今天：今日线必画（红虚线 +「今天」标注）（v1.1.0）
- [x] D-74 双击 启动/停止PlanMini.command 免终端日常启动（自动装依赖与构建、端口幂等）（v1.2.0）
- [x] 缺陷修复：WBS「计算关键」列文本恒显引擎真实判定，「关键路径」开关只控红点显隐（v1.2.1）
- [x] D-75 新建项目内置 4 套经典模板（软件研发/产品发布/营销活动/网站改版，docs/TEMPLATES.md）（v1.3.0）
- [x] D-76 甘特任务条进度填充右缘拖拽就地更新进度，拖拽预览 + 一次写入可撤销（v1.4.0）
- [x] D-77 Chrome/Edge MV3 扩展打包（docs/EXTENSION.md）；D-78 点击扩展开新标签
  （去 popup、background.js action.onClicked）（v1.5.0/1.5.1）
- [x] D-79 WBS 多选与批量升降级：Shift/Ctrl 多选、整批原子拒绝保一致、一条历史可撤销（v1.6.0）
- [x] D-80 本地 .mpp 一键导入——详见上方「OPT-6 本地 .mpp 转换器」节（v1.7.0）
- [x] D-81 节假日增强：按日期范围批量添加 + 2026/2027 法定节假日一键带入
  （国办发明电官方原文逐字查证；调休工作日模型记 P1）（v1.8.0）
- [x] D-82 发布机制：CHANGELOG 顶部版本注入 manifest（防呆）+ pnpm release:ext
  + 设置抽屉版本显示（v1.9.0）
- [x] D-83 前置任务双模式：双击弹可搜索勾选面板（类型/滞后就地改）+ 前置格 ⚙ 直达抽屉
  依赖区 + 文本输入容错与教学式提示（v1.10.0）
- [x] D-85 依赖写入路径全量审计（四个直接入口原本即全量校验；堵 2 个间接缺口：
  结构变更摘要端点守卫、JSON 导入依赖语义门禁）+ 导出报错两类分开与底层原因透出
  + ScheduleErrorBanner 明细条（v1.10.1，docs/reports/OPT-11-verify.txt）
- [x] D-84 WBS 总浮时列（叶子/里程碑=自身浮时、摘要=后代最小浮时，0=关键）
  + 近关键高亮（非关键且浮时≤阈值橙显、甘特任务条橙描边，阈值默认 5 可调 1–20）（v1.11.0，
  docs/reports/OPT-12-verify.txt）

## 迭代补记 D-86（2026-12-01，v1.12.0）
- [x] D-86 WBS 自定义列（文本/日期/数字）：工具栏「+ 列」、列头改名与二次确认删除（删列清值可撤销）、
  三种类型单元格编辑（摘要行可填，空值不产历史）；Excel 任务清单在 12 列后追加全部自定义列
  （日期真实 Date / 飞书文本、数字 number、空值留空）；JSON 导入导出携带，CPM 零改动（v1.12.0）
