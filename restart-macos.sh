#!/usr/bin/env bash
# Restart the local stack on macOS: MongoDB, API, local sign-in issuer (Docker Compose) and the site dev server.
#   ./restart-macos.sh         rebuild and restart everything
#   ./restart-macos.sh stop    stop the site and the containers (data is kept)
set -euo pipefail
cd "$(dirname "$0")"

API=http://localhost:8080
ISSUER=http://localhost:9999
SITE=http://localhost:4321

need() { command -v "$1" >/dev/null 2>&1 || { echo "missing: $1 ($2)" >&2; exit 1; }; }
need docker "install Docker Desktop: https://www.docker.com/products/docker-desktop"
need bun "https://bun.sh"
need curl "install curl"
docker info >/dev/null 2>&1 || { echo "the Docker daemon is not running (start Docker Desktop, or OrbStack, and run this again)" >&2; exit 1; }

compose() { (cd deploy && docker compose "$@"); }
site_stop() { bun run astro dev stop >/dev/null 2>&1 || true; }

if [ "${1:-}" = "stop" ]; then
	site_stop
	compose down
	echo "stopped"
	exit 0
fi

[ -f deploy/.env ] || { echo "deploy/.env is missing: cp deploy/.env.example deploy/.env and put random passwords in it" >&2; exit 1; }
[ -f deploy/docker-compose.override.yml ] || { echo "deploy/docker-compose.override.yml is missing: cp deploy/docker-compose.override.example.yml deploy/docker-compose.override.yml and set DEV_ALLOWED_EMAILS" >&2; exit 1; }

wait_for() { # url label
	for _ in $(seq 1 60); do
		curl -fsS -o /dev/null "$1" 2>/dev/null && return 0
		sleep 1
	done
	echo "timed out waiting for $2 at $1" >&2
	exit 1
}

echo "==> MongoDB"
compose up -d --build --wait mongo
echo "==> catalogue (a collection that already has products is left alone)"
bun run seed:products
echo "==> API and local issuer"
compose up -d --build
wait_for "$API/healthz" "the API"
wait_for "$ISSUER/.well-known/jwks.json" "the local issuer"

echo "==> site"
site_stop
PUBLIC_API_URL=$API PUBLIC_DEV_ISSUER_URL=$ISSUER bun run astro dev --background
wait_for "$SITE" "the site"

echo
command -v open >/dev/null 2>&1 && open "$SITE/login/" || true
echo "site    $SITE   (sign in at $SITE/login/)"
echo "api     $API/v1/products"
echo "stop    ./restart-macos.sh stop"
