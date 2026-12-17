#!/bin/bash
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
umask 077
exec /usr/bin/python3 -I "$(dirname "$(realpath "$0")")/resources.py" "$@"
