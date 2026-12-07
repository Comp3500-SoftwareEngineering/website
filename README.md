# Comp3500-SoftwareEngineering

[![Astro](https://img.shields.io/badge/Astro-BC52EE?style=flat-square&logo=astro&logoColor=white)](https://astro.build)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-333333?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com) [![daisyUI](https://img.shields.io/badge/daisyUI-333333?style=flat-square&logo=daisyui&logoColor=white)](https://daisyui.com)
[![Bun](https://img.shields.io/badge/Bun-F9F1E1?style=flat-square&logo=bun&logoColor=black)](https://bun.sh)
[![Go](https://img.shields.io/badge/Go-00ADD8?style=flat-square&logo=go&logoColor=white)](https://go.dev)
[![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com)

4RC, a PC hardware storefront: a static Astro site with a Go API and MongoDB behind its signed-in features. Live at <https://store.4realcomputer.com>.

## Pages

- `/products/` lists every part, with search and category filters kept in the URL. The header search opens a search window.
- `/products/<slug>/` shows one part.
- `/build/` picks parts, checks compatibility and totals the price. Builds are named, kept in the browser, synced to your account when signed in, and shared by link. A MongoDB-backed API enables order placement from the build summary.
- `/login/` signs in with Google or an email link. Email accounts also enter a 6-digit authenticator code.
- `/orders/` lists your own orders and shows the items of each one.
- `/staff/` is the staff portal: sample orders and stock saved in MongoDB for staff accounts, plus customer orders and the **Products** tab for administrators.

## Architecture

```mermaid
flowchart TB
  users["Customer, staff, admin"]
  front["Astro frontend\nstorefront, PC builder, order history, staff portal\nTailwind CSS and daisyUI"]
  auth["Supabase Auth\nGoogle or email, MFA"]
  api["Go REST API\nauthorization, orders, image checks"]
  snapshot["Static catalogue\nbuild assets"]
  db["MongoDB\norders, saved builds, catalogue, product images, sample staff data"]

  users --> front
  front -->|sign-in| auth
  front -->|order with token| api
  api -->|read and write| db
  api -.->|JWKS| auth
  api -.->|catalogue sync| snapshot
  snapshot -.->|rebuild| front
```

## Quick start

Site only, needs [Bun](https://bun.sh):

```sh
bun install
bun run astro dev --background   # status | stop | logs
```

Everything (site, API, MongoDB) needs [Bun](https://bun.sh) and running [Docker](https://www.docker.com) with the Compose plugin:

```sh
./restart.sh          # Linux
./restart-macos.sh    # macOS
./restart.sh stop     # data is kept
```

On Windows, use `.\restart-windows.ps1`. The first run writes `deploy/.env` with random database passwords. Then choose how to sign in:

- **Real accounts (Supabase).** Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `deploy/.env`. Step-by-step guide: [`src/pages/guide/index.md`](src/pages/guide/index.md), shown on the site at `/guide/`.
- **Local test sign-in.** Copy `deploy/docker-compose.override.example.yml` to `deploy/docker-compose.override.yml` and set `DEV_ALLOWED_EMAILS`. No Supabase or email needed. See [`deploy/README.md`](deploy/README.md).

The site is at <http://localhost:4321>. `deploy/.env` and the override file are gitignored.

## Roles

Roles come from `app_metadata.role`, which users cannot change themselves.

- `staff` can use the staff portal. [The guide](src/pages/guide/index.md) shows how to set it.
- `admin` can use the staff portal, manage customer orders, and add, replace, or delete products and photos in the **Products** tab or through `/v1/admin/products/<slug>` (product changes require an authenticator code, including for Google sign-ins). The **Place order** button on `/build/` is hidden for `admin` accounts.
- With Supabase, `supabase_admin.sh` lists accounts, grants `admin`, and deletes accounts using `deploy/.env`. See [`deploy/README.md`](deploy/README.md).
- With the local test sign-in, list an email in `DEV_ADMIN_EMAILS` to make it `admin`.

## Data

MongoDB holds the catalogue, saved builds, staff data and customer orders. An empty database fills itself:

- Catalogue: from `src/data/catalogue.json`, its committed snapshot, which the site is also built from.
- Staff orders and stock: from `backend/internal/staff/seed.json`.

## Demonstrate the order workflow

1. On macOS, start the site, API and seeded MongoDB with `./restart-macos.sh`. See [deployment setup](deploy/README.md) for the local environment. Use two separate browser profiles.
2. For Google accounts, give one account `admin` in Supabase `app_metadata` using the SQL in [the setup guide](src/pages/guide/index.md), step 10 with the role changed to `admin`. Sign out and back in to get a fresh token. The customer can use the default role. For local test accounts, list both emails in `DEV_ALLOWED_EMAILS` and the administrator in `DEV_ADMIN_EMAILS` before starting the stack.
3. Sign in as the customer, open **Custom build**, select one or more parts, choose **View summary**, then click **Place order**. Record the order ID and confirmed HKD total.
4. Sign in as the administrator in the second profile. A Google account needs no code; an email account enters it at sign-in. On the Staff Portal, open **Customer orders** and select the recorded ID. Verify the customer ID, items, total, date and pending status. Refresh the page and restart the stack to confirm the order stays visible. **Accept order** marks the order accepted and keeps its reserved stock; **Cancel order** marks it cancelled and releases the hold, and **Delete order** removes a cancelled order.
5. To check authorization, call `GET /v1/admin/orders` with the customer’s bearer token and expect `403`. Call `GET /v1/orders/{id}` with a different customer’s token and expect `404`. The [order API contract](backend/API.md#orders) documents the full request shapes.

`bun run test:orders` runs the browser walkthrough against a MongoDB-backed stack with the local issuer. It uses fresh TOTP enrolments and expects `dev@example.com` and `admin@example.com` by default. Set `TEST_URL`, `DEV_EMAIL` and `ADMIN_EMAIL` to match your test stack.

### Order lifecycle

```mermaid
flowchart LR
  none["Customer order"]
  pending["pending\nstock held"]
  accepted["accepted\nhold kept"]
  cancelled["cancelled\nhold released"]
  deleted["deleted"]

  none -->|place| pending
  pending -->|admin accepts| accepted
  pending -->|admin cancels| cancelled
  cancelled -->|admin deletes| deleted
```

### Place order flow

```mermaid
flowchart TB
  request["Order request\ntoken, items, idempotency key"]
  retry{"Same key seen before?"}
  limit{"Under 50 orders?"}
  price["Price from the catalogue"]
  hold["Reserve recorded stock"]
  save["Save as pending\n201 Created"]
  replay["Return the first order\n409 if the items differ"]
  full["409 order limit"]
  bad["422 unknown product"]
  short["409 insufficient stock"]

  request --> retry
  retry -->|no| limit
  retry -->|yes| replay
  limit -->|yes| price
  limit -->|no| full
  price --> hold
  price --> bad
  hold --> save
  hold --> short
```

## Check before you commit

One script runs the type check, tests, build, Go checks and both Docker builds. GitHub Actions runs it on every pull request and push to `main`; run it before you commit too:

```sh
./unit-checking.sh
git config core.hooksPath .githooks   # once per clone: run it before every git commit
```

The `restart` scripts set this for you.

It needs Go and a running Docker. `git commit --no-verify` skips it. Git hooks do not run for `jj`. Install `docker-buildx` to avoid Docker's legacy builder warning.

## Browser tests

```sh
TEST_URL=http://localhost:4321 bun run test:navigation
```

Others: `builder`, `search`, `progress`, `storage`, `rename`, `sync`, `mfa`, `supabase`, `staff`, `staff-products`, `orders`, `admin`, `ui`. They need a running server and [`agent-browser`](https://github.com/vercel-labs/agent-browser), and some need the API or a special build. [`AGENTS.md`](AGENTS.md) says what each one needs.

## Deploy

Cloudflare Workers Builds deploys `main` and builds a preview for every other branch (`wrangler.jsonc`). It publishes the site only. The backend runs with `docker compose -f docker-compose.yml up -d` from `deploy/`, or `./server-update.sh` from the repository root to back up MongoDB, run `git pull --ff-only`, and rebuild. See [`deploy/README.md`](deploy/README.md).

### Previews

Each branch is also served at `https://<name>-dev-store.4realcomputer.com`, and each pull request has one comment with that address and its latest head.

- `<name>` is the branch in lower case with other characters turned into `-`, so `feat/new-thing` is `feat-new-thing`.
- Previews are public and stay up after the pull request closes. Pull requests from forks have none.
- [`preview-router/`](preview-router/README.md) forwards the address. It is deployed by hand, only when it changes.

## Layout

- `src/` the site: pages, components and the logic in `lib/`.
- `backend/` the Go API.
- `deploy/` Docker Compose and the database scripts.
- `preview-router/` the Worker behind the preview addresses.
- `tests/` unit tests (`*.test.mjs`) and browser journeys (`*.browser.mjs`).

## More

- [`backend/API.md`](backend/API.md): API, limits and the Supabase checklist.
- [`AGENTS.md`](AGENTS.md): commands, architecture and verification rules for people and coding agents; `CLAUDE.md` links to it.
- Verification skills are in `.agents/skills/verify-*/`. Restore third-party skills once with `npx skills experimental_install -y`. On Windows, enable symlinks before cloning (`git config --global core.symlinks true` and Developer Mode).
