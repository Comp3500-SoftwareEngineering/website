# Category browsing

A shopper narrows `/products/` to one category from the sidebar (desktop) or the `Browse categories` drawer (mobile). The search query is kept.

## Sub-features

- `category-filter` shows one category and updates the heading, breadcrumb and title.
- `category-drawer` opens and closes the mobile drawer. Escape closes it and returns focus to its summary.
- `category-keeps-query` keeps `q` when switching category.

## How to get to it (user POV)

- Desktop at 1024 px or wider: the `Product categories` sidebar on `/products/`.
- Mobile below 1024 px: the `Browse categories` drawer.
- The horizontal category strip on the home page.
- `/products/?category=<id>` directly.

## Driving it with agent-browser

Preconditions: baseline.

- **Desktop filter.** Run `B open http://localhost:4399/products/` and `B click '.category-nav [data-category="graphics"]'`. `#catalogue-heading` reads `Graphics cards`, `Products: 4`, and the link has `aria-current`.
- **Mobile drawer.** Run `B set viewport 390 844`, `B click '.category-browser summary'`, `B click '.category-browser [data-category="processors"]'`. The drawer closes and the heading reads `Processors`.
- **Escape.** Open the drawer, run `B press Escape`, then read `document.activeElement`. It is the drawer `summary`.
- **Keeps query.** Search `NVIDIA` inside `graphics` (`Products: 2`), then switch to `processors`. The result is `Products: 0` and `#site-search` still holds `NVIDIA`.

## Gotchas

- Changing the viewport reloads nothing, but the layout changes at 1024 px. Wait for the heading, not a fixed sleep.
- An unknown `?category=` falls back to `All components`.
