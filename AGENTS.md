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
```

CI (`.github/workflows/ci.yml`) runs `check`, `test` and `build` on every push to `main` and every pull request. The browser tests are not in CI.

Browser tests need a running dev or preview server and `agent-browser` on PATH:

```sh
TEST_URL=http://localhost:4321 bun run test:navigation   # scripted journeys, viewports, no full reloads
TEST_URL=http://localhost:4321 bun run test:ui           # Bombadil property-based UI fuzzing, 2 min; needs `chromium`
```

`test:ui` runs `tests/ui.bombadil.sh`, which starts a headless Chromium with Chrome's history rate limit turned off, because Bombadil acts faster than any person. Pass extra Bombadil options after `--`, for example `-- --width 390 --height 844`, and set `TIME_LIMIT` to change the 2 min run. It exits 2 on a property violation and prints a `--reproduce` command. `bombadil browser inspect <trace>` replays a run.

## Architecture

A fully static Astro 7 site with no backend. All interactive behavior is client-side scripts in `.astro` pages, and all data is the hard-coded catalogue in `src/data/products.ts`.

- **Catalogue data.** `products.ts` holds `categories` (8 fixed ids, `as const`) and `products`. A product's URL slug is derived from its name by `productSlug`, so renaming a product changes its route, share links and saved builds. `price` is a display string (`'HK$ 2,799'`); `parsePrice` in `lib/custom-build.ts` turns it into a number. `match` holds the compatibility facts (socket, wattage, DDR generation, form factors, M.2 slots).
- **Client navigation.** `BaseLayout.astro` enables `<ClientRouter />` with native view transitions switched off (pages swap with no animation, and native transitions freeze the page and abort after 4 s), so page setup runs in `astro:page-load` handlers, not on module load. Listeners added on `document` or `window` inside a handler must be removed on `astro:before-swap` (see `build.astro`). The navigation test asserts that moving between pages never does a full reload.
- **Catalogue page.** `/products/` renders every product server-side. Its script filters in place from the URL (`?category=`, `?q=`), hiding items and updating `#result-count`, heading, breadcrumb and title. Search matching is `matchesSearch` in `lib/catalogue.ts` (NFKC, case and punctuation insensitive, all terms must match). The header search form and `CategoryNav` keep `q` and `category` in sync across both.
- **Custom builder (`/build/`).** The page script holds UI state and calls pure functions:
  - `lib/custom-build.ts` is the domain: `BuildState` (several named builds, one active), slot/part operations, totals, share-link `encodeShare`/`decodeShare`, and `serialize`/`deserialize` with validation of stored data.
  - `lib/build-match.ts` evaluates compatibility rules R1–R7 into `compatible | needs_attention | incomplete`, and `productFits`/`filterOptions` drive the "Compatible only" picker.
  - `lib/part-filter.ts` builds filter chips from `code`/`spec` text and sorts by price.
  - `lib/build-session.ts` (`BuildSession`) owns persistence to `localStorage` key `comp3500.custom-build.v1`. It refuses a save when another tab changed the stored value since this tab last read it, and keeps the edit as an unsaved draft.
- **Styling.** UnoCSS with `presetWind4` only (no component library). Colors are CSS variables in `tokens.css`, exposed as theme colors in `uno.config.ts`. Hand-written component CSS lives in `src/styles/global.css`. The UI is English, light theme only.

## Verification

Before calling a change done, prove it with the committed verification skills in `.agents/skills/verify-*/` (Codex, OpenCode and others load them from there; `.claude/skills/verify-*` are symlinks for Claude Code). They are plain Markdown and scripts, so any agent can read `SKILL.md` and follow it:

- `verify-storefront`: launch an isolated preview (`.claude/skills/verify-storefront/verify.sh launch|doctor|stop`), drive features with `agent-browser`, and capture evidence. Its `features/` folder holds the per-feature journeys.
- `verify-build-session`: every two-tab interleaving of `BuildSession` saves (`tests/build-session.interleavings.test.mjs`). It documents one known finding, a stale-read lost update under cached cross-tab storage.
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
