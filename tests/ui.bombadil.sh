#!/usr/bin/env bash
# Runs the Bombadil UI test (tests/ui.bombadil.ts) in a headless Chromium started here.
# Bombadil acts about 25 times a second, which trips Chrome's limit of roughly 200 history updates
# per 10 s. Chrome then ignores Astro's pushState and the URL stops following the page.
# No person clicks that fast, so this browser turns the limit off with --disable-ipc-flooding-protection.
# Usage: TEST_URL=http://localhost:4321 tests/ui.bombadil.sh [extra bombadil options, e.g. --width 390 --height 844]
set -euo pipefail
url="${TEST_URL:-http://localhost:4321}"
port="${CHROME_DEBUG_PORT:-9333}"
profile="$(mktemp -d)"
chrome_log="$(mktemp)"
chromium --headless=new --remote-debugging-port="$port" --user-data-dir="$profile" \
	--disable-ipc-flooding-protection --no-first-run --no-default-browser-check about:blank >"$chrome_log" 2>&1 &
chrome=$!
trap 'set +e; kill "$chrome" 2>/dev/null; wait "$chrome" 2>/dev/null; rm -rf "$profile" "$chrome_log" 2>/dev/null || true' EXIT
for _ in $(seq 40); do
	if ! kill -0 "$chrome" 2>/dev/null; then cat "$chrome_log" >&2; exit 1; fi
	curl --noproxy 127.0.0.1 --max-time 1 -fs "http://127.0.0.1:$port/json/version" >/dev/null && break
	sleep 0.25
done
curl --noproxy 127.0.0.1 --max-time 1 -fs "http://127.0.0.1:$port/json/version" >/dev/null || { echo "Chromium debugger did not become ready" >&2; exit 1; }
bombadil browser test-external --remote-debugger "http://127.0.0.1:$port" --create-target \
	--exit-on-violation --time-limit "${TIME_LIMIT:-2m}" "$@" "$url" "$(dirname "$0")/ui.bombadil.ts"
