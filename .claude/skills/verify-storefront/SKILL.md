---
name: verify-storefront
description: Drive the COMP/3500 Astro PC storefront (catalogue, search, categories, product pages, /build/ custom PC builder) in a real browser through agent-browser and capture proof. Use to prove a UI change works before calling it done, or to reproduce a UI bug.
---

# Verify the storefront

The app is a static Astro site with client-side navigation (`<ClientRouter />`). All behavior runs in the browser; there is no backend. The custom builder keeps saved builds in `localStorage` key `comp3500.custom-build.v1`.

## Launch

```bash
.claude/skills/verify-storefront/verify.sh launch [port]   # default 4399
```

It runs `astro build`, then `astro preview --ignore-lock` in the background (so it never collides with a preview you started yourself), and waits until `/build/` serves the builder markup. Ready output is `ready http://localhost:<port> (pid N)`. Logs are in `/tmp/verify-storefront-<port>/`. For a parallel run pick another port. Launch refuses a port it did not start.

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
- `B wait --fn "<js expression>"` waits for a state. Wait on the observable result, never on a fixed sleep.
- `B eval "<js>"` reads state. Read it, do not set it. Driving through `eval` (calling `click()` or writing `localStorage`) is not a user path.
- `B set viewport 390 844` for mobile. The layout changes at 640 and 1024 px.
- Client navigation does not reload the page. To prove that, run `B eval "window.probe = performance.timeOrigin"` before you navigate and check that it is unchanged after.

Stable handles: `#site-search`, the button named `Search products`, `#result-count`, `[data-product]`, `[data-category="<id>"]`, `.category-browser` (the mobile drawer), `#empty-results`, `[data-clear-search]`, `#custom-build`, `[data-slot="<id>"]`, `[data-part="<slug>"]`, `#build-total`, `#build-match-status`. Category ids: `processors graphics motherboards memory storage power cases cooling`. A product slug is its name lower-cased with runs of non-alphanumerics turned into `-`, for example `ryzen-5-7600`.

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
