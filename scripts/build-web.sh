#!/usr/bin/env bash
# Build the Flutter web bundle against an origin-only API_BASE_URL and sync it
# into the committed repo-root public/ directory with a build stamp.
#
# Inputs:
#   API_BASE_URL (required)  Altare origin only, e.g. https://<app>.go.altare.global
#   FLUTTER_BIN  (optional)  Flutter binary; defaults to `flutter`
#   APP_DIR      (optional)  Flutter app directory; defaults to repo-root app/
#   PUBLIC_DIR   (optional)  Output directory; defaults to repo-root public/

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="${APP_DIR:-$REPO_ROOT/app}"
PUBLIC_DIR="${PUBLIC_DIR:-$REPO_ROOT/public}"
FLUTTER_BIN="${FLUTTER_BIN:-flutter}"

# Pre-flight: reject a missing, non-origin or loopback API_BASE_URL BEFORE any
# Flutter invocation. The client appends /api/ itself (ApiClient.buildUri), so
# the base must be the bare scheme://host[:port] origin.
if [ -z "${API_BASE_URL:-}" ]; then
  echo "error: API_BASE_URL is required — set it to the Altare origin only, e.g. https://<app>.go.altare.global" >&2
  exit 1
fi

if ! [[ "$API_BASE_URL" =~ ^https?://[A-Za-z0-9.-]+(:[0-9]+)?$ ]]; then
  echo "error: API_BASE_URL must be an origin only (http(s)://host[:port]) with no path, query, trailing slash or /api suffix; got: $API_BASE_URL" >&2
  exit 1
fi

HOST="${API_BASE_URL#*://}"
HOST="${HOST%%:*}"
case "$HOST" in
  localhost|127.*|0.0.0.0|::1)
    echo "error: API_BASE_URL must not point to a loopback host ($HOST) — use the Altare origin only" >&2
    exit 1
    ;;
esac

rm -rf "$APP_DIR/build/web"

(
  cd "$APP_DIR"
  "$FLUTTER_BIN" build web --release --dart-define=API_BASE_URL="$API_BASE_URL"
)

BUILD_DIR="$APP_DIR/build/web"
if [ ! -f "$BUILD_DIR/index.html" ] || [ ! -f "$BUILD_DIR/main.dart.js" ]; then
  echo "error: Flutter web build output missing at $BUILD_DIR (expected index.html and main.dart.js)" >&2
  exit 1
fi

# Post-build checks run BEFORE public/ is touched: a bundle compiled with the
# localhost default or without the configured origin must never be committed.
if grep -qE 'localhost:5001|127\.0\.0\.1:5001' "$BUILD_DIR/main.dart.js"; then
  echo "error: bundle still contains a loopback default base URL (localhost:5001/127.0.0.1:5001) — refusing to sync public/ (check API_BASE_URL was compiled in)" >&2
  exit 1
fi

if ! grep -qF -- "$API_BASE_URL" "$BUILD_DIR/main.dart.js"; then
  echo "error: bundle main.dart.js does not contain the configured origin (API_BASE_URL=$API_BASE_URL) — refusing to sync public/" >&2
  exit 1
fi

# Replace public/ wholesale so no stale file from a previous build survives.
rm -rf "$PUBLIC_DIR"
mkdir -p "$PUBLIC_DIR"
cp -a "$BUILD_DIR/." "$PUBLIC_DIR/"

APP_VERSION="$(sed -n 's/^version:[[:space:]]*//p' "$APP_DIR/pubspec.yaml" | head -n 1 | tr -d '\r[:space:]')"
if [ -z "$APP_VERSION" ]; then
  APP_VERSION="unknown"
fi
COMMIT="$(git -C "$REPO_ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)"
if [ -z "$COMMIT" ]; then
  COMMIT="unknown"
fi
BUILT_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

API_BASE_URL="$API_BASE_URL" COMMIT="$COMMIT" BUILT_AT="$BUILT_AT" \
  APP_VERSION="$APP_VERSION" PUBLIC_DIR="$PUBLIC_DIR" node -e '
const fs = require("fs");
const path = require("path");
const info = {
  api_base_url: process.env.API_BASE_URL,
  commit: process.env.COMMIT,
  built_at: process.env.BUILT_AT,
  app_version: process.env.APP_VERSION,
  bundle: "flutter-web-release",
};
fs.writeFileSync(path.join(process.env.PUBLIC_DIR, "build-info.json"), JSON.stringify(info, null, 2) + "\n");
'

echo "build-web: synced $PUBLIC_DIR for API_BASE_URL=$API_BASE_URL"
