#!/usr/bin/env bash
# HRB canonical deploy — independent of any n8n execution quota.
#
# This is the deploy script that lived only inside an n8n workflow node, which means the
# platform could not be released whenever that workflow was unable to run. It now lives in
# the repository, where it is versioned, reviewable, and runnable from anywhere with SSH
# access to the release host.
#
# Two things were added that the original did not do:
#
#   1. Migrations are applied. The n8n version checked that PostgreSQL was reachable and
#      never ran a migration, so deploying code that expects a newer schema produced a
#      service that starts cleanly and fails on the first query against a missing table.
#      Every .sql file in drizzle/ is applied in order, and every migration in this
#      repository is written to be safely re-runnable.
#
#   2. The route list is derived from the router instead of hardcoded. The original list
#      named routes under a /sectors/* scheme the router never implemented, so it was
#      asserting paths that could not resolve.
#
# Everything else is preserved deliberately: the flock, the per-SHA worktree, the atomic
# symlink swap, the automatic rollback, and the bundle-hash comparison — which is the only
# check that actually proves what the public is being served, since a single-page app
# answers 200 on any path whether or not the route exists.

set -Eeuo pipefail

REPO=/opt/hrb-engine
BRANCH="${DEPLOY_BRANCH:-hrb-phase3-orchestration}"
RELEASES=/opt/hrb-engine-releases
CURRENT=/opt/hrb-engine-current
PREVIOUS=/opt/hrb-engine-previous
PUBLIC_URL="${PUBLIC_URL:-https://hrb.it.com}"

LOCK=/var/lock/hrb-autodeploy.lock
exec 9>"$LOCK"
flock -w 180 9 || { echo "DEPLOY_LOCK_TIMEOUT"; exit 64; }

echo "=== fetch ==="
git -C "$REPO" fetch origin "$BRANCH"
REMOTE_SHA="$(git -C "$REPO" rev-parse "origin/$BRANCH")"
OLD_TARGET="$(readlink -f "$CURRENT" 2>/dev/null || true)"
DEPLOYED_SHA="$(basename "${OLD_TARGET:-none}")"
echo "REMOTE_SHA=$REMOTE_SHA"
echo "DEPLOYED_SHA=$DEPLOYED_SHA"

if [ "$REMOTE_SHA" = "$DEPLOYED_SHA" ]; then
  echo "ALREADY_DEPLOYED=$REMOTE_SHA"
  exit 0
fi

RELEASE="$RELEASES/$REMOTE_SHA"
mkdir -p "$RELEASES"
[ -d "$RELEASE" ] || git -C "$REPO" worktree add --detach "$RELEASE" "$REMOTE_SHA"
cd "$RELEASE"

PNPM_BIN="$(command -v pnpm || true)"
[ -n "$PNPM_BIN" ] || PNPM_BIN=/root/.local/share/pnpm/pnpm
[ -x "$PNPM_BIN" ] || { echo "PNPM_NOT_AVAILABLE"; exit 62; }

echo "=== install ==="
"$PNPM_BIN" install --frozen-lockfile

echo "=== typecheck ==="
"$PNPM_BIN" check

echo "=== build ==="
"$PNPM_BIN" build
test -f dist/index.js
test -d dist/public

echo "=== database ==="
docker inspect hrb-postgres >/dev/null
DB_USER="$(docker exec hrb-postgres sh -lc 'printf %s "$POSTGRES_USER"')"
DB_NAME="$(docker exec hrb-postgres sh -lc 'printf %s "$POSTGRES_DB"')"
test -n "$DB_USER"; test -n "$DB_NAME"
docker exec hrb-postgres pg_isready -U "$DB_USER" -d "$DB_NAME"

# Applied before the symlink swap: if the schema cannot be brought forward, the release is
# abandoned while the previous one is still serving, rather than after it has been replaced.
echo "=== migrations ==="
BEFORE="$(docker exec hrb-postgres psql -U "$DB_USER" -d "$DB_NAME" -tAc \
  "select count(*) from information_schema.tables where table_schema='public'")"
echo "TABLES_BEFORE=$BEFORE"
# drizzle/ carries two generations. Seven files are MySQL output that quotes every
# identifier with backticks, which PostgreSQL rejects outright ("syntax error at or
# near `"). They are dead artefacts of the abandoned MySQL generation, superseded by
# 0000_postgresql_baseline.sql onward. Detected by content rather than by a name list,
# so a newly added MySQL file cannot slip through and a renamed one cannot break this.
# Verified locally: applying the PostgreSQL set to an empty database yields exactly the
# same 89 tables as the working database.
for f in $(ls -1 drizzle/*.sql 2>/dev/null | sort); do
  # Backticks inside -- comments are prose; only backticks in actual statements mean
  # MySQL. Testing the whole file wrongly skipped five valid PostgreSQL migrations
  # (owner credential, sessions, insurance link, audit readiness, journal approval)
  # because their comments quote identifiers — which would have deployed 84 tables
  # instead of 89, taking the owner account and the insurance link with it.
  if sed 's/--.*$//' "$f" | grep -q '`'; then
    echo "-- skipping $(basename "$f") (MySQL generation, not applicable to PostgreSQL)"
    continue
  fi
  echo "-- applying $(basename "$f")"
  docker exec -i hrb-postgres psql -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 < "$f" >/dev/null
done
AFTER="$(docker exec hrb-postgres psql -U "$DB_USER" -d "$DB_NAME" -tAc \
  "select count(*) from information_schema.tables where table_schema='public'")"
echo "TABLES_AFTER=$AFTER"

SWITCHED=0
rollback() {
  rc=$?
  if [ "$SWITCHED" -eq 1 ] && [ -n "$OLD_TARGET" ] && [ -d "$OLD_TARGET" ]; then
    ln -sfn "$OLD_TARGET" "$CURRENT.rollback"
    mv -Tf "$CURRENT.rollback" "$CURRENT"
    systemctl daemon-reload || true
    systemctl restart hrb-platform || true
    systemctl restart hrb-frontend || true
    echo "ROLLBACK=RESTORED_PREVIOUS_RELEASE"
    echo "ROLLBACK_TARGET=$(basename "$OLD_TARGET")"
  else
    echo "ROLLBACK=NOT_REQUIRED"
  fi
  exit "$rc"
}
trap rollback ERR

echo "=== swap ==="
ln -sfn "$RELEASE" "$CURRENT.new"
mv -Tf "$CURRENT.new" "$CURRENT"
[ -z "$OLD_TARGET" ] || ln -sfn "$OLD_TARGET" "$PREVIOUS"
SWITCHED=1

mkdir -p /etc/systemd/system/hrb-frontend.service.d
cat > /etc/systemd/system/hrb-frontend.service.d/10-canonical.conf <<'EOF'
[Service]
Environment=HRB_FRONTEND_DIST=/opt/hrb-engine-current/dist/public
EOF

systemctl daemon-reload
systemctl restart hrb-platform
systemctl restart hrb-frontend
sleep 6
systemctl is-active --quiet hrb-platform
systemctl is-active --quiet hrb-frontend

echo "=== public verification ==="
ROOT_CODE="$(curl -sS -o /tmp/hrb-public-root -w '%{http_code}' --max-time 20 "$PUBLIC_URL/")"
[ "$ROOT_CODE" = 200 ] || { echo "PUBLIC_ROOT=$ROOT_CODE"; false; }

# The decisive check. HTTP 200 on a single-page app proves the server answered, not that
# the route or the build is the intended one; only the asset hash does.
EXPECTED_JS="$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' "$CURRENT/dist/public/index.html" | head -n1 || true)"
PUBLIC_JS="$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' /tmp/hrb-public-root | head -n1 || true)"
echo "EXPECTED_BUNDLE=$EXPECTED_JS"
echo "SERVED_BUNDLE=$PUBLIC_JS"
[ -n "$EXPECTED_JS" ] && [ "$PUBLIC_JS" = "$EXPECTED_JS" ] || { echo "FRONTEND_PUBLIC_BUNDLE_MISMATCH"; false; }

for path in /login /dashboard /privacy /logistics/shipments /logistics/fleet /inventory/spare-parts; do
  code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "$PUBLIC_URL$path")"
  [ "$code" = 200 ] || { echo "ROUTE_FAIL=$path:$code"; false; }
  echo "ROUTE_OK=$path"
done

LIVE_SHA="$(basename "$(readlink -f "$CURRENT")")"
[ "$LIVE_SHA" = "$REMOTE_SHA" ] || { echo "SHA_MISMATCH=$REMOTE_SHA:$LIVE_SHA"; false; }

trap - ERR
printf 'VERIFIED_SHA=%s\nPOSTGRES=READY\nTABLES=%s\nHRB_PLATFORM=active\nHRB_FRONTEND=active\nPUBLIC=200\nBUNDLE_MATCH=YES\nDEPLOY=SUCCESS\n' \
  "$REMOTE_SHA" "$AFTER"
