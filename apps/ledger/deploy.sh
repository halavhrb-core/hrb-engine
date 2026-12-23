#!/usr/bin/env bash
# hrb-ledger only. No DNS changes or releases of other products.
set -euo pipefail
[[ $# == 0 ]] || exit 2
cd "$(dirname "$0")/../.."
exec bash deploy/platforms/release.sh ledger hrb-ledger
