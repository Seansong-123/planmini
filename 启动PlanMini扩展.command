#!/bin/bash
# PlanMini 扩展版常驻窗口（独立 ego lite profile，不碰主 profile）
set -e
cd "$(dirname "$0")"
EGO="$HOME/Applications/ego lite.app/Contents/MacOS/ego lite"
PROFILE="$(pwd)/.local/ego-ext-profile"
EXT="$(pwd)/apps/web/dist-extension"
[ -d "$EXT" ] || { echo "未找到扩展产物 $EXT —— 先跑 pnpm build:extension"; exit 1; }
if pgrep -f "ego-ext-profile" > /dev/null 2>&1; then
  echo "PlanMini 扩展窗口已在运行；如未显示，请在 Dock/窗口列表中查找。"
  exit 0
fi
URL="chrome-extension://nddegbaonpkfjnoibnffpdcokolbiojh/index.html"
nohup "$EGO" --user-data-dir="$PROFILE" --disable-extensions-except="$EXT" --load-extension="$EXT" --no-first-run --no-default-browser-check "$URL" > .local/ego-ext.log 2>&1 &
echo "PlanMini 扩展窗口已启动（独立数据目录 .local/ego-ext-profile，卸载/清缓存前记得导出 JSON 备份）。"
