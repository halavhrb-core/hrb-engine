#!/bin/bash
set -Eeuo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 077
cd -- "$(dirname -- "$0")/../.."
exec python3 -I -B scripts/hrb705/live.py "$@"
