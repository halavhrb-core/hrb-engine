#!/usr/bin/env bash
# HRB Bootstrap — أمر واحد، لا تعديل يدوي
set -euo pipefail

HRB_ROOT="${HRB_ROOT:-/opt/hrb}"
HRB_DOMAIN="${HRB_DOMAIN:-hrb.local}"
HRB_EMAIL="${HRB_EMAIL:-admin@${HRB_DOMAIN}}"

log() { printf "\033[1;32m[HRB]\033[0m %s\n" "$*"; }
err() { printf "\033[1;31m[HRB]\033[0m %s\n" "$*" >&2; }

require() { command -v "$1" >/dev/null 2>&1 || { err "missing: $1"; exit 1; }; }
require docker
require openssl
require curl
docker compose version >/dev/null 2>&1 || { err "docker compose v2 required"; exit 1; }

log "ROOT=$HRB_ROOT  DOMAIN=$HRB_DOMAIN"
sudo mkdir -p "$HRB_ROOT"
sudo chown -R "$(id -u):$(id -g)" "$HRB_ROOT"

# Copy this directory's tree to HRB_ROOT (idempotent)
SRC="$(cd "$(dirname "$0")" && pwd)"
rsync -a --delete --exclude='secrets' --exclude='data' --exclude='.git' "$SRC/" "$HRB_ROOT/"
cd "$HRB_ROOT"

mkdir -p secrets data/postgres data/nats data/openbao data/caddy data/arrow

gen_secret() {
  local name="$1" len="${2:-48}"
  local f="secrets/${name}"
  if [[ ! -s "$f" ]]; then
    openssl rand -base64 "$len" | tr -d '\n=+/' | cut -c1-"$len" > "$f"
    chmod 600 "$f"
    log "generated secret: $name"
  fi
}

gen_secret postgres_password 40
gen_secret nats_password 40
gen_secret kernel_jwt_signing_key 64
gen_secret openbao_root_token 48
gen_secret openbao_unseal_key 48
gen_secret ops_room_admin_password 32
gen_secret grpc_mtls_ca_password 40
gen_secret arrow_token 48

# .env (compose reads it)
cat > .env <<EOF
HRB_DOMAIN=${HRB_DOMAIN}
HRB_EMAIL=${HRB_EMAIL}
COMPOSE_PROJECT_NAME=hrb
POSTGRES_PASSWORD_FILE=/run/secrets/postgres_password
NATS_PASSWORD_FILE=/run/secrets/nats_password
KERNEL_JWT_FILE=/run/secrets/kernel_jwt_signing_key
OPENBAO_ROOT_TOKEN_FILE=/run/secrets/openbao_root_token
OPENBAO_UNSEAL_FILE=/run/secrets/openbao_unseal_key
OPS_ROOM_ADMIN_PASSWORD_FILE=/run/secrets/ops_room_admin_password
ARROW_TOKEN_FILE=/run/secrets/arrow_token
EOF
chmod 640 .env

# mTLS CA for the gRPC bridge (self-signed, internal only)
if [[ ! -s secrets/grpc_ca.crt ]]; then
  log "generating mTLS CA for gRPC bridge"
  openssl genrsa -out secrets/grpc_ca.key 4096 >/dev/null 2>&1
  openssl req -x509 -new -nodes -key secrets/grpc_ca.key -sha256 -days 3650 \
    -subj "/CN=hrb-grpc-ca" -out secrets/grpc_ca.crt >/dev/null 2>&1
  for svc in kernel ops_room grpc_bridge; do
    openssl genrsa -out "secrets/${svc}.key" 2048 >/dev/null 2>&1
    openssl req -new -key "secrets/${svc}.key" -subj "/CN=${svc}" \
      -out "secrets/${svc}.csr" >/dev/null 2>&1
    cat > "secrets/${svc}.ext" <<EXT
subjectAltName=DNS:${svc},DNS:localhost,IP:127.0.0.1
EXT
    openssl x509 -req -in "secrets/${svc}.csr" -CA secrets/grpc_ca.crt \
      -CAkey secrets/grpc_ca.key -CAcreateserial -out "secrets/${svc}.crt" \
      -days 825 -sha256 -extfile "secrets/${svc}.ext" >/dev/null 2>&1
    rm -f "secrets/${svc}.csr" "secrets/${svc}.ext"
  done
  chmod 600 secrets/*.key secrets/*.crt
fi

log "building images"
docker compose build --pull

log "starting layer 1 (data)"
docker compose up -d postgres nats openbao
sleep 8

log "initializing OpenBao (idempotent)"
docker compose run --rm openbao_init

log "starting bridges + kernel + ops_room + caddy"
docker compose up -d

log "waiting for health"
for i in $(seq 1 30); do
  if curl -fsk "https://${HRB_DOMAIN}/healthz" >/dev/null 2>&1 \
     || curl -fs "http://localhost:8080/healthz" >/dev/null 2>&1; then
    log "✅ HRB is up"
    docker compose ps
    exit 0
  fi
  sleep 2
done
err "services started but health endpoint not reachable yet — check 'docker compose logs'"
docker compose ps
exit 1
