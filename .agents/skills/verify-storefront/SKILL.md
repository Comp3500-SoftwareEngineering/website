---
name: verify-storefront
description: Drive the COMP/3500 Astro PC storefront (catalogue, search, categories, product pages, /build/ custom PC builder, information pages, closed /staff/ page) in a real browser through agent-browser and capture proof. Use to prove a UI change works before calling it done, or to reproduce a UI bug.
---

# Verify the storefront

The app is a static Astro site with client-side navigation (`<ClientRouter />`). Storefront behavior runs in the browser. A preview build has no backend: the optional Go service in `backend/` is used only when the site is built with `PUBLIC_API_URL`, and its sign-in, sync and staff portal are covered by `bun run test:sync`, `test:mfa`, `test:supabase` and `test:staff`, not by this skill. The custom builder keeps saved builds in IndexedDB (database `comp3500.custom-build.v1`, store `builds`). The `localStorage` key of the same name is only a mirror.

## Launch

```bash
.claude/skills/verify-storefront/verify.sh launch [port]   # default 4399
```

It runs `astro build`, then `astro preview --ignore-lock` in the background (so it never collides with a preview you started yourself), and waits until `/build/` serves the builder markup. Ready output is `ready http://localhost:<port> (pid N)`. Logs and the recorded pid are in `${XDG_RUNTIME_DIR:-/tmp}/verify-storefront-<uid>-<port>/`, a directory only you can use. The port must be a number. For a parallel run pick another port. Launch refuses a port it did not start.

Use a preview build, not `astro dev`. Dev mode injects a toolbar and HMR scripts that change the DOM and timing.

## Doctor

```bash
.claude/skills/verify-storefront/verify.sh doctor [port]
```

`OK` means the process this script started is alive, `/products/` renders, and `dist/` is newer than every tracked file in `src/`. `STALE` means you edited code after launching, so run `stop` then `launch`. Run doctor first whenever a result looks wrong.

## Drive

Use `agent-browser` with a session name unique to your run, so you never reuse a user's browser:

```bash
S=verify-$$; B() { agent-browser --session "$S" "$@"; }
B open http://localhost:4399/products/
B wait --fn "document.querySelector('#result-count')"
```

Define `B` as a function. In zsh, `B="agent-browser --session x"; $B open` fails because the variable does not split into words.

- `B fill <css> <text>`, `B click <css>`, `B press Escape`, `B find role button click --name "<accessible name>"`.
- `B wait --fn "<js expression>"` waits for a state. Wait on the observable result, never on a fixed sleep. Wait for each action's result before the next click: a click sent while the page is still re-rendering can be lost.
- `B dblclick` delivers a single click to the page. For two clicks run `B click` twice.
- `B eval "<js>"` reads state. Read it, do not set it. Driving through `eval` (calling `click()` or writing `localStorage`) is not a user path.
- `B set viewport 390 844` for mobile. The layout changes at 640 and 1024 px.
- Headless `agent-browser` reports no hover (`matchMedia('(hover: hover)')` is false), so hover styles inside that query do not apply. Add `--headed` to the session to check them, and do not type into that window.
- Client navigation does not reload the page. To prove that, run `B eval "window.probe = performance.timeOrigin"` before you navigate and check that it is unchanged after.

Stable handles: `#site-search`, `#search-modal`, `#search-modal-input`, `#search-result-summary`, `.search-item`, `#staff-content`, `.staff-nav`, `.page-progress`, the button named `Search products`, `#result-count`, `[data-product]`, `.category-browser` (the mobile drawer), `.category-nav` (the desktop category row on `/products/` and the home strip), `#empty-results`, `#search-state`, `[data-clear-search]`, `[data-catalogue-return]` (the back link on a product page), `#product-specifications`, `#custom-build` (ready when it has no `inert` attribute), `[data-slot="<id>"]`, `[data-part="<slug>"]`, `#build-total`, `#build-selected`, `#build-match-status`, `#build-save-status`, `#build-bar`, `#build-next`, `#build-tabs`, `#build-confirm`. Every `[data-category="<id>"]` exists twice (drawer and desktop row), so always scope it with `.category-nav` or `.category-browser`. Category ids: `processors graphics motherboards memory storage power cases cooling`. A product slug is its name lower-cased with runs of non-alphanumerics turned into `-`, for example `ryzen-5-7600`.

The feature recipes are in [features/README.md](features/README.md).

## Evidence

Write every artifact to `/tmp/verify-storefront-evidence/<feature-id>/`:

- `B screenshot <dir>/<step>.png` after each action that changes the screen.
- `B snapshot -i > <dir>/<step>.aria.txt` for the accessible tree.
- `B eval "JSON.stringify({url: location.href, ...})" > <dir>/<step>.json` for the values you assert.

A proof shows the user action and the resulting state, not only the last screen. Persistence claims need a second view: reload, or open a new session, and read the value again.

For broad UI/UX coverage beyond one journey, run the property-based test against the same instance: `TEST_URL=http://localhost:4399 bun run test:ui` (Bombadil, `tests/ui.bombadil.ts`). Exit code 2 means a property was violated, and the output prints a `--reproduce` command.

## Cleanup

```bash
B close
.claude/skills/verify-storefront/verify.sh stop [port]
```

`stop` kills only the process group that `launch` recorded. It never touches `/tmp/verify-storefront-evidence/`.
