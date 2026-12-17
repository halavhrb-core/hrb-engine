#!/usr/bin/env bash
set -euo pipefail
umask 077
exec /usr/bin/python3 -IB "$(dirname -- "$(realpath -- "$0")")/origin.py" "$@"
