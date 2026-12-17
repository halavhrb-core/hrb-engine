#!/bin/bash
# No installation or change to the pinned systemd service.
set -euo pipefail
umask 077
test "$#" = 2 || { echo 'usage: bash serve-lab.sh BUILD_DIRECTORY MODEL_DIRECTORY' >&2; exit 64; }
model=$(realpath -- "$2/Qwen3-1.7B-Q4_K_M.gguf")
model_sha=d2387ca2dbfee2ffabce7120d3770dadca0b293052bc2f0e138fdc940d9bc7b5
[[ "$(sha256sum < "$model" | cut -d ' ' -f1)" = "$model_sha" ]] || exit 65
cd -- "$1"
test -f SHA256SUMS && test -x lab/bin/llama-server || exit 66
grep -Eq '^[0-9a-f]{64}  lab/bin/llama-server$' SHA256SUMS && test "$(wc -l <SHA256SUMS)" = 1 || exit 65
sha256sum -c SHA256SUMS
server=lab/bin/llama-server
mkdir -p home cache tmp
exec env -i HOME="$PWD/home" XDG_CACHE_HOME="$PWD/cache" HF_HOME="$PWD/cache" TMPDIR="$PWD/tmp" \
  LC_ALL="C.UTF-8" PATH="/usr/bin:/bin" OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=1 HF_HUB_OFFLINE=1 \
  "$PWD/$server" -m "$model" --host 127.0.0.1 --port 18121 -c 2048 -t 2 -tb 2 -np 1 \
  --alias hrb-local-coordinator --jinja --reasoning off --offline --no-ui --no-ui-mcp-proxy --no-slots \
  --cache-ram 0 --no-cache-prompt --no-cache-idle-slots --threads-http 2 \
  >> lab-server.log 2>&1
