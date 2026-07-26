#!/usr/bin/env bash
set -euo pipefail

# ══════════════════════════════════════
# HRB Database Backup Script
# ══════════════════════════════════════

BACKUP_DIR="${BACKUP_DIR:-/opt/hrb/backups}"
MIN_SIZE_KB=10
TIMESTAMP=$(date -u +%Y%m%d_%H%M%S)
BACKUP_FILE="${BACKUP_DIR}/hrb_backup_${TIMESTAMP}.sql.gz"

echo "═══ HRB Backup ═══"
echo "Time: $(date -u +%Y-%m-%dT%H:%M:%SZ)"

# Create backup directory
mkdir -p "$BACKUP_DIR"

# Run pg_dump inside the postgres container
docker exec hrb-postgres pg_dump \
    -U "${POSTGRES_USER:-hrb_prod}" \
    -d "${POSTGRES_DB:-hrb}" \
    --no-password \
    --clean \
    --if-exists \
    | gzip > "$BACKUP_FILE"

# Verify file size
FILE_SIZE_KB=$(du -k "$BACKUP_FILE" | cut -f1)
if [ "$FILE_SIZE_KB" -lt "$MIN_SIZE_KB" ]; then
    echo "FAILED: Backup file suspiciously small (${FILE_SIZE_KB}KB < ${MIN_SIZE_KB}KB minimum)"
    echo "File kept for inspection: $BACKUP_FILE"
    exit 1
fi

# Set secure permissions
chmod 600 "$BACKUP_FILE"

# Calculate checksum
SHA256=$(sha256sum "$BACKUP_FILE" | cut -d' ' -f1)

echo "Backup complete:"
echo "  File: $BACKUP_FILE"
echo "  Size: ${FILE_SIZE_KB}KB"
echo "  SHA-256: $SHA256"
echo ""
echo "# Retention policy (DISABLED by default):"
echo "# To enable, run manually with explicit confirmation:"
echo "#   find $BACKUP_DIR -name 'hrb_backup_*.sql.gz' -mtime +30 -print"
echo "#   (review list, then delete individually)"
