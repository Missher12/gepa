#!/bin/sh
set -eu

PROJECT_DIR=${PROJECT_DIR:-/opt/Verify}
NODE_IMAGE=${NODE_IMAGE:-node:22-alpine}
IMAGE_DATA_DIR=${IMAGE_DATA_DIR:-/opt/Verify/data/images}
cd "$PROJECT_DIR"

scripts/backup.sh

mkdir -p "$IMAGE_DATA_DIR"
chown 1000:1000 "$IMAGE_DATA_DIR" 2>/dev/null || true
chmod 700 "$IMAGE_DATA_DIR" 2>/dev/null || true

VALIDATION_DIR=$(mktemp -d)
cleanup() {
  rm -rf "$VALIDATION_DIR"
}
trap cleanup EXIT INT TERM

safe_extract_project() {
  archive=$1
  dest=$2
  tar -tf "$archive" | while IFS= read -r entry; do
    case "$entry" in
      ""|/*|..|../*|*/../*|*/..|*\\*)
        echo "Unsafe archive path: $entry" >&2
        exit 1
        ;;
    esac
  done
  mkdir -p "$dest"
  tar -xf "$archive" -C "$dest"
}

VALIDATION_ARCHIVE="$VALIDATION_DIR/source.tar"
VALIDATION_PROJECT="$VALIDATION_DIR/project"
tar \
  --exclude='./.env' \
  --exclude='./node_modules' \
  --exclude='./dist' \
  --exclude='./dist-server' \
  --exclude='./certs' \
  --exclude='./data/images' \
  -cf "$VALIDATION_ARCHIVE" .

safe_extract_project "$VALIDATION_ARCHIVE" "$VALIDATION_PROJECT"

docker run --rm -v "$VALIDATION_PROJECT":/app -w /app "$NODE_IMAGE" sh -c "npm ci --ignore-scripts >/dev/null && npm test && npm run lint && npm run build:all"

docker compose up -d --build

# Give the app a brief window to start before health probes.
sleep 5
curl -fsS --max-time 8 http://127.0.0.1:60020/api/health >/dev/null
curl -fsS --max-time 8 http://127.0.0.1:60021/api/health >/dev/null

docker compose ps
echo "Deploy complete"
