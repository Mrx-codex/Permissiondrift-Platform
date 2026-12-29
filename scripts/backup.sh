#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/permissiondrift_${TIMESTAMP}.sql.gz"

mkdir -p "$BACKUP_DIR"
: "${DATABASE_URL:?DATABASE_URL must be set}"

pg_dump --no-owner --no-privileges "$DATABASE_URL" | gzip > "$OUT_FILE"
echo "Backup created: $OUT_FILE"
