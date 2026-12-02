#!/usr/bin/env bash
set -euo pipefail
root=$(cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
./scripts/stop.sh
rm -rf -- "$root/web/node_modules" "$root/web/dist" "$root/.runtime/ollama" "$root/.runtime/vui" "$root/.runtime/ffmpeg" "$root/.runtime/tools"
echo "Uninstalled Hey Nora. Your characters, settings, logs and downloaded model caches are kept."
