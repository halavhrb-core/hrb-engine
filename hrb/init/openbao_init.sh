#!/bin/sh
# Idempotent OpenBao initialization for HRB
set -eu

apk add --no-cache jq curl >/dev/null 2>&1 || true

BAO_ADDR="${BAO_ADDR:-http://openbao:8200}"
SECRETS=/secrets
INIT_FILE="$SECRETS/openbao_init.json"

status_json="$(curl -sf "$BAO_ADDR/v1/sys/health?standbyok=true&sealedcode=200&uninitcode=200" || echo '{}')"
initialized="$(echo "$status_json" | jq -r '.initialized // false')"

if [ "$initialized" = "false" ]; then
  echo "[init] initializing OpenBao..."
  resp="$(curl -sf -X POST "$BAO_ADDR/v1/sys/init" \
    -d '{"secret_shares":1,"secret_threshold":1}')"
  echo "$resp" > "$INIT_FILE"
  chmod 600 "$INIT_FILE"
  echo "$resp" | jq -r '.root_token'    > "$SECRETS/openbao_root_token"
  echo "$resp" | jq -r '.keys_base64[0]' > "$SECRETS/openbao_unseal_key"
  chmod 600 "$SECRETS/openbao_root_token" "$SECRETS/openbao_unseal_key"
fi

UNSEAL_KEY="$(cat "$SECRETS/openbao_unseal_key")"
ROOT_TOKEN="$(cat "$SECRETS/openbao_root_token")"

sealed="$(curl -sf "$BAO_ADDR/v1/sys/seal-status" | jq -r '.sealed')"
if [ "$sealed" = "true" ]; then
  echo "[init] unsealing..."
  curl -sf -X POST "$BAO_ADDR/v1/sys/unseal" \
    -d "{\"key\":\"$UNSEAL_KEY\"}" >/dev/null
fi

H() { curl -sf -H "X-Vault-Token: $ROOT_TOKEN" "$@"; }

# Enable KV v2 if missing
H "$BAO_ADDR/v1/sys/mounts" | jq -e '."hrb/"' >/dev/null 2>&1 || \
  H -X POST "$BAO_ADDR/v1/sys/mounts/hrb" \
    -d '{"type":"kv","options":{"version":"2"}}' >/dev/null

# Seed kernel secrets (one-shot)
PG_PW="$(cat $SECRETS/postgres_password)"
JWT_KEY="$(cat $SECRETS/kernel_jwt_signing_key)"
NATS_PW="$(cat $SECRETS/nats_password)"

H -X POST "$BAO_ADDR/v1/hrb/data/kernel/db" \
  -d "$(jq -n --arg p "$PG_PW" \
        '{data:{dsn:("postgresql://hrb:" + $p + "@postgres:5432/hrb_kernel?sslmode=disable")}}')" >/dev/null

H -X POST "$BAO_ADDR/v1/hrb/data/kernel/jwt" \
  -d "$(jq -n --arg k "$JWT_KEY" '{data:{signing_key:$k}}')" >/dev/null

H -X POST "$BAO_ADDR/v1/hrb/data/bridges/nats" \
  -d "$(jq -n --arg u "hrb" --arg p "$NATS_PW" '{data:{user:$u,password:$p}}')" >/dev/null

# Materialize postgres DSN as a Docker secret file (so compose can mount it)
printf 'postgresql://hrb:%s@postgres:5432/hrb_kernel?sslmode=disable' "$PG_PW" \
  > "$SECRETS/postgres_dsn"
chmod 600 "$SECRETS/postgres_dsn"

echo "[init] OpenBao ready"
