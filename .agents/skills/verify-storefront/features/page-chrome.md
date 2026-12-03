# Page chrome

What every page carries: the 4RC brand, the footer, the tab icon and the loading bar during client navigation.

## Sub-features

- `chrome-brand` shows the 4RC mark in the header (a link home), `4RC · PC components` in the footer and the mark as tab icon.
- `chrome-loading` shows a thin bar at the top while the next page loads.

## How to get to it (user POV)

- Any page. The bar appears when following a link while the next page is slow.

## Driving it with agent-browser

Preconditions: baseline.

- **Brand.** On `/`, `header a[aria-label="4RC home"] img` has src `/images/4rc-logo.svg`, `footer span` reads `4RC · PC components`, and `link[rel=icon]` points to `/favicon.svg`.
- **Loading bar.** There is one `.page-progress` element. To hold a load open for proof, run `B eval "window.fetch = () => new Promise(() => {}); document.querySelector('header nav a[href=\"/build/\"]').click()"`, then it has class `is-active`. This replaces `fetch` to create a slow network and is not a user path, so close the session afterwards.

## Gotchas

- On localhost a page loads in a few milliseconds and the bar is visible for about 0.3 s. `bun run test:progress` asserts its timing, finish and reset.
