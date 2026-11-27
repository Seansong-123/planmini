# DECISIONS

> 记录实施中的关键决策与偏差。格式：日期 | 编号 | 决策 | 理由。

| 日期 | 编号 | 决策 | 理由 |
|---|---|---|---|
| 2026-11-27 | D-23 | M0 不引入 react-router：首页静态渲染，页面导航在 M2 用最小方案实现 | 依赖白名单未包含 react-router；M0-2 验收仅需首页可打开 |
| 2026-11-27 | D-24 | core 双时区验证通过包级 `test` 脚本以 TZ 环境变量连跑两遍（`TZ=Asia/Shanghai` + `TZ=America/Los_Angeles`，POSIX env 前缀） | 满足 14.3 双时区验收；执行环境为 macOS，sh 支持 env 前缀 |
| 2026-11-27 | D-25 | 共享开发工具链（TS/Vite/Vitest/ESLint/Prettier/测试库）统一放根 package.json devDependencies | pnpm 脚本 PATH 含根 node_modules/.bin，按包重复声明只会制造版本漂移风险 |
| 2026-11-27 | D-26 | Prettier 检查排除 docs/、*.md、*.txt；lint 脚本 = `eslint . && prettier --check .` | 交接文档为唯一需求基线，不做格式化改写；报告类文本非代码 |
| 2026-11-27 | D-27 | validateProject 不检查项目开始日期；非工作日顺延（PROJECT_START_ROLLED）与日期格式错误由 schedule() 产出 | 12.2 M1-1 的校验清单不含开始日期；顺延是排期行为（主文档 3.4 startDate 注释），归属调度 |
| 2026-11-27 | D-28 | schedule() 在校验失败/环失败时返回空 tasks+byId 的失败结果（ok=false + errors 映射） | 5.1 规定 UI 保留上一次有效 schedule 展示，失败结果只需携带错误信息 |
| 2026-11-27 | D-29 | schedule.ts 拆分为 scheduleUtils/scheduleForward/scheduleBackward/scheduleRollup 四个内部模块 | 单文件 ≤400 行是硬约束；主编排+装配在 schedule.ts（249 行），各 pass 模块 ≤160 行 |
| 2026-11-27 | D-30 | MSO 冲突警告：任务存在依赖且最终开始 ≠ MSO 日期（依赖推着走）或 ≠ 依赖推导开始（约束压着依赖）任一成立即发 CONSTRAINT_CONFLICT | 同时覆盖主文档 4.7（依赖要求更晚取更晚+警告）与 4.9 CON-02（MSO 晚于依赖按 MSO 开始+警告）两个方向 |
| 2026-11-27 | D-31 | 覆盖率统计排除 src/index.ts（纯再导出）与 src/types.ts（纯类型，无运行时代码）；阈值按主文档 4.9 只设 statements ≥90 / branches ≥85 | 避免无逻辑文件的 0% 拉低均值；两文件行为由 index.test.ts 公共 API 测试兜底 |
| 2026-11-27 | D-32 | 性能测试在测试内先预热跑一次再计时，阈值 200ms；实测非插桩 ~40ms、coverage 插桩下 ~186ms | v8 插桩会放大约 5 倍耗时；预热排除 JIT 干扰，两档实测均低于主文档 4.10 阈值 |
| 2026-11-28 | D-33 | M2 依赖落地：web 增 zustand@5/immer@11/dexie@4/react-router-dom@7/nanoid@6 + devDep fake-indexeddb@6；importer 包增 exceljs@4.4/nanoid@6，web 增 @planmini/importer 引用；web 后补 devDep exceljs@4.4（测试内现场生成模板 Excel 用） | 全部在主文档 3.2 白名单内；react-router-dom 即 D-23 预留的 M2 路由方案；nanoid 同为 types.ts 约定的 ID 生成器 |
| 2026-11-28 | D-34 | 日历模板语义：5x8=周一~五、6x8=周一~六、7x8=周一~日，均为 8 小时/天 | 主文档只给模板名未给语义；按行业惯例 6x8 含周六、7x8 全周 |
| 2026-11-28 | D-35 | MS Project XML 约束映射：0=ASAP/2=SNET/4=FNET/6=MSO 直映；1=ALAP→ASAP、3=SNLT→SNET、5=FNLT→SNET、7=MFO→ASAP，全部带 CONSTRAINT_MAPPED 警告；PredecessorLink Type 0=FF/1=FS/2=SF/3=SS；LinkLag 按十分之一分钟折算工作日（四舍五入警告） | 导入方案第 3 节要求「映射 ASAP/SNET 并警告」「真实样本校准」；MSPDI 枚举按 Microsoft msdpi 文档口径 |
| 2026-11-28 | D-36 | 导入装配：摘要任务工期/依赖忽略（SUMMARY_IGNORED）；「保留导入日期」对重算早于导入日期的叶子任务写 SNET（SNET 只能推迟、不能提前，故只处理该方向）；导入文件中 WBS/资源/成本/基线一律重算或列入 ignored 报告 | 导入方案第 4 节规则 3/4/5；SNET 语义按 core 正推公式（下限约束） |
| 2026-11-28 | D-37 | web 测试环境 jsdom 的 File/Blob 对跨 realm 二进制（Node Buffer）不可靠：测试内用 Uint8Array.from 拷贝为本 realm 视图再构造 File；编辑页卸载清理改为「saveNow 后仅当 store 仍持有本项目才 closeProject」 | jsdom 会把无法识别的 part 字符串化导致 zip 截断损坏；编辑页守卫同时修复真实场景快速切换项目误清状态的问题 |
| 2026-11-28 | D-38 | M2 测试规模：core 130×2（双时区）/ importer 34 / web 79，pnpm verify 全绿；M2-6 fixture 用 10 任务 3 级 WBS XML + 测试内 ExcelJS 现场生成模板 Excel（导入方案第 3 节「真实样本校准」在无真实 MS Project 导出文件时以自建 fixture 等价覆盖） | 任务指令允许测试内现场生成 Excel；真实 MS Project XML 样本留待用户侧 UAT 补充校准 |
| 2026-11-28 | D-39 | 主文档内 Enter 语义冲突按「新增同级任务」执行（2.3.2/2.6/12.4 M3-3 三处一致）；14.5「双击/Enter 进入编辑」的 Enter 入口不实现，行内编辑入口为双击/F2 | 同一键双语义会互相吞键；以出现 3 次的权威表格口径为准 |
| 2026-11-28 | D-40 | 前置任务列编辑为「整体替换该任务全部前置依赖」语义：文本中同一对依赖重复报「已存在依赖，请编辑原依赖」；替换后与自身旧依赖同对不报错 | 行内文本框展示的就是该任务全部前置，整体替换与展示一致；D-08 重复限制作用于最终依赖集合 |
| 2026-11-28 | D-41 | 任务切换回「任务」类型时若工期为 0 则自动改为 1 | 0 工期任务在甘特图为零长度条，语义混乱；对齐 D-04 新任务默认工期 1 |
| 2026-11-28 | D-42 | 结构操作把纯函数结果写入 Immer draft 前必须逐元素浅克隆（toWritableDraft）：Immer autoFreeze 冻结上一状态后，冻结对象混入新赋值数组会绕过 draft 代理，再经 draft 修改抛「object is not extensible」 | addChild 自动展开实测触发；保留 autoFreeze 安全网，只在结构操作赋值点克隆，字段编辑路径（base state 经 draft 代理）不受影响 |
| 2026-11-28 | D-43 | WBS 表头高度 40→56px：左右面板表头等高后 scrollTop 才能直接同步且行一一对齐（12.5 M4-4 验收「左右 scrollTop 误差 ≤1px」按字面成立）；甘特缩放按钮放在 WBS 工具栏（M3 预留的「缩放」占位位置），缩放锚点由 GanttChart 在 zoom 变化时保持视口中心日期不跳 | 主文档 2.4.1 表头 56px 口径；M3 测试不断言表头高度，221 用例全绿 |
| 2026-11-28 | D-44 | 月/季缩放按「单元宽度 ÷ 单元天数」计算每日宽度（如 40/31 px/天），X 轴起点对齐当月/当季首日；daysBetween 用 UTC 中午；表头窄格标签按宽度退化（月格 24px→「12月」、季缩放下层月格→数字） | 固定 pxPerDay 无法同时满足 2.4.1 的「40px/月、32px/季」与「任务条 x 坐标误差 ≤1px」；固定 pxPerDay 会让表头分格与任务条错位 |
| 2026-11-28 | D-45 | 依赖箭头只绘制「虚拟窗口内渲染行」中两端可见的依赖（6.3「可视行相关」按虚拟窗口口径执行），随滚动进出窗口；ref 类 prop 一律声明为 RefObject<HTMLDivElement> 而非 RefObject<HTMLDivElement \| null> | 1,000 任务性能测试实测：按「未折叠全量行」计算会渲染全部 800 条依赖；TS 5.6 对 RefObject<T \| null>→RefObject<T> 的结构相同赋值误判不可赋值 |
| 2026-11-28 | D-46 | 任务详情抽屉入口：双击甘特条/甘特行、双击 WBS 只读单元格（WBS/开始/完成/关键列）；WBS 可编辑单元格双击仍为行内编辑（M3 既有语义） | 主文档 2.4.2「双击行打开详情」与 M3 行内编辑双击入口冲突（同 D-39 处理方式）；只读格无编辑语义，让给详情入口 |
| 2026-11-28 | D-47 | 拖拽热区窄条退化规则：右端 6px 恒为改工期；条宽 ≤10px 左端保主体、≤24px 不设「拖出依赖」热区，保证始终留有可拖动主体 | 周/月缩放下 1–3 天任务条仅 8–24px 宽，按 6.5 原始热区会全域重叠导致无法拖动；日缩放（最窄 32px）下全热区齐备 |
| 2026-11-28 | D-48 | 拖动任务条写 SNET 前按日历日移动并顺延到下一工作日（nextWorkingDay）；拖右端按 6.5 公式 newFinish=originalFinish+delta（日历日）、duration=countWorkingDaysInclusive(start,newFinish)，完成日拖进周末不膨胀工期；虚写 <1 工期直接取消不产生历史 | 主文档 6.5 与 14.7 验收「拖右端 +2 → 工期 +2」仅在落点为工作日时同时成立，以 6.5 公式为准 |
| 2026-11-28 | D-49 | 建依赖悬停目标判定按 gantt-rows 容器坐标换算行号（y ÷ 32），不依赖 elementFromPoint；删除依赖直接删除（可撤销），二次确认留 M7 打磨 | jsdom 无布局无 elementFromPoint，坐标换算可纯函数测试；任务指令明确「先直接删但可撤销」 |
| 2026-11-28 | D-50 | 约束编辑采用「类型先选、日期后补」草稿流：选 SNET/MSO/FNET 无日期时存本地草稿并提示，补日期一次性提交；摘要任务约束只读 | select 直接提交会因缺日期被静默吞掉，用户无从得知；草稿流保证每次写库都有完整约束 |
| 2026-11-28 | D-51 | Excel 日期单元格写入仍用本地中午 Date，但读回断言一律用 UTC 方法格式化 | 实测 exceljs@4.4 序列号按 UTC epoch 换算（utils.js：25569 + getTime()/86400000）；读回值用本地格式化在 UTC 负时区会差一天，UTC 格式化与本机时区无关 |
| 2026-11-28 | D-52 | exporter 声明依赖 @planmini/core + exceljs@^4.4（复用 M2 白名单版本），web 引 @planmini/exporter；ExcelJS 动态 import 在 exporter 内部，web 只静态引薄编排层并动态 import exporter | 主文档 7.1 按需加载；Vite 构建实测 exceljs 单独 938KB chunk、无 Node polyfill 报错，未配别名也未引入 fs/stream |
| 2026-11-28 | D-53 | verify:excel 以 vitest 为运行器：`vitest run --config scripts/vitest.config.ts`，verify-excel.ts 导出 runVerifyExcel() 输出 JSON 报告，退出码语义由测试断言保证 | Node 原生执行 TS 无法解析包内无扩展名相对导入（ERR_MODULE_NOT_FOUND），不改 core 导入风格、不引入 tsx 新依赖 |
| 2026-11-28 | D-54 | 标准算例无摘要任务，摘要行样式断言用脚本内构造的「t1/t2 归入摘要」变体覆盖；负滞后前置文本输出 `1FS-2` 形式 | fixture 保持 6 任务不动（20 任务样例属 M7-1）；滞后符号与 web predecessorText 解析语法一致可回读 |
| 2026-11-28 | D-55 | schedule.ok=false 时 exportProjectToExcel 直接抛错；导出失败在菜单下展示「导出失败」提示；Ctrl+E 在输入框聚焦时不触发 | 导出依赖有效排期；store 已保留上次有效 schedule 正常路径不触发；快捷键豁免与 useKeyboardShortcuts 全局纪律一致 |
| 2026-11-28 | D-56 | 附录 A 行序录入：表中「2.3 需求规格 / 2.4 UI 设计」跳缺 2.2，行按顺序录入后由调度引擎重算 WBS（2.1/2.2/2.3），前置引用按语义行序（UI 设计 ← 需求规格） | WBS 是自动生成字段（2.3.1），附录编号跳缺只能按连续顺序规范化；依赖语义不受影响 |
| 2026-11-28 | D-57 | 种子方案：seed:sample 写持久 Chromium Profile（.local/planmini-seed-profile）+ 生成 fixtures/sample-project.planmini.json 导入文件；demo:sample 用同 Profile 同端口打开演示；脚本内 vite 服务 chdir 到 apps/web | IndexedDB 按 origin（端口）隔离，种子与演示必须同端口；Tailwind postcss 按 process.cwd() 解析 config，请求期 transform 需 cwd=apps/web 否则工具类 CSS 不生成；浏览器 Profile 方案满足「打开即可演示」，导入文件方案供用户常用浏览器使用 |
| 2026-11-28 | D-58 | E2E 发现并修复两个前序缺陷：① 编辑页卸载清理用模块级 loadEpoch 守卫——只有「此后没有新加载」且「store 仍持有本项目」才 closeProject；② WBS 空值单元格 h-full 撑满行高 | ① StrictMode 重挂载（dev 必现）：createProject 后进入编辑页，旧清理的 saveNow 写盘完成后守卫误判「仍持有本项目」而 closeProject，页面永远停在加载中；仅 id 判断覆盖不了同 id 重挂载。② 空前置任务单元格内容高度 0，真实浏览器下双击热区不可见（jsdom 无布局测不出），补 h-full + 单测钉住 |
| 2026-11-28 | D-59 | @playwright/test 锁定 1.49.1（不用 ^）；e2e webServer 用端口 5200，种子/演示用 5199；scripts 目录补 tsc 类型检查并接入根 typecheck | 仓库解析到的最新 1.65.1 不支持 macOS 13（darwin 22），必须锁版本；两套服务端口分离避免同源 IndexedDB 互相污染；scripts 原先只过 ESLint 不过 tsc（verify-excel 顺带修 2 处既有类型问题，行为不变） |
| 2026-11-28 | D-60 | axe 两项 serious 修复：保存状态 text-green-600→green-800（对比度 3.3→5.6:1）；WBS/甘特滚动容器加 tabIndex=0 + aria-label；axe 测试加样式就绪门（main 背景色=slate-50，dev 下 CSS 由 JS 注入有竞态）；moderate 及以下不阻塞 | axe 扫描（主文档 9 可访问性）无 serious/critical 是 M7-4 门禁；两处均为真实可访问性缺陷非范围扩大；样式未就绪时 axe 会大面积误报 contrast，须等工具类生效再扫描 |
| 2026-11-28 | D-61 | 性能基准口径：生产构建 + vite preview；全新 context 冷注入 IndexedDB 种子（按 Dexie version(1)→IDB v10 复刻 schema）后直接打开项目页墙钟计时 3 次取中位；排期引用 core schedule.perf 实测；滚动用 rAF 采样 3 秒往返 | 「首屏加载」要求冷缓存口径，先访问应用会让模块缓存变热；Dexie 版本映射固定 ×10 可安全复刻；实测三项全部达标（加载 1007ms / 排期 37.7ms / 滚动 59.4fps），详见 docs/reports/PERF.md |
| 2026-11-28 | D-62 | M7 遗留修复（seed 输出确定性）：sample-project.planmini.json 的 exportedAt 固定为样例首次导出时间戳 `2026-11-27T21:06:12.025Z`，且 JSON 先按 `.prettierrc.json`（resolveConfig）格式化再落盘 | 根因是每次 seed 重写文件：① new exportedAt 时间戳变化 → git churn；② JSON.stringify 展开风格 ≠ prettier 风格 → `prettier --check` 挂、verify 退出码 1（验收复跑时实际触发）。三候选（输出改 .local/ / 固定 exportedAt / 进 .prettierignore）中「固定 exportedAt + prettier 格式化」最稳：保留已提交路径与 lint 覆盖，重复运行字节级一致（已实测连跑两次 `pnpm seed:sample` 后 `git diff -- fixtures/` 为空）；prettier 3.6+ objectWrap=preserve 要求以展开形式喂入 raw，配置经 resolveConfig 读取避免硬编码漂移 |
| 2026-11-28 | D-63 | M8-1 PWA：vite-plugin-pwa@2.0.0（白名单外新增依赖，主文档 8.1 点名方案），根 devDependencies、锁死精确版本；manifest/workbox 配置全在 apps/web/vite.config.ts；图标用 scripts/generate-pwa-icons.ts 纯 Node zlib 生成（无图像库、无网络），预缓存含 manifest 图标；离线验收走 scripts/offline-check.ts（vite preview + setOffline 三断言） | 主文档 8.1「PWA（可选 M8）：vite-plugin-pwa 预缓存全部静态资源」即已授权该插件；2.0.0 peer 支持 vite ^5 与 Node ≥20.19；图标若手绘二进制无法复现，纯代码生成可重跑（pnpm gen:icons）且字节确定；dev 不启用 SW，vite dev 下的单测/e2e 全部不受影响 |
| 2026-11-28 | D-64 | M8-2 Tauri 跳过（约定默认跳过，不算 BLOCKED）：本机 Rust 工具链存在但不在默认 PATH（source ~/.cargo/env 后 cargo/rustc 1.99.1），未发起 Tauri 构建；README 提供「桌面壳构建指引」 | 任务指令明确「可选，默认跳过」；首次 Tauri 构建需下载 crates + 全量编译（20 分钟级）且 dmg 未签名，投入产出不匹配；交付以 Web + PWA 为准（主文档 8.2「直接跳过 M8 的 Tauri 部分，交付 Web 版即可」） |
| 2026-11-28 | D-65 | M8-3 脚本落位：样例导出生成走 `pnpm gen:sample`（scripts/gen-sample-excel.test.ts + 专用 vitest 配置），build-release.ts 不 import core（纯 fs/rsync/zip），只校验 docs/samples 已有 xlsx 后打包 release/planmini-v1.0.zip（.gitignore 加 release/） | core 包内无扩展名导入 Node 原生 TS 无法加载（D-53 同因），脚本侧复用 core/exporter 必须经 vitest 运行器；build-release 保持零业务依赖，样例 xlsx 作为已提交交付物随 docs 进 zip（实测 zip 解压中文文件名完好） |
| 2026-11-28 | D-66 | PWA 图标由 scripts/generate-pwa-icons.ts 纯代码生成（zlib deflate + 手写 CRC32，indigo 底 + 三条甘特条），`pnpm gen:icons` 可重跑且字节确定；png 提交进 apps/web/public/icons | 无图像处理依赖可用（白名单限制），手绘二进制不可复现；代码生成满足「可安装」（Chrome 要求 ≥192px PNG）且随仓库可维护；2x2 超采样保证圆角边缘平滑 |
