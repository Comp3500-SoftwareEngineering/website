# Comp3500-SoftwareEngineering

[![Astro](https://img.shields.io/badge/Astro-BC52EE?style=flat-square&logo=astro&logoColor=white)](https://astro.build)
[![UnoCSS](https://img.shields.io/badge/UnoCSS-333333?style=flat-square&logo=unocss&logoColor=white)](https://unocss.dev)
[![Bun](https://img.shields.io/badge/Bun-F9F1E1?style=flat-square&logo=bun&logoColor=black)](https://bun.sh)
[![Go](https://img.shields.io/badge/Go-00ADD8?style=flat-square&logo=go&logoColor=white)](https://go.dev)

A PC hardware storefront: a static Astro site, plus an optional Go API that saves signed-in users' builds.

- `/products/` lists every part, with search and category filters kept in the URL.
- `/products/<slug>/` shows one part.
- `/build/` picks one part per category, sets quantities, checks compatibility and totals the price. Builds are named, kept in the browser, synced to your account when signed in, and shared by link.

The catalogue lives in MongoDB. `src/data/catalogue.json` is its committed snapshot, which the site is built from, and `docker compose up` loads it into an empty database.

## Quick start

```sh
bun install
bun run astro dev --background   # status | stop | logs
```

Check before you push (there is no CI):

```sh
bun run check   # types
bun test        # unit and exhaustive tests, about 10 s
bun run build   # static site into dist/
```

## Sign-in and sync (optional)

Without these settings the site works on its own and `/login/` says sign-in is unavailable.

**Real accounts.** Step-by-step guide in Traditional Chinese: [`setup.md`](setup.md). In short, create a Supabase project, enable email links and Google, enable TOTP multi-factor authentication, and allow each `/login/` redirect URL. Email accounts must set up an authenticator app (secret key, 6-digit code that changes every 30 seconds) and the API refuses them until they have; Google accounts are exempt, except administrators, who always need it. Set at build time:

```sh
PUBLIC_SUPABASE_URL=https://your-project.supabase.co
PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
PUBLIC_API_URL=https://your-api.example.com
```

**Local development.** Docker Compose runs the API, MongoDB and a local issuer that signs in only the emails you list:

```sh
cd deploy
cp .env.example .env                                                 # put random passwords in it
cp docker-compose.override.example.yml docker-compose.override.yml   # set DEV_ALLOWED_EMAILS
docker compose up --build
cd .. && PUBLIC_API_URL=http://localhost:8080 PUBLIC_DEV_ISSUER_URL=http://localhost:9999 bun run astro dev --background
```

Administrators (`app_metadata.role` set to `admin`, with TOTP, Google sign-ins included) can add, replace and delete products through `/v1/admin/products/<slug>`; there is no admin page yet. See [`backend/API.md`](backend/API.md).

To sign in with a real Supabase project instead, put `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `deploy/.env` and run the same script ([`setup.md`](setup.md)). Both `.env` and the override file are gitignored. Once they exist, `./restart.sh` (Linux), `./restart-macos.sh` or `.\restart-windows.ps1` rebuilds and restarts all of it, site included; add `stop` to stop it. Details: [`deploy/README.md`](deploy/README.md) and [`backend/API.md`](backend/API.md).

## Tests

```sh
cd backend && go vet ./... && go test -race ./...
TEST_URL=http://localhost:4321 bun run test:navigation   # also: builder, storage, rename, sync, mfa, ui
```

Browser tests need a running server and [`agent-browser`](https://github.com/vercel-labs/agent-browser). `test:storage` and `test:rename` need `astro dev`, not the built site. `test:sync` needs the backend. `test:ui` needs Chromium and Linux or macOS. See [`AGENTS.md`](AGENTS.md) for each one.

## Deploy

Cloudflare Workers Builds deploys `main` and builds a preview for every other branch (`wrangler.jsonc`). The backend runs with `docker compose -f docker-compose.yml up -d`.

## Working with coding agents

[`AGENTS.md`](AGENTS.md) has the commands, architecture and verification rules; `CLAUDE.md` links to it. Verification skills live in `.agents/skills/verify-*/`. Restore the third-party skills once after cloning:

```sh
npx skills experimental_install -y
```

On Windows, enable symlinks before cloning (`git config --global core.symlinks true` and Developer Mode).
