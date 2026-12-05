#!/bin/sh
set -eu
cd "$(dirname "$0")"
backup=${BACKUP:-/etc/cron.daily/mongo-backup}

[ -f deploy/.env ] || { echo 'deploy/.env is missing: run this on the server checkout' >&2; exit 1; }
[ -f "$backup" ] || { echo "no backup script at $backup: nothing was changed" >&2; exit 1; }

echo '==> back up the database'
"$backup"
echo '==> pull'
git pull --ff-only
echo '==> rebuild and restart'
docker compose -f deploy/docker-compose.yml up -d --build --wait
echo 'server updated'
