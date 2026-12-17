#!/usr/bin/env bash
# Local, non-root, isolated replay of HRB Canonical CI. See hrb705/ci.md.
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")/.."
exec python3 -I -B scripts/hrb705/ci.py "$@"
