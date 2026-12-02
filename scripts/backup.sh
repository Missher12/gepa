#!/bin/sh
set -eu

PROJECT_DIR=${PROJECT_DIR:-/opt/Verify}
BACKUP_ROOT=${BACKUP_ROOT:-/opt/Verify-backups}
BACKUP_RETENTION_DAYS=${BACKUP_RETENTION_DAYS:-14}
IMAGE_DATA_DIR=${IMAGE_DATA_DIR:-/opt/Verify/data/images}
SKIP_DB_BACKUP=${SKIP_DB_BACKUP:-0}
SKIP_IMAGE_BACKUP=${SKIP_IMAGE_BACKUP:-0}
TS=$(date +%Y%m%d-%H%M%S)
BACKUP_DIR=${1:-$BACKUP_ROOT/verify-$TS}

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

if [ ! -d "$PROJECT_DIR" ]; then
  echo "Project directory not found: $PROJECT_DIR" >&2
  exit 1
fi

cd "$(dirname "$PROJECT_DIR")"
PROJECT_NAME=$(basename "$PROJECT_DIR")

tar --exclude="$PROJECT_NAME/.env" --exclude="$PROJECT_NAME/node_modules" --exclude="$PROJECT_NAME/dist" --exclude="$PROJECT_NAME/dist-server" --exclude="$PROJECT_NAME/certs" --exclude="$PROJECT_NAME/data/images" -czf "$BACKUP_DIR/verify-source.tar.gz" "$PROJECT_NAME"

env_value() {
  key=$1
  awk -v key="$key" '
    $0 ~ "^[[:space:]]*" key "=" {
      sub(/^[[:space:]]*[^=]*=/, "")
      sub(/[[:space:]]*#.*$/, "")
      gsub(/^[[:space:]]+|[[:space:]]+$/, "")
      if (($0 ~ /^".*"$/) || ($0 ~ /^'\''.*'\''$/)) {
        $0 = substr($0, 2, length($0) - 2)
      }
      print
      exit
    }
  ' "$PROJECT_DIR/.env"
}

redact_secrets() {
  sed -E \
    -e 's/(DB_PASSWORD|ADMIN_PASSWORD|SESSION_SECRET)=([^",[:space:]]+)/\1=<redacted>/g' \
    -e 's/(DB_PASSWORD|ADMIN_PASSWORD|SESSION_SECRET):[[:space:]]*[^[:space:]]+/\1: <redacted>/g' \
    -e 's/([Tt][Oo][Kk][Ee][Nn]|[Vv][Cc]|[Vv][Ee][Rr][Ii][Ff][Yy][Cc][Oo][Dd][Ee])=([^[:space:]&]+)/\1=<redacted>/g' \
    -e 's/1[3-9][0-9]{9}/<redacted-phone>/g'
}

if command -v docker >/dev/null 2>&1; then
  docker inspect fitool-verify 2>/dev/null | redact_secrets > "$BACKUP_DIR/fitool-verify.inspect.json" || true
  docker logs --tail 500 fitool-verify 2>&1 | redact_secrets > "$BACKUP_DIR/fitool-verify.logs.txt" || true
  (cd "$PROJECT_DIR" && docker compose config --no-interpolate 2>/dev/null | redact_secrets > "$BACKUP_DIR/docker-compose.rendered.yml") || true
fi

if [ "$SKIP_IMAGE_BACKUP" != "1" ]; then
  if [ ! -d "$IMAGE_DATA_DIR" ]; then
    echo "Image data directory not found: $IMAGE_DATA_DIR" >&2
    exit 1
  fi
  tar -czf "$BACKUP_DIR/verify-images.tar.gz" -C "$IMAGE_DATA_DIR" .
fi

if [ "$SKIP_DB_BACKUP" != "1" ]; then
  if [ ! -f "$PROJECT_DIR/.env" ]; then
    echo "Missing .env for database backup: $PROJECT_DIR/.env" >&2
    exit 1
  fi
  if ! command -v docker >/dev/null 2>&1; then
    echo "Docker is required for database backup" >&2
    exit 1
  fi
  DB_NAME=$(env_value DB_NAME)
  DB_USER=$(env_value DB_USER)
  DB_PASSWORD=$(env_value DB_PASSWORD)
  DB_NAME=${DB_NAME:-fitool_db}
  DB_USER=${DB_USER:-fitool_db}
  case "$DB_NAME" in
    *[!A-Za-z0-9_]*|'')
      echo "DB_NAME contains unsafe characters" >&2
      exit 1
      ;;
  esac
  if [ -z "${DB_PASSWORD:-}" ]; then
    echo "DB_PASSWORD is required for database backup" >&2
    exit 1
  fi
  MYSQL_CONTAINER=${DB_BACKUP_CONTAINER:-}
  if [ -z "$MYSQL_CONTAINER" ]; then
    MYSQL_CONTAINER=$(docker ps --format '{{.Names}}' | grep -E 'mysql|mariadb' | head -n 1 || true)
  fi
  if [ -z "$MYSQL_CONTAINER" ]; then
    echo "MySQL container not found; set DB_BACKUP_CONTAINER or SKIP_DB_BACKUP=1" >&2
    exit 1
  fi
  dump_file="$BACKUP_DIR/$DB_NAME.sql"
  docker exec -e MYSQL_PWD="$DB_PASSWORD" "$MYSQL_CONTAINER" mysqldump --no-tablespaces --single-transaction --quick --default-character-set=utf8mb4 -u"$DB_USER" "$DB_NAME" > "$dump_file"
  gzip -f "$dump_file"
fi

if [ -d "$BACKUP_ROOT" ]; then
  find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -name 'verify-*' -mtime "+$BACKUP_RETENTION_DAYS" -exec rm -rf {} +
fi

echo "Backup written to $BACKUP_DIR"
