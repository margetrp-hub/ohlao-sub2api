#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
entrypoint="$repo_root/deploy/docker-entrypoint.sh"

sh -n "$entrypoint"

tmp=$(mktemp -d)
cleanup() {
  rm -rf "$tmp"
}
trap cleanup EXIT

mkdir -p "$tmp/app" "$tmp/data"

write_fake_bin() {
  target=$1
  label=$2
  cat >"$target" <<EOF
#!/bin/sh
if [ "\${1:-}" = "-graceful-check" ]; then
  echo "sub2api-graceful-ok"
  exit 0
fi
printf '%s|%s\n' "$label" "\${SUB2API_EXECUTABLE_PATH:-}"
EOF
  chmod +x "$target"
}

write_fake_bin "$tmp/app/sub2api" "v1-image"
sed "s|/app/sub2api|$tmp/app/sub2api|g; s|/app/data|$tmp/data|g; s|test -w /app |test -w $tmp/app |g" \
  "$entrypoint" >"$tmp/entry.sh"

# 1. First boot stages image binary into DATA_DIR/.runtime/sub2api
out1=$(DATA_DIR="$tmp/data" sh "$tmp/entry.sh" "$tmp/app/sub2api")
[ "$out1" = "v1-image|$tmp/data/.runtime/sub2api" ]
[ -x "$tmp/data/.runtime/sub2api" ]
[ -s "$tmp/data/.runtime/base-image-sha256" ]

# 2. Web UI in-place update inside DATA_DIR/.runtime persists across container restarts
write_fake_bin "$tmp/data/.runtime/sub2api" "v2-webui"
out2=$(DATA_DIR="$tmp/data" sh "$tmp/entry.sh" "$tmp/app/sub2api")
[ "$out2" = "v2-webui|$tmp/data/.runtime/sub2api" ]

# 3. Explicit image upgrade changes /app/sub2api SHA256 -> refreshes staged runtime binary
write_fake_bin "$tmp/app/sub2api" "v3-image"
out3=$(DATA_DIR="$tmp/data" sh "$tmp/entry.sh" "$tmp/app/sub2api")
[ "$out3" = "v3-image|$tmp/data/.runtime/sub2api" ]

# 4. UPDATE_DISABLE_IN_PLACE=true bypasses staging and runs base image binary directly
out4=$(DATA_DIR="$tmp/data" UPDATE_DISABLE_IN_PLACE=true sh "$tmp/entry.sh" "$tmp/app/sub2api")
[ "$out4" = "v3-image|" ]

# 5. Non-binary passthrough commands work unchanged
out5=$(DATA_DIR="$tmp/data" sh "$tmp/entry.sh" echo "passthrough-ok")
[ "$out5" = "passthrough-ok" ]

printf 'docker entrypoint staging test passed\n'
