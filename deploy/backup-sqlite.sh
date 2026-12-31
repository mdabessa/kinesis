#!/usr/bin/env bash
set -euo pipefail

# Online WAL-safe SQLite snapshot + portable JSON export backup for Kinesis.
# Designed for cron on the Oracle Cloud VPS (e.g., 0 3 * * *).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-${SCRIPT_DIR}/docker-compose.prod.yml}"
SERVICE_NAME="${SERVICE_NAME:-kinesis}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/kinesis}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
HEALTH_BASE_URL="${HEALTH_BASE_URL:-http://127.0.0.1:8000}"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TMP_REMOTE="/tmp/kinesis-backup-${TIMESTAMP}.db"
DB_OUT="${BACKUP_DIR}/kinesis-db-${TIMESTAMP}.sqlite.gz"
JSON_OUT="${BACKUP_DIR}/kinesis-export-${TIMESTAMP}.json.gz"

mkdir -p "${BACKUP_DIR}"

cleanup_remote() {
  docker compose -f "${COMPOSE_FILE}" exec -T "${SERVICE_NAME}" \
    rm -f "${TMP_REMOTE}" >/dev/null 2>&1 || true
}
trap cleanup_remote EXIT

echo "==> Creating WAL-safe SQLite snapshot via sqlite3.backup()"
docker compose -f "${COMPOSE_FILE}" exec -T "${SERVICE_NAME}" python - "${TMP_REMOTE}" <<'PY'
import sqlite3, sys

dst_path = sys.argv[1]
src = sqlite3.connect("/data/kinesis.db", timeout=10.0)
dst = sqlite3.connect(dst_path)
try:
    src.backup(dst)
    result = dst.execute("PRAGMA integrity_check;").fetchone()
    if not result or result[0] != "ok":
        raise RuntimeError(f"SQLite integrity check failed: {result}")
finally:
    dst.close()
    src.close()
PY

echo "==> Compressing snapshot to ${DB_OUT}"
docker compose -f "${COMPOSE_FILE}" exec -T "${SERVICE_NAME}" cat "${TMP_REMOTE}" | gzip -9 > "${DB_OUT}"
cleanup_remote

if command -v curl >/dev/null 2>&1; then
  echo "==> Exporting portable JSON backup to ${JSON_OUT}"
  if curl -fsS --max-time 30 "${HEALTH_BASE_URL}/api/v1/backup/export" | gzip -9 > "${JSON_OUT}"; then
    echo "    JSON backup saved."
  else
    rm -f "${JSON_OUT}"
    echo "    WARNING: JSON export failed (SQLite snapshot succeeded)." >&2
  fi
else
  echo "==> curl not installed; skipped optional JSON export."
fi

echo "==> Pruning backups older than ${RETENTION_DAYS} days in ${BACKUP_DIR}"
find "${BACKUP_DIR}" -maxdepth 1 -type f \( -name 'kinesis-db-*.sqlite.gz' -o -name 'kinesis-export-*.json.gz' \) -mtime +"${RETENTION_DAYS}" -delete

echo "==> Backup complete: ${DB_OUT}"
