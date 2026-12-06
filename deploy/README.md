# Running the backend with Docker Compose

## Local development (no Supabase, no email setup)

One command starts everything (MongoDB, catalogue, API, local issuer, site) and restarts it when it is already running: `./restart.sh` on Linux, `./restart-macos.sh` on macOS, `.\restart-windows.ps1` in PowerShell on Windows. Add `stop` to stop it. They need `deploy/.env` and `deploy/docker-compose.override.yml` (below). The manual steps: With `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` set in `deploy/.env`, the same script signs in with that Supabase project and starts no local issuer ([`src/pages/guide/index.md`](../src/pages/guide/index.md)).

```sh
cd deploy
cp .env.example .env                                                  # gitignored: put random passwords in it (openssl rand -hex 24)
cp docker-compose.override.example.yml docker-compose.override.yml   # gitignored: it holds your email
$EDITOR docker-compose.override.yml                                    # set DEV_ALLOWED_EMAILS (comma-separated, at most 20)
docker compose up --build
```

`docker compose` merges `docker-compose.override.yml` automatically. It adds a `devissuer` service and points the API at it (`SUPABASE_ISSUER=http://devissuer:9999`). Only an email written in `DEV_ALLOWED_EMAILS` can get a token:

```sh
curl -X POST -H 'Content-Type: application/json' -d '{"email":"you@example.com"}' http://localhost:9999/dev/login
curl -H "Authorization: Bearer <access_token>" http://localhost:8080/v1/state
```

Signing in locally also needs a second factor, like a real email account. The sign-in page shows a QR code, the key and an `otpauth://` link the first time: add it to any authenticator app (or compute the code with `tests/helpers/totp.mjs`), then type the 6-digit code. Later sign-ins only ask for the code. The issuer keeps the key in memory, so restarting it, or `curl -X DELETE -H "Authorization: Bearer <first-step token from /dev/login>" http://localhost:9999/dev/mfa`, lets you enrol again. Its endpoints: `POST /dev/login` (first step, `aal1`), `POST /dev/mfa/enroll`, `POST /dev/mfa/verify` (`aal2`), `DELETE /dev/mfa`.

To test the admin API, also list the email in `DEV_ADMIN_EMAILS` (comma-separated, in the same override file; each address must also be in `DEV_ALLOWED_EMAILS`). Its tokens carry `app_metadata.role = admin`, but the API treats them as an administrator only after the code step. Sign in at `/login/` as that email, finish the code step, copy `accessToken` from the browser's localStorage key `comp3500.dev-session`, then:

```sh
curl -X PUT -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' --data @product.json http://localhost:8080/v1/admin/products/<slug>
```

There is no admin web page yet. The product fields and limits are in `backend/API.md`.

The dev issuer signs tokens for listed emails without proving that you own them. That is acceptable only because it runs on your machine:

- It is a separate binary and image target (`devissuer`); the production image (`api`) does not contain it.
- It refuses to start unless `DEV_ISSUER_ENABLED=1` and at least one email is listed.
- Its ports are published on `127.0.0.1` only.
- It creates a new signing key on every start. The API trusts a key only if it comes from the configured issuer's JWKS, so a dev token is worthless against a Supabase-configured API.
- The API itself has no dev branch. It verifies every token the same way; only `SUPABASE_ISSUER` differs.

## MongoDB

The stack runs MongoDB 8 with authentication. Only the API can reach it: `mongo` sits on the internal `data` network, has no published port in `docker-compose.yml`, and the API connects as an application user that can only read and write its own database (`deploy/mongo/init.js` creates it, once, when the data volume is empty). Passwords must be plain letters and digits, such as `openssl rand -hex 24`, because they go into a connection string.

The development override also publishes MongoDB on `127.0.0.1:27017` so the Go tests can use it:

```sh
set -a; . ./.env; set +a
cd ../backend && MONGO_TEST_URI="mongodb://$MONGO_APP_USER:$MONGO_APP_PASSWORD@127.0.0.1:27017/$MONGO_DB?authSource=$MONGO_DB" MONGO_TEST_DB="$MONGO_DB" go test -race ./internal/store/
```

Data lives in the `mongo-data` volume and survives `docker compose down`; `docker compose down -v` deletes it. Back it up with `mongodump` before relying on it.

## The catalogue

MongoDB holds the catalogue (`categories` and `products`, one document per product, `_id` is the slug). The API loads it when it starts, checks saved builds against it and serves it at `GET /v1/products`. It refuses to start while the collections are empty. Products can be changed through the admin API (`backend/API.md`), which reloads the catalogue by itself. Restart the API after you change a product directly in MongoDB.

`docker compose up` fills an empty database by itself: on the first start with a new data volume, MongoDB runs `deploy/mongo/init.js` (creates the app user) and then `deploy/mongo/seed-catalogue.js`, which loads the example data from `src/data/catalogue.json` (mounted at `/seed/catalogue.json`). Both run once, so a volume that already has data is left alone. To load the file again: `bun run seed:products --force`, or `docker compose down -v` (deletes the data) and `up`.

```sh
bun run seed:products             # fill an existing database whose collections are empty; a non-empty collection is left alone
bun run seed:products --force     # overwrite MongoDB from the file (discards edits made in MongoDB)
bun run sync:catalogue            # the other way: copy MongoDB into src/data/catalogue.json, then commit it
```

The static site never calls the API at run time. It is built from the committed snapshot, so Cloudflare builds need no backend. After you change products in MongoDB or through the admin API, run `sync:catalogue`, review the diff and commit.

## Run the site against it

Start the backend (compose, or the two Go binaries) and give the site the two URLs when you start or build it:

```sh
PUBLIC_API_URL=http://localhost:8080 PUBLIC_DEV_ISSUER_URL=http://localhost:9999 bun run astro dev --background
```

The URLs can also go in a gitignored `.env`. Open `/login/`, sign in with a listed email, then use `/build/`: your builds are saved to the account and any other browser that signs in with the same email sees them. `ALLOWED_ORIGINS` (in the override file) must contain the site's origin, `http://localhost:4321` by default. `bun run test:sync` runs the same journey with two browsers.

Without `PUBLIC_API_URL` the site behaves as before and keeps builds only in the browser.

## Image versions

The Go, distroless and MongoDB images are pinned by digest, so a build does not change when a tag moves. To update one: `docker pull <image:tag>`, read the new digest with `docker image inspect <image:tag> --format '{{index .RepoDigests 0}}'`, put it in `backend/Dockerfile` or `deploy/docker-compose.yml`, rebuild and run the tests. Dependencies are checked by hand with `go list -m -u all` and `go mod verify` in `backend/`; run `govulncheck ./...` before a release when it is installed.

## Production

Run the base file explicitly so a stray override is ignored:

```sh
docker compose -f docker-compose.yml up -d
```

The API refuses to start without a real `SUPABASE_ISSUER` and `ALLOWED_ORIGINS`. Never copy `docker-compose.override.yml` to a server.

To update a running server, run this by hand from the repository root:

```sh
./server-update.sh
```

It runs `/etc/cron.daily/mongo-backup` (set `BACKUP` to use another script), then `git pull --ff-only`, then rebuilds with the base compose file only. It stops at the first failure, and changes nothing without a backup script or `deploy/.env`. The first time, `git pull --ff-only` to get the script. Do not run `restart.sh` on a server: it is for local development.

## Supabase accounts

`supabase_admin.sh` in the repository root lists accounts, gives them the `admin` role, and deletes them. Run it by hand; it needs `curl` and `jq`.

```sh
bash supabase_admin.sh --list-all
bash supabase_admin.sh --list-admin --list-user
bash supabase_admin.sh --add-admin admin1@example.com admin2@example.com
bash supabase_admin.sh --delete-user user@example.com
```

It reads `deploy/.env` only, not your shell: the project URL from `SUPABASE_URL` or `SUPABASE_ISSUER`, and the secret key from `SUPABASE_SECRET_KEY`. `deploy/.env` is gitignored; keep the secret key out of every other file. `--add-admin` changes nothing when any email has no account, and it replaces a `staff` role. The person signs out and in again afterwards. `--delete-user` asks for confirmation and removes only the Supabase Auth account, not saved builds or orders in MongoDB.

## Notes

- The API caches the issuer's signing keys. A key that was rotated or revoked stays trusted until the cache refreshes (about an hour by default), so a revoked key is not cut off instantly.
- Host disk space: the image build pulls `golang` and `distroless`, which needs a few hundred MB free.


## Staff product images

Use a development catalogue and an authorized administrator. In **Staff Portal → Products**, add or edit a test product, choose a JPEG, PNG or WebP, check the preview, enter alternative text, and save. Reopen the product after a browser refresh and after recreating the API container against the same MongoDB volume. Repeat with a second image, then use **Remove image** and save. Leaving an unsaved form discards its selected change. The existing product admin MFA requirement applies. Use images the team is authorized to publish.

MongoDB holds the normalized image in the product document. The existing MongoDB volume is the only persistence requirement. Back up that database along with the rest of the catalogue. The image quota assumes a single API writer, as deployed by Compose. Staff screens use the configured API origin for live uploaded images. Backend-enabled Astro builds allow that origin and local blob previews in their image CSP. Frontend-only builds continue to use bundled assets.

To publish live catalogue changes, run `PUBLIC_API_URL=https://your-api.example.com bun run sync:catalogue`. The script downloads current uploaded images, verifies their SHA-256 filenames, then writes the catalogue snapshots. It removes only generated files that the new snapshot no longer references. Review and commit the catalogue changes and generated assets together, then redeploy Astro. Existing deployments retain the assets bundled in their own builds. Seeded copies use the bundled copy until the image is uploaded again. See the [product image API](../backend/API.md#product-images) for limits and security controls.

Browser evidence from a disposable catalogue is available for [the preview before saving](../docs/assets/product-images/selected.png) and [the saved image](../docs/assets/product-images/saved.png). Run `bun run test:staff-products` against the local issuer and MongoDB to repeat the preview, replacement, discard, reload and removal checks.

Verification used a disposable catalogue. The browser checks covered selecting, previewing, saving, replacing and removing an image, retaining the current image after discarding an edit, and denying a customer access. The same normalized bytes were served by two successive read-only API containers connected to the same test database. Catalogue synchronization verified the downloaded asset against its SHA-256 filename. The frontend-only build served the catalogue and builder and kept product administration gated without an API.
