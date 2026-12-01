#!/usr/bin/env bash
# Usage: verify.sh launch|doctor|stop [port]   (default port 4399)
# launch builds dist/ and starts `astro preview` in the background; stop kills only the PID launch recorded.
set -euo pipefail
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
PORT="${2:-4399}"; case "$PORT" in ''|*[!0-9]*) echo "port must be a number" >&2; exit 2;; esac
# Per-user state directory: another local user must not be able to plant a pid file or a symlink here.
RUN="${XDG_RUNTIME_DIR:-/tmp}/verify-storefront-$(id -u)-$PORT"; mkdir -p -m 700 "$RUN"
{ [ -d "$RUN" ] && [ -O "$RUN" ] && [ ! -L "$RUN" ]; } || { echo "refusing $RUN: not a directory you own" >&2; exit 1; }
# A recorded pid is trusted only when it is a plain number above 1 (so `kill -- -PID` can never mean "every process").
recorded() { local p; p=$(cat "$RUN/pid" 2>/dev/null) || return 1; case "$p" in ''|*[!0-9]*|0|1) return 1;; esac; echo "$p"; }
case "${1:-}" in
launch)
	pid=$(recorded) && kill -0 "$pid" 2>/dev/null && { echo "already running on $PORT (pid $pid)"; exit 0; }
	if curl -fs "http://localhost:$PORT/" >/dev/null 2>&1; then echo "port $PORT is owned by another process; pick another port" >&2; exit 1; fi
	npx astro build >"$RUN/build.log" 2>&1 || { tail -20 "$RUN/build.log"; exit 1; }
	setsid npx astro preview --ignore-lock --port "$PORT" >"$RUN/server.log" 2>&1 & echo $! >"$RUN/pid"
	for _ in $(seq 40); do curl -fs "http://localhost:$PORT/build/" | grep -q 'id="custom-build"' && { echo "ready http://localhost:$PORT (pid $(cat "$RUN/pid"))"; exit 0; }; sleep 0.25; done
	echo "not ready; see $RUN/server.log" >&2; exit 1 ;;
doctor)
	pid=$(recorded) && kill -0 "$pid" 2>/dev/null || { echo "FAIL no instance launched by verify.sh on $PORT"; exit 1; }
	head=$(git rev-parse --short HEAD); built=$(stat -c %Y dist/index.html); newest=$(git ls-files -z src | xargs -0 stat -c %Y | sort -n | tail -1)
	curl -fs "http://localhost:$PORT/products/" | grep -q 'id="result-count"' || { echo "FAIL /products/ did not render"; exit 1; }
	[ "$built" -ge "$newest" ] || { echo "STALE dist/ is older than src/; rerun stop + launch"; exit 1; }
	echo "OK http://localhost:$PORT pid $pid HEAD $head" ;;
stop)
	pid=$(recorded) && kill -- -"$pid" 2>/dev/null; rm -f "$RUN/pid"; echo "stopped $PORT" ;;
*) sed -n 2,3p "$0"; exit 2 ;;
esac
