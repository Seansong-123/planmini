#!/bin/bash
# PlanMini 日常启动脚本（macOS Finder 双击即可运行）
# 流程：环境检查 → 首次自动安装/构建 → 后台启动本地服务（端口 4173）→ 打开浏览器
# 日志：.local/preview.log；停止服务请双击「停止PlanMini.command」
set -e
trap 'echo ""; echo "[错误] 启动过程中出现问题，请查看上方输出。"' ERR

# 0. 定位脚本所在目录 = 仓库根（Finder 双击时当前目录不保证在仓库内）
cd "$(dirname "$0")"

echo "=============================="
echo " PlanMini 本地启动"
echo "=============================="

# 1. 检查 Node.js（需 20 或更高）
if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js。"
  echo "  请先安装 Node.js 20 及以上版本：https://nodejs.org/"
  echo "  或执行：brew install node"
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "[错误] Node.js 版本过低（当前 $(node -v)），PlanMini 需要 20 及以上。"
  echo "  请升级：https://nodejs.org/ 或执行 brew upgrade node"
  exit 1
fi
echo "[环境] Node.js $(node -v) OK"

# 2. 检查 pnpm
if ! command -v pnpm >/dev/null 2>&1; then
  echo "[错误] 未检测到 pnpm。"
  echo "  请先安装（二选一）："
  echo "    corepack enable"
  echo "    npm install -g pnpm"
  exit 1
fi
echo "[环境] pnpm $(pnpm -v) OK"

# 3. 首次运行：安装依赖
if [ ! -d node_modules ]; then
  echo "[初始化] 首次运行：正在安装依赖（约 1-2 分钟，只需一次）..."
  pnpm install
else
  echo "[依赖] 已安装，跳过"
fi

# 4. 首次运行：构建生产版本
if [ ! -d apps/web/dist ]; then
  echo "[初始化] 首次运行：正在构建（约 1 分钟，只需一次）..."
  pnpm build
else
  echo "[构建] 已有产物，跳过"
fi

mkdir -p .local

# 5. 端口 4173 已有服务在跑且可访问 → 直接打开浏览器
if curl -sf -o /dev/null http://localhost:4173/; then
  echo "[提示] 服务已在运行，直接打开浏览器。"
  open http://localhost:4173
  echo "=============================="
  echo " PlanMini 已就绪：http://localhost:4173"
  echo "=============================="
  exit 0
fi

# 6. 后台启动本地预览服务（日志写入 .local/preview.log）
echo "[启动] 正在后台启动服务（日志：.local/preview.log）..."
nohup pnpm --filter @planmini/web exec vite preview --port 4173 --strictPort >> .local/preview.log 2>&1 &

# 7. 等待服务就绪（最多 30 秒）
READY=0
for _ in $(seq 1 30); do
  if curl -sf -o /dev/null http://localhost:4173/; then
    READY=1
    break
  fi
  sleep 1
done
if [ "$READY" -ne 1 ]; then
  echo "[错误] 服务 30 秒内未能启动，请查看日志：.local/preview.log"
  exit 1
fi

# 8. 打开浏览器
open http://localhost:4173
echo "=============================="
echo " PlanMini 已启动：http://localhost:4173"
echo " 关闭本窗口不影响服务。"
echo " 停止服务：双击「停止PlanMini.command」"
echo "=============================="
