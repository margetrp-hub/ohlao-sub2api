#!/bin/sh
set -e

DATA_DIR="${DATA_DIR:-/app/data}"

# Fix data directory permissions when running as root.
# Docker named volumes / host bind-mounts may be owned by root,
# preventing the non-root sub2api user from writing files.
if [ "$(id -u)" = "0" ]; then
    mkdir -p "$DATA_DIR" 2>/dev/null || true
    # Use || true to avoid failure on read-only mounted files (e.g. config.yaml:ro)
    chown -R sub2api:sub2api "$DATA_DIR" 2>/dev/null || true
    if [ -n "${SUB2API_RUNTIME_DIR:-}" ]; then
        mkdir -p "$SUB2API_RUNTIME_DIR" 2>/dev/null || true
        chown -R sub2api:sub2api "$SUB2API_RUNTIME_DIR" 2>/dev/null || true
    fi
    # Re-invoke this script as sub2api so the staging and flag-detection below
    # also run under the correct user.
    exec su-exec sub2api "$0" "$@"
fi

# Compatibility: if the first arg looks like a flag (e.g. --help),
# prepend the default binary so it behaves the same as the old
# ENTRYPOINT ["/app/sub2api"] style.
if [ "${1#-}" != "$1" ]; then
    set -- /app/sub2api "$@"
fi

is_in_place_disabled() {
    case "$(printf '%s' "${UPDATE_DISABLE_IN_PLACE:-}" | tr '[:upper:]' '[:lower:]')" in
        1|true|yes) return 0 ;;
        *) return 1 ;;
    esac
}

is_oneshot_cli_invocation() {
    for arg in "$@"; do
        case "$arg" in
            -version|--version|-graceful-check|--graceful-check|-h|-help|--help|-setup|--setup)
                return 0
                ;;
        esac
    done
    return 1
}

stage_runtime_binary() {
    target_dir="$1"
    image_bin="$2"
    image_sha="$3"

    mkdir -p "$target_dir" 2>/dev/null || return 1
    test -w "$target_dir" 2>/dev/null || return 1

    runtime_bin="${target_dir}/sub2api"
    marker_file="${target_dir}/base-image-sha256"
    installed_sha=""
    if [ -f "$marker_file" ]; then
        installed_sha="$(tr -d ' \t\r\n' <"$marker_file" 2>/dev/null || true)"
    fi

    if [ ! -x "$runtime_bin" ] || [ -z "$image_sha" ] || [ "$installed_sha" != "$image_sha" ]; then
        tmp_bin="${runtime_bin}.new.$$"
        if ! cp "$image_bin" "$tmp_bin" 2>/dev/null; then
            rm -f "$tmp_bin" 2>/dev/null || true
            return 1
        fi
        chmod 0755 "$tmp_bin" 2>/dev/null || true
        if ! mv -f "$tmp_bin" "$runtime_bin" 2>/dev/null; then
            rm -f "$tmp_bin" 2>/dev/null || true
            return 1
        fi
        if [ -n "$image_sha" ]; then
            tmp_marker="${marker_file}.new.$$"
            if printf '%s\n' "$image_sha" >"$tmp_marker" 2>/dev/null; then
                mv -f "$tmp_marker" "$marker_file" 2>/dev/null || rm -f "$tmp_marker" 2>/dev/null || true
            fi
        fi
        rm -f "${runtime_bin}.backup" 2>/dev/null || true
    fi

    # Verify both writability (for future atomic in-place updates) and
    # executability (catches volumes mounted with noexec).
    if test -w "$target_dir" && test -w "$runtime_bin" && "$runtime_bin" -graceful-check >/dev/null 2>&1; then
        STAGED_BINARY="$runtime_bin"
        return 0
    fi
    return 1
}

# Stage the active executable into a writable persistent runtime directory
# (default: ${DATA_DIR}/.runtime/sub2api) so Web UI one-click updates work even
# when the container rootfs (/app) is read-only AND survive container restarts,
# while explicit image upgrades automatically refresh the staged binary whenever
# /app/sub2api's SHA256 digest changes.
if [ "${1:-}" = "/app/sub2api" ] && [ -x /app/sub2api ] && ! is_in_place_disabled && ! is_oneshot_cli_invocation "$@"; then
    IMAGE_SHA="$(sha256sum /app/sub2api 2>/dev/null | awk '{print $1}' || true)"
    STAGED_BINARY=""

    if [ -n "${SUB2API_RUNTIME_DIR:-}" ]; then
        stage_runtime_binary "$SUB2API_RUNTIME_DIR" /app/sub2api "$IMAGE_SHA" || true
    fi
    if [ -z "$STAGED_BINARY" ]; then
        stage_runtime_binary "${DATA_DIR}/.runtime" /app/sub2api "$IMAGE_SHA" || true
    fi
    # If /app itself is read-only and DATA_DIR is unwritable or mounted noexec,
    # try /tmp/sub2api-runtime (e.g. Kubernetes readOnlyRootFilesystem + exec emptyDir).
    if [ -z "$STAGED_BINARY" ] && ! test -w /app 2>/dev/null; then
        stage_runtime_binary "/tmp/sub2api-runtime" /app/sub2api "$IMAGE_SHA" || true
    fi

    if [ -n "$STAGED_BINARY" ]; then
        export SUB2API_EXECUTABLE_PATH="$STAGED_BINARY"
        shift
        exec "$STAGED_BINARY" "$@"
    elif ! test -w /app 2>/dev/null; then
        echo "[entrypoint] Warning: /app is read-only and no writable executable runtime dir was available (${DATA_DIR}/.runtime); in-place Web UI updates will be unavailable until a writable exec volume or SUB2API_RUNTIME_DIR is configured." >&2
    fi
fi

exec "$@"
