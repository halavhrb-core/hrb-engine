#!/usr/bin/env bash
# Default action is a local, non-mutating plan. No Git fetch, cloud CI or registration.
set -Eeuo pipefail
umask 077
cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
if [[ $# -eq 0 ]]; then set -- --dry-run; fi
if [[ "$1" != --dry-run ]]; then
    export PATH=/usr/local/sbin:/usr/local/bin:/usr/lib/postgresql/16/bin:/usr/sbin:/usr/bin:/sbin:/bin
    [[ $EUID == 0 ]] || { echo 'HRB705_ROOT_REQUIRED' >&2; exit 77; }
    exec env -i PATH="$PATH" LC_ALL=C.UTF-8 HOME=/root python3 -IB scripts/hrb705/activate.py "$@"
fi
exec python3 -IB scripts/hrb705/activate.py "$@"
