#!/usr/bin/env bash
#
# Restart the local stack on macOS: MongoDB, API, local sign-in issuer
# (Docker Compose) and the site dev server. Run it from the repository root.
# With SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY set (deploy/.env or the
# environment) it signs in with Supabase instead of the local issuer.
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

setting() {
	local name=$1
	local value=${!name}
	local key
	local found

	if [[ -z $value ]]; then
		while IFS='=' read -r key found; do
			[[ $key == "$name" ]] && value=$found
		done < deploy/.env
	fi
	value=${value%$'\r'}
	value=${value//[\"\']/}
	printf '%s' "${value%/}"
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
supabase_url=$(setting SUPABASE_URL)
supabase_key=$(setting SUPABASE_PUBLISHABLE_KEY)
issuer=$ISSUER

if [[ -n $supabase_url || -n $supabase_key ]]; then
	[[ -n $supabase_url && -n $supabase_key ]] ||
		die 'set both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY, or neither'
	[[ $supabase_key == sb_publishable_* ]] ||
		die 'SUPABASE_PUBLISHABLE_KEY must be the publishable key' \
		    '(sb_publishable_...), never a secret key'
	issuer=
	echo "==> MongoDB and API, signing in with Supabase ($supabase_url)"
	echo '    (an empty database loads the example catalogue by itself)'
	export SUPABASE_ISSUER=$supabase_url/auth/v1 ALLOWED_ORIGINS=$SITE
	compose -f docker-compose.yml up -d --build --remove-orphans ||
		die 'docker compose failed'
	wait_for "$API/healthz" 'the API'
else
	[[ -f deploy/docker-compose.override.yml ]] || die \
	    'deploy/docker-compose.override.yml is missing: copy' \
	    'deploy/docker-compose.override.example.yml to it and set' \
	    'DEV_ALLOWED_EMAILS'
	echo '==> MongoDB, API and local issuer'
	echo '    (an empty database loads the example catalogue by itself)'
	compose up -d --build || die 'docker compose failed'
	wait_for "$API/healthz" 'the API'
	wait_for "$ISSUER/.well-known/jwks.json" 'the local issuer'
fi

echo '==> site'
site_stop
PUBLIC_API_URL=$API PUBLIC_DEV_ISSUER_URL=$issuer \
PUBLIC_SUPABASE_URL=$supabase_url PUBLIC_SUPABASE_PUBLISHABLE_KEY=$supabase_key \
    bun run astro dev --background || die 'the site did not start'
wait_for "$SITE" 'the site'

echo
command -v open &>/dev/null && open "$SITE/login/"
echo "site    $SITE   (sign in at $SITE/login/)"
echo "api     $API/v1/products"
echo 'stop    ./restart-macos.sh stop'
