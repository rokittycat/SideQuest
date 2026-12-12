#!/usr/bin/env bash
# Screenshot a URL at iPhone size (390 x 844) inside a 390 px iframe: headless Chrome can't make a window that narrow.
# Usage: scripts/shot.sh <url> <out.png> [budget-ms]
set -e
url="$1"; out="$2"; budget="${3:-8000}"
wrap="$(dirname "$out")/.shot-wrap.html"
printf '<html><body style="margin:0;background:#777"><iframe src="%s" style="border:0;width:390px;height:844px;display:block"></iframe></body></html>' "$url" > "$wrap"
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars \
  --window-size=600,844 --force-device-scale-factor=2 --virtual-time-budget="$budget" --screenshot="$out" "file:///$(cd "$(dirname "$wrap")" && pwd -W)/.shot-wrap.html" 2>/dev/null
echo "$out"
