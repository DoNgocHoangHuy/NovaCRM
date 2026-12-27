#!/usr/bin/env bash
# Sao lưu định kỳ đồng thời SQL Server database (NovaCRM.bak) và thư mục uploads (uploads.tar.gz).
# Gợi ý cron (chạy 02:00 mỗi sáng): 0 2 * * * /path/to/NovaCRM/scripts/backup.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKUP_ROOT="${BACKUP_DIR:-$ROOT_DIR/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET_DIR="$BACKUP_ROOT/$STAMP"

if [ -f "$ROOT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env"
  set +a
fi

: "${SA_PASSWORD:?Thieu SA_PASSWORD (dat trong .env hoac bien moi truong)}"

mkdir -p "$TARGET_DIR"

echo "[1/3] Dang sao luu SQL Server NovaCRM..."
docker exec novacrm-sqlserver /opt/mssql-tools18/bin/sqlcmd \
  -S localhost -U sa -P "$SA_PASSWORD" -C -b \
  -Q "BACKUP DATABASE [NovaCRM] TO DISK = N'/var/opt/mssql/data/NovaCRM_${STAMP}.bak' WITH COPY_ONLY, COMPRESSION, CHECKSUM, INIT;"

docker cp "novacrm-sqlserver:/var/opt/mssql/data/NovaCRM_${STAMP}.bak" "$TARGET_DIR/NovaCRM.bak"
docker exec novacrm-sqlserver rm -f "/var/opt/mssql/data/NovaCRM_${STAMP}.bak"

echo "[2/3] Dang sao luu thu muc uploads..."
docker run --rm \
  -v novacrm_uploads:/source:ro \
  -v "$TARGET_DIR":/backup \
  alpine:3.20 tar -czf /backup/uploads.tar.gz -C /source .

echo "[3/3] Don dep ban sao luu cu hon ${RETENTION_DAYS} ngay..."
find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -mtime +"$RETENTION_DAYS" -exec rm -rf {} +

echo "Hoan tat sao luu tai: $TARGET_DIR"
