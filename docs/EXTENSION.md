# PlanMini 浏览器扩展（Chrome / Edge MV3）

> D-77（2026-11-28）：把 PlanMini 打包成 MV3 扩展，在公司电脑（允许开发者模式加载扩展）
> 无需任何服务进程即可使用；数据存扩展自己的 IndexedDB（chrome-extension:// origin），
> 离线可用，不依赖 localhost 服务。
>
> D-78（2026-11-28）：点击形态由 popup 改为开新标签页——应用布局要求 >=1280px，
> popup 小窗放不下；manifest 不再设 default_popup，改由 background.js（MV3 service
> worker）监听 action.onClicked 打开 `chrome-extension://<id>/index.html`。

## 打包

在 Mac 上（仓库根目录）一条命令：

```bash
pnpm build:extension
```

产出：

- `apps/web/dist-extension/`——可直接加载的扩展目录
  （manifest.json + background.js + index.html + assets/ + icons/）；
- `dist-extension.zip`（仓库根）——拷去公司电脑的交付包。

打包脚本会自动做产物断言：manifest 结构合法（MV3、permissions 空数组、
background.service_worker=background.js、action 无 default_popup）、文件齐全、
无 PWA Service Worker 残留、全文无以 `/` 开头的资源引用（扩展 origin 下会
404）。断言不过即构建失败。

## 在 Mac 上加载验证

1. Chrome / Edge 打开 `chrome://extensions`；
2. 右上角开启「开发者模式」；
3. 点「加载已解压的扩展程序」，选择 `apps/web/dist-extension` 文件夹；
4. 工具栏出现 PlanMini 图标，点击会在**新标签页**打开应用（也可以直接访问
   `chrome-extension://<扩展ID>/index.html`，扩展 ID 在扩展卡片上可见）。

## 在公司电脑部署（5 步）

1. 把 `dist-extension.zip` 拷到公司电脑并解压（得到一个文件夹）；
2. 打开 `chrome://extensions`（Edge 是 `edge://extensions`）；
3. 开启「开发者模式」；
4. 「加载已解压的扩展程序」→ 选解压出的文件夹；
5. 点工具栏 PlanMini 图标（新标签页打开应用）开始用；建议把图标固定（pin）在工具栏。

> 前提：公司策略允许开发者模式加载扩展。若被禁用，此路不通——改走 https 托管 +
> PWA（浏览器直接访问站点安装，见 README「日常使用」节）。

## 数据说明

- 扩展与网页版 origin 不同（`chrome-extension://<id>` vs `http://localhost:4173`），
  IndexedDB 数据互不相通；
- 首次迁移：网页版「导出 JSON」→ 扩展里「导入 JSON」，此后两边各自独立持久；
- 数据存在浏览器 profile 里：卸载扩展、或「清除浏览数据」勾选站点数据，都会清掉
  扩展里的项目；重要项目定期「导出 JSON」备份；
- 导出 Excel / JSON / 甘特图 PNG 在扩展里同样可用（下载到本地文件）。

## 在扩展里导入 .mpp（D-80）

扩展版同样支持一键导入 .mpp，前提是本机转换器已安装并在运行（与网页版共用同一个）：

1. 安装（一次性，macOS）：仓库根目录 `python3 scripts/fetch-mpp-converter.py`；
   Windows 步骤见 `docs/MPP-CONVERTER.md`；
2. 双击 `.local/mpp-converter/启动转换器.command`（Windows 是 `启动转换器.bat`）启动；
3. 扩展里「导入项目」→ 选择 .mpp → 自动转换 → 确认导入报告 → 创建新项目；
4. 转换器没启动时向导会给出指引面板，启动后点「启动转换器后重试」即可。

安全说明：manifest 为此新增的唯一权限是 `host_permissions:
http://127.0.0.1:8377/*`（本机回环，打包断言白名单钉死，不允许其他主机权限）；
转换全程在本机内存完成，数据不出本机。

## 更新流程

1. Mac 上重新 `pnpm build:extension`；
2. 把新的 `dist-extension.zip` 拷到公司电脑解压覆盖（或重新加载文件夹）；
3. `chrome://extensions` 里找到 PlanMini 点「重新加载」图标。

## 技术要点（给维护者）

- 构建配置：`apps/web/vite.extension.config.ts`（引用基础 vite.config.ts 覆盖：
  base './'、禁用 vite-plugin-pwa、define 注入 `VITE_PLANMINI_ROUTER='hash'`）；
- 路由：扩展产物走 HashRouter（chrome-extension:// 下 pathname=/index.html，
  BrowserRouter 的 `/` 不匹配会白屏）；主构建 / dev / e2e 仍走 BrowserRouter，零改动；
- manifest 源码：`apps/web/extension/manifest.json`（构建脚本拷进产物）；
- 点击行为：`apps/web/extension/background.js`（MV3 service worker，无 DOM）监听
  `chrome.action.onClicked` → `chrome.tabs.create` 打开应用页；不设 default_popup，
  `chrome.tabs.create` 无需 "tabs" 权限（该权限仅用于读取标签内容）；
- 打包与断言脚本：`scripts/build-extension.ts`；断言纯函数
  `scripts/lib/extension-artifact.ts`（`scripts/build-extension.test.ts` 钉结构）；
- 真机验证：`pnpm verify:extension`（Playwright 持久上下文 + --load-extension，
  无头 chromium，断言 getManifest 的 SW/popup 形态 / 渲染 / 新建 / 刷新持久）。
