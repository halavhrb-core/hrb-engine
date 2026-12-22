#!/usr/bin/env bash
# hrb-sawti only. No DNS changes or releases of other products.
set -euo pipefail
[[ $# == 0 ]] || exit 2
cd "$(dirname "$0")/../.."
exec bash deploy/platforms/release.sh sawti hrb-sawti
