# MS Project 核心功能复刻 · 最小可行版（MVP）
## 技术方案与 Agent 实施交接文档

| 项目 | 内容 |
|---|---|
| 文档名称 | MS Project 核心功能复刻 · 最小可行版技术方案与 Agent 实施交接文档 |
| 文档版本 | v1.1（含本地文件导入补充） |
| 编制日期 | 2026-11-27 |
| 文档状态 | 待交接（方案已定稿，不含实施代码） |
| 交接对象 | zcode（自动化编码 Agent） |
| 计划开工 | 2026-11-27 23:00（Asia/Shanghai） |
| 交付基线 | Web 应用（Windows / macOS 浏览器直接运行） |
| 可选增强 | Tauri 2 桌面安装包（Windows / macOS） |
| 产品代号 | PlanMini（暂定，可在实现时替换） |

> **给 zcode 的第一句话：** 先完整阅读本文档；若 `AGENTS.md`/`TASKS.md` 不存在，先按 14.2 的 M0-0 完成仓库初始化和物料落位；再从 `TASKS.md` 的 M0 开始按里程碑顺序执行。本文档是唯一需求基线；遇到歧义按第 13.8 节“默认决策清单”执行，并记入 `DECISIONS.md`。

---

## 0. 执行摘要（给决策者）

### 0.1 一句话方案

用 **React + TypeScript + 自研 CPM 调度引擎 + 自研 SVG 甘特图**，做一个 **纯前端、本地优先、零后端** 的项目管理 MVP：左侧 WBS 树表编辑任务，右侧甘特图可视化与拖拽调整，系统按依赖关系自动排期并标出关键路径，最终导出 **标准 .xlsx**，可直接导入飞书云文档/飞书表格使用。

### 0.2 方案结论

1. **可行，适合 23:00 起跨夜推进。** 核心闭环（M0–M6）约需 11–18 个 Agent 工时，通常跨一夜到次日上午；完整验收（M7）与可选的 M8 顺延。真正的技术难点只有两个：CPM 调度引擎的正确性、甘特图拖拽交互的稳定性；Excel 导出是成熟工程问题，不构成风险。
2. **必须以 Web 为交付基线。** 浏览器天然覆盖 Windows 与 macOS，零安装、零后端、数据不出本机。Tauri 桌面壳作为可选增强，不作为验收前置条件。
3. **必须克制范围。** 只做“单项目、单用户、日粒度、自动排期”的闭环；不做资源成本、基线、多人协作、原生 .mpp 直接解析（提供 MS Project XML/Excel 导入）。这些放进 P1/P2 路线图。
4. **验收看四件事：** 20 个任务的样例项目日期与手工推演一致；1000 个任务滚动不卡；导出的 Excel 能在飞书里成功导入并保留任务层级、日期和依赖信息；一份 MS Project XML 导入后任务树、工期、依赖、里程碑正确恢复。

### 0.3 最小闭环（MVP 的核心价值）

```
新建项目 → 设置开始日期/工作日历 → 逐条录入任务 → Tab/Shift+Tab 拆 WBS
→ 设置工期与前置依赖 → 自动计算开始/完成/关键路径
→ 甘特图查看与拖拽调整 → 录入进度 → 一键导出 Excel
→ 导入飞书表格/多维表格 → 团队查看
```

这条闭环之外的，一律不做。

### 0.4 工作量预估（Agent 执行口径）

| 阶段 | 内容 | 预计 Agent 工时 | 关键产出 |
|---|---|---|---|
| M0 | 工程脚手架 | 0.5–1 h | 可启动的空白应用 |
| M1 | 领域模型 + CPM 调度引擎 | 2–3 h | 纯函数库 + 90% 以上单测覆盖 |
| M2 | 状态管理 + 本地持久化 + 项目列表 + 文件导入 | 2–4 h | 可新建/打开/自动保存；可导入 XML/Excel |
| M3 | WBS 树表编辑 | 2–3 h | 完整增删改/缩进/排序 |
| M4 | 甘特图渲染 | 2–3 h | 时间轴/任务条/依赖箭头/关键路径 |
| M5 | 甘特图交互 + 任务详情 | 1.5–2 h | 拖拽改期/改工期/连依赖 |
| M6 | Excel 导出 + 飞书适配 | 1–2 h | 可导入飞书的 .xlsx |
| M7 | 样例、E2E、性能与兼容性 | 1–2 h | 验收证据包 |
| M8 | PWA / Tauri 桌面壳 / 文档（可选） | 1–2 h | 安装包与使用说明 |
| **合计** |  | **13–22 h**（核心闭环 11–18 h） | 建议按 M0→M7 顺序推进，M8 视剩余时间决定；若需次日上午交付，优先完成 M0–M6 + M7 的 E2E 主流程 |

> 若时间不足，**优先砍 M8，M7 可裁剪，但绝不砍 M1/M2-6/M6**。调度引擎错误会让整个产品失去可信度；存量计划导入和 Excel 不能导入飞书都会直接影响用户验收。

---

## 1. 需求理解与范围

### 1.1 用户与场景

**目标用户：** 单个人使用 Project 做计划的项目经理、交付经理、研发负责人。典型场景：

- 接到一个交付项目，需要在 30 分钟内排出一版可执行计划；
- 计划要能层层拆到 WBS 三级，明确工期、依赖、负责人；
- 计划要能一眼看出关键路径和延期风险；
- 排完后要把计划发给团队，团队习惯在飞书里看，所以必须能导出 Excel 并导入飞书。

**非目标用户：** 需要多人实时协作、资源池调度、成本核算、项目组合管理的大型 PMO。

### 1.2 功能范围（P0 / P1 / P2）

| 优先级 | 范围 | 是否本次实现 | 说明 |
|---|---|---|---|
| **P0** | 单项目、WBS 树表、任务增删改、缩进/升级、拖拽排序 | ✅ | 产品骨架 |
| **P0** | 任务字段：名称、工期（工作日）、开始、完成、前置任务、负责人、进度、里程碑、备注 | ✅ | 不做自定义字段 |
| **P0** | 四种依赖：FS / SS / FF / SF，支持正负滞后（lead/lag，工作日） | ✅ | 必须支持 |
| **P0** | 自动排期（CPM 正推/逆推）、关键路径、总浮时 | ✅ | 产品核心 |
| **P0** | 全局工作日历：工作日、节假日、每日工时（仅用于展示） | ✅ | 不支持单任务日历 |
| **P0** | 甘特图：日/周/月/季缩放、任务条、摘要条、里程碑、进度、依赖箭头、今日线、非工作日阴影 | ✅ | 自研 SVG |
| **P0** | 甘特图拖拽：移动任务条（写 SNET 约束）、拖右端改工期、拖连线建依赖 | ✅ | 关键交互 |
| **P0** | 撤销/重做、自动保存、项目 JSON 导入/导出 | ✅ | 数据安全 |
| **P0** | Excel 导出（.xlsx）：任务清单、依赖关系、项目日历、导出说明 | ✅ | 飞书兼容 |
| **P0** | 本地项目文件导入：MS Project XML / Excel → 新项目，保留 WBS、工期、依赖、进度 | ✅ | 支持接管在 MS Project 中做了一半的计划；原生 .mpp 见 07 补充方案 |
| **P0** | 示例项目、E2E 测试、1000 任务性能验证 | ✅ | 验收证据 |
| **P1** | 资源管理（工时资源、资源日历、资源直方图、过度分配提示） | ❌ 本次不做 | 路线图 |
| **P1** | 基线（保存基线、跟踪甘特图、偏差列） | ❌ 本次不做 | 路线图 |
| **P1** | Excel 高级导入（自定义列/公式/多表合并） | ❌ 本次不做 | 基础 Excel 导入已在 P0 |
| **P1** | 打印/PDF、筛选器、分组、自定义列 | ❌ 本次不做 | 路线图 |
| **P2** | 多项目、共享资源池、成本管理、网络图/日历视图 | ❌ 本次不做 | 路线图 |
| **P2** | 多人协作、云同步、权限、审批 | ❌ 本次不做 | 路线图 |
| **P2** | 原生 .mpp 直接解析/导出、MS Project 二进制互操作 | ❌ 本次不做 | 推荐用 MS Project XML/Excel 导入，见 07 补充方案 |

### 1.3 与 MS Project 的能力对照

| MS Project 能力 | 本 MVP | 说明 |
|---|---|---|
| 任务列表 / WBS 大纲 | ✅ 完整 | 树表 + 自动 WBS 编码 |
| 甘特图 | ✅ 核心 | 自研 SVG，支持缩放与拖拽 |
| 四种任务依赖 + lead/lag | ✅ 完整 | FS/SS/FF/SF，日粒度 |
| 自动排期（CPM） | ✅ 核心 | 正推、逆推、总浮时 |
| 关键路径 | ✅ | 红色高亮 + 关键路径列 |
| 项目日历 / 节假日 | ✅ 全局 | 5×8 / 6×8 / 7×8 模板 |
| 里程碑 | ✅ | 菱形标记，0 工期 |
| 任务约束 | ✅ 子集 | ASAP / SNET / MSO / FNET |
| 进度跟踪 | ✅ 基础 | 完成百分比，汇总任务自动加权 |
| 资源 / 成本 | ❌ P1 | 仅保留“负责人”文本字段 |
| 基线 / 挣值 | ❌ P1 | 不做 |
| 多视图（网络图/日历/资源图） | ❌ P2 | 只做 WBS 表 + 甘特图 |
| 自定义字段 / 公式 / 宏 | ❌ | 不做 |
| 多人协作 / 云 | ❌ | 本地单用户 |
| .mpp 直接导入 | ❌ P2 | 推荐用 MS Project XML/Excel 导入，见 07 补充方案 |

### 1.4 关键假设

1. 用户接受“日粒度”计划，不需要小时级排期；每日工时只作为展示字段。
2. 项目只有一个全局工作日历；暂不支持按任务/资源设置不同日历。
3. 摘要任务由子任务自动汇总，**不允许直接给摘要任务设工期或依赖**。
4. 所有任务默认自动排期；用户拖拽产生的日期变化会转成 SNET 约束，可在任务详情里改回 ASAP。
5. 单个项目规模上限：5,000 个任务、20,000 条依赖；性能目标为 1,000 个任务流畅编辑。
6. 不要求登录、云同步、多人同时编辑。
7. 存量计划导入：支持 MS Project XML（推荐）与 Excel；原生 .mpp 不直接解析，详见交接包 `07_本地文件导入方案.md`。

### 1.5 术语表

| 术语 | 含义 |
|---|---|
| WBS | Work Breakdown Structure，工作分解结构；本产品中用树形层级 + 自动编号表示 |
| 摘要任务 | 有子任务的节点，日期/工期/进度由子任务汇总，不可直接编辑 |
| 叶子任务 | 最底层可执行任务，是排期计算的最小单位 |
| FS / SS / FF / SF | 完成-开始 / 开始-开始 / 完成-完成 / 开始-完成 四类依赖 |
| Lag / Lead | 滞后 / 提前量，单位为工作日；正数为滞后，负数为提前 |
| CPM | Critical Path Method，关键路径法；正推得最早时间，逆推得最晚时间 |
| 总浮时 | Total Float；任务可以延迟而不影响项目完工的最大工作日数 |
| 关键路径 | 总浮时 ≤ 0 的任务链；关键路径上的任务延迟会直接导致项目延期 |
| SNET / MSO / FNET | 不早于某日开始 / 必须某日开始 / 不早于某日完成 |
| 基线 | 冻结的一份计划快照，用于对比实际偏差；本 MVP 不做 |

---

## 2. 产品设计

### 2.1 信息架构

```
应用
├─ 项目列表页（/）
│  ├─ 新建项目（名称、开始日期、日历模板）
│  ├─ 最近项目卡片
│  ├─ 导入项目（XML / Excel / JSON）
│  └─ 删除项目（二次确认）
└─ 项目编辑页（/project/:id）
   ├─ 顶部栏：返回 / 项目名 / 保存状态 / 撤销重做 / 导入项目 / 导出 Excel / 更多
   ├─ 工具栏：添加任务 / 添加子任务 / 添加里程碑 / 删除 / 升级 / 降级 / 链接 / 关键路径 / 缩放
   ├─ 主工作区：WBS 树表（左）+ 甘特图（右），中间可拖分隔条
   ├─ 任务详情抽屉（右侧，双击任务打开）
   ├─ 项目设置抽屉（项目名称、开始日期、工作日勾选、节假日增删、每日工时）
   └─ 底部状态栏：任务数 / 工期 / 项目开始-完成 / 关键任务数 / 缩放级别
```

### 2.2 页面布局（桌面优先，最小宽度 1280px）

```
┌──────────────────────────────────────────────────────────────────────┐
│ ← 项目名        ● 已保存    ↶ ↷    [导入] [导出 Excel] [更多]        │
├──────────────────────────────────────────────────────────────────────┤
│ [+任务] [+里程碑] [删除] [升级] [降级] [链接] [关键路径] [日|周|月] │
├───────────────────────────────┬──────────────────────────────────────┤
│ WBS  │ 任务名称 │工期│开始│完成│ 2026-01           2026-02           │
│ 1    │ 需求分析 │ 5  │... │... │   ██████                             │
│ 1.1  │ 调研     │ 2  │... │... │     ███                              │
│ 2    │ 方案设计 │ 3  │... │... │        ███                           │
│      │          │    │    │    │                                      │
├───────────────────────────────┴──────────────────────────────────────┤
│ 任务 12 | 总工期 45 工作日 | 2026-01-05 → 2026-03-06 | 关键 4        │
└──────────────────────────────────────────────────────────────────────┘
```

### 2.3 WBS 树表规则

#### 2.3.1 列定义

| 列 | 字段 | 宽度 | 可编辑 | 说明 |
|---|---|---|---|---|
| WBS | wbs | 72px | 否 | 自动生成，如 1、1.1、1.2.1 |
| 任务名称 | name | 280px | 是 | 双击/回车进入编辑 |
| 任务类型 | type | 88px | 是 | 任务 / 里程碑（下拉） |
| 工期(工作日) | duration | 88px | 是 | 整数 ≥ 0；里程碑强制 0；摘要行只读 |
| 开始 | start | 104px | 否 | 由调度引擎计算；有约束时显示约束图标 |
| 完成 | finish | 104px | 否 | 由调度引擎计算 |
| 前置任务 | predecessors | 160px | 是 | 文本形式，如 `1FS+0; 2SS+1`；语法：WBS编号+类型+(可选)lag，多条用分号；也支持弹窗选择 |
| 负责人 | owner | 96px | 是 | 自由文本，仅展示，不参与排期 |
| 进度 | progress | 72px | 是 | 0–100 整数，带 % |
| 关键 | isCritical | 56px | 否 | 关键路径显示红色圆点 |
| 备注 | notes | 160px | 是 | 单行文本，详情里可多行 |

#### 2.3.2 编辑行为

| 操作 | 触发方式 | 行为 |
|---|---|---|
| 新增同级任务 | 选中行按 Enter / 工具栏“+任务” | 在当前行下方插入“新任务”，默认工期 1 天 |
| 新增子任务 | 工具栏“+子任务” / Ctrl+Enter | 成为当前行的最后一个子节点，自动展开 |
| 降级 | Tab / 工具栏“降级” | 成为前一个同级节点的子节点；首行不可降级 |
| 升级 | Shift+Tab / 工具栏“升级” | 提升到父节点同级，插到父节点之后 |
| 删除 | Delete / 工具栏“删除” | 有子任务时二次确认“将同时删除 N 个子任务” |
| 重命名 | 双击名称 / F2 | 行内输入框，Enter 提交，Esc 取消 |
| 拖拽排序 | 拖动行 | 显示插入线；可放到目标行的前/后/内部（悬停 400ms 展开） |
| 折叠/展开 | 点击行首三角 | 摘要行可折叠；折叠状态持久化到项目数据 |
| 复制/粘贴 | Ctrl/Cmd+C / V | 复制任务及其子任务；粘贴为同级节点 |
| 撤销/重做 | Ctrl/Cmd+Z / Shift+Ctrl/Cmd+Z | 所有结构编辑可撤销，最多 100 步 |

#### 2.3.3 校验规则

- 任务名称不能为空；为空时自动填“新任务”。
- 工期为整数，范围 0–3650；里程碑必须为 0。
- 进度为整数 0–100。
- 前置任务解析失败时红框提示，不写入。
- 依赖不能指向自己；不能指向摘要任务；不能形成环。
- 同一对任务之间只允许一条依赖；重复时提示“已存在依赖，请编辑原依赖”。
- 层级最大 10 层；超过时禁止降级并提示。
- 删除任务时同时删除其所有子任务与相关依赖。

### 2.4 甘特图规则

#### 2.4.1 视觉规范

| 元素 | 规范 |
|---|---|
| 行高 | 32px；表头 56px；左侧 WBS 面板默认 640px，可拖拽 480–900px |
| 时间刻度 | 两级表头：上层为月/季度，下层为日/周；按缩放级别切换 |
| 缩放级别 | 日（每天 32px）、周（每周 56px）、月（每月 40px）、季（每季 32px） |
| 任务条 | 圆角 3px，高 18px；正常蓝色 #2F6BFF；关键任务红色 #E5484D |
| 进度 | 任务条内部深色填充，按百分比从左到右 |
| 摘要任务 | 黑色括号形条，高 8px，左右端有向下小三角 |
| 里程碑 | 18×18 菱形，关键里程碑红色，普通里程碑深灰色 |
| 依赖箭头 | 1.5px 灰色折线，箭头 6px；关键路径上的依赖箭头红色 |
| 今日线 | 2px 红色虚线，顶部标注“今天” |
| 非工作日 | 浅灰竖条 #F5F5F5；节假日颜色略深 #ECECEC |
| 选中态 | 行高亮 #EAF0FF；任务条描边 2px #1D4ED8 |

#### 2.4.2 交互规范

| 操作 | 触发 | 结果 |
|---|---|---|
| 选中任务 | 单击任务条或行 | 左右两栏同步选中；状态栏显示任务信息 |
| 打开详情 | 双击任务条/行 | 右侧抽屉打开，聚焦任务名称 |
| 移动任务 | 拖动任务条主体 | 按拖拽后的开始日期写 SNET 约束；工期不变；实时预览，松手提交一次撤销记录 |
| 调整工期 | 拖动任务条右端 | 按拖拽后的完成日期反算工期（工作日）；不能小于 1 天（里程碑不可拖） |
| 创建依赖 | 从任务条右端连接点拖到另一任务条 | 默认创建 FS+0；松手后可选择类型与 lag |
| 删除依赖 | 单击箭头选中后按 Delete | 二次确认可选；删除后重算 |
| 缩放 | 工具栏按钮 / Ctrl+滚轮 | 以鼠标位置为中心缩放，保持视口中心日期不跳 |
| 横向滚动 | Shift+滚轮 / 滚动条 | 时间轴滚动，左侧任务列固定 |
| 跳转今天 | 工具栏“今天”按钮 | 滚动到今日线 |
| 关键路径开关 | 工具栏开关 | 显示/隐藏红色高亮与关键列 |
| 折叠摘要 | 点击摘要行三角 | 左右两栏同时隐藏子任务，摘要条保留 |

#### 2.4.3 拖拽的调度语义（重要）

为避免“拖动后整条链路乱跳”，MVP 采用与 MS Project 一致的简化策略：

- **拖动任务条** = 给该任务设置 `SNET = 新开始日期`，工期不变；后继任务按依赖顺延，前置任务不动。任务详情中可将约束改回 `ASAP` 恢复自动排期。
- **拖动右端** = 修改工期；开始日期不变（若有 SNET 约束则保持约束）。
- **拖动左端**（可选 P1）暂不实现，避免与工期/约束语义冲突。
- 摘要任务与里程碑：摘要不可拖；里程碑可整体拖动（写 SNET），不可改工期。
- 任何拖拽在松手时只生成 **一条** 历史记录；拖动过程中不写库、不重算全量（用预览态），松手后一次性提交并重算。

### 2.5 任务详情抽屉

字段分组：

1. **基本**：任务名称、类型、工期、开始/完成（只读）、负责人、进度、备注。
2. **依赖**：前置任务列表（可增删改类型/lag）、后继任务列表（只读）。
3. **高级**：约束类型（ASAP / SNET / MSO / FNET）、约束日期、WBS 路径、任务 ID（只读）。
4. **提示**：调度警告（如约束冲突、项目截止日期风险）以黄色提示条展示。

### 2.6 键盘快捷键

| 快捷键 | 功能 |
|---|---|
| Enter | 在选中行下方新增任务 |
| Tab / Shift+Tab | 降级 / 升级 |
| Ctrl/Cmd+Enter | 新增子任务 |
| F2 | 重命名 |
| Delete | 删除任务 |
| Ctrl/Cmd+Z | 撤销 |
| Ctrl/Cmd+Shift+Z | 重做 |
| Ctrl/Cmd+S | 立即保存（默认自动保存，此键仅强制落盘） |
| Ctrl/Cmd+E | 导出 Excel |
| Ctrl/Cmd+滚轮 | 甘特图缩放 |
| 空格 | 折叠/展开选中的摘要任务 |
| ↑ / ↓ | 上下移动选中行 |

### 2.7 空状态与异常状态

- **无项目**：项目列表页展示引导“新建你的第一个项目”，附 30 秒上手说明。
- **空项目**：编辑页显示“添加第一个任务”，中心区有 3 步引导（加任务 → 缩进 → 设依赖）。
- **循环依赖**：阻止提交，弹窗显示环路径（A → B → C → A）。
- **保存失败**（IndexedDB 配额/隐私模式）：顶部黄条提示，提供“导出 JSON 备份”按钮。
- **项目文件版本过新**：提示升级应用，不静默丢数据。

---

## 3. 技术架构

### 3.1 总体架构

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          apps/web（浏览器 / PWA）                        │
│                                                                         │
│  ┌──────────────────────┐        ┌──────────────────────────────────┐   │
│  │   WBS 树表（左）      │        │        甘特图（右）               │   │
│  │  TanStack Virtual    │        │  SVG 时间轴 + 任务条 + 依赖箭头   │   │
│  └──────────┬───────────┘        └────────────────┬─────────────────┘   │
│             │      选中/滚动/编辑事件同步           │                     │
│             └──────────────────┬───────────────────┘                     │
│                                ▼                                         │
│                 ┌─────────────────────────────┐                          │
│                 │  Zustand Store + Immer      │                          │
│                 │  project / ui / history     │                          │
│                 └──────────────┬──────────────┘                          │
│                                ▼                                         │
│                 ┌─────────────────────────────┐                          │
│                 │  packages/core（纯函数）     │                          │
│                 │  types / calendar / wbs /   │                          │
│                 │  schedule / validation      │                          │
│                 └──────────────┬──────────────┘                          │
│                                ▼                                         │
│                 ┌─────────────────────────────┐                          │
│                 │  packages/exporter          │                          │
│                 │  ExcelJS → .xlsx / CSV      │                          │
│                 └──────────────┬──────────────┘                          │
│                                ▼                                         │
│                 ┌─────────────────────────────┐                          │
│                 │  Dexie / IndexedDB          │                          │
│                 │  项目自动保存 + JSON 导入导出 │                          │
│                 └─────────────────────────────┘                          │
└─────────────────────────────────────────────────────────────────────────┘
                    │ 可选：Tauri 2 桌面壳（复用同一份 Web 构建产物）
                    ▼
          Windows .msi/.exe    macOS .dmg
```

**核心思想：**

- **单一数据源**：`Project` 是唯一事实来源；`ScheduleResult` 是由 `schedule(project)` 纯函数推导出来的只读计算结果，不持久化。
- **单向数据流**：用户操作 → 生成新 `Project` → 重新计算 `ScheduleResult` → 两个视图同时重渲染 → 防抖自动保存。
- **视图与算法解耦**：WBS 表和甘特图都只消费 `ScheduleResult`；调度引擎可在 Node 里单测，不依赖 DOM。
- **本地优先**：没有后端，没有账号，数据保存在浏览器 IndexedDB；通过 JSON 文件做备份/迁移。

### 3.2 技术选型

| 层次 | 选型 | 版本要求 | 选择理由 | 备选与不选原因 |
|---|---|---|---|---|
| 语言 | TypeScript（strict） | ≥ 5.4 | 类型安全，适合领域模型 | JavaScript 不选 |
| 前端框架 | React | ≥ 18.3 | 生态成熟，Agent 熟悉 | Vue/Svelte 亦可，但团队默认 React |
| 构建 | Vite | ≥ 5.2 | 启动快、静态产物简单 | Next.js 不需要 SSR |
| 样式 | Tailwind CSS + 少量 CSS 变量 | ≥ 3.4 | 快速搭 UI，避免重型组件库 | Ant Design 太重，样式定制成本高 |
| 状态 | Zustand + Immer | ≥ 4.5 / ≥ 10 | 轻量、可测试、支持不可变更新 | Redux 过重；Context 性能差 |
| 虚拟滚动 | @tanstack/react-virtual | ≥ 3.5 | 1000+ 行流畅 | 手写虚拟列表易错 |
| 调度引擎 | 自研纯 TS | — | 领域核心，必须可控可测 | 无可用的轻量 CPM 库；大型库绑定商业许可 |
| 甘特图 | 自研 SVG + HTML 行 | — | 完全控制依赖箭头/关键路径/拖拽 | 商业库授权贵；开源库见 3.2.1 调研 |
| Excel | ExcelJS | ≥ 4.4 | 支持样式、列宽、冻结、日期格式 | SheetJS 社区版样式能力弱；xlsx-populate 维护差 |
| 本地存储 | Dexie | ≥ 4.0 | IndexedDB 的可靠封装 | localStorage 容量小且同步阻塞 |
| 日期 | 自研 date-only 工具 | — | 避免时区/夏令时坑 | date-fns 可用，但核心只需 8 个函数 |
| 测试 | Vitest + React Testing Library | ≥ 2.0 | 与 Vite 同源，快 | Jest 配置重 |
| E2E | Playwright | ≥ 1.45 | 跨浏览器，截图能力好 | Cypress 跨浏览器弱 |
| 桌面壳（可选） | Tauri 2 | ≥ 2.0 | 体积小、复用 Web 产物 | Electron 体积大、内存高 |
| 包管理 | pnpm workspace | ≥ 9 | 单仓多包，依赖干净 | npm/yarn workspace 亦可 |

> **依赖白名单：** 除上表外，只允许以下小依赖：`nanoid`（ID）、`clsx`（类名）、`lucide-react`（图标）。新增任何依赖必须在 `DECISIONS.md` 写明理由与体积影响，且不得使用需要商业授权的库。

#### 3.2.1 开源甘特图方案调研（agent-reach / GitHub，2026-11-27）

> 调研方法：使用 agent-reach 的 GitHub 搜索与仓库读取（GitHub API）获取仓库活跃度、License、功能说明；未把营销页摘要当作依据。当前 web 搜索通道被平台限流，故以下结论只基于仓库事实与 npm 元数据。

| 候选 | 版本/活跃度 | License | 能力与问题 | 结论 |
|---|---|---|---|---|
| **@svar-ui/react-gantt** | v2.8.3；最近推送 2026-11-17；约 220 stars | MIT（核心） | React 19；10k 任务性能；网格 + 时间轴、拖拽、层级、依赖、进度；但自动排期、约束、关键路径在 PRO 付费版 | **备选 A**：只把它当渲染层，调度仍用自研引擎 |
| **@xpyjs/gantt-react / @xpyjs/gantt-core** | React 适配 0.1.3；core 0.1.3；约 352 stars；最近推送 2026-08-28 | MIT | 原生 Canvas（Konva）；中文文档；多层级表格、依赖线拖拽创建/删除、拖拽移动/缩放、里程碑、基线、虚拟滚动；版本号偏早期 | **备选 B**：功能最贴近，但需做适配层与稳定性验证 |
| gantt-task-react | 最后推送 2024-08；已 archived | MIT | React + TS，基础甘特图，功能少 | 不采用 |
| frappe-gantt / React 封装 | 封装多年未更新 | MIT | 轻量甘特图，缺少 WBS 表格与完整依赖编辑 | 不采用 |
| GanttProject | Java 桌面端，GPL-3.0，活跃 | GPL-3.0 | 完整的开源 Project 替代，WBS/甘特/调度齐全 | **仅作语义参考**，不复制代码（GPL 传染） |
| ProjectLibre | Java，仓库多年未活跃 | 多种 | 老牌 MS Project 替代 | 仅作参考，不采用 |

**结论：**

1. **默认路线仍是自研 SVG 甘特图**。原因：本产品的 WBS 表格是重度编辑界面，需要行内编辑、键盘操作、缩进/升级、拖拽排序、摘要折叠，第三方组件的表格部分往往只能展示、不能深度编辑；自研能把交互做扎实，也避免和自研调度引擎争夺“谁来计算日期”。
2. **保留库替换的降级路径**：在 `GanttChart.tsx` 中定义 `GanttAdapter` 接口，把“任务条渲染 + 拖拽事件”隔离。若 M4 自研进度落后或交互缺陷超过 3 个，按以下顺序切换：
   - 先试 `@xpyjs/gantt-react`（功能最全、中文文档、Canvas 性能好），只用它的时间轴与任务条，保留自研 WBS 表；
   - 再试 `@svar-ui/react-gantt`（更成熟、React 19，但核心版不含关键路径，需要自定义样式）。
3. **不允许采用 GPL 代码/项目**（GanttProject 仅作为语义参考），避免后续分发风险。

```ts
// apps/web/src/components/gantt/adapter.ts
export interface GanttAdapter {
  render(container: HTMLElement, model: GanttViewModel): void;
  destroy(): void;
  onTaskMove(cb: (taskId: string, newStart: ISODate) => void): void;
  onTaskResize(cb: (taskId: string, newDuration: number) => void): void;
  onLinkCreate(cb: (fromId: string, toId: string, type: DependencyType) => void): void;
}
```

### 3.3 仓库结构

```
project-mini/
├─ apps/
│  ├─ web/
│  │  ├─ index.html
│  │  ├─ vite.config.ts
│  │  ├─ tailwind.config.ts
│  │  ├─ src/
│  │  │  ├─ main.tsx
│  │  │  ├─ App.tsx
│  │  │  ├─ pages/
│  │  │  │  ├─ ProjectListPage.tsx
│  │  │  │  └─ ProjectEditorPage.tsx
│  │  │  ├─ components/
│  │  │  │  ├─ layout/TopBar.tsx
│  │  │  │  ├─ layout/StatusBar.tsx
│  │  │  │  ├─ wbs/WbsTable.tsx
│  │  │  │  ├─ wbs/WbsRow.tsx
│  │  │  │  ├─ wbs/WbsToolbar.tsx
│  │  │  │  ├─ gantt/GanttChart.tsx
│  │  │  │  ├─ gantt/GanttHeader.tsx
│  │  │  │  ├─ gantt/GanttRow.tsx
│  │  │  │  ├─ gantt/DependencyLayer.tsx
│  │  │  │  ├─ gantt/adapter.ts
│  │  │  │  ├─ task/TaskDetailDrawer.tsx
│  │  │  │  └─ common/（Button/Input/Dialog/Toast 等）
│  │  │  ├─ store/
│  │  │  │  ├─ projectStore.ts
│  │  │  │  ├─ uiStore.ts
│  │  │  │  └─ history.ts
│  │  │  ├─ db/
│  │  │  │  ├─ database.ts
│  │  │  │  └─ projectRepository.ts
│  │  │  ├─ hooks/
│  │  │  │  ├─ useSchedule.ts
│  │  │  │  ├─ useAutosave.ts
│  │  │  │  └─ useKeyboardShortcuts.ts
│  │  │  └─ lib/
│  │  │     ├─ dateFormat.ts
│  │  │     ├─ download.ts
│  │  │     └─ id.ts
│  │  ├─ tests/（组件测试）
│  │  └─ e2e/（Playwright）
│  └─ desktop/（可选，Tauri 2）
│     └─ src-tauri/
├─ packages/
│  ├─ core/
│  │  └─ src/
│  │     ├─ types.ts
│  │     ├─ calendar.ts
│  │     ├─ tree.ts
│  │     ├─ schedule.ts
│  │     ├─ validation.ts
│  │     └─ index.ts
│  ├─ importer/
│  │  └─ src/
│  │     ├─ mppXml.ts
│  │     ├─ excelImport.ts
│  │     ├─ importReport.ts
│  │     └─ index.ts
│  └─ exporter/
│     └─ src/
│        ├─ excel.ts
│        ├─ csv.ts
│        └─ index.ts
├─ fixtures/
│  ├─ standard-example.json
│  ├─ sample-project.json
│  ├─ import-sample.xml
│  └─ large-project-1000.json
├─ scripts/
│  ├─ generate-large-fixture.ts
│  └─ verify-excel.ts
├─ docs/
│  ├─ 技术方案与Agent交接文档.md
│  ├─ ADR.md
│  └─ TEST-PLAN.md
├─ AGENTS.md
├─ TASKS.md
├─ DECISIONS.md
├─ package.json
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
└─ README.md
```

### 3.4 数据模型（TypeScript）

> 以下类型定义直接作为 `packages/core/src/types.ts` 的基线。所有日期均为 `YYYY-MM-DD` 字符串；所有 ID 使用 `nanoid(10)`。

```ts
export type ISODate = string; // 'YYYY-MM-DD'
export type TaskType = 'task' | 'milestone';
export type DependencyType = 'FS' | 'SS' | 'FF' | 'SF';
export type ConstraintType = 'ASAP' | 'SNET' | 'MSO' | 'FNET';

export interface TaskConstraint {
  type: ConstraintType;
  /** SNET / MSO / FNET 必填；ASAP 时忽略 */
  date?: ISODate;
}

export interface Task {
  id: string;
  /** null 表示根级任务 */
  parentId: string | null;
  /** 同一父节点下的排序，从 0 开始连续递增 */
  order: number;
  name: string;
  type: TaskType;
  /** 工作日工期；里程碑必须为 0；摘要任务由子任务汇总，不存此字段的实际值 */
  duration: number;
  constraint: TaskConstraint;
  /** 0–100 整数 */
  progress: number;
  owner: string;
  notes: string;
  /** 摘要任务折叠状态；叶子任务忽略 */
  collapsed?: boolean;
}

export interface Dependency {
  id: string;
  predecessorId: string;
  successorId: string;
  type: DependencyType;
  /** 工作日；正数为滞后，负数为提前 */
  lag: number;
}

export interface WorkCalendar {
  /** 0=周日, 1=周一 ... 6=周六 */
  workdays: number[];
  /** 节假日日期列表，优先级高于 workdays */
  holidays: ISODate[];
  /** 每日工时，仅用于展示，不参与日粒度排期 */
  hoursPerDay: number;
}

export interface Project {
  schemaVersion: 1;
  id: string;
  name: string;
  /** 项目开始日期，必须是工作日；非工作日会顺延并给出提示 */
  startDate: ISODate;
  calendar: WorkCalendar;
  tasks: Task[];
  dependencies: Dependency[];
  createdAt: string; // ISO datetime
  updatedAt: string; // ISO datetime
}

export interface ScheduledTask extends Task {
  /** 自动生成的 WBS 编码，如 1 / 1.1 / 1.2.1 */
  wbs: string;
  /** 根级为 0 */
  level: number;
  /** 是否摘要任务（有子任务） */
  isSummary: boolean;
  childIds: string[];
  /** 以下均为计算值，不是持久化字段 */
  start: ISODate;
  finish: ISODate;
  earlyStart: ISODate;
  earlyFinish: ISODate;
  lateStart: ISODate;
  lateFinish: ISODate;
  /** 总浮时，单位工作日，可为负数 */
  totalFloat: number;
  isCritical: boolean;
  warnings: ScheduleWarning[];
}

export interface ScheduleWarning {
  code:
    | 'CYCLE'
    | 'CONSTRAINT_CONFLICT'
    | 'INVALID_DEPENDENCY'
    | 'SUMMARY_DEPENDENCY'
    | 'PROJECT_START_ROLLED';
  message: string;
  taskIds: string[];
}

export interface ScheduleError {
  code: 'CYCLE' | 'INVALID_PROJECT' | 'DUPLICATE_ID' | 'SUMMARY_DEPENDENCY' | 'INVALID_DEPENDENCY';
  message: string;
  taskIds: string[];
}

export interface ScheduleResult {
  ok: boolean;
  tasks: ScheduledTask[];
  byId: Record<string, ScheduledTask>;
  projectStart: ISODate;
  projectFinish: ISODate;
  /** 关键路径上的叶子任务 ID，按开始日期升序 */
  criticalPath: string[];
  warnings: ScheduleWarning[];
  errors: ScheduleError[];
}

export interface ValidationIssue {
  code: string;
  message: string;
  taskIds: string[];
}

export interface ValidationResult {
  ok: boolean;
  errors: ValidationIssue[];
  warnings: ScheduleWarning[];
}

export interface TaskNode {
  task: Task;
  children: TaskNode[];
  level: number; // 根级为 0
  wbs: string;
}

export interface GanttViewModel {
  tasks: ScheduledTask[];
  dependencies: Dependency[];
  viewStart: ISODate;
  viewEnd: ISODate;
  pxPerDay: number;
}
```

**设计说明：**

- **不存 `wbs` / `start` / `finish`**：这些是派生值，避免编辑后不同步。持久化只存用户输入。
- **摘要任务不单独建类型**：`isSummary` 由是否存在子任务推导。这样移动/删除子任务时不需要维护类型字段。
- **单项目单日历**：`calendar` 内嵌在 `Project`，避免额外表和引用。
- **依赖单独存**：便于校验环、批量编辑和导出依赖表；不嵌在 Task 里。

### 3.5 项目 JSON 文件格式

文件扩展名建议 `.planmini.json`，内容就是 `Project` 对象，外层增加导出元信息：

```json
{
  "format": "planmini",
  "formatVersion": 1,
  "exportedAt": "2026-11-27T23:30:00.000Z",
  "project": {
    "schemaVersion": 1,
    "id": "p_xxx",
    "name": "示例项目",
    "startDate": "2026-01-05",
    "calendar": { "workdays": [1,2,3,4,5], "holidays": [], "hoursPerDay": 8 },
    "tasks": [],
    "dependencies": [],
    "createdAt": "2026-11-27T20:00:00.000Z",
    "updatedAt": "2026-11-27T20:00:00.000Z"
  }
}
```

导入规则：

1. 校验 `format === 'planmini'` 且 `formatVersion <= 1`。
2. 校验 `project.schemaVersion === 1`。
3. 重新分配所有 `id`（避免与现有项目冲突），并在导入后重建依赖引用。
4. 导入为**新项目**，不覆盖现有项目。

---

## 4. 调度引擎设计（核心）

### 4.1 设计目标与边界

**目标：**

- 纯函数、无副作用、无 DOM 依赖，可在浏览器和 Node 中运行。
- 输入 `Project`，输出 `ScheduleResult`；同样输入永远得到同样输出。
- 支持 FS/SS/FF/SF 四种依赖与正负 lag。
- 支持全局工作日历（周末、节假日）。
- 支持 ASAP/SNET/MSO/FNET 四种约束。
- 正确计算摘要任务汇总、总浮时、关键路径。
- 对非法输入（环、自依赖、摘要依赖）给出明确错误，不崩溃。

**明确不做：**

- 不按小时排期；不做资源平衡/资源日历。
- 不做 ALAP（越晚越好）、FNLT（不晚于某日完成）等复杂约束。
- 不做多项目共享资源池。

### 4.2 日期模型（必须先实现，所有算法依赖它）

**规则：**

1. 业务日期一律用 `YYYY-MM-DD` 字符串表示，不带时区。
2. 内部计算使用“本地时间中午 12:00”的 `Date` 对象，避免 DST 切换导致日期偏移。
3. **禁止**使用 `new Date('2026-01-05')`（会按 UTC 解析，在东八区以外可能变成前一天）。
4. 所有日期函数必须通过 `parseDateOnly / formatDateOnly` 转换。

```ts
// packages/core/src/calendar.ts
export function parseDateOnly(iso: ISODate): Date;
// 例：parseDateOnly('2026-01-05') => new Date(2026, 0, 5, 12, 0, 0)

export function formatDateOnly(date: Date): ISODate;
// 输出本地时区的 YYYY-MM-DD，不经过 toISOString()

export function isWorkingDay(date: Date, calendar: WorkCalendar): boolean;
// 周六/周日或节假日 => false；节假日优先于 workdays

export function nextWorkingDay(date: Date, calendar: WorkCalendar): Date;
export function previousWorkingDay(date: Date, calendar: WorkCalendar): Date;

/**
 * 从 date 起按工作日偏移 n 天（date 本身不算在内）。
 * n=0 返回 date（若 date 非工作日则先顺延到下一个工作日）。
 * n>0 向后找第 n 个工作日；n<0 向前找第 |n| 个工作日。
 */
export function shiftWorkingDays(date: Date, n: number, calendar: WorkCalendar): Date;

/**
 * 统计 [start, finish] 闭区间内的工作日数量。
 * 若 finish < start，返回负值（用于有符号浮时计算）。
 */
export function countWorkingDaysInclusive(start: Date, finish: Date, calendar: WorkCalendar): number;

/** 工期转完成日期：duration=1 时 finish=start；duration=0（里程碑）时 finish=start */
export function finishDateFromDuration(start: Date, duration: number, calendar: WorkCalendar): Date;

/** 完成日期反推开始日期：duration=1 时 start=finish；duration=0 时 start=finish */
export function startDateFromFinish(finish: Date, duration: number, calendar: WorkCalendar): Date;

/** 两个工作日之间的有符号工作日差：同一天=0；to 晚于 from 为正；to 早于 from 为负 */
export function workingDayDifference(from: Date, to: Date, calendar: WorkCalendar): number;
```

**关键语义（写测试时必须覆盖）：**

| 场景 | 期望 |
|---|---|
| 1 个工作日任务，2026-01-05（周一）开始 | 2026-01-05 完成 |
| 5 个工作日任务，2026-01-05 开始 | 2026-01-09（周五）完成 |
| 1 个工作日任务，2026-01-09（周五）开始 | 2026-01-09 完成 |
| 2 个工作日任务，2026-01-09 开始 | 2026-01-09、2026-01-12，完成 2026-01-12 |
| 节假日 2026-01-07，3 个工作日任务从 2026-01-05 开始 | 01-05、01-06、01-08，完成 01-08 |
| 里程碑（0 工期）2026-01-05 | 开始=完成=2026-01-05 |

### 4.3 排期主流程

```ts
export function schedule(project: Project): ScheduleResult;
```

内部步骤：

1. **校验项目**：任务 ID 唯一、父节点存在、父子无环、工期合法、依赖引用合法、摘要任务不作为依赖端点、无重复依赖。
2. **构建树**：`parentId` 分组，按 `order` 排序，得到先序扁平列表与每个节点的 `childIds`。
3. **构建依赖图**：只包含叶子任务；有依赖的边加入邻接表。用 Kahn 拓扑排序；若无法排完所有节点，找出环路径并返回 `ok=false`、`errors=[{code:'CYCLE'}]`。
4. **正推（Forward Pass）**：按拓扑序计算每个叶子任务的 `earlyStart / earlyFinish`。
5. **逆推（Backward Pass）**：按逆拓扑序计算 `lateStart / lateFinish / totalFloat`。
6. **摘要汇总**：自底向上计算摘要任务的 `start / finish / duration / progress / isCritical`。
7. **生成 WBS 编码**：按树先序递归编号。
8. **输出**：扁平任务数组（先序，含摘要与叶子）、`byId`、项目起止、关键路径、警告。

### 4.4 正推公式

设任务 `T` 的工期为 `D`（工作日），日历为 `C`，依赖前驱为 `P`，lag 为 `L`（工作日，可负）。

**初始最早开始：**

```
ES(T) = 项目开始日期
若 T.constraint.type === 'SNET': ES = max(ES, nextWorkingDay(constraint.date))
若 T.constraint.type === 'MSO':  ES = nextWorkingDay(constraint.date)   // 硬约束
```

**逐条依赖取最大值：**

| 依赖类型 | 对后继 Start 的约束 | 对后继 Finish 的约束 |
|---|---|---|
| FS | `ES(T) = max(ES(T), shift(EF(P), L + 1))` | — |
| SS | `ES(T) = max(ES(T), shift(ES(P), L))` | — |
| FF | — | `EF(T) = max(EF(T), shift(EF(P), L))`，再反推 `ES(T) = startDateFromFinish(EF(T), D)` |
| SF | — | `EF(T) = max(EF(T), shift(ES(P), L))`，再反推 `ES(T) = startDateFromFinish(EF(T), D)` |

**完成日期：**

```
EF(T) = finishDateFromDuration(ES(T), D)
若 T.constraint.type === 'FNET':
    EF(T) = max(EF(T), nextWorkingDay(constraint.date))
    ES(T) = startDateFromFinish(EF(T), D)
若 D === 0: ES = EF
```

> 说明：`shift(date, n)` 的 `n` 是“跳过的完整工作日数”。FS+0 意味着后继在 predecessor 完成后的下一个工作日开始，因此是 `L + 1`；FS+2 表示中间空 2 个完整工作日，即 `shift(EF, 3)`。

### 4.5 逆推公式

项目完成日期：

```
projectFinish = max(EF(t)) for all leaf tasks
```

**统一初始化（所有叶子任务，不只是无后继任务）：**

```
LF(T) = projectFinish
LS(T) = startDateFromFinish(LF(T), D)
```

**按逆拓扑序处理每条依赖（P 为前驱，T 为后继），取最小值并同步 LS/LF：**

| 依赖类型 | 对前驱的约束 | 更新方式 |
|---|---|---|
| FS | `LF(P) = min(LF(P), shift(LS(T), -(L + 1)))` | 更新 LF 后立即 `LS(P) = startDateFromFinish(LF(P), D)` |
| SS | `LS(P) = min(LS(P), shift(LS(T), -L))` | 更新 LS 后立即 `LF(P) = finishDateFromDuration(LS(P), D)` |
| FF | `LF(P) = min(LF(P), shift(LF(T), -L))` | 更新 LF 后立即 `LS(P) = startDateFromFinish(LF(P), D)` |
| SF | `LS(P) = min(LS(P), shift(LF(T), -L))` | 更新 LS 后立即 `LF(P) = finishDateFromDuration(LS(P), D)` |

> **实现要求：** 每个任务维护一对一致的 `LS/LF`；任何一次只更新其中一个，都必须立即用另一个重新计算，禁止先写 LS 又在后面用 LF 覆盖。多后继时对所有后继取最小值。

**硬约束处理：**

- 若任务 `constraint.type === 'MSO'`：逆推后强制 `LS = ES = nextWorkingDay(constraint.date)`、`LF = finishDateFromDuration(LS, D)`，总浮时记为 0；
- `SNET/FNET` 已在正推中体现为下界，逆推不再改变其 LS/LF；
- MVP 不建模项目截止日期，因此 `totalFloat` 理论上不会为负；P1 增加 `Project.deadline` 或 FNLT 后再启用负浮时警告。

**总浮时与关键路径：**

```
totalFloat(T) = workingDayDifference(ES(T), LS(T), calendar)
```

- `workingDayDifference`：同一天为 0，LS 晚于 ES 为正，LS 早于 ES 为负（按工作日计，不是日历日）；
- `totalFloat = 0` 表示任务没有缓冲，是关键任务；
- 关键路径 = 所有 `totalFloat <= 0` 的叶子任务，按 `start` 升序输出；摘要任务若任一后代为关键，则 `isCritical = true`。

### 4.6 摘要任务汇总

对每个摘要节点（自底向上）：

```
start = min(子任务.start)
finish = max(子任务.finish)
duration = countWorkingDaysInclusive(start, finish)
progress = round(Σ(叶子任务.duration × 叶子任务.progress) / Σ(叶子任务.duration))
isCritical = 任一后代叶子任务.isCritical
```

边界规则：

- 所有子任务都是里程碑（工期 0）时：`progress` 取简单平均，`duration = 0`。
- 摘要任务不参与正推/逆推；对摘要任务设置依赖属于非法输入。
- 摘要任务的 `constraint` 强制为 `ASAP`。

### 4.7 约束语义（简化版）

| 约束 | 含义 | 实现 | 冲突处理 |
|---|---|---|---|
| ASAP | 越早越好（默认） | 按依赖自然排 | 无 |
| SNET | 不早于某日开始 | `ES = max(ES, date)` | 无 |
| MSO | 必须某日开始 | `ES = date` 硬设 | 若依赖要求更晚，取更晚并给 `CONSTRAINT_CONFLICT` 警告 |
| FNET | 不早于某日完成 | `EF = max(EF, date)` 并反推开始 | 若反推早于项目开始，则从项目开始顺延并警告 |

**为什么不做 FNLT/ALAP：** 逆推处理复杂，且容易让用户误以为“系统会自动压缩工期”。MVP 通过“关键路径 + 约束冲突警告”覆盖主要风险识别需求；项目截止日期管理列入 P1。

### 4.8 标准算例（必须写成 fixture 测试）

**项目：** 开始 2026-01-05（周一），日历周一至周五，无节假日。

| WBS | 任务 | 工期 | 依赖 | 期望开始 | 期望完成 |
|---|---|---|---|---|---|
| 1 | 需求分析 | 5 | — | 2026-01-05 | 2026-01-09 |
| 2 | 方案设计 | 3 | 1 FS+0 | 2026-01-12 | 2026-01-14 |
| 3 | 开发 | 10 | 2 FS+0 | 2026-01-15 | 2026-01-28 |
| 4 | 测试 | 5 | 3 FS+2 | 2026-02-02 | 2026-02-06 |
| 5 | 上线里程碑 | 0 | 4 FS+0 | 2026-02-09 | 2026-02-09 |
| 6 | 培训材料 | 4 | 3 SS+5 | 2026-01-22 | 2026-01-27 |

**期望：**

- 项目完成：2026-02-09。
- 关键路径：1 → 2 → 3 → 4 → 5。
- 任务 6 总浮时 > 0，非关键。
- 若 1–2 归入“需求与设计”摘要：摘要开始 2026-01-05、完成 2026-01-14、工期 8 个工作日。

### 4.9 单元测试矩阵（M1 必须全部通过）

| 编号 | 用例 | 断言 |
|---|---|---|
| CAL-01 | 周一 1 天任务 | 开始=完成 |
| CAL-02 | 周一 5 天任务 | 周五完成 |
| CAL-03 | 周五 2 天任务 | 周一完成 |
| CAL-04 | 节假日跳过 | 完成日期跳过节假日 |
| CAL-05 | 全部是节假日的极端日历 | 返回明确错误或顺延到下一个有效工作日，不死循环 |
| DEP-01 | FS+0 | 后继在前驱完成后下一个工作日开始 |
| DEP-02 | FS+2 | 中间空 2 个完整工作日 |
| DEP-03 | FS-1（提前） | 后继可与前驱最后一天重叠 |
| DEP-04 | SS+2 | 后继开始 = 前驱开始 + 2 工作日 |
| DEP-05 | FF+1 | 后继完成 = 前驱完成 + 1 工作日 |
| DEP-06 | SF+2 | 后继完成 = 前驱开始 + 2 工作日 |
| DEP-07 | 多条依赖取最晚 | 以约束最紧的一条为准 |
| CON-01 | SNET 晚于自然开始 | 按 SNET 开始 |
| CON-02 | MSO 晚于依赖 | 按 MSO 开始且产生冲突警告 |
| CON-03 | FNET 晚于自然完成 | 完成日被推后 |
| SUM-01 | 摘要日期=子任务跨度 | 正确 |
| SUM-02 | 摘要进度加权 | 正确（含四舍五入） |
| SUM-03 | 全里程碑摘要 | 工期 0，进度简单平均 |
| CP-01 | 单链关键路径 | 全部关键 |
| CP-02 | 并行分支 | 仅最长分支关键 |
| CON-04 | MSO 硬约束 | 任务总浮时 = 0，且被标记为关键 |
| ERR-01 | A→B→A 环 | `ok=false`，错误码 CYCLE，路径含 A/B |
| ERR-02 | 自依赖 | 校验失败 |
| ERR-03 | 摘要任务作为依赖端点 | 校验失败 |
| ERR-04 | 重复依赖 | 校验失败 |

**覆盖率要求：** `packages/core` 语句覆盖率 ≥ 90%，分支覆盖率 ≥ 85%。

### 4.10 性能设计

- `schedule()` 复杂度约 O(V + E)，1,000 任务 / 5,000 依赖应在 **50ms** 内完成（开发机 M1 级别）。
- 编辑时用 100ms 防抖重算；拖动预览不重算，松手后一次重算。
- `byId` 用对象索引，视图查询 O(1)。
- 测试中加性能断言：1,000 任务排期 < 200ms（CI 宽松阈值）。

---

## 5. 状态管理、持久化与撤销重做

### 5.1 Store 设计

```ts
interface ProjectStore {
  project: Project | null;
  schedule: ScheduleResult | null;
  loadStatus: 'idle' | 'loading' | 'ready' | 'error';
  saveStatus: 'saved' | 'saving' | 'error';
  selectedTaskId: string | null;

  loadProject(id: string): Promise<void>;
  createProject(input: { name: string; startDate: ISODate; calendarTemplate: '5x8' | '6x8' | '7x8' }): Promise<string>;
  updateProject(mutator: (draft: Project) => void, label: string): void;
  undo(): void;
  redo(): void;
  selectTask(id: string | null): void;
  toggleCollapse(id: string): void;
  saveNow(): Promise<void>;
}
```

**关键规则：**

- 所有修改必须通过 `updateProject(mutator, label)`，它负责：Immer 生成新状态 → 重算 schedule → 压入历史 → 触发自动保存。
- 不允许组件直接 `set({ project })`。
- `schedule` 是派生状态，每次 `project` 变化后同步重算；若 `ok=false`，保留上一次有效 schedule 供视图显示，同时顶部显示错误条。
- 选中态属于 UI 状态，不进入撤销历史；折叠状态存放在 Task.collapsed，通过 updateProject 修改并持久化（可被撤销）。

### 5.2 撤销/重做

- 历史栈保存 `Project` 快照（结构化克隆），最多 **100 步**。
- 每次 `updateProject` 产生一条历史；连续输入（如拖动进度条）需合并为一条（用 `label + 300ms 合并窗口`）。
- 撤销/重做后重新计算 schedule 并保存。
- 新操作发生时清空 redo 栈。
- 历史不持久化，刷新后清空。

### 5.3 持久化

- Dexie 数据库：`planmini`，表 `projects`，主键 `id`，索引 `updatedAt`。
- 自动保存：项目变化后 **500ms 防抖**写入；页面 `visibilitychange` / `beforeunload` 时强制落盘。
- 项目列表按 `updatedAt` 倒序。
- 删除项目需二次确认弹窗。
- 导入 JSON 时生成新 ID；导出 JSON 用当前项目完整数据。
- 存储配额超过 80% 时提示用户导出备份并清理旧项目。

### 5.4 文件系统降级策略

| 能力 | 优先方案 | 降级方案 |
|---|---|---|
| 导出 Excel | 浏览器下载 Blob | 无（所有浏览器支持下载） |
| 保存项目文件 | File System Access API（Chrome/Edge） | 下载 `.planmini.json` |
| 打开项目文件 | `showOpenFilePicker` | `<input type="file">` |
| 自动保存 | IndexedDB | 无（隐私模式提示用户手动导出） |

---

## 6. 甘特图实现方案

### 6.1 布局与滚动架构

采用 **左右双面板 + 垂直滚动同步**，避免单容器 sticky 的兼容性问题：

```
┌──────────────────────────────┬──────────────────────────────────────────┐
│ 左面板（固定宽度 640px）      │ 右面板（flex:1，横向可滚动）              │
│ ┌──────────────────────────┐ │ ┌──────────────────────────────────────┐ │
│ │ 表头（sticky top）        │ │ │ 时间轴表头（sticky top）              │ │
│ ├──────────────────────────┤ │ ├──────────────────────────────────────┤ │
│ │ 虚拟化行列表              │ │ │ SVG 网格 + 任务条 + 依赖箭头          │ │
│ │ scrollTop 同步 ──────────┼─┼→ 共享 scrollTop                        │ │
│ └──────────────────────────┘ │ └──────────────────────────────────────┘ │
└──────────────────────────────┴──────────────────────────────────────────┘
```

- 两侧行高统一 32px；左侧行容器与右侧行容器各自监听 `scroll`，用 `requestAnimationFrame` 节流同步 `scrollTop`，避免循环触发（设置 `isSyncing` 标志）。
- 左右各用 `@tanstack/react-virtual` 只渲染可视区 ±10 行。
- 右侧横向滚动使用原生滚动条；时间轴宽度 = 日期跨度 × 每日像素。
- 时间轴表头分两层：上层月/季度，下层日/周；表头高度 56px。

### 6.2 时间坐标

- 使用**日历日**作为 X 轴单位（不是工作日）：`x(date) = daysBetween(viewportStart, date) * pxPerDay`。
- 非工作日用灰色竖条覆盖，但仍占宽度，保证日期与真实日历一致。
- `daysBetween` 使用 UTC 中午计算，避免 DST。
- 视口范围 = 项目最早开始前 7 天 到 项目最晚完成后 30 天，可横向滚动扩展。

### 6.3 渲染分层（从下到上）

1. **背景网格层**：每日竖线（浅灰）、每周/每月分隔线（加深）、非工作日/节假日填充。
2. **行背景层**：选中行高亮、悬停行浅色。
3. **任务条层**：普通任务、摘要括号、里程碑菱形、进度填充。
4. **依赖箭头层**：单个绝对定位 SVG，覆盖整个时间轴；只绘制可视行相关箭头。
5. **交互层**：拖拽手柄、连接点、tooltip、今日线。

### 6.4 依赖箭头路由

- 端点按依赖类型定义（起点 → 终点）：

| 依赖类型 | 起点 | 终点 |
|---|---|---|
| FS | 前驱任务条右端中点 | 后继任务条左端中点 |
| SS | 前驱任务条左端中点 | 后继任务条左端中点 |
| FF | 前驱任务条右端中点 | 后继任务条右端中点 |
| SF | 前驱任务条左端中点 | 后继任务条右端中点 |

- 路径：正交折线，默认“右出 → 水平 16px → 垂直 → 水平进入”；同向重叠时错开 4px。
- 箭头：SVG `marker`，6×6 三角形。
- 关键路径箭头红色，普通灰色。
- 依赖较多时允许重叠，MVP 不做自动避让（P1 优化）。

### 6.5 拖拽实现要点

- 使用 Pointer Events（`pointerdown / pointermove / pointerup`）+ `setPointerCapture`。
- 拖动开始时记录：任务原开始/完成、鼠标起始 X、当前 pxPerDay。
- `pointermove` 计算 `deltaDays = Math.round(dx / pxPerDay)`，渲染预览位置（CSS transform），不写 store。
- `pointerup`：
  - 移动任务条：`newStart = addCalendarDays(originalStart, deltaDays)`，若为非工作日则取下一个工作日；写入 `constraint = { type:'SNET', date:newStart }`。
  - 调整工期：`newFinish = addCalendarDays(originalFinish, deltaDays)`，`duration = countWorkingDaysInclusive(start, newFinish)`；若 <1 则取消。
- 拖动过程中禁用文本选择（`user-select: none`），并显示日期 tooltip。
- **手柄热区：** 任务条右端 0–6px 为“调整工期”热区；右端 6–14px 为“创建依赖”热区；左端 0–10px 为“接收依赖”热区。两者不重叠；hover 时分别显示不同光标。
- 每次拖拽只生成一条历史记录（`updateProject` 一次）。

### 6.6 性能策略

- 只渲染可视行；箭头也只计算可视行。
- 非工作日背景用 CSS `linear-gradient` 或按天生成的绝对定位 div；1,000 天跨度时最多 1,000 个 div，可接受；超过 2 年用周/月粒度合并。
- 缩放时用 `requestAnimationFrame` 合并重绘。
- 目标：1,000 任务、时间跨度 2 年，滚动 60fps（Chrome M1 级别），首屏 < 1s。

### 6.7 降级路径（重要）

如果 M4 自研甘特图超过 2 小时仍无法稳定渲染，或出现以下任一情况，立即切换到库方案，不要硬扛：

- 依赖箭头错位超过 3 处；
- 1,000 行滚动明显掉帧（< 30fps）；
- 拖拽预览与最终落点偏差 > 1 天；
- 时间轴缩放后任务条位置漂移。

切换方式：保持 `ScheduledTask` 数据模型不变，写一个 `XGanttAdapter`（见 3.2.1），只把 `start/finish/name/progress/type/parentId` 映射给 `@xpyjs/gantt-react`，把其 `move`/`create:link` 事件转回 `updateProject`。WBS 表仍是自研表格，不受影响。

---

## 7. Excel 导出与飞书适配

### 7.1 导出实现

- 包：`packages/exporter/src/excel.ts`
- 函数：

```ts
export interface ExcelExportOptions {
  /** true 时日期列输出为 YYYY-MM-DD 文本，适配对日期识别不稳的飞书场景 */
  dateAsText?: boolean;
  /** 是否附加“甘特图数据”工作表（任务 × 日期矩阵，默认 false） */
  includeGanttMatrix?: boolean;
}

export async function exportProjectToExcel(
  project: Project,
  schedule: ScheduleResult,
  options?: ExcelExportOptions
): Promise<Uint8Array>;
```

- 浏览器端：`new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })`，触发下载。
- **打包注意**：ExcelJS 在 Vite 中优先使用 `exceljs/dist/exceljs.min.js` 浏览器构建，并放在 `import()` 中按需加载；若出现 Node polyfill 报错，在 `vite.config.ts` 中为 `exceljs` 配置别名，禁止引入 `fs`/`stream`。
- Node 测试端：直接写文件，用 ExcelJS 重新读取断言。
- 文件名：`{项目名}_项目计划_{YYYYMMDD}.xlsx`；项目名中的非法文件字符替换为 `_`。

### 7.2 工作表结构

#### Sheet 1：任务清单（主表，飞书默认导入这张）

> **层级映射：** `ScheduledTask.level` 根级为 0，导出到 Excel 的“层级”列时统一 `level + 1`（根级显示 1），不得直接使用 0。

| 列 | 表头 | 类型 | 示例 | 说明 |
|---|---|---|---|---|
| A | WBS编码 | 文本 | 1.2.1 | 自动生成 |
| B | 层级 | 数字 | 3 | 根级为 1 |
| C | 任务名称 | 文本 | 接口联调 | 摘要任务前不加符号，用加粗区分 |
| D | 任务类型 | 文本 | 任务 / 里程碑 / 摘要 | 摘要任务自动标记 |
| E | 工期(工作日) | 数字 | 5 | 里程碑 0 |
| F | 开始日期 | 日期 | 2026-01-05 | 真实日期单元格，格式 yyyy-mm-dd |
| G | 完成日期 | 日期 | 2026-01-09 | 同上 |
| H | 前置任务 | 文本 | 1FS+0; 2SS+1 | 多条用分号分隔 |
| I | 负责人 | 文本 | 张三 | 可空 |
| J | 进度(%) | 数字 | 40 | 0–100 |
| K | 关键路径 | 文本 | 是 / 否 | 关键任务标“是” |
| L | 备注 | 文本 | 依赖第三方接口 | 可空 |

#### Sheet 2：依赖关系

| 列 | 表头 | 示例 |
|---|---|---|
| A | 前置任务WBS | 1.2 |
| B | 前置任务名称 | 接口设计 |
| C | 后续任务WBS | 1.3 |
| D | 后续任务名称 | 接口联调 |
| E | 依赖类型 | FS |
| F | 滞后(工作日) | 2 |

#### Sheet 3：项目日历

| 单元格 | 内容 |
|---|---|
| A1 | 项目名称 |
| B1 | {项目名} |
| A2 | 项目开始日期 |
| B2 | 2026-01-05 |
| A3 | 工作日 |
| B3 | 周一、周二、周三、周四、周五 |
| A4 | 每日工时 |
| B4 | 8 |
| A6 | 节假日列表（每行一个） |
| A7:A… | 2026-01-01 / 2026-02-17 … |

#### Sheet 4：导出说明（给飞书用户）

固定文案：

```
本文件由 PlanMini 导出，可直接导入飞书云文档。
导入方式：
1. 飞书 → 云空间 → 上传 → 选择本 .xlsx 文件 → 导入为表格；
2. 或在飞书表格中：新建 → 导入 → 选择本文件；
3. 如需甘特视图：将“任务清单”导入飞书多维表格，把“开始日期/完成日期”设为日期字段，再添加“甘特视图”。
本文件不含宏、外部链接或公式，所有数据均为静态值。
导出时间：2026-11-27 23:30
```

#### Sheet 5（可选）：甘特图数据

- 列：WBS编码、任务名称、开始日期、完成日期、工期。
- 可选生成“任务 × 日期”矩阵（每列一天，单元格填 `■`），用于在飞书表格里用条件格式模拟甘特图；默认关闭，避免文件过大。

### 7.3 样式规范

- 表头：深蓝色底 `#1F4E79`、白色加粗、居中；行高 24px。
- 数据行：行高 20px，细灰边框 `#D9D9D9`。
- 摘要行：浅灰底 `#F2F2F2`、加粗。
- 关键任务：K 列“是”，字体红色 `#C00000`（不用条件格式，避免飞书丢失）。
- 冻结首行 `A2`；开启自动筛选（普通 Range 上的 AutoFilter，不用 Excel Table 对象）。
- 列宽：A 10、B 6、C 32、D 10、E 12、F 12、G 12、H 24、I 12、J 10、K 10、L 30。
- 日期格式 `yyyy-mm-dd`；进度列数字格式 `0`。
- 不用合并单元格（数据区），不用图片、批注、数据透视表、宏。

### 7.4 飞书兼容性红线

| 风险 | 规避措施 |
|---|---|
| 合并单元格导致列错位 | 数据区禁止合并；表头从第 1 行开始 |
| 公式不兼容 | 全部输出静态值，不写公式 |
| 日期时区偏移 | 使用本地中午构造 Date；提供 `dateAsText` 模式输出文本日期 |
| 自动筛选/表格对象丢失 | 用普通 Range + AutoFilter；不创建 ListObject |
| 工作表名非法 | 只用中文/英文/数字，长度 < 31 |
| 文件过大 | 1,000 任务预计 < 300KB；甘特矩阵默认关闭 |
| 导入后层级丢失 | 用“WBS编码 + 层级”双列显式表达层级；任务名称不依赖缩进空格 |

### 7.5 飞书导入操作说明（写进交付文档）

> **范围说明：** 本 MVP 采用“下载 .xlsx → 飞书手动导入”，不接入飞书开放平台 API。原因：飞书自建应用需要企业管理员权限、tenant_access_token、云文档读写权限审批，会增加首版交付风险；手动导入已满足“导出 Excel 后可导入飞书云文档”的要求。如后续需要一键导入，列为 P1。

**导入飞书表格：**

1. 飞书客户端 → 云空间 → 上传 → 选择 `.xlsx` → 上传后右键“导入为表格”。
2. 或打开飞书表格 → 左上角“文件” → “导入” → 选择文件。
3. 导入后检查：任务清单行数、日期列格式、前置任务文本是否完整。

**导入飞书多维表格并生成甘特视图：**

1. 飞书 → 多维表格 → 新建 → 导入 Excel → 选择“任务清单”工作表。
2. 将“开始日期”“完成日期”字段类型设为“日期”。
3. 将“工期(工作日)”设为“数字”，“进度(%)”设为“数字”。
4. 添加视图 → 甘特视图 → 选择开始/完成日期字段。
5. 按“WBS编码”排序，按“层级”分组（可选）。

**验收标准：**

- 导入后行数与系统中叶子+摘要任务总数一致。
- WBS编码、层级、任务名称、开始/完成日期、前置任务、负责人、进度均无错位。
- 日期显示与系统一致，无 ±1 天偏移。
- 甘特视图可正常显示任务条。

### 7.6 Excel 自动化测试

`scripts/verify-excel.ts`：

1. 用 fixture 项目生成 xlsx。
2. 用 ExcelJS 读取：
   - 工作表名称与数量。
   - 表头文本完全匹配。
   - 行数 = 任务数 + 1。
   - 摘要行加粗、浅灰底。
   - 日期单元格 `instanceof Date` 且格式化后等于期望日期。
   - 依赖关系表条数 = dependencies 数量。
3. 输出 JSON 报告；CI 中断言退出码 0。

### 7.7 本地项目文件导入（v1.1 新增，P0）

用户已有 MS Project 半成品计划时，提供两条迁移路径：

- **MS Project XML（推荐）**：在 MS Project 中“文件 → 另存为 → XML 格式”，导入任务、WBS、工期、依赖、里程碑、进度、约束与项目日历；
- **Excel**：导入 PlanMini 标准模板，或对 MS Project/ProjectLibre 导出的任务表做列映射。

**原生 .mpp 不直接解析（P2）**：二进制私有格式，纯 JS 无可靠开源解析器；导入时明确提示“请先另存为 XML/Excel”。

导入向导三步：选择文件 → 预览/列映射/警告 → 创建新项目。默认“按依赖重新排期”并显示导入日期与重算差异；可选“保留导入日期”（写 SNET）。每次导入创建新项目，绝不覆盖现有项目。

详细字段映射、导入规则与验收见交接包文件：07_本地文件导入方案.md。

---

## 8. 桌面打包与跨平台运行

### 8.1 Web 基线（必须）

- 构建产物为纯静态文件：`apps/web/dist`。
- 部署方式：任意静态服务器 / 对象存储 / 本地 `npx serve`。
- 浏览器支持：
  - Windows 10/11：Chrome ≥ 120、Edge ≥ 120、Firefox ≥ 120。
  - macOS 13+：Chrome ≥ 120、Safari ≥ 17、Edge ≥ 120。
- 最小分辨率 1280×720；推荐 1440×900。
- PWA（可选 M8）：`vite-plugin-pwa` 预缓存全部静态资源，离线可用，可“安装到桌面”。

### 8.2 Tauri 桌面壳（可选 M8）

- `apps/desktop`：Tauri 2 项目，复用 `apps/web/dist`。
- 窗口：1280×800，最小 1024×700，标题栏使用系统默认。
- 插件：`dialog`（打开/保存文件）、`fs`（读写项目文件）、`shell`（打开外部链接，可选）。
- 构建：
  - macOS：`pnpm --filter desktop tauri build` → `.dmg` / `.app`（未签名，首次打开需右键“打开”）。
  - Windows：在 Windows 机器或 GitHub Actions Windows runner 上构建 → `.msi` / `.exe`（NSIS）。
- 不在本次范围：代码签名、公证、自动更新。
- 如果环境没有 Rust 工具链或构建失败，**直接跳过 M8 的 Tauri 部分**，交付 Web 版即可，不阻塞验收。

### 8.3 为什么不是 Electron

- Electron 打包体积 100MB+，内存占用高；Tauri 复用系统 WebView，体积可控制在 10MB 级。
- 本项目是本地单用户工具，不需要 Electron 的 Node 主进程能力。
- 若 Tauri 构建环境不可用，Electron 可作为备选，但不建议在本次窗口内切换。

---

## 9. 非功能需求

| 类别 | 要求 | 验证方式 |
|---|---|---|
| 性能 | 1,000 任务、2 年跨度，滚动 ≥ 50fps；排期 < 200ms；导出 < 3s | Playwright 性能脚本 + Performance API |
| 容量 | 单项目最多 5,000 任务 / 20,000 依赖；超过给出提示 | 生成器 fixture |
| 兼容性 | Win10/11 + macOS 13+ 主流浏览器 | 手工冒烟清单 + Playwright Chromium/WebKit |
| 可靠性 | 自动保存不丢数据；崩溃后重新打开恢复最后状态 | 刷新/关页测试 |
| 隐私 | 数据只存本机 IndexedDB，不发任何网络请求 | 代码审查 + 网络面板 |
| 可维护性 | TypeScript strict；核心包覆盖率 ≥ 90%；单文件 ≤ 400 行 | CI 脚本 |
| 可访问性 | 键盘可完成主要操作；表单有 label；对比度 WCAG AA | axe 扫描 + 手工键盘走查 |
| 国际化 | 文案集中管理，MVP 只做简体中文 | 代码审查 |
| 离线 | Web 版首次加载后可离线使用（PWA 可选） | 断网刷新测试 |

---

## 10. 关键设计决策（ADR 摘要）

| 编号 | 决策 | 背景与理由 | 代价 / 后续 |
|---|---|---|---|
| ADR-001 | 纯前端本地优先，无后端 | 单用户、隐私、零部署、Win/Mac 通用；最快形成可用产品 | 无协作/云同步；后续可加同步层 |
| ADR-002 | 自研 CPM 调度引擎 | 核心差异点，必须可测可控；现有库多绑定商业许可或过重 | 需覆盖边界测试；算法复杂度可控 |
| ADR-003 | 自研 SVG 甘特图，库方案作为降级 | 需要 WBS 联动、依赖箭头、关键路径、拖拽约束；开源库在表格编辑/关键路径上不完整；避免商业授权 | 开发量大；预留 `@xpyjs/gantt-react` / `@svar-ui/react-gantt` 适配器 |
| ADR-004 | ExcelJS 导出 | 样式/列宽/冻结/日期格式完整，MIT 许可，浏览器可用 | 包体积约 1MB；动态 import |
| ADR-005 | 日期只到“日”，用本地中午 Date | 避免时区/DST 的 ±1 天问题；符合项目管理惯例 | 不支持小时级排期 |
| ADR-006 | 摘要任务不可编辑工期/不可作依赖端点 | 大幅简化汇总与依赖图，避免 MS Project 的复杂语义 | 与完整 Project 有差异，需在帮助中说明 |
| ADR-007 | Web 为验收基线，Tauri 可选 | 保证一夜交付确定性；桌面壳是加分项 | 桌面安装包可能缺失，不影响核心验收 |
| ADR-008 | 存量计划以 MS Project XML/Excel 导入为主，不直接解析 .mpp | XML 是 MS Project 官方开放格式，Excel 通用；原生 .mpp 为私有二进制，纯 JS 无可靠开源解析器 | 用户需先另存为 XML/Excel；原生 .mpp 留 P2 |

---

## 11. 实施策略与里程碑

### 11.1 总体策略

1. **先核心后界面**：先把 `packages/core` 的调度引擎做到可证明正确，再做 UI。否则 UI 上的每个日期都不可信。
2. **每个里程碑可独立验收**：M0–M8 每个阶段结束时必须能运行、能演示、测试通过；不允许“最后一起联调”。
3. **垂直切片优先**：M3 先做“能看能改的 WBS 表”，M4 先做“能看的甘特图”，M5 再做拖拽；不要一开始就做完美交互。
4. **每周目标准时收口**：每个任务超过预计时间 1.5 倍仍未完成，记录风险并降级实现，不阻塞后续阶段。
5. **所有 UI 必须有测试入口**：核心组件加 `data-testid`，方便 Playwright 稳定定位。

### 11.2 里程碑总表

| 里程碑 | 目标 | 预计工时 | 验收门禁 | 对应章节 |
|---|---|---|---|---|
| M0 | 工程脚手架与可运行壳 | 0.5–1 h | `pnpm verify` 通过；浏览器可打开空白应用 | 3.3 |
| M1 | 领域模型 + 日历 + CPM 调度引擎 | 2–3 h | `packages/core` 单测全绿，覆盖率达标；标准算例日期一致 | 4 |
| M2 | 状态管理 + IndexedDB + 项目列表 + 本地文件导入 | 2–4 h | 新建/打开/删除/刷新恢复/撤销重做可用；XML/Excel 导入可用 | 5/7.7 |
| M3 | WBS 树表编辑 | 2–3 h | 增删改/缩进/升级/拖拽排序/折叠全部可用 | 2.3 |
| M4 | 甘特图渲染 | 2–3 h | 时间轴/任务条/摘要/里程碑/依赖箭头/关键路径正确 | 6 |
| M5 | 甘特图交互 + 任务详情 | 1.5–2 h | 拖拽改期/改工期/连依赖/删除依赖可用，撤销正常 | 2.4/2.5 |
| M6 | Excel 导出 + 飞书适配 | 1–2 h | 生成 .xlsx 可被飞书导入；自动校验脚本通过 | 7 |
| M7 | 样例、E2E、性能、兼容性 | 1–2 h | E2E 全绿；1,000 任务性能达标；浏览器冒烟通过 | 15 |
| M8 | PWA/Tauri/文档（可选） | 1–2 h | 可安装/可打包；README 完整；交付包可复现 | 8 |

### 11.3 依赖关系

```
M0 ──► M1 ──► M3 ──► M5 ──► M7 ──► M8
 │      │      ▲      ▲
 │      └► M2 ─┘      │
 │             │      │
 └────────────►M4─────┘
               │
               └► M6（M1+M2 完成后即可并行做，但建议 M4 后）
```

> 单 Agent 执行时按 M0 → M1 → M2 → M3 → M4 → M5 → M6 → M7 → M8 顺序；不要跳阶段。若使用多 Agent，可让 M1 与 M2 并行、M4 与 M3 并行，但共享类型文件必须先由 M1 定稿。

### 11.4 时间盒与降级策略

| 阶段 | 时间盒 | 超时后的降级动作 |
|---|---|---|
| M0 | 1.5 h | 砍掉 ESLint/Prettier 细节，保证 build/dev/test 可用 |
| M1 | 4 h | 先保证 FS/SS + 关键路径；FF/SF 与约束补测试但可放 M1.5 |
| M2 | 3 h | 先做 IndexedDB 自动保存，项目列表用最简单卡片 |
| M3 | 4 h | 砍复制/粘贴与拖拽排序，保留增删/缩进/行内编辑 |
| M4 | 4 h | 启用 3.2.1 的 `@xpyjs/gantt-react` 降级方案 |
| M5 | 3 h | 先做拖拽移动与连线，任务详情用简单表单 |
| M6 | 3 h | 先保证任务清单 + 依赖关系两张表，样式从简 |
| M7 | 3 h | 砍跨浏览器矩阵，只保留 Chromium E2E |
| M8 | 2 h | 只做 README 与 PWA，跳过 Tauri |

---

## 12. 详细任务分解

> 每个任务都是一个可独立验收的提交单元。执行顺序即编号顺序；除注明可并行外，不要跨任务提前做。

### 12.1 M0 工程脚手架

| ID | 任务 | 主要文件 | 验收标准 |
|---|---|---|---|
| M0-0 | 仓库初始化与交接物料落位：git init；创建 AGENTS.md/TASKS.md/DECISIONS.md；把主文档复制到 docs/技术方案与Agent交接文档.md | 仓库根目录、docs/ | git status 正常；AGENTS.md/TASKS.md/DECISIONS.md 存在；docs/技术方案与Agent交接文档.md 与交接包主文档一致 |
| M0-1 | 初始化 pnpm workspace + Vite React TS + 两个 package | `package.json`、`pnpm-workspace.yaml`、`tsconfig.base.json`、`apps/web/*`、`packages/core/*`、`packages/exporter/*` | `pnpm install && pnpm build` 成功；`pnpm test` 有占位测试通过 |
| M0-2 | 应用壳、路由、Tailwind、全局样式 | `apps/web/src/App.tsx`、`main.tsx`、`styles.css`、`pages/ProjectListPage.tsx` | `pnpm dev` 打开 127.0.0.1:5173 显示“PlanMini”首页 |
| M0-3 | 质量脚本与协作文档 | `package.json` scripts、`AGENTS.md`、`TASKS.md`、`DECISIONS.md`、`.gitignore` | `pnpm verify` = lint + typecheck + test + build 全绿；文档存在 |

### 12.2 M1 领域模型与调度引擎

| ID | 任务 | 主要文件 | 验收标准 |
|---|---|---|---|
| M1-1 | 类型定义与项目校验 | `packages/core/src/types.ts`、`validation.ts`、`validation.test.ts` | 非法 ID/父子环/非法工期/摘要依赖/重复依赖均有测试 |
| M1-2 | 日期与工作日历工具 | `calendar.ts`、`calendar.test.ts` | CAL-01~05 全绿；时区设置为 `America/Los_Angeles` 时仍通过 |
| M1-3 | 任务树与 WBS 编码 | `tree.ts`、`tree.test.ts` | 先序、层级、子节点、WBS 1/1.1/2 正确；移动后重新编号 |
| M1-4 | 正推：依赖与约束 | `schedule.ts`、`schedule.forward.test.ts` | DEP-01~07、CON-01~03 全绿 |
| M1-5 | 逆推、浮时、摘要汇总、关键路径 | `schedule.ts`、`schedule.backward.test.ts`、`schedule.summary.test.ts` | CP-01~03、SUM-01~03 全绿；标准算例日期一致 |
| M1-6 | Fixture 与覆盖率收口 | `fixtures/standard-example.json`、`packages/core/vitest.config.ts` | `pnpm --filter @planmini/core test --coverage` 达标；导出 `schedule()` 公共 API |

### 12.3 M2 状态、持久化、项目列表与文件导入

| ID | 任务 | 主要文件 | 验收标准 |
|---|---|---|---|
| M2-1 | Dexie 数据库与项目仓储 | `db/database.ts`、`projectRepository.ts`、仓储测试 | 增删改查、按 updatedAt 排序、schema 版本迁移测试通过 |
| M2-2 | Zustand Store + 撤销重做 | `store/projectStore.ts`、`history.ts`、`store.test.ts` | 100 步历史；撤销/重做恢复完整项目与 schedule；新操作清空 redo |
| M2-3 | 项目列表页与新建项目 | `ProjectListPage.tsx`、`CreateProjectDialog.tsx`、路由 | 新建（名称/开始日期/5x8/6x8/7x8）、打开、删除、最近排序可用 |
| M2-4 | 自动保存 + JSON 导入/导出 | `useAutosave.ts`、`lib/download.ts`、导入导出按钮 | 刷新后数据恢复；导出再导入生成新项目且依赖关系正确 |
| M2-5 | 项目设置抽屉（日历编辑） | `ProjectSettingsDrawer.tsx`、`calendar.ts` | 可改项目名称/开始日期；可勾选工作日；可增删节假日；每日工时展示；修改后全量重算并保存 |
| M2-6 | 本地项目文件导入（MS Project XML / Excel） | `packages/importer/src/mppXml.ts`、`excelImport.ts`、`apps/web/src/components/import/ImportWizard.tsx` | 支持 XML/Excel 导入为新项目；任务/层级/依赖/里程碑正确；显示导入报告与日期差异 |

### 12.4 M3 WBS 树表编辑

| ID | 任务 | 主要文件 | 验收标准 |
|---|---|---|---|
| M3-1 | WBS 表只读渲染 + 虚拟滚动 | `WbsTable.tsx`、`WbsRow.tsx` | 11 列正确；展开/折叠；1,000 行滚动流畅 |
| M3-2 | 行内编辑与字段校验 | `WbsCell*.tsx`、编辑 hooks | 名称/任务类型/工期/负责人/进度/备注可编辑；非法值红框且不写入 |
| M3-3 | 结构操作：新增/删除/缩进/升级/拖拽排序 | `useWbsStructure.ts`、工具栏 | Enter 新增、Tab/Shift+Tab、Ctrl+Enter 增子任务、Delete 级联删除、拖拽插入线正确、超过 10 层禁止降级、Ctrl+C/V 复制任务树 |
| M3-4 | 工具栏、选中态、快捷键 | `WbsToolbar.tsx`、`useKeyboardShortcuts.ts` | Tab/Shift+Tab/Ctrl+Enter/Delete/F2/Ctrl+Z/Ctrl+Shift+Z 全部通过键盘 E2E；切换行后 activeElement 仍在表格内；操作可撤销 |

### 12.5 M4 甘特图渲染

| ID | 任务 | 主要文件 | 验收标准 |
|---|---|---|---|
| M4-1 | 时间轴几何、表头、网格、非工作日 | `GanttChart.tsx`、`GanttHeader.tsx`、`timeline.ts` | 四种缩放下任务条 x 坐标与期望日期误差 ≤ 1px；周末/节假日阴影正确；今日线位置误差 ≤ 1px |
| M4-2 | 任务条、摘要条、里程碑、进度 | `GanttRow.tsx`、`GanttBar.tsx` | 普通/关键任务颜色正确；摘要括号；里程碑菱形；进度填充比例正确 |
| M4-3 | 依赖箭头与关键路径 | `DependencyLayer.tsx`、`linkRouting.ts` | 四种依赖箭头端点正确；关键路径红色；箭头不遮挡文字 |
| M4-4 | 左右滚动同步、缩放、折叠联动 | `GanttChart.tsx`、`useSyncScroll.ts` | 左右 scrollTop 误差 ≤ 1px；Ctrl+滚轮缩放后鼠标下的日期不跳变；折叠摘要两侧行数同步；连续滚动 10 秒无 console error |

### 12.6 M5 甘特图交互与任务详情

| ID | 任务 | 主要文件 | 验收标准 |
|---|---|---|---|
| M5-1 | 选中同步 + 任务详情抽屉 | `TaskDetailDrawer.tsx`、`uiStore.ts` | 点行/点条同步选中；抽屉字段可编辑；ESC 关闭 |
| M5-2 | 拖拽移动与拖右端改工期 | `useGanttDrag.ts`、`GanttBar.tsx` | 移动后写 SNET 且后继顺延；改工期正确；一次拖拽一条历史 |
| M5-3 | 拖拽建依赖 + 删除依赖 | `useLinkDrag.ts`、`DependencyLayer.tsx` | 默认 FS+0；可选类型/lag；环依赖阻止并提示；Delete 删除 |
| M5-4 | 约束编辑与警告展示 | `TaskDetailDrawer.tsx`、`WarningBanner.tsx` | 可切换 ASAP/SNET/MSO/FNET；冲突警告可见；MSO 冲突显示黄色提示 |

### 12.7 M6 Excel 导出与飞书适配

| ID | 任务 | 主要文件 | 验收标准 |
|---|---|---|---|
| M6-1 | Excel 工作簿生成（任务清单/依赖/日历） | `packages/exporter/src/excel.ts` | 三张表数据与项目一致；日期可被 Excel 识别 |
| M6-2 | 样式、冻结、筛选、飞书兼容模式 | `excelStyles.ts`、导出选项 | 表头样式正确；无合并单元格/公式；`dateAsText` 生效 |
| M6-3 | 导出 UI（普通/飞书兼容） | `ExportMenu.tsx`、`download.ts` | 浏览器下载 .xlsx；文件名合法；导出期间有 loading |
| M6-4 | Excel 校验脚本与飞书 UAT 清单 | `scripts/verify-excel.ts`、`docs/FEISHU-IMPORT.md` | 脚本读回断言全绿；生成含人工 UAT 步骤与检查表的文档；真实飞书导入由用户/测试人员执行，不作为 Agent 门禁 |

### 12.8 M7 样例、E2E、性能与兼容性

| ID | 任务 | 主要文件 | 验收标准 |
|---|---|---|---|
| M7-1 | 20 任务样例 | `fixtures/standard-example.json`、`fixtures/sample-project.json`、种子脚本 | 标准算例 6 任务；演示样例 20 个数据行（5 摘要 + 14 任务 + 1 里程碑），含 FS/SS、里程碑、进度；打开即可演示 |
| M7-2 | Playwright E2E 主流程 | `apps/web/e2e/main-flow.spec.ts` | 新建→加任务→缩进→依赖→检查日期→拖拽→导出，全绿 |
| M7-3 | 1,000 任务性能基准 | `fixtures/large-project-1000.json`、性能脚本 | 加载 < 2s；排期 < 200ms；滚动 ≥ 50fps |
| M7-4 | 浏览器冒烟与可访问性 | `docs/TEST-PLAN.md` 记录 | Chromium/WebKit/Firefox 冒烟通过；axe 无严重问题 |

### 12.9 M8 可选增强与交付

| ID | 任务 | 主要文件 | 验收标准 |
|---|---|---|---|
| M8-1 | PWA 离线支持 | `vite.config.ts`、manifest | 断网刷新可用；可安装到桌面 |
| M8-2 | Tauri 桌面壳（可选） | `apps/desktop/src-tauri/*` | macOS 构建 .dmg；Windows 构建脚本/说明齐全 |
| M8-3 | README、使用手册、交付包 | `README.md`、`docs/USER-GUIDE.md` | 按 README 从零执行 pnpm install && pnpm dev，5 条命令内启动成功；交付包含构建产物与示例 |

---

## 13. Agent 自动化执行协议

### 13.1 角色与工作方式

你是本项目的**执行 Agent（zcode）**，不是产品经理。产品需求、技术方案、验收标准已经由本文档确定。你的职责是：

1. **按里程碑顺序实现**，不自行扩大范围；
2. **测试先行**，每个功能先写失败测试，再写实现；
3. **每个任务独立提交**，提交信息清晰；
4. **每个里程碑结束输出验收证据**（命令输出、截图、测试报告）；
5. **遇到歧义按默认决策执行**，记录到 `DECISIONS.md`，不阻塞等待。

### 13.2 启动前置检查

每个新会话/新里程碑开始时执行：

```bash
pwd
git status --short
node -v
pnpm -v
test -f AGENTS.md || echo 'MISSING: AGENTS.md -> 先执行 M0-0'
test -f TASKS.md || echo 'MISSING: TASKS.md -> 先执行 M0-0'
test -f docs/技术方案与Agent交接文档.md || echo 'MISSING: 需求文档 -> 先执行 M0-0'
sed -n '1,80p' TASKS.md
```

要求：

- 工作目录必须是本项目仓库根目录，且 `git status` 干净（上一次提交完成）。
- Node.js ≥ 20，pnpm ≥ 9；如果缺少 pnpm，先执行 `corepack enable`。
- 如果 `TASKS.md` 显示上一个任务未完成，先完成它，不开始新里程碑。

### 13.3 单任务执行循环（必须遵守）

对 `TASKS.md` 中的每个任务：

1. **读规格**：读本文档对应章节 + `AGENTS.md` + 当前代码。
2. **写计划**：在回复中列出 3–6 步实施计划（不超过 10 行）。
3. **写失败测试**：先写测试并运行，确认它**因为功能缺失而失败**（不是语法错误）。
4. **最小实现**：只写让测试通过的最少代码，不提前做下一个任务。
5. **跑验证**：`pnpm lint && pnpm typecheck && pnpm test`，UI 任务再加 `pnpm --filter web test`。
6. **自检**：检查是否引入 `any`、是否超过 400 行、是否有未使用依赖、是否破坏已有测试。
7. **更新 TASKS.md**：把当前任务勾选为 `[x]`，记录 commit hash。
8. **提交**：`git add ... && git commit -m "feat(scope): ..."`。
9. **汇报**：按 13.5 格式输出。

### 13.4 质量门禁（每个里程碑必须全绿）

```bash
pnpm verify
# 等价于：
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

额外门禁：

- `packages/core` 覆盖率：语句 ≥ 90%，分支 ≥ 85%。
- 新增 UI 必须有至少 1 个组件测试或 E2E 覆盖。
- 不允许 `// @ts-ignore`、`eslint-disable` 大面积关闭规则；如必须，需在 `DECISIONS.md` 说明。
- 不允许删除或跳过已有测试来“让 CI 变绿”。
- 每个里程碑结束时运行一次全量测试并保存输出到 `docs/reports/M{n}-verify.txt`。

### 13.5 汇报格式（每次任务结束必须输出）

```
## 任务 M1-2 完成汇报
- 状态：DONE / DONE_WITH_RISK / BLOCKED
- 变更文件：
  - packages/core/src/calendar.ts（新增）
  - packages/core/src/calendar.test.ts（新增）
- 验证证据：
  - pnpm --filter @planmini/core test → 24 passed
  - pnpm typecheck → 0 errors
- 关键决策/偏差：无
- 风险与下一步：无；下一步 M1-3
```

### 13.6 失败处理与阻塞上报

- 同一测试连续失败 **3 次**，停止盲目修改，输出：
  - 失败命令与完整报错（截取关键 30 行）；
  - 已尝试的 3 种修复；
  - 最小复现步骤；
  - 你判断的根因（如果未知，写“未知”）。
- 若 30 分钟内无法解决，写入 `BLOCKERS.md`，标记任务 `BLOCKED`，继续做**不依赖该任务**的下一个任务；若整个里程碑被阻塞，停止并汇报。
- 不允许通过降低断言、改测试期望、删功能来绕过阻塞。

### 13.7 禁止事项（硬约束）

1. 不引入商业授权库（DHTMLX、Bryntum、Syncfusion 等）。
2. 不使用 GPL-3.0 代码（GanttProject/ProjectLibre 只可阅读语义，不可复制）。
3. 不做第 1.2 节标记为 P1/P2 的功能。
4. 不修改本文档的需求与验收标准；如认为有误，记录到 `DECISIONS.md` 并继续按原文执行。
5. 不把数据上传到任何服务器；不添加埋点、统计、登录、云同步。
6. 不在 UI 中使用英文占位文案（除技术标识）；所有用户可见文案用简体中文。
7. 不提交 `node_modules`、构建产物、个人 IDE 配置。

### 13.8 默认决策清单（歧义时按此执行）

| 编号 | 问题 | 默认决策 |
|---|---|---|
| D-01 | 产品名 | PlanMini（界面可显示“PlanMini 项目管理”） |
| D-02 | 默认日历 | 5×8（周一至周五，8 小时/天） |
| D-03 | 新建项目默认开始日期 | 今天；若今天非工作日，顺延到下一个工作日 |
| D-04 | 新建任务默认工期 | 1 个工作日 |
| D-05 | 新建任务默认名称 | “新任务”；若重名，允许重名，不强制唯一 |
| D-06 | 最大 WBS 层级 | 10 层 |
| D-07 | 摘要任务依赖 | 禁止；提示“摘要任务不能设置依赖” |
| D-08 | 同对任务多条依赖 | 禁止；提示“已存在依赖” |
| D-09 | 删除有子任务的任务 | 二次确认，级联删除 |
| D-10 | 自动保存间隔 | 500ms 防抖 |
| D-11 | 撤销历史上限 | 100 步 |
| D-12 | 导出默认日期格式 | 标准导出用真实日期 + `yyyy-mm-dd`（F-23 使用此版本）；“飞书兼容”菜单项输出文本日期，仅用于日期识别异常的备用 |
| D-13 | 时间轴默认缩放 | 周视图（每周 56px） |
| D-14 | 甘特图行高 | 32px |
| D-15 | 左面板默认宽度 | 640px（可拖 480–900px） |
| D-16 | 语言 | 简体中文；代码/变量英文 |
| D-17 | 浏览器最低版本 | Chrome/Edge 120+、Safari 17+、Firefox 120+ |
| D-18 | 桌面壳 | 可选；Web 版为验收基线 |
| D-19 | 示例项目 | 20 个数据行（5 摘要 + 14 任务 + 1 里程碑），覆盖 FS/SS；FF/SF 由 core 单测覆盖 |
| D-20 | 测试框架 | Vitest + Playwright；不引入 Jest/Cypress |
| D-21 | 本地文件导入 | 支持 MS Project XML（推荐）与 Excel；原生 .mpp 不解析，提示先另存为 XML/Excel |
| D-22 | 导入默认模式 | 默认“按依赖重新排期”并显示日期差异；可选“保留导入日期”（写 SNET） |

### 13.9 分支与提交规范

- 每个里程碑一个分支：`feat/m0-scaffold`、`feat/m1-scheduler`……
- 每个任务至少一个 commit；commit message：
  - `feat(core): add working-day calendar`
  - `test(core): cover FS/SS/FF/SF dependencies`
  - `fix(web): sync gantt scroll`
  - `docs: update README`
- 合并前先 rebase 到 `main`，保证 `pnpm verify` 通过。
- 若仓库无远程，直接在 `main` 上顺序提交，但每完成一个里程碑打 tag：`m0`、`m1`……

### 13.10 多 Agent 并行（可选）

如果 zcode 支持子 Agent：

- M1 与 M2 可并行；M2 只依赖 `types.ts` 的最终版本，必须先由 M1-1 定稿。
- M3 与 M4 可并行；双方共享 `ScheduledTask`，不得修改核心类型。
- M6 可在 M2 完成后并行开发，但导出按钮接入需等 M3 完成。
- 每个子 Agent 只拥有自己的文件域，禁止跨域修改；主 Agent 负责合并与跑全量测试。

---

## 14. 任务指令 Prompt 库（复制即用）

> 使用方法：**先发 14.1 主控 Prompt**，再按里程碑发 14.2–14.10 中对应的一条。每条 Prompt 已自包含关键约束；若与本文档冲突，以本文档为准。

### 14.1 主控 Prompt（项目启动）

```text
你是 PlanMini 项目的执行 Agent（zcode）。本项目目标是用 React + TypeScript 复刻 MS Project 的核心计划闭环：WBS 树表 + 甘特图 + CPM 自动排期 + Excel 导出（可导入飞书）。

工作目录：当前仓库根目录。
第一步（只做这一步）：
1. 完整阅读 AGENTS.md、TASKS.md、docs/技术方案与Agent交接文档.md；
2. 运行 pwd && git status --short && node -v && pnpm -v；
3. 用不超过 15 行总结：当前里程碑、下一任务、验收命令、你认为的 3 个最大风险。

执行纪律：
- 严格按 M0 → M8 顺序，不跳阶段、不扩范围；
- 每个任务先写失败测试，再实现，再跑 pnpm lint && pnpm typecheck && pnpm test；
- 每个任务完成更新 TASKS.md 并 git commit；
- 遇到歧义按文档 13.8 默认决策执行，记录到 DECISIONS.md，不问我；
- 禁止引入商业授权库或 GPL 代码；禁止后端/登录/云同步；禁止删改测试来通过。

现在开始 M0-1。完成后按 13.5 格式汇报，并等待我发下一条里程碑 Prompt。
```

### 14.2 M0 Prompt：工程脚手架

```text
执行 M0 工程脚手架（对应文档 12.1）。

先做 M0-0（仓库初始化与交接物料落位）：
1. 若当前目录不是 git 仓库，执行 git init；
2. 将交接包中的 03_AGENTS.md模板.md 复制为 AGENTS.md；
3. 将 05_TASKS模板.md 复制为 TASKS.md；
4. 创建 DECISIONS.md（空文件 + 一行标题）；
5. 创建 docs/ 目录，将 01_技术方案与Agent交接文档.md 复制为 docs/技术方案与Agent交接文档.md；
6. git add + git commit -m "chore: bootstrap handover materials"。

然后建立一个可运行、可测试、可构建的 pnpm workspace，包含 apps/web（包名 @planmini/web，Vite + React + TypeScript + Tailwind）和 packages/core（包名 @planmini/core）、packages/exporter（包名 @planmini/exporter）两个空包。

必须完成：
1. 根目录 package.json：private、packageManager、scripts：dev/build/test/lint/typecheck/verify；
2. pnpm-workspace.yaml：apps/*、packages/*；
3. tsconfig.base.json：strict、noUncheckedIndexedAccess、exactOptionalPropertyTypes；
4. apps/web：Vite React TS 模板；Tailwind 配置；src/App.tsx 显示标题“PlanMini 项目管理”和一句副标题；
5. packages/core、packages/exporter：src/index.ts 导出占位常量；Vitest 配置；
6. ESLint + Prettier；.gitignore；
7. AGENTS.md、TASKS.md、DECISIONS.md 按附录模板创建。

验收命令（必须全部通过）：
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm build

完成后：勾选 TASKS.md 的 M0-1/M0-2/M0-3，分别 commit（可合并为 feat: scaffold pnpm workspace），输出 13.5 格式汇报。不要开始 M1。
```

### 14.3 M1 Prompt：领域模型与 CPM 调度引擎

```text
执行 M1 领域模型与调度引擎（对应文档 4、12.2）。这是整个项目的地基，正确性优先于速度。

输入：packages/core/src/types.ts 必须与文档 3.4 的 TypeScript 定义逐字一致（可加注释，不可改字段名/类型）。

任务顺序：
1. M1-1：types.ts + validation.ts。校验：ID 唯一、parentId 存在、父子无环、duration 整数 0–3650、milestone duration=0、progress 0–100、依赖引用存在、无自依赖、无重复依赖、摘要任务不能作为依赖端点。
2. M1-2：calendar.ts。实现 parseDateOnly/formatDateOnly/isWorkingDay/nextWorkingDay/previousWorkingDay/shiftWorkingDays/countWorkingDaysInclusive/finishDateFromDuration/startDateFromFinish。所有日期用本地中午 12:00 构造，禁止 new Date('YYYY-MM-DD')。测试必须在 TZ=America/Los_Angeles 下也通过。
3. M1-3：tree.ts。buildTree、flattenPreOrder、getDescendantIds、computeWbsCodes（1 / 1.1 / 1.2.1）。
4. M1-4：schedule.ts 正推。严格按文档 4.4 公式实现 FS/SS/FF/SF、lag、SNET/MSO/FNET。
5. M1-5：逆推、totalFloat、摘要汇总、关键路径、环检测。严格按文档 4.5/4.6。
6. M1-6：fixtures/standard-example.json 标准算例；把所有 CAL/DEP/CON/SUM/CP/ERR 用例写成 Vitest；覆盖率达标。

接口必须导出：
schedule(project: Project): ScheduleResult
validateProject(project: Project): ValidationResult
buildTree(tasks: Task[]): TaskNode[]
computeWbsCodes(tasks: Task[]): Map<string, string>

验收：
- pnpm --filter @planmini/core test --coverage 全绿，覆盖率 ≥ 90%/85%；
- 文档 4.8 标准算例的每个日期完全一致；
- TZ=America/Los_Angeles 与 TZ=Asia/Shanghai 测试都通过；
- 1,000 任务排期 < 200ms（在测试中生成 fixture 断言）。

完成后按 13.5 汇报。不要开始 M2；不要写任何 UI。
```

### 14.4 M2 Prompt：状态、持久化、项目列表与文件导入

```text
执行 M2 状态、持久化与项目列表（对应文档 5、12.3）。

前置：M1 的 packages/core 已全绿，Project/ScheduleResult 类型已定稿。

必须完成：
1. Dexie 数据库 planmini，表 projects（id 主键，updatedAt 索引）；ProjectRepository 提供 list/get/create/update/delete/import；
2. Zustand store：project、schedule、saveStatus、selectedTaskId；所有修改走 updateProject(mutator, label)；每次修改后重算 schedule；撤销/重做 100 步；连续输入 300ms 合并；
3. 项目列表页：新建项目对话框（名称、开始日期、日历模板 5x8/6x8/7x8）、项目卡片（名称、更新时间、任务数）、打开/删除；
4. 项目编辑页骨架：顶部栏（返回、项目名、保存状态、撤销/重做、导入、导出 Excel 占位按钮）；
5. 自动保存：500ms 防抖写 IndexedDB；visibilitychange 强制保存；保存状态显示“已保存/保存中/保存失败”；
6. JSON 导入/导出 .planmini.json：导出完整 Project；导入时校验 formatVersion，重新分配 id 并重建依赖引用，导入为新项目；
7. 项目设置抽屉：项目名称、开始日期、工作日勾选（周一~周日）、节假日增删、每日工时展示；修改后重算并自动保存；
8. 本地文件导入（M2-6）：实现 `packages/importer`（MS Project XML + Excel）与导入向导；导入为新项目，提供任务/层级/依赖/里程碑报告与日期差异报告；不接受原生 .mpp，提示用户先另存为 XML/Excel。

验收：
- 新建项目 → 刷新 → 项目仍在；
- 修改任务（可先用直接调用 store 的测试）→ 撤销/重做正确；
- 导出 JSON → 删除项目 → 导入 → 任务与依赖恢复；
- pnpm --filter @planmini/web test 与 pnpm verify 全绿。

完成后按 13.5 汇报。不要开始 M3。
```

### 14.5 M3 Prompt：WBS 树表编辑

```text
执行 M3 WBS 树表编辑（对应文档 2.3、12.4）。

前置：M2 的项目编辑页可加载项目；schedule 已能随 store 更新。

必须完成：
1. WbsTable 11 列：WBS、任务名称、类型（可编辑：任务/里程碑）、工期、开始、完成、前置任务、负责人、进度、关键、备注；表头吸顶；行高 32px；@tanstack/react-virtual 虚拟滚动；
2. 摘要行：加粗、浅灰底、可折叠（三角），工期/开始/完成只读；叶子行可编辑；
3. 行内编辑：双击/Enter 进入；名称、任务类型、工期、负责人、进度、备注可改；Esc 取消；blur/Enter 提交；非法值红框且不写入；
4. 结构操作：Enter 新增同级；工具栏“+子任务”；Tab 降级、Shift+Tab 升级；Delete 删除（有子任务二次确认）；拖拽排序（插入线）；折叠状态持久化；
5. 工具栏：添加任务、添加子任务、添加里程碑、删除、升级、降级、链接（M5 接）、关键路径开关、缩放（M4 接）；
6. 快捷键按文档 2.6；选中行高亮；底部状态栏显示任务数/总工期/项目起止/关键任务数。

验收：
- 新建项目 → 添加 3 个任务 → 第 2 个 Tab 降级 → WBS 变为 1、1.1、2；
- 修改工期后开始/完成自动重算；
- 删除摘要任务弹出确认并级联删除；
- 1,000 行滚动无明显卡顿；
- 所有结构操作可撤销/重做。

完成后按 13.5 汇报。不要开始 M4。
```

### 14.6 M4 Prompt：甘特图渲染

```text
执行 M4 甘特图渲染（对应文档 6、12.5）。本阶段只做“看得对”，不做拖拽。

前置：M3 WBS 表可编辑；ScheduledTask 含 start/finish/isSummary/isCritical。

必须完成：
1. 左右双面板：左侧 WBS 表（复用 M3），右侧甘特图；垂直滚动同步（rAF 节流）；中间分隔条可拖 480–900px；
2. 时间轴：日历日 X 轴；两层表头；日/周/月/季四种缩放；非工作日/节假日阴影；今日线；项目起止范围 + 前后留白；
3. 任务条：普通蓝色、关键红色；进度填充；摘要括号形；里程碑菱形；选中描边；
4. 依赖箭头：SVG 单层覆盖；FS/SS/FF/SF 四种端点正确；关键路径箭头红色；普通灰色；箭头 marker；
5. 图例：至少包含“普通任务/关键任务/里程碑/摘要”；
6. 性能：只渲染可视行与相关箭头；1,000 任务滚动 ≥ 50fps。

验收：
- 用 fixtures/standard-example.json 打开，截图与文档 4.8 期望日期一致；
- 切换日/周/月/季，任务条位置与日期轴对齐；
- 折叠摘要行，左右两侧子任务同步隐藏；
- 关键路径任务全部红色，非关键任务蓝色。

如果自研超过 2 小时无法达到上述验收，按文档 6.7 切换 @xpyjs/gantt-react 适配器，并在 DECISIONS.md 记录原因。完成后按 13.5 汇报。不要开始 M5。
```

### 14.7 M5 Prompt：甘特图交互与任务详情

```text
执行 M5 甘特图交互与任务详情（对应文档 2.4、2.5、12.6）。

前置：M4 甘特图可正确渲染；M3 WBS 表可选行。

必须完成：
1. 选中同步：点击 WBS 行或任务条，左右同时高亮；状态栏显示任务名/日期/工期/浮时；
2. 任务详情抽屉：基本/依赖/高级三组字段；可编辑名称、类型、工期、负责人、进度、备注、约束；显示 WBS 路径与任务 ID；ESC 关闭；
3. 拖拽移动任务条：Pointer Events；移动预览（不写库）；松手写 SNET = 新开始；后继按依赖顺延；一次拖拽一条历史；
4. 拖右端改工期：按拖后完成日反算工作日；<1 天取消；里程碑不可改；
5. 拖拽建依赖：任务条连接点拖到另一条；默认 FS+0；松手弹类型/lag 选择；禁止自依赖、摘要端点、重复依赖、形成环；
6. 删除依赖：点击箭头选中后 Delete；二次确认可选；
7. 约束 UI：任务详情可切换 ASAP/SNET/MSO/FNET；冲突警告条可见。

验收（Playwright 或手工 + 组件测试）：
- 拖动任务 1 往后 3 天 → 开始日期 +3 个工作日，后继全部顺延；
- 拖右端 +2 天 → 工期 +2，完成日期 +2；
- 从任务 1 拖到任务 3 → 生成 FS 依赖，任务 3 开始日期重算；
- 制造 A→B→A → 弹窗阻止，依赖未写入；
- 所有操作可撤销/重做，撤销后日期恢复。

完成后按 13.5 汇报。不要开始 M6。
```

### 14.8 M6 Prompt：Excel 导出与飞书适配

```text
执行 M6 Excel 导出与飞书适配（对应文档 7、12.7）。

前置：M1 的 schedule 与 M2 的项目数据可用；任务顺序按 WBS 先序。

必须完成：
1. packages/exporter/src/excel.ts：exportProjectToExcel(project, schedule, options): Promise<Uint8Array>，使用 ExcelJS；
2. 工作表：
   - 任务清单：12 列（WBS编码、层级、任务名称、任务类型、工期(工作日)、开始日期、完成日期、前置任务、负责人、进度(%)、关键路径、备注）；
   - 依赖关系：前置任务WBS/名称、后续任务WBS/名称、依赖类型、滞后(工作日)；
   - 项目日历：项目名称、开始日期、工作日、每日工时、节假日列表；
   - 导出说明：固定文案 + 导出时间；
3. 样式：表头深蓝底白字加粗、冻结首行、AutoFilter、摘要行浅灰加粗、关键任务红字、列宽按文档；
4. 飞书兼容：数据区不合并单元格、无公式、无宏、无外部链接、无 ListObject；dateAsText 选项输出 YYYY-MM-DD 文本；
5. 导出 UI：顶部“导出 Excel”下拉，包含“标准导出”和“飞书兼容导出”；下载文件名 {项目名}_项目计划_{YYYYMMDD}.xlsx；
6. scripts/verify-excel.ts：生成文件并用 ExcelJS 读回断言工作表/表头/行数/日期/依赖条数；pnpm verify:excel 通过。

验收：
- 用 20 任务样例导出，Excel/Numbers 打开无修复提示；
- 生成 docs/FEISHU-IMPORT.md：写明人工 UAT 步骤、检查表、预期结果；真实导入与截图由用户/测试人员执行；
- Agent 只对 .xlsx 的结构、日期、依赖、无公式做自动读回验证。

完成后按 13.5 汇报。不要开始 M7。
```

### 14.9 M7 Prompt：样例、E2E、性能与兼容性

```text
执行 M7 样例、E2E、性能与兼容性（对应文档 15、12.8）。

前置：M0–M6 全部完成并通过 pnpm verify。

必须完成：
1. `fixtures/standard-example.json`（文档 4.8 的 6 任务标准算例）与 `fixtures/sample-project.json`（20 个数据行：5 个摘要 + 14 个叶子任务 + 1 个里程碑；覆盖 FS/SS；FF/SF 由 core 单测覆盖；多层 WBS、进度不一）；
2. Playwright E2E apps/web/e2e/main-flow.spec.ts：
   - 按文档 15.5 的 5 任务场景执行（不建摘要）：新建 → 添加 5 个任务 → 设置 FS/SS 依赖 → 断言开始/完成日期 → 拖动任务条 → 断言日期变化 → 导出 Excel 并断言文件存在；
3. 性能脚本：加载 large-project-1000.json，测首屏、排期、滚动；指标写入 docs/reports/PERF.md；
4. 兼容性：Chromium、WebKit、Firefox 冒烟；记录到 docs/TEST-PLAN.md；
5. 修复所有 E2E 暴露的阻塞缺陷；不允许跳过失败用例。

验收：
- pnpm e2e 全绿；
- 1,000 任务加载 < 2s、排期 < 200ms、滚动 ≥ 50fps；
- 三个浏览器核心流程通过；
- pnpm verify 全绿。

完成后按 13.5 汇报。不要开始 M8（除非明确剩余时间充足）。
```

### 14.10 M8 Prompt：PWA、Tauri 与文档（可选）

```text
执行 M8 可选增强与交付（对应文档 8、12.9）。

前置：M7 已通过；当前时间仍充足（至少剩余 1.5 小时）。

优先级：
1. 先做 README + 用户手册 + 交付包（必须有）；
2. 再做 PWA 离线支持（vite-plugin-pwa）；
3. 最后尝试 Tauri 2 桌面壳；如果 Rust 环境缺失/构建失败，立即记录原因并跳过，不阻塞交付。

交付包内容：
- 源码仓库；
- apps/web/dist 静态产物；
- fixtures/sample-project.json；
- 示例导出文件 docs/samples/示例项目_项目计划_YYYYMMDD.xlsx；
- README.md（10 分钟跑起来）、docs/USER-GUIDE.md（操作说明）、docs/FEISHU-IMPORT.md；
- 测试报告与截图。

完成后按 13.5 汇报，并输出“最终交付清单”。
```

### 14.11 代码审查/修复 Prompt（发现缺陷时用）

```text
你是 PlanMini 项目的审查 Agent。请只做代码审查，不改功能范围。

输入：当前仓库 + 最近一次 commit diff + docs/技术方案与Agent交接文档.md。

检查清单：
1. 调度引擎：FS/SS/FF/SF 公式、lag 符号、工作日历、摘要汇总、关键路径、环检测；
2. 数据一致性：所有修改是否走 updateProject；是否有派生字段被持久化；导入是否重建 ID；
3. 甘特图：日期坐标、滚动同步、拖拽提交语义、撤销、边界（里程碑/摘要/空项目）；
4. Excel：表头/列数/日期/样式/飞书兼容红线；
5. 测试：是否有未覆盖的核心分支；是否有被删改的断言；
6. TypeScript：any、非空断言、类型断言滥用。

输出：
- P0（阻塞交付）/ P1（影响体验）/ P2（优化）分级问题清单；
- 每条给出文件:行号、问题、修复建议、验证命令；
- 不要直接改代码，除非我明确要求。
```

### 14.12 最终验收 Prompt

```text
你是 PlanMini 的最终验收 Agent。请对照文档第 15 章逐项验收，不做新功能。

必须执行：
1. pnpm install && pnpm verify && pnpm e2e，保存完整输出；
2. 打开示例项目，截图：WBS 表、甘特图（日/周视图）、任务详情、Excel 导出菜单；
3. 导出 Excel，生成 docs/FEISHU-IMPORT.md 的人工 UAT 检查表（真实飞书导入由用户执行，Agent 不登录飞书）；
4. 1,000 任务性能测试并记录数据；
5. 按 15.1 验收清单逐项打勾，未通过项标红并说明原因。

输出：
- 验收结论：PASS / CONDITIONAL PASS / FAIL；
- 证据清单（命令输出、截图路径、Excel 文件路径）；
- 未通过项与修复建议；
- 最终交付文件列表。
```

---

## 15. 验收标准与测试计划

### 15.1 功能验收清单（最终逐项打勾）

| 编号 | 验收项 | 验收方法 | 通过标准 |
|---|---|---|---|
| F-01 | 新建项目 | 项目列表 → 新建 | 输入名称/开始日期/日历模板后创建成功，进入编辑页 |
| F-02 | 项目持久化 | 刷新浏览器 / 重开 | 项目、任务、依赖、折叠状态全部恢复 |
| F-03 | 添加任务 | 工具栏 / Enter | 新任务出现在正确位置，默认工期 1 天 |
| F-04 | WBS 缩进/升级 | Tab / Shift+Tab | WBS 编码即时变化（1 → 1.1 → 2） |
| F-05 | 拖拽排序 | 拖动行 | 插入线正确，顺序持久化 |
| F-06 | 删除任务 | Delete / 工具栏 | 叶子任务直接删除；摘要任务确认后级联删除 |
| F-07 | 行内编辑 | 双击名称/工期/进度 | 提交后重算日期；非法值不写入 |
| F-08 | 任务类型 | 切换任务/里程碑 | 里程碑工期 0，甘特图显示菱形 |
| F-09 | 依赖设置 | 前置任务输入 / 抽屉 | FS/SS/FF/SF 可设置，lag 正负可设置 |
| F-10 | 自动排期 | 修改工期/依赖 | 所有后继日期按规则更新 |
| F-11 | 关键路径 | 工具栏开关 | 关键任务红色，关键列显示“是” |
| F-12 | 工作日历 | 项目设置 | 周末/节假日不参与排期，甘特图阴影正确 |
| F-13 | 甘特图只读 | 打开项目 | 时间轴、任务条、摘要、里程碑、依赖箭头正确 |
| F-14 | 甘特图缩放 | 日/周/月/季按钮 | 刻度与任务条位置同步变化 |
| F-15 | 甘特图拖拽改期 | 拖动任务条 | 写 SNET，后继顺延，可撤销 |
| F-16 | 甘特图拖拽改工期 | 拖右端 | 工期按工作日变化，可撤销 |
| F-17 | 甘特图连依赖 | 连接点拖拽 | 生成依赖，类型/lag 可选，环被阻止 |
| F-18 | 任务详情 | 双击行/条 | 三组字段可编辑，ESC 关闭 |
| F-19 | 进度 | 编辑进度 | 任务条进度填充变化，摘要进度加权 |
| F-20 | 撤销/重做 | Ctrl/Cmd+Z / Shift+Z | 结构、日期、进度操作均可逆，100 步 |
| F-21 | Excel 导出 | 导出菜单 | 生成 .xlsx，包含任务清单/依赖关系/项目日历 |
| F-22 | Excel 数据正确 | 读回文件 | 行数/列数/日期/依赖条数与系统一致 |
| F-23 | 飞书导入（人工 UAT） | 用户/测试人员按 docs/FEISHU-IMPORT.md 导入 | 表格无错位，日期无偏移，甘特视图可显示 |
| F-24 | JSON 备份 | 导出/导入 | 项目完整恢复，依赖引用正确 |
| F-25 | 空状态/异常 | 空项目、环依赖、存储失败 | 提示清晰，不崩溃、不丢数据 |
| F-26 | 键盘操作 | 仅用键盘 | 新增/缩进/删除/撤销/保存可完成 |
| F-27 | 性能 | 1,000 任务 | 加载 < 2s，排期 < 200ms，滚动 ≥ 50fps |
| F-28 | 跨平台 | Win10/11 + macOS | Chrome/Edge/Safari 核心流程通过 |
| F-29 | 导入 MS Project XML | 导入 10 任务/3 级/四类依赖/里程碑 XML | 任务数、层级、依赖、里程碑正确，导入报告列出警告 |
| F-30 | 导入 Excel | 导入 PlanMini 导出模板 | 任务名称/工期/前置任务/进度/负责人完整，生成新项目 |
| F-31 | 原生 .mpp 提示 | 选择 .mpp 文件 | 明确提示“请先另存为 XML/Excel”，不创建半成品 |

### 15.2 调度引擎验收（必须自动化）

- 文档 4.9 的 26 条用例全部通过；
- 标准算例（4.8）日期逐项相等；
- 在 TZ=Asia/Shanghai 与 TZ=America/Los_Angeles 下均通过；
- 语句覆盖率 ≥ 90%，分支覆盖率 ≥ 85%；
- 1,000 任务 / 5,000 依赖排期 < 200ms。

### 15.3 Excel / 飞书验收

**自动化部分：**

- pnpm verify:excel 退出码 0；
- 工作表名称：任务清单、依赖关系、项目日历、导出说明；
- 任务清单表头 12 列完全匹配；
- 行数 = 任务数 + 1（含摘要）；
- 日期单元格格式化后与期望一致；
- 依赖关系表行数 = 依赖数；
- 无合并单元格、无公式、无外部链接。

**人工 UAT 部分（由用户/测试人员执行，不作为 zcode 门禁）：**

1. 打开飞书 → 云空间 → 上传导出的 .xlsx → 导入为表格；
2. 检查 WBS编码/层级/任务名称/日期/前置任务/负责人/进度；
3. 将任务清单导入多维表格，设置日期字段，添加甘特视图；
4. 截图保存到 docs/reports/feishu-import.png；
5. 记录飞书客户端版本、导入耗时、异常项。

### 15.4 性能与兼容性验收

| 指标 | 目标 | 测量方法 |
|---|---|---|
| 首屏加载（1,000 任务） | < 2s | Playwright Performance API |
| 调度计算（1,000 任务） | < 200ms | 测试中 performance.now() |
| 甘特图滚动 | ≥ 50fps | Chrome DevTools Performance / rAF 采样 |
| Excel 导出（1,000 任务） | < 3s | 导出函数计时 |
| 内存占用 | < 300MB | Chrome 任务管理器 |
| 浏览器 | Chrome/Edge 120+、Safari 17+、Firefox 120+ | 冒烟清单 |

### 15.5 E2E 主流程脚本（M7-2 必须实现）

```text
场景：官网改版项目
1. 新建项目：名称“官网改版项目”，开始日期 2026-01-05，日历 5x8；
2. 添加 5 个根级任务：需求分析 5 天、方案设计 3 天、开发 10 天、测试 5 天、上线里程碑 0 天；不建摘要，避免改变 WBS 与日期；
3. 设置依赖链：1 FS+0 → 2，2 FS+0 → 3，3 FS+2 → 4，4 FS+0 → 5（与文档 4.8 完全一致）；
4. 断言：任务 1 开始 2026-01-05、完成 2026-01-09；任务 5 完成 2026-02-09；
5. 打开甘特图，断言任务条 + 里程碑总数 = 5，关键路径任务全部红色；
6. 拖动任务 1 右移 2 个工作日，断言任务 1 开始 2026-01-07，后继全部顺延；
7. Ctrl/Cmd+Z 撤销，断言日期恢复；
8. 点击“导出 Excel”，等待下载完成，断言文件名匹配项目计划文件名；
9. 用 ExcelJS 读取导出文件，断言任务清单数据行数 = 5、总行数 = 6（含表头）。
```

### 15.6 Definition of Done（每个任务/里程碑）

一个任务只有同时满足以下条件才算完成：

- [ ] 代码实现符合文档规格；
- [ ] 新增/修改的测试全部通过；
- [ ] pnpm lint、pnpm typecheck、pnpm test、pnpm build 全绿；
- [ ] 没有新增 any、@ts-ignore、未使用依赖；
- [ ] UI 任务有截图或组件测试；
- [ ] TASKS.md 已勾选并记录 commit；
- [ ] 按 13.5 格式汇报。

一个里程碑只有同时满足以下条件才算完成：

- [ ] 该里程碑所有任务完成；
- [ ] pnpm verify 全绿；
- [ ] 产出物可演示（录屏/截图/命令输出）；
- [ ] docs/reports/M{n}-verify.txt 已保存；
- [ ] 没有 P0 缺陷；
- [ ] 更新 DECISIONS.md 与 TASKS.md。

---

## 16. 风险与应对

| 编号 | 风险 | 概率 | 影响 | 应对措施 | 预警信号 |
|---|---|---|---|---|---|
| R-01 | 甘特图自研工作量超预期 | 高 | 高 | 按 6.7 在 2 小时后切换 @xpyjs/gantt-react 适配器 | M4 超过 2 小时仍无法正确渲染依赖箭头 |
| R-02 | 调度语义边界出错（lag/约束/摘要） | 中 | 高 | 先写 26 条单测再实现；标准算例作为验收基线 | 单测覆盖不足或标准算例日期对不上 |
| R-03 | 飞书导入格式不兼容 | 中 | 高 | 扁平表、无合并/公式、真实日期；提供 dateAsText 模式；由用户做一次真实导入 UAT | Excel 能打开但飞书日期/列错位 |
| R-04 | 日期时区导致 ±1 天 | 中 | 高 | 全部日期用本地中午 Date；双时区测试 | 测试机切换 TZ 后失败 |
| R-05 | 1,000 任务性能不达标 | 中 | 中 | 虚拟滚动、只渲染可视箭头、排期防抖 | 滚动掉帧、编辑卡顿 |
| R-06 | Agent 范围蔓延 | 高 | 中 | Prompt 明确非目标；每任务文件白名单；超时降级 | 开始做资源/基线/协作 |
| R-07 | Tauri 构建环境缺失 | 中 | 低 | M8 可选；Web 版为验收基线；失败即跳过 | Rust/cargo 缺失、签名失败 |
| R-08 | 依赖版本漂移/安装失败 | 中 | 中 | 锁定 pnpm-lock；指定版本范围；不使用 latest | pnpm install 失败或 API 不兼容 |
| R-09 | 浏览器 IndexedDB 数据丢失 | 低 | 高 | 自动保存 + 导出 JSON 备份提醒 + 配额检查 | 隐私模式、配额不足 |
| R-10 | Agent 上下文过长遗忘规格 | 中 | 中 | 文档分章、每里程碑 Prompt 自包含；TASKS.md 记录状态 | 实现与文档字段/验收不一致 |
| R-11 | Excel 文件在 Numbers/飞书样式丢失 | 低 | 低 | 不依赖复杂样式；关键信息用列值表达 | 打开后格式错乱但数据正确 |
| R-12 | 多 Agent 并行冲突 | 低 | 中 | 文件域隔离；主 Agent 合并前跑全量测试 | git merge 冲突、测试互相破坏 |
| R-13 | 存量 .mpp 无法直接导入 | 高 | 中 | 提供 MS Project XML/Excel 迁移路径；原生 .mpp 明确列为 P2；导入报告不静默丢字段 | 用户只给 .mpp、无法打开 MS Project |

---

## 17. 交付物清单

| 类别 | 交付物 | 路径 | 验收 |
|---|---|---|---|
| 源码 | 完整 monorepo | 仓库根目录 | pnpm install && pnpm verify 通过 |
| Web 产物 | 静态站点 | apps/web/dist/ | 本地静态服务器可打开 |
| 桌面产物（可选） | macOS .dmg / Windows .msi | apps/desktop/src-tauri/target/... | 双击可启动 |
| 示例项目 | 20 任务样例 | fixtures/sample-project.json | 导入/打开即可演示 |
| 导入样例 | MS Project XML 样例 | fixtures/import-sample.xml | 导入向导可演示 |
| 示例 Excel | 导出样例 | docs/samples/官网改版项目_项目计划_YYYYMMDD.xlsx | Excel/飞书可打开 |
| 使用文档 | README + 用户手册 | README.md、docs/USER-GUIDE.md | 新人 10 分钟可跑 |
| 飞书文档 | 导入说明与人工检查表 | docs/FEISHU-IMPORT.md | 含人工 UAT 步骤与检查表 |
| 测试报告 | 单测/E2E/性能 | docs/reports/ | 全绿，含命令输出 |
| 设计文档 | 本文档 + ADR | docs/技术方案与Agent交接文档.md、docs/ADR.md | 与实现一致 |
| 交付包 | 压缩包 | release/planmini-v1.0.zip | 含源码、构建产物、文档、示例 |

---

## 18. 附录

### 18.1 附录 A：20 任务示例项目（M7-1 基线）

项目名：官网改版项目；开始日期：2026-01-05；日历：5×8；无节假日。

| WBS | 任务名称 | 类型 | 工期 | 前置任务 | 负责人 | 进度 |
|---|---|---|---|---|---|---|
| 1 | 项目启动 | 摘要 | — | — | — | — |
| 1.1 | 项目立项 | 任务 | 3 | — | 张三 | 100 |
| 1.2 | 启动会 | 任务 | 1 | 1.1 FS+0 | 张三 | 100 |
| 2 | 需求与设计 | 摘要 | — | — | — | — |
| 2.1 | 用户访谈 | 任务 | 5 | 1.2 FS+0 | 李四 | 80 |
| 2.3 | 需求规格 | 任务 | 4 | 2.1 FS+0 | 李四 | 40 |
| 2.4 | UI 设计 | 任务 | 6 | 2.3 FS+0 | 王五 | 20 |
| 3 | 开发 | 摘要 | — | — | — | — |
| 3.1 | 前端开发 | 任务 | 10 | 2.4 FS+0 | 赵六 | 0 |
| 3.2 | 后端开发 | 任务 | 12 | 2.4 FS+0 | 钱七 | 0 |
| 3.3 | 接口联调 | 任务 | 5 | 3.1 FS+0; 3.2 FS+0 | 赵六 | 0 |
| 4 | 测试与上线 | 摘要 | — | — | — | — |
| 4.1 | 功能测试 | 任务 | 5 | 3.3 FS+0 | 孙八 | 0 |
| 4.2 | 性能测试 | 任务 | 3 | 4.1 SS+2 | 孙八 | 0 |
| 4.3 | 缺陷修复 | 任务 | 4 | 4.1 FS+0 | 赵六 | 0 |
| 4.4 | 上线评审 | 任务 | 1 | 4.2 FS+0; 4.3 FS+0 | 张三 | 0 |
| 4.5 | 上线 | 里程碑 | 0 | 4.4 FS+0 | 张三 | 0 |
| 5 | 培训与移交 | 摘要 | — | — | — | — |
| 5.1 | 用户手册 | 任务 | 4 | 3.3 SS+3 | 李四 | 0 |
| 5.2 | 用户培训 | 任务 | 2 | 5.1 FS+0 | 李四 | 0 |

> 说明：示例覆盖 FS/SS 与摘要、里程碑；FF/SF 的完整覆盖由 packages/core 的单元测试矩阵负责。

### 18.2 附录 B：AGENTS.md 模板

```markdown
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
更新 TASKS.md -> git commit -> 按 13.5 格式汇报。
```

### 18.3 附录 C：TASKS.md 模板

```markdown
# TASKS

## M0 工程脚手架
- [ ] M0-0 仓库初始化与交接物料落位
- [ ] M0-1 初始化 pnpm workspace + Vite React TS + packages
- [ ] M0-2 应用壳、路由、Tailwind
- [ ] M0-3 质量脚本与协作文档

## M1 领域模型与调度引擎
- [ ] M1-1 类型定义与项目校验
- [ ] M1-2 日期与工作日历工具
- [ ] M1-3 任务树与 WBS 编码
- [ ] M1-4 正推：依赖与约束
- [ ] M1-5 逆推、浮时、摘要汇总、关键路径
- [ ] M1-6 Fixture 与覆盖率收口

## M2 状态、持久化与项目列表
- [ ] M2-1 Dexie 数据库与项目仓储
- [ ] M2-2 Zustand Store + 撤销重做
- [ ] M2-3 项目列表页与新建项目
- [ ] M2-4 自动保存 + JSON 导入/导出
- [ ] M2-5 项目设置抽屉（日历编辑）
- [ ] M2-6 本地项目文件导入（MS Project XML / Excel）

## M3 WBS 树表编辑
- [ ] M3-1 WBS 表只读渲染 + 虚拟滚动
- [ ] M3-2 行内编辑与字段校验
- [ ] M3-3 结构操作
- [ ] M3-4 工具栏、选中态、快捷键

## M4 甘特图渲染
- [ ] M4-1 时间轴几何、表头、网格、非工作日
- [ ] M4-2 任务条、摘要条、里程碑、进度
- [ ] M4-3 依赖箭头与关键路径
- [ ] M4-4 左右滚动同步、缩放、折叠联动

## M5 甘特图交互与任务详情
- [ ] M5-1 选中同步 + 任务详情抽屉
- [ ] M5-2 拖拽移动与拖右端改工期
- [ ] M5-3 拖拽建依赖 + 删除依赖
- [ ] M5-4 约束编辑与警告展示

## M6 Excel 导出与飞书适配
- [ ] M6-1 Excel 工作簿生成
- [ ] M6-2 样式、冻结、筛选、飞书兼容模式
- [ ] M6-3 导出 UI
- [ ] M6-4 Excel 校验脚本与飞书 UAT 清单

## M7 样例、E2E、性能与兼容性
- [ ] M7-1 20 任务样例项目
- [ ] M7-2 Playwright E2E 主流程
- [ ] M7-3 1,000 任务性能基准
- [ ] M7-4 浏览器冒烟与可访问性

## M8 可选增强与交付
- [ ] M8-1 PWA 离线支持
- [ ] M8-2 Tauri 桌面壳（可选）
- [ ] M8-3 README、使用手册、交付包
```

### 18.4 附录 D：飞书导入检查表

| 检查项 | 操作 | 通过标准 |
|---|---|---|
| 文件上传 | 飞书云空间上传 .xlsx | 无“格式不支持”提示 |
| 导入为表格 | 右键 → 导入为表格 | 生成飞书表格，打开无报错 |
| 表头 | 查看第一行 | 12 列表头完整、顺序正确 |
| 行数 | 对比系统任务数 | 完全一致（含摘要） |
| WBS/层级 | 抽查 1.1/2.3.1 等 | 与系统一致 |
| 日期 | 抽查开始/完成 | 与系统一致，无 ±1 天 |
| 前置任务 | 抽查多条依赖 | 文本完整（如 1FS+0; 2SS+1） |
| 进度 | 抽查 40% | 数字 40，未变成 0.4 |
| 甘特视图 | 导入多维表格并添加甘特视图 | 任务条按日期显示 |
| 样式 | 查看表头/摘要行 | 表头深蓝、摘要加粗（允许轻微差异） |

### 18.5 附录 E：调研来源与工具记录

- 使用 agent-reach（v1.6.1，本机 ~/.local/bin/agent-reach）的 GitHub 搜索与仓库读取完成甘特图选型调研；
- 候选仓库：
  - https://github.com/svar-widgets/react-gantt
  - https://github.com/xpyjs/gantt
  - https://github.com/MaTeMaTuK/gantt-task-react（已 archived）
  - https://github.com/bardsoftware/ganttproject（GPL-3.0，仅参考）
- 网页搜索通道在调研时被平台限流，未把无法核实的网页摘要写入结论；
- 正式实施前建议再核对一次 npm 包版本与 License，以 package.json 锁定的实际版本为准。

### 18.6 附录 F：23:00 交接操作清单（给用户）

1. 将本交接包放到一个空目录，作为 zcode 的工作目录；
2. 确认 Node.js ≥ 20、pnpm ≥ 9 可用；
3. 给 zcode 发送 14.1 主控 Prompt；
4. zcode 完成 M0 后，依次发送 14.2–14.10 对应里程碑 Prompt；
5. 每完成一个里程碑，检查：
   - TASKS.md 是否勾选；
   - docs/reports/M{n}-verify.txt 是否存在；
   - 是否能演示该阶段功能；
6. 若时间不足，优先保 M0–M7，M8 可放弃；
7. 最终以 15.1 验收清单逐项打勾，并让 zcode 输出最终验收报告。

---

## 19. 需求覆盖对照（自检）

| 用户要求 | 方案对应章节 | 实施任务 | 验收项 |
|---|---|---|---|
| 复刻 MS Project 核心功能并重构最小化版本 | 1.2/1.3（范围与对照）、3/4（架构与调度） | M0–M7 | 15.1 F-01~F-20 |
| 查看、编辑 WBS | 2.3、12.4 | M3 | F-03~F-08 |
| 查看、编辑甘特图 | 2.4、6、12.5/12.6 | M4/M5 | F-13~F-18 |
| 编辑完成后导出 Excel | 7、12.7 | M6 | F-21/F-22 |
| 支持导入飞书云文档 | 7.4/7.5、18.4 | M6-4 | F-23 |
| 应用或网页版，支持 Win/Mac | 8、12.9 | M0/M8 | F-28 |
| 方案形成交接文档 | 全文结构与 18.6 | — | 本文件 |

---

## 20. 结语

本方案的核心不是“把 MS Project 的所有按钮搬过来”，而是把项目管理最常用的一条链路做扎实：**任务拆解 → 依赖排期 → 甘特可视化 → 调整 → 导出协作**。

对 zcode 的要求只有一句：**按里程碑执行，测试先行，不扩范围，每个阶段可演示。** 只要 M1 的调度引擎正确、M6 的 Excel 能被飞书正常导入，这个最小版本就成立；其余都是加分项。
