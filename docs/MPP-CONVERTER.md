# PlanMini 本地 .mpp 转换器（D-80）

> 把 MS Project 的 .mpp 文件导入 PlanMini 的可选本地转换器：导入向导检测到 .mpp 时
> 一键调用本机转换服务（127.0.0.1:8377），**数据全程不出本机**。
> 转换器 = 便携 JDK + MPXJ（Apache-2.0），不安装系统级 Java、不加后台服务、无登录无云端。

## 安装（一条命令，一次性）

macOS（仓库根目录）：

```bash
python3 scripts/fetch-mpp-converter.py
```

脚本产出 `.local/mpp-converter/`（gitignored，约 300–400MB）：

| 内容 | 说明 |
|---|---|
| `jre/` | 便携 JDK 17（Adoptium Temurin mac x64，含编译用的 javac；运行只用 bin/java） |
| `lib/*.jar` | MPXJ 最新稳定版 + 全部传递依赖（Maven Central，约 25 个 jar） |
| `mpp-sidecar.jar` | PlanMini 转换服务（源码 `apps/sidecar-mpp/`，脚本自动编译打包） |
| `启动转换器.command` | macOS 双击启动（前台运行，关窗口/Ctrl+C 停止） |
| `启动转换器.bat` | Windows 双击启动 |
| `verify/fixture.mpp` | round-trip 自证 fixture（verify 脚本生成） |

脚本幂等：重复运行只补缺失部分；`--force` 全量重下。

## 启动 / 停止

### macOS

- 启动：Finder 双击 `.local/mpp-converter/启动转换器.command`（或在终端运行它）；
  出现「监听 http://127.0.0.1:8377」即就绪；
- 停止：关闭该终端窗口，或窗口内 Ctrl+C；
- 确认状态：浏览器访问 <http://127.0.0.1:8377/health>，看到
  `{"ok":true,"mpxj":"…"}` 即在线。

### Windows（公司电脑）

1. 下载 Adoptium Temurin **JDK 17** Windows x64 **zip**（jdk-17.x openjdk zip，非 msi 安装版），
   解压后把里面的 `jdk-17.x.x/` 目录整体拷成 `.local/mpp-converter/jre/`
   （最终要求 `jre\bin\java.exe` 存在）；
2. jar 包与启动脚本两种方式获得：
   - 仓库里跑 `python3 scripts/fetch-mpp-converter.py --skip-selftest`
     （本机有 Python 时；自检步骤在 Windows 上可跳过）；
   - 或直接把 mac 上已生成的 `.local/mpp-converter/` 整个目录拷过去
     （lib/ 与 mpp-sidecar.jar 与平台无关，jre/ 用 Windows 版替换）；
3. 双击 `启动转换器.bat` 启动（关窗口停止）。

## 使用（PlanMini 内）

1. 打开「导入项目」对话框；
2. 选择 .mpp 文件；
3. 转换器运行中 → 自动转换并显示导入报告（任务/里程碑/依赖数 + 警告 + 未导入内容）；
4. 点「创建新项目」导入（新项目，不覆盖现有项目；日期按依赖重算）；
5. 转换器未运行 → 按面板指引启动后点「启动转换器后重试」，检测到上线自动继续。

## 字段映射（MPXJ → PlanMini）

| .mpp 内容 | PlanMini | 规则 |
|---|---|---|
| 任务名称 | name | 空名补「未命名任务」 |
| Duration | duration | 按日历工时换算工作日；不能整除四舍五入 + 警告 |
| OutlineLevel | parentId / order | 按层级栈重建父子树，1 级为根 |
| Milestone | type=milestone | 工期强制 0 |
| Predecessors | dependencies | FS/SS/FF/SF 直映；lag 换算工作日（非整数四舍五入 + 警告）；摘要任务依赖跳过 |
| ConstraintType | constraint | ASAP/SNET/MSO/FNET 直映；ALAP/SNLT/FNLT/MFO 映射为 ASAP/SNET 并警告（对齐 D-35） |
| PercentComplete | progress | 0–100 |
| 项目日历 | calendar | 工作日星期 + 例外日期并入节假日 |
| 资源 / 成本 / 基线 | 不导入 | 首个资源名记为负责人，其余写入导入报告「未导入内容」，不静默丢失 |

导入报告（importReport）原样展示，不参与校验；最终校验与 ID 重分配由
`parseProjectFile`（apps/web/src/lib/projectFile.ts）完成。

## 安全面

- 只绑 `127.0.0.1:8377`，外部机器无法访问；
- 无写盘：转换在内存完成，不落任何临时文件；
- 日志只打字节数与状态，不打印任务内容；
- CORS 仅允许浏览器/扩展调用本机端口（`Access-Control-Allow-Origin: *` + OPTIONS 预检）；
- 扩展版 manifest 仅新增 `host_permissions: http://127.0.0.1:8377/*`（断言白名单钉死）；
- 请求体上限 20MB。

## 故障排查

| 现象 | 处理 |
|---|---|
| 「检测不到本地转换器」 | 转换器没启动：双击启动脚本；或 `lsof -i:8377`（mac）查占用 |
| 端口被占用（启动即退出） | `lsof -ti:8377 | xargs kill`（mac）/ 任务管理器（Windows）后重启 |
| `/health` 不通但进程在 | 见启动窗口报错；常见是 jre 目录不完整（重新跑 fetch 脚本或重拷 jre） |
| Java 版本不符 | 转换器自带便携 JDK，不依赖系统 Java；确认 `jre/bin/java -version` 是 17 |
| 转换失败（PARSE_FAILED） | 报告 detail 会带根因；文件损坏/版本过旧（MPP 早期格式）请先在 MS Project 另存 |
| 导入后日期与原计划不同 | 默认「按依赖重新排期」；如需保持原外观，导入后用项目设置调整或对照差异说明 |

## 自证与验收（维护者）

```bash
pnpm fetch:mpp       # 产出转换器包 + 自检 /health
pnpm verify:mpp      # round-trip：MPXJ writer 生成 fixture → POST /convert → 逐项断言
pnpm verify:mpp-web  # 前端真机 E2E：preview + sidecar + Playwright 全流程
```

- `verify:mpp` 断言覆盖：3 级任务树父子、FS/SS 依赖与 lag、里程碑、MSO/SNET 约束日期、
  进度、日历、任务字段齐全（PlanMiniFile 校验兼容）；
- 真实 MS Project 样本（可选）：`python3 scripts/verify-mpp-converter.py --real-sample <文件>`
  做结构级冒烟断言；真实 .mpp 的精确字段级 UAT 待用户提供样本（本机无 MS Project）。
