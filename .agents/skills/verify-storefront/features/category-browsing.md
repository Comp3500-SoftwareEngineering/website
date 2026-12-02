# Category browsing

A shopper narrows `/products/` to one category from the sidebar (desktop) or the `Browse categories` drawer (below 1024 px). The search query is kept.

## Sub-features

- `category-filter` shows one category and updates the heading, breadcrumb and title.
- `category-drawer` opens the mobile drawer. Choosing a category closes it, and Escape closes it and returns focus to its summary.
- `category-keeps-query` keeps `q` when switching category.

## How to get to it (user POV)

- Desktop at 1024 px or wider: the `Product categories` sidebar on `/products/`, and the horizontal strip on the home page.
- Below 1024 px: the `Browse categories` drawer, on `/products/` and on the home page.
- `/products/?category=<id>` directly.

## Driving it with agent-browser

Preconditions: baseline.

- **Desktop filter.** Run `B open http://localhost:4399/products/` and `B click '.category-nav [data-category="graphics"]'`. `#catalogue-heading` reads `Graphics cards`, `#result-count` reads `Products: 4`, and the link has `aria-current="page"`. This is a client navigation: a `window.probe = performance.timeOrigin` set before the click is unchanged after.
- **Mobile drawer.** Run `B set viewport 390 844`, `B click '.category-browser summary'`, `B click '.category-browser [data-category="processors"]'`. The heading reads `Processors`, `Products: 4`, and `.category-browser` has `open === false`.
- **Escape.** Open the drawer, run `B press Escape`, then read `document.activeElement.tagName`. It is `SUMMARY`.
- **Keeps query.** Search `NVIDIA` inside `graphics` (`Products: 2`), then run `B click '.category-nav [data-category="processors"]'`. The result is `Products: 0`, `#empty-results` is visible, `#site-search` still holds `NVIDIA`, the URL has both `category=processors` and `q=NVIDIA`, and the title is `Processors | Comp3500-SoftwareEngineering`.

## Gotchas

- Each category link exists twice in the DOM (drawer and sidebar) and CSS hides one. Always scope the selector with `.category-nav` or `.category-browser`.
- The drawer closes because the navigation swaps in a fresh page, not because of a close handler. Check that it is closed, not how.
- Changing the viewport reloads nothing, but the layout changes at 1024 px. Wait for the heading, not a fixed sleep.
- An unknown `?category=` falls back to `All components`.
