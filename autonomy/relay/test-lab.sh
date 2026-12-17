#!/bin/bash
# Disposable loopback cluster initialized by the operator's test harness only.
set -euo pipefail
test "$DATABASE_URL" = postgresql://agent@127.0.0.1:54923/hrb_guard_test
test "$PGHOST" = 127.0.0.1 && test "$PGDATABASE" = hrb_guard_test && test "$PGPORT" = 54923
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS
src="$(cd "$(dirname "$0")" && pwd)"
psql -Xq -v ON_ERROR_STOP=1 -f "$src/install.sql" >&2
for name in a b;do
 psql -Xq -v ON_ERROR_STOP=1 -c "create role relay_out_$name login noinherit; create role relay_in_$name login noinherit"
 psql -Xq -v ON_ERROR_STOP=1 -v tenant=lab-$name -v sender=relay_out_$name -v receiver=relay_in_$name -f "$src/bind.sql" >&2
done
node --test --test-reporter=tap "$src/relay.test.mjs"
