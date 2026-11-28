# Changelog

> 版本规则：minor（x.Y.0）= 新功能 / 需求迭代；patch（x.y.Z）= 缺陷修复，不新增功能。
> 顶部首个「## [x.y.z] - YYYY-MM-DD」版本段即当前发布版本：`pnpm build:extension`
> 构建时把该版本号注入产物 manifest（CHANGELOG 无版本段或格式非法 → 构建失败防呆）。
> 发布命令：`pnpm release:ext --type=minor|patch --note="D-8x 摘要"`——在顶部插入新版本段
> （minor→Added、patch→Fixed）→ build:extension → verify:extension → 重打包 zip；
> 不自动 commit，CHANGELOG 随代码一起提交。
> 1.0.0~1.8.0 为发布机制建立（D-82，2026-11-28）时按上述规则对既有交付与需求变更的
> 倒推补录——D-77 引入扩展 manifest 时版本停留在 1.0.0，D-73~D-81 期间未随迭代递增。

## [1.10.0] - 2026-11-28
### Added
- D-83 前置任务下拉勾选与抽屉快速入口：双击前置格默认打开勾选面板（搜索/类型/滞后/移除，文本模式互通，一次校验写入可撤销）；格右上 ⚙ 直达详情抽屉依赖区；修复中文分号/内部空格被拒与负滞后显示无法回读；输入名称/未知编号改为教学式提示

## [1.9.0] - 2026-11-28
### Added
- D-82 发布机制：扩展版本号改由 CHANGELOG.md 顶部版本构建时注入（缺版本/格式非法构建失败防呆）；新增 pnpm release:ext 发布命令（更新 CHANGELOG → build:extension → verify:extension → zip，不自动 commit）；项目设置抽屉底部显示 PlanMini v{版本}（构建时 define 注入，扩展与网页版同源同步）

## [1.8.0] - 2026-11-28

### Added
- D-81 节假日增强：项目设置支持按日期范围批量添加节假日（超 60 天先确认、重复自动去重、一次撤销）；一键带入 2026/2027 年中国法定节假日（国办发明电〔2025〕7 号 / 〔2026〕10 号官方原文逐字查证）；调休上班的周末日暂不能标记为工作日，确认弹窗与用户手册明示边界（日历感知调休记 P1）。

## [1.7.0] - 2026-11-28

### Added
- D-80 本地 .mpp 一键导入：MPXJ 转换 sidecar（端口 8377 仅本机回环、全程内存转换、便携 JDK 免装系统 Java），导入向导自动探测并展示导入报告（任务/里程碑/依赖计数 + 警告）；扩展仅放行 host_permissions `http://127.0.0.1:8377/*`；`pnpm fetch:mpp` / `verify:mpp` / `verify:mpp-web` 验证链。

## [1.6.0] - 2026-11-28

### Added
- D-79 WBS 多选与批量升降级：Shift/Ctrl+点击多选（按可见行过滤，折叠后代不进选择集）；批量降级整块先序迁移、批量升级按原父分组提升；整批拒绝保原子性（行不连续 / 超 10 层 / 含顶级任务），一次操作一条历史可撤销；状态栏显示「已选 N 项」。

## [1.5.1] - 2026-11-28

### Fixed
- D-78 扩展点击形态修复：popup 小窗放不下 >=1280px 的应用布局，manifest 不再设 default_popup，改由 MV3 service worker（background.js）监听 action.onClicked 在新标签页打开应用。

## [1.5.0] - 2026-11-28

### Added
- D-77 Chrome/Edge MV3 扩展打包：`pnpm build:extension` 一条命令产出 dist-extension/（相对路径、HashRouter、无 PWA SW、产物断言）+ dist-extension.zip；`pnpm verify:extension` Playwright 真机验证；docs/EXTENSION.md 打包/部署/数据迁移指引。

## [1.4.0] - 2026-11-28

### Added
- D-76 甘特任务条进度填充右缘拖拽就地更新进度（0–100）：拖拽预览不写库、pointerup 一次写入可撤销；进度热区与右端工期热区几何避让（0–6px 工期热区永不退让）。

## [1.3.0] - 2026-11-28

### Added
- D-75 新建项目内置 4 套经典模板（软件研发 / 产品发布 / 营销活动策划 / 网站改版）：模板数据模块加载期经 schema 守卫校验，创建后复用导入链路重分配 id 并按所选开始日期重排；docs/TEMPLATES.md。

## [1.2.1] - 2026-11-28

### Fixed
- WBS「计算关键」列修复（用户实测缺陷）：文本值恒为调度引擎真实判定（task.isCritical，与 Excel 导出一致），「关键路径」开关只控制红点显隐，不再把整列是/否文本翻转。

## [1.2.0] - 2026-11-28

### Added
- D-74 免终端日常启动：Finder 双击 启动PlanMini.command / 停止PlanMini.command（自动安装依赖与构建、端口检测幂等、服务日志 .local/preview.log、中文回显）。

## [1.1.0] - 2026-11-28

### Changed
- D-73 甘特图导出（PNG/SVG）轴范围并入今天：今日线必画（红虚线 + 「今天」标注），标题改用项目真实起止；项目周期在过去时导出图不再丢失今日线。

## [1.0.0] - 2026-11-28

### Added
- 初版全量交付（M0~M8）：CPM 调度引擎（正排/倒排/浮动/关键路径/约束，双时区验证）；WBS 表（虚拟滚动、行内编辑、结构操作、拖拽排序、复制粘贴、快捷键）；甘特图（时间轴、任务条/里程碑/摘要、依赖箭头、滚动同步、折叠）；MS Project XML/Excel 导入向导；Excel 导出（标准/飞书兼容，读回校验）；项目设置（日历模板、节假日）；本地持久化（Dexie + 自动保存 + 撤销/重做 + JSON 导入导出）；PWA 离线；1,000 任务性能基准；Playwright e2e 与 axe 无障碍门禁。
- 需求变更 1~4、6 并入初版（D-67/D-68/D-69/D-70/D-72）：WBS 开始/完成列行内编辑（开始=写 SNET）、手动重点关注标记（★）、甘特条内任务名称、WBS 列宽拖拽调整、甘特图独立导出 PNG/SVG。

### Fixed
- D-71 状态栏叠印修复（WbsEditor 根节点 flex-1 缺 min-h-0 致编辑器溢出与状态栏同域绘制）+ 选中行外部名称标签对比度加深（slate-500 → slate-600）。
