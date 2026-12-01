#!/bin/sh
# Copies the catalogue in src/data/products.ts into MongoDB (collections `categories` and `products`).
# Safe to repeat: it upserts by slug and removes documents that are no longer in the file.
set -eu
cd "$(dirname "$0")"
bun ../scripts/seed-products.mjs | docker compose exec -T mongo sh -c 'mongosh --quiet --file /dev/stdin -u "$MONGO_APP_USER" -p "$MONGO_APP_PASSWORD" --authenticationDatabase "$MONGO_DB" "$MONGO_DB"'
