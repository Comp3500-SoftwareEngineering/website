#!/usr/bin/env bash
#
# Restart the local stack on macOS: MongoDB, API, local sign-in issuer
# (Docker Compose) and the site dev server. Run it from the repository root.
#
#   ./restart-macos.sh         rebuild and restart everything
#   ./restart-macos.sh stop    stop the site and the containers
#                              (data is kept)

API=http://localhost:8080
ISSUER=http://localhost:9999
SITE=http://localhost:4321

die() {
	printf '%s\n' "$*" >&2
	exit 1
}

need() {
	local tool=$1
	local hint=$2

	command -v "$tool" &>/dev/null || die "missing: $tool ($hint)"
}

compose() {
	(cd deploy || exit; docker compose "$@")
}

site_stop() {
	bun run astro dev stop &>/dev/null
}

wait_for() {
	local url=$1
	local label=$2
	local i

	for ((i = 0; i < 60; i++)); do
		curl -fsS -o /dev/null "$url" 2>/dev/null && return 0
		sleep 1
	done
	die "timed out waiting for $label at $url"
}

[[ -f deploy/docker-compose.yml ]] || die 'run this from the repository root'
need docker 'install Docker Desktop or OrbStack'
need bun 'https://bun.sh'
need curl 'install curl'
if ! docker info &>/dev/null; then
	die 'the Docker daemon is not running' \
	    '(start Docker Desktop or OrbStack and run this again)'
fi

if [[ $1 == stop ]]; then
	site_stop
	compose down || exit
	echo stopped
	exit 0
fi

if [[ ! -f deploy/.env ]]; then
	die 'deploy/.env is missing: cp deploy/.env.example deploy/.env' \
	    'and put random passwords in it'
fi
if [[ ! -f deploy/docker-compose.override.yml ]]; then
	die 'deploy/docker-compose.override.yml is missing: copy' \
	    'deploy/docker-compose.override.example.yml to it and set' \
	    'DEV_ALLOWED_EMAILS'
fi

echo '==> MongoDB, API and local issuer'
echo '    (an empty database loads the example catalogue by itself)'
compose up -d --build || die 'docker compose failed'
wait_for "$API/healthz" 'the API'
wait_for "$ISSUER/.well-known/jwks.json" 'the local issuer'

echo '==> site'
site_stop
PUBLIC_API_URL=$API PUBLIC_DEV_ISSUER_URL=$ISSUER \
    bun run astro dev --background || die 'the site did not start'
wait_for "$SITE" 'the site'

echo
command -v open &>/dev/null && open "$SITE/login/"
echo "site    $SITE   (sign in at $SITE/login/)"
echo "api     $API/v1/products"
echo 'stop    ./restart-macos.sh stop'
