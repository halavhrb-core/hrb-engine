#!/usr/bin/env bash
set -euo pipefail

# ══════════════════════════════════════
# HRB Backup Restore Test
# Creates temp DB, restores, verifies tables
# ══════════════════════════════════════

BACKUP_FILE="${1:-}"
TEST_DB="hrb_restore_test_$(date +%s)"
EXPECTED_TABLES=12

if [ -z "$BACKUP_FILE" ]; then
    echo "Usage: $0 <backup_file.sql.gz>"
    exit 1
fi

if [ ! -f "$BACKUP_FILE" ]; then
    echo "FAILED: Backup file not found: $BACKUP_FILE"
    exit 1
fi

echo "═══ HRB Restore Test ═══"
echo "Backup: $BACKUP_FILE"
echo "Test DB: $TEST_DB"

# Create test database
docker exec hrb-postgres psql -U "${POSTGRES_USER:-hrb_prod}" -c "CREATE DATABASE ${TEST_DB};" 2>/dev/null

# Restore
gunzip -c "$BACKUP_FILE" | docker exec -i hrb-postgres psql -U "${POSTGRES_USER:-hrb_prod}" -d "$TEST_DB" 2>/dev/null

# Count public tables
TABLE_COUNT=$(docker exec hrb-postgres psql -U "${POSTGRES_USER:-hrb_prod}" -d "$TEST_DB" -t -c \
    "SELECT count(*) FROM pg_tables WHERE schemaname='public';" | tr -d ' ')

echo "Tables found: $TABLE_COUNT (expected: $EXPECTED_TABLES)"

if [ "$TABLE_COUNT" -eq "$EXPECTED_TABLES" ]; then
    echo "PASSED: All $EXPECTED_TABLES tables restored successfully."
    # Drop test DB on success
    docker exec hrb-postgres psql -U "${POSTGRES_USER:-hrb_prod}" -c "DROP DATABASE ${TEST_DB};" 2>/dev/null
    echo "Test database dropped."
else
    echo "FAILED: Expected $EXPECTED_TABLES tables, found $TABLE_COUNT"
    echo "Test database PRESERVED for analysis: $TEST_DB"
    echo "To inspect: docker exec hrb-postgres psql -U ${POSTGRES_USER:-hrb_prod} -d $TEST_DB"
    exit 1
fi
