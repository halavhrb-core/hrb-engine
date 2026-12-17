#!/bin/sh
# Install only the two artifacts pinned in docs/operations/evidence/COORDINATOR_CONTINUATION_20261010.json.
set -eu
umask 077
if [ "$#" -ne 3 ]; then
  echo "usage: sh install-model.sh --check|--install /path/to/llama-server /path/to/Qwen3-1.7B-Q4_K_M.gguf" >&2
  exit 64
fi
case "$1" in
 --check|--install) ;;
 *) exit 64 ;;
esac
unit=hrb-local-inference.service
here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
template="$here/../../ops/systemd/$unit"
prefix=/opt/hrb-local-inference
server=c8d4644d98e8420caf6a66c86b77d5ffaf0da673c4ffe0ffe43051ea04e2ffd3
model=d2387ca2dbfee2ffabce7120d3770dadca0b293052bc2f0e138fdc940d9bc7b5
verify() {
  if ! [ -f "$1" ] || [ -L "$1" ]; then printf 'MISSING_OR_LINK %s\n' "$1" >&2; exit 66; fi
  actual=$(sha256sum <"$1" | cut -d ' ' -f 1)
  if [ "$actual" != "$2" ]; then printf 'HASH_MISMATCH %s\n' "$1" >&2; exit 65; fi
}
verify "$template" 6e49b210a72b835be0f2f4b6aef793f0ee94570c892181180a767f27c21e9bd3
verify "$2" "$server"
verify "$3" "$model"
group=$(id -gn nobody)
case "$group" in nobody|nogroup) ;; *) echo UNKNOWN_UNPRIVILEGED_GROUP >&2; exit 65 ;; esac
if [ "$1" = "--check" ]; then echo "CHECKSUMS_MATCH"; exit 0; fi
[ "$(id -u)" = 0 ] && [ -d /run/systemd/system ] || { echo SYSTEM_MANAGER_REQUIRED >&2; exit 69; }
command -v node >/dev/null
install -d -m 0755 "$prefix/bin" "$prefix/models"
scratch=$(mktemp -d "$prefix/.install.XXXXXXXX")
trap 'rm -f -- "$scratch/$unit" "$scratch/server" "$scratch/model"; rmdir -- "$scratch"' EXIT
install -m 0755 -- "$2" "$scratch/server"
install -m 0644 -- "$3" "$scratch/model"
verify "$scratch/server" "$server"
verify "$scratch/model" "$model"
sed "s/^Group=nobody$/Group=$group/" "$template" >"$scratch/$unit"
mv -fT "$scratch/server" "$prefix/bin/llama-server"
mv -fT "$scratch/model" "$prefix/models/Qwen3-1.7B-Q4_K_M.gguf"
systemd-analyze verify "$scratch/$unit"
install -m 0644 "$scratch/$unit" "/etc/systemd/system/$unit"
systemctl daemon-reload
systemctl enable "$unit"
systemctl restart "$unit"
exec_check=0
for attempt in $(seq 1 60); do
  if curl --noproxy '*' -fsS --max-time 2 http://127.0.0.1:18121/health >/dev/null 2>&1; then
    exec_check=1
    break
  fi
  sleep 1
done
if [ "$exec_check" != 1 ]; then echo MODEL_UNAVAILABLE >&2; exit 69; fi
node "$here/probe-model.mjs"
