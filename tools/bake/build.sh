#!/bin/sh
set -e
cd "$(dirname "$0")/../.."
command -v uv >/dev/null || { echo "Install uv first: https://docs.astral.sh/uv/" >&2; exit 1; }
node tools/bake/export.ts
if [ -n "$BLENDER" ]; then
  "$BLENDER" -b --factory-startup --python-exit-code 1 -P tools/bake/bake.py -- "${1:-128}"
else
  uv run -q --python 3.11 --with 'bpy==4.5.*' --with numpy python tools/bake/bake.py -- "${1:-128}"
fi
uv run -q --with numpy --with scipy --with pillow python tools/bake/encode.py
