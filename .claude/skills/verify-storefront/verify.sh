#!/usr/bin/env bash
# Usage: verify.sh launch|doctor|stop [port]   (default port 4399)
# launch builds dist/ and starts `astro preview` in the background; stop kills only the PID launch recorded.
set -euo pipefail
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
PORT="${2:-4399}"; RUN="/tmp/verify-storefront-$PORT"; mkdir -p "$RUN"
case "${1:-}" in
launch)
	[ -f "$RUN/pid" ] && kill -0 "$(cat "$RUN/pid")" 2>/dev/null && { echo "already running on $PORT (pid $(cat "$RUN/pid"))"; exit 0; }
	if curl -fs "http://localhost:$PORT/" >/dev/null 2>&1; then echo "port $PORT is owned by another process; pick another port" >&2; exit 1; fi
	npx astro build >"$RUN/build.log" 2>&1 || { tail -20 "$RUN/build.log"; exit 1; }
	setsid npx astro preview --ignore-lock --port "$PORT" >"$RUN/server.log" 2>&1 & echo $! >"$RUN/pid"
	for _ in $(seq 40); do curl -fs "http://localhost:$PORT/build/" | grep -q 'id="custom-build"' && { echo "ready http://localhost:$PORT (pid $(cat "$RUN/pid"))"; exit 0; }; sleep 0.25; done
	echo "not ready; see $RUN/server.log" >&2; exit 1 ;;
doctor)
	[ -f "$RUN/pid" ] && kill -0 "$(cat "$RUN/pid")" 2>/dev/null || { echo "FAIL no instance launched by verify.sh on $PORT"; exit 1; }
	head=$(git rev-parse --short HEAD); built=$(stat -c %Y dist/index.html); newest=$(git ls-files -z src | xargs -0 stat -c %Y | sort -n | tail -1)
	curl -fs "http://localhost:$PORT/products/" | grep -q 'id="result-count"' || { echo "FAIL /products/ did not render"; exit 1; }
	[ "$built" -ge "$newest" ] || { echo "STALE dist/ is older than src/; rerun stop + launch"; exit 1; }
	echo "OK http://localhost:$PORT pid $(cat "$RUN/pid") HEAD $head" ;;
stop)
	[ -f "$RUN/pid" ] && kill -- -"$(cat "$RUN/pid")" 2>/dev/null; rm -f "$RUN/pid"; echo "stopped $PORT" ;;
*) sed -n 2,3p "$0"; exit 2 ;;
esac
