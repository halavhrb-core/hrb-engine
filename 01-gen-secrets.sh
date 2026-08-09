#!/usr/bin/env bash
set -euo pipefail

# ══════════════════════════════════════
# HRB Secret Generation Script
# Generates .env with random secrets
# ══════════════════════════════════════

ENV_FILE="${1:-.env}"

if [ -f "$ENV_FILE" ]; then
    echo "WARNING: $ENV_FILE already exists."
    echo "To regenerate, remove it first: rm $ENV_FILE"
    exit 1
fi

gen_secret() {
    openssl rand -base64 "$1" | tr -d '\n/+=' | head -c "$1"
}

POSTGRES_PASSWORD=$(gen_secret 32)
REDIS_PASSWORD=$(gen_secret 32)
SECRET_KEY=$(gen_secret 64)
BASIC_AUTH_PASS=$(gen_secret 16)

# Generate bcrypt hash for Caddy basic auth
BASIC_AUTH_HASH=$(docker run --rm caddy:2-alpine caddy hash-password --plaintext "$BASIC_AUTH_PASS" 2>/dev/null || echo "GENERATE_MANUALLY")

cat > "$ENV_FILE" << ENVEOF
# HRB Production Environment — Generated $(date -u +%Y-%m-%dT%H:%M:%SZ)
# DO NOT COMMIT THIS FILE

# PostgreSQL
POSTGRES_DB=hrb
POSTGRES_USER=hrb_prod
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}

# Redis
REDIS_PASSWORD=${REDIS_PASSWORD}

# Application
SECRET_KEY=${SECRET_KEY}
ENVIRONMENT=production
ACCESS_TOKEN_EXPIRE_MINUTES=30

# Domain
HRB_DOMAIN=localhost

# Basic Auth for API access
BASIC_AUTH_USER=admin
BASIC_AUTH_HASH=${BASIC_AUTH_HASH}

# Integration flags (all disabled)
ZATCA_ENABLED=false
GOV_INTEGRATION_ENABLED=false
ALLOW_REAL_CUSTOMERS=false
ENVEOF

chmod 600 "$ENV_FILE"
echo "═══ Secrets generated ═══"
echo "File: $ENV_FILE (permissions: 600)"
echo ""
echo "Basic Auth credentials for API access:"
echo "  User: admin"
echo "  Pass: $BASIC_AUTH_PASS"
echo ""
echo "SAVE THESE CREDENTIALS SECURELY. They will not be shown again."
