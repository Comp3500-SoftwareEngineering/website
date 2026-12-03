#!/usr/bin/env bash
#
# Copy the catalogue in src/data/catalogue.json into MongoDB (collections
# categories and products). Run it from the repository root, usually as
# `bun run seed:products`. MongoDB is the source of truth, so a collection that
# already has documents is left alone. Pass --force to overwrite it.

die() {
	printf '%s\n' "$*" >&2
	exit 1
}

[[ -f scripts/seed-products.mjs ]] || die 'run this from the repository root'

cd deploy || exit
bun ../scripts/seed-products.mjs "$@" \
    | docker compose exec -T mongo sh -c '
	mongosh --quiet --file /dev/stdin -u "$MONGO_APP_USER" \
		-p "$MONGO_APP_PASSWORD" --authenticationDatabase "$MONGO_DB" \
		"$MONGO_DB"'
status=("${PIPESTATUS[@]}")

((status[0] == 0)) || die 'could not build the seed script'
((status[1] == 0)) || die 'seeding failed'
