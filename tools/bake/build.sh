#!/bin/sh
set -e
cd "$(dirname "$0")/../.."
command -v uv >/dev/null || { curl -LsSf https://astral.sh/uv/install.sh | sh >/dev/null 2>&1; export PATH="$HOME/.local/bin:$PATH"; }
node tools/bake/export.ts
if [ -n "$BLENDER" ]; then
  "$BLENDER" -b --factory-startup --python-exit-code 1 -P tools/bake/bake.py -- "${1:-128}"
else
  uv run -q --python 3.11 --with 'bpy==4.5.*' --with numpy python tools/bake/bake.py -- "${1:-128}"
fi
uv run -q --with numpy --with scipy --with pillow python tools/bake/encode.py
