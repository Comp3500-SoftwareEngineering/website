# Category browsing

A shopper narrows `/products/` to one category from the category row (desktop) or the `Browse categories` drawer (below 1024 px). The search query is kept.

## Sub-features

- `category-filter` shows one category and updates the heading, breadcrumb and title.
- `category-drawer` opens the mobile drawer. Choosing a category closes it, and Escape closes it and returns focus to its summary.
- `category-keeps-query` keeps `q` when switching category.
- `category-counts` shows a product count beside each category on `/products/` only.
- `category-stuck` keeps the row at the top of the window while the list scrolls.

## How to get to it (user POV)

- Desktop at 1024 px or wider: the horizontal `Product categories` row above the list on `/products/`, and the strip on the home page.
- Below 1024 px: the `Browse categories` drawer, on `/products/` and on the home page.
- `/products/?category=<id>` directly.

## Driving it with agent-browser

Preconditions: baseline.

- **Desktop filter.** Run `B open http://localhost:4399/products/` and `B click '.category-nav [data-category="graphics"]'`. `#catalogue-heading` reads `Graphics cards`, `#result-count` reads `Products: 4`, and the link has `aria-current="page"`. This is a client navigation: a `window.probe = performance.timeOrigin` set before the click is unchanged after.
- **Counts.** On `/products/` the visible `.category-nav .category-count` read `32` then eight `4`s. On `/` none are visible.
- **Stuck row.** On `/products/` run `B eval "scrollTo(0, 900)"`. The parent of `.category-horizontal` has `getBoundingClientRect().top` 0 and is 64 px high at 1280 px (two lines at 1024 px). The scroll is set by `eval` only to reach the state.
- **Mobile drawer.** Run `B set viewport 390 844`, `B click '.category-browser summary'`, `B click '.category-browser [data-category="processors"]'`. The heading reads `Processors`, `Products: 4`, and `.category-browser` has `open === false`.
- **Escape.** Open the drawer, run `B press Escape`, then read `document.activeElement.tagName`. It is `SUMMARY`.
- **Keeps query.** Search `NVIDIA` inside `graphics` (`Products: 2`), then run `B click '.category-nav [data-category="processors"]'`. The result is `Products: 0`, `#empty-results` is visible, `#site-search` still holds `NVIDIA`, the URL has both `category=processors` and `q=NVIDIA`, and the title is `Processors | Comp3500-SoftwareEngineering`.

## Gotchas

- Each category link exists twice in the DOM (drawer and desktop row) and CSS hides one. Always scope the selector with `.category-nav` or `.category-browser`.
- The drawer closes because the navigation swaps in a fresh page, not because of a close handler. Check that it is closed, not how.
- Changing the viewport reloads nothing, but the layout changes at 1024 px. Wait for the heading, not a fixed sleep.
- An unknown `?category=` falls back to `All components`.
- There is no category sidebar any more.
- `bun run test:navigation` also checks that keyboard focus is not covered by the stuck row.
