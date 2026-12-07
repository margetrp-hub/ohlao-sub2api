#!/usr/bin/env bash
set -euo pipefail

# 安全热更 / 重启线上 sub2api（先看 /health 在途请求，再 -t 180 优雅停机）
# 用法：
#   ./safe-restart-sub2api.sh /path/to/sub2api.new [target-version]
#
# 环境变量可覆盖：
#   CONTAINER_NAME   默认 sub2api-sjc
#   RUNTIME_BIN      默认 /opt/sub2api/data/runtime/sub2api
#   HEALTH_URL       默认 http://127.0.0.1:8080/health
#   RESTART_TIMEOUT  默认 180
#   WAIT_LOW_INFLIGHT 默认 0（设 >0 表示先等 in_flight 降到 0 的最多秒数）

NEW_BIN="${1:-}"
TARGET_VERSION="${2:-}"
CONTAINER_NAME="${CONTAINER_NAME:-sub2api-sjc}"
RUNTIME_BIN="${RUNTIME_BIN:-/opt/sub2api/data/runtime/sub2api}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:8080/health}"
RESTART_TIMEOUT="${RESTART_TIMEOUT:-180}"
WAIT_LOW_INFLIGHT="${WAIT_LOW_INFLIGHT:-0}"

if [[ -n "$NEW_BIN" ]]; then
  if [[ ! -f "$NEW_BIN" ]]; then
    echo "ERROR: new binary not found: $NEW_BIN" >&2
    exit 1
  fi
  chmod +x "$NEW_BIN"
  VER_OUT="$("$NEW_BIN" --version 2>&1 || true)"
  echo "[safe-restart] New binary version: $VER_OUT"
  if [[ -n "$TARGET_VERSION" && "$VER_OUT" != *"$TARGET_VERSION"* ]]; then
    echo "ERROR: expected version '$TARGET_VERSION', got '$VER_OUT'" >&2
    exit 1
  fi
fi

echo "[safe-restart] Current health:"
curl -sS "$HEALTH_URL" || true
echo ""

if [[ "$WAIT_LOW_INFLIGHT" -gt 0 ]]; then
  echo "[safe-restart] Waiting up to ${WAIT_LOW_INFLIGHT}s for in_flight == 0..."
  for ((i=0; i<WAIT_LOW_INFLIGHT; i++)); do
    BODY="$(curl -s "$HEALTH_URL" || true)"
    if [[ "$BODY" == *'"in_flight":0'* ]]; then
      echo "[safe-restart] in_flight is 0."
      break
    fi
    sleep 1
  done
fi

if [[ -n "$NEW_BIN" ]]; then
  BACKUP_PATH="${RUNTIME_BIN}.bak-$(date +%Y%m%d%H%M%S)"
  if [[ -f "$RUNTIME_BIN" ]]; then
    cp -p "$RUNTIME_BIN" "$BACKUP_PATH"
    echo "[safe-restart] Backed up current binary to $BACKUP_PATH"
  fi
  mv -f "$NEW_BIN" "$RUNTIME_BIN"
  echo "[safe-restart] Atomically replaced $RUNTIME_BIN"
fi

echo "[safe-restart] Restarting container $CONTAINER_NAME with graceful timeout ${RESTART_TIMEOUT}s..."
docker restart -t "$RESTART_TIMEOUT" "$CONTAINER_NAME"

echo "[safe-restart] Waiting for container health..."
for i in $(seq 1 45); do
  STATUS="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$CONTAINER_NAME" 2>/dev/null || echo unknown)"
  CODE="$(curl -s -o /dev/null -w '%{http_code}' "$HEALTH_URL" || true)"
  if [[ "$STATUS" == "healthy" && "$CODE" == "200" ]]; then
    echo "[safe-restart] Container is $STATUS and /health returned 200."
    curl -sS "$HEALTH_URL"
    echo ""
    docker exec "$CONTAINER_NAME" /app/data/runtime/sub2api --version 2>&1 || true
    exit 0
  fi
  sleep 2
done

echo "ERROR: Container did not become healthy in time" >&2
docker logs --tail 60 "$CONTAINER_NAME" || true
exit 1
