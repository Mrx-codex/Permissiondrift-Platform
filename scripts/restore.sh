#!/usr/bin/env bash
set -euo pipefail

BACKUP_FILE="${1:-}"
if [[ -z "$BACKUP_FILE" || ! -f "$BACKUP_FILE" ]]; then
  echo "Usage: ./scripts/restore.sh <path-to-backup.sql.gz>" >&2
  exit 1
fi
: "${DATABASE_URL:?DATABASE_URL must be set}"

gunzip -c "$BACKUP_FILE" | psql "$DATABASE_URL"
echo "Database restored from: $BACKUP_FILE"
