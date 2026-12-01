#!/bin/sh
# Copies the catalogue in src/data/products.ts into MongoDB (collections `categories` and `products`).
# MongoDB is the source of truth. A collection that already has documents is left alone; pass --force to overwrite it from the file.
set -eu
cd "$(dirname "$0")"
bun ../scripts/seed-products.mjs "$@" | docker compose exec -T mongo sh -c 'mongosh --quiet --file /dev/stdin -u "$MONGO_APP_USER" -p "$MONGO_APP_PASSWORD" --authenticationDatabase "$MONGO_DB" "$MONGO_DB"'
