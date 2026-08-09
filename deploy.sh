#!/usr/bin/env bash
set -euo pipefail

# ══════════════════════════════════════
# HRB Deployment Script
# Safe rollback via Docker image tagging
# ══════════════════════════════════════

COMPOSE_FILE="docker-compose.prod.yml"
APP_IMAGE="hrb-app"
HEALTH_URL="http://127.0.0.1:8000/health"
MAX_WAIT=60

echo "═══ HRB Deployment ═══"
echo "Time: $(date -u +%Y-%m-%dT%H:%M:%SZ)"

# --- Pre-flight checks ---
if [ ! -f .env ]; then
    echo "BLOCKED: .env not found. Run 01-gen-secrets.sh first."
    exit 1
fi

if [ ! -f "$COMPOSE_FILE" ]; then
    echo "BLOCKED: $COMPOSE_FILE not found."
    exit 1
fi

# --- Tag current image as rollback target ---
PREV_TAG="hrb-app:rollback-$(date +%s)"
if docker image inspect "$APP_IMAGE:latest" &>/dev/null; then
    docker tag "$APP_IMAGE:latest" "$PREV_TAG"
    echo "Previous image tagged: $PREV_TAG"
else
    PREV_TAG=""
    echo "No previous image found (first deployment)"
fi

# --- Build new image ---
echo "Building new image..."
docker compose -f "$COMPOSE_FILE" build app

# --- Start/update services ---
echo "Starting services..."
docker compose -f "$COMPOSE_FILE" up -d

# --- Wait for health ---
echo "Waiting for health check..."
ELAPSED=0
while [ $ELAPSED -lt $MAX_WAIT ]; do
    HTTP_CODE=$(docker exec hrb-app python -c "
import urllib.request
try:
    r = urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)
    print(r.status)
except:
    print(0)
" 2>/dev/null || echo "0")

    if [ "$HTTP_CODE" = "200" ]; then
        echo "Health check passed (HTTP 200)"
        echo "═══ Deployment successful ═══"
        exit 0
    fi

    sleep 3
    ELAPSED=$((ELAPSED + 3))
    echo "  Waiting... (${ELAPSED}s / ${MAX_WAIT}s)"
done

# --- Rollback on failure ---
echo "FAILED: Health check did not pass within ${MAX_WAIT}s"

if [ -n "$PREV_TAG" ]; then
    echo "Rolling back to: $PREV_TAG"
    docker tag "$PREV_TAG" "$APP_IMAGE:latest"
    docker compose -f "$COMPOSE_FILE" up -d app
    echo "Rollback complete. Previous version restored."
else
    echo "No previous image to rollback to. Manual intervention required."
fi

exit 1
