#!/bin/bash
# PlanMini 停止脚本（macOS Finder 双击即可运行）
# 只结束端口 4173 上的 PlanMini 本地服务，不动其他端口与进程
PIDS="$(lsof -ti:4173 2>/dev/null)"
if [ -z "$PIDS" ]; then
  echo "[提示] PlanMini 服务未在运行（端口 4173 无进程）。"
  exit 0
fi
echo "$PIDS" | xargs kill
echo "[完成] 已停止 PlanMini 服务（端口 4173）。"
