#!/usr/bin/env bash
set -euo pipefail
root=$(cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
runtime="$root/.runtime"
mkdir -p "$runtime"
exec 9>"$runtime/install.lock"
flock -n 9 || { echo "An install is already running."; exit 1; }
for program in node npm python3 curl git tar; do
  command -v "$program" >/dev/null || { echo "Missing $program. See the QUICK GUIDE."; exit 1; }
done
node -e 'if (+process.versions.node.split(".")[0] < 18) process.exit(1)' || { echo "Use Node 18 or newer."; exit 1; }
(cd web && npm ci --include=dev --no-audit --no-fund && npm run build)
if curl -fsS --max-time 4 http://localhost:11434/api/version >/dev/null; then
  echo "Using the running Ollama."
elif [[ ! -x "$runtime/ollama/bin/ollama" ]]; then
  command -v zstd >/dev/null || { echo "This download needs zstd."; exit 1; }
  [[ $(uname -m) == x86_64 ]] || { echo "The standalone installer needs x86-64 Linux."; exit 1; }
  tmp=$(mktemp -d "$runtime/ollama-install.XXXXXX")
  trap 'rm -rf -- "$tmp"' EXIT
  curl -fL --retry 3 -o "$tmp/package.zst" https://github.com/ollama/ollama/releases/download/v0.40.19/ollama-linux-amd64.tar.zst
  mkdir "$tmp/unpacked"
  tar --zstd -xf "$tmp/package.zst" -C "$tmp/unpacked"
  mv "$tmp/unpacked" "$runtime/ollama"
fi
if curl -fsS --max-time 4 http://localhost:8080/asr/models >/dev/null; then
  echo "Using the running Vui."
else
  if [[ ! -d "$runtime/vui/.git" ]]; then
    git clone https://github.com/fluxions-ai/vui.git "$runtime/vui"
    git -C "$runtime/vui" checkout --detach 9dbd98db155e4c2f4116f7cd2898e82314b610c5
  fi
  # Small fixes for two Vui bugs that made Nora go deaf or silent. See patches/README.md.
  for patch in "$root"/patches/*.patch; do
    if git -C "$runtime/vui" apply --reverse --check "$patch" 2>/dev/null; then
      continue
    fi
    git -C "$runtime/vui" apply "$patch"
    echo "Applied $(basename "$patch")"
  done
  if ! command -v uv >/dev/null; then
    if [[ ! -x "$runtime/tools/uv" ]]; then
      curl -fsSL --retry 3 -o "$runtime/uv-install.sh" https://astral.sh/uv/install.sh
      UV_UNMANAGED_INSTALL="$runtime/tools" sh "$runtime/uv-install.sh"
    fi
    export PATH="$runtime/tools:$PATH"
  fi
  export UV_TORCH_BACKEND=auto VUI_FFMPEG_DIR="$runtime/ffmpeg"
  (cd "$runtime/vui" && uv sync --locked --extra server)
  check='import vui.ffmpeg_libs as libs; raise SystemExit(libs.selftest())'
  if ! "$runtime/vui/.venv/bin/python" -c "$check"; then
    mkdir -p "$VUI_FFMPEG_DIR"
    curl -fL --retry 3 -o "$runtime/ffmpeg.tar.xz" https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-n8.1-latest-linux64-lgpl-shared-8.1.tar.xz
    tar -xJf "$runtime/ffmpeg.tar.xz" --strip-components=1 -C "$VUI_FFMPEG_DIR"
    rm -- "$runtime/ffmpeg.tar.xz"
    "$runtime/vui/.venv/bin/python" -c "$check"
  fi
fi
echo "Install complete. Run ./scripts/start.sh"
