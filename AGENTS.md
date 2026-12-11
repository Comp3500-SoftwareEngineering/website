## Commands

Bun is the package manager and test runner (`bun.lock`). Do not add another lockfile.

```sh
bun install
bun run astro dev --background        # always start the dev server in background mode; `bun run astro dev status|stop|logs`
bun run check                         # astro check (TypeScript, strict)
bun run build                         # static site into dist/
bun test                              # all *.test.mjs in tests/ (~10 s, the share-link sweep dominates)
bun test tests/custom-build.test.mjs  # one file
bun test -t "quantity is a whole"     # one test by name
./unit-checking.sh                    # check, test, build, go vet/test and both Docker images; needs Go and a running Docker
git config core.hooksPath .githooks   # once per clone (restart scripts do it): run unit-checking.sh before every commit (`git commit --no-verify` skips it)
```

GitHub Actions (`.github/workflows/checks.yml`) runs `./unit-checking.sh` and the scripted browser suites on every pull request and push to `main`. Run `./unit-checking.sh` locally before pushing.

Cloudflare Workers Builds deploys `main` and builds a preview for every other branch; `wrangler.jsonc` (with its empty `previews` block) configures it, and the preview build fails without that block. Previews are also served at `https://<branch-name>-dev-store.4realcomputer.com` by the separate Worker in `preview-router/` (deployed by hand, see its README), and `.github/workflows/preview-comment.yml` keeps one comment with that address and the latest head on each pull request.

Browser tests need a running dev or preview server and `agent-browser` on PATH. `test:storage` and `test:rename` load a local script into the page, so run them against `astro dev`: the built site (`astro preview` and production) sends a Content-Security-Policy that blocks it.

```sh
TEST_URL=http://localhost:4321 bun run test:navigation   # scripted journeys, viewports, no full reloads
TEST_URL=http://localhost:4321 bun run test:progress     # top loading bar during client navigation
TEST_URL=http://localhost:4321 bun run test:supabase     # the Supabase code screen against a fake Supabase; start the site with PUBLIC_SUPABASE_URL=http://127.0.0.1:19993 PUBLIC_SUPABASE_PUBLISHABLE_KEY=test-key
TEST_URL=http://localhost:4321 bun run test:search       # the header search window: dialog, same results as the catalogue, Enter, Escape, phone width
TEST_URL=http://localhost:4321 bun run test:staff        # the staff portal: staff-only access, redirect after sign-in, saved changes, conflicts, history; needs the API, the dev issuer with DEV_ADMIN_EMAILS and a site started with PUBLIC_API_URL and PUBLIC_DEV_ISSUER_URL
TEST_URL=http://localhost:4321 bun run test:builder      # viewport clicks, empty-picker recovery, reload and summary
TEST_URL=http://localhost:4321 bun run test:storage      # real IndexedDB migration and concurrent save properties
TEST_URL=http://localhost:4321 bun run test:rename       # editor focus, deferred notifications and stale drafts
TEST_URL=http://localhost:4321 bun run test:sync         # sign in on two browsers (with the authenticator step) and see the same builds; needs the backend, the dev issuer and a site started with PUBLIC_API_URL and PUBLIC_DEV_ISSUER_URL (see deploy/README.md)
TEST_URL=http://localhost:4321 bun run test:mfa          # the second-factor screen: setup, wrong code, cancel, reload, replay; needs the dev issuer and a site started with PUBLIC_DEV_ISSUER_URL
TEST_URL=http://localhost:4321 bun run test:ui           # Bombadil property-based UI fuzzing, 2 min; needs `chromium`
```

`test:ui` runs `tests/ui.bombadil.sh`, which starts a headless Chromium with Chrome's history rate limit turned off, because Bombadil acts faster than any person. Pass extra Bombadil options after `--`, for example `-- --width 390 --height 844`, and set `TIME_LIMIT` to change the 2 min run. It exits 2 on a property violation and prints a `--reproduce` command. `bombadil browser inspect <trace>` replays a run.

## Backend (`backend/`)

A Go API that stores each signed-in user's saved builds (design and limits in `backend/API.md`; Supabase Auth owns identity). Packages under `backend/internal/`: `auth` (JWT check), `state` (rules), `store` (persistence: `memory` for tests, `mongo` for real use), `product` (product shape and validation for the admin API), `httpapi` (HTTP, including the admin routes `/v1/admin/products/{slug}` for administrators with `app_metadata.role` `admin` and a second factor; `STORE=mongo` only), `catalogue`, `config`, `serve` (listener and graceful shutdown), `devissuer` (the local token issuer, with its own TOTP). For local login without Supabase or email, `cmd/devissuer` issues tokens for the emails listed in the gitignored `deploy/docker-compose.override.yml`, and gives `app_metadata.role = admin` to those in `DEV_ADMIN_EMAILS` (see `deploy/README.md`).

```sh
./restart.sh                                        # (also restart-macos.sh, restart-windows.ps1) MongoDB, catalogue, API, local issuer and the site; `stop` to stop. With SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in deploy/.env they sign in with Supabase instead
cd backend && go vet ./... && go test -race ./...   # no network; the MongoDB tests are skipped
MONGO_TEST_URI=... MONGO_TEST_DB=... go test -race ./internal/store/   # also runs them against a real MongoDB (see deploy/README.md)
bun run sync:catalogue                              # pull MongoDB (via the running API) into src/data/catalogue.json and backend/internal/catalogue/catalogue.json
bun run export:catalogue                            # only rewrite backend/internal/catalogue/catalogue.json from the snapshot
```

The catalogue lives in MongoDB; `src/data/catalogue.json` is its committed snapshot and `bun test` fails when `backend/internal/catalogue/catalogue.json` is stale against it.

The site talks to the backend only when it is built or started with `PUBLIC_API_URL`. `PUBLIC_DEV_ISSUER_URL` additionally shows a local sign-in form on `/login/` (absent from normal builds).

## Architecture

The storefront is a fully static Astro 7 site. The optional Go service in `backend/` (above) only stores signed-in users' saved builds. All interactive behavior is client-side scripts in `.astro` pages, and all data is the catalogue snapshot in `src/data/catalogue.json` (copied from MongoDB).

- **Catalogue data.** MongoDB is the source of truth (collections `categories` and `products`, one document per product, `_id` is the slug). The API reads it at startup and after every admin write, validates saved builds against it and serves it at `GET /v1/products`. `bun run sync:catalogue` copies it into `src/data/catalogue.json` (and rewrites `backend/internal/catalogue/catalogue.json`); commit both so a build needs no backend. Products can also be changed through the admin API (`PUT`/`DELETE /v1/admin/products/{slug}`); that updates MongoDB and the running API only, so run `sync:catalogue` and commit afterwards. `products.ts` holds `categories` (8 fixed ids, `as const`), the types, and `products` read from that snapshot. `docker compose up` loads that snapshot into an empty database by itself (`deploy/mongo/seed-catalogue.js`, once per new data volume); `bun run seed:products` does it by hand (file to MongoDB) and leaves a non-empty collection alone unless you pass `--force`. A product's URL slug is derived from its name by `productSlug`, so renaming a product changes its route, share links and saved builds. `price` is a display string (`'HK$ 2,799'`); `parsePrice` in `lib/custom-build.ts` turns it into a number. `match` holds the compatibility facts (socket, wattage, DDR generation, form factors, M.2 slots).
- **Client navigation.** `BaseLayout.astro` enables `<ClientRouter />` with native view transitions switched off (pages swap with no animation, and native transitions freeze the page and abort after 4 s), so page setup runs in `astro:page-load` handlers, not on module load. Listeners added on `document` or `window` inside a handler must be removed on `astro:before-swap` (see `build.astro`). The navigation test asserts that moving between pages never does a full reload.
- **Catalogue page.** `/products/` renders every product server-side. Its script filters in place from the URL (`?category=`, `?q=`), hiding items and updating `#result-count`, heading, breadcrumb and title. Search matching is `matchesSearch` in `lib/catalogue.ts` (NFKC, case and punctuation insensitive, all terms must match). The header search form and `CategoryNav` keep `q` and `category` in sync across both.
- **Custom builder (`/build/`).** The page script holds UI state and calls pure functions:
  - `lib/custom-build.ts` is the domain: `BuildState` (several named builds, one active), slot/part operations, totals, share-link `encodeShare`/`decodeShare`, and `serialize`/`deserialize` with validation of stored data.
  - `lib/build-match.ts` evaluates compatibility rules R1–R7 into `compatible | needs_attention | incomplete`, and `productFits`/`filterOptions` drive the "Compatible only" picker.
  - `lib/part-filter.ts` builds filter chips from `code`/`spec` text and sorts by price.
  - `lib/build-session.ts` (`BuildSession`) queues saves and keeps refused edits as unsaved drafts. `lib/build-storage.ts` compares and writes inside one IndexedDB transaction (database/key `comp3500.custom-build.v1`, store `builds`). It imports the old localStorage value once; localStorage is then a notification/compatibility mirror. Await `session.ready` or `session.refresh()` before reading restored state. `refresh(canApply)` rechecks the UI guard after reading, before adopting state or the save baseline. The page defers notifications during rename/delete confirmation and drains them after cancellation or successful saves; conflicting drafts take priority. BroadcastChannel and storage events refresh clean tabs; neither decides whether a save is safe.
  - `lib/build-server-storage.ts` is another `BuildStorage` that reads and writes `/v1/state` with the user's access token and `If-Match` versions. `lib/build-synced-storage.ts` combines it with the local storage: the browser's local copy belongs to the first account that imports, mirrors or saves it (its token `sub`, stored beside the builds), so another account never imports or overwrites it; that owner's copy is mirrored locally, an unclaimed copy is imported when the account has none, and `signedInOrLocal` falls back to local storage when nobody is signed in or the session is rejected. `lib/auth.ts` supplies the token (the dev issuer's session, else Supabase). On first sign-in an account that already has builds wins over this browser's older copy.
  - `lib/progress-bar.ts` drives the thin bar at the top during client navigation; `BaseLayout.astro` appends it to `<html>` so body swaps keep it.
  - `lib/auth-tabs.ts` (loaded by `BaseLayout.astro`) reloads other tabs when someone signs in, signs out or switches account. A sign-in that still owes a second factor does not count, and only the tab that owns the sign-in opens the code screen. A Web Lock (`comp3500.second-factor`) keeps a second `/login/` tab from replacing the authenticator being set up.
  - `/staff/` is the staff portal over sample orders and stock. `lib/staff-access.ts` opens it to accounts whose `app_metadata.role` is `staff` or `admin` and that finished signing in, and `/login/` sends them there right after a sign-in. The data is one versioned document behind `GET`/`PUT`/`DELETE /v1/staff/data` (the API checks the role; `DELETE` restores the sample), kept in the MongoDB `staff` collection and loaded from `backend/internal/staff/seed.json` when the API starts on an empty one. `lib/staff-demo.ts` applies the order workflow in the browser; the API checks only shape and limits.
  - Email sign-ins need a second factor (TOTP, `aal2`); Google sign-ins do not. The API enforces it (`auth.secondFactorSatisfied`, `403 mfa_required`). `lib/mfa.ts` holds the same rule for the page, `lib/mfa-panel.ts` is the shared code screen on `/login/`, `lib/supabase-mfa.ts` enrols and verifies against Supabase, and `lib/dev-auth.ts` does the same against the local issuer (with a QR image from `lib/qr.ts`). A first-step login is never stored; only the verified session is.
- **Security headers.** `astro.config.mjs` turns on Astro's `security.csp` (hashes for the inline scripts and styles it emits, `connect-src` limited to the origins of `PUBLIC_SUPABASE_URL`, `PUBLIC_API_URL` and `PUBLIC_DEV_ISSUER_URL`), added to every built page as a `<meta>` tag; `astro dev` does not send it. `public/_headers` adds `nosniff`, `Referrer-Policy`, `frame-ancestors 'none'` and long caching for `/_astro/*`. HSTS and Always Use HTTPS are Cloudflare dashboard settings.
- **Styling.** Tailwind CSS v4 with daisyUI, set up in `src/assets/app.css` (the `4rc` daisyUI theme, theme colours and shared utilities). Buttons, form fields, cards, tables, badges, breadcrumbs and the staff dialog use daisyUI classes (`btn`, `input`, `select`, `textarea`, `card`, `table`, `badge`, `breadcrumbs`, `modal`); extra class names such as `staff-button` and `btn-action` are hooks for scripts and tests. Colours are CSS variables in `tokens.css`. Other component CSS is hand-written in `src/styles/`; element rules stay in `@layer base` so daisyUI classes can override them. The UI is English, light theme only.

## Verification

Before calling a change done, prove it with the committed verification skills in `.agents/skills/verify-*/` (Codex, OpenCode and others load them from there; `.claude/skills/verify-*` are symlinks for Claude Code). They are plain Markdown and scripts, so any agent can read `SKILL.md` and follow it:

- `verify-storefront`: launch an isolated preview (`.claude/skills/verify-storefront/verify.sh launch|doctor|stop`), drive features with `agent-browser`, and capture evidence. Its `features/` folder holds the per-feature journeys.
- `verify-build-session`: every bounded two-tab interleaving of `BuildSession` saves (`tests/build-session.interleavings.test.mjs`), including stale snapshots. A legacy control reproduces the old overwrite; `test:storage` checks the actual IndexedDB adapter in a browser.
- `verify-share-link`: exhaustive sweep that share links and saved builds round-trip for the whole catalogue (`tests/share-link.exhaustive.test.mjs`).

Each formal skill records a sync commit. Read the skill before changing the code it covers.

Third-party agent skills (pstack) are locked in `skills-lock.json`. Restore them with `npx skills experimental_install -y`. They go into `.agents/skills/` (read by Codex, OpenCode and others), with links in `.claude/skills/` for Claude Code.

## Releases

Release with the `release` skill in `.agents/skills/release/`. Only the GitHub user UmmItKin may release.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
