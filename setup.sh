#!/usr/bin/env bash
# ============================================================================
#  pretty-card / Text-to-image — 一键重建渲染环境
#  作用：装好 shot-scraper + 钉死版本的 Playwright + 无头浏览器（Chromium）。
#  谁需要：网页工具（card-tool/）和 pretty-card skill 才需要。
#  谁不需要：Chrome 插件（card-extension/）浏览器内出图，无需本脚本。
#  用法：  bash setup.sh   （或  chmod +x setup.sh && ./setup.sh ）
# ============================================================================
set -euo pipefail
cd "$(dirname "$0")"

echo "▶ pretty-card 环境安装"
echo "  目录：$(pwd)"
echo ""

# 1) 检查 python3
if ! command -v python3 >/dev/null 2>&1; then
  echo "✗ 没找到 python3。请先安装 Python 3： https://www.python.org/downloads/"
  exit 1
fi
echo "  ✓ python3: $(python3 --version 2>&1)"

# 2) 虚拟环境
if [ ! -d .venv-shot ]; then
  echo "  · 创建虚拟环境 .venv-shot …"
  python3 -m venv .venv-shot
else
  echo "  ✓ .venv-shot 已存在，复用"
fi

# 3) 依赖 —— Playwright 必须 < 1.51（新版删了 devtools 参数会崩），钉 1.48.0
echo "  · 安装 shot-scraper + playwright==1.48.0 …"
.venv-shot/bin/pip install -q --upgrade pip
.venv-shot/bin/pip install -q shot-scraper 'playwright==1.48.0'

# 4) 下载/校验无头浏览器
echo "  · 下载/校验无头浏览器（Chromium，首次约 170MB）…"
.venv-shot/bin/shot-scraper install

# 5) 校验
echo ""
echo "✓ 安装完成"
echo "  shot-scraper: $(.venv-shot/bin/shot-scraper --version 2>&1)"
echo "  playwright:   $(.venv-shot/bin/pip show playwright 2>/dev/null | awk '/^Version:/{print $2}')"
echo ""
echo "接下来可以："
echo "  # 渲染单张卡片"
echo "  .venv-shot/bin/shot-scraper vibe-card.html --width 1080 --height 1350 --retina --wait 2000 -o vibe-card.png"
echo "  # 启动网页工具（然后开 http://localhost:8765）"
echo "  cd card-tool && python3 server.py"
